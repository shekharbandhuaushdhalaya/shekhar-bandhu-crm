import { StyleSheet } from 'react-native';
import { Spacing, Radius, Typography, withAlpha, Semibold, LightColors } from '../../../constants/theme';

// Certificate of Analysis: one section shell, one test row, one badge.
export const createCoaStyles = (colors: typeof LightColors) => StyleSheet.create({
   // Certificate of Analysis: one section shell, one test row, one badge.
   coaStack: { gap: Spacing.lg },
   coaCenter: { flex: 1, justifyContent: 'center', alignItems: 'center' },
   coaErrorText: { color: colors.text.secondary, textAlign: 'center' },
   coaHeader: { alignItems: 'center', borderBottomWidth: 2, borderBottomColor: colors.primary, paddingBottom: Spacing.md },
   coaFirmName: { ...Typography.h2, ...Semibold, color: colors.primary, textAlign: 'center' },
   coaFirmAddress: { ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.xs, textAlign: 'center' },
   coaBadgeRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm, flexWrap: 'wrap', justifyContent: 'center' },
   coaBadge: { paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.sm, borderWidth: 1 },
   coaBadgePrimary: { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.primary, 0.251) },
   coaBadgeSuccess: { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.success, 0.251) },
   coaBadgeNeutral: { backgroundColor: colors.bg.secondary, borderColor: colors.border },
   coaBadgeText: { ...Typography.caption },
   coaBadgeTextPrimary: { color: colors.primary },
   coaBadgeTextSuccess: { color: colors.success },
   coaBadgeTextNeutral: { color: colors.text.secondary },
   coaDocTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary, marginTop: Spacing.md, textAlign: 'center' },
   coaReportNo: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },

   coaSection: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden' },
   coaSectionHeader: { backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.md },
  coaSectionTitle: { ...Typography.caption, color: colors.text.primary, flexShrink: 1 },
   coaSectionBody: { padding: Spacing.md, gap: Spacing.sm },
   coaSectionBodyRoomy: { padding: Spacing.md, gap: Spacing.sm },
   coaPill: { paddingHorizontal: Spacing.sm, paddingVertical: 1, borderRadius: Radius.sm },
   coaPillPass: { backgroundColor: colors.success },
   coaPillFail: { backgroundColor: colors.danger },
   coaPillText: { ...Typography.caption, color: colors.onPrimary },

   coaMetaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm },
   coaMetaLabel: { ...Typography.body, color: colors.text.secondary, flexShrink: 1 },
   coaMetaValue: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary, textAlign: 'right', flexShrink: 1 },

   coaTestRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.border, gap: Spacing.md },
   coaTestRowLast: { borderBottomWidth: 0 },
  coaTestName: { ...Typography.caption, flex: 1.8, color: colors.text.primary },
   coaTestSpec: { ...Typography.caption, flex: 1.2, color: colors.text.muted },
  coaTestResult: { ...Typography.caption, flex: 1, color: colors.success, textAlign: 'right' },

   coaVerdict: { padding: Spacing.md, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.success, alignItems: 'center', gap: 3 },
   coaVerdictText: { ...Typography.body, ...Typography.bodyStrong, color: colors.success, textAlign: 'center' },
   coaVerdictNote: { ...Typography.caption, color: colors.text.secondary, textAlign: 'center' },

   coaSigLabel: { ...Typography.caption, color: colors.text.secondary, flexShrink: 1 },
   coaSigValue: { ...Typography.caption, color: colors.text.primary, textAlign: 'right', flexShrink: 1 },
   coaSigValueSuccess: { ...Typography.caption, color: colors.success, textAlign: 'right', flexShrink: 1 },
});

