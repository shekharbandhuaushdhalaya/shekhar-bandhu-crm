import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { useStyles } from '../utils/themeContext';
import { SectionNav } from './SectionNav';
import { LightColors, Layout, Spacing } from '../constants/theme';

/**
 * The frame every page shares: one background, one centred canvas at the content
 * width, an optional header, toolbar and footer. Screens pass their own list or
 * form as children and stop re-declaring `screen` and `innerContainer` locally.
 */
export type ScreenProps = {
  /** Usually <PageHeader />. */
  header?: React.ReactNode;
  /** Search, filters and the primary action, above the body. */
  toolbar?: React.ReactNode;
  /** Sticky actions at the bottom of the viewport. */
  footer?: React.ReactNode;
  /** Body padding. Lists that manage their own insets keep "none". */
  padding?: 'none' | 'normal';
  /** The section's sibling pages as pills. Off for screens that own their tab row. */
  sectionNav?: boolean;
  style?: ViewStyle;
  children?: React.ReactNode;
};

export function Screen({ header, toolbar, footer, padding = 'none', sectionNav = true, style, children }: ScreenProps) {
  const styles = useStyles(createStyles);
  return (
    <View style={[styles.screen, style]}>
      <View style={styles.canvas}>
        {header}
        {sectionNav ? <View style={styles.sectionNav}><SectionNav /></View> : null}
        {toolbar ? <View style={styles.toolbar}>{toolbar}</View> : null}
        <View style={[styles.body, padding === 'normal' && styles.padded]}>{children}</View>
      </View>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  canvas: { flex: 1, width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center' },
  sectionNav: { paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.sm },
  toolbar: { paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.sm },
  body: { flex: 1 },
  padded: { padding: Spacing.lg },
  footer: {
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg.primary,
  },
});
