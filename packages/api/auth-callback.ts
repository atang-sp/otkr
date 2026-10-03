import type { Client } from './profile';
import { BusinessError } from './rules';
export function parseAuthCallback(value: string, expectedRedirect: string) {
  const url = new URL(value), expected = new URL(expectedRedirect);
  if (url.protocol !== expected.protocol || url.host !== expected.host || url.pathname.replace(/\/$/, '') !== expected.pathname.replace(/\/$/, '')) throw new BusinessError('validation', 'Invalid login callback.');
  const params = new URLSearchParams(url.search);
  new URLSearchParams(url.hash.slice(1)).forEach((value, key) => params.set(key, value));
  if (params.has('error') || params.has('error_code')) throw new BusinessError('unauthorized', 'This login link has expired or is invalid. Request a new link.');
  const code = params.get('code');
  const access_token = params.get('access_token'), refresh_token = params.get('refresh_token');
  if (!code && (!access_token || !refresh_token)) throw new BusinessError('unauthorized', 'The login link does not include a valid session.');
  return { code, access_token, refresh_token, recovery: params.get('type') === 'recovery' };
}
export async function completeAuthCallback(client: Client, url: string, redirect: string) {
  const input = parseAuthCallback(url, redirect);
  const result = input.code ? await client.auth.exchangeCodeForSession(input.code)
    : await client.auth.setSession({ access_token: input.access_token!, refresh_token: input.refresh_token! });
  if (result.error || !result.data.session) throw new BusinessError('unauthorized', 'This login link has expired or is invalid. Request a new link.');
  return { recovery: input.recovery };
}
