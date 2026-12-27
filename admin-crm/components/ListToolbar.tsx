import React, { ReactNode } from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTextInput as TextInput } from './AppTextInput';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import { WorkspaceButton } from './WorkspaceButton';
import { useTheme, useStyles } from '../utils/themeContext';
import { Radius, Spacing, Typography, LightColors } from '../constants/theme';

export interface ListToolbarProps {
  searchPlaceholder?: string;
  /** The field's name for assistive technology; the placeholder is the hint. */
  searchLabel?: string;
  searchValue: string;
  onSearchChange: (text: string) => void;
  onSubmitEditing?: () => void;
  renderFilters?: () => ReactNode;
  primaryAction?: {
    label: string;
    icon?: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
  };
  renderActions?: () => ReactNode;
  itemCount?: number;
  totalCount?: number;
  containerStyle?: StyleProp<ViewStyle>;
}

export function ListToolbar({
  searchPlaceholder = 'Search...',
  searchLabel = 'Search',
  searchValue,
  onSearchChange,
  onSubmitEditing,
  renderFilters,
  primaryAction,
  renderActions,
  itemCount,
  totalCount,
  containerStyle,
}: ListToolbarProps) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
    <View style={[styles.container, containerStyle]}>
      <View style={styles.toolbarInner}>
        <View style={[styles.searchBox, { backgroundColor: colors.bg.card, borderColor: colors.border }]}>
          <Ionicons name="search" size={17} color={colors.text.muted} />
          <TextInput
            style={[styles.searchInput, { color: colors.text.primary }]}
            placeholder={searchPlaceholder}
            placeholderTextColor={colors.text.muted}
            accessibilityLabel={searchLabel}
            accessibilityHint={searchPlaceholder}
            value={searchValue}
            onChangeText={onSearchChange}
            onSubmitEditing={onSubmitEditing}
          />
          {searchValue ? (
            <TouchableOpacity onPress={() => onSearchChange('')} style={styles.clearBtn} accessibilityRole="button" accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={17} color={colors.text.muted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {renderFilters ? <View style={styles.filters}>{renderFilters()}</View> : null}

        <View style={styles.toolbarSpacer} />

        {itemCount !== undefined ? (
          <Text style={styles.countText}>
            {totalCount !== undefined
              ? `${itemCount} of ${totalCount} ${totalCount === 1 ? 'result' : 'results'}`
              : `${itemCount} ${itemCount === 1 ? 'result' : 'results'}`}
          </Text>
        ) : null}

        {renderActions ? renderActions() : primaryAction ? (
          <WorkspaceButton label={primaryAction.label} icon={primaryAction.icon} onPress={primaryAction.onPress} />
        ) : null}
      </View>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: {
    paddingHorizontal: Spacing.xxl,
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.sm,
  },
  toolbarInner: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 260,
    minWidth: 180,
    minHeight: 44,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  searchInput: {
    ...Typography.body,
    flex: 1,
    minWidth: 120,
    height: 44,
    borderWidth: 0,
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
  },
  clearBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  filters: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' },
  toolbarSpacer: { flexGrow: 1 },
  countText: {
    ...Typography.caption,
    color: colors.text.secondary,
    ...Typography.bodyStrong,
  },
});
