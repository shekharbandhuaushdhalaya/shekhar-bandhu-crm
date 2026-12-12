import { StyleSheet } from 'react-native';
import { Spacing, Radius, Shadows, LightColors, Typography, Layout, withAlpha } from '../../../constants/theme';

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

  // Avatar styles
  avatarCircle: { width: 30, height: 30, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  avatarCircleText: { ...Typography.bodySm, fontWeight: '600' },

  // GSTIN Pill Badge
  gstinBadge: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: withAlpha(colors.primary, 0.039), paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.125), alignSelf: 'flex-start' },
  gstinText: { ...Typography.caption, color: colors.primary, fontWeight: '600' },

  // Balance Pill Badge
  balanceBadge: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.xs, paddingHorizontal: Spacing.md, paddingVertical: 5, borderRadius: Radius.md },
  balanceBadgeLabel: { ...Typography.eyebrow },

  // Text styles
  primaryText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  secondaryText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 },
  monoText: { ...Typography.bodySm, color: colors.text.secondary },
  naText: { ...Typography.bodySm, color: colors.text.muted, fontStyle: 'italic' },
  balanceText: { ...Typography.body, fontWeight: '600' },

  // Action button
  viewBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm, borderWidth: 0, backgroundColor: 'transparent' },
  viewBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.primary },

  emptyTableContainer: { padding: Spacing.xxxl, alignItems: 'center', justifyContent: 'center' },

  // Modals
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  modalTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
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

  // Cash selector additions
  typeSelectorBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingVertical: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  typeSelectorText: { ...Typography.bodySm, fontWeight: '600' },

  // Tab filter styles
  tabContainer: { flexDirection: 'row', gap: Spacing.md, marginHorizontal: Spacing.xxl, marginBottom: Spacing.sm },
  tabBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  tabText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },

  // Dropdown filter styles
  filterDropdownButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, height: 36, gap: Spacing.sm },
  filterDropdownButtonText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  filterDropdownPanel: { position: 'absolute', top: 52, right: 50, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, width: 250, zIndex: 9999, ...Shadows.floating },
  filterDropdownItem: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterDropdownItemActive: { backgroundColor: withAlpha(colors.primary, 0.031) },
  filterDropdownItemText: { ...Typography.bodySm, color: colors.text.primary },

  // Ledger modal
  ledgerHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.xxl, paddingTop: Spacing.xl, paddingBottom: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  ledgerTitle: { ...Typography.h2, fontWeight: '600', color: colors.text.primary },
  ledgerTable: { paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.xxl },
  ledgerHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.md, marginTop: Spacing.md },
  ledgerHeaderCell: { ...Typography.caption, color: colors.text.muted, paddingRight: Spacing.sm },
  ledgerRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: withAlpha(colors.border, 0.502), paddingVertical: Spacing.md, alignItems: 'center' },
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
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  customSelectItemText: { ...Typography.body, color: colors.text.primary },

  // Customer detail: one section wrapper, one ledger line, one status pill.
  cdBody: { padding: Spacing.xxl },
  cdSection: { marginTop: Spacing.xl },
  cdSpinner: { marginVertical: Spacing.md },
  cdEmptyText: { ...Typography.bodySm, color: colors.text.muted, marginVertical: Spacing.sm },
  cdEmptyTextItalic: { fontStyle: 'italic' },
  cdStack: { gap: Spacing.sm, marginTop: Spacing.sm },

  cdBadge: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, marginTop: Spacing.sm, alignSelf: 'center' },
  cdBadgePrimary: { backgroundColor: withAlpha(colors.primary, 0.082), borderColor: withAlpha(colors.primary, 0.251) },
  cdBadgeWarning: { backgroundColor: withAlpha(colors.warning, 0.082), borderColor: withAlpha(colors.warning, 0.251) },
  cdBadgeText: { ...Typography.caption },
  cdBadgeTextPrimary: { color: colors.primary },
  cdBadgeTextWarning: { color: colors.warning },

  cdAddressBody: { flex: 1 },
  cdAddressMuted: { fontStyle: 'italic', color: colors.text.muted },
  cdBalanceSuccess: { color: colors.success },
  cdBalanceWarning: { color: colors.warning },
  cdBalanceMuted: { color: colors.text.muted },

  cdOrderCard: { backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: Spacing.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  cdOrderBody: { flex: 1 },
  cdOrderRef: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  cdOrderMeta: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  cdStatusPill: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.xs, borderWidth: 1 },
  cdStatusText: { ...Typography.eyebrow },

  cdErrorBlock: { marginTop: Spacing.md, gap: Spacing.sm },
  cdErrorText: { ...Typography.bodySm, color: colors.danger },
  cdRetryBtn: { alignSelf: 'flex-start', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border },
  cdRetryText: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },

  cdLedgerCard: { backgroundColor: colors.bg.secondary, borderRadius: Radius.md, padding: Spacing.lg, marginTop: Spacing.sm, gap: Spacing.sm },
  cdLedgerRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  cdLedgerRowDivider: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm },
  cdLedgerLabel: { ...Typography.bodySm, color: colors.text.secondary },
  cdLedgerLabelStrong: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  cdLedgerValue: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  cdLedgerValueSuccess: { ...Typography.bodySm, color: colors.success, fontWeight: '600' },
  cdLedgerValuePlain: { ...Typography.bodySm, color: colors.text.primary },
  cdLedgerNote: { ...Typography.caption, color: colors.text.muted },
  cdLedgerEntry: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm, flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  cdLedgerEntryBody: { flex: 1 },
  cdLedgerEntryTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  cdLedgerEntryDate: { ...Typography.caption, color: colors.text.muted },

  cdTimelineRow: { flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' },
  cdTimelineRowDim: { opacity: 0.82 },
  cdTimelineDot: { width: 8, height: 8, borderRadius: Radius.xs, marginTop: Spacing.sm, backgroundColor: colors.primary },
  cdTimelineBody: { flex: 1, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  cdTimelineTop: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm },
  cdTimelineTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  cdTimelineDate: { ...Typography.caption, color: colors.text.muted },
  cdTimelineDetail: { ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.xs },
  cdTimelineLink: { ...Typography.caption, color: colors.primary, marginTop: 3 },

  cdReturnRow: { backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: Spacing.md, flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  cdReturnBody: { flex: 1 },
  cdReturnRef: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  cdReturnDate: { ...Typography.caption, color: colors.text.muted },
  cdReturnStatus: { ...Typography.eyebrow, color: colors.text.secondary, fontWeight: '600' },

  cdFooterRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xl, marginBottom: Spacing.lg },
  rowCenterGapSnugFill: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flex: 1 },
  flexFill: { flex: 1 },
  rowCenterTight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  bodySmMedium: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' },
  rowGapSmPaddingHorizontalLgPaddingTopSm: { flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.xxl, paddingTop: Spacing.sm },
  aboveOverlay: { zIndex: 1100, position: 'relative' },
  positionRelativeZIndex1200: { position: 'relative', zIndex: 1200 },
  maxHeight200: { maxHeight: 200 },
  flexFillGutter: { flex: 1, marginHorizontal: Spacing.xxl, marginBottom: Spacing.lg },
  rowCenterBetweenPaddingHorizontalSmPaddingVerticalXs: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs },
  bodySmColorDangerFill: { ...Typography.bodySm, color: colors.danger, flex: 1 },
  bodySmColorMutedMarginBottomCompact: { ...Typography.bodySm, color: colors.text.muted, marginBottom: Spacing.md },
  rowGapSnugMarginBottomAiry: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.lg },
  rowFlexWrapWrapGapSm: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  rowGapCompactMarginTopXs: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xs },
  fillHeight100Center: { flex: 1, height: '100%', justifyContent: 'center' },
  maxHeight150: { maxHeight: 150 },
  rowCenterMarginVerticalCompactGapSm: { flexDirection: 'row', alignItems: 'center', marginVertical: Spacing.md, gap: Spacing.sm },
  bodyStrong: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  marginLeftSm: { marginLeft: Spacing.sm },
  countBadge: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, backgroundColor: withAlpha(colors.primary, 0.082), borderRadius: Radius.xs, marginLeft: Spacing.sm },
  captionPrimary: { ...Typography.caption, color: colors.primary },
  tableHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.xxl },
  tableToolbar: { flexDirection: 'row', paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.md, gap: Spacing.md, backgroundColor: colors.bg.primary, borderBottomWidth: 1, borderBottomColor: colors.border },
  flexFill2: { flex: 1 },
  eyebrowMutedBottomXs: { ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs },
  chipControl: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md },
  bodySmFillHeight36ColorPrimaryPaddingLeftSm: { ...Typography.bodySm, flex: 1, height: 36, color: colors.text.primary, paddingLeft: Spacing.sm },
  paddingWideCenterWidth670: { padding: Spacing.xxl, alignItems: 'center', width: 670 },
  bodySmColorMutedMarginTopSm: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.sm },
  width80PaddingRightSmCenter: { width: 80, paddingRight: Spacing.sm, justifyContent: 'center' },

  typeChip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  typeChipActive: { borderColor: colors.primary, backgroundColor: withAlpha(colors.primary, 0.078) },
  typeChipLabel: { ...Typography.caption, color: colors.text.secondary },
  typeChipLabelActive: { color: colors.primary },
  dropdownValue: { ...Typography.body, color: colors.text.muted },
  dropdownValueFilled: { color: colors.text.primary },
});
