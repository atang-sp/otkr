import { expect, test } from 'bun:test';
import { callServer, RequestOutcomeUnknownError, RequestTimeoutError, withRequestTimeout } from './http';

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
test('publishing distinguishes an unknown outcome after sending from a rejected request', async () => {
  const options = { trackOutcome: true };
  for (const fetcher of [
    async () => { throw new Error('connection lost after send'); },
    async () => new Response('<html>bad gateway</html>', { status: 502 }),
    async () => Response.json({ error: 'Operation failed', code: 'database' }, { status: 409 }),
  ]) {
    await expect(callServer(client, 'https://app.example', '/api/posts', { ...options, fetcher })).rejects.toBeInstanceOf(RequestOutcomeUnknownError);
  }
  await expect(callServer(client, 'https://app.example', '/api/posts', { ...options, fetcher: async () => Response.json({ error: 'Invalid input', code: 'validation' }, { status: 400 }) })).rejects.toThrow('Invalid input');
  const signedOut = { auth: { getSession: async () => ({ data: { session: null } }) } };
  await expect(callServer(signedOut, 'https://app.example', '/api/posts', options)).rejects.toThrow('sign in');
});
test('timeouts stop waiting without treating a possibly sent request as unsent', async () => {
  let sent = false;
  let finishAuth;
  const stalledAuth = { auth: { getSession: () => new Promise(resolve => { finishAuth = resolve; }) } };
  await expect(callServer(stalledAuth, 'https://app.example', '/api/posts', { timeoutMs: 5, trackOutcome: true, fetcher: async () => { sent = true; } })).rejects.toBeInstanceOf(RequestTimeoutError);
  finishAuth({ data: { session: { access_token: 'late-test-session' } }, error: null });
  await Promise.resolve(); await Promise.resolve();
  expect(sent).toBe(false);
  let signal;
  await expect(callServer(client, 'https://app.example', '/api/posts', { timeoutMs: 5, trackOutcome: true, fetcher: async (_url, request) => { signal = request.signal; return new Promise(() => {}); } })).rejects.toBeInstanceOf(RequestOutcomeUnknownError);
  expect(signal.aborted).toBe(true);
  await expect(callServer(client, 'https://app.example', '/api/posts', { timeoutMs: 5, trackOutcome: true, fetcher: async () => ({ json: () => new Promise(() => {}) }) })).rejects.toBeInstanceOf(RequestOutcomeUnknownError);
  await expect(withRequestTimeout(new Promise(() => {}), 5)).rejects.toBeInstanceOf(RequestTimeoutError);
});
test('uncertain outcome exposes only a fixed stage and numeric server status', async () => {
  const opts = { trackOutcome: true, timeoutMs: 5 };
  await expect(callServer(client, 'https://app.example', '/api/posts', { ...opts, fetcher: async () => { throw new Error('sensitive fixture'); } })).rejects.toMatchObject({ stage: 'transport-error', status: undefined });
  await expect(callServer(client, 'https://app.example', '/api/posts', { ...opts, fetcher: async () => new Promise(() => {}) })).rejects.toMatchObject({ stage: 'transport-timeout', status: undefined });
  await expect(callServer(client, 'https://app.example', '/api/posts', { ...opts, fetcher: async () => Response.json({ code: 'database', error: 'sensitive fixture' }, { status: 409 }) })).rejects.toMatchObject({ stage: 'server-error', status: 409 });
});
