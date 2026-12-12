import React, { forwardRef } from 'react';
import { Text as NativeText, TextProps, StyleSheet, TextStyle, Platform } from 'react-native';
import * as Font from 'expo-font';
import { Typography } from '../constants/theme';

export function fontForStyle(style: TextStyle) {
  const family = style.fontFamily || Typography.body.fontFamily;
  let resolvedFamily = family;
  if (family.startsWith('Inter') || family.startsWith('Manrope')) {
    const heading = family.startsWith('Manrope');
    const weight = style.fontWeight === 'bold' ? 700 : Number(style.fontWeight || 500);
    // Only 500/600/700 faces are shipped. Clamp heavier requests to the nearest
    // available face rather than asking the platform for an unloaded 800 face.
    const matched = weight >= 650 ? 700 : weight >= 550 ? 600 : 500;
    resolvedFamily = `${heading ? 'Manrope' : 'Inter'}_${matched}`;
  }
  const isBundledFace = /^(?:Inter|Manrope|NotoSansDevanagari)_/.test(resolvedFamily);
  if (!isBundledFace) return resolvedFamily;
  if (!Font.isLoaded(resolvedFamily)) {
    return Platform.OS === 'web' ? 'system-ui, NotoSansDevanagari_400' : undefined;
  }
  // Inter and Manrope do not contain Devanagari; keep Noto as a glyph fallback in web.
  if (Platform.OS === 'web' && /^(?:Inter|Manrope)_/.test(resolvedFamily)) {
    return `${resolvedFamily}, NotoSansDevanagari_400, system-ui`;
  }
  return resolvedFamily;
}

export const AppText = forwardRef<NativeText, TextProps>(function AppText({ style, ...props }, ref) {
  const resolved = StyleSheet.flatten([Typography.body, style]);
  return <NativeText ref={ref} {...props} style={[Typography.body, style, { fontFamily: fontForStyle(resolved) }]} />;
});
