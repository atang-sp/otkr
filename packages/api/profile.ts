import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@otkr/types';

// Public operations only: do not couple consumers to SDK private class members
// (SSR and native clients can resolve through different package instances).
export type Client = Pick<SupabaseClient<Database>, 'from' | 'rpc' | 'auth' | 'storage' | 'channel' | 'removeChannel'>;

export async function getProfile(supabase: Client, userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function getProfileByUsername(supabase: Client, username: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('username', username)
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function updateProfile(
  supabase: Client,
  userId: string,
  updates: Database['public']['Tables']['profiles']['Update']
) {
  const { data, error } = await supabase
    .from('profiles')
    .update({ ...updates })
    .eq('id', userId)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}
