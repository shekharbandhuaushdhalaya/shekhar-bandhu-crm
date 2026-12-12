import { useFonts } from 'expo-font';
import { FONT_ASSETS } from '../constants/fontAssets';
import * as SplashScreen from 'expo-splash-screen';
import { StatusPill } from './../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppText as Text } from './../components/AppText';
import { Tabs, Redirect, useRouter, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LightColors, Spacing, Radius, Shadows, Typography, ControlHeight, Motion, Layout } from '../constants/theme';
import { View, StyleSheet, useWindowDimensions, Modal, Pressable, Image, DeviceEventEmitter, Platform } from 'react-native';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { api } from '../utils/api';
import { AuthProvider, useAuth } from '../utils/auth';
import { usePermission } from '../utils/permissions';
import { resolveHomePath, shouldRedirectToHome } from '../utils/workspaceProfile';
import { useWorkspaceProfile } from '../utils/useWorkspaceProfile';
import { ThemeProvider, useTheme, useStyles } from '../utils/themeContext';
import { ToastProvider, useToast } from '../utils/ToastContext';
import { ConfirmProvider } from '../utils/ConfirmContext';
import LoginScreen from './login';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Sidebar, { SIDEBAR_WIDTH } from '../components/Sidebar';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher';
import AyurvedicLoader from '../components/AyurvedicLoader';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { getSocket, resetSocket } from '../utils/socket';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { GlobalSearchModal } from '../components/GlobalSearchModal';
import { getRouteTitle } from '../constants/routes';
import PublicBatchVerificationScreen from '../components/PublicBatchVerificationScreen';
import PublicPackVerificationScreen from '../components/PublicPackVerificationScreen';

void SplashScreen.preventAutoHideAsync().catch(() => {});

const TopHeader = memo(function TopHeader({ user, isOnline, logout, toggleSidebar }: { user: any; isOnline: boolean; logout: () => void; toggleSidebar?: () => void }) {
  const { themeMode, toggleTheme, colors } = useTheme();
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const styles = useStyles(createStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();

  const pageName = getRouteTitle(pathname);

  const roleColors: { [key: string]: string } = {
    admin: colors.danger,
    manager: colors.warning,
    agent: colors.success
  };

  return (
    <View style={[
      styles.topHeader, 
      { 
        paddingLeft: Spacing.lg,
        paddingTop: isDesktop ? 0 : insets.top,
        height: isDesktop ? 64 : 64 + insets.top
      }
    ]}>
      {/* Left section: Logo & Page Name */}
      <View style={styles.rowCenterHeight100Fill}>
        {!isDesktop && (
        <View style={[
          styles.headerBrand,
          {
            width: isDesktop ? 240 : 'auto',
            justifyContent: isDesktop ? 'center' : 'flex-start',
            paddingHorizontal: isDesktop ? 16 : 0,
            height: '100%',
          }
        ]}>
          {!isDesktop && toggleSidebar && (
            <TouchableOpacity onPress={toggleSidebar} style={styles.hamburgerBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Open navigation menu">
              <Ionicons name="menu-outline" size={24} color={colors.text.primary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity 
            onPress={() => router.push('/')} 
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Go to dashboard"
            style={styles.rowCenterSm}
          >
            <Image 
              source={require('../assets/logo.png')} 
              style={styles.width36Height36BorderRadiusXs}
              resizeMode="contain"
            />
          </TouchableOpacity>
          {!isDesktop && pageName ? (
            <View style={styles.maxWidth190}>
              <WorkspaceSwitcher />
            </View>
          ) : null}
        </View>
        )}

        {isDesktop && pageName ? (
          <View style={styles.paddingHorizontalComfortable}>
            <WorkspaceSwitcher />
          </View>
        ) : null}
      </View>

      {/* Right Controls */}
      <View style={styles.headerControls}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => DeviceEventEmitter.emit('open_global_search')} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Global search">
          <Ionicons name="search" size={18} color={colors.text.secondary} />
        </TouchableOpacity>

        {/* User Card */}
        <TouchableOpacity style={styles.headerUser} onPress={() => router.push('/profile')} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={`Open profile for ${user.name}`}>
          <View style={[styles.headerAvatar, { borderColor: roleColors[user.role] || colors.text.muted }]}>
            <Text style={styles.headerAvatarText}>{user.name.charAt(0)}</Text>
          </View>
          {isDesktop && (
            <View style={styles.headerUserInfo}>
              <Text style={styles.headerUserName} numberOfLines={1}>{user.name}</Text>
              <StatusPill  label={<>
                  {user.role.toUpperCase()}
                </>} textStyle={[styles.roleText, { color: roleColors[user.role] || colors.text.muted }]} accessibilityLabel={`Role: ${user.role}`} />
            </View>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
});

// Sidebar extracted to components/Sidebar.tsx

type MobileTabConfig = { name: string; label: string; outline: string; filled: string; permission?: string };
const MOBILE_TAB_CONFIG: readonly MobileTabConfig[] = [
  { name: 'index', label: 'Dashboard', outline: 'grid-outline', filled: 'grid' },
  { name: 'orders', label: 'Orders', outline: 'cart-outline', filled: 'cart' },
  { name: 'sales-workspace', label: 'Sales', outline: 'options-outline', filled: 'options' },
  { name: 'mr-my-day', label: 'My Day', outline: 'today-outline', filled: 'today', permission: 'mr:view' },
] as const;

function MobileTabBar({ state, navigation, onMore, permissions }: any) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const insets = useSafeAreaInsets();
  const can = (permission?: string) => !permission || (permissions && (permissions.includes('*') || permissions.includes(permission)));
  const visibleTabs = MOBILE_TAB_CONFIG.filter((tab) => can(tab.permission));

  return (
    <View style={[styles.mobileTabBar, { height: 56 + insets.bottom, paddingBottom: insets.bottom }]}> 
      {visibleTabs.map((tab) => {
        const routeIndex = state.routes.findIndex((route: any) => route.name === tab.name);
        if (routeIndex < 0) return null;
        const route = state.routes[routeIndex];
        const focused = state.index === routeIndex;
        const descriptor = state.routes[routeIndex] ? state.routes[routeIndex].key : route.key;
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: descriptor, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
        };
        return (
          <TouchableOpacity
            key={tab.name}
            style={styles.mobileTabItem}
            onPress={onPress}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: focused }}
          >
            <Ionicons name={(focused ? tab.filled : tab.outline) as any} size={21} color={focused ? colors.primary : colors.text.secondary} />
            <Text style={[styles.mobileTabLabel, { color: focused ? colors.primary : colors.text.secondary }]}>{tab.label}</Text>
          </TouchableOpacity>
        );
      })}
      <TouchableOpacity
        style={styles.mobileTabItem}
        onPress={onMore}
        accessibilityRole="button"
        accessibilityLabel="More navigation"
      >
        <Ionicons name="ellipsis-horizontal-outline" size={21} color={colors.text.secondary} />
        <Text style={[styles.mobileTabLabel, { color: colors.text.secondary }]}>More</Text>
      </TouchableOpacity>
    </View>
  );
}

function MainLayout() {
  const { user, loading, logout } = useAuth();
  const { showToast } = useToast();
  const pathname = usePathname();
  const router = useRouter();
  const [isOnline, setIsOnline] = useState(false);
  const [hasNetworkStatus, setHasNetworkStatus] = useState(false);
  const [isOfflineBannerDismissed, setIsOfflineBannerDismissed] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDrawerMounted, setIsDrawerMounted] = useState(false);
  const drawerCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { themeMode, colors } = useTheme();
  const { permissions } = usePermission();
  const { profile } = useWorkspaceProfile();
  const isWorkspaceShell = profile === 'mr' || profile === 'factory';
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const styles = useStyles(createStyles);
  const insets = useSafeAreaInsets();

  const [globalLoading, setGlobalLoading] = useState(false);
  const [isSearchVisible, setIsSearchVisible] = useState(false);

  useEffect(() => {
    const unsubscribeNetInfo = NetInfo.addEventListener(state => {
      const online = state.isInternetReachable ?? state.isConnected;
      if (online === null) return;
      setIsOnline(online);
      setHasNetworkStatus(true);
      if (online) setIsOfflineBannerDismissed(false);
    });

    const sub = DeviceEventEmitter.addListener('global_loader', (data) => {
      setGlobalLoading(data.isLoading);
    });

    const authSub = DeviceEventEmitter.addListener('auth_error', () => {
      logout();
    });

    const forbiddenSub = DeviceEventEmitter.addListener('auth_forbidden', () => {
      showToast('You do not have permission to perform this action.', 'error');
    });

    const searchSub = DeviceEventEmitter.addListener('open_global_search', () => {
      setIsSearchVisible(true);
    });

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        DeviceEventEmitter.emit('open_global_search');
      }
    };
    if (Platform.OS === 'web') {
      window.addEventListener('keydown', handleGlobalKeyDown);
    }

    // Initialize Socket.io only when an absolute API endpoint is available.

    // Define all socket events and their corresponding DeviceEventEmitter events
    const socketEvents = [
      // Manufacturing
      'mfg_stage_updated', 'mfg_batch_created', 'mfg_batch_completed', 'mfg_batch_cancelled',
      'qc_hold_alert', 'mfg_unit_updated', 'bom_updated', 'raw_material_updated',
      // Sales & Orders
      'order_updated', 'quotation_updated', 'customer_updated', 'vendor_updated',
      'pricing_updated', 'sales_target_updated',
      // Inventory & Warehouse
      'inventory_updated', 'product_updated', 'warehouse_updated', 'transfer_updated',
      'compliance_updated',
      // Invoices, Challans & Payments
      'invoice_updated', 'challan_updated', 'challan_created', 'payment_updated', 'credit_note_updated',
      'gst_return_updated',
      // CRM
      'contact_updated', 'medrep_updated', 'task_updated',
      // Operations
      'dispatch_updated', 'complaint_updated', 'sample_updated',
      'new_web_order',
      // Marketing
      'campaign_updated',
      // System
      'rbac_updated', 'settings_updated', 'notification_updated', 'query_updated',
    ];

    const socketEventCachePatterns: Record<string, string> = {
      mfg_stage_updated: 'batch-productions',
      mfg_batch_created: 'batch-productions',
      mfg_batch_completed: 'batch-productions',
      mfg_batch_cancelled: 'batch-productions',
      mfg_unit_updated: 'manufacturing-units',
      bom_updated: 'bom',
      raw_material_updated: 'raw-materials',
      order_updated: 'orders',
      quotation_updated: 'quotations',
      customer_updated: 'customers',
      vendor_updated: 'vendors',
      pricing_updated: 'pricing',
      sales_target_updated: 'sales-targets',
      inventory_updated: 'inventories',
      product_updated: 'products',
      warehouse_updated: 'warehouses',
      transfer_updated: 'transfers',
      compliance_updated: 'compliance',
      invoice_updated: 'invoices',
      challan_updated: 'challans',
      challan_created: 'challans',
      payment_updated: 'payments',
      credit_note_updated: 'credit-notes',
      gst_return_updated: 'gst',
      contact_updated: 'contacts',
      medrep_updated: 'medical-reps',
      task_updated: 'tasks',
      dispatch_updated: 'dispatches',
      complaint_updated: 'complaints',
      sample_updated: 'samples',
      new_web_order: 'orders',
      campaign_updated: 'campaigns',
      rbac_updated: 'rbac',
      settings_updated: 'settings',
      notification_updated: 'notifications',
      query_updated: 'queries',
    };

    const socketHandlers: Record<string, (data: unknown) => void> = {};
    const cacheInvalidationTimers: Record<string, ReturnType<typeof setTimeout>> = {};
    let activeSocket: ReturnType<typeof getSocket> = null;
    const attachSocketHandlers = () => {
      const nextSocket = getSocket();
      if (!nextSocket) return;
      activeSocket = nextSocket;
      socketEvents.forEach(eventName => {
        const handler = (data: unknown) => {
          const pattern = socketEventCachePatterns[eventName];
          const cacheKey = pattern || '__all__';
          if (cacheInvalidationTimers[cacheKey]) clearTimeout(cacheInvalidationTimers[cacheKey]);
          cacheInvalidationTimers[cacheKey] = setTimeout(() => {
            api.clearCache(pattern);
            delete cacheInvalidationTimers[cacheKey];
          }, 500);
          DeviceEventEmitter.emit(`${eventName}_event`, data);
        };
        socketHandlers[eventName] = handler;
        nextSocket.on(eventName, handler);
      });
    };
    const detachSocketHandlers = () => {
      const currentSocket = activeSocket;
      if (!currentSocket) return;
      socketEvents.forEach(eventName => {
        const handler = socketHandlers[eventName];
        if (handler) currentSocket.off(eventName, handler);
      });
      activeSocket = null;
    };
    attachSocketHandlers();
    const apiUrlSub = DeviceEventEmitter.addListener('api_base_url_changed', () => {
      detachSocketHandlers();
      resetSocket();
      attachSocketHandlers();
    });

    return () => {
      unsubscribeNetInfo();
      sub.remove();
      authSub.remove();
      forbiddenSub.remove();
      searchSub.remove();
      if (Platform.OS === 'web') {
        window.removeEventListener('keydown', handleGlobalKeyDown);
      }
      if (drawerCloseTimer.current) clearTimeout(drawerCloseTimer.current);
      Object.values(cacheInvalidationTimers).forEach(timer => clearTimeout(timer));
      apiUrlSub.remove();
      detachSocketHandlers();
      resetSocket();
    };
  }, []);

  const openSidebar = useCallback(() => {
    if (drawerCloseTimer.current) clearTimeout(drawerCloseTimer.current);
    setIsDrawerMounted(true);
    setIsSidebarOpen(true);
  }, []);

  const closeSidebar = useCallback(() => {
    setIsSidebarOpen(false);
    if (drawerCloseTimer.current) clearTimeout(drawerCloseTimer.current);
    drawerCloseTimer.current = setTimeout(() => setIsDrawerMounted(false), 220);
  }, []);

  const drawerProgress = useSharedValue(0);
  useEffect(() => {
    drawerProgress.value = withTiming(isSidebarOpen ? 1 : 0, {
      duration: Motion.base,
      easing: Easing.out(Easing.cubic),
    });
  }, [drawerProgress, isSidebarOpen]);
  const drawerPanelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (1 - drawerProgress.value) * -SIDEBAR_WIDTH }],
  }));
  const drawerBackdropStyle = useAnimatedStyle(() => ({ opacity: drawerProgress.value }));

  // Public QR verification must remain reachable for consumers without an account.
  const publicBatchToken = pathname.startsWith('/verify/batch/')
    ? pathname.slice('/verify/batch/'.length).split('/')[0]
    : '';
  if (publicBatchToken) {
    return <PublicBatchVerificationScreen token={decodeURIComponent(publicBatchToken)} />;
  }
  const publicPackToken = pathname.startsWith('/verify/pack/')
    ? pathname.slice('/verify/pack/'.length).split('/')[0]
    : '';
  if (publicPackToken) {
    return <PublicPackVerificationScreen token={decodeURIComponent(publicPackToken)} />;
  }

  if (loading) {
    return <AyurvedicLoader message="शेखर बंधु औषधालय में आपका स्वागत है" />;
  }

  if (!user) {
    return <LoginScreen />;
  }

  // MR and factory users live in their own workspace; any other path sends them home.
  if (shouldRedirectToHome(profile, pathname)) {
    return <Redirect href={resolveHomePath(profile)} />;
  }

  return (
    <View style={[styles.wrapper, isDesktop && styles.wrapperDesktop]}>
      <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />

      {hasNetworkStatus && !isOnline && !isOfflineBannerDismissed && (
        <View style={styles.offlineBanner} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Ionicons name="cloud-offline-outline" size={18} color={colors.warning} />
          <Text style={styles.offlineBannerText}>You're offline — changes may not save.</Text>
          <TouchableOpacity
            onPress={() => setIsOfflineBannerDismissed(true)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss offline notification"
            hitSlop={8}
            style={styles.offlineBannerDismiss}
          >
            <Ionicons name="close" size={18} color={colors.text.secondary} />
          </TouchableOpacity>
        </View>
      )}
      
      {globalLoading && (
        <Modal transparent visible={globalLoading} animationType="none" onRequestClose={() => undefined}>
          {/* The loader paints its own dimmed full-screen backdrop and centres its card, so this wrapper must
              fill the modal. A size-less wrapper collapses the card to the width of one word. */}
          <View style={styles.flexFill} accessibilityRole="progressbar" accessibilityLabel="Loading workspace" accessibilityState={{ busy: true }}>
            <AyurvedicLoader />
          </View>
        </Modal>
      )}

      <GlobalSearchModal visible={isSearchVisible} onClose={() => setIsSearchVisible(false)} />

      {/* The offline banner is a full-width bar above the shell, so the shell (sidebar + content) lives in its own row. */}
      <View style={[styles.shell, isDesktop && styles.shellDesktop]}>
      {/* Desktop: the sidebar is a fixed, full-height column carrying the brand; only the content column scrolls. */}
      {isDesktop && !isWorkspaceShell && (
        <View style={styles.fixedSidebar}>
          <TouchableOpacity
            onPress={() => router.push('/')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Go to dashboard"
            style={styles.sidebarBrand}
          >
            <Image source={require('../assets/logo.png')} style={styles.width36Height36BorderRadiusXs} resizeMode="contain" />
            <View style={styles.colCenter}>
              <Text style={styles.bodySmStrong}>SHEKHAR BANDHU</Text>
              <Text style={styles.eyebrowColorPrimaryMarginTop1}>AUSHADHALAYA</Text>
            </View>
          </TouchableOpacity>
          <View style={styles.fillMinHeight0}>
            <Sidebar isOnline={isOnline} logout={logout} />
          </View>
        </View>
      )}

      <View style={styles.contentColumn}>
        {/* Top navigation sits above the content, to the right of the fixed sidebar. */}
        {!isWorkspaceShell && (
          <TopHeader user={user} isOnline={isOnline} logout={logout} toggleSidebar={openSidebar} />
        )}

        <View style={styles.mainContainer}>
        {/* Mobile Navigation Drawer Modal */}
        {!isDesktop && (
          <Modal
            transparent
            visible={isDrawerMounted}
            animationType="none"
            onRequestClose={closeSidebar}
          >
            <View style={styles.drawerOverlay}>
              <Animated.View style={[styles.drawerBackdrop, drawerBackdropStyle]}>
                <Pressable style={StyleSheet.absoluteFill} onPress={closeSidebar} />
              </Animated.View>
              <Animated.View style={[styles.drawerContent, { paddingTop: insets.top }, drawerPanelStyle]}>
                <View style={styles.drawerHeader}>
                  <Text style={styles.drawerTitle} numberOfLines={1}>SHEKHAR BANDHU AUSHADHALAYA</Text>
                  <TouchableOpacity onPress={closeSidebar} style={styles.drawerCloseBtn} accessibilityRole="button" accessibilityLabel="Close navigation menu">
                    <Ionicons name="close" size={24} color={colors.text.primary} />
                  </TouchableOpacity>
                </View>
                <View style={styles.flexFill}>
                  <Sidebar onNavigate={closeSidebar} isOnline={isOnline} logout={logout} />
                </View>
              </Animated.View>
            </View>
          </Modal>
        )}

        <View style={styles.flexFill}>
          <ErrorBoundary>
          <Tabs
            tabBar={(props) => (isDesktop || isWorkspaceShell) ? null : <MobileTabBar {...props} permissions={permissions} onMore={openSidebar} />}
            screenOptions={{
              headerShown: false,
              tabBarStyle: isDesktop ? { display: 'none' } : styles.mobileTabBar,
              tabBarShowLabel: true,
              tabBarActiveTintColor: colors.primary,
              tabBarInactiveTintColor: colors.text.secondary,
              tabBarLabelStyle: { ...Typography.caption },
              // Keep visited routes mounted and pause inactive screens. This avoids
              // rebuilding expensive workspaces every time users switch pages.
              lazy: true,
              freezeOnBlur: true,
              animation: 'none',
              // One content width for every page, so a wide monitor does not stretch a
              // ledger to 2000px. The dashboard opts out and stays full-bleed.
              sceneStyle: styles.scene,
            }}
          >
            <Tabs.Screen
              name="index"
              options={{
                title: 'Dashboard',
                sceneStyle: styles.sceneFullBleed,
                tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'grid' : 'grid-outline'} size={size} color={color} />,
              }}
            />
            <Tabs.Screen
              name="leads"
              options={{
                title: 'Leads',
                href: null,
                tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'git-branch' : 'git-branch-outline'} size={size} color={color} />,
              }}
            />
            <Tabs.Screen
              name="reports"
              options={{
                title: 'Reports',
                tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'bar-chart' : 'bar-chart-outline'} size={size} color={color} />,
                href: null,
              }}
            />
            <Tabs.Screen name="parties/customers" options={{ href: null }} />
            <Tabs.Screen name="parties/vendors" options={{ href: null }} />
            <Tabs.Screen name="products" options={{ href: null }} />
            <Tabs.Screen name="compliance" options={{ href: null }} />
            <Tabs.Screen name="payments" options={{ href: null }} />
            <Tabs.Screen name="ageing" options={{ href: null }} />
            <Tabs.Screen name="credit-notes" options={{ href: null }} />
            <Tabs.Screen name="gst-returns" options={{ href: null }} />
            <Tabs.Screen name="inventories" options={{ href: null }} />
            <Tabs.Screen name="inventory-reconciliation" options={{ href: null }} />
            <Tabs.Screen name="inventorydispatch" options={{ href: null }} />
            <Tabs.Screen name="invoices/sale" options={{ href: null }} />
            <Tabs.Screen name="invoices/purchase" options={{ href: null }} />
            <Tabs.Screen name="contacts" options={{ href: null }} />
            <Tabs.Screen name="pipeline" options={{ href: null }} />
            <Tabs.Screen name="quotations" options={{ href: null }} />
            <Tabs.Screen name="login" options={{ href: null }} />
            <Tabs.Screen name="rbac" options={{ href: null }} />
            <Tabs.Screen name="audit" options={{ href: null }} />
            <Tabs.Screen name="queries" options={{ href: null }} />
            <Tabs.Screen name="orders" options={{ title: 'Orders', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'cart' : 'cart-outline'} size={size} color={color} /> }} />
            <Tabs.Screen name="sales-workspace" options={{ title: 'Sales', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'options' : 'options-outline'} size={size} color={color} /> }} />
            <Tabs.Screen name="sales-intelligence" options={{ href: null }} />
            <Tabs.Screen name="salescrm" options={{ href: null }} />
            <Tabs.Screen name="pricing" options={{ href: null }} />
            <Tabs.Screen name="manufacturing" options={{ href: null }} />
            <Tabs.Screen name="stockmovements" options={{ href: null }} />
            <Tabs.Screen name="medicalreps" options={{ href: null }} />
            <Tabs.Screen name="mr-my-day" options={{ title: 'My Day', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'today' : 'today-outline'} size={size} color={color} /> }} />
            <Tabs.Screen name="doctors" options={{ href: null }} />
            <Tabs.Screen name="profile" options={{ href: null }} />
            <Tabs.Screen name="verify/batch/[token]" options={{ href: null }} />
            <Tabs.Screen name="verify/pack/[token]" options={{ href: null }} />
            <Tabs.Screen name="pack-serialisation" options={{ href: null }} />
            <Tabs.Screen name="campaigns" options={{ href: null }} />
            <Tabs.Screen name="mr" options={{ href: null }} />
            <Tabs.Screen name="factory" options={{ href: null }} />
          </Tabs>
          </ErrorBoundary>
        </View>
        </View>
      </View>
      </View>
    </View>
  );
}

export default function RootLayout() {
  useFonts(FONT_ASSETS);
  useEffect(() => {
    // Font loading must not hold the entire workspace behind the native splash screen.
    // AppText uses a platform fallback until each custom face is ready.
    void SplashScreen.hideAsync().catch(() => {});
  }, []);
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <ConfirmProvider>
              <MainLayout />
            </ConfirmProvider>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  wrapper: {
    flex: 1,
    backgroundColor: colors.bg.primary,
  },
  offlineBanner: {
    minHeight: 44,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: colors.warningLight,
    borderBottomWidth: 1,
    borderBottomColor: colors.warning,
  },
  offlineBannerText: {
    ...Typography.bodySm,
    color: colors.text.primary,
    fontWeight: '600',
    flex: 1,
  },
  offlineBannerDismiss: {
    padding: Spacing.xs,
  },
  mainContainer: {
    flex: 1,
    minHeight: 0,
  },
  wrapperDesktop: {
    // Web: lock the shell to the viewport so the page itself never scrolls; only the content column does.
    ...(Platform.OS === 'web' ? ({ height: '100vh', overflow: 'hidden' } as any) : {}),
  },
  shell: {
    flex: 1,
    minHeight: 0,
  },
  shellDesktop: {
    flexDirection: 'row',
  },
  fixedSidebar: {
    width: SIDEBAR_WIDTH,
    height: '100%',
    flexShrink: 0,
    backgroundColor: colors.bg.secondary,
  },
  sidebarBrand: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.snug,
    paddingHorizontal: Spacing.md,
    backgroundColor: colors.bg.secondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  contentColumn: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.bg.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Global Top Header Styles
  topHeader: {
    height: 64,
    backgroundColor: colors.bg.secondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    ...Shadows.header,
  },
  headerBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.snug,
  },
  logoIconBg: {
    width: 32,
    height: 32,
    borderRadius: Radius.sm,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImage: {
    width: 60,
    height: 28,
  },
  headerBrandText: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  headerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.snug,
  },
  headerDivider: {
    width: 1,
    height: 20,
    backgroundColor: colors.border,
  },
  headerUser: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.snug,
  },
  headerAvatar: {
    width: 34,
    height: 34,
    borderRadius: Radius.xl,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  headerAvatarText: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  headerUserInfo: {
    justifyContent: 'center',
  },
  headerUserName: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.xxs },
  roleBadge: {
    alignSelf: 'flex-start',
    paddingVertical: 1,
  },
  roleText: { ...Typography.caption },
  headerBtn: {
    width: 44,
    height: 44,
    minWidth: 44,
    minHeight: 44,
    borderRadius: Radius.sm,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.md,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: Radius.xs,
  },
  badgeText: { ...Typography.caption, marginLeft: Spacing.tight },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.tight,
    paddingHorizontal: Spacing.snug,
    paddingVertical: Spacing.tight,
    backgroundColor: 'transparent',
    borderRadius: Radius.sm,
  },
  logoutBtnText: { ...Typography.caption, color: colors.danger },
  hamburgerBtn: {
    minWidth: 44,
    minHeight: ControlHeight.buttonMd,
    padding: Spacing.snug,
    marginRight: Spacing.xxs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileTabBar: {
    backgroundColor: colors.bg.secondary,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingTop: Spacing.tight,
    flexDirection: 'row',
    alignItems: 'stretch',
    ...Shadows.header,
  },
  mobileTabItem: {
    flex: 1,
    minHeight: ControlHeight.buttonMd,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xxs,
  },
  mobileTabLabel: { ...Typography.eyebrow, textTransform: 'none', letterSpacing: 0.1 },

  // Submenu Styles
  submenuContainer: {
    paddingLeft: Spacing.compact,
    marginTop: Spacing.xxs,
    marginBottom: Spacing.xs,
    borderLeftWidth: 1.5,
    borderLeftColor: colors.border,
    marginLeft: Spacing.md,
    gap: Spacing.xxs,
  },
  submenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.tight,
    paddingHorizontal: Spacing.snug,
    borderRadius: Radius.sm,
  },
  submenuItemActive: {
    backgroundColor: colors.primaryLight,
  },
  submenuText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginLeft: Spacing.snug },
  submenuTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },

  // Mobile Drawer Overlay
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
  },
  drawerBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  drawerContent: {
    width: 272,
    height: '100%',
    flexDirection: 'column',
    backgroundColor: colors.bg.primary,
    ...Shadows.modal,
    paddingTop: Spacing.snug,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.airy,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  drawerTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  drawerCloseBtn: {
    minWidth: 44,
    minHeight: ControlHeight.buttonMd,
    padding: Spacing.snug,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCenterHeight100Fill: { flexDirection: 'row', alignItems: 'center', height: '100%', flex: 1 },
  rowCenterSm: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  width36Height36BorderRadiusXs: { width: 36, height: 36, borderRadius: Radius.xs },
  maxWidth190: { maxWidth: 190 },
  paddingHorizontalComfortable: { paddingHorizontal: Spacing.comfortable },
  flexFill: { flex: 1 },
  scene: { width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center' },
  sceneFullBleed: { width: '100%' },
  colCenter: { flexDirection: 'column', justifyContent: 'center' },
  bodySmStrong: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  eyebrowColorPrimaryMarginTop1: { ...Typography.eyebrow, color: colors.primary, marginTop: 1 },
  fillMinHeight0: { flex: 1, minHeight: 0 }
});
