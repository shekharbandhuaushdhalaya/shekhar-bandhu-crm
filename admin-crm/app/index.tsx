import { formatDate, formatMoneyAuto } from '../utils/format';
import { AppText as Text } from './../components/AppText';
import { lazy, Suspense, useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { FilterChip } from '../components/FilterChip';
import { View, ScrollView, RefreshControl, useWindowDimensions, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';

import { api, DashboardStats, ExpiryAlert, DashboardFinancials } from '../utils/api';
import type { ManufacturingAnalytics } from '../utils/api';
import { useTheme, useStyles } from '../utils/themeContext';
import { useAuth } from '../utils/auth';
import { usePermission } from '../utils/permissions';
import { getDashboardDateBounds } from '../utils/dashboardDateRanges';
import { useRetainedQuery } from '../utils/useRetainedQuery';
import type { DashboardDateRange } from '../utils/dashboardDateRanges';
import { dashboardQueryKeys } from '../utils/dashboardQueryKeys';
import { messageOf } from '../utils/errorMessage';
import { MetricTile, QuickActionGrid, Panel, WorkspaceLoading, WorkspaceTabs, WorkspaceTransition, WorkspaceButton } from './../components/WorkspacePrimitives';
import { PageHeader as WorkspaceHeader } from './../components/PageHeader';
import { LowStockAlerts, ExpiryAlerts } from './../components/dashboard/DashboardOverviewWidgets';
import { MonthlySalesWidget } from './../components/dashboard/DashboardFinancialWidgets';
import { logger } from '../utils/logger';
const FullMrAnalyticsTab = lazy(() => import('../features/dashboard/FullMrAnalyticsTab'));
const FullManufacturingAnalyticsTab = lazy(() => import('../features/dashboard/FullManufacturingAnalyticsTab'));
const DashboardMarketingAnalyticsTab = lazy(() => import('../features/dashboard/DashboardMarketingAnalyticsTab'));
import { createStyles } from '../features/dashboard/dashboardStyles';
import { CAMPAIGN_PAGE_SIZE } from '../features/dashboard/dashboardConstants';
import * as appEvents from '../utils/appEvents';
import { useSimpleHome } from '../hooks/useSimpleHome';
const SimpleHomeScreen = lazy(() => import('../screens/SimpleHomeScreen').then((m) => ({ default: m.SimpleHomeScreen })));

const NO_MONTHS = Array<number>(12).fill(0);

const EMPTY_FINANCIALS: DashboardFinancials = {
  range: { id: 'thisMonth', from: '', to: '' },
  revenue: 0,
  monthly: { fy: 0, values: NO_MONTHS, availableFys: [] },
  purchaseInvoicesValue: 0,
  salesCostEstimate: 0,
  netPurchaseCostEstimate: 0,
  hasSales: false,
};

function currentFinancialYearStart(): number {
  const now = new Date();
  const month = now.getMonth();
  return month >= 3 ? now.getFullYear() : now.getFullYear() - 1;
}

function WorkspaceDashboard() {
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const chartWidth = isDesktop ? (Math.min(winWidth, 1440) - 240 - 64) * 0.5 - 20 : winWidth - 64;
  const [activeTab, setActiveTab] = useState<'overview' | 'mr_analytics' | 'manufacturing_analytics' | 'marketing_analytics'>('overview');
  const [salesDateRange, setSalesDateRange] = useState<DashboardDateRange>('thisMonth');
  // Undefined asks the server for the current financial year.
  const [chartFy, setChartFy] = useState<number | undefined>(undefined);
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
  const canViewChallans = perm.can('challan:view');
  const canViewCustomers = perm.can('customer:view');
  const canViewVendors = perm.can('vendor:view');
  const canViewInvoices = perm.can('invoice:view');
  const canViewOrders = perm.can('order:view');
  const canViewPayments = perm.can('payment:view');
  const canViewInventory = perm.can('inventory:view');
  const canViewMrAnalytics = perm.can('mr:view');
  const canViewManufacturingAnalytics = perm.can('manufacturing:view');
  const canViewMarketingAnalytics = perm.can('campaign:view');
  const canViewCampaignAnalytics = perm.can('campaign:analytics');
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const queryKeys = dashboardQueryKeys(perm.status);

  const overviewQuery = useRetainedQuery(
    queryKeys.overview,
    useCallback(async () => {
      const [s, summary] = await Promise.all([
        canQueryAnalytics ? api.getStats() : Promise.resolve({ totalPipeline: 0, closedWon: 0, activeLeadsCount: 0, pendingTasksCount: 0 }),
        api.getDashboardSummary(),
      ]);
      return { stats: s, summary };
    }, [canQueryAnalytics]),
    'Dashboard data could not be loaded. Check your connection and try again.',
  );

  // The money summaries are one request: the server reads the invoice book, so the screen
  // no longer holds it. The key names the question — the period and the chart's year.
  const financialsQuery = useRetainedQuery(
    queryKeys.financials(salesDateRange, chartFy),
    useCallback(async () => (
      canViewInvoices ? api.getDashboardFinancials(salesDateRange, chartFy) : EMPTY_FINANCIALS
    ), [canViewInvoices, salesDateRange, chartFy]),
    'Some dashboard summaries could not be loaded. Check your connection and retry.',
  );

  const stats: DashboardStats = overviewQuery.data?.stats
    ?? { totalPipeline: 0, closedWon: 0, activeLeadsCount: 0, pendingTasksCount: 0 };
  const summary = overviewQuery.data?.summary ?? null;
  const lowStockProds = useMemo(() => summary?.lowStock ?? [], [summary]);
  const challanCount = canViewChallans ? summary?.counts.challans ?? 0 : 0;
  const recInvoice = summary?.receivables ?? 0;
  const payInvoice = summary?.payables ?? 0;
  const financials = financialsQuery.data;
  const assetValue = financials?.netPurchaseCostEstimate ?? 0;
  const salesRevenue = financials?.revenue ?? 0;
  const monthlySales = financials?.monthly.values ?? NO_MONTHS;
  const chartFyLabel = financials?.monthly.fy ?? currentFinancialYearStart();
  const availableFys = financials?.monthly.availableFys ?? [];
  const hasLoadedInitialData = overviewQuery.data !== null;
  const dashboardLoadError = overviewQuery.error || null;
  const workspaceSetupError = financialsQuery.error || null;
  const hasLoadedWorkspaceSetupData = financials !== null;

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

  // The tab prints one page of campaigns plus the firm-wide totals the server sums, so the
  // dashboard never downloads the whole campaign book. The performance block is a second
  // question with its own permission, and it is only asked when the viewer may read it.
  const campaignsQuery = useRetainedQuery(
    canViewMarketingAnalytics && activeTab === 'marketing_analytics' ? 'dashboard:campaigns' : 'dashboard:campaigns:none',
    useCallback(async () => {
      if (!canViewMarketingAnalytics || activeTab !== 'marketing_analytics') {
        return { campaigns: [], total: 0, totals: null, performance: null };
      }
      const [page, performance] = await Promise.all([
        api.getCampaigns(undefined, undefined, undefined, 1, CAMPAIGN_PAGE_SIZE),
        canViewCampaignAnalytics ? api.getCampaignAnalytics() : Promise.resolve(null),
      ]);
      return {
        campaigns: page.items,
        total: page.total,
        totals: page.totals ?? null,
        performance,
      };
    }, [activeTab, canViewMarketingAnalytics, canViewCampaignAnalytics]),
    'Marketing analytics could not be loaded. Check your connection and try again.',
  );
  const campaignRows = campaignsQuery.data?.campaigns ?? [];

  const expiryQuery = useRetainedQuery<{ alerts: ExpiryAlert[]; total: number }>(
    canViewInventory && activeTab === 'overview' ? `dashboard:expiry:${expiryAlertDays}` : 'dashboard:expiry:none',
    useCallback(async () => {
      if (!canViewInventory || activeTab !== 'overview') return { alerts: [], total: 0 };
      const result = await api.getFinishedGoodsExpiryAlerts(expiryAlertDays);
      return { alerts: result.alerts || [], total: result.total ?? (result.alerts || []).length };
    }, [activeTab, canViewInventory, expiryAlertDays]),
    'Expiry alerts could not be loaded. Check your connection and try again.',
  );
  const expiryAlerts = useMemo(() => expiryQuery.data?.alerts ?? [], [expiryQuery.data]);
  const expiryAlertsTotal = expiryQuery.data?.total ?? 0;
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
  const { reload: reloadSetup } = financialsQuery;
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
      logger.error('Error refreshing dashboard:', error);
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
            {hasLoadedInitialData && hasLoadedWorkspaceSetupData && (summary?.counts.products ?? 0) === 0 && (summary?.counts.contacts ?? 0) === 0 && financials?.hasSales !== true && challanCount === 0 ? (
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
              {canViewReports && canViewInvoices ? <MetricTile label="Sales revenue" value={formatMoneyAuto(salesRevenue)} helper={`Finalized sales invoices · ${salesPeriodLabel}`} icon="trending-up-outline" tone="success" onPress={() => router.push('/invoices/sale')} /> : null}
              {canViewReports && canViewPayments ? <MetricTile label="Collections" value={paymentSummary ? formatMoneyAuto(paymentSummary.received) : '—'} helper={paymentSummaryError || `Active customer receipts · ${salesPeriodLabel}`} icon="wallet-outline" tone="success" onPress={() => router.push('/payments')} /> : null}
              {canViewReports && canViewCustomers && canViewPayments ? <MetricTile label="Receivables" value={formatMoneyAuto(recInvoice)} helper="Current outstanding customer balances" icon="wallet-outline" tone={recInvoice > 0 ? 'warning' : 'success'} onPress={() => router.push('/ageing')} /> : null}
            </View>
            <View style={styles.quietGrid}>
              {canViewReports && canViewPayments ? <MetricTile label="Vendor payments" value={paymentSummary ? formatMoneyAuto(paymentSummary.made) : '—'} helper={paymentSummaryError || `Active vendor payments · ${salesPeriodLabel}`} icon="cash-outline" tone="info" onPress={() => router.push('/payments')} quiet /> : null}
              {canViewReports && canViewVendors && canViewPayments ? <MetricTile label="Payables" value={formatMoneyAuto(payInvoice)} helper="Current outstanding vendor balances" icon="wallet-outline" tone={payInvoice > 0 ? 'warning' : 'success'} onPress={() => router.push('/parties/vendors')} quiet /> : null}
              {canQueryAnalytics && canViewOrders ? <MetricTile label="Active web orders" value={String(stats.activeWebOrdersCount || 0)} helper="Awaiting sales processing" icon="cart-outline" tone={stats.activeWebOrdersCount ? 'info' : 'success'} onPress={() => router.push('/orders')} quiet /> : null}
            </View>

            {canQueryAnalytics ? <Panel title="Website">
              <View style={styles.quietGrid}>
                <MetricTile quiet flat label="Website sales" value={formatMoneyAuto(Number(stats.totalWebSales || 0))} accessibilityLabel={`Website sales ${formatMoneyAuto(Number(stats.totalWebSales || 0))}`} onPress={canViewOrders ? () => router.push('/orders') : undefined} />
                <MetricTile quiet flat label="Completed deliveries" value={String(stats.completedWebOrdersCount || 0)} accessibilityLabel={`Completed website deliveries ${stats.completedWebOrdersCount || 0}`} onPress={canViewOrders ? () => router.push('/orders') : undefined} />
                <MetricTile quiet flat label="Website enquiries" value={String(stats.webQueriesCount || 0)} accessibilityLabel={`Website enquiries ${stats.webQueriesCount || 0}`} onPress={canViewContacts ? () => router.push('/salescrm') : undefined} />
                {perm.can('report:view') && canViewInvoices ? <MetricTile quiet flat label="Net purchase-cost estimate" value={formatMoneyAuto(assetValue)} accessibilityLabel={`Net purchase-cost estimate ${formatMoneyAuto(assetValue)}. All-time purchase invoices less estimated sold-product cost; excludes stock-ledger adjustments and production consumption.`} helper="Purchase invoices less estimated sold-product cost; excludes stock-ledger adjustments and production consumption" onPress={canViewInventory ? () => router.push('/inventories') : undefined} /> : null}
              </View>
            </Panel> : null}

            <View style={styles.chartsFeedRow}>
              {canViewReports && canViewInvoices ? (
                <View style={styles.chartWrapper}>
                  <MonthlySalesWidget width={chartWidth} values={monthlySales} fy={chartFyLabel} availableFys={availableFys} onSelectFy={setChartFy} />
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
                        <ExpiryAlerts alerts={expiryAlerts} total={expiryAlertsTotal} loading={expiryAlertsLoading} error={expiryQuery.error || undefined} onRetry={reloadExpiryAlerts} />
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
              <DashboardMarketingAnalyticsTab
                campaigns={campaignRows}
                total={campaignsQuery.data?.total ?? 0}
                totals={campaignsQuery.data?.totals ?? null}
                performance={campaignsQuery.data?.performance ?? null}
                canSeeAnalytics={canViewCampaignAnalytics}
                error={campaignsQuery.error || null}
                onRetry={reloadCampaigns}
              />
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
