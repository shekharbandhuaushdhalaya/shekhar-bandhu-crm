import { StyleSheet } from 'react-native';
import { Spacing, Typography, Radius, LightColors, ControlHeight, withAlpha, Semibold } from '../../../constants/theme';

export const createStockTraceStyles = (colors: typeof LightColors) => StyleSheet.create({
  bodyStack: { gap: Spacing.lg },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingLabel: { ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.md, ...Semibold },

  frame: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden', backgroundColor: colors.bg.card },
  frameBanner: {
    backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.063),
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  frameTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  frameTitle: { ...Typography.body, ...Semibold, color: colors.primary },
  skuBadge: {
    backgroundColor: colors.bg.secondary,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: withAlpha(colors.primary, 0.251),
  },
  skuText: { ...Typography.caption, color: colors.primary },

  searchBar: {
    paddingHorizontal: Spacing.md,
    backgroundColor: colors.bg.secondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    height: ControlHeight.buttonSm,
  },
  searchInput: { ...Typography.bodySm, flex: 1, color: colors.text.primary, padding: 0 },

  noRecords: { alignItems: 'center', padding: Spacing.xl },
  noRecordsText: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm },
});
