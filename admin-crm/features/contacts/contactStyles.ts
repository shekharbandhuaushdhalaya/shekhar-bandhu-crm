import { StyleSheet } from 'react-native';
import { LightColors, Radius, Spacing, Typography, Semibold } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  secondaryText: { ...Typography.caption, color: colors.text.muted, marginTop: 1 },


  // Modal Styles
  sectionTitle: { ...Typography.h3, ...Semibold, color: colors.text.primary, marginBottom: Spacing.md },
  timelineItem: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.lg, paddingLeft: Spacing.xs },
  timelineDot: { width: 28, height: 28, borderRadius: Radius.md, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.xs },
  timelineType: { ...Typography.body, ...Typography.bodyStrong, color: colors.primary, marginBottom: Spacing.xs },
  timelineNote: { ...Typography.body, color: colors.text.secondary },
  timelineTime: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },

  // Log interaction
  logSheet: { backgroundColor: colors.bg.secondary, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: Spacing.xxl, paddingBottom: Spacing.xxl },
  logTitle: { ...Typography.h2, ...Semibold, color: colors.text.primary, marginBottom: Spacing.lg },
  logTypes: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  logTypeBtn: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border },
  logTypeBtnText: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary },
  logInput: { ...Typography.body, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, color: colors.text.primary, minHeight: 80, textAlignVertical: 'top' },
  logActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.md, marginTop: Spacing.lg },

  // Add Contact Form
  formGroup: { marginBottom: Spacing.lg },
  groupLabel: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary, marginBottom: Spacing.sm },
  stageSelector: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
  stageSelectorBtn: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border },
  stageSelectorText: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary },
  alertRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.md, marginBottom: Spacing.md, borderRadius: Radius.md, backgroundColor: colors.dangerLight },
  colorDangerFill: { color: colors.danger, flex: 1 },

  dropdownAnchor: { position: 'relative', zIndex: 1 },
});
