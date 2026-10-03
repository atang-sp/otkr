import type { Client } from './profile';
import { BusinessError, type ApiResult } from './rules';

/** Universal transport; never accepts a user ID or a service key. */
export async function callServer<T>(client: Client, baseUrl: string, path: string, options: { method?: 'POST' | 'DELETE'; body?: FormData; fetcher?: typeof fetch } = {}): Promise<T> {
  if (!baseUrl) throw new BusinessError('network', 'The server connection is unavailable.');
  const url = new URL(path, baseUrl.replace(/\/$/, '') + '/');
  const base = new URL(baseUrl);
  if (url.origin !== base.origin) throw new BusinessError('validation', 'Invalid server destination.');
  const { data: { session }, error } = await client.auth.getSession();
  if (error || !session) throw new BusinessError('unauthorized', 'Please sign in again.');
  let response: Response;
  try {
    response = await (options.fetcher ?? fetch)(url.toString(), {
      method: options.method ?? 'POST',
      headers: { Authorization: `Bearer ${session.access_token}` },
      body: options.body,
    });
  } catch {
    throw new BusinessError('network', 'Could not reach the server. Check your connection and retry.');
  }
  let result: ApiResult<T>;
  try { result = await response.json(); }
  catch { throw new BusinessError('network', 'The server returned an invalid response. Please retry.'); }
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new BusinessError('network', 'The server returned an invalid response. Please retry.');
  if (!response.ok || result.error) throw new BusinessError(result.code ?? 'network', result.error || 'The operation failed. Please retry.');
  if (!('data' in result)) throw new BusinessError('network', 'The server returned an invalid response.');
  return result.data as T;
}
