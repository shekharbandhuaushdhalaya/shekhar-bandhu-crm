import React, { forwardRef, useState } from 'react';
import { Platform, TouchableOpacity, TouchableOpacityProps, StyleSheet, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, useReducedMotion } from 'react-native-reanimated';
import { ControlHeight } from '../constants/theme';
import { Motion } from '../constants/theme';
import { useTheme } from '../utils/themeContext';

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);

/** Drop-in touchable: callbacks, refs, disabled state and hit targets remain intact. */
export const PressableOpacity = forwardRef<React.ElementRef<typeof TouchableOpacity>, TouchableOpacityProps>(
  function PressableOpacity({ style, onPressIn, onPressOut, onFocus, onBlur, disabled, activeOpacity = 0.82, accessibilityRole = 'button', ...props }, ref) {
    const pressed = useSharedValue(0);
    const [focused, setFocused] = useState(false);
    const { colors } = useTheme();
    const reducedMotion = useReducedMotion();
    const flat = StyleSheet.flatten(style) as ViewStyle | undefined;
    const originalTransform = flat?.transform;
    const animatedStyle = useAnimatedStyle(() => ({
      transform: [...(Array.isArray(originalTransform) ? originalTransform : []), { scale: 1 - 0.03 * pressed.value }],
    }), [originalTransform]);
    // Web draws the keyboard focus ring as an outline so it never shifts layout
    // by adding a border the way the native fallback does.
    const focusRing = !focused
      ? null
      : Platform.OS === 'web'
        ? ({ outlineWidth: 2, outlineColor: colors.primary, outlineOffset: 2 } as ViewStyle)
        : { borderWidth: 2, borderColor: colors.primary };
    return <AnimatedTouchable ref={ref} {...props} disabled={disabled} accessibilityRole={accessibilityRole}
      activeOpacity={activeOpacity} style={[{ minHeight: ControlHeight.buttonMd, justifyContent: 'center' }, style, { minHeight: Math.max(ControlHeight.buttonMd, Number(flat?.minHeight) || 0), minWidth: Math.max(ControlHeight.buttonMd, Number(flat?.minWidth) || 0) }, focusRing, animatedStyle]}
      onFocus={event => { setFocused(true); onFocus?.(event); }}
      onBlur={event => { setFocused(false); onBlur?.(event); }}
      onPressIn={event => { if (!disabled && !reducedMotion) pressed.value = withTiming(1, { duration: Motion.fast }); onPressIn?.(event); }}
      onPressOut={event => { pressed.value = withTiming(0, { duration: reducedMotion ? 0 : Motion.fast }); onPressOut?.(event); }}
    />;
  }
);
