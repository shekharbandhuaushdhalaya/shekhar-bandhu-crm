import { Spacing, Radius, LightColors, Typography, Shadows } from '../../constants/theme';
import { StyleSheet } from 'react-native';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%' },
  headerBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.sm },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, paddingHorizontal: Spacing.airy, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, gap: Spacing.snug },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },
  
  filterDropdownButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.compact, minHeight: 44, gap: Spacing.tight },
  filterDropdownButtonText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  filterDropdownPanel: { position: 'absolute', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, width: 160, zIndex: 9999, ...Shadows.floating },
  filterDropdownItem: { paddingVertical: Spacing.snug, paddingHorizontal: Spacing.compact, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterDropdownItemActive: { backgroundColor: colors.primary + '08' },
  filterDropdownItemText: { ...Typography.bodySm, color: colors.text.primary },

  tableCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  tableHeader: { flexDirection: 'row', alignItems: 'stretch', backgroundColor: colors.bg.secondary, borderBottomWidth: 1, borderBottomColor: colors.border },
  th: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.compact, justifyContent: 'center' },
  tableRow: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: 1, borderBottomColor: colors.border },
  td: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.compact, justifyContent: 'center' },
  badge: { alignSelf: 'flex-start', paddingHorizontal: Spacing.tight, paddingVertical: Spacing.xxs, borderRadius: Radius.xs },
  badgeText: { ...Typography.eyebrow },
  statCard: { flex: 1, minWidth: 130, backgroundColor: colors.bg.card, borderRadius: Radius.lg, paddingVertical: Spacing.compact, paddingHorizontal: Spacing.airy, borderWidth: 1, borderColor: colors.border },
  statLabel: { ...Typography.eyebrow },
  statValue: { ...Typography.h3, fontWeight: '600', marginTop: Spacing.xxs },
  actionPillBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, minHeight: 44, borderRadius: Radius.md, borderWidth: 1, backgroundColor: colors.primary + '15', borderColor: colors.primary + '40' },
  actionPillText: { ...Typography.caption },
  iconBtn: { padding: Spacing.tight },
  emptyContainer: { padding: Spacing.xl, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...Typography.body, marginTop: Spacing.snug, color: colors.text.muted },

  modalBody: { padding: Spacing.lg },
  row: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.md },
  label: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: Spacing.tight },
  input: { ...Typography.body, height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.compact, backgroundColor: colors.bg.primary, color: colors.text.primary },
  
  toggleGroup: { flexDirection: 'row', height: 44, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  toggleBtn: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg.primary },
  toggleText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  
  dropdownWrap: { position: 'relative' },
  dropdownList: { position: 'absolute', top: '100%', left: 0, right: 0, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, marginTop: Spacing.xs, maxHeight: 220, zIndex: 9999, ...Shadows.modal, overflow: 'hidden' },
  dropdownItem: { padding: Spacing.snug, borderBottomWidth: 1, borderBottomColor: colors.border },
  dropdownItemText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  dropdownItemSub: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs },

  fieldShell: { position: 'relative' },
  fill: { flex: 1, zIndex: 1000 },
  alignEnd: { alignItems: 'flex-end' },
  fill2: { flex: 1 },
});

