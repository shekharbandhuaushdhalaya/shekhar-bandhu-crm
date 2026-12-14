import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { Spacing, Radius, Typography, withAlpha, Semibold } from '../constants/theme';
import { useTheme } from '../utils/themeContext';

type Props = {
  message: string;
  /** Renders the retry affordance when provided. */
  onRetry?: () => void;
  retryLabel?: string;
  tone?: 'danger' | 'warning';
  style?: StyleProp<ViewStyle>;
};

/**
 * Compact banner for recoverable, screen-level failures that keep surrounding
 * content usable (a failed table refresh, a stale filter). Full-page failures
 * belong to WorkspaceError instead.
 */
export function InlineAlert({ message, onRetry, retryLabel = 'Retry', tone = 'danger', style }: Props) {
  const { colors } = useTheme();
  const accent = tone === 'warning' ? colors.warning : colors.danger;

  return (
    <View
      accessibilityRole="alert"
      style={[styles.banner, { borderColor: accent, backgroundColor: withAlpha(accent, 0.063) }, style]}
    >
      <Ionicons name="alert-circle-outline" size={18} color={accent} />
      <Text style={[styles.message, { color: accent }]}>{message}</Text>
      {onRetry ? (
        <TouchableOpacity onPress={onRetry} accessibilityRole="button" accessibilityLabel={retryLabel} hitSlop={8}>
          <Text style={[styles.retry, { color: colors.primary }]}>{retryLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.md,
    borderWidth: 1,
    marginBottom: Spacing.sm,
  },
  message: { ...Typography.bodySm, flex: 1 },
  retry: { ...Typography.bodySm, ...Semibold },
});
