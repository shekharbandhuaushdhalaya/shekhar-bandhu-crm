import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, withAlpha, Semibold } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({



  formGroup: { marginBottom: Spacing.lg },
  groupLabel: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary, marginBottom: Spacing.sm },
  statusBtn: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  modeSelector: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xs, marginBottom: Spacing.lg },
  modeBtn: { flex: 1, paddingVertical: Spacing.md, alignItems: 'center', borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },



  previewRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.xs },
  previewLabel: { ...Typography.body, color: colors.text.secondary },

  // Missing from earlier migration
        itemCardForm: { backgroundColor: colors.bg.secondary, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md },
  itemSublabel: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.xs },
  grandTotalContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.secondary, padding: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginVertical: Spacing.md },
  grandTotalLabel: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  grandTotalValue: { ...Typography.h3, ...Semibold, color: colors.success },

  sectionTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary, marginBottom: Spacing.sm },
  itemsCard: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.xxl },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.md },
 itemNameText: { ...Typography.body, color: colors.text.primary },
  itemInput: { ...Typography.body, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, height: 40, color: colors.text.primary },
  itemRemoveBtn: { width: 40, height: 40, borderRadius: Radius.sm, borderWidth: 1, borderColor: withAlpha(colors.danger, 0.188), alignItems: 'center', justifyContent: 'center' },
  headerRow: { flexDirection: 'row', gap: Spacing.md },
        sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.md, marginBottom: Spacing.sm },
  amountCell: { flex: 1.5, minWidth: 90, alignItems: 'flex-end', justifyContent: 'center', minHeight: 40, marginTop: Spacing.md },
 amountLabel: { ...Typography.caption, color: colors.text.muted },
  stockRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.xs },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  batchInput: { ...Typography.caption, color: colors.primary, borderBottomWidth: 1, borderBottomColor: withAlpha(colors.primary, 0.314), minWidth: 80, paddingVertical: 1 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.xs },
  summaryTotalRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm, marginTop: Spacing.xs, flexDirection: 'row', justifyContent: 'space-between' },
  quotationMetaRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginTop: 3 },
  eyebrowColorPrimary: { ...Typography.caption, color: colors.primary },
  fillEndCenter: { flex: 1, alignItems: 'flex-end', justifyContent: 'center' },
  totalsDivider: { borderTopWidth: 2, borderTopColor: colors.border, paddingTop: Spacing.md, marginTop: Spacing.xs, gap: Spacing.sm, paddingBottom: Spacing.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between' },
  totalsRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm, marginTop: Spacing.xs },

  dropdownAnchor: { position: 'relative', zIndex: 1 },
 fieldEyebrow: { ...Typography.caption, color: colors.text.muted },
});
