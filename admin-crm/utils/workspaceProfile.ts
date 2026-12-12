import { APP_NAV_GROUPS, APP_ROUTES } from '../constants/routes';
import type { NavigationGroupMetadata, RouteMetadata } from '../constants/routes';

export type WorkspaceProfile = 'office' | 'mr' | 'factory' | 'accounts';

export const WORKSPACE_PROFILES: readonly WorkspaceProfile[] = ['office', 'mr', 'factory', 'accounts'];
export const DEFAULT_WORKSPACE_PROFILE: WorkspaceProfile = 'office';

export const WORKSPACE_HOME: Record<WorkspaceProfile, string> = {
  office: '/',
  accounts: '/accounts',
  mr: '/mr',
  factory: '/factory',
};

/** Accountants get the existing shell, ordered around finance work. */
const ACCOUNTS_GROUP_ORDER = ['finance', 'sales', 'purchasing', 'inventory', 'insights', 'approvals', 'settings'];

export function normalizeWorkspaceProfile(value: unknown): WorkspaceProfile {
  return typeof value === 'string' && (WORKSPACE_PROFILES as readonly string[]).includes(value)
    ? (value as WorkspaceProfile)
    : DEFAULT_WORKSPACE_PROFILE;
}

export function resolveHomePath(profile: WorkspaceProfile | null | undefined): string {
  return WORKSPACE_HOME[normalizeWorkspaceProfile(profile)];
}

export function normalizePath(pathname: string): string {
  const withoutQuery = String(pathname || '/').split('?')[0];
  const trimmed = withoutQuery.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export function findRouteForPath(pathname: string): RouteMetadata | undefined {
  const path = normalizePath(pathname);
  return APP_ROUTES
    .filter(route => !route.params)
    .filter(route => path === route.path || path.startsWith(`${route.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
}

/**
 * Office keeps every route, so nothing changes while the feature flag is off.
 * Any other profile only sees routes that explicitly list it; a route without
 * a `profiles` value stays office-only.
 */
export function isRouteAllowedForProfile(
  profile: WorkspaceProfile | null | undefined,
  pathname: string,
): boolean {
  const resolved = normalizeWorkspaceProfile(profile);
  if (resolved === 'office') return true;

  const path = normalizePath(pathname);
  if (path === '/') return resolved === 'accounts';

  const route = findRouteForPath(path);
  if (route) return Array.isArray(route.profiles) && route.profiles.includes(resolved);

  const home = WORKSPACE_HOME[resolved];
  return path === home || path.startsWith(`${home}/`);
}

/** MR and factory users belong to their own workspace; anything else sends them home. */
export function shouldRedirectToHome(
  profile: WorkspaceProfile | null | undefined,
  pathname: string,
): boolean {
  const resolved = normalizeWorkspaceProfile(profile);
  if (resolved === 'office' || resolved === 'accounts') return false;
  const home = WORKSPACE_HOME[resolved];
  const path = normalizePath(pathname);
  if (path === home || path.startsWith(`${home}/`)) return false;
  const route = findRouteForPath(path);
  return !route?.profiles?.includes(resolved);
}

export type ProfileNavigationGroup = NavigationGroupMetadata & { items: RouteMetadata[] };

export function navigationForProfile(
  profile: WorkspaceProfile | null | undefined,
  can: (permission: string) => boolean = () => true,
): ProfileNavigationGroup[] {
  const resolved = normalizeWorkspaceProfile(profile);
  if (resolved === 'mr' || resolved === 'factory') return [];
  if (resolved === 'office') return APP_NAV_GROUPS;

  return APP_NAV_GROUPS
    .map(group => ({
      ...group,
      items: group.items.filter(item => (
        isRouteAllowedForProfile(resolved, item.path)
        && (!item.permission || can(item.permission))
      )),
    }))
    .filter(group => group.items.length > 0)
    .sort((a, b) => ACCOUNTS_GROUP_ORDER.indexOf(a.key) - ACCOUNTS_GROUP_ORDER.indexOf(b.key));
}
