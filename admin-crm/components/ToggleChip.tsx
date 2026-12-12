import React from 'react';
import { Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { useStyles, useTheme } from '../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../constants/theme';

export type ToggleChipProps = {
  label: string;
  active: boolean;
  onPress: () => void;
  icon: { on: keyof typeof Ionicons.glyphMap; off: keyof typeof Ionicons.glyphMap };
  tone?: 'success' | 'primary';
  accessibilityLabel?: string;
};

/** A two-state chip: the same control for "Active / Inactive", "Default / Not default". */
export function ToggleChip({ label, active, onPress, icon, tone = 'primary', accessibilityLabel }: ToggleChipProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: active }}
      accessibilityLabel={accessibilityLabel || label}
      style={[styles.chip, active ? (tone === 'success' ? styles.onSuccess : styles.onPrimary) : styles.off]}
    >
      <Ionicons
        name={active ? icon.on : icon.off}
        size={16}
        color={active ? colors.onPrimary : colors.text.muted}
      />
      <AppText style={[styles.label, active ? styles.labelOn : styles.labelOff]}>{label}</AppText>
    </Pressable>
  );
}

const createStyles = (colors: typeof LightColors) => ({
  chip: {
    minHeight: 44,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  onSuccess: { backgroundColor: colors.success, borderColor: colors.success },
  onPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  off: { backgroundColor: colors.bg.secondary, borderColor: colors.border },
  label: { ...Typography.bodySm, fontWeight: '600' as const },
  labelOn: { color: colors.onPrimary },
  labelOff: { color: colors.text.secondary },
});
