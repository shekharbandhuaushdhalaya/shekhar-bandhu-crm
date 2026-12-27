import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, withAlpha } from '../../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  ledgerDateInput: { ...Typography.body, flex: 1, padding: Spacing.sm, color: colors.text.primary },

  // Avatar styles
  avatarCircle: { width: 30, height: 30, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },

  // GSTIN Pill Badge
  gstinBadge: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.125), alignSelf: 'flex-start' },
 gstinText: { ...Typography.caption, color: colors.primary },

  // Balance Pill Badge

  // Text styles
  secondaryText: { ...Typography.caption, color: colors.text.muted, marginTop: 1 },

  // Action button

  // Modals
  infoIcon: { width: 22, textAlign: 'center' },
 infoLabel: { ...Typography.caption, color: colors.text.muted },
  infoValue: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },


  formGroup: { marginBottom: Spacing.lg },
  groupLabel: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary, marginBottom: Spacing.sm },

  // Cash selector additions
  typeSelectorBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingVertical: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },

  // Tab filter styles

  // Dropdown filter styles

  // Ledger modal
  ledgerTable: { paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.xxl },
  ledgerHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.md, marginTop: Spacing.md },
  ledgerHeaderCell: { ...Typography.caption, color: colors.text.muted, paddingRight: Spacing.sm },
  // The hairline belongs to DetailRow; the opening and closing bands keep their own 2px rules.
  ledgerRow: { paddingVertical: Spacing.md, alignItems: 'center', backgroundColor: 'transparent' },
  ledgerSummaryBand: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.md, backgroundColor: colors.bg.secondary, borderBottomWidth: 1, borderBottomColor: colors.border },

      
  // Customer detail: one section wrapper, one ledger line, one status pill.
  cdSection: { marginTop: Spacing.xl },
  cdSpinner: { marginVertical: Spacing.md },
  cdEmptyText: { ...Typography.body, color: colors.text.muted, marginVertical: Spacing.sm },
  cdEmptyTextItalic: { fontStyle: 'italic' },
  cdStack: { gap: Spacing.sm, marginTop: Spacing.sm },

  cdBadge: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, marginTop: Spacing.sm, alignSelf: 'center' },
  cdBadgePrimary: { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.primary, 0.251) },
  cdBadgeWarning: { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.warning, 0.251) },
  cdBadgeText: { ...Typography.caption },
  cdBadgeTextPrimary: { color: colors.primary },
  cdBadgeTextWarning: { color: colors.warning },

  cdAddressBody: { flex: 1 },
  cdAddressMuted: { fontStyle: 'italic', color: colors.text.muted },
  cdBalanceSuccess: { color: colors.success },
  cdBalanceWarning: { color: colors.warning },
  cdBalanceMuted: { color: colors.text.muted },

  cdOrderCard: { backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: Spacing.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  cdOrderBody: { flex: 1 },
  cdOrderRef: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  cdOrderMeta: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  cdStatusPill: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1 },
  cdStatusText: { ...Typography.caption },

  cdErrorBlock: { marginTop: Spacing.md, gap: Spacing.sm },
  cdErrorText: { ...Typography.body, color: colors.danger },

  cdLedgerCard: { backgroundColor: colors.bg.secondary, borderRadius: Radius.md, padding: Spacing.lg, marginTop: Spacing.sm, gap: Spacing.sm },
  cdLedgerRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  cdLedgerRowDivider: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm },
  cdLedgerLabel: { ...Typography.body, color: colors.text.secondary },
  cdLedgerLabelStrong: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cdLedgerValue: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cdLedgerValueSuccess: { ...Typography.body, color: colors.success, ...Typography.bodyStrong },
  cdLedgerValuePlain: { ...Typography.body, color: colors.text.primary },
  cdLedgerNote: { ...Typography.caption, color: colors.text.muted },
  cdLedgerEntry: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm, flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  cdLedgerEntryBody: { flex: 1 },
  cdLedgerEntryTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cdLedgerEntryDate: { ...Typography.caption, color: colors.text.muted },

  cdTimelineRow: { flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' },
  cdTimelineRowDim: { opacity: 0.82 },
  cdTimelineDot: { width: 8, height: 8, borderRadius: Radius.sm, marginTop: Spacing.sm, backgroundColor: colors.primary },
  cdTimelineBody: { flex: 1, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  cdTimelineTop: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm },
  cdTimelineTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cdTimelineDate: { ...Typography.caption, color: colors.text.muted },
  cdTimelineDetail: { ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.xs },
  cdTimelineLink: { ...Typography.caption, color: colors.primary, marginTop: 3 },

  cdReturnRow: { backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: Spacing.md, flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  cdReturnBody: { flex: 1 },
  cdReturnRef: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cdReturnDate: { ...Typography.caption, color: colors.text.muted },
 cdReturnStatus: { ...Typography.caption, color: colors.text.secondary },

  cdPricingRow: { backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: Spacing.md, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cdPricingBody: { flex: 1 },
  cdPricingItem: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cdPricingMeta: { ...Typography.caption, color: colors.text.muted },
  cdPricingActions: { flexDirection: 'row', gap: Spacing.xs },
  cdPricingAdd: { alignSelf: 'flex-start', marginTop: Spacing.sm },

  cdFooterRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xl, marginBottom: Spacing.lg },
  customerListRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flex: 1 },
 bodyMedium: { ...Typography.body, color: colors.text.primary },
  customerTabRow: { flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.xxl, paddingTop: Spacing.sm },
  customerSummaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs },
  customerHint: { ...Typography.body, color: colors.text.muted, marginBottom: Spacing.md },
  formActionRow: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.lg },
  formFieldRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xs },
  customerRowSpaced: { flexDirection: 'row', alignItems: 'center', marginVertical: Spacing.md, gap: Spacing.sm },
  marginLeftSm: { marginLeft: Spacing.sm },
  countBadge: { borderWidth: 1, borderColor: withAlpha(colors.primary, 0.251), paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, marginLeft: Spacing.sm },
  tableHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.xxl },
  customerRowLabel: { ...Typography.body, flex: 1, height: 36, color: colors.text.primary, paddingLeft: Spacing.sm },
  ledgerLoading: { ...Typography.body, color: colors.text.muted, marginTop: Spacing.sm },
  ledgerDateColumn: { width: 80, paddingRight: Spacing.sm, justifyContent: 'center' },

});
