import type { Client } from './profile';
import { BusinessError } from './rules';
import { presentPosts } from './presentation';
import type { PostWithAuthor } from '@otkr/types';

export async function searchPosts(client: Client, query: string, viewerId: string, options: { limit?: number; offset?: number } = {}) {
  const q = query.trim();
  if (!q || q.length > 200) throw new BusinessError('validation', 'Search query must be 1–200 characters.');
  const limit = Math.max(1, Math.min(100, options.limit ?? 20));
  const result = await client.rpc('search_posts', { p_query: q, p_limit: limit, p_offset: options.offset ?? 0 });
  if (result.error) throw new BusinessError('database', 'Search failed. Please retry.');
  const ids = (result.data || []).map((r: { id: string }) => r.id);
  if (!ids.length) return { posts: [] as PostWithAuthor[], hasMore: false };
  const { data, error } = await client.from('posts')
    .select('*, profiles:author_id(username,avatar_url), answered_asks(id,content,is_anonymous,asker_id), embedded_bottle:user_bottle_id(*, bottle_templates(*))')
    .in('id', ids);
  if (error) throw new BusinessError('database', 'Search failed. Please retry.');
  const posts = await presentPosts(client, data || [], viewerId);
  const orderMap = new Map(ids.map((id: string, i: number) => [id, i]));
  posts.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
  return { posts, hasMore: ids.length === limit };
}

export async function searchProfiles(client: Client, query: string, options: { limit?: number; offset?: number } = {}) {
  const q = query.trim();
  if (!q || q.length > 200) throw new BusinessError('validation', 'Search query must be 1–200 characters.');
  const limit = Math.max(1, Math.min(100, options.limit ?? 20));
  const result = await client.rpc('search_profiles', { p_query: q, p_limit: limit, p_offset: options.offset ?? 0 });
  if (result.error) throw new BusinessError('database', 'Search failed. Please retry.');
  return { users: result.data || [], hasMore: (result.data?.length ?? 0) === limit };
}
