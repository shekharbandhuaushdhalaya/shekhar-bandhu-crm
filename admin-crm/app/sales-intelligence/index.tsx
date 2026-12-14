import { formatDate, formatMoneyAuto } from '../../utils/format';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, ScrollView, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import type { Customer, Customer360, LostSalesReport, OrderMarginRow, SalesActionCenter, SalesCollectionsReport } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography, Layout, Semibold } from '../../constants/theme';
import { EmptyState, MetricTile, Panel, StatusPill, WorkspaceTransition, WorkspaceTabs, WorkspaceLoading, WorkspaceError, WorkspaceBreadcrumbs } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { useToast } from '../../utils/ToastContext';
import { messageOf } from '../../utils/errorMessage';
import { webFieldStyle } from '../../utils/webStyles';
import type { StatusTone } from '../../utils/status';

const req = <T,>(path: string, init: RequestInit = {}) => api.requestJson<T>(path, init);

type Tab = 'actions' | 'customer' | 'collections' | 'lost' | 'margin';
const money = (v: unknown) => formatMoneyAuto(Number(v || 0));

export default function SalesIntelligence() {
  const { showToast } = useToast();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [tab, setTab] = useState<Tab>('actions');
  const [actions, setActions] = useState<SalesActionCenter | null>(null);
  const [collections, setCollections] = useState<SalesCollectionsReport | null>(null);
  const [lost, setLost] = useState<LostSalesReport | null>(null);
  const [margin, setMargin] = useState<OrderMarginRow[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [c360, setC360] = useState<Customer360 | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [customerLoading, setCustomerLoading] = useState(false);
  const customerRequestSequence = useRef(0);
  const loadRequestSequence = useRef(0);

  const load = async () => {
    const requestId = ++loadRequestSequence.current;
    setLoading(true); setError('');
    try {
      const [a, c, l, m, cu] = await Promise.all([
        req<SalesActionCenter>('/sales-intelligence/action-center'),
        req<SalesCollectionsReport>('/sales-intelligence/collections'),
        req<LostSalesReport>('/sales-intelligence/lost-sales'),
        req<OrderMarginRow[]>('/sales-intelligence/margin-report'),
        req<Customer[] | { data: Customer[] }>('/customers?page=1&limit=300'),
      ]);
      if (requestId !== loadRequestSequence.current) return;
      setActions(a);
      setCollections(c);
      setLost(l);
      setMargin(m);
      setCustomers(Array.isArray(cu) ? cu : cu.data);
    } catch (e: unknown) {
      if (requestId === loadRequestSequence.current) {
        setError(messageOf(e, 'Unable to load sales intelligence. Check your connection and retry.'));
      }
    } finally {
      if (requestId === loadRequestSequence.current) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    return () => {
      loadRequestSequence.current += 1;
      customerRequestSequence.current += 1;
    };
  }, []);

  const loadCustomer = async (id: string) => {
    const requestId = ++customerRequestSequence.current;
    setCustomerId(id);
    setC360(null);
    if (!id) {
      setCustomerLoading(false);
      return;
    }
    setCustomerLoading(true);
    try {
      const customerData = await req<Customer360>(`/sales-intelligence/customers/${id}/360`);
      if (requestId === customerRequestSequence.current) setC360(customerData);
    } catch (e: unknown) {
      if (requestId === customerRequestSequence.current) showToast(`Customer 360: ${messageOf(e, 'Request failed')}`, 'error');
    } finally {
      if (requestId === customerRequestSequence.current) setCustomerLoading(false);
    }
  };

  const tabs = useMemo(() => [
    { id: 'actions' as Tab, label: 'Action Center', icon: 'flash-outline' as const, badge: Number(actions?.counts?.overdueInvoices || 0) + Number(actions?.counts?.partialOrders || 0) },
    { id: 'customer' as Tab, label: 'Customer 360', icon: 'person-circle-outline' as const },
    { id: 'collections' as Tab, label: 'Collections', icon: 'wallet-outline' as const },
    { id: 'lost' as Tab, label: 'Lost Sales', icon: 'trending-down-outline' as const },
    { id: 'margin' as Tab, label: 'Margins', icon: 'analytics-outline' as const },
  ], [actions]);

  const counts: Partial<SalesActionCenter['counts']> = actions?.counts ?? {};
  const customerSelectStyle = webFieldStyle(colors, { minHeight: 42, minWidth: 280, maxWidth: 440, borderRadius: Radius.md }, { padding: '0 12px' });

  return (
    <View style={styles.screen}>
      <View style={styles.toolbar}>
        <WorkspaceButton
          label={loading ? 'Refreshing…' : 'Refresh'}
          icon="refresh"
          onPress={load}
          variant="secondary"
        />
      </View>
      <WorkspaceTabs tabs={tabs} value={tab} onChange={setTab} />

      {loading ? <WorkspaceLoading title="Loading Sales Intelligence…" message="Fetching action items, collections, customer health and profitability." /> : null}
      {!loading && error ? <WorkspaceError message={error} onRetry={load} /> : null}
      {!loading && !error ? <ScrollView contentContainerStyle={styles.content}><WorkspaceTransition value={tab}>
        {tab === 'actions' ? (
          <>
            <View style={styles.metrics}>
              <MetricTile label="Overdue invoices" value={String(counts.overdueInvoices || 0)} icon="alert-circle-outline" tone={counts.overdueInvoices ? 'danger' : 'success'} helper="Collection attention" />
              <MetricTile label="Partial orders" value={String(counts.partialOrders || 0)} icon="layers-outline" tone={counts.partialOrders ? 'warning' : 'success'} helper="Still awaiting fulfillment" />
              <MetricTile label="Dormant customers" value={String(counts.dormantCustomers || 0)} icon="moon-outline" tone={counts.dormantCustomers ? 'warning' : 'success'} helper="45+ days without business" />
              <MetricTile label="Promises due" value={String(counts.paymentPromises || 0)} icon="calendar-outline" tone="info" helper="Payment commitments" />
            </View>
            <View style={styles.twoColumn}>
              <ListPanel title="Overdue invoices" icon="alert-circle-outline" empty="No overdue invoices" rows={(actions?.overdueInvoices || []).map((x) => ({ a: x.invoiceNo || x.customerName || 'Invoice', b: `${x.customerName || ''} • ${money(x.balance)}`, tone: 'danger' }))} />
              <ListPanel title="Partially fulfilled orders" icon="layers-outline" empty="No partial orders" rows={(actions?.partialOrders || []).map((x) => ({ a: x.orderNo || 'Order', b: `${x.name} • ${money(x.totalAmount)}`, tone: 'warning' }))} />
            </View>
            <ListPanel title="Dormant customers" icon="person-remove-outline" empty="No dormant customers" rows={(actions?.dormantCustomers || []).map((x) => ({ a: x.name || 'Customer', b: x.company || x.phone || 'No recent activity', tone: 'neutral' }))} />
          </>
        ) : null}

        {tab === 'customer' ? (
          <>
            {customerId && c360 ? (
              <WorkspaceBreadcrumbs items={[
                { label: 'Sales Intelligence', onPress: () => loadCustomer('') },
                { label: 'Customer 360', onPress: () => loadCustomer('') },
                { label: c360?.customer?.name || 'Customer Details' }
              ]} />
            ) : null}
            <Panel title="Customer 360" subtitle="Choose a customer to see sales, credit health and recent activity in one place.">
              {Platform.OS === 'web' ? (
                <select value={customerId} onChange={(e) => loadCustomer(e.target.value)} style={customerSelectStyle}>
                  <option value="">Choose customer</option>
                  {customers.map((c) => <option key={c._id} value={c._id}>{c.name}{c.company ? ` — ${c.company}` : ''}</option>)}
                </select>
              ) : (
                <TextInput style={styles.input} value={customerId} onChangeText={loadCustomer} placeholder="Customer ID" placeholderTextColor={colors.text.muted} />
              )}
            </Panel>
            {customerLoading ? <WorkspaceLoading title="Loading Customer 360…" message="Fetching this customer’s current sales and credit context." /> : c360 ? (
              <>
                <View style={styles.metrics}>
                  <MetricTile label="This month" value={money(c360.summary?.monthSales)} icon="trending-up-outline" tone="success" />
                  <MetricTile label="Outstanding" value={money(c360.summary?.creditHealth?.totalOutstanding)} icon="wallet-outline" tone={Number(c360.summary?.creditHealth?.totalOutstanding || 0) > 0 ? 'warning' : 'success'} />
                  <MetricTile label="Credit health" value={c360.summary?.creditHealth?.label || '-'} icon="shield-checkmark-outline" tone={String(c360.summary?.creditHealth?.label || '').toLowerCase().includes('risk') ? 'danger' : 'info'} />
                  <MetricTile label="Open orders" value={String(c360.summary?.openOrders || 0)} icon="cart-outline" />
                </View>
                <ListPanel title="Recent activity" icon="time-outline" empty="No recent activity" rows={(c360.activity || []).map((x) => ({ a: x.label, b: `${x.type}${x.amount ? ` • ${money(x.amount)}` : ''}${x.status ? ` • ${x.status}` : ''}` }))} />
              </>
            ) : <EmptyState icon="person-circle-outline" title="Select a customer" message="Their orders, invoices, payments and credit context will appear here." />}
          </>
        ) : null}

        {tab === 'collections' ? (
          <>
            <View style={styles.metrics}>
              {Object.entries(collections?.buckets || {}).map(([key, value], index) => (
                <MetricTile key={key} label={key} value={money(value)} icon="hourglass-outline" tone={index > 1 ? 'warning' : 'info'} />
              ))}
            </View>
            <ListPanel title="Promises to pay" icon="calendar-outline" empty="No payment promises" rows={(collections?.promises || []).map((x) => ({ a: x.customerName, b: `${money(x.amount)} • ${formatDate(x.promisedDate)} • ${x.status}`, tone: x.status === 'missed' ? 'danger' : 'info' }))} />
          </>
        ) : null}

        {tab === 'lost' ? (
          <>
            <View style={styles.metrics}><MetricTile label="Estimated sales lost" value={money(lost?.totalLostValue)} icon="trending-down-outline" tone="danger" helper="Current month" /></View>
            <View style={styles.twoColumn}>
              <ListPanel title="Loss reasons" icon="analytics-outline" empty="No lost-sale reasons" rows={Object.entries(lost?.byReason || {}).map(([a, b]) => ({ a, b: money(b) }))} />
              <ListPanel title="Recent lost opportunities" icon="close-circle-outline" empty="No lost opportunities" rows={(lost?.rows || []).slice(0, 50).map((x) => ({ a: x.productName, b: `${x.customerName || 'Unknown'} • ${x.reason} • ${money(x.estimatedValue)}`, tone: 'danger' }))} />
            </View>
          </>
        ) : null}

        {tab === 'margin' ? (
          <ListPanel title="Estimated order margins" icon="analytics-outline" empty="No margin data" rows={margin.map((x) => ({ a: `${x.orderNo} • ${x.customer}`, b: `Revenue ${money(x.revenue)} • Margin ${x.marginPercent}%`, tone: Number(x.marginPercent) < 10 ? 'danger' : Number(x.marginPercent) < 20 ? 'warning' : 'success' }))} />
        ) : null}
      </WorkspaceTransition></ScrollView> : null}
    </View>
  );

  function ListPanel({ title, icon, rows, empty }: { title: string; icon: keyof typeof Ionicons.glyphMap; rows: { a: string; b: string; tone?: StatusTone }[]; empty: string }) {
    return (
      <Panel title={title} style={styles.listPanel}>
        {!rows.length ? <EmptyState icon={icon} title={empty} /> : rows.map((row, i) => (
          <View style={styles.row} key={`${row.a}-${i}`}>
            <View style={styles.rowFill}>
              <Text style={styles.rowA}>{row.a}</Text>
              <Text style={styles.rowB}>{row.b}</Text>
            </View>
            {row.tone ? <StatusPill label={row.tone === 'danger' ? 'Attention' : row.tone === 'warning' ? 'Review' : row.tone === 'success' ? 'Healthy' : 'Open'} tone={row.tone} /> : null}
          </View>
        ))}
      </Panel>
    );
  }
}

const makeStyles = (c: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg.primary },
  content: { padding: Spacing.lg, paddingTop: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.huge, maxWidth: Layout.contentMaxWidth, width: '100%', alignSelf: 'center' },
  metrics: { flexDirection: 'row', gap: Spacing.md, flexWrap: 'wrap' },
  twoColumn: { flexDirection: 'row', gap: Spacing.lg, flexWrap: 'wrap', alignItems: 'flex-start' },
  listPanel: { flexGrow: 1, flexShrink: 1, flexBasis: 430, minWidth: 290 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  rowA: { ...Typography.bodySm, ...Semibold, color: c.text.primary },
  rowB: { ...Typography.caption, color: c.text.secondary, marginTop: 3 },
  toolbar: { paddingHorizontal: Spacing.xxl, paddingTop: Spacing.sm, alignItems: 'flex-end' },
  rowFill: { flex: 1 },
  input: { minHeight: 44, paddingHorizontal: Spacing.md, borderWidth: 1, borderColor: c.border, borderRadius: Radius.md, color: c.text.primary, backgroundColor: c.bg.card, maxWidth: 440 },
});
