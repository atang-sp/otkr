import type { Database } from '@otkr/types';
import type { Client } from './profile';
import { BusinessError, normalizePreferences, type TagPreference } from './rules';

export type UserSettings = Database['public']['Tables']['user_settings']['Row'];
export async function getUserSettings(client: Client, userId: string): Promise<UserSettings> {
  const { data, error } = await client.from('user_settings').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw new BusinessError('database', 'Could not load your preferences.');
  return data ?? { user_id: userId, show_sensitive: false, default_post_visibility: 'public', locale: 'zh' };
}
export async function saveUserSettings(client: Client, userId: string, settings: Omit<Database['public']['Tables']['user_settings']['Update'], 'user_id'>) {
  const { data, error } = await client.from('user_settings').upsert({ ...settings, user_id: userId }).select('*').single();
  if (error || !data) throw new BusinessError('database', 'Preferences were not saved. Please retry.');
  return data;
}
export async function replaceTagPreferences(client: Client, muted: string | readonly string[], blurred: string | readonly string[]): Promise<TagPreference[]> {
  const prefs = normalizePreferences(muted, blurred);
  const { error } = await client.rpc('replace_tag_preferences', { p_preferences: prefs });
  if (error) throw new BusinessError('database', 'Preferences were not saved. Your previous preferences have been kept.');
  return prefs;
}
