import { formatDate } from '../../utils/format';
import { usePermission } from '../../utils/permissions';
import { useAuth } from '../../utils/auth';
import { Panel, StatusPill, WorkspaceTabs } from '../../components/WorkspacePrimitives';
import { ListRow, ListSkeleton } from '../../components/ListRow';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { Spacing } from '../../constants/theme';
import type { ManufacturingEquipmentInput, Warehouse } from '../../utils/api';
import React, { useState, useCallback } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, ManufacturingDeviation, ManufacturingEquipment, ProductQualitySpecification, ProductRecall, StabilityStudy, VendorQualification } from '../../utils/api';
import { PageHeader as ScreenHeader } from '../../components/PageHeader';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { AppModal } from '../../components/AppModal';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { RegisterEquipmentModal, CalibrationModal, DeviationActionModal } from '../../features/compliance/ComplianceModals';
import { AuditRegisterPanel, TrainingRegisterPanel } from '../../features/compliance/QualityAuditsPanel';
import { createStyles } from '../../features/compliance/complianceStyles';
import { messageOf } from '../../utils/errorMessage';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { Screen } from '../../components/Screen';

type ModuleKey = 'equipment' | 'deviations' | 'stability' | 'recalls' | 'vendors' | 'specifications';

/** The screen shows one register group at a time: the six quality registers, or the two
 *  audit registers behind manufacturing:audit. */
type ComplianceTab = 'mechanisms' | 'audits' | 'training';

/** The six compliance registers the screen loads, keyed by the card that opens them. */
type ComplianceData = {
  eq: ManufacturingEquipment[];
  dev: ManufacturingDeviation[];
  st: StabilityStudy[];
  rec: ProductRecall[];
  vq: VendorQualification[];
  spec: ProductQualitySpecification[];
};

/** The detail modal switches on `activeCategory`, so one row type carries all six registers and
 *  each branch narrows on a field only its own register has. */
type ComplianceItem = ComplianceData[keyof ComplianceData][number];

const EMPTY_COMPLIANCE: ComplianceData = { eq: [], dev: [], st: [], rec: [], vq: [], spec: [] };

/** How many rows of a register the screen reads. The card prints the register's own total. */
const REGISTER_PAGE = 50;

type ComplianceTotals = Record<ModuleKey, number>;

const EMPTY_TOTALS: ComplianceTotals = { equipment: 0, deviations: 0, stability: 0, recalls: 0, vendors: 0, specifications: 0 };

type RegisterPage<T> = { items: T[]; total: number };

const pageRows = <T,>(result: PromiseSettledResult<RegisterPage<T>>): T[] =>
  result.status === 'fulfilled' && Array.isArray(result.value?.items) ? result.value.items : [];

const pageTotal = <T,>(result: PromiseSettledResult<RegisterPage<T>>): number =>
  result.status === 'fulfilled' && typeof result.value?.total === 'number' ? result.value.total : 0;

/** `manufacturingUnitId` is a populated Warehouse on the list route and a bare id elsewhere. */
const unitNameOf = (unit: ManufacturingEquipment['manufacturingUnitId']): string =>
  typeof unit === 'object' && unit ? (unit.name || 'Main Plant') : 'Main Plant';

/** The four catalogue-style registers print the first string these keys carry. */
const firstText = (row: object, keys: string[]): string => {
  for (const key of keys) {
    const value = (row as Record<string, unknown>)[key];
    if (typeof value === 'string' && value) return value;
  }
  return '';
};

export default function ComplianceScreen() {
  const perm = usePermission();
  const { user } = useAuth();
  const [tab, setTab] = useState<ComplianceTab>('mechanisms');
  const canAudit = perm.can('manufacturing:audit');
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const [savingEquipment, setSavingEquipment] = useState(false);
  const [savingCalibration, setSavingCalibration] = useState(false);
  const [deviationAction, setDeviationAction] = useState<{ id: string; mode: 'resolve' | 'close' } | null>(null);
  const [savingDeviation, setSavingDeviation] = useState(false);
  const [deviationForm, setDeviationForm] = useState({
    rootCause: '', correctiveAction: '', preventiveAction: '',
    effectivenessCheck: '', effectivenessEvidenceRef: ''
  });
  const { data: complianceData, error: complianceError, loading, reload: reloadCompliance } = useRetainedQuery(
    'compliance:records',
    useCallback(async () => {
      const results = await Promise.allSettled([
        api.getManufacturingEquipment(),
        api.getManufacturingDeviations(1, REGISTER_PAGE),
        api.getStabilityStudies(1, REGISTER_PAGE),
        api.getRecalls(1, REGISTER_PAGE),
        api.getVendorQualifications(1, REGISTER_PAGE),
        api.getQualitySpecifications(undefined, 1, REGISTER_PAGE),
      ]);
      const rowsOf = <T,>(result: PromiseSettledResult<T[]>): T[] =>
        result.status === 'fulfilled' && Array.isArray(result.value) ? result.value : [];
      const [eq, dev, st, rec, vq, spec] = results;
      return {
        rows: { eq: rowsOf(eq), dev: pageRows(dev), st: pageRows(st), rec: pageRows(rec), vq: pageRows(vq), spec: pageRows(spec) },
        totals: {
          equipment: rowsOf(eq).length,
          deviations: pageTotal(dev),
          stability: pageTotal(st),
          recalls: pageTotal(rec),
          vendors: pageTotal(vq),
          specifications: pageTotal(spec),
        },
        partial: results.some(result => result.status === 'rejected'),
      };
    }, []),
    'Unable to load compliance records.',
  );
  const { data: unitsData, error: unitsError, reload: reloadUnits } = useRetainedQuery(
    'compliance:manufacturing-units',
    useCallback(() => api.getWarehouses(), []),
    'Failed to load manufacturing units',
  );
  const data: ComplianceData = complianceData?.rows ?? EMPTY_COMPLIANCE;
  const totals: ComplianceTotals = complianceData?.totals ?? EMPTY_TOTALS;
  const warehouses: Warehouse[] = unitsData ?? [];
  const loadError = complianceData?.partial
    ? 'Some compliance records could not be loaded. Select Retry to fetch the missing categories.'
    : complianceError || unitsError;
  const load = useCallback(
    async () => { await Promise.all([reloadCompliance(), reloadUnits()]); },
    [reloadCompliance, reloadUnits],
  );
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  // Selected Category Detail Modal
  const [activeCategory, setActiveCategory] = useState<ModuleKey | null>(null);

  // Add Equipment Modal
  const [addEquipmentModal, setAddEquipmentModal] = useState(false);
  const [eqForm, setEqForm] = useState<{
    code: string;
    name: string;
    category: ManufacturingEquipmentInput['category'];
    manufacturingUnitId: string;
    calibrationFrequencyDays: string;
    notes: string;
  }>({
    code: '',
    name: '',
    category: 'tableting',
    manufacturingUnitId: '',
    calibrationFrequencyDays: '180',
    notes: ''
  });

  // Calibrate Modal
  const [calibrateModal, setCalibrateModal] = useState(false);
  const [selectedEqId, setSelectedEqId] = useState<string | null>(null);
  const [calibForm, setCalibForm] = useState({
    certificateNo: '',
    calibratedBy: '',
    nextCalibrationDue: '',
    notes: ''
  });

  const handleCreateEquipment = async () => {
    if (!eqForm.code.trim() || !eqForm.name.trim()) {
      showToast('Machine Code and Name are required', 'info');
      return;
    }
    if (savingEquipment) return;
    const frequency = Number(eqForm.calibrationFrequencyDays);
    if (!Number.isFinite(frequency) || frequency <= 0) { showToast('Calibration frequency must be a positive number of days', 'info'); return; }
    setSavingEquipment(true);
    try {
      await api.createManufacturingEquipment({
        ...eqForm,
        calibrationFrequencyDays: frequency,
        manufacturingUnitId: eqForm.manufacturingUnitId || warehouses[0]?._id
      });
      showToast('Manufacturing equipment / machine registered successfully!', 'success');
      setAddEquipmentModal(false);
      setEqForm({
        code: '',
        name: '',
        category: 'tableting',
        manufacturingUnitId: warehouses[0]?._id || '',
        calibrationFrequencyDays: '180',
        notes: ''
      });
      load();
    } catch (err) {
      showToast(messageOf(err, 'Failed to register machine'), 'error');
    } finally { setSavingEquipment(false); }
  };

  const handleCalibrateSubmit = async () => {
    if (!selectedEqId || savingCalibration) return;
    if (!calibForm.certificateNo.trim() || !calibForm.calibratedBy.trim()) { showToast('Certificate number and calibrated-by details are required', 'info'); return; }
    const dueDate = new Date(calibForm.nextCalibrationDue);
    if (!calibForm.nextCalibrationDue || Number.isNaN(dueDate.getTime())) { showToast('Enter a valid next calibration due date', 'info'); return; }
    setSavingCalibration(true);
    try {
      await api.calibrateEquipment(selectedEqId, calibForm);
      showToast('Equipment calibration log recorded!', 'success');
      setCalibrateModal(false);
      setCalibForm({ certificateNo: '', calibratedBy: '', nextCalibrationDue: '', notes: '' });
      setSelectedEqId(null);
      load();
    } catch (err) {
      showToast(messageOf(err, 'Failed to record calibration'), 'error');
    } finally { setSavingCalibration(false); }
  };

  const cards: [string, ReadonlyArray<unknown>, ModuleKey, React.ComponentProps<typeof Ionicons>['name'], string][] = [
    ['Equipment & Machines', data.eq, 'equipment', 'build-outline', 'Mixers, Driers, Tablet Presses, Filling & Packaging Machines'],
    ['Deviations & CAPA', data.dev, 'deviations', 'alert-circle-outline', 'Quality Non-Conformances & Corrective Action Logs'],
    ['Stability Studies', data.st, 'stability', 'flask-outline', 'Real-time & Accelerated Shelf-Life Testing Protocols'],
    ['Recalls & Traceability', data.rec, 'recalls', 'archive-outline', 'Mock Recalls, Genealogies & Batch Quarantine Trace'],
    ['Vendor Qualification', data.vq, 'vendors', 'shield-checkmark-outline', 'Approved Raw Material Supplier Audit Scorecards'],
    ['AYUSH QC Specifications', data.spec, 'specifications', 'ribbon-outline', 'Botanical Limits, Organoleptic & Heavy Metal Tests'],
  ];

  const openDeviationAction = (item: ManufacturingDeviation, mode: 'resolve' | 'close') => {
    setDeviationForm({
      rootCause: item.rootCause || '',
      correctiveAction: item.correctiveAction || '',
      preventiveAction: item.preventiveAction || '',
      effectivenessCheck: item.effectivenessCheck || '',
      effectivenessEvidenceRef: item.effectivenessEvidenceRef || ''
    });
    setDeviationAction({ id: item._id, mode });
  };

  const saveDeviationAction = async () => {
    if (!deviationAction || savingDeviation) return;
    if (deviationAction.mode === 'resolve' &&
      (!deviationForm.rootCause.trim() || !deviationForm.correctiveAction.trim() || !deviationForm.preventiveAction.trim())) {
      showToast('Root cause, corrective action and preventive action are all required.', 'info');
      return;
    }
    if (deviationAction.mode === 'close' &&
      (!deviationForm.effectivenessCheck.trim() || !deviationForm.effectivenessEvidenceRef.trim())) {
      showToast('Effectiveness outcome and evidence reference are required.', 'info');
      return;
    }
    setSavingDeviation(true);
    try {
      if (deviationAction.mode === 'resolve') {
        await api.resolveManufacturingDeviation(deviationAction.id, {
          rootCause: deviationForm.rootCause.trim(),
          correctiveAction: deviationForm.correctiveAction.trim(),
          preventiveAction: deviationForm.preventiveAction.trim()
        });
        showToast('CAPA resolution submitted for independent closure verification.', 'success');
      } else {
        await api.verifyManufacturingDeviationClosure(deviationAction.id, {
          effectivenessCheck: deviationForm.effectivenessCheck.trim(),
          effectivenessEvidenceRef: deviationForm.effectivenessEvidenceRef.trim()
        });
        showToast('CAPA effectiveness independently verified and deviation closed.', 'success');
      }
      setDeviationAction(null);
      await load();
    } catch (err) {
      showToast(messageOf(err, 'Unable to update deviation CAPA.'), 'error');
    } finally {
      setSavingDeviation(false);
    }
  };

  const renderActiveCategoryDetails = () => {
    if (!activeCategory) return null;
    let title = '';
    let items: ComplianceItem[] = [];

    switch (activeCategory) {
      case 'equipment':
        title = 'Manufacturing equipment & machinery roster';
        items = data.eq;
        break;
      case 'deviations':
        title = 'Deviations & CAPA records';
        items = data.dev;
        break;
      case 'stability':
        title = 'Stability testing protocols';
        items = data.st;
        break;
      case 'recalls':
        title = 'Product recalls & tracing logs';
        items = data.rec;
        break;
      case 'vendors':
        title = 'Vendor audit qualifications';
        items = data.vq;
        break;
      case 'specifications':
        title = 'AYUSH quality specifications';
        items = data.spec;
        break;
    }

    return (
      <AppModal
        visible={!!activeCategory}
        onClose={() => setActiveCategory(null)}
        title={title}
        subtitle={items.length < (totals[activeCategory] ?? items.length)
          ? `Newest ${items.length} of ${totals[activeCategory]} records`
          : `${items.length} Total Records`}
        size="xl"
        bodyPadding="tight"
        toolbar={activeCategory === 'equipment' ? (
          <View style={styles.headerActions}>
            {perm.can('manufacturing:create') && (
              <WorkspaceButton label="Machine" icon="add" onPress={() => setAddEquipmentModal(true)} variant="secondary" />
            )}
          </View>
        ) : undefined}
        footer={[{ label: 'Close', onPress: () => setActiveCategory(null) }]}
      >
              {items.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons name="documents-outline" size={36} color={colors.text.secondary} />
                  <Text style={[styles.emptyText, { color: colors.text.secondary }]}>No records found in this category.</Text>
                  {activeCategory === 'equipment' && (
                    <WorkspaceButton label="Register first machine" onPress={() => setAddEquipmentModal(true)} variant="primary" />
                  )}
                </View>
              ) : (
                items.map((item, idx) => (
                  <View key={item._id || idx} style={[styles.detailItemCard, { borderColor: colors.border, backgroundColor: colors.bg.primary }]}>
                    {activeCategory === 'equipment' && 'calibrationFrequencyDays' in item && (
                      <View>
                        <View style={styles.detailHeader}>
                          <View style={styles.inlineRow}>
                            <Text style={styles.codePill}>{item.code || `EQ-${idx + 1}`}</Text>
                            <Text style={[styles.itemTitle, { color: colors.text.primary }]}>{item.name}</Text>
                          </View>
                          <StatusPill  label={<>
                              {(item.status || 'ACTIVE').toUpperCase()}
                            </>} color={item.status === 'active' ? colors.success : colors.warning} />
                        </View>

                        <Text style={[styles.itemDetailText, { color: colors.text.secondary }]}>
                           Category: <Text style={styles.strongPrimary}>{item.category?.toUpperCase() || 'MANUFACTURING'}</Text>
                          {'  |  '}
                           Unit: <Text style={styles.strongPrimary}>{unitNameOf(item.manufacturingUnitId)}</Text>
                        </Text>

                        {item.calibrationDueDate && (
                          <Text style={[styles.itemDetailText, { color: colors.text.secondary, marginTop: Spacing.xs }]}>
                             Next Calibration Due: <Text style={styles.primaryStrong}>{formatDate(item.calibrationDueDate)}</Text>
                          </Text>
                        )}

                        <View style={styles.actionRow}>
                          <TouchableOpacity
                            style={[styles.miniActionBtn, { backgroundColor: colors.primary }]}
                            onPress={() => {
                              setSelectedEqId(item._id);
                              setCalibForm({
                                certificateNo: `CAL-${Date.now().toString().slice(-5)}`,
                                calibratedBy: '',
                                nextCalibrationDue: new Date(Date.now() + (item.calibrationFrequencyDays || 180) * 86400000).toISOString().slice(0, 10),
                                notes: ''
                              });
                              setCalibrateModal(true);
                            }}
                          >
                            <Ionicons name="checkmark-done-circle-outline" size={14} color={colors.onPrimary} />
                            <Text style={styles.onPrimaryBodyStrong}>Log calibration</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    )}

                    {activeCategory === 'deviations' && 'deviationNo' in item ? (
                      <View>
                        <View style={styles.detailHeader}>
                          <Text style={[styles.itemTitle, { color: colors.text.primary }]}>{item.deviationNo || `Deviation #${idx + 1}`}</Text>
                          <StatusPill label={<>{String(item.status || 'open').replace('_', ' ').toUpperCase()}</>} color={item.status === 'closed' ? colors.success : item.status === 'resolved' ? colors.primary : colors.warning} />
                        </View>
                        <Text style={[styles.itemDetailText, { color: colors.text.secondary, marginTop: Spacing.xs }]}>
                          Batch: <Text style={styles.strongPrimary}>{item.batchNo || 'Not linked'}</Text>
                          {item.stageName ? ` · Stage: ${item.stageName}` : ''}
                        </Text>
                        <Text style={[styles.itemDetailText, { color: colors.text.secondary, marginTop: Spacing.xs }]}>{item.description || 'No deviation description recorded'}</Text>
                        <Text style={[styles.itemDetailText, { color: colors.text.secondary, marginTop: Spacing.xs }]}>
                          Reported by: {item.reportedBy || 'Not recorded'}{item.signedOffByName ? ` · Resolved by: ${item.signedOffByName}` : ''}
                        </Text>
                        {item.rootCause ? <Text style={[styles.itemDetailText, { color: colors.text.secondary, marginTop: Spacing.xs }]}>Root cause: {item.rootCause}</Text> : null}
                        {item.correctiveAction ? <Text style={[styles.itemDetailText, { color: colors.text.secondary, marginTop: Spacing.xs }]}>Corrective: {item.correctiveAction}</Text> : null}
                        {item.preventiveAction ? <Text style={[styles.itemDetailText, { color: colors.text.secondary, marginTop: Spacing.xs }]}>Preventive: {item.preventiveAction}</Text> : null}
                        {item.status !== 'closed' && perm.can('manufacturing:edit') && (
                          <TouchableOpacity
                            style={[styles.miniActionBtn, { backgroundColor: colors.primary, alignSelf: 'flex-start', marginTop: Spacing.md }]}
                            onPress={() => openDeviationAction(item, item.status === 'resolved' ? 'close' : 'resolve')}
                          >
                            <Ionicons name={item.status === 'resolved' ? 'shield-checkmark-outline' : 'clipboard-outline'} size={14} color={colors.onPrimary} />
                            <Text style={styles.onPrimaryBodyStrong}>
                              {item.status === 'resolved' ? 'Verify effectiveness & close' : 'Record CAPA resolution'}
                            </Text>
                          </TouchableOpacity>
                        )}
                        {item.status === 'closed' && (
                          <Text style={styles.successCaption}>
                            Closed by independent verifier: {item.closureVerifiedByName || 'Identity not available'}
                          </Text>
                        )}
                      </View>
                    ) : activeCategory !== 'equipment' && activeCategory !== 'deviations' ? (
                      <View>
                        <Text style={[styles.itemTitle, { color: colors.text.primary }]}>
                          {firstText(item, ['name', 'title', 'code', 'productName']) || `Record #${idx + 1}`}
                        </Text>
                        <Text style={[styles.itemDetailText, { color: colors.text.secondary, marginTop: Spacing.xs }]}>
                          {firstText(item, ['notes', 'reason', 'description', 'status']) || 'Connected GMP Quality Record'}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ))
              )}
      </AppModal>
    );
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.container}
        style={styles.flexFill}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.primary} />}
      >
      <ScreenHeader
        title="GMP & AYUSH compliance"
        subtitle="Connected manufacturing quality controls & machinery mechanisms"
      />

      <WorkspaceTabs
        tabs={[
          { id: 'mechanisms', label: 'Registers', icon: 'layers-outline' },
          ...(canAudit ? [
            { id: 'audits' as ComplianceTab, label: 'Audits', icon: 'clipboard-outline' as const },
            { id: 'training' as ComplianceTab, label: 'Training', icon: 'school-outline' as const },
          ] : []),
        ]}
        value={tab}
        onChange={setTab}
        accessibilityLabel="Compliance registers"
      />

      {tab === 'mechanisms' ? (
        <Panel
          title="Quality registers"
          subtitle="Equipment calibration, deviations with CAPA, stability, recalls, vendor qualification and AYUSH specifications. A register opens its records."
          action={<WorkspaceButton label="Register machine" icon="add" variant="secondary" size="sm" onPress={() => setAddEquipmentModal(true)} />}
        >
          {loadError ? (
            <View style={styles.errorBlock}>
              <Text accessibilityRole="alert" style={styles.dangerText}>{loadError}</Text>
              <WorkspaceButton label="Retry compliance records" icon="refresh" variant="secondary" onPress={() => void load()} style={styles.alignStart} />
            </View>
          ) : null}
          {loading ? (
            <ListSkeleton rows={4} />
          ) : (
            cards.map(([title, items, key, iconName, desc], index) => (
              <ListRow
                key={key}
                last={index === cards.length - 1}
                title={title}
                meta={`${totals[key]} records${items.length < totals[key] ? ` (newest ${items.length} loaded)` : ''} · ${desc}`}
                leading={<Ionicons name={iconName} size={18} color={colors.primary} />}
                onPress={() => setActiveCategory(key)}
                accessibilityLabel={`Open ${title}`}
                trailing={<Ionicons name="chevron-forward" size={16} color={colors.text.muted} />}
              />
            ))
          )}
        </Panel>
      ) : null}

      {tab === 'audits' && canAudit ? <AuditRegisterPanel units={warehouses} /> : null}
      {tab === 'training' && canAudit ? <TrainingRegisterPanel currentUserId={user?.id} /> : null}

      <RegisterEquipmentModal
        open={addEquipmentModal}
        draft={eqForm}
        onChange={setEqForm}
        onClose={() => setAddEquipmentModal(false)}
        onSubmit={handleCreateEquipment}
        saving={savingEquipment}
      />

      <CalibrationModal
        open={calibrateModal}
        draft={calibForm}
        onChange={setCalibForm}
        onClose={() => setCalibrateModal(false)}
        onSubmit={handleCalibrateSubmit}
        saving={savingCalibration}
      />

      {deviationAction ? (
        <DeviationActionModal
          mode={deviationAction.mode}
          draft={deviationForm}
          onChange={setDeviationForm}
          onClose={() => setDeviationAction(null)}
          onSubmit={saveDeviationAction}
          saving={savingDeviation}
        />
      ) : null}

      {renderActiveCategoryDetails()}
      </ScrollView>
    </Screen>
  );
}
