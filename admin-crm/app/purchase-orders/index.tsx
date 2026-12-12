import { EmptyState, StatusPill, WorkspaceError, WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { formatDate, formatNumber } from '../../utils/format';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { PageHeader } from '../../components/PageHeader';
import { AppModal } from '../../components/AppModal';
import { ListToolbar } from '../../components/ListToolbar';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import UnauthorizedScreen from '../../components/UnauthorizedScreen';
import { api } from '../../utils/api';
import { usePermission } from '../../utils/permissions';
import { useStyles, useTheme } from '../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';
import { useDebouncedValue } from '../../utils/useDebouncedValue';

type PurchaseOrder = {
  _id: string; poNo: string; vendorName: string; status: string; orderDate?: string;
  expectedDeliveryDate?: string; totalAmount?: number; notes?: string; approvedBy?: string;
  approvedAt?: string; items?: Array<{ name: string; qtyOrdered: number; qtyReceived?: number; unit?: string; unitPrice?: number }>;
};
const dateLabel = (value?: string) => value ? formatDate(value) : '—';
const amountLabel = (value?: number) => formatNumber(Number(value || 0), { maxDecimals: 2 });

export default function PurchaseOrdersScreen() {
  const params = useLocalSearchParams<{ search?: string; poId?: string }>();
  const canView = usePermission().can('vendor:view');
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [search, setSearch] = useState(typeof params.search === 'string' ? params.search : '');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [items, setItems] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [selected, setSelected] = useState<PurchaseOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    if (typeof params.search === 'string' && params.search !== search) setSearch(params.search);
  }, [params.search]);

  useEffect(() => {
    if (!canView) { setLoading(false); return; }
    let active = true;
    setLoading(true); setError('');
    api.getPurchaseOrders(debouncedSearch)
      .then(result => { if (active) setItems(Array.isArray(result) ? result : []); })
      .catch((err: any) => { if (active) setError(err?.message || 'Unable to load purchase orders.'); })
      .finally(() => { if (active) { setLoading(false); setRefreshing(false); } });
    return () => { active = false; };
  }, [canView, debouncedSearch]);

  useEffect(() => {
    if (!canView || typeof params.poId !== 'string' || !params.poId) return;
    let active = true;
    setDetailLoading(true);
    api.getPurchaseOrder(params.poId)
      .then((record: PurchaseOrder) => { if (active) setSelected(record); })
      .catch((err: any) => { if (active) setDetailError(err?.message || 'Unable to load the selected purchase order.'); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [canView, params.poId]);

  const refresh = () => {
    setRefreshing(true); api.clearCache();
    api.getPurchaseOrders(debouncedSearch)
      .then(result => { setItems(Array.isArray(result) ? result : []); setError(''); })
      .catch((err: any) => setError(err?.message || 'Unable to refresh purchase orders.'))
      .finally(() => setRefreshing(false));
  };
  const openDetail = async (item: PurchaseOrder) => {
    setSelected(item); setDetailError(''); setDetailLoading(true);
    try { setSelected(await api.getPurchaseOrder(item._id)); }
    catch (err: any) { setDetailError(err?.message || 'Unable to load purchase order details.'); }
    finally { setDetailLoading(false); }
  };

  if (!canView) return <UnauthorizedScreen title="Purchase orders restricted" description="You need vendor:view permission to inspect purchase orders." requiredPermission="vendor:view" />;

  return (
    <View style={styles.screen}>
      <PageHeader title="Purchase Orders" showTitle subtitle="Read-only procurement search and record details." />
      <ListToolbar searchValue={search} onSearchChange={setSearch} itemCount={items.length} searchPlaceholder="Search PO number or supplier..." />
      {items.length === 100 ? <Text style={styles.meta}>Showing the first 100 matching records. Refine the search to narrow the result set.</Text> : null}
      {error ? <WorkspaceError message={error} onRetry={refresh} /> : null}
      {loading && items.length === 0 ? <WorkspaceLoading /> : (
        <FlatList
          data={error ? [] : items}
          keyExtractor={item => item._id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
          ListEmptyComponent={<EmptyState title="No purchase orders found" message={search.trim() ? 'Try another PO number or supplier name.' : 'Purchase orders will appear here when available.'} />}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.card} onPress={() => openDetail(item)} accessibilityRole="button" accessibilityLabel={`Open purchase order ${item.poNo}`}>
              <View style={styles.cardTop}>
                <View style={styles.cardTitle}>
                  <Text style={styles.poNo}>{item.poNo}</Text>
                  <Text style={styles.vendor}>{item.vendorName || 'Supplier not recorded'}</Text>
                </View>
                <StatusPill label={item.status} />
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.meta}>Ordered {dateLabel(item.orderDate)}</Text>
                <Text style={styles.amount}>₹{amountLabel(item.totalAmount)}</Text>
              </View>
              <View style={styles.cardFooter}><Text style={styles.meta}>{item.items?.length || 0} line items</Text><Ionicons name="chevron-forward" size={18} color={colors.text.muted} /></View>
            </TouchableOpacity>
          )}
        />
      )}
      <AppModal visible={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.poNo || 'Purchase order'} subtitle={selected?.vendorName || 'Supplier not recorded'} size="lg" scrollable={false}>
            {detailError ? <WorkspaceError message={detailError} onRetry={() => selected && openDetail(selected)} /> : null}
            {detailLoading ? <ActivityIndicator color={colors.primary} style={styles.marginVerticalLg} /> : !detailError ? (
              <ScrollView contentContainerStyle={styles.detailBody}>
                <View style={styles.detailMeta}>
                  <View><Text style={styles.metaLabel}>Status</Text><StatusPill label={selected?.status || '—'} /></View>
                  <View><Text style={styles.metaLabel}>Order date</Text><Text style={styles.metaValue}>{dateLabel(selected?.orderDate)}</Text></View>
                  <View><Text style={styles.metaLabel}>Expected delivery</Text><Text style={styles.metaValue}>{dateLabel(selected?.expectedDeliveryDate)}</Text></View>
                  <View><Text style={styles.metaLabel}>Total amount</Text><Text style={styles.metaValue}>₹{amountLabel(selected?.totalAmount)}</Text></View>
                  {selected?.approvedBy ? <View><Text style={styles.metaLabel}>Approved by</Text><Text style={styles.metaValue}>{selected.approvedBy} · {dateLabel(selected.approvedAt)}</Text></View> : null}
                </View>
                <Text style={styles.sectionTitle}>Items</Text>
                {(selected?.items || []).map((line, index) => (
                  <View key={index} style={styles.lineItem}>
                    <View style={styles.flexFill}><Text style={styles.lineName}>{line.name}</Text><Text style={styles.meta}>{line.qtyReceived || 0} received of {line.qtyOrdered} {line.unit || ''}</Text></View>
                    <Text style={styles.metaValue}>₹{amountLabel((line.qtyOrdered || 0) * (line.unitPrice || 0))}</Text>
                  </View>
                ))}
                {selected?.notes ? <View><Text style={styles.sectionTitle}>Notes</Text><Text style={styles.metaValue}>{selected.notes}</Text></View> : null}
              </ScrollView>
            ) : null}
      </AppModal>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  list: { padding: Spacing.lg, gap: Spacing.lg, flexGrow: 1 },
  card: { padding: Spacing.lg, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card, gap: Spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cardTitle: { flex: 1 },
  poNo: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  vendor: { ...Typography.caption, color: colors.text.secondary },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  meta: { ...Typography.caption, color: colors.text.muted },
  amount: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.xs },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  error: { ...Typography.bodySm, color: colors.danger, paddingHorizontal: Spacing.xxl, paddingTop: Spacing.sm },
  detailTitle: { ...Typography.h3, color: colors.text.primary, fontWeight: '600' },
  detailBody: { paddingTop: Spacing.lg, gap: Spacing.lg },
  detailMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xxl },
  metaLabel: { ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs },
  metaValue: { ...Typography.bodySm, color: colors.text.primary },
  sectionTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600', marginTop: Spacing.sm },
  lineItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  lineName: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  marginVerticalLg: { marginVertical: Spacing.xxl },
  flexFill: { flex: 1 }
});
