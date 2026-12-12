import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography, Shadows, Layout } from '../../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center' },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, margin: Spacing.lg, paddingHorizontal: Spacing.airy, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, gap: Spacing.snug },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },
  addBtn: { width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', marginTop: Spacing.snug },

  table: { flex: 1, backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, alignSelf: 'flex-start', marginVertical: Spacing.md, overflow: 'hidden' },
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  tableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.compact, justifyContent: 'center' },
  tableBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'center' },
  tableCell: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.compact, justifyContent: 'center' },

  // Text styles
  primaryText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  secondaryText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 },
  monoText: { ...Typography.bodySm, color: colors.text.secondary },
  naText: { ...Typography.bodySm, color: colors.text.muted, fontStyle: 'italic' },
  balanceText: { ...Typography.body, fontWeight: '600' },

  // Action button (text + icon)
  viewBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: Spacing.snug, paddingVertical: Spacing.tight, borderRadius: Radius.sm, borderWidth: 0, backgroundColor: 'transparent' },
  viewBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.primary },

  emptyTableContainer: { padding: Spacing.xl, alignItems: 'center', justifyContent: 'center' },

  // Modals
  profileHeader: { alignItems: 'center', marginBottom: Spacing.comfortable, marginTop: Spacing.snug },
  profileAvatar: { width: 72, height: 72, borderRadius: Radius.pill, backgroundColor: colors.purple + '15', alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.snug },
  profileAvatarText: { ...Typography.display, fontWeight: '600', color: colors.purple },
  profileName: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  profileCompany: { ...Typography.body, color: colors.text.secondary },
  infoGrid: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, gap: Spacing.airy },
  infoSectionHeader: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: Spacing.tight, marginTop: Spacing.snug, marginBottom: Spacing.xs },
  infoSectionTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.muted },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.compact },
  infoIcon: { width: 22, textAlign: 'center' },
  infoLabel: { ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' },
  infoValue: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },

  editBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.primary, borderRadius: Radius.md, paddingVertical: Spacing.compact, flex: 1 },
  editBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, backgroundColor: colors.danger, borderRadius: Radius.md, paddingVertical: Spacing.compact, width: 120 },
  deleteBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },

  formSectionHeader: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: Spacing.tight, marginTop: Spacing.comfortable, marginBottom: Spacing.compact },
  formSectionTitle: { ...Typography.eyebrow, color: colors.text.muted, letterSpacing: 0.9, textTransform: 'uppercase' },
  formGroup: { marginBottom: Spacing.md },
  formLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: Spacing.tight },
  formInput: { flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.airy },
  formInputText: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },

  typeSelectorBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.tight, paddingVertical: Spacing.snug, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  typeSelectorText: { ...Typography.bodySm, fontWeight: '600' },

  // Ledger modal
  ledgerTable: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.lg },
  ledgerHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.snug, marginTop: Spacing.compact },
  ledgerHeaderCell: { ...Typography.caption, color: colors.text.muted, paddingRight: Spacing.sm },
  ledgerRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border + '80', paddingVertical: Spacing.snug, alignItems: 'center' },
  ledgerCell: { ...Typography.bodySm, color: colors.text.primary, paddingRight: Spacing.sm },
  tabBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  tabText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },

  // Avatar styles
  avatarCircle: { width: 30, height: 30, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  avatarCircleText: { ...Typography.bodySm, fontWeight: '600' },

  // GSTIN Pill Badge
  gstinBadge: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: colors.primary + '0a', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.primary + '20', alignSelf: 'flex-start' },
  gstinText: { ...Typography.caption, color: colors.primary, fontWeight: '600' },

  // Balance Pill Badge
  balanceBadge: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.xs, paddingHorizontal: Spacing.snug, paddingVertical: 5, borderRadius: Radius.md },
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
    padding: Spacing.compact,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  customSelectItemText: { ...Typography.body, color: colors.text.primary },
  stateScreen: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg.primary, padding: Spacing.comfortable },
  h3FontWeight600ColorPrimaryMarginTopCompact: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.compact },
  bodySmColorMutedMarginTopXsTextAlignCenter: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center' },
  rowCenterGapSnugFill: { flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, flex: 1 },
  flexFill: { flex: 1 },
  rowCenterTight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.tight },
  bodySmMedium: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' },
  flexFillGutter: { flex: 1, marginHorizontal: Spacing.lg, marginBottom: Spacing.md },
  marginLeftSm: { marginLeft: Spacing.sm },
  countBadge: { paddingHorizontal: Spacing.snug, paddingVertical: Spacing.xs, backgroundColor: colors.primary + '15', borderRadius: Radius.xs, marginLeft: Spacing.sm },
  captionPrimary: { ...Typography.caption, color: colors.primary },
  fillHeight100Center: { flex: 1, height: '100%', justifyContent: 'center' },
  maxHeight150: { maxHeight: 150 },
  paddingVerticalAiryCenter: { paddingVertical: Spacing.airy, alignItems: 'center' },
  gapSnugMarginTopSm: { gap: Spacing.snug, marginTop: Spacing.sm },
  mtComfortable: { marginTop: Spacing.comfortable },
  marginVerticalCompact: { marginVertical: Spacing.compact },
  gapSm: { gap: Spacing.sm },
  outlineChip: { alignSelf: 'flex-start', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.compact, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border },
  bodySmPrimaryAccent: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },
  gapSmMarginTopSm: { gap: Spacing.sm, marginTop: Spacing.sm },
  listHeader: { flexDirection: 'row', gap: Spacing.snug, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  flexFill2: { flex: 1 },
  captionColorPrimaryMarginTop3: { ...Typography.caption, color: colors.primary, marginTop: 3 },
  rowGapCompactMarginTopLooseMarginBottomMd: { flexDirection: 'row', gap: Spacing.compact, marginTop: Spacing.loose, marginBottom: Spacing.md },
  tableHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.lg },
  tableToolbar: { flexDirection: 'row', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.snug, gap: Spacing.snug, backgroundColor: colors.bg.primary, borderBottomWidth: 1, borderBottomColor: colors.border },
  flexFill3: { flex: 1 },
  eyebrowMutedBottomXs: { ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs },
  chipControl: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.snug },
  bodySmFillHeight36ColorPrimaryPaddingLeftSm: { ...Typography.bodySm, flex: 1, height: 36, color: colors.text.primary, paddingLeft: Spacing.sm },
  paddingWideCenterWidth670: { padding: Spacing.wide, alignItems: 'center', width: 670 },
  bodySmColorMutedMarginTopSm: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm }
});
