import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, Layout, withAlpha, Semibold } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  ledgerDateInput: { ...Typography.bodySm, color: colors.text.primary },
  innerContainer: { flex: 1, width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center' },
  

  sectionNavigation: { backgroundColor: colors.bg.card, borderBottomWidth: 1, borderBottomColor: colors.border, paddingHorizontal: Spacing.lg, minHeight: 46 },
  summaryBar: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: colors.bg.card, marginHorizontal: Spacing.xxl, marginTop: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg },
  summaryItem: { alignItems: 'center' },
  summaryLabel: { ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs },
  summaryValue: { ...Typography.h2, ...Semibold, color: colors.text.primary },
  summaryDivider: { width: 1, height: 26, backgroundColor: colors.border },
  
  controlsBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', backgroundColor: colors.bg.card, marginHorizontal: Spacing.xxl, marginVertical: Spacing.lg, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, gap: Spacing.md, zIndex: 1100 },


  // Control sub bar & vendor filter

 warehouseBadgeText: { ...Typography.caption, color: colors.text.secondary },


  // Grouped and Expandable sub-rows

  // Modals Styling
  
  formGroup: { marginBottom: Spacing.lg },
  formRow: { flexDirection: 'row' },
  groupLabel: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.xs },

  // Custom Selector Dropdowns inside Modals
        
  // Adjustment Type
  adjustmentTypeContainer: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  adjustmentTypeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card, borderRadius: Radius.md, paddingVertical: Spacing.sm, gap: Spacing.xs },
  adjustmentTypeBtnText: { ...Typography.caption, color: colors.text.secondary },

  // Ledger sheets (Wider modal for ledger logs)
  ledgerTable: { width: '100%', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  ledgerHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, alignItems: 'center' },
  ledgerHeaderCell: { ...Typography.eyebrow, color: colors.text.muted },
  ledgerBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, alignItems: 'center' },
  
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
  deadStockSummaryRow: { borderWidth: 1, borderColor: withAlpha(colors.danger, 0.251), backgroundColor: colors.bg.secondary, borderTopWidth: 1, borderTopColor: colors.danger },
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
  deadStockSku: { ...Typography.eyebrow, color: colors.text.muted },
  panelCard: { flex: 1, marginTop: Spacing.lg, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, padding: Spacing.xxxl, alignItems: 'center', justifyContent: 'center' },
  ledgerHeading: { ...Typography.h3, color: colors.text.primary, marginTop: Spacing.lg },
  emptyCaption: { ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.sm, textAlign: 'center', maxWidth: 400 },
  fillMarginTopMd: { flex: 1, marginTop: Spacing.lg },
  eyebrowColorPrimary: { ...Typography.eyebrow, color: colors.text.primary },
 eyebrowOnPrimary: { ...Typography.eyebrow, color: colors.onPrimary },
  gapSm: { gap: Spacing.sm },
  rowBetweenStart: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  secondaryPanel: { backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderRadius: Radius.sm, gap: Spacing.xs },
  transferActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs, justifyContent: 'flex-end' },
  centeredWidth200: { alignSelf: 'center', marginVertical: Spacing.lg, width: 200, marginTop: Spacing.lg },
  fillMarginTopMd2: { flex: 1, marginTop: Spacing.lg },
  eyebrowMuted2: { ...Typography.eyebrow, color: colors.text.muted },
  paddingSm: { padding: Spacing.sm },
  gapSm2: { gap: Spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between' },
  captionSecondary: { ...Typography.caption, color: colors.text.secondary },
      rowGapSmCenterMarginBottomSm: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', marginBottom: Spacing.sm },
  flex1: { flex: 1 },
  flex1Point2: { flex: 1.2 },
  addLineButton: { marginTop: Spacing.xs, marginBottom: Spacing.md },
  rowGapSm: { flexDirection: 'row', gap: Spacing.sm },
  panelHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterControl: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.primary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, height: 32 },
  fieldLabelMuted: { ...Typography.bodySm, color: colors.text.muted, marginRight: Spacing.sm },
  bodySmColorPrimaryMinWidth90: { ...Typography.bodySm, color: colors.text.primary, minWidth: 90 },
  metricChip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border },
  bodySmSecondary: { ...Typography.bodySm, color: colors.text.secondary },
  fillMarginVerticalMd: { flex: 1, marginVertical: Spacing.lg },
  padXlCenter: { padding: Spacing.xxxl, alignItems: 'center' },
  colorMuted: { color: colors.text.muted },
  brandEyebrow: { ...Typography.eyebrow, color: colors.primary, marginTop: 1 },
  captionMuted2: { ...Typography.caption, color: colors.text.muted },
  mutedBodySpaced: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm },

  basisChip: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  basisChipActive: { borderColor: colors.primary, backgroundColor: colors.bg.secondary },
  basisChipLabel: { ...Typography.caption, color: colors.text.secondary },
  basisChipLabelActive: { color: colors.primary },

  // The stock row reads these; the dead-key purge removed them while the row
  // took its styles as an `any` prop, so nothing was attributed to this sheet.
  flexFill: { flex: 1 },
  breakdownActionBadge: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 3, backgroundColor: colors.bg.secondary, gap: Spacing.xs },
  breakdownActionPress: { flex: 1.2, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: Spacing.sm },
  breakdownActionText: { ...Typography.eyebrow, color: colors.text.secondary },
  breakdownBatchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap', marginTop: Spacing.xs },
  breakdownEmptyCell: { flex: 1.8 },
  breakdownExpiryText: { ...Typography.eyebrow, marginTop: Spacing.xs },
  breakdownIconSpacer: { width: 40 },
  breakdownPackingText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs },
  breakdownQtyText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  breakdownUnitPill: { borderWidth: 1, borderColor: withAlpha(colors.primary, 0.251), backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.sm, paddingVertical: 1, borderRadius: Radius.sm },
  breakdownUnitText: { ...Typography.eyebrow, color: colors.primary },
  breakdownVendorPress: { flex: 2.5, paddingLeft: Spacing.md },
  breakdownVendorText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  breakdownWarehouseSpacer: { flex: 2.2 },
  breakdownWarehousesCell: { flex: 2.2, flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, justifyContent: 'flex-start', alignItems: 'center' },
  btnSecondarySurface: { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border },
  btnSmall: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm },
  expandedBreakdownArea: { backgroundColor: colors.bg.secondary, paddingVertical: Spacing.xs },
  expandedBreakdownRow: { flexDirection: 'row', paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg, alignItems: 'center' },
  lowStockPill: { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.warning, 0.376), borderWidth: 1, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, marginTop: Spacing.sm, alignSelf: 'flex-start' },
  lowStockPillInline: { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.warning, 0.376), borderWidth: 1, paddingHorizontal: Spacing.sm, paddingVertical: 1, borderRadius: Radius.sm },
  lowStockPillText: { ...Typography.eyebrow, color: colors.warning },
  primaryText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  productMetaRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap', marginTop: Spacing.xs },
  rowCard: { borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.card },
  rowCardMobile: { marginHorizontal: Spacing.lg, marginTop: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', backgroundColor: colors.bg.card },
  rowHsn: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs },
  rowHsnInline: { ...Typography.eyebrow, color: colors.text.muted },
  rowLowStock: { borderWidth: 1, borderColor: withAlpha(colors.warning, 0.251), backgroundColor: colors.bg.secondary },
  rowMobileExpanded: { borderTopWidth: 1, borderTopColor: colors.border, padding: Spacing.lg },
  rowMobileName: { flex: 1, paddingRight: Spacing.sm },
  rowMobileStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.sm, flexWrap: 'wrap', gap: Spacing.sm },
  rowMobileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  rowPressable: { padding: Spacing.lg },
  rowPressed: { backgroundColor: colors.bg.secondary },
  rowStatLabel: { ...Typography.eyebrow, color: colors.text.secondary },
  rowStatRight: { flex: 1, alignItems: 'flex-end' },
  rowStatValue: { ...Typography.bodySm, textAlign: 'right' },
  totalCaption: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs },
  vendorActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  vendorBlock: { marginBottom: Spacing.lg, paddingBottom: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  vendorBlockLast: { marginBottom: Spacing.lg, paddingBottom: Spacing.lg },
  vendorMeta: { ...Typography.eyebrow, color: colors.text.secondary, marginTop: Spacing.xs },
  vendorMoneyRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.xs },
  vendorQty: { ...Typography.caption },
  warehouseBadge: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border },
  warehouseBadgeAccent: { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.primary, 0.125), flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.xs },
  warehouseBadgeInline: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.xs },
  warehouseBadgeQty: { marginLeft: Spacing.xs },
});
