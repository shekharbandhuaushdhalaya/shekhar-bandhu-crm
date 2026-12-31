import React, { useCallback } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DataTable, Column } from '../../components/DataTable';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { EmptyState, MetricTile, WorkspaceError } from '../../components/WorkspacePrimitives';
import { useDetailTableStyles } from '../../components/DetailTable';
import { api, LedgerBalanceRow } from '../../utils/api';
import { formatMoneyAuto, fromMinor } from '../../utils/format';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { useRetainedQuery } from '../../utils/useRetainedQuery';

export function TrialBalanceView({ from, to }: { from?: string; to?: string }) {
  const styles = useStyles(createAccountingStyles);
  const detail = useDetailTableStyles();
  const { colors } = useTheme();
  // Focus refreshes the books after a document is posted elsewhere; the retained
  // value keeps the table on screen while that happens.
  const { data, error, loading, reload } = useRetainedQuery(
    `trial-balance:${from || ''}:${to || ''}`,
    useCallback(() => api.getTrialBalance(from, to), [from, to]),
    'Unable to build the trial balance',
  );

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
        <MetricTile label="Total debit" value={formatMoneyAuto(fromMinor(data?.totalDebitMinor || 0))} icon="arrow-up-circle-outline" tone="primary" loading={loading && !data} />
        <MetricTile label="Total credit" value={formatMoneyAuto(fromMinor(data?.totalCreditMinor || 0))} icon="arrow-down-circle-outline" tone="primary" loading={loading && !data} />
        <MetricTile
          label="Out of balance by"
          value={formatMoneyAuto(fromMinor(difference))}
          icon={difference === 0 ? 'checkmark-circle-outline' : 'alert-circle-outline'}
          tone={difference === 0 ? 'success' : 'danger'}
          helper={difference === 0 ? 'Debits equal credits' : 'Debits and credits disagree'}
          loading={loading && !data}
        />
      </View>

      {error ? <WorkspaceError message={error} onRetry={reload} /> : null}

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
