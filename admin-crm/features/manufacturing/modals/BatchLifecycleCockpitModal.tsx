import { formatDate } from '../../../utils/format';
import React from 'react';
import { View } from 'react-native';
import { AppModal } from '../../../components/AppModal';
import { AppText as Text } from '../../../components/AppText';
import { useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import { populated } from '../../../utils/api/refs';
import type { BatchLifecycleCockpit } from '../../../utils/api';
import { Money } from '../../../components/Money';

interface Props {
  visible: boolean;
  loading: boolean;
  data: BatchLifecycleCockpit | null;
  onClose: () => void;
}

const BatchLifecycleCockpitModal = ({ visible, loading, data, onClose }: Props) => {
  const styles = useStyles(createStyles);
  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Batch lifecycle cockpit"
      subtitle={data?.batch.batchNo || 'Connected manufacturing evidence'}
      size="lg"
      loading={loading}
    >
      {loading ? (
        <Text style={styles.cockpitNote}>Loading lifecycle evidence…</Text>
      ) : !data ? (
        <Text style={styles.cockpitNote}>No batch evidence is available.</Text>
      ) : (
        <CockpitBody data={data} />
      )}
    </AppModal>
  );
};

// Hoisted out of CockpitBody: a component declared inside a render is a new type on
// every pass, so React remounts it and the two dozen rows lose their identity.
const Section = ({ title, children }: { title: string; children: React.ReactNode }) => {
  const styles = useStyles(createStyles);
  return (
    <View style={styles.cockpitSection}>
      <Text style={styles.cockpitSectionTitle}>{title}</Text>
      {children}
    </View>
  );
};

const Line = ({ label, value }: { label: string; value: string | number | boolean | null }) => {
  const styles = useStyles(createStyles);
  return (
    <View style={styles.compactCockpitLine}>
      <Text style={styles.cockpitLineLabel}>{label}</Text>
      <Text style={styles.cockpitLineValue}>{String(value ?? '—')}</Text>
    </View>
  );
};

const CockpitBody = ({ data }: { data: BatchLifecycleCockpit }) => {
  const styles = useStyles(createStyles);
  const { lifecycle, qualityEvidence: quality, traceability: trace, releaseReadiness } = data;
  const blockers = releaseReadiness.blockers;
  const product = populated(data.batch.product);

  return (
    <View style={styles.cockpitBody}>
      <Section title="Batch and production">
        <Line label="Product" value={product?.name || product?.sku || '—'} />
        <Line label="Status" value={data.batch.status} />
        <Line label="Planned / actual yield" value={`${data.batch.plannedQty ?? '—'} / ${data.batch.actualYieldQty ?? '—'}`} />
        <Line label="Manufactured / expiry" value={`${data.batch.mfgDate ? formatDate(data.batch.mfgDate) : '—'} / ${data.batch.expiryDate ? formatDate(data.batch.expiryDate) : '—'}`} />
        <Line label="BMR pre-approval" value={lifecycle.bmr.approved ? 'Recorded' : 'Missing'} />
        <Line label="Manufacturing stages completed / skipped / pending / failed" value={`${lifecycle.production.completedStages} / ${lifecycle.production.skippedStages} / ${lifecycle.production.pendingStages} / ${lifecycle.production.failedStages}`} />
        <Line label="Separate QC stage" value={lifecycle.production.qcStageStatus || 'not recorded'} />
      </Section>
      <Section title="QC, QA and market release">
        <Line label="QC status" value={lifecycle.qc.status} />
        <Line label="QC specification version" value={lifecycle.qc.specificationVersion || '—'} />
        <Line label="Mandatory QC tests missing" value={lifecycle.qc.missingTests.length} />
        <Line label="Failed latest tests" value={lifecycle.qc.failedTestCount} />
        <Line label="Independent QA disposition" value={lifecycle.qa.approved ? 'Approved' : 'Pending'} />
        <Line label="Market release" value={lifecycle.marketRelease.released ? 'Released' : 'Not released'} />
        <Line label="Batch QR" value={lifecycle.qr.revoked ? 'Revoked' : lifecycle.qr.issued ? 'Issued' : 'Not issued'} />
      </Section>
      <Section title="Quality evidence">
        {quality.lineClearances.map((item) => <Line key={item.phase} label={`Line clearance: ${item.phase}`} value={item.complete ? 'Verified' : 'Incomplete'} />)}
        <Line label="Material dispensing verified / total" value={`${quality.dispensing.verified} / ${quality.dispensing.total}`} />
        <Line label="Valid retention samples" value={quality.retentionSamples.currentlyValid} />
        <Line label="Open deviations / CAPA" value={quality.openDeviations.length} />
        <Line label="Recall records" value={quality.recalls.length} />
        {quality.openDeviations.map((item) => <Text key={item.id} style={styles.cockpitAlert}>{item.deviationNo || item.id}: {item.status} · {item.description}</Text>)}
        {quality.recalls.map((item) => <Text key={item.id} style={styles.cockpitAlert}>{item.recallNo}: {item.status} · {item.severity}</Text>)}
      </Section>
      <Section title="Material and distribution traceability">
        <Line label="Consumed / reserved material lots" value={`${trace.consumedMaterialLots} / ${trace.reservedMaterialLots}`} />
        <Line label="Finished stock entries / quantity (boxes)" value={`${trace.finishedStock.entryCount} / ${trace.finishedStock.quantityBoxes}`} />
        <Line label="Stock entries still blocked" value={trace.finishedStock.blockedEntryCount} />
        <Line label="Linked production/sale challans" value={trace.dispatchDocuments.length} />
        {trace.dispatchDocuments.map((item) => <Text key={item.id} style={styles.cockpitMuted}>{item.challanNo} · {item.type} · {item.status} · {item.inventoryPostingStatus}</Text>)}
        <Line label="Physical dispatches / sale invoices" value={`${trace.physicalDispatches.length} / ${trace.saleInvoices.length}`} />
        {trace.physicalDispatches.map((item) => <Text key={item.id} style={styles.cockpitMuted}>{item.dispatchNo} · {item.status} · {item.customerName} · {item.invoiceNo || item.challanNo}</Text>)}
        {trace.saleInvoices.map((item) => <Text key={item.id} style={styles.cockpitMuted}>{item.invoiceNo} · {item.status} · {item.customerName} · <Money value={Number(item.amount || 0)} /></Text>)}
      </Section>
      <Section title="Release evidence review">
        <Text style={styles.cockpitHint}>This is a read-only evidence snapshot. It does not authorise release; the controlled release workflow revalidates all requirements.</Text>
        {blockers.length ? blockers.map((item) => <Text key={item} style={styles.cockpitAlert}>• {item.replace(/_/g, ' ')}</Text>) : <Text style={styles.cockpitOk}>No snapshot blockers were returned. Complete the controlled QA release workflow.</Text>}
      </Section>
    </View>
  );
};

export default BatchLifecycleCockpitModal;
