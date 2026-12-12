import { useToast } from '../../utils/ToastContext';
import { formatDate, formatMoney, formatNumber } from '../../utils/format';
import { TableSkeleton } from '../../components/TableSkeleton';
import { StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { AppText as Text } from '../../components/AppText';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, StyleSheet, RefreshControl, ActivityIndicator, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography, Shadows} from '../../constants/theme';
import { api, CreditNote } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { FIRM_DETAILS } from '../../constants/firm';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { ListToolbar } from '../../components/ListToolbar';
import { useConfirm } from '../../utils/ConfirmContext';
import { usePermission } from '../../utils/permissions';
import { AppModal } from '../../components/AppModal';
import { InfiniteScrollList } from '../../components/InfiniteScrollList';
import { FormField } from '../../components/FormField';
import { escapePrintHtml, getSafePrintImageUrl } from '../../utils/printHtmlSecurity';
import { useLocalSearchParams } from 'expo-router';
import { InlineAlert } from '../../components/InlineAlert'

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
  if (win) { win.document.write(html); win.document.close(); }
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
          <View style={[styles.statCard, { backgroundColor: colors.success + '10', borderColor: colors.success + '30' }]}>
            <Text style={[styles.statLabel, { color: colors.success }]}>Loaded credit notes</Text>
            <Text style={[styles.statValue, { color: colors.success }]}>₹{formatNumber(totalCreditAmt)}</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: colors.danger + '10', borderColor: colors.danger + '30' }]}>
            <Text style={[styles.statLabel, { color: colors.danger }]}>Loaded debit notes</Text>
            <Text style={[styles.statValue, { color: colors.danger }]}>₹{formatNumber(totalDebitAmt)}</Text>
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
          contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxxl, flexGrow: 1 }}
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
          style={[styles.fab, { width: 'auto', height: 48, borderRadius: Radius.md, paddingHorizontal: Spacing.md }]}
        />
      </View>

      <CreateCreditNoteModal visible={showModal} onClose={() => { setShowModal(false); fetchNotes(); }} />
    </View>
  );
}

function CreateCreditNoteModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const [type, setType] = useState<'credit_note' | 'debit_note'>('credit_note');
  const [partyType, setPartyType] = useState<'Customer' | 'Vendor'>('Customer');
  const [parties, setParties] = useState<any[]>([]);
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [showPartyDropdown, setShowPartyDropdown] = useState(false);
  const [customerInvoices, setCustomerInvoices] = useState<any[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const invoiceRequestRef = useRef(0);
  const partyRequestRef = useRef(0);
  const [invoiceNo, setInvoiceNo] = useState('');
  const [reason, setReason] = useState('01 - Sales Return / Goods Rejection');
  const [totalAmount, setTotalAmount] = useState('');
  const [gstRate, setGstRate] = useState('18');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      invoiceRequestRef.current += 1;
      setLoadingInvoices(false);
      setType('credit_note');
      setPartyType('Customer');
      setPartyId('');
      setPartyName('');
      setInvoiceNo('');
      setCustomerInvoices([]);
      setReason('01 - Sales Return / Goods Rejection');
      setTotalAmount('');
      setGstRate('18');
      setError('');
      setShowPartyDropdown(false);
    }
  }, [visible]);

  useEffect(() => {
    const requestId = ++partyRequestRef.current;
    if (!visible) return () => { partyRequestRef.current += 1; };
    const loadParties = async () => {
      try {
        const res = partyType === 'Customer' ? await api.getCustomers() : await api.getVendors();
        if (requestId === partyRequestRef.current) setParties(res || []);
      } catch (err) {
        if (requestId === partyRequestRef.current) console.error(err);
      }
    };
    loadParties();
    return () => { partyRequestRef.current += 1; };
  }, [visible, partyType]);

  const filteredParties = partyName
    ? parties.filter(p =>
        (p.company || '').toLowerCase().includes(partyName.toLowerCase()) ||
        (p.name || '').toLowerCase().includes(partyName.toLowerCase()) ||
        (p.displayName || '').toLowerCase().includes(partyName.toLowerCase())
      )
    : parties;

  const handleSelectParty = async (p: any) => {
    const selectedName = p.company || p.displayName || p.name;
    const requestId = ++invoiceRequestRef.current;
    setPartyId(p._id);
    setPartyName(selectedName);
    setShowPartyDropdown(false);
    setCustomerInvoices([]);
    setInvoiceNo('');
    setTotalAmount('');

    if (partyType === 'Customer') {
      setLoadingInvoices(true);
      try {
        const invs = await api.getSaleInvoices(selectedName);
        if (requestId !== invoiceRequestRef.current) return;
        const matched = (invs || []).filter((inv: any) =>
          (inv.customerName || '').toLowerCase().includes(selectedName.toLowerCase()) ||
          (p.company && (inv.customerName || '').toLowerCase().includes(p.company.toLowerCase())) ||
          (p.name && (inv.customerName || '').toLowerCase().includes(p.name.toLowerCase()))
        );
        setCustomerInvoices(matched);
        if (matched.length > 0) {
          setInvoiceNo(matched[0].invoiceNo);
          setTotalAmount((matched[0].baseAmount || matched[0].amount || 0).toString());
        }
      } catch (err) {
        if (requestId === invoiceRequestRef.current) console.error('Failed to load customer invoices:', err);
      } finally {
        if (requestId === invoiceRequestRef.current) setLoadingInvoices(false);
      }
    }
  };

  const handleSave = async () => {
    if (saving) return;
    const base = Number(totalAmount);
    const rate = Number(gstRate);
    if (!partyName.trim() || !Number.isFinite(base) || base <= 0) {
      setError('Please select a party and enter a valid base amount.');
      return;
    }
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      setError('Enter a valid GST rate between 0 and 100%.');
      return;
    }
    if (!reason.trim()) {
      setError('Please provide a reason for this note.');
      return;
    }

    try {
      setSaving(true);
      setError('');
      const tax = (base * rate) / 100;
      const total = Math.round(base + tax);

      const targetParty = parties.find(p => p._id === partyId || (p.company || p.name).toLowerCase() === partyName.trim().toLowerCase());
      const gstin = targetParty?.gstin || '';
      const isIntraState = gstin ? gstin.startsWith('09') : true;

      const cgst = rate > 0 && isIntraState ? tax / 2 : 0;
      const sgst = rate > 0 && isIntraState ? tax / 2 : 0;
      const igst = rate > 0 && !isIntraState ? tax : 0;

      await api.createCreditNote({
        type,
        partyType,
        partyId: partyId || undefined,
        partyName: partyName.trim(),
        invoiceNo: invoiceNo.trim(),
        baseAmount: base,
        gstRate: rate,
        cgst,
        sgst,
        igst,
        totalAmount: total,
        reason: reason.trim(),
      });
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create note');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="New Credit / Debit Note"
      size="md"
      loading={saving}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Save Note', variant: 'primary', onPress: handleSave, loading: saving, disabled: !partyName || !totalAmount },
      ]}
    >
      <View style={styles.modalBody}>
            {error ? <Text style={styles.modalError}>{error}</Text> : null}

            {/* Note Type Selector */}
            <Text style={styles.label}>Note Type *</Text>
            <View style={styles.summaryRow2}>
              <TouchableOpacity
                style={[
                  styles.toggleBtn,
                  type === 'credit_note' && { backgroundColor: colors.success, borderColor: colors.success }
                ]}
                onPress={() => setType('credit_note')}
              >
                <Text style={[styles.toggleText, type === 'credit_note' && { color: colors.onPrimary }]}>Credit Note (Return/Discount)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.toggleBtn,
                  type === 'debit_note' && { backgroundColor: colors.danger, borderColor: colors.danger }
                ]}
                onPress={() => setType('debit_note')}
              >
                <Text style={[styles.toggleText, type === 'debit_note' && { color: colors.onPrimary }]}>Debit Note (Price Adjustment)</Text>
              </TouchableOpacity>
            </View>

            {/* Party Type Selector */}
            <Text style={styles.label}>Party Type *</Text>
            <View style={styles.summaryRow2}>
              <TouchableOpacity
                style={[
                  styles.toggleBtn,
                  partyType === 'Customer' && { backgroundColor: colors.primary, borderColor: colors.primary }
                ]}
                onPress={() => { invoiceRequestRef.current += 1; setLoadingInvoices(false); setCustomerInvoices([]); setInvoiceNo(''); setTotalAmount(''); setPartyType('Customer'); setPartyId(''); setPartyName(''); }}
              >
                <Text style={[styles.toggleText, partyType === 'Customer' && { color: colors.onPrimary }]}>Customer</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.toggleBtn,
                  partyType === 'Vendor' && { backgroundColor: colors.primary, borderColor: colors.primary }
                ]}
                onPress={() => { invoiceRequestRef.current += 1; setLoadingInvoices(false); setCustomerInvoices([]); setInvoiceNo(''); setTotalAmount(''); setPartyType('Vendor'); setPartyId(''); setPartyName(''); }}
              >
                <Text style={[styles.toggleText, partyType === 'Vendor' && { color: colors.onPrimary }]}>Vendor</Text>
              </TouchableOpacity>
            </View>

            {/* Party Selection Autocomplete */}
            <View style={styles.filterBarTop}>
              <FormField label={`${partyType} Name`} required>
                <TextInput
                  placeholder={`Search ${partyType.toLowerCase()}...`}
                  placeholderTextColor={colors.text.muted}
                  value={partyName}
                  onChangeText={(txt) => {
                    setPartyName(txt);
                    const exact = parties.find(p => (p.company || p.name).toLowerCase() === txt.trim().toLowerCase());
                    if (exact) setPartyId(exact._id); else setPartyId('');
                    setShowPartyDropdown(true);
                  }}
                  onFocus={() => setShowPartyDropdown(true)}
                />
              </FormField>
              {showPartyDropdown && filteredParties.length > 0 && (
                <View style={styles.dropdownList}>
                  {filteredParties.slice(0, 5).map((p) => (
                    <TouchableOpacity key={p._id} style={styles.dropdownItem} onPress={() => handleSelectParty(p)}>
                      <Text style={styles.dropdownItemText}>{p.company || p.name}</Text>
                      <Text style={styles.dropdownItemSub}>
                        Outstanding Balance: ₹{formatNumber((p.regularBalance || 0))}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>

            {/* GST Statutory Reason Selector */}
            <View style={styles.blockSpacing}>
              <Text style={styles.label}>GST Statutory Reason *</Text>
              {Platform.OS === 'web' ? (
                <select
                  value={reason}
                  onChange={(e: any) => setReason(e.target.value)}
                  style={{ ...Typography.bodySm, width: '100%', padding: '10px 12px', borderRadius: Radius.sm, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.primary, color: colors.text.primary, outline: 'none' }}
                >
                  <option value="01 - Sales Return / Goods Rejection">01 - Sales Return / Goods Rejection</option>
                  <option value="02 - Post Sale Discount / Rate Difference">02 - Post Sale Discount / Rate Difference</option>
                  <option value="03 - Deficiency in Services / Shortage">03 - Deficiency in Services / Shortage</option>
                  <option value="04 - Correction in Invoice / Tax Rate Adjustment">04 - Correction in Invoice / Tax Rate Adjustment</option>
                  <option value="05 - Other Adjustment">05 - Other Adjustment</option>
                </select>
              ) : (
                <TextInput
                  style={styles.input}
                  placeholder="Reason for issuance..."
                  placeholderTextColor={colors.text.muted}
                  value={reason}
                  onChangeText={setReason}
                />
              )}
            </View>

            {/* Linked Invoice Reference */}
            <View style={styles.blockSpacing}>
              <Text style={styles.label}>Linked Original Invoice No. (Rule 53 Mandate)</Text>
              {loadingInvoices ? (
                <View style={styles.fieldRow}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.mutedBody}>Fetching customer invoices...</Text>
                </View>
              ) : (customerInvoices.length > 0 && Platform.OS === 'web') ? (
                <select
                  value={invoiceNo}
                  onChange={(e: any) => {
                    const selInvNo = e.target.value;
                    setInvoiceNo(selInvNo);
                    const selected = customerInvoices.find(inv => inv.invoiceNo === selInvNo);
                    if (selected) {
                      setTotalAmount((selected.baseAmount || selected.amount || 0).toString());
                    }
                  }}
                  style={{ ...Typography.bodySm, width: '100%', padding: '10px 12px', borderRadius: Radius.sm, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.primary, color: colors.text.primary, outline: 'none', height: 44 }}
                >
                  <option value="">-- Select Linked Invoice --</option>
                  {customerInvoices.map((inv) => (
                    <option key={inv._id} value={inv.invoiceNo}>
                      {inv.invoiceNo} | {formatDate((inv.date || Date.now()))} | ₹{formatNumber((inv.amount || 0))}
                    </option>
                  ))}
                </select>
              ) : (
                <TextInput
                  style={styles.input}
                  placeholder="e.g. SB-2026-001"
                  placeholderTextColor={colors.text.muted}
                  value={invoiceNo}
                  onChangeText={setInvoiceNo}
                />
              )}
            </View>

            {/* Amount & Tax Breakdown */}
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>
                 GST Tax & Value Adjustment (Rule 53)
              </Text>
              
              <View style={styles.chipRow}>
                <View style={styles.flexFill}>
                  <FormField label="Taxable Base Amount (₹)" required>
                    <TextInput
                      style={styles.cardSurface}                    placeholder="0.00"
                      placeholderTextColor={colors.text.muted}
                      value={totalAmount}
                      onChangeText={setTotalAmount}
                      keyboardType="numeric"
                    />
                  </FormField>
                </View>

                <View style={styles.flexFill}>
                  <Text style={styles.label}>GST Rate (%)</Text>
                  {Platform.OS === 'web' ? (
                    <select
                      value={gstRate}
                      onChange={(e: any) => setGstRate(e.target.value)}
                      style={{ ...Typography.bodySm, width: '100%', padding: '10px 12px', borderRadius: Radius.sm, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.card, color: colors.text.primary, outline: 'none', height: 44 }}
                    >
                      <option value="0">0% (Nil / Exempt)</option>
                      <option value="5">5% GST</option>
                      <option value="12">12% GST</option>
                      <option value="18">18% GST (Standard)</option>
                      <option value="28">28% GST</option>
                    </select>
                  ) : (
                    <TextInput
                      style={[styles.input, { backgroundColor: colors.bg.card }]}
                      placeholder="18"
                      value={gstRate}
                      onChangeText={setGstRate}
                      keyboardType="numeric"
                    />
                  )}
                </View>
              </View>

              {/* Calculated Tax Preview */}
              {(() => {
                const base = parseFloat(totalAmount) || 0;
                const rate = parseFloat(gstRate) || 0;
                const tax = (base * rate) / 100;
                const total = base + tax;
                return (
                  <View style={styles.panelFooter}>
                    <Text style={styles.mutedCaption}>
                      Tax: ₹{formatMoney(tax)} ({rate > 0 ? `CGST: ₹${formatMoney(tax / 2)} | SGST: ₹${formatMoney(tax / 2)}` : 'Nil'})
                    </Text>
                    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: type === 'credit_note' ? colors.success : colors.danger }}>
                      Total: ₹{formatMoney(total)}
                    </Text>
                  </View>
                );
              })()}
            </View>
      </View>
    </AppModal>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  skeletonPad: { paddingVertical: Spacing.md },
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%' },
  header: { marginBottom: Spacing.md, gap: Spacing.snug },
  searchRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.md, paddingHorizontal: Spacing.compact, borderWidth: 1, borderColor: colors.border, height: 44, gap: Spacing.sm },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: '100%', color: colors.text.primary },
  filterRow: { flexDirection: 'row', gap: Spacing.sm },
  filterChip: { paddingHorizontal: Spacing.airy, paddingVertical: Spacing.tight, borderRadius: Radius.lg, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border },
  filterChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterChipText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },

  summaryRow: { flexDirection: 'row', gap: Spacing.md, paddingHorizontal: Spacing.lg, marginTop: Spacing.xs, marginBottom: Spacing.md },
  statCard: { flex: 1, backgroundColor: colors.bg.card, borderRadius: Radius.lg, paddingVertical: Spacing.compact, paddingHorizontal: Spacing.md, borderWidth: 1, borderColor: colors.border },
  statLabel: { ...Typography.eyebrow },
  statValue: { ...Typography.h2, fontWeight: '600', marginTop: Spacing.xxs },

  card: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.sm, borderWidth: 1, borderColor: colors.border },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.tight },
  cardTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  cardSub: { ...Typography.bodySm, color: colors.text.secondary, marginBottom: Spacing.xs },
  metaText: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.xs },
  cardAmount: { ...Typography.h2, fontWeight: '600', marginBottom: Spacing.xs },
  cardReason: { ...Typography.bodySm, color: colors.text.muted, fontStyle: 'italic', marginBottom: Spacing.tight },
  cardActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  actionBtn: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: Spacing.tight, paddingHorizontal: Spacing.airy, paddingVertical: Spacing.tight, borderRadius: Radius.sm },
  actionBtnText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
  badge: { paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.md },
  badgeText: { ...Typography.eyebrow },
  emptyContainer: { padding: Spacing.xl, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...Typography.body, marginTop: Spacing.snug, color: colors.text.muted },

  fab: { position: 'absolute', bottom: 24, right: 24, width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', ...Shadows.floating },

  modalBody: { padding: Spacing.lg },
  modalError: { ...Typography.bodySm, padding: Spacing.snug, backgroundColor: colors.danger + '15', borderRadius: Radius.sm, color: colors.danger, fontWeight: '600', marginBottom: Spacing.md },
  label: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.tight },
  input: { ...Typography.body, height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.compact, backgroundColor: colors.bg.primary, color: colors.text.primary },
  
  toggleBtn: { flex: 1, height: 40, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.primary, justifyContent: 'center', alignItems: 'center', paddingHorizontal: Spacing.sm },
  toggleText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, textAlign: 'center' },
  
  dropdownList: { position: 'absolute', top: '100%', left: 0, right: 0, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, marginTop: Spacing.xs, maxHeight: 150, zIndex: 9999, ...Shadows.floating },
  dropdownItem: { padding: Spacing.snug, borderBottomWidth: 1, borderBottomColor: colors.border },
  dropdownItemText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  dropdownItemSub: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs },

  saveBtnText: { ...Typography.body, fontWeight: '600', color: colors.onPrimary },
  filterBar: { zIndex: 1100, position: 'relative', marginBottom: Spacing.xs },
  dateField: { width: 140 },
  dateInput: {
                    backgroundColor: colors.bg.secondary,
                    borderColor: colors.border,
                    borderRadius: Radius.sm,
                    height: 34,
                    paddingHorizontal: Spacing.snug,
                  },
  pageInset: { marginHorizontal: Spacing.lg },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  strongPrimary: { fontWeight: '600', color: colors.text.primary },
  summaryRow2: { flexDirection: 'row', gap: Spacing.snug, marginBottom: Spacing.md },
  filterBarTop: { zIndex: 2000, position: 'relative', marginBottom: Spacing.md },
  blockSpacing: { marginBottom: Spacing.md },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, height: 44 },
  mutedBody: { ...Typography.bodySm, color: colors.text.muted },
  panel: { backgroundColor: colors.bg.secondary, borderRadius: Radius.md, padding: Spacing.compact, marginBottom: Spacing.md, borderWidth: 1, borderColor: colors.border },
  panelTitle: { ...Typography.caption, color: colors.primary, marginBottom: Spacing.sm },
  chipRow: { flexDirection: 'row', gap: Spacing.snug, marginBottom: Spacing.sm },
  flexFill: { flex: 1 },
  cardSurface: { backgroundColor: colors.bg.card },
  panelFooter: { marginTop: Spacing.xs, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mutedCaption: { ...Typography.caption, color: colors.text.muted }
});
