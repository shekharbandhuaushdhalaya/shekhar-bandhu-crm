import { formatDate, formatMoney, formatMoneyAuto, formatNumber } from '../../utils/format';
import { AppModal } from '../../components/AppModal';
import { DataTable, Column } from '../../components/DataTable';
import { WorkspaceLoading, WorkspaceTabs } from '../../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, Linking, Platform, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography } from '../../constants/theme';
import { api, getApiBaseUrl, GstFilingQueueRow } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { InlineAlert } from '../../components/InlineAlert'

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

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: Spacing.lg }} refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchData} tintColor={colors.primary} />}>
        {/* Top Controls: Return Type Tabs & Month Navigation */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.compact, marginBottom: Spacing.lg }}>
          {/* Shared return-type navigation */}
          <View style={{ flex: 1, minWidth: 280, backgroundColor: colors.bg.card, borderBottomWidth: 1, borderBottomColor: colors.border }}>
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
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.sm, height: 42, gap: Spacing.compact }}>
            <TouchableOpacity onPress={handlePrevMonth} style={{ padding: Spacing.xs }} accessibilityLabel="Back" accessibilityRole="button">
              <Ionicons name="chevron-back" size={18} color={colors.primary} />
            </TouchableOpacity>
            <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary, minWidth: 130, textAlign: 'center' }}>
              {months[month - 1]} {year}
            </Text>
            <TouchableOpacity onPress={handleNextMonth} style={{ padding: Spacing.xs }} accessibilityLabel="Next" accessibilityRole="button">
              <Ionicons name="chevron-forward" size={18} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Export Utility Row */}
        <View style={{ flexDirection: 'row', gap: Spacing.snug, marginBottom: Spacing.lg, flexWrap: 'wrap' }}>
          <TouchableOpacity 
            style={[styles.exportBtn, { borderColor: colors.primary, backgroundColor: colors.primary + '08' }]}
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
            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary }}>Download JSON Utility</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.exportBtn, { borderColor: colors.success, backgroundColor: colors.success + '08' }]}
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
            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.success }}>Download CSV / Excel</Text>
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
        <View style={{ backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.md, marginBottom: Spacing.lg, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.compact }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.snug }}>
            <View style={{ width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: filingStatus?.evidenceRecorded || filingStatus?.filed ? colors.warning + '15' : colors.border, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="alert-circle" size={20} color={colors.warning} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
                {filingStatus?.evidenceRecorded || filingStatus?.filed ? 'FILING EVIDENCE RECORDED' : 'NO FILING EVIDENCE RECORDED'}
              </Text>
              {filingStatus?.evidenceRecorded || filingStatus?.filed ? (
                <>
                  <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 1 }}>
                    ARN: {filingStatus.filing.arn} | Recorded: {formatDate(filingStatus.filing.filedDate)} by {filingStatus.filing.filedBy}
                  </Text>
                  <Text style={{ ...Typography.caption, color: colors.warning, marginTop: 3, fontWeight: '600' }}>
                    Not verified against the GST portal. Confirm filing independently on the portal.
                  </Text>
                </>
              ) : (
                <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 1 }}>Record the ARN only after completing the external GST portal filing.</Text>
              )}
            </View>
          </View>
          
          {filingStatus?.evidenceRecorded || filingStatus?.filed ? (
            filingStatus.filing.supportingDocuments?.length > 0 ? (
              <TouchableOpacity 
                style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, backgroundColor: colors.primary + '15', paddingHorizontal: Spacing.snug, paddingVertical: Spacing.tight, borderRadius: Radius.xs }}
                onPress={() => Platform.OS === 'web' ? window.open(filingStatus.filing.supportingDocuments[0].url, '_blank') : Linking.openURL(filingStatus.filing.supportingDocuments[0].url).catch(() => showToast('Unable to open the receipt.', 'error'))}
              >
                <Ionicons name="document-attach" size={13} color={colors.primary} />
                <Text style={{ ...Typography.caption, color: colors.primary }}>View Receipt</Text>
              </TouchableOpacity>
            ) : (
              <View style={{ backgroundColor: colors.border, paddingHorizontal: Spacing.snug, paddingVertical: Spacing.tight, borderRadius: Radius.xs }}>
                <Text style={{ ...Typography.caption, color: colors.text.muted }}>No Receipt Attached</Text>
              </View>
            )
          ) : (
            <TouchableOpacity 
              style={{ backgroundColor: colors.primary, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.tight, borderRadius: Radius.sm, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}
              onPress={() => {
                setArnInput('');
                setAcknowledgementUrl('');
                setArnModalVisible(true);
              }}
            >
              <Ionicons name="checkmark-done" size={13} color={colors.onPrimary} />
              <Text style={{ ...Typography.caption, color: colors.onPrimary }}>Record ARN</Text>
            </TouchableOpacity>
          )}
        </View>

        {loading ? (
          <WorkspaceLoading />
        ) : data && view === 'gstr1' ? (
          <Gstr1View data={data} colors={colors} styles={styles} />
        ) : data && view === 'gstr3b' ? (
          <Gstr3bView data={data} colors={colors} styles={styles} />
        ) : (
          <View style={{ alignItems: 'center', padding: Spacing.xl }}>
            <Ionicons name="alert-circle-outline" size={40} color={colors.text.muted} />
            <Text style={{ color: colors.text.muted, marginTop: Spacing.snug }}>No GST data available for selected period.</Text>
          </View>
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
        <View style={{ padding: Spacing.lg }}>
          <View style={{ padding: Spacing.compact, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.warning, backgroundColor: colors.warning + '10', marginBottom: Spacing.md }}>
            <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>Evidence only — no portal submission or verification</Text>
            <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs }}>Complete the return on the GST portal first. Then record the ARN and attach the portal acknowledgement. This CRM stores the operator's evidence and cannot confirm that the portal accepted the return.</Text>
          </View>
          <Text style={{ ...Typography.caption, color: colors.text.muted, fontWeight: '600', marginBottom: Spacing.xs }}>Period</Text>
          <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.airy }}>{months[month - 1]} {year} - {view.toUpperCase()}</Text>
          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.xs }}>Portal ARN (as shown on GST portal) *</Text>
          <TextInput
            style={{ ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, padding: Spacing.compact, color: colors.text.primary, marginBottom: Spacing.md }}
            placeholder="e.g. AA090726123456F"
            value={arnInput}
            onChangeText={setArnInput}
          />
          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.xs }}>Acknowledgement PDF Receipt (Optional)</Text>
          {acknowledgementUrl ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.secondary, padding: Spacing.compact, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md }}>
              <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600', flex: 1 }} numberOfLines={1}>Filing_Receipt.pdf</Text>
              <TouchableOpacity onPress={() => setAcknowledgementUrl('')}>
                <Ionicons name="trash-outline" size={16} color={colors.danger} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={{ height: 45, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary + '05', marginBottom: Spacing.md }}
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
              <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '600' }}>+ Attach Portal Acknowledgement</Text>
            </TouchableOpacity>
          )}
        </View>
      </AppModal>
    </View>
  );
}

function Gstr1View({ data, colors, styles }: { data: any; colors: any; styles: any }) {
  const totalInvoices = data.totalInvoices || 0;
  const totalTaxable = data.totalTaxableValue || 0;
  const totalGst = data.totalGST || 0;
  const table9B_CN = data.table9B_CreditNotes || {};
  const table9B_DN = data.table9B_DebitNotes || {};

  const columns: Column<any>[] = [
    { key: 'invoiceNo', title: 'Invoice No', width: 140, render: inv => <View style={{ flex: 1, paddingVertical: Spacing.snug, justifyContent: 'center' }}><Text style={[styles.tableCell, { fontWeight: '600' }]}>{inv.invoiceNo}</Text></View> },
    { key: 'customerName', title: 'Customer Name', flex: 2, render: inv => <View style={{ flex: 1, paddingVertical: Spacing.snug, justifyContent: 'center' }}><Text style={styles.tableCell} numberOfLines={1}>{inv.customerName}</Text></View> },
    { key: 'gstin', title: 'GSTIN', width: 140, render: inv => <View style={{ flex: 1, paddingVertical: Spacing.snug, justifyContent: 'center' }}><Text style={[styles.tableCell, { ...Typography.bodySm }]}>{inv.gstin}</Text></View> },
    { key: 'taxable', title: 'Taxable (₹)', width: 120, render: inv => <View style={{ flex: 1, paddingVertical: Spacing.snug, justifyContent: 'center' }}><Text style={styles.tableCell}>₹{formatNumber((inv.taxableValue || 0))}</Text></View> },
    { key: 'cgst', title: 'CGST (₹)', width: 100, render: inv => <View style={{ flex: 1, paddingVertical: Spacing.snug, justifyContent: 'center' }}><Text style={styles.tableCell}>₹{formatNumber((inv.cgst || 0))}</Text></View> },
    { key: 'sgst', title: 'SGST (₹)', width: 100, render: inv => <View style={{ flex: 1, paddingVertical: Spacing.snug, justifyContent: 'center' }}><Text style={styles.tableCell}>₹{formatNumber((inv.sgst || 0))}</Text></View> },
    { key: 'igst', title: 'IGST (₹)', width: 100, render: inv => <View style={{ flex: 1, paddingVertical: Spacing.snug, justifyContent: 'center' }}><Text style={styles.tableCell}>₹{formatNumber((inv.igst || 0))}</Text></View> }
  ];

  return (
    <View>
      {/* Top Stat Summary Cards */}
      <View style={{ flexDirection: 'row', gap: Spacing.compact, flexWrap: 'wrap', marginBottom: Spacing.lg }}>
        <View style={[styles.statCard, { backgroundColor: colors.primary + '10', borderColor: colors.primary + '30' }]}>
          <Text style={[styles.statLabel, { color: colors.primary }]}>Total finalized invoices</Text>
          <Text style={[styles.statValue, { color: colors.text.primary }]}>{totalInvoices}</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: colors.info + '10', borderColor: colors.info + '30' }]}>
          <Text style={[styles.statLabel, { color: colors.info }]}>Net taxable value (after notes)</Text>
          <Text style={[styles.statValue, { color: colors.text.primary }]}>₹{formatNumber(totalTaxable, { minDecimals: 2 })}</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: colors.success + '10', borderColor: colors.success + '30' }]}>
          <Text style={[styles.statLabel, { color: colors.success }]}>Net outward GST</Text>
          <Text style={[styles.statValue, { color: colors.success }]}>₹{formatNumber(totalGst, { minDecimals: 2 })}</Text>
        </View>
      </View>

      {/* Table 9B: Credit / Debit Notes Summary Card */}
      <View style={[styles.summaryCard, { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, marginBottom: Spacing.lg }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm }}>
          <Text style={styles.sectionTitle}>Table 9B: Credit / Debit Notes (Registered & Unregistered)</Text>
          <View style={{ paddingHorizontal: Spacing.snug, paddingVertical: Spacing.xs, borderRadius: Radius.md, backgroundColor: colors.primary + '15' }}>
            <Text style={{ ...Typography.caption, color: colors.primary }}>GSTR-1 Statutory Table 9B</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.md, marginTop: Spacing.xs }}>
          <View>
            <Text style={styles.label}>Credit Notes Issued (-)</Text>
            <Text style={[styles.value, { color: colors.danger }]}>- ₹{formatNumber((table9B_CN.baseAmount || 0))}</Text>
            <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs }}>{table9B_CN.count || 0} Credit Notes</Text>
          </View>
          <View>
            <Text style={styles.label}>Debit Notes Issued (+)</Text>
            <Text style={[styles.value, { color: colors.success }]}>+ ₹{formatNumber((table9B_DN.baseAmount || 0))}</Text>
            <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs }}>{table9B_DN.count || 0} Debit Notes</Text>
          </View>
          <View>
            <Text style={styles.label}>Net Tax Adjustment</Text>
            <Text style={[styles.value, { color: colors.primary }]}>
              ₹{formatNumber(((table9B_DN.cgst + table9B_DN.sgst + table9B_DN.igst) - (table9B_CN.cgst + table9B_CN.sgst + table9B_CN.igst)))}
            </Text>
            <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs }}>Reflected in GSTR-1 & GSTR-3B</Text>
          </View>
        </View>
      </View>

      {/* B2B Table */}
      <View style={{ marginBottom: Spacing.lg }}>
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
        <View style={[styles.summaryCard, { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg }]}>
          <Text style={styles.sectionTitle}>B2C Unregistered Sales Summary</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.md, marginTop: Spacing.sm }}>
            <View>
              <Text style={styles.label}>B2C Invoices Count</Text>
              <Text style={styles.value}>{data.b2c.count || 0}</Text>
            </View>
            <View>
              <Text style={styles.label}>B2C Taxable Value</Text>
              <Text style={styles.value}>₹{formatNumber((data.b2c.totalTaxableValue || 0))}</Text>
            </View>
            <View>
              <Text style={styles.label}>B2C Total GST</Text>
              <Text style={[styles.value, { color: colors.success }]}>₹{formatNumber((data.b2c.totalGST || 0))}</Text>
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
    <View style={{ gap: Spacing.lg }}>
      <View style={[styles.summaryCard, { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg }]}>
        <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.compact }}>3.1 Outward Taxable Supplies (Sales & Notes)</Text>
        <InfoRow label="Net Taxable Base (Gross Sales - Credit Notes + Debit Notes)" value={formatMoneyAuto((outward.taxableValue || 0))} />
        <InfoRow label="Credit Notes Deductions (-)" value={`- ₹${formatNumber((outward.creditNoteDeduction || 0))} (${outward.creditNotesCount || 0} Notes)`} />
        <InfoRow label="Debit Notes Additions (+)" value={`+ ₹${formatNumber((outward.debitNoteAddition || 0))} (${outward.debitNotesCount || 0} Notes)`} />
        <InfoRow label="Net CGST Liability" value={formatMoneyAuto((outward.cgst || 0))} />
        <InfoRow label="Net SGST Liability" value={formatMoneyAuto((outward.sgst || 0))} />
        <InfoRow label="Net IGST Liability" value={formatMoneyAuto((outward.igst || 0))} />
        <InfoRow label="Total Net Output Tax Liability" value={formatMoneyAuto((outward.totalTax || 0))} isBold />
        <InfoRow label="Total Invoices Count" value={String(outward.invoiceCount || 0)} />
        <InfoRow label="Sales / notes missing taxable base" value={String((outward.unquantifiedInvoiceBaseAmountCount || 0) + (outward.unquantifiedCreditDebitNoteBaseAmountCount || 0))} />
      </View>

      <View style={[styles.summaryCard, { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg }]}>
      <View style={{ padding: Spacing.md, marginBottom: Spacing.md, backgroundColor: colors.warning + '12', borderRadius: Radius.md, borderWidth: 1, borderColor: colors.warning }}>
        <Text style={{ ...Typography.bodySm, color: colors.text.primary }}>Purchase GST shown here is recorded invoice tax only. It is not a determination of eligible ITC. Supplier filing status, invoice matching, blocked-credit rules and statutory conditions must be checked separately before any return is prepared or filed.</Text>
      </View>
        <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.compact }}>4. Recorded Purchase GST (Eligibility Not Verified)</Text>
        <InfoRow label="Total Inward Taxable Value" value={formatMoneyAuto((inward.taxableValue || 0))} />
        <InfoRow label="Recorded Purchase CGST" value={formatMoneyAuto((inward.itcCGST || 0))} />
        <InfoRow label="Recorded Purchase SGST" value={formatMoneyAuto((inward.itcSGST || 0))} />
        <InfoRow label="Recorded Purchase IGST" value={formatMoneyAuto((inward.itcIGST || 0))} />
        <InfoRow label="Total Recorded Purchase GST" value={formatMoneyAuto((inward.totalITC || 0))} isBold />
        <InfoRow label="Purchases / notes missing taxable base" value={String((inward.unquantifiedInvoiceBaseAmountCount || 0) + (inward.unquantifiedCreditDebitNoteBaseAmountCount || 0))} />
      </View>

      <View style={{ padding: Spacing.lg, backgroundColor: netPayable >= 0 ? colors.warning + '15' : colors.success + '15', borderRadius: Radius.lg, borderWidth: 1, borderColor: netPayable >= 0 ? colors.warning : colors.success }}>
        <InfoRow label="Indicative Difference (Outward Tax - Recorded Purchase GST)" value={formatMoney(netPayable, { maxDecimals: 3 })} isBold />
      </View>
    </View>
  );
}

function InfoRow({ label, value, isBold }: { label: string; value: string; isBold?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.tight, borderBottomWidth: 1, borderBottomColor: colors.border + '40' }}>
      <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>{label}</Text>
      <Text style={{ color: colors.text.primary, fontWeight: isBold ? '800' : '600', fontSize: isBold ? Typography.body.fontSize : Typography.bodySm.fontSize }}>{value}</Text>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  queueCard: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
    gap: Spacing.xs,
  },
  queueHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.sm, marginBottom: Spacing.xs },
  queueTitle: { ...Typography.bodySm, fontWeight: '700', color: colors.text.primary },
  queueMeta: { ...Typography.caption, color: colors.text.muted },
  queueRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44 },
  queueDot: { width: 8, height: 8, borderRadius: 4 },
  queuePeriod: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600', width: 110 },
  queueReturn: { ...Typography.caption, color: colors.text.secondary, width: 64 },
  queueStatus: { ...Typography.caption, fontWeight: '600', flex: 1 },
  queueFootnote: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  tabBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md },
  tabBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  label: { ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' },
  value: { ...Typography.h2, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.xs },
  sectionTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.compact },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.airy, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  statCard: { flex: 1, minWidth: 200, backgroundColor: colors.bg.card, borderRadius: Radius.lg, paddingVertical: Spacing.compact, paddingHorizontal: Spacing.md, borderWidth: 1, borderColor: colors.border },
  statLabel: { ...Typography.eyebrow },
  statValue: { ...Typography.h2, fontWeight: '600', marginTop: Spacing.xs },
  table: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  tableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.compact, justifyContent: 'center' },
  tableBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'center' },
  tableCell: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.compact, justifyContent: 'center' },
  summaryCard: { padding: Spacing.md },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.tight,
    paddingHorizontal: Spacing.compact,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1
  },
});

export default GstReturnsPage;
