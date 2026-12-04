import { useCallback, useEffect, useRef } from 'react';

/**
 * Shared end-of-list request guard used by all paginated list surfaces.
 * The parent owns page state and data fetching; this hook prevents repeated
 * end-reached events from scheduling duplicate requests.
 */
export function useInfiniteScrollTrigger(
  onLoadMore?: () => void | Promise<unknown>,
  isLoadingMore = false,
  hasMore = true,
) {
  const requestLock = useRef(false);
  const requestStarted = useRef(false);

  useEffect(() => {
    if (isLoadingMore) {
      requestStarted.current = true;
    } else if (requestStarted.current) {
      requestLock.current = false;
      requestStarted.current = false;
    }
  }, [isLoadingMore]);

  return useCallback(() => {
    if (!onLoadMore || !hasMore || isLoadingMore || requestLock.current) return;
    requestLock.current = true;
    try {
      const request = onLoadMore();
      if (request && typeof request.then === 'function') {
        request.then(
          () => { requestLock.current = false; requestStarted.current = false; },
          () => { requestLock.current = false; requestStarted.current = false; },
        );
      }
    } catch (error) {
      requestLock.current = false;
      requestStarted.current = false;
      throw error;
    }
  }, [onLoadMore, isLoadingMore, hasMore]);
}