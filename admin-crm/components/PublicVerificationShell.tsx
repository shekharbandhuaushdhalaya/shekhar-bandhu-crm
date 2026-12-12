import React from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { AppText as Text } from './AppText';
import { useStyles, useTheme } from '../utils/themeContext';
import { createStyles } from './publicVerificationStyles';
import { withAlpha } from '../constants/theme';

type Props = {
  brand: string;
  title: string;
  subtitle: string;
  loading: boolean;
  error?: string;
  children: React.ReactNode;
};

export function PublicVerificationShell({ brand, title, subtitle, loading, error, children }: Props) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.pageContent}>
      <View style={styles.document}>
        <View style={styles.header}>
          <Text style={styles.brand}>{brand}</Text>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </View>

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : error ? (
          <View accessibilityRole="alert" style={styles.alert}>
            <Text style={styles.alertText}>{error}</Text>
          </View>
        ) : (
          children
        )}
      </View>
    </ScrollView>
  );
}

export function VerificationStatus({ label, message, note, color }: { label: string; message: string; note?: string | null; color: string }) {
  const styles = useStyles(createStyles);
  return (
    <View style={[styles.statusBanner, { borderColor: color, backgroundColor: withAlpha(color, 0.063) }]}>
      <Text style={[styles.statusLabel, { color }]}>{label}</Text>
      <Text style={styles.statusMessage}>{message}</Text>
      {note ? <Text style={styles.statusNote}>{note}</Text> : null}
    </View>
  );
}

export function VerificationSection({ title, children }: { title: string; children: React.ReactNode }) {
  const styles = useStyles(createStyles);
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

export function VerificationField({ label, value, strong = true }: { label: string; value?: React.ReactNode; strong?: boolean }) {
  const styles = useStyles(createStyles);
  if (value === null || value === undefined || value === '') return null;
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={strong ? styles.fieldValueStrong : styles.fieldValue}>{value}</Text>
    </View>
  );
}

export function VerificationParagraph({ text, muted = false }: { text: string; muted?: boolean }) {
  const styles = useStyles(createStyles);
  return <Text style={muted ? styles.paragraphMuted : styles.paragraph}>{text}</Text>;
}

export function VerificationFootnote({ text }: { text: string }) {
  const styles = useStyles(createStyles);
  return <Text style={styles.footnote}>{text}</Text>;
}
