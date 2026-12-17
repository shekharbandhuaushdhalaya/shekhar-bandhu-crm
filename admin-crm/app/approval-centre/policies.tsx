import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { PageHeader } from '../../components/PageHeader';
import { ModalFormDialog } from '../../components/ModalForm';
import { Screen } from '../../components/Screen';
import { AppTextInput } from '../../components/AppTextInput';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { usePermission } from '../../utils/permissions';
import { api } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import { formatMoneyAuto } from '../../utils/format';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography, Semibold } from '../../constants/theme';
import type { AutoApprovedSummary, DecisionPolicy, DecisionPolicyBand } from '../../utils/api/domains/decisions';

type Draft = {
  name: string;
  subjectType: string;
  autoApproveEnabled: boolean;
  autoApproveMax: string;
  escalationRole: string;
  escalationHours: string;
  bands: { minAmount: string; maxAmount: string; approverRoles: string; mode: 'any' | 'all' }[];
};

const EMPTY_DRAFT: Draft = {
  name: '',
  subjectType: '',
  autoApproveEnabled: false,
  autoApproveMax: '0',
  escalationRole: '',
  escalationHours: '24',
  bands: [{ minAmount: '0', maxAmount: '', approverRoles: 'manager', mode: 'any' }],
};

function draftFrom(policy: DecisionPolicy): Draft {
  return {
    name: policy.name,
    subjectType: policy.subjectType,
    autoApproveEnabled: Boolean(policy.autoApprove?.enabled),
    autoApproveMax: String(policy.autoApprove?.maxAmount ?? 0),
    escalationRole: policy.escalation?.role || '',
    escalationHours: String(policy.escalation?.afterHours ?? 24),
    bands: (policy.bands || []).map(band => ({
      minAmount: String(band.minAmount ?? 0),
      maxAmount: band.maxAmount === null || band.maxAmount === undefined ? '' : String(band.maxAmount),
      approverRoles: (band.approverRoles || []).join(', '),
      mode: band.mode === 'all' ? 'all' : 'any',
    })),
  };
}

function toNumber(value: string, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Mirrors the server's band rule so a mistake is caught while typing rather than after a
 * round trip: bands must meet end to end, and the top one must be open.
 */
function bandsProblem(draft: Draft): string | null {
  const bands = draft.bands
    .map((band, index) => ({
      index,
      min: toNumber(band.minAmount),
      max: band.maxAmount.trim() === '' ? null : toNumber(band.maxAmount, -1),
      roles: band.approverRoles.split(',').map(role => role.trim()).filter(Boolean),
    }))
    .sort((left, right) => left.min - right.min);

  for (const band of bands) {
    if (!band.roles.length) return `Band ${band.index + 1} needs at least one approver role.`;
    if (band.max !== null && band.max <= band.min) {
      return `Band ${band.index + 1}: the upper limit must be above the lower limit, or empty for no limit.`;
    }
  }
  if (bands[0].min !== 0) return 'The first band must start at 0, or small amounts would match nothing.';
  for (let index = 1; index < bands.length; index += 1) {
    if (bands[index].min !== bands[index - 1].max) {
      return `Band ${index + 1} must start where band ${index} ends (${bands[index - 1].max}), so no amount falls between them.`;
    }
  }
  const last = bands[bands.length - 1];
  if (last.max !== null) {
    return 'The last band must have no upper limit, or larger amounts would fall into it without anyone deciding that.';
  }
  return null;
}

function draftProblem(draft: Draft): string | null {
  if (!draft.name.trim()) return 'Give the policy a name.';
  if (!draft.subjectType.trim()) return 'Say which kind of decision this covers, for example purchase_order.';
  if (!draft.bands.length) return 'Add at least one approval band.';
  const bandIssue = bandsProblem(draft);
  if (bandIssue) return bandIssue;
  if (draft.autoApproveEnabled && toNumber(draft.autoApproveMax, -1) < 0) {
    return 'The auto-approve ceiling cannot be negative.';
  }
  return null;
}

function draftToBody(draft: Draft) {
  const bands: DecisionPolicyBand[] = draft.bands.map(band => ({
    minAmount: toNumber(band.minAmount),
    maxAmount: band.maxAmount.trim() === '' ? null : toNumber(band.maxAmount),
    approverRoles: band.approverRoles.split(',').map(role => role.trim()).filter(Boolean),
    mode: band.mode,
  }));
  return {
    name: draft.name.trim(),
    subjectType: draft.subjectType.trim(),
    bands,
    autoApprove: { enabled: draft.autoApproveEnabled, maxAmount: toNumber(draft.autoApproveMax) },
    escalation: { afterHours: Math.max(1, toNumber(draft.escalationHours, 24)), role: draft.escalationRole.trim() },
  };
}

function describeBand(band: DecisionPolicyBand): string {
  const range = band.maxAmount === null || band.maxAmount === undefined
    ? `above ${band.minAmount}`
    : `${band.minAmount} to ${band.maxAmount}`;
  return `${range}: ${band.approverRoles.join(band.mode === 'all' ? ' and ' : ' or ')}`;
}

export default function DecisionPoliciesScreen() {
  const { can } = usePermission();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const canManage = can('decision:manage');
  const [policies, setPolicies] = useState<DecisionPolicy[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<DecisionPolicy | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [autoApproved, setAutoApproved] = useState<AutoApprovedSummary | null>(null);

  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let active = true;
    api.getDecisionPolicies()
      .then(next => {
        if (!active) return;
        setPolicies(next);
        setError('');
      })
      .catch(loadError => {
        if (active) setError(messageOf(loadError, 'Approval policies could not be loaded.'));
      });
    api.getAutoApprovedSummary(30)
      .then(next => { if (active) setAutoApproved(next); })
      .catch(() => { if (active) setAutoApproved(null); });
    return () => { active = false; };
  }, [reloadKey]);

  const startNew = () => {
    setEditing(null);
    setDraft(EMPTY_DRAFT);
    setFormError('');
    setOpen(true);
  };

  const startEdit = (policy: DecisionPolicy) => {
    setEditing(policy);
    setDraft(draftFrom(policy));
    setFormError('');
    setOpen(true);
  };

  const save = async () => {
    if (saving) return;
    const problem = draftProblem(draft);
    if (problem) { setFormError(problem); return; }
    setSaving(true);
    setFormError('');
    try {
      const body = draftToBody(draft);
      if (editing) {
        await api.updateDecisionPolicy(editing._id, body);
        setNotice(`${body.name} updated. New requests follow it immediately.`);
      } else {
        await api.createDecisionPolicy(body);
        setNotice(`${body.name} created.`);
      }
      setOpen(false);
      setReloadKey(key => key + 1);
    } catch (saveError) {
      setFormError(messageOf(saveError, 'The policy could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  const setBand = (index: number, patch: Partial<Draft['bands'][number]>) => {
    setDraft(current => ({
      ...current,
      bands: current.bands.map((band, position) => (position === index ? { ...band, ...patch } : band)),
    }));
  };

  const fields = [
    { key: 'name', label: 'Policy name', required: true, wide: true,
      control: <AppTextInput value={draft.name} onChangeText={value => setDraft(current => ({ ...current, name: value }))} placeholder="Purchase order approval" editable={!saving} accessibilityLabel="Policy name" /> },
    { key: 'subjectType', label: 'Decision type', required: true, wide: true,
      control: <AppTextInput value={draft.subjectType} onChangeText={value => setDraft(current => ({ ...current, subjectType: value }))} placeholder="purchase_order" editable={!saving} accessibilityLabel="Decision type" /> },
    ...draft.bands.flatMap((band, index) => ([
      { key: `band-${index}-min`, label: `Band ${index + 1} from`, required: true,
        control: <AppTextInput value={band.minAmount} onChangeText={value => setBand(index, { minAmount: value })} keyboardType="numeric" editable={!saving} accessibilityLabel={`Band ${index + 1} lower limit`} /> },
      { key: `band-${index}-max`, label: 'To (empty means no limit)',
        control: <AppTextInput value={band.maxAmount} onChangeText={value => setBand(index, { maxAmount: value })} keyboardType="numeric" editable={!saving} accessibilityLabel={`Band ${index + 1} upper limit`} /> },
      { key: `band-${index}-roles`, label: 'Approver roles, comma separated', required: true, wide: true,
        control: <AppTextInput value={band.approverRoles} onChangeText={value => setBand(index, { approverRoles: value })} placeholder="manager, admin" editable={!saving} accessibilityLabel={`Band ${index + 1} approver roles`} /> },
      { key: `band-${index}-mode`, label: 'Needs', wide: true,
        control: (
          <View style={styles.inlineRow}>
            {(['any', 'all'] as const).map(mode => (
              <TouchableOpacity key={mode} onPress={() => setBand(index, { mode })} style={[styles.chip, band.mode === mode && styles.chipActive]} accessibilityRole="button" accessibilityState={{ selected: band.mode === mode }} accessibilityLabel={`Band ${index + 1} needs ${mode === 'any' ? 'any one approver' : 'every approver'}`}>
                <Text style={[styles.chipText, band.mode === mode && styles.chipTextActive]}>{mode === 'any' ? 'Any one' : 'Every one'}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) },
    ])),
    { key: 'autoApproveMax', label: 'Auto-approve up to (0 turns it off)', wide: true,
      control: <AppTextInput value={draft.autoApproveMax} onChangeText={value => setDraft(current => ({ ...current, autoApproveMax: value }))} keyboardType="numeric" editable={!saving} accessibilityLabel="Auto-approve ceiling" /> },
    { key: 'escalationRole', label: 'Escalate to role after the deadline', wide: true,
      control: <AppTextInput value={draft.escalationRole} onChangeText={value => setDraft(current => ({ ...current, escalationRole: value }))} placeholder="admin" editable={!saving} accessibilityLabel="Escalation role" /> },
    { key: 'escalationHours', label: 'Deadline in hours', wide: true,
      control: <AppTextInput value={draft.escalationHours} onChangeText={value => setDraft(current => ({ ...current, escalationHours: value }))} keyboardType="numeric" editable={!saving} accessibilityLabel="Escalation hours" /> },
  ];

  return (
    <Screen
      header={<PageHeader title="Approval policies" showTitle subtitle="Who approves what, by value, and when it escalates. Changes apply to new requests immediately." />}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {canManage ? (
          <WorkspaceButton label="New policy" onPress={startNew} variant="primary" />
        ) : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {policies === null ? <Text style={styles.muted}>Loading policies…</Text> : null}
        {policies !== null && !policies.length && !error ? (
          <View style={styles.empty}>
            <Ionicons name="options-outline" size={28} color={colors.text.muted} />
            <Text style={styles.emptyTitle}>No policies yet</Text>
            <Text style={styles.emptyText}>Until a policy exists for a decision type, requests for it are not routed to anyone.</Text>
          </View>
        ) : null}
        {autoApproved && autoApproved.count > 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Approved without a person</Text>
            <Text style={styles.cardSubtitle}>Last 30 days, {autoApproved.count} requests totalling {formatMoneyAuto(autoApproved.amount)}</Text>
            <Text style={styles.bandLine}>Every one of these was approved by a policy ceiling, not by an approver. The decision log records the policy and the ceiling for each.</Text>
            {autoApproved.byType.slice(0, 4).map(row => (
              <Text key={row.type} style={styles.bandLine}>{row.type}: {row.count} · {formatMoneyAuto(row.amount)}</Text>
            ))}
          </View>
        ) : null}
        {(policies || []).map(policy => (
          <View key={policy._id} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>{policy.name}</Text>
              {!policy.isActive ? <Text style={styles.inactive}>Inactive</Text> : null}
            </View>
            <Text style={styles.cardSubtitle}>{policy.subjectType}</Text>
            {policy.bands.map((band, index) => (
              <Text key={`${policy._id}-band-${index}`} style={styles.bandLine}>{describeBand(band)}</Text>
            ))}
            {policy.autoApprove?.enabled ? (
              <Text style={styles.bandLine}>Up to {policy.autoApprove.maxAmount} approves itself and is reported afterwards.</Text>
            ) : null}
            {policy.escalation?.role ? (
              <Text style={styles.bandLine}>Unanswered after {policy.escalation.afterHours} hours escalates to {policy.escalation.role}.</Text>
            ) : null}
            {canManage ? (
              <View style={styles.cardActions}>
                <WorkspaceButton label="Edit" onPress={() => startEdit(policy)} variant="secondary" />
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
      <ModalFormDialog
        visible={open}
        onClose={() => { if (!saving) setOpen(false); }}
        title={editing ? `Edit ${editing.name}` : 'New approval policy'}
        size="md"
        dismissOnBackdrop={!saving}
        busy={saving}
        error={formError || undefined}
        fields={fields}
        footer={[
          { label: 'Cancel', onPress: () => setOpen(false), variant: 'secondary', disabled: saving },
          { label: 'Save policy', onPress: save, primary: true, variant: 'primary', loading: saving, disabled: saving },
        ]}
      />
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.md },
  card: { padding: Spacing.lg, borderRadius: Radius.md, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, gap: Spacing.xs },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  cardTitle: { ...Typography.body, color: colors.text.primary, ...Semibold },
  cardSubtitle: { ...Typography.caption, color: colors.text.muted },
  bandLine: { ...Typography.bodySm, color: colors.text.secondary },
  inactive: { ...Typography.caption, color: colors.text.muted, paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border },
  cardActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  inlineRow: { flexDirection: 'row', gap: Spacing.sm },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border },
  chipActive: { borderColor: colors.primary, borderWidth: 2 },
  chipText: { ...Typography.bodySm, color: colors.text.secondary },
  chipTextActive: { color: colors.primary, ...Semibold },
  empty: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xl },
  emptyTitle: { ...Typography.body, color: colors.text.primary },
  emptyText: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center' },
  notice: { ...Typography.bodySm, color: colors.text.secondary },
  error: { ...Typography.bodySm, color: colors.danger },
  muted: { ...Typography.bodySm, color: colors.text.muted },
});
