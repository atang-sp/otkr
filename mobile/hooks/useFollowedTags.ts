import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  loadFollowedTags,
  peekFollowedTags,
  subscribeFollowedTags,
  toggleFollowedTag,
} from '../utils/followed-tags';

const EMPTY: string[] = [];

export function useFollowedTags(userId: string | null | undefined) {
  const subscribe = useCallback(
    (listener: () => void) => (userId ? subscribeFollowedTags(userId, listener) : () => {}),
    [userId],
  );
  const read = useCallback(() => (userId ? peekFollowedTags(userId) : EMPTY), [userId]);
  const tags = useSyncExternalStore(subscribe, read, read);

  useEffect(() => {
    if (!userId) return;
    void loadFollowedTags(userId);
  }, [userId]);

  const toggleFollow = useCallback(async (tag: string) => {
    if (!userId) return [];
    return toggleFollowedTag(userId, tag);
  }, [userId]);

  return { tags, toggleFollow };
}
