import { formatDate, formatMoneyAuto } from '../../utils/format';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { AppModal } from '../../components/AppModal';
import { PendingWritesBanner } from '../../components/PendingWritesBanner';
import { TableSkeleton } from '../../components/TableSkeleton';
import { ListToolbar } from '../../components/ListToolbar';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { Radius, Spacing, Typography, withAlpha } from '../../constants/theme';
import { api, createMutationKey } from '../../utils/api';
import { submitOrQueue } from '../../utils/offlineQueue';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { useStyles, useTheme } from '../../utils/themeContext';
import { FormField } from '../../components/FormField';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { useToast } from '../../utils/ToastContext';
import { useLocalSearchParams } from 'expo-router';
import { Money } from '../../components/Money';

type ReturnCondition = 'saleable' | 'damaged' | 'expired' | 'other';
type ModalMode = 'create' | 'qc' | 'reverse' | null;

export default function SalesReturnsPage() {
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ returnId?: string }>();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [returns, setReturns] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [challans, setChallans] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<ModalMode>(null);
  const [selectedChallan, setSelectedChallan] = useState<any>(null);
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [qty, setQty] = useState('1');
  const [condition, setCondition] = useState<ReturnCondition>('saleable');
  const [reason, setReason] = useState('');
  const [reviewReturn, setReviewReturn] = useState<any>(null);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [disposition, setDisposition] = useState<'approved' | 'rejected'>('approved');
  const [reviewNotes, setReviewNotes] = useState('');
  const loadRequestSequence = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadRequestSequence.current;
    try {
      if (page === 1) setLoading(true); else setLoadingMore(true);
      setError('');
      const [result, challanRows] = await Promise.all([params.returnId ? api.requestJson(`/sales-returns?returnId=${encodeURIComponent(params.returnId)}&page=${page}&limit=25`) : api.getSalesReturns('all', page, 25), api.getChallans()]);
      if (requestId !== loadRequestSequence.current) return;
      // Accept both the paginated shape and a plain array (older API deployments).
      const rows = Array.isArray(result) ? result : (result?.items || []);
      setReturns(previous => page === 1 ? rows : [...previous, ...rows.filter((row: any) => !previous.some(existing => existing._id === row._id))]);
      setTotalPages(Math.max(1, result?.totalPages || 1));
      setChallans((Array.isArray(challanRows) ? challanRows : []).filter((c: any) =>
        c.challanType === 'sale' && c.status === 'finalized' && c.inventoryPostingStatus === 'posted'
      ));
    } catch (e: any) {
      if (requestId === loadRequestSequence.current) setError(e?.message || 'Unable to load sales returns');
    } finally {
      if (requestId === loadRequestSequence.current) { setLoading(false); setLoadingMore(false); }
    }
  }, [page, params.returnId]);

  useEffect(() => { load(); }, [load]);

  const handleLoadMore = useInfiniteScrollTrigger(
    () => setPage(value => value + 1),
    loading || loadingMore,
    page < totalPages,
  );

  const startCreate = () => {
    setSelectedChallan(null);
    setSelectedItem(null);
    setQty('1');
    setCondition('saleable');
    setReason('');
    setModal('create');
  };

  const createDraft = async () => {
    if (!selectedChallan || !selectedItem || !(Number(qty) > 0) || !reason.trim()) {
      showToast(`Missing return details: Select a posted Challan and item, then enter a positive quantity and reason.`, 'warning');
      return;
    }
    const body = {
      challanId: selectedChallan._id,
      warehouseId: selectedChallan.warehouseId,
      resolution: 'credit_note',
      items: [{
        productId: selectedItem.productId,
        name: selectedItem.name,
        batchNo: selectedItem.batchNo || '',
        qty: Number(qty),
        packing: selectedItem.packing || 1,
        vendorId: selectedItem.vendorId || '',
        condition,
        reason: reason.trim()
      }]
    };
    try {
      setSaving(true);
      const outcome = await submitOrQueue(
        {
          label: `Sales return · ${selectedItem.name}`,
          path: '/sales-returns',
          method: 'POST',
          body,
          idempotencyKey: createMutationKey('sales-return'),
        },
        () => api.createSalesReturn(body),
      );
      setModal(null);
      if (outcome.queued) {
        showToast('No signal — the return draft is queued on this device.', 'warning');
        return;
      }
      await load();
    } catch (e: any) { showToast(`Could not create return: ${e?.message || 'Please retry'}`, 'error'); }
    finally { setSaving(false); }
  };

  const postDraft = async (row: any) => {
    try {
      setSaving(true);
      await api.postSalesReturn(row._id);
      await load();
    } catch (e: any) { showToast(`Could not post return: ${e?.message || 'Please retry'}`, 'error'); }
    finally { setSaving(false); }
  };

  const openQc = (row: any, index: number) => {
    setReviewReturn(row);
    setReviewIndex(index);
    setDisposition('approved');
    setReviewNotes('');
    setModal('qc');
  };

  const saveQc = async () => {
    if (reviewNotes.trim().length < 10) {
      showToast(`QA notes required: Enter at least 10 characters describing the independent inspection.`, 'warning');
      return;
    }
    try {
      setSaving(true);
      await api.dispositionSalesReturnItem(reviewReturn._id, reviewIndex, { disposition, notes: reviewNotes.trim() });
      setModal(null);
      await load();
    } catch (e: any) { showToast(`Could not record QA disposition: ${e?.message || 'Please retry'}`, 'error'); }
    finally { setSaving(false); }
  };

  const saveReversal = async () => {
    if (reason.trim().length < 10) {
      showToast(`Reason required: Enter a substantive reversal reason of at least 10 characters.`, 'warning');
      return;
    }
    try {
      setSaving(true);
      await api.reverseSalesReturn(reviewReturn._id, reason.trim());
      setModal(null);
      await load();
    } catch (e: any) { showToast(`Could not reverse return: ${e?.message || 'Please retry'}`, 'error'); }
    finally { setSaving(false); }
  };

  const postedChallans = useMemo(() => challans.slice(0, 100), [challans]);

  const visibleReturns = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return returns;
    return returns.filter(row =>
      [row.returnNo, row.customerName, row.challanNo]
        .some(value => String(value || '').toLowerCase().includes(term)),
    );
  }, [returns, search]);

  return (
    <View style={styles.screen}>

      <PendingWritesBanner />
      <ListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by return, customer or challan"
        itemCount={visibleReturns.length}
        totalCount={returns.length}
        primaryAction={{ label: 'New return', icon: 'add', onPress: startCreate }}
        renderActions={() => (
          <WorkspaceButton
            label="Refresh"
            icon="refresh"
            variant="secondary"
            onPress={() => { if (page === 1) load(); else setPage(1); }}
          />
        )}
      />
      <FlatList
        style={styles.flexFill}
        contentContainerStyle={styles.content}
        data={visibleReturns}
        keyExtractor={(item) => item._id}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => { if (page === 1) load(); else setPage(1); }} tintColor={colors.primary} />}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : null}
        renderItem={({ item: row }) => (
          <View style={[styles.card, String(params.returnId || '') === String(row._id) ? { borderColor: colors.primary, borderWidth: 2, backgroundColor: withAlpha(colors.primary, 0.031) } : null]}>
            <View style={styles.row}>
              <View style={styles.flexFill}>
                <Text style={styles.cardTitle}>{row.returnNo}</Text>
                <Text style={styles.muted}>Challan {row.challanNo || '—'} · {row.customerName || 'Customer'}</Text>
              </View>
              <Text style={[styles.status, row.status === 'posted' ? styles.statusPosted : null]}>{String(row.status || '').toUpperCase()}</Text>
            </View>
            <Money value={Number(row.totalAmount || 0)} decimals={{ min: 0, max: 2 }} style={styles.amount} />
            {(row.items || []).map((item: any, index: number) => (
              <View key={index} style={styles.itemRow}>
                <View style={styles.flexFill}>
                  <Text style={styles.itemTitle}>{item.name} · {item.batchNo || 'Batch not recorded'}</Text>
                  <Text style={styles.muted}>Qty {item.qty} · {item.condition} · QC {item.qcDisposition || 'pending'}</Text>
                </View>
                {row.status === 'posted' && (!item.qcDisposition || item.qcDisposition === 'pending') ? (
                  <TouchableOpacity style={styles.smallButton} onPress={() => openQc(row, index)}>
                    <Text style={styles.smallButtonText}>QA review</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ))}
            {row.status === 'draft' ? (
              <TouchableOpacity style={styles.actionButton} disabled={saving} onPress={() => postDraft(row)}>
                <Text style={styles.actionText}>Post return and place stock on QC hold</Text>
              </TouchableOpacity>
            ) : null}
            {row.status === 'posted' ? (
              <TouchableOpacity style={styles.dangerButton} disabled={saving} onPress={() => { setReviewReturn(row); setReason(''); setModal('reverse'); }}>
                <Text style={styles.dangerText}>Reverse posted return</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
        ListFooterComponent={loadingMore ? (
          <View style={styles.padCompactCenter}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.muted}>Loading more returns…</Text>
          </View>
        ) : null}
        ListEmptyComponent={loading ? (
          <View style={styles.skeletonPad}>
            <TableSkeleton rows={5} columns={4} />
          </View>
        ) : (
          <Text style={styles.empty}>{returns.length === 0 ? 'No sales returns recorded yet.' : 'No returns match this search.'}</Text>
        )}
      />

      <AppModal
        visible={modal !== null}
        onClose={() => setModal(null)}
        title={modal === 'create' ? 'Create sales return' : modal === 'qc' ? 'Returned-stock QA review' : 'Reverse sales return'}
        size="md"
        scrollable
        footer={[
          { label: 'Cancel', onPress: () => setModal(null), variant: 'secondary' },
          {
            label: modal === 'create' ? 'Save draft' : modal === 'qc' ? 'Record QA disposition' : 'Reverse return',
            onPress: modal === 'create' ? createDraft : modal === 'qc' ? saveQc : saveReversal,
            primary: true,
            loading: saving,
            disabled: saving,
            variant: modal === 'reverse' ? 'danger' : 'primary',
          },
        ]}
      >
        <View style={styles.padLg}>
          {modal === 'create' ? (
            <>
              {!selectedChallan ? (
                <>
                  <Text style={styles.fieldLabel}>Select original posted Sale Challan</Text>
                  {postedChallans.map(c => (
                    <TouchableOpacity key={c._id} style={styles.choice} onPress={() => setSelectedChallan(c)}>
                      <Text style={styles.choiceTitle}>{c.challanNo || c._id}</Text>
                      <Text style={styles.muted}>{c.customerName || c.partyName || 'Customer'} · {formatDate(c.date || c.createdAt)}</Text>
                    </TouchableOpacity>
                  ))}
                  {postedChallans.length === 0 ? <Text style={styles.empty}>No posted sale Challans available.</Text> : null}
                </>
              ) : (
                <>
                  <TouchableOpacity onPress={() => { setSelectedChallan(null); setSelectedItem(null); }}>
                    <Text style={styles.linkText}>← Choose a different Challan ({selectedChallan.challanNo || selectedChallan._id})</Text>
                  </TouchableOpacity>
                  <Text style={styles.fieldLabel}>Select returned item and batch</Text>
                  {(selectedChallan.items || []).map((item: any, index: number) => (
                    <TouchableOpacity key={index} style={[styles.choice, selectedItem === item ? styles.choiceSelected : null]} onPress={() => setSelectedItem(item)}>
                      <Text style={styles.choiceTitle}>{item.name} · {item.batchNo || 'No batch recorded'}</Text>
                      <Text style={styles.muted}>Dispatched qty {item.qty} · rate {formatMoneyAuto(item.rate || 0)}</Text>
                    </TouchableOpacity>
                  ))}
                  {selectedItem ? (
                    <>
                      <FormField label="Return quantity">
                        <TextInput value={qty} onChangeText={setQty} keyboardType="decimal-pad" placeholder="Quantity" />
                      </FormField>
                      <Text style={styles.fieldLabel}>Reported condition</Text>
                      <View style={styles.wrap}>
                        {(['saleable','damaged','expired','other'] as ReturnCondition[]).map(value => (
                          <TouchableOpacity key={value} style={[styles.chip, condition === value ? styles.chipSelected : null]} onPress={() => setCondition(value)}>
                            <Text style={[styles.chipText, condition === value ? styles.chipTextSelected : null]}>{value}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <FormField label="Return reason">
                        <TextInput value={reason} onChangeText={setReason} placeholder="Reason for return" multiline />
                      </FormField>
                    </>
                  ) : null}
                </>
              )}
            </>
          ) : null}
          {modal === 'qc' ? (
            <>
              <Text style={styles.muted}>Return {reviewReturn?.returnNo} · line {reviewIndex + 1}. The return poster cannot approve this stock.</Text>
              <Text style={styles.fieldLabel}>Independent QA disposition</Text>
              <View style={styles.wrap}>
                {(['approved','rejected'] as const).map(value => (
                  <TouchableOpacity key={value} style={[styles.chip, disposition === value ? styles.chipSelected : null]} onPress={() => setDisposition(value)}>
                    <Text style={[styles.chipText, disposition === value ? styles.chipTextSelected : null]}>{value}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <FormField label="Inspection notes / evidence">
                <TextInput value={reviewNotes} onChangeText={setReviewNotes} placeholder="Describe identity, condition and inspection evidence" multiline />
              </FormField>
            </>
          ) : null}
          {modal === 'reverse' ? (
            <>
              <Text style={styles.muted}>Return {reviewReturn?.returnNo}. Reversal is blocked if the returned stock has already been consumed.</Text>
              <FormField label="Substantive reversal reason">
                <TextInput value={reason} onChangeText={setReason} placeholder="Explain why this posted return must be reversed" multiline />
              </FormField>
            </>
          ) : null}
        </View>
      </AppModal>
    </View>
  );
}

const createStyles = (colors: any) => StyleSheet.create({
  skeletonPad: { paddingVertical: Spacing.lg },
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxxl, gap: Spacing.lg },
  card: { backgroundColor: colors.bg.secondary, borderColor: colors.border, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  cardTitle: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  muted: { ...Typography.caption, color: colors.text.secondary },
  amount: { ...Typography.h3, color: colors.text.primary, fontWeight: '600' },
  status: { ...Typography.caption, color: colors.text.secondary },
  statusPosted: { color: colors.success || colors.primary },
  itemRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm },
  itemTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  primaryButtonText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
  secondaryButton: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderRadius: Radius.md, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  secondaryButtonText: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  smallButton: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.primaryLight, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm },
  smallButtonText: { ...Typography.caption, color: colors.primary, fontWeight: '600' },
  actionButton: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.primaryLight, borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center' },
  actionText: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },
  dangerButton: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.danger, borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center' },
  dangerText: { ...Typography.bodySm, color: colors.danger, fontWeight: '600' },
  empty: { ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center', padding: Spacing.xl },
  error: { ...Typography.bodySm, color: colors.danger },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: Spacing.lg },
  modalCard: { maxHeight: '90%', backgroundColor: colors.bg.secondary, borderRadius: Radius.lg, padding: Spacing.xxl, gap: Spacing.md },
  modalTitle: { ...Typography.h3, color: colors.text.primary, fontWeight: '600' },
  fieldLabel: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600', marginTop: Spacing.md, marginBottom: Spacing.sm },
  choice: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm },
  choiceSelected: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  choiceTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  linkText: { ...Typography.bodySm, color: colors.primary, marginBottom: Spacing.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  chipSelected: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  chipText: { ...Typography.caption, color: colors.text.secondary, textTransform: 'capitalize' },
  chipTextSelected: { color: colors.primary, fontWeight: '600' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, paddingTop: Spacing.sm },
  flexFill: { flex: 1 },
  padCompactCenter: { padding: Spacing.md, alignItems: 'center' },
  padLg: { padding: Spacing.xxl }
});
