import { expect, test } from 'bun:test';
import {
  MAX_INVITE_CODE_LENGTH,
  normalizeInviteCode,
  parseInviteParam,
} from '../mobile/utils/invite-code.ts';

test('normalizeInviteCode uppercases, strips non-alphanumerics and bounds length', () => {
  expect(normalizeInviteCode(' ab-c12 ')).toBe('ABC12');
  expect(normalizeInviteCode('  9c5b-6114 48db ')).toBe('9C5B611448DB');
  expect(normalizeInviteCode('https://otkr.app/register?invite=add60b4bf974')).toBe('ADD60B4BF974');
  expect(normalizeInviteCode('otkr://register?invite=ABC123')).toBe('ABC123');
  expect(normalizeInviteCode('a'.repeat(30))).toHaveLength(MAX_INVITE_CODE_LENGTH);
  expect(normalizeInviteCode(null)).toBe('');
  expect(normalizeInviteCode(123)).toBe('');
});

test('parseInviteParam handles string and array route params', () => {
  expect(parseInviteParam('abc123')).toBe('ABC123');
  expect(parseInviteParam(['def456', 'ignored'])).toBe('DEF456');
  expect(parseInviteParam(undefined)).toBe('');
});
