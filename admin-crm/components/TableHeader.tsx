import { AppText as Text } from './AppText';
import React from 'react';
import { DimensionValue, StyleProp, StyleSheet, TextStyle, View, ViewStyle } from 'react-native';
import { useStyles } from '../utils/themeContext';
import { LightColors, Spacing, Typography } from '../constants/theme';

export interface TableHeaderColumn {
  key: string;
  title: string;
  flex?: number;
  width?: DimensionValue;
  minWidth?: number;
  align?: 'left' | 'center' | 'right';
}

const alignment = {
  left: { alignItems: 'flex-start' as const, textAlign: 'left' as const },
  center: { alignItems: 'center' as const, textAlign: 'center' as const },
  right: { alignItems: 'flex-end' as const, textAlign: 'right' as const },
};

/**
 * The column-label row every table shares. `style` sets the row's padding and rules,
 * `textStyle` the label treatment: a ledger prints sentence-case captions, a report
 * prints uppercase eyebrows, and both read the same row.
 */
export function TableHeader({
  columns,
  style,
  textStyle,
  cellStyle,
}: {
  columns: TableHeaderColumn[];
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  /** The table's own cell inset, so a header lines up with the rows beneath it. */
  cellStyle?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles(createStyles);
  return (
    <View style={[styles.row, style]}>
      {columns.map((column) => {
        const align = alignment[column.align || 'left'];
        return (
          <View
            key={column.key}
            style={[
              styles.cell,
              cellStyle,
              column.flex ? { flex: column.flex } : { width: column.width },
              column.minWidth ? { minWidth: column.minWidth } : null,
              { alignItems: align.alignItems },
            ]}
          >
            <Text style={[styles.label, textStyle, { textAlign: align.textAlign }]}>{column.title}</Text>
          </View>
        );
      })}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1,
    backgroundColor: colors.bg.primary,
    borderBottomColor: colors.border,
  },
  cell: { paddingHorizontal: Spacing.sm, justifyContent: 'center' },
  // Column titles are labels, not data: uppercase at caption size, muted, with enough
  // tracking to separate the words. The rows below carry the ink.
  label: { ...Typography.caption, color: colors.text.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
});
