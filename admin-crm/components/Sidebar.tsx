import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import { useRouter, usePathname, useGlobalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View, StyleSheet, ScrollView } from 'react-native';
import { memo, useState } from 'react';
import { useTheme, useStyles } from '../utils/themeContext';
import { usePermission } from '../utils/permissions';
import { useAuth } from '../utils/auth';
import { LightColors, Spacing, Radius, Typography, ControlHeight, Medium, Semibold } from '../constants/theme';
import { APP_NAV_GROUPS } from '../constants/routes';
import { isRouteAllowedForProfile } from '../utils/workspaceProfile';
import { useWorkspaceProfile } from '../utils/useWorkspaceProfile';
import { parseManufacturingTab } from '../constants/manufacturingTabs';
import type { Permission } from '../utils/permissionKeys';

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

// Section headings rather than more pages: the rail stays one row per workspace,
// and the headings give the column a rhythm instead of a long run of identical rows.
const NAV_SECTIONS: { label: string; keys: string[] }[] = [
  { label: 'Operations', keys: ['approvals', 'sales', 'field', 'inventory', 'purchasing'] },
  { label: 'Analysis', keys: ['finance', 'insights'] },
  { label: 'Account', keys: ['settings'] },
];

const initialsOf = (name?: string) =>
  (name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

const QUICK_ACTIONS: { label: string; icon: keyof typeof Ionicons.glyphMap; route: string; permissions: Permission[] }[] = [
  { label: 'New sale', icon: 'add-circle-outline', route: 'sales-workspace', permissions: ['invoice:create', 'order:create'] },
  { label: 'Add customer', icon: 'person-add-outline', route: 'parties/customers', permissions: ['customer:create'] },
  { label: 'Add product', icon: 'cube-outline', route: 'products', permissions: ['product:create'] },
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
      style={[
        styles.dashboardItem,
        isActive && styles.dashboardItemActive,
        !isActive && hovered && styles.itemHovered,
      ]}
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
        size={18}
        color={isActive || hovered ? colors.primary : colors.text.secondary}
      />
      <Text style={[styles.dashboardText, (isActive || hovered) && styles.dashboardTextActive]}>
        Dashboard
      </Text>
    </TouchableOpacity>
  );
}

function NavItemRow({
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
    <View style={styles.navGroupRow}>
      <TouchableOpacity
        style={[
          styles.navItem,
          { flex: 1, marginHorizontal: 0 },
          isActive && styles.navItemActive,
          !isActive && hovered && styles.itemHovered,
        ]}
        onPress={onPress}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: isActive }}
        // @ts-expect-error react-native-web accepts mouse events the Pressable type omits
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <Ionicons
          name={isActive ? item.activeIcon : item.icon}
          size={17}
          color={isActive || hovered ? colors.primary : colors.text.secondary}
        />
        <Text
          style={[styles.navItemText, (isActive || hovered) && styles.navItemTextActive]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {item.label}
        </Text>
      </TouchableOpacity>
    </View>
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
    navGroupRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: Spacing.xs },
    scrollFlex: { flex: 1 },
    userTextBlock: { flex: 1, minWidth: 0 },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, width: '100%' },
    scrollContent: {
      paddingTop: 10,
      paddingBottom: Spacing.sm,
      flexGrow: 1,
    },

    dashboardItem: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: ControlHeight.buttonMd,
      paddingVertical: 10,
      paddingHorizontal: Spacing.sm,
      marginHorizontal: Spacing.xs,
      borderRadius: Radius.md,
      marginBottom: Spacing.sm,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    dashboardItemActive: {
      backgroundColor: colors.bg.card,
      borderColor: colors.border,
    },
    dashboardText: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary, marginLeft: 10 },
    dashboardTextActive: {
      color: colors.text.primary,
      ...Semibold,
    },
    // Hover effect style
    itemHovered: {
      backgroundColor: colors.bg.cardHover,
    },

    navItem: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: ControlHeight.buttonMd,
      paddingVertical: 9,
      paddingHorizontal: 10,
      marginBottom: 2,
      borderRadius: Radius.md,
      position: 'relative',
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: 'transparent',
    },
    // A raised card with a hairline, not an accent wash that also nudged the label 3px
    // sideways: the shift made the whole column jump as the cursor moved down it.
    navItemActive: {
      backgroundColor: colors.bg.card,
      borderColor: colors.border,
    },
 navItemText: { ...Typography.bodySm, color: colors.text.secondary, marginLeft: 10, flex: 1, flexShrink: 1 },
    navItemTextActive: {
      color: colors.text.primary,
      ...Semibold,
    },
    // ── Footer Controls ──
    footer: {
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingVertical: 12,
      paddingHorizontal: Spacing.lg,
    },
    footerIconBtn: {
      flex: 1,
      height: 40,
      borderRadius: Radius.sm,
      borderWidth: 0,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'transparent',
    },
    footerLogoutIconBtn: {
      flex: 1,
      height: 40,
      borderRadius: Radius.sm,
      borderWidth: 0,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'transparent',
    },
    statusBadge: {
      flex: 1.5,
      height: 40,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 0,
      paddingHorizontal: 6,
      borderRadius: Radius.sm,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: Radius.sm,
    },
    badgeText: { ...Typography.caption, marginLeft: 6 },
    section: { marginTop: 6 },
    sectionLabel: {
      ...Typography.caption,
      color: colors.text.muted,
      textTransform: 'uppercase',
      letterSpacing: 0.7,
      marginTop: 14,
      marginBottom: Spacing.xs,
      marginLeft: 14,
    },
    quickBlock: { marginTop: 'auto', paddingTop: 10 },
    quickRow: {
      flexDirection: 'row',
      alignItems: 'center',
      // PressableOpacity centres its children for buttons; these rows are lists.
      justifyContent: 'flex-start',
      alignSelf: 'stretch',
      width: '100%',
      minHeight: 40,
      paddingHorizontal: 10,
      marginHorizontal: Spacing.xs,
      borderRadius: Radius.md,
    },
 quickRowText: { ...Typography.bodySm, color: colors.text.secondary, marginLeft: 10 },
    userRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 2,
      paddingBottom: 12,
      marginBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    userAvatar: {
      width: 32,
      height: 32,
      borderRadius: Radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.border,
    },
    userInitials: { ...Typography.caption, color: colors.primary },
    userName: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
    userRole: { ...Typography.caption, ...Medium, color: colors.text.muted, letterSpacing: 0.6, marginTop: 1 },
  });

function Sidebar({ onNavigate, isOnline, logout }: { onNavigate?: () => void; isOnline?: boolean; logout?: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useGlobalSearchParams<{ tab?: string }>();
  const { colors, themeMode, toggleTheme, density, toggleDensity } = useTheme();
  const perm = usePermission();
  const { profile } = useWorkspaceProfile();
  const { user } = useAuth();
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

  return (
    <View style={styles.sidebar}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        style={styles.scrollFlex}
        bounces={false}
      >
        {/* Dashboard */}
        <DashboardItem
          isActive={isActive('index')}
          onPress={() => navigate('index')}
          colors={colors}
          styles={styles}
        />

        {/* Nav Sections: one row per workspace. Pages inside a workspace are
            reached from the workspace switcher in the header. */}
        {NAV_SECTIONS.map((section) => {
          const groups = NAV_GROUPS
            .filter((group) => section.keys.includes(group.key))
            .map((group) => ({
              ...group,
              items: group.items.filter((item) => isRouteAllowedForProfile(profile, `/${item.route}`)),
            }))
            .filter((group) => group.items.length > 0)
            .map((group) => {
              const visibleItems = group.items.filter(
                (item) => !item.permission || perm.can(item.permission)
              );
              if (visibleItems.length === 0) return null;
              const preferredDestination = group.defaultPath.slice(1);
              const destination = visibleItems.some((item) => item.route === preferredDestination)
                ? preferredDestination
                : visibleItems[0].route;
              return {
                key: group.key,
                group,
                visibleItems,
                destination,
                active: group.items.some((item) => isActive(item.route, item.params)),
              };
            })
            .filter(Boolean) as {
              key: string;
              group: (typeof NAV_GROUPS)[number];
              visibleItems: NavItem[];
              destination: string;
              active: boolean;
            }[];

          if (groups.length === 0) return null;

          return (
            <View key={section.label} style={styles.section}>
              <Text style={styles.sectionLabel}>{section.label}</Text>
              {groups.map(({ key, group, destination, active }) => {
                const workspaceItem: NavItem = {
                  label: group.label,
                  route: destination,
                  icon: group.icon,
                  activeIcon: group.icon.replace(/-outline$/, '') as keyof typeof Ionicons.glyphMap,
                };
                return (
                  <NavItemRow
                    key={key}
                    item={workspaceItem}
                    isActive={active}
                    onPress={() => navigate(destination)}
                    colors={colors}
                    styles={styles}
                  />
                );
              })}
            </View>
          );
        })}

        {/* Quick actions: the rail's lower half does work instead of standing empty. */}
        <View style={styles.quickBlock}>
          <Text style={styles.sectionLabel}>Quick actions</Text>
          {QUICK_ACTIONS.filter((action) => action.permissions.some((p) => perm.can(p))).map((action) => (
            <TouchableOpacity
              key={action.label}
              style={styles.quickRow}
              onPress={() => navigate(action.route)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={action.label}
            >
              <Ionicons name={action.icon} size={17} color={colors.primary} />
              <Text style={styles.quickRowText} numberOfLines={1}>{action.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      {/* Footer Controls */}
      <View style={styles.footer}>
        {user ? (
          <View style={styles.userRow}>
            <View style={styles.userAvatar}>
              <Text style={styles.userInitials}>{initialsOf(user.name)}</Text>
            </View>
            <View style={styles.userTextBlock}>
              <Text style={styles.userName} numberOfLines={1}>{user.name}</Text>
              <Text style={styles.userRole} numberOfLines={1}>{(user.firmRole || user.role || '').toUpperCase()}</Text>
            </View>
          </View>
        ) : null}
        <View style={styles.statusRow}>
          {/* 1. Connection status */}
          <View style={[styles.statusBadge, { backgroundColor: isOnline ? colors.successLight : colors.warningLight, borderColor: isOnline ? colors.success : colors.warning }]}>
            <View style={[styles.dot, { backgroundColor: isOnline ? colors.success : colors.warning }]} />
            <Text style={[styles.badgeText, { color: isOnline ? colors.success : colors.warning }]}>
              {isOnline ? 'Synced' : 'Local'}
            </Text>
          </View>

          {/* 2. Theme Toggle Icon */}
          <TouchableOpacity onPress={toggleTheme} style={styles.footerIconBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={themeMode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
            <Ionicons name={themeMode === 'dark' ? 'sunny-outline' : 'moon-outline'} size={17} color={colors.text.secondary} />
          </TouchableOpacity>

          {/* 3. Row density: compact fits about a third more ledger rows */}
          <TouchableOpacity onPress={toggleDensity} style={styles.footerIconBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={density === 'compact' ? 'Switch to comfortable rows' : 'Switch to compact rows'}>
            <Ionicons name={density === 'compact' ? 'list-outline' : 'reorder-three-outline'} size={17} color={colors.text.secondary} />
          </TouchableOpacity>

          {/* 4. Logout Icon */}
          {logout && (
            <TouchableOpacity onPress={logout} style={styles.footerLogoutIconBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Log out">
              <Ionicons name="log-out-outline" size={17} color={colors.danger} />
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
}

export default memo(Sidebar);
