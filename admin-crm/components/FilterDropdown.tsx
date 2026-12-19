import { View, ScrollView, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { Typography, Spacing, Radius, Shadows, withAlpha, Semibold, LightColors } from '../constants/theme';
import { useStyles, useTheme } from '../utils/themeContext';

export type FilterOption<T extends string = string> = {
  id: T;
  label: string;
  /** Trailing hint on the row, e.g. a count. */
  meta?: string;
};

type FilterDropdownProps<T extends string> = {
  /** Text on the closed trigger, i.e. the current selection. */
  label: string;
  open: boolean;
  onToggle: () => void;
  options: FilterOption<T>[];
  selectedId: T;
  onSelect: (id: T) => void;
  accessibilityLabel: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  /** `plain` is the toolbar trigger used inside `ListToolbar`; `bordered` is a standalone control. */
  variant?: 'plain' | 'bordered';
  width?: number;
  maxHeight?: number;
};

/** A filter trigger and its panel. The screen owns which dropdown is open. */
export function FilterDropdown<T extends string = string>({
  label,
  open,
  onToggle,
  options,
  selectedId,
  onSelect,
  accessibilityLabel,
  icon,
  iconColor,
  variant = 'plain',
  width = 240,
  maxHeight = 250,
}: FilterDropdownProps<T>) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();

  return (
    <View style={[styles.anchor, open && styles.anchorRaised]}>
      <TouchableOpacity
        style={[styles.trigger, variant === 'bordered' && styles.triggerBordered]}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ expanded: open }}
      >
        {icon ? <Ionicons name={icon} size={14} color={iconColor ?? colors.text.muted} /> : null}
        <Text style={styles.triggerText}>{label}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
      </TouchableOpacity>

      {open && (
        <View style={[styles.panel, { width, maxHeight }]}>
          <ScrollView nestedScrollEnabled style={styles.panelScroll} keyboardShouldPersistTaps="handled">
            {options.map(option => {
              const isSelected = selectedId === option.id;
              return (
                <TouchableOpacity
                  key={option.id}
                  style={[styles.item, isSelected && styles.itemActive]}
                  onPress={() => onSelect(option.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text style={[styles.itemText, isSelected && styles.itemTextActive]}>{option.label}</Text>
                  {option.meta ? <Text style={styles.itemMeta}>{option.meta}</Text> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  anchor: { position: 'relative', zIndex: 1 },
  anchorRaised: { zIndex: 1000 },
  trigger: { flexDirection: 'row', alignItems: 'center', height: 36, gap: Spacing.sm, paddingHorizontal: Spacing.xs },
  triggerBordered: {
    minHeight: 44,
    backgroundColor: colors.bg.secondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
  },
  triggerText: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  panelScroll: { flexGrow: 0 },
  panel: {
    position: 'absolute',
    top: 40,
    right: 0,
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    zIndex: 9999,
    ...Shadows.floating,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemActive: { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.031) },
  itemText: { ...Typography.bodySm, color: colors.text.primary },
    itemMeta: { ...Typography.eyebrow, color: colors.text.muted },
});
