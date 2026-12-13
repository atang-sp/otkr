import { useCallback, useMemo, useState } from 'react';
import { useQuery, type UseQueryOptions } from './useQuery';
import { getQuerySnapshot, setQueryData } from '../utils/query-cache';

export interface QueryPage<T, Cursor> {
  items: T[];
  cursor: Cursor | null;
  hasMore: boolean;
}

/**
 * First-page query plus pages appended on top of it.
 *
 * Appended pages remember which first-page object they extend, so a refreshed
 * or rehydrated first page drops them automatically — same rule the feed uses.
 */
export function useInfiniteQuery<T extends { id: string }, Cursor>(
  key: string | null,
  load: (cursor: Cursor | null) => Promise<QueryPage<T, Cursor>>,
  options: UseQueryOptions = {},
) {
  const query = useQuery(key, () => load(null), options);
  const [appended, setAppended] = useState<{
    anchor: unknown;
    items: T[];
    cursor: Cursor | null;
    hasMore: boolean;
  } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);

  const older = appended && appended.anchor === query.data ? appended : null;
  const cursor = older ? older.cursor : query.data?.cursor ?? null;
  const hasMore = older ? older.hasMore : query.data?.hasMore ?? false;

  const items = useMemo<T[]>(() => {
    const first = query.data?.items ?? [];
    if (!older?.items.length) return first;
    const seen = new Set(first.map(item => item.id));
    return [...first, ...older.items.filter(item => !seen.has(item.id))];
  }, [query.data, older]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !cursor || !hasMore || !key) return;
    setLoadingMore(true);
    try {
      const page = await load(cursor);
      const previous = older?.items ?? [];
      const seen = new Set([...(query.data?.items ?? []), ...previous].map(item => item.id));
      setAppended({
        anchor: query.data,
        items: [...previous, ...page.items.filter(item => !seen.has(item.id))],
        cursor: page.cursor,
        hasMore: page.hasMore,
      });
      setMoreError(null);
    } catch (error) {
      setMoreError(error);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, hasMore, key, load, loadingMore, older, query.data]);

  const updateAllItems = useCallback((updater: (items: T[]) => T[]) => {
    if (!key) return;
    const current = getQuerySnapshot<QueryPage<T, Cursor>>(key).value;
    const next = current ? { ...current, items: updater(current.items) } : undefined;
    setAppended(previous => {
      if (!previous) return previous;
      return {
        ...previous,
        anchor: next && previous.anchor === current ? next : previous.anchor,
        items: updater(previous.items),
      };
    });
    if (next) setQueryData(key, next);
  }, [key]);

  return {
    ...query,
    items,
    hasMore,
    loadMore,
    loadingMore,
    moreError,
    updateAllItems,
  };
}
