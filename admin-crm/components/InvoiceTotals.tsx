import { StyleSheet, View } from 'react-native';
import { AppText as Text } from './AppText';
import { Radius, Spacing, Typography, withAlpha, Semibold } from '../constants/theme';
import { useTheme } from '../utils/themeContext';
import { Money } from './Money';

export type InvoiceTotalRow = {
  label: string;
  value: number;
  tone?: 'muted' | 'default' | 'success';
  /** Renders the value as a tinted pill, used for savings. */
  pill?: boolean;
  /** Prints a leading + on positive amounts, for discounts and adjustments. */
  signed?: boolean;
};

type Props = {
  rows: InvoiceTotalRow[];
  totalLabel: string;
  totalValue: number;
};

/** Shared totals block for invoice forms: one row per figure, one bordered total. */
export function InvoiceTotals({ rows, totalLabel, totalValue }: Props) {
  const { colors } = useTheme();

  const toneColour = (tone: InvoiceTotalRow['tone']) =>
    tone === 'muted' ? colors.text.muted : tone === 'success' ? colors.success : colors.text.secondary;
  const moneyTone = (tone: InvoiceTotalRow['tone']) =>
    tone === 'muted' ? 'muted' : tone === 'success' ? 'positive' : 'default';

  return (
    <View style={styles.container}>
      {rows.map(row => (
        <View key={row.label} style={styles.row}>
          <Text style={[styles.label, { color: toneColour(row.tone) }]}>{row.label}</Text>
          {row.pill ? (
            <View style={[styles.pill, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.success, 0.094) }]}>
              <Money value={row.value} signed={row.signed} tone="positive" style={styles.value} />
            </View>
          ) : (
            <Money value={row.value} signed={row.signed} tone={moneyTone(row.tone)} style={[styles.value, { color: toneColour(row.tone) }]} />
          )}
        </View>
      ))}
      <View style={[styles.row, rows.length ? styles.total : null, rows.length ? { borderTopColor: colors.border } : null]}>
        <Text style={styles.totalLabel}>{totalLabel}</Text>
        <Money value={totalValue} style={styles.totalValue} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'column', alignItems: 'stretch', gap: Spacing.xs },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
 label: { ...Typography.bodySm },
 value: { ...Typography.bodySm },
  pill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.sm },
  total: { borderTopWidth: 1, paddingTop: Spacing.xs, marginTop: Spacing.xs },
  totalLabel: { ...Typography.bodySm, ...Semibold },
  totalValue: { ...Typography.bodySm, ...Semibold },
});
