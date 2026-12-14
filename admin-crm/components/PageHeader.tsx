import { AppText as Text } from './AppText';
import { WorkspaceButton } from './WorkspaceButton';
import { View, StyleSheet, ViewStyle, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../utils/themeContext';
import { LightColors, Spacing, Radius, Typography, Semibold } from '../constants/theme';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import React from 'react';
import { useRouter } from 'expo-router';
import { rowKey } from '../utils/listKey';

type Action = {
  key?: string;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  color?: string;
  variant?: 'primary' | 'secondary' | 'ghost';
};

export type PageHeaderProps = {
  title: string;
  /** Set only when a page needs a distinct secondary heading; route title is in the global top bar. */
  showTitle?: boolean;
  subtitle?: string;
  eyebrow?: string;
  breadcrumbs?: { label: string; onPress?: () => void }[];
  actions?: Action[];
  renderActions?: () => React.ReactNode;
  backButton?: boolean | (() => void);
  backDisabled?: boolean;
  style?: ViewStyle;
};

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.lg,
    paddingHorizontal: Spacing.xxl,
    paddingTop: 24,
    paddingBottom: Spacing.lg,
    backgroundColor: colors.bg.primary,
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    flex: 1,
  },
  backButton: {
    width: 44,
    height: 44,
    minWidth: 44,
    minHeight: 44,
    borderRadius: Radius.sm,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,

  },
  titleArea: {
    flex: 1,
    maxWidth: 800,
  },
  eyebrow: {
    ...Typography.eyebrow,
    color: colors.text.muted,
    ...Semibold,
    marginBottom: Spacing.xs,
  },
  breadcrumbsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
    flexWrap: 'wrap',
  },
  breadcrumbText: {
    ...Typography.bodySm,
    color: colors.text.muted,
  },
  breadcrumbActive: {
    color: colors.primary,
    ...Semibold,
  },
  title: {
    ...Typography.h1,
    ...Semibold,
    color: colors.text.primary,
    letterSpacing: -0.5,
  },
  subtitle: {
    ...Typography.bodySm,
    color: colors.text.secondary,
    marginTop: Spacing.xs,
    lineHeight: 19,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
  },
  minHeight44Center: { minHeight: 44, justifyContent: 'center' }
});

export function PageHeader({ title, showTitle = false, subtitle, eyebrow, breadcrumbs, actions, renderActions, backButton, backDisabled = false, style }: PageHeaderProps) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { width } = useWindowDimensions();
  const router = useRouter();

  const handleBack = () => {
    if (typeof backButton === 'function') {
      backButton();
    } else {
      router.back();
    }
  };

  return (
    <View style={[styles.container, width < 768 && { flexDirection: 'column', alignItems: 'stretch', paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.lg }, style]}>
      {(backButton || showTitle || subtitle || eyebrow || (breadcrumbs && breadcrumbs.length > 0)) ? (
        <View style={styles.leftGroup}>
          {backButton ? (
            <TouchableOpacity style={styles.backButton} onPress={handleBack} disabled={backDisabled} accessibilityRole="button" accessibilityLabel="Go back">
              <Ionicons name="arrow-back" size={20} color={colors.text.secondary} />
            </TouchableOpacity>
          ) : null}
          <View style={styles.titleArea}>
            {breadcrumbs && breadcrumbs.length > 0 ? (
              <View style={styles.breadcrumbsRow}>
                {breadcrumbs.map((bc, i) => (
                  <React.Fragment key={rowKey(bc, i)}>
                    <TouchableOpacity
                      style={styles.minHeight44Center}
                      disabled={!bc.onPress}
                      onPress={bc.onPress}
                      accessibilityRole={bc.onPress ? 'link' : 'text'}
                      accessibilityLabel={`Breadcrumb: ${bc.label}`}
                      accessibilityState={{ disabled: !bc.onPress }}
                    >
                      <Text style={[styles.breadcrumbText, bc.onPress && styles.breadcrumbActive]}>{bc.label}</Text>
                    </TouchableOpacity>
                    {i < breadcrumbs.length - 1 && (
                      <Ionicons name="chevron-forward" size={12} color={colors.border} />
                    )}
                  </React.Fragment>
                ))}
              </View>
            ) : eyebrow ? (
              <Text style={styles.eyebrow}>{eyebrow}</Text>
            ) : null}
            {showTitle ? <Text accessibilityRole="header" style={styles.title}>{title}</Text> : null}
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
        </View>
      ) : null}
      
      <View style={[styles.actions, width < 768 && { justifyContent: 'flex-start', marginTop: Spacing.sm }]}>
        {renderActions ? renderActions() : null}
        {actions?.map((action, i) => (
          <WorkspaceButton key={action.key || String(i)} {...action} />
        ))}
      </View>
    </View>
  );
}
