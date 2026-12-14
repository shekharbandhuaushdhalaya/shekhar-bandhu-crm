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
});

export type CommonStyles = ReturnType<typeof createCommonStyles>;
