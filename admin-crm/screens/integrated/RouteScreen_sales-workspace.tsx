import { formatCount, formatMoneyAuto, formatNumber } from '../../utils/format';
import { AppText as Text } from '../../components/AppText';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { View, ScrollView, RefreshControl, FlatList, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { messageOf } from '../../utils/errorMessage';
import { creditBlockMessage, isCreditBlock } from '../../utils/creditBlock';
import { useTheme, useStyles } from '../../utils/themeContext';
import { api } from '../../utils/api';
import { Spacing, getStatusTone } from '../../constants/theme';
import { EmptyState, MetricTile, Panel, StatusPill, WorkspaceTabBar, WorkspaceTransition, WorkspaceTabs, WorkspaceLoading, WorkspaceError } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { ListToolbar } from '../../components/ListToolbar';
import { HelpTooltip } from '../../components/HelpTooltip';
import { useConfirm } from '../../utils/ConfirmContext';
import { useRetainedList } from '../../utils/useRetainedList';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { useToast } from '../../utils/ToastContext';
import { Money } from '../../components/Money';
import { QuickSalePanel, SchemesPanel, ReturnsPanel, CommissionsPanel, SchemeDraft } from '../../features/sales-workspace/SalesWorkspacePanels';
import { CommissionPoliciesPanel } from '../../features/sales-workspace/CommissionPoliciesPanel';
import { ListRow } from '../../components/ListRow';
import { useAuth } from '../../utils/auth';
import { EditDraftChallanModal } from '../../features/sales-workspace/EditDraftChallanModal';
import { createStyles } from '../../features/sales-workspace/salesWorkspaceStyles';
import type { Challan, Customer, Order, Paginated, Product, SalesCommissionReport, SalesCommissionRow, SalesDashboard, SalesReturn, SalesReturnPage, SalesScheme, SalesWorkspaceSearch, Warehouse } from '../../utils/api';
import { useLatestRef } from '../../utils/useLatestRef';
import { Screen } from '../../components/Screen';
import { usePermission } from '../../utils/permissions';

type Tab = 'dashboard' | 'orders' | 'challans' | 'schemes' | 'returns' | 'commissions';

/** The search endpoint returns one array per collection; these are the fields the chips read. */
type SearchRow = {
  _id: string;
  orderNo?: string;
  challanNo?: string;
  invoiceNo?: string;
  name?: string;
  customerName?: string;
  partyName?: string;
};

const request = <T,>(path: string, init: RequestInit = {}) => api.requestJson<T>(path, init);

export default function SalesWorkspace() {
  const { showToast } = useToast();
  const { colors } = useTheme();
  const { confirm } = useConfirm();
  const perm = usePermission();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ tab?: string; orderId?: string; viewOrderId?: string; viewChallanId?: string }>();
  const styles = useStyles(createStyles);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<SalesWorkspaceSearch | null>(null);
  const [showQuickSale, setShowQuickSale] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [editingChallan, setEditingChallan] = useState<Challan | null>(null);
  const autoFulfillOrderRef = useRef<string | null>(null);
  const viewChallanRequestRef = useRef<string | null>(null);
  const searchRequestRef = useRef(0);
  const pageSize = 25;

  const ordersList = useRetainedList<Order>(
    'sales-workspace:orders',
    async (page) => {
      const result = await request<Order[] | Paginated<Order>>(`/orders?page=${page}&limit=${pageSize}`);
      const items = Array.isArray(result) ? result : result.data || [];
      return {
        data: items,
        page: Array.isArray(result) ? 1 : result.page || page,
        totalPages: Array.isArray(result) ? 1 : result.totalPages || 1,
      };
    },
    'Unable to load sales orders',
  );
  const challansList = useRetainedList<Challan, { draftCount: number }>(
    'sales-workspace:challans',
    async (page) => {
      const result = await api.getChallansPage('', 'all', page, pageSize);
      return {
        data: result.data,
        page: result.pagination.page,
        totalPages: result.pagination.pages,
        extras: result.counts ? { draftCount: result.counts.draft } : undefined,
      };
    },
    'Unable to load challans',
  );
  const returnsList = useRetainedList<SalesReturn>(
    'sales-workspace:returns',
    async (page) => {
      const result = await request<SalesReturn[] | SalesReturnPage>(`/sales-workflow/returns?page=${page}&limit=${pageSize}`);
      const items = Array.isArray(result) ? result : result.items || [];
      return {
        data: items,
        page: Array.isArray(result) ? 1 : result.page || page,
        totalPages: Array.isArray(result) ? 1 : result.totalPages || 1,
      };
    },
    'Unable to load sales returns',
  );
  const commissionsList = useRetainedList<SalesCommissionRow, { total: number }>(
    'sales-workspace:commissions',
    async (page) => {
      const report = await request<SalesCommissionReport>(`/sales-workflow/commissions?page=${page}&limit=${pageSize}`);
      return {
        data: report.rows,
        page: report.page,
        totalPages: report.totalPages,
        extras: { total: report.total },
      };
    },
    'Unable to load commissions',
    (row) => String(row.orderId),
  );
  const orders = ordersList.rows;
  const challans = challansList.rows;
  const returns = returnsList.rows;
  const loadingMore = tab === 'orders' ? ordersList.loadingMore
    : tab === 'challans' ? challansList.loadingMore
      : tab === 'returns' ? returnsList.loadingMore
        : tab === 'commissions' ? commissionsList.loadingMore : false;
  const challanRows = challansList.rows;
  const replaceChallanRows = challansList.replaceRows;
  const setChallans = useCallback((update: (previous: Challan[]) => Challan[]) => {
    replaceChallanRows(update(challanRows));
  }, [challanRows, replaceChallanRows]);

  const [qsCustomer, setQsCustomer] = useState('');
  const [qsProduct, setQsProduct] = useState('');
  const [qsWarehouse, setQsWarehouse] = useState('');
  const [qsQty, setQsQty] = useState('1');
  const [qsBatch, setQsBatch] = useState('');

  const overview = useRetainedQuery(
    'sales-workspace:overview',
    useCallback(async () => {
      const [d, s, cu, pr, wh] = await Promise.all([
        request<SalesDashboard>('/sales-workflow/dashboard'),
        request<SalesScheme[]>('/sales-workflow/schemes'),
        api.fetchAllRows<Customer>('/customers', 'customers'),
        api.fetchAllRows<Product>('/products', 'products'),
        api.fetchAllRows<Warehouse>('/warehouses', 'warehouses'),
      ]);
      return {
        dashboard: d,
        schemes: Array.isArray(s) ? s : [],
        customers: cu,
        products: pr,
        warehouses: wh,
      };
    }, []),
    'Unable to load Sales Workspace',
  );
  const { dashboard, schemes, customers, products, warehouses } = overview.data ?? {
    dashboard: null, schemes: [], customers: [], products: [], warehouses: [],
  };
  const load = overview.reload;
  const initialLoading = overview.loading;
  const loadError = overview.error;

  const handleLoadMoreSalesRecords = tab === 'orders'
    ? ordersList.loadMoreOnScroll
    : tab === 'challans'
      ? challansList.loadMoreOnScroll
      : tab === 'commissions'
        ? commissionsList.loadMoreOnScroll
        : returnsList.loadMoreOnScroll;

  // A deep link chooses the tab once; after that the operator's clicks win, because the
  // applied link is remembered instead of being re-imposed on every render.
  const requestedTab = String(params.tab || '');
  const linkTab: Tab | null = params.viewOrderId
    ? 'orders'
    : (['dashboard', 'orders', 'challans', 'schemes', 'returns', 'commissions'].includes(requestedTab) ? requestedTab as Tab : null);
  const [appliedLinkTab, setAppliedLinkTab] = useState<Tab | null>(linkTab);
  if (linkTab !== appliedLinkTab) {
    setAppliedLinkTab(linkTab);
    if (params.viewOrderId) setTab('orders');
    else if (linkTab) setTab(linkTab);
  }

  const refresh = async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  };

  const doSearch = async () => {
    const requestId = ++searchRequestRef.current;
    if (!search.trim()) {
      setSearchResults(null);
      return;
    }
    try {
      const results = await request<SalesWorkspaceSearch>(`/sales-workflow/search?q=${encodeURIComponent(search.trim())}`);
      if (requestId === searchRequestRef.current) setSearchResults(results);
    } catch (error: unknown) {
      if (requestId === searchRequestRef.current) showToast(`Search: ${messageOf(error, 'Search failed')}`, 'error');
    }
  };

  const approve = async (id: string) => {
    if (busyAction) return;
    setBusyAction(`approve:${id}`);
    try {
      await request(`/orders/${id}/approve`, { method: 'PATCH' });
      await load();
    } catch (error: unknown) {
      showToast(`Approval: ${messageOf(error, 'Request failed')}`, 'error');
    } finally { setBusyAction(''); }
  };

  const createScheme = async (draft: SchemeDraft) => {
    if (busyAction) return;
    setBusyAction('scheme');
    try {
      await request('/sales-workflow/schemes', {
        method: 'POST',
        body: JSON.stringify({ ...draft, active: true }),
      });
      await load();
    } catch (error: unknown) {
      showToast(`Scheme: ${messageOf(error, 'Request failed')}`, 'error');
    } finally { setBusyAction(''); }
  };

  const createQuickSale = async () => {
    if (busyAction) return;
    const idempotencyKey = `ui-quick-sale-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setBusyAction('quick-sale');
    try {
      if (!qsCustomer || !qsProduct || !qsWarehouse) {
        return showToast(`Quick Sale: Select customer, product and warehouse.`, 'warning');
      }
      const quantity = Number(qsQty);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return showToast(`Quick Sale: Enter a quantity greater than zero.`, 'warning');
      }
      const out = await request<{ order: Order; challan: Challan | null }>('/sales-workflow/quick-sale', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          customerId: qsCustomer,
          warehouseId: qsWarehouse,
          items: [{ productId: qsProduct, qty: quantity, batchNo: qsBatch || '' }],
        }),
      });
      setShowQuickSale(false);
      setQsProduct('');
      setQsQty('1');
      setQsBatch('');
      await load();
      await challansList.reload();
      showToast(`Quick Sale: Draft Challan ${out.challan?.challanNo || ''} created. Finalize the Challan to move stock.`, 'success');
    } catch (error: unknown) {
      showToast(`Quick Sale: ${messageOf(error, 'Request failed')}`, 'error');
    } finally { setBusyAction(''); }
  };

  const prepareRemainingChallan = async (order: Order) => {
    if (busyAction) return;
    setBusyAction(`fulfill:${order._id}`);
    try {
      const items = (order.items || [])
        .map((item) => ({
          productId: item.productId,
          qty: Math.max(0, Number(item.qty || 0) + Number(item.freeQty || 0) - Number(item.fulfilledQty || 0)),
        }))
        .filter((item) => item.qty > 0);
      if (!items.length) return showToast(`Fulfillment: This order is already fully fulfilled.`, 'warning');
      const out = await request<{ challan: Challan }>(`/sales-workflow/orders/${order._id}/fulfill`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui-fulfill-${order._id}-${Date.now()}` },
        body: JSON.stringify({ warehouseId: order.warehouseId || qsWarehouse, items }),
      });
      await load();
      await challansList.reload();
      showToast(`Challan prepared: ${out.challan.challanNo} is a draft. Review and finalize it to move stock.`, 'success');
    } catch (error: unknown) {
      showToast(isCreditBlock(error) ? creditBlockMessage(error, 'This dispatch is on hold.') : `Fulfillment: ${messageOf(error, 'Request failed')}`, 'error');
    } finally { setBusyAction(''); }
  };

  const prepareRemainingChallanRef = useLatestRef(prepareRemainingChallan);

  useEffect(() => {
    const challanId = String(params.viewChallanId || '');
    if (!challanId || viewChallanRequestRef.current === challanId) return;
    viewChallanRequestRef.current = challanId;
    setTab('challans');
    let active = true;
    api.getChallan(challanId).then((challan) => {
      if (active && challan?._id) setChallans(current => [challan, ...current.filter(row => String(row._id) !== challanId)]);
    }).catch(() => {
      if (active) showToast('The linked challan could not be loaded. Check your access or refresh the workspace.', 'warning');
    });
    return () => { active = false; };
  }, [params.viewChallanId, setChallans, showToast]);
  // Deep links from Website Orders land here instead of the retired
  // StockMovement archive. Prepare the draft Challan once the order list is
  // available, then leave finalization as an explicit user action.
  useEffect(() => {
    const orderId = String(params.orderId || '');
    if (!orderId || !orders.length || autoFulfillOrderRef.current === orderId) return;
    const order = orders.find((row) => String(row._id) === orderId);
    if (!order) return;
    autoFulfillOrderRef.current = orderId;
    prepareRemainingChallanRef.current(order);
  }, [params.orderId, orders, prepareRemainingChallanRef]);

  const renderOrderCard = ({ item: order }: { item: Order }) => {
    const fulfilled = (order.items || []).reduce((sum, item) => sum + Number(item.fulfilledQty || 0), 0);
    const ordered = (order.items || []).reduce((sum, item) => sum + Number(item.qty || 0) + Number(item.freeQty || 0), 0);
    const pendingApproval = order.approvalStatus === 'pending_approval';
    return (
      <View style={[styles.orderCard, String(params.viewOrderId || '') === String(order._id) ? { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.bg.secondary } : null]}>
        <View style={styles.orderTop}>
          <View style={styles.fillMinWidth220}>
            <View style={styles.orderTitleRow}>
              <Text style={styles.rowMain}>{order.orderNo || `#${order._id.slice(-6)}`}</Text>
              <StatusPill label={(order.status || 'draft').replaceAll('_', ' ')} tone={pendingApproval ? 'warning' : getStatusTone(order.status)} />
            </View>
            <Text style={styles.customerName}>{order.name || 'Customer'}</Text>
            <Text style={styles.rowSub}>{formatCount(order.items?.length || 0, 'item')} • {order.sourcePersonName || order.mrName || order.sourceType || 'Direct'}</Text>
          </View>
          <Money value={order.totalAmount} compact style={styles.orderAmount} />
        </View>
        <View style={styles.fulfillmentTrack}><View style={[styles.fulfillmentFill, { width: `${ordered ? Math.min(100, (fulfilled / ordered) * 100) : 0}%` }]} /></View>
        <View style={styles.orderFooter}>
          <Text style={styles.fulfillmentText}>Fulfilled {fulfilled} of {ordered}</Text>
          <View style={styles.rowActions}>
            {pendingApproval && perm.can('order:approve') ? <WorkspaceButton label="Approve" onPress={() => approve(order._id)} variant="secondary" /> : null}
            {!pendingApproval && !['fulfilled', 'cancelled', 'delivered'].includes(order.status) && perm.can('order:fulfill') ? <WorkspaceButton label="Prepare challan" onPress={() => prepareRemainingChallan(order)} variant="primary" size="sm" icon="document-text-outline" /> : null}
          </View>
        </View>
      </View>
    );
  };

  const actOnChallan = async (challan: Challan, action: 'finalize' | 'convert' | 'reverse') => {
    if (busyAction) return;
    const key = `${action}:${challan._id}`;
    setBusyAction(key);
    try {
      if (action === 'finalize') await api.finalizeChallan(challan._id);
      if (action === 'convert') await api.convertChallanToInvoice(challan._id, `ui-convert-${challan._id}`);
      if (action === 'reverse') {
        setBusyAction('');
        confirm({
          title: 'Reverse challan',
          description: `Reverse ${challan.challanNo}? This creates compensating inventory entries.`,
          destructive: true,
          iconName: 'refresh',
          onConfirm: async () => {
            await api.reverseChallan(challan._id);
            await load();
            await challansList.reload();
          }
        });
        return;
      }
      // `load()` refreshes the overview; the row itself lives in the retained challan list, so it
      // keeps saying "No stock moved yet" until that list is asked again.
      await load();
      await challansList.reload();
      showToast(`Challan: ${action === 'finalize' ? 'Challan finalized.' : 'Sale Invoice created from Challan.'}`, 'success');
    } catch (error: unknown) { showToast(`Challan: ${messageOf(error, `Unable to ${action} Challan`)}`, 'error'); }
    finally { setBusyAction(''); }
  };

  const k: Partial<SalesDashboard['kpis']> = dashboard?.kpis ?? {};
  const tabs = useMemo(() => [
    { id: 'dashboard' as Tab, label: 'Overview', icon: 'grid-outline' as const },
    { id: 'orders' as Tab, label: 'Orders', icon: 'cart-outline' as const, badge: Number(k.pendingApprovals || 0) },
    { id: 'challans' as Tab, label: 'Challans', icon: 'document-text-outline' as const, badge: challansList.extras.draftCount ?? challans.filter((x) => x.status === 'draft').length },
    { id: 'schemes' as Tab, label: 'Schemes', icon: 'pricetags-outline' as const },
    { id: 'returns' as Tab, label: 'Returns', icon: 'return-down-back-outline' as const },
    { id: 'commissions' as Tab, label: 'Commissions', icon: 'cash-outline' as const },
  ], [k.pendingApprovals, challans, challansList.extras.draftCount]);

  const asSearchRows = (rows: readonly unknown[]) => rows as unknown as SearchRow[];
  const searchGroups: [string, SearchRow[]][] = searchResults
    ? [
        ['customer', asSearchRows(searchResults.customers)],
        ['order', asSearchRows(searchResults.orders)],
        ['challan', asSearchRows(searchResults.challans)],
        ['invoice', asSearchRows(searchResults.invoices)],
        ['product', asSearchRows(searchResults.products)],
      ]
    : [];
  const resultGroups = searchGroups.flatMap(([type, rows]) => rows.map((row) => ({ type, ...row })));

  return (
    <Screen>
      <WorkspaceTabBar>
        <WorkspaceTabs tabs={tabs} value={tab} onChange={setTab} />
      </WorkspaceTabBar>

      {showQuickSale ? (
        <QuickSalePanel
          customers={customers}
          warehouses={warehouses}
          products={products}
          customerId={qsCustomer}
          onCustomerChange={setQsCustomer}
          warehouseId={qsWarehouse}
          onWarehouseChange={setQsWarehouse}
          productId={qsProduct}
          onProductChange={setQsProduct}
          qty={qsQty}
          onQtyChange={setQsQty}
          batch={qsBatch}
          onBatchChange={setQsBatch}
          onPrepare={createQuickSale}
          onClose={() => setShowQuickSale(false)}
          busy={busyAction === 'quick-sale'}
        />
      ) : null}

      <ListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        onSubmitEditing={doSearch}
        searchPlaceholder="Search customer, order, challan, invoice or product"
        itemCount={orders ? orders.length : 0}
        primaryAction={{
          label: 'New sale',
          icon: 'add',
          onPress: () => setShowQuickSale(true)
        }}
        containerStyle={{ paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.sm }}
      />

      {resultGroups.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.noShrink} contentContainerStyle={styles.searchResults}>
          {resultGroups.map((x) => (
            <View key={`${x.type}-${x._id}`} style={styles.searchChip}>
              <Text style={styles.searchChipType}>{String(x.type).toUpperCase()}</Text>
              <Text style={styles.searchChipText} numberOfLines={1}>{x.orderNo || x.challanNo || x.invoiceNo || x.name || x.customerName || x.partyName}</Text>
            </View>
          ))}
        </ScrollView>
      ) : null}

      {initialLoading ? <WorkspaceLoading title="Loading sales…" message="Fetching orders, schemes, returns, commissions and stock choices." /> : null}
      {!initialLoading && loadError ? <WorkspaceError message={loadError} onRetry={load} /> : null}
      {!initialLoading && !loadError ? (tab === 'orders' ? (
        <FlatList
          data={orders}
          keyExtractor={(order) => order._id}
          style={styles.flexFill}
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
          ListHeaderComponent={<View style={styles.orderListHeader}><Text style={styles.panelListTitle}>Order pipeline</Text><Text style={styles.panelListSubtitle}>Review fulfillment, approvals and remaining quantities from one place.</Text></View>}
          renderItem={renderOrderCard}
          ListEmptyComponent={<EmptyState icon="cart-outline" title="No sales orders" message="New and website orders will appear here." />}
          onEndReached={handleLoadMoreSalesRecords}
          onEndReachedThreshold={0.45}
          ListFooterComponent={loadingMore ? <WorkspaceLoading title="Loading more orders…" /> : null}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
        />
      ) : (
      <ScrollView
        style={styles.flexFill}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
          const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
          if ((tab === 'challans' || tab === 'returns' || tab === 'commissions') && contentOffset.y + layoutMeasurement.height >= contentSize.height - 320) handleLoadMoreSalesRecords();
        }}
        scrollEventThrottle={300}
      ><WorkspaceTransition value={tab}>
        {tab === 'dashboard' ? (
          <>
            <View style={styles.metricsGrid}>
              <MetricTile label="Sales" value={formatMoneyAuto(k.sales)} icon="trending-up-outline" tone="success" helper="Confirmed sales value" />
              <MetricTile label="Orders" value={formatNumber(Number(k.orders || 0))} icon="cart-outline" helper="Open and recent orders" />
              <MetricTile label="Collections" value={formatMoneyAuto(k.collections)} icon="wallet-outline" tone="info" helper="Receipts captured" />
              <MetricTile label="Needs approval" value={String(k.pendingApprovals || 0)} icon="shield-checkmark-outline" tone={Number(k.pendingApprovals || 0) ? 'warning' : 'success'} helper="Orders awaiting review" />
            </View>

            <View style={styles.twoColumn}>
              <Panel title="Sales attribution" subtitle="Business credited to the person or channel that generated it." style={styles.columnPanel}>
                {Object.entries(dashboard?.bySource || {}).length ? Object.entries(dashboard?.bySource || {}).map(([name, val], index, all) => (
                  <ListRow
                    key={name}
                    last={index === all.length - 1}
                    title={name}
                    trailing={<Money value={Number(val)} compact style={styles.money} />}
                  />
                )) : <EmptyState icon="git-branch-outline" title="No attribution data yet" message="Attributed sales will appear here as orders are created." />}
              </Panel>

              <Panel title="Fulfillment health" subtitle="The challan remains the physical stock movement document." style={styles.columnPanel}>
                <View style={styles.healthRow}><Text style={styles.healthLabel}>Invoices</Text><Text style={styles.healthValue}>{formatNumber(Number(k.invoices || 0))}</Text></View>
                <View style={styles.healthRow}><Text style={styles.healthLabel}>Partially fulfilled</Text><Text style={styles.healthValue}>{formatNumber(Number(k.partiallyFulfilled || 0))}</Text></View>
                <View style={styles.ruleBox}>
                  <Ionicons name="cube-outline" size={18} color={colors.primary} />
                  <Text style={styles.ruleText}>Orders capture intent. Finalized Sale Challans move stock. One order can be fulfilled through multiple Challans.</Text>
                </View>
              </Panel>
            </View>
          </>
        ) : null}

        {tab === 'challans' ? (
          <Panel
            title="Authoritative sale challans"
            subtitle="Finalize physical movement here, then create the financial invoice. Posted Challans remain immutable except through controlled reversal."
            action={<HelpTooltip title="What is a challan?" description="A Sale Challan (Delivery Challan) is the document that authorizes the physical movement of goods from your warehouse to the customer. Stock is deducted from inventory only when the Challan is finalized/posted. The financial invoice is generated from the posted Challan." iconSize={15} />}
          >
            {!challans.length ? <EmptyState icon="document-text-outline" title="No challans" message="Draft Challans prepared from Sales Orders will appear here." /> : challans.map((ch) => {
              const posted = ch.status === 'finalized' && ch.inventoryPostingStatus === 'posted';
              const sale = (ch.challanType || 'sale') === 'sale';
              return (
                <View testID={`challan-row-${ch.challanNo}`} style={[styles.orderCard, String(params.viewChallanId || '') === String(ch._id) ? { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.bg.secondary } : null]} key={ch._id}>
                  <View style={styles.orderTop}>
                    <View style={styles.fillMinWidth220}>
                      <View style={styles.orderTitleRow}>
                        <Text style={styles.rowMain}>{ch.challanNo}</Text>
                        <StatusPill label={posted ? 'Posted' : (ch.status || 'draft')} tone={posted ? 'success' : getStatusTone(ch.status)} />
                        <StatusPill label={(ch.challanType || 'sale').replaceAll('_', ' ')} tone="neutral" />
                      </View>
                      <Text style={styles.customerName}>{ch.partyName || 'Internal transfer'}</Text>
                      <Text style={styles.rowSub}>{formatCount(ch.items?.length || 0, 'item')} • {ch.warehouseName || 'Source warehouse'}{ch.destinationWarehouseName ? ` → ${ch.destinationWarehouseName}` : ''}</Text>
                    </View>
                    <Money value={ch.nettTotal} compact style={styles.orderAmount} />
                  </View>
                  <View style={styles.orderFooter}>
                    <Text style={styles.fulfillmentText}>{ch.invoiceNo ? `Invoice ${ch.invoiceNo}` : posted && sale ? 'Ready for invoice' : posted ? 'Inventory posted' : 'No stock moved yet'}</Text>
                    <View style={styles.rowActions}>
                      {ch.status === 'draft' && perm.can('challan:edit') ? <WorkspaceButton label="Edit" onPress={() => setEditingChallan(ch)} variant="secondary" disabled={!!busyAction} /> : null}
                      {ch.status === 'draft' && perm.can('challan:finalize') ? <WorkspaceButton size="sm" label="Finalize" disabled={!!busyAction} loading={busyAction === `finalize:${ch._id}`} onPress={() => actOnChallan(ch, 'finalize')} testID={`challan-finalize-${ch.challanNo}`} /> : null}
                      {posted && sale && !ch.invoiceId && !ch.convertedToInvoice && perm.can('invoice:create') ? <WorkspaceButton size="sm" label="Create invoice" disabled={!!busyAction} loading={busyAction === `convert:${ch._id}`} onPress={() => actOnChallan(ch, 'convert')} testID={`challan-invoice-${ch.challanNo}`} /> : null}
                      {posted && !ch.invoiceId && perm.can('challan:delete') ? <WorkspaceButton label="Reverse" onPress={() => actOnChallan(ch, 'reverse')} variant="secondary" disabled={!!busyAction} /> : null}
                    </View>
                  </View>
                </View>
              );
            })}
            {loadingMore ? <WorkspaceLoading title="Loading more challans…" /> : null}
          </Panel>
        ) : null}

        <EditDraftChallanModal
          challan={editingChallan}
          warehouses={warehouses}
          onClose={() => setEditingChallan(null)}
          onSaved={(updated) => {
            setChallans(rows => rows.map(row => (row._id === updated._id ? updated : row)));
            setEditingChallan(null);
            showToast(`Challan ${updated.challanNo} saved.`, 'success');
          }}
        />

        {tab === 'schemes' ? (
          <SchemesPanel products={products} schemes={schemes} onCreate={createScheme} busy={busyAction === 'scheme'} canEdit={perm.can('pricing:edit')} />
        ) : null}

        {tab === 'returns' ? <ReturnsPanel returns={returns} loadingMore={loadingMore} /> : null}

        {tab === 'commissions' ? (
          <CommissionsPanel
            report={commissionsList.loading && !commissionsList.rows.length ? null : { rows: commissionsList.rows, total: commissionsList.extras.total ?? 0 }}
            loading={commissionsList.loading}
            loadingMore={loadingMore}
          />
        ) : null}

        {tab === 'commissions' && perm.can('commission:view') ? <CommissionPoliciesPanel currentUserId={user?.id} /> : null}
      </WorkspaceTransition></ScrollView>
      )) : null}
    </Screen>
  );
}
