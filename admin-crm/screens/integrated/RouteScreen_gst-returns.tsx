import { formatDate } from '../../utils/format';
import { AppModal } from '../../components/AppModal';
import { WorkspaceTabs, EmptyState } from '../../components/WorkspacePrimitives';
import { TableSkeleton } from '../../components/TableSkeleton';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, Linking, Platform, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography, withAlpha, Semibold } from '../../constants/theme';
import { api, getApiBaseUrl, GstFilingQueueRow, GstFilingStatus, Gstr1Summary, Gstr3bSummary } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { InlineAlert } from '../../components/InlineAlert'
import { FormField } from '../../components/FormField'
import { Gstr1View, Gstr3bView } from '../../features/gst/returns/GstrViews';

function GstReturnsPage() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const [view, setView] = useState<'gstr1' | 'gstr3b'>('gstr1');
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState<Gstr1Summary | Gstr3bSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [filingSaving, setFilingSaving] = useState(false);
  const fetchRequestRef = useRef(0);
  const [filingStatus, setFilingStatus] = useState<GstFilingStatus | null>(null);
  const [arnModalVisible, setArnModalVisible] = useState(false);
  const [arnInput, setArnInput] = useState('');
  const [acknowledgementUrl, setAcknowledgementUrl] = useState('');
  const [queue, setQueue] = useState<GstFilingQueueRow[]>([]);
  const [queueError, setQueueError] = useState('');

  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const filing = filingStatus?.filing;
  const filingRecorded = Boolean(filingStatus?.evidenceRecorded || filingStatus?.filed);

  const fetchData = useCallback(async () => {
    const requestId = ++fetchRequestRef.current;
    try {
      setLoading(true);
      setLoadError('');
      api.clearCache();
      const res = view === 'gstr1'
        ? await api.getGstReturn('gstr1', month, year)
        : await api.getGstReturn('gstr3b', month, year);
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
            <View style={[styles.statusIcon, !filingRecorded && styles.statusIconMuted]}>
              <Ionicons name="alert-circle" size={20} color={colors.warning} />
            </View>
            <View style={styles.statusBody}>
              <Text style={styles.statusTitle}>
                {filingRecorded ? 'FILING EVIDENCE RECORDED' : 'NO FILING EVIDENCE RECORDED'}
              </Text>
              {filingRecorded ? (
                <>
                  <Text style={styles.statusMeta}>
                    ARN: {filing?.arn} | Recorded: {formatDate(filing?.filedDate)} by {filing?.filedBy}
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
          
          {filingRecorded ? (
            filing && filing.supportingDocuments.length > 0 ? (
              <TouchableOpacity 
                style={styles.receiptChip}
                onPress={() => Platform.OS === 'web' ? window.open(filing.supportingDocuments[0].url, '_blank') : Linking.openURL(filing.supportingDocuments[0].url).catch(() => showToast('Unable to open the receipt.', 'error'))}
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
        ) : data && 'b2b' in data ? (
          <Gstr1View data={data} />
        ) : data ? (
          <Gstr3bView data={data} />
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
  queueTitle: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  queueMeta: { ...Typography.caption, color: colors.text.muted },
  queueRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44 },
  queueDot: { width: 8, height: 8, borderRadius: Radius.xs },
  queuePeriod: { ...Typography.bodySm, color: colors.text.primary, ...Semibold, width: 110 },
  queueReturn: { ...Typography.caption, color: colors.text.secondary, width: 64 },
 queueStatus: { ...Typography.caption, flex: 1 },
  queueFootnote: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  tabBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md },
  tabBtnText: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  table: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  tableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, justifyContent: 'center' },
  tableBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'center' },
  tableCell: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, justifyContent: 'center' },
  scroll: { flex: 1 },
  scrollContent: { padding: Spacing.xxl },
  toolbarRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.md, marginBottom: Spacing.xxl },
  tabsShell: { flex: 1, minWidth: 280, backgroundColor: colors.bg.card, borderBottomWidth: 1, borderBottomColor: colors.border },
  monthNav: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.sm, height: 42, gap: Spacing.md },
  navArrow: { padding: Spacing.xs },
  monthLabel: { ...Typography.body, ...Semibold, color: colors.text.primary, minWidth: 130, textAlign: 'center' },
  exportRow: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.xxl, flexWrap: 'wrap' },
  exportBtnPrimary: { borderColor: colors.primary, backgroundColor: withAlpha(colors.primary, 0.031) },
  exportBtnSuccess: { borderColor: colors.success, backgroundColor: withAlpha(colors.success, 0.031) },
  exportBtnTextPrimary: { ...Typography.bodySm, ...Semibold, color: colors.primary },
  exportBtnTextSuccess: { ...Typography.bodySm, ...Semibold, color: colors.success },
  statusCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, marginBottom: Spacing.xxl, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.md },
  statusMain: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  statusIcon: { width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: withAlpha(colors.warning, 0.082), alignItems: 'center', justifyContent: 'center' },
  statusIconMuted: { backgroundColor: colors.border },
  statusBody: { flex: 1 },
  statusTitle: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  statusMeta: { ...Typography.caption, color: colors.text.muted, marginTop: 1 },
 statusWarning: { ...Typography.caption, color: colors.warning, marginTop: 3 },
  receiptChip: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: withAlpha(colors.primary, 0.082), paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.xs },
  receiptChipText: { ...Typography.caption, color: colors.primary },
  receiptEmpty: { backgroundColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.xs },
  receiptEmptyText: { ...Typography.caption, color: colors.text.muted },
  recordArnBtn: { backgroundColor: colors.primary, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  recordArnText: { ...Typography.caption, color: colors.onPrimary },
  modalBody: { padding: Spacing.xxl },
  noticeBox: { padding: Spacing.md, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.warning, backgroundColor: withAlpha(colors.warning, 0.063), marginBottom: Spacing.lg },
  noticeTitle: { ...Typography.bodySm, color: colors.text.primary, ...Semibold },
  noticeText: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
 modalLabel: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.xs },
  modalPeriod: { ...Typography.h3, ...Semibold, color: colors.text.primary, marginBottom: Spacing.lg },
  fieldLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.primary, marginBottom: Spacing.xs },
  modalInput: { ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, padding: Spacing.md, color: colors.text.primary },
  receiptRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.secondary, padding: Spacing.md, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.lg },
  receiptName: { ...Typography.bodySm, color: colors.text.primary, ...Semibold, flex: 1 },
  attachBtn: { height: 45, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.primary, 0.02), marginBottom: Spacing.lg },
  attachBtnText: { ...Typography.bodySm, color: colors.primary, ...Semibold },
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
