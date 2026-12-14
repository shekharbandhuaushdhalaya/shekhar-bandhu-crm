import { StyleSheet } from 'react-native';
import { LightColors, Radius, Spacing, Typography, Semibold } from './theme';

/**
 * Surfaces every screen re-declares: the root screen frame, the flex filler, the
 * card title, the empty-state text. useStyles() merges these under the screen's
 * own sheet, so a local definition always wins while it exists.
 */
export const createCommonStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  flexFill: { flex: 1 },
  cardTitle: { ...Typography.body, ...Semibold, color: colors.text.primary },
  sectionTitle: { ...Typography.body, ...Semibold, color: colors.text.primary, marginBottom: Spacing.md },
  emptyText: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', marginTop: Spacing.md },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.xxxl, gap: Spacing.md },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, marginHorizontal: Spacing.xxl, marginTop: Spacing.lg, marginBottom: Spacing.xs, paddingHorizontal: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, gap: Spacing.md, minHeight: 46 },
  aboveOverlay: { zIndex: 1100, position: 'relative' },
  bodySmStrong: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  bodyStrongText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  captionPrimary: { ...Typography.caption, color: colors.primary },
  customSelectItemSubtext: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs },
  emptyOptionBox: { padding: Spacing.md },
  emptyOptionText: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center' },
  eyebrowMuted: { ...Typography.eyebrow, color: colors.text.muted },
  flex2: { flex: 2 },
  flexFill2: { flex: 1 },
  flexFillGutter: { flex: 1, marginHorizontal: Spacing.xxl, marginBottom: Spacing.lg },
  formInputText: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, color: colors.text.primary, paddingVertical: 0 },
  formSectionHeader: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: Spacing.sm, marginTop: Spacing.xl, marginBottom: Spacing.md },
  formSectionTitle: { ...Typography.eyebrow, color: colors.text.muted, letterSpacing: 0.9, textTransform: 'uppercase' },
  gstCalculationPreview: { marginTop: Spacing.lg, padding: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary },
  infoGrid: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.xxl, gap: Spacing.lg },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  ledgerCell: { ...Typography.bodySm, color: colors.text.primary, paddingRight: Spacing.sm },
  modeBtnText: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  noShrink: { flexGrow: 0, flexShrink: 0 },
  previewTitle: { ...Typography.bodySm, ...Semibold, color: colors.text.primary, marginBottom: Spacing.sm },
  primaryCaption: { ...Typography.caption, color: colors.primary },
  primaryEyebrow: { ...Typography.eyebrow, color: colors.primary },
  primaryText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  printBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.primary, borderRadius: Radius.md, paddingVertical: Spacing.md, marginTop: Spacing.xl, marginBottom: Spacing.sm },
  printBtnText: { ...Typography.body, color: colors.onPrimary, ...Semibold },
  profileCompany: { ...Typography.body, color: colors.text.secondary },
  profileName: { ...Typography.h1, ...Semibold, color: colors.text.primary },
  rowCenterTight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  statusBtnText: { ...Typography.caption, color: colors.text.secondary },
  statusSelector: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
});

export type CommonStyles = ReturnType<typeof createCommonStyles>;
