import { expect, test } from 'bun:test';
import {
  MAX_RECENT_SEARCHES,
  addRecentSearchToList,
  normalizeRecentSearch,
  parseRecentSearches,
  recentSearchesStorageKey,
  sanitizeRecentSearches,
} from '../mobile/utils/recent-searches-model.ts';

test('normalizeRecentSearch trims, collapses whitespace and bounds length', () => {
  expect(normalizeRecentSearch('  otk   sp  ')).toBe('otk sp');
  expect(normalizeRecentSearch('   ')).toBeNull();
  expect(normalizeRecentSearch('#otk')).toBe('#otk');
  expect(normalizeRecentSearch(42)).toBeNull();
  expect(normalizeRecentSearch('x'.repeat(120))).toHaveLength(80);
});

test('addRecentSearchToList dedupes case-insensitively and moves hits to the front', () => {
  expect(addRecentSearchToList(['Otk', 'spanking'], ' otk ')).toEqual(['otk', 'spanking']);
  expect(addRecentSearchToList(['#otk'], 'otk')).toEqual(['otk', '#otk']);
  expect(addRecentSearchToList(['#otk'], '   ')).toEqual(['#otk']);
});

test('recent searches stay capped and tolerate corrupt storage', () => {
  let list = [];
  for (let i = 0; i < MAX_RECENT_SEARCHES + 4; i++) {
    list = addRecentSearchToList(list, `term ${i}`);
  }
  expect(list).toHaveLength(MAX_RECENT_SEARCHES);
  expect(list[0]).toBe(`term ${MAX_RECENT_SEARCHES + 3}`);
  expect(list.at(-1)).toBe('term 4');

  expect(parseRecentSearches(null)).toEqual([]);
  expect(parseRecentSearches('not json')).toEqual([]);
  expect(parseRecentSearches('{"a":1}')).toEqual([]);
  expect(parseRecentSearches(JSON.stringify(['#OTK', '#otk', 5, '', 'sp']))).toEqual(['#OTK', 'sp']);
  expect(sanitizeRecentSearches(['a', 'A', 'b'])).toEqual(['a', 'b']);
  expect(recentSearchesStorageKey('user-a')).toBe('otkr.recentSearches.v1:user-a');
  expect(recentSearchesStorageKey('user-b')).not.toBe(recentSearchesStorageKey('user-a'));
});
