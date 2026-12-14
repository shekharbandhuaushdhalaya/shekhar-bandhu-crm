import { Platform } from 'react-native';
import { Spacing, Radius, Shadows, LightColors, Typography, withAlpha, Bold, Semibold } from '../../constants/theme';
import { StyleSheet } from 'react-native';

export const createStyles = (colors: typeof LightColors) =>
  StyleSheet.create({
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg.primary },
    loadingText: { ...Typography.body, marginTop: Spacing.md, color: colors.text.secondary, ...Semibold },
    statsRow: { flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.xxl, paddingTop: Spacing.lg, paddingBottom: 0 },
    statBox: { flex: 1, backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.md, alignItems: 'center' },
    statValue: { ...Typography.h1, ...Semibold },
 statLabel: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs },
    searchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.xxl, paddingBottom: 0 },
    searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.bodySm, flex: 1, color: colors.text.primary, marginLeft: Spacing.sm },
    filterChip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
    filterChipText: { ...Typography.eyebrow, color: colors.text.secondary, textTransform: 'capitalize' },
    scrollContent: { padding: Spacing.lg, gap: Spacing.md },
    card: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, position: 'relative' },
    cardTop: { marginBottom: Spacing.sm },
    cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    cardTitle: { ...Typography.body, ...Semibold, color: colors.text.primary, flex: 1 },
    statusBadge: { borderWidth: 1, borderRadius: Radius.xs, paddingHorizontal: Spacing.sm, paddingVertical: 1.5 },
    statusText: { ...Typography.eyebrow },
    cardPlatform: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
    cardMeta: { flexDirection: 'row', gap: Spacing.lg, marginBottom: Spacing.sm },
    metaItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
    metaText: { ...Typography.caption, color: colors.text.secondary },
    cardAnalytics: { flexDirection: 'row', gap: Spacing.md, paddingVertical: Spacing.sm, borderTopWidth: 1, borderTopColor: withAlpha(colors.border, 0.314), borderBottomWidth: 1, borderBottomColor: withAlpha(colors.border, 0.314) },
    analyticsItem: { flex: 1, alignItems: 'center' },
    analyticsValue: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
 analyticsLabel: { ...Typography.eyebrow, color: colors.text.muted },
    cardActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
    actionBtnLaunch: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: colors.success, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm },
    actionBtnPause: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: colors.warning, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm },
    actionBtnComplete: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: colors.info, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.sm },
 actionBtnText: { ...Typography.caption, color: colors.onPrimary },
    rowOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255,255,255,0.6)', justifyContent: 'center', alignItems: 'center', borderRadius: Radius.lg },
    emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.huge, gap: Spacing.md },
    emptyText: { ...Typography.body, color: colors.text.muted, ...Semibold },

    // Modal
    modalForm: { padding: Spacing.xxl },
    inputLabel: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.sm },
    input: { ...Typography.bodySm, backgroundColor: colors.bg.primary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, color: colors.text.primary, marginBottom: Spacing.lg },
    detailRow: { flexDirection: 'row', paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: withAlpha(colors.border, 0.314) },
    detailRowLabel: { ...Typography.bodySm, flex: 0.35, ...Semibold, color: colors.text.secondary },
    detailRowValue: { ...Typography.bodySm, flex: 0.65, color: colors.text.primary },
    platformRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg },
    platformChip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.primary },
    platformChipText: { ...Typography.eyebrow, color: colors.text.secondary },
    modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.md, borderTopWidth: 1, borderTopColor: colors.border, gap: Spacing.sm, backgroundColor: colors.bg.card },
    cancelBtn: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border },
    cancelBtnText: { ...Typography.bodySm, color: colors.text.secondary, ...Semibold },
    submitBtn: { backgroundColor: colors.primary, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderRadius: Radius.md, justifyContent: 'center', alignItems: 'center', minWidth: 100 },
    submitBtnText: { ...Typography.bodySm, color: colors.onPrimary, ...Semibold },
    errorAlert: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: withAlpha(colors.danger, 0.063), borderWidth: 1, borderColor: withAlpha(colors.danger, 0.188), borderRadius: Radius.md, marginHorizontal: Spacing.xxl, marginTop: Spacing.lg, padding: Spacing.md },
    errorAlertText: { ...Typography.bodySm, color: colors.danger, ...Semibold, flex: 1 },

    // Social feed card styles
    socialFeedCard: { backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.md, marginBottom: Spacing.md },
    feedCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    feedCardImageThumb: { width: 36, height: 36, borderRadius: Radius.xs },
    feedCardContentTextCol: { marginLeft: Spacing.xs, justifyContent: 'center' },
    feedCardText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary, maxWidth: 200 },
    feedCardTime: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs },
    feedCardPlatforms: { flexDirection: 'row', gap: Spacing.sm },
    feedPlatformBadge: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm },
    feedCardMetrics: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: withAlpha(colors.border, 0.314), paddingTop: Spacing.sm, gap: Spacing.md },
    feedMetricItem: { flex: 1, alignItems: 'center' },
    feedMetricValue: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
 feedMetricLabel: { ...Typography.eyebrow, color: colors.text.muted },

    // Social platforms select row
    platformSelectorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg },
    platformSelectorChip: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, backgroundColor: colors.bg.primary },
    platformSelectorText: { ...Typography.caption, color: colors.text.secondary },

    // Live preview styles

    // Facebook mock styles

    // Instagram mock styles

    // Google Ad mock styles

    // Email mock styles

    // SMS mock styles
  loadErrorBox: { padding: Spacing.lg },
  dangerText: { color: colors.danger },
  statusFilterWrap: { zIndex: 1100, position: 'relative', marginBottom: Spacing.xs },
  statusDropdownAnchor: { position: 'relative', zIndex: 100 },
  statusDropdownTrigger: {
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: Spacing.md,
                  paddingVertical: Spacing.sm,
                  borderRadius: Radius.sm,
                  backgroundColor: colors.bg.secondary,
                  borderWidth: 1,
                  borderColor: colors.border,
                  gap: Spacing.sm,
                },
  mutedCaption: { ...Typography.caption, color: colors.text.secondary },
  statusDropdownPanel: {
                  position: 'absolute',
                  top: 38,
                  right: 0,
                  backgroundColor: colors.bg.card,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: Radius.md,
                  width: 130,
                  zIndex: 9999,
                  ...Shadows.floating,
                  overflow: 'hidden',
                },
  feedCardHeaderMain: { flexDirection: 'row', gap: Spacing.md, alignItems: 'center', flex: 1 },
  loadMoreBox: { padding: Spacing.lg, alignItems: 'center' },
  loadMoreText: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.sm },
  scrollTail: { height: 40 },
  modalSplit: { flexDirection: Platform.OS === 'web' ? 'row' : 'column', flex: 1, maxHeight: 600 },
  formRow: { flexDirection: 'row', gap: Spacing.md },
  multilineInput: { minHeight: 60 },
  publishPanel: { backgroundColor: colors.bg.secondary, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.lg },
  publishRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md },
  detailSectionTitle: { ...Typography.bodySm, ...Semibold, color: colors.text.primary, marginTop: Spacing.lg, marginBottom: Spacing.sm },
  analyticsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  metricTile: { backgroundColor: colors.bg.secondary, borderRadius: Radius.md, padding: Spacing.md, minWidth: 100, flex: 1 },
  metricValue: { ...Typography.h3, ...Semibold, color: colors.text.primary },
 metricLabel: { ...Typography.eyebrow, color: colors.text.muted },

 filterLabel: { ...Typography.caption, color: colors.text.secondary },
  filterLabelActive: { ...Bold, color: colors.primary },
  platformEyebrow: { ...Typography.eyebrow },
});

