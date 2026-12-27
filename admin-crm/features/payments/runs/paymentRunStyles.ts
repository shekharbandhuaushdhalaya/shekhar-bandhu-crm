import { Spacing, Radius, LightColors, Typography, withAlpha, Bold, Semibold } from '../../../constants/theme';
import { StyleSheet } from 'react-native';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  toolbarWrap: { zIndex: 1100, position: 'relative', marginBottom: Spacing.xs },
  headerActions: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' },
  statsRow: { flexDirection: 'row', gap: Spacing.md, paddingHorizontal: Spacing.lg, marginTop: Spacing.xs, marginBottom: Spacing.sm, flexWrap: 'wrap' },
  tableSection: { flex: 1, marginHorizontal: Spacing.xxl, marginBottom: Spacing.lg },

  secondaryText: { ...Typography.body, color: colors.text.secondary },
  mutedCaption: { ...Typography.caption, color: colors.text.muted },
  warningCaption: { ...Typography.caption, color: colors.warning },
  dangerCaption: { ...Typography.caption, color: colors.danger },
  successCaption: { ...Typography.caption, color: colors.success },
  rowAmount: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },

  actionPillBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, minHeight: 44, borderRadius: Radius.md, borderWidth: 1, backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.primary, 0.251) },
  actionPillText: { ...Typography.caption, ...Typography.bodyStrong, color: colors.primary },

  intro: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.lg },
  fieldBlock: { marginBottom: Spacing.lg },
  label: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary, marginBottom: Spacing.sm },

  totalsCard: { backgroundColor: colors.bg.secondary, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.lg, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.md },
  totalsLabel: { ...Typography.caption, color: colors.text.muted },
  totalsValue: { ...Typography.h3, ...Semibold, color: colors.text.primary, marginTop: Spacing.xs },

  vendorBlock: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.md, marginTop: Spacing.md },
  vendorRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.md },
  vendorName: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary, flex: 1 },
  vendorAmount: { ...Typography.body, ...Bold, color: colors.text.primary },

  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.md },
  reasonNote: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.sm },
  notesText: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.md },
});
