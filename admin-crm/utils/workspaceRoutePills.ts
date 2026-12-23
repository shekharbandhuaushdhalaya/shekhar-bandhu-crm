/**
 * The pages of the workspace a route belongs to, as one scrolling row of pills.
 *
 * The sidebar answers "which workspace"; this answers "which page inside it".
 * Both read the same registry, so a page cannot exist in one and be missing from
 * the other — the drift the route test exists to catch.
 *
 * Pure on purpose: the rule that decides what is visible is the part worth
 * testing, and it must be testable without rendering.
 */
import { APP_NAV_GROUPS } from '../constants/routes';
import { isRouteAllowedForProfile, type WorkspaceProfile } from './workspaceProfile';
import type { Permission } from './permissionKeys';

export interface RoutePill {
  path: string;
  title: string;
  icon: string;
  activeIcon: string;
  params?: Record<string, string>;
}

export interface RoutePillBar {
  groupKey: string;
  groupLabel: string;
  visible: RoutePill[];
  /** Pages that did not fit; the row shows them behind "More". */
  overflow: RoutePill[];
  active: RoutePill | null;
}

export interface RoutePillFilters {
  can: (permission: Permission) => boolean;
  profile: WorkspaceProfile | null | undefined;
}

const normalize = (pathname: string): string => {
  const withoutQuery = String(pathname || '/').split('?')[0].replace(/\/+$/, '');
  return withoutQuery === '' ? '/' : withoutQuery;
};

const matches = (pathname: string, path: string): boolean =>
  pathname === path || pathname.startsWith(`${path}/`);

/**
 * The active page, deepest match first: `/invoices/sale` must beat `/invoices`.
 * In-page tabs (the manufacturing ones, for instance) are not pills: they share
 * their parent's route and are switched on the page itself.
 */
function activeOf(pathname: string, pills: RoutePill[]): RoutePill | null {
  const candidates = pills
    .filter(pill => !pill.params && matches(pathname, pill.path))
    .sort((a, b) => b.path.length - a.path.length);
  return candidates[0] ?? null;
}

/**
 * @param maxVisible how many pills fit before the rest fold into "More" — one
 *   fewer than the row can draw, because "More" is itself a pill.
 */
export function routePillsFor(
  pathname: string,
  filters: RoutePillFilters,
  maxVisible = Number.POSITIVE_INFINITY,
): RoutePillBar | null {
  const path = normalize(pathname);
  const group = APP_NAV_GROUPS.find(candidate => matches(path, candidate.defaultPath)
    || candidate.routePaths.some(routePath => matches(path, routePath)));
  if (!group) return null;

  const pills: RoutePill[] = group.items
    .filter(item => isRouteAllowedForProfile(filters.profile, item.path))
    .filter(item => !item.permission || filters.can(item.permission))
    .map(item => ({
      path: item.path,
      title: item.title,
      icon: item.icon,
      activeIcon: item.activeIcon || item.icon,
      params: item.params,
    }));
  if (pills.length === 0) return null;

  const active = activeOf(path, pills);
  // A lone page is not a menu; the title in the header already says where you are.
  if (pills.length < 2) return null;

  if (pills.length <= maxVisible) {
    return { groupKey: group.key, groupLabel: group.label, visible: pills, overflow: [], active };
  }
  const room = Math.max(1, maxVisible - 1);
  const visible = pills.slice(0, room);
  const overflow = pills.slice(room);
  // The page being read must never hide behind "More".
  if (active && overflow.includes(active)) {
    const displaced = visible[visible.length - 1];
    visible[visible.length - 1] = active;
    overflow.splice(overflow.indexOf(active), 1, displaced);
    overflow.sort((a, b) => pills.indexOf(a) - pills.indexOf(b));
  }
  return { groupKey: group.key, groupLabel: group.label, visible, overflow, active };
}
