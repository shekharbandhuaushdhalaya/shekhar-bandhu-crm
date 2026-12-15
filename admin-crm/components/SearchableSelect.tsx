import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { InputShell, type InputIcon } from './InputShell';
import { Radius, Spacing, Typography, Shadows, Semibold } from '../constants/theme';
import { useStyles, useTheme } from '../utils/themeContext';

export type SearchableSelectOption = {
  value: string;
  label: string;
  /** Second line under the label — a SKU, a GSTIN, a company. */
  sublabel?: string;
  /** A status pill beside the label, e.g. "Non-GST". */
  badge?: { label: string; tone: 'warning' | 'success' };
};

type SearchableSelectProps = {
  options: SearchableSelectOption[];
  /** Text shown in the input. The screen owns it because typing usually filters. */
  query: string;
  onQueryChange: (text: string) => void;
  onSelect: (option: SearchableSelectOption) => void;
  /** Omit to hide the clear affordance. */
  onClear?: () => void;
  /** Replaces the clear affordance — a chevron toggle, for example. */
  trailing?: React.ReactNode;
  open: boolean;
  onToggleOpen: (open: boolean) => void;
  placeholder: string;
  icon?: InputIcon;
  emptyTitle?: string;
  maxHeight?: number;
  /** A row after the last option — "use the typed name", "add new". */
  footer?: { label: string; onPress: () => void };
  accessibilityLabel?: string;
};

/**
 * The text input plus filtered results panel that invoice, quotation and stock
 * forms all need. Typing filters, tapping a row selects, and the panel closes on
 * select so the caller only supplies data and callbacks.
 */
export function SearchableSelect({
  options,
  query,
  onQueryChange,
  onSelect,
  onClear,
  trailing,
  open,
  onToggleOpen,
  placeholder,
  icon,
  emptyTitle = 'No matches',
  maxHeight = 220,
  footer,
  accessibilityLabel,
}: SearchableSelectProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();

  return (
    <>
      <InputShell
        icon={icon}
        placeholder={placeholder}
        placeholderTextColor={colors.text.muted}
        value={query}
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

      {open ? (
        <View style={styles.panel}>
          <ScrollView
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            style={{ maxHeight }}
          >
            {options.map(option => (
              <TouchableOpacity
                key={option.value}
                style={styles.item}
                accessibilityRole="button"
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
                </View>
                {option.sublabel ? <Text style={styles.itemSubtext}>{option.sublabel}</Text> : null}
              </TouchableOpacity>
            ))}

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
  itemText: { ...Typography.body, ...Semibold, color: colors.text.primary, flexShrink: 1 },
  badge: { paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: Radius.sm, borderWidth: 1 },
  badgeWarning: { backgroundColor: colors.bg.secondary, borderColor: colors.warning },
  badgeSuccess: { backgroundColor: colors.bg.secondary, borderColor: colors.success },
  badgeText: { ...Typography.eyebrow },
  badgeWarningText: { color: colors.warning },
  badgeSuccessText: { color: colors.success },
  itemSubtext: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs },
  emptyBox: { padding: Spacing.md },
  emptyText: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center' },
  footer: { borderBottomWidth: 0, backgroundColor: colors.bg.secondary, borderTopWidth: 1, borderTopColor: colors.border },
  footerText: { ...Typography.body, ...Semibold, color: colors.primary, textAlign: 'center' },
});
