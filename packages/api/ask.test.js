import { expect, test } from 'bun:test';
import {
  blockAnonymousAsker,
  getAskBlocks,
  getAskProfile,
  getInboxHistory,
  getProfileAskSettings,
  getSentAsks,
  retractAsk,
  restoreAsk,
  unblockAnonymousAsker,
  updateProfileAskSettings,
  validateAskPermission,
  validateAskPrompt,
} from './index';

test('ask permission and prompt validators normalize and reject invalid values', () => {
  expect(validateAskPermission('mutuals')).toBe('mutuals');
  expect(() => validateAskPermission('strangers')).toThrow('Invalid question permission.');
  expect(validateAskPrompt('  Ask me anything  ')).toBe('Ask me anything');
  expect(validateAskPrompt('   ')).toBeNull();
  expect(() => validateAskPrompt('a'.repeat(201))).toThrow('Ask prompt cannot exceed 200 characters.');
});

test('Ask Box RPC wrappers call expected signatures cleanly', async () => {
  const rpcCalls = [];
  const profileUpdates = [];

  const client = {
    async rpc(name, args) {
      rpcCalls.push([name, args]);
      if (name === 'get_ask_profile') {
        return {
          data: [{
            id: 'u-2',
            username: 'bob',
            avatar_url: null,
            allow_anonymous_asks: true,
            ask_permission: 'followers',
            ask_prompt: 'Ask nicely',
            can_ask: true,
          }],
          error: null,
        };
      }
      if (name === 'block_anonymous_asker') return { data: { blocked: true, reported: true }, error: null };
      if (name === 'get_ask_blocks') return { data: [{ id: 'blk-1', source_ask_id: 'ask-1', source_preview: 'mean text', created_at: '2026-11-30T00:00:00Z' }], error: null };
      if (name === 'get_inbox_history') return { data: [{ id: 'ask-2', status: 'REJECTED' }], error: null };
      if (name === 'restore_ask') return { data: 'ask-2', error: null };
      if (name === 'get_sent_asks') return { data: [{ id: 'ask-3', status: 'PENDING' }], error: null };
      if (name === 'retract_ask') return { data: 'ask-3', error: null };
      return { data: null, error: null };
    },
    from(table) {
      expect(table).toBe('profiles');
      return {
        select() {
          return {
            eq() {
              return {
                async single() {
                  return {
                    data: { allow_anonymous_asks: true, ask_permission: 'mutuals', ask_prompt: 'Hi' },
                    error: null,
                  };
                },
              };
            },
          };
        },
        update(patch) {
          profileUpdates.push(patch);
          return {
            eq() {
              return {
                select() {
                  return {
                    async single() { return { data: { id: 'u-1' }, error: null }; },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  const askProfile = await getAskProfile(client, '  bob ');
  expect(askProfile.ask_permission).toBe('followers');
  expect(askProfile.can_ask).toBe(true);

  const blocked = await blockAnonymousAsker(client, 'ask-1', { reason: 'harassment', details: 'spam' });
  expect(blocked).toEqual({ blocked: true, reported: true });
  expect((await getAskBlocks(client))[0].id).toBe('blk-1');
  await unblockAnonymousAsker(client, 'blk-1');

  expect((await getInboxHistory(client, 'REJECTED'))[0].id).toBe('ask-2');
  expect(await restoreAsk(client, 'ask-2')).toBe('ask-2');
  expect((await getSentAsks(client))[0].id).toBe('ask-3');
  expect(await retractAsk(client, 'ask-3')).toBe('ask-3');

  const settings = await getProfileAskSettings(client, 'u-1');
  expect(settings).toEqual({ allowAnonymousAsks: true, askPermission: 'mutuals', askPrompt: 'Hi' });
  await updateProfileAskSettings(client, 'u-1', { askPermission: 'off', askPrompt: ' Closed ' });
  expect(profileUpdates[0]).toEqual({ ask_permission: 'off', ask_prompt: 'Closed' });

  expect(rpcCalls.map(([name]) => name)).toEqual([
    'get_ask_profile',
    'block_anonymous_asker',
    'get_ask_blocks',
    'unblock_anonymous_asker',
    'get_inbox_history',
    'restore_ask',
    'get_sent_asks',
    'retract_ask',
  ]);
});
