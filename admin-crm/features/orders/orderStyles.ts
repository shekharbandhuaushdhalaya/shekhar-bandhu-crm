import { StyleSheet } from 'react-native';
import { LightColors, Radius, Spacing, Typography, Semibold, withAlpha } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({

  // Table styles
  
  primaryText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  subText: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  orderIdText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  orderDate: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },

  
  actionPillBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.sm, paddingVertical: 5, borderRadius: Radius.sm, borderWidth: 1 },
  actionPillText: { ...Typography.caption },

  customerBox: { backgroundColor: colors.bg.primary, padding: Spacing.md, borderRadius: Radius.sm, marginBottom: Spacing.xs },
  boxTitle: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.xs },
  customerName: { ...Typography.body, ...Semibold, color: colors.text.primary },
  customerContact: { ...Typography.bodySm, color: colors.text.secondary, marginVertical: 3 },
  customerAddress: { ...Typography.bodySm, color: colors.text.secondary },

  courierBox: { backgroundColor: colors.bg.primary, padding: Spacing.md, borderRadius: Radius.sm, marginBottom: Spacing.xs, borderWidth: 1, borderColor: withAlpha(colors.warning, 0.2) },
  courierInfoText: { ...Typography.bodySm, color: colors.text.primary, marginVertical: Spacing.xs },

  itemsBox: { backgroundColor: colors.bg.primary, padding: Spacing.md, borderRadius: Radius.sm, marginBottom: Spacing.xs },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.xs },
  itemNameText: { ...Typography.bodySm, color: colors.text.primary, flex: 1 },
  itemQtyPriceText: { ...Typography.bodySm, color: colors.text.secondary, marginLeft: Spacing.sm },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, marginTop: Spacing.sm, paddingTop: Spacing.sm },
  totalLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  totalValue: { ...Typography.body, ...Semibold, color: colors.primary },
  
  primaryActionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm },
  primaryActionBtnText: { ...Typography.bodySm, color: colors.onPrimary, ...Semibold },


  // Edit Modal Styles
  sectionHeaderTitle: { ...Typography.bodySm, ...Semibold, color: colors.primary, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: Spacing.xs },
  formGroup: { gap: Spacing.xs },
  cellCenterTight: { flex: 1, paddingVertical: Spacing.sm, justifyContent: 'center' },
  fillPaddingVerticalTightCenterStart: { flex: 1, paddingVertical: Spacing.sm, justifyContent: 'center', alignItems: 'flex-start' },
  fillPaddingVerticalTightRowGapTightCenterStart: { flex: 1, paddingVertical: Spacing.sm, flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', justifyContent: 'flex-start' },
  width160: { width: 160 },
  backgroundColorSecondaryBorderColorBorderBorderRadiusSmHeight38PaddingHorizontalSnug: {
                    backgroundColor: colors.bg.secondary,
                    borderColor: colors.border,
                    borderRadius: Radius.sm,
                    height: 38,
                    paddingHorizontal: Spacing.md,
                  },
  fillPaddingLgPaddingBottomXl: { flex: 1, padding: Spacing.xxl, paddingBottom: Spacing.xxxl },
  gapCompact: { gap: Spacing.md },
  summaryBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.primary, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border },
  bodySmFontWeight600ColorSecondary: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
 eyebrowColorPrimaryFontWeight600: { ...Typography.eyebrow, color: colors.primary },
  rowBetweenCenterMarginBottomTight: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  fontWeight600: { ...Semibold },
  fontWeight600FontFamilyMonospace: { ...Semibold, fontFamily: 'monospace' },
  rowGapSmFlexWrapWrapMarginTopTight: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap', marginTop: Spacing.sm },
  height60TextAlignVerticalTopPaddingTopSnug: { height: 60, textAlignVertical: 'top', paddingTop: Spacing.md }
});
