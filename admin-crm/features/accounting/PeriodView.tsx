import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { FormField } from '../../components/FormField';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { CustomDatePicker } from '../../components/CustomDatePicker';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { EmptyState, WorkspaceError } from '../../components/WorkspacePrimitives';
import { useConfirm } from '../../utils/ConfirmContext';
import { usePermission } from '../../utils/permissions';
import { useToast } from '../../utils/ToastContext';
import { api, LedgerClose } from '../../utils/api';
import { formatDate, fromMinor } from '../../utils/format';
import { DetailRow } from '../../components/DetailTable';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { messageOf } from '../../utils/errorMessage';
import { useRetainedQuery } from '../../utils/useRetainedQuery';

const today = () => new Date().toISOString().slice(0, 10);

export function PeriodView() {
  const styles = useStyles(createAccountingStyles);
  const { colors } = useTheme();
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const canManage = usePermission().can('accounting:manage');
  const [lockDate, setLockDate] = useState(today);
  const [lockNote, setLockNote] = useState('');
  const [closeThrough, setCloseThrough] = useState(() => `${new Date().getFullYear()}-03-31`);
  const [closeLabel, setCloseLabel] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const [busy, setBusy] = useState<'lock' | 'close' | null>(null);

  // Refreshing on focus keeps the books current when the user returns from
  // posting a document in another tab.
  const { data: period, error, loading, reload, patch } = useRetainedQuery(
    'ledger-period',
    useCallback(() => api.getLedgerPeriod(), []),
    'Unable to read the ledger period',
  );

  const lock = async () => {
    setBusy('lock');
    try {
      const result = await api.lockLedgerPeriod(lockDate, lockNote.trim() || undefined);
      patch({ ...(period || { lockedThrough: null, lockedAt: null, note: '', closes: [] }), ...result });
      setLockNote('');
      showToast(`Books locked through ${formatDate(lockDate)}`, 'success');
    } catch (err) {
      showToast(messageOf(err, 'The period could not be locked'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const closeYear = async () => {
    if (!closeLabel.trim()) return showToast('Give the year a label, for example 2025-26', 'error');
    setBusy('close');
    try {
      const result = await api.closeFiscalYear({ through: closeThrough, label: closeLabel.trim(), note: closeNote.trim() || undefined });
      showToast(`Closed ${result.label}. Profit carried to retained earnings.`, 'success');
      setCloseLabel('');
      setCloseNote('');
      reload();
    } catch (err) {
      showToast(messageOf(err, 'The year could not be closed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const reopen = (close: LedgerClose) => {
    confirm({
      title: `Reopen ${close.label}?`,
      description: 'The year-end entry is reversed so you can post corrections, then close it again.',
      confirmLabel: 'Reopen year',
      destructive: true,
      onConfirm: async () => {
        try {
          await api.reopenFiscalYear({ label: close.label, reason: 'Reopened from the books screen' });
          showToast(`${close.label} reopened`, 'success');
          reload();
        } catch (err) {
          showToast(messageOf(err, 'The year could not be reopened'), 'error');
        }
      },
    });
  };

  return (
    <View style={styles.stack}>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Books locked through</Text>
          <Text style={styles.cardCaption}>
            Nothing can be posted on or before this date. Locking never moves backwards: an earlier date is ignored.
          </Text>
        </View>
        <View style={[styles.balanceFlag, styles.balanceFlagOk, { alignSelf: 'flex-start' }]}>
          <Ionicons name="lock-closed-outline" size={16} color={colors.success} />
          <Text style={styles.balanceFlagText}>
            {period?.lockedThrough ? formatDate(period.lockedThrough) : 'Nothing locked yet'}
          </Text>
        </View>
        {period?.note ? <Text style={[styles.cardCaption, { marginTop: 8 }]}>{period.note}</Text> : null}

        {canManage ? (
        <View style={styles.stackSm}>
          <FormField label="Lock through">
            <CustomDatePicker value={lockDate} onChange={setLockDate} />
          </FormField>
          <FormField label="Note (optional)">
            <TextInput value={lockNote} onChangeText={setLockNote} placeholder="Why the books are being locked" />
          </FormField>
          <WorkspaceButton
            label={busy === 'lock' ? 'Locking…' : 'Lock books'}
            onPress={lock}
            loading={busy === 'lock'}
            disabled={busy !== null}
          />
        </View>
        ) : null}
      </View>

      {canManage ? (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Close the financial year</Text>
          <Text style={styles.cardCaption}>
            Posts one entry that moves the year's profit into retained earnings and locks the books at year end.
          </Text>
        </View>
        <View style={styles.stackXs}>
          <FormField label="Close through">
            <CustomDatePicker value={closeThrough} onChange={setCloseThrough} />
          </FormField>
          <FormField label="Label">
            <TextInput value={closeLabel} onChangeText={setCloseLabel} placeholder="2025-26" />
          </FormField>
          <FormField label="Note (optional)">
            <TextInput value={closeNote} onChangeText={setCloseNote} placeholder="Auditor, board resolution, anything worth keeping" />
          </FormField>
          <WorkspaceButton
            label={busy === 'close' ? 'Closing…' : 'Close year'}
            onPress={closeYear}
            loading={busy === 'close'}
            disabled={busy !== null}
          />
        </View>
      </View>
      ) : null}

      {error ? <WorkspaceError message={error} onRetry={reload} /> : null}

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Closed years</Text>
          <Text style={styles.cardCaption}>Each close can be reopened once, with a reason, while the books stay auditable.</Text>
        </View>
        {loading ? null : (period?.closes || []).length === 0 ? (
          <EmptyState icon="calendar-outline" title="No year closed yet" compact />
        ) : (
          (period?.closes || []).map(close => (
            <DetailRow key={close.label} style={styles.lineRow}>
              <View style={styles.flexFill}>
                <Text style={styles.lineName}>{close.label}</Text>
                <Text style={styles.lineCode}>
                  Through {formatDate(close.through)} · closed {formatDate(close.closedAt)}
                  {close.reopenedAt ? ` · reopened ${formatDate(close.reopenedAt)}` : ''}
                </Text>
              </View>
              <Money value={fromMinor(close.netProfitMinor)} style={styles.lineAmount} />
              {close.reopenedAt || !canManage ? null : (
                <WorkspaceButton label="Reopen" variant="ghost" size="sm" onPress={() => reopen(close)} />
              )}
            </DetailRow>
          ))
        )}
      </View>
    </View>
  );
}
