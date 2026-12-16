import React, { useCallback } from 'react';
import { View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { EmptyState, WorkspaceError } from '../../components/WorkspacePrimitives';
import { api, StatementLine } from '../../utils/api';
import { fromMinor } from '../../utils/format';
import { useStyles } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { useRetainedQuery } from '../../utils/useRetainedQuery';

function StatementSection({ title, caption, lines, emptyText }: { title: string; caption: string; lines: StatementLine[]; emptyText: string }) {
  const styles = useStyles(createAccountingStyles);
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardCaption}>{caption}</Text>
      </View>
      {lines.length === 0 ? (
        <EmptyState icon="remove-outline" title={emptyText} compact />
      ) : (
        lines.map((line, index) => (
          <View key={line.code} style={[styles.lineRow, index === lines.length - 1 && styles.lineRowLast]}>
            <View style={styles.flexFill}>
              <Text style={styles.lineName}>{line.name}</Text>
              <Text style={styles.lineCode}>{line.code}</Text>
            </View>
            <Money value={fromMinor(line.amountMinor)} style={styles.lineAmount} />
          </View>
        ))
      )}
    </View>
  );
}

export function ProfitAndLossView({ from, to }: { from?: string; to?: string }) {
  const styles = useStyles(createAccountingStyles);
  const { data, error, loading, reload } = useRetainedQuery(
    `profit-and-loss:${from || ''}:${to || ''}`,
    useCallback(() => api.getProfitAndLoss(from, to), [from, to]),
    'Unable to build the profit and loss statement',
  );

  const net = data?.netProfitMinor || 0;
  const income = data?.incomeMinor || 0;
  const margin = income > 0 ? (net / income) * 100 : null;

  return (
    <View style={styles.stack}>
      <View style={styles.statRow}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Income</Text>
          <Money value={fromMinor(income)} style={styles.statValue} />
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Expenditure</Text>
          <Money value={fromMinor(data?.expenseMinor)} style={styles.statValue} />
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>{net >= 0 ? 'Net profit' : 'Net loss'}</Text>
          <Money
            value={fromMinor(Math.abs(net))}
            style={[styles.statValue, net >= 0 ? styles.statValuePositive : styles.statValueNegative]}
          />
          <Text style={styles.cardCaption}>
            {margin === null ? 'No income booked in this window' : `${margin.toFixed(1)}% of income`}
          </Text>
        </View>
      </View>

      {error ? <WorkspaceError message={error} onRetry={reload} /> : null}
      {loading && !data ? null : (
        <>
          <StatementSection
            title="Income"
            caption="Credit balances on revenue accounts, net of returns."
            lines={data?.income || []}
            emptyText="No income posted in this window"
          />
          <StatementSection
            title="Expenditure"
            caption="Debit balances on cost and expense accounts."
            lines={data?.expense || []}
            emptyText="No expenditure posted in this window"
          />
        </>
      )}
    </View>
  );
}
