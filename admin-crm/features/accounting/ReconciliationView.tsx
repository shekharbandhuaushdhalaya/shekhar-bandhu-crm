import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { DataTable, Column } from '../../components/DataTable';
import { useDetailTableStyles } from '../../components/DetailTable';
import { EmptyState, WorkspaceError } from '../../components/WorkspacePrimitives';
import { api, Reconciliation, ReconciliationMeasure, UnpostedDocument } from '../../utils/api';
import { formatDate, fromMinor } from '../../utils/format';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { messageOf } from '../../utils/errorMessage';

const MEASURES: (keyof Pick<Reconciliation, 'sales' | 'purchases' | 'outputTax' | 'inputTax' | 'expenses'>)[] = [
  'sales', 'purchases', 'outputTax', 'inputTax', 'expenses',
];

export function ReconciliationView({ from, to }: { from?: string; to?: string }) {
  const styles = useStyles(createAccountingStyles);
  const detail = useDetailTableStyles();
  const { colors } = useTheme();
  const [data, setData] = useState<Reconciliation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const result = await api.getReconciliation(from, to);
      if (requestId === requestRef.current) setData(result);
    } catch (err) {
      if (requestId === requestRef.current) setError(messageOf(err, 'Unable to compare the books with the documents'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [from, to]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const columns: Column<UnpostedDocument>[] = [
    {
      key: 'documentNo',
      title: 'Document',
      width: 170,
      render: row => (
        <View style={styles.cellWrap}>
          <Text style={styles.cellStrong}>{row.documentNo || '—'}</Text>
          <Text style={styles.cellCode}>{row.documentType}</Text>
        </View>
      ),
    },
    {
      key: 'party',
      title: 'Party',
      flex: 2,
      render: row => <Text style={detail.cellText} numberOfLines={1}>{row.partyName || '—'}</Text>,
    },
    {
      key: 'date',
      title: 'Date',
      width: 120,
      render: row => <Text style={styles.cellCode}>{formatDate(row.date)}</Text>,
    },
    {
      key: 'amount',
      title: 'Amount',
      width: 140,
      align: 'right',
      render: row => <Money value={fromMinor(row.amountMinor)} compact style={detail.cellText} />,
    },
  ];

  if (error) return <WorkspaceError message={error} onRetry={load} />;

  const measure = (key: typeof MEASURES[number]): ReconciliationMeasure | null => data?.[key] || null;

  return (
    <View style={styles.stack}>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>The books against the documents</Text>
          <Text style={styles.cardCaption}>
            Each measure is read twice: once from the posted journals, once from the invoices and notes behind them.
            A delta is a document that never reached the books.
          </Text>
        </View>

        <View style={styles.tableHead}>
          <Text style={[styles.tableHeadCell, styles.flexDouble]}>Measure</Text>
          <Text style={[styles.tableHeadCell, styles.measureCell]}>Ledger</Text>
          <Text style={[styles.tableHeadCell, styles.measureCell]}>Documents</Text>
          <Text style={[styles.tableHeadCell, styles.measureCell]}>Delta</Text>
        </View>

        {MEASURES.map(key => {
          const row = measure(key);
          if (!row) return null;
          const clean = row.reconciled || row.postingGap;
          return (
            <View key={key} style={styles.lineRow}>
              <View style={styles.flexDouble}>
                <Text style={styles.lineName}>{row.label}</Text>
                <Text style={styles.lineCode}>
                  {row.postingGap
                    ? 'No posting rule yet, so a gap is expected'
                    : row.reconciled
                      ? 'Both records agree'
                      : `${row.documentCount} documents in the period`}
                </Text>
              </View>
              <View style={styles.measureCell}>
                <Money value={fromMinor(row.ledgerMinor)} compact style={styles.lineAmount} />
              </View>
              <View style={styles.measureCell}>
                <Money value={fromMinor(row.documentMinor)} compact style={styles.lineAmount} />
              </View>
              <View style={styles.measureCell}>
                <Money
                  value={fromMinor(row.deltaMinor)}
                  compact
                  style={[styles.lineAmount, { color: clean ? colors.text.muted : colors.danger }]}
                />
                <Ionicons
                  name={clean ? 'checkmark-circle-outline' : 'alert-circle-outline'}
                  size={14}
                  color={clean ? colors.success : colors.danger}
                />
              </View>
            </View>
          );
        })}

        {loading && !data ? <Text style={styles.cardCaption}>Reading both records…</Text> : null}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>
            Documents that never reached the books{data?.unposted.total ? ` · ${data.unposted.total}` : ''}
          </Text>
          <Text style={styles.cardCaption}>
            Finalised documents with no journal entry behind them. Posting one is the fix; the report only points.
          </Text>
        </View>
        <DataTable
          data={data?.unposted.documents || []}
          columns={columns}
          keyExtractor={row => row.id}
          isLoading={loading && !data}
          ListEmptyComponent={
            <EmptyState
              icon="checkmark-done-outline"
              title="Every document is in the books"
              message="Nothing finalised in this period is missing a posting."
            />
          }
        />
        {data?.unposted.truncated ? (
          <Text style={styles.cardCaption}>Showing the newest 50. Narrow the period to see the rest.</Text>
        ) : null}
      </View>

      {data?.notes?.length ? (
        <View style={styles.note}>
          {data.notes.map(note => (
            <Text key={note} style={styles.noteText}>· {note}</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}
