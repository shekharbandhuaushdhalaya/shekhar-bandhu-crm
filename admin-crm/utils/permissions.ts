import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import { APP_ROUTES } from '../constants/routes';
import type { Permission } from './permissionKeys';

export type PermissionStatus = 'loading' | 'ready' | 'error';

export interface PermissionSnapshot {
  status: PermissionStatus;
  /** Null until a list has been read. On failure the last good list is kept. */
  permissions: string[] | null;
}

const DEFAULT_RETRY_DELAYS_MS = [500, 1000, 2000];

export function permissionGrants(permissions: string[] | null, permission: Permission): boolean {
  if (!permissions) return false;
  return permissions.includes('*') || permissions.includes(permission);
}

function permissionGrantsAny(permissions: string[] | null, ...perms: Permission[]): boolean {
  if (!permissions) return false;
  return permissions.includes('*') || perms.some(p => permissions.includes(p));
}

function permissionGrantsAll(permissions: string[] | null, ...perms: Permission[]): boolean {
  if (!permissions) return false;
  return permissions.includes('*') || perms.every(p => permissions.includes(p));
}

// Only a rate limit or a server fault is worth another attempt. A 401 or 403 will
// answer the same way however often it is asked.
function retryable(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && (status === 429 || status >= 500);
}

// The API client does not surface response headers on ApiError today, so this reads a
// value only when an error carries one; otherwise the caller's schedule applies.
function retryAfterMs(error: unknown): number | null {
  const raw = (error as { retryAfter?: unknown } | null)?.retryAfter;
  const seconds = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return null;
  return seconds * 1000;
}

export interface PermissionStoreOptions {
  fetchPermissions: () => Promise<{ permissions: string[] }>;
  wait?: (ms: number) => Promise<void>;
  retryDelaysMs?: number[];
}

export interface PermissionStore {
  getSnapshot(): PermissionSnapshot;
  subscribe(listener: () => void): () => void;
  /** Reading rights is per person and per firm, so a new scope replaces the old answer. */
  setScope(scope: string): void;
  /** Re-read after a role change, keeping the current answer on screen while it runs. */
  refresh(): Promise<void>;
  /** The button behind the failure banner. */
  retry(): Promise<void>;
}

export function createPermissionStore({
  fetchPermissions,
  wait = ms => new Promise<void>(resolve => { setTimeout(resolve, ms); }),
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
}: PermissionStoreOptions): PermissionStore {
  let snapshot: PermissionSnapshot = { status: 'loading', permissions: null };
  const listeners = new Set<() => void>();
  let inFlight: Promise<void> | null = null;
  let scope = '';
  // Bumped whenever the scope changes, so an answer for the previous user or firm
  // cannot land on top of the new one.
  let generation = 0;

  function publish(next: PermissionSnapshot) {
    snapshot = next;
    listeners.forEach(listener => listener());
  }

  async function run(token: number) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        const result = await fetchPermissions();
        if (token !== generation) return;
        publish({ status: 'ready', permissions: result.permissions });
        return;
      } catch (error) {
        if (token !== generation) return;
        if (!retryable(error) || attempt >= retryDelaysMs.length) {
          publish({ status: 'error', permissions: snapshot.permissions });
          return;
        }
        const header = retryAfterMs(error);
        await wait(header ?? retryDelaysMs[Math.min(attempt, retryDelaysMs.length - 1)]);
        if (token !== generation) return;
      }
    }
  }

  // One read serves every caller: a second request while the first is in flight
  // joins it instead of adding another to the shared office IP.
  function start(): Promise<void> {
    if (inFlight) return inFlight;
    const token = generation;
    const promise = run(token);
    inFlight = promise;
    // A run for a replaced scope must not clear the handle of the run that replaced it.
    promise.finally(() => { if (inFlight === promise) inFlight = null; });
    return promise;
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setScope(next) {
      if (next === scope) return;
      scope = next;
      generation += 1;
      inFlight = null;
      publish({ status: 'loading', permissions: null });
      if (scope) void start();
    },
    refresh() {
      if (!scope) return Promise.resolve();
      return start();
    },
    retry() {
      if (!scope) return Promise.resolve();
      return start();
    },
  };
}

// A component that reads rights without a provider (a story, a unit test) stays
// loading rather than claiming the user has no rights.
export const PermissionContext = createContext<PermissionStore>(
  createPermissionStore({ fetchPermissions: async () => ({ permissions: [] }) }),
);

export type PermissionApi = {
  permissions: string[] | null;
  can: (permission: Permission) => boolean;
  hasAny: (...perms: Permission[]) => boolean;
  hasAll: (...perms: Permission[]) => boolean;
  status: PermissionStatus;
  retry: () => Promise<void>;
};

export function usePermission(): PermissionApi {
  const store = useContext(PermissionContext);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const permissions = snapshot.permissions;

  const can = useCallback((permission: Permission) => permissionGrants(permissions, permission), [permissions]);
  const hasAny = useCallback((...perms: Permission[]) => permissionGrantsAny(permissions, ...perms), [permissions]);
  const hasAll = useCallback((...perms: Permission[]) => permissionGrantsAll(permissions, ...perms), [permissions]);

  return { permissions, can, hasAny, hasAll, status: snapshot.status, retry: store.retry };
}

export interface AccessDenial {
  path: string;
  title: string;
  permission: Permission;
  permissionLabel: string;
}

// Resources that are acronyms, so a plain capital would read as a word ("Gst file").
const ACRONYMS = new Set(['gst', 'sms', 'tds', 'mfa', 'rbac', 'coa', 'grn', 'mrp', 'bom', 'pos', 'mr']);

/** "user:view" -> "User view", the words a person can repeat to an administrator. */
export function permissionLabel(permission: string): string {
  const [resource, action] = permission.split(':');
  const head = resource ? (ACRONYMS.has(resource) ? resource.toUpperCase() : resource.charAt(0).toUpperCase() + resource.slice(1)) : '';
  return [head, action].filter(Boolean).join(' ').replace(/[_:]+/g, ' ');
}

function routeForPath(pathname: string) {
  return APP_ROUTES
    .filter(route => !route.params)
    .filter(route => pathname === route.path || pathname.startsWith(`${route.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
}

/**
 * The page to show when a route the registry guards is not allowed. Null while the
 * list is still loading, on failure (a failed read must not look like a refusal) and
 * for routes the registry does not guard.
 */
export function accessDenialFor({
  pathname,
  status,
  permissions,
}: {
  pathname: string;
  status: PermissionStatus;
  permissions: string[] | null;
}): AccessDenial | null {
  if (status !== 'ready') return null;
  const route = routeForPath(pathname);
  if (!route?.permission) return null;
  if (permissionGrants(permissions, route.permission)) return null;
  return {
    path: route.path,
    title: route.title,
    permission: route.permission,
    permissionLabel: permissionLabel(route.permission),
  };
}
