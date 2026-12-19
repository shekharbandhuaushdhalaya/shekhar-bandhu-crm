import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { AppModal } from '../../../components/AppModal';
import { StatusPill } from '../../../components/WorkspacePrimitives';
import { FilterChipGroup, type FilterChipOption } from '../../../components/FilterChip';
import { AppText as Text } from '../../../components/AppText';
import { api, BatchProduction, ProductQualitySpecification } from '../../../utils/api';
import { useAuth } from '../../../utils/auth';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { usePermission } from '../../../utils/permissions';
import { useToast } from '../../../utils/ToastContext';
import { LightColors, Radius, Spacing, Typography, Semibold } from '../../../constants/theme';
import { rowKey } from '../../../utils/listKey';
import { messageOf } from '../../../utils/errorMessage';
import { useLatestRef } from '../../../utils/useLatestRef';

type TestValue = { result: string; status: 'pass' | 'fail'; remarks: string };
interface Props { visible: boolean; batch: BatchProduction | null; onClose: () => void; onCompleted: () => void; }

const PASS_FAIL_OPTIONS: FilterChipOption<'pass' | 'fail'>[] = [
  { id: 'pass', label: 'Pass', tone: 'success' },
  { id: 'fail', label: 'Fail', tone: 'danger' },
];

export default function FinishedProductQcModal({ visible, batch, onClose, onCompleted }: Props) {
  const { colors } = useTheme();
  const perm = usePermission();
  const styles = useStyles(createStyles);
  const { user } = useAuth();
  const { showToast } = useToast();
  const [specifications, setSpecifications] = useState<ProductQualitySpecification[]>([]);
  const [selectedSpecId, setSelectedSpecId] = useState('');
  const [values, setValues] = useState<Record<string, TestValue>>({});
  const [qaNotes, setQaNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');

  const linkedProduct = batch?.productId;
  const productId = typeof linkedProduct === 'object' ? linkedProduct._id : linkedProduct;
  const productName = typeof linkedProduct === 'object' ? linkedProduct.name : undefined;
  // Triggered by the batch id; the spec is read off the latest batch object.
  const batchRef = useLatestRef(batch);
  useEffect(() => {
    if (!visible || !batchRef.current || !productId) return;
    let active = true;
    setLoading(true);
    setLoadError('');
    api.getQualitySpecifications(productId).then((result) => {
      if (!active) return;
      const approved = (Array.isArray(result) ? result : []).filter(spec => spec.status === 'approved');
      setSpecifications(approved);
      setSelectedSpecId(batchRef.current?.qcSpecificationId || approved[0]?._id || '');
      setQaNotes('');
      setValues({});
    }).catch((err: unknown) => {
      if (active) setLoadError(messageOf(err, 'Unable to load approved product quality specifications'));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [visible, batch?._id, productId, batchRef]);

  const specification = specifications.find(spec => String(spec._id) === String(selectedSpecId));
  const latestResults = useMemo(() => {
    const map = new Map<string, NonNullable<BatchProduction['qcTests']>[number]>();
    for (const test of (batch?.qcTests || [])) map.set(String(test.code || '').trim().toLowerCase(), test);
    return map;
  }, [batch?.qcTests]);
  const availableTests = (specification?.tests || []).filter((test) => {
    const previous = latestResults.get(String(test.code || '').trim().toLowerCase());
    return !previous || String(previous.status || '').toLowerCase() === 'fail';
  });
  const mode = batch?.qcStatus === 'pending_qa_review' ? 'qa' : batch?.qcStatus === 'approved' ? 'release' : 'tests';
  const sameAnalyst = Boolean(batch?.qcPassedByUser && String(batch.qcPassedByUser) === String(user?.id || ''));

  const updateValue = (code: string, key: 'result' | 'status' | 'remarks', value: string) => {
    setValues(prev => ({
      ...prev,
      [code]: { ...(prev[code] || { result: '', status: 'pass', remarks: '' }), [key]: value } as TestValue
    }));
  };

  const submitTests = async () => {
    if (!batch) return;
    if (!specification) { showToast('Select an approved product-specific quality specification.', 'error'); return; }
    const tests = availableTests.filter((test) => values[test.code]?.result.trim()).map((test) => ({
      code: test.code, result: values[test.code].result.trim(), status: values[test.code].status,
      remarks: values[test.code].remarks.trim()
    }));
    if (!tests.length) { showToast('Enter at least one actual QC result before saving.', 'error'); return; }
    setBusy(true);
    try {
      const result = await api.recordBatchQcTests(batch._id, { qcSpecificationId: specification._id, tests });
      const deviations = result?.deviations || [];
      showToast(deviations.length
        ? 'QC failure recorded. Deviation/CAPA ' + deviations.map((item) => item.deviationNo).join(', ') + ' opened; batch placed on hold.'
        : result?.message || 'Finished-product QC results recorded.', deviations.length ? 'error' : 'success');
      onCompleted();
    } catch (err: unknown) { showToast(messageOf(err, 'Unable to record finished-product QC results'), 'error'); }
    finally { setBusy(false); }
  };

  const approveQc = async () => {
    if (!batch) return;
    if (!qaNotes.trim()) { showToast('Independent QA review notes are required.', 'error'); return; }
    if (sameAnalyst) { showToast('The QC analyst cannot approve their own test disposition.', 'error'); return; }
    setBusy(true);
    try {
      await api.approveBatchQcDisposition(batch._id, qaNotes.trim());
      showToast('QC disposition independently approved. Separate market release is still required.', 'success');
      onCompleted();
    } catch (err: unknown) { showToast(messageOf(err, 'Unable to approve QC disposition'), 'error'); }
    finally { setBusy(false); }
  };

  const releaseBatch = async () => {
    if (!batch) return;
    if (sameAnalyst) { showToast('The QC analyst cannot release the same batch.', 'error'); return; }
    setBusy(true);
    try {
      await api.releaseBatchProduction(batch._id);
      showToast('Independent market release recorded. Finished stock is now market released.', 'success');
      onCompleted();
    } catch (err: unknown) { showToast(messageOf(err, 'Market release was blocked by outstanding GMP / QA evidence'), 'error'); }
    finally { setBusy(false); }
  };

  const recorded = batch?.qcTests || [];
  const pinned = Boolean(batch?.qcSpecificationId);
  const analystName = batch?.qcPassedBy || recorded[recorded.length - 1]?.testedByName || '—';

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Finished-product QC & market release"
      subtitle={`Batch ${batch?.batchNo || '—'} · ${productName || 'Product'}`}
      size="lg"
      bodyPadding="normal"
      bodyStyle={styles.bodyStackSm}
      footer={[
        { label: 'Close', variant: 'secondary', onPress: onClose },
        ...(mode === 'tests' && perm.can('manufacturing:complete')
          ? [{
              label: batch?.qcStatus === 'rejected' ? 'Submit retest results' : 'Submit QC test results',
              primary: true, onPress: submitTests, loading: busy,
              disabled: busy || !specification || availableTests.length === 0,
            }]
          : []),
        ...(mode === 'qa' && perm.can('manufacturing:qcApprove')
          ? [{ label: 'Approve QC disposition', primary: true, onPress: approveQc, loading: busy, disabled: busy || sameAnalyst || !qaNotes.trim() }]
          : []),
        ...(mode === 'release' && perm.can('manufacturing:release')
          ? [{ label: 'Confirm independent market release', primary: true, onPress: releaseBatch, loading: busy, disabled: busy || sameAnalyst }]
          : []),
      ]}
    >
          {loadError ? <Text accessibilityRole="alert" style={styles.error}>{loadError}</Text> : null}
          {loading ? <ActivityIndicator color={colors.primary} /> : null}

          {mode === 'tests' && !loading ? (
            <>
              {!pinned ? <>
                <Text style={styles.fieldLabel}>Approved product-specific quality specification</Text>
                <FilterChipGroup
                  options={specifications.map(spec => ({ id: String(spec._id), label: `v${spec.specificationVersion} · ${spec.pharmacopoeialStandard}` }))}
                  selectedIds={[String(selectedSpecId ?? '')]}
                  onSelect={setSelectedSpecId}
                  size="sm"
                  accessibilityLabel="Approved specification"
                />
              </> : <Text style={styles.muted}>Pinned approved specification: {specification?.specificationVersion || batch?.qcSpecificationVersion || 'Loading…'}</Text>}
              {!specifications.length ? <Text style={styles.error}>No approved product-specific QC specification is available. Create and independently approve one in GMP & Compliance before recording results.</Text> : null}
              {specification ? (specification.tests || []).map((test) => {
                const previous = latestResults.get(String(test.code || '').trim().toLowerCase());
                const editable = !previous || String(previous.status || '').toLowerCase() === 'fail';
                const value = values[test.code] || { result: '', status: 'pass' as const, remarks: '' };
                return <View key={test.code} style={styles.testCard}>
                  <View style={styles.row}>
                    <Text style={styles.testTitle}>{test.name} ({test.code}){test.mandatory === false ? ' · Optional' : ' · Mandatory'}</Text>
                    {previous && !editable ? <StatusPill label="Passed" tone="success" /> : previous ? <StatusPill label="Retest after CAPA" tone="warning" /> : null}
                  </View>
                  <Text style={styles.muted}>Acceptance: {test.specification} · Method: {test.methodReference || '—'}</Text>
                  {previous ? <Text style={styles.muted}>Previous attempt #{previous.attemptNo || 1}: {previous.result || previous.numericResult} {previous.unit || ''} · {previous.status} · {previous.testedByName || '—'}</Text> : null}
                  {editable ? <>
                    <TextInput value={value.result} onChangeText={next => updateValue(test.code, 'result', next)} placeholder="Actual observed result" placeholderTextColor={colors.text.muted} style={styles.input} />
                    <TextInput value={value.remarks} onChangeText={next => updateValue(test.code, 'remarks', next)} placeholder="Analyst remarks (optional)" placeholderTextColor={colors.text.muted} style={styles.input} />
                    <FilterChipGroup
                      options={PASS_FAIL_OPTIONS}
                      selectedIds={[value.status]}
                      onSelect={next => updateValue(test.code, 'status', next)}
                      size="sm"
                      accessibilityLabel={`Result for ${test.name}`}
                    />
                  </> : null}
                </View>;
              }) : null}
              {availableTests.length === 0 && specification ? <Text style={styles.muted}>No unrecorded or failed test parameters remain for this specification.</Text> : null}
            </>
          ) : null}

          {mode === 'qa' ? <>
            <StatusPill label="Pending independent QA review" tone="warning" />
            <Text style={styles.muted}>QC analyst: {analystName}. Review actual results against the approved specification.</Text>
            {recorded.map((test, index) => <Text key={rowKey(test, index)} style={styles.historyText}>{test.code} · {test.result || test.numericResult} {test.unit || ''} · {test.status} · {test.testedByName || '—'}</Text>)}
            <TextInput value={qaNotes} onChangeText={setQaNotes} placeholder="Independent QA review notes (required)" placeholderTextColor={colors.text.muted} style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]} multiline />
            {sameAnalyst ? <Text style={styles.error}>The QC analyst cannot approve their own disposition. Use a different QA account.</Text> : null}
          </> : null}

          {mode === 'release' ? <>
            <StatusPill label="QC approved · market release pending" tone="success" />
            <Text style={styles.muted}>QC analyst: {analystName} · QA approver: {batch?.qcApprovedByName || '—'}</Text>
            <Text style={styles.muted}>Market release rechecks BMR approval, line clearance, retention samples, packaging reconciliation, material genealogy and closed QC CAPAs. This action is separately authorised.</Text>
            {sameAnalyst ? <Text style={styles.error}>The QC analyst cannot release the same batch.</Text> : null}
          </> : null}
    </AppModal>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  bodyStackSm: { gap: Spacing.sm },
  muted: { ...Typography.caption, color: colors.text.secondary, marginTop: 3 },
  error: { ...Typography.bodySm, color: colors.danger },
 fieldLabel: { ...Typography.caption, color: colors.text.secondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  choice: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  passSelected: { borderColor: colors.success },
  failSelected: { borderColor: colors.danger },
    testCard: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.lg, gap: Spacing.sm },
  testTitle: { ...Typography.body, color: colors.text.primary, ...Semibold, flex: 1 },
  input: { minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, color: colors.text.primary, backgroundColor: colors.bg.secondary, ...Typography.body },
  historyText: { ...Typography.caption, color: colors.text.primary, paddingVertical: Spacing.xs },
});
