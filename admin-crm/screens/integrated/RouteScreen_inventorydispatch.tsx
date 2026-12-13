import { formatDate } from '../../utils/format';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography, Layout, withAlpha } from '../../constants/theme';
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
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { getDashboardDateBounds } from '../../utils/dashboardDateRanges';
import type { DashboardDateRange } from '../../utils/dashboardDateRanges';
import { FormField } from '../../components/FormField';
import { useLocalSearchParams } from 'expo-router';
import { webFieldStyle } from '../../utils/webStyles';
import { Money } from '../../components/Money';

export default function InventoryDispatchScreen() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ search?: string; viewDispatchId?: string; allDates?: string }>();

  const [refreshing, setRefreshing] = useState(false);
  const refreshRequestRef = useRef(0);

  // ── Dispatches ──
  const [dispatches, setDispatches] = useState<Dispatch[]>([]);
  const [challans, setChallans] = useState<Challan[]>([]);
  const [challanSearch, setChallanSearch] = useState('');
  const debouncedChallanSearch = useDebouncedValue(challanSearch, 300);
  const [challanHasMore, setChallanHasMore] = useState(false);
  const [challanLoading, setChallanLoading] = useState(false);
  const challanRequestRef = useRef(0);
  const challanPageRef = useRef(1);
  const challanLoadingRef = useRef(false);
  const dispatchedChallanIdsRef = useRef<Set<string>>(new Set());
  const [dispatchPage, setDispatchPage] = useState(1);
  const [dispatchHasMore, setDispatchHasMore] = useState(true);
  const [dispatchLoadingMore, setDispatchLoadingMore] = useState(false);
  const [dispatchStatusCounts, setDispatchStatusCounts] = useState<Record<string, number>>({});
  const dispatchPageSize = 25;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [dispStatusFilter, setDispStatusFilter] = useState('all');
  const [dispatchDateRange, setDispatchDateRange] = useState<DashboardDateRange>('thisMonth');
  const [dispatchDateEvent, setDispatchDateEvent] = useState<'dispatch' | 'delivery' | 'recorded'>('dispatch');
  const [dispSearch, setDispSearch] = useState('');
  const debouncedDispSearch = useDebouncedValue(dispSearch, 300);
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

  const loadRequestRef = useRef(0);

  useEffect(() => {
    if (params.search && params.search !== dispSearch) setDispSearch(params.search);
  }, [params.search]);
  const load = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setLoadError('');
    try {
      setDispatchPage(1);
      setDispatchHasMore(true);
      const { from, to } = params.allDates === '1' ? {} : getDashboardDateBounds(dispatchDateRange);
      const dispatchResult = await api.getDispatches(dispStatusFilter, debouncedDispSearch, 1, dispatchPageSize, from, to, dispatchDateEvent);
      if (requestId !== loadRequestRef.current) return;
      const paginated = dispatchResult as { items: Dispatch[]; total: number; page: number; limit: number; totalPages: number; dispatchedChallanIds: string[]; statusCounts: Record<string, number> };
      setLoadError('');
      setDispatches(paginated.items || []);
      setDispatchPage(1);
      setDispatchHasMore((paginated.page || 1) < (paginated.totalPages || 1));
      setDispatchStatusCounts(paginated.statusCounts || {});
      dispatchedChallanIdsRef.current = new Set(paginated.dispatchedChallanIds || []);
    } catch (e: any) {
      if (requestId === loadRequestRef.current) setLoadError(e.message || 'Unable to load dispatch workspace');
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [dispStatusFilter, debouncedDispSearch, dispatchDateRange, dispatchDateEvent, params.allDates]);

  const loadMoreDispatches = useCallback(async () => {
    if (!dispatchHasMore || loading || dispatchLoadingMore) return;
    const requestId = loadRequestRef.current;
    const nextPage = dispatchPage + 1;
    setDispatchLoadingMore(true);
    try {
      const { from, to } = params.allDates === '1' ? {} : getDashboardDateBounds(dispatchDateRange);
      const result = await api.getDispatches(dispStatusFilter, debouncedDispSearch, nextPage, dispatchPageSize, from, to, dispatchDateEvent) as {
        items: Dispatch[]; total: number; page: number; limit: number; totalPages: number;
      };
      if (requestId !== loadRequestRef.current) return;
      setLoadError('');
      setDispatches(prev => {
        const ids = new Set(prev.map(item => item._id));
        return [...prev, ...(result.items || []).filter(item => !ids.has(item._id))];
      });
      setDispatchPage(nextPage);
      setDispatchHasMore(nextPage < (result.totalPages || nextPage));
    } catch (e: any) {
      if (requestId === loadRequestRef.current) setLoadError(e.message || 'Unable to load more dispatches');
    } finally {
      if (requestId === loadRequestRef.current) {
        setDispatchLoadingMore(false);
      }
    }
  }, [dispatchHasMore, loading, dispatchLoadingMore, dispatchPage, dispStatusFilter, debouncedDispSearch, dispatchDateRange, dispatchDateEvent, params.allDates]);

  useEffect(() => { load(); }, [load]);

  const handleLoadMoreDispatches = useInfiniteScrollTrigger(
    loadMoreDispatches,
    loading || dispatchLoadingMore,
    dispatchHasMore,
  );
  const onRefresh = useCallback(async () => {
    const requestId = ++refreshRequestRef.current;
    api.clearCache();
    setRefreshing(true);
    try { await load(); } finally {
      if (requestId === refreshRequestRef.current) setRefreshing(false);
    }
  }, [load]);

  const loadEligibleChallans = useCallback(async (reset = false) => {
    if (challanLoadingRef.current && !reset) return;
    const requestId = ++challanRequestRef.current;
    const page = reset ? 1 : challanPageRef.current + 1;
    challanLoadingRef.current = true;
    setChallanLoading(true);
    try {
      const result = await api.getChallansPage(debouncedChallanSearch, 'all', page, 30, {
        challanType: 'sale',
        status: 'finalized',
        inventoryPostingStatus: 'posted',
      });
      if (requestId !== challanRequestRef.current) return;
      const available = (result.data || []).filter(challan => !dispatchedChallanIdsRef.current.has(challan._id));
      setChallans(previous => {
        if (reset) return available;
        const ids = new Set(previous.map(challan => challan._id));
        return [...previous, ...available.filter(challan => !ids.has(challan._id))];
      });
      challanPageRef.current = page;
      setChallanHasMore(page < (result.pagination?.pages || 1));
    } catch (error: any) {
      if (requestId === challanRequestRef.current) setDispError(error?.message || 'Unable to load posted Sale Challans.');
    } finally {
      if (requestId === challanRequestRef.current) {
        challanLoadingRef.current = false;
        setChallanLoading(false);
      }
    }
  }, [debouncedChallanSearch]);

  useEffect(() => {
    if (showDispModal) {
      loadEligibleChallans(true);
    } else {
      challanRequestRef.current += 1;
      challanLoadingRef.current = false;
      setChallanLoading(false);
    }
  }, [showDispModal, debouncedChallanSearch, loadEligibleChallans]);

  // Dispatch creation
  const handleCreateDispatch = async () => {
    if (!selectedChallan) { setDispError('Please select a posted Sale Challan.'); return; }
    if (submitting) return;
    setSubmitting(true); setDispError('');
    const body = {
      challanId: selectedChallan._id,
      transporter, lrNo, vehicleNo, courierName, trackingId, trackingUrl,
      totalBoxes: parseInt(totalBoxes) || 0, totalWeight, freightCharge: parseFloat(freightCharge) || 0,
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
    } catch (e: any) { setDispError(e.message); }
    finally { setSubmitting(false); }
  };

  const handleUpdateStatus = async () => {
    if (!updatingDisp || savingStatus) return;
    setSavingStatus(true);
    try {
      await api.updateDispatch(updatingDisp._id, { status: statusVal });
      setShowStatusModal(false); setUpdatingDisp(null); showToast('Dispatch status updated successfully.', 'success'); await load();
    } catch (e: any) { showToast(e?.message || 'Unable to update dispatch status. Please retry.', 'error'); }
    finally { setSavingStatus(false); }
  };

  const handleDeleteDispatch = (id: string) => {
    confirm({
      title: 'Delete Dispatch',
      description: 'Delete this dispatch record?',
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        try {
          await api.deleteDispatch(id);
          showToast('Dispatch deleted successfully.', 'success');
          await load();
        } catch (e: any) {
          showToast(e?.message || 'Unable to delete dispatch. Please retry.', 'error');
        }
      }
    });
  };

  const dispatchStatusColors: Record<string, string> = {
    pending: colors.warning,
    dispatched: colors.primary,
    in_transit: colors.info,
    out_for_delivery: colors.purple,
    delivered: colors.success,
    returned: colors.danger,
  };

  return (
    <View style={styles.screen}>

      {loading ? <WorkspaceLoading title="Loading Dispatch…" message="Fetching posted Challans and logistics records." /> : null}
      {!loading && loadError && dispatches.length === 0 ? <WorkspaceError message={loadError} onRetry={load} /> : null}
      {!loading && (dispatches.length > 0 || !loadError) ? <ScrollView style={styles.flexFill} contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        onScroll={(event: any) => {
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
                { label: 'In Transit', val: dispatchStatusCounts.in_transit || 0, color: colors.info },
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
                      { id: 'thisMonth', label: 'This Month' },
                      { id: 'lastMonth', label: 'Last Month' },
                      { id: 'thisQuarter', label: 'This Quarter' },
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
              primaryAction={{
                label: 'Create Dispatch',
                icon: 'add',
                onPress: () => { setSelectedChallan(null); setShowDispModal(true); },
              }}
              containerStyle={{ paddingHorizontal: 0, paddingTop: 0, paddingBottom: Spacing.lg }}
            />

            {/* List */}
            {!loadError && dispatches.length === 0 ? (
              <EmptyState title={<>No dispatch records found.</>}  />
            ) : dispatches.map(disp => (
              <View key={disp._id} style={[styles.card, String(params.viewDispatchId || '') === String(disp._id) ? { borderWidth: 2, borderColor: colors.primary, backgroundColor: withAlpha(colors.primary, 0.031) } : null]}>
                <View style={styles.cardHeader}>
                  <View style={styles.flexFill}>
                    <View style={styles.cardMetaRow}>
                      <Text style={styles.cardTitle}>{disp.dispatchNo}</Text>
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
                    <TouchableOpacity style={[styles.iconBtn, { backgroundColor: withAlpha(colors.primary, 0.082) }]} onPress={() => { setUpdatingDisp(disp); setStatusVal(disp.status); setShowStatusModal(true); }}>
                      <Ionicons name="create-outline" size={16} color={colors.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.iconBtn, { backgroundColor: withAlpha(colors.danger, 0.082) }]} onPress={() => handleDeleteDispatch(disp._id)}>
                      <Ionicons name="trash-outline" size={16} color={colors.danger} />
                    </TouchableOpacity>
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
        title="Create Dispatch Record"
        size="md"
        loading={submitting}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setShowDispModal(false) },
          { label: 'Dispatch Out', variant: 'primary', onPress: handleCreateDispatch, loading: submitting },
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
            placeholderTextColor={colors.text.muted}
          />
          {selectedChallan ? (
            <View style={styles.selectedChallanBar}>
              <Text style={styles.selectedChallanText}>
                Selected: {selectedChallan.challanNo} — {selectedChallan.partyName}
              </Text>
              <TouchableOpacity onPress={() => setSelectedChallan(null)}>
                <Text style={styles.primaryStrongText}>Change</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          <View style={styles.challanListBox}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              scrollEventThrottle={250}
              onScroll={(event: any) => {
                const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
                if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 48) {
                  loadEligibleChallans(false);
                }
              }}
            >
              {challans.map(challan => (
                <TouchableOpacity
                  key={challan._id}
                  onPress={() => setSelectedChallan(challan)}
                  style={[styles.challanRow, selectedChallan?._id === challan._id && styles.challanRowSelected]}
                >
                  <Text style={styles.bodyStrongText}>{challan.challanNo}</Text>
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
            <TouchableOpacity disabled={challanLoading} onPress={() => loadEligibleChallans(false)} style={[styles.reloadButton, challanLoading && styles.reloadButtonBusy]}>
              <Text style={styles.primaryStrongText}>Load more Challans</Text>
            </TouchableOpacity>
          ) : null}

          <FormField label="Transporter Name">
            <TextInput value={transporter} onChangeText={setTransporter} placeholder="e.g. VRL Logistics, TCI" placeholderTextColor={colors.text.muted} />
          </FormField>

          <FormField label="LR / GR Number (Lorry Receipt)">
            <TextInput value={lrNo} onChangeText={setLrNo} placeholder="e.g. LR-98765" placeholderTextColor={colors.text.muted} />
          </FormField>

          <FormField label="Vehicle Number">
            <TextInput value={vehicleNo} onChangeText={setVehicleNo} placeholder="e.g. MH-12-PQ-4567" placeholderTextColor={colors.text.muted} />
          </FormField>

          <FormField label="Courier Service Name">
            <TextInput value={courierName} onChangeText={setCourierName} placeholder="e.g. Delhivery, BlueDart" placeholderTextColor={colors.text.muted} />
          </FormField>

          <FormField label="Courier Tracking ID">
            <TextInput value={trackingId} onChangeText={setTrackingId} placeholder="Tracking Number" placeholderTextColor={colors.text.muted} />
          </FormField>

          <FormField label="Courier Tracking Link">
            <TextInput value={trackingUrl} onChangeText={setTrackingUrl} placeholder="https://..." placeholderTextColor={colors.text.muted} />
          </FormField>

          <View style={styles.modalFooter}>
            <View style={styles.flexFill}>
              <FormField label="Total Boxes">
                <TextInput value={totalBoxes} onChangeText={setTotalBoxes} keyboardType="numeric" placeholder="1" placeholderTextColor={colors.text.muted} />
              </FormField>
            </View>
            <View style={styles.flexFill}>
              <FormField label="Total Weight">
                <TextInput value={totalWeight} onChangeText={setTotalWeight} placeholder="e.g. 15 kg" placeholderTextColor={colors.text.muted} />
              </FormField>
            </View>
          </View>

          <FormField label="Freight Charge (₹)">
            <TextInput value={freightCharge} onChangeText={setFreightCharge} keyboardType="numeric" placeholder="0" placeholderTextColor={colors.text.muted} />
          </FormField>

          <FormField label="Dispatch Notes">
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
          {Platform.OS === 'web' ? (
            <select value={statusVal} onChange={(e: any) => setStatusVal(e.target.value)} style={webFieldStyle(colors, { background: colors.bg.secondary })}>
              {(['pending', 'dispatched', 'in_transit', 'out_for_delivery', 'delivered', 'returned'] as const).map(s => (
                <option key={s} value={s}>{s.replace('_',' ').toUpperCase()}</option>
              ))}
            </select>
          ) : (
            <TextInput style={styles.input} value={statusVal} onChangeText={(v: any) => setStatusVal(v)} placeholder="Status" />
          )}
        </View>
      </AppModal>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  pageHeader: { paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  pageTitle: { ...Typography.h2, fontWeight: '600', color: colors.text.primary },
  pageSubtitle: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.xs },
  tabBarScroll: { backgroundColor: colors.bg.secondary, borderBottomWidth: 1, borderBottomColor: colors.border },
  tabBarContent: { paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.md, gap: Spacing.sm, flexDirection: 'row' },
  tabPill: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.xl, backgroundColor: colors.bg.primary, borderWidth: 1, borderColor: colors.border },
  tabPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabPillText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  tabPillTextActive: { color: colors.onPrimary, fontWeight: '600' },
  content: { padding: Spacing.lg, maxWidth: Layout.contentMaxWidth, alignSelf: 'center', width: '100%' },
  card: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.lg, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md },
  statsRow: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.md, flexWrap: 'wrap' },
  statCard: { flex: 1, minWidth: 80, backgroundColor: 'transparent', borderRadius: Radius.md, padding: Spacing.md, borderWidth: 0, alignItems: 'center' },
  statValue: { ...Typography.h1, fontWeight: '600' },
  statLabel: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center' },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: colors.primary, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md },
  addBtnText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
  filterChip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary },
  filterChipText: { ...Typography.caption, color: colors.text.secondary },
  cardTitle: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  cardSubTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  metaText: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  dateText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.sm },
  detailsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginTop: Spacing.sm, padding: Spacing.md, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm },
  detailsItem: { ...Typography.bodySm, color: colors.text.secondary, width: '45%' },
  iconBtn: { width: 30, height: 30, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  emptyBox: { alignItems: 'center', padding: Spacing.xxxl, gap: Spacing.sm },
  emptyText: { ...Typography.bodySm, color: colors.text.muted },
  sectionTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm },
  tableHeader: { flexDirection: 'row', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.xs, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, marginBottom: Spacing.xs },
  th: { ...Typography.eyebrow, color: colors.text.muted },
  tableRow: { flexDirection: 'row', paddingVertical: Spacing.md, paddingHorizontal: Spacing.xs, alignItems: 'center', borderRadius: Radius.sm },
  td: { ...Typography.bodySm, color: colors.text.secondary },
  modalForm: { padding: Spacing.lg, maxHeight: 420 },
  modalError: { ...Typography.bodySm, margin: Spacing.md, padding: Spacing.md, backgroundColor: withAlpha(colors.danger, 0.082), borderRadius: Radius.sm, color: colors.danger, fontWeight: '600' },
  inputLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: Spacing.sm },
  input: { ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, color: colors.text.primary, marginBottom: Spacing.md },
  badge: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.md, borderWidth: 1 },
  badgeText: { ...Typography.eyebrow },
  flexFill: { flex: 1 },
  filterStack: { gap: Spacing.sm },
  filterChips: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardMetaRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', flexWrap: 'wrap', marginBottom: Spacing.sm },
  documentRef: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  detailValue: { fontWeight: '600' },
  detailAmount: { fontWeight: '600', color: colors.success },
  actionRow: { flexDirection: 'row', gap: Spacing.sm },
  loadingMoreText: { ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center', padding: Spacing.lg },
  scrollTail: { height: 40 },
  selectedChallanBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.md, marginBottom: Spacing.sm, borderRadius: Radius.sm, backgroundColor: withAlpha(colors.primary, 0.071) },
  selectedChallanText: { ...Typography.bodySm, color: colors.text.primary, flex: 1 },
  primaryStrongText: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },
  challanListBox: { maxHeight: 220, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, marginBottom: Spacing.md },
  bodyStrongText: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  mutedCaption: { ...Typography.caption, color: colors.text.secondary },
  challanEmptyNote: { ...Typography.bodySm, color: colors.text.muted, padding: Spacing.md },
  challanFooterNote: { ...Typography.caption, color: colors.text.secondary, paddingBottom: Spacing.sm },
  modalFooter: { flexDirection: 'row', gap: Spacing.md },
  notesInput: { height: 60, textAlignVertical: 'top' },

  challanRow: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  challanRowSelected: { backgroundColor: withAlpha(colors.primary, 0.071) },
  reloadButton: { alignSelf: 'flex-start', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, marginBottom: Spacing.md, borderRadius: Radius.sm, backgroundColor: colors.bg.secondary },
  reloadButtonBusy: { opacity: 0.5 },
});
