import type { Client } from './profile';
import { BusinessError, validateQuestionInput } from './rules';
import type { Database } from '@otkr/types';

export type AskProfile = Database['public']['Functions']['get_ask_profile']['Returns'][number];
export type InboxHistoryAsk = Database['public']['Functions']['get_inbox_history']['Returns'][number];
export type SentAsk = Database['public']['Functions']['get_sent_asks']['Returns'][number];
export type AskBlockEntry = Database['public']['Functions']['get_ask_blocks']['Returns'][number];

export async function getAskProfile(client: Client, username: string): Promise<AskProfile> {
  const clean = username.trim();
  if (!clean) throw new BusinessError('not_found', 'Recipient is unavailable.');
  const { data, error } = await client.rpc('get_ask_profile', { p_username: clean });
  if (error) throw new BusinessError('database', 'Could not load recipient ask settings.');
  const profile = data?.[0];
  if (!profile) throw new BusinessError('not_found', 'Recipient is unavailable.');
  return profile;
}

export async function createAsk(
  supabase: Client,
  askData: Database['public']['Tables']['asks']['Insert']
) {
  const { data, error } = await supabase
    .from('asks')
    .insert([{ ...askData, content: validateQuestionInput(askData.content) }])
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function getInboxHistory(
  client: Client,
  status: 'ANSWERED' | 'REJECTED',
  options?: { limit?: number; offset?: number },
): Promise<InboxHistoryAsk[]> {
  const limit = Math.max(1, Math.min(50, Math.floor(options?.limit ?? 30)));
  const offset = Math.max(0, Math.floor(options?.offset ?? 0));
  const { data, error } = await client.rpc('get_inbox_history', {
    p_status: status,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw new BusinessError('database', 'Could not load question history.');
  return data || [];
}

export async function restoreAsk(client: Client, askId: string): Promise<string> {
  const { data, error } = await client.rpc('restore_ask', { p_id: askId });
  if (error || !data) throw new BusinessError('database', 'Question could not be restored.');
  return data;
}

export async function getSentAsks(
  client: Client,
  options?: { limit?: number; offset?: number },
): Promise<SentAsk[]> {
  const limit = Math.max(1, Math.min(50, Math.floor(options?.limit ?? 30)));
  const offset = Math.max(0, Math.floor(options?.offset ?? 0));
  const { data, error } = await client.rpc('get_sent_asks', {
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw new BusinessError('database', 'Could not load sent questions.');
  return data || [];
}

export async function retractAsk(client: Client, askId: string): Promise<string> {
  const { data, error } = await client.rpc('retract_ask', { p_id: askId });
  if (error || !data) throw new BusinessError('database', 'Question could not be retracted.');
  return data;
}

export async function blockAnonymousAsker(
  client: Client,
  askId: string,
  options?: { reason?: string; details?: string },
): Promise<{ blocked: boolean; reported: boolean }> {
  const { data, error } = await client.rpc('block_anonymous_asker', {
    p_ask_id: askId,
    p_report_reason: options?.reason?.trim() || null,
    p_report_details: options?.details?.trim() || null,
  });
  if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
    throw new BusinessError('database', 'Could not block sender.');
  }
  const payload = data as Record<string, unknown>;
  return { blocked: payload.blocked === true, reported: payload.reported === true };
}

export async function getAskBlocks(client: Client): Promise<AskBlockEntry[]> {
  const { data, error } = await client.rpc('get_ask_blocks');
  if (error) throw new BusinessError('database', 'Could not load blocked anonymous senders.');
  return data || [];
}

export async function unblockAnonymousAsker(client: Client, blockId: string): Promise<void> {
  const { error } = await client.rpc('unblock_anonymous_asker', { p_block_id: blockId });
  if (error) throw new BusinessError('database', 'Could not unblock sender.');
}
