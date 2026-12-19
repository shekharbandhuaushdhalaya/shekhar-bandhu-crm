import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { Spacing, Typography } from '../constants/theme';
import { useTheme } from '../utils/themeContext';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * A line of text where a control would be if the action were available. It carries no
 * border or fill, so it cannot be mistaken for a button that failed to respond.
 */
export function StatusNote({ icon, text, style }: Props) {
  const { colors } = useTheme();
  return (
    <View style={[styles.note, style]}>
      <Ionicons name={icon} size={14} color={colors.text.muted} />
      <Text style={[styles.text, { color: colors.text.muted }]} numberOfLines={2}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs },
  text: { ...Typography.bodySm, flexShrink: 1 },
});
