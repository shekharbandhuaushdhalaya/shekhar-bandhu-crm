import React, { useState } from 'react';
import { View, StyleSheet, Modal, TouchableOpacity, FlatList, Platform, Pressable, TextInput, StyleProp, TextStyle, ViewStyle } from 'react-native';
import { AppText as Text } from './AppText';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../utils/themeContext';
import { focusRing, suppressFocusRing } from '../utils/focusRing';
import { Typography, Spacing, Radius, Shadows, ControlHeight, LightColors, withAlpha } from '../constants/theme';

// The native select is invisible: the value is painted over it. Its box still has to match the
// app's control height and focus ring, which only exist as React Native styles, so the CSS is
// assembled here rather than written as a JSX literal.
function webSelectStyle(accent: string, disabled: boolean, focused: boolean): React.CSSProperties {
  return {
    ...Typography.body,
    width: '100%',
    height: ControlHeight.input,
    border: 'none',
    background: 'transparent',
    color: 'transparent',
    paddingLeft: Spacing.sm,
    paddingRight: Spacing.xxxl,
    appearance: 'none',
    cursor: disabled ? 'not-allowed' : 'pointer',
    ...suppressFocusRing,
    ...(focused ? focusRing(accent) : null),
  } as React.CSSProperties;
}

export interface SelectOption {
  value: string;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  description?: string;
}

/** A grouped list is flattened into one row stream; the header rows carry a title instead of an option. */
type GroupRow = { _type: 'header'; title: string } | ({ _type: 'item' } & SelectOption);

export interface ResponsiveSelectProps {
  options?: SelectOption[]; // Optional if groups are provided
  groups?: { title: string; options: SelectOption[] }[];
  value: string | null;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  style?: StyleProp<ViewStyle>;
  /** Screen-reader name for the trigger, when no visible `label` is shown. */
  accessibilityLabel?: string;
}

export const ResponsiveSelect: React.FC<ResponsiveSelectProps> = ({
  options = [],
  groups,
  value,
  onChange,
  placeholder = 'Select an option',
  label,
  disabled = false,
  searchable = false,
  searchPlaceholder = 'Search...',
  style,
  accessibilityLabel,
}) => {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectFocused, setSelectFocused] = useState(false);

  const flatOptions = groups ? groups.flatMap(g => g.options) : options;
  const selectedOption = flatOptions.find(o => o.value === value);

  const handleClose = () => {
    setSearchQuery('');
    setIsOpen(false);
  };

  const isSearchMatch = (opt: SelectOption) => opt.label.toLowerCase().includes(searchQuery.toLowerCase()) || opt.description?.toLowerCase().includes(searchQuery.toLowerCase());

  const filteredOptions = searchable && searchQuery ? flatOptions.filter(isSearchMatch) : flatOptions;
  const filteredGroups = groups && searchable && searchQuery 
    ? groups.map(g => ({ ...g, options: g.options.filter(isSearchMatch) })).filter(g => g.options.length > 0)
    : groups;

  if (Platform.OS === 'web' && !searchable) {
    // Keep the native select for simple, non-searchable choices on Web
    return (
      <View style={[styles.webWrapper, style, { backgroundColor: colors.bg.secondary, borderColor: colors.border }]}>
        <select
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setSelectFocused(true)}
          onBlur={() => setSelectFocused(false)}
          disabled={disabled}
          aria-label={accessibilityLabel || label || placeholder}
          style={webSelectStyle(colors.primary, disabled, selectFocused)}
        >
          <option value="" disabled>{placeholder}</option>
          {groups ? groups.map(g => (
            <optgroup key={g.title} label={g.title}>
              {g.options.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </optgroup>
          )) : options.map(opt => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <Ionicons name="chevron-down" size={16} color={colors.text.muted} style={styles.webIcon} pointerEvents="none" />
        {/* The native control's own text is unreadable on web (inherits form-control styling),
            so the visible value is painted here while the transparent select handles input. */}
        <View style={styles.webValueOverlay} pointerEvents="none">
          <Text
            numberOfLines={1}
            style={[styles.webValue, { color: selectedOption ? colors.text.primary : colors.text.muted }]}
          >
            {selectedOption?.label ?? placeholder}
          </Text>
        </View>
      </View>
    );
  }

  // Searchable and mobile implementation (responsive modal selector)
  return (
    <>
      {label ? (
        <Text style={styles.fieldLabel}>
          {label}
        </Text>
      ) : null}
      <TouchableOpacity
        style={[
          styles.mobileTrigger,
          style,
          { backgroundColor: colors.bg.secondary, borderColor: colors.border },
          disabled && { opacity: 0.5 }
        ]}
        onPress={() => !disabled && setIsOpen(true)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || label || placeholder}
        accessibilityState={{ expanded: isOpen, disabled }}
      >
        <View style={styles.triggerInner}>
          {selectedOption?.icon && (
            <Ionicons name={selectedOption.icon} size={16} color={colors.text.secondary} />
          )}
          <Text style={[styles.triggerText, { color: selectedOption ? colors.text.primary : colors.text.muted }]} numberOfLines={1}>
            {selectedOption ? selectedOption.label : placeholder}
          </Text>
        </View>
        <Ionicons name="chevron-down" size={16} color={colors.text.muted} />
      </TouchableOpacity>

      <Modal
        visible={isOpen}
        transparent
        animationType="slide"
        onRequestClose={handleClose}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={handleClose} />
          <View style={[styles.modalContent, { backgroundColor: colors.bg.primary }]}>
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.text.primary }]}>{placeholder}</Text>
              <TouchableOpacity onPress={handleClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close dialog">
                <Ionicons name="close" size={24} color={colors.text.primary} />
              </TouchableOpacity>
            </View>

            {searchable && (
              <View style={styles.searchBlock}>
                <View style={styles.searchField}>
                  <Ionicons name="search" size={16} color={colors.text.muted} />
                  <TextInput
                    style={styles.searchInput}
                    placeholder={searchPlaceholder}
                    placeholderTextColor={colors.text.muted}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    autoFocus={true}
                  />
                  {searchQuery ? (
                    <TouchableOpacity onPress={() => setSearchQuery('')} accessibilityRole="button" accessibilityLabel="Clear">
                      <Ionicons name="close-circle" size={16} color={colors.text.muted} />
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            )}

            {filteredGroups ? (
              <FlatList
                data={filteredGroups.flatMap<GroupRow>(g => [{ _type: 'header', title: g.title }, ...g.options.map(o => ({ _type: 'item' as const, ...o }))])}
                keyExtractor={(item) => item._type === 'header' ? `header-${item.title}` : item.value}
                contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.xs }}
                renderItem={({ item }) => {
                  if (item._type === 'header') {
                    return <Text style={styles.groupHeader}>{item.title.toUpperCase()}</Text>;
                  }
                  const opt = item;
                  const isSelected = opt.value === value;
                  return (
                    <TouchableOpacity
                      style={[
                        styles.optionItem,
                        isSelected && { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.082) }
                      ]}
                      onPress={() => {
                        onChange(opt.value);
                        setIsOpen(false);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={opt.description ? `${opt.label}, ${opt.description}` : opt.label}
                    >
                      <View style={styles.optionInner}>
                        {opt.icon && (
                          <Ionicons name={opt.icon} size={20} color={isSelected ? colors.primary : colors.text.muted} />
                        )}
                        <Text style={[
                          styles.optionText,
                          { color: isSelected ? colors.primary : colors.text.primary },
                          isSelected && { ...Typography.bodyStrong }
                        ]}>
                          {opt.label}
                        </Text>
                      </View>
                      {isSelected && (
                        <Ionicons name="checkmark" size={20} color={colors.primary} />
                      )}
                    </TouchableOpacity>
                  );
                }}
              />
            ) : (
              <FlatList
                data={filteredOptions}
                keyExtractor={item => item.value}
                contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.xs }}
                renderItem={({ item }) => {
                  const isSelected = item.value === value;
                  return (
                    <TouchableOpacity
                      style={[
                        styles.optionItem,
                        isSelected && { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.082) }
                      ]}
                      onPress={() => {
                        onChange(item.value);
                        setIsOpen(false);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={item.description ? `${item.label}, ${item.description}` : item.label}
                    >
                      <View style={styles.optionInner}>
                        {item.icon && (
                          <Ionicons name={item.icon} size={20} color={isSelected ? colors.primary : colors.text.muted} />
                        )}
                        <Text style={[
                          styles.optionText,
                          { color: isSelected ? colors.primary : colors.text.primary },
                          isSelected && { ...Typography.bodyStrong }
                        ]}>
                          {item.label}
                        </Text>
                      </View>
                      {isSelected && (
                        <Ionicons name="checkmark" size={20} color={colors.primary} />
                      )}
                    </TouchableOpacity>
                  );
                }}
              />
            )}
          </View>
        </View>
      </Modal>
    </>
  );
};

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  ...baseStyles,
 fieldLabel: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.sm },
  triggerInner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flex: 1 },
  searchBlock: { padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  searchField: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm },
  searchInput: { flex: 1, height: 44, marginLeft: Spacing.sm, ...Typography.body, color: colors.text.primary, borderWidth: 0, ...suppressFocusRing } as unknown as TextStyle,
  groupHeader: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.sm, marginBottom: Spacing.xs },
  optionInner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
});

const baseStyles = StyleSheet.create({
  webWrapper: {
    borderWidth: 1,
    borderRadius: Radius.md,
    height: ControlHeight.input,
    position: 'relative',
    overflow: 'hidden',
  },
  webValueOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    paddingLeft: Spacing.sm,
    paddingRight: Spacing.xxxl,
  },
  webValue: {
    ...Typography.body,
  },
  webIcon: {
    position: 'absolute',
    right: Spacing.lg,
    top: 14,
  },
  mobileTrigger: {
    borderWidth: 1,
    borderRadius: Radius.md,
    height: ControlHeight.input,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
  },
  triggerText: {
    ...Typography.body,
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  modalContent: {
    borderTopLeftRadius: Radius.md,
    borderTopRightRadius: Radius.md,
    maxHeight: '80%',
    ...Shadows.hover,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.md, borderBottomWidth: 1 },
  modalTitle: {
    ...Typography.h3,
  },
  closeBtn: {
    padding: Spacing.xs,
  },
  optionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.lg,
    borderRadius: Radius.md,
  },
  optionText: {
    ...Typography.body,
  },
});
