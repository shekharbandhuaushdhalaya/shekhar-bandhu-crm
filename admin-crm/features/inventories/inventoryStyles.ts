import { StyleSheet } from 'react-native';
import { Spacing, Radius, Shadows, LightColors, Typography, Layout } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center' },
  
  topHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  topHeaderTitle: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  headerBtnPrimary: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.primary, borderRadius: Radius.md, paddingHorizontal: Spacing.md, height: 40, gap: Spacing.sm, borderWidth: 1, borderColor: colors.primary },
  headerBtnText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },

  sectionNavigation: { backgroundColor: colors.bg.card, borderBottomWidth: 1, borderBottomColor: colors.border, paddingHorizontal: Spacing.md, minHeight: 46 },
  summaryBar: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: colors.bg.card, marginHorizontal: Spacing.lg, marginTop: Spacing.md, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, paddingVertical: Spacing.compact, paddingHorizontal: Spacing.md },
  summaryItem: { alignItems: 'center' },
  summaryLabel: { ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs },
  summaryValue: { ...Typography.h2, fontWeight: '600', color: colors.text.primary },
  summaryDivider: { width: 1, height: 26, backgroundColor: colors.border },
  
  controlsBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', backgroundColor: colors.bg.card, marginHorizontal: Spacing.lg, marginVertical: Spacing.md, paddingHorizontal: Spacing.airy, paddingVertical: Spacing.snug, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, gap: Spacing.snug, zIndex: 1100 },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },

  filterDropdownButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.compact, height: 36, gap: Spacing.tight },
  filterDropdownButtonText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  filterDropdownPanel: { position: 'absolute', top: 52, right: Spacing.lg, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, width: 280, zIndex: 9999, ...Shadows.floating },
  filterDropdownItem: { paddingVertical: Spacing.snug, paddingHorizontal: Spacing.compact, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterDropdownItemActive: { backgroundColor: colors.primary + '08' },
  filterDropdownItemText: { ...Typography.bodySm, color: colors.text.primary },

  // Control sub bar & vendor filter
  controlSubBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: Spacing.lg, marginBottom: Spacing.md, gap: Spacing.compact, zIndex: 1050 },
  vendorDropdownPanel: { position: 'absolute', top: 52, right: 180, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, width: 250, zIndex: 9999, ...Shadows.floating },

  table: { width: '100%', backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, marginVertical: Spacing.md, overflow: 'hidden', flex: 1 },
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, alignItems: 'center', borderLeftWidth: 4, borderLeftColor: 'transparent' },
  tableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.compact, justifyContent: 'center' },
  tableBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'center' },
  tableCell: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.compact, justifyContent: 'center' },
  primaryText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  emptyText: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', marginTop: Spacing.snug },
  emptyTableContainer: { padding: Spacing.xl, alignItems: 'center', justifyContent: 'center', width: '100%' },

  warehouseBadge: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border },
  warehouseBadgeText: { ...Typography.caption, color: colors.text.secondary, fontWeight: '600' },

  actionBtnSecondary: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.primary, borderRadius: Radius.sm, paddingHorizontal: Spacing.snug, paddingVertical: 5, gap: Spacing.xs, backgroundColor: colors.primary + '08' },
  actionBtnSecondaryText: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },

  // Grouped and Expandable sub-rows
  expandableGroupContainer: { borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.card },
  expandedBreakdownArea: { backgroundColor: colors.bg.primary + '30', borderLeftWidth: 3, borderLeftColor: colors.primary, paddingVertical: Spacing.xs },
  expandedBreakdownRow: { flexDirection: 'row', paddingVertical: Spacing.snug, paddingHorizontal: Spacing.airy, alignItems: 'center' },
  breakdownVendorText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  breakdownPackingText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xxs },
  breakdownActionBadge: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.tight, paddingVertical: 3, backgroundColor: colors.bg.secondary, gap: Spacing.xs },
  breakdownActionText: { ...Typography.eyebrow, color: colors.text.secondary },

  // Modals Styling
  
  formGroup: { marginBottom: Spacing.airy },
  formRow: { flexDirection: 'row' },
  formLabel: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.xs },
  formInput: { ...Typography.body, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.compact, height: 42, color: colors.text.primary },
  errorText: { ...Typography.bodySm, color: colors.danger, fontWeight: '600', marginBottom: Spacing.compact, backgroundColor: colors.danger + '10', padding: Spacing.sm, borderRadius: Radius.sm, borderLeftWidth: 3, borderLeftColor: colors.danger },

  dialogSave: { paddingHorizontal: Spacing.comfortable, paddingVertical: Spacing.sm, borderRadius: Radius.sm, backgroundColor: colors.primary, justifyContent: 'center', alignItems: 'center' },

  // Custom Selector Dropdowns inside Modals
  customSelectTrigger: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.compact, height: 42 },
  customSearchSelectContainer: { flexDirection: 'row', alignItems: 'center', position: 'relative' },
  clearProductSelection: { position: 'absolute', right: 12 },
  customSelectPanel: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginTop: Spacing.xs, overflow: 'hidden', ...Shadows.floating },
  customSelectItem: { paddingVertical: Spacing.snug, paddingHorizontal: Spacing.compact, borderBottomWidth: 1, borderBottomColor: colors.border },
  customSelectItemText: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  customSelectItemSubtext: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xxs },

  // Adjustment Type
  adjustmentTypeContainer: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xxs },
  adjustmentTypeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card, borderRadius: Radius.md, paddingVertical: Spacing.sm, gap: Spacing.xs },
  adjustmentTypeBtnText: { ...Typography.caption, color: colors.text.secondary },

  // Ledger sheets (Wider modal for ledger logs)
  ledgerTable: { width: '100%', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  ledgerHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, paddingVertical: Spacing.snug, paddingHorizontal: Spacing.snug, alignItems: 'center' },
  ledgerHeaderCell: { ...Typography.eyebrow, color: colors.text.muted },
  ledgerBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.snug, paddingHorizontal: Spacing.snug, alignItems: 'center' },
  ledgerCell: { ...Typography.bodySm, color: colors.text.primary, paddingRight: Spacing.tight },
  
  typeBadge: { paddingHorizontal: Spacing.tight, paddingVertical: Spacing.xxs, borderRadius: Radius.xs, alignSelf: 'flex-start' },
  typeBadgeText: { ...Typography.eyebrow },
  
  ledgerRefText: { ...Typography.caption, color: colors.text.secondary },
  ledgerNoteText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 },

  // Transfers Layout Overrides
  col10: { flex: 1 },
  col12: { flex: 1.2 },
  col15: { flex: 1.5 },
  col18: { flex: 1.8 },
  col20: { flex: 2 },
  colNoBorder: { borderRightWidth: 0 },
  statusBadgeContainer: { paddingHorizontal: Spacing.tight, paddingVertical: Spacing.xxs, borderRadius: Radius.xs, alignSelf: 'flex-start' },
  actionsCell: { flexDirection: 'row', gap: Spacing.tight, flexWrap: 'wrap', alignItems: 'center' },
  btnSmall: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.xs },
  btnCenter: { padding: Spacing.compact, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', marginVertical: Spacing.md, alignSelf: 'center', width: 200, flexDirection: 'row', gap: Spacing.sm }
});
