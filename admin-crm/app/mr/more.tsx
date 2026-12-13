import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { useAuth } from '../../utils/auth';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography, Semibold } from '../../constants/theme';

export default function MrMore() {
  const { user, logout } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.name}>{user?.name || 'Medical Representative'}</Text>
        <Text style={styles.meta}>{user?.email || ''}</Text>
      </View>

      <TouchableOpacity style={styles.row} onPress={() => router.push('/profile')} accessibilityRole="button">
        <Ionicons name="person-outline" size={20} color={colors.text.primary} />
        <Text style={styles.rowLabel}>My details</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.text.secondary} />
      </TouchableOpacity>

      <TouchableOpacity style={styles.row} onPress={logout} accessibilityRole="button">
        <Ionicons name="log-out-outline" size={20} color={colors.danger} />
        <Text style={[styles.rowLabel, { color: colors.danger }]}>Sign out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  content: { padding: Spacing.xxl, gap: Spacing.lg },
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.xxl,
  },
  name: { ...Typography.body, ...Semibold, color: colors.text.primary },
  meta: { ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: Spacing.xxl,
    minHeight: 56,
  },
  rowLabel: { flex: 1, ...Typography.body, color: colors.text.primary },
});
