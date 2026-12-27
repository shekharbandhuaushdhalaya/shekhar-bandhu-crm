import { StyleSheet } from 'react-native';
import { LightColors, Radius, Spacing, Typography, Semibold } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: { padding: Spacing.lg, gap: Spacing.lg },
  emptyCard: { padding: Spacing.xxxl, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...Typography.body, marginTop: Spacing.md },
  detailItemCard: { padding: Spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, marginBottom: Spacing.md, backgroundColor: colors.bg.card },
  detailHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
 codePill: { ...Typography.caption, backgroundColor: 'rgba(0,0,0,0.06)', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm },
  itemTitle: { ...Typography.h3, ...Semibold },
  itemDetailText: { ...Typography.body },
  miniActionBtn: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  headerActions: { flexDirection: 'row', justifyContent: 'flex-end' },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  primaryStrong: { ...Typography.bodyStrong, color: colors.primary },
  actionRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.md },
  onPrimaryBodyStrong: { ...Typography.body, color: colors.onPrimary, ...Typography.bodyStrong },
  successCaption: { ...Typography.caption, color: colors.success, marginTop: Spacing.sm },
  field: { marginBottom: Spacing.md },
  fieldLabel: { ...Typography.body, ...Typography.bodyStrong, marginBottom: Spacing.xs },
  input: { ...Typography.body, borderWidth: 1, borderRadius: Radius.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  chip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, backgroundColor: 'rgba(0,0,0,0.06)' },
  chipText: { ...Typography.caption, color: colors.text.secondary },
  errorBlock: { gap: Spacing.sm, marginBottom: Spacing.lg },
  registerMain: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  registerMeta: { ...Typography.caption, color: colors.text.muted, marginTop: 3 },
  finding: { gap: Spacing.xs, paddingVertical: Spacing.sm },
  findingHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  dangerText: { ...Typography.body, color: colors.danger },
  alignStart: { alignSelf: 'flex-start', marginTop: Spacing.md },

});
