import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { WorkspaceError } from '../../components/WorkspacePrimitives';
import { api, GstLedgerSide, GstLedgerSummary } from '../../utils/api';
import { fromMinor } from '../../utils/format';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { messageOf } from '../../utils/errorMessage';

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
        <View key={row.label} style={[styles.lineRow, index === rows.length - 1 && styles.lineRowLast]}>
          <Text style={styles.lineName}>{row.label}</Text>
          <Money value={fromMinor(row.value)} style={styles.lineAmount} />
        </View>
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
  const [data, setData] = useState<GstLedgerSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const result = await api.getLedgerGstSummary(from, to);
      if (requestId === requestRef.current) setData(result);
    } catch (err) {
      if (requestId === requestRef.current) setError(messageOf(err, 'Unable to summarise GST from the ledger'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [from, to]);

  // Refreshing on focus keeps the books current when the user returns from
  // posting a document in another tab.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const net = data?.netPayableMinor || 0;

  return (
    <View style={styles.stack}>
      <View style={styles.statCard}>
        <Text style={styles.statLabel}>{net >= 0 ? 'Net GST payable' : 'Net GST credit carried forward'}</Text>
        <Money
          value={fromMinor(Math.abs(net))}
          style={[styles.statValue, net >= 0 ? styles.statValueNegative : styles.statValuePositive]}
        />
        <Text style={styles.cardCaption}>Output tax posted, less input credit taken, straight from the journals.</Text>
      </View>

      {error ? <WorkspaceError message={error} onRetry={load} /> : null}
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
