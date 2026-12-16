import type { Client } from './profile';
import { BusinessError } from './rules';
import { POST_WITH_AUTHOR_SELECT, presentPosts } from './presentation';
import type { PostWithAuthor } from '@otkr/types';
import { timelineCursorFilter, type TimelineCursor } from './pagination';

export async function loadQuoteReposts(client: Client, postId: string, viewerId: string, options: { before?: TimelineCursor | null; size?: number } = {}) {
  const size = Math.max(1, Math.min(100, Math.floor(options.size ?? 30)));
  let query = client.from('posts')
    .select(POST_WITH_AUTHOR_SELECT)
    .contains('trail_ids', [postId])
    .order('created_at', { ascending: false }).order('id', { ascending: false })
    .limit(size + 1);
  if (options.before && !timelineCursorFilter(options.before, 'lt')) throw new BusinessError('validation', 'Invalid timeline cursor.');
  if (options.before) query = query.or(timelineCursorFilter(options.before, 'lt'));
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
