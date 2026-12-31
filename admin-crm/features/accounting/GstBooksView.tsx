import React, { useCallback } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { MetricTile, WorkspaceError } from '../../components/WorkspacePrimitives';
import { api, GstLedgerSide } from '../../utils/api';
import { formatMoneyAuto, fromMinor } from '../../utils/format';
import { DetailRow } from '../../components/DetailTable';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { useRetainedQuery } from '../../utils/useRetainedQuery';

function SideTable({ title, caption, side }: { title: string; caption: string; side: GstLedgerSide }) {
  const styles = useStyles(createAccountingStyles);
  const rows: { label: string; value: number }[] = [
    { label: 'CGST', value: side.cgstMinor },
    { label: 'SGST', value: side.sgstMinor },
    { label: 'IGST', value: side.igstMinor },
  ];
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardCaption}>{caption}</Text>
      </View>
      {rows.map((row, index) => (
        <DetailRow key={row.label} last={index === rows.length - 1} style={styles.lineRow}>
          <Text style={styles.lineName}>{row.label}</Text>
          <Money value={fromMinor(row.value)} style={styles.lineAmount} />
        </DetailRow>
      ))}
      <View style={styles.totalRow}>
        <Text style={styles.totalLabel}>Total</Text>
        <Money value={fromMinor(side.totalMinor)} style={styles.totalValue} />
      </View>
    </View>
  );
}

export function GstBooksView({ from, to }: { from?: string; to?: string }) {
  const styles = useStyles(createAccountingStyles);
  const { colors } = useTheme();
  const router = useRouter();
  const { data, error, loading, reload } = useRetainedQuery(
    `gst-books:${from || ''}:${to || ''}`,
    useCallback(() => api.getLedgerGstSummary(from, to), [from, to]),
    'Unable to summarise GST from the ledger',
  );

  const net = data?.netPayableMinor || 0;

  return (
    <View style={styles.stack}>
      <View style={styles.statRow}>
        <MetricTile
          label={net >= 0 ? 'Net GST payable' : 'Net GST credit carried forward'}
          value={formatMoneyAuto(fromMinor(Math.abs(net)))}
          icon={net >= 0 ? 'arrow-up-circle-outline' : 'arrow-down-circle-outline'}
          tone={net >= 0 ? 'danger' : 'success'}
          helper="Output tax posted, less input credit taken, straight from the journals"
          loading={loading && !data}
        />
      </View>

      {error ? <WorkspaceError message={error} onRetry={reload} /> : null}
      {loading && !data ? null : (
        <>
          <SideTable
            title="Output tax"
            caption="Charged on sales invoices and debit notes."
            side={data?.output || { cgstMinor: 0, sgstMinor: 0, igstMinor: 0, totalMinor: 0 }}
          />
          <SideTable
            title="Input credit"
            caption="Paid on purchases and expenses, available to set off."
            side={data?.input || { cgstMinor: 0, sgstMinor: 0, igstMinor: 0, totalMinor: 0 }}
          />
        </>
      )}

      <View style={styles.card}>
        <View style={styles.cardHeading}>
          <Ionicons name="information-circle-outline" size={16} color={colors.text.muted} />
          <Text style={styles.note}>
            This is the books view: what the journals say you owe. The return view checks the same figures against
            document-level data before you file.
          </Text>
        </View>
        <WorkspaceButton label="Open GST returns" variant="secondary" onPress={() => router.push('/gst-returns')} />
      </View>
    </View>
  );
}
