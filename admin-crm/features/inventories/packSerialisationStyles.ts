import { Platform, StyleSheet } from 'react-native';
import { Spacing, Radius, LightColors, Semibold, Typography } from '../../constants/theme';

export const createPackSerialisationStyles = (colors: typeof LightColors) =>
  StyleSheet.create({
    screenCentered: { flex: 1, padding: Spacing.xl, backgroundColor: colors.bg.primary },
    primaryText: { color: colors.text.primary },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.lg },
    title: { color: colors.text.primary, fontSize: 21, ...Semibold },
    subtitle: { color: colors.text.secondary, marginTop: Spacing.xs },
    cardTitle: { color: colors.text.primary, ...Typography.bodyStrong, marginBottom: Spacing.sm },
    cardBody: { color: colors.text.secondary, lineHeight: 20, marginBottom: Spacing.md },
    noticeText: { color: colors.success, marginBottom: Spacing.md },
    errorText: { color: colors.danger, marginBottom: Spacing.md },
    toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md, flexWrap: 'wrap', gap: Spacing.sm },
    strongPrimaryText: { color: colors.text.primary, ...Typography.bodyStrong },
    mutedBody: { color: colors.text.secondary, marginBottom: Spacing.sm },
    reasonInput: { minHeight: 64, padding: Spacing.md, textAlignVertical: 'top' },
    loader: { marginVertical: Spacing.xl },
    cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
    qrImage: { width: 150, height: 150 },
    dangerText: { color: colors.danger },
    serialText: { color: colors.text.primary, ...Typography.bodyStrong, marginTop: Spacing.sm },
    smallMutedText: { color: colors.text.secondary, fontSize: 12 },
    tinyMutedText: { color: colors.text.secondary, fontSize: 11 },
    revokeButton: { marginTop: Spacing.sm },
    pager: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: Spacing.lg },

  card: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.lg, marginBottom: Spacing.md, backgroundColor: colors.bg.card },
  cardWidth: { width: Platform.OS === 'web' ? '31%' : '47%' },
  cardCentered: { alignItems: 'center' },
  cardStatus: { ...Typography.bodyStrong, marginTop: Spacing.xs },
  cardStatusActive: { color: colors.success },
  cardStatusInactive: { color: colors.danger },
});
