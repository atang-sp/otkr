import { expect, test } from 'bun:test';
import {
  DEFAULT_STALE_TIME,
  MAX_QUERY_ENTRIES,
  clearQueries,
  collectPersistedEntries,
  fetchQuery,
  hydrateQueryEntries,
  invalidatePostCaches,
  invalidateQueries,
  isQueryLoading,
  isQueryStale,
  peekQuery,
  setQueryData,
  subscribeQuery,
  subscribeQueryCacheChanges,
} from '../mobile/utils/query-cache';

test('a fresh entry is served from memory without calling the fetcher again', async () => {
  const key = 'fresh-entry';
  let calls = 0;
  const fetcher = async () => { calls += 1; return 'value'; };
  expect(await fetchQuery(key, fetcher, { force: true })).toBe('value');
  expect(await fetchQuery(key, fetcher)).toBe('value');
  expect(calls).toBe(1);
  expect(isQueryStale(key)).toBe(false);
  expect(isQueryStale(key, 0)).toBe(true);
  expect(DEFAULT_STALE_TIME).toBeGreaterThan(0);
});

test('concurrent readers of one key share a single in-flight request', async () => {
  const key = 'dedupe-entry';
  let calls = 0;
  let resolveRequest;
  const fetcher = () => { calls += 1; return new Promise(resolve => { resolveRequest = resolve; }); };
  const first = fetchQuery(key, fetcher, { force: true });
  const second = fetchQuery(key, fetcher, { force: true });
  expect(calls).toBe(1);
  resolveRequest('shared');
  expect(await first).toBe('shared');
  expect(await second).toBe('shared');
});

test('a stale entry keeps showing the old value until the refresh lands', async () => {
  const key = 'stale-entry';
  setQueryData(key, 'old');
  expect(peekQuery(key)).toBe('old');
  expect(isQueryStale(key)).toBe(false);
  let resolveRequest;
  const pending = fetchQuery(key, () => new Promise(resolve => { resolveRequest = resolve; }), { force: true });
  expect(peekQuery(key)).toBe('old');
  resolveRequest('new');
  await pending;
  expect(peekQuery(key)).toBe('new');
});

test('a failed request leaves the old value in place and the next read retries', async () => {
  const key = 'failing-entry';
  setQueryData(key, 'cached');
  let attempts = 0;
  const fetcher = async () => {
    attempts += 1;
    if (attempts === 1) throw new Error('network down');
    return 'recovered';
  };
  await expect(fetchQuery(key, fetcher, { force: true })).rejects.toThrow('network down');
  expect(peekQuery(key)).toBe('cached');
  expect(isQueryStale(key)).toBe(true);
  expect(await fetchQuery(key, fetcher)).toBe('recovered');
  expect(attempts).toBe(2);
});

test('invalidate keeps the value but forces the next read to revalidate', async () => {
  const key = 'invalidate-entry';
  setQueryData(key, 'first');
  let calls = 0;
  const fetcher = async () => { calls += 1; return 'second'; };
  invalidateQueries(key);
  expect(peekQuery(key)).toBe('first');
  expect(isQueryStale(key)).toBe(true);
  expect(await fetchQuery(key, fetcher)).toBe('second');
  expect(calls).toBe(1);
});

test('subscribers hear about writes and invalidation, and can unsubscribe', () => {
  const key = 'subscribed-entry';
  const seen = [];
  const unsubscribe = subscribeQuery(key, () => seen.push(peekQuery(key)));
  setQueryData(key, 'one');
  invalidateQueries(key);
  unsubscribe();
  setQueryData(key, 'two');
  expect(seen).toEqual(['one', 'one']);
});

test('invalidation and clearing can be scoped by key prefix', () => {
  setQueryData('feed:following:tag-1', 'a');
  setQueryData('feed:forYou:', 'b');
  setQueryData('profile:someone', 'c');
  invalidateQueries('feed:');
  expect(isQueryStale('feed:following:tag-1')).toBe(true);
  expect(isQueryStale('feed:forYou:')).toBe(true);
  expect(isQueryStale('profile:someone')).toBe(false);
  clearQueries('feed:');
  expect(peekQuery('feed:following:tag-1')).toBeUndefined();
  expect(peekQuery('profile:someone')).toBe('c');
  clearQueries();
  expect(peekQuery('profile:someone')).toBeUndefined();
});

test('a disabled query is idle instead of loading', () => {
  const empty = { value: undefined, error: null, pending: false, updatedAt: 0 };
  expect(isQueryLoading(null, empty)).toBe(false);
  expect(isQueryLoading('search:posts:q', empty)).toBe(true);
  expect(isQueryLoading('search:posts:q', { ...empty, error: new Error('offline') })).toBe(false);
  expect(isQueryLoading('search:posts:q', { ...empty, value: [] })).toBe(false);
});

test('the cache evicts the oldest unattached entries past its bound', () => {
  clearQueries();
  const unsubscribe = subscribeQuery('evict-0', () => {});
  for (let i = 0; i < MAX_QUERY_ENTRIES + 10; i++) setQueryData(`evict-${i}`, i);
  expect(peekQuery('evict-0')).toBe(0);
  expect(peekQuery('evict-1')).toBeUndefined();
  expect(peekQuery(`evict-${MAX_QUERY_ENTRIES + 9}`)).toBe(MAX_QUERY_ENTRIES + 9);
  unsubscribe();
  clearQueries();
});

test('persisted entries keep only allowlisted JSON-friendly keys and hydrate as stale', () => {
  clearQueries();
  setQueryData('feed:forYou::u1', { posts: [1], hasMore: false });
  setQueryData('profile:alice:u1:header', { profile: { username: 'alice' } });
  setQueryData('post:p1:u1:comment-likes:1', new Set(['c1']));
  setQueryData('search:posts:q:u1', { posts: [] });
  const entries = collectPersistedEntries();
  expect(Object.keys(entries).sort()).toEqual(['feed:forYou::u1', 'profile:alice:u1:header']);
  clearQueries();
  expect(peekQuery('feed:forYou::u1')).toBeUndefined();
  expect(hydrateQueryEntries({ ...entries, 'unlisted:key': { value: 1, updatedAt: 999 } })).toBe(2);
  expect(peekQuery('feed:forYou::u1')).toEqual({ posts: [1], hasMore: false });
  expect(isQueryStale('feed:forYou::u1')).toBe(true);
  setQueryData('feed:forYou::u1', { posts: [2] });
  hydrateQueryEntries({ 'feed:forYou::u1': { value: { posts: [1] }, updatedAt: 1 } });
  expect(peekQuery('feed:forYou::u1')).toEqual({ posts: [2] });
  clearQueries();
});

test('cache change notifications cover writes, invalidation and clearing', () => {
  clearQueries();
  let changes = 0;
  const unsubscribe = subscribeQueryCacheChanges(() => { changes += 1; });
  setQueryData('feed:notify', 'one');
  expect(changes).toBe(1);
  invalidateQueries('feed:notify');
  expect(changes).toBe(2);
  clearQueries('feed:notify');
  expect(changes).toBe(3);
  clearQueries('feed:notify');
  expect(changes).toBe(3);
  unsubscribe();
  setQueryData('feed:notify', 'two');
  expect(changes).toBe(3);
  clearQueries();
});

test('invalidatePostCaches invalidates content tabs but leaves unrelated queries fresh', () => {
  clearQueries();
  for (const key of ['feed:forYou', 'tag:sp', 'profile:alice:u1:header', 'post:p1:u1', 'preference-bottles:u1', 'discover-viewer:u1', 'trending:tags', 'chat:c1:u1', 'conversations:u1']) {
    setQueryData(key, 'value');
  }
  invalidatePostCaches();
  for (const key of ['feed:forYou', 'tag:sp', 'profile:alice:u1:header', 'post:p1:u1', 'preference-bottles:u1', 'discover-viewer:u1', 'trending:tags']) {
    expect(isQueryStale(key)).toBe(true);
  }
  expect(isQueryStale('chat:c1:u1')).toBe(false);
  expect(isQueryStale('conversations:u1')).toBe(false);
  clearQueries();
});
