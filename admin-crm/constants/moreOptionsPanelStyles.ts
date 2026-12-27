import { StyleSheet } from 'react-native';
import { Spacing, Radius, Typography, ControlHeight, LightColors } from './theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  panel: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, overflow: 'hidden' },
  header: {
    minHeight: Math.max(ControlHeight.input, 44),
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    backgroundColor: colors.bg.secondary,
  },
  label: { ...Typography.body, ...Typography.bodyStrong, flex: 1 },
  summary: { ...Typography.caption, color: colors.text.secondary },
  summaryFilled: { color: colors.primary },
  body: { gap: Spacing.md, padding: Spacing.lg, borderTopWidth: 1, borderTopColor: colors.border },
});
