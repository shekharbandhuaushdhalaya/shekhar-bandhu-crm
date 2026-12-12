import { StyleSheet } from 'react-native';
import { Spacing, LightColors } from '../../constants/theme';

export const createPackSerialisationStyles = (colors: typeof LightColors) =>
  StyleSheet.create({
    screenCentered: { flex: 1, padding: Spacing.loose, backgroundColor: colors.bg.primary },
    primaryText: { color: colors.text.primary },
    screen: { flex: 1, backgroundColor: colors.bg.primary },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.airy },
    flexFill: { flex: 1 },
    title: { color: colors.text.primary, fontSize: 21, fontWeight: '600' },
    subtitle: { color: colors.text.secondary, marginTop: Spacing.xs },
    cardTitle: { color: colors.text.primary, fontWeight: '600', marginBottom: Spacing.tight },
    cardBody: { color: colors.text.secondary, lineHeight: 20, marginBottom: Spacing.compact },
    noticeText: { color: colors.success, marginBottom: Spacing.snug },
    errorText: { color: colors.danger, marginBottom: Spacing.snug },
    toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.snug, flexWrap: 'wrap', gap: Spacing.sm },
    strongPrimaryText: { color: colors.text.primary, fontWeight: '600' },
    mutedBody: { color: colors.text.secondary, marginBottom: Spacing.sm },
    reasonInput: { minHeight: 64, padding: Spacing.snug, textAlignVertical: 'top' },
    loader: { marginVertical: Spacing.loose },
    cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.snug },
    qrImage: { width: 150, height: 150 },
    dangerText: { color: colors.danger },
    serialText: { color: colors.text.primary, fontWeight: '600', marginTop: Spacing.tight },
    smallMutedText: { color: colors.text.secondary, fontSize: 12 },
    tinyMutedText: { color: colors.text.secondary, fontSize: 11 },
    revokeButton: { marginTop: Spacing.sm },
    pager: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: Spacing.md }
});
