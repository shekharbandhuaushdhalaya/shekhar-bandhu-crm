import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { AppText as Text } from './AppText';
import { Radius, Spacing, Typography, LightColors, withAlpha } from '../constants/theme';
import { useStyles } from '../utils/themeContext';

interface FilterChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  tone?: 'solid' | 'tint';
}

export function FilterChip({ label, selected, onPress, accessibilityLabel, tone = 'solid' }: FilterChipProps) {
  const styles = useStyles(createStyles);
  const tinted = tone === 'tint';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      style={[
        styles.chip,
        tinted ? styles.chipTint : styles.chipSolid,
        selected ? (tinted ? styles.chipTintSelected : styles.chipSolidSelected) : null,
      ]}
    >
      <Text style={[styles.label, tinted && selected ? styles.labelTintSelected : null, !tinted && selected ? styles.labelSolidSelected : null]}>
        {label}
      </Text>
    </Pressable>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  chip: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  chipSolid: { backgroundColor: colors.bg.card, borderColor: colors.border },
  chipSolidSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTint: { backgroundColor: colors.bg.card, borderColor: colors.border },
  chipTintSelected: { backgroundColor: withAlpha(colors.primary, 0.078), borderColor: colors.primary },
  label: { ...Typography.caption, color: colors.text.secondary, fontWeight: '600' },
  labelSolidSelected: { color: colors.onPrimary },
  labelTintSelected: { color: colors.primary },
});
