import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { TableHeader } from '../../components/TableHeader';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { CustomDatePicker } from '../../components/CustomDatePicker';
import { FormField } from '../../components/FormField';
import { Money } from '../../components/Money';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { EmptyState, WorkspaceError } from '../../components/WorkspacePrimitives';
import { useConfirm } from '../../utils/ConfirmContext';
import { usePermission } from '../../utils/permissions';
import { useToast } from '../../utils/ToastContext';
import { api, LedgerAccount, OpeningBalances } from '../../utils/api';
import { formatDate, fromMinor } from '../../utils/format';
import { DetailRow } from '../../components/DetailTable';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { messageOf } from '../../utils/errorMessage';
import { ListRow } from '../../components/ListRow';

const today = () => new Date().toISOString().slice(0, 10);

/** Balance sheet accounts are the only ones a firm can bring forward. */
const CARRIED_FORWARD: LedgerAccount['type'][] = ['asset', 'liability', 'equity'];

type Entry = { debit: string; credit: string };

const paise = (value: string) => {
  const number = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(number) && number > 0 ? Math.round(number * 100) : 0;
};

const rupees = (minor: number) => (minor ? String(minor / 100) : '');

export function OpeningBalancesView() {
  const styles = useStyles(createAccountingStyles);
  const { colors } = useTheme();
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const canManage = usePermission().can('accounting:manage');
  const [opening, setOpening] = useState<OpeningBalances | null>(null);
  const [accounts, setAccounts] = useState<LedgerAccount[]>([]);
  const [asOf, setAsOf] = useState(today);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const [current, chart] = await Promise.all([api.getOpeningBalances(), api.getLedgerAccounts()]);
      if (requestId !== requestRef.current) return;
      setOpening(current);
      setAccounts(chart.filter(account => CARRIED_FORWARD.includes(account.type) && !account.isGroup));
      if (current.asOf) setAsOf(current.asOf.slice(0, 10));
      setEntries(Object.fromEntries(current.lines.map(line => [
        line.accountCode,
        { debit: rupees(line.debitMinor), credit: rupees(line.creditMinor) },
      ])));
    } catch (err) {
      if (requestId === requestRef.current) setError(messageOf(err, 'Unable to read the opening balances'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const { debitMinor, creditMinor, filled } = useMemo(() => {
    let debit = 0;
    let credit = 0;
    let count = 0;
    for (const entry of Object.values(entries)) {
      const d = paise(entry.debit);
      const c = paise(entry.credit);
      if (!d && !c) continue;
      debit += d;
      credit += c;
      count += 1;
    }
    return { debitMinor: debit, creditMinor: credit, filled: count };
  }, [entries]);

  const differenceMinor = debitMinor - creditMinor;

  const setEntry = (code: string, side: 'debit' | 'credit', value: string) => {
    setEntries(current => {
      const existing = current[code] || { debit: '', credit: '' };
      // One side per account: typing a debit clears the credit, as on paper.
      const next = side === 'debit'
        ? { debit: value, credit: '' }
        : { debit: '', credit: value };
      return { ...current, [code]: { ...existing, ...next } };
    });
  };

  const save = async () => {
    const lines = Object.entries(entries)
      .map(([accountCode, entry]) => ({
        accountCode,
        debitMinor: paise(entry.debit),
        creditMinor: paise(entry.credit),
      }))
      .filter(line => line.debitMinor > 0 || line.creditMinor > 0);

    if (!lines.length) return showToast('Enter at least one balance', 'error');

    const replace = Boolean(opening?.entryId);
    const commit = async () => {
      setSaving(true);
      try {
        const result = await api.setOpeningBalances({ asOf, lines, replace });
        showToast(
          result.balanced
            ? 'Opening balances recorded and balanced'
            : `Opening balances recorded; ${fromMinor(Math.abs(result.equityMinor))} sits on opening balance equity`,
          result.balanced ? 'success' : 'warning',
        );
        await load();
      } catch (err) {
        showToast(messageOf(err, 'The opening balances could not be recorded'), 'error');
      } finally {
        setSaving(false);
      }
    };

    if (!replace) return commit();
    confirm({
      title: 'Replace the opening balances?',
      description: 'The existing opening entry is reversed and the balances you entered take its place.',
      confirmLabel: 'Replace',
      destructive: true,
      onConfirm: commit,
    });
  };

  if (error) return <WorkspaceError message={error} onRetry={load} />;

  return (
    <View style={styles.stack}>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Books opened</Text>
          <Text style={styles.cardCaption}>
            What the firm already had on the day the ledger started: cash, bank, stock, who owes you and who you owe.
            Anything that does not tie sits on opening balance equity, so the entry always balances.
          </Text>
        </View>
        {loading && !opening ? null : !opening?.entryId ? (
          <EmptyState icon="open-outline" title="No opening balances recorded" compact />
        ) : (
          <>
            <View style={[styles.balanceFlag, styles.balanceFlagOk, { alignSelf: 'flex-start' }]}>
              <Ionicons name="calendar-outline" size={16} color={colors.success} />
              <Text style={styles.balanceFlagText}>As at {formatDate(opening.asOf)}</Text>
            </View>
            {opening.lines.map((line, index) => (
              <ListRow
                key={line.accountCode}
                last={index === opening.lines.length - 1}
                title={line.accountName}
                meta={line.accountCode}
                trailing={(
                  <Text style={styles.lineAmount}>
                    {line.debitMinor ? 'Dr ' : 'Cr '}
                    {fromMinor(line.debitMinor || line.creditMinor)}
                  </Text>
                )}
              />
            ))}
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total</Text>
              <Money value={fromMinor(opening.totalDebitMinor)} style={styles.totalValue} />
              <Money value={fromMinor(opening.totalCreditMinor)} style={styles.totalValue} />
            </View>
          </>
        )}
      </View>

      {canManage ? (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>{opening?.entryId ? 'Correct the opening balances' : 'Record the opening balances'}</Text>
            <Text style={styles.cardCaption}>
              Enter amounts in rupees. Leave an account blank to keep it at zero.
            </Text>
          </View>

          <FormField label="Opening date">
            <CustomDatePicker value={asOf} onChange={setAsOf} />
          </FormField>

          <TableHeader
            style={styles.tableHead}
            textStyle={styles.tableHeadCell}
            cellStyle={{ paddingHorizontal: 0 }}
            columns={[
              { key: 'account', title: 'Account', flex: 2 },
              { key: 'debit', title: 'Debit', width: 120, align: 'right' },
              { key: 'credit', title: 'Credit', width: 120, align: 'right' },
            ]}
          />
          {accounts.map(account => {
            const entry = entries[account.code] || { debit: '', credit: '' };
            return (
              <DetailRow key={account.code} style={styles.lineRow}>
                <View style={styles.flexFill}>
                  <Text style={styles.lineName}>{account.name}</Text>
                  <Text style={styles.lineCode}>{account.code}</Text>
                </View>
                <View style={styles.measureCell}>
                  <TextInput
                    value={entry.debit}
                    onChangeText={value => setEntry(account.code, 'debit', value)}
                    keyboardType="numeric"
                    placeholder="0"
                    accessibilityLabel={`${account.name} debit`}
                  />
                </View>
                <View style={styles.measureCell}>
                  <TextInput
                    value={entry.credit}
                    onChangeText={value => setEntry(account.code, 'credit', value)}
                    keyboardType="numeric"
                    placeholder="0"
                    accessibilityLabel={`${account.name} credit`}
                  />
                </View>
              </DetailRow>
            );
          })}

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>{filled} of {accounts.length} entered</Text>
            <Money value={fromMinor(debitMinor)} style={styles.totalValue} />
            <Money value={fromMinor(creditMinor)} style={styles.totalValue} />
          </View>

          <View style={[styles.balanceFlag, differenceMinor === 0 ? styles.balanceFlagOk : styles.balanceFlagBad]}>
            <Ionicons
              name={differenceMinor === 0 ? 'checkmark-circle-outline' : 'alert-circle-outline'}
              size={16}
              color={differenceMinor === 0 ? colors.success : colors.danger}
            />
            <Text style={styles.balanceFlagText}>
              {differenceMinor === 0
                ? 'Debits and credits agree'
                : `${fromMinor(Math.abs(differenceMinor))} will sit on opening balance equity`}
            </Text>
          </View>

          <View style={styles.stackSm}>
            <WorkspaceButton
              label={saving ? 'Saving…' : opening?.entryId ? 'Replace opening balances' : 'Record opening balances'}
              onPress={save}
              loading={saving}
              disabled={saving || !filled}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}
