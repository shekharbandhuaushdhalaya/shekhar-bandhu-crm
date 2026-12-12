import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Skeleton } from './Skeleton';
import { TableSkeleton } from './TableSkeleton';
import { useTheme } from '../utils/themeContext';
import { Spacing } from '../constants/theme';

export function RouteLoadingSkeleton() {
  const { colors } = useTheme();

  return (
    <View
      style={[styles.container, { backgroundColor: colors.bg.primary }]}
      accessibilityRole="progressbar"
      accessibilityLabel="Loading workspace"
      accessibilityState={{ busy: true }}
    >
      <View style={styles.heading}>
        <Skeleton width={176} height={22} />
        <Skeleton width="56%" height={13} style={styles.subtitle} />
      </View>
      <View style={styles.metrics}>
        <Skeleton width="23%" height={66} />
        <Skeleton width="23%" height={66} />
        <Skeleton width="23%" height={66} />
        <Skeleton width="23%" height={66} />
      </View>
      <TableSkeleton rows={5} columns={4} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0, padding: Spacing.lg },
  heading: { gap: Spacing.sm, marginBottom: Spacing.xxl },
  subtitle: { marginTop: 2 },
  metrics: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm, marginBottom: Spacing.lg },
});
