import React from 'react';
import { View, StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useTheme, useStyles } from '../utils/themeContext';
import { AppText as Text } from './AppText';
import { Radius, Spacing, Typography, LightColors } from '../constants/theme';

/**
 * The chrome of a dense, non-paged table: a header row, body rows and the cells
 * inside them. `DataTable` is the paged ledger and renders its own grid from
 * `columns`; this is for the small tables embedded in a detail panel, where the
 * rows are laid out by hand because the columns carry badges, pills or nested
 * lists.
 *
 * Nine style sheets used to declare these five keys byte-identically. Screens now
 * take the chrome from here and keep only their column widths.
 */

export const useDetailTableStyles = () => useStyles(createStyles);

export interface DetailRowProps {
  children: React.ReactNode;
  /** Header row: secondary background, no press feedback. */
  header?: boolean;
  /** Drops the bottom border, for the final row of a table. */
  last?: boolean;
  /** Alternating row tint. Screens pass `index % 2 === 1`; the colour is decided here. */
  striped?: boolean;
  /**
   * The banded rhythm a printed report uses: rounded, padded, no vertical rules,
   * sitting inside a card rather than filling it edge to edge.
   */
  banded?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const DetailRow: React.FC<DetailRowProps> = ({ children, header, last, striped, banded, style }) => {
  const styles = useDetailTableStyles();
  return (
    <View style={[
      styles.row,
      banded && styles.bandedRow,
      striped && !header && styles.stripedRow,
      header && styles.headerRow,
      last && styles.lastRow,
      style,
    ]}>
      {children}
    </View>
  );
};

export interface DetailCellProps {
  children?: React.ReactNode;
  align?: 'left' | 'center' | 'right';
  last?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const DetailCell: React.FC<DetailCellProps> = ({ children, align = 'left', last, style }) => {
  const styles = useDetailTableStyles();
  const { density } = useTheme();
  return (
    <View style={[styles.cell, density === 'compact' && styles.compactCell, last && styles.lastCell, alignStyle(align), style]}>
      {children}
    </View>
  );
};

export interface DetailHeaderCellProps {
  title?: string;
  children?: React.ReactNode;
  align?: 'left' | 'center' | 'right';
  last?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const DetailHeaderCell: React.FC<DetailHeaderCellProps> = ({ title, children, align = 'left', last, style }) => {
  const styles = useDetailTableStyles();
  const { colors } = useTheme();
  return (
    <View style={[styles.cell, last && styles.lastCell, alignStyle(align), style]}>
      {children ?? (
        <Text style={[styles.headerText, { color: colors.text.secondary }]} numberOfLines={1}>
          {title}
        </Text>
      )}
    </View>
  );
};

export interface DetailTextProps {
  children: React.ReactNode;
  numberOfLines?: number;
  strong?: boolean;
  tone?: 'default' | 'primary' | 'success' | 'danger' | 'muted';
  style?: StyleProp<TextStyle>;
}

export const DetailText: React.FC<DetailTextProps> = ({ children, numberOfLines = 1, strong, tone = 'default', style }) => {
  const styles = useDetailTableStyles();
  const { colors } = useTheme();
  const toneColor =
    tone === 'primary' ? colors.primary :
    tone === 'success' ? colors.success :
    tone === 'danger' ? colors.danger :
    tone === 'muted' ? colors.text.muted :
    null;
  return (
    <Text style={[styles.cellText, strong && styles.strong, toneColor ? { color: toneColor } : null, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
};

const alignStyle = (align: 'left' | 'center' | 'right'): ViewStyle | null =>
  align === 'right' ? { alignItems: 'flex-end' } : align === 'center' ? { alignItems: 'center' } : null;

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.bg.card,
  },
  headerRow: {
    backgroundColor: colors.bg.secondary,
  },
  stripedRow: {
    backgroundColor: colors.bg.primary,
  },
  bandedRow: {
    borderBottomWidth: 0,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.md,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  cell: {
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
  },
  compactCell: { paddingVertical: Spacing.xs },
  lastCell: {
    borderRightWidth: 0,
  },
  headerText: {
    ...Typography.caption,
  },
  cellText: {
    ...Typography.body,
    color: colors.text.primary,
  },
  strong: {
    ...Typography.bodyStrong,
  },
});
