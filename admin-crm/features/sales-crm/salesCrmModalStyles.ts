import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, Semibold, withAlpha } from '../../constants/theme';

/** The shared field, chip and item-row vocabulary of the sales CRM dialogs. */
export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  modalError: { borderWidth: 1, borderColor: withAlpha(colors.danger, 0.251), ...Typography.bodySm, margin: Spacing.md, padding: Spacing.md, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, color: colors.danger, ...Semibold },
  modalForm: { padding: Spacing.lg, maxHeight: 420 },
  inputLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary, marginBottom: Spacing.sm },
  formRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  filterChip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary },
  filterChipText: { ...Typography.caption, color: colors.text.secondary },
  textareaTall: { height: 80, textAlignVertical: 'top' },
  textareaShort: { height: 60, textAlignVertical: 'top' },
  input: { ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, color: colors.text.primary, marginBottom: Spacing.md },
  itemField: { marginBottom: Spacing.sm },
  itemRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  fillWide: { flex: 2 },
  productDropdown: { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, marginTop: Spacing.xs },
  productOption: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  primaryText: { ...Typography.bodySm, color: colors.text.primary },
  mutedEyebrow: { ...Typography.eyebrow, color: colors.text.muted },
  addProductButton: { marginTop: Spacing.xs },
  periodNote: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
});
