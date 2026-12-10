import { PressableOpacity as TouchableOpacity } from '../PressableOpacity';
import { AppText as Text } from '../AppText';
import { View } from 'react-native';
import { Radius, Typography, Spacing } from '../../constants/theme';
import { useTheme } from '../../utils/themeContext';

export default function DashboardPulseMetric({ value, label, onPress, accessibilityLabel, helper }: { value: string; label: string; onPress?: () => void; accessibilityLabel: string; helper?: string }) {
  const { colors } = useTheme();
  const content = (
    <>
      <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary }}>{value}</Text>
      <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: 3 }}>{label}</Text>
      {helper ? <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs }}>{helper}</Text> : null}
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
