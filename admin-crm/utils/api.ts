// API Client — Dual mode: Server fetch with localStorage fallback
import { Platform, DeviceEventEmitter } from 'react-native';
import { authStorage } from './storage';
import type {
  Contact, Task, Activity, DashboardStats, Customer, Vendor, Product,
  ChallanItem, Challan, Payment, ProductQuery, Inventory, Warehouse,
  InventoryEntry, ConsolidatedInventory, StockLedger, InvoiceItem, Invoice,
  QuotationItem, Quotation, RawMaterial, RawMaterialEntry, BOMIngredient,
  BillOfMaterials, ManufacturingStage, BatchProductionIngredient, BatchProduction,
  Complaint, SampleItem, Sample, SalesTarget, CommissionReport, StockMovementItem,
  StockMovement, Dispatch, DeadStockItem, BMRReportIngredient, BMRReport,
  BatchGenealogyIngredient, BatchGenealogy, RawMaterialGenealogyBatch,
  RawMaterialGenealogy, TraceRawMaterialEntry, TraceProductionBatch, TraceFinishedGood,
  TraceChallan, TraceInvoice, TraceDispatch, TraceResult, RolePermissionConfig,
  RBACPermissionsResponse, PaymentOrderResponse, PaymentVerifyResponse,
  ManufacturingAnalytics, OrderItem, Order, MedicalRepresentative, MrDailyLog,
  MrVisit, MrAssignment, Doctor, MrExpense, MrDashboardSummary, Campaign, CampaignAnalytics,
  ManufacturingUnit, ExpiryAlert, MrSampleStock, MrpResponse
} from './api/types';

export * from './api/types';

import { ApprovalAction, ApprovalQueue, ApprovalQueueItem, buildDecisionBody } from './approvalDecision';
import Constants from 'expo-constants';

// Runtime override lets an operator repoint a build without rebuilding: the host page
// can set `window.__CRM_CONFIG__ = { apiUrl: 'https://crm.example.com/api' }`.
const getRuntimeApiUrl = (): string | undefined => {
  if (Platform.OS !== 'web') return undefined;
  const config = (globalThis as { __CRM_CONFIG__?: { apiUrl?: unknown } }).__CRM_CONFIG__;
  return typeof config?.apiUrl === 'string' && config.apiUrl ? config.apiUrl : undefined;
};

// Web builds are served from the installation's own origin, so the API defaults to the
// same host. A vendor hostname must never be baked in: a missing build variable would
// then send this customer's credentials to a server they do not own.
const getWebApiUrl = (): string => {
  const location = (globalThis as { location?: { origin?: string; hostname?: string } }).location;
  const origin = location?.origin;
  // No page origin (server-side render, unit test): leave the base unset and let the
  // request path fail with an actionable message instead of guessing a host.
  if (!origin) return '';
  const hostname = location?.hostname || '';
  if (hostname === 'localhost' || hostname === '127.0.0.1') return 'http://localhost:5000/api';
  return `${origin}/api`;
};

// Dynamically determine the backend URL based on the environment
const getBaseUrl = () => {
  // Check if a hosted API URL is defined in the environment (useful for Vercel/production)
  const envApiUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envApiUrl) return envApiUrl;

  const runtimeApiUrl = getRuntimeApiUrl();
  if (runtimeApiUrl) return runtimeApiUrl;

  if (Platform.OS === 'web') return getWebApiUrl();

  // Try to use the Expo Host URI if running in Expo Go
  const hostUri = Constants?.expoConfig?.hostUri;
  if (hostUri) {
    const ip = hostUri.split(':')[0];
    // If it resolves to localhost (e.g. in some iOS simulators), map it correctly
    if (ip === 'localhost' || ip === '127.0.0.1') {
      return Platform.OS === 'android' ? 'http://10.0.2.2:5000/api' : 'http://localhost:5000/api';
    }
    return `http://${ip}:5000/api`;
  }

  // Fallback for Android Emulator
  if (Platform.OS === 'android' && !Constants.isDevice) return 'http://10.0.2.2:5000/api';

  // Fallback — user can configure the correct URL from Profile > Server URL
  throw new Error('EXPO_PUBLIC_API_URL is required when the backend URL cannot be inferred');
};

export class ApiError extends Error {
  status: number;
  /** Stable domain code from the server (e.g. INVENTORY_INSUFFICIENT_STOCK). */
  code?: string;
  /** Correlates the user-facing failure with a server log line. */
  requestId?: string;
  issues?: { path?: string; message?: string }[];

  constructor(message: string, init: { status: number; code?: string; requestId?: string; issues?: { path?: string; message?: string }[] }) {
    super(message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.requestId = init.requestId;
    this.issues = init.issues;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export let API_BASE = getBaseUrl();

export function getApiBaseUrl(): string {
  return API_BASE;
}

export function setApiBaseUrl(newUrl: string): void {
  const value = newUrl.trim();
  if (!value) throw new Error('Server URL cannot be empty.');

  const pageOrigin = Platform.OS === 'web'
    ? (globalThis as { location?: { origin?: string } }).location?.origin
    : undefined;
  const isAbsoluteHttpUrl = value.startsWith('http://') || value.startsWith('https://');
  const isWebApiPath = Boolean(pageOrigin && value.startsWith('/'));
  if (!isAbsoluteHttpUrl && !isWebApiPath) {
    throw new Error('Server URL must be an absolute HTTP or HTTPS URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(value, isWebApiPath ? pageOrigin : undefined);
  } catch {
    throw new Error('Server URL must be an absolute HTTP or HTTPS URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Server URL must use HTTP or HTTPS.');
  }

  API_BASE = parsed.toString();
  while (API_BASE.endsWith('/')) API_BASE = API_BASE.slice(0, -1);
  DeviceEventEmitter.emit('api_base_url_changed', API_BASE);
}

export function createMutationKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function normalizePaginatedArray<T>(value: any, page: number, limit: number): any {
  if (!Array.isArray(value)) return value;
  const safePage = Math.max(1, Number.parseInt(String(page), 10) || 1);
  const safeLimit = Math.max(1, Number.parseInt(String(limit), 10) || 50);
  const total = value.length;
  const start = (safePage - 1) * safeLimit;
  return { items: value.slice(start, start + safeLimit), total, page: safePage, limit: safeLimit, totalPages: Math.max(1, Math.ceil(total / safeLimit)) };
}

export const getImageUrl = (imagePath: string | undefined): string => {
  if (!imagePath) return '';
  if (imagePath.startsWith('http') || imagePath.startsWith('data:')) return imagePath;
  const baseUrl = API_BASE.endsWith('/api') ? API_BASE.slice(0, -4) : API_BASE;
  const cleanPath = imagePath.startsWith('/') ? imagePath : `/${imagePath}`;
  return `${baseUrl}${cleanPath}`;
};

export interface CreditNote {
  _id: string;
  noteNo: string;
  type: 'credit_note' | 'debit_note';
  partyType: 'Customer' | 'Vendor';
  partyId?: string;
  partyName: string;
  invoiceNo?: string;
  baseAmount?: number;
  taxAmount?: number;
  gstRate?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  totalAmount: number;
  reason?: string;
  status: 'draft' | 'finalized' | 'cancelled';
  date: string;
}

const STORAGE_KEY = 'vp_crm_database';
class ApiClient {
  private authToken: string | null = null;
  currentUser: any = null;
  private refreshInFlight: Promise<string | null> | null = null;

  async refreshAccessToken(): Promise<string | null> {
    if (this.refreshInFlight) return this.refreshInFlight;
    this.refreshInFlight = (async () => {
      try {
        const refreshToken = await authStorage.getItem('vp_crm_refresh_token');
        if (!refreshToken) return null;
        const base = API_BASE;
        const res = await fetch(`${base}/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken }) });
        if (!res.ok) return null;
        const data = await res.json();
        if (data.token) { this.authToken = data.token; await authStorage.setItem('vp_crm_token', data.token); }
        if (data.refreshToken) await authStorage.setItem('vp_crm_refresh_token', data.refreshToken);
        return data.token || null;
      } catch { return null; } finally { this.refreshInFlight = null; }
    })();
    return this.refreshInFlight;
  }

  setToken(token: string | null, user?: any) {
    // Never carry cached business data across sign-in/sign-out or account changes.
    if (this.authToken !== token) this.clearCache();
    this.authToken = token;
    this.currentUser = user || null;
  }

  getAuthToken(): string {
    return this.authToken || '';
  }

  async checkConnection(): Promise<boolean> {
    try { const base = API_BASE.replace(/\/api\/?$/, ''); const res = await fetch(`${base}/api/health`, { method: 'GET' }); return res.ok; } catch { return false; }
  }

  private activeRequests = 0;
  // Small in-memory SWR cache. Keep it bounded so a long admin session cannot
  // accumulate every URL ever visited. Socket events selectively invalidate it.
  private cacheStore: Map<string, { data: any; timestamp: number }> = new Map();
  // Prevent GETs started before an invalidation from repopulating stale cache entries.
  private cacheGeneration = 0;
  // Retain recently visited page data long enough for normal workspace switching.
  // Mutations and realtime socket events still invalidate affected domains immediately.
  private readonly cacheTTL = 45000;
  private readonly maxCacheEntries = 80;
  private inFlightRequests: Map<string, Promise<Response>> = new Map();

  clearCache(pattern?: string) {
    this.cacheGeneration += 1;
    if (!pattern) {
      this.cacheStore.clear();
      this.inFlightRequests.clear();
      return;
    }
    const lowerPattern = pattern.toLowerCase();
    for (const key of this.cacheStore.keys()) {
      if (key.toLowerCase().includes(lowerPattern)) this.cacheStore.delete(key);
    }
    // Do not let later callers join a GET that began before this invalidation.
    for (const key of this.inFlightRequests.keys()) {
      if (key.toLowerCase().includes(lowerPattern)) this.inFlightRequests.delete(key);
    }
  }

  private invalidateMutation(url: string) {
    const apiPath = url.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/api\//, '');
    const firstSegment = apiPath.split(/[/?#]/)[0].toLowerCase();
    if (firstSegment) this.clearCache(firstSegment);
    // Dashboard aggregates depend on most business mutations. Invalidate only
    // those small, high-value aggregates rather than every cached endpoint.
    this.clearCache('/dashboard');
    this.clearCache('/activities');
  }

  private setCache(url: string, data: any) {
    if (this.cacheStore.has(url)) this.cacheStore.delete(url);
    this.cacheStore.set(url, { data, timestamp: Date.now() });
    while (this.cacheStore.size > this.maxCacheEntries) {
      const oldest = this.cacheStore.keys().next().value;
      if (oldest) this.cacheStore.delete(oldest); else break;
    }
  }

  private async request(url: string, options: RequestInit = {}): Promise<Response> {
    if (!API_BASE) {
      throw new Error('API URL is not configured. Set EXPO_PUBLIC_API_URL, window.__CRM_CONFIG__.apiUrl, or the server URL under Profile > Server URL.');
    }
    const method = options.method || 'GET';
    const isGet = method.toUpperCase() === 'GET';
    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase());
    const hasCacheBust = url.includes('_cb=') || url.includes('_t=');

    // SWR memory cache lookup (skip if cache-bust param present)
    if (isGet && !hasCacheBust) {
      const cached = this.cacheStore.get(url);
      if (cached && (Date.now() - cached.timestamp < this.cacheTTL)) {
        // Touch the entry so the Map doubles as a tiny LRU cache.
        this.cacheStore.delete(url);
        this.cacheStore.set(url, cached);
        return {
          ok: true,
          status: 200,
          json: async () => JSON.parse(JSON.stringify(cached.data)),
          text: async () => JSON.stringify(cached.data),
          clone: () => ({
            json: async () => JSON.parse(JSON.stringify(cached.data))
          })
        } as any;
      }

      // Request deduplication: if request is already in flight, reuse its promise
      if (this.inFlightRequests.has(url)) {
        const inFlightRes = await this.inFlightRequests.get(url)!;
        return inFlightRes.clone();
      }
    } else if (isMutating) {
      // Do not flush the entire cache for every write. Invalidate the affected
      // domain plus dashboard aggregates, preserving unrelated screen data.
      this.invalidateMutation(url);
    }

    const requestCacheGeneration = this.cacheGeneration;
    const promise = (async () => {
      const headers = {
        ...(options.headers || {}),
        'Content-Type': 'application/json',
      } as Record<string, string>;

      if (!this.authToken) {
        try {
          this.authToken = await authStorage.getItem('vp_crm_token');
        } catch (e) { }
      }

      if (this.authToken) {
        headers['Authorization'] = `Bearer ${this.authToken}`;
      }

      // Let the server/browser cache policy work normally. The client SWR cache
      // above already handles freshness and socket-driven invalidation.
      const fetchUrl = url;

      let loaderStarted = false;
      let getLoaderTimer: ReturnType<typeof setTimeout> | null = null;
      const startLoader = () => {
        if (loaderStarted) return;
        loaderStarted = true;
        this.activeRequests++;
        DeviceEventEmitter.emit('global_loader', { isLoading: this.activeRequests > 0 });
      };
      if (isMutating) startLoader();
      else if (isGet) getLoaderTimer = setTimeout(startLoader, 300);

      try {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeout = setTimeout(() => controller?.abort(), 30000);
        let res: Response;
        try {
          res = await fetch(fetchUrl, { ...options, headers, ...(controller ? { signal: controller.signal } : {}) });
        } catch (netErr: any) {
          const message = netErr?.name === 'AbortError'
            ? 'The server took too long to respond. Please try again.'
            : `Connection Error: Unable to reach backend server (${netErr?.message || 'Network Failure'}). Please check your connection and try again.`;
          throw new Error(message);
        } finally {
          clearTimeout(timeout);
        }
        if (!res.ok && res.status === 401 && !url.includes('/auth/refresh') && !url.includes('/auth/login')) {
          const nextToken = this.authToken ? await this.refreshAccessToken() : null;
          if (nextToken) {
            headers['Authorization'] = `Bearer ${nextToken}`;
            const retry = await fetch(fetchUrl, { ...options, headers });
            if (retry.ok) {
              return retry;
            } else {
              res = retry; 
              if (retry.status === 401) {
                DeviceEventEmitter.emit('auth_error');
              } else if (retry.status === 403) {
                DeviceEventEmitter.emit('auth_forbidden');
              }
            }
          } else {
            DeviceEventEmitter.emit('auth_error');
          }
        } else if (!res.ok && res.status === 403) {
          DeviceEventEmitter.emit('auth_forbidden');
        }
        if (!res.ok) {
          let errMsg = 'API Error';
          let errCode: string | undefined;
          let errRequestId: string | undefined;
          let errIssues: { path?: string; message?: string }[] | undefined;
          try {
            const errData = await res.json();
            errMsg = errData.error || errData.message || res.statusText;
            if (typeof errData.code === 'string') errCode = errData.code;
            if (typeof errData.requestId === 'string') errRequestId = errData.requestId;
            if (Array.isArray(errData.issues)) errIssues = errData.issues;
            if (res.status === 429) errMsg = 'Too many requests. Please wait a moment and try again.';
            if (errData.issues && Array.isArray(errData.issues) && errData.issues.length > 0) {
              const details = errData.issues.map((i: any) => `${i.path || 'field'}: ${i.message}`).join(', ');
              errMsg = `${errMsg} (${details})`;
            } else if (errData.fields && typeof errData.fields === 'object') {
              const details = Object.entries(errData.fields).map(([k, v]) => `${k}: ${v}`).join(', ');
              if (details) errMsg = `${errMsg} (${details})`;
            }
          } catch {
            errMsg = res.statusText;
          }
          if (errRequestId) console.error(`API error ${res.status} (${errCode || 'no code'}) requestId=${errRequestId}`);
          throw new ApiError(errMsg, { status: res.status, code: errCode, requestId: errRequestId, issues: errIssues });
        }

        // Populate memory cache on successful GET responses
        if (isGet) {
          try {
            const resClone = res.clone();
            const data = await resClone.json();
            if (requestCacheGeneration === this.cacheGeneration) this.setCache(url, data);
          } catch (e) {
            // If clone fails, read directly and return custom response
            try {
              const data = await res.json();
              if (requestCacheGeneration === this.cacheGeneration) this.setCache(url, data);
              return {
                ok: true,
                status: res.status,
                json: async () => data,
                text: async () => JSON.stringify(data),
                clone: () => ({
                  json: async () => data
                })
              } as any;
            } catch (errInner) { }
          }
        }

        return res;
      } finally {
        // Invalidate again after the write settles so GETs started during the
        // mutation cannot leave a pre-commit snapshot in the cache.
        if (isMutating) this.invalidateMutation(url);
        if (getLoaderTimer) clearTimeout(getLoaderTimer);
        if (loaderStarted) {
          this.activeRequests = Math.max(0, this.activeRequests - 1);
          DeviceEventEmitter.emit('global_loader', { isLoading: this.activeRequests > 0 });
        }
      }
    })();

    if (isGet && !hasCacheBust) {
      this.inFlightRequests.set(url, promise);
      try {
        return await promise;
      } finally {
        // An older request must not remove a newer request registered after
        // an invalidation cleared the previous in-flight entry.
        if (this.inFlightRequests.get(url) === promise) this.inFlightRequests.delete(url);
      }
    }

    return promise;
  }

  async requestJson<T = any>(path: string, options: RequestInit = {}): Promise<T> {
    const url = path.startsWith('http') ? path : `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
    const res = await this.request(url, options);
    return res.json();
  }

  // --- Auth ---
  async requestPasswordReset(email: string): Promise<{ message: string }> {
    return this.requestJson('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
  }

  async resetPassword(email: string, code: string, newPassword: string): Promise<{ message: string }> {
    return this.requestJson('/auth/reset-password', { method: 'POST', body: JSON.stringify({ email, code, newPassword }) });
  }

  async login(email: string, password: string): Promise<{ token?: string; refreshToken?: string; user?: any; mfaRequired?: boolean; mfaToken?: string }> {
    const res = await this.request(`${API_BASE}/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return res.json();
  }

  async getUsers(): Promise<any[]> {
    const res = await this.request(`${API_BASE}/auth/users`);
    return res.json();
  }

  async register(data: any): Promise<any> {
    const res = await this.request(`${API_BASE}/auth/register`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return res.json();
  }

  async updateUserPermissions(id: string, data: { role?: string; canAccessCash?: boolean }): Promise<any> {
    const res = await this.request(`${API_BASE}/auth/users/${id}`, {
      method: 'PUT',
      headers: { 'Idempotency-Key': createMutationKey(`user-update-${id}`) },
      body: JSON.stringify(data),
    });
    return res.json();
  }

  async deleteUser(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/auth/users/${id}`, {
      method: 'DELETE',
      headers: { 'Idempotency-Key': createMutationKey(`user-delete-${id}`) },
    });
    return res.json();
  }

  async getMe(): Promise<any> {
    const res = await this.request(`${API_BASE}/auth/me`);
    return res.json();
  }

  async getSystemSettings(): Promise<any> {
    const res = await this.request(`${API_BASE}/system/settings`);
    return res.json();
  }

  async updateSystemSettings(data: any): Promise<any> {
    const res = await this.request(`${API_BASE}/system/settings`, {
      method: 'PUT',
      headers: { 'Idempotency-Key': createMutationKey('system-settings-update') },
      body: JSON.stringify(data),
    });
    return res.json();
  }

  async getFirms(): Promise<any[]> { const res = await this.request(`${API_BASE}/auth/firms`); return res.json(); }
  async switchFirm(firmId: string): Promise<any> { const res = await this.request(`${API_BASE}/auth/firms/switch`, { method: 'POST', body: JSON.stringify({ firmId }) }); return res.json(); }

  async logout(refreshToken?: string): Promise<any> {
    const res = await this.request(`${API_BASE}/auth/logout`, { method: 'POST', body: JSON.stringify({ refreshToken }) });
    return res.json();
  }

  // --- MFA (TOTP) ---
  async setupMfa(): Promise<{ secret: string; qrCode: string; otpauthUrl: string }> {
    const res = await this.request(`${API_BASE}/auth/mfa/setup`, { method: 'POST' });
    return res.json();
  }

  async verifyMfaSetup(token: string): Promise<any> {
    const res = await this.request(`${API_BASE}/auth/mfa/verify-setup`, {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
    return res.json();
  }

  async verifyMfaLogin(mfaToken: string, totpCode: string): Promise<{ token: string; refreshToken?: string; user: any }> {
    const res = await this.request(`${API_BASE}/auth/mfa/verify`, {
      method: 'POST',
      body: JSON.stringify({ mfaToken, totpCode }),
    });
    return res.json();
  }

  async disableMfa(password: string, totpCode: string): Promise<any> {
    const res = await this.request(`${API_BASE}/auth/mfa/disable`, {
      method: 'POST',
      body: JSON.stringify({ password, totpCode }),
    });
    return res.json();
  }

  async adminDisableMfa(userId: string): Promise<any> {
    const res = await this.request(`${API_BASE}/auth/mfa/admin-disable/${userId}`, { method: 'PUT' });
    return res.json();
  }

  async getAuditLogs(search: string = '', page: number = 1, limit: number = 50, dateFrom?: string, dateTo?: string): Promise<any> {

    const params: Record<string, string> = {
      search,
      page: page.toString(),
      limit: limit.toString()
    };
    if (dateFrom) params.dateFrom = dateFrom;
    if (dateTo) params.dateTo = dateTo;
    const queryParams = new URLSearchParams(params);
    const res = await this.request(`${API_BASE}/system/audit-logs?${queryParams}`);
    return res.json();
  }

  async updateProfile(data: { name: string; email: string }): Promise<any> {
    const res = await this.request(`${API_BASE}/auth/update-profile`, {
      method: 'PUT',
      headers: { 'Idempotency-Key': createMutationKey('profile-update') },
      body: JSON.stringify(data),
    });
    return res.json();
  }

  async changePassword(data: { currentPassword: string; newPassword: string }): Promise<any> {
    const res = await this.request(`${API_BASE}/auth/change-password`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return res.json();
  }

  // --- Contacts ---
  async getContacts(search = '', stage = 'all', page?: number, limit?: number): Promise<any> {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (stage && stage !== 'all') params.append('stage', stage);
    if (page !== undefined) params.append('page', page.toString());
    if (limit !== undefined) params.append('limit', limit.toString());
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/contacts${query}`);
    const payload = await res.json();
    if (page === undefined || !Array.isArray(payload)) return payload;
    const normalized = normalizePaginatedArray(payload, page, limit || 50);
    const byStage: Record<string, { count: number; dealValue: number }> = {};
    payload.forEach((contact: any) => {
      const stage = String(contact.stage || 'new');
      if (!byStage[stage]) byStage[stage] = { count: 0, dealValue: 0 };
      byStage[stage].count += 1;
      byStage[stage].dealValue += Number(contact.dealValue || 0);
    });
    const totalPipeline = Object.entries(byStage).reduce((sum, [stage, value]) => sum + (stage !== 'won' && stage !== 'lost' ? value.dealValue : 0), 0);
    return { data: normalized.items, total: normalized.total, page: normalized.page, limit: normalized.limit, totalPages: normalized.totalPages, summary: { totalLeads: normalized.total, totalPipeline, wonTotal: byStage.won?.dealValue || 0, byStage } };
  }
  async getContact(id: string): Promise<Contact | null> {
    const res = await this.request(`${API_BASE}/contacts/${id}`);
    return res.json();
  }
  async createContact(data: Partial<Contact>): Promise<Contact> {
    const res = await this.request(`${API_BASE}/contacts`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('contact-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateContactStage(id: string, stage: string): Promise<Contact> {
    const res = await this.request(`${API_BASE}/contacts/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`contact-update-${id}`) }, body: JSON.stringify({ stage }) });
    return res.json();
  }
  async logInteraction(id: string, type: string, note: string): Promise<Contact> {
    const res = await this.request(`${API_BASE}/contacts/${id}/interactions`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`contact-interaction-${id}`) }, body: JSON.stringify({ type, note }) });
    return res.json();
  }
  async deleteContact(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/contacts/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`contact-delete-${id}`) } });
    return res.ok;
  }

  // --- Tasks ---
  async getTasks(filter = 'all'): Promise<Task[]> {
    const res = await this.request(`${API_BASE}/tasks?filter=${filter}`);
    return res.json();
  }
  async createTask(data: Partial<Task>): Promise<Task> {
    const res = await this.request(`${API_BASE}/tasks`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('task-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async toggleTask(id: string): Promise<Task> {
    const res = await this.request(`${API_BASE}/tasks/${id}/toggle`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`task-toggle-${id}`) } });
    return res.json();
  }
  async deleteTask(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/tasks/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`task-delete-${id}`) } });
    return res.ok;
  }

  // --- Dashboard ---
  async getStats(): Promise<DashboardStats> {
    const res = await this.request(`${API_BASE}/dashboard/stats`);
    return res.json();
  }
  async getActivities(): Promise<any[]> {
    const res = await this.request(`${API_BASE}/dashboard/activities`);
    return res.json();
  }
  async askAiAnalytics(prompt: string): Promise<any> {
    const res = await this.request(`${API_BASE}/analytics/ask`, { method: "POST", body: JSON.stringify({ prompt }) });
    return res.json();
  }


  // --- Customers ---
  async getCustomers(search = '', mode = 'all', page?: number, limit?: number, segment: 'all' | 'b2c' | 'b2b' | 'doctor' = 'all'): Promise<any> {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (mode && mode !== 'all') params.append('mode', mode);
    if (segment) params.append('segment', segment);
    if (page !== undefined) params.append('page', page.toString());
    if (limit !== undefined) params.append('limit', limit.toString());
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/customers${query}`);
    return res.json();
  }
  async getCustomer(id: string): Promise<Customer | null> {
    const res = await this.request(`${API_BASE}/customers/${id}`);
    return res.json();
  }
  async createCustomer(data: Partial<Customer>): Promise<Customer> {
    const res = await this.request(`${API_BASE}/customers`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('customer-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateCustomer(id: string, data: Partial<Customer>): Promise<Customer> {
    const res = await this.request(`${API_BASE}/customers/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`customer-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteCustomer(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/customers/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`customer-delete-${id}`) } });
    return res.ok;
  }

  // --- Vendors ---
  async getVendors(search = '', page?: number, limit?: number): Promise<any> {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (page !== undefined) params.append('page', page.toString());
    if (limit !== undefined) params.append('limit', limit.toString());
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/vendors${query}`);
    return res.json();
  }
  async getVendor(id: string): Promise<Vendor | null> {
    const res = await this.request(`${API_BASE}/vendors/${id}`);
    return res.json();
  }
  async createVendor(data: Partial<Vendor>): Promise<Vendor> {
    const res = await this.request(`${API_BASE}/vendors`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('vendor-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateVendor(id: string, data: Partial<Vendor>): Promise<Vendor> {
    const res = await this.request(`${API_BASE}/vendors/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`vendor-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteVendor(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/vendors/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`vendor-delete-${id}`) } });
    return res.ok;
  }
  async getVendorActivityTimeline(vendorId: string): Promise<{ events: Array<{ id: string; type: string; date: string; reference: string; detail: string; amount: number | null }>; counts: Record<string, number> }> {
    const res = await this.request(`${API_BASE}/purchase-orders/vendor-activity/${encodeURIComponent(vendorId)}`);
    return res.json();
  }
  async getSupplierScorecard(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-orders/supplier-scorecards/${id}`);
    return res.json();
  }

  async verifyGSTIN(gstin: string): Promise<{ companyName: string; billingAddress: string; state: string; placeOfSupply: string }> {
    const res = await this.request(`${API_BASE}/parties/verify-gstin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ gstin })
    });
    return res.json();
  }

  // --- Products ---
  async getProducts(search = '', vendorId: string | number = '', page?: number, limit?: number): Promise<any> {
    let actualVendorId = '';
    let actualPage = page;
    let actualLimit = limit;
    if (typeof vendorId === 'number') {
      actualLimit = page;
      actualPage = vendorId;
      actualVendorId = '';
    } else {
      actualVendorId = vendorId;
    }

    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (actualVendorId) params.append('vendorId', actualVendorId);
    if (actualPage !== undefined) params.append('page', actualPage.toString());
    if (actualLimit !== undefined) params.append('limit', actualLimit.toString());
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/products${query}`);
    const payload = await res.json();
    if (actualPage === undefined || !Array.isArray(payload)) return payload;
    const safePage = Math.max(1, actualPage);
    const safeLimit = Math.max(1, actualLimit || 50);
    const total = payload.length;
    const startIndex = (safePage - 1) * safeLimit;
    return { data: payload.slice(startIndex, startIndex + safeLimit), total, page: safePage, limit: safeLimit, totalPages: Math.max(1, Math.ceil(total / safeLimit)) };
  }
  async getProduct(id: string): Promise<Product | null> {
    const res = await this.request(`${API_BASE}/products/${id}`);
    return res.json();
  }
  async createProduct(data: Partial<Product>): Promise<Product> {
    const res = await this.request(`${API_BASE}/products`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('product-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateProduct(id: string, data: Partial<Product>): Promise<Product> {
    const res = await this.request(`${API_BASE}/products/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`product-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteProduct(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/products/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`product-delete-${id}`) } });
    return res.ok;
  }

  async updateProductPricing(id: string, data: { price?: number; discount?: number; discountLabel?: string; websitePromoActive?: boolean }): Promise<Product> {
    const res = await this.request(`${API_BASE}/products/${id}/pricing`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`product-pricing-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }


  async uploadProductImage(id: string, imageUri: string): Promise<Product> {
    const formData = new FormData();
    let cleanFilename = 'image.jpg';
    let mimeType = 'image/jpeg';

    if (imageUri.startsWith('data:')) {
      const match = imageUri.match(/^data:(image\/[a-zA-Z+.-]+);base64,/);
      if (match) {
        mimeType = match[1];
        const ext = mimeType.split('/')[1] || 'jpg';
        cleanFilename = `image.${ext}`;
      }
    } else {
      const filename = imageUri.split('/').pop() || 'image.jpg';
      cleanFilename = filename.split('?')[0];
      const ext = cleanFilename.split('.').pop() || 'jpg';
      mimeType = `image/${ext.toLowerCase() === 'png' ? 'png' : 'jpeg'}`;
    }

    if (Platform.OS === 'web') {
      const response = await fetch(imageUri);
      const blob = await response.blob();
      formData.append('image', blob, cleanFilename);
    } else {
      // Native React Native format
      formData.append('image', {
        uri: imageUri,
        name: cleanFilename,
        type: mimeType,
      } as any);
    }

    const headers: Record<string, string> = {};
    if (!this.authToken) {
      try { this.authToken = await authStorage.getItem('vp_crm_token'); } catch (e) { }
    }
    if (this.authToken) headers['Authorization'] = `Bearer ${this.authToken}`;

    this.activeRequests++;
    DeviceEventEmitter.emit('global_loader', { isLoading: true });

    try {
      const res = await fetch(`${API_BASE}/products/${id}/image`, {
        method: 'POST',
        body: formData,
        headers
      });
      if (!res.ok) {
        let errMsg = 'API Error';
        try {
          const errData = await res.json();
          errMsg = errData.error || errData.message || res.statusText;
            if (res.status === 429) errMsg = 'Too many requests. Please wait a moment and try again.';
        } catch { errMsg = res.statusText; }
        throw new Error(errMsg);
      }
      return await res.json();
    } finally {
      this.activeRequests = Math.max(0, this.activeRequests - 1);
      DeviceEventEmitter.emit('global_loader', { isLoading: this.activeRequests > 0 });
    }
  }

  async appendProductImage(id: string, imageUri: string): Promise<Product> {
    const formData = new FormData();
    let cleanFilename = 'image.jpg';
    let mimeType = 'image/jpeg';

    if (imageUri.startsWith('data:')) {
      const match = imageUri.match(/^data:(image\/[a-zA-Z+.-]+);base64,/);
      if (match) {
        mimeType = match[1];
        const ext = mimeType.split('/')[1] || 'jpg';
        cleanFilename = `image.${ext}`;
      }
    } else {
      const filename = imageUri.split('/').pop() || 'image.jpg';
      cleanFilename = filename.split('?')[0];
      const ext = cleanFilename.split('.').pop() || 'jpg';
      mimeType = `image/${ext.toLowerCase() === 'png' ? 'png' : 'jpeg'}`;
    }

    if (Platform.OS === 'web') {
      const response = await fetch(imageUri);
      const blob = await response.blob();
      formData.append('image', blob, cleanFilename);
    } else {
      // Native React Native format
      formData.append('image', {
        uri: imageUri,
        name: cleanFilename,
        type: mimeType,
      } as any);
    }

    const headers: Record<string, string> = {};
    if (!this.authToken) {
      try { this.authToken = await authStorage.getItem('vp_crm_token'); } catch (e) { }
    }
    if (this.authToken) headers['Authorization'] = `Bearer ${this.authToken}`;

    this.activeRequests++;
    DeviceEventEmitter.emit('global_loader', { isLoading: true });

    try {
      const res = await fetch(`${API_BASE}/products/${id}/image/append`, {
        method: 'POST',
        body: formData,
        headers
      });
      if (!res.ok) {
        let errMsg = 'API Error';
        try {
          const errData = await res.json();
          errMsg = errData.error || errData.message || res.statusText;
            if (res.status === 429) errMsg = 'Too many requests. Please wait a moment and try again.';
        } catch { errMsg = res.statusText; }
        throw new Error(errMsg);
      }
      return await res.json();
    } finally {
      this.activeRequests = Math.max(0, this.activeRequests - 1);
      DeviceEventEmitter.emit('global_loader', { isLoading: this.activeRequests > 0 });
    }
  }

  async deleteProductImage(id: string, imageUrl: string): Promise<Product> {
    const res = await this.request(`${API_BASE}/products/${id}/image/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': createMutationKey(`product-image-delete-${id}`)
      },
      body: JSON.stringify({ imageUrl })
    });
    return res.json();
  }


  // --- Challans ---
  async getChallans(search = "", modeFilter = "all", customerId?: string): Promise<Challan[]> {
    const params = new URLSearchParams({ search, mode: modeFilter, page: '1', limit: '200' });
    if (customerId) params.set('customerId', customerId);
    const res = await this.request(`${API_BASE}/challans?${params.toString()}`);
    const body = await res.json();
    return Array.isArray(body) ? body : (body.data || []);
  }
  async getChallansPage(
    search = "",
    modeFilter = "all",
    page = 1,
    limit = 30,
    filters: { challanType?: string; status?: string; inventoryPostingStatus?: string } = {}
  ): Promise<{ data: Challan[]; pagination: { page: number; limit: number; total: number; pages: number } }> {
    const params = new URLSearchParams({ search, mode: modeFilter, page: String(page), limit: String(limit) });
    if (filters.challanType) params.set('challanType', filters.challanType);
    if (filters.status) params.set('status', filters.status);
    if (filters.inventoryPostingStatus) params.set('inventoryPostingStatus', filters.inventoryPostingStatus);
    const res = await this.request(`${API_BASE}/challans?${params.toString()}`);
    const body = await res.json();
    return {
      data: Array.isArray(body) ? body : (body.data || []),
      pagination: body.pagination || { page, limit, total: Array.isArray(body) ? body.length : (body.data || []).length, pages: 1 },
    };
  }
  async getChallan(id: string): Promise<Challan | null> {
    const res = await this.request(`${API_BASE}/challans/${id}`);
    return res.json();
  }
  async createChallan(data: Partial<Challan>): Promise<Challan> {
    const res = await this.request(`${API_BASE}/challans`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('challan-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateChallan(id: string, data: Partial<Challan>): Promise<Challan> {
    const res = await this.request(`${API_BASE}/challans/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`challan-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async finalizeChallan(id: string): Promise<Challan> {
    const res = await this.request(`${API_BASE}/challans/${id}/finalize`, { method: 'PATCH', headers: { 'Idempotency-Key': `challan-finalize-${id}` } });
    return res.json();
  }
  async reverseChallan(id: string): Promise<Challan> {
    const res = await this.request(`${API_BASE}/challans/${id}/reverse`, { method: 'POST', headers: { 'Idempotency-Key': `challan-reverse-${id}` } });
    return res.json();
  }
  async convertChallanToInvoice(id: string, idempotencyKey?: string): Promise<{ message: string; invoice: Invoice; challan: Challan }> {
    const res = await this.request(`${API_BASE}/challans/${id}/convert`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey || createMutationKey(`challan-convert-${id}`) },
    });
    return res.json();
  }
  async deleteChallan(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/challans/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`challan-delete-${id}`) } });
    return res.ok;
  }

  // --- Inventories (Consolidated) ---
  async getInventories(search = ''): Promise<ConsolidatedInventory[]> {
    const res = await this.request(`${API_BASE}/inventories?search=${encodeURIComponent(search)}`);
    return res.json();
  }
  async getConsolidatedInventory(search?: string): Promise<ConsolidatedInventory[]>;
  async getConsolidatedInventory(search: string, page: number, limit: number): Promise<{ items: ConsolidatedInventory[]; total: number; page: number; limit: number; totalPages: number }>;
  async getConsolidatedInventory(search = '', page?: number, limit?: number): Promise<ConsolidatedInventory[] | { items: ConsolidatedInventory[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams({ search });
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const res = await this.request(`${API_BASE}/inventory-entries/consolidated?${params.toString()}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 50) : payload;
  }
  async getInventoryReconciliation(filters: { warehouseId?: string; productId?: string; limit?: number } = {}): Promise<any> {
    const params = new URLSearchParams();
    if (filters.warehouseId) params.set('warehouseId', filters.warehouseId);
    if (filters.productId) params.set('productId', filters.productId);
    if (filters.limit) params.set('limit', String(filters.limit));
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/inventory/reconciliation${query}`);
    return res.json();
  }
  async addStock(data: any, idempotencyKey?: string) {
    const res = await this.request(`${API_BASE}/inventory-entries`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('inventory-receipt') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateInventoryEntryMetadata(id: string, data: Pick<InventoryEntry, 'purchaseRate' | 'purchaseRateBasis'>): Promise<InventoryEntry> {
    const res = await this.request(`${API_BASE}/inventory-entries/${id}`, {
      method: 'PATCH',
      headers: { 'Idempotency-Key': createMutationKey(`inventory-cost-${id}`) },
      body: JSON.stringify(data)
    });
    return res.json();
  }
  async adjustStock(id: string, data: any, idempotencyKey?: string) {
    const res = await this.request(`${API_BASE}/inventory-entries/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey(`inventory-adjust-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }

  // --- Invoices ---
  async getSaleInvoices(search = '', mode = 'all', page?: number, limit?: number): Promise<any> {
    let url = `${API_BASE}/invoices/sales?search=${encodeURIComponent(search)}`;
    if (mode && mode !== 'all') url += `&mode=${encodeURIComponent(mode)}`;
    if (page !== undefined) url += `&page=${page}`;
    if (limit !== undefined) url += `&limit=${limit}`;
    const res = await this.request(url);
    return res.json();
  }
  async getPurchaseInvoices(search = '', mode = 'all', page?: number, limit?: number): Promise<any> {
    let url = `${API_BASE}/invoices/purchases?search=${encodeURIComponent(search)}`;
    if (mode && mode !== 'all') url += `&mode=${encodeURIComponent(mode)}`;
    if (page !== undefined) url += `&page=${page}`;
    if (limit !== undefined) url += `&limit=${limit}`;
    const res = await this.request(url);
    return res.json();
  }


  // --- Purchase orders ---
  async getPurchaseOrders(search: string = '', limit: number = 100): Promise<any[]> {
    const query = new URLSearchParams({ limit: String(limit) });
    if (search.trim()) query.set('search', search.trim());
    return this.requestJson(`/purchase-orders${query.toString() ? `?${query.toString()}` : ''}`);
  }

  async getPurchaseOrder(id: string): Promise<any> {
    return this.requestJson(`/purchase-orders/${encodeURIComponent(id)}`);
  }

  // --- Procurement requisitions and supplier quotations ---
  async getPurchaseRequisitions(params: { status?: string; department?: string; mine?: boolean; page?: number; limit?: number } = {}): Promise<any> {
    const query = new URLSearchParams();
    if (params.status) query.set('status', params.status);
    if (params.department) query.set('department', params.department);
    if (params.mine) query.set('mine', 'true');
    if (params.page !== undefined) query.set('page', String(params.page));
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    const suffix = query.toString() ? '?' + query.toString() : '';
    const res = await this.request(`${API_BASE}/purchase-requisitions${suffix}`);
    return res.json();
  }
  async createPurchaseRequisition(data: { department: string; justification: string; requiredByDate?: string | null; items: Array<{ itemType: 'raw_material' | 'finished_product'; rawMaterialId?: string; productId?: string; name: string; qtyRequested: number; unit: string; estimatedUnitPrice?: number | null }> }): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-requisitions`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('purchase-requisition-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async submitPurchaseRequisition(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-requisitions/${id}/submit`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`purchase-requisition-submit-${id}`) } });
    return res.json();
  }
  async approvePurchaseRequisition(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-requisitions/${id}/approve`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`purchase-requisition-approve-${id}`) } });
    return res.json();
  }
  async rejectPurchaseRequisition(id: string, reason: string): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-requisitions/${id}/reject`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`purchase-requisition-reject-${id}`) }, body: JSON.stringify({ reason }) });
    return res.json();
  }
  async getSupplierQuotations(requisitionId: string): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-requisitions/${requisitionId}/quotations`);
    return res.json();
  }
  async selectSupplierQuotation(requisitionId: string, quotationId: string, reviewNotes: string): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-requisitions/${requisitionId}/quotations/${quotationId}/select`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`supplier-quotation-select-${requisitionId}-${quotationId}`) }, body: JSON.stringify({ reviewNotes }) });
    return res.json();
  }

  async getRawMaterialQualitySpecifications(rawMaterialId?: string): Promise<any[]> {
    const suffix = rawMaterialId ? `?rawMaterialId=${encodeURIComponent(rawMaterialId)}` : '';
    const res = await this.request(`${API_BASE}/manufacturing/raw-material-quality-specifications${suffix}`);
    return res.json();
  }
  async createRawMaterialQualitySpecification(data: {
    rawMaterialId: string; pharmacopoeialStandard: string; monographReference?: string;
    specificationVersion: string; effectiveDate: string; tests: Array<{
      code: string; name: string; category?: string; specification: string;
      unit?: string; methodReference: string; mandatory?: boolean;
    }>; sourceNote?: string;
  }): Promise<any> {
    const res = await this.request(`${API_BASE}/manufacturing/raw-material-quality-specifications`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('raw-material-quality-spec-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async approveRawMaterialQualitySpecification(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/manufacturing/raw-material-quality-specifications/${id}/approve`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`raw-material-quality-spec-approve-${id}`) } });
    return res.json();
  }

  async getQuarantineLots(status?: string): Promise<any[]>;
  async getQuarantineLots(status: string | undefined, page: number, limit: number): Promise<{ items: any[]; total: number; page: number; limit: number; totalPages: number }>;
  async getQuarantineLots(status?: string, page?: number, limit?: number): Promise<any[] | { items: any[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/manufacturing/quarantine${query}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 50) : payload;
  }
  async registerQuarantineLot(data: {
    herbName: string; botanicalName?: string; batchNo: string; supplierName: string;
    qty: number; unit: string; expiryDate: string; rawMaterialId: string; rawMaterialEntryId: string;
  }): Promise<any> {
    const res = await this.request(`${API_BASE}/manufacturing/quarantine`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('quarantine-register') }, body: JSON.stringify(data) });
    return res.json();
  }
  async recordIncomingInspection(id: string, inspectionResults: Array<{
    testCode: string; testName: string; methodReference: string; specification: string;
    result: string; unit?: string; outcome: 'pass' | 'fail'; evidenceRef?: string;
  }>): Promise<any> {
    const res = await this.request(`${API_BASE}/manufacturing/quarantine/${id}/inspection`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`quarantine-inspection-${id}`) }, body: JSON.stringify({ inspectionResults }) });
    return res.json();
  }
  async disposeQuarantineLot(id: string, data: {
    quarantineStatus: 'released' | 'rejected'; testReportNo: string; remarks: string;
  }): Promise<any> {
    const res = await this.request(`${API_BASE}/manufacturing/quarantine/${id}/release`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`quarantine-release-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }

  async getGoodsReceivedNotes(params: { search?: string; status?: string; page?: number; limit?: number; poId?: string; vendorId?: string } = {}): Promise<{ items: any[]; page: number; limit: number; total: number; totalPages: number }> {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    if (params.page !== undefined) query.set('page', String(params.page));
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    if (params.poId) query.set('poId', params.poId);
    if (params.vendorId) query.set('vendorId', params.vendorId);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    const res = await this.request(`${API_BASE}/purchase-orders/grn${suffix}`);
    return res.json();
  }
  async getGoodsReceivedNote(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-orders/grn/${id}`);
    return res.json();
  }
  async verifyGoodsReceivedNote(id: string, data: { decision: 'verified' | 'rejected'; verificationNotes: string; rejectionReason?: string }): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-orders/grn/${id}/verify`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`grn-verify-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async getSupplierReturnsForGrn(id: string): Promise<any[]> {
    const res = await this.request(`${API_BASE}/purchase-orders/grn/${id}/supplier-returns`);
    return res.json();
  }
  async createSupplierReturnForGrn(id: string, data: { itemIndex: number; qty: number; reason: string; resolutionType: 'return_to_supplier' | 'replacement_requested' | 'debit_note_requested' }): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-orders/grn/${id}/supplier-returns`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`grn-supplier-return-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async reviewSupplierReturn(id: string, data: { decision: 'approved' | 'rejected'; reviewNotes: string; rejectionReason?: string }): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-orders/supplier-returns/${id}/approve`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`supplier-return-approve-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async dispatchSupplierReturn(id: string, dispatchRef: string): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-orders/supplier-returns/${id}/dispatch`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`supplier-return-dispatch-${id}`) }, body: JSON.stringify({ dispatchRef }) });
    return res.json();
  }
  async resolveSupplierReturn(id: string, data: { supplierReference: string; replacementBatchNo?: string; supplierDebitNoteDate?: string }): Promise<any> {
    const res = await this.request(`${API_BASE}/purchase-orders/supplier-returns/${id}/resolve`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`supplier-return-resolve-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }

  // No generic getInvoice as backend doesn't support it

  async createSaleInvoice(data: Partial<Invoice>): Promise<Invoice> {
    const res = await this.request(`${API_BASE}/invoices/sales`, { method: 'POST', body: JSON.stringify(data) });
    return res.json();
  }
  async createPurchaseInvoice(data: Partial<Invoice>): Promise<Invoice> {
    const res = await this.request(`${API_BASE}/invoices/purchases`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('purchase-invoice-create') }, body: JSON.stringify(data) });
    return res.json();
  }

  async updateInvoice(id: string, data: Partial<Invoice>): Promise<Invoice> {
    const res = await this.request(`${API_BASE}/invoices/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`invoice-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateSaleInvoice(id: string, data: Partial<Invoice>): Promise<Invoice> { return this.updateInvoice(id, data); }
  async updatePurchaseInvoice(id: string, data: Partial<Invoice>): Promise<Invoice> { return this.updateInvoice(id, data); }

  async finalizeSaleInvoice(id: string): Promise<Invoice> {
    const res = await this.request(`${API_BASE}/invoices/sales/${id}/finalize`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`sale-invoice-finalize-${id}`) } });
    return res.json();
  }
  async finalizePurchaseInvoice(id: string): Promise<Invoice> {
    const res = await this.request(`${API_BASE}/invoices/purchases/${id}/finalize`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`purchase-invoice-finalize-${id}`) } });
    return res.json();
  }

  async deleteSaleInvoice(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/invoices/sales/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`sale-invoice-delete-${id}`) } });
    return res.ok;
  }
  async deletePurchaseInvoice(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/invoices/purchases/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`purchase-invoice-delete-${id}`) } });
    return res.ok;
  }

  // --- Quotations ---
  async getQuotations(search = "", filter = "all", page?: number, limit?: number): Promise<Quotation[] | { items: Quotation[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams({ search, filter });
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const res = await this.request(`${API_BASE}/quotations?${params.toString()}`);
    const payload = await res.json();
    if (page === undefined || !Array.isArray(payload)) return payload;
    const filtered = filter && filter !== 'all' ? payload.filter((item: any) => item.mode === filter) : payload;
    return normalizePaginatedArray(filtered, page, limit || 25);
  }
  async getQuotation(id: string): Promise<Quotation | null> {
    const res = await this.request(`${API_BASE}/quotations/${id}`);
    return res.json();
  }
  async createQuotation(data: Partial<Quotation>): Promise<Quotation> {
    const res = await this.request(`${API_BASE}/quotations`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('quotation-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateQuotation(id: string, data?: Partial<Quotation>): Promise<Quotation> {
    if (!data) return this.request(`${API_BASE}/quotations/${id}/finalize`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`quotation-finalize-${id}`) } }).then(r => r.json());
    const res = await this.request(`${API_BASE}/quotations/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`quotation-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteQuotation(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/quotations/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`quotation-delete-${id}`) } });
    return res.ok;
  }
  async convertQuotationToChallan(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/quotations/${id}/convert-to-challan`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`quotation-convert-${id}`) } });
    return res.json();
  }

  // --- Credit / Debit Notes ---
  async getCreditNotes(search?: string, type?: string): Promise<CreditNote[]>;
  async getCreditNotes(
    search: string | undefined,
    type: string | undefined,
    pagination: { page: number; limit: number },
  ): Promise<{ items: CreditNote[]; total: number; page: number; limit: number; totalPages: number }>;
  async getCreditNotes(
    search?: string,
    type?: string,
    pagination?: { page: number; limit: number },
  ): Promise<CreditNote[] | { items: CreditNote[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (type && type !== 'all') params.set('type', type);
    if (pagination) {
      params.set('page', String(pagination.page));
      params.set('limit', String(pagination.limit));
    }
    const res = await this.request(`${API_BASE}/credit-notes?${params}`);
    return res.json();
  }
  async createCreditNote(data: Partial<CreditNote>): Promise<CreditNote> {
    const res = await this.request(`${API_BASE}/credit-notes`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('credit-note-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async finalizeCreditNote(id: string): Promise<CreditNote> {
    const res = await this.request(`${API_BASE}/credit-notes/${id}/finalize`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`credit-note-finalize-${id}`) } });
    return res.json();
  }
  async cancelCreditNote(id: string): Promise<CreditNote> {
    const res = await this.request(`${API_BASE}/credit-notes/${id}/cancel`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`credit-note-cancel-${id}`) } });
    return res.json();
  }

  // --- Sales Returns ---
  async getSalesReturns(status = 'all', page = 1, limit = 25, search?: string): Promise<any> {
    const params = new URLSearchParams();
    if (status !== 'all') params.set('status', status);
    if (search?.trim()) params.set('search', search.trim());
    params.set('page', String(page));
    params.set('limit', String(limit));
    const res = await this.request(`${API_BASE}/sales-returns?${params.toString()}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 25) : payload;
  }
  async createSalesReturn(data: any, idempotencyKey?: string): Promise<any> {
    const res = await this.request(`${API_BASE}/sales-returns`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('sales-return') }, body: JSON.stringify(data) });
    return res.json();
  }
  async postSalesReturn(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/sales-returns/${id}/post`, { method: 'PATCH', headers: { 'Idempotency-Key': `sales-return-post-${id}` } });
    return res.json();
  }
  async dispositionSalesReturnItem(id: string, itemIndex: number, data: { disposition: 'approved' | 'rejected'; notes: string }): Promise<any> {
    const res = await this.request(`${API_BASE}/sales-returns/${id}/items/${itemIndex}/disposition`, { method: 'PATCH', headers: { 'Idempotency-Key': `sales-return-qc-${id}-${itemIndex}-${data.disposition}` }, body: JSON.stringify(data) });
    return res.json();
  }
  async reverseSalesReturn(id: string, reason: string): Promise<any> {
    const res = await this.request(`${API_BASE}/sales-returns/${id}/reverse`, { method: 'PATCH', headers: { 'Idempotency-Key': `sales-return-reverse-${id}` }, body: JSON.stringify({ reason }) });
    return res.json();
  }

  // --- GST Returns ---
  async getGstReturn(view: string, month: number, year: number): Promise<any> {
    const res = await this.request(`${API_BASE}/gst/${view}?month=${month}&year=${year}`);
    return res.json();
  }

  // --- Warehouses ---
  async getWarehouses(): Promise<Warehouse[]> {
    const res = await this.request(`${API_BASE}/warehouses`);
    return res.json();
  }
  async createWarehouse(data: Partial<Warehouse>): Promise<Warehouse> {
    const res = await this.request(`${API_BASE}/warehouses`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('warehouse-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateWarehouse(id: string, data: Partial<Warehouse>): Promise<Warehouse> {
    const res = await this.request(`${API_BASE}/warehouses/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`warehouse-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteWarehouse(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/warehouses/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`warehouse-delete-${id}`) } });
    return res.ok;
  }

  // --- Manufacturing Units ---
  async getManufacturingUnits(): Promise<ManufacturingUnit[]> {
    const res = await this.request(`${API_BASE}/manufacturing-units`);
    return res.json();
  }
  async createManufacturingUnit(data: Partial<ManufacturingUnit>): Promise<ManufacturingUnit> {
    const res = await this.request(`${API_BASE}/manufacturing-units`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('manufacturing-unit-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateManufacturingUnit(id: string, data: Partial<ManufacturingUnit>): Promise<ManufacturingUnit> {
    const res = await this.request(`${API_BASE}/manufacturing-units/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`manufacturing-unit-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteManufacturingUnit(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/manufacturing-units/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`manufacturing-unit-delete-${id}`) } });
    return res.ok;
  }

  // --- Social Media Integration ---
  async getSocialAccounts(): Promise<any[]> {
    const res = await this.request(`${API_BASE}/social/accounts`);
    return res.json();
  }
  async getSocialAuthUrl(): Promise<{ url: string }> {
    const res = await this.request(`${API_BASE}/social/auth-url`);
    return res.json();
  }
  async disconnectSocialAccount(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/social/accounts/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`social-account-disconnect-${id}`) } });
    return res.ok;
  }
  async publishSocialPost(platforms: string[], text: string, imageUrl?: string): Promise<{ results: any[]; errors: any[] }> {
    const res = await this.request(`${API_BASE}/social/publish`, {
      method: 'POST',
      headers: { 'Idempotency-Key': createMutationKey('social-publish') },
      body: JSON.stringify({ platforms, text, imageUrl }),
    });
    return res.json();
  }

  // --- Inventory Entries (Direct Stock adjustments) ---
  async getInventoryEntries(warehouseId?: string, search?: string, showZero?: boolean): Promise<InventoryEntry[]>;
  async getInventoryEntries(warehouseId: string | undefined, search: string, showZero: boolean, page: number, limit: number): Promise<{ items: InventoryEntry[]; total: number; page: number; limit: number; totalPages: number }>;
  async getInventoryEntries(warehouseId?: string, search = '', showZero = false, page?: number, limit?: number): Promise<InventoryEntry[] | { items: InventoryEntry[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams({ search });
    if (warehouseId && warehouseId !== 'all') params.set('warehouseId', warehouseId);
    if (showZero) params.set('showZero', 'true');
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const res = await this.request(`${API_BASE}/inventory-entries?${params.toString()}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 50) : payload;
  }
  async getFinishedGoodsExpiryAlerts(days = 30): Promise<{ alerts: ExpiryAlert[]; total: number; expiredCount: number; expiringSoonCount: number }> {
    const res = await this.request(`${API_BASE}/inventory-entries/expiry-alerts?days=${days}`);
    return res.json();
  }
  async createInventoryEntry(data: Partial<InventoryEntry>, idempotencyKey?: string): Promise<InventoryEntry> {
    const res = await this.request(`${API_BASE}/inventory-entries`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('inventory-entry') }, body: JSON.stringify(data) });
    return res.json();
  }
  async getRecentStockMovements(filters: { warehouseId?: string; productId?: string; limit?: number } = {}): Promise<{ items: StockLedger[]; total: number; limit: number }> {
    const params = new URLSearchParams();
    if (filters.warehouseId) params.set('warehouseId', filters.warehouseId);
    if (filters.productId) params.set('productId', filters.productId);
    if (filters.limit) params.set('limit', String(filters.limit));
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/inventory-entries/recent-movements${query}`);
    return res.json();
  }
  async getStockLedger(productId: string, warehouseId?: string, packing?: number, vendorId?: string, startDate?: string, endDate?: string): Promise<StockLedger[]> {
    let url = `${API_BASE}/inventory-entries/ledger/${productId}?`;
    const params = new URLSearchParams();
    if (warehouseId) params.append('warehouseId', warehouseId);
    if (packing) params.append('packing', packing.toString());
    if (vendorId) params.append('vendorId', vendorId);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    url += params.toString();
    const res = await this.request(url);
    return res.json();
  }

  // --- Payments ---
  async getPayments(partyId?: string, mode?: string, partyType?: string, type?: string, search?: string): Promise<Payment[]>;
  async getPayments(partyId: string | undefined, mode: string | undefined, partyType: string | undefined, type: string | undefined, search: string | undefined, page: number, limit: number): Promise<{ items: Payment[]; total: number; page: number; limit: number; totalPages: number; summary: { receive: number; make: number } }>;
  async getPayments(partyId?: string, mode?: string, partyType?: string, type?: string, search?: string, page?: number, limit?: number): Promise<Payment[] | { items: Payment[]; total: number; page: number; limit: number; totalPages: number; summary: { receive: number; make: number } }> {
    const params = new URLSearchParams();
    if (partyId) params.set('partyId', partyId);
    if (mode) params.set('mode', mode);
    if (partyType) params.set('partyType', partyType);
    if (type) params.set('type', type);
    if (search) params.set('search', search);
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/payments${query}`);
    const payload = await res.json();
    if (page === undefined || !Array.isArray(payload)) return payload;
    const summary = payload.reduce((totals: { receive: number; make: number }, payment: any) => {
      if (payment.type === 'receive') totals.receive += Number(payment.amount || 0);
      if (payment.type === 'make') totals.make += Number(payment.amount || 0);
      return totals;
    }, { receive: 0, make: 0 });
    return { ...normalizePaginatedArray(payload, page, limit || 50), summary };
  }
  async getBankReconciliationReview(): Promise<any> {
    const res = await this.request(`${API_BASE}/bank-reconciliations`);
    return res.json();
  }
  async verifyBankStatementLine(statementId: string, paymentId: string, reviewNotes: string): Promise<any> {
    const res = await this.request(`${API_BASE}/bank-reconciliations/${encodeURIComponent(statementId)}/match`, {
      method: 'PATCH',
      headers: { 'Idempotency-Key': createMutationKey('bank-statement-review') },
      body: JSON.stringify({ paymentId, reviewNotes }),
    });
    return res.json();
  }
  async markBankStatementException(statementId: string, reviewNotes: string): Promise<any> {
    const res = await this.request(`${API_BASE}/bank-reconciliations/${encodeURIComponent(statementId)}/review`, {
      method: 'PATCH',
      headers: { 'Idempotency-Key': createMutationKey('bank-statement-exception') },
      body: JSON.stringify({ decision: 'not_posted', reviewNotes }),
    });
    return res.json();
  }
  async getPaymentSummary(startDate: string, endDate: string): Promise<{ received: number; made: number }> {
    const params = new URLSearchParams({ startDate, endDate });
    const res = await this.request(`${API_BASE}/payments/summary?${params.toString()}`);
    return res.json();
  }
  async createPayment(data: Partial<Payment>, idempotencyKey?: string): Promise<Payment> {
    const res = await this.request(`${API_BASE}/payments`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('payment') }, body: JSON.stringify(data) });
    return res.json();
  }
  async deletePayment(id: string, reason = ''): Promise<boolean> {
    const res = await this.request(`${API_BASE}/payments/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': `payment-reversal-${id}` }, body: JSON.stringify({ reason }) });
    return res.ok;
  }

  // --- Product Queries ---
  async getQueries(): Promise<ProductQuery[]>;
  async getQueries(page: number, limit: number, search?: string, status?: string): Promise<{ items: ProductQuery[]; total: number; page: number; limit: number; totalPages: number; statusCounts: Record<string, number> }>;
  async getQueries(page?: number, limit?: number, search?: string, status?: string): Promise<ProductQuery[] | { items: ProductQuery[]; total: number; page: number; limit: number; totalPages: number; statusCounts: Record<string, number> }> {
    const params = new URLSearchParams();
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/queries${query}`);
    const payload = await res.json();
    if (page === undefined || !Array.isArray(payload)) return payload;
    const needle = (search || '').trim().toLowerCase();
    const searched = payload.filter((item: any) => !needle || [item.name, item.email, item.phone, item.productName, item.query].some(value => String(value || '').toLowerCase().includes(needle)));
    const statusCounts: Record<string, number> = { all: searched.length, pending: 0, contacted: 0, converted: 0, closed: 0 };
    searched.forEach((item: any) => { if (typeof item.status === 'string' && item.status in statusCounts && item.status !== 'all') statusCounts[item.status] += 1; });
    const filtered = status && status !== 'all' ? searched.filter((item: any) => item.status === status) : searched;
    return { ...normalizePaginatedArray(filtered, page, limit || 50), statusCounts };
  }
  async updateQueryStatus(id: string, status: string): Promise<ProductQuery> {
    const res = await this.request(`${API_BASE}/queries/${id}/status`, {
      method: 'PATCH',
      headers: { 'Idempotency-Key': createMutationKey(`product-query-status-${id}`) },
      body: JSON.stringify({ status })
    });
    return res.json();
  }
  async convertQueryToLead(id: string): Promise<{ message: string; lead: Contact; query: ProductQuery }> {
    const res = await this.request(`${API_BASE}/queries/${id}/convert`, {
      method: 'POST',
      headers: { 'Idempotency-Key': createMutationKey(`product-query-convert-${id}`) }
    });
    return res.json();
  }

  // --- E-commerce Orders ---
  async getOrders(page?: number, limit?: number, customerId?: string, status?: string): Promise<any> {
    const params = new URLSearchParams();
    if (page !== undefined) params.append('page', page.toString());
    if (limit !== undefined) params.append('limit', limit.toString());
    if (customerId) params.append('customerId', customerId);
    if (status) params.append('status', status);
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/orders${query}`);
    return res.json();
  }
  async updateOrderStatus(id: string, status: 'pending' | 'processing' | 'shipped' | 'delivered'): Promise<Order> {
    const res = await this.request(`${API_BASE}/orders/${id}/status`, {
      method: 'PATCH',
      headers: { 'Idempotency-Key': createMutationKey(`order-status-${id}`) },
      body: JSON.stringify({ status })
    });
    return res.json();
  }
  async updateOrderDetails(id: string, data: { name?: string; email?: string; phone?: string; shippingAddress?: string; status?: string; totalAmount?: number }): Promise<Order> {
    const res = await this.request(`${API_BASE}/orders/${id}`, {
      method: 'PUT',
      headers: { 'Idempotency-Key': createMutationKey(`order-update-${id}`) },
      body: JSON.stringify(data)
    });
    return res.json();
  }
  // --- Leads ---
  async getLeads(search = '', stage = 'all', page?: number, limit?: number): Promise<any> {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (stage && stage !== 'all') params.append('stage', stage);
    if (page !== undefined) params.append('page', page.toString());
    if (limit !== undefined) params.append('limit', limit.toString());
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/leads${query}`);
    return res.json();
  }

  // --- Raw Materials ---
  async getRawMaterials(warehouseId?: string, simple?: boolean, search?: string, page?: number, limit?: number): Promise<any> {
    const params = new URLSearchParams();
    if (warehouseId) params.set('warehouseId', warehouseId);
    if (simple) params.set('simple', 'true');
    if (search) params.set('search', search);
    if (page !== undefined) params.set('page', page.toString());
    if (limit !== undefined) params.set('limit', limit.toString());
    const qs = params.toString();
    const url = qs ? `${API_BASE}/raw-materials?${qs}` : `${API_BASE}/raw-materials`;
    const res = await this.request(url);
    return res.json();
  }
  async getRawMaterialExpiryAlerts(): Promise<RawMaterialEntry[]> {
    const res = await this.request(`${API_BASE}/raw-materials/expiry-alerts`);
    return res.json();
  }
  async createRawMaterial(data: Partial<RawMaterial>): Promise<RawMaterial> {
    const res = await this.request(`${API_BASE}/raw-materials`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('raw-material-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateRawMaterial(id: string, data: Partial<RawMaterial>): Promise<RawMaterial> {
    const res = await this.request(`${API_BASE}/raw-materials/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`raw-material-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteRawMaterial(id: string): Promise<{ success: boolean; message?: string }> {
    const res = await this.request(`${API_BASE}/raw-materials/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`raw-material-delete-${id}`) } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to delete raw material');
    }
    return { success: true, message: data.message };
  }

  // --- Raw Material Entries ---
  async getRawMaterialEntries(): Promise<RawMaterialEntry[]>;
  async getRawMaterialEntries(page: number, limit: number, eligibleForQuarantine?: boolean): Promise<{ items: RawMaterialEntry[]; total: number; page: number; limit: number; totalPages: number }>;
  async getRawMaterialEntries(page?: number, limit?: number, eligibleForQuarantine = false): Promise<RawMaterialEntry[] | { items: RawMaterialEntry[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams();
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    if (eligibleForQuarantine) params.set('eligibleForQuarantine', 'true');
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/raw-materials/entries${query}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 50) : payload;
  }
  async inwardRawMaterial(data: { rawMaterialId: string; batchNo: string; qty: number; purchaseRate: number; vendorId?: string; vendorName?: string; expiryDate?: string }, idempotencyKey?: string): Promise<RawMaterialEntry> {
    const res = await this.request(`${API_BASE}/raw-materials/entries`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('raw-material-entry') }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteRawMaterialEntry(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/raw-materials/entries/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`raw-material-entry-delete-${id}`) } });
    return res.ok;
  }

  async adjustRawMaterialStock(id: string, newStockLevel: number, reason: string, idempotencyKey?: string): Promise<any> {
    const res = await this.request(`${API_BASE}/raw-materials/${id}/adjust-stock`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey || createMutationKey(`raw-material-adjust-${id}`) },
      body: JSON.stringify({ newStockLevel, reason })
    });
    return res.json();
  }

  // --- Bill of Materials (BOM) ---
  async getBOMs(page?: number, limit?: number): Promise<any> {
    const params = new URLSearchParams();
    if (page !== undefined) params.append('page', page.toString());
    if (limit !== undefined) params.append('limit', limit.toString());
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/bom${query}`);
    return res.json();
  }
  async getBOMForProduct(productId: string): Promise<BillOfMaterials | null> {
    try {
      const res = await this.request(`${API_BASE}/bom/${productId}`);
      return res.json();
    } catch {
      return null;
    }
  }
  async configureBOM(data: { productId: string; batchYieldSize: number; ingredients: { rawMaterialId: string; qtyRequired: number; itemType?: string; stageName?: string }[]; isActive?: boolean; productionNotes?: string; overheadCost?: number; stages?: any[]; defaultProductionType?: string; defaultJobWorkMode?: string; defaultPackagingMode?: string; defaultJobWorkerId?: string | null; recipeName?: string; isDefault?: boolean }): Promise<BillOfMaterials> {
    const res = await this.request(`${API_BASE}/bom`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`bom-create-${data.productId}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteBOM(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/bom/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`bom-delete-${id}`) } });
    return res.ok;
  }

  // --- Batch Production ---
  async getBatchProductions(page?: number, limit?: number, search?: string): Promise<any> {
    const params = new URLSearchParams();
    if (page !== undefined && limit !== undefined) {
      params.append('limit', limit.toString());
      params.append('skip', ((page - 1) * limit).toString());
    }
    if (search?.trim()) params.append('search', search.trim());
    const qs = params.toString();
    const url = qs ? `${API_BASE}/batch-productions?${qs}` : `${API_BASE}/batch-productions`;
    const res = await this.request(url);
    return res.json();
  }
  async startBatchProduction(data: { productId: string; plannedQty: number; batchNo: string; manufacturingUnitId: string; productionType?: string; jobWorkMode?: string; packagingMode?: string; jobWorkerId?: string | null; jobWorkerName?: string; jobWorkerChallanRef?: string; bomId?: string; plannedYields?: { productId: string; plannedQty: number; size?: string }[] }): Promise<BatchProduction> {
    const res = await this.request(`${API_BASE}/batch-productions`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('batch-production-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async getMaterialDispensings(id: string): Promise<any[]> {
    const res = await this.request(`${API_BASE}/batch-productions/${id}/dispensings`);
    return res.json();
  }
  async createMaterialDispensing(id: string, stageIndex: number, items: any[]): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${id}/dispensings`, {
      method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`material-dispensing-create-${id}`) }, body: JSON.stringify({ stageIndex, items })
    });
    return res.json();
  }
  async verifyMaterialDispensing(id: string, dispensingId: string, notes = ''): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${id}/dispensings/${dispensingId}/verify`, {
      method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`material-dispensing-verify-${id}-${dispensingId}`) }, body: JSON.stringify({ notes })
    });
    return res.json();
  }
  async advanceStage(id: string, stageIndex: number, data: { status?: string; notes?: string; completedBy?: string; lossReason?: string; actualYieldQty?: number; yields?: { productId: string; actualYieldQty: number; packing?: number; size?: string }[] }): Promise<BatchProduction> {
    const res = await this.request(`${API_BASE}/batch-productions/${id}/stage/${stageIndex}`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`batch-stage-update-${id}-${stageIndex}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async completeBatchProduction(id: string, data: { actualYieldQty: number; wasteQty?: number; wasteReason?: string; qcNotes: string; qcPassedBy: string; packing?: number; yields?: { productId: string; actualYieldQty: number; packing?: number; size?: string }[]; warehouseId: string; qcStatus?: string; organoleptic?: string; moistureContent?: number | null; ashValue?: number | null; pHValue?: number | null; disintegrationTime?: number | null; heavyMetals?: string; microbialLimit?: string; labReportRef?: string; jobWorkerCertificateRef?: string; coaDocumentRef?: string; jobWorkCharges?: number }): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${id}/complete`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`batch-complete-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async recordBatchQcTests(id: string, data: { qcSpecificationId?: string; tests: Array<{
    code: string; result?: string; numericResult?: number; status: 'pass' | 'fail'; remarks?: string;
  }> }): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${id}/qc-tests`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`batch-qc-tests-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async approveBatchQcDisposition(id: string, notes: string): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${id}/qc-approval`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`batch-qc-approval-${id}`) }, body: JSON.stringify({ notes }) });
    return res.json();
  }
  async releaseBatchProduction(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${id}/release`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`batch-release-${id}`) } });
    return res.json();
  }
  async cancelBatchProduction(id: string): Promise<BatchProduction> {
    const res = await this.request(`${API_BASE}/batch-productions/${id}/cancel`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`batch-cancel-${id}`) } });
    return res.json();
  }
  async getBatchGenealogy(id: string): Promise<BatchGenealogy> {
    const res = await this.request(`${API_BASE}/batch-productions/${id}/genealogy`);
    return res.json();
  }
  async getRawMaterialGenealogy(id: string): Promise<RawMaterialGenealogy> {
    const res = await this.request(`${API_BASE}/raw-materials/${id}/genealogy`);
    return res.json();
  }
  async searchGenealogy(query: string): Promise<{ type: 'batch' | 'material_batch'; data: any }> {
    const res = await this.request(`${API_BASE}/batch-productions/genealogy/search?q=${encodeURIComponent(query)}`);
    return res.json();
  }
  async traceBatch(batchNo: string): Promise<TraceResult> {
    const res = await this.request(`${API_BASE}/trace/${encodeURIComponent(batchNo)}`);
    return res.json();
  }
  async getRBACPermissions(): Promise<RBACPermissionsResponse> {
    const res = await this.request(`${API_BASE}/rbac/permissions`);
    return res.json();
  }
  async updateRolePermissions(role: string, permissions: string[], mfaPermissions?: string[]): Promise<RolePermissionConfig> {
    const res = await this.request(`${API_BASE}/rbac/permissions/${role}`, {
      method: 'PUT',
      headers: { 'Idempotency-Key': createMutationKey(`rbac-role-update-${role}`) },
      body: JSON.stringify({ permissions, mfaPermissions }),
    });
    return res.json();
  }
  async createRole(data: { role: string; permissions?: string[]; label?: string; description?: string }): Promise<RolePermissionConfig> {
    const res = await this.request(`${API_BASE}/rbac/permissions`, {
      method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`rbac-role-create-${data.role}`) }, body: JSON.stringify(data)
    });
    return res.json();
  }
  async deleteRole(role: string): Promise<{ message: string }> {
    const res = await this.request(`${API_BASE}/rbac/permissions/${encodeURIComponent(role)}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`rbac-role-delete-${role}`) } });
    return res.json();
  }
  async resetRolePermissions(role: string): Promise<RolePermissionConfig> {
    const res = await this.request(`${API_BASE}/rbac/permissions/${role}/reset`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`rbac-role-reset-${role}`) } });
    return res.json();
  }
  async getMyPermissions(): Promise<{ role: string; permissions: string[]; workspaceProfile?: string; workspacesEnabled?: boolean }> {
    const res = await this.request(`${API_BASE}/rbac/my-permissions`);
    return res.json();
  }
  async getWorkspaceRollout(): Promise<{ enabled: boolean; profiles: string[] }> {
    const res = await this.request(`${API_BASE}/rbac/workspaces`);
    return res.json();
  }
  async setWorkspaceRollout(data: { enabled: boolean; reason: string }): Promise<{ enabled: boolean; profiles: string[] }> {
    const res = await this.request(`${API_BASE}/rbac/workspaces`, {
      method: 'PUT',
      headers: { 'Idempotency-Key': createMutationKey(`rbac-workspaces-${data.enabled}`) },
      body: JSON.stringify(data),
    });
    return res.json();
  }
  async setRoleWorkspaceProfile(role: string, data: { workspaceProfile: string; reason: string }): Promise<RolePermissionConfig> {
    const res = await this.request(`${API_BASE}/rbac/workspace-profile/${encodeURIComponent(role)}`, {
      method: 'PUT',
      headers: { 'Idempotency-Key': createMutationKey(`rbac-workspace-profile-${role}-${data.workspaceProfile}`) },
      body: JSON.stringify(data),
    });
    return res.json();
  }
  async createPaymentOrder(invoiceId: string): Promise<PaymentOrderResponse> {
    const res = await this.request(`${API_BASE}/payments/gateway/create-order`, {
      method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`gateway-create-order-${invoiceId}`) }, body: JSON.stringify({ invoiceId })
    });
    return res.json();
  }
  async verifyPayment(data: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string; invoiceId: string }): Promise<PaymentVerifyResponse> {
    const res = await this.request(`${API_BASE}/payments/gateway/verify`, {
      method: 'POST', headers: { 'Idempotency-Key': `gateway-verify-${data.razorpay_payment_id}` }, body: JSON.stringify(data)
    });
    return res.json();
  }
  async getBatchLifecycleCockpit(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${encodeURIComponent(id)}/cockpit`);
    return res.json();
  }
  async getBMRReport(id: string): Promise<BMRReport> {
    const res = await this.request(`${API_BASE}/batch-productions/${id}/bmr-report`);
    return res.json();
  }
  async getQualitySpecifications(productId?: string): Promise<any[]> {
    const q = productId ? `?productId=${encodeURIComponent(productId)}` : '';
    const res = await this.request(`${API_BASE}/manufacturing/quality-specifications${q}`); return res.json();
  }
  async createQualitySpecification(data: any): Promise<any> {
    const res = await this.request(`${API_BASE}/manufacturing/quality-specifications`, { method:'POST', headers: { 'Idempotency-Key': createMutationKey('quality-specification-create') }, body:JSON.stringify(data) }); return res.json();
  }
  async approveQualitySpecification(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/manufacturing/quality-specifications/${id}/approve`, { method:'PATCH', headers: { 'Idempotency-Key': createMutationKey(`quality-specification-approve-${id}`) } }); return res.json();
  }
  async getManufacturingEquipment(): Promise<any[]> { const res=await this.request(`${API_BASE}/manufacturing/equipment`); return res.json(); }
  async createManufacturingEquipment(data: any): Promise<any> {
    const res = await this.request(`${API_BASE}/manufacturing/equipment`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('manufacturing-equipment-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async calibrateEquipment(id: string, data: any): Promise<any> {
    const res = await this.request(`${API_BASE}/manufacturing/equipment/${id}/calibrate`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`equipment-calibrate-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async getManufacturingDeviations(): Promise<any[]> { const res=await this.request(`${API_BASE}/manufacturing/deviations`); return res.json(); }
  async resolveManufacturingDeviation(id: string, data: { rootCause: string; correctiveAction: string; preventiveAction: string }): Promise<any> {
    const res = await this.request(`${API_BASE}/manufacturing/deviations/${id}/signoff`, {
      method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`manufacturing-deviation-resolve-${id}`) }, body: JSON.stringify({ status: 'resolved', ...data })
    });
    return res.json();
  }
  async verifyManufacturingDeviationClosure(id: string, data: { effectivenessCheck: string; effectivenessEvidenceRef: string }): Promise<any> {
    const res = await this.request(`${API_BASE}/manufacturing/deviations/${id}/verify-closure`, {
      method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`manufacturing-deviation-verify-${id}`) }, body: JSON.stringify(data)
    });
    return res.json();
  }
  async getStabilityStudies(): Promise<any[]> { const res=await this.request(`${API_BASE}/stability-studies`); return res.json(); }
  async getRecalls(): Promise<any[]> { const res=await this.request(`${API_BASE}/recalls`); return res.json(); }
  async getVendorQualifications(): Promise<any[]> { const res=await this.request(`${API_BASE}/vendor-qualifications`); return res.json(); }

  async getBatchCoA(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${id}/coa`);
    return res.json();
  }
  async getPharmacopoeia(search?: string, standard?: string, options?: { all?: boolean; page?: number; limit?: number }): Promise<any[]> {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (standard && standard !== 'all') params.set('standard', standard);
    if (options?.all) params.set('all', 'true');
    if (options?.page) params.set('page', String(options.page));
    if (options?.limit) params.set('limit', String(options.limit));
    const qs = params.toString();
    const url = qs ? `${API_BASE}/pharmacopoeia?${qs}` : `${API_BASE}/pharmacopoeia`;
    const res = await this.request(url);
    return res.json();
  }
  async lookupHerbDetails(name: string): Promise<any> {
    const res = await this.request(`${API_BASE}/raw-materials/botanical-lookup?name=${encodeURIComponent(name.trim())}`);
    return res.json();
  }

  async searchPharmacopoeia(query: string): Promise<any[]> {
    if (!query || !query.trim()) return [];
    const res = await this.request(`${API_BASE}/pharmacopoeia/search?q=${encodeURIComponent(query.trim())}`);
    return res.json();
  }
  async importPharmacopoeiaToRawMaterials(data: { monographId?: string; importAll?: boolean }): Promise<any> {
    const res = await this.request(`${API_BASE}/pharmacopoeia/import-to-raw-materials`, {
      method: 'POST', headers: { 'Idempotency-Key': createMutationKey('pharmacopoeia-import') }, body: JSON.stringify(data)
    });
    return res.json();
  }
  async getUnverifiedPharmacopoeia(): Promise<any[]> {
    const res = await this.request(`${API_BASE}/pharmacopoeia/unverified`);
    return res.json();
  }
  async verifyPharmacopoeia(id: string, data?: any): Promise<any> {
    const res = await this.request(`${API_BASE}/pharmacopoeia/${id}/verify`, {
      method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`pharmacopoeia-verify-${id}`) }, body: JSON.stringify(data || {})
    });
    return res.json();
  }
  async issueSampleToDoctor(data: { mrId: string; doctorId: string; productId: string; qty: number; unitCost?: number; date?: string }): Promise<any> {
    const res = await this.request(`${API_BASE}/medical-reps/sample-stock/issue-to-doctor`, {
      method: 'POST', headers: { 'Idempotency-Key': createMutationKey('sample-doctor') }, body: JSON.stringify(data)
    });
    return res.json();
  }
  async getDoctorSampleROI(doctorId: string): Promise<{ totalSampleCost: number; totalRxRevenue: number; roiRatio: number; invoiceCount: number }> {
    const res = await this.request(`${API_BASE}/doctors/${doctorId}/sample-roi`);
    return res.json();
  }
  async getMRSampleROI(mrId: string): Promise<{ mrId: string; mrName: string; doctorCount: number; totalSampleCost: number; totalRxRevenue: number; roiRatio: number; invoiceCount: number }> {
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/sample-roi`);
    return res.json();
  }
  async getTourPlanSuggestions(mrId: string, date: string, lat?: number, lng?: number): Promise<{ mrId: string; date: string; dayOfWeek: string; suggestedCount: number; doctors: any[] }> {
    const params = new URLSearchParams({ mrId, date });
    if (lat !== undefined) params.set('lat', lat.toString());
    if (lng !== undefined) params.set('lng', lng.toString());
    const res = await this.request(`${API_BASE}/medical-reps/tour-plans/suggest?${params}`);
    return res.json();
  }
  async getManufacturingAnalytics(from?: string, to?: string, snapshotDate?: string): Promise<ManufacturingAnalytics> {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (snapshotDate) params.set('snapshotDate', snapshotDate);
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/analytics/manufacturing${query}`);
    return res.json();
  }
  async getProductionMaterialConsumptionReconciliation(from?: string, to?: string, limit = 500): Promise<any> {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    params.set('limit', String(limit));
    const query = params.toString() ? '?' + params.toString() : '';
    const res = await this.request(API_BASE + '/batch-productions/reconciliation/material-consumption' + query);
    return res.json();
  }
  async getMaterialRequirementsPlan(): Promise<MrpResponse> {
    const res = await this.request(`${API_BASE}/analytics/material-requirements-plan`);
    return res.json();
  }
  async createProductionPlansFromMRP(productIds?: string[]): Promise<{ message: string; count: number; plans: any[] }> {
    const res = await this.request(`${API_BASE}/analytics/material-requirements-plan/create-production-plans`, {
      method: 'POST',
      headers: { 'Idempotency-Key': createMutationKey('mrp-create-production-plans') },
      body: JSON.stringify({ productIds })
    });
    return res.json();
  }

  async uploadFile(fileUri: string, filename = 'document.pdf'): Promise<{ name: string, url: string }> {
    let processedUri = fileUri;

    // Client-side image compression on web
    if (Platform.OS === 'web' && fileUri.startsWith('data:image/')) {
      try {
        processedUri = await new Promise<string>((resolve) => {
          const img = new Image();
          img.src = fileUri;
          img.onload = () => {
            let width = img.width;
            let height = img.height;
            const maxWidth = 1600;
            const maxHeight = 1600;

            if (width > height) {
              if (width > maxWidth) {
                height = Math.round((height * maxWidth) / width);
                width = maxWidth;
              }
            } else {
              if (height > maxHeight) {
                width = Math.round((width * maxHeight) / height);
                height = maxHeight;
              }
            }

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve(fileUri);

            ctx.drawImage(img, 0, 0, width, height);
            // Downscale and compress image to 70% quality JPEG
            resolve(canvas.toDataURL('image/jpeg', 0.7));
          };
          img.onerror = () => resolve(fileUri);
        });
      } catch (e) {
        console.warn('Failed to compress image client-side:', e);
      }
    }

    const formData = new FormData();
    let cleanFilename = filename;
    let mimeType = 'application/pdf';

    if (processedUri.startsWith('data:')) {
      const match = processedUri.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-+.]+);base64,/);
      if (match) {
        mimeType = match[1];
        const ext = mimeType.split('/')[1] || 'pdf';
        cleanFilename = filename.endsWith('.pdf') ? `document.${ext}` : filename;
      }
    } else {
      const fname = processedUri.split('/').pop() || filename;
      cleanFilename = fname.split('?')[0];
      const ext = cleanFilename.split('.').pop() || 'pdf';
      mimeType = ext.toLowerCase() === 'pdf' ? 'application/pdf' : `image/${ext.toLowerCase() === 'png' ? 'png' : 'jpeg'}`;
    }

    if (Platform.OS === 'web') {
      const response = await fetch(processedUri);
      const blob = await response.blob();
      formData.append('file', blob, cleanFilename);
    } else {
      formData.append('file', {
        uri: processedUri,
        name: cleanFilename,
        type: mimeType,
      } as any);
    }

    const headers: Record<string, string> = {};
    if (!this.authToken) {
      try { this.authToken = await authStorage.getItem('vp_crm_token'); } catch (e) { }
    }
    if (this.authToken) headers['Authorization'] = `Bearer ${this.authToken}`;

    this.activeRequests++;
    DeviceEventEmitter.emit('global_loader', { isLoading: true });

    try {
      const res = await fetch(`${API_BASE}/system/upload`, {
        method: 'POST',
        body: formData,
        headers
      });
      if (!res.ok) {
        let errMsg = 'File upload failed';
        try {
          const errData = await res.json();
          errMsg = errData.error || errData.message || res.statusText;
            if (res.status === 429) errMsg = 'Too many requests. Please wait a moment and try again.';
        } catch { errMsg = res.statusText; }
        throw new Error(errMsg);
      }
      return await res.json();
    } finally {
      this.activeRequests = Math.max(0, this.activeRequests - 1);
      DeviceEventEmitter.emit('global_loader', { isLoading: this.activeRequests > 0 });
    }
  }

  async addDocument(type: 'batch' | 'invoice' | 'challan', id: string, doc: { name: string, url: string }): Promise<any> {
    const route = type === 'batch' ? 'batch-productions' : type === 'invoice' ? 'invoices' : 'challans';
    const res = await this.request(`${API_BASE}/${route}/${id}/documents`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': createMutationKey(`document-add-${type}-${id}`) },
      body: JSON.stringify(doc)
    });
    return res.json();
  }

  async deleteDocument(type: 'batch' | 'invoice' | 'challan', id: string, url: string): Promise<any> {
    const route = type === 'batch' ? 'batch-productions' : type === 'invoice' ? 'invoices' : 'challans';
    const res = await this.request(`${API_BASE}/${route}/${id}/documents`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': createMutationKey(`document-delete-${type}-${id}`) },
      body: JSON.stringify({ url })
    });
    return res.json();
  }

  async getReceivableAgeing(page?: number, limit?: number, from?: string, to?: string): Promise<{ summary: { notDue?: number; b0_30: number; b31_60: number; b61_90: number; b90_plus: number; totalOutstanding?: number }; customers: any[]; total?: number; page?: number; limit?: number; totalPages?: number }> {
    const params = new URLSearchParams();
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/payments/ageing${query}`);
    return res.json();
  }

  async allocatePayment(paymentId: string, allocations: Array<{ invoiceId: string, amount: number }>, idempotencyKey?: string): Promise<any> {
    const res = await this.request(`${API_BASE}/payments/allocate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey || createMutationKey(`payment-allocation-${paymentId}`) },
      body: JSON.stringify({ paymentId, allocations })
    });
    return res.json();
  }

  async getGstFilingStatus(period: string, returnType: 'gstr1' | 'gstr3b'): Promise<any> {
    const res = await this.request(`${API_BASE}/gst/filing-status?period=${period}&returnType=${returnType}`);
    return res.json();
  }

  async recordGstFiling(payload: { period: string, returnType: 'gstr1' | 'gstr3b', arn: string, url?: string, name?: string }): Promise<any> {
    const res = await this.request(`${API_BASE}/gst/filing-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': createMutationKey('gst-filing-record') },
      body: JSON.stringify(payload)
    });
    return res.json();
  }

  // --- Complaints & Returns ---
  async getComplaints(status = 'all', type = 'all', search = '', page?: number, limit?: number): Promise<Complaint[] | { items: Complaint[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams({ status, type, search });
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const res = await this.request(`${API_BASE}/complaints?${params.toString()}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 25) : payload;
  }
  async createComplaint(data: Partial<Complaint>): Promise<Complaint> {
    const res = await this.request(`${API_BASE}/complaints`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('complaint-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateComplaint(id: string, data: Partial<Complaint>): Promise<Complaint> {
    const res = await this.request(`${API_BASE}/complaints/${id}`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`complaint-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteComplaint(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/complaints/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`complaint-delete-${id}`) } });
    return res.ok;
  }

  // --- Samples ---
  async getSamples(status = 'all', search = '', page?: number, limit?: number): Promise<Sample[] | { items: Sample[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams({ status, search });
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const res = await this.request(`${API_BASE}/samples?${params.toString()}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 25) : payload;
  }
  async createSample(data: Partial<Sample>): Promise<Sample> {
    const res = await this.request(`${API_BASE}/samples`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('sample-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateSample(id: string, data: Partial<Sample>): Promise<Sample> {
    const res = await this.request(`${API_BASE}/samples/${id}`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`sample-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteSample(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/samples/${id}`, { method: 'DELETE' });
    return res.ok;
  }

  // --- Stock Movements ---
  async getStockMovements(params?: {
    direction?: string;
    type?: string;
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<StockMovement[] | { items: StockMovement[]; total: number; page: number; limit: number; totalPages: number }> {
    const q = new URLSearchParams();
    if (params?.direction) q.set('direction', params.direction);
    if (params?.type) q.set('type', params.type);
    if (params?.status) q.set('status', params.status);
    if (params?.search) q.set('search', params.search);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const res = await this.request(`${API_BASE}/stock-movements?${q.toString()}`);
    return res.json();
  }
  async getStockMovement(id: string): Promise<StockMovement> {
    const res = await this.request(`${API_BASE}/stock-movements/${id}`);
    return res.json();
  }
  // --- Sales Targets & Commission ---
  async getSalesTargets(month?: number, year?: number): Promise<SalesTarget[]> {
    let url = `${API_BASE}/sales-targets?`;
    if (month) url += `month=${month}&`;
    if (year) url += `year=${year}`;
    const res = await this.request(url);
    return res.json();
  }
  async setSalesTarget(data: Partial<SalesTarget>): Promise<SalesTarget> {
    const res = await this.request(`${API_BASE}/sales-targets`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('sales-target-set') }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteSalesTarget(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/sales-targets/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`sales-target-delete-${id}`) } });
    return res.ok;
  }
  async getCommissionReport(month?: number, year?: number, commissionRate = 5): Promise<CommissionReport> {
    let url = `${API_BASE}/sales-targets/commission?commissionRate=${commissionRate}`;
    if (month) url += `&month=${month}`;
    if (year) url += `&year=${year}`;
    const res = await this.request(url);
    return res.json();
  }

  // --- Dispatches ---
  async getDispatches(status = 'all', search = '', page?: number, limit?: number, from?: string, to?: string, event: 'dispatch' | 'delivery' | 'recorded' = 'dispatch'): Promise<Dispatch[] | { items: Dispatch[]; total: number; page: number; limit: number; totalPages: number; dispatchedChallanIds: string[]; statusCounts: Record<string, number> }> {
    const params = new URLSearchParams({ status, search, event });
    if (from && to) { params.set('from', from); params.set('to', to); }
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const res = await this.request(`${API_BASE}/dispatches?${params.toString()}`);
    const payload = await res.json();
    if (page === undefined || !Array.isArray(payload)) return payload;
    const statusCounts: Record<string, number> = { dispatched: 0, in_transit: 0, delivered: 0, returned: 0 };
    payload.forEach((item: any) => { if (typeof item.status === 'string' && item.status in statusCounts) statusCounts[item.status] += 1; });
    const dispatchedChallanIds = Array.from(new Set(payload.map((item: any) => item.challanId?._id || item.challanId).filter(Boolean).map(String)));
    return { ...normalizePaginatedArray(payload, page, limit || 25), dispatchedChallanIds, statusCounts };
  }
  async createDispatch(data: Partial<Dispatch>, idempotencyKey?: string): Promise<Dispatch> {
    const res = await this.request(`${API_BASE}/dispatches`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('dispatch') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateDispatch(id: string, data: Partial<Dispatch>): Promise<Dispatch> {
    const res = await this.request(`${API_BASE}/dispatches/${id}`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`dispatch-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteDispatch(id: string): Promise<boolean> {
    const res = await this.request(`${API_BASE}/dispatches/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`dispatch-delete-${id}`) } });
    return res.ok;
  }
  async getDeadStock(): Promise<DeadStockItem[]>;
  async getDeadStock(page: number, limit: number): Promise<{ items: DeadStockItem[]; total: number; page: number; limit: number; totalPages: number }>;
  async getDeadStock(page?: number, limit?: number): Promise<DeadStockItem[] | { items: DeadStockItem[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams();
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/dispatches/dead-stock${query}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 50) : payload;
  }

  // ─── Doctor API Methods ───
  async getDoctors(search?: string, category?: string, assignedMrId?: string, page?: number, limit?: number): Promise<any> {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (category) params.set('category', category);
    if (assignedMrId) params.set('assignedMrId', assignedMrId);
    if (page !== undefined && page > 0) params.set('page', page.toString());
    if (limit !== undefined) params.set('limit', limit.toString());
    const res = await this.request(`${API_BASE}/doctors?${params}`);
    return res.json();
  }
  async submitDoctorForApproval(data: Partial<Doctor>): Promise<any> {
    const res = await this.request(`${API_BASE}/mr-governance/doctors`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('mr-doctor-nomination') }, body: JSON.stringify(data) });
    return res.json();
  }
  async getDoctorApprovalInbox(): Promise<any[]> {
    const res = await this.request(`${API_BASE}/mr-governance/approvals`);
    return res.json();
  }
  async getMyDoctorRequests(): Promise<any[]> {
    const res = await this.request(`${API_BASE}/mr-governance/my-doctor-requests`);
    return res.json();
  }
  async resubmitDoctorApproval(requestId: string, data: Partial<Doctor>): Promise<any> {
    const res = await this.request(`${API_BASE}/mr-governance/approvals/${requestId}/resubmit`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`doctor-resubmit-${requestId}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async decideDoctorApproval(requestId: string, decision: 'approve' | 'reject' | 'return', comments = ''): Promise<any> {
    const res = await this.request(`${API_BASE}/mr-governance/approvals/${requestId}/decision`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`doctor-approval-${requestId}-${decision}`) }, body: JSON.stringify({ decision, comments }) });
    return res.json();
  }
  async reviewDoctorDuplicate(requestId: string, outcome: 'distinct' | 'duplicate', comments: string): Promise<any> {
    const res = await this.request(`${API_BASE}/mr-governance/approvals/${requestId}/duplicate-review`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`doctor-duplicate-${requestId}`) }, body: JSON.stringify({ outcome, comments }) });
    return res.json();
  }
  async getDoctor(id: string): Promise<Doctor> {
    const res = await this.request(`${API_BASE}/doctors/${id}`);
    return res.json();
  }
  async createDoctor(data: Partial<Doctor>): Promise<Doctor> {
    const res = await this.request(`${API_BASE}/doctors`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('doctor-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateDoctor(id: string, data: Partial<Doctor>): Promise<Doctor> {
    const res = await this.request(`${API_BASE}/doctors/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`doctor-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteDoctor(id: string): Promise<void> {
    await this.request(`${API_BASE}/doctors/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`doctor-delete-${id}`) } });
  }
  async getDoctorEvents(): Promise<any[]> {
    const res = await this.request(`${API_BASE}/doctors/events`);
    return res.json();
  }
  async getDoctorMatrix(mrId?: string): Promise<any[]> {
    const params = new URLSearchParams();
    if (mrId) params.set('mrId', mrId);
    const res = await this.request(`${API_BASE}/doctors/matrix?${params}`);
    return res.json();
  }
  async getDoctorRxAnalytics(id: string): Promise<any> {
    const res = await this.request(`${API_BASE}/doctors/${id}/rx-analytics`);
    return res.json();
  }

  async getMrSampleStock(mrId: string): Promise<MrSampleStock[]> {
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/sample-stock`);
    return res.json();
  }
  async issueMrSampleStock(mrId: string, items: { productId: string; qty: number }[]): Promise<any> {
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/sample-stock/issue`, {
      method: 'POST',
      headers: { 'Idempotency-Key': createMutationKey(`sample-mr-${mrId}`) },
      body: JSON.stringify({ items })
    });
    return res.json();
  }

  // ─── Manufacturing Advanced API Methods ───
  async submitLabelReconciliation(batchId: string, items: any[]): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${batchId}/label-reconciliation`, {
      method: 'POST',
      headers: { 'Idempotency-Key': createMutationKey(`batch-label-reconciliation-${batchId}`) },
      body: JSON.stringify({ items })
    });
    return res.json();
  }
  async getLabelReconciliationReport(batchId: string): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${batchId}/label-reconciliation-report`);
    return res.json();
  }
  async getJobWorkSummary(): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/job-work-summary`);
    return res.json();
  }
  async dispatchJobWork(batchId: string, payload: any): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${batchId}/job-work/dispatch`, {
      method: 'POST',
      headers: { 'Idempotency-Key': createMutationKey(`batch-job-work-dispatch-${batchId}`) },
      body: JSON.stringify(payload)
    });
    return res.json();
  }
  async receiveJobWork(batchId: string, payload: any): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${batchId}/job-work/receive`, {
      method: 'POST',
      headers: { 'Idempotency-Key': createMutationKey(`batch-job-work-receive-${batchId}`) },
      body: JSON.stringify(payload)
    });
    return res.json();
  }
  async submitBmrDualEsign(batchId: string, stageIndex: number, payload: any): Promise<any> {
    const res = await this.request(`${API_BASE}/batch-productions/${batchId}/stages/${stageIndex}/dual-esign`, {
      method: 'POST',
      headers: { 'Idempotency-Key': createMutationKey(`batch-dual-esign-${batchId}-${stageIndex}`) },
      body: JSON.stringify(payload)
    });
    return res.json();
  }
  async getBatchComplaintClusters(): Promise<any> {
    const res = await this.request(`${API_BASE}/complaints/batch-clusters`);
    return res.json();
  }
  async getMrSalesPerformance(mrId: string): Promise<any> {
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/sales-performance`);
    return res.json();
  }
  async getTradeDiscountMatrix(): Promise<Record<string, number>> {
    const res = await this.request(`${API_BASE}/customer-pricing/trade-matrix`);
    return res.json();
  }
  async updateTradeDiscountMatrix(matrix: Record<string, number>): Promise<any> {
    const res = await this.request(`${API_BASE}/customer-pricing/trade-matrix`, {
      method: 'POST',
      headers: { 'Idempotency-Key': createMutationKey('trade-discount-matrix-update') },
      body: JSON.stringify(matrix)
    });
    return res.json();
  }

  // ─── MR API Methods ───
  async getSalesHierarchy(): Promise<any[]> {
    const res = await this.request(`${API_BASE}/mr-governance/hierarchy`);
    return res.json();
  }
  async updateSalesHierarchy(userId: string, data: { title: string; levelKey: string; levelOrder: number; parentUserId?: string | null; region?: string; zone?: string; territories?: string[] }): Promise<any> {
    const res = await this.request(`${API_BASE}/mr-governance/hierarchy/${userId}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`sales-hierarchy-${userId}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async transferMedicalRep(mrId: string, data: { territory?: string; territories?: string[]; reportingTo?: string | null; reason: string; doctorAssignments?: Array<{ doctorId: string; action: 'retain' | 'assign' | 'unassign'; targetMrId?: string }> }): Promise<any> {
    const res = await this.request(`${API_BASE}/mr-governance/mrs/${mrId}/transfer`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`mr-transfer-${mrId}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async getMRs(search?: string, active?: string, page?: number, limit?: number): Promise<MedicalRepresentative[] | { items: MedicalRepresentative[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (active !== undefined) params.set('active', active);
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const res = await this.request(`${API_BASE}/medical-reps?${params}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 25) : payload;
  }
  async createMR(data: Partial<MedicalRepresentative>): Promise<MedicalRepresentative> {
    const res = await this.request(`${API_BASE}/medical-reps`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('mr-create') }, body: JSON.stringify(data) });
    return res.json();
  }
  async getMR(id: string): Promise<MedicalRepresentative> {
    const res = await this.request(`${API_BASE}/medical-reps/${id}`);
    return res.json();
  }
  async updateMR(id: string, data: Partial<MedicalRepresentative>): Promise<MedicalRepresentative> {
    const res = await this.request(`${API_BASE}/medical-reps/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`mr-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteMR(id: string): Promise<void> {
    await this.request(`${API_BASE}/medical-reps/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`mr-delete-${id}`) } });
  }
  async getMrAssignments(mrId: string, entityType?: string, active: string = 'true', page?: number, limit?: number): Promise<MrAssignment[] | { items: MrAssignment[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams();
    if (entityType) params.set('entityType', entityType);
    params.set('active', active);
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/assignments?${params}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 25) : payload;
  }
  async createMrAssignment(mrId: string, data: Partial<MrAssignment>): Promise<MrAssignment> {
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/assignments`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`mr-assignment-create-${mrId}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateMrAssignment(id: string, data: Partial<MrAssignment>): Promise<MrAssignment> {
    const res = await this.request(`${API_BASE}/medical-reps/assignments/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`mr-assignment-update-${id}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async endMrAssignment(id: string): Promise<void> {
    await this.request(`${API_BASE}/medical-reps/assignments/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`mr-assignment-delete-${id}`) } });
  }

  async getMrAttendance(mrId: string, from?: string, to?: string, page?: number, limit?: number): Promise<MrDailyLog[] | { items: MrDailyLog[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/attendance?${params}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 50) : payload;
  }
  async mrCheckIn(mrId: string, data: { latitude?: number; longitude?: number; photo?: string; location?: string; startKmReading?: number }): Promise<MrDailyLog> {
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/checkin`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`mr-checkin-${mrId}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async mrCheckOut(mrId: string, data: { latitude?: number; longitude?: number; photo?: string; location?: string; endKmReading?: number }): Promise<MrDailyLog> {
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/checkout`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`mr-checkout-${mrId}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async getMrVisits(mrId: string, from?: string, to?: string, page?: number, limit?: number): Promise<MrVisit[] | { items: MrVisit[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/visits?${params}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 100) : payload;
  }
  async createMrVisit(mrId: string, data: Partial<MrVisit>): Promise<MrVisit> {
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/visits`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`mr-visit-create-${mrId}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async updateMrVisit(visitId: string, data: Partial<MrVisit>): Promise<MrVisit> {
    const res = await this.request(`${API_BASE}/medical-reps/visits/${visitId}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`mr-visit-update-${visitId}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async deleteMrVisit(visitId: string): Promise<void> {
    await this.request(`${API_BASE}/medical-reps/visits/${visitId}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`mr-visit-delete-${visitId}`) } });
  }
  async getAllMrVisits(mrId?: string, from?: string, to?: string): Promise<MrVisit[]> {
    const params = new URLSearchParams();
    if (mrId) params.set('mrId', mrId);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const res = await this.request(`${API_BASE}/medical-reps/visits/all?${params}`);
    return res.json();
  }
  async getMrExpenses(mrId: string, from?: string, to?: string, status?: string, page?: number, limit?: number): Promise<MrExpense[] | { items: MrExpense[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    if (status) params.set('status', status);
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/expenses?${params}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 100) : payload;
  }
  async createMrExpense(mrId: string, data: Partial<MrExpense>): Promise<MrExpense> {
    const res = await this.request(`${API_BASE}/medical-reps/${mrId}/expenses`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`mr-expense-create-${mrId}`) }, body: JSON.stringify(data) });
    return res.json();
  }
  async approveMrExpense(expenseId: string, status: 'approved' | 'rejected', rejectionReason?: string): Promise<MrExpense> {
    const res = await this.request(`${API_BASE}/medical-reps/expenses/${expenseId}/approve`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`mr-expense-approve-${expenseId}`) }, body: JSON.stringify({ status, rejectionReason }) });
    return res.json();
  }
  async reverseMrExpense(expenseId: string, reason: string, reference: string): Promise<MrExpense> {
    if (reason.trim().length < 10) throw new Error('A reversal reason of at least 10 characters is required');
    if (reference.trim().length < 4) throw new Error('A finance journal or settlement reference is required');
    const res = await this.request(`${API_BASE}/medical-reps/expenses/${expenseId}/reverse`, {
      method: 'PUT',
      headers: { 'Idempotency-Key': createMutationKey(`mr-expense-reverse-${expenseId}`) },
      body: JSON.stringify({ reason, reference })
    });
    return res.json();
  }
  async deleteMrExpense(expenseId: string, reason: string): Promise<void> {
    if (reason.trim().length < 10) throw new Error('A cancellation reason of at least 10 characters is required');
    await this.request(`${API_BASE}/medical-reps/expenses/${expenseId}`, {
      method: 'DELETE',
      headers: { 'Idempotency-Key': createMutationKey(`mr-expense-delete-${expenseId}`) },
      body: JSON.stringify({ reason })
    });
  }
  async getAllMrExpenses(from?: string, to?: string, status?: string): Promise<MrExpense[]> {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (status) params.set('status', status);
    const res = await this.request(`${API_BASE}/medical-reps/expenses/all?${params}`);
    return res.json();
  }
  async getMrDashboard(from?: string, to?: string, mrId?: string): Promise<MrDashboardSummary> {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (mrId) params.set('mrId', mrId);
    const res = await this.request(`${API_BASE}/medical-reps/dashboard/summary?${params}`);
    return res.json();
  }

  // ─── Campaigns ───
  async getCampaigns(search?: string, status?: string, platform?: string): Promise<Campaign[]>;
  async getCampaigns(search: string | undefined, status: string | undefined, platform: string | undefined, page: number, limit: number): Promise<{ items: Campaign[]; total: number; page: number; limit: number; totalPages: number }>;
  async getCampaigns(search?: string, status?: string, platform?: string, page?: number, limit?: number): Promise<Campaign[] | { items: Campaign[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    if (platform) params.set('platform', platform);
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/campaigns${query}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 50) : payload;
  }
  async getCampaign(id: string): Promise<Campaign> {
    const res = await this.request(`${API_BASE}/campaigns/${id}`);
    return res.json();
  }
  async createCampaign(data: Partial<Campaign>): Promise<Campaign> {
    const res = await this.request(`${API_BASE}/campaigns`, {
      method: 'POST', headers: { 'Idempotency-Key': createMutationKey('campaign-create') }, body: JSON.stringify(data)
    });
    return res.json();
  }
  async updateCampaign(id: string, data: Partial<Campaign>): Promise<Campaign> {
    const res = await this.request(`${API_BASE}/campaigns/${id}`, {
      method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`campaign-update-${id}`) }, body: JSON.stringify(data)
    });
    return res.json();
  }
  async launchCampaign(id: string): Promise<Campaign> {
    const res = await this.request(`${API_BASE}/campaigns/${id}/launch`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`campaign-launch-${id}`) } });
    return res.json();
  }
  async pauseCampaign(id: string): Promise<Campaign> {
    const res = await this.request(`${API_BASE}/campaigns/${id}/pause`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`campaign-pause-${id}`) } });
    return res.json();
  }
  async completeCampaign(id: string): Promise<Campaign> {
    const res = await this.request(`${API_BASE}/campaigns/${id}/complete`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`campaign-complete-${id}`) } });
    return res.json();
  }
  async deleteCampaign(id: string): Promise<void> {
    await this.request(`${API_BASE}/campaigns/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`campaign-delete-${id}`) } });
  }

  async getWorkspaceApprovalSummary(): Promise<{ counts: Record<string, number>; generatedAt: string; partial: boolean }> {
    const res = await this.request(`${API_BASE}/workspace/approval-summary`);
    return res.json();
  }

  async getWorkspaceApprovals(options: { type?: string; limit?: number } = {}): Promise<ApprovalQueue> {
    const params = new URLSearchParams();
    if (options.type) params.set('type', options.type);
    if (options.limit) params.set('limit', String(options.limit));
    params.set('_cb', String(Date.now()));
    return (await this.request(`${API_BASE}/workspace/approvals?${params.toString()}`)).json();
  }

  /** Sends a decision to the owning domain endpoint; that endpoint enforces authority, maker-checker and audit. */
  async decideApproval(item: ApprovalQueueItem, action: ApprovalAction, reason: string): Promise<any> {
    const res = await this.request(`${API_BASE}${action.path}`, {
      method: action.method,
      headers: { 'Idempotency-Key': createMutationKey(`approval-${item.sourceType}-${item.id}-${action.key}`) },
      body: JSON.stringify(buildDecisionBody(action, reason)),
    });
    return res.json();
  }

  // ─── Stock Transfers ───
  async getStockTransfers(): Promise<StockTransfer[]>;
  async getStockTransfers(page: number, limit: number): Promise<{ items: StockTransfer[]; total: number; page: number; limit: number; totalPages: number }>;
  async getStockTransfers(page?: number, limit?: number): Promise<StockTransfer[] | { items: StockTransfer[]; total: number; page: number; limit: number; totalPages: number }> {
    const params = new URLSearchParams();
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request(`${API_BASE}/inventory/transfers${query}`);
    const payload = await res.json();
    return page !== undefined ? normalizePaginatedArray(payload, page, limit || 50) : payload;
  }
  async createStockTransfer(data: Partial<StockTransfer>): Promise<StockTransfer> {
    const res = await this.request(`${API_BASE}/inventory/transfers`, {
      method: 'POST', headers: { 'Idempotency-Key': createMutationKey('stock-transfer-create') }, body: JSON.stringify(data)
    });
    return res.json();
  }
  async approveStockTransfer(id: string): Promise<StockTransfer> {
    const res = await this.request(`${API_BASE}/inventory/transfers/${id}/approve`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`stock-transfer-approve-${id}`) } });
    return res.json();
  }
  async rejectStockTransfer(id: string, reason?: string): Promise<StockTransfer> {
    const res = await this.request(`${API_BASE}/inventory/transfers/${id}/reject`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`stock-transfer-reject-${id}`) }, body: JSON.stringify({ reason }) });
    return res.json();
  }
  async shipStockTransfer(id: string): Promise<StockTransfer> {
    const res = await this.request(`${API_BASE}/inventory/transfers/${id}/ship`, { method: 'PATCH', headers: { 'Idempotency-Key': `stock-transfer-ship-${id}` } });
    return res.json();
  }
  async receiveStockTransfer(id: string): Promise<StockTransfer> {
    const res = await this.request(`${API_BASE}/inventory/transfers/${id}/receive`, { method: 'PATCH', headers: { 'Idempotency-Key': `stock-transfer-receive-${id}` } });
    return res.json();
  }
  async cancelStockTransfer(id: string): Promise<StockTransfer> {
    const res = await this.request(`${API_BASE}/inventory/transfers/${id}/cancel`, { method: 'PATCH', headers: { 'Idempotency-Key': `stock-transfer-cancel-${id}` } });
    return res.json();
  }
}

export interface StockTransfer {
  _id?: string;
  transferNo: string;
  fromWarehouseId: string;
  fromWarehouseName: string;
  toWarehouseId: string;
  toWarehouseName: string;
  items: {
    productId: string;
    productName: string;
    qtyBoxes: number;
    packing: number;
    batchNo: string;
  }[];
  status: 'pending' | 'in_transit' | 'completed' | 'cancelled';
  notes?: string;
  createdBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  challanId?: string;
  challanNo?: string;
  shippedAt?: string;
  receivedAt?: string;
  cancelledAt?: string;
  createdAt?: string;
}

export * from './api/types';

export const api = new ApiClient();
