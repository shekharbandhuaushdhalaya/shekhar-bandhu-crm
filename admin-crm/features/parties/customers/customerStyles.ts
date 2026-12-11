import { StyleSheet } from 'react-native';
import { Spacing, Radius, Shadows, LightColors, Typography, Layout } from '../../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center' },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, margin: Spacing.lg, paddingHorizontal: 14, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, gap: 10 },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },
  addBtn: { width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', marginTop: 10 },

  table: { flex: 1, backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, alignSelf: 'flex-start', marginVertical: Spacing.md, overflow: 'hidden' },
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  tableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: 12, paddingVertical: 12, justifyContent: 'center' },
  tableBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'center' },
  tableCell: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: 12, paddingVertical: 12, justifyContent: 'center' },

  // Avatar styles
  avatarCircle: { width: 30, height: 30, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  avatarCircleText: { ...Typography.bodySm, fontWeight: '600' },

  // GSTIN Pill Badge
  gstinBadge: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: colors.primary + '0a', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.primary + '20', alignSelf: 'flex-start' },
  gstinText: { ...Typography.caption, color: colors.primary, fontWeight: '600' },

  // Balance Pill Badge
  balanceBadge: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.xs, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.md },
  balanceBadgeLabel: { ...Typography.eyebrow },

  // Text styles
  primaryText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  secondaryText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 },
  monoText: { ...Typography.bodySm, color: colors.text.secondary },
  naText: { ...Typography.bodySm, color: colors.text.muted, fontStyle: 'italic' },
  balanceText: { ...Typography.body, fontWeight: '600' },

  // Action button
  viewBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.sm, borderWidth: 0, backgroundColor: 'transparent' },
  viewBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.primary },

  emptyTableContainer: { padding: Spacing.xl, alignItems: 'center', justifyContent: 'center' },

  // Modals
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  modalTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  profileHeader: { alignItems: 'center', marginBottom: 20, marginTop: 10 },
  profileAvatar: { width: 72, height: 72, borderRadius: Radius.pill, backgroundColor: colors.purple + '15', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  profileAvatarText: { ...Typography.display, fontWeight: '600', color: colors.purple },
  profileName: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  profileCompany: { ...Typography.body, color: colors.text.secondary },
  infoGrid: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, gap: 14 },
  infoSectionHeader: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 6, marginTop: 10, marginBottom: Spacing.xs },
  infoSectionTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.muted },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  infoIcon: { width: 22, textAlign: 'center' },
  infoLabel: { ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' },
  infoValue: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },

  editBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.primary, borderRadius: Radius.md, paddingVertical: 12, flex: 1 },
  editBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.danger, borderRadius: Radius.md, paddingVertical: 12, width: 120 },
  deleteBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },

  formSectionHeader: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 6, marginTop: 20, marginBottom: 12 },
  formSectionTitle: { ...Typography.eyebrow, color: colors.text.muted, letterSpacing: 0.9, textTransform: 'uppercase' },
  formGroup: { marginBottom: Spacing.md },
  formLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: 6 },
  formInput: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 },
  formInputText: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },

  // Cash selector additions
  typeSelectorBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  typeSelectorText: { ...Typography.bodySm, fontWeight: '600' },

  // Tab filter styles
  tabContainer: { flexDirection: 'row', gap: 10, marginHorizontal: Spacing.lg, marginBottom: Spacing.sm },
  tabBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  tabText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },

  // Dropdown filter styles
  filterDropdownButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: 12, height: 36, gap: 6 },
  filterDropdownButtonText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  filterDropdownPanel: { position: 'absolute', top: 52, right: 50, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, width: 250, zIndex: 9999, ...Shadows.floating },
  filterDropdownItem: { paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterDropdownItemActive: { backgroundColor: colors.primary + '08' },
  filterDropdownItemText: { ...Typography.bodySm, color: colors.text.primary },

  // Ledger modal
  ledgerHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingTop: 20, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  ledgerTitle: { ...Typography.h2, fontWeight: '600', color: colors.text.primary },
  ledgerTable: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.lg },
  ledgerHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 10, marginTop: 12 },
  ledgerHeaderCell: { ...Typography.caption, color: colors.text.muted, paddingRight: Spacing.sm },
  ledgerRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border + '80', paddingVertical: 10, alignItems: 'center' },
  ledgerCell: { ...Typography.bodySm, color: colors.text.primary, paddingRight: Spacing.sm },

  customSelectPanel: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    zIndex: 9999,
    ...Shadows.floating
  },
  customSelectItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  customSelectItemText: { ...Typography.body, color: colors.text.primary },
});
