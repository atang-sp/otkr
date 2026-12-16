import { expect, test } from 'bun:test';
import {
  MAX_DRAFTS,
  draftPreview,
  hasDraftContent,
  makeDraft,
  parseDraftList,
  removeDraft,
  upsertDraft,
} from '../mobile/utils/draft-model.ts';

const input = {
  title: 'My draft',
  caption: 'Draft body',
  tags: '#otk, sp',
  visibility: 'followers_only',
  isNsfw: true,
  selectedBottleId: 'bottle-1',
};

test('makeDraft keeps id and createdAt when updating and clamps fields', () => {
  const created = makeDraft(input, null, 1000);
  expect(created.id.startsWith('draft-')).toBe(true);
  expect(created.createdAt).toBe(1000);
  expect(created.updatedAt).toBe(1000);
  expect(created.visibility).toBe('followers_only');

  const updated = makeDraft({ ...input, title: 'x'.repeat(500), visibility: 'weird', caption: 'next' }, created, 2000);
  expect(updated.id).toBe(created.id);
  expect(updated.createdAt).toBe(1000);
  expect(updated.updatedAt).toBe(2000);
  expect(updated.title).toHaveLength(200);
  expect(updated.visibility).toBe('public');
  expect(updated.caption).toBe('next');
});

test('hasDraftContent ignores whitespace-only fields but keeps selected bottle', () => {
  expect(hasDraftContent(makeDraft({ ...input, title: ' ', caption: '  ', tags: '', selectedBottleId: null }))).toBe(false);
  expect(hasDraftContent(makeDraft({ ...input, title: '', caption: '', tags: '', selectedBottleId: 'b1' }))).toBe(true);
});

test('upsertDraft replaces by id, sorts newest first and caps the list', () => {
  let drafts = [];
  for (let i = 0; i < MAX_DRAFTS + 3; i++) {
    drafts = upsertDraft(drafts, makeDraft({ ...input, title: `draft-${i}` }, null, 1000 + i));
  }
  expect(drafts).toHaveLength(MAX_DRAFTS);
  expect(drafts[0].title).toBe(`draft-${MAX_DRAFTS + 2}`);
  expect(drafts.at(-1).title).toBe('draft-3');

  const target = drafts[5];
  const updated = { ...target, title: 'updated', updatedAt: 99999 };
  const next = upsertDraft(drafts, updated);
  expect(next).toHaveLength(MAX_DRAFTS);
  expect(next[0].id).toBe(target.id);
  expect(next[0].title).toBe('updated');
  expect(next.filter(item => item.id === target.id)).toHaveLength(1);
});

test('removeDraft removes only the requested id', () => {
  const a = makeDraft({ ...input, title: 'a' }, null, 1);
  const b = makeDraft({ ...input, title: 'b' }, null, 2);
  expect(removeDraft([b, a], b.id)).toEqual([a]);
});

test('parseDraftList recovers valid drafts, drops corrupt entries, dedupes ids and caps size', () => {
  expect(parseDraftList(null)).toEqual([]);
  expect(parseDraftList('not json')).toEqual([]);
  expect(parseDraftList('{"a":1}')).toEqual([]);

  const rows = [
    null,
    { id: '', title: 'no id' },
    { id: 'empty', title: ' ', caption: '', tags: '', selectedBottleId: null },
    { id: 'dup', title: 'first', updatedAt: 5 },
    { id: 'dup', title: 'second', updatedAt: 9 },
    { id: 'valid', title: 'ok', caption: 'body', tags: '#x', visibility: 'private', isNsfw: true, selectedBottleId: 'b', createdAt: 1, updatedAt: 3 },
    { id: 'bad-fields', title: 7, caption: ['x'], visibility: 'bogus', isNsfw: 'yes', createdAt: 'nope', updatedAt: null },
  ];
  const parsed = parseDraftList(JSON.stringify(rows));
  expect(parsed.map(d => d.id)).toEqual(['dup', 'valid']);
  const valid = parsed.find(d => d.id === 'valid');
  expect(valid.visibility).toBe('private');
  expect(valid.isNsfw).toBe(true);
  expect(valid.selectedBottleId).toBe('b');
  expect(parsed.filter(d => d.id === 'dup')).toHaveLength(1);
  expect(parsed.find(d => d.id === 'dup').title).toBe('first');
  const bad = parsed.find(d => d.id === 'bad-fields');
  expect(bad).toBeUndefined();
});

test('draftPreview trims fields and truncates long excerpts', () => {
  expect(draftPreview({ title: '  hi ', caption: '  short  ' })).toEqual({ title: 'hi', excerpt: 'short' });
  const long = draftPreview({ title: '', caption: 'a'.repeat(200) });
  expect(long.excerpt).toHaveLength(140);
  expect(long.excerpt.endsWith('…')).toBe(true);
});
