import { usePathname, useRouter } from 'expo-router';
import { View, StyleSheet } from 'react-native';
import { usePermission } from '../utils/permissions';
import { useTheme, useStyles } from '../utils/themeContext';
import { LightColors } from '../constants/theme';
import { APP_NAV_GROUPS } from '../constants/routes';
import { WorkspaceTabs } from './WorkspacePrimitives';

/**
 * Shared secondary navigation for related business pages.
 * Pages remain independent routes; this component only provides consistent
 * workspace-level navigation and permission-aware tab visibility.
 */
export default function WorkspaceNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  const { colors } = useTheme();
  const { can } = usePermission();
  const styles = useStyles(createStyles);

  const group = APP_NAV_GROUPS.find((candidate) =>
    candidate.key !== 'manufacturing' &&
    candidate.items.some((item) => pathname === item.path || pathname.startsWith(`${item.path}/`))
  );

  if (!group) return null;

  const activePath = group.routePaths.find((path) => pathname === path || pathname.startsWith(`${path}/`)) || pathname;

  const tabs = group.routePaths
    .map((path) => group.items.find((item) => item.path === path))
    .filter((item): item is (typeof group.items)[number] => !!item)
    .filter((item) => !item.permission || can(item.permission))
    .map((item) => ({
      id: item.path,
      label: item.title,
      icon: item.icon as any,
    }));

  if (tabs.length < 2) return null;

  return (
    <View style={styles.container} accessibilityRole="tablist" accessibilityLabel={group.label}>
      <WorkspaceTabs
        tabs={tabs}
        value={activePath}
        onChange={(path) => router.push(path as any)}
        accessibilityLabel={`${group.label} navigation`}
      />
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: {
    backgroundColor: colors.bg.secondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingTop: 0,
    paddingBottom: 0,
    minHeight: 44,
  },
});
