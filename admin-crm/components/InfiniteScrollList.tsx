import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, FlatList, FlatListProps, Text, View } from 'react-native';
import { Typography } from '../constants/theme';
import { useTheme } from '../utils/themeContext';

export type InfiniteScrollListProps<T> = Omit<FlatListProps<T>, 'onEndReached' | 'ListFooterComponent'> & {
  onLoadMore?: () => void;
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
  isLoadingMore = false,
  loadingMessage = 'Loading more…',
  loadMoreThreshold = 0.45,
  ListFooterComponent,
  ...listProps
}: InfiniteScrollListProps<T>) {
  const { colors } = useTheme();
  const loadMoreLock = useRef(false);
  const loadMoreStarted = useRef(false);
  useEffect(() => {
    if (isLoadingMore) loadMoreStarted.current = true;
    else if (loadMoreStarted.current) {
      loadMoreLock.current = false;
      loadMoreStarted.current = false;
    }
  }, [isLoadingMore]);
  const footer = isLoadingMore ? (
    <View style={{ padding: 14, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      <ActivityIndicator size="small" color={colors.primary} />
      <Text style={{ ...Typography.caption, color: colors.text.muted }}>{loadingMessage}</Text>
    </View>
  ) : null;

  return (
    <FlatList<T>
      {...listProps}
      onEndReached={() => {
        if (!onLoadMore || isLoadingMore || loadMoreLock.current) return;
        loadMoreLock.current = true;
        onLoadMore();
      }}
      onEndReachedThreshold={loadMoreThreshold}
      ListFooterComponent={footer || ListFooterComponent || null}
    />
  );
}
