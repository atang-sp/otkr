import { expect, test } from 'bun:test';
import { callServer } from './http';

const client = { auth: { getSession: async () => ({ data: { session: { access_token: 'test-session' } }, error: null }) } };

test('native requests carry session auth and leave multipart boundary to fetch', async () => {
  const body = new FormData();
  body.append('caption', 'hello');
  const data = await callServer(client, 'https://app.example', '/api/posts', { body, fetcher: async (url, request) => {
    expect(url).toBe('https://app.example/api/posts');
    expect(request.headers).toEqual({ Authorization: 'Bearer test-session' });
    expect(request.body).toBe(body);
    return Response.json({ data: { id: 'post-1' } });
  } });
  expect(data).toEqual({ id: 'post-1' });
});
test('no session sends no request, and cannot fall back to cookies', async () => {
  const signedOut = { auth: { getSession: async () => ({ data: { session: null } }) } };
  await expect(callServer(signedOut, 'https://app.example', '/api/posts', { fetcher: () => { throw new Error('must not execute'); } })).rejects.toThrow('sign in');
});
test('forged destination cannot leak the bearer token', async () => {
  await expect(callServer(client, 'https://app.example', 'https://elsewhere.example/api/posts')).rejects.toThrow('destination');
});
test('server errors and network failure preserve user-visible retry paths', async () => {
  await expect(callServer(client, 'https://app.example', '/api/posts', { fetcher: async () => Response.json({ error: 'Questions unavailable', code: 'conflict' }, { status: 409 }) })).rejects.toThrow('Questions unavailable');
  await expect(callServer(client, 'https://app.example', '/api/posts', { fetcher: async () => { throw new Error('offline'); } })).rejects.toThrow('connection');
  await expect(callServer(client, 'https://app.example', '/api/posts', { fetcher: async () => new Response('<html>login</html>') })).rejects.toThrow('invalid response');
});
