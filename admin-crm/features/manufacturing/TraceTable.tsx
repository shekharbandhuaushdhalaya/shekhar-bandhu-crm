import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { useTheme, useStyles } from '../../utils/themeContext';
import { TableHeader } from '../../components/TableHeader';
import { Spacing, Typography, LightColors, withAlpha, Semibold } from '../../constants/theme';

export type TraceColumn = {
  key: string;
  label: string;
  width?: number;
  flex?: number;
  minWidth?: number;
  align?: 'left' | 'right';
};

export type TraceTone = 'primary' | 'success' | 'warning';

const createTraceStyles = (colors: typeof LightColors) => StyleSheet.create({
    scroll: { flexGrow: 0, flexShrink: 0 },
  scrollContent: { flexGrow: 1 },
  body: { minWidth: '100%', flex: 1 },
  banner: { padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  compactHeaderRow: {
    flexDirection: 'row',
    backgroundColor: colors.bg.secondary,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
 headerCell: { ...Typography.caption, color: colors.text.secondary, textTransform: 'none', letterSpacing: 0 },
  // TraceTable rows carry no cell inset, so the header must not add one.
  headerCellBox: { paddingHorizontal: 0 },
  compactRow: {
    flexDirection: 'row',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
  },
  rowDivider: { borderBottomWidth: 0.5, borderBottomColor: colors.border },
  empty: { padding: Spacing.lg, textAlign: 'center', color: colors.text.secondary },

  bannerTitle: { ...Typography.body, ...Semibold },
});

const createTraceCellStyles = (colors: typeof LightColors) => StyleSheet.create({
  caption: { ...Typography.caption, color: colors.text.primary },
  muted: { color: colors.text.secondary },
  faint: { color: colors.text.muted },
  primary: { color: colors.primary },
  success: { color: colors.success },
  warning: { color: colors.warning },
  danger: { color: colors.danger },
  emphasis: { ...Semibold },
  note: { ...Typography.caption, color: colors.text.muted, marginTop: 1 },
  right: { textAlign: 'right' },
  stacked: { marginTop: 1 },
});

export const useTraceCellStyles = () => useStyles(createTraceCellStyles);

const sizeOf = (column: TraceColumn) => ({
  width: column.width,
  flex: column.flex,
  minWidth: column.minWidth,
});

const toneColor = (colors: typeof LightColors, tone: TraceTone) =>
  tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : colors.primary;

export function TraceTable<T>({
  title,
  tone = 'primary',
  columns,
  rows,
  renderCell,
  rowKey,
  empty,
  framed = true,
}: {
  title?: string;
  tone?: TraceTone;
  columns: TraceColumn[];
  rows: T[];
  renderCell: (row: T, column: TraceColumn) => React.ReactNode;
  rowKey?: (row: T, index: number) => string;
  empty: string;
  framed?: boolean;
}) {
  const styles = useStyles(createTraceStyles);
  const { colors } = useTheme();
  const tint = toneColor(colors, tone);

  const body = (
    <ScrollView horizontal style={styles.scroll} contentContainerStyle={styles.scrollContent}>
      <View style={styles.body}>
        <TableHeader
          columns={columns.map((column) => ({ key: column.key, title: column.label, ...sizeOf(column), align: column.align }))}
          style={styles.compactHeaderRow}
          textStyle={styles.headerCell}
          cellStyle={styles.headerCellBox}
        />
        {rows.length === 0 ? (
          <Text style={styles.empty}>{empty}</Text>
        ) : (
          rows.map((row, index) => (
            <View
              key={rowKey ? rowKey(row, index) : index}
              style={[styles.compactRow, index < rows.length - 1 && styles.rowDivider]}
            >
              {columns.map((column) => (
                <View key={column.key} style={sizeOf(column)}>
                  {renderCell(row, column)}
                </View>
              ))}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );

  if (!framed) return body;

  return (
    <View style={styles.frame}>
      {title ? (
        <View style={[styles.banner, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(tint, 0.063) }]}>
          <Text style={[styles.bannerTitle, { color: tint }]}>{title}</Text>
        </View>
      ) : null}
      {body}
    </View>
  );
}
