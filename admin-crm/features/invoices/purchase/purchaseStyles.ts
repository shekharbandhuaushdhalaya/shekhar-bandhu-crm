import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, Shadows, withAlpha, Semibold } from '../../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({



  formGroup: { marginBottom: Spacing.lg },
  groupLabel: { ...Typography.body, ...Semibold, color: colors.text.secondary, marginBottom: Spacing.sm },
  statusBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  modeSelector: { flexDirection: 'row', gap: Spacing.md, marginTop: 0, marginBottom: 0 },
  modeBtn: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },


  // Dropdown search panel selector additions
      
  // New Tabular Items & Detail table styles
  
  tableInput: { ...Typography.body, minHeight: 44, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.sm, color: colors.text.primary },
  tableInputBtn: { minHeight: 44, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  tableInputBtnText: { ...Typography.body, color: colors.text.primary, ...Semibold },
  tableRowSubtotal: { ...Typography.body, ...Semibold, color: colors.text.primary },
  

  rowGstDropdown: { position: 'absolute', top: 40, left: 0, right: 0, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, zIndex: 3000, ...Shadows.floating },
  rowGstDropdownItem: { padding: Spacing.sm, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.border },
  rowGstDropdownItemText: { ...Typography.body, ...Semibold, color: colors.text.primary },

  detailTable: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  detailTableHeader: { flexDirection: 'row', backgroundColor: colors.bg.secondary, borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md },
  detailTableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  // The hairline belongs to DetailRow, so a row divider is one colour across the app.
  detailTableRow: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, backgroundColor: 'transparent' },
  detailTableCell: { ...Typography.body, color: colors.text.primary },
    printTable: { width: '100%', minWidth: 1050, minHeight: 220 },
  colNarrow: { width: 36 },
  colUnit: { width: 110, position: 'relative', justifyContent: 'center' },
  colIcon: { width: 44, justifyContent: 'center', alignItems: 'center' },
  colTax: { width: 75, position: 'relative' },
  fill: { flex: 1 },
  cellWide: { flex: 1.5 },
          tableCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  tableCardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  tableCardTitle: { ...Typography.body, ...Semibold, color: colors.text.primary },
  lineCountChip: { backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.145) },
  printHeaderRow: {
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.md,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
              paddingVertical: Spacing.md,
              paddingHorizontal: Spacing.sm,
              backgroundColor: colors.bg.secondary,
              borderRadius: Radius.md,
              marginBottom: Spacing.sm
            },
 colProduct: { ...Typography.caption, flex: 1, color: colors.text.muted },
 colWide110Center: { ...Typography.caption, width: 110, color: colors.text.muted, textAlign: 'center' },
 colWide95Right: { ...Typography.caption, width: 95, color: colors.text.muted, textAlign: 'right' },
 colWide100: { ...Typography.caption, width: 100, color: colors.text.muted },
 colNarrow44Center: { ...Typography.caption, width: 44, color: colors.text.muted, textAlign: 'center' },
 colWide75Center: { ...Typography.caption, width: 75, color: colors.text.muted, textAlign: 'center' },
 colWide120Right: { ...Typography.caption, width: 120, color: colors.text.muted, textAlign: 'right' },
  unitBadge: { position: 'absolute', right: 5, backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 0.5, borderColor: withAlpha(colors.primary, 0.188) },
  lineTotalCell: { width: 120, justifyContent: 'center', alignItems: 'flex-end', paddingRight: Spacing.xs },
  removeLineButton: { width: 36, height: 36, borderRadius: Radius.md, backgroundColor: colors.bg.secondary, alignItems: 'center', justifyContent: 'center' },
  sectionSpacer: { marginTop: Spacing.lg, marginBottom: Spacing.md },
  freightPanel: { backgroundColor: colors.bg.secondary, padding: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginTop: Spacing.md, marginBottom: Spacing.md },
  panelTitle: { ...Typography.h3, ...Semibold, color: colors.text.primary, marginBottom: Spacing.md },
  fieldLabelStrong: { ...Typography.body, ...Semibold, color: colors.text.secondary, marginBottom: Spacing.sm },
  fieldRowWide: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.lg },
  fieldLabelSpaced: { ...Typography.body, ...Semibold, color: colors.text.secondary, marginBottom: Spacing.sm, marginTop: Spacing.xs },
  fieldRow: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.md },
  formRow: { flexDirection: 'row', gap: Spacing.md },
  headingSpaced: { ...Typography.h3, ...Semibold, color: colors.text.primary, marginTop: Spacing.md },
  mutedHintCentered: { ...Typography.body, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center' },
  successPill: {
              backgroundColor: colors.bg.secondary,
              paddingHorizontal: Spacing.sm,
              paddingVertical: Spacing.xs,
              borderRadius: Radius.sm,
              borderWidth: 1,
              borderColor: colors.success,
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.xs
            },
 eyebrowColorSuccessFontWeight600: { ...Typography.caption, color: colors.success },
  flex35: { flex: 3.5 },
  eyebrowSpaced: { ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.xs },
  sectionDivider: { gap: Spacing.sm, marginVertical: Spacing.lg, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.lg },
  bodyStrong2: { ...Typography.body, ...Semibold, color: colors.text.primary },
  detailActions: { gap: Spacing.sm, marginTop: Spacing.xs },
  metaBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border },
  rowGrowSpaced: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flex: 1, marginRight: Spacing.sm },
  captionItalic: { ...Typography.caption, color: colors.text.muted, fontStyle: 'italic', marginTop: Spacing.xs },
  chipWrapSpaced: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginTop: Spacing.xl, marginBottom: Spacing.lg },
  captionCentered: { ...Typography.caption, color: colors.text.secondary, alignSelf: 'center', paddingHorizontal: Spacing.sm },
  supplierRow: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.lg },
  itemsCard: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  itemsScroll: { width: '100%' },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: withAlpha(colors.border, 0.376),
    borderRadius: Radius.sm,
  },
  itemRowEven: { backgroundColor: 'transparent' },
  itemRowOdd: { backgroundColor: colors.bg.primary },
  itemNameCell: { flex: 1, position: 'relative' },
});
