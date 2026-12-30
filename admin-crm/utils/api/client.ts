import { Platform } from 'react-native';
import { authStorage } from '../storage';
import { API_BASE, ApiError } from './core';
import * as appEvents from '../../utils/appEvents';
import { LIST_PAGE_LIMIT, rowsFrom, type PagedPayload } from './rows';
import { logger } from '../logger';

const REQUEST_TIMEOUT_MS = 30000;

// One body read, shared by every caller of a cacheable GET.
async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// A cache hit answers with the shape callers use (json/text/clone) rather than a
// real Response, whose body cannot be re-read by the next caller.
function cachedResponse(data: unknown): Response {
  const text = () => (typeof data === 'string' ? data : JSON.stringify(data));
  return {
    ok: true,
    status: 200,
    json: async () => JSON.parse(JSON.stringify(data)),
    text: async () => text(),
    clone: () => cachedResponse(data),
  } as unknown as Response;
}

async function toApiError(res: Response): Promise<ApiError> {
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
    if (Array.isArray(errData.issues) && errData.issues.length > 0) {
      const details = errData.issues.map((i: { path?: string; message?: string }) => `${i.path || 'field'}: ${i.message}`).join(', ');
      errMsg = `${errMsg} (${details})`;
    } else if (errData.fields && typeof errData.fields === 'object') {
      const details = Object.entries(errData.fields).map(([k, v]) => `${k}: ${v}`).join(', ');
      if (details) errMsg = `${errMsg} (${details})`;
    }
  } catch {
    errMsg = res.statusText;
  }
  if (errRequestId) logger.error(`API error ${res.status} (${errCode || 'no code'}) requestId=${errRequestId}`);
  return new ApiError(errMsg, { status: res.status, code: errCode, requestId: errRequestId, issues: errIssues });
}

// Write router -> the read routers whose cached lists it makes stale. Invalidation is by URL
// segment, so without this a screen that writes through one router keeps serving the other's
// cached list for the rest of its TTL.
const RELATED_CACHE_DOMAINS: Record<string, string[]> = {
  'sales-workflow': ['challans', 'orders', 'invoices', 'sales-returns'],
  challans: ['orders', 'invoices'],
  orders: ['challans', 'invoices'],
  invoices: ['orders', 'challans'],
  inventory: ['products', 'warehouses'],
  procurement: ['products', 'vendors'],
};

// Transport layer: auth token lifecycle, SWR cache, in-flight dedupe and the
// single fetch path every domain module calls through `this.request`.
export class ApiClient {
  authToken: string | null = null;
  private refreshInFlight: Promise<string | null> | null = null;

  async refreshAccessToken(): Promise<string | null> {
    if (this.refreshInFlight) return this.refreshInFlight;
    this.refreshInFlight = (async () => {
      try {
        const refreshToken = await authStorage.getItem('vp_crm_refresh_token');
        // Browsers keep the refresh token in an httpOnly cookie, so the body is
        // empty there and the browser sends the cookie itself.
        if (!refreshToken && Platform.OS !== 'web') return null;
        const base = API_BASE;
        const res = await this.fetchWithTimeout(`${base}/auth/refresh`, {
          method: 'POST',
          body: JSON.stringify(refreshToken ? { refreshToken } : {}),
        }, { 'Content-Type': 'application/json' });
        if (!res.ok) return null;
        const data = await res.json();
        if (data.token) { this.authToken = data.token; await authStorage.setItem('vp_crm_token', data.token); }
        if (data.refreshToken && Platform.OS !== 'web') await authStorage.setItem('vp_crm_refresh_token', data.refreshToken);
        return data.token || null;
      } catch { return null; } finally { this.refreshInFlight = null; }
    })();
    return this.refreshInFlight;
  }

  setToken(token: string | null) {
    // Never carry cached business data across sign-in/sign-out or account changes.
    if (this.authToken !== token) this.clearCache();
    this.authToken = token;
  }

  getAuthToken(): string {
    return this.authToken || '';
  }

  async checkConnection(): Promise<boolean> {
    try { const base = API_BASE.replace(/\/api\/?$/, ''); const res = await fetch(`${base}/api/health`, { method: 'GET' }); return res.ok; } catch { return false; }
  }

  activeRequests = 0;
  // Small in-memory SWR cache. Keep it bounded so a long admin session cannot
  // accumulate every URL ever visited. Socket events selectively invalidate it.
  private cacheStore: Map<string, { data: unknown; timestamp: number }> = new Map();
  // Prevent GETs started before an invalidation from repopulating stale cache entries.
  private cacheGeneration = 0;
  // Retain recently visited page data long enough for normal workspace switching.
  // Mutations and realtime socket events still invalidate affected domains immediately.
  private readonly cacheTTL = 45000;
  private readonly maxCacheEntries = 80;
  private inFlightRequests: Map<string, Promise<unknown>> = new Map();

  /** Bumped whenever cached business data is dropped; retention is keyed on it. */
  cacheEpoch() {
    return this.cacheGeneration;
  }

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
    // A write names its own router, but the document it creates is read from another one:
    // a quick sale answers under /sales-workflow and lands in the challan and order lists.
    for (const related of RELATED_CACHE_DOMAINS[firstSegment] || []) this.clearCache(related);
    // Dashboard aggregates depend on most business mutations. Invalidate only
    // those small, high-value aggregates rather than every cached endpoint.
    this.clearCache('/dashboard');
    this.clearCache('/activities');
  }

  private setCache(url: string, data: unknown) {
    if (this.cacheStore.has(url)) this.cacheStore.delete(url);
    this.cacheStore.set(url, { data, timestamp: Date.now() });
    while (this.cacheStore.size > this.maxCacheEntries) {
      const oldest = this.cacheStore.keys().next().value;
      if (oldest) this.cacheStore.delete(oldest); else break;
    }
  }

  // Every cacheable GET resolves to parsed data exactly once, so concurrent callers
  // share the payload instead of sharing a Response whose body can only be read once.
  async request(url: string, options: RequestInit = {}): Promise<Response> {
    if (!API_BASE) {
      throw new Error('API URL is not configured. Set EXPO_PUBLIC_API_URL, window.__CRM_CONFIG__.apiUrl, or the server URL under Profile > Server URL.');
    }
    const method = options.method || 'GET';
    const isGet = method.toUpperCase() === 'GET';
    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase());
    const hasCacheBust = url.includes('_cb=') || url.includes('_t=');
    const cacheable = isGet && !hasCacheBust;

    // SWR memory cache lookup
    if (cacheable) {
      const cached = this.cacheStore.get(url);
      if (cached && (Date.now() - cached.timestamp < this.cacheTTL)) {
        // Touch the entry so the Map doubles as a tiny LRU cache.
        this.cacheStore.delete(url);
        this.cacheStore.set(url, cached);
        return cachedResponse(cached.data);
      }
    }

    if (isMutating) {
      // Do not flush the entire cache for every write. Invalidate the affected
      // domain plus dashboard aggregates, preserving unrelated screen data.
      this.invalidateMutation(url);
    }

    if (cacheable) {
      const inFlight = this.inFlightRequests.get(url);
      if (inFlight) return cachedResponse(await inFlight);
    }

    const requestCacheGeneration = this.cacheGeneration;
    if (!cacheable) {
      return this.perform(url, options, { isGet, isMutating });
    }

    const dataPromise = this.perform(url, options, { isGet, isMutating })
      .then(response => readBody(response))
      .then(data => {
        if (requestCacheGeneration === this.cacheGeneration) this.setCache(url, data);
        return data;
      });
    this.inFlightRequests.set(url, dataPromise);
    try {
      return cachedResponse(await dataPromise);
    } finally {
      // An older request must not remove a newer request registered after
      // an invalidation cleared the previous in-flight entry.
      if (this.inFlightRequests.get(url) === dataPromise) this.inFlightRequests.delete(url);
    }
  }

  private async perform(url: string, options: RequestInit, flags: { isGet: boolean; isMutating: boolean }): Promise<Response> {
    const { isGet, isMutating } = flags;
    const headers = {
      ...(options.headers || {}),
      'Content-Type': 'application/json',
    } as Record<string, string>;

    if (!this.authToken) {
      try {
        this.authToken = await authStorage.getItem('vp_crm_token');
      } catch { /* fall through to an unauthenticated request */ }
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
      appEvents.emit('global_loader', { isLoading: this.activeRequests > 0 });
    };
    if (isMutating) startLoader();
    else if (isGet) getLoaderTimer = setTimeout(startLoader, 300);

    try {
      let res = await this.fetchWithTimeout(fetchUrl, options, headers);

      if (!res.ok && res.status === 401 && !url.includes('/auth/refresh') && !url.includes('/auth/login')) {
        const nextToken = await this.refreshAccessToken();
        if (nextToken) {
          headers['Authorization'] = `Bearer ${nextToken}`;
          res = await this.fetchWithTimeout(fetchUrl, options, headers);
          if (!res.ok) {
            if (res.status === 401) appEvents.emit('auth_error');
            else if (res.status === 403) appEvents.emit('auth_forbidden');
          }
        } else {
          appEvents.emit('auth_error');
        }
      } else if (!res.ok && res.status === 403) {
        appEvents.emit('auth_forbidden');
      }

      if (!res.ok) throw await toApiError(res);

      return res;
    } finally {
      // Invalidate again after the write settles so GETs started during the
      // mutation cannot leave a pre-commit snapshot in the cache.
      if (isMutating) this.invalidateMutation(url);
      if (getLoaderTimer) clearTimeout(getLoaderTimer);
      if (loaderStarted) {
        this.activeRequests = Math.max(0, this.activeRequests - 1);
        appEvents.emit('global_loader', { isLoading: this.activeRequests > 0 });
      }
    }
  }

  // A retry that hangs would leave the global loader spinning forever, so every
  // attempt carries its own abort timer.
  private async fetchWithTimeout(url: string, options: RequestInit, headers: Record<string, string>): Promise<Response> {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeout = setTimeout(() => controller?.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetch(url, {
        ...options,
        headers,
        credentials: 'include',
        ...(controller ? { signal: controller.signal } : {}),
      });
    } catch (netErr) {
      const error = netErr as { name?: string; message?: string };
      const message = error?.name === 'AbortError'
        ? 'The server took too long to respond. Please try again.'
        : `Connection Error: Unable to reach backend server (${error?.message || 'Network Failure'}). Please check your connection and try again.`;
      throw new Error(message);
    } finally {
      clearTimeout(timeout);
    }
  }

  async requestJson<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
    const url = path.startsWith('http') ? path : `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
    const res = await this.request(url, options);
    return res.json();
  }

  /** Every row behind a list route. Those routes cap `limit` at 100, so a picker that needs
   *  the whole table walks the pages instead of asking for `limit=500` and taking a 400. */
  async fetchAllRows<T>(path: string, key?: string, maxPages = 20): Promise<T[]> {
    const separator = path.includes('?') ? '&' : '?';
    const rows: T[] = [];
    for (let page = 1; page <= maxPages; page += 1) {
      const payload = await this.requestJson<PagedPayload<T>>(`${path}${separator}page=${page}&limit=${LIST_PAGE_LIMIT}`);
      if (Array.isArray(payload)) return rows.concat(payload);
      const batch = rowsFrom<T>(payload, key);
      rows.push(...batch);
      const totalPages = payload.totalPages ?? payload.pagination?.pages ?? 1;
      if (batch.length < LIST_PAGE_LIMIT || page >= totalPages) break;
    }
    return rows;
  }
}
