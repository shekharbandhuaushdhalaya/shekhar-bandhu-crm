import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import { useRouter, usePathname, useGlobalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View, StyleSheet, ScrollView } from 'react-native';
import { memo, useState } from 'react';
import { useTheme, useStyles } from '../utils/themeContext';
import { usePermission } from '../utils/permissions';
import { LightColors, Spacing, Radius, Typography, ControlHeight, Semibold } from '../constants/theme';
import { APP_NAV_GROUPS, APP_ROUTES } from '../constants/routes';
import { isRouteAllowedForProfile } from '../utils/workspaceProfile';
import { useWorkspaceProfile } from '../utils/useWorkspaceProfile';
import { parseManufacturingTab } from '../constants/manufacturingTabs';

export const SIDEBAR_WIDTH = 264;

type NavItem = {
  label: string;
  route: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
  permission?: string;
  params?: Record<string, string>;
};

const NAV_GROUPS = APP_NAV_GROUPS.map(group => ({
  key: group.key,
  label: group.label,
  icon: group.icon as keyof typeof Ionicons.glyphMap,
  defaultPath: group.defaultPath,
  items: group.items.map(route => ({
    label: route.title,
    route: route.path.slice(1),
    icon: route.icon as keyof typeof Ionicons.glyphMap,
    activeIcon: (route.activeIcon || route.icon) as keyof typeof Ionicons.glyphMap,
    permission: route.permission,
    params: route.params,
  })),
}));

// Reading order for the column. A group missing from this list is not dropped: it
// sorts after the listed ones in registry order, so a new workspace still appears.
const NAV_ORDER = ['tasks', 'approvals', 'sales', 'field', 'inventory', 'purchasing', 'finance', 'insights'];
const rankOf = (key: string) => {
  const index = NAV_ORDER.indexOf(key);
  return index === -1 ? NAV_ORDER.length : index;
};

// Pages that earn a row of their own. Each is a whole workspace living inside a group,
// opened often enough that reaching it through the group's pills is one click too many.
// The registry still owns the label, icon and permission; this is only the decision to
// lift them up, and the group gives up its highlight while one of them is open.
const PROMOTED_PATHS = [
  '/manufacturing',
  '/compliance',
  '/parties/customers',
  '/campaigns',
  '/ai-analytics',
];

function DashboardItem({
  isActive,
  onPress,
  colors,
  styles,
}: {
  isActive: boolean;
  onPress: () => void;
  colors: typeof LightColors;
  styles: ReturnType<typeof createSidebarStyles>;
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <TouchableOpacity
      style={[styles.dashboardItem, (isActive || hovered) && styles.dashboardItemActive]}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel="Dashboard"
      accessibilityState={{ selected: isActive }}
      // @ts-expect-error react-native-web accepts mouse events the Pressable type omits
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <Ionicons
        name={isActive ? 'grid' : 'grid-outline'}
        size={17}
        color={isActive || hovered ? colors.primary : colors.text.secondary}
      />
      <Text style={[styles.dashboardText, (isActive || hovered) && styles.dashboardTextActive]}>
        Dashboard
      </Text>
    </TouchableOpacity>
  );
}

function NavRow({
  item,
  isActive,
  onPress,
  colors,
  styles,
}: {
  item: NavItem;
  isActive: boolean;
  onPress: () => void;
  colors: typeof LightColors;
  styles: ReturnType<typeof createSidebarStyles>;
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <TouchableOpacity
      style={[styles.row, !isActive && hovered && styles.rowHovered]}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: isActive }}
      // @ts-expect-error react-native-web accepts mouse events the Pressable type omits
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {isActive ? <View style={styles.activeRail} /> : null}
      <Ionicons
        name={isActive ? item.activeIcon : item.icon}
        size={17}
        color={isActive ? colors.primary : colors.text.secondary}
      />
      <Text
        style={[styles.rowText, isActive && styles.rowTextActive]}
        numberOfLines={1}
        ellipsizeMode="tail"
      >
        {item.label}
      </Text>
    </TouchableOpacity>
  );
}

const createSidebarStyles = (colors: typeof LightColors) =>
  StyleSheet.create({
    sidebar: {
      width: '100%',
      backgroundColor: colors.bg.secondary,
      borderRightWidth: 1,
      borderRightColor: colors.border,
      height: '100%',
      flexDirection: 'column',
    },
    scrollFlex: { flex: 1 },
    scrollContent: {
      paddingTop: Spacing.sm,
      paddingBottom: Spacing.sm,
      flexGrow: 1,
    },

    // The name is the mark: no badge, no logo image, nothing to keep in sync.
    brand: {
      paddingHorizontal: Spacing.xl,
      paddingTop: Spacing.xl,
      paddingBottom: Spacing.lg,
    },
    brandName: { ...Typography.caption, ...Semibold, color: colors.text.primary, letterSpacing: 1.8 },
    brandSub: { ...Typography.caption, color: colors.text.muted, letterSpacing: 1.4, marginTop: Spacing.xs },

    // Dashboard keeps its own filled shape and sits centred, so the one destination
    // every role has reads as a button rather than as the first workspace row.
    dashboardItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.sm,
      height: ControlHeight.buttonMd,
      marginHorizontal: Spacing.sm,
      marginBottom: Spacing.sm,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    dashboardItemActive: {
      backgroundColor: colors.bg.cardHover,
      borderColor: colors.border,
    },
    dashboardText: { ...Typography.body, ...Semibold, color: colors.text.secondary },
    dashboardTextActive: { color: colors.text.primary },

    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.md,
      height: 40,
      paddingHorizontal: Spacing.xl,
      position: 'relative',
    },
    rowHovered: { backgroundColor: colors.bg.cardHover },
    rowText: { ...Typography.body, color: colors.text.secondary, flexShrink: 1 },
    rowTextActive: { color: colors.primary, ...Semibold },
    // Flush to the sidebar edge: a border on the row would draw a second hairline
    // beside the row's own outline, and the accent-bar rule reserves coloured left
    // bars for status cards.
    activeRail: {
      position: 'absolute',
      left: 0,
      top: Spacing.sm,
      bottom: Spacing.sm,
      width: 3,
      borderTopRightRadius: Radius.pill,
      borderBottomRightRadius: Radius.pill,
      backgroundColor: colors.primary,
    },
    settingsSpacer: { flex: 1, minHeight: Spacing.sm },
    divider: {
      height: 1,
      marginVertical: Spacing.sm,
      marginHorizontal: Spacing.xl,
      backgroundColor: colors.border,
    },

    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
    },
    syncDot: { width: 6, height: 6, borderRadius: Radius.pill, backgroundColor: colors.success },
    syncDotOffline: { backgroundColor: colors.warning },
    syncLabel: { ...Typography.caption, color: colors.text.muted, letterSpacing: 1.2 },
    footerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginLeft: 'auto' },
    footerIconBtn: {
      width: ControlHeight.buttonSm,
      height: ControlHeight.buttonSm,
      borderRadius: Radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });

function Sidebar({ onNavigate, isOnline, logout, showWordmark = true }: { onNavigate?: () => void; isOnline?: boolean; logout?: () => void; showWordmark?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useGlobalSearchParams<{ tab?: string }>();
  const { colors, themeMode, toggleTheme } = useTheme();
  const perm = usePermission();
  const { profile } = useWorkspaceProfile();
  const styles = useStyles(createSidebarStyles);
  const isActive = (route: string, params?: Record<string, string>) => {
    if (route === 'index') return pathname === '/';
    if (!pathname.startsWith(`/${route}`)) return false;
    // Entries that open a workspace tab are active only for that tab.
    if (params?.tab) return parseManufacturingTab(searchParams.tab) === params.tab;
    return true;
  };
  const navigate = (route: string, params?: Record<string, string>) => {
    if (route === 'index') router.push('/');
    else if (params) router.push({ pathname: `/${route}`, params });
    else router.push(`/${route}`);
    if (onNavigate) onNavigate();
  };

  // A page lifted into its own row keeps the same permission and profile gate it has in
  // the registry: if the group would not have shown it, the row does not appear either.
  const promoted = PROMOTED_PATHS
    .map((path) => {
      const route = APP_ROUTES.find((entry) => entry.path === path);
      if (!route || route.params) return null;
      if (!isRouteAllowedForProfile(profile, path)) return null;
      if (route.permission && !perm.can(route.permission)) return null;
      return {
        key: path,
        destination: path.slice(1),
        active: pathname === path || pathname.startsWith(`${path}/`),
        item: {
          label: route.title,
          route: path.slice(1),
          icon: route.icon as keyof typeof Ionicons.glyphMap,
          activeIcon: (route.activeIcon || route.icon) as keyof typeof Ionicons.glyphMap,
        } as NavItem,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  const promotedActive = promoted.filter((entry) => entry.active).map((entry) => `/${entry.destination}`);

  // A workspace row is shown only when the profile and the permissions leave at least
  // one page open; otherwise it would land on a page the user cannot read.
  const resolveGroup = (group: (typeof NAV_GROUPS)[number]) => {
    const allowed = group.items.filter((item) => isRouteAllowedForProfile(profile, `/${item.route}`));
    const visibleItems = allowed.filter((item) => !item.permission || perm.can(item.permission));
    if (visibleItems.length === 0) return null;
    const preferredDestination = group.defaultPath.slice(1);
    const destination = visibleItems.some((item) => item.route === preferredDestination)
      ? preferredDestination
      : visibleItems[0].route;
    return {
      key: group.key,
      destination,
      active: group.items.some((item) => isActive(item.route, item.params) && !promotedActive.includes(`/${item.route}`)),
      item: {
        label: group.label,
        route: destination,
        icon: group.icon,
        activeIcon: group.icon.replace(/-outline$/, '') as keyof typeof Ionicons.glyphMap,
      } as NavItem,
    };
  };
  const ordered = NAV_GROUPS
    .filter((group) => group.key !== 'settings')
    .map((group) => ({ rank: rankOf(group.key), entry: resolveGroup(group) }))
    .filter((resolved): resolved is { rank: number; entry: NonNullable<ReturnType<typeof resolveGroup>> } => resolved.entry !== null)
    .sort((a, b) => a.rank - b.rank)
    .map((resolved) => resolved.entry);
  const settingsGroup = NAV_GROUPS.find((group) => group.key === 'settings');
  const settingsEntry = settingsGroup ? resolveGroup(settingsGroup) : null;

  return (
    <View style={styles.sidebar}>
      {showWordmark ? (
        <View style={styles.brand}>
          <Text style={styles.brandName}>SHEKHAR BANDHU</Text>
          <Text style={styles.brandSub}>AUSHADHALAYA · CRM</Text>
        </View>
      ) : null}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        style={styles.scrollFlex}
        bounces={false}
      >
        <DashboardItem
          isActive={isActive('index')}
          onPress={() => navigate('index')}
          colors={colors}
          styles={styles}
        />

        {/* One row per workspace, Settings set apart by a rule. */}
        {ordered.map((entry) => (
          <NavRow
            key={entry.key}
            item={entry.item}
            isActive={entry.active}
            onPress={() => navigate(entry.destination)}
            colors={colors}
            styles={styles}
          />
        ))}

        {promoted.map((entry) => (
          <NavRow
            key={entry.key}
            item={entry.item}
            isActive={entry.active}
            onPress={() => navigate(entry.destination)}
            colors={colors}
            styles={styles}
          />
        ))}

        {settingsEntry ? (
          <>
            {/* Settings sits at the foot of the column, so whatever the list does not
                use collects above the rule and the block keeps its distance. */}
            <View style={styles.settingsSpacer} />
            <View style={styles.divider} />
            <NavRow
              item={settingsEntry.item}
              isActive={settingsEntry.active}
              onPress={() => navigate(settingsEntry.destination)}
              colors={colors}
              styles={styles}
            />
          </>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <View style={[styles.syncDot, isOnline ? null : styles.syncDotOffline]} />
        <Text style={styles.syncLabel}>{isOnline ? 'SYNCED' : 'LOCAL'}</Text>
        <View style={styles.footerActions}>
          <TouchableOpacity onPress={toggleTheme} style={styles.footerIconBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={themeMode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
            <Ionicons name={themeMode === 'dark' ? 'sunny-outline' : 'moon-outline'} size={16} color={colors.text.muted} />
          </TouchableOpacity>
          {logout && (
            <TouchableOpacity onPress={logout} style={styles.footerIconBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Log out">
              <Ionicons name="log-out-outline" size={16} color={colors.text.muted} />
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
}

export default memo(Sidebar);
