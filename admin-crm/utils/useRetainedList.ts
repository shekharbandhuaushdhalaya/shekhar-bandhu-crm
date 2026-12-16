import { useCallback, useRef, useState } from 'react';
import { api } from './api';
import { messageOf } from './errorMessage';
import { useInfiniteScrollTrigger } from './useInfiniteScrollTrigger';
import { useLatestRef } from './useLatestRef';
import { useRetainedQuery } from './useRetainedQuery';

export type ListPage<T, E extends object = Record<string, never>> = {
  data: T[];
  page: number;
  totalPages: number;
  /** Whatever else the page carried — a summary bar, a totals row, the pickers behind it.
   *  Later pages may carry only some of it, so the fields stay optional. */
  extras?: Partial<E>;
};

type ListSnapshot<T, E extends object> = {
  rows: T[];
  page: number;
  totalPages: number;
  /** Whatever else the page carried — a summary bar, a totals row. */
  extras: Partial<E>;
};

function splitPage<T, E extends object>(payload: ListPage<T, E>): ListSnapshot<T, E> {
  return { rows: payload.data, page: payload.page, totalPages: payload.totalPages, extras: payload.extras ?? ({} as Partial<E>) };
}

const defaultKeyOf = (row: unknown): string => {
  if (!row || typeof row !== 'object') return '';
  const candidate = row as { _id?: string; id?: string };
  return candidate._id || candidate.id || '';
};

/**
 * A paginated list that behaves like `useRetainedQuery`: the pages read so far survive a
 * remount, focus refetches page one, and scrolling appends. Rows are de-duplicated by
 * `keyOf` so a record that moved between pages is not drawn twice.
 */
export function useRetainedList<T, E extends object = Record<string, never>>(
  key: string,
  fetchPage: (page: number) => Promise<ListPage<T, E>>,
  fallbackMessage: string,
  keyOf: (row: T) => string = defaultKeyOf as (row: T) => string,
) {
  const { data, error, loading, reload, patch } = useRetainedQuery<ListSnapshot<T, E>>(
    key,
    async () => splitPage(await fetchPage(1)),
    fallbackMessage,
  );
  const fetchRef = useLatestRef(fetchPage);
  const keyOfRef = useLatestRef(keyOf);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef(false);

  const hasMore = data ? data.page < data.totalPages : false;

  const loadMore = useCallback(async () => {
    if (!data || inFlight.current || data.page >= data.totalPages) return;
    inFlight.current = true;
    setLoadingMore(true);
    setMoreError('');
    try {
      const next = splitPage(await fetchRef.current(data.page + 1));
      const seen = new Set(data.rows.map(keyOfRef.current).filter(Boolean));
      const appended = seen.size === 0 ? next.rows : next.rows.filter(row => !seen.has(keyOfRef.current(row)));
      patch({
        rows: [...data.rows, ...appended],
        page: next.page,
        totalPages: next.totalPages,
        extras: { ...data.extras, ...next.extras },
      });
    } catch (err) {
      setMoreError(messageOf(err, fallbackMessage));
    } finally {
      inFlight.current = false;
      setLoadingMore(false);
    }
  }, [data, fallbackMessage, fetchRef, keyOfRef, patch]);

  const loadMoreOnScroll = useInfiniteScrollTrigger(loadMore, loading || loadingMore, hasMore);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setMoreError('');
    api.clearCache();
    try {
      await reload();
    } finally {
      setRefreshing(false);
    }
  }, [reload]);

  /** Rewrite the rows already on screen without a request, after a local edit or delete. */
  const replaceRows = useCallback((rows: T[]) => {
    if (data) patch({ ...data, rows });
  }, [data, patch]);

  return {
    rows: data?.rows ?? [],
    extras: data?.extras ?? ({} as Partial<E>),
    loading,
    loadingMore,
    hasMore,
    error: error || moreError,
    refreshing,
    reload,
    refresh,
    loadMore,
    loadMoreOnScroll,
    replaceRows,
  };
}
