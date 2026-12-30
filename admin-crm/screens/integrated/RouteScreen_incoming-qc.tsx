import { formatDate } from '../../utils/format';
import { AppModal } from '../../components/AppModal';
import { FormField } from '../../components/FormField';
import { FilterChipGroup, type FilterChipOption } from '../../components/FilterChip';
import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { WorkspaceLoading, WorkspaceError, StatusPill } from '../../components/WorkspacePrimitives';
import { api, RawMaterial, RawMaterialEntry, RawMaterialQualitySpecification, RawMaterialQuarantineLot as QuarantineLot } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { useRetainedList } from '../../utils/useRetainedList';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { SearchableSelect } from '../../components/SearchableSelect';
import { LightColors, Spacing, Typography, Radius } from '../../constants/theme';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { rowKey } from '../../utils/listKey';
import { messageOf } from '../../utils/errorMessage';
import { populated, refId } from '../../utils/api/refs';
import { Screen } from '../../components/Screen';

type InspectionValue = { result: string; outcome: 'pass' | 'fail'; evidenceRef: string };

const PASS_FAIL_OPTIONS: FilterChipOption<'pass' | 'fail'>[] = [
  { id: 'pass', label: 'Pass', tone: 'success' },
  { id: 'fail', label: 'Fail', tone: 'danger' },
];

export default function IncomingQcScreen() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { user } = useAuth();
  const permission = usePermission();
  const { showToast } = useToast();
  const canView = permission.can('inventory:view') && permission.can('manufacturing:view');
  const canViewSpecs = permission.can('quality:view');
  const canCreateSpec = permission.can('quality:create');
  const canRegister = permission.can('inventory:create');
  const canInspect = permission.can('quality:approve');
  const [specModal, setSpecModal] = useState(false);
  const [specMaterialId, setSpecMaterialId] = useState('');
  const [specForm, setSpecForm] = useState({
    specificationVersion: '', pharmacopoeialStandard: 'API', monographReference: '',
    effectiveDate: new Date().toISOString().slice(0, 10), sourceNote: ''
  });
  const [specTests, setSpecTests] = useState<Array<{
    code: string; name: string; specification: string; methodReference: string; unit: string; mandatory: boolean;
  }>>([{ code: '', name: '', specification: '', methodReference: '', unit: '', mandatory: true }]);
  const [busy, setBusy] = useState(false);
  const [inspectionLot, setInspectionLot] = useState<QuarantineLot | null>(null);
  const [inspection, setInspection] = useState<Record<string, InspectionValue>>({});
  const [dispositionLot, setDispositionLot] = useState<QuarantineLot | null>(null);
  const dispositionTitle = (dispositionLot?.inspectionResults || []).some(result => result.outcome === 'fail')
    ? 'Reject incoming lot'
    : 'Approve incoming lot';
  const [reportNo, setReportNo] = useState('');
  const [remarks, setRemarks] = useState('');

  const lotsList = useRetainedList<QuarantineLot, { total: number }>(
    'incoming-qc:lots',
    async (page) => {
      const result = await api.getQuarantineLots(undefined, page, 50);
      return {
        data: result.items || [],
        page: result.page || page,
        totalPages: result.totalPages || 1,
        extras: { total: result.total || 0 },
      };
    },
    'Unable to load incoming QC records',
  );
  const entriesList = useRetainedList<RawMaterialEntry, { total: number }>(
    'incoming-qc:entries',
    async (page) => {
      const result = await api.getRawMaterialEntries(page, 50, true);
      return {
        data: result.items || [],
        page: result.page || page,
        totalPages: result.totalPages || 1,
        extras: { total: result.total || 0 },
      };
    },
    'Unable to load incoming QC records',
  );
  const setup = useRetainedQuery(
    'incoming-qc:setup',
    useCallback(async () => {
      const nextSpecs = canViewSpecs ? await api.getRawMaterialQualitySpecifications() : [];
      return { specifications: Array.isArray(nextSpecs) ? nextSpecs : [] };
    }, [canViewSpecs]),
    'Unable to load incoming QC records',
  );

  // The specification form picks one material out of a master that grows, so the picker
  // asks the server for the rows it is searching rather than loading the whole master.
  const [materialQuery, setMaterialQuery] = useState('');
  const [materialOpen, setMaterialOpen] = useState(false);
  const [materialLabel, setMaterialLabel] = useState('');
  const debouncedMaterialQuery = useDebouncedValue(materialQuery, 300);
  const materialSearch = useRetainedQuery(
    `incoming-qc:materials:${debouncedMaterialQuery}`,
    useCallback(async () => {
      const result = await api.getRawMaterials(undefined, true, debouncedMaterialQuery || undefined, 1, 50);
      const rows: RawMaterial[] = Array.isArray(result) ? result : result.data;
      return rows;
    }, [debouncedMaterialQuery]),
    'Unable to search raw materials',
  );
  const materialOptions = (materialSearch.data ?? []).map(material => ({
    value: String(material._id),
    label: material.name,
    sublabel: material.sku || undefined,
  }));

  const lots = lotsList.rows;
  const entries = entriesList.rows;
  const specifications = setup.data?.specifications ?? [];
  const lotsTotal = lotsList.extras.total ?? lots.length;
  const entriesTotal = entriesList.extras.total ?? entries.length;
  const lotsLoadingMore = lotsList.loadingMore;
  const entriesLoadingMore = entriesList.loadingMore;
  const loading = lotsList.loading || entriesList.loading;
  const error = lotsList.error || entriesList.error || setup.error;

  const { reload: reloadLots } = lotsList;
  const { reload: reloadEntries } = entriesList;
  const { reload: reloadSetup } = setup;
  const load = useCallback(async () => {
    if (!canView) return;
    await Promise.all([reloadLots(), reloadEntries(), reloadSetup()]);
  }, [canView, reloadLots, reloadEntries, reloadSetup]);

  const handleLoadMoreLots = lotsList.loadMoreOnScroll;
  const handleLoadMoreEntries = entriesList.loadMoreOnScroll;

  const eligibleEntries = useMemo(() => entries.filter(entry =>
    entry.qcStatus === 'under_test' && Number(entry.qty) > 0 && Number(entry.reservedQty || 0) === 0 &&
    Boolean(entry.expiryDate) && Boolean(entry.vendorName?.trim()) &&
    !lots.some(lot => String(lot.rawMaterialEntryId) === String(entry._id))
  ), [entries, lots]);

  const openSpecModal = () => {
    setMaterialQuery('');
    setMaterialOpen(false);
    setSpecForm({
      specificationVersion: '', pharmacopoeialStandard: 'API', monographReference: '',
      effectiveDate: new Date().toISOString().slice(0, 10), sourceNote: ''
    });
    setSpecTests([{ code: '', name: '', specification: '', methodReference: '', unit: '', mandatory: true }]);
    setSpecModal(true);
  };

  const updateSpecTest = (index: number, key: string, value: string | boolean) => {
    setSpecTests(prev => prev.map((test, i) => i === index ? { ...test, [key]: value } : test));
  };

  const createSpecification = async () => {
    if (!specMaterialId || !specForm.specificationVersion.trim() || !specForm.pharmacopoeialStandard.trim() || !specForm.effectiveDate.trim()) {
      showToast('Select a material and enter specification version, standard and effective date.', 'error');
      return;
    }
    if (!specTests.some(test => test.mandatory) || specTests.some(test =>
      !test.code.trim() || !test.name.trim() || !test.specification.trim() || !test.methodReference.trim()
    )) {
      showToast('Complete every test field and include at least one mandatory test.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.createRawMaterialQualitySpecification({
        rawMaterialId: specMaterialId,
        ...specForm,
        tests: specTests.map(test => ({ ...test, category: 'other' }))
      });
      showToast('Draft incoming QC specification created. A different QA approver must approve it.', 'success');
      setSpecModal(false);
      await load();
    } catch (err: unknown) {
      showToast(messageOf(err, 'Unable to create incoming QC specification'), 'error');
    } finally { setBusy(false); }
  };

  const approveSpecification = async (spec: RawMaterialQualitySpecification) => {
    if (String(spec.createdByUserId || '') === String(user?.id || '')) {
      showToast('The specification author cannot approve their own specification.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.approveRawMaterialQualitySpecification(spec._id);
      showToast('Incoming QC specification independently approved.', 'success');
      await load();
    } catch (err: unknown) {
      showToast(messageOf(err, 'Unable to approve incoming QC specification'), 'error');
    } finally { setBusy(false); }
  };

  const registerEntry = async (entry: RawMaterialEntry) => {
    const material = populated(entry.rawMaterialId);
    const materialId = refId(entry.rawMaterialId);
    if (!materialId || !material || !entry.vendorName || !entry.expiryDate) {
      showToast('This stock entry is missing its material, supplier or expiry details.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.registerQuarantineLot({
        herbName: material.name,
        botanicalName: material.botanicalName || '',
        batchNo: entry.batchNo,
        supplierName: entry.vendorName,
        qty: Number(entry.qty),
        unit: material.unit || 'kg',
        expiryDate: entry.expiryDate,
        rawMaterialId: String(materialId),
        rawMaterialEntryId: entry._id
      });
      showToast('Stock lot registered in incoming QC quarantine.', 'success');
      await load();
    } catch (err: unknown) {
      showToast(messageOf(err, 'Unable to register quarantine lot'), 'error');
    } finally { setBusy(false); }
  };

  const openInspection = (lot: QuarantineLot) => {
    const initial: Record<string, InspectionValue> = {};
    (lot.qcSpecificationTests || []).forEach(test => {
      initial[test.code] = { result: '', outcome: 'pass', evidenceRef: '' };
    });
    setInspection(initial);
    setInspectionLot(lot);
  };

  const submitInspection = async () => {
    if (!inspectionLot) return;
    const tests = inspectionLot.qcSpecificationTests || [];
    const missing = tests.filter(test => test.mandatory !== false && !inspection[test.code]?.result.trim());
    if (missing.length) {
      showToast('Enter actual results for all mandatory tests: ' + missing.map(test => test.code).join(', '), 'error');
      return;
    }
    const results = tests.filter(test => inspection[test.code]?.result.trim()).map(test => ({
      testCode: test.code, testName: test.name, methodReference: test.methodReference,
      specification: test.specification, result: inspection[test.code].result.trim(),
      unit: test.unit || '', outcome: inspection[test.code].outcome,
      evidenceRef: inspection[test.code].evidenceRef.trim()
    }));
    if (!results.length) return;
    setBusy(true);
    try {
      await api.recordIncomingInspection(inspectionLot._id, results);
      showToast('Incoming QC results recorded. Independent QA disposition is now required.', 'success');
      setInspectionLot(null);
      await load();
    } catch (err: unknown) {
      showToast(messageOf(err, 'Unable to record incoming QC results'), 'error');
    } finally { setBusy(false); }
  };

  const openDisposition = (lot: QuarantineLot) => {
    setDispositionLot(lot);
    setReportNo('');
    setRemarks('');
  };

  const submitDisposition = async () => {
    if (!dispositionLot) return;
    const results = dispositionLot.inspectionResults || [];
    const failed = results.some(result => result.outcome === 'fail');
    const recordedBy = dispositionLot.inspectionRecordedByUserId;
    if (!recordedBy || String(recordedBy) === String(user?.id || '')) {
      showToast('The QC analyst cannot approve their own inspection. Sign in as an independent QA reviewer.', 'error');
      return;
    }
    if (!reportNo.trim() || !remarks.trim()) return;
    setBusy(true);
    try {
      await api.disposeQuarantineLot(dispositionLot._id, {
        quarantineStatus: failed ? 'rejected' : 'released',
        testReportNo: reportNo.trim(),
        remarks: remarks.trim()
      });
      showToast(failed ? 'Lot rejected and remains unavailable for production.' : 'Lot released to approved raw-material stock.', 'success');
      setDispositionLot(null);
      await load();
    } catch (err: unknown) {
      showToast(messageOf(err, 'Unable to submit QC disposition'), 'error');
    } finally { setBusy(false); }
  };

  if (!canView && permission.permissions !== null) {
    return <Screen><Text style={styles.muted}>Access requires inventory view permission.</Text></Screen>;
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} scrollEventThrottle={300} onScroll={({ nativeEvent }) => { const { layoutMeasurement, contentOffset, contentSize } = nativeEvent; if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 220) { handleLoadMoreEntries(); handleLoadMoreLots(); } }}>
        {error ? <WorkspaceError message={error} onRetry={load} /> : null}
        <View style={styles.sectionHeader}>
          <View style={styles.row}>
            <View style={styles.flexFill}>
              <Text style={styles.sectionTitle}>Material-specific incoming QC specifications</Text>
              <Text style={styles.muted}>Create draft test requirements for each raw material; approval must be independent.</Text>
            </View>
            {canCreateSpec ? <WorkspaceButton label="New specification" onPress={openSpecModal} variant="primary" disabled={busy} /> : null}
          </View>
        </View>
        {canViewSpecs ? (specifications.length ? specifications.map(spec => {
          const sameAuthor = String(spec.createdByUserId || '') === String(user?.id || '');
          return <View key={spec._id} style={styles.card}>
            <View style={styles.row}>
              <View style={styles.flexFill}>
                <Text style={styles.bodyStrong}>{spec.materialName} · v{spec.specificationVersion}</Text>
                <Text style={styles.muted}>{spec.pharmacopoeialStandard} · {spec.tests?.length || 0} configured tests · Effective {spec.effectiveDate ? formatDate(spec.effectiveDate) : '—'}</Text>
                <Text style={styles.muted}>Author: {spec.createdByName || '—'}{spec.approvedByName ? ' · Approved by ' + spec.approvedByName : ''}</Text>
                <View style={styles.marginTopTight}>
                  <StatusPill label={spec.status} status={spec.status} />
                </View>
              </View>
              {spec.status === 'draft' && permission.can('quality:approve') ? (
                <WorkspaceButton label="Approve" onPress={() => approveSpecification(spec)} variant="primary" disabled={busy || sameAuthor} />
              ) : null}
            </View>
            {spec.status === 'draft' && sameAuthor ? <Text style={styles.warning}>The author cannot approve this specification.</Text> : null}
          </View>;
        }) : <Text style={styles.muted}>No incoming QC specifications found. Create a material-specific draft to begin.</Text>) : <Text style={styles.muted}>Specification visibility requires quality view permission.</Text>}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Stock awaiting quarantine registration ({entriesTotal})</Text>
          <Text style={styles.muted}>Only unreserved stock under test with supplier and expiry evidence is eligible.</Text>
        </View>
        {loading ? <WorkspaceLoading /> : eligibleEntries.length ? eligibleEntries.map(entry => {
          const material = populated(entry.rawMaterialId);
          return (
            <View key={entry._id} style={styles.card}>
              <View style={styles.row}>
                <View style={styles.flexFill}>
                  <Text style={styles.bodyStrong}>{material?.name || 'Raw material'}</Text>
                  <Text style={styles.muted}>Batch {entry.batchNo} · {entry.vendorName}</Text>
                  <Text style={styles.muted}>{entry.qty} {material?.unit || ''} · Expires {formatDate(entry.expiryDate!)}</Text>
                </View>
                {canRegister ? <WorkspaceButton label="Register QC" onPress={() => registerEntry(entry)} variant="primary" disabled={busy} /> : null}
              </View>
            </View>
          );
        }) : !loading && !error ? <Text style={styles.muted}>No eligible raw-material entries are waiting for quarantine registration.</Text> : null}

        <View style={[styles.sectionHeader, { marginTop: Spacing.xxl }]}>
          <Text style={styles.sectionTitle}>Quarantine lots ({lotsTotal})</Text>
          <Text style={styles.muted}>Each lot is tied to its approved incoming specification version.</Text>
        </View>
        {loading ? null : lots.length ? lots.map(lot => {
          const hasResults = Boolean(lot.inspectionRecordedAt || lot.inspectionResults?.length);
          const failed = (lot.inspectionResults || []).some(result => result.outcome === 'fail');
          const sameAnalyst = Boolean(lot.inspectionRecordedByUserId && String(lot.inspectionRecordedByUserId) === String(user?.id || ''));
          return (
            <View key={lot._id} style={styles.card}>
              <View style={styles.row}>
                <View style={styles.flexFill}>
                  <Text style={styles.bodyStrong}>{lot.herbName} · {lot.quarantineLotNo}</Text>
                  <Text style={styles.muted}>Batch {lot.batchNo} · {lot.supplierName}</Text>
                  <Text style={styles.muted}>{lot.qty} {lot.unit} · Spec {lot.qcSpecificationVersion || '—'}</Text>
                  <Text style={styles.muted}>Expiry {lot.expiryDate ? formatDate(lot.expiryDate) : '—'}</Text>
                  <View style={styles.marginTopTight}>
                    <StatusPill label={lot.quarantineStatus.replace('_', ' ')} status={lot.quarantineStatus} />
                  </View>
                  {hasResults ? <Text style={styles.muted}>Inspection by {lot.inspectionRecordedByName || 'QC analyst'} · {(lot.inspectionResults || []).length} results · {failed ? 'Failure recorded' : 'No failures recorded'}</Text> : null}
                </View>
                {lot.quarantineStatus === 'under_testing' && canInspect && !hasResults ? (
                  <WorkspaceButton label="Record tests" onPress={() => openInspection(lot)} variant="primary" disabled={busy} />
                ) : null}
                {lot.quarantineStatus === 'under_testing' && canInspect && hasResults ? (
                  <TouchableOpacity disabled={busy || sameAnalyst} onPress={() => openDisposition(lot)} style={[styles.primaryButton, (busy || sameAnalyst) && { opacity: 0.5 }]}>
                    <Text style={styles.buttonText}>{failed ? 'Reject lot' : 'QA release'}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {sameAnalyst && hasResults && lot.quarantineStatus === 'under_testing' ? <Text style={styles.warning}>The analyst who recorded these results cannot approve the disposition.</Text> : null}
            </View>
          );
        }) : !error ? <Text style={styles.muted}>No quarantine lots found.</Text> : null}
        {entriesLoadingMore || lotsLoadingMore ? <View style={styles.padCompactCenter}><Text style={styles.muted}>Loading more QC records…</Text></View> : null}
      </ScrollView>

      <AppModal
        visible={specModal}
        onClose={() => setSpecModal(false)}
        title="Create incoming QC specification"
        subtitle="Define tests for this material only. Do not copy a generic panel across formulations or herbs."
        size="lg"
        footer={[
          { label: 'Cancel', onPress: () => setSpecModal(false), variant: 'secondary' },
          { label: 'Save draft', onPress: createSpecification, variant: 'primary', loading: busy },
        ]}
        bodyStyle={{ gap: Spacing.lg }}
      >
        <FormField label="Raw material">
          <SearchableSelect
            options={materialOptions}
            query={materialQuery}
            onQueryChange={setMaterialQuery}
            value={materialLabel}
            onSelect={(option) => {
              setSpecMaterialId(option.value);
              setMaterialLabel(option.label);
              setMaterialOpen(false);
            }}
            open={materialOpen}
            onToggleOpen={setMaterialOpen}
            placeholder="Search raw materials by name or SKU"
            icon="flask-outline"
            emptyTitle={materialSearch.loading ? 'Searching…' : 'No material matches that search'}
            accessibilityLabel="Raw material"
          />
        </FormField>
        <FormField label="Specification version">
          <TextInput value={specForm.specificationVersion} onChangeText={value => setSpecForm(prev => ({ ...prev, specificationVersion: value }))} placeholder="e.g. 1.0" placeholderTextColor={colors.text.muted} style={styles.input} />
        </FormField>
        <FormField label="Pharmacopoeial / approved standard">
          <TextInput value={specForm.pharmacopoeialStandard} onChangeText={value => setSpecForm(prev => ({ ...prev, pharmacopoeialStandard: value }))} placeholder="API / AFI / IP / approved in-house standard" placeholderTextColor={colors.text.muted} style={styles.input} />
        </FormField>
        <FormField label="Monograph reference">
          <TextInput value={specForm.monographReference} onChangeText={value => setSpecForm(prev => ({ ...prev, monographReference: value }))} placeholder="Exact volume / part / page / reference" placeholderTextColor={colors.text.muted} style={styles.input} />
        </FormField>
        <FormField label="Effective date (YYYY-MM-DD)">
          <TextInput value={specForm.effectiveDate} onChangeText={value => setSpecForm(prev => ({ ...prev, effectiveDate: value }))} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} style={styles.input} />
        </FormField>
        <FormField label="Source note">
          <TextInput value={specForm.sourceNote} onChangeText={value => setSpecForm(prev => ({ ...prev, sourceNote: value }))} placeholder="Controlled source / internal approval reference" placeholderTextColor={colors.text.muted} style={styles.input} />
        </FormField>
        {specTests.map((test, index) => <View key={rowKey(test, index)} style={styles.testCard}>
          <View style={styles.row}>
            <Text style={styles.bodyStrong}>Test {index + 1}</Text>
            {specTests.length > 1 ? <TouchableOpacity onPress={() => setSpecTests(prev => prev.filter((_, i) => i !== index))}><Text style={styles.warning}>Remove</Text></TouchableOpacity> : null}
          </View>
          <TextInput value={test.code} onChangeText={value => updateSpecTest(index, 'code', value)} placeholder="Unique test code" placeholderTextColor={colors.text.muted} style={styles.input} />
          <TextInput value={test.name} onChangeText={value => updateSpecTest(index, 'name', value)} placeholder="Test name" placeholderTextColor={colors.text.muted} style={styles.input} />
          <TextInput value={test.specification} onChangeText={value => updateSpecTest(index, 'specification', value)} placeholder="Acceptance specification / limit" placeholderTextColor={colors.text.muted} style={styles.input} />
          <TextInput value={test.methodReference} onChangeText={value => updateSpecTest(index, 'methodReference', value)} placeholder="Approved test method reference" placeholderTextColor={colors.text.muted} style={styles.input} />
          <TextInput value={test.unit} onChangeText={value => updateSpecTest(index, 'unit', value)} placeholder="Unit (if applicable)" placeholderTextColor={colors.text.muted} style={styles.input} />
          <TouchableOpacity onPress={() => updateSpecTest(index, 'mandatory', !test.mandatory)} style={styles.row}>
            <Text style={styles.muted}>Mandatory test</Text>
            <StatusPill label={test.mandatory ? 'Required' : 'Optional'} tone={test.mandatory ? 'primary' : 'neutral'} />
          </TouchableOpacity>
        </View>)}
        <WorkspaceButton label="+ Add test" onPress={() => setSpecTests(prev => [...prev, { code: '', name: '', specification: '', methodReference: '', unit: '', mandatory: true }])} variant="secondary" />
      </AppModal>

      <AppModal
        visible={Boolean(inspectionLot)}
        onClose={() => setInspectionLot(null)}
        title="Record incoming inspection"
        subtitle={`${inspectionLot?.herbName || ''} · ${inspectionLot?.batchNo || ''} · spec ${inspectionLot?.qcSpecificationVersion || '—'}`}
        size="lg"
        footer={[
          { label: 'Cancel', onPress: () => setInspectionLot(null), variant: 'secondary' },
          { label: 'Save results', onPress: submitInspection, variant: 'primary', loading: busy },
        ]}
        bodyStyle={{ gap: Spacing.lg }}
      >
        {(inspectionLot?.qcSpecificationTests || []).map(test => {
          const value = inspection[test.code] || { result: '', outcome: 'pass' as const, evidenceRef: '' };
          return <View key={test.code} style={styles.testCard}>
            <Text style={styles.bodyStrong}>{test.name} ({test.code}){test.mandatory === false ? ' · Optional' : ' · Mandatory'}</Text>
            <Text style={styles.muted}>Specification: {test.specification} · Method: {test.methodReference}</Text>
            <FormField label="Observed result"><TextInput value={value.result} onChangeText={next => setInspection(prev => ({ ...prev, [test.code]: { ...value, result: next } }))} placeholder="Actual observed result" placeholderTextColor={colors.text.muted} style={styles.input} /></FormField>
            <FormField label="Lab report / evidence reference (optional)"><TextInput value={value.evidenceRef} onChangeText={next => setInspection(prev => ({ ...prev, [test.code]: { ...value, evidenceRef: next } }))} placeholder="Lab report / evidence reference (optional)" placeholderTextColor={colors.text.muted} style={styles.input} /></FormField>
            <FilterChipGroup
              options={PASS_FAIL_OPTIONS}
              selectedIds={[value.outcome]}
              onSelect={next => setInspection(prev => ({ ...prev, [test.code]: { ...value, outcome: next } }))}
              size="sm"
              accessibilityLabel={`Result for ${test.name}`}
            />
          </View>;
        })}
      </AppModal>

      <AppModal
        visible={Boolean(dispositionLot)}
        onClose={() => setDispositionLot(null)}
        title={dispositionTitle}
        subtitle={`Independent QA review for ${dispositionLot?.quarantineLotNo || 'the lot'}. A laboratory report reference and review remarks are required.`}
        size="md"
        footer={[
          { label: 'Cancel', onPress: () => setDispositionLot(null), variant: 'secondary' },
          { label: 'Confirm disposition', onPress: submitDisposition, variant: 'primary', loading: busy, disabled: !reportNo.trim() || !remarks.trim() },
        ]}
        bodyStyle={{ gap: Spacing.lg }}
      >
        <FormField label="Laboratory test report number *"><TextInput value={reportNo} onChangeText={setReportNo} placeholder="Laboratory test report number" placeholderTextColor={colors.text.muted} style={styles.input} /></FormField>
        <FormField label="QA review remarks *"><TextInput value={remarks} onChangeText={setRemarks} placeholder="QA review remarks" placeholderTextColor={colors.text.muted} style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]} multiline /></FormField>
      </AppModal>
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  content: { padding: Spacing.xxl, gap: Spacing.sm, paddingBottom: Spacing.huge },
  sectionHeader: { gap: Spacing.xs, marginBottom: Spacing.sm },
  sectionTitle: { ...Typography.h3, color: colors.text.primary },
  card: { backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.lg, marginBottom: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, flexWrap: 'wrap' },
  muted: { ...Typography.caption, color: colors.text.secondary, marginTop: 3 },
  warning: { ...Typography.caption, color: colors.warning, marginTop: Spacing.sm },
  primaryButton: { minHeight: 38, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, backgroundColor: colors.primary, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  buttonText: { ...Typography.body, color: colors.onPrimary, ...Typography.bodyStrong },
  testCard: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.lg, marginVertical: Spacing.sm, gap: Spacing.sm },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, color: colors.text.primary, backgroundColor: colors.bg.secondary, ...Typography.body },
      });
