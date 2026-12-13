import { formatDate, formatMoney, formatMoneyAuto } from '../../utils/format';
import { AppModal } from '../../components/AppModal';
import { DataTable, Column } from '../../components/DataTable';
import { WorkspaceTabs, EmptyState } from '../../components/WorkspacePrimitives';
import { TableSkeleton } from '../../components/TableSkeleton';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, Linking, Platform, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography, withAlpha } from '../../constants/theme';
import { api, getApiBaseUrl, GstFilingQueueRow } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { InlineAlert } from '../../components/InlineAlert'
import { FormField } from '../../components/FormField'
import { Money } from '../../components/Money';
import { DetailText, useDetailTableStyles } from '../../components/DetailTable';

function GstReturnsPage() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const [view, setView] = useState<'gstr1' | 'gstr3b'>('gstr1');
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [filingSaving, setFilingSaving] = useState(false);
  const fetchRequestRef = useRef(0);
  const [filingStatus, setFilingStatus] = useState<any>(null);
  const [arnModalVisible, setArnModalVisible] = useState(false);
  const [arnInput, setArnInput] = useState('');
  const [acknowledgementUrl, setAcknowledgementUrl] = useState('');
  const [queue, setQueue] = useState<GstFilingQueueRow[]>([]);
  const [queueError, setQueueError] = useState('');

  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const fetchData = useCallback(async () => {
    const requestId = ++fetchRequestRef.current;
    try {
      setLoading(true);
      setLoadError('');
      api.clearCache();
      const res = await api.getGstReturn(view, month, year);
      if (requestId !== fetchRequestRef.current) return;
      setData(res);
      const periodStr = `${year}-${month.toString().padStart(2, '0')}`;
      const statusRes = await api.getGstFilingStatus(periodStr, view);
      if (requestId === fetchRequestRef.current) setFilingStatus(statusRes);
    } catch (err) {
      if (requestId === fetchRequestRef.current) {
        console.error(err);
        setLoadError((err as any)?.message || 'Unable to load GST return data. Please retry.');
        setData(null);
        setFilingStatus(null);
      }
    } finally {
      if (requestId === fetchRequestRef.current) setLoading(false);
    }
  }, [view, month, year]);

  const loadQueue = useCallback(async () => {
    try {
      const res = await api.getGstFilingQueue(6);
      setQueue(res.rows || []);
      setQueueError('');
    } catch (err: any) {
      setQueueError(err?.message || 'Unable to load the filing queue.');
    }
  }, []);

  useEffect(() => {
    fetchData();
    return () => { fetchRequestRef.current += 1; };
  }, [fetchData]);

  useEffect(() => { void loadQueue(); }, [loadQueue]);

  const handlePrevMonth = () => {
    if (month === 1) {
      setMonth(12);
      setYear(y => y - 1);
    } else {
      setMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (month === 12) {
      setMonth(1);
      setYear(y => y + 1);
    } else {
      setMonth(m => m + 1);
    }
  };

  return (
    <View style={styles.screen}>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchData} tintColor={colors.primary} />}>
        {/* Top Controls: Return Type Tabs & Month Navigation */}
        <View style={styles.toolbarRow}>
          {/* Shared return-type navigation */}
          <View style={styles.tabsShell}>
            <WorkspaceTabs
              tabs={[
                { id: 'gstr1', label: 'GSTR-1 (Sales)', icon: 'document-text-outline' },
                { id: 'gstr3b', label: 'GSTR-3B (Summary)', icon: 'stats-chart-outline' },
              ]}
              value={view}
              onChange={(next) => setView(next as 'gstr1' | 'gstr3b')}
            />
          </View>

          {/* Month Navigation */}
          <View style={styles.monthNav}>
            <TouchableOpacity onPress={handlePrevMonth} style={styles.navArrow} accessibilityLabel="Back" accessibilityRole="button">
              <Ionicons name="chevron-back" size={18} color={colors.primary} />
            </TouchableOpacity>
            <Text style={styles.monthLabel}>
              {months[month - 1]} {year}
            </Text>
            <TouchableOpacity onPress={handleNextMonth} style={styles.navArrow} accessibilityLabel="Next" accessibilityRole="button">
              <Ionicons name="chevron-forward" size={18} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Export Utility Row */}
        <View style={styles.exportRow}>
          <TouchableOpacity 
            style={[styles.exportBtn, styles.exportBtnPrimary]}
            onPress={() => {
              const url = `${getApiBaseUrl()}/gst/${view}?month=${month}&year=${year}&format=json`;
              if (Platform.OS === 'web') {
                window.open(url, '_blank');
              } else {
                Linking.openURL(url).catch(() => showToast('Unable to open the JSON export URL.', 'error'));
              }
            }}
          >
            <Ionicons name="code-download-outline" size={15} color={colors.primary} />
            <Text style={styles.exportBtnTextPrimary}>Download JSON Utility</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.exportBtn, styles.exportBtnSuccess]}
            onPress={() => {
              const url = `${getApiBaseUrl()}/gst/${view}?month=${month}&year=${year}&format=csv`;
              if (Platform.OS === 'web') {
                window.open(url, '_blank');
              } else {
                Linking.openURL(url).catch(() => showToast('Unable to open the CSV export URL.', 'error'));
              }
            }}
          >
            <Ionicons name="document-text-outline" size={15} color={colors.success} />
            <Text style={styles.exportBtnTextSuccess}>Download CSV / Excel</Text>
          </TouchableOpacity>
        </View>

        {loadError ? <InlineAlert message={loadError} onRetry={fetchData} /> : null}

        {queue.length > 0 ? (
          <View style={styles.queueCard}>
            <View style={styles.queueHeader}>
              <Text style={styles.queueTitle}>Filing queue</Text>
              <Text style={styles.queueMeta}>
                {queue.filter(row => row.overdue).length} past due · {queue.filter(row => !row.filed && !row.overdue).length} due soon
              </Text>
            </View>
            {queue.map(row => {
              const label = `${months[Number(row.period.slice(5, 7)) - 1]} ${row.period.slice(0, 4)}`;
              const tone = row.filed ? colors.success : row.overdue ? colors.danger : colors.warning;
              const status = row.filed ? 'Evidence recorded' : row.overdue ? 'Past due' : `Due ${formatDate(row.dueDate)}`;
              return (
                <TouchableOpacity
                  key={`${row.period}-${row.returnType}`}
                  style={styles.queueRow}
                  onPress={() => {
                    setMonth(Number(row.period.slice(5, 7)));
                    setYear(Number(row.period.slice(0, 4)));
                    setView(row.returnType);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${row.returnType.toUpperCase()} for ${label}. ${status}`}
                >
                  <View style={[styles.queueDot, { backgroundColor: tone }]} />
                  <Text style={styles.queuePeriod}>{label}</Text>
                  <Text style={styles.queueReturn}>{row.returnType.toUpperCase()}</Text>
                  <Text style={[styles.queueStatus, { color: tone }]}>{status}</Text>
                  <Ionicons name="chevron-forward" size={14} color={colors.text.muted} />
                </TouchableOpacity>
              );
            })}
            <Text style={styles.queueFootnote}>
              Standard monthly due dates (GSTR-1 on the 11th, GSTR-3B on the 20th). Extensions and quarterly QRMP schedules are not tracked.
            </Text>
          </View>
        ) : null}
        {queueError ? <InlineAlert message={queueError} onRetry={loadQueue} /> : null}

        {/* Filing status card */}
        <View style={styles.statusCard}>
          <View style={styles.statusMain}>
            <View style={[styles.statusIcon, !(filingStatus?.evidenceRecorded || filingStatus?.filed) && styles.statusIconMuted]}>
              <Ionicons name="alert-circle" size={20} color={colors.warning} />
            </View>
            <View style={styles.statusBody}>
              <Text style={styles.statusTitle}>
                {filingStatus?.evidenceRecorded || filingStatus?.filed ? 'FILING EVIDENCE RECORDED' : 'NO FILING EVIDENCE RECORDED'}
              </Text>
              {filingStatus?.evidenceRecorded || filingStatus?.filed ? (
                <>
                  <Text style={styles.statusMeta}>
                    ARN: {filingStatus.filing.arn} | Recorded: {formatDate(filingStatus.filing.filedDate)} by {filingStatus.filing.filedBy}
                  </Text>
                  <Text style={styles.statusWarning}>
                    Not verified against the GST portal. Confirm filing independently on the portal.
                  </Text>
                </>
              ) : (
                <Text style={styles.statusMeta}>Record the ARN only after completing the external GST portal filing.</Text>
              )}
            </View>
          </View>
          
          {filingStatus?.evidenceRecorded || filingStatus?.filed ? (
            filingStatus.filing.supportingDocuments?.length > 0 ? (
              <TouchableOpacity 
                style={styles.receiptChip}
                onPress={() => Platform.OS === 'web' ? window.open(filingStatus.filing.supportingDocuments[0].url, '_blank') : Linking.openURL(filingStatus.filing.supportingDocuments[0].url).catch(() => showToast('Unable to open the receipt.', 'error'))}
              >
                <Ionicons name="document-attach" size={13} color={colors.primary} />
                <Text style={styles.receiptChipText}>View Receipt</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.receiptEmpty}>
                <Text style={styles.receiptEmptyText}>No Receipt Attached</Text>
              </View>
            )
          ) : (
            <TouchableOpacity 
              style={styles.recordArnBtn}
              onPress={() => {
                setArnInput('');
                setAcknowledgementUrl('');
                setArnModalVisible(true);
              }}
            >
              <Ionicons name="checkmark-done" size={13} color={colors.onPrimary} />
              <Text style={styles.recordArnText}>Record ARN</Text>
            </TouchableOpacity>
          )}
        </View>

        {loading ? (
          <TableSkeleton rows={7} columns={7} />
        ) : data && view === 'gstr1' ? (
          <Gstr1View data={data} styles={styles} />
        ) : data && view === 'gstr3b' ? (
          <Gstr3bView data={data} colors={colors} styles={styles} />
        ) : (
          <EmptyState
            icon="alert-circle-outline"
            title="No GST data available"
            message="Nothing was recorded for the selected period."
          />
        )}
      </ScrollView>

      {/* Record ARN Modal */}
      <AppModal
        visible={arnModalVisible}
        onClose={() => setArnModalVisible(false)}
        title="Record GST Portal ARN Evidence"
        subtitle={months[month - 1] + ' ' + year + ' · ' + view.toUpperCase()}
        size="md"
        scrollable
        footer={[
          { label: 'Cancel', onPress: () => setArnModalVisible(false), variant: 'secondary' },
          {
            label: 'Record evidence',
            onPress: async () => {
              if (filingSaving) return;
              if (!arnInput.trim()) {
                showToast('Please enter the application reference number (ARN)', 'error');
                return;
              }
              setFilingSaving(true);
              try {
                const periodStr = `${year}-${month.toString().padStart(2, '0')}`;
                const returnType = view;
                await api.recordGstFiling({
                  period: periodStr,
                  returnType,
                  arn: arnInput.trim(),
                  url: acknowledgementUrl || undefined,
                  name: 'GST Filing Receipt'
                });
                setArnModalVisible(false);
                fetchData();
                void loadQueue();
              } catch (err: any) {
                showToast(err.message || 'Failed to save filing details', 'error');
              } finally {
                setFilingSaving(false);
              }
            },
            primary: true,
            loading: filingSaving,
            disabled: filingSaving,
          },
        ]}
      >
        <View style={styles.modalBody}>
          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>Evidence only — no portal submission or verification</Text>
            <Text style={styles.noticeText}>Complete the return on the GST portal first. Then record the ARN and attach the portal acknowledgement. This CRM stores the operator's evidence and cannot confirm that the portal accepted the return.</Text>
          </View>
          <Text style={styles.modalLabel}>Period</Text>
          <Text style={styles.modalPeriod}>{months[month - 1]} {year} - {view.toUpperCase()}</Text>
          <FormField label="Portal ARN (as shown on GST portal)" required>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. AA090726123456F"
              value={arnInput}
              onChangeText={setArnInput}
            />
          </FormField>
          <FormField label="Acknowledgement PDF Receipt (Optional)">
          {acknowledgementUrl ? (
            <View style={styles.receiptRow}>
              <Text style={styles.receiptName} numberOfLines={1}>Filing_Receipt.pdf</Text>
              <TouchableOpacity onPress={() => setAcknowledgementUrl('')}>
                <Ionicons name="trash-outline" size={16} color={colors.danger} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.attachBtn}
              onPress={async () => {
                if (Platform.OS === 'web') {
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = 'application/pdf,image/*';
                  input.onchange = async (e: any) => {
                    const file = e.target.files[0];
                    if (!file) return;
                    try {
                      const reader = new FileReader();
                      reader.onload = async () => {
                        try {
                          const uploadRes = await api.uploadFile(reader.result as string, file.name);
                          setAcknowledgementUrl(uploadRes.url);
                        } catch (err: any) { showToast(err.message || 'Upload failed', 'error'); }
                      };
                      reader.readAsDataURL(file);
                    } catch { showToast('File read failed', 'error'); }
                  };
                  input.click();
                } else {
                  Alert.prompt('File URL', 'Enter PDF Receipt URL:', [
                    { text: 'Cancel' },
                    { text: 'Save', onPress: (url?: string) => url && setAcknowledgementUrl(url) }
                  ]);
                }
              }}
            >
              <Text style={styles.attachBtnText}>+ Attach Portal Acknowledgement</Text>
            </TouchableOpacity>
          )}
          </FormField>
        </View>
      </AppModal>
    </View>
  );
}

function Gstr1View({ data, styles }: { data: any; styles: any }) {
  const detail = useDetailTableStyles();
  const totalInvoices = data.totalInvoices || 0;
  const totalTaxable = data.totalTaxableValue || 0;
  const totalGst = data.totalGST || 0;
  const table9B_CN = data.table9B_CreditNotes || {};
  const table9B_DN = data.table9B_DebitNotes || {};

  const columns: Column<any>[] = [
    { key: 'invoiceNo', title: 'Invoice No', width: 140, render: inv => <View style={styles.cellWrap}><Text style={styles.tableCellStrong}>{inv.invoiceNo}</Text></View> },
    { key: 'customerName', title: 'Customer Name', flex: 2, render: inv => <View style={styles.cellWrap}><DetailText numberOfLines={1}>{inv.customerName}</DetailText></View> },
    { key: 'gstin', title: 'GSTIN', width: 140, render: inv => <View style={styles.cellWrap}><DetailText>{inv.gstin}</DetailText></View> },
    { key: 'taxable', title: 'Taxable (₹)', width: 120, render: inv => <View style={styles.cellWrap}><Money value={(inv.taxableValue || 0)} compact style={detail.cellText} /></View> },
    { key: 'cgst', title: 'CGST (₹)', width: 100, render: inv => <View style={styles.cellWrap}><Money value={(inv.cgst || 0)} compact style={detail.cellText} /></View> },
    { key: 'sgst', title: 'SGST (₹)', width: 100, render: inv => <View style={styles.cellWrap}><Money value={(inv.sgst || 0)} compact style={detail.cellText} /></View> },
    { key: 'igst', title: 'IGST (₹)', width: 100, render: inv => <View style={styles.cellWrap}><Money value={(inv.igst || 0)} compact style={detail.cellText} /></View> }
  ];

  return (
    <View>
      {/* Top Stat Summary Cards */}
      <View style={styles.statRow}>
        <View style={[styles.statCard, styles.statCardPrimary]}>
          <Text style={[styles.statLabel, styles.statLabelPrimary]}>Total finalized invoices</Text>
          <Text style={styles.statValue}>{totalInvoices}</Text>
        </View>
        <View style={[styles.statCard, styles.statCardInfo]}>
          <Text style={[styles.statLabel, styles.statLabelInfo]}>Net taxable value (after notes)</Text>
          <Money value={totalTaxable} style={styles.statValue} />
        </View>
        <View style={[styles.statCard, styles.statCardSuccess]}>
          <Text style={[styles.statLabel, styles.statLabelSuccess]}>Net outward GST</Text>
          <Money value={totalGst} style={[styles.statValue, styles.valueSuccess]} />
        </View>
      </View>

      {/* Table 9B: Credit / Debit Notes Summary Card */}
      <View style={[styles.summaryCard, styles.blockSpacer]}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.sectionTitle}>Table 9B: Credit / Debit Notes (Registered & Unregistered)</Text>
          <View style={styles.table9bBadge}>
            <Text style={styles.table9bBadgeText}>GSTR-1 Statutory Table 9B</Text>
          </View>
        </View>
        <View style={styles.noteRow}>
          <View>
            <Text style={styles.label}>Credit Notes Issued (-)</Text>
            <Text style={[styles.value, styles.valueDanger]}>- {formatMoneyAuto((table9B_CN.baseAmount || 0))}</Text>
            <Text style={styles.noteCount}>{table9B_CN.count || 0} Credit Notes</Text>
          </View>
          <View>
            <Text style={styles.label}>Debit Notes Issued (+)</Text>
            <Text style={[styles.value, styles.valueSuccess]}>+ {formatMoneyAuto((table9B_DN.baseAmount || 0))}</Text>
            <Text style={styles.noteCount}>{table9B_DN.count || 0} Debit Notes</Text>
          </View>
          <View>
            <Text style={styles.label}>Net Tax Adjustment</Text>
            <Text style={[styles.value, styles.valuePrimary]}>
              {formatMoneyAuto(((table9B_DN.cgst + table9B_DN.sgst + table9B_DN.igst) - (table9B_CN.cgst + table9B_CN.sgst + table9B_CN.igst)))}
            </Text>
            <Text style={styles.noteCount}>Reflected in GSTR-1 & GSTR-3B</Text>
          </View>
        </View>
      </View>

      {/* B2B Table */}
      <View style={styles.blockSpacer}>
        <Text style={styles.sectionTitle}>B2B Registered Invoices ({data.b2b?.length || 0})</Text>
        <DataTable
          data={data.b2b || []}
          columns={columns}
          keyExtractor={(item: any, index: number) => item._id || String(index)}
          minWidth={1000}
          embedded
        />
      </View>

      {/* B2C Summary */}
      {data.b2c && (
        <View style={styles.summaryCard}>
          <Text style={styles.sectionTitle}>B2C Unregistered Sales Summary</Text>
          <View style={styles.noteRow}>
            <View>
              <Text style={styles.label}>B2C Invoices Count</Text>
              <Text style={styles.value}>{data.b2c.count || 0}</Text>
            </View>
            <View>
              <Text style={styles.label}>B2C Taxable Value</Text>
              <Money value={(data.b2c.totalTaxableValue || 0)} compact style={styles.value} />
            </View>
            <View>
              <Text style={styles.label}>B2C Total GST</Text>
              <Money value={(data.b2c.totalGST || 0)} compact style={[styles.value, styles.valueSuccess]} />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

function Gstr3bView({ data, colors, styles }: { data: any; colors: any; styles: any }) {
  const outward = data.outwardSupplies || {};
  const inward = data.inwardSupplies || {};
  const netPayable = data.netGSTPayable || 0;

  return (
    <View style={styles.stackLg}>
      <View style={styles.summaryCard}>
        <Text style={styles.cardTitle}>3.1 Outward Taxable Supplies (Sales & Notes)</Text>
        <InfoRow label="Net Taxable Base (Gross Sales - Credit Notes + Debit Notes)" value={formatMoneyAuto((outward.taxableValue || 0))} />
        <InfoRow label="Credit Notes Deductions (-)" value={`- ${formatMoneyAuto((outward.creditNoteDeduction || 0))} (${outward.creditNotesCount || 0} Notes)`} />
        <InfoRow label="Debit Notes Additions (+)" value={`+ ${formatMoneyAuto((outward.debitNoteAddition || 0))} (${outward.debitNotesCount || 0} Notes)`} />
        <InfoRow label="Net CGST Liability" value={formatMoneyAuto((outward.cgst || 0))} />
        <InfoRow label="Net SGST Liability" value={formatMoneyAuto((outward.sgst || 0))} />
        <InfoRow label="Net IGST Liability" value={formatMoneyAuto((outward.igst || 0))} />
        <InfoRow label="Total Net Output Tax Liability" value={formatMoneyAuto((outward.totalTax || 0))} isBold />
        <InfoRow label="Total Invoices Count" value={String(outward.invoiceCount || 0)} />
        <InfoRow label="Sales / notes missing taxable base" value={String((outward.unquantifiedInvoiceBaseAmountCount || 0) + (outward.unquantifiedCreditDebitNoteBaseAmountCount || 0))} />
      </View>

      <View style={[styles.summaryCard, { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.xxl }]}>
      <View style={styles.noticeBox}>
        <Text style={styles.noticeTitle}>Purchase GST shown here is recorded invoice tax only. It is not a determination of eligible ITC. Supplier filing status, invoice matching, blocked-credit rules and statutory conditions must be checked separately before any return is prepared or filed.</Text>
      </View>
        <Text style={styles.cardTitle}>4. Recorded Purchase GST (Eligibility Not Verified)</Text>
        <InfoRow label="Total Inward Taxable Value" value={formatMoneyAuto((inward.taxableValue || 0))} />
        <InfoRow label="Recorded Purchase CGST" value={formatMoneyAuto((inward.itcCGST || 0))} />
        <InfoRow label="Recorded Purchase SGST" value={formatMoneyAuto((inward.itcSGST || 0))} />
        <InfoRow label="Recorded Purchase IGST" value={formatMoneyAuto((inward.itcIGST || 0))} />
        <InfoRow label="Total Recorded Purchase GST" value={formatMoneyAuto((inward.totalITC || 0))} isBold />
        <InfoRow label="Purchases / notes missing taxable base" value={String((inward.unquantifiedInvoiceBaseAmountCount || 0) + (inward.unquantifiedCreditDebitNoteBaseAmountCount || 0))} />
      </View>

      <View style={[styles.netBox, netPayable >= 0 ? styles.netBoxPositive : styles.netBoxNegative]}>
        <InfoRow label="Indicative Difference (Outward Tax - Recorded Purchase GST)" value={formatMoney(netPayable, { maxDecimals: 3 })} isBold />
      </View>
    </View>
  );
}

function InfoRow({ label, value, isBold }: { label: string; value: string; isBold?: boolean }) {
  const styles = useStyles(createStyles);
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={isBold ? styles.infoValueBold : styles.infoValue}>{value}</Text>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  queueCard: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.lg,
    marginBottom: Spacing.xxl,
    gap: Spacing.xs,
  },
  queueHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.sm, marginBottom: Spacing.xs },
  queueTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  queueMeta: { ...Typography.caption, color: colors.text.muted },
  queueRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44 },
  queueDot: { width: 8, height: 8, borderRadius: Radius.xs },
  queuePeriod: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600', width: 110 },
  queueReturn: { ...Typography.caption, color: colors.text.secondary, width: 64 },
  queueStatus: { ...Typography.caption, fontWeight: '600', flex: 1 },
  queueFootnote: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  tabBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md },
  tabBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  label: { ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' },
  value: { ...Typography.h2, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.xs },
  sectionTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.md },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  statCard: { flex: 1, minWidth: 200, backgroundColor: colors.bg.card, borderRadius: Radius.lg, paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg, borderWidth: 1, borderColor: colors.border },
  statLabel: { ...Typography.eyebrow },
  statValue: { ...Typography.h2, fontWeight: '600', marginTop: Spacing.xs, color: colors.text.primary },
  table: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  tableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, justifyContent: 'center' },
  tableBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'center' },
  tableCell: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, justifyContent: 'center' },
  summaryCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.xxl },
  scroll: { flex: 1 },
  scrollContent: { padding: Spacing.xxl },
  toolbarRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.md, marginBottom: Spacing.xxl },
  tabsShell: { flex: 1, minWidth: 280, backgroundColor: colors.bg.card, borderBottomWidth: 1, borderBottomColor: colors.border },
  monthNav: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.sm, height: 42, gap: Spacing.md },
  navArrow: { padding: Spacing.xs },
  monthLabel: { ...Typography.body, fontWeight: '600', color: colors.text.primary, minWidth: 130, textAlign: 'center' },
  exportRow: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.xxl, flexWrap: 'wrap' },
  exportBtnPrimary: { borderColor: colors.primary, backgroundColor: withAlpha(colors.primary, 0.031) },
  exportBtnSuccess: { borderColor: colors.success, backgroundColor: withAlpha(colors.success, 0.031) },
  exportBtnTextPrimary: { ...Typography.bodySm, fontWeight: '600', color: colors.primary },
  exportBtnTextSuccess: { ...Typography.bodySm, fontWeight: '600', color: colors.success },
  statusCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, marginBottom: Spacing.xxl, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.md },
  statusMain: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  statusIcon: { width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: withAlpha(colors.warning, 0.082), alignItems: 'center', justifyContent: 'center' },
  statusIconMuted: { backgroundColor: colors.border },
  statusBody: { flex: 1 },
  statusTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  statusMeta: { ...Typography.caption, color: colors.text.muted, marginTop: 1 },
  statusWarning: { ...Typography.caption, color: colors.warning, marginTop: 3, fontWeight: '600' },
  receiptChip: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: withAlpha(colors.primary, 0.082), paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.xs },
  receiptChipText: { ...Typography.caption, color: colors.primary },
  receiptEmpty: { backgroundColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.xs },
  receiptEmptyText: { ...Typography.caption, color: colors.text.muted },
  recordArnBtn: { backgroundColor: colors.primary, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  recordArnText: { ...Typography.caption, color: colors.onPrimary },
  modalBody: { padding: Spacing.xxl },
  noticeBox: { padding: Spacing.md, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.warning, backgroundColor: withAlpha(colors.warning, 0.063), marginBottom: Spacing.lg },
  noticeTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  noticeText: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  modalLabel: { ...Typography.caption, color: colors.text.muted, fontWeight: '600', marginBottom: Spacing.xs },
  modalPeriod: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.lg },
  fieldLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.xs },
  modalInput: { ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, padding: Spacing.md, color: colors.text.primary },
  receiptRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.secondary, padding: Spacing.md, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.lg },
  receiptName: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600', flex: 1 },
  attachBtn: { height: 45, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.primary, 0.02), marginBottom: Spacing.lg },
  attachBtnText: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },
  cellWrap: { flex: 1, paddingVertical: Spacing.md, justifyContent: 'center' },
  tableCellStrong: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  statRow: { flexDirection: 'row', gap: Spacing.md, flexWrap: 'wrap', marginBottom: Spacing.xxl },
  statCardPrimary: { backgroundColor: withAlpha(colors.primary, 0.063), borderColor: withAlpha(colors.primary, 0.188) },
  statCardInfo: { backgroundColor: withAlpha(colors.info, 0.063), borderColor: withAlpha(colors.info, 0.188) },
  statCardSuccess: { backgroundColor: withAlpha(colors.success, 0.063), borderColor: withAlpha(colors.success, 0.188) },
  statLabelPrimary: { color: colors.primary },
  statLabelInfo: { color: colors.info },
  statLabelSuccess: { color: colors.success },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  table9bBadge: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, borderRadius: Radius.md, backgroundColor: withAlpha(colors.primary, 0.082) },
  table9bBadgeText: { ...Typography.caption, color: colors.primary },
  noteRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.lg, marginTop: Spacing.xs },
  noteCount: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  valueDanger: { color: colors.danger },
  valueSuccess: { color: colors.success },
  valuePrimary: { color: colors.primary },
  blockSpacer: { marginBottom: Spacing.xxl },
  stackLg: { gap: Spacing.xxl },
  cardTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.md },
  netBox: { padding: Spacing.xxl, borderRadius: Radius.lg, borderWidth: 1 },
  netBoxPositive: { backgroundColor: withAlpha(colors.warning, 0.082), borderColor: colors.warning },
  netBoxNegative: { backgroundColor: withAlpha(colors.success, 0.082), borderColor: colors.success },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  infoLabel: { ...Typography.bodySm, color: colors.text.secondary },
  infoValue: { color: colors.text.primary, fontWeight: '600', fontSize: Typography.bodySm.fontSize },
  infoValueBold: { color: colors.text.primary, fontWeight: '600', fontSize: Typography.body.fontSize },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1
  },
});

export default GstReturnsPage;
