import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, Shadows, withAlpha, Semibold } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  innerContainer: { flex: 1, width: '100%' },
  actionIconButton: { width: 30, height: 30, borderRadius: Radius.md, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' },


  profileHeader: { alignItems: 'center', marginBottom: Spacing.xl, marginTop: Spacing.md },
  profileAvatar: { width: 72, height: 72, borderRadius: Radius.md, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.md },
  profileName: { ...Typography.h1, ...Semibold, color: colors.text.primary },
  profileCustomer: { ...Typography.body, color: colors.text.secondary },
  infoGrid: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, padding: Spacing.xxl, gap: Spacing.lg },

  formGroup: { marginBottom: Spacing.lg },
  groupLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary, marginBottom: Spacing.sm },
  statusBtn: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  modeSelector: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xs, marginBottom: Spacing.lg },
  modeBtn: { flex: 1, paddingVertical: Spacing.md, alignItems: 'center', borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },



  previewRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.xs },
  previewLabel: { ...Typography.bodySm, color: colors.text.secondary },
  previewValue: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },

  // Missing from earlier migration
  customSearchSelectContainer: { position: 'relative', width: '100%' },
  customSelectPanel: { position: 'absolute', top: 50, left: 0, right: 0, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, zIndex: 2000, ...Shadows.floating },
  customSelectItem: { padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  customSelectItemText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  itemCardForm: { backgroundColor: colors.bg.secondary, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md },
  itemSublabel: { ...Typography.eyebrow, color: colors.text.secondary, marginBottom: Spacing.xs },
  grandTotalContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.secondary, padding: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginVertical: Spacing.md },
  grandTotalLabel: { ...Typography.body, ...Semibold, color: colors.text.primary },
  grandTotalValue: { ...Typography.h3, ...Semibold, color: colors.success },
  itemRowDetail: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.md, alignItems: 'center' },
  itemSubTextDetail: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },

  sectionTitle: { ...Typography.body, ...Semibold, color: colors.text.primary, marginBottom: Spacing.sm },
  itemsCard: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.xxl },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.md },
  itemRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
 itemNameText: { ...Typography.bodySm, color: colors.text.primary },
  itemQtyText: { ...Typography.bodySm, color: colors.primary, ...Semibold },
  itemInput: { ...Typography.bodySm, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, height: 40, color: colors.text.primary },
  itemRemoveBtn: { width: 40, height: 40, borderRadius: Radius.sm, borderWidth: 1, borderColor: withAlpha(colors.danger, 0.188), backgroundColor: withAlpha(colors.danger, 0.031), alignItems: 'center', justifyContent: 'center' },
  headerRow: { flexDirection: 'row', gap: Spacing.md },
  dropdownScrollShort: { maxHeight: 150 },
  clearIcon: { paddingLeft: Spacing.sm },
  dropdownScrollTall: { maxHeight: 180 },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.md, marginBottom: Spacing.sm },
  itemMetaRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm, alignItems: 'center', flexWrap: 'wrap' },
  metaFieldNarrow: { flex: 1, minWidth: 70 },
  metaFieldMedium: { flex: 1.2, minWidth: 80 },
  amountCell: { flex: 1.5, minWidth: 90, alignItems: 'flex-end', justifyContent: 'center', minHeight: 40, marginTop: Spacing.md },
 amountLabel: { ...Typography.eyebrow, color: colors.text.muted },
  amountValue: { ...Typography.bodySm, color: colors.success, ...Semibold },
  stockRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.xs },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  batchInput: { ...Typography.eyebrow, color: colors.primary, borderBottomWidth: 1, borderBottomColor: withAlpha(colors.primary, 0.314), minWidth: 80, paddingVertical: 1 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.xs },
  summaryTotalRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm, marginTop: Spacing.xs, flexDirection: 'row', justifyContent: 'space-between' },
  rowCenterGapXsMarginTop3: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginTop: 3 },
  eyebrowColorPrimary: { ...Typography.eyebrow, color: colors.primary },
  fillEndCenter: { flex: 1, alignItems: 'flex-end', justifyContent: 'center' },
  totalsDivider: { borderTopWidth: 2, borderTopColor: colors.border, paddingTop: Spacing.md, marginTop: Spacing.xs, gap: Spacing.sm, paddingBottom: Spacing.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between' },
  totalsRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm, marginTop: Spacing.xs },

  dropdownAnchor: { position: 'relative', zIndex: 1 },
  dropdownAnchorInline: { position: 'relative', zIndex: 10 },
 fieldEyebrow: { ...Typography.eyebrow, color: colors.text.muted },
  fieldEyebrowError: { color: colors.danger },
});
