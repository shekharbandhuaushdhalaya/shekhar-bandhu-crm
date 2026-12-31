import React, { useCallback } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { EmptyState, MetricTile, WorkspaceError } from '../../components/WorkspacePrimitives';
import { api, StatementLine } from '../../utils/api';
import { formatMoneyAuto, fromMinor } from '../../utils/format';
import { DetailRow } from '../../components/DetailTable';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { useRetainedQuery } from '../../utils/useRetainedQuery';

function SheetSection({ title, caption, lines, totalLabel, totalMinor }: {
  title: string;
  caption: string;
  lines: StatementLine[];
  totalLabel: string;
  totalMinor: number;
}) {
  const styles = useStyles(createAccountingStyles);
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardCaption}>{caption}</Text>
      </View>
      {lines.length === 0 ? (
        <EmptyState icon="remove-outline" title={`No ${title.toLowerCase()} balances`} compact />
      ) : (
        lines.map(line => (
          <DetailRow key={line.code} style={styles.lineRow}>
            <View style={styles.flexFill}>
              <Text style={styles.lineName}>{line.name}</Text>
              <Text style={styles.lineCode}>{line.code}</Text>
            </View>
            <Money value={fromMinor(line.amountMinor)} style={styles.lineAmount} />
          </DetailRow>
        ))
      )}
      <View style={styles.totalRow}>
        <Text style={styles.totalLabel}>{totalLabel}</Text>
        <Money value={fromMinor(totalMinor)} style={styles.totalValue} />
      </View>
    </View>
  );
}

export function BalanceSheetView({ asOf }: { asOf: string }) {
  const styles = useStyles(createAccountingStyles);
  const { colors } = useTheme();
  const { data, error, loading, reload } = useRetainedQuery(
    `balance-sheet:${asOf}`,
    useCallback(() => api.getBalanceSheet(asOf), [asOf]),
    'Unable to build the balance sheet',
  );

  const equityLines: StatementLine[] = data
    ? [...data.equity, { code: '—', name: 'Retained earnings', amountMinor: data.retainedEarningsMinor }]
    : [];

  return (
    <View style={styles.stack}>
      <View style={styles.statRow}>
        <MetricTile label="Assets" value={formatMoneyAuto(fromMinor(data?.assetsMinor || 0))} icon="business-outline" tone="primary" loading={loading && !data} />
        <MetricTile label="Liabilities" value={formatMoneyAuto(fromMinor(data?.liabilitiesMinor || 0))} icon="arrow-down-circle-outline" tone="warning" loading={loading && !data} />
        <MetricTile label="Equity" value={formatMoneyAuto(fromMinor(data?.equityMinor || 0))} icon="pie-chart-outline" tone="info" loading={loading && !data} />
      </View>

      {error ? <WorkspaceError message={error} onRetry={reload} /> : null}
      {loading && !data ? null : (
        <>
          <SheetSection
            title="Assets"
            caption="What the firm holds, at ledger value."
            lines={data?.assets || []}
            totalLabel="Total assets"
            totalMinor={data?.assetsMinor || 0}
          />
          <SheetSection
            title="Liabilities"
            caption="What the firm owes to suppliers, the tax department and staff."
            lines={data?.liabilities || []}
            totalLabel="Total liabilities"
            totalMinor={data?.liabilitiesMinor || 0}
          />
          <SheetSection
            title="Equity"
            caption="Capital plus everything the business has earned and kept."
            lines={equityLines}
            totalLabel="Total equity"
            totalMinor={data?.equityMinor || 0}
          />
        </>
      )}

      {data ? (
        <View style={[styles.balanceFlag, data.balanced ? styles.balanceFlagOk : styles.balanceFlagBad]}>
          <Ionicons
            name={data.balanced ? 'checkmark-circle-outline' : 'alert-circle-outline'}
            size={16}
            color={data.balanced ? colors.success : colors.danger}
          />
          <Text style={styles.balanceFlagText}>
            {data.balanced
              ? 'Assets equal liabilities plus equity.'
              : 'Assets do not equal liabilities plus equity. Check for unposted documents or missing opening balances.'}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
