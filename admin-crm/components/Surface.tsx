import React, { ReactNode } from 'react';
import { StyleSheet, View, ViewStyle, StyleProp } from 'react-native';
import { LightColors, Radius, Shadows, Spacing } from '../constants/theme';
import { useStyles } from '../utils/themeContext';

// One surface is one border: `card` separates with a hairline, `raised` with an overlay
// shadow, `muted` with the page tone. A surface that asks for two of those reads as a
// nested card, which docs/UI_STANDARDS.md forbids.
export type SurfaceTone = 'card' | 'muted' | 'raised';

const PADDING = {
  none: 0,
  sm: Spacing.sm,
  md: Spacing.md,
  lg: Spacing.lg,
  xl: Spacing.xl,
} as const;

export type SurfacePadding = keyof typeof PADDING;

export function Surface({
  children,
  tone = 'card',
  padded = 'none',
  style,
  accessibilityLabel,
}: {
  children: ReactNode;
  tone?: SurfaceTone;
  padded?: SurfacePadding;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const styles = useStyles(createStyles);
  return (
    <View
      style={[styles.base, styles[tone], { padding: PADDING[padded] }, style]}
      accessibilityLabel={accessibilityLabel}
    >
      {children}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  base: { borderRadius: Radius.md },
  card: { backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border },
  muted: { backgroundColor: colors.bg.secondary },
  raised: { backgroundColor: colors.bg.card, ...Shadows.hover },
});
