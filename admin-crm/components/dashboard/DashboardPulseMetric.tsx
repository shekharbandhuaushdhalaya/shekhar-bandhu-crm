import { PressableOpacity as TouchableOpacity } from '../PressableOpacity';
import { AppText as Text } from '../AppText';
import { View, StyleSheet } from 'react-native';
import { Radius, Typography, Spacing, LightColors, Semibold } from '../../constants/theme';
import { useStyles } from '../../utils/themeContext';

export default function DashboardPulseMetric({ value, label, onPress, accessibilityLabel, helper }: { value: string; label: string; onPress?: () => void; accessibilityLabel: string; helper?: string }) {
  const styles = useStyles(createStyles);
  const content = (
    <>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
    </>
  );
  const style = { minWidth: 135, flexGrow: 1, flexShrink: 1, paddingVertical: Spacing.sm, paddingHorizontal: 12, borderRadius: Radius.sm };
  return onPress ? (
    <TouchableOpacity
      style={style}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={`Opens the related ${label.toLowerCase()} workspace`}
    >
      {content}
    </TouchableOpacity>
  ) : (
    <View style={style} accessibilityRole="text" accessibilityLabel={accessibilityLabel}>
      {content}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  value: { ...Typography.h3, ...Semibold, color: colors.text.primary },
  label: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs },
  helper: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
});
