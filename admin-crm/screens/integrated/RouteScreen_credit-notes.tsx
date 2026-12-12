import { useToast } from '../../utils/ToastContext';
import { formatDate, formatMoney, formatNumber, formatMoneyAuto } from '../../utils/format';
import { TableSkeleton } from '../../components/TableSkeleton';
import { StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, StyleSheet, RefreshControl, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography, Shadows, withAlpha } from '../../constants/theme';
import { api, CreditNote } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { FIRM_DETAILS } from '../../constants/firm';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { ListToolbar } from '../../components/ListToolbar';
import { useConfirm } from '../../utils/ConfirmContext';
import { usePermission } from '../../utils/permissions';
import { InfiniteScrollList } from '../../components/InfiniteScrollList';
import { useLocalSearchParams } from 'expo-router';
import { InlineAlert } from '../../components/InlineAlert'
import { CreateCreditNoteModal } from '../../features/finance/creditNotes/CreateCreditNoteModal';
import { escapePrintHtml, getSafePrintImageUrl, withPrintContentSecurityPolicy } from '../../utils/printHtmlSecurity';

// ── Print CGST Rule 53 Compliant Credit / Debit Note ──────────────────────────
const printCreditNote = (note: CreditNote, notify?: (message: string) => void) => {
  if (Platform.OS !== 'web') {
    notify?.('Print is available on web only.');
    return;
  }

  const isCredit = note.type === 'credit_note';
  const docTitle = isCredit ? 'CREDIT NOTE' : 'DEBIT NOTE';
  const dateStr = formatDate((note.date || Date.now()), 'numeric');
  const baseAmt = note.baseAmount || note.totalAmount || 0;
  const cgst = note.cgst || 0;
  const sgst = note.sgst || 0;
  const igst = note.igst || 0;
  const totalTax = cgst + sgst + igst;
  const grandTotal = note.totalAmount || (baseAmt + totalTax);

  // All record- and firm-supplied text is escaped before it enters this HTML document.
  const firmName = escapePrintHtml(FIRM_DETAILS.name);
  const firmAddress = escapePrintHtml(FIRM_DETAILS.address);
  const firmGstin = escapePrintHtml(FIRM_DETAILS.gstin);
  const firmPhone = escapePrintHtml(FIRM_DETAILS.phone);
  const noteNo = escapePrintHtml(note.noteNo);
  const invoiceNo = escapePrintHtml(note.invoiceNo || 'N/A');
  const reason = escapePrintHtml(note.reason || '');
  const reasonForIssue = escapePrintHtml(note.reason || 'Sales Adjustment');
  const partyName = escapePrintHtml(note.partyName);
  const partyType = escapePrintHtml(note.partyType);
  const status = escapePrintHtml(note.status.toUpperCase());
  const signatureUrl = getSafePrintImageUrl(FIRM_DETAILS.signatureBase64 || FIRM_DETAILS.signatureUrl);
  const qrPayload = encodeURIComponent(`GST ${docTitle} Verification | Seller: ${FIRM_DETAILS.name} | GSTIN: ${FIRM_DETAILS.gstin || ''} | Doc: ${note.noteNo} | InvRef: ${note.invoiceNo || 'N/A'} | Date: ${dateStr} | Amt: ₹${formatMoney(grandTotal)} | CGST Rule 53 Compliant`);
  const qrImageUrl = escapePrintHtml(`https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${qrPayload}`);

  const signatureBlock = signatureUrl ? `
    <img src="${escapePrintHtml(signatureUrl)}" style="max-height: 38px; width: auto; object-fit: contain; margin-bottom: 2px;" />
    <div style="font-weight:bold; font-size: 10px; color: #15803d; margin-bottom: 2px;">
       DIGITALLY SIGNED ${docTitle}
    </div>
    <div style="border: 1px dashed #16a34a; background-color: #f0fdf4; border-radius: 4px; padding: 5px; font-size: 8px; text-align: left; line-height: 1.3; display: flex; align-items: center; gap: 8px;">
      <img src="${qrImageUrl}" style="width: 48px; height: 48px; border: 1px solid #16a34a; padding: 2px; background: #fff; border-radius: 3px; flex-shrink: 0;" />
      <div style="flex: 1;">
        <strong>Signed By:</strong> ${firmName}<br/>
        <strong>GSTIN:</strong> ${firmGstin}<br/>
        <span style="color: #15803d; font-weight: bold;"> Certified under CGST Rule 53 &amp; Sec 5 IT Act.</span>
      </div>
    </div>
  ` : `
    For ${firmName}<br/><br/>Authorised Signatory
  `;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>${docTitle} ${noteNo}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; color: #000; background: #fff; }
    .page { width: 210mm; padding: 10mm; margin: 0 auto; }
    table { border-collapse: collapse; width: 100%; }
    @media print { @page { size: A4 portrait; margin: 0; } .page { page-break-after: always; padding: 10mm; } }
  </style>
</head>
<body>
  <div class="page">
    <div style="text-align:center; border:2px solid #000; padding:8px; margin-bottom:10px;">
      <div style="font-weight:bold; font-size:18px;">${firmName}</div>
      <div style="font-size:10px;">${firmAddress}</div>
      <div style="font-size:10px;">GSTIN: ${firmGstin} | Phone: ${firmPhone}</div>
      <div style="font-size:14px; font-weight:bold; margin-top:6px; letter-spacing:1px; color: ${isCredit ? '#15803d' : '#b91c1c'};">
        ${docTitle} — GST RULE 53 COMPLIANT
      </div>
      <div style="font-size:9px; color:#555;">(Issued under Section 34 of CGST Act, 2017)</div>
    </div>

    <table style="margin-bottom:10px; font-size:11px; border:1px solid #000;">
      <tr>
        <td style="width:50%; padding:6px; border-right:1px solid #000; vertical-align:top;">
          <strong>Note Number:</strong> ${noteNo}<br/>
          <strong>Date of Issue:</strong> ${dateStr}<br/>
          <strong>Linked Original Invoice:</strong> ${invoiceNo}<br/>
          <strong>Reason for Issue:</strong> ${reasonForIssue}
        </td>
        <td style="width:50%; padding:6px; vertical-align:top;">
          <strong>Billed To Party:</strong> ${partyName}<br/>
          <strong>Party Type:</strong> ${partyType}<br/>
          <strong>Status:</strong> ${status}
        </td>
      </tr>
    </table>

    <table style="font-size:11px; margin-bottom:12px; border:1px solid #000;">
      <thead>
        <tr style="background:#f3f4f6; border-bottom:1px solid #000;">
          <th style="padding:6px; border-right:1px solid #000; text-align:left;">Description / Particulars</th>
          <th style="padding:6px; border-right:1px solid #000; width:20%; text-align:right;">Taxable Base (₹)</th>
          <th style="padding:6px; border-right:1px solid #000; width:15%; text-align:right;">GST Rate</th>
          <th style="padding:6px; width:25%; text-align:right;">Adjustment Value (₹)</th>
        </tr>
      </thead>
      <tbody>
        <tr style="border-bottom:1px solid #000;">
          <td style="padding:8px; border-right:1px solid #000;">
            Adjustment towards ${isCredit ? 'Credit (Discount / Return)' : 'Debit (Price Increase)'} for Invoice ${escapePrintHtml(note.invoiceNo || 'Ref')}<br/>
            <span style="font-size:9px; color:#666;">${reason}</span>
          </td>
          <td style="padding:8px; border-right:1px solid #000; text-align:right;">${formatMoney(baseAmt)}</td>
          <td style="padding:8px; border-right:1px solid #000; text-align:right;">${Number(note.gstRate || 0)}%</td>
          <td style="padding:8px; text-align:right; font-weight:bold;">${formatMoney(grandTotal)}</td>
        </tr>
      </tbody>
      <tfoot>
        ${cgst > 0 ? `<tr><td colspan="3" style="text-align:right; padding:4px; border-right:1px solid #000;">CGST</td><td style="text-align:right; padding:4px;">${formatMoney(cgst)}</td></tr>` : ''}
        ${sgst > 0 ? `<tr><td colspan="3" style="text-align:right; padding:4px; border-right:1px solid #000;">SGST</td><td style="text-align:right; padding:4px;">${formatMoney(sgst)}</td></tr>` : ''}
        ${igst > 0 ? `<tr><td colspan="3" style="text-align:right; padding:4px; border-right:1px solid #000;">IGST</td><td style="text-align:right; padding:4px;">${formatMoney(igst)}</td></tr>` : ''}
        <tr style="border-top:1px solid #000; font-weight:bold; background:#f9fafb;">
          <td colspan="3" style="text-align:right; padding:6px; border-right:1px solid #000;">Net Total Adjustment</td>
          <td style="text-align:right; padding:6px; font-size:14px; color: ${isCredit ? '#15803d' : '#b91c1c'};">₹${formatMoney(grandTotal)}</td>
        </tr>
      </tfoot>
    </table>

    <div style="margin-top:30px; display:flex; justify-content:space-between; align-items:center; font-size:10px;">
      <div style="width:50%;">
        <strong>Declaration:</strong><br/>
        This document is issued under Section 34 of the CGST Act, 2017 &amp; CGST Rule 53.
      </div>
      <div style="text-align:right;">
        ${signatureBlock}
      </div>
    </div>
  </div>
  <script>window.print();</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=800,height=900');
  if (win) { win.document.write(withPrintContentSecurityPolicy(html)); win.document.close(); }
};

export default function CreditNotesPage() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const { confirm } = useConfirm();
  const perm = usePermission();
  const params = useLocalSearchParams<{ noteId?: string }>();

  const [notes, setNotes] = useState<CreditNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const fetchRequestRef = useRef(0);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [filterType, setFilterType] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [focusedNoteId, setFocusedNoteId] = useState('');
  const focusedNoteRef = useRef<CreditNote | null>(null);

  const fetchNotes = useCallback(async (requestedPage = 1) => {
    const requestId = ++fetchRequestRef.current;
    if (requestedPage === 1) setLoading(true);
    else setLoadingMore(true);
    try {
      const response = await api.getCreditNotes(debouncedSearch, filterType, { page: requestedPage, limit: 30 });
      if (requestId !== fetchRequestRef.current) return;
      const result = Array.isArray(response)
        ? { items: response, total: response.length, totalPages: 1 }
        : response;
      setNotes(current => {
        const rows = requestedPage === 1 ? result.items : [
          ...current,
          ...result.items.filter(item => !current.some(existing => existing._id === item._id)),
        ];
        const focused = focusedNoteRef.current;
        return focused && !rows.some(item => String(item._id) === String(focused._id)) ? [focused, ...rows] : rows;
      });
      setPage(requestedPage);
      setHasMore(requestedPage < result.totalPages);
      setLoadError('');
    } catch (err: any) {
      if (requestId === fetchRequestRef.current) {
        setLoadError(err.message || 'Unable to load credit/debit notes. Please retry.');
        console.error('Error fetching credit notes:', err);
      }
    } finally {
      if (requestId === fetchRequestRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [debouncedSearch, filterType]);

  useEffect(() => {
    const noteId = typeof params.noteId === 'string' ? params.noteId : '';
    if (!noteId) return;
    let active = true;
    api.requestJson(`/credit-notes/${encodeURIComponent(noteId)}`)
      .then((note: CreditNote) => {
        if (!active) return;
        focusedNoteRef.current = note;
        setFocusedNoteId(String(note._id));
        setNotes(current => current.some(item => String(item._id) === String(note._id)) ? current : [note, ...current]);
        setSearch('');
        setFilterType('all');
      })
      .catch((error: any) => {
        if (active) setLoadError(error?.message || 'Unable to open the selected credit/debit note.');
      });
    return () => { active = false; };
  }, [params.noteId]);

  const loadMoreNotes = useCallback(() => {
    if (!loadingMore && hasMore && !loading) fetchNotes(page + 1);
  }, [fetchNotes, hasMore, loading, loadingMore, page]);

  useEffect(() => {
    fetchNotes();
    return () => { fetchRequestRef.current += 1; };
  }, [fetchNotes]);

  const handleFinalize = (id: string) => {
    confirm({
      title: 'Finalize Note',
      description: 'Finalize this note? This will update the party balance.',
      destructive: false,
      iconName: 'checkmark-circle',
      onConfirm: async () => {
        try {
          await api.finalizeCreditNote(id);
          fetchNotes();
        } catch (err: any) {
          showToast(err.message || 'Failed to finalize note', 'error');
        }
      }
    });
  };

  const handleCancel = (id: string) => {
    confirm({
      title: 'Cancel Note',
      description: 'Cancel this note? Party balance adjustment will be reverted.',
      destructive: true,
      iconName: 'close-circle',
      onConfirm: async () => {
        try {
          await api.cancelCreditNote(id);
          fetchNotes();
        } catch (err: any) {
          showToast(err.message || 'Failed to cancel note', 'error');
        }
      }
    });
  };

  const totalCreditAmt = notes.filter(n => n.type === 'credit_note').reduce((s, n) => s + (n.totalAmount || 0), 0);
  const totalDebitAmt = notes.filter(n => n.type === 'debit_note').reduce((s, n) => s + (n.totalAmount || 0), 0);

  return (
    <View style={styles.screen}>
      <View style={styles.innerContainer}>
        {/* Standardized Search Bar */}
        <View style={styles.filterBar}>
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            itemCount={notes.length}
            searchPlaceholder="Search by Note #, Party, Invoice..."
            primaryAction={perm.can('invoice:create') ? {
              label: 'New Note',
              icon: 'add',
              onPress: () => setShowModal(true)
            } : undefined}
            renderFilters={() => (
              <View style={styles.dateField}>
                <ResponsiveSelect
                  value={filterType}
                  onChange={(val) => setFilterType(val)}
                  options={[
                    { label: 'All Notes', value: 'all' },
                    { label: 'Credit Notes', value: 'credit_note' },
                    { label: 'Debit Notes', value: 'debit_note' }
                  ]}
                  style={styles.dateInput}
                />
              </View>
            )}
          />
        </View>

        {/* Summary Stats */}
        <View style={styles.summaryRow}>
          <View style={[styles.statCard, { backgroundColor: withAlpha(colors.success, 0.063), borderColor: withAlpha(colors.success, 0.188) }]}>
            <Text style={[styles.statLabel, { color: colors.success }]}>Loaded credit notes</Text>
            <Text style={[styles.statValue, { color: colors.success }]}>{formatMoneyAuto(totalCreditAmt)}</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: withAlpha(colors.danger, 0.063), borderColor: withAlpha(colors.danger, 0.188) }]}>
            <Text style={[styles.statLabel, { color: colors.danger }]}>Loaded debit notes</Text>
            <Text style={[styles.statValue, { color: colors.danger }]}>{formatMoneyAuto(totalDebitAmt)}</Text>
          </View>
        </View>

        {loadError ? (
          <InlineAlert message={loadError} onRetry={() => fetchNotes(1)} style={styles.pageInset} />
        ) : null}

        {/* Notes List */}
        <InfiniteScrollList
          data={notes}
          keyExtractor={(note) => note._id}
          renderItem={({ item: note }) => {
            const isCredit = note.type === 'credit_note';
            return (
              <View style={[styles.card, { borderLeftColor: isCredit ? colors.success : colors.danger, ...(String(note._id) === focusedNoteId ? { borderWidth: 2, borderColor: colors.primary } : {}) }]}>
                <View style={styles.cardHeader}>
                  <View style={styles.inlineRow}>
                    <Text style={styles.cardTitle}>{note.noteNo}</Text>
                    <StatusPill label={isCredit ? 'CREDIT NOTE' : 'DEBIT NOTE'} tone={isCredit ? 'success' : 'danger'} />
                  </View>
                  <StatusPill label={note.status.toUpperCase()} status={note.status} />
                </View>
                <Text style={styles.cardSub}>
                  Party: <Text style={styles.strongPrimary}>{note.partyName}</Text> ({note.partyType})
                </Text>
                {!!note.invoiceNo && <Text style={styles.metaText}>Linked Invoice: {note.invoiceNo}</Text>}
                <Text style={[styles.cardAmount, { color: isCredit ? colors.success : colors.danger }]}>
                  {isCredit ? '- ' : '+ '}₹{formatNumber((note.totalAmount || 0), { minDecimals: 2 })}
                </Text>
                {note.reason ? <Text style={styles.cardReason}>Reason: {note.reason}</Text> : null}
                <View style={styles.cardActions}>
                  <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.primary }]} onPress={() => printCreditNote(note, message => showToast(message, 'info'))}>
                    <Ionicons name="print-outline" size={14} color={colors.onPrimary} />
                    <Text style={styles.actionBtnText}>Print Document</Text>
                  </TouchableOpacity>
                  {note.status === 'draft' && (
                    <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.success }]} onPress={() => handleFinalize(note._id)}>
                      <Ionicons name="checkmark-done" size={14} color={colors.onPrimary} />
                      <Text style={styles.actionBtnText}>Finalize & Post Balance</Text>
                    </TouchableOpacity>
                  )}
                  {note.status === 'finalized' && (
                    <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.danger }]} onPress={() => handleCancel(note._id)}>
                      <Ionicons name="close-circle-outline" size={14} color={colors.onPrimary} />
                      <Text style={styles.actionBtnText}>Cancel Note</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          }}
          contentContainerStyle={{ paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.huge, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={loading && !loadingMore} onRefresh={() => fetchNotes(1)} tintColor={colors.primary} />}
          onLoadMore={loadMoreNotes}
            hasMore={hasMore}
          isLoading={loading}
          isLoadingMore={loadingMore}
          ListEmptyComponent={loading ? (
            <View style={styles.skeletonPad}>
              <TableSkeleton rows={6} columns={5} />
            </View>
          ) : (
            <EmptyState title="No Credit / Debit Notes recorded." />
          )}
        />

        {/* Pinned FAB */}
        <WorkspaceButton
          label="Add credit or debit note"
          icon="add"
          onPress={() => setShowModal(true)}
          style={[styles.fab, { width: 'auto', height: 48, borderRadius: Radius.md, paddingHorizontal: Spacing.lg }]}
        />
      </View>

      <CreateCreditNoteModal visible={showModal} onClose={() => { setShowModal(false); fetchNotes(); }} />
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  actionBtn: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.sm },
  actionBtnText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
  card: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.lg, marginBottom: Spacing.sm, borderWidth: 1, borderColor: colors.border },
  cardActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  cardAmount: { ...Typography.h2, fontWeight: '600', marginBottom: Spacing.xs },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  cardReason: { ...Typography.bodySm, color: colors.text.muted, fontStyle: 'italic', marginBottom: Spacing.sm },
  cardSub: { ...Typography.bodySm, color: colors.text.secondary, marginBottom: Spacing.xs },
  cardTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  dateField: { width: 140 },
  dateInput: {
                    backgroundColor: colors.bg.secondary,
                    borderColor: colors.border,
                    borderRadius: Radius.sm,
                    height: 34,
                    paddingHorizontal: Spacing.md,
                  },
  fab: { position: 'absolute', bottom: 24, right: 24, width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', ...Shadows.floating },
  filterBar: { zIndex: 1100, position: 'relative', marginBottom: Spacing.xs },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  innerContainer: { flex: 1, width: '100%' },
  metaText: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.xs },
  pageInset: { marginHorizontal: Spacing.xxl },
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  skeletonPad: { paddingVertical: Spacing.lg },
  statCard: { flex: 1, backgroundColor: colors.bg.card, borderRadius: Radius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg, borderWidth: 1, borderColor: colors.border },
  statLabel: { ...Typography.eyebrow },
  statValue: { ...Typography.h2, fontWeight: '600', marginTop: Spacing.xs },
  strongPrimary: { fontWeight: '600', color: colors.text.primary },
  summaryRow: { flexDirection: 'row', gap: Spacing.lg, paddingHorizontal: Spacing.xxl, marginTop: Spacing.xs, marginBottom: Spacing.lg },
});
