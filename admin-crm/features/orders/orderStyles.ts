import { StyleSheet } from 'react-native';
import { LightColors, Radius, Spacing, Typography, withAlpha } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({

  // Table styles
  
  subText: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  orderIdText: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  orderDate: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },

  
  actionPillBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.sm, paddingVertical: 5, borderRadius: Radius.sm, borderWidth: 1 },

  customerBox: { backgroundColor: colors.bg.primary, padding: Spacing.md, borderRadius: Radius.sm, marginBottom: Spacing.xs },
  boxTitle: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.xs },
  customerName: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  customerContact: { ...Typography.body, color: colors.text.secondary, marginVertical: 3 },
  customerAddress: { ...Typography.body, color: colors.text.secondary },

  courierBox: { backgroundColor: colors.bg.primary, padding: Spacing.md, borderRadius: Radius.sm, marginBottom: Spacing.xs, borderWidth: 1, borderColor: withAlpha(colors.warning, 0.2) },
  courierInfoText: { ...Typography.body, color: colors.text.primary, marginVertical: Spacing.xs },

  itemsBox: { backgroundColor: colors.bg.primary, padding: Spacing.md, borderRadius: Radius.sm, marginBottom: Spacing.xs },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.md },
  itemNameText: { ...Typography.body, color: colors.text.primary, flex: 1 },
  itemQtyPriceText: { ...Typography.body, color: colors.text.secondary, marginLeft: Spacing.sm },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, marginTop: Spacing.sm, paddingTop: Spacing.sm },
  totalLabel: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  totalValue: { ...Typography.body, ...Typography.bodyStrong, color: colors.primary },
  
  primaryActionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm },
  primaryActionBtnText: { ...Typography.body, color: colors.onPrimary, ...Typography.bodyStrong },


  // Edit Modal Styles
  sectionHeaderTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.primary, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: Spacing.xs },
  formGroup: { gap: Spacing.xs },
  cellStart: { flex: 1, paddingVertical: Spacing.sm, justifyContent: 'center', alignItems: 'flex-start' },
  cellRowStart: { flex: 1, paddingVertical: Spacing.sm, flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', justifyContent: 'flex-start' },
  width160: { width: 160 },
  inputShell38: {
                    backgroundColor: colors.bg.secondary,
                    borderColor: colors.border,
                    borderRadius: Radius.sm,
                    height: 44,
                    paddingHorizontal: Spacing.md,
                  },
  screenBody: { flex: 1, padding: Spacing.xxl, paddingBottom: Spacing.xxxl },
  summaryBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.primary, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border },
  labelSecondary: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary },
 eyebrowColorPrimaryFontWeight600: { ...Typography.caption, color: colors.primary },
  orderRowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  fontWeight600FontFamilyMonospace: { ...Typography.bodyStrong, fontFamily: 'monospace' },
  chipRowTight: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap', marginTop: Spacing.sm },
  actionNote: { flex: 1, minWidth: 180 },
  notesArea: { height: 60, textAlignVertical: 'top', paddingTop: Spacing.md }
});
