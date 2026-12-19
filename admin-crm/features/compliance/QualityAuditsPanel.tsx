import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput } from '../../components/AppTextInput';
import { CustomDatePicker } from '../../components/CustomDatePicker';
import { ListRow, ListSkeleton } from '../../components/ListRow';
import { ModalFormDialog, type ModalFormField } from '../../components/ModalForm';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { SearchableSelect } from '../../components/SearchableSelect';
import { EmptyState, Panel, StatusPill, WorkspaceError } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { api } from '../../utils/api';
import type { FirmOperator, InternalAudit, TrainingRecord, Warehouse } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import { formatDate } from '../../utils/format';
import { usePermission } from '../../utils/permissions';
import { useToast } from '../../utils/ToastContext';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { useStyles } from '../../utils/themeContext';
import { createStyles } from './complianceStyles';

const today = () => new Date().toISOString().slice(0, 10);

const AUDIT_LABEL: Record<InternalAudit['status'], string> = {
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
};

const auditTone = (status: InternalAudit['status']) => (
  status === 'completed' ? 'success' : status === 'in_progress' ? 'warning' : 'neutral'
) as 'success' | 'warning' | 'neutral';

const findingTone = (severity?: 'minor' | 'major' | 'critical') => (
  severity === 'critical' ? 'danger' : severity === 'major' ? 'warning' : 'neutral'
) as 'danger' | 'warning' | 'neutral';

const trainingTone = (status: TrainingRecord['status']) => (
  status === 'verified' ? 'success' : status === 'rejected' ? 'danger' : 'warning'
) as 'success' | 'danger' | 'warning';

const trainingLabel = (status: TrainingRecord['status']) => (
  status === 'verified' ? 'Verified' : status === 'rejected' ? 'Rejected' : 'Awaiting verification'
);

/**
 * Planned internal audits with their findings. The row is the whole record: a tap expands the
 * findings in place, and the row offers only the action its status allows, so a register never
 * shows three buttons of equal weight.
 */
export function AuditRegisterPanel({ units }: { units: Warehouse[] }) {
  const styles = useStyles(createStyles);
  const { showToast } = useToast();

  const audits = useRetainedQuery<InternalAudit[]>(
    'compliance:internal-audits',
    useCallback(() => api.getInternalAudits(), []),
    'Internal audits could not be loaded.',
  );

  const [busyId, setBusyId] = useState('');
  const [expandedId, setExpandedId] = useState('');
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleError, setScheduleError] = useState('');
  const [scheduleForm, setScheduleForm] = useState({ manufacturingUnitId: '', scheduledDate: today(), scope: '' });
  const [scheduleFieldError, setScheduleFieldError] = useState<{ unit?: string; date?: string }>({});

  const [completing, setCompleting] = useState<InternalAudit | null>(null);
  const [completeSaving, setCompleteSaving] = useState(false);
  const [completeError, setCompleteError] = useState('');
  const [completeForm, setCompleteForm] = useState({ completedDate: today(), area: '', observation: '', severity: 'minor' as 'minor' | 'major' | 'critical' });
  const [completeFieldError, setCompleteFieldError] = useState<{ date?: string; observation?: string }>({});

  const rows = audits.data ?? [];
  const unitName = (id: string) => units.find(unit => unit._id === id)?.name || 'Manufacturing unit';

  const openSchedule = () => {
    setScheduleForm({ manufacturingUnitId: units[0]?._id || '', scheduledDate: today(), scope: '' });
    setScheduleFieldError({});
    setScheduleError('');
    setScheduleOpen(true);
  };

  const submitSchedule = async () => {
    const nextErrors: typeof scheduleFieldError = {};
    if (!scheduleForm.manufacturingUnitId) nextErrors.unit = 'Choose the manufacturing unit being audited.';
    if (!scheduleForm.scheduledDate) nextErrors.date = 'A scheduled date is required.';
    setScheduleFieldError(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setScheduleSaving(true);
    setScheduleError('');
    try {
      const audit = await api.createInternalAudit({
        manufacturingUnitId: scheduleForm.manufacturingUnitId,
        scheduledDate: scheduleForm.scheduledDate,
        scope: scheduleForm.scope.trim() || undefined,
      });
      audits.patch([audit, ...rows]);
      setScheduleOpen(false);
      showToast(`Audit scheduled for ${formatDate(audit.scheduledDate)}.`, 'success');
    } catch (err) {
      setScheduleError(messageOf(err, 'The audit could not be scheduled.'));
    } finally {
      setScheduleSaving(false);
    }
  };

  const startAudit = async (audit: InternalAudit) => {
    setBusyId(audit._id);
    try {
      const updated = await api.updateInternalAudit(audit._id, { status: 'in_progress' });
      audits.patch(rows.map(row => (row._id === updated._id ? updated : row)));
      showToast('Audit started.', 'success');
    } catch (err) {
      showToast(messageOf(err, 'The audit could not be started.'), 'error');
    } finally {
      setBusyId('');
    }
  };

  const openComplete = (audit: InternalAudit) => {
    setCompleteForm({ completedDate: today(), area: '', observation: '', severity: 'minor' });
    setCompleteFieldError({});
    setCompleteError('');
    setCompleting(audit);
  };

  const submitComplete = async () => {
    if (!completing) return;
    const nextErrors: typeof completeFieldError = {};
    if (!completeForm.completedDate) nextErrors.date = 'A completion date is required.';
    else if (completeForm.completedDate < completing.scheduledDate.slice(0, 10)) nextErrors.date = 'The completion date cannot fall before the scheduled date.';
    else if (completeForm.completedDate > today()) nextErrors.date = 'The completion date cannot be in the future.';
    if (completeForm.observation.trim() && !completeForm.area.trim()) nextErrors.observation = 'Name the area the finding belongs to.';
    setCompleteFieldError(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const findings = [...(completing.findings ?? [])];
    if (completeForm.observation.trim()) {
      findings.push({ area: completeForm.area.trim(), observation: completeForm.observation.trim(), severity: completeForm.severity });
    }

    setCompleteSaving(true);
    setCompleteError('');
    try {
      const updated = await api.updateInternalAudit(completing._id, {
        status: 'completed',
        completedDate: completeForm.completedDate,
        findings,
      });
      audits.patch(rows.map(row => (row._id === updated._id ? updated : row)));
      setCompleting(null);
      showToast('Audit completed and locked.', 'success');
    } catch (err) {
      setCompleteError(messageOf(err, 'The audit could not be completed.'));
    } finally {
      setCompleteSaving(false);
    }
  };

  const scheduleFields: ModalFormField[] = [
    {
      key: 'unit', label: 'Manufacturing unit', required: true, error: scheduleFieldError.unit,
      control: (
        <ResponsiveSelect
          value={scheduleForm.manufacturingUnitId}
          onChange={manufacturingUnitId => setScheduleForm(f => ({ ...f, manufacturingUnitId }))}
          placeholder={units.length ? 'Select the unit' : 'No manufacturing unit configured'}
          accessibilityLabel="Manufacturing unit to audit"
          options={units.map(unit => ({ value: unit._id, label: unit.name }))}
        />
      ),
    },
    {
      key: 'date', label: 'Scheduled date', required: true, error: scheduleFieldError.date,
      control: <CustomDatePicker value={scheduleForm.scheduledDate} onChange={scheduledDate => setScheduleForm(f => ({ ...f, scheduledDate }))} placeholder="Audit date" />,
    },
    {
      key: 'scope', label: 'Scope', wide: true,
      description: 'Optional. What this audit covers, e.g. water system and HVAC.',
      control: <AppTextInput value={scheduleForm.scope} onChangeText={scope => setScheduleForm(f => ({ ...f, scope }))} placeholder="Areas, systems and processes in scope" accessibilityLabel="Audit scope" />,
    },
  ];

  const completeFields: ModalFormField[] = [
    {
      key: 'date', label: 'Completed on', required: true, error: completeFieldError.date,
      control: <CustomDatePicker value={completeForm.completedDate} onChange={completedDate => setCompleteForm(f => ({ ...f, completedDate }))} placeholder="Completion date" />,
    },
    {
      key: 'area', label: 'Finding area',
      control: <AppTextInput value={completeForm.area} onChangeText={area => setCompleteForm(f => ({ ...f, area }))} placeholder="e.g. Granulation room" accessibilityLabel="Finding area" />,
    },
    {
      key: 'severity', label: 'Severity',
      control: (
        <ResponsiveSelect
          value={completeForm.severity}
          onChange={severity => setCompleteForm(f => ({ ...f, severity: severity as 'minor' | 'major' | 'critical' }))}
          placeholder="Choose the severity"
          accessibilityLabel="Finding severity"
          options={[
            { value: 'minor', label: 'Minor', description: 'No product impact' },
            { value: 'major', label: 'Major', description: 'Correct before the next batch' },
            { value: 'critical', label: 'Critical', description: 'Stops release until closed' },
          ]}
        />
      ),
    },
    {
      key: 'observation', label: 'Finding', wide: true, error: completeFieldError.observation,
      description: 'Leave blank to close the audit with no new finding.',
      control: <AppTextInput value={completeForm.observation} onChangeText={observation => setCompleteForm(f => ({ ...f, observation }))} placeholder="What was seen" multiline numberOfLines={3} accessibilityLabel="Audit finding observation" />,
    },
  ];

  return (
    <Panel title="Internal audits" subtitle="Planned GMP audits and their findings. A completed audit is locked.">
      {audits.loading ? <ListSkeleton /> : null}
      {audits.error ? <WorkspaceError message={audits.error} onRetry={() => void audits.reload()} /> : null}
      {!audits.loading && !audits.error && rows.length === 0 ? (
        <EmptyState icon="clipboard-outline" title="No internal audit yet" message="Schedule the first audit to start the register." />
      ) : null}

      {rows.map((audit, index) => (
        <ListRow
          key={audit._id}
          last={index === rows.length - 1}
          title={unitName(audit.manufacturingUnitId)}
          meta={`${formatDate(audit.scheduledDate)}${audit.completedDate ? ` → completed ${formatDate(audit.completedDate)}` : ''} · ${audit.findings?.length || 0} finding${(audit.findings?.length || 0) === 1 ? '' : 's'}`}
          detail={audit.scope}
          onPress={() => setExpandedId(current => (current === audit._id ? '' : audit._id))}
          expandable
          expanded={expandedId === audit._id}
          accessibilityLabel={`Audit of ${unitName(audit.manufacturingUnitId)}, ${AUDIT_LABEL[audit.status]}`}
          accessibilityHint="Shows the findings recorded for this audit"
          trailing={(
            <>
              <StatusPill label={AUDIT_LABEL[audit.status]} tone={auditTone(audit.status)} />
              {audit.status === 'scheduled' ? (
                <WorkspaceButton label="Start" size="sm" variant="secondary" loading={busyId === audit._id} onPress={() => void startAudit(audit)} accessibilityLabel={`Start the audit of ${unitName(audit.manufacturingUnitId)}`} />
              ) : null}
              {audit.status === 'in_progress' ? (
                <WorkspaceButton label="Complete" size="sm" variant="secondary" icon="checkmark-done-outline" onPress={() => openComplete(audit)} accessibilityLabel={`Complete the audit of ${unitName(audit.manufacturingUnitId)}`} />
              ) : null}
            </>
          )}
        >
          {(audit.findings?.length ?? 0) === 0 ? (
            <Text style={styles.registerMeta}>No finding recorded.</Text>
          ) : (
            (audit.findings ?? []).map((finding, findingIndex) => (
              <View key={`${audit._id}-${findingIndex}`} style={styles.finding}>
                <View style={styles.findingHead}>
                  <Text style={styles.registerMain}>{finding.area}</Text>
                  <StatusPill label={finding.severity || 'minor'} tone={findingTone(finding.severity)} />
                </View>
                <Text style={styles.registerMeta}>{finding.observation}</Text>
                {finding.correctiveAction ? <Text style={styles.registerMeta}>Action: {finding.correctiveAction}</Text> : null}
              </View>
            ))
          )}
        </ListRow>
      ))}

      <WorkspaceButton label="Schedule audit" icon="add" variant="secondary" size="sm" style={styles.alignStart} onPress={openSchedule} />

      <ModalFormDialog
        visible={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        title="Schedule an internal audit"
        size="sm"
        busy={scheduleSaving}
        error={scheduleError}
        fields={scheduleFields}
        footer={[
          { label: 'Cancel', onPress: () => setScheduleOpen(false), variant: 'secondary' },
          { label: 'Schedule audit', onPress: submitSchedule, primary: true, loading: scheduleSaving },
        ]}
      />

      <ModalFormDialog
        visible={Boolean(completing)}
        onClose={() => setCompleting(null)}
        title="Complete this audit"
        subtitle="A completed audit cannot be edited; record every finding before you close it."
        size="sm"
        busy={completeSaving}
        error={completeError}
        fields={completeFields}
        footer={[
          { label: 'Cancel', onPress: () => setCompleting(null), variant: 'secondary' },
          { label: 'Complete audit', onPress: submitComplete, primary: true, loading: completeSaving },
        ]}
      />
    </Panel>
  );
}

/**
 * Operator training and the independent review that makes it usable. A batch stage is released
 * only against verified evidence, so the register carries the Review decision itself.
 */
export function TrainingRegisterPanel({ currentUserId }: { currentUserId?: string }) {
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const canVerify = usePermission().can('manufacturing:edit');

  const training = useRetainedQuery<TrainingRecord[]>(
    'compliance:training-records',
    useCallback(() => api.getTrainingRecords(), []),
    'Training records could not be loaded.',
  );

  const [operators, setOperators] = useState<{ value: string; label: string; sublabel?: string }[]>([]);
  const [operatorsOpen, setOperatorsOpen] = useState(false);
  const [trainingOpen, setTrainingOpen] = useState(false);
  const [trainingSaving, setTrainingSaving] = useState(false);
  const [trainingError, setTrainingError] = useState('');
  const [trainingForm, setTrainingForm] = useState({ userId: '', topic: '', trainedOn: today(), validUntil: '', certificateRef: '' });
  const [trainingFieldError, setTrainingFieldError] = useState<{ userId?: string; topic?: string; validUntil?: string; certificateRef?: string }>({});

  const [reviewing, setReviewing] = useState<TrainingRecord | null>(null);
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewForm, setReviewForm] = useState({ status: 'verified' as 'verified' | 'rejected', notes: '' });

  const rows = training.data ?? [];

  const loadOperators = useCallback(async () => {
    if (operators.length) return;
    try {
      const list = await api.getFirmOperators();
      setOperators(list.map((operator: FirmOperator) => ({ value: operator._id, label: operator.name || 'Unnamed', sublabel: operator.role })));
    } catch (err) {
      setTrainingError(messageOf(err, 'The operator list could not be loaded.'));
    }
  }, [operators.length]);

  const openTraining = () => {
    setTrainingForm({ userId: '', topic: '', trainedOn: today(), validUntil: '', certificateRef: '' });
    setTrainingFieldError({});
    setTrainingError('');
    setTrainingOpen(true);
    void loadOperators();
  };

  const submitTraining = async () => {
    const nextErrors: typeof trainingFieldError = {};
    if (!trainingForm.userId) nextErrors.userId = 'Choose the operator who was trained.';
    if (!trainingForm.topic.trim()) nextErrors.topic = 'Name the training topic.';
    if (!trainingForm.validUntil) nextErrors.validUntil = 'An expiry date is required; release checks read it.';
    else if (trainingForm.validUntil <= trainingForm.trainedOn) nextErrors.validUntil = 'The expiry date must fall after the training date.';
    if (!trainingForm.certificateRef.trim()) nextErrors.certificateRef = 'Record the certificate or attendance reference.';
    setTrainingFieldError(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setTrainingSaving(true);
    setTrainingError('');
    try {
      const record = await api.createTrainingRecord({
        userId: trainingForm.userId,
        topic: trainingForm.topic.trim(),
        trainedOn: trainingForm.trainedOn,
        validUntil: trainingForm.validUntil,
        certificateRef: trainingForm.certificateRef.trim(),
      });
      training.patch([record, ...rows]);
      setTrainingOpen(false);
      showToast(`Training recorded for ${record.userName || 'the operator'}.`, 'success');
    } catch (err) {
      setTrainingError(messageOf(err, 'The training record could not be saved.'));
    } finally {
      setTrainingSaving(false);
    }
  };

  const openReview = (record: TrainingRecord) => {
    setReviewForm({ status: 'verified', notes: '' });
    setReviewError('');
    setReviewing(record);
  };

  const submitReview = async () => {
    if (!reviewing) return;
    if (reviewForm.status === 'rejected' && reviewForm.notes.trim().length < 10) {
      setReviewError('Say why the evidence is rejected; the trainer reads this.');
      return;
    }
    setReviewSaving(true);
    setReviewError('');
    try {
      const updated = await api.verifyTrainingRecord(reviewing._id, {
        status: reviewForm.status,
        notes: reviewForm.notes.trim() || undefined,
      });
      training.patch(rows.map(row => (row._id === updated._id ? updated : row)));
      setReviewing(null);
      showToast(reviewForm.status === 'verified' ? 'Training evidence verified.' : 'Training evidence rejected.', 'success');
    } catch (err) {
      setReviewError(messageOf(err, 'The review could not be recorded.'));
    } finally {
      setReviewSaving(false);
    }
  };

  const trainingFields: ModalFormField[] = [
    {
      key: 'userId', label: 'Operator', required: true, error: trainingFieldError.userId, wide: true,
      control: (
        <SearchableSelect
          value={trainingForm.userId}
          onSelect={option => { setTrainingForm(f => ({ ...f, userId: option.value })); setOperatorsOpen(false); }}
          open={operatorsOpen}
          onToggleOpen={setOperatorsOpen}
          placeholder={operators.length ? 'Select the operator who was trained' : 'Loading operators…'}
          accessibilityLabel="Operator who was trained"
          options={operators}
          maxHeight={220}
        />
      ),
    },
    {
      key: 'topic', label: 'Topic', required: true, error: trainingFieldError.topic, wide: true,
      control: <AppTextInput value={trainingForm.topic} onChangeText={topic => setTrainingForm(f => ({ ...f, topic }))} placeholder="e.g. GMP gowning and hygiene" accessibilityLabel="Training topic" />,
    },
    {
      key: 'trainedOn', label: 'Trained on', required: true,
      control: <CustomDatePicker value={trainingForm.trainedOn} onChange={trainedOn => setTrainingForm(f => ({ ...f, trainedOn }))} placeholder="Training date" />,
    },
    {
      key: 'validUntil', label: 'Valid until', required: true, error: trainingFieldError.validUntil,
      description: 'Release checks refuse a stage when this has passed.',
      control: <CustomDatePicker value={trainingForm.validUntil} onChange={validUntil => setTrainingForm(f => ({ ...f, validUntil }))} placeholder="Expiry date" />,
    },
    {
      key: 'certificateRef', label: 'Certificate reference', required: true, error: trainingFieldError.certificateRef, wide: true,
      control: <AppTextInput value={trainingForm.certificateRef} onChangeText={certificateRef => setTrainingForm(f => ({ ...f, certificateRef }))} placeholder="e.g. TRN-2026-014" accessibilityLabel="Certificate reference" />,
    },
  ];

  return (
    <Panel title="Training records" subtitle="Evidence for the training a batch stage needs. Someone other than the trainer verifies it.">
      {training.loading ? <ListSkeleton /> : null}
      {training.error ? <WorkspaceError message={training.error} onRetry={() => void training.reload()} /> : null}
      {!training.loading && !training.error && rows.length === 0 ? (
        <EmptyState icon="school-outline" title="No training recorded yet" message="A stage cannot be released until its operator has valid training evidence." />
      ) : null}

      {rows.map((record, index) => {
        const isTrainer = String(record.trainedByUser || '') === String(currentUserId || '');
        return (
          <ListRow
            key={record._id}
            last={index === rows.length - 1}
            title={`${record.userName || 'Operator'} · ${record.topic}`}
            meta={`Trained ${formatDate(record.trainedOn)} by ${record.trainedBy} · valid to ${formatDate(record.validUntil)}`}
            detail={`Certificate ${record.certificateRef}${record.verifiedByName ? ` · verified by ${record.verifiedByName}` : ''}`}
            trailing={(
              <>
                <StatusPill label={trainingLabel(record.status)} tone={trainingTone(record.status)} />
                {record.status === 'pending_verification' && canVerify && !isTrainer ? (
                  <WorkspaceButton label="Review" size="sm" variant="secondary" icon="shield-checkmark-outline" onPress={() => openReview(record)} accessibilityLabel={`Review the training evidence for ${record.userName || 'this operator'}`} />
                ) : null}
              </>
            )}
          />
        );
      })}

      <WorkspaceButton label="Record training" icon="add" variant="secondary" size="sm" style={styles.alignStart} onPress={openTraining} />

      <ModalFormDialog
        visible={Boolean(reviewing)}
        onClose={() => setReviewing(null)}
        title={reviewing ? `Review training: ${reviewing.topic}` : 'Review training'}
        subtitle={reviewing ? `${reviewing.userName || 'Operator'} · certificate ${reviewing.certificateRef}` : undefined}
        size="sm"
        busy={reviewSaving}
        error={reviewError}
        fields={[
          {
            key: 'status', label: 'Decision', required: true,
            control: (
              <ResponsiveSelect
                value={reviewForm.status}
                onChange={status => setReviewForm(f => ({ ...f, status: status as 'verified' | 'rejected' }))}
                placeholder="Choose the decision"
                accessibilityLabel="Training review decision"
                options={[
                  { value: 'verified', label: 'Verified', description: 'The operator may complete stages this training covers' },
                  { value: 'rejected', label: 'Rejected', description: 'The evidence is not acceptable' },
                ]}
              />
            ),
          },
          {
            key: 'notes', label: 'Notes', wide: true,
            description: reviewForm.status === 'rejected' ? 'Required when rejecting; at least 10 characters.' : 'Optional. Kept with the record.',
            control: <AppTextInput value={reviewForm.notes} onChangeText={notes => setReviewForm(f => ({ ...f, notes }))} placeholder="What you checked" multiline numberOfLines={3} accessibilityLabel="Training review notes" />,
          },
        ]}
        note="A decision is final: the server accepts a review only once, and only from someone other than the trainer."
        footer={[
          { label: 'Cancel', onPress: () => setReviewing(null), variant: 'secondary' },
          { label: 'Record decision', onPress: submitReview, primary: true, loading: reviewSaving },
        ]}
      />

      <ModalFormDialog
        visible={trainingOpen}
        onClose={() => setTrainingOpen(false)}
        title="Record operator training"
        subtitle="It stays unverified until someone other than the trainer checks the certificate."
        size="md"
        busy={trainingSaving}
        error={trainingError}
        fields={trainingFields}
        footer={[
          { label: 'Cancel', onPress: () => setTrainingOpen(false), variant: 'secondary' },
          { label: 'Save training', onPress: submitTraining, primary: true, loading: trainingSaving },
        ]}
      />
    </Panel>
  );
}
