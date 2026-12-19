import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput } from '../../components/AppTextInput';
import { CustomDatePicker } from '../../components/CustomDatePicker';
import { ModalFormDialog, type ModalFormField } from '../../components/ModalForm';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { RowActionMenu } from '../../components/RowActionMenu';
import { ListRow } from '../../components/ListRow';
import { SearchableSelect } from '../../components/SearchableSelect';
import { EmptyState, Panel, StatusPill, WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { api } from '../../utils/api';
import type { CommissionPolicy, MedicalRepresentative } from '../../utils/api';
import { useConfirm } from '../../utils/ConfirmContext';
import { messageOf } from '../../utils/errorMessage';
import { formatDate } from '../../utils/format';
import { usePermission } from '../../utils/permissions';
import { useToast } from '../../utils/ToastContext';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { useStyles } from '../../utils/themeContext';
import { createStyles } from './salesWorkspaceStyles';

const STATUS_LABEL: Record<CommissionPolicy['approvalStatus'], string> = {
  draft: 'Draft',
  pending_approval: 'Awaiting approval',
  approved: 'Approved',
  rejected: 'Rejected',
  superseded: 'Superseded',
};

const statusTone = (policy: CommissionPolicy) => (
  policy.approvalStatus === 'approved' ? 'success'
    : policy.approvalStatus === 'rejected' ? 'danger'
      : policy.approvalStatus === 'pending_approval' ? 'warning'
        : 'neutral'
) as 'success' | 'danger' | 'warning' | 'neutral';

const scopeOf = (policy: CommissionPolicy) => (policy.appliesTo === 'all' ? 'All salespeople' : 'One salesperson');
const basisOf = (policy: CommissionPolicy) => (policy.basis === 'collections' ? 'collections' : 'net sales');
const rateOf = (policy: CommissionPolicy) => (
  policy.slabs?.length ? `${policy.slabs.length} slabs` : `${policy.percent}%`
);

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Commission policies are versioned and maker-checked: one operator proposes, a different one
 * approves, and only an approved policy is payable. The list therefore shows who proposed each
 * version and withholds the approve button from that same person.
 */
export function CommissionPoliciesPanel({ currentUserId }: { currentUserId?: string }) {
  const styles = useStyles(createStyles);
  const perm = usePermission();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const canManage = perm.can('commission:manage');
  const canApprove = perm.can('commission:approve');

  const { data, error, loading, reload, patch } = useRetainedQuery<CommissionPolicy[]>(
    'commission:policies',
    useCallback(() => api.getCommissionPolicies(), []),
    'Unable to load commission policies.',
  );
  const policies = data ?? [];
  const [busyId, setBusyId] = useState('');

  const [proposeOpen, setProposeOpen] = useState(false);
  const [proposeSaving, setProposeSaving] = useState(false);
  const [proposeError, setProposeError] = useState('');
  const [form, setForm] = useState({
    name: '', appliesTo: 'all' as 'all' | 'mr', personId: '', basis: 'net_sales' as 'net_sales' | 'collections',
    percent: '', validFrom: today(), validUntil: '',
  });
  const [formErrors, setFormErrors] = useState<{ name?: string; personId?: string; percent?: string; validUntil?: string }>({});
  const [people, setPeople] = useState<{ value: string; label: string; sublabel?: string }[]>([]);
  const [peopleOpen, setPeopleOpen] = useState(false);

  const [rejecting, setRejecting] = useState<CommissionPolicy | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [rejectSaving, setRejectSaving] = useState(false);

  const loadPeople = useCallback(async () => {
    if (people.length) return;
    try {
      const rows = await api.getMRs('', 'true', 1, 100);
      const list = Array.isArray(rows) ? rows : rows.items || [];
      setPeople(list.map((mr: MedicalRepresentative) => ({ value: mr._id, label: mr.name, sublabel: mr.territory })));
    } catch (err) {
      setProposeError(messageOf(err, 'The medical representative list could not be loaded.'));
    }
  }, [people.length]);

  const openPropose = () => {
    setForm({ name: '', appliesTo: 'all', personId: '', basis: 'net_sales', percent: '', validFrom: today(), validUntil: '' });
    setFormErrors({});
    setProposeError('');
    setProposeOpen(true);
  };

  const changeScope = (value: string) => {
    const appliesTo = value as 'all' | 'mr';
    setForm(f => ({ ...f, appliesTo, personId: '' }));
    if (appliesTo === 'mr') void loadPeople();
  };

  const submitProposal = async () => {
    const percent = Number(form.percent);
    const nextErrors: typeof formErrors = {};
    if (!form.name.trim()) nextErrors.name = 'Name the policy so a reviewer knows what they are approving.';
    if (form.appliesTo === 'mr' && !form.personId) nextErrors.personId = 'Choose the medical representative this policy covers.';
    if (form.percent.trim() === '' || !Number.isFinite(percent) || percent < 0 || percent > 100) nextErrors.percent = 'Enter a percentage between 0 and 100.';
    if (form.validUntil && form.validUntil <= form.validFrom) nextErrors.validUntil = 'The end date must fall after the start date.';
    setFormErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setProposeSaving(true);
    setProposeError('');
    try {
      const { policy, message } = await api.createCommissionPolicy({
        name: form.name.trim(),
        appliesTo: form.appliesTo,
        personId: form.appliesTo === 'mr' ? form.personId : null,
        basis: form.basis,
        percent,
        validFrom: form.validFrom,
        validUntil: form.validUntil || null,
      });
      patch([policy, ...policies]);
      setProposeOpen(false);
      showToast(message || 'Policy submitted for approval.', 'success');
    } catch (err) {
      setProposeError(messageOf(err, 'The policy could not be submitted.'));
    } finally {
      setProposeSaving(false);
    }
  };

  const approve = (policy: CommissionPolicy) => {
    confirm({
      title: `Approve "${policy.name}"?`,
      description: `It becomes payable from ${formatDate(policy.validFrom)}${policy.validUntil ? ` to ${formatDate(policy.validUntil)}` : ' with no end date'}. Your name is recorded as the approver.`,
      confirmLabel: 'Approve policy',
      iconName: 'shield-checkmark-outline',
      onConfirm: async () => {
        setBusyId(policy._id);
        try {
          const { policy: approved, message } = await api.approveCommissionPolicy(policy._id);
          patch(policies.map(row => (row._id === approved._id ? approved : row)));
          showToast(message || 'Policy approved.', 'success');
        } catch (err) {
          showToast(messageOf(err, 'The policy could not be approved.'), 'error');
        } finally {
          setBusyId('');
        }
      },
    });
  };

  const submitRejection = async () => {
    if (!rejecting) return;
    if (rejectReason.trim().length < 10) {
      setRejectError('Give a reason of at least 10 characters; it is kept with the policy.');
      return;
    }
    setRejectSaving(true);
    setRejectError('');
    try {
      const { policy, message } = await api.rejectCommissionPolicy(rejecting._id, rejectReason.trim());
      patch(policies.map(row => (row._id === policy._id ? policy : row)));
      setRejecting(null);
      setRejectReason('');
      showToast(message || 'Policy rejected.', 'success');
    } catch (err) {
      setRejectError(messageOf(err, 'The policy could not be rejected.'));
    } finally {
      setRejectSaving(false);
    }
  };

  const proposeFields: ModalFormField[] = [
    {
      key: 'name', label: 'Policy name', required: true, wide: true, error: formErrors.name,
      description: 'What the reviewer will see in the approval list.',
      control: <AppTextInput value={form.name} onChangeText={name => setForm(f => ({ ...f, name }))} placeholder="e.g. MR commission 2026-27" accessibilityLabel="Policy name" />,
    },
    {
      key: 'appliesTo', label: 'Applies to', required: true,
      control: (
        <ResponsiveSelect
          value={form.appliesTo}
          onChange={changeScope}
          placeholder="Choose the scope"
          accessibilityLabel="Scope of the policy"
          options={[
            { value: 'all', label: 'All salespeople', description: 'One rate for everyone' },
            { value: 'mr', label: 'One medical representative', description: 'A named person only' },
          ]}
        />
      ),
    },
    {
      key: 'basis', label: 'Calculated on', required: true,
      control: (
        <ResponsiveSelect
          value={form.basis}
          onChange={value => setForm(f => ({ ...f, basis: value as 'net_sales' | 'collections' }))}
          placeholder="Choose the basis"
          accessibilityLabel="Commission basis"
          options={[
            { value: 'net_sales', label: 'Net sales', description: 'Invoiced value after returns' },
            { value: 'collections', label: 'Collections', description: 'Money actually received' },
          ]}
        />
      ),
    },
    ...(form.appliesTo === 'mr' ? [{
      key: 'personId', label: 'Medical representative', required: true, error: formErrors.personId,
      control: (
        <SearchableSelect
          value={form.personId}
          onSelect={option => { setForm(f => ({ ...f, personId: option.value })); setPeopleOpen(false); }}
          open={peopleOpen}
          onToggleOpen={setPeopleOpen}
          placeholder={people.length ? 'Select representative' : 'Loading representatives…'}
          accessibilityLabel="Medical representative the policy covers"
          options={people}
          maxHeight={220}
        />
      ),
    }] : []),
    {
      key: 'percent', label: 'Commission %', required: true, error: formErrors.percent,
      description: 'Percentage of the chosen basis.',
      control: <AppTextInput value={form.percent} onChangeText={percent => setForm(f => ({ ...f, percent }))} placeholder="e.g. 2.5" keyboardType="decimal-pad" accessibilityLabel="Commission percentage" />,
    },
    {
      key: 'validFrom', label: 'Effective from', required: true,
      control: <CustomDatePicker value={form.validFrom} onChange={validFrom => setForm(f => ({ ...f, validFrom }))} placeholder="Start date" />,
    },
    {
      key: 'validUntil', label: 'Effective until', error: formErrors.validUntil,
      description: 'Leave blank for a policy with no end date.',
      control: <CustomDatePicker value={form.validUntil} onChange={validUntil => setForm(f => ({ ...f, validUntil }))} placeholder="No end date" />,
    },
  ];

  return (
    <Panel title="Commission policies" subtitle="Proposed by one person, approved by another, and payable only between the dates it sets.">
      {loading ? <WorkspaceLoading title="Loading commission policies…" /> : null}
      {error ? (
        <View>
          <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
          <WorkspaceButton label="Retry" icon="refresh" variant="secondary" size="sm" onPress={() => void reload()} />
        </View>
      ) : null}
      {!loading && !error && policies.length === 0 ? (
        <EmptyState icon="document-text-outline" title="No commission policy yet" message="Commission stays at zero until an approved policy exists." />
      ) : null}

      {policies.map((policy, index) => {
        const mine = Boolean(currentUserId) && String(policy.createdByUserId || '') === String(currentUserId);
        const pending = policy.approvalStatus === 'pending_approval';
        const decision = pending && canApprove && !mine;
        return (
          <ListRow
            key={policy._id}
            last={index === policies.length - 1}
            title={policy.name}
            meta={`${scopeOf(policy)} · ${rateOf(policy)} of ${basisOf(policy)} · from ${formatDate(policy.validFrom)}${policy.validUntil ? ` to ${formatDate(policy.validUntil)}` : ' with no end date'}`}
            detail={pending ? `Proposed by ${policy.createdByName || 'an operator'}` : policy.approvalStatus === 'approved'
              ? `Approved by ${policy.approvedByName || 'an operator'}`
              : policy.approvalStatus === 'rejected'
                ? `Rejected by ${policy.rejectedByName || 'an operator'}${policy.rejectionReason ? `: ${policy.rejectionReason}` : ''}`
                : `Created by ${policy.createdByName || 'an operator'}`}
            trailing={(
              <>
                <StatusPill label={STATUS_LABEL[policy.approvalStatus]} tone={statusTone(policy)} />
                {pending && canApprove && mine ? <Text style={styles.rowSub}>Your own proposal</Text> : null}
                {decision ? (
                  <RowActionMenu
                    title={policy.name}
                    subtitle="Approving makes the policy payable from its start date."
                    accessibilityLabel={`Actions for the commission policy ${policy.name}`}
                    actions={[
                      { key: 'approve', label: 'Approve policy', icon: 'shield-checkmark-outline', onPress: () => approve(policy), hint: busyId === policy._id ? 'Approval in progress' : undefined, disabled: busyId === policy._id },
                      { key: 'reject', label: 'Reject policy', icon: 'close-circle-outline', danger: true, onPress: () => { setRejecting(policy); setRejectReason(''); setRejectError(''); } },
                    ]}
                  />
                ) : null}
              </>
            )}
          />
        );
      })}

      {canManage ? (
        <WorkspaceButton label="Propose policy" icon="add" variant="secondary" size="sm" style={styles.alignStart} onPress={openPropose} />
      ) : null}

      <ModalFormDialog
        visible={proposeOpen}
        onClose={() => setProposeOpen(false)}
        title="Propose a commission policy"
        subtitle="It stays inactive until someone else approves it."
        size="md"
        busy={proposeSaving}
        error={proposeError}
        fields={proposeFields}
        note="The approver cannot be the proposer, and an approved policy cannot overlap the dates of another approved policy for the same scope."
        footer={[
          { label: 'Cancel', onPress: () => setProposeOpen(false), variant: 'secondary' },
          { label: 'Submit for approval', onPress: submitProposal, primary: true, loading: proposeSaving },
        ]}
      />

      <ModalFormDialog
        visible={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title={rejecting ? `Reject "${rejecting.name}"?` : 'Reject policy'}
        subtitle="The policy stays inactive and the reason is kept with it."
        size="sm"
        busy={rejectSaving}
        error={rejectError}
        fields={[{
          key: 'reason', label: 'Reason', required: true, wide: true,
          description: 'At least 10 characters. The proposer reads this.',
          control: <AppTextInput value={rejectReason} onChangeText={setRejectReason} placeholder="e.g. Rate not agreed with finance" multiline numberOfLines={3} accessibilityLabel="Rejection reason" />,
        }]}
        footer={[
          { label: 'Cancel', onPress: () => setRejecting(null), variant: 'secondary' },
          { label: 'Reject policy', onPress: submitRejection, primary: true, loading: rejectSaving },
        ]}
      />
    </Panel>
  );
}
