import { Platform, StyleSheet } from 'react-native';
import { LightColors, Spacing, Radius, Shadows, Typography, ControlHeight, Layout, Semibold } from '../../constants/theme';
import { SIDEBAR_WIDTH } from '../../components/Sidebar';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  wrapper: {
    flex: 1,
    backgroundColor: colors.bg.primary,
  },
  offlineBanner: {
    minHeight: 44,
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: colors.warningLight,
    borderBottomWidth: 1,
    borderBottomColor: colors.warning,
  },
  offlineBannerText: {
    ...Typography.body,
    color: colors.text.primary,
    ...Typography.bodyStrong,
    flex: 1,
  },
  offlineBannerDismiss: {
    padding: Spacing.xs,
  },
  mainContainer: {
    flex: 1,
    minHeight: 0,
  },
  wrapperDesktop: {
    // Web: lock the shell to the viewport so the page itself never scrolls; only the content column does.
    ...(Platform.OS === 'web' ? ({ height: '100vh', overflow: 'hidden' } as unknown as object) : {}),
  },
  shell: {
    flex: 1,
    minHeight: 0,
  },
  shellDesktop: {
    flexDirection: 'row',
  },
  fixedSidebar: {
    width: SIDEBAR_WIDTH,
    height: '100%',
    flexShrink: 0,
    backgroundColor: colors.bg.secondary,
  },
  sidebarBrand: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    backgroundColor: colors.bg.secondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  contentColumn: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
  },
  // Global Top Header Styles
  topHeader: {
    height: 64,
    backgroundColor: colors.bg.secondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xxl,
    ...Shadows.header,
  },
  headerBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  headerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  headerUser: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  headerAvatar: {
    width: 34,
    height: 34,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  headerAvatarText: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  headerUserInfo: {
    justifyContent: 'center',
  },
  headerUserName: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary, marginBottom: Spacing.xs },
  roleText: { ...Typography.caption },
  // A labelled trigger rather than a bare glyph: the palette is the fastest way through
  // 52 pages, so it has to look like the front door it is.
  searchTrigger: {
    height: 44,
    width: 440,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg.card,
  },
  searchTriggerText: {
    flex: 1,
    ...Typography.body,
    color: colors.text.muted,
  },
  searchKeycap: {
    paddingHorizontal: Spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg.secondary,
  },
  searchKeycapText: {
    ...Typography.caption,
    color: colors.text.secondary,
  },
  headerBtn: {
    width: 44,
    height: 44,
    minWidth: 44,
    minHeight: 44,
    borderRadius: Radius.sm,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  hamburgerBtn: {
    minWidth: 44,
    minHeight: ControlHeight.buttonMd,
    padding: Spacing.md,
    marginRight: Spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileTabBar: {
    backgroundColor: colors.bg.secondary,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'stretch',
    ...Shadows.header,
  },
  mobileTabItem: {
    flex: 1,
    minHeight: ControlHeight.buttonMd,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  mobileTabLabel: { ...Typography.caption, textTransform: 'none', letterSpacing: 0.1 },

  // Submenu Styles

  // Mobile Drawer Overlay
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
  },
  drawerBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  drawerContent: {
    width: 272,
    height: '100%',
    flexDirection: 'column',
    backgroundColor: colors.bg.primary,
    ...Shadows.modal,
    paddingTop: Spacing.md,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  drawerTitle: { ...Typography.h3, ...Semibold, color: colors.text.primary },
  drawerCloseBtn: {
    minWidth: 44,
    minHeight: ControlHeight.buttonMd,
    padding: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerInner: { flexDirection: 'row', alignItems: 'center', height: '100%', flex: 1 },
  headerSearchCenter: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xxl,
  },
  brandLogo: { width: 36, height: 36, borderRadius: Radius.sm },
  maxWidth190: { maxWidth: 190 },
  // The page name sits at `display` so it reads as the head of the page, not a label
  // inside a toolbar; the pill row below it is the only navigation beside it.
  pageTitle: { ...Typography.display, color: colors.text.primary },
  paddingHorizontalComfortable: { paddingHorizontal: Spacing.xl },
  scene: { width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center' },
  sceneFullBleed: { width: '100%' },
  colCenter: { flexDirection: 'column', justifyContent: 'center' },
  // The block beside the logo wears the logo's own colour, so the emblem and the
  // name read as one mark rather than a picture with a caption.
  bodyStrong: { ...Typography.caption, ...Typography.bodyStrong, color: colors.primary, letterSpacing: 1.8 },
  brandWordmark: { ...Typography.caption, color: colors.primary, letterSpacing: 1.4, marginTop: 2 },
  fillMinHeight0: { flex: 1, minHeight: 0 }
});
