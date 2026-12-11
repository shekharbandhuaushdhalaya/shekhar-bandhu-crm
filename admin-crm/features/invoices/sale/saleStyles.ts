import { StyleSheet } from 'react-native';
import { Spacing, Radius, Shadows, LightColors, Typography } from '../../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%' },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, marginHorizontal: Spacing.lg, marginTop: Spacing.md, marginBottom: Spacing.xs, paddingHorizontal: Spacing.compact, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, gap: Spacing.snug, minHeight: 46 },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.bodySm, flex: 1, minHeight: 44, color: colors.text.primary },
  addBtn: { width: 44, height: 44, borderRadius: Radius.sm, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },

  filterDropdownButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.compact, gap: Spacing.tight },
  filterDropdownButtonText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  filterDropdownPanel: { position: 'absolute', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, width: 200, zIndex: 9999, ...Shadows.floating },
  filterDropdownItem: { paddingVertical: Spacing.snug, paddingHorizontal: Spacing.compact, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterDropdownItemActive: { backgroundColor: colors.primary + '08' },
  filterDropdownItemText: { ...Typography.bodySm, color: colors.text.primary },

  emptyText: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', marginTop: Spacing.xl },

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

  statusBadge: { paddingHorizontal: Spacing.snug, paddingVertical: Spacing.xs, borderRadius: Radius.md, borderWidth: 1, alignSelf: 'flex-start' },
  statusText: { ...Typography.eyebrow },

  profileHeader: { alignItems: 'center', marginBottom: Spacing.comfortable, marginTop: Spacing.snug },
  profileAvatar: { width: 72, height: 72, borderRadius: Radius.xl, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.snug },
  profileName: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  profileCustomer: { ...Typography.body, color: colors.text.secondary },
  infoGrid: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, gap: Spacing.md },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.compact },
  infoIcon: { width: 36, height: 36, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  infoLabel: { ...Typography.caption, color: colors.text.muted, fontWeight: '600' },
  infoValue: { ...Typography.body, color: colors.text.primary, fontWeight: '500' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.danger, borderRadius: Radius.md, paddingVertical: Spacing.compact, marginTop: Spacing.loose, marginBottom: Spacing.md },
  deleteBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },

  formGroup: { marginBottom: Spacing.md },
  formLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: Spacing.tight },
  formInput: { flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.airy },
  formInputText: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },
  statusSelector: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
  statusBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.airy, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  statusBtnText: { ...Typography.caption, color: colors.text.secondary },

  modeBadge: { paddingHorizontal: Spacing.tight, paddingVertical: Spacing.xxs, borderRadius: Radius.sm, borderWidth: 1, alignSelf: 'flex-start' },
  modeText: { ...Typography.eyebrow },
  modeSelector: { flexDirection: 'row', gap: Spacing.snug, marginTop: Spacing.xs, marginBottom: Spacing.md },
  modeBtn: { flex: 1, minHeight: 44, paddingVertical: Spacing.compact, alignItems: 'center', borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  modeBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },



  gstCalculationPreview: { marginTop: Spacing.md, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary },
  previewTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.xs },
  previewLabel: { ...Typography.bodySm, color: colors.text.secondary },
  previewValue: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  previewDivider: { height: 1, backgroundColor: colors.border, marginVertical: Spacing.tight },

  // Missing from earlier migration
  customSearchSelectContainer: { position: 'relative', width: '100%' },
  customSelectPanel: { position: 'absolute', top: 50, left: 0, right: 0, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, zIndex: 2000, ...Shadows.floating },
  customSelectItem: { padding: Spacing.compact, borderBottomWidth: 1, borderBottomColor: colors.border },
  customSelectItemText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  customSelectItemSubtext: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xxs },
  itemCardForm: { backgroundColor: colors.bg.secondary, padding: Spacing.compact, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.compact },
  itemSublabel: { ...Typography.eyebrow, color: colors.text.secondary, marginBottom: Spacing.xs },
  grandTotalContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.secondary, padding: Spacing.airy, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginVertical: Spacing.compact },
  grandTotalLabel: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  grandTotalValue: { ...Typography.h3, fontWeight: '600', color: colors.success },
  itemRowDetail: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.snug, alignItems: 'center' },
  itemSubTextDetail: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs },

  sectionTitle: { ...Typography.body, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm },
  itemsCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.lg },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.compact },
  itemRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  itemNameText: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' },
  itemQtyText: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },
  printBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.primary, borderRadius: Radius.md, paddingVertical: Spacing.compact, marginTop: Spacing.loose, marginBottom: Spacing.sm },
  printBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },
  actionBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.sm, paddingVertical: 5, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.primary + '40', backgroundColor: colors.primary + '10' },
  actionBtnText: { ...Typography.caption },
  itemInput: { ...Typography.bodySm, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.compact, minHeight: 44, color: colors.text.primary },
  itemRemoveBtn: { width: 44, height: 44, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.danger + '30', backgroundColor: colors.danger + '08', alignItems: 'center', justifyContent: 'center' }
});
