import { StyleSheet } from 'react-native';
import { Spacing, Radius, Shadows, Typography } from '../../constants/theme';
import { LightColors } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%', maxWidth: 1200, alignSelf: 'center' },
  searchBar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, margin: Spacing.lg, paddingHorizontal: Spacing.airy, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, gap: Spacing.snug },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },
  addBtn: { width: 44, height: 44, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', marginTop: Spacing.xl },

  table: { width: '100%', backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, marginVertical: Spacing.md, overflow: 'hidden' },
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, alignItems: 'center' },
  tableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.compact, justifyContent: 'center' },
  tableBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'center' },
  tableCell: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.compact, justifyContent: 'center' },
  primaryText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  secondaryText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 },
  outstandingText: { ...Typography.bodySm, fontWeight: '600' },
  actionIconButton: { width: 44, height: 44, borderRadius: 20, backgroundColor: colors.primary + '15', alignItems: 'center', justifyContent: 'center' },
  viewBtn: { minHeight: 44, paddingHorizontal: Spacing.airy, paddingVertical: Spacing.tight, borderRadius: Radius.sm, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  viewBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.onPrimary },
  emptyTableContainer: { padding: Spacing.xl, alignItems: 'center', justifyContent: 'center' },

  statusBadge: { paddingHorizontal: Spacing.snug, paddingVertical: Spacing.xs, borderRadius: 10, borderWidth: 1, alignSelf: 'flex-start' },
  statusText: { ...Typography.eyebrow },

  modalContainer: { flex: 1, backgroundColor: colors.bg.primary, width: '100%', maxWidth: 650, alignSelf: 'center', borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.airy, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  modalTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  profileHeader: { alignItems: 'center', marginBottom: Spacing.comfortable, marginTop: Spacing.snug },
  profileAvatar: { width: 72, height: 72, borderRadius: 20, backgroundColor: colors.primary + '15', alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.snug },
  profileName: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  profileSku: { ...Typography.body, color: colors.text.secondary },
  infoGrid: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, gap: Spacing.md },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.compact },
  infoIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  infoLabel: { ...Typography.caption, color: colors.text.muted, fontWeight: '600' },
  infoValue: { ...Typography.body, color: colors.text.primary, fontWeight: '500' },

  formSectionHeader: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: Spacing.tight, marginTop: Spacing.comfortable, marginBottom: Spacing.compact },
  formSectionTitle: { ...Typography.eyebrow, color: colors.text.muted, letterSpacing: 0.9, textTransform: 'uppercase' },
  typeSelector: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.xs },
  typeBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.airy, paddingVertical: Spacing.sm, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  typeBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  addTypeSaveBtn: { paddingHorizontal: Spacing.airy, height: 46, justifyContent: 'center', alignItems: 'center' },
  dropdownPanel: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginTop: Spacing.xs, overflow: 'hidden' },
  dropdownItem: { minHeight: 44, justifyContent: 'center', paddingVertical: Spacing.compact, paddingHorizontal: Spacing.airy, borderBottomWidth: 1, borderBottomColor: colors.border },
  dropdownItemText: { ...Typography.bodySm, color: colors.text.primary },

  editBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.primary, borderRadius: Radius.md, paddingVertical: Spacing.compact, flex: 1 },
  editBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },
  deleteBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.danger, borderRadius: Radius.md, paddingVertical: Spacing.compact, width: 120 },
  deleteBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },

  formGroup: { marginBottom: Spacing.md },
  formLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: Spacing.tight },
  formInput: { flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.airy, height: 48 },
  formInputText: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },

  inputWithAddon: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, height: 48, overflow: 'hidden' },
  inputAddon: { backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.airy, height: '100%', justifyContent: 'center', borderRightWidth: 1, borderRightColor: colors.border },
  inputAddonText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },

  filterDropdownButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.compact, gap: Spacing.tight },
  filterDropdownButtonText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  filterDropdownPanel: { position: 'absolute', top: 52, right: 50, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, width: 220, zIndex: 9999, ...Shadows.floating },
  filterDropdownItem: { paddingVertical: Spacing.snug, paddingHorizontal: Spacing.compact, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterDropdownItemText: { ...Typography.bodySm, color: colors.text.primary },
});
