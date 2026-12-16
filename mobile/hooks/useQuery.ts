import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  DEFAULT_STALE_TIME,
  fetchQuery,
  getQuerySnapshot,
  isQueryLoading,
  isQueryStale,
  subscribeQuery,
} from '../utils/query-cache';

export interface UseQueryOptions {
  /** How long a cached value is served without a background refresh. */
  staleTime?: number;
}

export interface QueryResult<T> {
  data: T | undefined;
  error: unknown;
  /** Nothing to show yet, so the screen should render its first-load spinner. */
  loading: boolean;
  /** Cached data is on screen while it revalidates. */
  refreshing: boolean;
  /** Revalidate now, even if the entry is still fresh (pull to refresh). */
  refresh: () => Promise<void>;
  /** Revalidate only if the entry is stale (retry buttons). */
  revalidate: () => Promise<void>;
}

/**
 * Read `key` through the shared cache and revalidate it when the screen
 * regains focus. The key must encode every input of `fetcher` — that is what
 * makes one cache entry mean one specific page of data.
 *
 * Passing `null` disables the query (for example while the viewer is unknown).
 */
export function useQuery<T>(
  key: string | null,
  fetcher: () => Promise<T>,
  options: UseQueryOptions = {},
): QueryResult<T> {
  const staleTime = options.staleTime ?? DEFAULT_STALE_TIME;
  const fetcherRef = useRef(fetcher);
  const skipFocus = useRef(true);

  // Keep the latest fetcher without re-triggering the load effect: its inputs are
  // part of `key`, so a body change alone must not restart the request.
  useEffect(() => { fetcherRef.current = fetcher; });

  const subscribe = useCallback(
    (listener: () => void) => (key ? subscribeQuery(key, listener) : () => {}),
    [key],
  );
  const read = useCallback(() => getQuerySnapshot<T>(key), [key]);
  const snapshot = useSyncExternalStore(subscribe, read, read);

  const run = useCallback(async (targetKey: string | null, force: boolean) => {
    if (!targetKey) return;
    try {
      await fetchQuery(targetKey, () => fetcherRef.current(), { staleTime, force });
    } catch {
      // The snapshot carries the error; screens read it from `error`.
    }
  }, [staleTime]);

  // First render of a key (or a key that has nothing cached) fetches once.
  useEffect(() => {
    if (!key) return;
    if (getQuerySnapshot(key).value === undefined || isQueryStale(key, staleTime)) {
      void run(key, false);
    }
  }, [key, run, staleTime]);

  // Returning to a screen shows cached data instantly and only revalidates when
  // it went stale, instead of re-downloading the page on every focus.
  useFocusEffect(useCallback(() => {
    if (skipFocus.current) { skipFocus.current = false; return; }
    if (key && isQueryStale(key, staleTime)) void run(key, false);
  }, [key, run, staleTime]));

  return {
    data: snapshot.value,
    error: snapshot.error,
    loading: isQueryLoading(key, snapshot),
    refreshing: key !== null && snapshot.pending && snapshot.value !== undefined,
    refresh: useCallback(() => run(key, true), [key, run]),
    revalidate: useCallback(() => run(key, false), [key, run]),
  };
}
