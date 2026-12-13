import { View, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { Semibold } from '../../../constants/theme';
import { useStyles, useTheme } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';

export type FilterDropdownOption = {
  id: string;
  label: string;
  meta?: string;
};

type FilterDropdownProps = {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  /** Current selection, shown on the closed button. */
  label: string;
  open: boolean;
  onToggle: () => void;
  options: FilterDropdownOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  accessibilityLabel: string;
};

/** One filter button and its panel; the screen owns which dropdown is open. */
export function FilterDropdown({ icon, iconColor, label, open, onToggle, options, selectedId, onSelect, accessibilityLabel }: FilterDropdownProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();

  return (
    <View style={[styles.dropdownAnchor, { zIndex: open ? 1000 : 1 }]}>
      <TouchableOpacity
        style={styles.filterDropdownButton}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ expanded: open }}
      >
        <Ionicons name={icon} size={14} color={iconColor} />
        <Text style={styles.filterDropdownButtonText}>{label}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
      </TouchableOpacity>

      {open && (
        <View style={styles.filterDropdownPanel}>
          <ScrollView nestedScrollEnabled style={styles.dropdownScroll}>
            {options.map(option => {
              const isSelected = selectedId === option.id;
              return (
                <TouchableOpacity
                  key={option.id}
                  style={[styles.filterDropdownItem, isSelected && styles.filterDropdownItemActive]}
                  onPress={() => onSelect(option.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text style={[styles.filterDropdownItemText, isSelected && { ...Semibold, color: colors.primary }]}>
                    {option.label}
                  </Text>
                  {option.meta ? <Text style={styles.dropdownOptionMeta}>{option.meta}</Text> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}
    </View>
  );
}
