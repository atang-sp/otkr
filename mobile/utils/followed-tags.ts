import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  followedTagsStorageKey,
  parseFollowedTags,
  toggleFollowedTagInList,
} from './followed-tags-model';

const cache = new Map<string, string[]>();
const listeners = new Map<string, Set<() => void>>();
const EMPTY: string[] = [];

function notify(userId: string) {
  for (const listener of listeners.get(userId) ?? []) listener();
}

export function peekFollowedTags(userId: string | null | undefined): string[] {
  if (!userId) return EMPTY;
  return cache.get(userId) ?? EMPTY;
}

export function subscribeFollowedTags(userId: string, listener: () => void) {
  const set = listeners.get(userId) ?? new Set<() => void>();
  set.add(listener);
  listeners.set(userId, set);
  return () => {
    set.delete(listener);
    if (!set.size) listeners.delete(userId);
  };
}

export async function loadFollowedTags(userId: string): Promise<string[]> {
  if (!userId) return [];
  let tags: string[] = [];
  try {
    tags = parseFollowedTags(await AsyncStorage.getItem(followedTagsStorageKey(userId)));
  } catch {
    tags = [];
  }
  cache.set(userId, tags);
  notify(userId);
  return tags;
}

export async function toggleFollowedTag(userId: string, tag: string): Promise<string[]> {
  if (!userId) return [];
  const current = cache.get(userId) ?? await loadFollowedTags(userId);
  const next = toggleFollowedTagInList(current, tag);
  cache.set(userId, next);
  await AsyncStorage.setItem(followedTagsStorageKey(userId), JSON.stringify(next)).catch(() => undefined);
  notify(userId);
  return next;
}
