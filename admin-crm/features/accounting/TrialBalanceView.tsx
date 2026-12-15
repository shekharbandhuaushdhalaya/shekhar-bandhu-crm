import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { DataTable, Column } from '../../components/DataTable';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { EmptyState, WorkspaceError } from '../../components/WorkspacePrimitives';
import { useDetailTableStyles } from '../../components/DetailTable';
import { api, LedgerBalanceRow, TrialBalance } from '../../utils/api';
import { fromMinor } from '../../utils/format';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { messageOf } from '../../utils/errorMessage';

export function TrialBalanceView({ from, to }: { from?: string; to?: string }) {
  const styles = useStyles(createAccountingStyles);
  const detail = useDetailTableStyles();
  const { colors } = useTheme();
  const [data, setData] = useState<TrialBalance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const result = await api.getTrialBalance(from, to);
      if (requestId === requestRef.current) setData(result);
    } catch (err) {
      if (requestId === requestRef.current) setError(messageOf(err, 'Unable to build the trial balance'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [from, to]);

  // Refreshing on focus keeps the books current when the user returns from
  // posting a document in another tab.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const columns: Column<LedgerBalanceRow>[] = [
    {
      key: 'account',
      title: 'Account',
      flex: 3,
      render: row => (
        <View style={styles.cellWrap}>
          <Text style={styles.cellStrong} numberOfLines={1}>{row.name}</Text>
          <Text style={styles.cellCode}>{row.code}</Text>
        </View>
      ),
    },
    {
      key: 'debit',
      title: 'Debit (₹)',
      width: 140,
      align: 'right',
      render: row => (
        <View style={[styles.cellWrap, { alignItems: 'flex-end' }]}>
          <Money value={fromMinor(row.debitMinor)} compact style={detail.cellText} />
        </View>
      ),
    },
    {
      key: 'credit',
      title: 'Credit (₹)',
      width: 140,
      align: 'right',
      render: row => (
        <View style={[styles.cellWrap, { alignItems: 'flex-end' }]}>
          <Money value={fromMinor(row.creditMinor)} compact style={detail.cellText} />
        </View>
      ),
    },
  ];

  const difference = (data?.totalDebitMinor || 0) - (data?.totalCreditMinor || 0);

  return (
    <View style={styles.stack}>
      <View style={styles.statRow}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Total debit</Text>
          <Money value={fromMinor(data?.totalDebitMinor)} style={styles.statValue} />
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Total credit</Text>
          <Money value={fromMinor(data?.totalCreditMinor)} style={styles.statValue} />
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Out of balance by</Text>
          <Money
            value={fromMinor(difference)}
            style={[styles.statValue, difference === 0 ? styles.statValuePositive : styles.statValueNegative]}
          />
        </View>
      </View>

      {error ? <WorkspaceError message={error} onRetry={load} /> : null}

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Trial balance</Text>
          <Text style={styles.cardCaption}>Every posted account, debit against credit, as the ledger holds it.</Text>
        </View>
        <DataTable
          data={error ? [] : data?.rows || []}
          columns={columns}
          keyExtractor={row => row.code}
          isLoading={loading}
          ListEmptyComponent={
            <EmptyState
              icon="book-outline"
              title="Nothing posted in this window"
              message="Finalise an invoice or record a payment and the entries appear here."
            />
          }
        />
      </View>

      {data ? (
        <View style={[styles.balanceFlag, data.balanced ? styles.balanceFlagOk : styles.balanceFlagBad]}>
          <Ionicons
            name={data.balanced ? 'checkmark-circle-outline' : 'alert-circle-outline'}
            size={16}
            color={data.balanced ? colors.success : colors.danger}
          />
          <Text style={styles.balanceFlagText}>
            {data.balanced
              ? 'Debits equal credits. The books are in balance.'
              : 'Debits and credits differ. A posting is missing a line.'}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
