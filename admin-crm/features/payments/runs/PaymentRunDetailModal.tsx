import React, { useCallback, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { AppModal } from '../../../components/AppModal';
import { AppText as Text } from '../../../components/AppText';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { DetailRow, DetailCell } from '../../../components/DetailTable';
import { EntityHeader } from '../../../components/EntityHeader';
import { FormField } from '../../../components/FormField';
import { Money } from '../../../components/Money';
import { StatusPill, EmptyState } from '../../../components/WorkspacePrimitives';
import { InlineAlert } from '../../../components/InlineAlert';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { api } from '../../../utils/api';
import { formatDate, formatMoneyAuto } from '../../../utils/format';
import { useRetainedQuery } from '../../../utils/useRetainedQuery';
import { useAuth } from '../../../utils/auth';
import { useConfirm } from '../../../utils/ConfirmContext';
import { usePermission } from '../../../utils/permissions';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { useToast } from '../../../utils/ToastContext';
import { messageOf } from '../../../utils/errorMessage';
import { adviceAgrees, groupLinesByVendor, netOfTds, runActions } from './paymentRunView';
import { printPaymentAdvice } from './printPaymentAdvice';
import { createStyles } from './paymentRunStyles';

/** A rate as the schedule prints it: 0.1 → "0.1%", 0.001 → "0.1%", 0.02 → "2%". */
const percentLabel = (rate: number) => `${Number(((rate || 0) * 100).toFixed(3))}%`;

const ACTION_LABEL: Record<string, string> = { approve: 'Approve run', post: 'Post payments', cancel: 'Cancel run' };

export function PaymentRunDetailModal({ runId, onClose, onChanged }: { runId: string | null; onClose: () => void; onChanged: () => void }) {
  if (!runId) return null;
  return <PaymentRunDetailBody runId={runId} onClose={onClose} onChanged={onChanged} />;
}

function PaymentRunDetailBody({ runId, onClose, onChanged }: { runId: string; onClose: () => void; onChanged: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { user } = useAuth();
  const perm = usePermission();
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const { data: run, error, loading, patch } = useRetainedQuery(
    `payment-run:${runId}`,
    useCallback(() => api.getPaymentRun(runId), [runId]),
    'Unable to read the payment run.',
  );
  const [busy, setBusy] = useState('');
  const [cancelVisible, setCancelVisible] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const actions = run
    ? runActions(run, { userId: user?.id, canApprove: perm.can('payment:approve'), canCreate: perm.can('payment:create') })
    : [];
  const blocked = actions.find(action => !action.enabled);
  const vendors = run ? groupLinesByVendor(run.lines || []) : [];
  const withholding = new Map((run?.tds?.rows || []).map(row => [String(row.vendorId), row]));
  const tdsTotal = run?.tds?.total || 0;

  const runAction = async (kind: 'approve' | 'post') => {
    if (!run || busy) return;
    setBusy(kind);
    try {
      const updated = kind === 'approve' ? await api.approvePaymentRun(run._id) : await api.postPaymentRun(run._id);
      patch(updated);
      showToast(kind === 'approve' ? `${updated.runNo} approved.` : `${updated.runNo} paid: ${updated.paymentIds?.length || 0} payments posted.`, 'success');
      onChanged();
    } catch (error) {
      showToast(messageOf(error, `Unable to ${kind} the payment run.`), 'error');
    } finally {
      setBusy('');
    }
  };

  const post = () => {
    if (!run) return;
    confirm({
      title: `Pay ${run.runNo}?`,
      description: `This posts one payment per vendor, ${run.totals.invoices} invoices for ${formatMoneyAuto(run.totals.amount)}${tdsTotal > 0 ? `, ${formatMoneyAuto(tdsTotal)} of TDS withheld so ${formatMoneyAuto(netOfTds(run.totals.amount, tdsTotal))} leaves the bank` : ''}, in a single transaction. It cannot be undone from here.`,
      iconName: 'cash-outline',
      confirmLabel: 'Post payments',
      onConfirm: () => runAction('post'),
    });
  };

  const cancel = async () => {
    if (!run || busy) return;
    setBusy('cancel');
    try {
      const updated = await api.cancelPaymentRun(run._id, cancelReason.trim());
      patch(updated);
      setCancelVisible(false);
      showToast(`${updated.runNo} cancelled; its invoices are free for another run.`, 'success');
      onChanged();
    } catch (error) {
      showToast(messageOf(error, 'Unable to cancel the payment run.'), 'error');
    } finally {
      setBusy('');
    }
  };

  const printAdvice = async () => {
    if (!run || busy) return;
    setBusy('advice');
    try {
      const advice = await api.getPaymentRunAdvice(run._id);
      if (!adviceAgrees(advice)) {
        showToast('The advice does not add up to the run total. Refresh before printing it.', 'error');
        return;
      }
      printPaymentAdvice(advice);
    } catch (error) {
      showToast(messageOf(error, 'Unable to build the payment advice.'), 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <>
    <AppModal
      visible
      onClose={onClose}
      title={run ? `Payment run ${run.runNo}` : 'Payment run'}
      size="lg"
      bodyPadding="normal"
      footer={[
        { label: 'Close', variant: 'secondary', onPress: onClose },
        { label: 'Print advice', icon: 'print-outline', onPress: printAdvice, loading: busy === 'advice' },
      ]}
    >
      {error ? <InlineAlert message={error} /> : null}
      {loading || !run ? (
        <Text style={styles.mutedCaption}>Loading the run…</Text>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false}>
          <EntityHeader
            title={run.runNo}
            subtitle={`As on ${formatDate(run.asOfDate)} · invoices due on or before ${formatDate(run.dueOnOrBefore)}${run.createdByName ? ` · built by ${run.createdByName}` : ''}`}
            icon="cash-outline"
            titleAdornment={<StatusPill status={run.status} label={run.status.toUpperCase()} />}
          />

          <View style={styles.totalsCard}>
            <View>
              <Text style={styles.totalsLabel}>Vendors</Text>
              <Text style={styles.totalsValue}>{run.totals.vendors}</Text>
            </View>
            <View>
              <Text style={styles.totalsLabel}>Invoices</Text>
              <Text style={styles.totalsValue}>{run.totals.invoices}</Text>
            </View>
            <View>
              <Text style={styles.totalsLabel}>Total</Text>
              <Text style={styles.totalsValue}><Money value={run.totals.amount} /></Text>
            </View>
            {tdsTotal > 0 ? (
              <View>
                <Text style={styles.totalsLabel}>TDS held</Text>
                <Text style={styles.totalsValue}><Money value={tdsTotal} /></Text>
              </View>
            ) : null}
          </View>
          {tdsTotal > 0 ? (
            <Text style={styles.mutedCaption}>
              Net to the bank <Money value={netOfTds(run.totals.amount, tdsTotal)} /> once TDS is withheld. The vendor is credited the full amount.
            </Text>
          ) : null}

          <View style={styles.actionRow}>
            {actions.map(action => (
              <WorkspaceButton
                key={action.kind}
                label={ACTION_LABEL[action.kind]}
                variant={action.kind === 'cancel' ? 'secondary' : 'primary'}
                color={action.kind === 'cancel' ? colors.danger : undefined}
                disabled={!action.enabled || !!busy}
                loading={busy === action.kind}
                onPress={() => (action.kind === 'post' ? post() : action.kind === 'cancel' ? setCancelVisible(true) : void runAction('approve'))}
              />
            ))}
          </View>
          {blocked ? <Text style={styles.reasonNote}>{blocked.reason}</Text> : null}
          {run.status === 'posted' && run.postedAt ? (
            <Text style={styles.successCaption}>Paid on {formatDate(run.postedAt)} by {run.postedByName || 'an approver'}.</Text>
          ) : null}
          {run.status === 'cancelled' ? (
            <Text style={styles.dangerCaption}>Cancelled{run.cancelledReason ? `: ${run.cancelledReason}` : ''}.</Text>
          ) : null}

          {vendors.length === 0 ? (
            <EmptyState compact title="No invoices in this run" />
          ) : (
            vendors.map(vendor => {
              const deduction = withholding.get(String(vendor.key));
              return (
              <View key={vendor.key} style={styles.vendorBlock}>
                <View style={styles.vendorRow}>
                  <Text style={styles.vendorName}>{vendor.vendorName}</Text>
                  <Text style={styles.vendorAmount}><Money value={vendor.amount} /></Text>
                </View>
                {deduction?.tds ? (
                  <Text style={styles.mutedCaption}>
                    Less TDS {deduction.section} at {percentLabel(deduction.rate)}: <Money value={deduction.tds} /> · net <Money value={deduction.net} />
                  </Text>
                ) : null}
                <DetailRow header>
                  <DetailCell><Text style={styles.mutedCaption}>Invoice</Text></DetailCell>
                  <DetailCell align="right"><Text style={styles.mutedCaption}>Due</Text></DetailCell>
                  <DetailCell align="right"><Text style={styles.mutedCaption}>Overdue</Text></DetailCell>
                  <DetailCell align="right"><Text style={styles.mutedCaption}>Amount</Text></DetailCell>
                </DetailRow>
                {(run.lines || []).filter(line => String(line.vendorId || line.vendorName) === vendor.key).map(line => (
                  <DetailRow key={String(line.invoiceId)}>
                    <DetailCell><Text style={styles.secondaryText}>{line.invoiceNo || '—'}</Text></DetailCell>
                    <DetailCell align="right"><Text style={styles.secondaryText}>{line.dueDate ? formatDate(line.dueDate) : '—'}</Text></DetailCell>
                    <DetailCell align="right"><Text style={line.overdueDays > 0 ? styles.warningCaption : styles.mutedCaption}>{line.overdueDays}</Text></DetailCell>
                    <DetailCell align="right"><Money value={line.amount} /></DetailCell>
                  </DetailRow>
                ))}
              </View>
              );
            })
          )}

          {run.notes ? <Text style={styles.notesText}>{run.notes}</Text> : null}
        </ScrollView>
      )}
    </AppModal>
    <CancelRunDialog
      visible={cancelVisible}
      runNo={run?.runNo || ''}
      reason={cancelReason}
      onReasonChange={setCancelReason}
      loading={busy === 'cancel'}
      onClose={() => setCancelVisible(false)}
      onConfirm={cancel}
    />
    </>
  );
}

function CancelRunDialog({ visible, runNo, reason, onReasonChange, loading, onClose, onConfirm }: {
  visible: boolean; runNo: string; reason: string; onReasonChange: (value: string) => void;
  loading: boolean; onClose: () => void; onConfirm: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  if (!visible) return null;
  return (
    <AppModal
      visible
      onClose={onClose}
      title={`Cancel ${runNo}`}
      subtitle="Its invoices go back into the open pool; nothing is paid"
      size="sm"
      keyboardAvoiding
      dismissOnBackdrop={!loading}
      footer={[
        { label: 'Keep run', variant: 'secondary', onPress: onClose, disabled: loading },
        { label: 'Cancel run', variant: 'danger', onPress: onConfirm, loading, disabled: loading },
      ]}
    >
      <View style={styles.fieldBlock}>
        <FormField label="Reason (kept in the audit trail)">
          <TextInput
            placeholder="e.g. vendor asked to hold the October lot"
            placeholderTextColor={colors.text.muted}
            value={reason}
            onChangeText={onReasonChange}
          />
        </FormField>
      </View>
    </AppModal>
  );
}
