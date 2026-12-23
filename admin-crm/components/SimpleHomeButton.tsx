import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { PressableOpacity } from './PressableOpacity';
import { useStyles, useTheme } from '../utils/themeContext';
import { LightColors, Radius, Semibold, Spacing, Typography } from '../constants/theme';
import type { UiLanguage } from '../utils/api';

/**
 * One job, one large control: an icon and a short label, at a size a thumb finds
 * without aiming. The simple home is for a phone in a shop, so the target is the
 * whole card and the label wraps instead of shrinking.
 */
export function SimpleHomeButton({ label, icon, language, onPress }: {
  label: string;
  icon: string;
  language: UiLanguage;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  return (
    <PressableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.button}
    >
      <View style={styles.iconWell}>
        <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={28} color={colors.primary} />
      </View>
      <Text style={[styles.label, language === 'hi' && styles.labelHindi]}>{label}</Text>
    </PressableOpacity>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  button: {
    minHeight: 96,
    flexBasis: '48%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg.card,
  },
  iconWell: {
    width: 48,
    height: 48,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.secondary,
  },
  label: { ...Typography.h3, ...Semibold, color: colors.text.primary, textAlign: 'center' },
  labelHindi: { ...Typography.body, ...Semibold },
});
