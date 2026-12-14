import React from 'react';
import { StyleProp, TextStyle } from 'react-native';
import { AppText } from './AppText';
import { useTheme } from '../utils/themeContext';
import { formatMoney, formatMoneyAuto } from '../utils/format';

export type MoneyProps = {
  value: number | null | undefined;
  /** Drops trailing decimals for chips and axis labels; keeps the scale. */
  compact?: boolean;
  decimals?: { min?: number; max?: number };
  tone?: 'default' | 'muted' | 'positive' | 'negative';
  style?: StyleProp<TextStyle>;
};

/**
 * One way to print an amount: the symbol, Indian digit grouping, the sign before
 * the symbol and tabular figures, so columns of numbers line up.
 */
export function Money({ value, compact = false, decimals, tone = 'default', style }: MoneyProps) {
  const { colors } = useTheme();
  const text = compact
    ? formatMoneyAuto(value)
    : formatMoney(value, { minDecimals: decimals?.min, maxDecimals: decimals?.max });
  const color = tone === 'positive' ? colors.success
    : tone === 'negative' ? colors.danger
    : tone === 'muted' ? colors.text.muted
    : undefined;
  return (
    <AppText style={[styles.figure, color ? { color } : null, style]}>
      {text}
    </AppText>
  );
}

const styles = {
  figure: { fontVariant: ['tabular-nums' as const] },
} satisfies Record<string, TextStyle>;
