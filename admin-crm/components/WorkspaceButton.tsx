import React from 'react';
import { ActivityIndicator, StyleProp, TextStyle, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../utils/themeContext';
import { Radius, Spacing, Typography, Semibold, withAlpha } from '../constants/theme';
import { AppText } from './AppText';
import { PressableOpacity } from './PressableOpacity';

export type WorkspaceButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'tint';
export type WorkspaceButtonSize = 'sm' | 'md';

const SIZES: Record<WorkspaceButtonSize, { minHeight: number; paddingHorizontal: number; icon: number }> = {
  sm: { minHeight: 36, paddingHorizontal: Spacing.md, icon: 14 },
  md: { minHeight: 44, paddingHorizontal: Spacing.lg, icon: 16 },
};

export function WorkspaceButton({ label, icon, onPress, variant = 'primary', size = 'md', disabled, loading, color, style, labelStyle, testID }: {
  label: string; icon?: keyof typeof Ionicons.glyphMap; onPress?: () => void;
  variant?: WorkspaceButtonVariant; size?: WorkspaceButtonSize;
  disabled?: boolean; loading?: boolean; color?: string;
  style?: StyleProp<ViewStyle>; labelStyle?: StyleProp<TextStyle>; testID?: string;
}) {
  const { colors } = useTheme();
  const accent = color || (variant === 'danger' ? colors.danger : colors.primary);
  const filled = variant === 'primary' || variant === 'danger';
  const background = variant === 'primary' || variant === 'danger' ? accent
    : variant === 'tint' ? withAlpha(accent, 0.063)
    : variant === 'secondary' ? colors.bg.cardHover
    : 'transparent';
  const foreground = filled ? colors.onPrimary : variant === 'tint' ? accent : color || colors.text.secondary;
  const scale = SIZES[size];
  return <PressableOpacity
    onPress={onPress}
    disabled={disabled || loading}
    accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: disabled || loading, busy: loading }}
    testID={testID}
    style={[{
      minHeight: scale.minHeight,
      borderRadius: Radius.md,
      paddingHorizontal: scale.paddingHorizontal,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.sm,
      borderWidth: variant === 'secondary' || variant === 'tint' ? 1 : 0,
      borderColor: variant === 'tint' ? withAlpha(accent, 0.188) : variant === 'secondary' ? colors.border : 'transparent',
      backgroundColor: background,
      opacity: disabled ? 0.5 : 1,
    }, style]}>
    {loading ? <ActivityIndicator color={foreground} size="small" /> : icon ? <Ionicons name={icon} size={scale.icon} color={foreground} /> : null}
    <AppText style={[Typography.bodySm, { color: foreground, ...Semibold }, labelStyle]}>{label}</AppText>
  </PressableOpacity>;
}
