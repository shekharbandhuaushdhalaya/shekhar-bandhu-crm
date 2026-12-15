import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { EmptyState, WorkspaceError } from '../../components/WorkspacePrimitives';
import { api, ProfitAndLoss, StatementLine } from '../../utils/api';
import { fromMinor } from '../../utils/format';
import { useStyles } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { messageOf } from '../../utils/errorMessage';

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
  const [data, setData] = useState<ProfitAndLoss | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const result = await api.getProfitAndLoss(from, to);
      if (requestId === requestRef.current) setData(result);
    } catch (err) {
      if (requestId === requestRef.current) setError(messageOf(err, 'Unable to build the profit and loss statement'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [from, to]);

  // Refreshing on focus keeps the books current when the user returns from
  // posting a document in another tab.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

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

      {error ? <WorkspaceError message={error} onRetry={load} /> : null}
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
