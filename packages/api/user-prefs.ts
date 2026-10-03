import type { Client } from './profile';
import { BusinessError, validateTags } from './rules';

export async function checkInviteCode(supabase: Client, code: string) {
  const { data, error } = await supabase.rpc('check_invite_code', { code_input: code });
  if (error) {
    throw error;
  }
  return data;
}

export async function checkUsernameAvailable(supabase: Client, username: string) {
  const { data, error } = await supabase.rpc('is_username_available', { candidate: username });
  if (error) {
    throw error;
  }
  return data;
}

export async function blockUser(supabase: Client, blockerId: string, blockedId: string) {
  const { error } = await supabase.from('blocks').insert({ blocker_id: blockerId, blocked_id: blockedId });
  if (error) {
    throw error;
  }
}

export async function unblockUser(supabase: Client, blockerId: string, blockedId: string) {
  const { error } = await supabase.from('blocks').delete().eq('blocker_id', blockerId).eq('blocked_id', blockedId);
  if (error) {
    throw error;
  }
}

export async function muteTag(supabase: Client, userId: string, tag: string, action: 'mute' | 'blur' = 'mute') {
  const normalized = validateTags(tag);
  if (normalized.length !== 1) throw new BusinessError('validation', 'Enter one valid tag (maximum 30 characters).');
  const { error } = await supabase.from('user_tag_prefs').upsert({ 
    user_id: userId, 
    tag: normalized[0],
    action
  }, { onConflict: 'user_id,tag' });
  
  if (error) {
    throw error;
  }
}

export async function unmuteTag(supabase: Client, userId: string, tag: string) {
  const { error } = await supabase.from('user_tag_prefs').delete().eq('user_id', userId).eq('tag', tag);
  if (error) {
    throw error;
  }
}

export async function getBlocks(supabase: Client, userId: string) {
  const { data, error } = await supabase.rpc('get_own_blocks', {});
  if (error) throw new BusinessError('database', 'Blocked users could not be loaded. Please retry.');
  return (data || []).filter(block => block.blocker_id === userId);
}
export type OwnBlock = Awaited<ReturnType<typeof getBlocks>>[number];

export async function getMutedTags(supabase: Client, userId: string) {
  const { data, error } = await supabase
    .from('user_tag_prefs')
    .select('*')
    .eq('user_id', userId);

  if (error) throw new BusinessError('database', 'Could not load your preferences.');
  return data;
}

export const MAX_UNUSED_INVITES = 2;
export async function createInviteCode(supabase: Client) {
  const { data, error } = await supabase.rpc('create_invite_code');
  if (error || !data) throw new BusinessError('database', 'Invite was not created. You can have at most two unused codes.');
  return data;
}

export async function getInvites(supabase: Client, userId: string) {
  const { data, error } = await supabase
    .from('invites')
    .select('*, used_by_profile:profiles!used_by(username, avatar_url)')
    .eq('created_by', userId)
    .order('created_at', { ascending: false });
  if (error) {
    throw error;
  }
  return data;
}
