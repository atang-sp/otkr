import type { Client } from './profile';
import { BusinessError } from './rules';

export async function registerPushToken(client: Client, token: string, platform = 'expo') {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  const { error } = await client.from('push_tokens').upsert(
    { user_id: user.id, token, platform },
    { onConflict: 'user_id,token' }
  );
  if (error) throw new BusinessError('database', 'Could not register push token.');
}

export async function unregisterPushToken(client: Client, token: string) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  const { error } = await client.from('push_tokens').delete().eq('user_id', user.id).eq('token', token);
  if (error) throw new BusinessError('database', 'Could not unregister push token.');
}
