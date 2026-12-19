import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Skeleton } from './Skeleton';
import { useTheme } from '../utils/themeContext';
import { Spacing, Radius } from '../constants/theme';

interface TableSkeletonProps {
  rows?: number;
  columns?: number;
}

export function TableSkeleton({ rows = 6, columns = 4 }: TableSkeletonProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.bg.card, borderColor: colors.border }]}>
      {/* Table Header Skeleton */}
      <View style={[styles.headerRow, { borderBottomColor: colors.border, backgroundColor: colors.bg.secondary }]}>
        {Array.from({ length: columns }).map((_, colIdx) => (
          <View key={`header-${colIdx}`} style={styles.cell}>
            <Skeleton width={`${Math.max(40, 100 - colIdx * 15)}%`} height={16} borderRadius={4} />
          </View>
        ))}
      </View>

      {/* Table Body Skeleton */}
      <ScrollView style={styles.bodyScroll} showsVerticalScrollIndicator={false}>
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <View 
            key={`row-${rowIdx}`} 
            style={[
              styles.row, 
              { borderBottomColor: colors.border }
            ]}
          >
            {Array.from({ length: columns }).map((_, colIdx) => (
              <View key={`cell-${rowIdx}-${colIdx}`} style={styles.cell}>
                <Skeleton 
                  width={colIdx === 0 ? 32 : `${Math.max(30, 90 - colIdx * 10)}%`} 
                  height={colIdx === 0 ? 32 : 14} 
                  borderRadius={colIdx === 0 ? 16 : 4} 
                />
                {colIdx > 0 && (rowIdx + colIdx) % 2 === 0 && (
                  <Skeleton width="40%" height={10} borderRadius={2} style={styles.sublineSkeleton} />
                )}
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bodyScroll: { flex: 1 },
  sublineSkeleton: { marginTop: Spacing.sm },
  container: {
    flex: 1,
    borderRadius: Radius.md,
    borderWidth: 1,
    overflow: 'hidden',
    margin: Spacing.xxl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1,
  },
  cell: {
    flex: 1,
    paddingHorizontal: Spacing.sm,
    justifyContent: 'center',
  }
});
