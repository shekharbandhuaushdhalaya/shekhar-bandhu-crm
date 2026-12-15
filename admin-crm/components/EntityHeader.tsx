import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import type { InputIcon } from './InputShell';
import { Typography, Spacing, Radius, Semibold, LightColors } from '../constants/theme';
import { useStyles, useTheme } from '../utils/themeContext';

type EntityHeaderProps = {
  /** The record's name — an invoice number, a party, a product. */
  title: string;
  /** One line under the title: the customer, the registered name, the company. */
  subtitle?: string;
  /** Shown in the avatar when the record has no initial to show. */
  icon?: InputIcon;
  /** The first letter of the name. Takes precedence over `icon`. */
  initial?: string;
  /** Rendered beside the title — an upload control, a status pill. */
  titleAdornment?: React.ReactNode;
  /** Rendered under the subtitle — segment badges. */
  children?: React.ReactNode;
};

/**
 * The identity block at the top of a detail modal: avatar, name, one line of
 * context. Eight detail views had built this by hand and drifted — four avatar
 * treatments, two names for the same subtitle slot, three vertical rhythms.
 * The avatar is a neutral chip so the accent stays on the action.
 */
export function EntityHeader({ title, subtitle, icon, initial, titleAdornment, children }: EntityHeaderProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();

  return (
    <View style={styles.header}>
      {initial || icon ? (
        <View style={styles.avatar}>
          {initial ? (
            <Text style={styles.initial}>{initial.charAt(0).toUpperCase()}</Text>
          ) : (
            <Ionicons name={icon} size={32} color={colors.text.secondary} />
          )}
        </View>
      ) : null}

      {titleAdornment ? (
        <View style={styles.titleRow}>
          <Text style={styles.title}>{title}</Text>
          {titleAdornment}
        </View>
      ) : (
        <Text style={styles.title}>{title}</Text>
      )}

      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {children ? <View style={styles.badges}>{children}</View> : null}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  header: { alignItems: 'center', marginTop: Spacing.md, marginBottom: Spacing.xl },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: Radius.pill,
    backgroundColor: colors.bg.cardHover,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  initial: { ...Typography.display, ...Semibold, color: colors.text.secondary },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  title: { ...Typography.h1, ...Semibold, color: colors.text.primary, textAlign: 'center' },
  subtitle: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center' },
  badges: { alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.md },
});
