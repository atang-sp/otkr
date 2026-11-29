import type { Client } from './profile';
import { BusinessError } from './rules';
import { POST_WITH_AUTHOR_SELECT, presentPosts } from './presentation';
import type { PostWithAuthor } from '@otkr/types';

export async function loadQuoteReposts(client: Client, postId: string, viewerId: string, options: { before?: { id: string; created_at: string } | null; size?: number } = {}) {
  const size = options.size ?? 30;
  let query = client.from('posts')
    .select(POST_WITH_AUTHOR_SELECT)
    .contains('trail_ids', [postId])
    .order('created_at', { ascending: false }).order('id', { ascending: false })
    .limit(size + 1);
  if (options.before) query = query.or(`created_at.lt.${options.before.created_at},and(created_at.eq.${options.before.created_at},id.lt.${options.before.id})`);
  const { data, error } = await query;
  if (error) throw new BusinessError('database', 'Could not load quote reposts.');
  const rows = (data || []).slice(0, size);
  const posts = await presentPosts(client, rows, viewerId);
  return {
    posts: posts as PostWithAuthor[],
    hasMore: (data?.length ?? 0) > size,
    cursor: rows.length ? { id: rows[rows.length - 1].id, created_at: rows[rows.length - 1].created_at } : null,
  };
}
