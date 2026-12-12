import { StyleSheet } from 'react-native';
import { Spacing, Radius, Typography, LightColors, withAlpha } from '../constants/theme';

// Both public verification pages render the same document for a person holding a
// phone next to a medicine box, so they share one sheet: a single column, one
// card, and section blocks separated by spacing rather than rules.
export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg.primary },
  pageContent: { flexGrow: 1, padding: Spacing.lg, alignItems: 'center' },
  document: {
    width: '100%',
    maxWidth: 760,
    gap: Spacing.lg,
    padding: Spacing.xxl,
    backgroundColor: colors.bg.card,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  header: { gap: Spacing.xs },
  brand: { ...Typography.eyebrow, color: colors.primary, letterSpacing: 1 },
  title: { ...Typography.h1, color: colors.text.primary },
  subtitle: { ...Typography.caption, color: colors.text.secondary },
  statusBanner: { gap: Spacing.sm, padding: Spacing.lg, borderRadius: Radius.lg, borderWidth: 1 },
  statusLabel: { ...Typography.h3 },
  statusMessage: { ...Typography.bodySm, color: colors.text.primary },
  statusNote: { ...Typography.caption, color: colors.warning },
  alert: {
    padding: Spacing.lg,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: withAlpha(colors.danger, 0.063),
  },
  alertText: { ...Typography.bodySm, color: colors.danger, fontWeight: '600' },
  section: {
    gap: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: colors.bg.secondary,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sectionTitle: { ...Typography.body, color: colors.text.primary, fontWeight: '600' },
  field: { gap: Spacing.xs },
  fieldLabel: { ...Typography.caption, color: colors.text.secondary },
  fieldValue: { ...Typography.bodySm, color: colors.text.primary },
  fieldValueStrong: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  medicineName: { ...Typography.h2, color: colors.text.primary },
  medicineMeta: { ...Typography.caption, color: colors.text.secondary },
  paragraph: { ...Typography.bodySm, color: colors.text.primary },
  paragraphMuted: { ...Typography.bodySm, color: colors.text.secondary },
  footnote: { ...Typography.caption, color: colors.text.muted },
  loading: { paddingVertical: Spacing.xxxl, alignItems: 'center' },
});
