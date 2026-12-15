import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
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
import { api, LedgerClose, LedgerPeriod } from '../../utils/api';
import { formatDate, fromMinor } from '../../utils/format';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { messageOf } from '../../utils/errorMessage';

const today = () => new Date().toISOString().slice(0, 10);

export function PeriodView() {
  const styles = useStyles(createAccountingStyles);
  const { colors } = useTheme();
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const canManage = usePermission().can('accounting:manage');
  const [period, setPeriod] = useState<LedgerPeriod | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lockDate, setLockDate] = useState(today);
  const [lockNote, setLockNote] = useState('');
  const [closeThrough, setCloseThrough] = useState(() => `${new Date().getFullYear()}-03-31`);
  const [closeLabel, setCloseLabel] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const [busy, setBusy] = useState<'lock' | 'close' | null>(null);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const result = await api.getLedgerPeriod();
      if (requestId === requestRef.current) setPeriod(result);
    } catch (err) {
      if (requestId === requestRef.current) setError(messageOf(err, 'Unable to read the ledger period'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, []);

  // Refreshing on focus keeps the books current when the user returns from
  // posting a document in another tab.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const lock = async () => {
    setBusy('lock');
    try {
      const result = await api.lockLedgerPeriod(lockDate, lockNote.trim() || undefined);
      setPeriod(previous => ({ ...(previous || { closes: [] }), ...result }));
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
      await load();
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
          await load();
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

      {error ? <WorkspaceError message={error} onRetry={load} /> : null}

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Closed years</Text>
          <Text style={styles.cardCaption}>Each close can be reopened once, with a reason, while the books stay auditable.</Text>
        </View>
        {loading && !period ? null : (period?.closes || []).length === 0 ? (
          <EmptyState icon="calendar-outline" title="No year closed yet" compact />
        ) : (
          (period?.closes || []).map(close => (
            <View key={close.label} style={styles.lineRow}>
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
            </View>
          ))
        )}
      </View>
    </View>
  );
}
