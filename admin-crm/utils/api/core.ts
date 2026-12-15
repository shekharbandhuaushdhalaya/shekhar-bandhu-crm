// Transport primitives shared by every API domain module.
import { Platform } from 'react-native';
import type { Paginated } from './types';
import { toPage, toRows, type ListEnvelope } from '../listEnvelope';
import Constants from 'expo-constants';
import * as appEvents from '../../utils/appEvents';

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

// Resolved once at import, but a build that cannot infer a host must not crash the
// module graph: the first request reports the same actionable message instead, and
// the operator can still repoint the build from Profile > Server URL.
export let API_BASE = (() => {
  try {
    return getBaseUrl();
  } catch {
    return '';
  }
})();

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
  appEvents.emit('api_base_url_changed', API_BASE);
}

export type NormalizedPage<T> = {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

export function createMutationKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Page a bare list response. Callers name the row type they expect
 * (`normalizePaginatedArray<Invoice>(payload, page, limit)`) because the body
 * arrives as `unknown`; a non-array response is already a page and passes through.
 */
export function normalizePaginatedArray<T>(value: unknown, page: number, limit: number): NormalizedPage<T> {
  if (!Array.isArray(value)) return value as NormalizedPage<T>;
  const safePage = Math.max(1, Number.parseInt(String(page), 10) || 1);
  const safeLimit = Math.max(1, Number.parseInt(String(limit), 10) || 50);
  const total = value.length;
  const start = (safePage - 1) * safeLimit;
  return { items: value.slice(start, start + safeLimit) as T[], total, page: safePage, limit: safeLimit, totalPages: Math.max(1, Math.ceil(total / safeLimit)) };
}

// List endpoints answer with a bare array when no page is requested and with one
// of three envelopes when one is; see utils/listEnvelope.ts. Callers narrow
// through these instead of guessing which shape came back.
export function unwrapList<T>(value: T[] | (Paginated<T> & object) | ListEnvelope<T>): T[] {
  return toRows(value as ListEnvelope<T>);
}

export function unwrapPage<T, E extends object = Record<string, never>>(
  value: T[] | (Paginated<T> & E) | ListEnvelope<T>,
  page = 1,
  limit = 50,
): Paginated<T> & Partial<E> {
  const extras = Array.isArray(value) ? {} : (value as Partial<E>);
  return { ...extras, ...toPage(value as ListEnvelope<T>, page, limit) } as Paginated<T> & Partial<E>;
}

export const getImageUrl = (imagePath: string | undefined): string => {
  if (!imagePath) return '';
  if (imagePath.startsWith('http') || imagePath.startsWith('data:')) return imagePath;
  const baseUrl = API_BASE.endsWith('/api') ? API_BASE.slice(0, -4) : API_BASE;
  const cleanPath = imagePath.startsWith('/') ? imagePath : `/${imagePath}`;
  return `${baseUrl}${cleanPath}`;
};


