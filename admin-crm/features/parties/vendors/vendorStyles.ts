import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, Shadows, Layout, withAlpha } from '../../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center' },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, margin: Spacing.xxl, paddingHorizontal: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, gap: Spacing.md },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },
  addBtn: { width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', marginTop: Spacing.md },

  table: { flex: 1, backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, alignSelf: 'flex-start', marginVertical: Spacing.lg, overflow: 'hidden' },
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  tableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, justifyContent: 'center' },
  tableBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'center' },
  tableCell: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, justifyContent: 'center' },

  // Text styles
  primaryText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  secondaryText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 },
  monoText: { ...Typography.bodySm, color: colors.text.secondary },
  naText: { ...Typography.bodySm, color: colors.text.muted, fontStyle: 'italic' },
  balanceText: { ...Typography.body, fontWeight: '600' },

  // Action button (text + icon)
  viewBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm, borderWidth: 0, backgroundColor: 'transparent' },
  viewBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.primary },

  emptyTableContainer: { padding: Spacing.xxxl, alignItems: 'center', justifyContent: 'center' },

  // Modals
  profileHeader: { alignItems: 'center', marginBottom: Spacing.xl, marginTop: Spacing.md },
  profileAvatar: { width: 72, height: 72, borderRadius: Radius.pill, backgroundColor: withAlpha(colors.purple, 0.082), alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.md },
  profileAvatarText: { ...Typography.display, fontWeight: '600', color: colors.purple },
  profileName: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  profileCompany: { ...Typography.body, color: colors.text.secondary },
  infoGrid: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.xxl, gap: Spacing.lg },
  infoSectionHeader: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: Spacing.sm, marginTop: Spacing.md, marginBottom: Spacing.xs },
  infoSectionTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.muted },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  infoIcon: { width: 22, textAlign: 'center' },
  infoLabel: { ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' },
  infoValue: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },

  editBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.primary, borderRadius: Radius.md, paddingVertical: Spacing.md, flex: 1 },
  editBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.danger, borderRadius: Radius.md, paddingVertical: Spacing.md, width: 120 },
  deleteBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },

  formSectionHeader: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: Spacing.sm, marginTop: Spacing.xl, marginBottom: Spacing.md },
  formSectionTitle: { ...Typography.eyebrow, color: colors.text.muted, letterSpacing: 0.9, textTransform: 'uppercase' },
  formGroup: { marginBottom: Spacing.lg },
  formLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: Spacing.sm },
  formInput: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.lg },
  formInputText: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },

  typeSelectorBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingVertical: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  typeSelectorText: { ...Typography.bodySm, fontWeight: '600' },

  // Ledger modal
  ledgerTable: { paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.xxl },
  ledgerHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.md, marginTop: Spacing.md },
  ledgerHeaderCell: { ...Typography.caption, color: colors.text.muted, paddingRight: Spacing.sm },
  ledgerRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: withAlpha(colors.border, 0.502), paddingVertical: Spacing.md, alignItems: 'center' },
  ledgerCell: { ...Typography.bodySm, color: colors.text.primary, paddingRight: Spacing.sm },
  tabBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  tabText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },

  // Avatar styles
  avatarCircle: { width: 30, height: 30, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  avatarCircleText: { ...Typography.bodySm, fontWeight: '600' },

  // GSTIN Pill Badge
  gstinBadge: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: withAlpha(colors.primary, 0.039), paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.125), alignSelf: 'flex-start' },
  gstinText: { ...Typography.caption, color: colors.primary, fontWeight: '600' },

  // Balance Pill Badge
  balanceBadge: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.xs, paddingHorizontal: Spacing.md, paddingVertical: 5, borderRadius: Radius.md },
  balanceBadgeLabel: { ...Typography.eyebrow },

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
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  customSelectItemText: { ...Typography.body, color: colors.text.primary },
  stateScreen: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg.primary, padding: Spacing.xl },
  h3FontWeight600ColorPrimaryMarginTopCompact: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.md },
  bodySmColorMutedMarginTopXsTextAlignCenter: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center' },
  rowCenterGapSnugFill: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flex: 1 },
  flexFill: { flex: 1 },
  rowCenterTight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  bodySmMedium: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' },
  flexFillGutter: { flex: 1, marginHorizontal: Spacing.xxl, marginBottom: Spacing.lg },
  marginLeftSm: { marginLeft: Spacing.sm },
  countBadge: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, backgroundColor: withAlpha(colors.primary, 0.082), borderRadius: Radius.xs, marginLeft: Spacing.sm },
  captionPrimary: { ...Typography.caption, color: colors.primary },
  fillHeight100Center: { flex: 1, height: '100%', justifyContent: 'center' },
  maxHeight150: { maxHeight: 150 },
  paddingVerticalAiryCenter: { paddingVertical: Spacing.lg, alignItems: 'center' },
  gapSnugMarginTopSm: { gap: Spacing.md, marginTop: Spacing.sm },
  mtComfortable: { marginTop: Spacing.xl },
  marginVerticalCompact: { marginVertical: Spacing.md },
  gapSm: { gap: Spacing.sm },
  outlineChip: { alignSelf: 'flex-start', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border },
  bodySmPrimaryAccent: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },
  gapSmMarginTopSm: { gap: Spacing.sm, marginTop: Spacing.sm },
  listHeader: { flexDirection: 'row', gap: Spacing.md, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  flexFill2: { flex: 1 },
  captionColorPrimaryMarginTop3: { ...Typography.caption, color: colors.primary, marginTop: 3 },
  rowGapCompactMarginTopLooseMarginBottomMd: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xl, marginBottom: Spacing.lg },
  tableHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.xxl },
  tableToolbar: { flexDirection: 'row', paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.md, gap: Spacing.md, backgroundColor: colors.bg.primary, borderBottomWidth: 1, borderBottomColor: colors.border },
  flexFill3: { flex: 1 },
  eyebrowMutedBottomXs: { ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs },
  chipControl: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md },
  bodySmFillHeight36ColorPrimaryPaddingLeftSm: { ...Typography.bodySm, flex: 1, height: 36, color: colors.text.primary, paddingLeft: Spacing.sm },
  paddingWideCenterWidth670: { padding: Spacing.xxl, alignItems: 'center', width: 670 },
  bodySmColorMutedMarginTopSm: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm },

  dropdownValue: { ...Typography.body, color: colors.text.muted },
  dropdownValueFilled: { color: colors.text.primary },
});
