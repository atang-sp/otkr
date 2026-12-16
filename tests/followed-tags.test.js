import { expect, test } from 'bun:test';
import {
  MAX_FOLLOWED_TAGS,
  followedTagsStorageKey,
  normalizeFollowedTag,
  parseFollowedTags,
  sanitizeFollowedTags,
  toggleFollowedTagInList,
} from '../mobile/utils/followed-tags-model.ts';

test('normalizeFollowedTag trims, lowercases and strips leading hashes', () => {
  expect(normalizeFollowedTag('  #OTK ')).toBe('otk');
  expect(normalizeFollowedTag('#')).toBeNull();
  expect(normalizeFollowedTag('bad tag')).toBeNull();
  expect(normalizeFollowedTag('a'.repeat(31))).toBeNull();
  expect(normalizeFollowedTag(42)).toBeNull();
});

test('sanitizeFollowedTags dedupes and caps the list', () => {
  const input = ['#OTK', 'otk', '', 'sp', 'bad tag', ...Array.from({ length: 30 }, (_, i) => `tag${i}`)];
  const tags = sanitizeFollowedTags(input);
  expect(tags[0]).toBe('otk');
  expect(tags[1]).toBe('sp');
  expect(tags).toHaveLength(MAX_FOLLOWED_TAGS);
  expect(new Set(tags).size).toBe(tags.length);
});

test('toggleFollowedTagInList adds to the front and removes existing tags', () => {
  expect(toggleFollowedTagInList(['sp'], '#OTK')).toEqual(['otk', 'sp']);
  expect(toggleFollowedTagInList(['otk', 'sp'], 'otk')).toEqual(['sp']);
  expect(toggleFollowedTagInList(['sp'], 'bad tag')).toEqual(['sp']);
  const full = Array.from({ length: MAX_FOLLOWED_TAGS }, (_, i) => `t${i}`);
  const next = toggleFollowedTagInList(full, 'new');
  expect(next).toHaveLength(MAX_FOLLOWED_TAGS);
  expect(next[0]).toBe('new');
  expect(next.at(-1)).toBe(`t${MAX_FOLLOWED_TAGS - 2}`);
});

test('parseFollowedTags tolerates corrupt storage and keys are account-scoped', () => {
  expect(parseFollowedTags(null)).toEqual([]);
  expect(parseFollowedTags('not json')).toEqual([]);
  expect(parseFollowedTags('{"a":1}')).toEqual([]);
  expect(parseFollowedTags(JSON.stringify(['#OTK', 'otk', 9, 'sp']))).toEqual(['otk', 'sp']);
  expect(followedTagsStorageKey('user-a')).toBe('otkr.followedTags.v1:user-a');
  expect(followedTagsStorageKey('user-b')).not.toBe(followedTagsStorageKey('user-a'));
});
