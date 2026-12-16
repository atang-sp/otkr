import { expect, test } from 'bun:test';
import { requireViewerId } from './profile';
import { loadBookmarkPage, loadFollowerPage, loadFollowingPage } from './social';
import { loadQuoteReposts } from './quote-reposts';
import { searchPosts, searchProfiles } from './search';
import { unregisterPushToken } from './notifications';
import { getBlockStatus, getFollowRelationship } from './profile';

const cursor = { id: '00000000-0000-4000-8000-000000000001', created_at: '2026-10-03T00:00:00.123456+00:00' };

test('requireViewerId prefers the local session and avoids the getUser network call', async () => {
  let getUserCalls = 0;
  const client = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'local-user' } } }, error: null }),
      getUser: async () => { getUserCalls += 1; return { data: { user: null } }; },
    },
  };
  expect(await requireViewerId(client)).toBe('local-user');
  expect(getUserCalls).toBe(0);
});

test('requireViewerId falls back to getUser for legacy clients and session errors', async () => {
  const legacy = { auth: { getUser: async () => ({ data: { user: { id: 'legacy-user' } } }) } };
  expect(await requireViewerId(legacy)).toBe('legacy-user');
  const errored = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: { message: 'temporary' } }),
      getUser: async () => ({ data: { user: { id: 'fallback-user' } } }),
    },
  };
  expect(await requireViewerId(errored)).toBe('fallback-user');
});

test('requireViewerId rejects signed-out sessions without another network call', async () => {
  const client = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => { throw new Error('getUser should not run for a signed-out local session'); },
    },
  };
  await expect(requireViewerId(client)).rejects.toMatchObject({ code: 'unauthorized' });
});

function cursorClient(table, response = { data: [], error: null }) {
  const calls = [];
  return {
    calls,
    client: {
      from(name) {
        calls.push(['from', name]);
        const query = {
          then: resolve => resolve(response),
          select: (...args) => { calls.push(['select', ...args]); return query; },
          eq: (...args) => { calls.push(['eq', ...args]); return query; },
          in: (...args) => { calls.push(['in', ...args]); return query; },
          order: (...args) => { calls.push(['order', ...args]); return query; },
          limit: (...args) => { calls.push(['limit', ...args]); return query; },
          contains: (...args) => { calls.push(['contains', ...args]); return query; },
          or: (...args) => { calls.push(['or', ...args]); return query; },
        };
        return query;
      },
    },
  };
}

test('follow, following and bookmark pages validate cursors before building raw filters', async () => {
  const bad = { id: 'not-a-uuid', created_at: '2026-10-03T00:00:00Z),id.gt.bad' };
  const follower = cursorClient('follows');
  await expect(loadFollowerPage(follower.client, 'owner', { before: bad })).rejects.toThrow('cursor');
  const following = cursorClient('follows');
  await expect(loadFollowingPage(following.client, 'owner', { before: bad })).rejects.toThrow('cursor');
  const bookmarks = cursorClient('bookmarks');
  await expect(loadBookmarkPage(bookmarks.client, { viewerId: 'viewer', before: bad })).rejects.toThrow('cursor');
  const quotes = cursorClient('posts');
  await expect(loadQuoteReposts(quotes.client, 'post-id', 'viewer', { before: bad })).rejects.toThrow('cursor');

  const validFollower = cursorClient('follows');
  await loadFollowerPage(validFollower.client, 'owner', { before: cursor, size: 2 });
  expect(validFollower.calls).toContainEqual(['or', 'created_at.lt.' + cursor.created_at + ',and(created_at.eq.' + cursor.created_at + ',follower_id.lt.' + cursor.id + ')']);
  const validFollowing = cursorClient('follows');
  await loadFollowingPage(validFollowing.client, 'owner', { before: cursor, size: 2 });
  expect(validFollowing.calls).toContainEqual(['or', 'created_at.lt.' + cursor.created_at + ',and(created_at.eq.' + cursor.created_at + ',following_id.lt.' + cursor.id + ')']);
  const validBookmarks = cursorClient('bookmarks');
  await loadBookmarkPage(validBookmarks.client, { viewerId: 'viewer', before: cursor, size: 2 });
  expect(validBookmarks.calls).toContainEqual(['or', 'created_at.lt.' + cursor.created_at + ',and(created_at.eq.' + cursor.created_at + ',post_id.lt.' + cursor.id + ')']);
});

test('block status rejects non-UUID identifiers before building an OR filter', async () => {
  await expect(getBlockStatus({ from() { throw new Error('should not query'); } }, 'user,id', 'other')).rejects.toMatchObject({ code: 'validation' });
  const calls = [];
  const client = {
    from() {
      return {
        select() {
          return {
            or(filter) { calls.push(filter); return Promise.resolve({ data: [], error: null }); },
          };
        },
      };
    },
  };
  expect(await getBlockStatus(client, cursor.id, '00000000-0000-4000-8000-000000000002')).toEqual({ blockedByMe: false, blockedByThem: false });
  expect(calls[0]).toContain(`${cursor.id}`);
});

test('follow relationship validates UUIDs and reports both directions', async () => {
  const viewer = cursor.id;
  const target = '00000000-0000-4000-8000-000000000002';
  await expect(getFollowRelationship({ from() { throw new Error('should not query'); } }, 'user,id', target)).rejects.toMatchObject({ code: 'validation' });
  await expect(getFollowRelationship({ from() { throw new Error('should not query'); } }, viewer, 'bad')).rejects.toMatchObject({ code: 'validation' });

  let filter = '';
  const rows = [{ follower_id: viewer, following_id: target }];
  const client = {
    from(table) {
      expect(table).toBe('follows');
      return {
        select() {
          return {
            async or(value) { filter = value; return { data: rows, error: null }; },
          };
        },
      };
    },
  };
  expect(await getFollowRelationship(client, viewer, target)).toEqual({ viewerFollows: true, followsViewer: false });
  expect(filter).toContain(`follower_id.eq.${viewer},following_id.eq.${target}`);
  expect(filter).toContain(`follower_id.eq.${target},following_id.eq.${viewer}`);

  rows.push({ follower_id: target, following_id: viewer });
  expect(await getFollowRelationship(client, viewer, target)).toEqual({ viewerFollows: true, followsViewer: true });
  expect(await getFollowRelationship({ from() { throw new Error('self relationship must not query'); } }, viewer, viewer)).toEqual({ viewerFollows: false, followsViewer: false });
});

function searchClient({ postRows = [], profileRows = [] } = {}) {
  const rpcCalls = [];
  const post = (id) => ({
    id,
    author_id: 'author-1',
    caption: 'post ' + id,
    created_at: '2026-10-03T00:00:00Z',
    trail_ids: [],
    profiles: { username: 'alice', avatar_url: null },
    likes_count: 0,
    reposts_count: 0,
    comments_count: 0,
    media: [],
    tags: ['sp'],
  });
  const client = {
    async rpc(name, args) {
      rpcCalls.push([name, args]);
      if (name === 'search_posts') return { data: postRows, error: null };
      if (name === 'search_profiles') return { data: profileRows, error: null };
      if (name === 'post_comment_counts') return { data: [], error: null };
      return { data: [], error: null };
    },
    from(table) {
      if (table === 'posts') {
        return {
          select() {
            return {
              in(_column, ids) {
                return Promise.resolve({ data: ids.map(post), error: null });
              },
            };
          },
        };
      }
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        in() { return Promise.resolve({ data: [], error: null }); },
      };
      return chain;
    },
  };
  return { client, rpcCalls };
}

test('searchPosts requests limit+1, preserves RPC order, and returns the next offset', async () => {
  const { client, rpcCalls } = searchClient({ postRows: [{ id: 'p2' }, { id: 'p1' }, { id: 'p3' }] });
  const page = await searchPosts(client, 'otk', 'viewer', { limit: 2, offset: 4 });
  expect(rpcCalls[0]).toEqual(['search_posts', { p_query: 'otk', p_limit: 3, p_offset: 4 }]);
  expect(page.posts.map(p => p.id)).toEqual(['p2', 'p1']);
  expect(page.hasMore).toBe(true);
  expect(page.nextOffset).toBe(6);
});

test('searchPosts clamps negative offsets and reports an exact final page', async () => {
  const { client, rpcCalls } = searchClient({ postRows: [{ id: 'p1' }, { id: 'p2' }] });
  const page = await searchPosts(client, 'otk', 'viewer', { limit: 2, offset: -5 });
  expect(rpcCalls[0][1]).toEqual({ p_query: 'otk', p_limit: 3, p_offset: 0 });
  expect(page.hasMore).toBe(false);
  expect(page.nextOffset).toBe(2);
});

test('searchProfiles paginates with limit+1 and keeps empty queries validated', async () => {
  const rows = [{ id: 'u1', username: 'a' }, { id: 'u2', username: 'b' }, { id: 'u3', username: 'c' }];
  const { client, rpcCalls } = searchClient({ profileRows: rows });
  const page = await searchProfiles(client, 'ali', { limit: 2, offset: 2 });
  expect(rpcCalls[0]).toEqual(['search_profiles', { p_query: 'ali', p_limit: 3, p_offset: 2 }]);
  expect(page.users.map(u => u.id)).toEqual(['u1', 'u2']);
  expect(page.hasMore).toBe(true);
  expect(page.nextOffset).toBe(4);
  await expect(searchProfiles(client, '   ')).rejects.toMatchObject({ code: 'validation' });
});

test('unregisterPushToken removes both the device token row and legacy profile pointer', async () => {
  const calls = [];
  const client = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }),
    },
    from(table) {
      calls.push(['from', table]);
      const chain = {
        delete() { calls.push([table, 'delete']); return chain; },
        update(value) { calls.push([table, 'update', value]); return chain; },
        eq(...args) { calls.push([table, 'eq', ...args]); return chain; },
        then: resolve => resolve({ error: null }),
      };
      return chain;
    },
  };
  await unregisterPushToken(client, 'ExponentPushToken[abc]');
  expect(calls).toContainEqual(['push_tokens', 'eq', 'user_id', 'u1']);
  expect(calls).toContainEqual(['push_tokens', 'eq', 'token', 'ExponentPushToken[abc]']);
  expect(calls).toContainEqual(['profiles', 'update', { push_token: null }]);
  expect(calls).toContainEqual(['profiles', 'eq', 'push_token', 'ExponentPushToken[abc]']);
});
