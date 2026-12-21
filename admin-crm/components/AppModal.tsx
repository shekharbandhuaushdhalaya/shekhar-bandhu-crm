import React, { useCallback, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View,
  useWindowDimensions, type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { AppText } from './AppText';
import { PressableOpacity } from './PressableOpacity';
import { LightColors, Motion, Radius, Shadows, Spacing, Typography, Semibold } from '../constants/theme';
import { useStyles, useTheme } from '../utils/themeContext';

export type AppModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

export interface AppModalAction {
  key?: string;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  primary?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
}

export interface AppModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: AppModalSize;
  footer?: ReactNode | AppModalAction[];
  /** Body inset, one of the four rhythms the app uses. A dialog picks one rather than
   *  writing its own numbers; `bodyStyle` stays for layout that is not padding (flex, gap). */
  bodyPadding?: AppModalBodyPadding;
  bodyStyle?: ViewStyle;
  /** Fixed strip between the header and the scrolling body: tabs, filters, step indicators. */
  toolbar?: ReactNode;
  scrollable?: boolean;
  /** Wraps the panel so form inputs stay above the soft keyboard. */
  keyboardAvoiding?: boolean;
  dismissOnBackdrop?: boolean;
  loading?: boolean;
  children: ReactNode;
}

export type AppModalBodyPadding = 'none' | 'normal' | 'compact' | 'tight';

const MAX_WIDTH: Record<AppModalSize, number | '100%'> = { sm: 440, md: 600, lg: 840, xl: 1120, full: '100%' };

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  width100Center: { width: '100%', alignItems: 'center' },
  panelWrap: { width: '100%', alignItems: 'center' },
  overlay: {
    flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.xxl,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
  },
  mobileOverlay: { padding: 0, justifyContent: 'flex-end', alignItems: 'stretch' },
  panel: {
    width: '100%', maxHeight: '90%', backgroundColor: colors.bg.card,
    borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border,
    overflow: 'hidden', ...Shadows.modal,
  },
  mobilePanel: {
    maxHeight: '92%', borderTopLeftRadius: Radius.md, borderTopRightRadius: Radius.md,
    borderBottomLeftRadius: 0, borderBottomRightRadius: 0,
  },
  fullMobilePanel: { height: '100%', maxHeight: '100%', borderRadius: 0 },
  header: {
    minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: Spacing.lg,
    paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.lg,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary,
  },
  heading: { flex: 1, gap: 3 },
  title: { ...Typography.h3, color: colors.text.primary, ...Semibold },
  subtitle: { ...Typography.body, color: colors.text.secondary },
  closeButton: {
    width: 44, height: 44, minWidth: 44, minHeight: 44,
    alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md,
  },
  toolbar: { borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  body: { flexShrink: 1, minHeight: 0 },
  bodyContent: { flexGrow: 1 },
  // normal matches the footer's horizontal inset, so fields and buttons share a left edge.
  bodyNormal: { paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.xxl },
  bodyCompact: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.lg, paddingBottom: Spacing.xl },
  bodyTight: { padding: Spacing.lg },
  footer: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.lg,
    paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.lg,
    borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg.secondary,
  },
  footerGroup: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
  customFooter: {
    paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.lg,
    borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg.secondary,
  },
  footerButton: {
    minWidth: 104, minHeight: 44, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1,
  },
  footerButtonText: { ...Typography.body, ...Semibold },
});

// Keyboard users used to stay on the page behind the dialog: Tab walked the
// screen underneath and closing dropped focus at the top of the document.
function useModalFocus(visible: boolean) {
  const panelRef = useRef<unknown>(null);
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const node = panelRef.current as HTMLElement | null;
    if (!node) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () => Array.from(node.querySelectorAll<HTMLElement>('input, textarea, select, button, [tabindex]:not([tabindex="-1"])'))
      .filter(el => !el.hasAttribute('disabled') && el.offsetParent !== null);
    focusable()[0]?.focus();
    const trapTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    node.addEventListener('keydown', trapTab);
    return () => {
      node.removeEventListener('keydown', trapTab);
      previous?.focus?.();
    };
  }, [visible]);
  return panelRef;
}

function PanelWrapper({ enabled, panelStyle, children, visible, animatedStyle }: { enabled: boolean; panelStyle: ViewStyle; children: ReactNode; visible: boolean; animatedStyle: ViewStyle }) {
  const styles = useStyles(createStyles);
  const panelRef = useModalFocus(visible);
  const panel = (
    <Animated.View style={[styles.panelWrap, animatedStyle]}>
      <View ref={panelRef as never} style={panelStyle} accessibilityViewIsModal={true}>{children}</View>
    </Animated.View>
  );
  if (!enabled) return panel;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.width100Center}>
      {panel}
    </KeyboardAvoidingView>
  );
}

/** One entrance for every dialog: the overlay fades and the panel rises, on the UI thread.
 *  The operating system's reduced-motion setting collapses it to no animation rather than
 *  to a slower one. Exit is not animated: the Modal unmounts, and delaying the close would
 *  hold the dialog open after the caller asked for it to go. */
function useDialogEntrance(visible: boolean) {
  const progress = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (!visible) { progress.value = 0; return; }
    if (reducedMotion) { progress.value = 1; return; }
    progress.value = 0;
    progress.value = withTiming(1, { duration: Motion.base, easing: Easing.out(Easing.cubic) });
  }, [visible, reducedMotion, progress]);
  return useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 8 }, { scale: 0.985 + progress.value * 0.015 }],
  }));
}

export function AppModal({
  visible, onClose, title, subtitle, size = 'md', footer, bodyPadding = 'none', bodyStyle, toolbar, scrollable = true,
  dismissOnBackdrop = true, loading = false, keyboardAvoiding = false, children,
}: AppModalProps) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { width, height } = useWindowDimensions();
  const isNarrow = width < 768;
  const bodyRef = useRef<ScrollView>(null);
  const entranceStyle = useDialogEntrance(visible);

  const handleClose = useCallback(() => {
    if (!loading) onClose();
  }, [loading, onClose]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, handleClose]);

  useEffect(() => {
    if (visible) bodyRef.current?.scrollTo({ y: 0, animated: false });
  }, [visible]);

  const renderAction = (action: AppModalAction, index: number) => {
    const isPrimary = action.primary ?? (action.variant === 'primary' || action.variant === 'danger');
    const isDanger = action.variant === 'danger';
    const disabled = loading || Boolean(action.disabled) || Boolean(action.loading);
    const backgroundColor = isDanger ? colors.danger : isPrimary ? colors.primary : 'transparent';
    const textColor = isPrimary ? colors.onPrimary : colors.text.primary;
    return (
      <PressableOpacity
        key={action.key || action.label + '-' + index}
        style={[styles.footerButton, { backgroundColor, borderColor: isPrimary ? backgroundColor : colors.border, opacity: disabled ? 0.65 : 1 }]}
        onPress={action.onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={action.label}
      >
        {action.loading || (loading && isPrimary)
          ? <ActivityIndicator size="small" color={textColor} />
          : <>
              {action.icon ? <Ionicons name={action.icon} size={14} color={textColor} /> : null}
              <AppText style={[styles.footerButtonText, { color: textColor }]}>{action.label}</AppText>
            </>}
      </PressableOpacity>
    );
  };

  const renderFooter = () => {
    if (!footer) return null;
    if (!Array.isArray(footer)) return <View style={styles.customFooter}>{footer}</View>;
    const actions = footer as AppModalAction[];
    const isPrimary = (action: AppModalAction) => action.primary ?? (action.variant === 'primary' || action.variant === 'danger');
    return (
      <View style={styles.footer}>
        <View style={styles.footerGroup}>{actions.filter(action => !isPrimary(action)).map(renderAction)}</View>
        <View style={styles.footerGroup}>{actions.filter(isPrimary).map(renderAction)}</View>
      </View>
    );
  };

  // Percentage max-height resolves against an auto-height parent on web, so bound by pixels.
  const panelStyle = StyleSheet.flatten<ViewStyle>([
    styles.panel,
    { maxWidth: MAX_WIDTH[size], maxHeight: Math.round(height * (isNarrow ? 0.92 : 0.9)) },
    isNarrow ? styles.mobilePanel : undefined,
    isNarrow && size === 'full' ? { ...styles.fullMobilePanel, height, maxHeight: height } : undefined,
    !isNarrow && size === 'full' ? { height: Math.round(height * 0.92) } : undefined,
  ]);

  const inset = bodyPadding === 'normal' ? styles.bodyNormal
    : bodyPadding === 'compact' ? styles.bodyCompact
    : bodyPadding === 'tight' ? styles.bodyTight
    : null;

  return (
    <Modal visible={visible} transparent animationType="none"
      onRequestClose={handleClose} statusBarTranslucent>
      <Animated.View style={[styles.overlay, isNarrow && styles.mobileOverlay, { opacity: entranceStyle.opacity }]}>
        <Pressable style={StyleSheet.absoluteFillObject} onPress={handleClose}
          disabled={!dismissOnBackdrop || loading} accessibilityRole="button" accessibilityLabel="Dismiss dialog" />
        <PanelWrapper enabled={keyboardAvoiding} panelStyle={panelStyle} visible={visible} animatedStyle={entranceStyle}>
          <View style={styles.header}>
            <View style={styles.heading}>
              <AppText accessibilityRole="header" style={styles.title}>{title}</AppText>
              {subtitle ? <AppText style={styles.subtitle}>{subtitle}</AppText> : null}
            </View>
            <PressableOpacity style={styles.closeButton} onPress={handleClose} disabled={loading}
              accessibilityRole="button" accessibilityLabel="Close dialog">
              <Ionicons name="close" size={22} color={colors.text.secondary} />
            </PressableOpacity>
          </View>
          {toolbar ? <View style={styles.toolbar}>{toolbar}</View> : null}
          {scrollable
            ? <ScrollView ref={bodyRef} style={styles.body} contentContainerStyle={[styles.bodyContent, inset, bodyStyle]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
            : <View style={[styles.body, inset, bodyStyle]}>{children}</View>}
          {renderFooter()}
        </PanelWrapper>
      </Animated.View>
    </Modal>
  );
}
