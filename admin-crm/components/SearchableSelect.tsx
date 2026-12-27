import React from 'react';
import { View, ScrollView, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { InputShell, type InputIcon } from './InputShell';
import { Radius, Spacing, Typography, Shadows } from '../constants/theme';
import { useStyles, useTheme } from '../utils/themeContext';

export type SearchableSelectOption = {
  value: string;
  label: string;
  /** Second line under the label — a SKU, a city, a GSTIN. */
  sublabel?: string;
  /** A status pill beside the label, e.g. "Non-GST". */
  badge?: { label: string; tone: 'warning' | 'success' };
};

type SearchableSelectProps = {
  options: SearchableSelectOption[];
  /** Controlled search text. Omit for a plain picker: no input, no filtering. */
  query?: string;
  onQueryChange?: (text: string) => void;
  onSelect: (option: SearchableSelectOption) => void;
  /** The current value, used to label the trigger and mark the selected row. */
  value?: string;
  /** Omit to hide the clear affordance. */
  onClear?: () => void;
  /** Replaces the clear affordance — a chevron toggle, for example. */
  trailing?: React.ReactNode;
  open: boolean;
  onToggleOpen: (open: boolean) => void;
  placeholder: string;
  icon?: InputIcon;
  disabled?: boolean;
  emptyTitle?: string;
  maxHeight?: number;
  /** A row after the last option — "use the typed name", "add new". */
  footer?: { label: string; onPress: () => void };
  accessibilityLabel?: string;
};

/**
 * The field-level select every form needs. With `query` and `onQueryChange` it is
 * a search box that filters as you type; without them it is a plain picker that
 * shows the current value. Both share one panel, one row style and one selected
 * marker, so a form can hold either without the two drifting apart.
 */
export function SearchableSelect({
  options,
  query,
  onQueryChange,
  onSelect,
  value,
  onClear,
  trailing,
  open,
  onToggleOpen,
  placeholder,
  icon,
  disabled = false,
  emptyTitle = 'No matches',
  maxHeight = 220,
  footer,
  accessibilityLabel,
}: SearchableSelectProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const searchable = onQueryChange !== undefined;
  const selected = options.find(option => option.value === value);

  const trigger = searchable ? (
    <InputShell
      icon={icon}
      placeholder={placeholder}
      placeholderTextColor={colors.text.muted}
      value={query}
      editable={!disabled}
      onChangeText={text => {
        onQueryChange(text);
        if (!open) onToggleOpen(true);
      }}
      onFocus={() => onToggleOpen(true)}
      accessibilityLabel={accessibilityLabel}
      right={trailing ?? (onClear && query ? (
        <TouchableOpacity onPress={onClear} accessibilityRole="button" accessibilityLabel={`Clear ${placeholder}`}>
          <Ionicons name="close-circle" size={18} color={colors.text.muted} />
        </TouchableOpacity>
      ) : undefined)}
    />
  ) : Platform.OS === 'web' ? (
    <InputShell icon={icon}>
      {React.createElement(
        'select',
        {
          value: value ?? '',
          disabled,
          'aria-label': accessibilityLabel ?? placeholder,
          onChange: (event: { target: { value: string } }) => {
            const next = options.find(option => option.value === event.target.value);
            if (next) onSelect(next);
          },
          style: { ...Typography.body, flex: 1, padding: Spacing.sm, border: 'none', backgroundColor: 'transparent', color: colors.text.primary },
        },
        options.map(option => React.createElement('option', { value: option.value, key: option.value }, option.label)),
      )}
    </InputShell>
  ) : (
    <InputShell
      icon={icon}
      onPress={disabled ? undefined : () => onToggleOpen(!open)}
      accessibilityLabel={accessibilityLabel ?? placeholder}
      right={<Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text.muted} />}
    >
      <Text style={[styles.triggerText, !selected && styles.placeholder]} numberOfLines={1}>
        {selected ? selected.label : placeholder}
      </Text>
    </InputShell>
  );

  return (
    <>
      {trigger}

      {open && !disabled ? (
        <View style={[styles.panel, { maxHeight }]}>
          <ScrollView
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            style={styles.panelScroll}
          >
            {options.map(option => {
              const isSelected = option.value === value;
              return (
                <TouchableOpacity
                  key={option.value}
                  style={styles.item}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={option.sublabel ? `${option.label}, ${option.sublabel}` : option.label}
                  onPress={() => {
                    onSelect(option);
                    onToggleOpen(false);
                  }}
                >
                  <View style={styles.itemTitleRow}>
                    <Text style={styles.itemText}>{option.label}</Text>
                    {option.badge ? (
                      <View style={[styles.badge, option.badge.tone === 'warning' ? styles.badgeWarning : styles.badgeSuccess]}>
                        <Text style={[styles.badgeText, option.badge.tone === 'warning' ? styles.badgeWarningText : styles.badgeSuccessText]}>{option.badge.label}</Text>
                      </View>
                    ) : null}
                    {isSelected ? <Ionicons name="checkmark" size={16} color={colors.primary} /> : null}
                  </View>
                  {option.sublabel ? <Text style={styles.itemSubtext}>{option.sublabel}</Text> : null}
                </TouchableOpacity>
              );
            })}

            {options.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>{emptyTitle}</Text>
              </View>
            ) : null}

            {footer ? (
              <TouchableOpacity
                style={[styles.item, styles.footer]}
                accessibilityRole="button"
                accessibilityLabel={footer.label}
                onPress={() => {
                  footer.onPress();
                  onToggleOpen(false);
                }}
              >
                <Text style={styles.footerText}>{footer.label}</Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>
        </View>
      ) : null}
    </>
  );
}

const createStyles = (colors: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  triggerText: { ...Typography.body, flex: 1, color: colors.text.primary },
  placeholder: { color: colors.text.muted },
  panelScroll: { flexGrow: 0 },
  panel: {
    backgroundColor: colors.bg.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.md,
    marginTop: Spacing.sm,
    overflow: 'hidden',
    ...Shadows.floating,
  },
  item: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  itemText: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary, flexShrink: 1 },
  badge: { paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: Radius.sm, borderWidth: 1 },
  badgeWarning: { backgroundColor: colors.bg.secondary, borderColor: colors.warning },
  badgeSuccess: { backgroundColor: colors.bg.secondary, borderColor: colors.success },
  badgeText: { ...Typography.caption },
  badgeWarningText: { color: colors.warning },
  badgeSuccessText: { color: colors.success },
  itemSubtext: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  emptyBox: { padding: Spacing.md },
  emptyText: { ...Typography.body, color: colors.text.muted, textAlign: 'center' },
  footer: { borderBottomWidth: 0, backgroundColor: colors.bg.secondary, borderTopWidth: 1, borderTopColor: colors.border },
  footerText: { ...Typography.body, ...Typography.bodyStrong, color: colors.primary, textAlign: 'center' },
});
