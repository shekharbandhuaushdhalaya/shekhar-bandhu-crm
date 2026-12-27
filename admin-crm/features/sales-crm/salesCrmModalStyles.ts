import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, withAlpha } from '../../constants/theme';

/** The shared field, chip and item-row vocabulary of the sales CRM dialogs. */
export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  modalError: { borderWidth: 1, borderColor: withAlpha(colors.danger, 0.251), ...Typography.body, margin: Spacing.md, padding: Spacing.md, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, color: colors.danger, ...Typography.bodyStrong },
  modalForm: { padding: Spacing.lg, maxHeight: 420 },
  inputLabel: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary, marginBottom: Spacing.sm },
  formRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  filterChip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary },
  filterChipText: { ...Typography.caption, color: colors.text.secondary },
  input: { ...Typography.body, backgroundColor: colors.bg.secondary, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, color: colors.text.primary, marginBottom: Spacing.md },
  itemRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  primaryText: { ...Typography.body, color: colors.text.primary },
  mutedEyebrow: { ...Typography.caption, color: colors.text.muted },
});
