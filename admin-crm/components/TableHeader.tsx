import { AppText as Text } from './AppText';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { DimensionValue, StyleProp, StyleSheet, TextStyle, View, ViewStyle } from 'react-native';
import { useStyles, useTheme } from '../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../constants/theme';

export interface TableHeaderColumn {
  key: string;
  title: string;
  flex?: number;
  width?: DimensionValue;
  minWidth?: number;
  align?: 'left' | 'center' | 'right';
  /** A column whose inset differs from the table's, so its label sits over its cells. */
  columnStyle?: StyleProp<ViewStyle>;
  /** Set on a sortable column: the header becomes the control that changes the order. */
  onPress?: () => void;
  sortDirection?: 'asc' | 'desc' | null;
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
  banded = false,
}: {
  columns: TableHeaderColumn[];
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  /** The table's own cell inset, so a header lines up with the rows beneath it. */
  cellStyle?: StyleProp<ViewStyle>;
  /** Rounded band with no rule, for the report tables that sit inside a card. */
  banded?: boolean;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  return (
    <View style={[styles.row, banded && styles.bandedRow, style]}>
      {columns.map((column) => {
        const align = alignment[column.align || 'left'];
        return (
          <View
            key={column.key}
            style={[
              styles.cell,
              cellStyle,
              column.columnStyle,
              column.flex ? { flex: column.flex } : { width: column.width },
              column.minWidth ? { minWidth: column.minWidth } : null,
              { alignItems: align.alignItems },
            ]}
          >
            {column.onPress ? (
              <TouchableOpacity
                style={[styles.sortControl, { justifyContent: align.alignItems === 'flex-end' ? 'flex-end' : align.alignItems === 'center' ? 'center' : 'flex-start' }]}
                onPress={column.onPress}
                accessibilityRole="button"
                accessibilityLabel={`Sort by ${column.title}`}
              >
                <Text style={[styles.label, textStyle, { textAlign: align.textAlign }]}>{column.title}</Text>
                {column.sortDirection ? (
                  <Ionicons
                    name={column.sortDirection === 'asc' ? 'arrow-up' : 'arrow-down'}
                    size={10}
                    color={colors.primary}
                    style={styles.sortArrow}
                  />
                ) : null}
              </TouchableOpacity>
            ) : (
              <Text style={[styles.label, textStyle, { textAlign: align.textAlign }]}>{column.title}</Text>
            )}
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
  bandedRow: {
    backgroundColor: colors.bg.secondary,
    borderRadius: Radius.sm,
    borderBottomWidth: 0,
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.md,
    marginBottom: Spacing.xs,
  },
  cell: { paddingHorizontal: Spacing.sm, justifyContent: 'center' },
  // Column titles are labels, not data: uppercase at caption size, muted, with enough
  // tracking to separate the words. The rows below carry the ink.
  label: { ...Typography.caption, color: colors.text.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  sortControl: { flexDirection: 'row', alignItems: 'center' },
  sortArrow: { marginLeft: Spacing.xs },
});
