import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, withAlpha, Bold } from '../../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  formDateInput: { ...Typography.body, flex: 1, padding: Spacing.sm, color: colors.text.primary },





  formGroup: { marginBottom: Spacing.lg },
  groupLabel: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary, marginBottom: Spacing.sm },
  statusBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  modeSelector: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xs, marginBottom: Spacing.lg },
  modeBtn: { flex: 1, minHeight: 44, paddingVertical: Spacing.md, alignItems: 'center', borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },




  // Missing from earlier migration
        itemCardForm: { backgroundColor: colors.bg.secondary, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md },
  itemSublabel: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.xs },

  sectionTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary, marginBottom: Spacing.sm },
  itemsCard: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.xxl },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.md },
 itemNameText: { ...Typography.body, color: colors.text.primary },
  itemInput: { ...Typography.body, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, minHeight: 44, color: colors.text.primary },
  itemRemoveBtn: { width: 44, height: 44, borderRadius: Radius.sm, borderWidth: 1, borderColor: withAlpha(colors.danger, 0.188), alignItems: 'center', justifyContent: 'center' },
  uploadButton: {
              paddingHorizontal: Spacing.sm,
              paddingVertical: Spacing.xs,
              borderRadius: Radius.sm,
              borderWidth: 1,
              borderColor: colors.success,
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.xs
            },
 paidEyebrow: { ...Typography.caption, color: colors.success },
  mutedCaption: { ...Typography.caption, color: colors.text.secondary },
  dispatchPanel: { backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: Spacing.md, marginTop: Spacing.xs, borderWidth: 1, borderColor: colors.border, width: '100%' },
  dispatchHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm },
  dispatchTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.primary },
  dispatchFacts: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, rowGap: 6 },
  factLabel: { ...Typography.body, color: colors.text.secondary },
  factValue: { ...Typography.bodyStrong, color: colors.text.primary },
  factValueSuccess: { ...Typography.bodyStrong, color: colors.success },
 trackLinkText: { ...Typography.caption, color: colors.primary, textDecorationLine: 'underline' },
  itemMainColumn: { flex: 2 },
  itemBadgesRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 3 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  dangerEyebrow: { ...Typography.caption, color: colors.danger },
  itemAmountColumn: { flex: 1, alignItems: 'flex-end', justifyContent: 'center' },
  totalsBlock: { borderTopWidth: 2, borderTopColor: colors.border, paddingTop: Spacing.md, marginTop: Spacing.xs, gap: Spacing.sm, paddingBottom: Spacing.md },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between' },
  totalRowCentered: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  nettTotalRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm, marginTop: Spacing.xs },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginTop: Spacing.xl, marginBottom: Spacing.lg },
  emptyState: { alignItems: 'center', gap: Spacing.md },
  emptyTitle: { ...Typography.h2, color: colors.text.primary, textAlign: 'center' },
  emptyBody: { ...Typography.body, color: colors.text.secondary, textAlign: 'center' },
  formRow: { flexDirection: 'row', gap: Spacing.md },
  overrideTermsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.lg, marginTop: Spacing.xs },
  overrideTermsLabel: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary },
  overrideTermsFields: { flexDirection: 'row', gap: Spacing.md, marginTop: -8, marginBottom: Spacing.md },
        transportRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.md },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.md, marginBottom: Spacing.sm },
  amountCell: { flex: 1.5, minWidth: 90, alignItems: 'flex-end', justifyContent: 'center', minHeight: 40, marginTop: Spacing.md },
 amountLabel: { ...Typography.caption, color: colors.text.muted },
  stockInfoBlock: { marginTop: Spacing.xs },
  stockRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metaInputRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  inlineIconField: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  hsnInput: { ...Typography.caption, color: colors.text.secondary, borderBottomWidth: 1, borderBottomColor: colors.border, minWidth: 55, paddingVertical: 1, paddingHorizontal: Spacing.xs },
  batchInput: { ...Typography.caption, color: colors.primary, borderBottomWidth: 1, borderBottomColor: withAlpha(colors.primary, 0.314), minWidth: 65, paddingVertical: 1, paddingHorizontal: Spacing.xs },
  dateRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xs, alignItems: 'center' },
  dateInput: { ...Typography.caption, color: colors.text.secondary, borderBottomWidth: 1, borderBottomColor: colors.border, minWidth: 85, paddingVertical: 1, paddingHorizontal: Spacing.xs },
  expiryInput: { ...Typography.caption, color: colors.danger, borderBottomWidth: 1, borderBottomColor: withAlpha(colors.danger, 0.314), minWidth: 85, paddingVertical: 1, paddingHorizontal: Spacing.xs },
  centeredRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', justifyContent: 'center' },
  primaryPill: {
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.xs,
              backgroundColor: colors.primary,
              paddingHorizontal: Spacing.md,
              paddingVertical: Spacing.sm,
              borderRadius: Radius.sm
            },
  onPrimaryBold: { ...Typography.body, color: colors.onPrimary, ...Bold },

  dropdownAnchor: { position: 'relative', zIndex: 1 },
 fieldEyebrow: { ...Typography.caption, color: colors.text.muted },
});
