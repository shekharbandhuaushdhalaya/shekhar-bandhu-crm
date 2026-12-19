import { EmptyState } from './WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import React, { useCallback, memo } from 'react';
import { View, StyleSheet, FlatList, ScrollView, RefreshControl, ViewStyle, TextStyle, DimensionValue, StyleProp, useWindowDimensions } from 'react-native';
import { useTheme, useStyles } from '../utils/themeContext';
import { NumericText, Radius, Spacing, Typography, LightColors } from '../constants/theme';
import { TableSkeleton } from './TableSkeleton';
import { useInfiniteScrollTrigger } from '../utils/useInfiniteScrollTrigger';

export interface Column<T> {
  key: string;
  title: string;
  flex?: number;
  width?: DimensionValue;
  align?: 'left' | 'center' | 'right';
  render?: (item: T) => React.ReactNode;
  hideOnMobile?: boolean;
  /** Hidden below 1100px so a tablet keeps the columns that carry the decision. */
  priority?: 'primary' | 'secondary';
}

interface DataTableProps<T> {
  data: T[];
  columns?: Column<T>[];
  renderTableHeader?: () => React.ReactElement;
  renderTableRow?: (item: T, index: number) => React.ReactElement;
  renderMobileCard?: (item: T, index: number) => React.ReactElement;
  minWidth?: number;
  embedded?: boolean;
  keyExtractor: (item: T, index: number) => string;
  isLoading?: boolean;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  ListEmptyComponent?: React.ComponentType<object> | React.ReactElement | null;
  onRowPress?: (item: T) => void;
  rowStyle?: ViewStyle | ((item: T) => ViewStyle);
  headerStyle?: ViewStyle;
  headerTextStyle?: TextStyle;
  containerStyle?: ViewStyle;
  
  // Lazy Loading Props
  onLoadMore?: () => void | Promise<unknown>;
  isLoadingMore?: boolean;
  hasMore?: boolean;

  // Empty State Action
  emptyStateActionLabel?: string;
  onEmptyStateAction?: () => void;
}

function DataTableInner<T>({
  data,
  columns = [],
  renderTableHeader,
  renderTableRow,
  renderMobileCard,
  minWidth = 800,
  embedded = false,
  keyExtractor,
  isLoading = false,
  isRefreshing = false,
  onRefresh,
  ListEmptyComponent,
  onRowPress,
  rowStyle,
  headerStyle,
  headerTextStyle,
  containerStyle,
  onLoadMore,
  isLoadingMore = false,
  hasMore = true,
  emptyStateActionLabel,
  onEmptyStateAction,
}: DataTableProps<T>) {
  const { colors, density } = useTheme();
  const styles = useStyles(createStyles);
  const { width } = useWindowDimensions();
  const handleLoadMore = useInfiniteScrollTrigger(onLoadMore, isLoadingMore || isLoading, hasMore);
  const isMobile = width < 768;
  const isTablet = width < 1100;

  const visibleColumns = React.useMemo(() => {
    if (isMobile) return columns.filter(col => !col.hideOnMobile);
    if (isTablet) return columns.filter(col => col.priority !== 'secondary');
    return columns;
  }, [columns, isMobile, isTablet]);

  const useCardLayout = isMobile && (!!renderMobileCard || (visibleColumns && visibleColumns.length > 0));

  const renderHeader = useCallback(() => {
    if (useCardLayout) return null;
    return renderTableHeader ? (
    <View style={styles.customHeader}>{renderTableHeader()}</View>
  ) : (
    <View style={[styles.headerRow, headerStyle]}>
      {visibleColumns.map((col) => (
        <View
          key={col.key}
          style={[
            styles.cell,
            col.flex ? { flex: col.flex } : { width: col.width },
            col.align === 'center' ? { alignItems: 'center' } : col.align === 'right' ? { alignItems: 'flex-end' } : { alignItems: 'flex-start' },
          ]}
        >
          <Text style={[styles.headerText, headerTextStyle]}>
            {col.title}
          </Text>
        </View>
      ))}
    </View>
  );
  }, [visibleColumns, styles, headerStyle, headerTextStyle, renderTableHeader, useCardLayout]);

  const renderRow = useCallback(({ item, index }: { item: T; index: number }) => {
    if (renderTableRow && !useCardLayout) {
      const row = renderTableRow(item, index);
      const styled = row as React.ReactElement<{ style?: StyleProp<ViewStyle> }>;
      return React.cloneElement(styled, { style: [styled.props.style, { backgroundColor: colors.bg.card, borderBottomColor: colors.border }] });
    }
    const customRowStyle = typeof rowStyle === 'function' ? rowStyle(item) : rowStyle;

    if (useCardLayout) {
      if (renderMobileCard) {
        const cardStyles = [
          { 
            backgroundColor: colors.bg.card, 
            borderRadius: Radius.md, 
            borderWidth: 1, 
            borderColor: colors.border,
            marginHorizontal: Spacing.lg, 
            marginTop: index === 0 ? Spacing.sm : Spacing.xs,
            marginBottom: Spacing.sm,
            overflow: 'hidden' as const
          },
          customRowStyle
        ];
        
        if (onRowPress) {
          return (
            <TouchableOpacity style={cardStyles} onPress={() => onRowPress(item)} activeOpacity={0.7}>
              {renderMobileCard(item, index)}
            </TouchableOpacity>
          );
        }
        return <View style={cardStyles}>{renderMobileCard(item, index)}</View>;
      }

      const cardContent = (
        <View style={styles.cardBody}>
          {visibleColumns.map((col) => {
            const val = col.render ? col.render(item) : (
              <Text style={[styles.cardValue, col.align === 'right' ? NumericText : null]}>
                {String((item as Record<string, unknown>)[col.key] ?? '')}
              </Text>
            );
            return (
              <View key={`${keyExtractor(item, index)}-${col.key}`} style={styles.cardField}>
                <Text style={col.title ? styles.cardLabel : styles.cardLabelHidden}>{col.title || ' '}</Text>
                <View style={styles.cardValueCell}>
                  {val}
                </View>
              </View>
            );
          })}
        </View>
      );

      const cardStyles = [
        { 
          backgroundColor: colors.bg.card, 
          borderRadius: Radius.md, 
          borderWidth: 1, 
          borderColor: colors.border,
          marginHorizontal: Spacing.lg, 
          marginTop: index === 0 ? Spacing.sm : Spacing.xs,
          marginBottom: Spacing.sm,
          overflow: 'hidden' as const,
        },
        customRowStyle
      ];

      if (onRowPress) {
        return (
          <TouchableOpacity style={cardStyles} onPress={() => onRowPress(item)} activeOpacity={0.7}>
            {cardContent}
          </TouchableOpacity>
        );
      }
      return <View style={cardStyles}>{cardContent}</View>;
    }

    const rowContent = (
      <>
        {visibleColumns.map((col) => (
          <View
            key={`${keyExtractor(item, index)}-${col.key}`}
            style={[
              styles.cell,
              col.flex ? { flex: col.flex } : { width: col.width },
              col.align === 'center' ? { alignItems: 'center' } : col.align === 'right' ? { alignItems: 'flex-end' } : { alignItems: 'flex-start' },
            ]}
          >
            {col.render ? (
              col.render(item)
            ) : (
              <Text style={[styles.cellText, col.align === 'right' && styles.cellTextNumeric]} numberOfLines={1}>
                {String((item as Record<string, unknown>)[col.key] ?? '')}
              </Text>
            )}
          </View>
        ))}
      </>
    );

    const rowStyles = [
      styles.row,
      density === 'compact' && styles.compactRow,
      { borderBottomColor: colors.border, backgroundColor: colors.bg.card },
      customRowStyle
    ];

    if (onRowPress) {
      return (
        <TouchableOpacity
          style={rowStyles}
          onPress={() => onRowPress(item)}
          activeOpacity={0.7}
        >
          {rowContent}
        </TouchableOpacity>
      );
    }

    return (
      <View style={rowStyles}>
        {rowContent}
      </View>
    );
  }, [visibleColumns, colors, density, styles, keyExtractor, rowStyle, renderTableRow, onRowPress, useCardLayout, renderMobileCard]);

  const renderFooter = useCallback(() => {
    if (!isLoadingMore) return null;
    return (
      <View style={styles.footer}>
        <Text style={styles.footerText}>Loading more...</Text>
      </View>
    );
  }, [isLoadingMore, styles]);

  if (isLoading && !isRefreshing) {
    return <TableSkeleton columns={visibleColumns.length} rows={8} />;
  }

  const listProps = {
    data,
    keyExtractor,
    ListHeaderComponent: renderHeader,
    stickyHeaderIndices: useCardLayout ? undefined : [0],
    renderItem: renderRow,
    contentContainerStyle: data.length === 0 ? { flex: 1 } : (useCardLayout ? { paddingBottom: Spacing.xxxl } : undefined),
    ListEmptyComponent: ListEmptyComponent || <EmptyState title="No records to display" message="Try adjusting your filters or add your first record." actionLabel={emptyStateActionLabel} onAction={onEmptyStateAction} />,
    refreshControl: onRefresh ? <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.primary} /> : undefined,
    onEndReached: handleLoadMore,
    onEndReachedThreshold: 0.45,
    initialNumToRender: 12,
    maxToRenderPerBatch: 10,
    updateCellsBatchingPeriod: 50,
    windowSize: 7,
    keyboardShouldPersistTaps: "handled" as const,
    ListFooterComponent: renderFooter,
  };

  // Embedded means "inside a page that already scrolls": the table takes its content height and
  // leaves the vertical scrolling to the parent, so a detail table never grows a second scrollbar.
  const listComponent = embedded ? <FlatList {...listProps} scrollEnabled={false} /> : <FlatList {...listProps} />;

  return (
    <View style={[
      styles.container, 
      { backgroundColor: useCardLayout ? 'transparent' : colors.bg.card, borderColor: 'transparent' },
      embedded && { flex: 0, minHeight: data.length === 0 ? 240 : undefined }, 
      containerStyle
    ]}>
      {useCardLayout ? listComponent : (
        <ScrollView horizontal showsHorizontalScrollIndicator={true} style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          <View style={[styles.minWidthFill, { minWidth }]}>
            {listComponent}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

// Wrap with React.memo to prevent unnecessary re-renders when parent state changes
export const DataTable = memo(DataTableInner) as typeof DataTableInner;

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: {
    flex: 1,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
    overflow: 'hidden' as const,
  },
  customHeader: { backgroundColor: colors.bg.primary, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerRow: {
    flexDirection: 'row',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1,
    backgroundColor: colors.bg.primary,
    borderBottomColor: colors.border,
  },
  // Column titles are labels, not data: uppercase at caption size, muted, with enough
  // tracking to separate the words. The rows below carry the ink.
  headerText: { ...Typography.caption, color: colors.text.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  row: {
    flexDirection: 'row',
    minHeight: 44,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1,
  },
  compactRow: { paddingVertical: Spacing.xs },
  cellText: { ...Typography.bodySm, color: colors.text.primary },
  cellTextNumeric: NumericText,
  cell: {
    paddingHorizontal: Spacing.sm,
    justifyContent: 'center',
  },
  cardBody: { padding: Spacing.md, gap: Spacing.md },
  cardValue: { ...Typography.bodySm, color: colors.text.primary, textAlign: 'right' },
  cardField: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.md },
 cardLabel: { ...Typography.caption, color: colors.text.muted, flexShrink: 1 },
 cardLabelHidden: { ...Typography.caption, color: 'transparent', flexShrink: 1 },
  cardValueCell: { flex: 2, alignItems: 'flex-end' },
  footer: { padding: Spacing.xl, alignItems: 'center', justifyContent: 'center' },
  footerText: { ...Typography.bodySm, color: colors.text.secondary },
  scroll: { flex: 1 },
  scrollContent: { minWidth: '100%' },
  minWidthFill: { flex: 1 },
  paginationContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
  },
  pageBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
});
