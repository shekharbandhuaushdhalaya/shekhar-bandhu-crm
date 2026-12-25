import React from 'react';
import { StyleProp, TextProps, TextStyle } from 'react-native';
import { AppText } from './AppText';
import { useTheme } from '../utils/themeContext';
import { formatMoney, formatMoneyAuto, formatMoneyCompact } from '../utils/format';
import { NumericText } from '../constants/theme';

export type MoneyProps = Omit<TextProps, 'style' | 'children'> & {
  value: number | null | undefined;
  /** Drops trailing decimals for chips and axis labels; keeps the scale. */
  compact?: boolean;
  /** Compresses large amounts to 1.2L / 4.5Cr, for headline figures only. */
  abbreviate?: boolean;
  decimals?: { min?: number; max?: number };
  /** Prints a leading + on positive amounts, for ledger and adjustment columns. */
  signed?: boolean;
  tone?: 'default' | 'muted' | 'positive' | 'negative';
  style?: StyleProp<TextStyle>;
};

/**
 * One way to print an amount: the symbol, Indian digit grouping, the sign before
 * the symbol and tabular figures, so columns of numbers line up.
 */
export function Money({ value, compact = false, abbreviate = false, decimals, signed = false, tone = 'default', style, ...rest }: MoneyProps) {
  const { colors } = useTheme();
  const amount = abbreviate
    ? formatMoneyCompact(value)
    : compact
      ? formatMoneyAuto(value)
      : formatMoney(value, { minDecimals: decimals?.min, maxDecimals: decimals?.max });
  const color = tone === 'positive' ? colors.success
    : tone === 'negative' ? colors.danger
    : tone === 'muted' ? colors.text.muted
    : undefined;
  const text = signed && typeof value === 'number' && value > 0 ? `+${amount}` : amount;
  return (
    <AppText {...rest} style={[styles.figure, color ? { color } : null, style]}>
      {text}
    </AppText>
  );
}

const styles = {
  figure: NumericText,
} satisfies Record<string, TextStyle>;
