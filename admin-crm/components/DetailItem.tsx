import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from './AppText';
import { useStyles, useTheme } from '../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../constants/theme';

export type DetailTone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'purple' | 'neutral';

export type DetailItemProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  /** Tints the value. Reserve it for state — an amount owed, a draft, a failure. */
  valueTone?: DetailTone;
  /** A second, quieter line under the value. */
  caption?: React.ReactNode;
  children: React.ReactNode;
};

/**
 * One icon, label and value in a `DetailGrid`. The icon is neutral: a grid of six
 * differently tinted badges said nothing, because the tints followed the field
 * order rather than the data. Colour belongs on the value, and only when the
 * value is a state.
 */
export function DetailItem({ icon, label, valueTone, caption, children }: DetailItemProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.item}>
      <View style={styles.icon}>
        <Ionicons name={icon} size={16} color={colors.text.muted} />
      </View>
      <View style={styles.body}>
        <AppText style={styles.label}>{label}</AppText>
        <AppText style={[styles.value, valueTone ? { color: valueTone === 'neutral' ? colors.text.secondary : colors[valueTone] } : null]}>{children}</AppText>
        {caption ? <AppText style={styles.caption}>{caption}</AppText> : null}
      </View>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  icon: { width: 36, height: 36, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  label: { ...Typography.caption, color: colors.text.muted },
  value: { ...Typography.body, color: colors.text.primary },
  caption: { ...Typography.caption, color: colors.text.secondary, marginTop: 2 },
});
