import type { Client } from './profile';
import type { Database } from '@otkr/types';
import { BusinessError } from './rules';
import { timelineCursorFilter, type TimelineCursor } from './pagination';

export type ConversationSummary = Database['public']['Functions']['get_conversation_inbox']['Returns'][number];
export type NotificationItem = Database['public']['Tables']['notifications']['Row'] & {
  actor: { username: string; avatar_url: string | null } | null;
};
export async function loadConversationPage(client: Client, before?: { id: string; updated_at: string }, size = 30) {
  const limit = Math.max(1, Math.min(100, Math.floor(size)));
  if (before) timelineCursorFilter({ id: before.id, created_at: before.updated_at }, 'lt');
  const { data, error } = await client.rpc('get_conversation_inbox', {
    p_limit: limit + 1, p_before_time: before?.updated_at, p_before_id: before?.id,
  });
  if (error) throw new BusinessError('database', 'Could not load conversations. Please retry.');
  return { items: (data || []).slice(0, limit), hasMore: (data?.length ?? 0) > limit };
}
type InboxAsk = Database['public']['Functions']['get_inbox_asks']['Returns'][number];
type InboxAskWithProfile = InboxAsk & { profiles: { username: string; avatar_url: string | null } | null };

export async function getInboxAsks(client: Client, askIds?: string[]): Promise<InboxAskWithProfile[]> {
  const params = askIds?.length ? { p_ask_ids: askIds } : {};
  const { data, error } = await client.rpc('get_inbox_asks', params);
  if (error) throw new BusinessError('database', 'Could not load your question inbox.');
  return (data || []).map((ask) => ({
    ...ask,
    profiles: ask.asker_username ? { username: ask.asker_username, avatar_url: ask.asker_avatar_url } : null,
  }));
}

export async function loadNotificationPage(client: Client, userId: string, before?: TimelineCursor, size = 30) {
  const limit = Math.max(1, Math.min(100, Math.floor(size)));
  let query = client.from('notifications')
    .select('*, actor:profiles!notifications_actor_id_fkey(username, avatar_url)')
    .eq('recipient_id', userId).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit + 1);
  if (before) query = query.or(timelineCursorFilter(before, 'lt'));
  const { data, error } = await query;
  if (error) throw new BusinessError('database', 'Could not load notifications. Please retry.');
  const items = (data || []).slice(0, limit).map(item => ({ ...item, actor: Array.isArray(item.actor) ? item.actor[0] ?? null : item.actor }));
  return { items: items as NotificationItem[], hasMore: (data?.length ?? 0) > limit };
}
