import React, { useCallback } from 'react';
import { View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { ListRow } from '../../components/ListRow';
import { EmptyState, MetricTile, WorkspaceError } from '../../components/WorkspacePrimitives';
import { api, StatementLine } from '../../utils/api';
import { formatMoneyAuto, fromMinor } from '../../utils/format';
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
          <ListRow
            key={line.code}
            last={index === lines.length - 1}
            title={line.name}
            meta={line.code}
            trailing={<Money value={fromMinor(line.amountMinor)} style={styles.lineAmount} />}
          />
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
        <MetricTile label="Income" value={formatMoneyAuto(fromMinor(income))} icon="trending-up" tone="primary" helper="Booked in this window" loading={loading && !data} />
        <MetricTile label="Expenditure" value={formatMoneyAuto(fromMinor(data?.expenseMinor || 0))} icon="trending-down" tone="warning" helper="Booked in this window" loading={loading && !data} />
        <MetricTile
          label={net >= 0 ? 'Net profit' : 'Net loss'}
          value={formatMoneyAuto(fromMinor(Math.abs(net)))}
          icon="cash-outline"
          tone={net >= 0 ? 'success' : 'danger'}
          loading={loading && !data}
          helper={margin === null ? 'No income booked in this window' : `${margin.toFixed(1)}% of income`}
        />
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
