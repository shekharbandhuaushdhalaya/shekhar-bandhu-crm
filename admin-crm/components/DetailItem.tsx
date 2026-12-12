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
  /** Tints the icon badge. */
  tone?: DetailTone;
  /** Tints the value; omit for body ink. */
  valueTone?: DetailTone;
  /** A second, quieter line under the value. */
  caption?: React.ReactNode;
  children: React.ReactNode;
};

/** One icon, label and value in a `DetailGrid`. */
export function DetailItem({ icon, label, tone = 'primary', valueTone, caption, children }: DetailItemProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const accent = tone === 'neutral' ? null : tone;
  const ink = accent ? colors[accent] : colors.text.secondary;
  const badge = accent ? colors[`${accent}Light`] : colors.bg.secondary;
  return (
    <View style={styles.item}>
      <View style={[styles.icon, { backgroundColor: badge }]}>
        <Ionicons name={icon} size={16} color={ink} />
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
  label: { ...Typography.caption, color: colors.text.muted, fontWeight: '600' },
  value: { ...Typography.body, color: colors.text.primary, fontWeight: '500' },
  caption: { ...Typography.caption, color: colors.text.secondary, marginTop: 2 },
});
