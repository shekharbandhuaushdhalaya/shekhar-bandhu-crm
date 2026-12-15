import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, withAlpha, Bold, Semibold } from '../../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  formDateInput: { ...Typography.body, flex: 1, padding: Spacing.sm, color: colors.text.primary },
  innerContainer: { flex: 1, width: '100%' },




  infoGrid: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, padding: Spacing.xxl, gap: Spacing.lg },

  formGroup: { marginBottom: Spacing.lg },
  groupLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary, marginBottom: Spacing.sm },
  statusBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  modeSelector: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xs, marginBottom: Spacing.lg },
  modeBtn: { flex: 1, minHeight: 44, paddingVertical: Spacing.md, alignItems: 'center', borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },




  // Missing from earlier migration
        itemCardForm: { backgroundColor: colors.bg.secondary, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md },
  itemSublabel: { ...Typography.eyebrow, color: colors.text.secondary, marginBottom: Spacing.xs },
  itemRowDetail: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.md, alignItems: 'center' },
  itemSubTextDetail: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },

  sectionTitle: { ...Typography.body, ...Semibold, color: colors.text.primary, marginBottom: Spacing.sm },
  itemsCard: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.xxl },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.md },
  itemRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
 itemNameText: { ...Typography.bodySm, color: colors.text.primary },
  itemQtyText: { ...Typography.bodySm, color: colors.primary, ...Semibold },
  itemInput: { ...Typography.bodySm, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, minHeight: 44, color: colors.text.primary },
  itemRemoveBtn: { width: 44, height: 44, borderRadius: Radius.sm, borderWidth: 1, borderColor: withAlpha(colors.danger, 0.188), backgroundColor: withAlpha(colors.danger, 0.031), alignItems: 'center', justifyContent: 'center' },
  uploadButton: {
              backgroundColor: withAlpha(colors.success, 0.082),
              paddingHorizontal: Spacing.sm,
              paddingVertical: Spacing.xs,
              borderRadius: Radius.sm,
              borderWidth: 1,
              borderColor: colors.success,
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.xs
            },
 paidEyebrow: { ...Typography.eyebrow, color: colors.success },
  mutedCaption: { ...Typography.caption, color: colors.text.secondary },
  dispatchPanel: { backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: Spacing.md, marginTop: Spacing.xs, borderWidth: 1, borderColor: colors.border, width: '100%' },
  dispatchHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm },
  dispatchTitle: { ...Typography.bodySm, ...Semibold, color: colors.primary },
  dispatchFacts: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, rowGap: 6 },
  factLabel: { ...Typography.bodySm, color: colors.text.secondary },
  factValue: { ...Semibold, color: colors.text.primary },
  factValueSuccess: { ...Semibold, color: colors.success },
 trackLinkText: { ...Typography.caption, color: colors.primary, textDecorationLine: 'underline' },
  itemMainColumn: { flex: 2 },
  itemBadgesRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 3 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  dangerEyebrow: { ...Typography.eyebrow, color: colors.danger },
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
  overrideTermsLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  overrideTermsFields: { flexDirection: 'row', gap: Spacing.md, marginTop: -8, marginBottom: Spacing.md },
  dropdownTrigger: { flex: 1, height: '100%', justifyContent: 'center' },
        transportRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.md },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.md, marginBottom: Spacing.sm },
  itemMetaRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm, alignItems: 'center', flexWrap: 'wrap' },
  metaFieldNarrow: { flex: 1, minWidth: 70 },
  metaFieldMedium: { flex: 1.2, minWidth: 80 },
  amountCell: { flex: 1.5, minWidth: 90, alignItems: 'flex-end', justifyContent: 'center', minHeight: 40, marginTop: Spacing.md },
 amountLabel: { ...Typography.eyebrow, color: colors.text.muted },
  amountValue: { ...Typography.bodySm, color: colors.success, ...Semibold },
  stockInfoBlock: { marginTop: Spacing.xs },
  stockRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metaInputRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  inlineIconField: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  hsnInput: { ...Typography.eyebrow, color: colors.text.secondary, borderBottomWidth: 1, borderBottomColor: colors.border, minWidth: 55, paddingVertical: 1, paddingHorizontal: Spacing.xs },
  batchInput: { ...Typography.eyebrow, color: colors.primary, borderBottomWidth: 1, borderBottomColor: withAlpha(colors.primary, 0.314), minWidth: 65, paddingVertical: 1, paddingHorizontal: Spacing.xs },
  dateRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xs, alignItems: 'center' },
  dateInput: { ...Typography.eyebrow, color: colors.text.secondary, borderBottomWidth: 1, borderBottomColor: colors.border, minWidth: 85, paddingVertical: 1, paddingHorizontal: Spacing.xs },
  expiryInput: { ...Typography.eyebrow, color: colors.danger, borderBottomWidth: 1, borderBottomColor: withAlpha(colors.danger, 0.314), minWidth: 85, paddingVertical: 1, paddingHorizontal: Spacing.xs },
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
  onPrimaryBold: { ...Typography.bodySm, color: colors.onPrimary, ...Bold },

  overdueLabel: { ...Typography.bodySm, ...Semibold },
  dropdownAnchor: { position: 'relative', zIndex: 1 },
  dropdownAnchorInline: { position: 'relative', zIndex: 10 },
 fieldEyebrow: { ...Typography.eyebrow, color: colors.text.muted },
  fieldEyebrowError: { color: colors.danger },
});
