import React from 'react';
import { usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { WorkspaceTabs } from './WorkspacePrimitives';
import { findNavigationGroup } from '../constants/routes';
import { isRouteAllowedForProfile } from '../utils/workspaceProfile';
import { useWorkspaceProfile } from '../utils/useWorkspaceProfile';
import { usePermission } from '../utils/permissions';

/**
 * The siblings of the page being read, as a pill row under its title.
 *
 * The rail carries one row per workspace, so a section's other pages live here
 * instead: same registry, same permission and profile guards as the rail, and
 * nothing to keep in sync by hand. Screens that already own a tab row for their
 * section pass `sectionNav={false}` to <Screen />.
 */
export function SectionNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { profile } = useWorkspaceProfile();
  const perm = usePermission();

  const group = findNavigationGroup(pathname);
  if (!group) return null;

  const pages = group.items.filter((item) => (
    // Entries that open a workspace tab share a path with their panel, so a pill
    // would point at a page the reader is already on.
    !item.params
    && isRouteAllowedForProfile(profile, item.path)
    && (!item.permission || perm.can(item.permission))
  ));
  if (pages.length < 2) return null;

  const current = pages.find((page) => pathname === page.path || pathname.startsWith(`${page.path}/`));

  return (
    <WorkspaceTabs
      variant="pill"
      accessibilityLabel={`${group.label} pages`}
      tabs={pages.map((page) => ({
        id: page.path,
        label: page.title,
        icon: page.icon as keyof typeof Ionicons.glyphMap,
      }))}
      value={current ? current.path : pages[0].path}
      onChange={(path) => router.push(path)}
    />
  );
}

export default SectionNav;
