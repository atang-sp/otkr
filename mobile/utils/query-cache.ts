/**
 * Minimal read-through cache shared by every screen.
 *
 * Screens used to re-fetch on each focus with their own loading/error/refs
 * bookkeeping. This module keeps one entry per key so that:
 *   - a warm key renders immediately (no spinner, no request)
 *   - concurrent reads of the same key share one in-flight request
 *   - a stale key revalidates underneath the data already on screen
 *
 * Entries expose immutable snapshots, so `useQuery` can read them through
 * `useSyncExternalStore` instead of copying response data into component state.
 */

export const DEFAULT_STALE_TIME = 30_000;
/** Upper bound on cached keys so long sessions do not grow without limit. */
export const MAX_QUERY_ENTRIES = 200;

export interface QuerySnapshot<T> {
  value?: T;
  error: unknown;
  /** A request for this key is in flight. */
  pending: boolean;
  /** When `value` was last confirmed by a request; 0 means stale. */
  updatedAt: number;
}

interface QueryEntry<T> {
  snapshot: QuerySnapshot<T>;
  promise?: Promise<T>;
}

const EMPTY: QuerySnapshot<never> = Object.freeze({ value: undefined, error: null, pending: false, updatedAt: 0 });

const store = new Map<string, QueryEntry<unknown>>();
const listeners = new Map<string, Set<() => void>>();

function notify(key: string) {
  for (const listener of listeners.get(key) ?? []) listener();
}

function evictOverflow(protectedKey?: string) {
  if (store.size <= MAX_QUERY_ENTRIES) return;
  const candidates = [...store.entries()]
    .filter(([key, entry]) => key !== protectedKey && !entry.promise && !(listeners.get(key)?.size))
    .sort((a, b) => a[1].snapshot.updatedAt - b[1].snapshot.updatedAt);
  for (const [key] of candidates) {
    if (store.size <= MAX_QUERY_ENTRIES) break;
    store.delete(key);
  }
}

function entryFor(key: string): QueryEntry<unknown> {
  const existing = store.get(key);
  if (existing) return existing;
  const created: QueryEntry<unknown> = { snapshot: EMPTY };
  store.set(key, created);
  evictOverflow(key);
  return created;
}

export function getQuerySnapshot<T>(key: string | null): QuerySnapshot<T> {
  if (!key) return EMPTY as QuerySnapshot<T>;
  return (store.get(key)?.snapshot ?? EMPTY) as QuerySnapshot<T>;
}

export function peekQuery<T>(key: string): T | undefined {
  return getQuerySnapshot<T>(key).value;
}

export function isQueryStale(key: string, staleTime = DEFAULT_STALE_TIME): boolean {
  const snapshot = getQuerySnapshot(key);
  if (snapshot.value === undefined) return true;
  return Date.now() - snapshot.updatedAt >= staleTime;
}

/** A disabled query (`key === null`) is idle, not loading. */
export function isQueryLoading(key: string | null, snapshot: QuerySnapshot<unknown>): boolean {
  return key !== null && snapshot.value === undefined && !snapshot.error;
}

/** Seed or replace a cached value without a request (optimistic updates). */
export function setQueryData<T>(key: string, value: T) {
  const entry = entryFor(key);
  entry.snapshot = { value, error: null, pending: Boolean(entry.promise), updatedAt: Date.now() };
  notify(key);
}

/** Keep cached values but let the next focus/pull refresh them. */
export function invalidateQueries(prefix = '') {
  for (const [key, entry] of store) {
    if (!key.startsWith(prefix)) continue;
    entry.snapshot = { ...entry.snapshot, updatedAt: 0 };
    notify(key);
  }
}

/** Forget cached values entirely (sign-out, account switch). */
export function clearQueries(prefix = '') {
  for (const key of [...store.keys()]) {
    if (!key.startsWith(prefix)) continue;
    store.delete(key);
    notify(key);
  }
}

export function subscribeQuery(key: string, listener: () => void) {
  const set = listeners.get(key) ?? new Set<() => void>();
  set.add(listener);
  listeners.set(key, set);
  return () => {
    set.delete(listener);
    if (!set.size) listeners.delete(key);
  };
}

/**
 * Read `key`, reusing a fresh value or an in-flight request.
 * `force` revalidates even when the entry is still fresh (pull to refresh).
 */
export function fetchQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: { staleTime?: number; force?: boolean } = {},
): Promise<T> {
  const entry = entryFor(key) as QueryEntry<T>;
  if (entry.promise) return entry.promise;
  if (!options.force && !isQueryStale(key, options.staleTime)) return Promise.resolve(entry.snapshot.value as T);

  const request = fetcher().then(
    value => {
      if (store.get(key) === entry) {
        entry.promise = undefined;
        entry.snapshot = { value, error: null, pending: false, updatedAt: Date.now() };
        notify(key);
      }
      return value;
    },
    error => {
      if (store.get(key) === entry) {
        entry.promise = undefined;
        // Keep whatever was shown before; the caller decides how to present this.
        entry.snapshot = { ...entry.snapshot, error, pending: false, updatedAt: 0 };
        notify(key);
      }
      throw error;
    },
  );
  entry.promise = request;
  if (!entry.snapshot.pending) {
    entry.snapshot = { ...entry.snapshot, pending: true };
    notify(key);
  }
  return request;
}
