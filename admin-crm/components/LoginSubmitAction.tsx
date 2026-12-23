import React from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { PressableOpacity } from './PressableOpacity';
import { useTheme, useStyles } from '../utils/themeContext';
import { LightColors, Typography, Spacing, Radius, ControlHeight } from '../constants/theme';

/**
 * The one action on a sign-in step: a text label and a filled circle, on the rule
 * that closes the fields. Filled weight is reserved for the action itself, so the
 * page has exactly one thing to press.
 */
export function LoginSubmitAction({ label, icon, onPress, disabled, loading }: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const inert = disabled || loading;
  return (
    <PressableOpacity
      style={[styles.row, inert && styles.inert]}
      onPress={onPress}
      disabled={inert}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!inert, busy: !!loading }}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.circle}>
        {loading
          ? <ActivityIndicator color={colors.onPrimary} size="small" />
          : <Ionicons name={icon} size={16} color={colors.onPrimary} />}
      </View>
    </PressableOpacity>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.xs,
    paddingTop: Spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  inert: { opacity: 0.5 },
  label: { ...Typography.h2, color: colors.primary },
  circle: {
    width: ControlHeight.buttonSm,
    height: ControlHeight.buttonSm,
    borderRadius: Radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
