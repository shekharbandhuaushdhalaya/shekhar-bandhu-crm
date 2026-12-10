import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import { useRouter, usePathname, useGlobalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View, StyleSheet, ScrollView } from 'react-native';
import { memo, useState } from 'react';
import { useTheme, useStyles } from '../utils/themeContext';
import { usePermission } from '../utils/permissions';
import { LightColors, Spacing, Radius, Typography, ControlHeight } from '../constants/theme';
import { APP_NAV_GROUPS } from '../constants/routes';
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
      // @ts-ignore
      onMouseEnter={() => setHovered(true)}
      // @ts-ignore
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
    <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: Spacing.xs }}>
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
        // @ts-ignore - web-only hover events
        onMouseEnter={() => setHovered(true)}
        // @ts-ignore - web-only hover events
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
      marginBottom: 8,
    },
    dashboardItemActive: {
      backgroundColor: colors.primaryLight,
      borderLeftWidth: 3,
      borderLeftColor: colors.primary,
      paddingLeft: 5,
    },
    dashboardText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginLeft: 10 },
    dashboardTextActive: {
      color: colors.text.primary,
      fontWeight: '700',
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
    },
    navItemActive: {
      backgroundColor: colors.primaryLight,
      borderLeftWidth: 3,
      borderLeftColor: colors.primary,
      paddingLeft: 7,
    },
    navItemText: { ...Typography.bodySm, fontWeight: '500', color: colors.text.secondary, marginLeft: 10, flex: 1, flexShrink: 1 },
    navItemTextActive: {
      color: colors.text.primary,
      fontWeight: '700',
    },
    // ── Footer Controls ──
    footer: {
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingVertical: 12,
      paddingHorizontal: Spacing.md,
    },
    footerIconBtn: {
      flex: 1,
      height: 40,
      borderRadius: 8,
      borderWidth: 0,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'transparent',
    },
    footerLogoutIconBtn: {
      flex: 1,
      height: 40,
      borderRadius: 8,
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
      borderRadius: 8,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    badgeText: { ...Typography.caption, fontWeight: '600', marginLeft: 6 },
    quickAccessLabel: { marginBottom: 6, marginLeft: 12 },
  });

function Sidebar({ onNavigate, isOnline, logout }: { onNavigate?: () => void; isOnline?: boolean; logout?: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useGlobalSearchParams<{ tab?: string }>();
  const { colors, themeMode, toggleTheme } = useTheme();
  const perm = usePermission();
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
    else if (params) router.push({ pathname: `/${route}`, params } as any);
    else router.push(`/${route}`);
    if (onNavigate) onNavigate();
  };

  return (
    <View style={styles.sidebar}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        style={{ flex: 1 }}
        bounces={false}
      >
        {/* Dashboard */}
        <DashboardItem
          isActive={isActive('index')}
          onPress={() => navigate('index')}
          colors={colors}
          styles={styles}
        />

        {/* Nav Groups: one row per workspace. Pages inside a workspace are
            reached from the workspace switcher in the header. */}
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.permission || perm.can(item.permission)
          );
          if (visibleItems.length === 0) return null;

          const preferredDestination = group.defaultPath.slice(1);
          const destination = visibleItems.some((item) => item.route === preferredDestination)
            ? preferredDestination
            : visibleItems[0].route;
          const workspaceItem: NavItem = {
            label: group.label,
            route: destination,
            icon: group.icon,
            activeIcon: group.icon.replace(/-outline$/, '') as keyof typeof Ionicons.glyphMap,
          };
          const active = group.items.some((item) => isActive(item.route, item.params));

          return (
            <NavItemRow
              key={group.key}
              item={workspaceItem}
              isActive={active}
              onPress={() => navigate(destination)}
              colors={colors}
              styles={styles}
            />
          );
        })}
      </ScrollView>

      {/* Footer Controls */}
      <View style={styles.footer}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%' }}>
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

          {/* 3. Logout Icon */}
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
