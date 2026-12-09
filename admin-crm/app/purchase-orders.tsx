import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { PageHeader } from '../components/PageHeader';
import { ListToolbar } from '../components/ListToolbar';
import { PressableOpacity as TouchableOpacity } from '../components/PressableOpacity';
import { AppText as Text } from '../components/AppText';
import { EmptyState, StatusPill } from '../components/WorkspacePrimitives';
import UnauthorizedScreen from '../components/UnauthorizedScreen';
import { api } from '../utils/api';
import { usePermission } from '../utils/permissions';
import { useTheme, useStyles } from '../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../constants/theme';
import { useDebouncedValue } from '../utils/useDebouncedValue';

type PurchaseOrder = {
  _id: string; poNo: string; vendorName: string; status: string; orderDate?: string;
  expectedDeliveryDate?: string; totalAmount?: number; notes?: string; approvedBy?: string;
  approvedAt?: string; items?: Array<{ name: string; qtyOrdered: number; qtyReceived?: number; unit?: string; unitPrice?: number }>;
};
const dateLabel = (value?: string) => value ? new Date(value).toLocaleDateString('en-IN') : '—';
const amountLabel = (value?: number) => Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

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
      .catch((err: any) => { if (active) setError(err?.message || 'Unable to load the selected purchase order.'); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [canView, params.poId]);

  const refresh = () => {
    setRefreshing(true); api.clearCache();
    api.getPurchaseOrders(debouncedSearch)
      .then(result => setItems(Array.isArray(result) ? result : []))
      .catch((err: any) => setError(err?.message || 'Unable to refresh purchase orders.'))
      .finally(() => setRefreshing(false));
  };
  const openDetail = async (item: PurchaseOrder) => {
    setSelected(item); setDetailLoading(true);
    try { setSelected(await api.getPurchaseOrder(item._id)); }
    catch (err: any) { setError(err?.message || 'Unable to load purchase order details.'); }
    finally { setDetailLoading(false); }
  };

  if (!canView) return <UnauthorizedScreen title="Purchase orders restricted" description="You need vendor:view permission to inspect purchase orders." requiredPermission="vendor:view" />;

  return (
    <View style={styles.screen}>
      <PageHeader title="Purchase Orders" showTitle subtitle="Read-only procurement search and record details." />
      <ListToolbar searchValue={search} onSearchChange={setSearch} itemCount={items.length} searchPlaceholder="Search PO number or supplier..." />
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {loading ? <View style={styles.loading}><ActivityIndicator color={colors.primary} /></View> : (
        <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
          {items.length === 0 ? <EmptyState title="No purchase orders found" message={search.trim() ? 'Try another PO number or supplier name.' : 'Purchase orders will appear here when available.'} /> :
            items.map(item => (
              <TouchableOpacity key={item._id} style={styles.card} onPress={() => openDetail(item)} accessibilityRole="button" accessibilityLabel={`Open purchase order ${item.poNo}`}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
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
            ))
          }
        </ScrollView>
      )}
      <Modal visible={Boolean(selected)} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <View style={styles.overlay}>
          <View style={styles.detailCard}>
            <View style={styles.detailHeader}>
              <View style={{ flex: 1 }}><Text style={styles.detailTitle}>{selected?.poNo || 'Purchase order'}</Text><Text style={styles.vendor}>{selected?.vendorName}</Text></View>
              <TouchableOpacity onPress={() => setSelected(null)} accessibilityRole="button" accessibilityLabel="Close purchase order details"><Ionicons name="close" size={22} color={colors.text.muted} /></TouchableOpacity>
            </View>
            {detailLoading ? <ActivityIndicator color={colors.primary} style={{ marginVertical: Spacing.lg }} /> : (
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
                    <View style={{ flex: 1 }}><Text style={styles.lineName}>{line.name}</Text><Text style={styles.meta}>{line.qtyReceived || 0} received of {line.qtyOrdered} {line.unit || ''}</Text></View>
                    <Text style={styles.metaValue}>₹{amountLabel((line.qtyOrdered || 0) * (line.unitPrice || 0))}</Text>
                  </View>
                ))}
                {selected?.notes ? <View><Text style={styles.sectionTitle}>Notes</Text><Text style={styles.metaValue}>{selected.notes}</Text></View> : null}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  list: { padding: Spacing.lg, gap: Spacing.md, flexGrow: 1 },
  card: { padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card, gap: Spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  poNo: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '800' },
  vendor: { ...Typography.caption, color: colors.text.secondary },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  meta: { ...Typography.caption, color: colors.text.muted },
  amount: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '700' },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.xs },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  error: { ...Typography.bodySm, color: colors.danger, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', padding: Spacing.lg, justifyContent: 'center', alignItems: 'center' },
  detailCard: { width: '100%', maxWidth: 720, maxHeight: '85%', backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.lg },
  detailHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  detailTitle: { ...Typography.h3, color: colors.text.primary, fontWeight: '800' },
  detailBody: { paddingTop: Spacing.md, gap: Spacing.md },
  detailMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg },
  metaLabel: { ...Typography.eyebrow, color: colors.text.muted, marginBottom: 4 },
  metaValue: { ...Typography.bodySm, color: colors.text.primary },
  sectionTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '800', marginTop: Spacing.sm },
  lineItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  lineName: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '700' },
});
