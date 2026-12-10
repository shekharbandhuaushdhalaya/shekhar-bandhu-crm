import { FormField } from '../components/FormField';
import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { AppTextInput as TextInput } from '../components/AppTextInput';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../components/AppText';
import { PageHeader } from '../components/PageHeader';
import { ListToolbar } from '../components/ListToolbar';
import { InfiniteScrollList } from '../components/InfiniteScrollList';
import { StatusPill, EmptyState, WorkspaceError } from '../components/WorkspacePrimitives';
import { api } from '../utils/api';
import { useAuth } from '../utils/auth';
import { usePermission } from '../utils/permissions';
import { useTheme, useStyles } from '../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../constants/theme';

type SupplierReturnAction = 'approve' | 'reject' | 'dispatch' | 'resolve';
type SupplierReturnRecord = {
  _id: string; returnNo: string; itemName: string; qty: number; unit?: string; status: string;
  resolutionType: 'return_to_supplier' | 'replacement_requested' | 'debit_note_requested';
  reason: string; requestedByUserId?: string; dispatchRef?: string; supplierReference?: string;
  replacementBatchNo?: string; supplierDebitNoteRef?: string; reviewNotes?: string; rejectionReason?: string;
};

type Grn = {
  _id: string;
  grnNo: string;
  poNo?: string;
  poId?: string;
  vendorName?: string;
  receivedDate?: string;
  gateEntryNo?: string;
  vehicleNo?: string;
  driverName?: string;
  transporterName?: string;
  eWayBillNo?: string;
  gateInAt?: string;
  grossWeight?: number | null;
  tareWeight?: number | null;
  netWeight?: number | null;
  weightUnit?: string;
  weighmentSlipRef?: string;
  status: 'draft' | 'pending_verification' | 'verified' | 'rejected';
  receivedByUserId?: string;
  receivedByName?: string;
  verifiedByName?: string;
  verifiedAt?: string;
  verificationNotes?: string;
  rejectionReason?: string;
  items?: Array<{ name?: string; qtyReceived?: number; qtyAccepted?: number; qtyRejected?: number; unit?: string; batchNo?: string; supplierCoaRef?: string; supplierCoaNo?: string; supplierCoaDate?: string; supplierCoaLabName?: string; supplierCoaBatchNo?: string; supplierCoaDocumentRef?: string; supplierCoaReviewStatus?: 'not_reviewed' | 'reviewed'; supplierCoaReviewedByName?: string; supplierCoaReviewedAt?: string; rawMaterialId?: string }>;
};

const STATUS_OPTIONS = [
  { label: 'Pending', value: 'pending_verification' },
  { label: 'Verified', value: 'verified' },
  { label: 'Rejected', value: 'rejected' },
  { label: 'All', value: 'all' },
];

const formatDate = (value?: string) => value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

export default function GoodsReceivedNotesScreen() {
  const params = useLocalSearchParams<{ search?: string; status?: string }>();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { user } = useAuth();
  const permission = usePermission();
  const canView = permission.can('vendor:view');
  const canVerify = permission.can('manufacturing:qcApprove');
  const canRequestSupplierReturn = permission.can('vendor:edit');
  const canReviewSupplierReturn = permission.can('vendor:approve');
  const canManageSupplierReturn = permission.can('vendor:edit');
  const [supplierReturns, setSupplierReturns] = useState<SupplierReturnRecord[]>([]);
  const [supplierReturnAction, setSupplierReturnAction] = useState<SupplierReturnAction | null>(null);
  const [activeSupplierReturn, setActiveSupplierReturn] = useState<SupplierReturnRecord | null>(null);
  const [supplierReturnNotes, setSupplierReturnNotes] = useState('');
  const [supplierReturnReason, setSupplierReturnReason] = useState('');
  const [supplierReturnReference, setSupplierReturnReference] = useState('');
  const [replacementBatchNo, setReplacementBatchNo] = useState('');
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnItemIndex, setReturnItemIndex] = useState(0);
  const [returnQty, setReturnQty] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [returnResolution, setReturnResolution] = useState<'return_to_supplier' | 'replacement_requested' | 'debit_note_requested'>('replacement_requested');
  const [items, setItems] = useState<Grn[]>([]);
  const [selected, setSelected] = useState<Grn | null>(null);
  const [status, setStatus] = useState(() => STATUS_OPTIONS.some(option => option.value === params.status) ? (params.status as string) : 'pending_verification');
  const [search, setSearch] = useState(typeof params.search === 'string' ? params.search : '');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState<'verified' | 'rejected'>('verified');
  const [notes, setNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [error, setError] = useState('');
  const [listLoadError, setListLoadError] = useState('');
  const loadRequestSequence = useRef(0);
  const detailRequestSequence = useRef(0);

  const load = useCallback(async (showRefresh = false) => {
    const requestId = ++loadRequestSequence.current;
    if (!canView) { setLoading(false); setRefreshing(false); return; }
    if (showRefresh) { setRefreshing(true); if (page !== 1) setPage(1); }
    if (page === 1 && !showRefresh) setLoading(true);
    if (page > 1) setLoadingMore(true);
    setListLoadError('');
    try {
      const result = await api.getGoodsReceivedNotes({ search: search.trim(), status, page: showRefresh ? 1 : page, limit: 20 });
      if (requestId !== loadRequestSequence.current) return;
      setItems(previous => {
        if (showRefresh || page === 1) return result.items || [];
        const merged = new Map(previous.map(item => [item._id, item]));
        (result.items || []).forEach(item => merged.set(item._id, item));
        return Array.from(merged.values());
      });
      setTotal(result.total || 0);
      setTotalPages(Math.max(1, result.totalPages || 1));
    } catch (err: any) {
      if (requestId === loadRequestSequence.current) setListLoadError(err?.message || 'Unable to load goods received notes');
    } finally {
      if (requestId === loadRequestSequence.current) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [canView, search, status, page]);

  useEffect(() => {
    if (typeof params.search === 'string' && params.search !== search) { setSearch(params.search); setPage(1); }
    if (typeof params.status === 'string' && STATUS_OPTIONS.some(option => option.value === params.status) && params.status !== status) { setStatus(params.status); setPage(1); }
  }, [params.search, params.status]);

  useEffect(() => {
    const timer = setTimeout(() => { load(); }, 250);
    return () => {
      clearTimeout(timer);
      loadRequestSequence.current += 1;
    };
  }, [load]);

  useEffect(() => () => {
    detailRequestSequence.current += 1;
  }, []);

  const openDetail = async (item: Grn) => {
    const requestId = ++detailRequestSequence.current;
    setSelected(item);
    setSupplierReturns([]);
    try {
      const detail = await api.getGoodsReceivedNote(item._id);
      if (requestId !== detailRequestSequence.current) return;
      setSelected(detail);
      if (detail.status === 'verified') {
        const returns = await api.getSupplierReturnsForGrn(item._id);
        if (requestId === detailRequestSequence.current) setSupplierReturns(returns);
      }
    } catch (err: any) {
      if (requestId === detailRequestSequence.current) {
        setError(err?.message || 'Unable to load GRN details');
      }
    }
  };

  const openReview = (nextDecision: 'verified' | 'rejected') => {
    setDecision(nextDecision);
    setNotes('');
    setRejectionReason('');
    setReviewOpen(true);
  };

  const submitSupplierReturn = async () => {
    if (!selected || !returnQty.trim() || !returnReason.trim()) return;
    const qty = Number(returnQty);
    if (!Number.isFinite(qty) || qty <= 0) { setError('Enter a valid positive return quantity'); return; }
    setBusy(true);
    try {
      await api.createSupplierReturnForGrn(selected._id, { itemIndex: returnItemIndex, qty, reason: returnReason.trim(), resolutionType: returnResolution });
      setSupplierReturns(await api.getSupplierReturnsForGrn(selected._id));
      setReturnOpen(false); setReturnQty(''); setReturnReason('');
    } catch (err: any) { setError(err?.message || 'Unable to create supplier return request'); }
    finally { setBusy(false); }
  };

  const openSupplierReturnAction = (record: SupplierReturnRecord, action: SupplierReturnAction) => {
    setActiveSupplierReturn(record); setSupplierReturnAction(action);
    setSupplierReturnNotes(''); setSupplierReturnReason(''); setSupplierReturnReference(''); setReplacementBatchNo('');
  };

  const submitSupplierReturnAction = async () => {
    if (!activeSupplierReturn || !supplierReturnAction) return;
    if ((supplierReturnAction === 'approve' || supplierReturnAction === 'reject') && (!supplierReturnNotes.trim() || (supplierReturnAction === 'reject' && !supplierReturnReason.trim()))) return;
    if ((supplierReturnAction === 'dispatch' || supplierReturnAction === 'resolve') && !supplierReturnReference.trim()) return;
    if (supplierReturnAction === 'resolve' && activeSupplierReturn.resolutionType === 'replacement_requested' && !replacementBatchNo.trim()) return;
    setBusy(true);
    try {
      if (supplierReturnAction === 'approve' || supplierReturnAction === 'reject') {
        await api.reviewSupplierReturn(activeSupplierReturn._id, { decision: supplierReturnAction === 'approve' ? 'approved' : 'rejected', reviewNotes: supplierReturnNotes.trim(), ...(supplierReturnAction === 'reject' ? { rejectionReason: supplierReturnReason.trim() } : {}) });
      } else if (supplierReturnAction === 'dispatch') {
        await api.dispatchSupplierReturn(activeSupplierReturn._id, supplierReturnReference.trim());
      } else {
        await api.resolveSupplierReturn(activeSupplierReturn._id, { supplierReference: supplierReturnReference.trim(), ...(activeSupplierReturn.resolutionType === 'replacement_requested' ? { replacementBatchNo: replacementBatchNo.trim() } : {}), ...(activeSupplierReturn.resolutionType === 'debit_note_requested' ? { supplierDebitNoteDate: new Date().toISOString() } : {}) });
      }
      if (selected) setSupplierReturns(await api.getSupplierReturnsForGrn(selected._id));
      setSupplierReturnAction(null); setActiveSupplierReturn(null);
    } catch (err: any) { setError(err?.message || 'Unable to update supplier return'); }
    finally { setBusy(false); }
  };

  const submitReview = async () => {
    if (!selected || !notes.trim() || (decision === 'rejected' && !rejectionReason.trim())) return;
    setBusy(true);
    try {
      const updated = await api.verifyGoodsReceivedNote(selected._id, {
        decision,
        verificationNotes: notes.trim(),
        ...(decision === 'rejected' ? { rejectionReason: rejectionReason.trim() } : {}),
      });
      setSelected(updated);
      setReviewOpen(false);
      await load(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to submit GRN review');
    } finally {
      setBusy(false);
    }
  };

  const isOwnReceipt = Boolean(user?.id && selected?.receivedByUserId && String(user.id) === String(selected.receivedByUserId));
  const canActOnSelected = Boolean(selected?.status === 'pending_verification' && canVerify && !isOwnReceipt);

  if (!canView && permission.permissions !== null) {
    return <View style={styles.container}><PageHeader title="Goods Received Notes" subtitle="You do not have permission to view GRN records." /></View>;
  }

  return (
    <View style={styles.container}>
      <ListToolbar
        searchValue={search}
        onSearchChange={value => { setSearch(value); setPage(1); }}
        searchPlaceholder="Search GRN, PO or supplier"
        itemCount={total}
        renderFilters={() => (
          <View style={styles.filters}>
            {STATUS_OPTIONS.map(option => (
              <Pressable key={option.value} onPress={() => { setStatus(option.value); setPage(1); }} style={[styles.filterChip, status === option.value && styles.filterChipActive]}>
                <Text style={[styles.filterText, status === option.value && styles.filterTextActive]}>{option.label}</Text>
              </Pressable>
            ))}
          </View>
        )}
        containerStyle={styles.toolbar}
      />
      {listLoadError ? <WorkspaceError message={listLoadError} onRetry={() => load(true)} /> : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {loading ? <View style={styles.loading}><ActivityIndicator color={colors.primary} /></View> : (
        <InfiniteScrollList
          data={items}
          keyExtractor={item => item._id}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setPage(1); setRefreshing(true); }} />}
          onLoadMore={() => { if (!loading && !loadingMore && page < totalPages) setPage(value => value + 1); }}
            hasMore={page < totalPages}
          loadMoreThreshold={0.45}
          ListEmptyComponent={!listLoadError ? <EmptyState title="No GRNs found" message="No goods received notes match the selected filter." /> : null}
          isLoadingMore={loadingMore}
          loadingMessage="Loading more GRNs…"
          renderItem={({ item }) => (
          
            <Pressable key={item._id} onPress={() => openDetail(item)} style={styles.card}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.grnNo}>{item.grnNo || 'GRN'}</Text>
                  <Text style={styles.vendor}>{item.vendorName || 'Supplier not recorded'}</Text>
                </View>
                <StatusPill label={item.status.replaceAll('_', ' ')} tone={item.status === 'verified' ? 'success' : item.status === 'rejected' ? 'danger' : item.status === 'pending_verification' ? 'warning' : 'neutral'} />
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.meta}>PO: {item.poNo || '—'}</Text>
                <Text style={styles.meta}>{formatDate(item.receivedDate)}</Text>
              </View>
              <Text style={styles.meta}>Received by: {item.receivedByName || 'Not recorded'}</Text>
            </Pressable>
          )}
        />
      )}

      <Modal visible={Boolean(selected)} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { detailRequestSequence.current += 1; setSelected(null); }}>
        <View style={styles.modal}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}><Text style={styles.modalTitle}>{selected?.grnNo || 'GRN details'}</Text><Text style={styles.meta}>{selected?.vendorName || 'Supplier'}</Text></View>
            <Pressable onPress={() => { detailRequestSequence.current += 1; setSelected(null); }}><Ionicons name="close" size={26} color={colors.text.primary} /></Pressable>
          </View>
          {selected ? <ScrollView contentContainerStyle={styles.detailContent}>
            <View style={styles.detailCard}>
              <Text style={styles.sectionTitle}>Receipt and verification</Text>
              <Text style={styles.detailLine}>Status: {selected.status.replace('_', ' ')}</Text>
              <Text style={styles.detailLine}>Purchase order: {selected.poNo || selected.poId || '—'}</Text>
              <Text style={styles.detailLine}>Received: {formatDate(selected.receivedDate)}</Text>
              <Text style={styles.detailLine}>Received by: {selected.receivedByName || 'Not recorded'}</Text>
              <Text style={styles.detailLine}>Gate entry: {selected.gateEntryNo || 'Not recorded'}</Text>
              <Text style={styles.detailLine}>Vehicle: {selected.vehicleNo || 'Not recorded'}</Text>
              <Text style={styles.detailLine}>Driver / transporter: {[selected.driverName, selected.transporterName].filter(Boolean).join(' / ') || 'Not recorded'}</Text>
              <Text style={styles.detailLine}>Gate-in time: {selected.gateInAt ? new Date(selected.gateInAt).toLocaleString('en-IN') : 'Not recorded'}</Text>
              {selected.eWayBillNo ? <Text style={styles.detailLine}>e-Way Bill reference: {selected.eWayBillNo}</Text> : null}
              {selected.netWeight !== undefined && selected.netWeight !== null ? <Text style={styles.detailLine}>Weighment: Gross {selected.grossWeight} − Tare {selected.tareWeight} = Net {selected.netWeight} {selected.weightUnit || 'kg'} · Slip: {selected.weighmentSlipRef || 'Missing'}</Text> : <Text style={styles.detailLine}>Weighment: Not recorded</Text>}
              <Text style={styles.detailLine}>Verified by: {selected.verifiedByName || 'Not yet verified'}</Text>
              <Text style={styles.detailLine}>Verified at: {formatDate(selected.verifiedAt)}</Text>
              {selected.verificationNotes ? <Text style={styles.detailLine}>Reviewer notes: {selected.verificationNotes}</Text> : null}
              {selected.rejectionReason ? <Text style={styles.detailLine}>Rejection reason: {selected.rejectionReason}</Text> : null}
            </View>
            <Text style={styles.sectionTitle}>Received line items</Text>
            {(selected.items || []).map((line, index) => (
              <View key={String(index)} style={styles.lineCard}>
                <Text style={styles.lineName}>{line.name || 'Unnamed item'}</Text>
                <Text style={styles.detailLine}>Received: {line.qtyReceived ?? '—'} {line.unit || ''} · Accepted: {line.qtyAccepted ?? '—'} · Rejected: {line.qtyRejected ?? '—'}</Text>
                <Text style={styles.detailLine}>Supplier lot: {line.batchNo || '—'}</Text>
                {line.rawMaterialId ? <><Text style={styles.detailLine}>Supplier CoA reference / number: {line.supplierCoaRef || 'Missing'} / {line.supplierCoaNo || 'Missing'}</Text><Text style={styles.detailLine}>CoA date / laboratory: {formatDate(line.supplierCoaDate)} · {line.supplierCoaLabName || 'Not recorded'}</Text><Text style={styles.detailLine}>CoA batch / received batch: {line.supplierCoaBatchNo || 'Missing'} / {line.batchNo || 'Missing'}</Text><Text style={styles.detailLine}>Source document reference: {line.supplierCoaDocumentRef || 'Missing'}</Text><Text style={styles.detailLine}>Independent CoA review: {line.supplierCoaReviewStatus === 'reviewed' ? `Reviewed by ${line.supplierCoaReviewedByName || 'reviewer'} on ${formatDate(line.supplierCoaReviewedAt)}` : 'Pending'}</Text></> : null}
              </View>
            ))}
            {selected.status === 'verified' ? <View style={styles.detailCard}>
              <Text style={styles.sectionTitle}>Supplier rejection / return traceability</Text>
              {(selected.items || []).map((line, index) => Number(line.qtyRejected || 0) > 0 ? <View key={String(index)} style={styles.lineCard}>
                <Text style={styles.lineName}>{line.name || 'Rejected material'} · {line.batchNo || 'No batch'}</Text>
                <Text style={styles.detailLine}>Rejected quantity: {line.qtyRejected} {line.unit || ''}</Text>
                {canRequestSupplierReturn ? <Pressable onPress={() => { setReturnItemIndex(index); setReturnOpen(true); }} style={[styles.actionButton, styles.approveButton]}><Text style={styles.actionText}>Request supplier return / replacement</Text></Pressable> : null}
              </View> : null)}
              {supplierReturns.map(row => <View key={String(row._id)} style={styles.lineCard}>
                <Text style={styles.lineName}>{row.returnNo} · {row.itemName}</Text>
                <Text style={styles.detailLine}>Qty: {row.qty} {row.unit || ''} · {String(row.status || '').replace(/_/g, ' ')}</Text>
                <Text style={styles.detailLine}>Resolution: {String(row.resolutionType || '').replace(/_/g, ' ')} · Reason: {row.reason}</Text>
                {row.reviewNotes ? <Text style={styles.detailLine}>Review: {row.reviewNotes}</Text> : null}
                {row.rejectionReason ? <Text style={styles.detailLine}>Rejection: {row.rejectionReason}</Text> : null}
                {row.dispatchRef ? <Text style={styles.detailLine}>Dispatch: {row.dispatchRef}</Text> : null}
                {row.supplierReference ? <Text style={styles.detailLine}>Supplier reference: {row.supplierReference}</Text> : null}
                {row.replacementBatchNo ? <Text style={styles.detailLine}>Replacement batch: {row.replacementBatchNo}</Text> : null}
                {row.supplierDebitNoteRef ? <Text style={styles.detailLine}>Debit note reference: {row.supplierDebitNoteRef}</Text> : null}
                {row.status === 'pending_approval' && canReviewSupplierReturn && String(row.requestedByUserId || '') !== String(user?.id || '') ? <View style={styles.actionRow}>
                  <Pressable onPress={() => openSupplierReturnAction(row, 'approve')} style={[styles.actionButton, styles.approveButton]}><Text style={styles.actionText}>Approve</Text></Pressable>
                  <Pressable onPress={() => openSupplierReturnAction(row, 'reject')} style={[styles.actionButton, styles.rejectButton]}><Text style={styles.actionText}>Reject</Text></Pressable>
                </View> : null}
                {row.status === 'pending_approval' && canReviewSupplierReturn && String(row.requestedByUserId || '') === String(user?.id || '') ? <Text style={styles.warningText}>Requester cannot approve their own supplier return.</Text> : null}
                {row.status === 'approved' && canManageSupplierReturn ? <Pressable onPress={() => openSupplierReturnAction(row, 'dispatch')} style={[styles.actionButton, styles.approveButton]}><Text style={styles.actionText}>Record dispatch / handover</Text></Pressable> : null}
                {row.status === 'dispatched' && canManageSupplierReturn ? <Pressable onPress={() => openSupplierReturnAction(row, 'resolve')} style={[styles.actionButton, styles.approveButton]}><Text style={styles.actionText}>Record supplier resolution</Text></Pressable> : null}
              </View>)}
              {!supplierReturns.length ? <Text style={styles.meta}>No supplier return requests recorded.</Text> : null}
              <Text style={styles.disclaimer}>Rejected quantities were excluded from accepted inward stock at GRN creation. This workflow records supplier return evidence and does not deduct rejected stock a second time or post a financial debit-note adjustment.</Text>
            </View> : null}
            {selected.status === 'pending_verification' && isOwnReceipt ? <Text style={styles.warningText}>Maker-checker control: the person who recorded this receipt cannot verify it.</Text> : null}
            {selected.status === 'pending_verification' && canVerify && !isOwnReceipt ? <View style={styles.actionRow}>
              <Pressable onPress={() => openReview('verified')} style={[styles.actionButton, styles.approveButton]}><Text style={styles.actionText}>Verify receipt</Text></Pressable>
              <Pressable onPress={() => openReview('rejected')} style={[styles.actionButton, styles.rejectButton]}><Text style={styles.actionText}>Reject</Text></Pressable>
            </View> : null}
            {selected.status === 'pending_verification' && !canVerify ? <Text style={styles.meta}>Independent verification requires manufacturing:qcApprove permission.</Text> : null}
            <Text style={styles.disclaimer}>GRN verification confirms the receipt record and referenced supplier documents only. Incoming material remains under quarantine/testing until the separate QC disposition workflow is completed. A CoA reference is not itself a validated document attachment.</Text>
          </ScrollView> : null}
        </View>
      </Modal>

      <Modal visible={returnOpen} transparent animationType="fade" onRequestClose={() => setReturnOpen(false)}>
        <View style={styles.overlay}><View style={styles.reviewCard}>
          <Text style={styles.modalTitle}>Request supplier return</Text>
          <Text style={styles.meta}>{selected?.items?.[returnItemIndex]?.name || 'Rejected material'} · Rejected quantity: {selected?.items?.[returnItemIndex]?.qtyRejected || 0}</Text>
          <FormField label="Return quantity *">
            <TextInput value={returnQty} onChangeText={setReturnQty} keyboardType="decimal-pad" placeholder="Quantity" placeholderTextColor={colors.text.muted} style={styles.textArea} />
          </FormField>
          <FormField label="Reason *">
            <TextInput multiline value={returnReason} onChangeText={setReturnReason} placeholder="Describe rejection / supplier issue" placeholderTextColor={colors.text.muted} style={styles.textArea} />
          </FormField>
          <Text style={styles.fieldLabel}>Requested resolution</Text>
          {(['replacement_requested','return_to_supplier','debit_note_requested'] as const).map(value => <Pressable key={value} onPress={() => setReturnResolution(value)} style={styles.actionRow}>
            <Text style={styles.detailLine}>{returnResolution === value ? '●' : '○'} {value.replace(/_/g, ' ')}</Text>
          </Pressable>)}
          <View style={styles.actionRow}>
            <Pressable disabled={busy} onPress={() => setReturnOpen(false)} style={[styles.actionButton, styles.cancelButton]}><Text style={styles.cancelText}>Cancel</Text></Pressable>
            <Pressable disabled={busy || !returnQty.trim() || !returnReason.trim()} onPress={submitSupplierReturn} style={[styles.actionButton, styles.approveButton, (busy || !returnQty.trim() || !returnReason.trim()) && styles.disabled]}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.actionText}>Submit request</Text>}
            </Pressable>
          </View>
        </View></View>
      </Modal>

      <Modal visible={Boolean(supplierReturnAction)} transparent animationType="fade" onRequestClose={() => setSupplierReturnAction(null)}>
        <View style={styles.overlay}><View style={styles.reviewCard}>
          <Text style={styles.modalTitle}>{supplierReturnAction === 'approve' ? 'Approve supplier return' : supplierReturnAction === 'reject' ? 'Reject supplier return' : supplierReturnAction === 'dispatch' ? 'Record supplier handover' : 'Resolve supplier return'}</Text>
          <Text style={styles.meta}>{activeSupplierReturn?.returnNo} · {activeSupplierReturn?.itemName}</Text>
          {supplierReturnAction === 'approve' || supplierReturnAction === 'reject' ? <>
            <FormField label="Independent review notes *">
              <TextInput multiline value={supplierReturnNotes} onChangeText={setSupplierReturnNotes} placeholder="Record the review and decision basis" placeholderTextColor={colors.text.muted} style={styles.textArea} />
            </FormField>
            {supplierReturnAction === 'reject' ? <><FormField label="Rejection reason *"><TextInput multiline value={supplierReturnReason} onChangeText={setSupplierReturnReason} placeholder="Explain why this request is rejected" placeholderTextColor={colors.text.muted} style={styles.textArea} /></FormField></> : null}
          </> : <>
            <FormField label={supplierReturnAction === 'dispatch' ? 'Dispatch / handover reference *' : 'Supplier response reference *'}>
              <TextInput value={supplierReturnReference} onChangeText={setSupplierReturnReference} placeholder="Enter a traceable reference" placeholderTextColor={colors.text.muted} style={styles.textArea} />
            </FormField>
            {supplierReturnAction === 'resolve' && activeSupplierReturn?.resolutionType === 'replacement_requested' ? <><FormField label="Replacement batch number *"><TextInput value={replacementBatchNo} onChangeText={setReplacementBatchNo} placeholder="Supplier replacement batch" placeholderTextColor={colors.text.muted} style={styles.textArea} /></FormField></> : null}
            {supplierReturnAction === 'resolve' && activeSupplierReturn?.resolutionType === 'debit_note_requested' ? <Text style={styles.meta}>This records supplier debit-note evidence only. It does not create an accounting entry.</Text> : null}
          </>}
          <View style={styles.actionRow}>
            <Pressable disabled={busy} onPress={() => setSupplierReturnAction(null)} style={[styles.actionButton, styles.cancelButton]}><Text style={styles.cancelText}>Cancel</Text></Pressable>
            <Pressable disabled={busy || ((supplierReturnAction === 'approve' || supplierReturnAction === 'reject') ? !supplierReturnNotes.trim() || (supplierReturnAction === 'reject' && !supplierReturnReason.trim()) : !supplierReturnReference.trim() || (supplierReturnAction === 'resolve' && activeSupplierReturn?.resolutionType === 'replacement_requested' && !replacementBatchNo.trim()))} onPress={submitSupplierReturnAction} style={[styles.actionButton, styles.approveButton]}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.actionText}>Save workflow step</Text>}
            </Pressable>
          </View>
        </View></View>
      </Modal>

      <Modal visible={reviewOpen} transparent animationType="fade" onRequestClose={() => setReviewOpen(false)}>
        <View style={styles.overlay}>
          <View style={styles.reviewCard}>
            <Text style={styles.modalTitle}>{decision === 'verified' ? 'Verify GRN' : 'Reject GRN'}</Text>
            <Text style={styles.meta}>Enter a meaningful independent review note. The server enforces maker-checker separation and required CoA references.</Text>
            <FormField label="Verification notes *">
              <TextInput multiline value={notes} onChangeText={setNotes} placeholder="Record checks performed and findings" placeholderTextColor={colors.text.muted} style={styles.textArea} />
            </FormField>
            {decision === 'rejected' ? <>
              <FormField label="Rejection reason *">
                <TextInput multiline value={rejectionReason} onChangeText={setRejectionReason} placeholder="Explain why the receipt is rejected" placeholderTextColor={colors.text.muted} style={styles.textArea} />
              </FormField>
            </> : null}
            <View style={styles.actionRow}>
              <Pressable disabled={busy} onPress={() => setReviewOpen(false)} style={[styles.actionButton, styles.cancelButton]}><Text style={styles.cancelText}>Cancel</Text></Pressable>
              <Pressable disabled={busy || !notes.trim() || (decision === 'rejected' && !rejectionReason.trim())} onPress={submitReview} style={[styles.actionButton, decision === 'verified' ? styles.approveButton : styles.rejectButton, (busy || !notes.trim() || (decision === 'rejected' && !rejectionReason.trim())) && styles.disabled]}>
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.actionText}>{decision === 'verified' ? 'Confirm verification' : 'Confirm rejection'}</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.primary },
  toolbar: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm, gap: Spacing.sm },
  searchBox: { minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: colors.bg.card },
  searchInput: { flex: 1, color: colors.text.primary, ...Typography.bodySm, paddingVertical: Spacing.sm, outlineStyle: 'none' as any },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  filterChip: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.xl, paddingHorizontal: 12, paddingVertical: 7 },
  filterChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterText: { color: colors.text.secondary, ...Typography.caption, fontWeight: '600' },
  filterTextActive: { color: '#fff' },
  countText: { color: colors.text.muted, ...Typography.caption },
  listContent: { paddingHorizontal: Spacing.md, paddingBottom: 32, gap: 10 },
  card: { backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grnNo: { color: colors.text.primary, ...Typography.body, fontWeight: '600' },
  vendor: { color: colors.text.secondary, ...Typography.bodySm, marginTop: 3 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.sm },
  meta: { color: colors.text.muted, ...Typography.caption },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14 },
  pageButton: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: 12, paddingVertical: Spacing.sm },
  pageButtonText: { color: colors.text.primary, ...Typography.caption, fontWeight: '600' },
  disabled: { opacity: 0.45 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  errorText: { color: colors.danger, paddingHorizontal: Spacing.lg, ...Typography.bodySm },
  modal: { flex: 1, backgroundColor: colors.bg.primary },
  modalHeader: { flexDirection: 'row', alignItems: 'center', padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  modalTitle: { color: colors.text.primary, ...Typography.h2, fontWeight: '600' },
  detailContent: { padding: Spacing.lg, gap: 12 },
  detailCard: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.md, gap: 6, backgroundColor: colors.bg.card },
  sectionTitle: { color: colors.text.primary, ...Typography.body, fontWeight: '600', marginBottom: 2 },
  detailLine: { color: colors.text.secondary, ...Typography.bodySm },
  lineCard: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.md, gap: 5 },
  lineName: { color: colors.text.primary, ...Typography.bodySm, fontWeight: '600' },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: Spacing.sm, flexWrap: 'wrap' },
  actionButton: { minHeight: 42, paddingHorizontal: 14, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', flex: 1 },
  approveButton: { backgroundColor: colors.success },
  rejectButton: { backgroundColor: colors.danger },
  cancelButton: { borderWidth: 1, borderColor: colors.border },
  actionText: { color: '#fff', ...Typography.bodySm, fontWeight: '600' },
  cancelText: { color: colors.text.primary, ...Typography.bodySm, fontWeight: '600' },
  warningText: { color: colors.warning, ...Typography.bodySm, fontWeight: '600' },
  disclaimer: { color: colors.text.muted, ...Typography.caption, lineHeight: 18, marginTop: 10 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: Spacing.lg },
  reviewCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.lg, gap: 10 },
  fieldLabel: { color: colors.text.primary, ...Typography.bodySm, fontWeight: '600' },
  textArea: { minHeight: 76, maxHeight: 140, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, padding: 10, color: colors.text.primary, ...Typography.bodySm, textAlignVertical: 'top' },
});
