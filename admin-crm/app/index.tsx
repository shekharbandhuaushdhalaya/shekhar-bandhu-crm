import { formatDate, formatMoneyAuto } from '../utils/format';
import { AppText as Text } from './../components/AppText';
import { lazy, Suspense, useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { FilterChip } from '../components/FilterChip';
import { View, ScrollView, RefreshControl, useWindowDimensions, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';

import { unwrapList } from '../utils/api/core';
import { api, DashboardStats, Invoice, InvoiceItem, Challan, ConsolidatedInventory, ExpiryAlert, CreditNote, Customer, Vendor } from '../utils/api';
import type { ManufacturingAnalytics } from '../utils/api';
import { useTheme, useStyles } from '../utils/themeContext';
import { useAuth } from '../utils/auth';
import { usePermission } from '../utils/permissions';
import { getDashboardDateBounds } from '../utils/dashboardDateRanges';
import { useRetainedQuery } from '../utils/useRetainedQuery';
import type { DashboardDateRange } from '../utils/dashboardDateRanges';
import { getFinalizedSalesCostEstimate } from '../utils/dashboardCostEstimate';
import { getDashboardFinancialSummary } from '../utils/dashboardFinancialSummary';
import { sumPartyBalances } from '../utils/dashboardFinancials';
import { messageOf } from '../utils/errorMessage';
import { MetricTile, QuickActionGrid, Panel, WorkspaceLoading, WorkspaceTabs, WorkspaceTransition, WorkspaceButton } from './../components/WorkspacePrimitives';
import { PageHeader as WorkspaceHeader } from './../components/PageHeader';
import { LowStockAlerts, ExpiryAlerts } from './../components/dashboard/DashboardOverviewWidgets';
import { MonthlySalesWidget } from './../components/dashboard/DashboardFinancialWidgets';
const FullMrAnalyticsTab = lazy(() => import('../features/dashboard/FullMrAnalyticsTab'));
const FullManufacturingAnalyticsTab = lazy(() => import('../features/dashboard/FullManufacturingAnalyticsTab'));
const DashboardMarketingAnalyticsTab = lazy(() => import('../features/dashboard/DashboardMarketingAnalyticsTab'));
import { createStyles } from '../features/dashboard/dashboardStyles';
import * as appEvents from '../utils/appEvents';
import { useSimpleHome } from '../hooks/useSimpleHome';
const SimpleHomeScreen = lazy(() => import('../screens/SimpleHomeScreen').then((m) => ({ default: m.SimpleHomeScreen })));

function getItemTotalPieces(item: Pick<InvoiceItem, 'qty' | 'boxes' | 'packing'>): number {
  const qty = item.qty || 0;
  const boxes = item.boxes || 0;
  const packing = item.packing || 1;
  return qty === boxes * packing ? qty : qty * packing;
}

function WorkspaceDashboard() {
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const chartWidth = isDesktop ? (Math.min(winWidth, 1440) - 240 - 64) * 0.5 - 20 : winWidth - 64;
  const [activeTab, setActiveTab] = useState<'overview' | 'mr_analytics' | 'manufacturing_analytics' | 'marketing_analytics'>('overview');
  const [salesDateRange, setSalesDateRange] = useState<DashboardDateRange>('thisMonth');
  const [refreshing, setRefreshing] = useState(false);
  const [expiryAlertDays, setExpiryAlertDays] = useState<30 | 60 | 90>(60);
  const [mfgDateRange, setMfgDateRange] = useState<DashboardDateRange>('thisMonth');
  const [mfgStockSnapshotDate, setMfgStockSnapshotDate] = useState<string | null>(null);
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

  const overviewQuery = useRetainedQuery(
    'dashboard:overview',
    useCallback(async () => {
      const [s, c, prods] = await Promise.all([
        canQueryAnalytics ? api.getStats() : Promise.resolve({ totalPipeline: 0, closedWon: 0, activeLeadsCount: 0, pendingTasksCount: 0 }),
        canViewContacts ? api.getContacts() : Promise.resolve([]),
        canViewProducts ? api.getProducts() : Promise.resolve([]),
      ]);
      const productList = unwrapList(prods);
      return {
        stats: s,
        contacts: unwrapList(c),
        products: productList,
        lowStockProds: canViewProducts ? productList.filter(p => typeof p.minReorder === 'number' && (p.stockLevel ?? 0) <= p.minReorder) : [],
      };
    }, [canQueryAnalytics, canViewContacts, canViewProducts]),
    'Dashboard data could not be loaded. Check your connection and try again.',
  );

  // Summaries need the invoice book, so they are asked for separately from the fast tiles.
  const setupQuery = useRetainedQuery(
    'dashboard:setup',
    useCallback(async () => {
      const [custsRaw, vendsRaw, invs, purchsRaw, salesRaw, challans, creditNotes] = await Promise.all([
        canViewCustomers ? api.getCustomers() : Promise.resolve([] as Customer[]),
        canViewVendors ? api.getVendors() : Promise.resolve([] as Vendor[]),
        canViewInventory ? api.getConsolidatedInventory() : Promise.resolve([] as ConsolidatedInventory[]),
        canViewInvoices ? api.getPurchaseInvoices('', 'all') : Promise.resolve([] as Invoice[]),
        canViewInvoices ? api.getSaleInvoices('', 'all') : Promise.resolve([] as Invoice[]),
        canViewChallans ? api.getChallans('', 'all') : Promise.resolve([] as Challan[]),
        canViewInvoices && api.getCreditNotes ? api.getCreditNotes() : Promise.resolve([] as CreditNote[]),
      ]);

      // These endpoints answer with a bare array when no page is requested.
      const custs = unwrapList<Customer>(custsRaw);
      const vends = unwrapList<Vendor>(vendsRaw);
      const purchs = unwrapList<Invoice>(purchsRaw);
      const sales = unwrapList<Invoice>(salesRaw);

      let purchaseInvoiceSum = 0;
      purchs.forEach((p) => {
        if (p.isFinalized) {
          (p.items || []).forEach((item) => {
            const pcs = getItemTotalPieces(item);
            const rate = item.rate || 0;
            purchaseInvoiceSum += pcs * rate;
          });
        }
      });

      return {
        recInvoice: sumPartyBalances(custs),
        payInvoice: sumPartyBalances(vends),
        assetValue: Math.max(0, purchaseInvoiceSum - getFinalizedSalesCostEstimate(sales, purchs)),
        consolidatedInv: invs,
        sales,
        purchases: purchs,
        creditNotes,
        challans,
      };
    }, [canViewCustomers, canViewVendors, canViewInventory, canViewInvoices, canViewChallans]),
    'Some dashboard summaries could not be loaded. Check your connection and retry.',
  );

  const stats: DashboardStats = overviewQuery.data?.stats
    ?? { totalPipeline: 0, closedWon: 0, activeLeadsCount: 0, pendingTasksCount: 0 };
  const contacts = useMemo(() => overviewQuery.data?.contacts ?? [], [overviewQuery.data]);
  const products = useMemo(() => overviewQuery.data?.products ?? [], [overviewQuery.data]);
  const lowStockProds = useMemo(() => overviewQuery.data?.lowStockProds ?? [], [overviewQuery.data]);
  const recInvoice = setupQuery.data?.recInvoice ?? 0;
  const payInvoice = setupQuery.data?.payInvoice ?? 0;
  const assetValue = setupQuery.data?.assetValue ?? 0;
  const allSales = useMemo(() => setupQuery.data?.sales ?? [], [setupQuery.data]);
  const allPurchases = useMemo(() => setupQuery.data?.purchases ?? [], [setupQuery.data]);
  const allCreditNotes = useMemo(() => setupQuery.data?.creditNotes ?? [], [setupQuery.data]);
  const allChallans = useMemo(() => setupQuery.data?.challans ?? [], [setupQuery.data]);
  const hasLoadedInitialData = overviewQuery.data !== null;
  const dashboardLoadError = overviewQuery.error || null;
  const workspaceSetupError = setupQuery.error || null;
  const hasLoadedWorkspaceSetupData = setupQuery.data !== null;

  const mfgQuery = useRetainedQuery(
    canViewManufacturingAnalytics && activeTab === 'manufacturing_analytics'
      ? `dashboard:mfg:${mfgDateRange}:${mfgStockSnapshotDate ?? ''}`
      : 'dashboard:mfg:none',
    useCallback(async () => {
      if (!canViewManufacturingAnalytics || activeTab !== 'manufacturing_analytics') return null;
      const { from, to } = getDashboardDateBounds(mfgDateRange);
      const [data, reconciliation] = await Promise.all([
        api.getManufacturingAnalytics(from, to, mfgStockSnapshotDate || undefined),
        api.getProductionMaterialConsumptionReconciliation(from, to).catch((error: unknown) => ({
          error: messageOf(error, 'Production material reconciliation could not be loaded.')
        }))
      ]);
      return { ...data, materialConsumptionReconciliation: reconciliation } as ManufacturingAnalytics;
    }, [activeTab, canViewManufacturingAnalytics, mfgDateRange, mfgStockSnapshotDate]),
    'Manufacturing analytics could not be loaded. Check your connection and try again.',
  );
  const mfgAnalytics = mfgQuery.data ?? null;

  const campaignsQuery = useRetainedQuery(
    canViewMarketingAnalytics && activeTab === 'marketing_analytics' ? 'dashboard:campaigns' : 'dashboard:campaigns:none',
    useCallback(async () => (
      canViewMarketingAnalytics && activeTab === 'marketing_analytics' ? api.getCampaigns() : []
    ), [activeTab, canViewMarketingAnalytics]),
    'Marketing analytics could not be loaded. Check your connection and try again.',
  );
  const campaigns = useMemo(() => campaignsQuery.data ?? [], [campaignsQuery.data]);

  const expiryQuery = useRetainedQuery<ExpiryAlert[]>(
    canViewInventory && activeTab === 'overview' ? `dashboard:expiry:${expiryAlertDays}` : 'dashboard:expiry:none',
    useCallback(async () => {
      if (!canViewInventory || activeTab !== 'overview') return [];
      const result = await api.getFinishedGoodsExpiryAlerts(expiryAlertDays);
      return result.alerts || [];
    }, [activeTab, canViewInventory, expiryAlertDays]),
    'Expiry alerts could not be loaded. Check your connection and try again.',
  );
  const expiryAlerts = useMemo(() => expiryQuery.data ?? [], [expiryQuery.data]);
  const expiryAlertsLoading = expiryQuery.loading;

  const paymentQuery = useRetainedQuery<{ received: number; made: number } | null>(
    canViewReports && canViewPayments ? `dashboard:payments:${salesDateRange}` : 'dashboard:payments:none',
    useCallback(async () => {
      if (!canViewReports || !canViewPayments) return null;
      const { from, to } = getDashboardDateBounds(salesDateRange);
      return api.getPaymentSummary(from!, to!);
    }, [salesDateRange, canViewReports, canViewPayments]),
    'Payment totals could not be loaded for this period.',
  );
  const paymentSummary = paymentQuery.data;
  const paymentSummaryError = paymentQuery.error || null;

  const { reload: reloadExpiryAlerts } = expiryQuery;
  const { reload: reloadOverview } = overviewQuery;
  const { reload: reloadSetup } = setupQuery;
  const { reload: reloadMfg } = mfgQuery;
  const { reload: reloadCampaigns } = campaignsQuery;
  const reloadAll = useCallback(
    () => Promise.all([reloadOverview(), reloadSetup()]),
    [reloadOverview, reloadSetup],
  );

  useEffect(() => {
    const sub1 = appEvents.on('inventory_updated_event', () => { void reloadAll(); });
    const sub2 = appEvents.on('mfg_stage_updated_event', () => { void reloadAll(); });
    const sub3 = appEvents.on('mfg_batch_created_event', () => { void reloadAll(); });
    const sub4 = appEvents.on('new_web_order_event', () => { void reloadAll(); });

    return () => {
      sub1.remove();
      sub2.remove();
      sub3.remove();
      sub4.remove();
    };
  }, [reloadAll]);

  const onRefresh = useCallback(async () => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    setRefreshing(true);
    try {
      api.clearCache();
      await api.checkConnection();
      await reloadAll();
    } catch (error) {
      console.error('Error refreshing dashboard:', error);
    } finally {
      refreshInFlightRef.current = false;
      setRefreshing(false);
    }
  }, [reloadAll]);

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
  const salesPeriodLabel = salesDateRange === 'thisMonth' ? 'this month' : salesDateRange === 'lastMonth' ? 'last month' : 'this quarter';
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
          <View style={styles.dashboardBody}>
            {!hasLoadedInitialData && !dashboardLoadError ? (
              <View style={styles.dashboardBodyInner}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.bodyColorMuted}>Loading dashboard data...</Text>
              </View>
            ) : null}
            {dashboardLoadError ? (
              <Panel title="Dashboard data unavailable" subtitle={dashboardLoadError}>
                <WorkspaceButton label="Retry loading dashboard" variant="secondary" onPress={() => { void reloadAll(); }} style={styles.alignSelfFlexstart} />
              </Panel>
            ) : null}
            {workspaceSetupError ? (
              <Panel title="Some dashboard summaries are unavailable" subtitle={workspaceSetupError}>
                <WorkspaceButton label="Retry summaries" variant="secondary" onPress={() => { void reloadAll(); }} style={styles.alignSelfFlexstart} />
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
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.periodTitle}>Sales & payments this period</Text>
                <View style={styles.chipRow}>
                  {([
                    { id: 'thisMonth', label: 'This month' },
                    { id: 'lastMonth', label: 'Last month' },
                    { id: 'thisQuarter', label: 'This quarter' },
                  ] as { id: DashboardDateRange; label: string }[]).map((option) => (
                    <FilterChip
                      key={option.id}
                      label={option.label}
                      selected={salesDateRange === option.id}
                      onPress={() => setSalesDateRange(option.id)}
                      accessibilityLabel={`${option.label} sales performance window`}
                    />
                  ))}
                </View>
              </View>
            ) : null}
            <View style={styles.tileGrid}>
              {canViewReports && canViewInvoices ? <MetricTile label="Sales revenue" value={formatMoneyAuto(financialSummary.revenue)} helper={`Finalized sales invoices · ${salesPeriodLabel}`} icon="trending-up-outline" tone="success" onPress={() => router.push('/invoices/sale')} /> : null}
              {canViewReports && canViewPayments ? <MetricTile label="Collections" value={paymentSummary ? formatMoneyAuto(paymentSummary.received) : '—'} helper={paymentSummaryError || `Active customer receipts · ${salesPeriodLabel}`} icon="wallet-outline" tone="success" onPress={() => router.push('/payments')} /> : null}
              {canViewReports && canViewCustomers && canViewPayments ? <MetricTile label="Receivables" value={formatMoneyAuto(recInvoice)} helper="Current outstanding customer balances" icon="wallet-outline" tone={recInvoice > 0 ? 'warning' : 'success'} onPress={() => router.push('/ageing')} /> : null}
            </View>
            <View style={styles.quietGrid}>
              {canViewReports && canViewPayments ? <MetricTile label="Vendor payments" value={paymentSummary ? formatMoneyAuto(paymentSummary.made) : '—'} helper={paymentSummaryError || `Active vendor payments · ${salesPeriodLabel}`} icon="cash-outline" tone="info" onPress={() => router.push('/payments')} quiet /> : null}
              {canViewReports && canViewVendors && canViewPayments ? <MetricTile label="Payables" value={formatMoneyAuto(payInvoice)} helper="Current outstanding vendor balances" icon="wallet-outline" tone={payInvoice > 0 ? 'warning' : 'success'} onPress={() => router.push('/parties/vendors')} quiet /> : null}
              {canQueryAnalytics && canViewOrders ? <MetricTile label="Active web orders" value={String(stats.activeWebOrdersCount || 0)} helper="Awaiting sales processing" icon="cart-outline" tone={stats.activeWebOrdersCount ? 'info' : 'success'} onPress={() => router.push('/orders')} quiet /> : null}
            </View>

            {canQueryAnalytics ? <Panel title="Website & margin">
              <View style={styles.quietGrid}>
                <MetricTile quiet flat label="Website sales" value={formatMoneyAuto(Number(stats.totalWebSales || 0))} accessibilityLabel={`Website sales ${formatMoneyAuto(Number(stats.totalWebSales || 0))}`} onPress={canViewOrders ? () => router.push('/orders') : undefined} />
                <MetricTile quiet flat label="Completed deliveries" value={String(stats.completedWebOrdersCount || 0)} accessibilityLabel={`Completed website deliveries ${stats.completedWebOrdersCount || 0}`} onPress={canViewOrders ? () => router.push('/orders') : undefined} />
                <MetricTile quiet flat label="Website enquiries" value={String(stats.webQueriesCount || 0)} accessibilityLabel={`Website enquiries ${stats.webQueriesCount || 0}`} onPress={canViewContacts ? () => router.push('/salescrm') : undefined} />
                {perm.can('report:view') && canViewInvoices ? <MetricTile quiet flat label="Estimated invoice margin" value={formatMoneyAuto(grossProfit)} accessibilityLabel={`Estimated invoice margin ${formatMoneyAuto(grossProfit)} for ${salesPeriodLabel}. Taxable sales less date-effective invoice-derived purchase-rate cost; not reconciled to stock ledger.`} helper={`Taxable sales less date-effective invoice-derived purchase-rate cost · ${salesPeriodLabel} · not reconciled to stock ledger`} onPress={() => router.push('/reports')} /> : null}
                {perm.can('report:view') && canViewInvoices ? <MetricTile quiet flat label="Net purchase-cost estimate" value={formatMoneyAuto(assetValue)} accessibilityLabel={`Net purchase-cost estimate ${formatMoneyAuto(assetValue)}. All-time purchase invoices less estimated sold-product cost; excludes stock-ledger adjustments and production consumption.`} helper="Purchase invoices less estimated sold-product cost; excludes stock-ledger adjustments and production consumption" onPress={canViewInventory ? () => router.push('/inventories') : undefined} /> : null}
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
                  <Panel title="Needs attention" subtitle="Critical operational alerts requiring action." style={styles.padding0}>
                    {canViewProducts ? <LowStockAlerts products={lowStockProds} /> : null}
                    {canViewInventory ? (
                      <>
                        <View style={styles.toolbar}>
                          <Text style={styles.captionColorSecondaryFontWeight600}>Expiry window</Text>
                          {([30, 60, 90] as const).map((days) => (
                            <FilterChip
                              key={days}
                              label={`${days} days`}
                              selected={expiryAlertDays === days}
                              onPress={() => {
                                if (days === expiryAlertDays) return;
                                setExpiryAlertDays(days);
                              }}
                              accessibilityLabel={`Show expiry alerts for the next ${days} days`}
                            />
                          ))}
                        </View>
                        <ExpiryAlerts alerts={expiryAlerts} loading={expiryAlertsLoading} error={expiryQuery.error || undefined} onRetry={reloadExpiryAlerts} />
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
                error={mfgQuery.error || null}
                onRetry={reloadMfg}
                dateRange={mfgDateRange}
                snapshotDate={mfgStockSnapshotDate}
                onSnapshotDateChange={(date) => {
                  if (date === mfgStockSnapshotDate) return;
                  setMfgStockSnapshotDate(date);
                }}
                onDateRangeChange={(range) => {
                  if (range === mfgDateRange) return;
                  setMfgDateRange(range);
                }}
              />
            ) : (
              <DashboardMarketingAnalyticsTab campaigns={campaigns} error={campaignsQuery.error || null} onRetry={reloadCampaigns} />
            )}
          </Suspense>
        )}
      </WorkspaceTransition></ScrollView>
    </View>
  );
}

/**
 * The home is one of two surfaces. A person whose simple home is on gets the large
 * buttons; everybody else, and anybody who asks for the full workspace, gets the
 * dashboard exactly as it was. The choice is read once per visit, not per render.
 */
export default function HomeScreen() {
  const { mode, language, saving, save } = useSimpleHome();
  const [showWorkspace, setShowWorkspace] = useState(false);

  const useWorkspace = useCallback(() => {
    setShowWorkspace(true);
    save({ simpleHome: false }).catch(() => { /* the workspace is already on screen */ });
  }, [save]);

  const changeLanguage = useCallback((next: 'en' | 'hi') => {
    save({ uiLanguage: next }).catch(() => { /* the label keeps its current language */ });
  }, [save]);

  if (mode === 'workspace' || showWorkspace) return <WorkspaceDashboard />;
  return (
    <Suspense fallback={<WorkspaceLoading title="Loading home…" message="Preparing the buttons for this role." />}>
      <SimpleHomeScreen
        language={language}
        saving={saving}
        onChangeLanguage={changeLanguage}
        onUseWorkspace={useWorkspace}
      />
    </Suspense>
  );
}
