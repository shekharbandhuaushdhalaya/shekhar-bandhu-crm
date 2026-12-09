import React from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppText as Text } from '../../../components/AppText';
import { Typography } from '../../../constants/theme';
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
    <View style={{ marginTop: 14, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card }}>
      <Text style={{ ...Typography.bodySm, fontWeight: '800', color: colors.text.primary, marginBottom: 8 }}>{title}</Text>
      {children}
    </View>
  );
  const Line = ({ label, value }: { label: string; value: any }) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 }}>
      <Text style={{ ...Typography.caption, color: colors.text.secondary, flex: 1 }}>{label}</Text>
      <Text style={{ ...Typography.caption, color: colors.text.primary, fontWeight: '700', flex: 1, textAlign: 'right' }}>{String(value ?? '—')}</Text>
    </View>
  );
  const lifecycle = data?.lifecycle || {};
  const quality = data?.qualityEvidence || {};
  const trace = data?.traceability || {};
  const blockers = data?.releaseReadiness?.blockers || [];
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#0008', justifyContent: 'center', padding: 14 }}>
        <View style={{ maxHeight: '92%', borderRadius: 16, backgroundColor: colors.bg.card, padding: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text.primary }}>Batch Lifecycle Cockpit</Text>
              <Text style={{ ...Typography.caption, color: colors.text.secondary }}>{data?.batch?.batchNo || 'Batch evidence'}</Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close batch lifecycle cockpit" onPress={onClose} style={{ padding: 8 }}>
              <Ionicons name="close" size={22} color={colors.text.primary} />
            </TouchableOpacity>
          </View>
          <ScrollView showsVerticalScrollIndicator>
            {loading ? <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginTop: 18 }}>Loading lifecycle evidence…</Text> : !data ? (
              <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginTop: 18 }}>No batch evidence is available.</Text>
            ) : (
              <>
                <Section title="Batch and production">
                  <Line label="Product" value={data.batch?.product?.name || data.batch?.product?.sku || '—'} />
                  <Line label="Status" value={data.batch?.status} />
                  <Line label="Planned / actual yield" value={`${data.batch?.plannedQty ?? '—'} / ${data.batch?.actualYieldQty ?? '—'}`} />
                  <Line label="Manufactured / expiry" value={`${data.batch?.mfgDate ? new Date(data.batch.mfgDate).toLocaleDateString('en-IN') : '—'} / ${data.batch?.expiryDate ? new Date(data.batch.expiryDate).toLocaleDateString('en-IN') : '—'}`} />
                  <Line label="BMR pre-approval" value={lifecycle.bmr?.approved ? 'Recorded' : 'Missing'} />
                  <Line label="Stages completed / skipped / pending" value={`${lifecycle.production?.completedStages ?? 0} / ${lifecycle.production?.skippedStages ?? 0} / ${lifecycle.production?.pendingStages ?? 0}`} />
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
                  <Line label="Linked challans / dispatch documents" value={trace.dispatchDocuments?.length ?? 0} />
                  {(trace.dispatchDocuments || []).map((item: any) => <Text key={item.id} style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 3 }}>{item.challanNo} · {item.type} · {item.status} · {item.inventoryPostingStatus}</Text>)}
                  <Line label="Physical dispatches / sale invoices" value={`${trace.physicalDispatches?.length ?? 0} / ${trace.saleInvoices?.length ?? 0}`} />
                  {(trace.physicalDispatches || []).map((item: any) => <Text key={item.id} style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 3 }}>{item.dispatchNo} · {item.status} · {item.customerName} · {item.invoiceNo || item.challanNo}</Text>)}
                  {(trace.saleInvoices || []).map((item: any) => <Text key={item.id} style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 3 }}>{item.invoiceNo} · {item.status} · {item.customerName} · ₹{Number(item.amount || 0).toFixed(2)}</Text>)}
                </Section>
                <Section title="Release evidence review">
                  <Text style={{ ...Typography.caption, color: colors.text.secondary, marginBottom: 8 }}>This is a read-only evidence snapshot. It does not authorise release; the controlled release workflow revalidates all requirements.</Text>
                  {blockers.length ? blockers.map((item: string) => <Text key={item} style={{ ...Typography.caption, color: colors.danger, marginTop: 3 }}>• {item.replace(/_/g, ' ')}</Text>) : <Text style={{ ...Typography.caption, color: colors.success }}>No snapshot blockers were returned. Complete the controlled QA release workflow.</Text>}
                </Section>
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

export default BatchLifecycleCockpitModal;
