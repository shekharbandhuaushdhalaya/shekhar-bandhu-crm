import { StyleSheet } from 'react-native';
import { Spacing, Typography, Radius, LightColors, ControlHeight } from '../../../constants/theme';

export const createStockTraceStyles = (colors: typeof LightColors) => StyleSheet.create({
  body: { padding: Spacing.md, gap: Spacing.md },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingLabel: { ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.compact, fontWeight: '600' },

  frame: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden', backgroundColor: colors.bg.card },
  frameBanner: {
    backgroundColor: colors.primary + '10',
    padding: Spacing.compact,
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
    backgroundColor: colors.primary + '20',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.xs,
    borderWidth: 1,
    borderColor: colors.primary + '40',
  },
  skuText: { ...Typography.caption, color: colors.primary },

  searchBar: {
    paddingHorizontal: Spacing.compact,
    backgroundColor: colors.bg.secondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    height: ControlHeight.buttonSm,
  },
  searchInput: { ...Typography.bodySm, flex: 1, color: colors.text.primary, padding: 0 },

  noRecords: { alignItems: 'center', padding: Spacing.loose },
  noRecordsText: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm },
});
