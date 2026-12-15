import { formatMoneyAuto, formatNumber } from '../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { View, ScrollView, RefreshControl, FlatList, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { messageOf } from '../../utils/errorMessage';
import { useTheme, useStyles } from '../../utils/themeContext';
import { api } from '../../utils/api';
import { Spacing, getStatusTone, withAlpha } from '../../constants/theme';
import { EmptyState, MetricTile, Panel, StatusPill, WorkspaceTransition, WorkspaceTabs, WorkspaceLoading, WorkspaceError } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { ListToolbar } from '../../components/ListToolbar';
import { HelpTooltip } from '../../components/HelpTooltip';
import { useConfirm } from '../../utils/ConfirmContext';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { useToast } from '../../utils/ToastContext';
import { Money } from '../../components/Money';
import { QuickSalePanel, SchemesPanel, ReturnsPanel, CommissionsPanel, SchemeDraft } from '../../features/sales-workspace/SalesWorkspacePanels';
import { createStyles } from '../../features/sales-workspace/salesWorkspaceStyles';
import type { Challan, ChallanPage, Customer, Order, Paginated, Product, SalesCommissionReport, SalesDashboard, SalesReturn, SalesReturnPage, SalesScheme, SalesWorkspaceSearch, Warehouse } from '../../utils/api';
import { useLatestRef } from '../../utils/useLatestRef';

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

/** /customers, /products and /warehouses answer with a bare array, a `data` page, or a
 *  named key depending on the route's age; the pickers only need the rows. */
function rowsFrom<T>(payload: T[] | { data?: T[] } | Record<string, unknown>, key?: string): T[] {
  if (Array.isArray(payload)) return payload;
  const named = key ? (payload as Record<string, unknown>)[key] : undefined;
  if (Array.isArray(named)) return named as T[];
  return Array.isArray(payload.data) ? payload.data : [];
}

export default function SalesWorkspace() {
  const { showToast } = useToast();
  const { colors } = useTheme();
  const { confirm } = useConfirm();
  const params = useLocalSearchParams<{ tab?: string; orderId?: string; viewOrderId?: string; viewChallanId?: string }>();
  const styles = useStyles(createStyles);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [refreshing, setRefreshing] = useState(false);
  const [dashboard, setDashboard] = useState<SalesDashboard | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [challans, setChallans] = useState<Challan[]>([]);
  const [schemes, setSchemes] = useState<SalesScheme[]>([]);
  const [returns, setReturns] = useState<SalesReturn[]>([]);
  const [commissions, setCommissions] = useState<SalesCommissionReport | null>(null);
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<SalesWorkspaceSearch | null>(null);
  const [showQuickSale, setShowQuickSale] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const autoFulfillOrderRef = useRef<string | null>(null);
  const viewChallanRequestRef = useRef<string | null>(null);
  const loadRequestRef = useRef(0);
  const searchRequestRef = useRef(0);
  const [orderPage, setOrderPage] = useState(1);
  const [orderHasMore, setOrderHasMore] = useState(true);
  const [challanPage, setChallanPage] = useState(1);
  const [challanHasMore, setChallanHasMore] = useState(true);
  const [returnPage, setReturnPage] = useState(1);
  const [returnHasMore, setReturnHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const pageSize = 25;

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [qsCustomer, setQsCustomer] = useState('');
  const [qsProduct, setQsProduct] = useState('');
  const [qsWarehouse, setQsWarehouse] = useState('');
  const [qsQty, setQsQty] = useState('1');
  const [qsBatch, setQsBatch] = useState('');

  const load = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setLoadError('');
    try {
      const [d, o, ch, s, r, c, cu, pr, wh] = await Promise.all([
        request<SalesDashboard>('/sales-workflow/dashboard'),
        request<Order[] | Paginated<Order>>('/orders?page=1&limit=25'),
        request<Challan[] | ChallanPage>('/challans?page=1&limit=25'),
        request<SalesScheme[]>('/sales-workflow/schemes'),
        request<SalesReturn[] | SalesReturnPage>('/sales-workflow/returns?page=1&limit=25'),
        request<SalesCommissionReport>('/sales-workflow/commissions'),
        request<Customer[] | Paginated<Customer> | { customers: Customer[] }>('/customers?page=1&limit=300'),
        request<Product[] | Paginated<Product> | { products: Product[] }>('/products?page=1&limit=500'),
        request<Warehouse[] | Paginated<Warehouse> | { warehouses: Warehouse[] }>('/warehouses'),
      ]);
      if (requestId !== loadRequestRef.current) return;
      setDashboard(d);
      const orderItems = Array.isArray(o) ? o : o.data || [];
      const challanItems = Array.isArray(ch) ? ch : ch.data || [];
      setOrders(orderItems);
      setChallans(challanItems);
      setOrderPage(1);
      setOrderHasMore(Array.isArray(o) ? false : (o.page || 1) < (o.totalPages || 1));
      setChallanPage(1);
      setChallanHasMore(Array.isArray(ch) ? false : (ch.pagination?.page || 1) < (ch.pagination?.pages || 1));
      setSchemes(Array.isArray(s) ? s : []);
      const returnItems = Array.isArray(r) ? r : r.items || [];
      setReturns(returnItems);
      setReturnPage(1);
      setReturnHasMore(Array.isArray(r) ? false : (r.page || 1) < (r.totalPages || 1));
      setCommissions(c);
      setCustomers(rowsFrom(cu, 'customers'));
      setProducts(rowsFrom(pr, 'products'));
      setWarehouses(rowsFrom(wh, 'warehouses'));
    } catch (error: unknown) {
      if (requestId === loadRequestRef.current) {
        setLoadError(messageOf(error, 'Unable to load Sales Workspace'));
      }
    } finally {
      if (requestId === loadRequestRef.current) setInitialLoading(false);
    }
  }, []);

  const loadMoreSalesRecords = useCallback(async () => {
    if (loadingMore) return;
    if (tab === 'orders' && !orderHasMore) return;
    if (tab === 'challans' && !challanHasMore) return;
    if (tab === 'returns' && !returnHasMore) return;
    if (tab !== 'orders' && tab !== 'challans' && tab !== 'returns') return;
    const requestId = loadRequestRef.current;
    const isOrders = tab === 'orders';
    const isChallans = tab === 'challans';
    const nextPage = (isOrders ? orderPage : isChallans ? challanPage : returnPage) + 1;
    setLoadingMore(true);
    try {
      if (isOrders) {
        const result = await request<Paginated<Order>>(`/orders?page=${nextPage}&limit=${pageSize}`);
        if (requestId !== loadRequestRef.current) return;
        const items = result.data || [];
        setOrders(previous => {
          const ids = new Set(previous.map(item => item._id));
          return [...previous, ...items.filter((item) => !ids.has(item._id))];
        });
        setOrderPage(nextPage);
        setOrderHasMore(nextPage < (result.totalPages || nextPage));
      } else if (isChallans) {
        const result = await request<ChallanPage>(`/challans?page=${nextPage}&limit=${pageSize}`);
        if (requestId !== loadRequestRef.current) return;
        const items = result.data || [];
        setChallans(previous => {
          const ids = new Set(previous.map(item => item._id));
          return [...previous, ...items.filter((item) => !ids.has(item._id))];
        });
        setChallanPage(nextPage);
        setChallanHasMore(nextPage < (result.pagination?.pages || nextPage));
      } else {
        const result = await request<SalesReturnPage>(`/sales-workflow/returns?page=${nextPage}&limit=${pageSize}`);
        if (requestId !== loadRequestRef.current) return;
        const items = result.items || [];
        setReturns(previous => {
          const ids = new Set(previous.map(item => item._id));
          return [...previous, ...items.filter((item) => !ids.has(item._id))];
        });
        setReturnPage(nextPage);
        setReturnHasMore(nextPage < (result.totalPages || nextPage));
      }
    } catch (error: unknown) {
      if (requestId === loadRequestRef.current) setLoadError(messageOf(error, 'Unable to load more sales records'));
    } finally {
      if (requestId === loadRequestRef.current) {
        setLoadingMore(false);
      }
    }
  }, [tab, loadingMore, orderHasMore, challanHasMore, returnHasMore, orderPage, challanPage, returnPage]);

  const activeListHasMore = tab === 'orders' ? orderHasMore : tab === 'challans' ? challanHasMore : tab === 'returns' ? returnHasMore : false;
  const handleLoadMoreSalesRecords = useInfiniteScrollTrigger(loadMoreSalesRecords, loadingMore, activeListHasMore);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const requested = String(params.tab || '');
    if (['dashboard','orders','challans','schemes','returns','commissions'].includes(requested)) setTab(requested as Tab);
    if (params.viewOrderId) setTab('orders');
  }, [params.tab, params.viewOrderId]);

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
          items: [{ productId: qsProduct, qty: quantity, packing: 1, batchNo: qsBatch || '' }],
        }),
      });
      setShowQuickSale(false);
      setQsProduct('');
      setQsQty('1');
      setQsBatch('');
      await load();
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
          packing: 1,
        }))
        .filter((item) => item.qty > 0);
      if (!items.length) return showToast(`Fulfillment: This order is already fully fulfilled.`, 'warning');
      const out = await request<{ challan: Challan }>(`/sales-workflow/orders/${order._id}/fulfill`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui-fulfill-${order._id}-${Date.now()}` },
        body: JSON.stringify({ warehouseId: order.warehouseId || qsWarehouse, items }),
      });
      await load();
      showToast(`Challan prepared: ${out.challan.challanNo} is a draft. Review and finalize it to move stock.`, 'success');
    } catch (error: unknown) {
      showToast(`Fulfillment: ${messageOf(error, 'Request failed')}`, 'error');
    } finally { setBusyAction(''); }
  };

  const prepareRemainingChallanRef = useLatestRef(prepareRemainingChallan);

  useEffect(() => {
    const challanId = String(params.viewChallanId || '');
    if (!challanId || viewChallanRequestRef.current === challanId) return;
    viewChallanRequestRef.current = challanId;
    setTab('challans');
    let active = true;
    request<Challan>(`/challans/${encodeURIComponent(challanId)}`).then((challan) => {
      if (active && challan?._id) setChallans(current => [challan, ...current.filter(row => String(row._id) !== challanId)]);
    }).catch(() => {
      if (active) showToast('The linked challan could not be loaded. Check your access or refresh the workspace.', 'warning');
    });
    return () => { active = false; };
  }, [params.viewChallanId, showToast]);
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
      <View style={[styles.orderCard, String(params.viewOrderId || '') === String(order._id) ? { borderColor: colors.primary, borderWidth: 2, backgroundColor: withAlpha(colors.primary, 0.031) } : null]}>
        <View style={styles.orderTop}>
          <View style={styles.fillMinWidth220}>
            <View style={styles.orderTitleRow}>
              <Text style={styles.rowMain}>{order.orderNo || `#${order._id.slice(-6)}`}</Text>
              <StatusPill label={(order.status || 'draft').replaceAll('_', ' ')} tone={pendingApproval ? 'warning' : getStatusTone(order.status)} />
            </View>
            <Text style={styles.customerName}>{order.name || 'Customer'}</Text>
            <Text style={styles.rowSub}>{order.items?.length || 0} items • {order.sourcePersonName || order.mrName || order.sourceType || 'Direct'}</Text>
          </View>
          <Money value={order.totalAmount} compact style={styles.orderAmount} />
        </View>
        <View style={styles.fulfillmentTrack}><View style={[styles.fulfillmentFill, { width: `${ordered ? Math.min(100, (fulfilled / ordered) * 100) : 0}%` }]} /></View>
        <View style={styles.orderFooter}>
          <Text style={styles.fulfillmentText}>Fulfilled {fulfilled} of {ordered}</Text>
          <View style={styles.rowActions}>
            {pendingApproval ? <WorkspaceButton label="Approve" onPress={() => approve(order._id)} variant="secondary" /> : null}
            {!pendingApproval && !['fulfilled', 'cancelled', 'delivered'].includes(order.status) ? <WorkspaceButton label="Prepare Challan" onPress={() => prepareRemainingChallan(order)} variant="primary" size="sm" icon="document-text-outline" /> : null}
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
      if (action === 'finalize') await request(`/challans/${challan._id}/finalize`, { method: 'PATCH', headers: { 'Idempotency-Key': `ui-finalize-${challan._id}` } });
      if (action === 'convert') await request(`/challans/${challan._id}/convert`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui-convert-${challan._id}` },
      });
      if (action === 'reverse') {
        setBusyAction('');
        confirm({
          title: 'Reverse Challan',
          description: `Reverse ${challan.challanNo}? This creates compensating inventory entries.`,
          destructive: true,
          iconName: 'refresh',
          onConfirm: async () => {
            await request(`/challans/${challan._id}/reverse`, { method: 'POST', headers: { 'Idempotency-Key': `ui-reverse-${challan._id}-${Date.now()}` } });
            await load();
          }
        });
        return;
      }
      await load();
      showToast(`Challan: ${action === 'finalize' ? 'Challan finalized.' : 'Sale Invoice created from Challan.'}`, 'success');
    } catch (error: unknown) { showToast(`Challan: ${messageOf(error, `Unable to ${action} Challan`)}`, 'error'); }
    finally { setBusyAction(''); }
  };

  const k: Partial<SalesDashboard['kpis']> = dashboard?.kpis ?? {};
  const tabs = useMemo(() => [
    { id: 'dashboard' as Tab, label: 'Overview', icon: 'grid-outline' as const },
    { id: 'orders' as Tab, label: 'Orders', icon: 'cart-outline' as const, badge: Number(k.pendingApprovals || 0) },
    { id: 'challans' as Tab, label: 'Challans', icon: 'document-text-outline' as const, badge: challans.filter((x) => x.status === 'draft').length },
    { id: 'schemes' as Tab, label: 'Schemes', icon: 'pricetags-outline' as const },
    { id: 'returns' as Tab, label: 'Returns', icon: 'return-down-back-outline' as const },
    { id: 'commissions' as Tab, label: 'Commissions', icon: 'cash-outline' as const },
  ], [k.pendingApprovals, challans]);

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
    <View style={styles.screen}>
      <View style={styles.sectionNavigation}>
        <WorkspaceTabs tabs={tabs} value={tab} onChange={setTab} />
      </View>

      <View style={styles.tabBarEnd}>
        <WorkspaceButton
          label={showQuickSale ? 'Close quick sale' : 'New sale'}
          icon={showQuickSale ? 'close' : 'add'}
          onPress={() => setShowQuickSale((v) => !v)}
        />
      </View>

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
          label: 'Search',
          onPress: doSearch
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

      {initialLoading ? <WorkspaceLoading title="Loading Sales Workspace…" message="Fetching orders, schemes, returns, commissions and stock choices." /> : null}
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
          if ((tab === 'challans' || tab === 'returns') && contentOffset.y + layoutMeasurement.height >= contentSize.height - 320) handleLoadMoreSalesRecords();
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
                {Object.entries(dashboard?.bySource || {}).length ? Object.entries(dashboard?.bySource || {}).map(([name, val]) => (
                  <View style={styles.dataRow} key={name}>
                    <View style={styles.rowLabelWrap}>
                      <View style={styles.dot} />
                      <Text style={styles.rowMain}>{name}</Text>
                    </View>
                    <Money value={val} compact style={styles.money} />
                  </View>
                )) : <EmptyState icon="git-branch-outline" title="No attribution data yet" message="Attributed sales will appear here as orders are created." />}
              </Panel>

              <Panel title="Fulfillment health" subtitle="The Challan remains the physical stock movement document." style={styles.columnPanel}>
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
            title="Authoritative Sale Challans"
            subtitle="Finalize physical movement here, then create the financial invoice. Posted Challans remain immutable except through controlled reversal."
            action={<HelpTooltip title="What is a Challan?" description="A Sale Challan (Delivery Challan) is the document that authorizes the physical movement of goods from your warehouse to the customer. Stock is deducted from inventory only when the Challan is finalized/posted. The financial invoice is generated from the posted Challan." iconSize={15} />}
          >
            {!challans.length ? <EmptyState icon="document-text-outline" title="No Challans" message="Draft Challans prepared from Sales Orders will appear here." /> : challans.map((ch) => {
              const posted = ch.status === 'finalized' && ch.inventoryPostingStatus === 'posted';
              const sale = (ch.challanType || 'sale') === 'sale';
              return (
                <View style={[styles.orderCard, String(params.viewChallanId || '') === String(ch._id) ? { borderColor: colors.primary, borderWidth: 2, backgroundColor: withAlpha(colors.primary, 0.031) } : null]} key={ch._id}>
                  <View style={styles.orderTop}>
                    <View style={styles.fillMinWidth220}>
                      <View style={styles.orderTitleRow}>
                        <Text style={styles.rowMain}>{ch.challanNo}</Text>
                        <StatusPill label={posted ? 'Posted' : (ch.status || 'draft')} tone={posted ? 'success' : getStatusTone(ch.status)} />
                        <StatusPill label={(ch.challanType || 'sale').replaceAll('_', ' ')} tone="neutral" />
                      </View>
                      <Text style={styles.customerName}>{ch.partyName || 'Internal transfer'}</Text>
                      <Text style={styles.rowSub}>{ch.items?.length || 0} items • {ch.warehouseName || 'Source warehouse'}{ch.destinationWarehouseName ? ` → ${ch.destinationWarehouseName}` : ''}</Text>
                    </View>
                    <Money value={ch.nettTotal} compact style={styles.orderAmount} />
                  </View>
                  <View style={styles.orderFooter}>
                    <Text style={styles.fulfillmentText}>{ch.invoiceNo ? `Invoice ${ch.invoiceNo}` : posted && sale ? 'Ready for invoice' : posted ? 'Inventory posted' : 'No stock moved yet'}</Text>
                    <View style={styles.rowActions}>
                      {ch.status === 'draft' ? <TouchableOpacity disabled={!!busyAction} style={styles.primarySmallButton} onPress={() => actOnChallan(ch, 'finalize')}><Text style={styles.primarySmallButtonText}>{busyAction === `finalize:${ch._id}` ? 'Finalizing…' : 'Finalize'}</Text></TouchableOpacity> : null}
                      {posted && sale && !ch.invoiceId && !ch.convertedToInvoice ? <TouchableOpacity disabled={!!busyAction} style={styles.primarySmallButton} onPress={() => actOnChallan(ch, 'convert')}><Text style={styles.primarySmallButtonText}>{busyAction === `convert:${ch._id}` ? 'Creating…' : 'Create Invoice'}</Text></TouchableOpacity> : null}
                      {posted && !ch.invoiceId ? <WorkspaceButton label="Reverse" onPress={() => actOnChallan(ch, 'reverse')} variant="secondary" disabled={!!busyAction} /> : null}
                    </View>
                  </View>
                </View>
              );
            })}
            {loadingMore ? <WorkspaceLoading title="Loading more Challans…" /> : null}
          </Panel>
        ) : null}

        {tab === 'schemes' ? (
          <SchemesPanel products={products} schemes={schemes} onCreate={createScheme} busy={busyAction === 'scheme'} />
        ) : null}

        {tab === 'returns' ? <ReturnsPanel returns={returns} loadingMore={loadingMore} /> : null}

        {tab === 'commissions' ? <CommissionsPanel report={commissions} loadingMore={loadingMore} /> : null}
      </WorkspaceTransition></ScrollView>
      )) : null}
    </View>
  );
}
