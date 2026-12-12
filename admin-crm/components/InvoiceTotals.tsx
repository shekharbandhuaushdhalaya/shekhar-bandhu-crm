import { StyleSheet, View } from 'react-native';
import { AppText as Text } from './AppText';
import { Radius, Spacing, Typography, withAlpha } from '../constants/theme';
import { useTheme } from '../utils/themeContext';

export type InvoiceTotalRow = {
  label: string;
  value: string;
  tone?: 'muted' | 'default' | 'success';
  /** Renders the value as a tinted pill, used for savings. */
  pill?: boolean;
};

type Props = {
  rows: InvoiceTotalRow[];
  totalLabel: string;
  totalValue: string;
};

/** Shared totals block for invoice forms: one row per figure, one bordered total. */
export function InvoiceTotals({ rows, totalLabel, totalValue }: Props) {
  const { colors } = useTheme();

  const toneColour = (tone: InvoiceTotalRow['tone']) =>
    tone === 'muted' ? colors.text.muted : tone === 'success' ? colors.success : colors.text.secondary;

  return (
    <View style={styles.container}>
      {rows.map(row => (
        <View key={row.label} style={styles.row}>
          <Text style={[styles.label, { color: toneColour(row.tone) }]}>{row.label}</Text>
          {row.pill ? (
            <View style={[styles.pill, { backgroundColor: withAlpha(colors.success, 0.094) }]}>
              <Text style={[styles.value, { color: colors.success }]}>{row.value}</Text>
            </View>
          ) : (
            <Text style={[styles.value, { color: toneColour(row.tone) }]}>{row.value}</Text>
          )}
        </View>
      ))}
      <View style={[styles.row, rows.length ? styles.total : null, rows.length ? { borderTopColor: colors.border } : null]}>
        <Text style={styles.totalLabel}>{totalLabel}</Text>
        <Text style={styles.totalValue}>{totalValue}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'column', alignItems: 'stretch', gap: Spacing.xs },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { ...Typography.bodySm, fontWeight: '500' },
  value: { ...Typography.bodySm, fontWeight: '500' },
  pill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.sm },
  total: { borderTopWidth: 1, paddingTop: Spacing.xs, marginTop: Spacing.xs },
  totalLabel: { ...Typography.bodySm, fontWeight: '600' },
  totalValue: { ...Typography.bodySm, fontWeight: '600' },
});
