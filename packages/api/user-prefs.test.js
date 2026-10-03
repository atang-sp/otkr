import { expect, test } from 'bun:test';
import { getBlocks, muteTag } from './user-prefs';
import { saveUserSettings } from './settings';

test('single-tag edits reject mixed invalid input before writing and preserve every valid tag', async () => {
  const writes = [];
  const client = { from: () => ({ upsert: async value => { writes.push(value); return {}; } }) };
  await expect(muteTag(client, 'owner', 'care, ' + 'x'.repeat(31))).rejects.toThrow('30');
  await expect(muteTag(client, 'owner', 'care, sp')).rejects.toThrow('one valid tag');
  await expect(muteTag(client, 'owner', '😀'.repeat(16))).rejects.toThrow('30');
  expect(writes).toHaveLength(0);
  await muteTag(client, 'owner', '#CARE care', 'blur');
  expect(writes).toEqual([{ user_id: 'owner', tag: 'care', action: 'blur' }]);
});

test('blocked users preserve RPC relation shape and read failure never becomes an empty list', async () => {
  const rows = [{ blocker_id: 'owner', blocked_id: 'other', created_at: 'now', blocked: { username: 'reader', avatar_url: null } }, { blocker_id: 'someone-else', blocked_id: 'third' }];
  expect(await getBlocks({ rpc: async () => ({ data: rows }) }, 'owner')).toEqual([rows[0]]);
  await expect(getBlocks({ rpc: async () => ({ error: {} }) }, 'owner')).rejects.toThrow('could not be loaded');
});

test('settings updates keep the authenticated account identity even with untyped input', async () => {
  let saved;
  const client = { from: () => ({ upsert: value => { saved = value; return { select: () => ({ single: async () => ({ data: value }) }) }; } }) };
  await saveUserSettings(client, 'owner', { user_id: 'forged', locale: 'fr' });
  expect(saved).toEqual({ user_id: 'owner', locale: 'fr' });
});
