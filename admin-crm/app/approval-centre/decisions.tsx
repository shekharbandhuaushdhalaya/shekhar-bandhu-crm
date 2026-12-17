import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { ModalFormDialog } from '../../components/ModalForm';
import { PageHeader } from '../../components/PageHeader';
import { Screen } from '../../components/Screen';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { EmptyState, Panel, StatusPill, WorkspaceError, WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { LightColors, Radius, Spacing, Typography, Semibold } from '../../constants/theme';
import { api } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import { formatDate, formatMoneyAuto } from '../../utils/format';
import { usePermission } from '../../utils/permissions';
import { useStyles } from '../../utils/themeContext';
import type { DecisionRow } from '../../utils/api/domains/decisions';

const TYPE_LABELS: Record<string, string> = {
  reorder: 'Reorder',
  dunning: 'Payment reminder',
  payment_run: 'Payment run',
  credit_release: 'Credit release',
  reconciliation: 'Stock reconciliation',
  stock_disposal: 'Stock write-off',
  purchase_requisition: 'Purchase requisition',
  purchase_order: 'Purchase order',
  supplier_return: 'Supplier return',
};

const TABS = [
  { key: 'pending', label: 'Waiting' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'expired', label: 'Expired' },
] as const;

type Tab = typeof TABS[number]['key'];
type Dialog = { row: DecisionRow; mode: 'approve' | 'reject' | 'withdraw' };

const TITLES: Record<Dialog['mode'], string> = {
  approve: 'Approve this request',
  reject: 'Reject this request',
  withdraw: 'Withdraw this request',
};

export default function DecisionInboxScreen() {
  const styles = useStyles(createStyles);
  const { can } = usePermission();
  const canApprove = can('decision:approve');
  const canWithdraw = can('decision:manage');

  const [tab, setTab] = useState<Tab>('pending');
  const [rows, setRows] = useState<DecisionRow[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const requestIdRef = useRef(0);

  const load = useCallback(async (status: Tab) => {
    const requestId = ++requestIdRef.current;
    setError('');
    try {
      const next = await api.listDecisions(status, 100);
      if (requestId === requestIdRef.current) setRows(next);
    } catch (loadError) {
      if (requestId === requestIdRef.current) setError(messageOf(loadError, 'Requests could not be loaded.'));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    setRows(null);
    load(tab);
    return () => { requestIdRef.current += 1; };
  }, [load, tab]));

  const openDialog = (row: DecisionRow, mode: Dialog['mode']) => {
    setDialog({ row, mode });
    setComment('');
    setDialogError('');
  };

  const submit = async () => {
    if (!dialog || busy) return;
    if ((dialog.mode === 'reject' || dialog.mode === 'withdraw') && comment.trim().length < 3) {
      setDialogError('Say why. The reason goes into the record.');
      return;
    }
    setBusy(true);
    setDialogError('');
    try {
      if (dialog.mode === 'withdraw') await api.cancelDecision(dialog.row._id, comment.trim());
      else await api.decideDecision(dialog.row._id, dialog.mode, comment.trim());
      setNotice(dialog.mode === 'withdraw' ? 'Withdrawn.' : dialog.mode === 'approve' ? 'Approved.' : 'Rejected.');
      setDialog(null);
      await load(tab);
    } catch (submitError) {
      setDialogError(messageOf(submitError, 'The decision could not be recorded.'));
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <PageHeader
      title="Decision inbox"
      showTitle
      subtitle="Every request the engine holds, whatever raised it — a reorder, a payment run, a credit release. Approving here decides; carrying it out happens in the workspace that owns it."
    />
  );

  if (rows === null && error) return <WorkspaceError message={error} onRetry={() => load(tab)} />;

  return (
    <Screen header={header}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.tabs}>
          {TABS.map(entry => (
            <WorkspaceButton
              key={entry.key}
              label={entry.label}
              onPress={() => setTab(entry.key)}
              variant={tab === entry.key ? 'primary' : 'secondary'}
            />
          ))}
        </View>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {rows === null && !error ? <WorkspaceLoading title="Loading requests" message="Reading the decision log." /> : null}
        {rows !== null ? (
          <Panel
            title={TABS.find(entry => entry.key === tab)?.label || ''}
            subtitle={tab === 'pending' ? 'Oldest due first. Nothing here has been decided.' : 'Settled requests, kept as the record.'}
          >
            {rows.length === 0 ? (
              <EmptyState
                icon="file-tray-outline"
                title={tab === 'pending' ? 'Nothing waiting' : 'Nothing here'}
                message={tab === 'pending' ? 'The rules raise a request when something needs a person.' : 'No request has reached this state in the window shown.'}
              />
            ) : null}
            {rows.map(row => (
              <View key={row._id} style={styles.card}>
                <View style={styles.cardHead}>
                  <View style={styles.flexFill}>
                    <Text style={styles.cardTitle}>
                      {TYPE_LABELS[row.type] || row.type} · {row.subjectLabel}
                    </Text>
                    <Text style={styles.cardMeta}>
                      {[
                        row.amount ? formatMoneyAuto(row.amount) : '',
                        row.dueAt && row.status === 'pending' ? `due ${formatDate(row.dueAt)}` : formatDate(row.createdAt),
                        row.steps.length ? `${row.currentStep + 1} of ${row.steps.length} · ${row.steps[row.currentStep]?.role || 'any approver'}` : 'no approver band',
                      ].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <StatusPill
                    label={row.status === 'auto_approved' ? 'Auto' : row.status}
                    tone={row.status === 'approved' ? 'success' : row.status === 'pending' ? 'warning' : 'neutral'}
                  />
                </View>
                {tab === 'pending' ? (
                  <View style={styles.cardActions}>
                    {canApprove ? (
                      <>
                        <WorkspaceButton label="Approve" onPress={() => openDialog(row, 'approve')} variant="primary" />
                        <WorkspaceButton label="Reject" onPress={() => openDialog(row, 'reject')} variant="secondary" />
                      </>
                    ) : null}
                    {canWithdraw ? (
                      <WorkspaceButton label="Withdraw" onPress={() => openDialog(row, 'withdraw')} variant="ghost" />
                    ) : null}
                  </View>
                ) : null}
              </View>
            ))}
          </Panel>
        ) : null}
      </ScrollView>
      <ModalFormDialog
        visible={Boolean(dialog)}
        title={TITLES[dialog?.mode || 'approve']}
        onClose={() => setDialog(null)}
        busy={busy}
        fields={[]}
        error={dialogError}
        footer={[
          { label: 'Cancel', onPress: () => setDialog(null), variant: 'secondary', disabled: busy },
          {
            label: TITLES[dialog?.mode || 'approve'].replace(' this request', ''),
            onPress: submit,
            primary: true,
            variant: dialog?.mode === 'approve' ? 'primary' : 'danger',
            loading: busy,
            disabled: busy,
          },
        ]}
      >
        <FormField
          label={dialog?.mode === 'approve' ? 'Comment' : 'Reason'}
          required={dialog?.mode !== 'approve'}
        >
          <AppTextInput
            value={comment}
            onChangeText={setComment}
            placeholder={dialog?.mode === 'approve' ? 'Optional note for the record' : 'Why'}
            multiline
          />
        </FormField>
      </ModalFormDialog>
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.lg },
  tabs: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  notice: { ...Typography.bodySm, color: colors.success, ...Semibold },
  error: { ...Typography.bodySm, color: colors.danger },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.xs, marginBottom: Spacing.sm },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  flexFill: { flex: 1 },
  cardTitle: { ...Typography.body, color: colors.text.primary, ...Semibold },
  cardMeta: { ...Typography.bodySm, color: colors.text.secondary },
  cardActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm, flexWrap: 'wrap' },
});
