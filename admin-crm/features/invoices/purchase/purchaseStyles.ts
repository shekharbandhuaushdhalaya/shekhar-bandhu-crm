import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, Shadows } from '../../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%' },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, marginHorizontal: Spacing.lg, marginTop: Spacing.md, marginBottom: Spacing.xs, paddingHorizontal: Spacing.compact, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, gap: Spacing.snug, minHeight: 46 },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.bodySm, flex: 1, minHeight: 44, color: colors.text.primary },
  addBtn: { width: 44, height: 44, borderRadius: Radius.sm, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },

  table: { flex: 1, width: '100%', minWidth: 950, backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, marginVertical: Spacing.md, overflow: 'hidden' },
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  tableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.compact, justifyContent: 'center' },
  tableBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'center' },
  tableCell: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.compact, justifyContent: 'center' },
  primaryText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  secondaryText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 },
  outstandingText: { ...Typography.bodySm, fontWeight: '600' },
  actionIconButton: { width: 44, height: 44, borderRadius: Radius.xl, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  emptyTableContainer: { padding: Spacing.xl, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm },

  statusBadge: { paddingHorizontal: Spacing.snug, paddingVertical: Spacing.xs, borderRadius: Radius.md, borderWidth: 1, alignSelf: 'flex-start' },
  statusText: { ...Typography.eyebrow },

  profileHeader: { alignItems: 'center', marginBottom: Spacing.comfortable, marginTop: Spacing.snug },
  profileAvatar: { width: 72, height: 72, borderRadius: Radius.xl, backgroundColor: colors.purple + '15', alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.snug },
  profileName: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  profileSupplier: { ...Typography.body, color: colors.text.secondary },
  infoGrid: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, gap: Spacing.md },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.compact },
  infoIcon: { width: 36, height: 36, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  infoLabel: { ...Typography.caption, color: colors.text.muted, fontWeight: '600' },
  infoValue: { ...Typography.body, color: colors.text.primary, fontWeight: '500' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.danger, borderRadius: Radius.md, paddingVertical: Spacing.compact, marginTop: Spacing.loose, marginBottom: Spacing.md },
  deleteBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },

  formGroup: { marginBottom: Spacing.md },
  formLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: Spacing.tight },
  formInput: { flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.airy, minHeight: 44 },
  formInputText: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.bodySm, flex: 1, minHeight: 44, color: colors.text.primary },
  statusSelector: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
  statusBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.airy, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  statusBtnText: { ...Typography.caption, color: colors.text.secondary },

  modeBadge: { paddingHorizontal: Spacing.tight, paddingVertical: Spacing.xxs, borderRadius: Radius.sm, borderWidth: 1, alignSelf: 'flex-start' },
  modeText: { ...Typography.eyebrow },
  modeSelector: { flexDirection: 'row', gap: Spacing.snug, marginTop: 0, marginBottom: 0 },
  modeBtn: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  modeBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },

  filterTabContainer: { flexDirection: 'row', paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, gap: Spacing.sm },
  filterTab: { flex: 1, minHeight: 44, justifyContent: 'center', paddingVertical: Spacing.sm, alignItems: 'center', borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  filterTabText: { ...Typography.bodySm, fontWeight: '500' },

  gstCalculationPreview: { marginTop: Spacing.md, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary },
  previewTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.xs },
  previewLabel: { ...Typography.bodySm, color: colors.text.secondary },
  previewValue: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  previewDivider: { height: 1, backgroundColor: colors.border, marginVertical: Spacing.tight },

  // Dropdown search panel selector additions
  customSearchSelectContainer: { position: 'relative', width: '100%' },
  customSelectPanel: { position: 'absolute', top: 50, left: 0, right: 0, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, zIndex: 2000, ...Shadows.floating },
  customSelectItem: { padding: Spacing.compact, borderBottomWidth: 1, borderBottomColor: colors.border },
  customSelectItemText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  customSelectItemSubtext: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xxs },

  // New Tabular Items & Detail table styles
  addItemBtnText: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },
  
  tableHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.xs, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, marginBottom: Spacing.sm },
  tableHeaderLabel: { ...Typography.caption, color: colors.text.muted },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.tight, borderBottomWidth: 1, borderBottomColor: colors.border + '50', paddingHorizontal: Spacing.xs },
  tableInput: { ...Typography.bodySm, minHeight: 44, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.sm, color: colors.text.primary },
  tableInputLocked: { height: 36, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  tableInputLockedText: { ...Typography.bodySm, color: colors.text.muted, fontWeight: '600' },
  tableInputBtn: { minHeight: 44, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  tableInputBtnText: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  tableRowSubtotal: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  
  rowDropdown: { position: 'absolute', top: 40, left: 0, right: 0, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, zIndex: 3000, ...Shadows.floating },
  rowDropdownItem: { padding: Spacing.snug, borderBottomWidth: 1, borderBottomColor: colors.border },
  rowDropdownItemText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  rowDropdownItemSubtext: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 },

  rowGstDropdown: { position: 'absolute', top: 40, left: 0, right: 0, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, zIndex: 3000, ...Shadows.floating },
  rowGstDropdownItem: { padding: Spacing.sm, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.border },
  rowGstDropdownItemText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },

  detailTable: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  detailTableHeader: { flexDirection: 'row', backgroundColor: colors.bg.secondary, borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.snug, paddingHorizontal: Spacing.compact },
  detailTableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  detailTableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border + '50', paddingVertical: Spacing.snug, paddingHorizontal: Spacing.compact, alignItems: 'center' },
  detailTableCell: { ...Typography.bodySm, color: colors.text.primary },
  printBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.primary, borderRadius: Radius.md, paddingVertical: Spacing.compact, marginTop: Spacing.loose, marginBottom: Spacing.sm },
  printBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' }
});
