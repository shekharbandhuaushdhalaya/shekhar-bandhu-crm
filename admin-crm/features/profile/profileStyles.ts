import { StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Typography } from '../../constants/theme';

export const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg.primary,
  },
  scrollContent: {
    padding: Spacing.md,
  },
  layoutGrid: {
    width: '100%',
    gap: Spacing.lg,
  },
  formContainer: {
    gap: Spacing.lg,
  },
  sidebarContainer: {
    gap: Spacing.lg,
  },
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.md,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingBottom: Spacing.xs,
    marginBottom: Spacing.airy,
  },
  cardTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  cardContent: {
    gap: Spacing.compact,
  },
  label: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.xxs },
  input: { ...Typography.bodySm, backgroundColor: colors.bg.primary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.snug, color: colors.text.primary, marginBottom: Spacing.xs },
  rowInputs: {
    flexDirection: 'row',
  },
  btnPrimary: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    paddingVertical: Spacing.compact,
    marginTop: Spacing.sm,
  },
  btnText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.compact,
  },
  toggleBtn: {
    paddingHorizontal: Spacing.airy,
    paddingVertical: Spacing.tight,
    borderRadius: Radius.sm,
    backgroundColor: colors.border,
    borderWidth: 1,
    borderColor: colors.border,
  },
  overviewAvatarContainer: {
    alignItems: 'center',
    paddingVertical: Spacing.compact,
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 3,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.02)',
    marginBottom: Spacing.md,
  },
  avatarText: { ...Typography.display, fontWeight: '600' },
  overviewName: { ...Typography.h2, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.xs },
  overviewEmail: { ...Typography.bodySm, color: colors.text.secondary, marginBottom: Spacing.compact },
  badge: {
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.snug,
    paddingVertical: 3,
  },
  badgeText: { ...Typography.eyebrow },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: Spacing.md,
  },
  permissionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  permissionText: { ...Typography.bodySm, color: colors.text.secondary },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.02)',
  },
  metaLabel: { ...Typography.bodySm, color: colors.text.secondary, fontWeight: '500' },
  metaValue: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
});
