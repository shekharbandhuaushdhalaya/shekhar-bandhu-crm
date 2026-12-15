import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { EmptyState, WorkspaceError } from '../../components/WorkspacePrimitives';
import { api, BalanceSheet, StatementLine } from '../../utils/api';
import { fromMinor } from '../../utils/format';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { messageOf } from '../../utils/errorMessage';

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
          <View key={line.code} style={styles.lineRow}>
            <View style={styles.flexFill}>
              <Text style={styles.lineName}>{line.name}</Text>
              <Text style={styles.lineCode}>{line.code}</Text>
            </View>
            <Money value={fromMinor(line.amountMinor)} style={styles.lineAmount} />
          </View>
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
  const [data, setData] = useState<BalanceSheet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const result = await api.getBalanceSheet(asOf);
      if (requestId === requestRef.current) setData(result);
    } catch (err) {
      if (requestId === requestRef.current) setError(messageOf(err, 'Unable to build the balance sheet'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [asOf]);

  // Refreshing on focus keeps the books current when the user returns from
  // posting a document in another tab.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const equityLines: StatementLine[] = data
    ? [...data.equity, { code: '—', name: 'Retained earnings', amountMinor: data.retainedEarningsMinor }]
    : [];

  return (
    <View style={styles.stack}>
      <View style={styles.statRow}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Assets</Text>
          <Money value={fromMinor(data?.assetsMinor)} style={styles.statValue} />
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Liabilities</Text>
          <Money value={fromMinor(data?.liabilitiesMinor)} style={styles.statValue} />
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Equity</Text>
          <Money value={fromMinor(data?.equityMinor)} style={styles.statValue} />
        </View>
      </View>

      {error ? <WorkspaceError message={error} onRetry={load} /> : null}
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
