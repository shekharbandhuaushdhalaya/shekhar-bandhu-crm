import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, withAlpha, Semibold } from '../../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  ledgerDateInput: { ...Typography.body, flex: 1, padding: Spacing.sm, color: colors.text.primary },

  // Text styles
  secondaryText: { ...Typography.caption, color: colors.text.muted, marginTop: 1 },

  // Action button (text + icon)

  // Modals
  infoIcon: { width: 22, textAlign: 'center' },
 infoLabel: { ...Typography.caption, color: colors.text.muted },
  infoValue: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },


  formGroup: { marginBottom: Spacing.lg },
  groupLabel: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary, marginBottom: Spacing.sm },

  trackingRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xs },
  typeSelectorBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingVertical: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },

  // Ledger modal
  ledgerTable: { paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.xxl },
  ledgerHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.md, marginTop: Spacing.md },
  ledgerHeaderCell: { ...Typography.caption, color: colors.text.muted, paddingRight: Spacing.sm },
  // The hairline belongs to DetailRow; the opening and closing bands keep their own 2px rules.
  ledgerRow: { paddingVertical: Spacing.md, alignItems: 'center', backgroundColor: 'transparent' },
  ledgerSummaryBand: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.md, backgroundColor: colors.bg.secondary, borderBottomWidth: 1, borderBottomColor: colors.border },

  // Avatar styles
  avatarCircle: { width: 30, height: 30, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },

  // GSTIN Pill Badge
  gstinBadge: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.125), alignSelf: 'flex-start' },
 gstinText: { ...Typography.caption, color: colors.primary },

  // Balance Pill Badge

      stateScreen: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg.primary, padding: Spacing.xl },
  vendorHeadingSpaced: { ...Typography.h3, ...Semibold, color: colors.text.primary, marginTop: Spacing.md },
  vendorHintCentered: { ...Typography.body, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center' },
  vendorListRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flex: 1 },
 bodyMedium: { ...Typography.body, color: colors.text.primary },
  countBadge: { borderWidth: 1, borderColor: withAlpha(colors.primary, 0.251), paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, marginLeft: Spacing.sm },
  paddingVerticalAiryCenter: { paddingVertical: Spacing.lg, alignItems: 'center' },
  vendorSummary: { gap: Spacing.md, marginTop: Spacing.sm },
  marginVerticalCompact: { marginVertical: Spacing.md },
  outlineChip: { alignSelf: 'flex-start', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border },
  bodyPrimaryAccent: { ...Typography.body, color: colors.primary, ...Typography.bodyStrong },
  vendorContacts: { gap: Spacing.sm, marginTop: Spacing.sm },
  listHeader: { flexDirection: 'row', gap: Spacing.md, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  sourceLink: { ...Typography.caption, color: colors.primary, marginTop: 3 },
  vendorActionRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xl, marginBottom: Spacing.lg },
  tableHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.xxl },
  vendorRowLabel: { ...Typography.body, flex: 1, height: 36, color: colors.text.primary, paddingLeft: Spacing.sm },
  vendorLedgerLoading: { ...Typography.body, color: colors.text.muted, marginTop: Spacing.sm },

});
