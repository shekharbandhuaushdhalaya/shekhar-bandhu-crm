import { StyleSheet } from 'react-native';
import { Spacing, Radius, Shadows, LightColors, Typography, withAlpha, Regular, Semibold } from '../../../constants/theme';

export const BUILTIN_ROLES = ['admin', 'manager', 'agent'];

export function formatTimeAgo(dateStr: string) {
  try {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    if (isNaN(diffMs)) return 'unknown';
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHr = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHr / 24);
    if (diffSec < 60) return 'just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHr < 24) return `${diffHr}h ago`;
    return `${diffDay}d ago`;
  } catch {
    return 'unknown';
  }
}

export function getRoleColor(role: string, colors: typeof LightColors): string {
  if (role === 'admin') return colors.danger;
  if (role === 'manager') return colors.warning;
  if (role === 'agent') return colors.success;
  return colors.info;
}



export const createRbacStyles = (colors: typeof LightColors) =>
  StyleSheet.create({
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg.primary },
    loadingText: { ...Typography.body, marginTop: Spacing.md, color: colors.text.secondary, ...Semibold },
    scrollContent: { padding: Spacing.lg },
    card: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg },
    cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: Spacing.md },
    cardTitleText: { ...Typography.h3, ...Semibold, color: colors.text.primary },
    userRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.lg, position: 'relative', gap: Spacing.md },
    userInfoCol: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minWidth: 260, flex: 1 },
    avatar: { width: 42, height: 42, borderRadius: Radius.pill, borderWidth: 2, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.02)' },
    avatarText: { ...Typography.h3, ...Semibold },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: 3 },
    userName: { ...Typography.body, ...Semibold, color: colors.text.primary },
    roleBadge: { borderWidth: 1, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 1.5 },
    roleBadgeText: { ...Typography.eyebrow },
    userEmail: { ...Typography.bodySm, color: colors.text.secondary },
    actionsCol: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.xl },
    roleGroup: { flexDirection: 'row', borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden', flexWrap: 'wrap' },
    roleOptionBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRightWidth: 1, borderRightColor: colors.border, backgroundColor: 'rgba(0,0,0,0.01)' },
    roleOptionText: { ...Typography.eyebrow, color: colors.text.muted },
    cashToggleGroup: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    cashToggleLabel: { ...Typography.caption, color: colors.text.secondary },
    deleteBtn: { padding: Spacing.sm, borderRadius: Radius.sm, borderWidth: 1, borderColor: withAlpha(colors.danger, 0.125), backgroundColor: withAlpha(colors.danger, 0.031) },
    rowOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255,255,255,0.6)', justifyContent: 'center', alignItems: 'center', borderRadius: Radius.md },
    emptyText: { ...Typography.bodySm, color: colors.text.muted, ...Semibold },
    helpText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: -12, marginBottom: Spacing.lg },

    // --- Permission Styles ---
    roleSelectorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
    roleSelectorBtn: { 
      flexDirection: 'column', alignItems: 'flex-start', paddingVertical: Spacing.lg, paddingHorizontal: Spacing.lg, 
      borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card, 
      minWidth: 140, ...Shadows.card, },
    roleSelectorText: { ...Typography.bodySm, ...Semibold, marginBottom: Spacing.xs },
    roleSelectorCount: { ...Typography.caption },
    
    // --- Table Permission Styles ---
    tableContainer: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
    tableHeaderRow: { flexDirection: 'row', backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
    thText: { ...Typography.caption, color: colors.text.secondary },
    tableRow: { flexDirection: 'row', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.primary },
    tdResourceLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.primary, textTransform: 'capitalize', marginBottom: Spacing.xs },
 tdCount: { ...Typography.eyebrow, color: colors.text.muted },
    tdCheckboxBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minWidth: 70, paddingVertical: Spacing.xs },
    tdActionText: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary, textTransform: 'capitalize' },
    

    // --- Modal Styles ---
    modalForm: { padding: Spacing.xxl },
    inputLabel: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.sm },
    input: { ...Typography.bodySm, backgroundColor: colors.bg.primary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, color: colors.text.primary, marginBottom: Spacing.lg },
    modalRoleGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginBottom: Spacing.xl },
    modalRoleBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, borderWidth: 1.5, borderColor: colors.border, borderRadius: Radius.md, paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg },
    modalRoleText: { ...Typography.eyebrow, color: colors.text.secondary },
    radioDot: { width: 8, height: 8, borderRadius: Radius.sm, backgroundColor: 'rgba(0,0,0,0.1)' },
    modalCashAccessRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md },
    modalCashLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.primary, marginBottom: Spacing.xs },
    modalCashDesc: { ...Typography.caption, color: colors.text.muted },
    errorAlert: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: withAlpha(colors.danger, 0.063), borderWidth: 1, borderColor: withAlpha(colors.danger, 0.188), borderRadius: Radius.md, marginHorizontal: Spacing.xxl, marginTop: Spacing.lg, padding: Spacing.md },
    errorAlertText: { ...Typography.bodySm, color: colors.danger, ...Semibold, flex: 1 },
  marginTopTight: { marginTop: Spacing.sm },
  rowCenterGapTightMarginBottomXxs: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.xs },
  eyebrowMuted: { ...Typography.eyebrow, color: colors.text.muted },
  rowGapSm: { flexDirection: 'row', gap: Spacing.sm },
  permHint: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.md },
  rowCenterGapXs: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  paddingXxs: { padding: Spacing.xs },
  permSearchBar: {
              flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: colors.bg.card, 
              borderRadius: Radius.pill, borderWidth: 1, borderColor: colors.border, 
              paddingHorizontal: Spacing.lg, paddingVertical: Spacing.xs, marginTop: Spacing.xl, marginBottom: Spacing.lg,
              ...Shadows.card, },
  permSearchInput: { ...Typography.body, flex: 1, color: colors.text.primary, paddingVertical: Spacing.md },
  centerPaddingXl: { alignItems: 'center', padding: Spacing.xxxl },
  flex12CenterPaddingRightSnug: { flex: 1.2, justifyContent: 'center', paddingRight: Spacing.md },
  flex25RowFlexWrapWrapGapCompactCenter: { flex: 2.5, flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, alignItems: 'center' },
  paddingXs: { padding: Spacing.xs },
  width60CenterCenter: { width: 60, alignItems: 'center', justifyContent: 'center' },
  permActions: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xl, marginBottom: Spacing.xxxl },
  savePermButton: { flex: 1 },
  fillPaddingRightSnug: { flex: 1, paddingRight: Spacing.md },

  onlineDot: { width: 6, height: 6, borderRadius: Radius.sm, backgroundColor: colors.text.muted },
  onlineDotOn: { backgroundColor: colors.success },
  onlineLabel: { ...Typography.caption, color: colors.text.muted, ...Regular },
  onlineLabelOn: { color: colors.success, ...Semibold },
  permRow: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.sm, paddingRight: Spacing.xs },
  permRowEnabled: { backgroundColor: withAlpha(colors.primary, 0.063) },
});
