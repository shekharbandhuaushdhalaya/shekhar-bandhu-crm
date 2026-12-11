import { formatDate, formatMoneyAuto, formatNumber } from '../utils/format';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppText as Text } from './../components/AppText';
import { lazy, Suspense, useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, useWindowDimensions, Pressable, ActivityIndicator, DeviceEventEmitter } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography } from '../constants/theme';
import { api, DashboardStats, Activity, Contact, Product, Invoice, Challan, ConsolidatedInventory, MrDashboardSummary, ExpiryAlert, Campaign } from '../utils/api';
import { useTheme, useStyles } from '../utils/themeContext';
import { useAuth } from '../utils/auth';
import { usePermission } from '../utils/permissions';
import { getDashboardDateBounds } from '../utils/dashboardDateRanges';
import type { DashboardDateRange } from '../utils/dashboardDateRanges';
import { getFinalizedSalesCostEstimate } from '../utils/dashboardCostEstimate';
import { getDashboardFinancialSummary } from '../utils/dashboardFinancialSummary';
import { sumPartyBalances } from '../utils/dashboardFinancials';
import { MetricTile, QuickActionGrid, Panel, EmptyState, WorkspaceTabs, WorkspaceLoading, WorkspaceTransition, WorkspaceButton } from './../components/WorkspacePrimitives';
import { PageHeader as WorkspaceHeader } from './../components/PageHeader';
import DashboardPulseMetric from './../components/dashboard/DashboardPulseMetric';
import { PipelineChart, ActivityFeed, LowStockAlerts, ExpiryAlerts } from './../components/dashboard/DashboardOverviewWidgets';
import { MonthlySalesWidget, RadialOverviewChart } from './../components/dashboard/DashboardFinancialWidgets';
const FullMrAnalyticsTab = lazy(() => import('./dashboard/FullMrAnalyticsTab'));
const FullManufacturingAnalyticsTab = lazy(() => import('./dashboard/FullManufacturingAnalyticsTab'));
const DashboardMarketingAnalyticsTab = lazy(() => import('./dashboard/DashboardMarketingAnalyticsTab'));
import { PLATFORM_LABELS } from './dashboard/dashboardConstants';
import { createStyles } from './dashboard/dashboardStyles';

function getItemTotalPieces(item: any): number {
  const qty = item.qty || 0;
  const boxes = item.boxes || 0;
  const packing = item.packing || 1;
  return qty === boxes * packing ? qty : qty * packing;
}

export default function DashboardScreen() {
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const chartWidth = isDesktop ? (Math.min(winWidth, 1440) - 240 - 64) * 0.5 - 20 : winWidth - 64;
  const [activeTab, setActiveTab] = useState<'overview' | 'mr_analytics' | 'manufacturing_analytics' | 'marketing_analytics'>('overview');
  const [mfgAnalytics, setMfgAnalytics] = useState<any>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [stats, setStats] = useState<DashboardStats>({ totalPipeline: 0, closedWon: 0, activeLeadsCount: 0, pendingTasksCount: 0 });
  const [activities, setActivities] = useState<Activity[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [recInvoice, setRecInvoice] = useState(0);
  const [payInvoice, setPayInvoice] = useState(0);
  const [assetValue, setAssetValue] = useState(0);
  const [salesVolume, setSalesVolume] = useState(0);
  const [allPurchases, setAllPurchases] = useState<any[]>([]);
  const [allCreditNotes, setAllCreditNotes] = useState<any[]>([]);
  const [salesDateRange, setSalesDateRange] = useState<DashboardDateRange>('thisMonth');
  const [paymentSummary, setPaymentSummary] = useState<{ received: number; made: number } | null>(null);
  const [paymentSummaryError, setPaymentSummaryError] = useState<string | null>(null);
  const [lowStockProds, setLowStockProds] = useState<Product[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [consolidatedInv, setConsolidatedInv] = useState<ConsolidatedInventory[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [hasLoadedInitialData, setHasLoadedInitialData] = useState(false);
  const [dashboardLoadError, setDashboardLoadError] = useState<string | null>(null);
  const [workspaceSetupError, setWorkspaceSetupError] = useState<string | null>(null);
  const [hasLoadedWorkspaceSetupData, setHasLoadedWorkspaceSetupData] = useState(false);
  const [allSales, setAllSales] = useState<Invoice[]>([]);
  const [allChallans, setAllChallans] = useState<Challan[]>([]);
  const [expiryAlerts, setExpiryAlerts] = useState<ExpiryAlert[]>([]);
  const [expiryAlertDays, setExpiryAlertDays] = useState<30 | 60 | 90>(60);
  const [mfgDateRange, setMfgDateRange] = useState<DashboardDateRange>('thisMonth');
  const [mfgStockSnapshotDate, setMfgStockSnapshotDate] = useState<string | null>(null);
  const [expiryAlertsLoading, setExpiryAlertsLoading] = useState(true);
  const [deferredLoaded, setDeferredLoaded] = useState({ mfg: false, marketing: false, expiry: false });
  const [deferredErrors, setDeferredErrors] = useState<{ mfg: string | null; marketing: string | null; expiry: string | null }>({ mfg: null, marketing: null, expiry: null });
  const deferredLoadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dashboardLoadSequence = useRef(0);
  const isMountedRef = useRef(true);
  const refreshInFlightRef = useRef(false);
  
  const { user } = useAuth();
  const perm = usePermission();
  const canQueryAnalytics = perm.can('analytics:query');
  const canViewReports = perm.can('report:view');
  const canViewContacts = perm.can('contact:view');
  const canViewProducts = perm.can('product:view');
  const canViewCustomers = perm.can('customer:view');
  const canViewVendors = perm.can('vendor:view');
  const canViewInvoices = perm.can('invoice:view');
  const canViewOrders = perm.can('order:view');
  const canViewPayments = perm.can('payment:view');
  const canViewChallans = perm.can('challan:view');
  const canViewInventory = perm.can('inventory:view');
  const canViewMrAnalytics = perm.can('mr:view');
  const canViewManufacturingAnalytics = perm.can('manufacturing:view');
  const canViewMarketingAnalytics = perm.can('campaign:view');
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const router = useRouter();

  const load = useCallback(async () => {
    const requestId = ++dashboardLoadSequence.current;
    // 1. Phase 1: Fast Loading (Critical Path)
    try {
      const [s, a, c, prods] = await Promise.all([
        canQueryAnalytics ? api.getStats() : Promise.resolve({ totalPipeline: 0, closedWon: 0, activeLeadsCount: 0, pendingTasksCount: 0 }),
        canQueryAnalytics ? api.getActivities() : Promise.resolve([]),
        canViewContacts ? api.getContacts() : Promise.resolve([]),
        canViewProducts ? api.getProducts() : Promise.resolve([]),
      ]);

      if (requestId !== dashboardLoadSequence.current) return;
      setStats(s);
      setActivities(a);
      setContacts(c);
      setProducts(prods);
      setHasLoadedInitialData(true);
      setDashboardLoadError(null);
      setLowStockProds(canViewProducts ? prods.filter((p: any) => typeof p.minReorder === 'number' && p.stockLevel <= p.minReorder) : []);
    } catch (error) {
      if (requestId === dashboardLoadSequence.current) {
        console.error('Error loading dashboard overview:', error);
        setDashboardLoadError('Dashboard data could not be loaded. Check your connection and try again.');
      }
      return;
    }

    // 2. Phase 2: Deferred Heavy Background Loading
    // Coalesce rapid refresh/event-triggered loads and avoid scheduling work after unmount.
    if (deferredLoadTimer.current) clearTimeout(deferredLoadTimer.current);
    deferredLoadTimer.current = setTimeout(async () => {
      deferredLoadTimer.current = null;
      try {
        const [custs, vends, invs, purchs, sales, challans, creditNotes] = await Promise.all([
          canViewCustomers ? api.getCustomers() : Promise.resolve([] as any[]),
          canViewVendors ? api.getVendors() : Promise.resolve([] as any[]),
          canViewInventory ? api.getConsolidatedInventory() : Promise.resolve([] as ConsolidatedInventory[]),
          canViewInvoices ? api.getPurchaseInvoices('', 'all') : Promise.resolve([] as any[]),
          canViewInvoices ? api.getSaleInvoices('', 'all') : Promise.resolve([] as any[]),
          canViewChallans ? api.getChallans('', 'all') : Promise.resolve([] as any[]),
          canViewInvoices && api.getCreditNotes ? api.getCreditNotes() : Promise.resolve([] as any[]),
        ]);

        if (requestId !== dashboardLoadSequence.current) return;
        const recInvoiceSum = sumPartyBalances(custs);
        const payInvoiceSum = sumPartyBalances(vends);
        
        // Calculate the asset value: purchases minus sales at purchase price
        let purchaseInvoiceSum = 0;

        
        purchs.forEach((p: any) => {
          if (p.isFinalized) {
            (p.items || []).forEach((item: any) => {
              const pcs = getItemTotalPieces(item);
              const rate = item.rate || 0;
              const val = pcs * rate;
              purchaseInvoiceSum += val;
              
            });
          }
        });

        const saleInvoiceSub = getFinalizedSalesCostEstimate(sales, purchs);

        const assetInvoiceSum = Math.max(0, purchaseInvoiceSum - saleInvoiceSub);
        const volSum = custs.reduce((sum: number, cust: any) => sum + (cust.salesVolume || 0), 0);
        
        setRecInvoice(recInvoiceSum);
        setPayInvoice(payInvoiceSum);
        setAssetValue(assetInvoiceSum);
        setSalesVolume(volSum);
        setConsolidatedInv(invs);
        setAllSales(sales);
        setAllPurchases(purchs);
        setAllCreditNotes(creditNotes);
        setAllChallans(challans);
        setHasLoadedWorkspaceSetupData(true);
        setWorkspaceSetupError(null);
      } catch (err) {
        if (requestId === dashboardLoadSequence.current) {
          console.error('Error in deferred dashboard load:', err);
          setWorkspaceSetupError('Some dashboard summaries could not be loaded. Check your connection and retry.');
        }
      }
    }, 150);
  }, [canQueryAnalytics, canViewContacts, canViewProducts, canViewCustomers, canViewVendors, canViewInvoices, canViewChallans, canViewInventory]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      dashboardLoadSequence.current += 1;
      if (deferredLoadTimer.current) {
        clearTimeout(deferredLoadTimer.current);
        deferredLoadTimer.current = null;
      }
    };
  }, []);

  // Load expensive dashboard sections only when their tab is opened. This
  // keeps the first paint focused on the operational overview.
  const retryDeferredLoad = useCallback((section: 'mfg' | 'marketing' | 'expiry') => {
    setDeferredErrors((value) => ({ ...value, [section]: null }));
    if (section === 'expiry') setExpiryAlertsLoading(true);
    setDeferredLoaded((value) => ({ ...value, [section]: false }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadDeferred = async () => {
      if (activeTab === 'manufacturing_analytics' && !deferredLoaded.mfg) {
        try {
          const { from, to } = getDashboardDateBounds(mfgDateRange);
          setMfgAnalytics(null);
          const [data, reconciliation] = await Promise.all([
            api.getManufacturingAnalytics(from, to, mfgStockSnapshotDate || undefined),
            api.getProductionMaterialConsumptionReconciliation(from, to).catch((error: any) => ({
              error: error?.message || 'Production material reconciliation could not be loaded.'
            }))
          ]);
          if (!cancelled) {
            setMfgAnalytics({ ...data, materialConsumptionReconciliation: reconciliation });
            setDeferredErrors((value) => ({ ...value, mfg: null }));
          }
        } catch (error) {
          console.error('Error loading manufacturing analytics:', error);
          if (!cancelled) setDeferredErrors((value) => ({ ...value, mfg: 'Manufacturing analytics could not be loaded. Check your connection and try again.' }));
        } finally {
          if (!cancelled) setDeferredLoaded((value) => ({ ...value, mfg: true }));
        }
      } else if (activeTab === 'marketing_analytics' && !deferredLoaded.marketing) {
        try {
          const data = await api.getCampaigns();
          if (!cancelled) {
            setCampaigns(data);
            setDeferredErrors((value) => ({ ...value, marketing: null }));
          }
        } catch (error) {
          console.error('Error loading marketing analytics:', error);
          if (!cancelled) setDeferredErrors((value) => ({ ...value, marketing: 'Marketing analytics could not be loaded. Check your connection and try again.' }));
        } finally {
          if (!cancelled) setDeferredLoaded((value) => ({ ...value, marketing: true }));
        }
      }
      if (!canViewInventory && !cancelled && !deferredLoaded.expiry && activeTab === 'overview') {
        setExpiryAlertsLoading(false);
        setDeferredLoaded((value) => ({ ...value, expiry: true }));
      }
      if (canViewInventory && !cancelled && !deferredLoaded.expiry && activeTab === 'overview') {
        try {
          const result = await api.getFinishedGoodsExpiryAlerts(expiryAlertDays);
          if (!cancelled) {
            setExpiryAlerts(result.alerts || []);
            setDeferredErrors((value) => ({ ...value, expiry: null }));
          }
        } catch (error) {
          console.error('Error loading finished goods expiry alerts:', error);
          if (!cancelled) setDeferredErrors((value) => ({ ...value, expiry: 'Expiry alerts could not be loaded. Check your connection and try again.' }));
        } finally {
          if (!cancelled) {
            setExpiryAlertsLoading(false);
            setDeferredLoaded((value) => ({ ...value, expiry: true }));
          }
        }
      }
    };
    loadDeferred();
    return () => { cancelled = true; };
  }, [activeTab, deferredLoaded, canViewInventory, expiryAlertDays, mfgDateRange, mfgStockSnapshotDate]);

  useEffect(() => {
    if (!canViewReports || !canViewPayments) {
      setPaymentSummary(null);
      setPaymentSummaryError(null);
      return;
    }

    let cancelled = false;
    setPaymentSummary(null);
    setPaymentSummaryError(null);
    const { from, to } = getDashboardDateBounds(salesDateRange);
    api.getPaymentSummary(from!, to!)
      .then((summary) => {
        if (!cancelled) {
          setPaymentSummary(summary);
          setPaymentSummaryError(null);
        }
      })
      .catch((error) => {
        console.error('Error loading dashboard payment summary:', error);
        if (!cancelled) setPaymentSummaryError('Payment totals could not be loaded for this period.');
      });

    return () => { cancelled = true; };
  }, [salesDateRange, canViewReports, canViewPayments]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const sub1 = DeviceEventEmitter.addListener('inventory_updated_event', () => load());
    const sub2 = DeviceEventEmitter.addListener('mfg_stage_updated_event', () => load());
    const sub3 = DeviceEventEmitter.addListener('mfg_batch_created_event', () => load());
    const sub4 = DeviceEventEmitter.addListener('new_web_order_event', () => load());

    return () => {
      sub1.remove();
      sub2.remove();
      sub3.remove();
      sub4.remove();
    };
  }, [load]);

  const onRefresh = useCallback(async () => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    setRefreshing(true);
    try {
      api.clearCache();
      await api.checkConnection();
      if (!isMountedRef.current) return;
      await load();
    } catch (error) {
      console.error('Error refreshing dashboard:', error);
      if (isMountedRef.current) {
        setDashboardLoadError('Dashboard refresh failed. Check your connection and try again.');
      }
    } finally {
      refreshInFlightRef.current = false;
      if (isMountedRef.current) setRefreshing(false);
    }
  }, [load]);

  const overviewTabs = [
    { id: 'overview' as const, label: 'Overview', icon: 'grid-outline' as const },
    ...(canViewMrAnalytics ? [{ id: 'mr_analytics' as const, label: 'MR & Field', icon: 'people-outline' as const }] : []),
    ...(canViewManufacturingAnalytics ? [{ id: 'manufacturing_analytics' as const, label: 'Manufacturing', icon: 'construct-outline' as const }] : []),
    ...(canViewMarketingAnalytics ? [{ id: 'marketing_analytics' as const, label: 'Marketing ROI', icon: 'megaphone-outline' as const }] : []),
  ];

  const financialSummary = useMemo(
    () => getDashboardFinancialSummary(allSales, allPurchases, allCreditNotes, salesDateRange),
    [allSales, allPurchases, allCreditNotes, salesDateRange]
  );
  const grossProfit = financialSummary.grossProfit;
  const salesPeriodLabel = salesDateRange === 'thisMonth' ? 'This Month' : salesDateRange === 'lastMonth' ? 'Last Month' : 'This Quarter';
  const greetingName = user?.name?.split(' ')[0] || 'Team';
  const todayLabel = formatDate(new Date(), 'longWeekday');

  return (
    <View style={styles.container}>
      <WorkspaceHeader
        eyebrow={todayLabel}
        title={`Welcome back, ${greetingName}`}
        subtitle="A focused view of sales, collections and inventory attention — without the clutter."
        actions={[
          ...(perm.can('invoice:create') || perm.can('order:create') ? [{ label: 'New sale', icon: 'add' as const, onPress: () => router.push('/sales-workspace') }] : []),
          ...(perm.can('payment:create') ? [{ label: 'Record payment', icon: 'wallet-outline' as const, onPress: () => router.push('/payments'), variant: 'secondary' as const }] : []),
        ]}
      />
      <WorkspaceTabs tabs={overviewTabs} value={activeTab} onChange={setActiveTab} accessibilityLabel="Dashboard sections" />

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      ><WorkspaceTransition value={activeTab}>
        {activeTab === 'overview' ? (
          <View style={{ gap: 22, paddingBottom: 32 }}>
            {!hasLoadedInitialData && !dashboardLoadError ? (
              <View style={{ padding: 24, alignItems: 'center', gap: 10 }}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={{ ...Typography.bodySm, color: colors.text.muted }}>Loading dashboard data...</Text>
              </View>
            ) : null}
            {dashboardLoadError ? (
              <Panel title="Dashboard data unavailable" subtitle={dashboardLoadError}>
                <WorkspaceButton label="Retry loading dashboard" variant="secondary" onPress={() => { void load(); }} style={{ alignSelf: 'flex-start' }} />
              </Panel>
            ) : null}
            {workspaceSetupError ? (
              <Panel title="Some dashboard summaries are unavailable" subtitle={workspaceSetupError}>
                <WorkspaceButton label="Retry summaries" variant="secondary" onPress={() => { void load(); }} style={{ alignSelf: 'flex-start' }} />
              </Panel>
            ) : null}
            {hasLoadedInitialData && hasLoadedWorkspaceSetupData && products.length === 0 && contacts.length === 0 && allSales.length === 0 && allChallans.length === 0 ? (
              <Panel
                title="Get your workspace ready"
                subtitle="Start with the essentials. You can add more details and invite your team as your business grows."
              >
                <QuickActionGrid
                  accessibilityLabel="First steps"
                  items={[
                    ...(perm.can('customer:create') ? [{ label: 'Add customers', icon: 'people-outline' as const, onPress: () => router.push('/parties/customers') }] : []),
                    ...(perm.can('product:create') ? [{ label: 'Add products', icon: 'cube-outline' as const, onPress: () => router.push('/products') }] : []),
                    ...(perm.can('invoice:create') || perm.can('order:create') ? [{ label: 'Create a sale', icon: 'cart-outline' as const, onPress: () => router.push('/sales-workspace') }] : []),
                    ...(perm.can('rbac:manage') ? [{ label: 'Manage users', icon: 'people-circle-outline' as const, onPress: () => router.push('/rbac') }] : []),
                  ]}
                />
              </Panel>
            ) : null}
            {canViewReports && canViewInvoices ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm }}>
                <Text style={{ ...Typography.caption, color: colors.text.secondary, fontWeight: '600' }}>Financial period (sales & payments):</Text>
                {([
                  { id: 'thisMonth', label: 'This Month' },
                  { id: 'lastMonth', label: 'Last Month' },
                  { id: 'thisQuarter', label: 'This Quarter' },
                ] as { id: DashboardDateRange; label: string }[]).map((option) => (
                  <Pressable
                    key={option.id}
                    onPress={() => setSalesDateRange(option.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${option.label} sales performance window`}
                    accessibilityState={{ selected: salesDateRange === option.id }}
                    style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: Radius.sm, backgroundColor: salesDateRange === option.id ? colors.primary : colors.bg.card, borderWidth: 1, borderColor: salesDateRange === option.id ? colors.primary : colors.border }}
                  >
                    <Text style={{ ...Typography.caption, color: salesDateRange === option.id ? colors.onPrimary : colors.text.secondary, fontWeight: '600' }}>{option.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md }}>
              {canViewReports && canViewInvoices ? <MetricTile label="Sales revenue" value={formatMoneyAuto(financialSummary.revenue)} helper={`Finalized sales invoices · ${salesPeriodLabel}`} icon="trending-up-outline" tone="success" onPress={() => router.push('/invoices/sale')} /> : null}
              {canViewReports && canViewPayments ? <MetricTile label="Collections" value={paymentSummary ? formatMoneyAuto(paymentSummary.received) : '—'} helper={paymentSummaryError || `Active customer receipts · ${salesPeriodLabel}`} icon="wallet-outline" tone="success" onPress={() => router.push('/payments')} /> : null}
              {canViewReports && canViewPayments ? <MetricTile label="Vendor payments" value={paymentSummary ? formatMoneyAuto(paymentSummary.made) : '—'} helper={paymentSummaryError || `Active vendor payments · ${salesPeriodLabel}`} icon="cash-outline" tone="info" onPress={() => router.push('/payments')} /> : null}
              {canViewReports && canViewCustomers && canViewPayments ? <MetricTile label="Receivables" value={formatMoneyAuto(recInvoice)} helper="Current outstanding customer balances" icon="wallet-outline" tone={recInvoice > 0 ? 'warning' : 'success'} onPress={() => router.push('/ageing')} /> : null}
              {canViewReports && canViewVendors && canViewPayments ? <MetricTile label="Payables" value={formatMoneyAuto(payInvoice)} helper="Current outstanding vendor balances" icon="wallet-outline" tone={payInvoice > 0 ? 'warning' : 'success'} onPress={() => router.push('/parties/vendors')} /> : null}
              {canQueryAnalytics && canViewOrders ? <MetricTile label="Active web orders" value={String(stats.activeWebOrdersCount || 0)} helper="Awaiting sales processing" icon="cart-outline" tone={stats.activeWebOrdersCount ? 'info' : 'success'} onPress={() => router.push('/orders')} /> : null}
            </View>

            {canQueryAnalytics ? <Panel title="Business pulse" subtitle="Secondary signals kept compact so the dashboard stays easy to scan.">
              <View style={styles.pulseRow}>
                <DashboardPulseMetric
                  value={formatMoneyAuto(Number(stats.totalWebSales || 0))}
                  label="Website sales"
                  accessibilityLabel={`Website sales ₹${formatNumber(Number(stats.totalWebSales || 0))}`}
                  onPress={canViewOrders ? () => router.push('/orders') : undefined}
                />
                <View style={styles.pulseDivider} />
                <DashboardPulseMetric
                  value={String(stats.completedWebOrdersCount || 0)}
                  label="Completed deliveries"
                  accessibilityLabel={`Completed website deliveries ${stats.completedWebOrdersCount || 0}`}
                  onPress={canViewOrders ? () => router.push('/orders') : undefined}
                />
                <View style={styles.pulseDivider} />
                <DashboardPulseMetric
                  value={String(stats.webQueriesCount || 0)}
                  label="Website enquiries"
                  accessibilityLabel={`Website enquiries ${stats.webQueriesCount || 0}`}
                  onPress={canViewContacts ? () => router.push('/salescrm') : undefined}
                />
                {perm.can('report:view') && canViewInvoices ? <>
                  <View style={styles.pulseDivider} />
                  <DashboardPulseMetric value={formatMoneyAuto(grossProfit)} label="Estimated invoice margin" accessibilityLabel={`Estimated invoice margin ₹${formatNumber(grossProfit)} for ${salesPeriodLabel}. Taxable sales less date-effective invoice-derived purchase-rate cost; not reconciled to stock ledger.`} helper={`Taxable sales less date-effective invoice-derived purchase-rate cost · ${salesPeriodLabel} · not reconciled to stock ledger`} onPress={() => router.push('/reports')} />
                </> : null}
                {perm.can('report:view') && canViewInvoices ? <>
                  <View style={styles.pulseDivider} />
                  <DashboardPulseMetric value={formatMoneyAuto(assetValue)} label="Net purchase-cost estimate" accessibilityLabel={`Net purchase-cost estimate ₹${formatNumber(assetValue)}. All-time purchase invoices less estimated sold-product cost; excludes stock-ledger adjustments and production consumption.`} helper="Purchase invoices less estimated sold-product cost; excludes stock-ledger adjustments and production consumption" onPress={canViewInventory ? () => router.push('/inventories') : undefined} />
                </> : null}
              </View>
            </Panel> : null}

            <View style={styles.chartsFeedRow}>
              {canViewReports && canViewInvoices ? (
                <View style={styles.chartWrapper}>
                  <MonthlySalesWidget width={chartWidth} sales={allSales} />
                </View>
              ) : null}
              {(canViewProducts || canViewInventory) ? (
                <View style={styles.feedWrapper}>
                  <Panel title="Needs Attention" subtitle="Critical operational alerts requiring action." style={{ padding: 0 }}>
                    {canViewProducts ? <LowStockAlerts products={lowStockProds} /> : null}
                    {canViewInventory ? (
                      <>
                        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm }}>
                          <Text style={{ ...Typography.caption, color: colors.text.secondary, fontWeight: '600' }}>Expiry window</Text>
                          {([30, 60, 90] as const).map((days) => (
                            <TouchableOpacity
                              key={days}
                              onPress={() => {
                                if (days === expiryAlertDays) return;
                                setExpiryAlertDays(days);
                                retryDeferredLoad('expiry');
                              }}
                              accessibilityRole="button"
                              accessibilityLabel={`Show expiry alerts for the next ${days} days`}
                              accessibilityState={{ selected: expiryAlertDays === days }}
                              style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: Radius.sm, borderWidth: 1, borderColor: expiryAlertDays === days ? colors.primary : colors.border, backgroundColor: expiryAlertDays === days ? colors.primary : colors.bg.card }}
                            >
                              <Text style={{ ...Typography.caption, color: expiryAlertDays === days ? colors.onPrimary : colors.text.secondary }}>{days} days</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        <ExpiryAlerts alerts={expiryAlerts} loading={expiryAlertsLoading} error={deferredErrors.expiry} onRetry={() => retryDeferredLoad('expiry')} />
                      </>
                    ) : null}
                  </Panel>
                </View>
              ) : null}
            </View>
          </View>
        ) : (
          <Suspense fallback={<WorkspaceLoading title="Loading dashboard view…" message="Preparing the selected analytics." />}>
            {activeTab === 'mr_analytics' ? (
              <FullMrAnalyticsTab />
            ) : activeTab === 'manufacturing_analytics' ? (
              <FullManufacturingAnalyticsTab
                mfgAnalytics={mfgAnalytics}
                error={deferredErrors.mfg}
                onRetry={() => retryDeferredLoad('mfg')}
                dateRange={mfgDateRange}
                snapshotDate={mfgStockSnapshotDate}
                onSnapshotDateChange={(date) => {
                  if (date === mfgStockSnapshotDate) return;
                  setMfgStockSnapshotDate(date);
                  setMfgAnalytics(null);
                  setDeferredErrors((value) => ({ ...value, mfg: null }));
                  setDeferredLoaded((value) => ({ ...value, mfg: false }));
                }}
                onDateRangeChange={(range) => {
                  if (range === mfgDateRange) return;
                  setMfgDateRange(range);
                  setMfgAnalytics(null);
                  setDeferredErrors((value) => ({ ...value, mfg: null }));
                  setDeferredLoaded((value) => ({ ...value, mfg: false }));
                }}
              />
            ) : (
              <DashboardMarketingAnalyticsTab campaigns={campaigns} error={deferredErrors.marketing} onRetry={() => retryDeferredLoad('marketing')} />
            )}
          </Suspense>
        )}</WorkspaceTransition></ScrollView>
    </View>
  );
}
