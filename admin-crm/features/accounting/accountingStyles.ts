import { StyleSheet } from 'react-native';
import { LightColors, Radius, Spacing, Typography, withAlpha, Semibold } from '../../constants/theme';

export const createAccountingStyles = (colors: typeof LightColors) => StyleSheet.create({
  stack: { gap: Spacing.xxl, paddingBottom: Spacing.huge },
  rangeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  rangeCaption: { ...Typography.caption, color: colors.text.muted, marginLeft: Spacing.xs },

  statRow: { flexDirection: 'row', gap: Spacing.md, flexWrap: 'wrap' },

  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.xxl,
  },
  cardTitle: { ...Typography.h3, ...Semibold, color: colors.text.primary },
  cardCaption: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  cardHeader: { marginBottom: Spacing.lg },
  cardHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, marginBottom: Spacing.lg },

  cellWrap: { flex: 1, paddingVertical: Spacing.md, justifyContent: 'center' },
  cellStrong: { ...Typography.bodySm, color: colors.text.primary, ...Semibold },
  cellCode: { ...Typography.caption, color: colors.text.muted },

  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  totalLabel: { flex: 1, ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  totalValue: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },

  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  lineRowLast: { borderBottomWidth: 0 },
  lineName: { flex: 1, ...Typography.bodySm, color: colors.text.primary },
  lineCode: { ...Typography.caption, color: colors.text.muted, marginTop: 2 },
  lineAmount: { ...Typography.bodySm, color: colors.text.primary },

  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tableHeadCell: { ...Typography.eyebrow, color: colors.text.muted },
  measureCell: { width: 120, alignItems: 'flex-end' },

  note: {
    ...Typography.caption,
    color: colors.text.muted,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    backgroundColor: colors.bg.secondary,
  },
  noteText: { ...Typography.caption, color: colors.text.muted },
  balanceFlag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  balanceFlagOk: { borderColor: withAlpha(colors.success, 0.35) },
  balanceFlagBad: { borderColor: withAlpha(colors.danger, 0.35) },
  balanceFlagText: { ...Typography.caption, color: colors.text.primary },

  flexFill: { flex: 1 },
  flexDouble: { flex: 2 },
  alignEnd: { alignItems: 'flex-end' },
  gapXxs: { gap: 6 },
  stackSm: { gap: Spacing.sm, marginTop: Spacing.lg },
  stackXs: { gap: Spacing.sm },
  topSm: { marginTop: Spacing.md },
  topMd: { marginTop: Spacing.lg },
  amountField: { width: 110 },
  lineEditorRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-end', marginBottom: Spacing.sm },
  composerScroll: { maxHeight: 520 },
  actionsRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  toolbarStack: { gap: Spacing.md },
});
