import type { Client } from './profile';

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

export async function muteTag(supabase: Client, userId: string, tag: string) {
  const { error } = await supabase.from('user_tag_prefs').upsert({ 
    user_id: userId, 
    tag, 
    action: 'mute',
    updated_at: new Date().toISOString()
  }, { onConflict: 'user_id, tag' } as any);
  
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
  const { data, error } = await supabase
    .from('blocks')
    .select('*, blocked:blocked_id(id, username, avatar_url, display_name)')
    .eq('blocker_id', userId);

  if (error) {
    throw error;
  }
  return data;
}

export async function getMutedTags(supabase: Client, userId: string) {
  const { data, error } = await supabase
    .from('user_tag_prefs')
    .select('*')
    .eq('user_id', userId);

  if (error) {
    throw error;
  }
  return data;
}

export async function createInviteCode(supabase: Client, userId: string, code: string) {
  const { error } = await supabase.from('invite_codes').insert({
    code,
    created_by: userId
  });
  if (error) {
    throw error;
  }
}

export async function getInvites(supabase: Client, userId: string) {
  const { data, error } = await supabase
    .from('invite_codes')
    .select('*')
    .eq('created_by', userId)
    .order('created_at', { ascending: false });
  if (error) {
    throw error;
  }
  return data;
}
