import { StyleSheet } from 'react-native';
import { Spacing, Typography, Radius, LightColors, ControlHeight, withAlpha } from '../../../constants/theme';

export const createStockTraceStyles = (colors: typeof LightColors) => StyleSheet.create({
  body: { padding: Spacing.lg, gap: Spacing.lg },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingLabel: { ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.md, fontWeight: '600' },

  frame: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden', backgroundColor: colors.bg.card },
  frameBanner: {
    backgroundColor: withAlpha(colors.primary, 0.063),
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
  frameTitle: { ...Typography.body, fontWeight: '600', color: colors.primary },
  skuBadge: {
    backgroundColor: withAlpha(colors.primary, 0.125),
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.xs,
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
