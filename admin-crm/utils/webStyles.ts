import type { CSSProperties } from 'react';
import { Platform, type ViewStyle } from 'react-native';
import { LightColors, Radius, Typography } from '../constants/theme';

type WebColors = typeof LightColors;

/**
 * Styles for native web form controls (`<select>`, `<input>`). They need CSS
 * shorthands such as `padding: '8px 10px'` and `border: '1px solid …'` that
 * React Native's StyleSheet types reject, so they stay plain CSSProperties.
 */
export function webFieldStyle(
  colors: WebColors,
  overrides: CSSProperties = {},
  options: { variant?: 'bodySm' | 'caption'; padding?: string } = {},
): CSSProperties {
  const { variant = 'bodySm', padding = '8px 10px' } = options;
  const type = variant === 'caption' ? Typography.caption : Typography.bodySm;
  return {
    ...(type as unknown as CSSProperties),
    width: '100%',
    padding,
    borderRadius: Radius.sm,
    border: `1px solid ${colors.border}`,
    background: colors.bg.card,
    color: colors.text.primary,
    outline: 'none',
    ...overrides,
  };
}

/**
 * A backdrop that covers the browser viewport rather than the scrolling container.
 * React Native's style union stops at `static`, so the web-only `fixed` needs one
 * assertion; native builds get the z-index alone and keep the default positioning.
 */
export const webFixedOverlay = (zIndex: number): ViewStyle =>
  Platform.OS === 'web' ? { position: 'fixed' as ViewStyle['position'], zIndex } : { zIndex };
