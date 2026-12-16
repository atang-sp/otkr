import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  addRecentSearchToList,
  parseRecentSearches,
  recentSearchesStorageKey,
} from './recent-searches-model';

const cache = new Map<string, string[]>();
const listeners = new Map<string, Set<() => void>>();
const EMPTY: string[] = [];

function notify(userId: string) {
  for (const listener of listeners.get(userId) ?? []) listener();
}

export function peekRecentSearches(userId: string | null | undefined): string[] {
  if (!userId) return EMPTY;
  return cache.get(userId) ?? EMPTY;
}

export function subscribeRecentSearches(userId: string, listener: () => void) {
  const set = listeners.get(userId) ?? new Set<() => void>();
  set.add(listener);
  listeners.set(userId, set);
  return () => {
    set.delete(listener);
    if (!set.size) listeners.delete(userId);
  };
}

export async function loadRecentSearches(userId: string): Promise<string[]> {
  if (!userId) return [];
  let searches: string[] = [];
  try {
    searches = parseRecentSearches(await AsyncStorage.getItem(recentSearchesStorageKey(userId)));
  } catch {
    searches = [];
  }
  cache.set(userId, searches);
  notify(userId);
  return searches;
}

export async function addRecentSearch(userId: string, query: string): Promise<string[]> {
  if (!userId) return [];
  const current = cache.get(userId) ?? await loadRecentSearches(userId);
  const next = addRecentSearchToList(current, query);
  cache.set(userId, next);
  await AsyncStorage.setItem(recentSearchesStorageKey(userId), JSON.stringify(next)).catch(() => undefined);
  notify(userId);
  return next;
}

export async function clearRecentSearches(userId: string): Promise<string[]> {
  if (!userId) return [];
  cache.set(userId, []);
  await AsyncStorage.removeItem(recentSearchesStorageKey(userId)).catch(() => undefined);
  notify(userId);
  return [];
}
