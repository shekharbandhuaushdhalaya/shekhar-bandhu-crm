import { StyleSheet } from 'react-native';
import { Spacing, Radius, Shadows, LightColors, Typography, Layout, withAlpha, Semibold } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  innerContainer: { flex: 1, width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center' },
  

  sectionNavigation: { backgroundColor: colors.bg.card, borderBottomWidth: 1, borderBottomColor: colors.border, paddingHorizontal: Spacing.lg, minHeight: 46 },
  summaryBar: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: colors.bg.card, marginHorizontal: Spacing.xxl, marginTop: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg },
  summaryItem: { alignItems: 'center' },
  summaryLabel: { ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs },
  summaryValue: { ...Typography.h2, ...Semibold, color: colors.text.primary },
  summaryDivider: { width: 1, height: 26, backgroundColor: colors.border },
  
  controlsBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', backgroundColor: colors.bg.card, marginHorizontal: Spacing.xxl, marginVertical: Spacing.lg, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, gap: Spacing.md, zIndex: 1100 },

  filterDropdownButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, height: 36, gap: Spacing.sm },
  filterDropdownButtonText: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  filterDropdownPanel: { position: 'absolute', top: 42, right: 0, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, width: 280, zIndex: 9999, ...Shadows.floating },
  filterDropdownItem: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterDropdownItemActive: { backgroundColor: withAlpha(colors.primary, 0.031) },
  filterDropdownItemText: { ...Typography.bodySm, color: colors.text.primary },

  // Control sub bar & vendor filter

 warehouseBadgeText: { ...Typography.caption, color: colors.text.secondary },


  // Grouped and Expandable sub-rows

  // Modals Styling
  
  formGroup: { marginBottom: Spacing.lg },
  formRow: { flexDirection: 'row' },
  groupLabel: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.xs },

  // Custom Selector Dropdowns inside Modals
  customSelectTrigger: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, height: 42 },
  customSearchSelectContainer: { flexDirection: 'row', alignItems: 'center', position: 'relative' },
  clearProductSelection: { position: 'absolute', right: 12 },
  customSelectPanel: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginTop: Spacing.xs, overflow: 'hidden', ...Shadows.floating },
  customSelectItem: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  customSelectItemText: { ...Typography.bodySm, color: colors.text.primary, ...Semibold },
  customSelectItemSubtext: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs },

  // Adjustment Type
  adjustmentTypeContainer: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  adjustmentTypeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card, borderRadius: Radius.md, paddingVertical: Spacing.sm, gap: Spacing.xs },
  adjustmentTypeBtnText: { ...Typography.caption, color: colors.text.secondary },

  // Ledger sheets (Wider modal for ledger logs)
  ledgerTable: { width: '100%', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  ledgerHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, alignItems: 'center' },
  ledgerHeaderCell: { ...Typography.eyebrow, color: colors.text.muted },
  ledgerBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, alignItems: 'center' },
  ledgerCell: { ...Typography.bodySm, color: colors.text.primary, paddingRight: Spacing.sm },
  
  typeBadgeText: { ...Typography.eyebrow },
  
  ledgerRefText: { ...Typography.caption, color: colors.text.secondary },
  ledgerNoteText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 },

  // Transfers Layout Overrides
  actionsCell: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap', alignItems: 'center' },

  // Inventory row: one surface per row, one border colour, no accent bars.
 btnLabelOnPrimary: { ...Typography.eyebrow, color: colors.onPrimary, textAlign: 'center' },
 btnLabelPrimary: { ...Typography.eyebrow, color: colors.primary, textAlign: 'center' },
 btnLabelSurface: { ...Typography.eyebrow, color: colors.text.primary },
  cellIcon: { width: 40, alignItems: 'center', justifyContent: 'center' },
  cellProduct: { flex: 2.5 },
  cellVendors: { flex: 1.8 },
  cellWarehouses: { flex: 2.2, flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  cellTotal: { flex: 1.2, borderRightWidth: 0 },
 breakdownBatchText: { ...Typography.eyebrow, color: colors.warning },
 warehouseBadgeAccentText: { ...Typography.caption, color: colors.primary },

  // Inventory screen chrome
  filterRow: { flexDirection: 'row', gap: Spacing.md, flexWrap: 'wrap', alignItems: 'center' },
  chipGroup: { flexDirection: 'row', gap: Spacing.sm },
  dropdownAnchor: { position: 'relative' },
  flexSpacer: { flex: 1 },
  tabActionBtn: { alignSelf: 'center', marginVertical: Spacing.lg, marginTop: 0, width: 200 },
  hintText: { ...Typography.bodySm, color: colors.text.muted },
  toolbarInset: { paddingHorizontal: 0 },
  listContainer: { flex: 1, paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.xxl },
  tableSection: { flex: 1, marginTop: Spacing.lg },
  deadStockSummaryRow: { backgroundColor: withAlpha(colors.danger, 0.051), borderTopWidth: 1, borderTopColor: colors.danger },
  deadStockSummaryText: { ...Typography.bodySm, ...Semibold, color: colors.danger },
  deadStockSummaryValue: { ...Typography.bodySm, textAlign: 'right', ...Semibold, color: colors.danger },
  deadStockValueCell: { flex: 1.5 },
  deadStockTailCell: { flex: 1.2, borderRightWidth: 0 },
  mobileCard: { gap: Spacing.sm },
  mobileCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mobileCardTitle: { ...Typography.bodySm, ...Semibold, color: colors.text.primary, flex: 1 },
  mobileCardMetaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mobileCardMeta: { ...Typography.caption, color: colors.text.muted },
  mobileCardActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
 mobileActionPrimaryText: { ...Typography.eyebrow, color: colors.primary },
 mobileActionSecondaryText: { ...Typography.eyebrow, color: colors.text.secondary },
  controlsWrap: { zIndex: 1100, position: 'relative', marginTop: Spacing.md, paddingHorizontal: Spacing.xxl },
  dropdownScroll: { maxHeight: 250 },
  dropdownOptionMeta: { ...Typography.eyebrow, color: colors.text.muted },
  deadStockSku: { ...Typography.eyebrow, color: colors.text.muted },
  panelCard: { flex: 1, marginTop: Spacing.lg, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, padding: Spacing.xxxl, alignItems: 'center', justifyContent: 'center' },
  h3ColorPrimaryMarginTopMd: { ...Typography.h3, color: colors.text.primary, marginTop: Spacing.lg },
  emptyCaption: { ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.sm, textAlign: 'center', maxWidth: 400 },
  fillMarginTopMd: { flex: 1, marginTop: Spacing.lg },
  eyebrowMuted: { ...Typography.eyebrow, color: colors.text.muted },
  eyebrowColorPrimary: { ...Typography.eyebrow, color: colors.text.primary },
 eyebrowOnPrimary: { ...Typography.eyebrow, color: colors.onPrimary },
  gapSm: { gap: Spacing.sm },
  rowBetweenStart: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  flexFill2: { flex: 1 },
  backgroundColorSecondaryPaddingSmBorderRadiusSmGapXs: { backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderRadius: Radius.sm, gap: Spacing.xs },
  rowGapSmMarginTopXsEnd: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs, justifyContent: 'flex-end' },
  alignSelfCenterMarginVerticalMdWidth200MarginTopMd: { alignSelf: 'center', marginVertical: Spacing.lg, width: 200, marginTop: Spacing.lg },
  fillMarginTopMd2: { flex: 1, marginTop: Spacing.lg },
  eyebrowMuted2: { ...Typography.eyebrow, color: colors.text.muted },
  paddingSm: { padding: Spacing.sm },
  gapSm2: { gap: Spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between' },
  bodySmStrong: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  captionSecondary: { ...Typography.caption, color: colors.text.secondary },
  maxHeight150: { maxHeight: 150 },
  maxHeight180: { maxHeight: 180 },
  rowGapSmCenterMarginBottomSm: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', marginBottom: Spacing.sm },
  flex1: { flex: 1 },
  flex1Point2: { flex: 1.2 },
  flex2: { flex: 2 },
  marginTopXsMarginBottomCompact: { marginTop: Spacing.xs, marginBottom: Spacing.md },
  rowGapSm: { flexDirection: 'row', gap: Spacing.sm },
  panelHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterControl: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.primary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, height: 32 },
  bodySmColorMutedMarginRightTight: { ...Typography.bodySm, color: colors.text.muted, marginRight: Spacing.sm },
  bodySmColorPrimaryMinWidth90: { ...Typography.bodySm, color: colors.text.primary, minWidth: 90 },
  metricChip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border },
  bodySmSecondary: { ...Typography.bodySm, color: colors.text.secondary },
  fillMarginVerticalMd: { flex: 1, marginVertical: Spacing.lg },
  padXlCenter: { padding: Spacing.xxxl, alignItems: 'center' },
  colorMuted: { color: colors.text.muted },
  noShrink: { flexGrow: 0, flexShrink: 0 },
  eyebrowColorPrimaryMarginTop1: { ...Typography.eyebrow, color: colors.primary, marginTop: 1 },
  captionMuted2: { ...Typography.caption, color: colors.text.muted },
  bodySmColorMutedMarginTopTight: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm },

  basisChip: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  basisChipActive: { borderColor: colors.primary, backgroundColor: withAlpha(colors.primary, 0.071) },
  basisChipLabel: { ...Typography.caption, color: colors.text.secondary },
  basisChipLabelActive: { color: colors.primary },
  warehouseValue: { color: colors.text.muted },
  warehouseValueFilled: { color: colors.text.primary },
});
