import { useFonts } from 'expo-font';
import { FONT_ASSETS } from '../constants/fontAssets';
import * as SplashScreen from 'expo-splash-screen';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppText as Text } from './../components/AppText';
import { Tabs, Redirect, useRouter, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Motion } from '../constants/theme';
import { View, StyleSheet, useWindowDimensions, Modal, Pressable, Image, Platform } from 'react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { useLatestRef } from '../utils/useLatestRef';
import { api } from '../utils/api';
import { AuthProvider, useAuth } from '../utils/auth';
import { accessDenialFor, usePermission } from '../utils/permissions';
import { PermissionProvider } from '../utils/PermissionProvider';
import { RouteAccessDenied } from '../components/RouteAccessDenied';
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
import { useReducedMotionPreference } from '../utils/useReducedMotionPreference';
import { GlobalSearchModal } from '../components/GlobalSearchModal';
import PublicBatchVerificationScreen from '../components/PublicBatchVerificationScreen';
import PublicPackVerificationScreen from '../components/PublicPackVerificationScreen';
import { enableScreens } from 'react-native-screens';

void SplashScreen.preventAutoHideAsync().catch(() => {});

// On web `screensEnabled()` starts false, so the tabs' MaybeScreen falls back to a
// plain View and parks every blurred scene at zIndex -1 instead of hiding it. A
// centred scene (maxWidth) then leaves the previous page painted at its edges.
enableScreens(true);

import { TopHeader } from '../features/shell/TopHeader';
import { MobileTabBar } from '../features/shell/MobileTabBar';
import { createStyles } from '../features/shell/shellStyles';
import { RealtimeAlertHost } from '../components/RealtimeAlertHost';
import * as appEvents from '../utils/appEvents';
import { SOCKET_EVENTS, socketEventKey } from '../utils/appEvents';
import { reportCrash } from '../utils/crashReporter';
import { installGlobalErrorHandlers } from '../utils/globalErrorHandlers';
import { setCrashForwarder } from '../utils/logger';
import { signatureOf } from '../utils/crashSignature';
import appConfig from '../app.json';

// Everything the client logs reaches the reporter from here on, including the errors it
// catches instead of throwing.
setCrashForwarder(reportCrash);

function MainLayout() {
  const { user, loading, logout } = useAuth();
  const { showToast } = useToast();
  // The subscription block below is mounted once; these two are read through
  // refs so an auth-provider render does not tear the socket listeners down.
  const logoutRef = useLatestRef(logout);
  const showToastRef = useLatestRef(showToast);
  const pathname = usePathname();
  const router = useRouter();
  const [isOnline, setIsOnline] = useState(false);
  const [hasNetworkStatus, setHasNetworkStatus] = useState(false);
  const [isOfflineBannerDismissed, setIsOfflineBannerDismissed] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDrawerMounted, setIsDrawerMounted] = useState(false);
  const drawerCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { themeMode, colors } = useTheme();
  const { permissions, status: permissionStatus } = usePermission();
  const { profile } = useWorkspaceProfile();
  const isWorkspaceShell = profile === 'mr' || profile === 'factory';
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const styles = useStyles(createStyles);
  const insets = useSafeAreaInsets();

  const [globalLoading, setGlobalLoading] = useState(false);
  const [isSearchVisible, setIsSearchVisible] = useState(false);
  // The error boundary only sees render errors. A throw inside a press handler, a rejected
  // promise or a web script error is heard here or nowhere.
  const screenRef = useLatestRef(pathname);
  useEffect(() => installGlobalErrorHandlers({
    errorUtils: (globalThis as { ErrorUtils?: never }).ErrorUtils,
    window: typeof window === 'undefined' ? undefined : (window as never),
    screen: () => screenRef.current || undefined,
    onError: report => {
      void reportCrash({
        ...report,
        appVersion: appConfig.expo?.version,
        signature: signatureOf(report),
      });
    },
  }), [screenRef]);

  useEffect(() => {
    const unsubscribeNetInfo = NetInfo.addEventListener(state => {
      const online = state.isInternetReachable ?? state.isConnected;
      if (online === null) return;
      setIsOnline(online);
      setHasNetworkStatus(true);
      if (online) setIsOfflineBannerDismissed(false);
    });

    const sub = appEvents.on('global_loader', (data) => {
      setGlobalLoading(data.isLoading);
    });

    const authSub = appEvents.on('auth_error', () => {
      logoutRef.current();
    });

    const forbiddenSub = appEvents.on('auth_forbidden', () => {
      showToastRef.current('You do not have permission to perform this action.', 'error');
    });

    const searchSub = appEvents.on('open_global_search', () => {
      setIsSearchVisible(true);
    });

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        appEvents.emit('open_global_search');
      }
    };
    if (Platform.OS === 'web') {
      window.addEventListener('keydown', handleGlobalKeyDown);
    }

    // Initialize Socket.io only when an absolute API endpoint is available.

    const socketEvents = SOCKET_EVENTS;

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
      // The audit found these emitted by the server and registered nowhere. Each pattern is
      // the request path the screen for that record already uses, so the cache entry it
      // holds is the one dropped.
      qc_hold_alert: 'batch-productions',
      deviation_updated: 'manufacturing/deviations',
      equipment_updated: 'manufacturing/equipment',
      line_clearance_updated: 'batch-productions',
      mfg_batch_updated: 'batch-productions',
      mfg_batch_released: 'batch-productions',
      mfg_batch_qr_revoked: 'batch-productions',
      mfg_pack_serials_generated: 'batch-productions',
      mfg_pack_serial_revoked: 'batch-productions',
      po_updated: 'purchase-orders',
      purchase_requisition_updated: 'purchase-requisitions',
      supplier_quotation_updated: 'purchase-requisitions',
      supplier_return_updated: 'supplier-returns',
      grn_updated: 'purchase-orders/grn',
      vendor_qualification_updated: 'vendor-qualifications',
      payment_run_updated: 'payment-runs',
      lead_updated: 'leads',
      recall_initiated: 'recalls',
      quality_alert: 'complaints',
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
          // An event whose dataset is not on the client yet has no pattern, and there is
          // nothing to drop for it; the honest answer is to refresh nothing rather than
          // to empty every cached list in the tab.
          const pattern = socketEventCachePatterns[eventName];
          if (pattern) {
            if (cacheInvalidationTimers[pattern]) clearTimeout(cacheInvalidationTimers[pattern]);
            cacheInvalidationTimers[pattern] = setTimeout(() => {
              api.clearCache(pattern);
              delete cacheInvalidationTimers[pattern];
            }, 500);
          }
          appEvents.emit(socketEventKey(eventName), data);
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
    const apiUrlSub = appEvents.on('api_base_url_changed', () => {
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
  }, [logoutRef, showToastRef]);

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
  const reducedMotion = useReducedMotionPreference();
  useEffect(() => {
    drawerProgress.value = withTiming(isSidebarOpen ? 1 : 0, {
      duration: reducedMotion ? 0 : Motion.base,
      easing: Easing.out(Easing.cubic),
    });
  }, [drawerProgress, isSidebarOpen, reducedMotion]);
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

  // The sign-in form is rendered by this layout when the session is missing, so a signed-in
  // user who lands on /login would otherwise get the form inside the workspace shell.
  if (pathname === '/login') {
    return <Redirect href={resolveHomePath(profile)} />;
  }

  // MR and factory users live in their own workspace; any other path sends them home.
  if (shouldRedirectToHome(profile, pathname)) {
    return <Redirect href={resolveHomePath(profile)} />;
  }

  // A page the registry guards but this role cannot open explains itself, instead of
  // rendering an empty screen behind the shell. A failed read is not a refusal, so
  // this only applies once the list has arrived.
  const accessDenial = accessDenialFor({ pathname, status: permissionStatus, permissions });
  if (accessDenial) {
    return <RouteAccessDenied denial={accessDenial} />;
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
              fill the modal. A size-less wrapper collapses the card to the width of one word. The loader
              itself carries the progressbar role, so announcing it here too would say it twice. */}
          <View style={styles.flexFill}>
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
            <Image source={require('../assets/logo.png')} style={styles.brandLogo} resizeMode="contain" />
            <View style={styles.colCenter}>
              <Text style={styles.bodyStrong}>SHEKHAR BANDHU</Text>
              <Text style={styles.brandWordmark}>AUSHADHALAYA</Text>
            </View>
          </TouchableOpacity>
          <View style={styles.fillMinHeight0}>
            {/* The logo block above already carries the mark, so the rail does not repeat it. */}
            <Sidebar isOnline={isOnline} logout={logout} showWordmark={false} />
          </View>
        </View>
      )}

      <View style={styles.contentColumn}>
        {/* Top navigation sits above the content, to the right of the fixed sidebar. */}
        {!isWorkspaceShell && (
          <TopHeader user={user} toggleSidebar={openSidebar} />
        )}
        {/* One row of pages for the workspace the route belongs to. Hidden on the
            dashboard, which has no workspace, and inside the mr/factory shells, which
            draw their own navigation. */}
        {!isWorkspaceShell && <WorkspaceSwitcher />}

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
          <ErrorBoundary
            onError={(error, info) => {
              // Fire and forget: the reporter swallows its own failures, and a crash screen
              // must not wait on the network to appear.
              void reportCrash({
                name: error.name,
                message: error.message || 'Render error with no message',
                stack: error.stack,
                componentStack: info?.componentStack || undefined,
                screen: pathname || undefined,
                userId: user?.id ? String(user.id) : undefined,
              });
            }}
          >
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
            <Tabs.Screen name="payments/runs" options={{ href: null }} />
            <Tabs.Screen name="ageing" options={{ href: null }} />
            <Tabs.Screen name="credit-notes" options={{ href: null }} />
            <Tabs.Screen name="gst-returns" options={{ href: null }} />
            <Tabs.Screen name="accounting" options={{ href: null }} />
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
            <Tabs.Screen name="mr-my-day" options={{ title: 'My day', tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'today' : 'today-outline'} size={size} color={color} /> }} />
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

      {/* Recalls, quality alerts and batch releases arrive as a banner over the shell, so a
          reader on any page learns about them without leaving the page. */}
      <RealtimeAlertHost />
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
              <PermissionProvider>
                <MainLayout />
              </PermissionProvider>
            </ConfirmProvider>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

