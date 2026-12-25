import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { PressableOpacity } from './PressableOpacity';
import { Radius, Spacing, Typography, LightColors, withAlpha } from '../constants/theme';
import { useStyles, useTheme } from '../utils/themeContext';

/**
 * `tint` outlines in the accent colour, `solid` fills with it. `success` and `danger` are the same
 * tint treatment in a semantic colour, for a chip whose value carries a verdict (pass/fail).
 */
export type FilterChipTone = 'solid' | 'tint' | 'success' | 'danger';

interface FilterChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  tone?: FilterChipTone;
  size?: 'sm' | 'md';
  /** Rounded is the default; a profile or role chip is a pill. */
  shape?: 'rounded' | 'pill';
  /** A leading glyph, for a chip that names a view rather than a value. */
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  /** `radio` for one-of-a-set, `checkbox` for several-of-a-set. */
  role?: 'button' | 'radio' | 'checkbox';
}

export function FilterChip({
  label, selected, onPress, accessibilityLabel, tone = 'tint', size = 'md', shape = 'rounded', icon, disabled, role = 'button',
}: FilterChipProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const tinted = tone === 'tint' || tone === 'success' || tone === 'danger';
  const accent = tone === 'success' ? colors.success : tone === 'danger' ? colors.danger : null;
  return (
    <PressableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled: Boolean(disabled) }}
      style={[
        styles.chip,
        size === 'sm' ? styles.chipSm : styles.chipMd,
        shape === 'pill' ? styles.chipPill : null,
        tinted ? styles.chipTint : styles.chipSolid,
        selected
          ? (accent
            ? [styles.chipTintSelected, { borderColor: accent, backgroundColor: withAlpha(accent, 0.12) }]
            : (tinted ? styles.chipTintSelected : styles.chipSolidSelected))
          : null,
        disabled ? styles.chipDisabled : null,
      ]}
    >
      {icon ? <Ionicons name={icon} size={14} color={selected ? (accent ?? (tinted ? colors.primary : colors.onPrimary)) : colors.text.secondary} /> : null}
      <Text style={[styles.label, selected && (accent ? { color: accent } : tinted ? styles.labelTintSelected : styles.labelSolidSelected)]}>
        {label}
      </Text>
    </PressableOpacity>
  );
}

export interface FilterChipOption<T extends string = string> {
  id: T;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  /** Overrides the group's tone, for a pair whose two values mean different things (pass / fail). */
  tone?: FilterChipTone;
}

export interface FilterChipGroupProps<T extends string> {
  options: readonly FilterChipOption<T>[];
  /** Every selected id. A single-select group passes one, or none when nothing is chosen yet. */
  selectedIds: readonly T[];
  onSelect: (id: T) => void;
  /** Several chips can be on at once; the role becomes `checkbox`. */
  multiple?: boolean;
  tone?: FilterChipTone;
  size?: 'sm' | 'md';
  shape?: 'rounded' | 'pill';
  /** Wraps onto a second line instead of overflowing. */
  wrap?: boolean;
  /** Group name for assistive tech, e.g. "Report type". */
  accessibilityLabel?: string;
  style?: ViewStyle;
}

/** A row of chips that reads as one control: same gap, same selected treatment, same a11y roles. */
export function FilterChipGroup<T extends string>({
  options, selectedIds, onSelect, multiple = false, tone = 'tint', size = 'md', shape = 'rounded', wrap = true, accessibilityLabel, style,
}: FilterChipGroupProps<T>) {
  const styles = useStyles(createStyles);
  return (
    <View style={[styles.row, wrap && styles.wrap, style]} accessibilityLabel={accessibilityLabel}>
      {options.map(option => (
        <FilterChip
          key={option.id}
          label={option.label}
          selected={selectedIds.includes(option.id)}
          onPress={() => onSelect(option.id)}
          tone={option.tone ?? tone}
          size={size}
          shape={shape}
          icon={option.icon}
          disabled={option.disabled}
          role={multiple ? 'checkbox' : 'radio'}
        />
      ))}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  chipPill: { borderRadius: Radius.pill },
  chipSm: { minHeight: 44, minWidth: 44, paddingVertical: Spacing.xs },
  chipMd: { minHeight: 44, minWidth: 44 },
  chipSolid: { backgroundColor: colors.bg.card, borderColor: colors.border },
  chipSolidSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTint: { backgroundColor: colors.bg.card, borderColor: colors.border },
  chipTintSelected: { backgroundColor: colors.bg.secondary, borderColor: colors.primary },
  chipDisabled: { opacity: 0.5 },
  label: { ...Typography.caption, color: colors.text.secondary },
  labelSolidSelected: { color: colors.onPrimary },
  labelTintSelected: { color: colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  wrap: { flexWrap: 'wrap' },
});
