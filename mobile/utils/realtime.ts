import type { RealtimeChannel } from '@supabase/supabase-js';

export function bindConversationInbox(channel: RealtimeChannel, userId: string, onChange: () => void): RealtimeChannel {
  return channel
    .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations', filter: `participant1_id=eq.${userId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations', filter: `participant2_id=eq.${userId}` }, onChange);
}
