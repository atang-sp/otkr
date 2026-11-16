import { expect, test } from 'bun:test';
import { loadCommentPage, mergeComments } from './comments';
test('comments load beyond the first page with stable timestamp ties and visible failures', async () => {
  const stamp = '2026-10-03T00:00:00.123456+00:00';
  const rows = Array.from({ length: 65 }, (_, i) => ({ id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'), created_at: stamp, profiles: [{ username: 'reader' }] }));
  const calls = [];
  let requests = 0;
  const client = { from() {
    const batch = [rows.slice(0, 31), rows.slice(30, 61), rows.slice(60)][requests++];
    const query = { then: resolve => resolve({ data: batch }) };
    for (const key of ['select','eq','is','order','limit','or']) query[key] = (...args) => { calls.push([key, ...args]); return query; };
    return query;
  } };
  const first = await loadCommentPage(client, 'post');
  const second = await loadCommentPage(client, 'post', { after: first.cursor });
  const third = await loadCommentPage(client, 'post', { after: second.cursor });
  expect(mergeComments(first.comments, [...second.comments, ...third.comments, first.comments[0]])).toHaveLength(65);
  expect(first.comments[0].profiles.username).toBe('reader');
  expect(first.hasMore).toBe(true); expect(third.hasMore).toBe(false);
  expect(calls).toContainEqual(['order','id',{ascending:true}]);
  expect(calls.find(call => call[0] === 'or')[1]).toContain('id.gt.' + first.cursor.id);
  const denied = { from() { const query = { then: resolve => resolve({ error: {} }) }; for (const key of ['select','eq','is','order','limit']) query[key] = () => query; return query; } };
  await expect(loadCommentPage(denied, 'post')).rejects.toThrow('Could not load comments');
});
