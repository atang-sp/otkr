import type { CommentWithAuthor } from '@otkr/types';
import type { Client } from './profile';
import { BusinessError } from './rules';
import { timelineCursorFilter, type TimelineCursor } from './pagination';

export function normalizeComment(row: CommentWithAuthor): CommentWithAuthor {
  return { ...row, profiles: Array.isArray(row.profiles) ? row.profiles[0] ?? null : row.profiles };
}

export async function loadCommentPage(client: Client, postId: string, options: { after?: TimelineCursor | null; size?: number; parentId?: string | null } = {}) {
  const size = Math.max(1, Math.min(100, options.size ?? 30));
  let query = client.from('comments').select('*, profiles:author_id(username, avatar_url)')
    .eq('post_id', postId).order('created_at', { ascending: true }).order('id', { ascending: true }).limit(size + 1);
  if (options.parentId === undefined || options.parentId === null) {
    query = query.is('parent_comment_id', null);
  } else {
    query = query.eq('parent_comment_id', options.parentId);
  }
  if (options.after) query = query.or(timelineCursorFilter(options.after, 'gt'));
  const { data, error } = await query;
  if (error) throw new BusinessError('database', 'Could not load comments. Please retry.');
  const rows = (data ?? []).slice(0, size).map(row => normalizeComment(row as unknown as CommentWithAuthor));
  const last = rows.at(-1);
  return { comments: rows, hasMore: (data ?? []).length > size, cursor: last ? { id: last.id, created_at: last.created_at } : null };
}

export function mergeComments(current: CommentWithAuthor[], incoming: CommentWithAuthor[]) {
  return [...new Map([...current, ...incoming].map(row => [row.id, row])).values()]
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}
