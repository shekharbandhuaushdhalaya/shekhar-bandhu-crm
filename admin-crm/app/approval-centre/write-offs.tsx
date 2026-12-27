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
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';
import { api } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import { formatDate, formatMoneyAuto } from '../../utils/format';
import { usePermission } from '../../utils/permissions';
import { useStyles } from '../../utils/themeContext';
import type { StockDisposalDecision } from '../../utils/api/domains/decisions';

type Dialog = { decision: StockDisposalDecision; mode: 'approve' | 'reject' | 'execute' | 'withdraw' };

const DIALOG_TITLES: Record<Dialog['mode'], string> = {
  approve: 'Approve this write-off',
  reject: 'Reject this write-off',
  execute: 'Record the disposal',
  withdraw: 'Withdraw this request',
};

const DIALOG_ACTIONS: Record<Dialog['mode'], string> = {
  approve: 'Approve',
  reject: 'Reject',
  execute: 'Write off stock',
  withdraw: 'Withdraw',
};

export default function StockWriteOffsScreen() {
  const styles = useStyles(createStyles);
  const { can } = usePermission();
  const canApprove = can('decision:approve');
  const canExecute = can('inventory:edit');
  const canWithdraw = can('decision:manage');

  const [pending, setPending] = useState<StockDisposalDecision[] | null>(null);
  const [approved, setApproved] = useState<StockDisposalDecision[]>([]);
  const [writtenOff, setWrittenOff] = useState<StockDisposalDecision[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [reason, setReason] = useState('');
  const [qty, setQty] = useState('');
  const [witness, setWitness] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const requestIdRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setError('');
    try {
      const [open, settled] = await Promise.all([
        api.listDisposals('pending', 50),
        api.listDisposals('approved', 50),
      ]);
      if (requestId !== requestIdRef.current) return;
      setPending(open);
      setApproved(settled.filter(entry => !entry.execution?.at));
      setWrittenOff(settled.filter(entry => entry.execution?.at));
    } catch (loadError) {
      if (requestId === requestIdRef.current) setError(messageOf(loadError, 'Write-off requests could not be loaded.'));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    load();
    return () => { requestIdRef.current += 1; };
  }, [load]));

  const openDialog = (decision: StockDisposalDecision, mode: Dialog['mode']) => {
    setDialog({ decision, mode });
    setReason('');
    setQty(String(decision.evidence.qtyBoxes ?? ''));
    setWitness('');
    setDialogError('');
  };

  const submit = async () => {
    if (!dialog || busy) return;
    if ((dialog.mode === 'reject' || dialog.mode === 'withdraw') && !reason.trim()) {
      setDialogError('Say why this stock is not being written off.');
      return;
    }
    setBusy(true);
    setDialogError('');
    try {
      if (dialog.mode === 'execute') {
        const parsed = Number(qty);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          setDialogError('Enter how many boxes are leaving.');
          setBusy(false);
          return;
        }
        await api.executeDisposal(dialog.decision._id, {
          qtyBoxes: parsed,
          reason: reason.trim() || 'Expired stock written off',
          witnessName: witness.trim(),
        });
        setNotice(`${parsed} boxes written off and posted to the stock ledger.`);
      } else if (dialog.mode === 'withdraw') {
        await api.cancelDecision(dialog.decision._id, reason.trim());
        setNotice('Withdrawn. The lot is untouched and the reason is in the log.');
      } else {
        await api.decideDecision(dialog.decision._id, dialog.mode, reason.trim());
        setNotice(dialog.mode === 'approve' ? 'Approved. The stock stays until somebody records the disposal.' : 'Rejected.');
      }
      setDialog(null);
      await load();
    } catch (submitError) {
      setDialogError(messageOf(submitError, 'The request could not be completed.'));
    } finally {
      setBusy(false);
    }
  };

  if (pending === null && !error) return <WorkspaceLoading title="Loading write-off requests" message="Expiring lots awaiting a decision." />;
  if (error && pending === null) return <WorkspaceError message={error} onRetry={load} />;

  const renderCard = (decision: StockDisposalDecision, settled: boolean) => (
    <View key={decision._id} style={styles.card}>
      <View style={styles.cardHead}>
        <View style={styles.flexFill}>
          <Text style={styles.cardTitle}>{decision.subjectLabel}</Text>
          <Text style={styles.cardMeta}>
            {[
              decision.evidence.batchNo ? `Batch ${decision.evidence.batchNo}` : '',
              decision.evidence.qtyBoxes != null ? `${decision.evidence.qtyBoxes} boxes` : '',
              decision.evidence.daysLeft != null ? `${decision.evidence.daysLeft} days to expiry` : '',
              decision.amount ? formatMoneyAuto(decision.amount) : 'value unknown',
            ].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <StatusPill label={settled ? 'Approved' : 'Pending'} tone={settled ? 'success' : 'warning'} />
      </View>
      {decision.evidence.expiryDate ? (
        <Text style={styles.cardMeta}>Expires {formatDate(decision.evidence.expiryDate)}</Text>
      ) : null}
      <View style={styles.cardActions}>
        {!settled && canApprove ? (
          <>
            <WorkspaceButton label="Approve" onPress={() => openDialog(decision, 'approve')} variant="primary" />
            <WorkspaceButton label="Reject" onPress={() => openDialog(decision, 'reject')} variant="secondary" />
          </>
        ) : null}
        {!settled && canWithdraw ? (
          <WorkspaceButton label="Withdraw" onPress={() => openDialog(decision, 'withdraw')} variant="ghost" />
        ) : null}
        {settled && canExecute ? (
          <WorkspaceButton label="Record disposal" onPress={() => openDialog(decision, 'execute')} variant="primary" />
        ) : null}
      </View>
    </View>
  );

  return (
    <Screen header={<PageHeader title="Stock write-offs" showTitle subtitle="Lots past their date. Approval says the stock may go; recording the disposal is what takes it off the shelf and into the ledger." />}>
      <ScrollView contentContainerStyle={styles.content}>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <Panel title="Awaiting a decision" subtitle="Nothing moves until somebody approves.">
          {pending && pending.length === 0 ? <EmptyState icon="checkmark-done-outline" title="Nothing waiting" message="Expiry watch raises a request when a lot comes within its warning window." /> : null}
          {(pending || []).map(entry => renderCard(entry, false))}
        </Panel>
        <Panel title="Approved, not yet carried out" subtitle="These write-offs are still on the books. Approving is not disposing.">
          {approved.length === 0 ? <EmptyState icon="cube-outline" title="Nothing outstanding" message="Every approved write-off has been recorded against stock." /> : null}
          {approved.map(entry => renderCard(entry, true))}
        </Panel>
        <Panel title="Written off" subtitle="The stock is gone and the ledger says so. Kept here so the loop is visible, not just closed.">
          {writtenOff.length === 0 ? <EmptyState icon="archive-outline" title="Nothing written off yet" message="A disposal appears here once somebody records it against stock." /> : null}
          {writtenOff.map(entry => (
            <View key={entry._id} style={styles.card}>
              <View style={styles.cardHead}>
                <View style={styles.flexFill}>
                  <Text style={styles.cardTitle}>{entry.subjectLabel}</Text>
                  <Text style={styles.cardMeta}>
                    {[
                      entry.execution?.qtyBoxes != null ? `${entry.execution.qtyBoxes} boxes` : '',
                      entry.execution?.byName ? `by ${entry.execution.byName}` : '',
                      entry.execution?.at ? formatDate(entry.execution.at) : '',
                      entry.execution?.witnessName ? `witnessed by ${entry.execution.witnessName}` : '',
                    ].filter(Boolean).join(' · ')}
                  </Text>
                  {entry.execution?.reason ? <Text style={styles.cardMeta}>{entry.execution.reason}</Text> : null}
                </View>
                <StatusPill label="Written off" tone="neutral" />
              </View>
            </View>
          ))}
        </Panel>
      </ScrollView>
      <ModalFormDialog
        visible={Boolean(dialog)}
        title={DIALOG_TITLES[dialog?.mode || 'approve']}
        onClose={() => setDialog(null)}
        busy={busy}
        fields={[]}
        error={dialogError}
        footer={[
          { label: 'Cancel', onPress: () => setDialog(null), variant: 'secondary', disabled: busy },
          {
            label: DIALOG_ACTIONS[dialog?.mode || 'approve'],
            onPress: submit,
            primary: true,
            variant: dialog?.mode === 'reject' || dialog?.mode === 'withdraw' ? 'danger' : 'primary',
            loading: busy,
            disabled: busy,
          },
        ]}
      >
        {dialog?.mode === 'execute' ? (
          <>
            <FormField label="Boxes leaving" required description={`The lot holds ${dialog.decision.evidence.qtyBoxes ?? 0}.`}>
              <AppTextInput value={qty} onChangeText={setQty} keyboardType="decimal-pad" placeholder="0" />
            </FormField>
            <FormField label="Witness" description="Required in practice when the stock is destroyed rather than returned.">
              <AppTextInput value={witness} onChangeText={setWitness} placeholder="Who watched it destroyed" />
            </FormField>
          </>
        ) : null}
        <FormField
          label={dialog?.mode === 'withdraw' || dialog?.mode === 'reject' ? 'Reason' : 'Comment'}
          required={dialog?.mode === 'reject' || dialog?.mode === 'withdraw'}
        >
          <AppTextInput
            value={reason}
            onChangeText={setReason}
            placeholder={dialog?.mode === 'reject' ? 'Why this stock is not being written off' : 'Optional note for the record'}
            multiline
          />
        </FormField>
      </ModalFormDialog>
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.lg },
  notice: { ...Typography.body, color: colors.success, ...Typography.bodyStrong },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.xs, marginBottom: Spacing.sm },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  flexFill: { flex: 1 },
  cardTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cardMeta: { ...Typography.body, color: colors.text.secondary },
  cardActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm, flexWrap: 'wrap' },
});
