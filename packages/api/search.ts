import type { Client } from './profile';
import { BusinessError } from './rules';
import { POST_WITH_AUTHOR_SELECT, presentPosts } from './presentation';
import type { PostWithAuthor } from '@otkr/types';

function searchPageOptions(options: { limit?: number; offset?: number }) {
  const limit = Math.max(1, Math.min(100, Math.floor(options.limit ?? 20)));
  const offset = Math.max(0, Math.floor(options.offset ?? 0));
  return { limit, offset };
}

export async function searchPosts(client: Client, query: string, viewerId: string, options: { limit?: number; offset?: number } = {}) {
  const q = query.trim();
  if (!q || q.length > 200) throw new BusinessError('validation', 'Search query must be 1–200 characters.');
  const { limit, offset } = searchPageOptions(options);
  const result = await client.rpc('search_posts', { p_query: q, p_limit: limit + 1, p_offset: offset });
  if (result.error) throw new BusinessError('database', 'Search failed. Please retry.');
  const rawIds = (result.data || []).map((r: { id: string }) => r.id);
  const ids = rawIds.slice(0, limit);
  const hasMore = rawIds.length > limit;
  if (!ids.length) return { posts: [] as PostWithAuthor[], hasMore: false, nextOffset: offset };
  const { data, error } = await client.from('posts')
    .select(POST_WITH_AUTHOR_SELECT)
    .in('id', ids);
  if (error) throw new BusinessError('database', 'Search failed. Please retry.');
  const posts = await presentPosts(client, data || [], viewerId);
  const orderMap = new Map(ids.map((id: string, i: number) => [id, i]));
  posts.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
  return { posts, hasMore, nextOffset: offset + ids.length };
}

export async function searchProfiles(client: Client, query: string, options: { limit?: number; offset?: number } = {}) {
  const q = query.trim();
  if (!q || q.length > 200) throw new BusinessError('validation', 'Search query must be 1–200 characters.');
  const { limit, offset } = searchPageOptions(options);
  const result = await client.rpc('search_profiles', { p_query: q, p_limit: limit + 1, p_offset: offset });
  if (result.error) throw new BusinessError('database', 'Search failed. Please retry.');
  const rows = result.data || [];
  const users = rows.slice(0, limit);
  return { users, hasMore: rows.length > limit, nextOffset: offset + users.length };
}
