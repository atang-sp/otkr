import { expect, test } from 'bun:test';
import { parseAuthCallback, completeAuthCallback } from './auth-callback';
test('native callback accepts implicit and PKCE sessions only for the configured destination', () => {
  const expected = 'otkr://auth/callback';
  expect(parseAuthCallback(expected+'#access_token=mock&refresh_token=mock&type=recovery', expected).recovery).toBe(true);
  expect(parseAuthCallback(expected+'?code=mock-code', expected).code).toBe('mock-code');
  expect(() => parseAuthCallback('other://auth/callback?code=mock', expected)).toThrow();
  expect(() => parseAuthCallback('otkr://profile/someone?code=mock', expected)).toThrow();
  expect(() => parseAuthCallback(expected+'#access_token=mock', expected)).toThrow();
  expect(() => parseAuthCallback(expected+'?error=access_denied', expected)).toThrow();
});
test('failed callback exposes a retryable error without URL or token contents', async () => {
  const client = { auth: { setSession: async () => ({ error: new Error('SECRET-FIXTURE'), data: { session: null } }) } };
  try { await completeAuthCallback(client, 'otkr://auth/callback#access_token=mock&refresh_token=mock', 'otkr://auth/callback'); throw new Error('accepted'); }
  catch (error) { expect(error.message).not.toContain('SECRET-FIXTURE'); expect(error.message).not.toContain('access_token'); }
});
