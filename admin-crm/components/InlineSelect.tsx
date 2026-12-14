import React from 'react';
import { View, ScrollView, Platform, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { InputShell, type InputIcon } from './InputShell';
import { Typography, Spacing, Radius, Shadows, Semibold, LightColors } from '../constants/theme';
import { useStyles, useTheme } from '../utils/themeContext';

export type InlineSelectOption = {
  value: string;
  label: string;
  /** Second line under the label, e.g. a city or a code. */
  sublabel?: string;
};

type InlineSelectProps = {
  options: InlineSelectOption[];
  value: string;
  onChange: (value: string) => void;
  open: boolean;
  onToggleOpen: (open: boolean) => void;
  placeholder?: string;
  icon?: InputIcon;
  disabled?: boolean;
  maxHeight?: number;
  /** Rendered after the last option — an "add new" row. */
  footer?: React.ReactNode;
  accessibilityLabel?: string;
};

/**
 * A select that lives inside a form field rather than in a modal, so a dialog
 * can hold several of them. Web gets a native `<select>`; native platforms get
 * the shell as the tap target and an inline panel below it.
 */
export function InlineSelect({
  options,
  value,
  onChange,
  open,
  onToggleOpen,
  placeholder = 'Select...',
  icon,
  disabled = false,
  maxHeight = 240,
  footer,
  accessibilityLabel,
}: InlineSelectProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const selected = options.find(option => option.value === value);

  if (Platform.OS === 'web') {
    return (
      <InputShell icon={icon}>
        {React.createElement(
          'select',
          {
            value,
            disabled,
            'aria-label': accessibilityLabel,
            onChange: (event: { target: { value: string } }) => onChange(event.target.value),
            style: { ...Typography.body, flex: 1, padding: Spacing.sm, border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary },
          },
          options.map(option => React.createElement('option', { value: option.value, key: option.value }, option.label)),
        )}
      </InputShell>
    );
  }

  return (
    <View style={styles.wrap}>
      <InputShell
        icon={icon}
        onPress={disabled ? undefined : () => onToggleOpen(!open)}
        accessibilityLabel={accessibilityLabel}
        right={<Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text.muted} />}
      >
        <Text style={[styles.value, !selected && styles.placeholder]} numberOfLines={1}>
          {selected ? selected.label : placeholder}
        </Text>
      </InputShell>

      {open && !disabled && (
        <View style={styles.panel}>
          <ScrollView nestedScrollEnabled style={{ maxHeight }} keyboardShouldPersistTaps="handled">
            {options.map(option => {
              const isSelected = option.value === value;
              return (
                <TouchableOpacity
                  key={option.value}
                  style={styles.item}
                  onPress={() => {
                    onChange(option.value);
                    onToggleOpen(false);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text style={[styles.itemText, isSelected && styles.itemTextActive]}>{option.label}</Text>
                  {option.sublabel ? <Text style={styles.itemSublabel}>{option.sublabel}</Text> : null}
                </TouchableOpacity>
              );
            })}
            {footer}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  wrap: { position: 'relative', zIndex: 1 },
  value: { ...Typography.body, flex: 1, color: colors.text.primary },
  placeholder: { color: colors.text.muted },
  panel: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    marginTop: Spacing.xs,
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    zIndex: 2000,
    ...Shadows.floating,
  },
  item: { padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  itemText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  itemTextActive: { ...Semibold, color: colors.primary },
  itemSublabel: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs },
});
