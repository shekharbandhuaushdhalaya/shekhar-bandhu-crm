import { StyleSheet } from 'react-native';
import { Spacing, Radius, Typography, withAlpha, Semibold, LightColors } from '../../../constants/theme';

// Shared shells: page, card, section, empty and error states.
export const createSharedStyles = (colors: typeof LightColors) => StyleSheet.create({
     loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg.primary },
     loadingText: { ...Typography.body, marginTop: Spacing.md, color: colors.text.secondary, ...Typography.bodyStrong },
     scrollContent: { padding: Spacing.lg },
     tabContent: { gap: Spacing.lg },
     sectionHeaderRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.xs },
     sectionTitle: { ...Typography.h3, ...Semibold, color: colors.text.primary },
     outlineBtn: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, gap: Spacing.xs },
     primaryBtn: { flexDirection: 'row', alignItems: 'center', minHeight: 44, backgroundColor: colors.primary, borderRadius: Radius.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, gap: Spacing.sm },
     card: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg },
     cardTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary, marginBottom: Spacing.md },
     cardSubTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary, marginBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: Spacing.xs },

   rmExpiryCard: { borderColor: colors.danger, backgroundColor: colors.bg.card, marginBottom: Spacing.lg },
   rmExpiryHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm },
   rmExpiryHeaderText: { ...Typography.body, color: colors.danger, ...Typography.bodyStrong },
   rmExpiryMeta: { ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.xs },
   rmExpiryMetaStrong: { ...Typography.bodyStrong },
   rmExpiryMetaDanger: { color: colors.danger, ...Typography.bodyStrong },

   rmStatsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginBottom: Spacing.md },

   rmCard: { padding: Spacing.md },
   rmToolbar: { justifyContent: 'flex-end', gap: Spacing.sm, marginBottom: Spacing.md },
   rmToolbarDesktop: { flexDirection: 'row', alignItems: 'center' },
   rmToolbarMobile: { flexDirection: 'column', alignItems: 'stretch' },
   rmFilters: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
   rmSelectShell: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.md, minHeight: 44 },
   rmSelectWidth: { minWidth: 150 },
   rmSearchShellWide: { width: 220 },
   rmSearchIcon: { marginRight: Spacing.xs },
   rmSearchInput: { ...Typography.body, flex: 1, color: colors.text.primary, padding: 0, height: '100%' },
   rmClearSearch: { marginRight: Spacing.sm },

   rmTableBody: { borderBottomWidth: 1, borderBottomColor: colors.border },
   // The header shares the row's horizontal padding and inner offsets; a header that pads
   // differently from the rows drifts a few pixels off the values it labels.
   rmTableHead: { flexDirection: 'row', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, backgroundColor: colors.bg.secondary, borderTopLeftRadius: Radius.sm, borderTopRightRadius: Radius.sm, alignItems: 'center' },
  rmHeadName: { ...Typography.caption, flex: 2, minWidth: 0, paddingLeft: Spacing.xs, paddingRight: Spacing.md, color: colors.text.secondary },
  rmHeadStock: { flex: 2.4, flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  rmHeadNum: { ...Typography.caption, flex: 1.2, minWidth: 0, color: colors.text.secondary, textAlign: 'right' },
  rmHeadActions: { ...Typography.caption, width: 256, flexShrink: 0, color: colors.text.secondary, textAlign: 'center' },
   rmRow: { paddingVertical: 3 },
   rmRowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
   rmRowInner: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, borderRadius: Radius.sm },
   rmRowInnerDesktop: { flexDirection: 'row', alignItems: 'center' },
   rmRowInnerMobile: { flexDirection: 'column', alignItems: 'stretch', gap: Spacing.md },
   rmRowEven: { backgroundColor: colors.bg.secondary },
   rmNameCol: { flex: 2, minWidth: 0, paddingLeft: Spacing.xs, paddingRight: Spacing.md },
   rmNameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
   rmItemName: { ...Typography.caption, color: colors.text.primary, flexShrink: 1, minWidth: 0 },
   rmTag: { backgroundColor: colors.bg.secondary, paddingHorizontal: 5, paddingVertical: 1, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border },
   rmTagText: { ...Typography.caption, color: colors.text.secondary },
   rmTagPrimary: { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.primary, 0.251) },
   rmTagPrimaryText: { ...Typography.caption, color: colors.primary },
   rmTagDanger: { backgroundColor: colors.bg.secondary, borderColor: colors.danger },
   rmTagDangerText: { ...Typography.caption, color: colors.danger },
   rmMetaRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.xs, flexWrap: 'wrap' },
   rmMetaBotanical: { ...Typography.caption, fontStyle: 'italic', color: colors.text.secondary },
   rmMetaPart: { ...Typography.caption, color: colors.primary },
   rmMetaSku: { ...Typography.caption, color: colors.text.muted },

   rmStockCol: { minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
   rmStockColDesktop: { flex: 2.4, justifyContent: 'flex-end' },
   rmStockColMobile: { justifyContent: 'flex-start', paddingLeft: 4 },
   rmStockGroup: { alignItems: 'flex-start' },
   rmStockGroupDesktop: { flex: 1.2, alignItems: 'flex-end' },
   rmMicroLabel: { ...Typography.caption, color: colors.text.muted },
   rmStockPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm },
   rmStockPillOk: { borderWidth: 1, borderColor: withAlpha(colors.success, 0.251), backgroundColor: colors.bg.secondary },
   rmStockPillLow: { borderWidth: 1, borderColor: withAlpha(colors.danger, 0.251), backgroundColor: colors.bg.secondary },
   rmStockPillTextOk: { ...Typography.caption, color: colors.success },
   rmStockPillTextLow: { ...Typography.caption, color: colors.danger },
   rmReorder: { ...Typography.caption, color: colors.text.secondary },

   rmActions: { flexShrink: 0, flexDirection: 'row', flexWrap: 'nowrap', gap: 5, alignItems: 'center' },
   // Wide enough for the three compact buttons (Edit, Ledger, Delete); a narrower fixed
   // column cannot shrink, so its content overflowed onto the right-aligned stock values.
   rmActionsDesktop: { width: 256, justifyContent: 'center' },
   rmActionsMobile: { width: '100%', justifyContent: 'flex-end' },

   rmLoadingMore: { padding: Spacing.md, alignItems: 'center', marginTop: Spacing.sm },
});

