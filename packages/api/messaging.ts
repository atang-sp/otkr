import { timelineCursorFilter } from './pagination';
import type { Database } from '@otkr/types';
import type { Client } from './profile';
import { BusinessError } from './rules';

export type Message = Database['public']['Tables']['messages']['Row'];
export type MessageCursor = Pick<Message, 'id' | 'created_at'>;

export async function getOrCreateConversation(client: Client, otherUserId: string) {
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) throw new BusinessError('unauthorized', 'Please sign in again.');
  if (!otherUserId || user.id === otherUserId) throw new BusinessError('validation', 'Select another user.');
  const [participant1, participant2] = [user.id, otherUserId].sort();
  const find = () => client.from('conversations').select('id').eq('participant1_id', participant1).eq('participant2_id', participant2).maybeSingle();
  const existing = await find();
  if (existing.error) throw new BusinessError('database', 'Could not load the conversation.');
  if (existing.data) return existing.data;
  const inserted = await client.from('conversations').insert({ participant1_id: participant1, participant2_id: participant2 }).select('id').single();
  if (inserted.error?.code === '23505') {
    const retry = await find();
    if (!retry.error && retry.data) return retry.data;
  }
  if (inserted.error || !inserted.data) throw new BusinessError('forbidden', 'Could not start the conversation. Check your connection or blocked users.');
  return inserted.data;
}

/** Stable pagination keeps messages with identical timestamps and new inserts. */
export async function loadMessagePage(client: Client, conversationId: string, before?: MessageCursor, size = 50) {
  const limit = Math.max(1, Math.min(100, Math.floor(size)));
  let query = client.from('messages').select('*').eq('conversation_id', conversationId)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit + 1);
  if (before) query = query.or(timelineCursorFilter(before, 'lt'));
  const { data, error } = await query;
  if (error) throw new BusinessError('database', 'Could not load messages. Please retry.');
  return { messages: (data || []).slice(0, limit), hasMore: (data?.length ?? 0) > limit };
}

/** Catch up every missed page, rather than silently dropping a >100-message gap. */
export async function catchUpMessages(client: Client, conversationId: string, after: MessageCursor, onPage: (messages: Message[]) => void | Promise<void>, isActive = () => true) {
  let cursor = after;
  while (isActive()) {
    const { data, error } = await client.from('messages').select('*').eq('conversation_id', conversationId)
      .or(timelineCursorFilter(cursor, 'gt')).order('created_at', { ascending: true }).order('id', { ascending: true }).limit(100);
    if (!isActive()) return;
    if (error) throw new BusinessError('database', 'Could not reconnect. Please retry.');
    if (!data?.length) return;
    await onPage(data);
    cursor = data[data.length - 1];
    if (data.length < 100) return;
  }
}
export async function sendTextMessage(client: Client, conversationId: string, content: string, messageId: string): Promise<Message> {
  const normalized = content.trim();
  if (!normalized || normalized.length > 10000) throw new BusinessError('validation', 'Message must contain 1-10000 characters.');
  const { data, error } = await client.rpc('send_text_message', { p_id: messageId, p_conversation_id: conversationId, p_content: normalized });
  if (error || !data) throw new BusinessError('database', 'Could not confirm message delivery. Retry with the same message; check your connection or blocked users.');
  return data as unknown as Message;
}
export function mergeMessages<T extends { id: string; created_at: string; is_read?: boolean }>(current: T[], incoming: T[], descending = false): T[] {
  const map = new Map(current.map(message => [message.id, message]));
  for (const message of incoming) {
    const previous = map.get(message.id);
    map.set(message.id, { ...previous, ...message, is_read: !!(previous?.is_read || message.is_read) });
  }
  return [...map.values()].sort((a,b) => (a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)) * (descending ? -1 : 1));
}
export function notificationTarget(notification: { type: string; post_id?: string | null; actor?: { username?: string | null } | null }): string {
  if (['ASK', 'ASK_RECEIVED'].includes(notification.type.toUpperCase())) return '/asks/inbox';
  if (notification.post_id) return `/post/${notification.post_id}`;
  return notification.actor?.username ? `/profile/${notification.actor.username}` : '/notifications';
}
export function notificationTextKey(type: string): string {
  const normalized = type.toUpperCase() === 'ASK' ? 'ASK_RECEIVED' : type.toUpperCase();
  return 'Notifications.' + (['LIKE', 'COMMENT', 'REPOST', 'FOLLOW', 'INVITE_JOINED', 'ASK_RECEIVED', 'ASK_ANSWERED'].includes(normalized) ? normalized : 'other');
}
export async function markNotificationsRead(client: Client, userId: string, ids: string[]) {
  if (!ids.length) return;
  const { error } = await client.from('notifications').update({ is_read: true }).eq('recipient_id', userId).in('id', ids).eq('is_read', false);
  if (error) throw new BusinessError('database', 'Could not update notification read status. Please retry.');
}
export async function markMessagesRead(client: Client, userId: string, conversationId: string, ids: string[]) {
  if (!ids.length) return;
  const { error } = await client.from('messages').update({ is_read: true }).eq('conversation_id', conversationId).neq('sender_id', userId).in('id', ids).eq('is_read', false);
  if (error) throw new BusinessError('database', 'Could not update message read status. Please retry.');
}
export async function unreadCounts(client: Client, userId: string) {
  const [notifications, messages, pendingAsks] = await Promise.all([
    client.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', userId).eq('is_read', false),
    client.from('messages').select('id', { count: 'exact', head: true }).neq('sender_id', userId).eq('is_read', false),
    client.from('asks').select('id', { count: 'exact', head: true }).eq('recipient_id', userId).eq('status', 'PENDING'),
  ]);
  if (notifications.error || messages.error) throw new BusinessError('database', 'Could not refresh unread counts.');
  return {
    notifications: notifications.count ?? 0,
    messages: messages.count ?? 0,
    pendingAsks: pendingAsks.error ? 0 : (pendingAsks.count ?? 0),
  };
}

export async function getConversationParticipants(client: Client, conversationId: string) {
  const { data, error } = await client.from('conversations')
    .select('participant1_id, participant2_id, participant1:profiles!conversations_participant1_id_fkey(username), participant2:profiles!conversations_participant2_id_fkey(username)')
    .eq('id', conversationId).single();
  if (error || !data) throw new BusinessError('database', 'Conversation unavailable');
  return data;
}
