import { formatDate } from '../../utils/format';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useState, useCallback } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography, Layout, withAlpha, Semibold } from '../../constants/theme';
import { api, createMutationKey, Dispatch, Challan } from '../../utils/api';
import { submitOrQueue } from '../../utils/offlineQueue';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { useToast } from '../../utils/ToastContext';
import { WorkspaceLoading, WorkspaceError, StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { PendingWritesBanner } from '../../components/PendingWritesBanner';
import { ListToolbar } from '../../components/ListToolbar';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { AppModal } from '../../components/AppModal';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { useRetainedList } from '../../utils/useRetainedList';
import { getDashboardDateBounds } from '../../utils/dashboardDateRanges';
import type { DashboardDateRange } from '../../utils/dashboardDateRanges';
import { FormField } from '../../components/FormField';
import { useLocalSearchParams } from 'expo-router';
import { Money } from '../../components/Money';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { usePermission } from '../../utils/permissions';
import { messageOf } from '../../utils/errorMessage';
import { Screen } from '../../components/Screen';

const DISPATCH_STATUSES: ReadonlyArray<Dispatch['status']> = ['pending', 'dispatched', 'in_transit', 'out_for_delivery', 'delivered', 'returned'];

const isDispatchStatus = (value: string): value is Dispatch['status'] =>
  DISPATCH_STATUSES.some(status => status === value);

export default function InventoryDispatchScreen() {
  const perm = usePermission();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ search?: string; viewDispatchId?: string; allDates?: string }>();


  // ── Dispatches ──
  const [challanSearch, setChallanSearch] = useState('');
  const debouncedChallanSearch = useDebouncedValue(challanSearch, 300);
  const dispatchPageSize = 25;
  const [submitting, setSubmitting] = useState(false);
  const [dispStatusFilter, setDispStatusFilter] = useState('all');
  const [dispatchDateRange, setDispatchDateRange] = useState<DashboardDateRange>('thisMonth');
  const [dispatchDateEvent, setDispatchDateEvent] = useState<'dispatch' | 'delivery' | 'recorded'>('dispatch');
  const [dispSearch, setDispSearch] = useState('');
  const debouncedDispSearch = useDebouncedValue(dispSearch, 300);
  // A deep link seeds the search box once; typing afterwards is not overwritten.
  const [appliedSearchParam, setAppliedSearchParam] = useState(params.search);
  if (params.search && params.search !== appliedSearchParam) {
    setAppliedSearchParam(params.search);
    if (params.search && params.search !== dispSearch) setDispSearch(params.search);
  }
  const [showDispModal, setShowDispModal] = useState(false);
  const [selectedChallan, setSelectedChallan] = useState<Challan | null>(null);
  const [transporter, setTransporter] = useState('');
  const [lrNo, setLrNo] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [courierName, setCourierName] = useState('');
  const [trackingId, setTrackingId] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [totalBoxes, setTotalBoxes] = useState('1');
  const [totalWeight, setTotalWeight] = useState('');
  const [freightCharge, setFreightCharge] = useState('0');
  const [dispNotes, setDispNotes] = useState('');
  const [dispError, setDispError] = useState('');

  // Status update
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [updatingDisp, setUpdatingDisp] = useState<Dispatch | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusVal, setStatusVal] = useState<Dispatch['status']>('dispatched');

  type DispatchExtras = { statusCounts: Record<string, number>; dispatchedChallanIds: string[] };
  const dispatchesList = useRetainedList<Dispatch, DispatchExtras>(
    `inventory-dispatch:${dispStatusFilter}:${debouncedDispSearch}:${dispatchDateRange}:${dispatchDateEvent}:${params.allDates ?? ''}`,
    async (page) => {
      const { from, to } = params.allDates === '1' ? {} : getDashboardDateBounds(dispatchDateRange);
      const result = await api.getDispatches(dispStatusFilter, debouncedDispSearch, page, dispatchPageSize, from, to, dispatchDateEvent);
      const paginated = result as { items: Dispatch[]; total: number; page: number; limit: number; totalPages: number; dispatchedChallanIds: string[]; statusCounts: Record<string, number> };
      return {
        data: paginated.items || [],
        page: paginated.page || page,
        totalPages: paginated.totalPages || 1,
        extras: {
          statusCounts: paginated.statusCounts || {},
          dispatchedChallanIds: paginated.dispatchedChallanIds || [],
        },
      };
    },
    'Unable to load dispatch workspace',
  );
  const challansList = useRetainedList<Challan>(
    `inventory-dispatch:challans:${debouncedChallanSearch}`,
    async (page) => {
      const result = await api.getChallansPage(debouncedChallanSearch, 'all', page, 30, {
        challanType: 'sale',
        status: 'finalized',
        inventoryPostingStatus: 'posted',
      });
      return { data: result.data || [], page: result.pagination?.page || page, totalPages: result.pagination?.pages || 1 };
    },
    'Unable to load posted Sale Challans.',
  );

  const dispatches = dispatchesList.rows;
  const dispatchStatusCounts = dispatchesList.extras.statusCounts ?? {};
  const dispatchedChallanIds = new Set(dispatchesList.extras.dispatchedChallanIds);
  const dispatchLoadingMore = dispatchesList.loadingMore;
  const loading = dispatchesList.loading;
  const loadError = dispatchesList.error;
  const load = dispatchesList.reload;
  const handleLoadMoreDispatches = dispatchesList.loadMoreOnScroll;

  const challans = challansList.rows.filter(challan => !dispatchedChallanIds.has(challan._id));
  const challanLoading = challansList.loading || challansList.loadingMore;
  const challanHasMore = challansList.hasMore;

  const { reload: reloadDispatches } = dispatchesList;
  const { reload: reloadChallans } = challansList;
  const onRefresh = useCallback(async () => {
    api.clearCache();
    await Promise.all([reloadDispatches(), reloadChallans()]);
  }, [reloadDispatches, reloadChallans]);
  const refreshing = dispatchesList.loading && dispatches.length > 0;

  // Dispatch creation
  const handleCreateDispatch = async () => {
    if (!selectedChallan) { setDispError('Please select a posted Sale Challan.'); return; }
    if (submitting) return;
    setSubmitting(true); setDispError('');
    const body = {
      challanId: selectedChallan._id,
      transporter, lrNo, vehicleNo, courierName, trackingId, trackingUrl,
      totalBoxes: parseInt(totalBoxes, 10) || 0, totalWeight, freightCharge: parseFloat(freightCharge) || 0,
      notes: dispNotes, status: 'dispatched' as const
    };
    try {
      const outcome = await submitOrQueue(
        {
          label: `Dispatch · ${selectedChallan.challanNo || selectedChallan._id}`,
          path: '/dispatches',
          method: 'POST',
          body,
          idempotencyKey: createMutationKey('dispatch'),
        },
        () => api.createDispatch(body),
      );
      setShowDispModal(false);
      setSelectedChallan(null); setTransporter(''); setLrNo(''); setVehicleNo('');
      setCourierName(''); setTrackingId(''); setTrackingUrl(''); setTotalBoxes('1');
      setTotalWeight(''); setFreightCharge('0'); setDispNotes('');
      if (outcome.queued) {
        showToast('No signal — the dispatch is queued on this device.', 'warning');
        return;
      }
      await load();
    } catch (e) { setDispError(messageOf(e, 'Could not dispatch the order')); }
    finally { setSubmitting(false); }
  };

  const handleUpdateStatus = async () => {
    if (!updatingDisp || savingStatus) return;
    setSavingStatus(true);
    try {
      await api.updateDispatch(updatingDisp._id, { status: statusVal });
      setShowStatusModal(false); setUpdatingDisp(null); showToast('Dispatch status updated successfully.', 'success'); await load();
    } catch (e) { showToast(messageOf(e, 'Unable to update dispatch status. Please retry.'), 'error'); }
    finally { setSavingStatus(false); }
  };

  const handleDeleteDispatch = (id: string) => {
    confirm({
      title: 'Delete dispatch',
      description: 'Delete this dispatch record?',
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        try {
          await api.deleteDispatch(id);
          showToast('Dispatch deleted successfully.', 'success');
          await load();
        } catch (e) {
          showToast(messageOf(e, 'Unable to delete dispatch. Please retry.'), 'error');
        }
      }
    });
  };

  const dispatchStatusColors: Record<string, string> = {
    pending: colors.warning,
    dispatched: colors.primary,
    in_transit: colors.info,
    out_for_delivery: colors.info,
    delivered: colors.success,
    returned: colors.danger,
  };

  return (
    <Screen>

      {loading ? <WorkspaceLoading title="Loading dispatch…" message="Fetching posted Challans and logistics records." /> : null}
      {!loading && loadError && dispatches.length === 0 ? <WorkspaceError message={loadError} onRetry={load} /> : null}
      {!loading && (dispatches.length > 0 || !loadError) ? <ScrollView style={styles.flexFill} contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
          const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
          if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 320) handleLoadMoreDispatches();
        }}
        scrollEventThrottle={300}>

          <View>
            {loadError ? <WorkspaceError message={loadError} onRetry={load} /> : null}
            {/* Stats Row */}
            <View style={styles.statsRow}>
              {[
                { label: 'Dispatched', val: dispatchStatusCounts.dispatched || 0, color: colors.primary },
                { label: 'In transit', val: dispatchStatusCounts.in_transit || 0, color: colors.info },
                { label: 'Delivered', val: dispatchStatusCounts.delivered || 0, color: colors.success },
                { label: 'Returned', val: dispatchStatusCounts.returned || 0, color: colors.danger },
              ].map(s => (
                <View key={s.label} style={styles.statCard}>
                  <Text style={[styles.statValue, { color: s.color }]}>{s.val}</Text>
                  <Text style={styles.statLabel}>{s.label}</Text>
                </View>
              ))}
            </View>

            <PendingWritesBanner />
            <ListToolbar
              searchValue={dispSearch}
              onSearchChange={setDispSearch}
              searchPlaceholder="Search dispatch, challan or transporter..."
              itemCount={dispatches.length}
              renderFilters={() => (
                <View style={styles.filterStack}>
                  <View style={styles.filterChips}>
                    {(['all', 'dispatched', 'in_transit', 'delivered', 'returned'] as const).map(s => (
                      <TouchableOpacity key={s} accessibilityRole="button" accessibilityLabel={`Filter dispatch status: ${s.replace('_', ' ')}`} accessibilityState={{ selected: dispStatusFilter === s }} style={[styles.filterChip, { minHeight: 44, justifyContent: 'center' }, dispStatusFilter === s && { backgroundColor: colors.primary, borderColor: colors.primary }]} onPress={() => setDispStatusFilter(s)}>
                        <Text style={[styles.filterChipText, dispStatusFilter === s && { color: colors.onPrimary }]}>{s.replace('_',' ').toUpperCase()}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={styles.filterChips} accessibilityLabel="Dispatch event date range">
                    {([
                      { id: 'thisMonth', label: 'This month' },
                      { id: 'lastMonth', label: 'Last month' },
                      { id: 'thisQuarter', label: 'This quarter' },
                    ] as { id: DashboardDateRange; label: string }[]).map(option => (
                      <TouchableOpacity key={option.id} accessibilityRole="button" accessibilityLabel={`Dispatch period: ${option.label}`} accessibilityState={{ selected: dispatchDateRange === option.id }} style={[styles.filterChip, { minHeight: 44, justifyContent: 'center' }, dispatchDateRange === option.id && { backgroundColor: colors.primary, borderColor: colors.primary }]} onPress={() => setDispatchDateRange(option.id)}>
                        <Text style={[styles.filterChipText, dispatchDateRange === option.id && { color: colors.onPrimary }]}>{option.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={styles.filterChips} accessibilityLabel="Dispatch date basis">
                    {([
                      { id: 'dispatch', label: 'Shipment date' },
                      { id: 'delivery', label: 'Delivery date' },
                      { id: 'recorded', label: 'Record created' },
                    ] as { id: 'dispatch' | 'delivery' | 'recorded'; label: string }[]).map(option => (
                      <TouchableOpacity key={option.id} accessibilityRole="button" accessibilityLabel={`Dispatch date basis: ${option.label}`} accessibilityState={{ selected: dispatchDateEvent === option.id }} style={[styles.filterChip, { minHeight: 44, justifyContent: 'center' }, dispatchDateEvent === option.id && { backgroundColor: colors.primary, borderColor: colors.primary }]} onPress={() => setDispatchDateEvent(option.id)}>
                        <Text style={[styles.filterChipText, dispatchDateEvent === option.id && { color: colors.onPrimary }]}>{option.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}
              primaryAction={perm.can('dispatch:create') ? {
                label: 'Create dispatch',
                icon: 'add',
                onPress: () => { setSelectedChallan(null); setShowDispModal(true); },
              } : undefined}
              containerStyle={{ paddingHorizontal: 0, paddingTop: 0, paddingBottom: Spacing.lg }}
            />

            {/* List */}
            {!loadError && dispatches.length === 0 ? (
              <EmptyState title={<>No dispatch records found.</>}  />
            ) : dispatches.map(disp => (
              <View key={disp._id} style={[styles.card, String(params.viewDispatchId || '') === String(disp._id) ? { borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.bg.secondary } : null]}>
                <View style={styles.cardHeader}>
                  <View style={styles.flexFill}>
                    <View style={styles.cardMetaRow}>
                      <Text style={styles.bodyStrong}>{disp.dispatchNo}</Text>
                      <StatusPill  label={<>{disp.status.toUpperCase()}</>} textStyle={[styles.badgeText, { color: dispatchStatusColors[disp.status] }]} />
                      <Text style={styles.documentRef}>
                        {disp.invoiceNo ? `Invoice: ${disp.invoiceNo}` : `Challan: ${disp.challanNo}`}
                      </Text>
                    </View>
                    <Text style={styles.cardSubTitle}>Party: {disp.customerName}</Text>
                    <Text style={styles.metaText}> Address: {disp.shippingAddress}</Text>

                    {/* Dispatch Details */}
                    <View style={styles.detailsGrid}>
                      {disp.transporter ? <Text style={styles.detailsItem}>Transporter: <Text style={styles.detailValue}>{disp.transporter}</Text></Text> : null}
                      {disp.lrNo ? <Text style={styles.detailsItem}>LR/GR No: <Text style={styles.detailValue}>{disp.lrNo}</Text></Text> : null}
                      {disp.vehicleNo ? <Text style={styles.detailsItem}>Vehicle No: <Text style={styles.detailValue}>{disp.vehicleNo}</Text></Text> : null}
                      {disp.courierName ? <Text style={styles.detailsItem}>Courier: <Text style={styles.detailValue}>{disp.courierName}</Text></Text> : null}
                      {disp.trackingId ? <Text style={styles.detailsItem}>Tracking ID: <Text style={styles.detailValue}>{disp.trackingId}</Text></Text> : null}
                      <Text style={styles.detailsItem}>Boxes: <Text style={styles.detailValue}>{disp.totalBoxes}</Text></Text>
                      {disp.totalWeight ? <Text style={styles.detailsItem}>Weight: <Text style={styles.detailValue}>{disp.totalWeight}</Text></Text> : null}
                      {disp.freightCharge ? <Text style={styles.detailsItem}>Freight Charge: <Money value={disp.freightCharge} compact style={styles.detailAmount} /></Text> : null}
                    </View>

                    {disp.notes ? <Text style={[styles.metaText, { marginTop: Spacing.sm, fontStyle: 'italic' }]}>Note: {disp.notes}</Text> : null}
                  </View>

                  {/* Actions */}
                  <View style={styles.actionRow}>
                    {perm.can('dispatch:edit') && (
                      <TouchableOpacity style={[styles.iconBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.251) }]} onPress={() => { setUpdatingDisp(disp); setStatusVal(disp.status); setShowStatusModal(true); }} accessibilityRole="button" accessibilityLabel="Update dispatch status">
                        <Ionicons name="create-outline" size={16} color={colors.primary} />
                      </TouchableOpacity>
                    )}
                    {perm.can('dispatch:delete') && (
                      <TouchableOpacity style={[styles.iconBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.danger, 0.251) }]} onPress={() => handleDeleteDispatch(disp._id)} accessibilityRole="button" accessibilityLabel="Delete dispatch">
                        <Ionicons name="trash-outline" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
                <Text style={styles.dateText}>Shipped Date: {formatDate(disp.dispatchDate)}</Text>
              </View>
            ))}
          </View>
          {dispatchLoadingMore ? <Text style={styles.loadingMoreText}>Loading more dispatches…</Text> : null}

        <View style={styles.scrollTail} />
      </ScrollView> : null}

      {/* ===== MODAL: CREATE DISPATCH ===== */}
      <AppModal
        visible={showDispModal}
        onClose={() => setShowDispModal(false)}
        title="Create dispatch record"
        size="md"
        loading={submitting}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setShowDispModal(false) },
          { label: 'Dispatch out', variant: 'primary', onPress: handleCreateDispatch, loading: submitting },
        ]}
      >
        {dispError ? <Text style={styles.modalError}>{dispError}</Text> : null}
        <View style={styles.modalForm}>
          <Text style={styles.inputLabel}>Posted Sale Challan *</Text>
          <Text style={[styles.metaText, { marginBottom: Spacing.sm }]}>Dispatch can only be created from an authoritative posted Sale Challan.</Text>
          <TextInput
            style={styles.input}
            value={challanSearch}
            onChangeText={setChallanSearch}
            placeholder="Search challan number or customer"
            accessibilityLabel="Search challan number or customer"
            placeholderTextColor={colors.text.muted}
          />
          {selectedChallan ? (
            <View style={styles.selectedChallanBar}>
              <Text style={styles.selectedChallanText}>
                Selected: {selectedChallan.challanNo} — {selectedChallan.partyName}
              </Text>
              <WorkspaceButton label="Change" onPress={() => setSelectedChallan(null)} variant="secondary" />
            </View>
          ) : null}
          <View style={styles.challanListBox}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              scrollEventThrottle={250}
              onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
                const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
                if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 48) {
                  challansList.loadMore();
                }
              }}
            >
              {challans.map(challan => (
                <TouchableOpacity
                  key={challan._id}
                  onPress={() => setSelectedChallan(challan)}
                  style={[styles.challanRow, selectedChallan?._id === challan._id && styles.challanRowSelected]}
                >
                  <Text style={styles.bodySmStrong}>{challan.challanNo}</Text>
                  <Text style={styles.mutedCaption}>{challan.partyName}</Text>
                </TouchableOpacity>
              ))}
              {challans.length === 0 && !challanLoading ? (
                <Text style={styles.challanEmptyNote}>
                  {challanHasMore ? 'No eligible Challans on this page. Load more to continue.' : 'No eligible posted Sale Challans found.'}
                </Text>
              ) : null}
            </ScrollView>
          </View>
          {challanLoading ? <Text style={styles.challanFooterNote}>Loading Challans…</Text> : null}
          {challanHasMore ? (
            <WorkspaceButton label="Load more challans" onPress={challansList.loadMore} variant="secondary" disabled={challanLoading} />
          ) : null}

          <FormField label="Transporter name">
            <TextInput value={transporter} onChangeText={setTransporter} placeholder="e.g. VRL Logistics, TCI" placeholderTextColor={colors.text.muted} />
          </FormField>

          <FormField label="LR / GR number (lorry receipt)">
            <TextInput value={lrNo} onChangeText={setLrNo} placeholder="e.g. LR-98765" placeholderTextColor={colors.text.muted} />
          </FormField>

          <FormField label="Vehicle number">
            <TextInput value={vehicleNo} onChangeText={setVehicleNo} placeholder="e.g. MH-12-PQ-4567" placeholderTextColor={colors.text.muted} />
          </FormField>

          <FormField label="Courier service name">
            <TextInput value={courierName} onChangeText={setCourierName} placeholder="e.g. Delhivery, BlueDart" placeholderTextColor={colors.text.muted} />
          </FormField>

          <FormField label="Courier tracking ID">
            <TextInput value={trackingId} onChangeText={setTrackingId} placeholder="Tracking number" placeholderTextColor={colors.text.muted} />
          </FormField>

          <FormField label="Courier tracking link">
            <TextInput value={trackingUrl} onChangeText={setTrackingUrl} placeholder="https://..." placeholderTextColor={colors.text.muted} />
          </FormField>

          <View style={styles.modalFooter}>
            <View style={styles.flexFill}>
              <FormField label="Total boxes">
                <TextInput value={totalBoxes} onChangeText={setTotalBoxes} keyboardType="numeric" placeholder="1" placeholderTextColor={colors.text.muted} />
              </FormField>
            </View>
            <View style={styles.flexFill}>
              <FormField label="Total weight">
                <TextInput value={totalWeight} onChangeText={setTotalWeight} placeholder="e.g. 15 kg" placeholderTextColor={colors.text.muted} />
              </FormField>
            </View>
          </View>

          <FormField label="Freight charge (₹)">
            <TextInput value={freightCharge} onChangeText={setFreightCharge} keyboardType="numeric" placeholder="0" placeholderTextColor={colors.text.muted} />
          </FormField>

          <FormField label="Dispatch notes">
            <TextInput style={styles.notesInput}value={dispNotes} onChangeText={setDispNotes} placeholder="Any delivery instructions..." placeholderTextColor={colors.text.muted} multiline />
          </FormField>
        </View>
      </AppModal>

      {/* ===== MODAL: UPDATE DISPATCH STATUS ===== */}
      <AppModal
        visible={showStatusModal}
        onClose={() => setShowStatusModal(false)}
        title={`Update Status: ${updatingDisp?.dispatchNo}`}
        size="md"
        loading={savingStatus}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setShowStatusModal(false), disabled: savingStatus },
          { label: 'Update', variant: 'primary', onPress: handleUpdateStatus, loading: savingStatus },
        ]}
      >
        <View style={styles.modalForm}>
          <Text style={styles.inputLabel}>Status *</Text>
          <ResponsiveSelect
            value={statusVal}
            onChange={(v) => { if (isDispatchStatus(v)) setStatusVal(v); }}
            options={DISPATCH_STATUSES.map(s => ({ value: s, label: s.replace('_', ' ').toUpperCase() }))}
            placeholder="Select status"
          />
        </View>
      </AppModal>
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  pageHeader: { paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
      tabBarScroll: { backgroundColor: colors.bg.secondary, borderBottomWidth: 1, borderBottomColor: colors.border },
  tabBarContent: { paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.md, gap: Spacing.sm, flexDirection: 'row' },
  tabPill: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md, backgroundColor: colors.bg.primary, borderWidth: 1, borderColor: colors.border },
  tabPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabPillText: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  tabPillTextActive: { color: colors.onPrimary, ...Semibold },
  content: { padding: Spacing.lg, maxWidth: Layout.contentMaxWidth, alignSelf: 'center', width: '100%' },
  card: { backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.lg, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md },
  statsRow: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.md, flexWrap: 'wrap' },
  statCard: { flex: 1, minWidth: 80, backgroundColor: 'transparent', borderRadius: Radius.md, padding: Spacing.md, borderWidth: 0, alignItems: 'center' },
  statValue: { ...Typography.h1, ...Semibold },
  statLabel: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center' },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: colors.primary, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md },
  addBtnText: { ...Typography.bodySm, color: colors.onPrimary, ...Semibold },
  filterChip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary },
  filterChipText: { ...Typography.caption, color: colors.text.secondary },
  cardSubTitle: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  metaText: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  dateText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.sm },
  detailsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginTop: Spacing.sm, padding: Spacing.md, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm },
  detailsItem: { ...Typography.bodySm, color: colors.text.secondary, width: '45%' },
  iconBtn: { width: 30, height: 30, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
    emptyText: { ...Typography.bodySm, color: colors.text.muted },
  sectionTitle: { ...Typography.h3, ...Semibold, color: colors.text.primary, marginBottom: Spacing.sm },
  tableHeader: { flexDirection: 'row', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.xs, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, marginBottom: Spacing.xs },
  th: { ...Typography.eyebrow, color: colors.text.muted },
  tableRow: { flexDirection: 'row', paddingVertical: Spacing.md, paddingHorizontal: Spacing.xs, alignItems: 'center', borderRadius: Radius.sm },
    modalForm: { padding: Spacing.lg, maxHeight: 420 },
  modalError: { borderWidth: 1, borderColor: withAlpha(colors.danger, 0.251), ...Typography.bodySm, margin: Spacing.md, padding: Spacing.md, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, color: colors.danger, ...Semibold },
  inputLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary, marginBottom: Spacing.sm },
  input: { ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, color: colors.text.primary, marginBottom: Spacing.md },
  badge: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.md, borderWidth: 1 },
  badgeText: { ...Typography.eyebrow },
  filterStack: { gap: Spacing.sm },
  filterChips: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardMetaRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', flexWrap: 'wrap', marginBottom: Spacing.sm },
  documentRef: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  detailValue: { ...Semibold },
  detailAmount: { ...Semibold, color: colors.success },
  actionRow: { flexDirection: 'row', gap: Spacing.sm },
  loadingMoreText: { ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center', padding: Spacing.lg },
    selectedChallanBar: { borderWidth: 1, borderColor: withAlpha(colors.primary, 0.251), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.md, marginBottom: Spacing.sm, borderRadius: Radius.sm, backgroundColor: colors.bg.secondary },
  selectedChallanText: { ...Typography.bodySm, color: colors.text.primary, flex: 1 },
  challanListBox: { maxHeight: 220, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, marginBottom: Spacing.md },
  bodyStrongText: { ...Typography.bodySm, color: colors.text.primary, ...Semibold },
  mutedCaption: { ...Typography.caption, color: colors.text.secondary },
  challanEmptyNote: { ...Typography.bodySm, color: colors.text.muted, padding: Spacing.md },
  challanFooterNote: { ...Typography.caption, color: colors.text.secondary, paddingBottom: Spacing.sm },
  modalFooter: { flexDirection: 'row', gap: Spacing.md },
  notesInput: { height: 60, textAlignVertical: 'top' },

  challanRow: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  challanRowSelected: { borderWidth: 1, borderColor: withAlpha(colors.primary, 0.251), backgroundColor: colors.bg.secondary },
});
