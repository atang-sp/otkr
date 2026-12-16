import { expect, test } from 'bun:test';
import { SHARE_BASE_URL, inviteShareUrl, postShareUrl, profileShareUrl } from '../mobile/utils/share-links.ts';

test('share links target the public web app for posts and profiles', () => {
  expect(SHARE_BASE_URL).toBe('https://otkr.app');
  expect(postShareUrl('post-1')).toBe('https://otkr.app/post/post-1');
  expect(profileShareUrl('atang')).toBe('https://otkr.app/profile/atang');
  expect(inviteShareUrl(' abc123def456 ')).toBe('https://otkr.app/register?invite=ABC123DEF456');
  expect(inviteShareUrl('a&b')).toBe('https://otkr.app/register?invite=A%26B');
});

test('share links encode reserved and unicode characters', () => {
  expect(postShareUrl('a/b?c#d')).toBe('https://otkr.app/post/a%2Fb%3Fc%23d');
  expect(profileShareUrl('名字')).toBe('https://otkr.app/profile/%E5%90%8D%E5%AD%97');
});
