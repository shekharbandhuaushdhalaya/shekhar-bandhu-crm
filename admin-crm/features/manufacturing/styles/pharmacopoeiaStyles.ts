import { StyleSheet } from 'react-native';
import { Spacing, Radius, Typography, withAlpha, Semibold, LightColors } from '../../../constants/theme';

// Pharmacopoeia library: one badge, one action button, one meta row.
export const createPharmacopoeiaStyles = (colors: typeof LightColors) => StyleSheet.create({
  // Pharmacopoeia library: one badge, one action button, one meta row.
  phStack: { gap: Spacing.md },
  phBanner: { backgroundColor: colors.bg.card, padding: Spacing.md, borderRadius: Radius.sm, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.188), marginHorizontal: Spacing.lg, marginTop: Spacing.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.md },
  phBannerBody: { flex: 1, minWidth: 240 },
  phBannerTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.primary },
  phBannerText: { ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.xs },

  phToolbar: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.sm, flexDirection: 'row', gap: Spacing.md, flexWrap: 'wrap', alignItems: 'center' },
  phSearchShell: { flex: 2, minWidth: 200, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, minHeight: 44 },
  phSearchIcon: { marginRight: Spacing.sm },
  phSearchInput: { ...Typography.body, flex: 1, color: colors.text.primary, padding: 0 },
  phSearchSpinner: { marginRight: Spacing.sm },
  phClearBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  phStdRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' },

  phCenter: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  phLoadingText: { ...Typography.body, color: colors.text.secondary, marginTop: Spacing.sm },

  phCard: { backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, gap: Spacing.sm },
  phCardPending: { borderColor: colors.warning },
  phCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: Spacing.sm },
  phCardHead: { flex: 1, minWidth: 240 },
  phNameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  phName: { ...Typography.h3, ...Semibold, color: colors.primary },
  phBotanical: { ...Typography.body, fontStyle: 'italic', ...Typography.bodyStrong, color: colors.text.secondary, marginTop: 3 },

  phBadge: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1 },
  phBadgePrimary: { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.primary, 0.251) },
  phBadgeWarning: { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.warning, 0.251) },
  phBadgeSuccess: { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.success, 0.251) },
  phBadgeDanger: { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.danger, 0.251) },
  phBadgeText: { ...Typography.caption },
  phBadgeTextPrimary: { color: colors.primary },
  phBadgeTextWarning: { color: colors.warning },
  phBadgeTextSuccess: { color: colors.success },
  phBadgeTextDanger: { color: colors.danger },

  phActions: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  phActionBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.md, borderRadius: Radius.sm, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderWidth: 1 },
  phActionPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  phActionBusy: { opacity: 0.6 },
  phActionTextPrimary: { ...Typography.caption, color: colors.onPrimary },

  phMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderRadius: Radius.sm, alignItems: 'center' },
  phMetaText: { ...Typography.caption, color: colors.text.secondary },
  phMetaStrong: { ...Typography.bodyStrong, color: colors.text.primary },
  phRefEdit: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flex: 1, minWidth: 220 },
  phRefInput: { ...Typography.caption, flex: 1, color: colors.text.primary, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs },
  phRefBtn: { minHeight: 44, justifyContent: 'center', flexDirection: 'row', alignItems: 'center' },
  phRefPencil: { marginLeft: Spacing.xs },

  phAttrRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.xs },
  phAttrChip: { backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm },
  phAttrText: { ...Typography.caption, color: colors.text.muted },
  phUseRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, alignItems: 'center' },
  phUseLabel: { ...Typography.caption, color: colors.primary },
  phUseChip: { borderWidth: 1, borderColor: withAlpha(colors.primary, 0.251), backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm },
  phUseChipText: { ...Typography.caption, color: colors.primary },
  phDescription: { ...Typography.caption, color: colors.text.secondary },

  phLoadMore: { padding: Spacing.md, borderRadius: Radius.sm, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, alignItems: 'center', marginVertical: Spacing.sm },
  phLoadMoreText: { ...Typography.body, ...Typography.bodyStrong, color: colors.primary },
});

