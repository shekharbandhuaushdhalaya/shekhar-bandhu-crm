import { StyleSheet } from 'react-native';
import { Layout, LightColors, Radius, Shadows, Spacing, Typography, withAlpha, Semibold } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center' },

  filterDropdownButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, height: 36, gap: Spacing.sm },
  filterDropdownButtonText: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  filterDropdownPanel: { position: 'absolute', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, width: 220, zIndex: 9999, ...Shadows.floating },
  filterDropdownItem: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterDropdownItemActive: { backgroundColor: withAlpha(colors.primary, 0.031) },
  filterDropdownItemText: { ...Typography.bodySm, color: colors.text.primary },
  primaryText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  secondaryText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 },
  actionIconButton: { width: 30, height: 30, borderRadius: Radius.lg, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' },


  // Modal Styles
  profileHeader: { alignItems: 'center', marginBottom: Spacing.xl },
  profileAvatar: { width: 72, height: 72, borderRadius: Radius.pill, borderWidth: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.04)', marginBottom: Spacing.md },
  profileAvatarText: { ...Typography.display, ...Semibold, color: colors.text.primary },
  profileName: { ...Typography.h1, ...Semibold, color: colors.text.primary },
  profileCompany: { ...Typography.body, color: colors.text.secondary },
  infoGrid: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.xxl, gap: Spacing.lg },
  sectionTitle: { ...Typography.h3, ...Semibold, color: colors.text.primary, marginBottom: Spacing.md },
  timelineItem: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.lg, paddingLeft: Spacing.xs },
  timelineDot: { width: 28, height: 28, borderRadius: Radius.lg, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.xs },
  timelineType: { ...Typography.bodySm, ...Semibold, color: colors.primary, marginBottom: Spacing.xs },
  timelineNote: { ...Typography.bodySm, color: colors.text.secondary },
  timelineTime: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },

  // Log interaction
  logSheet: { backgroundColor: colors.bg.secondary, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: Spacing.xxl, paddingBottom: Spacing.xxl },
  logTitle: { ...Typography.h2, ...Semibold, color: colors.text.primary, marginBottom: Spacing.lg },
  logTypes: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  logTypeBtn: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.xl, borderWidth: 1, borderColor: colors.border },
  logTypeBtnText: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  logInput: { ...Typography.body, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, color: colors.text.primary, minHeight: 80, textAlignVertical: 'top' },
  logActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.md, marginTop: Spacing.lg },

  // Add Contact Form
  formGroup: { marginBottom: Spacing.lg },
  groupLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary, marginBottom: Spacing.sm },
  stageSelector: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
  stageSelectorBtn: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border },
  stageSelectorText: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end' },
  flexFill: { flex: 1 },
  noShrink: { flexGrow: 0, flexShrink: 0 },
  alertRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.md, marginBottom: Spacing.md, borderRadius: Radius.md, backgroundColor: colors.dangerLight },
  colorDangerFill: { color: colors.danger, flex: 1 },
  aboveOverlay: { zIndex: 1100, position: 'relative' },
  maxHeight250: { maxHeight: 250 },
  bodySmPrimary: { ...Typography.bodySm, color: colors.text.primary },

  dropdownAnchor: { position: 'relative', zIndex: 1 },
  dropdownAnchorRaised: { position: 'relative', zIndex: 1000 },
});
