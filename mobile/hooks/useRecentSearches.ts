import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  addRecentSearch,
  clearRecentSearches,
  loadRecentSearches,
  peekRecentSearches,
  subscribeRecentSearches,
} from '../utils/recent-searches';

const EMPTY: string[] = [];

export function useRecentSearches(userId: string | null | undefined) {
  const subscribe = useCallback(
    (listener: () => void) => (userId ? subscribeRecentSearches(userId, listener) : () => {}),
    [userId],
  );
  const read = useCallback(() => (userId ? peekRecentSearches(userId) : EMPTY), [userId]);
  const searches = useSyncExternalStore(subscribe, read, read);

  useEffect(() => {
    if (!userId) return;
    void loadRecentSearches(userId);
  }, [userId]);

  const add = useCallback(async (query: string) => {
    if (!userId) return [];
    return addRecentSearch(userId, query);
  }, [userId]);

  const clear = useCallback(async () => {
    if (!userId) return [];
    return clearRecentSearches(userId);
  }, [userId]);

  return { searches, add, clear };
}
