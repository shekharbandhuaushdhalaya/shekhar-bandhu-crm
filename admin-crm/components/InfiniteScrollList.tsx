import React from 'react';
import { useInfiniteScrollTrigger } from '../utils/useInfiniteScrollTrigger';
import { ActivityIndicator, FlatList, FlatListProps, Text, View } from 'react-native';
import { Typography } from '../constants/theme';
import { useTheme } from '../utils/themeContext';

export type InfiniteScrollListProps<T> = Omit<FlatListProps<T>, 'onEndReached' | 'ListFooterComponent'> & {
  onLoadMore?: () => void | Promise<unknown>;
  hasMore?: boolean;
  isLoading?: boolean;
  isLoadingMore?: boolean;
  loadingMessage?: string;
  loadMoreThreshold?: number;
  ListFooterComponent?: FlatListProps<T>['ListFooterComponent'];
};

/**
 * Standard card/list pagination. The parent owns fetching and page state;
 * this component consistently triggers the next page near the list end and
 * presents a compact loading footer.
 */
export function InfiniteScrollList<T>({
  onLoadMore,
  hasMore = true,
  isLoading = false,
  isLoadingMore = false,
  loadingMessage = 'Loading more…',
  loadMoreThreshold = 0.45,
  ListFooterComponent,
  ...listProps
}: InfiniteScrollListProps<T>) {
  const { colors } = useTheme();
  const handleLoadMore = useInfiniteScrollTrigger(onLoadMore, isLoadingMore || isLoading, hasMore);
  const footer = isLoadingMore ? (
    <View style={{ padding: 14, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      <ActivityIndicator size="small" color={colors.primary} />
      <Text style={{ ...Typography.caption, color: colors.text.muted }}>{loadingMessage}</Text>
    </View>
  ) : null;

  return (
    <FlatList<T>
      {...listProps}
      onEndReached={handleLoadMore}
      onEndReachedThreshold={loadMoreThreshold}
      ListFooterComponent={footer || ListFooterComponent || null}
    />
  );
}
