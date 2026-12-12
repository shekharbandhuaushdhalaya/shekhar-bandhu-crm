import { formatDate, formatMoney } from '../../../utils/format';
import React from 'react';
import { View } from 'react-native';
import { AppModal } from '../../../components/AppModal';
import { AppText as Text } from '../../../components/AppText';
import { Typography, Radius, Spacing } from '../../../constants/theme';
import { useTheme } from '../../../utils/themeContext';

interface Props {
  visible: boolean;
  loading: boolean;
  data: any;
  onClose: () => void;
}

const BatchLifecycleCockpitModal = ({ visible, loading, data, onClose }: Props) => {
  const { colors } = useTheme();
  const Section = ({ title, children }: any) => (
    <View style={{ marginTop: Spacing.airy, padding: Spacing.compact, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card }}>
      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm }}>{title}</Text>
      {children}
    </View>
  );
  const Line = ({ label, value }: { label: string; value: any }) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.compact, paddingVertical: Spacing.xs }}>
      <Text style={{ ...Typography.caption, color: colors.text.secondary, flex: 1 }}>{label}</Text>
      <Text style={{ ...Typography.caption, color: colors.text.primary, fontWeight: '600', flex: 1, textAlign: 'right' }}>{String(value ?? '—')}</Text>
    </View>
  );
  const lifecycle = data?.lifecycle || {};
  const quality = data?.qualityEvidence || {};
  const trace = data?.traceability || {};
  const blockers = data?.releaseReadiness?.blockers || [];
  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Batch Lifecycle Cockpit"
      subtitle={data?.batch?.batchNo || 'Connected manufacturing evidence'}
      size="lg"
      loading={loading}
    >
      {loading ? <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.md }}>Loading lifecycle evidence…</Text> : !data ? (
        <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.md }}>No batch evidence is available.</Text>
      ) : (
        <View style={{ paddingBottom: Spacing.compact }}>
          <Section title="Batch and production">
            <Line label="Product" value={data.batch?.product?.name || data.batch?.product?.sku || '—'} />
            <Line label="Status" value={data.batch?.status} />
            <Line label="Planned / actual yield" value={`${data.batch?.plannedQty ?? '—'} / ${data.batch?.actualYieldQty ?? '—'}`} />
            <Line label="Manufactured / expiry" value={`${data.batch?.mfgDate ? formatDate(data.batch.mfgDate) : '—'} / ${data.batch?.expiryDate ? formatDate(data.batch.expiryDate) : '—'}`} />
            <Line label="BMR pre-approval" value={lifecycle.bmr?.approved ? 'Recorded' : 'Missing'} />
            <Line label="Manufacturing stages completed / skipped / pending / failed" value={`${lifecycle.production?.completedStages ?? 0} / ${lifecycle.production?.skippedStages ?? 0} / ${lifecycle.production?.pendingStages ?? 0} / ${lifecycle.production?.failedStages ?? 0}`} />
            <Line label="Separate QC stage" value={lifecycle.production?.qcStageStatus || "not recorded"} />
          </Section>
          <Section title="QC, QA and market release">
            <Line label="QC status" value={lifecycle.qc?.status} />
            <Line label="QC specification version" value={lifecycle.qc?.specificationVersion || '—'} />
            <Line label="Mandatory QC tests missing" value={lifecycle.qc?.missingTests?.length ?? 0} />
            <Line label="Failed latest tests" value={lifecycle.qc?.failedTestCount ?? 0} />
            <Line label="Independent QA disposition" value={lifecycle.qa?.approved ? 'Approved' : 'Pending'} />
            <Line label="Market release" value={lifecycle.marketRelease?.released ? 'Released' : 'Not released'} />
            <Line label="Batch QR" value={lifecycle.qr?.revoked ? 'Revoked' : lifecycle.qr?.issued ? 'Issued' : 'Not issued'} />
          </Section>
          <Section title="Quality evidence">
            {(quality.lineClearances || []).map((item: any) => <Line key={item.phase} label={`Line clearance: ${item.phase}`} value={item.complete ? 'Verified' : 'Incomplete'} />)}
            <Line label="Material dispensing verified / total" value={`${quality.dispensing?.verified ?? 0} / ${quality.dispensing?.total ?? 0}`} />
            <Line label="Valid retention samples" value={quality.retentionSamples?.currentlyValid ?? 0} />
            <Line label="Open deviations / CAPA" value={quality.openDeviations?.length ?? 0} />
            <Line label="Recall records" value={quality.recalls?.length ?? 0} />
            {(quality.openDeviations || []).map((item: any) => <Text key={item.id} style={{ ...Typography.caption, color: colors.danger, marginTop: 3 }}>{item.deviationNo || item.id}: {item.status} · {item.description}</Text>)}
            {(quality.recalls || []).map((item: any) => <Text key={item.id} style={{ ...Typography.caption, color: colors.danger, marginTop: 3 }}>{item.recallNo}: {item.status} · {item.severity}</Text>)}
          </Section>
          <Section title="Material and distribution traceability">
            <Line label="Consumed / reserved material lots" value={`${trace.consumedMaterialLots ?? 0} / ${trace.reservedMaterialLots ?? 0}`} />
            <Line label="Finished stock entries / quantity (boxes)" value={`${trace.finishedStock?.entryCount ?? 0} / ${trace.finishedStock?.quantityBoxes ?? 0}`} />
            <Line label="Stock entries still blocked" value={trace.finishedStock?.blockedEntryCount ?? 0} />
            <Line label="Linked production/sale challans" value={trace.dispatchDocuments?.length ?? 0} />
            {(trace.dispatchDocuments || []).map((item: any) => <Text key={item.id} style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 3 }}>{item.challanNo} · {item.type} · {item.status} · {item.inventoryPostingStatus}</Text>)}
            <Line label="Physical dispatches / sale invoices" value={`${trace.physicalDispatches?.length ?? 0} / ${trace.saleInvoices?.length ?? 0}`} />
            {(trace.physicalDispatches || []).map((item: any) => <Text key={item.id} style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 3 }}>{item.dispatchNo} · {item.status} · {item.customerName} · {item.invoiceNo || item.challanNo}</Text>)}
            {(trace.saleInvoices || []).map((item: any) => <Text key={item.id} style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 3 }}>{item.invoiceNo} · {item.status} · {item.customerName} · {formatMoney(Number(item.amount || 0))}</Text>)}
          </Section>
          <Section title="Release evidence review">
            <Text style={{ ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.sm }}>This is a read-only evidence snapshot. It does not authorise release; the controlled release workflow revalidates all requirements.</Text>
            {blockers.length ? blockers.map((item: string) => <Text key={item} style={{ ...Typography.caption, color: colors.danger, marginTop: 3 }}>• {item.replace(/_/g, ' ')}</Text>) : <Text style={{ ...Typography.caption, color: colors.success }}>No snapshot blockers were returned. Complete the controlled QA release workflow.</Text>}
          </Section>
        </View>
      )}
    </AppModal>
  );
};

export default BatchLifecycleCockpitModal;
