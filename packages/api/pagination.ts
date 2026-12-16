import { BusinessError } from './rules';
export type TimelineCursor = { id: string; created_at: string };
export function timelineCursorFilter(cursor: TimelineCursor, direction: 'lt' | 'gt', idColumn: 'id' | 'post_id' | 'follower_id' | 'following_id' = 'id') {
  // PostgREST's raw OR syntax must never accept arbitrary filter text.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cursor.id)
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(cursor.created_at)
    || !Number.isFinite(Date.parse(cursor.created_at))) throw new BusinessError('validation', 'Invalid timeline cursor.');
  return `created_at.${direction}.${cursor.created_at},and(created_at.eq.${cursor.created_at},${idColumn}.${direction}.${cursor.id})`;
}
