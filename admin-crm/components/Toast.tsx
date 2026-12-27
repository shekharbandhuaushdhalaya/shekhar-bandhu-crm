import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import React, { useCallback, useEffect, useState } from 'react';
import { Animated, StyleSheet, View, Platform, useWindowDimensions, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../utils/themeContext';
import { useLatestRef } from '../utils/useLatestRef';
import { useReducedMotionPreference } from '../utils/useReducedMotionPreference';
import { Radius, Spacing, Shadows, Typography, Motion, withAlpha } from '../constants/theme';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

interface ToastProps {
  message: string;
  type?: ToastType;
  visible: boolean;
  onDismiss: () => void;
}

export function Toast({ message, type = 'info', visible, onDismiss }: ToastProps) {
  const { colors } = useTheme();
  // Animated values are created once and never re-created, so a state slot initialised
  // lazily says that without reading a ref during render.
  const [opacity] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(-50));
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const onDismissRef = useLatestRef(onDismiss);
  const reducedMotion = useReducedMotionPreference();

  // Stable, so the auto-dismiss timer below cannot be restarted by a caller that
  // passes a fresh `onDismiss` on each render.
  const handleDismiss = useCallback(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: reducedMotion ? 0 : Motion.fast, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: -50, duration: reducedMotion ? 0 : Motion.fast, useNativeDriver: true })
    ]).start(() => {
      onDismissRef.current();
    });
  }, [opacity, translateY, onDismissRef, reducedMotion]);

  useEffect(() => {
    if (!visible) return;
    if (reducedMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
    } else {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: Motion.base, useNativeDriver: true }),
        Animated.spring(translateY, { toValue: 0, friction: 8, useNativeDriver: true })
      ]).start();
    }

    const timer = setTimeout(handleDismiss, 4000); // Auto dismiss after 4 seconds
    return () => clearTimeout(timer);
  }, [visible, opacity, translateY, handleDismiss, reducedMotion]);

  if (!visible) return null;

  const getColors = (): { bg: string; text: string; icon: keyof typeof Ionicons.glyphMap } => {
    switch (type) {
      case 'success':
        return { bg: colors.successLight, text: colors.success, icon: 'checkmark-circle' };
      case 'error':
        return { bg: colors.dangerLight, text: colors.danger, icon: 'alert-circle' };
      case 'warning':
        return { bg: colors.warningLight, text: colors.warning, icon: 'warning' };
      default:
        return { bg: colors.infoLight, text: colors.info, icon: 'information-circle' };
    }
  };

  const themeColors = getColors();

  const toastContent = (
    <Animated.View 
      style={[
        styles.container, 
        { 
          opacity, 
          transform: [{ translateY }],
          maxWidth: isDesktop ? 400 : '90%',
          right: isDesktop ? 40 : '5%',
        }
      ]}
    >
      <View style={[styles.content, { backgroundColor: themeColors.bg, borderColor: withAlpha(themeColors.text, 0.188) }]}>
        <Ionicons name={themeColors.icon} size={20} color={themeColors.text} style={styles.icon} />
        <Text style={[styles.message, { color: themeColors.text }]}>{message}</Text>
        <TouchableOpacity onPress={handleDismiss} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={16} color={themeColors.text} />
        </TouchableOpacity>
      </View>
    </Animated.View>
  );

  // Wrap in a transparent Modal so the toast always floats above all other Modals,
  // including product/edit modals (works on both web and native).
  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleDismiss}
    >
      <View style={[styles.nativeOverlay, { pointerEvents: 'box-none' }]}>
        {toastContent}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: Platform.OS === 'web' ? 40 : 60,
    zIndex: 9999,
    ...Shadows.card,
  },
  nativeOverlay: {
    flex: 1,
    pointerEvents: 'box-none',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 12,
    borderRadius: Radius.md,
    borderWidth: 1,
    ...Shadows.modal
  },
  icon: {
    marginRight: Spacing.sm,
  },
  message: { ...Typography.body, flex: 1, ...Typography.bodyStrong },
  closeBtn: {
    marginLeft: 12,
    padding: Spacing.xs,
  }
});
