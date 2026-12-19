import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  fieldLabel: { ...Typography.caption, color: colors.text.muted },
  paymentSelectCard: {
    backgroundColor: colors.bg.secondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.sm,
    padding: Spacing.md,
  },
  autoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.sm,
  },
  allocRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.bg.secondary,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    marginBottom: Spacing.sm,
  },
  mutedEyebrow: { ...Typography.eyebrow, color: colors.text.muted },
});
