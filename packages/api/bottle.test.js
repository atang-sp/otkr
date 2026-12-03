import { expect, test } from 'bun:test';
import { bottleSections, bottleAnswers, bottleCompatibility, bottleMatchDetails, preserveHistoricalAnswers } from './preference-bottles';
import { validateTemplate, normalizeBottleInput } from './bottle-validation';
import { getBottleShareStatus, getBottleTemplateCatalog, getTemplateRespondents, pinUserBottle, saveUserBottle, shareBottleToFeed } from './bottle';
test('SP grouped templates and historical tag options retain label identity', () => {
  expect(bottleSections([{ section_name: 'Tools', labels: ['Hand', 'Paddle'] }])).toEqual([{ section_name: 'Tools', labels: ['Hand', 'Paddle'] }]);
  expect(bottleSections([{ type: 'tags', label: 'Old tools', options: ['Hand'] }])).toEqual([{ section_name: 'Old tools', labels: ['Hand'] }]);
  expect(bottleAnswers({ Hand: 125, Paddle: -5, Cane: NaN })).toEqual({ Hand: 100, Paddle: 0, Cane: 0 });
});
test('matching preserves the Web threshold and exposes exactly the overlapping preferences', () => {
  expect(bottleCompatibility({ Hand: 100, Paddle: 51, Cane: 50 }, { Hand: 60, Paddle: 0, Cane: 100 })).toEqual({ percentage: 50, overlap: ['Hand'] });
  expect(bottleCompatibility({}, { Hand: 100 })).toEqual({ percentage: null, overlap: [] });
});
test('answers validate percentages, color, unknown keys and fill untouched bottles with zero', () => {
  const schema = [{ section_name: 'Tools', labels: ['Hand', 'Paddle'] }];
  expect(normalizeBottleInput(schema, { Hand: 80 }, '#9370DB')).toEqual({ answers: { Hand: 80, Paddle: 0 }, color_hex: '#9370DB' });
  for (const answers of [{ Hand: 101 }, { Hand: Infinity }, { Hand: '80' }, { Unknown: 20 }, []]) expect(() => normalizeBottleInput(schema, answers, '#9370DB')).toThrow();
  expect(() => normalizeBottleInput(schema, {}, 'url(javascript:bad)')).toThrow();
});
test('custom schemas require bounded and distinct preference labels', () => {
  expect(validateTemplate({ title: ' Custom ', schema: [{ section_name: 'Tools', labels: ['Hand'] }] }).title).toBe('Custom');
  expect(() => validateTemplate({ title: 'Custom', schema: [{ section_name: 'Tools', labels: ['Hand', 'Hand'] }] })).toThrow();
  expect(() => validateTemplate({ title: 'Custom', schema: [] })).toThrow();
});

test('historical typed answers become readable without erasing opaque fields', () => {
  const schema = [{id:'tools',type:'tags',label:'Tools',options:['Hand','Paddle']}];
  const old = { tools:['Hand'], note:'historical text' };
  expect(bottleAnswers(old,schema)).toEqual({Hand:100,Paddle:0});
  expect(bottleAnswers({...old,Hand:70},schema)).toEqual({Hand:70,Paddle:0});
  expect(preserveHistoricalAnswers(schema,old,{Hand:70,Paddle:20})).toEqual({...old,Hand:70,Paddle:20});
  expect(old).toEqual({tools:['Hand'],note:'historical text'});
});

test('shareBottleToFeed publishes via publish_post RPC, getBottleShareStatus returns Map, and pinUserBottle invokes RPC', async () => {
  const rpcCalls = [];
  const client = {
    async rpc(name, args) {
      rpcCalls.push([name, args]);
      if (name === 'publish_post') return { data: 'post-1', error: null };
      return { data: null, error: null };
    },
    from(table) {
      if (table === 'user_bottles') {
        return {
          select() {
            return {
              eq() {
                return {
                  eq() {
                    return {
                      async single() { return { data: { id: 'ub-1', user_id: 'u-1' }, error: null }; },
                    };
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'profiles') {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() { return { data: { is_premium: false }, error: null }; },
                };
              },
            };
          },
        };
      }
      if (table === 'posts') {
        return {
          select() {
            return {
              eq(_col, val) {
                return {
                  async maybeSingle() {
                    if (val === 'post-1') {
                      return {
                        data: {
                          id: 'post-1',
                          author_id: 'u-1',
                          caption: 'My bottle',
                          visibility: 'mutuals_only',
                          is_nsfw: true,
                          tags: ['sp', 'otk'],
                          user_bottle_id: 'ub-1',
                        },
                        error: null,
                      };
                    }
                    return { data: null, error: null };
                  },
                };
              },
              in() {
                return {
                  async not() {
                    return { data: [{ id: 'post-1', user_bottle_id: 'ub-1' }], error: null };
                  },
                };
              },
            };
          },
          insert() {
            throw new Error('shareBottleToFeed must use publish_post RPC instead of direct posts.insert');
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const shared = await shareBottleToFeed(client, 'u-1', 'ub-1', {
    caption: 'My bottle',
    visibility: 'mutuals_only',
    isNsfw: true,
    tags: '#sp, otk',
  });
  expect(shared.id).toBe('post-1');
  expect(rpcCalls[0]).toEqual([
    'publish_post',
    {
      p_post: {
        title: null,
        caption: 'My bottle',
        tags: ['sp', 'otk'],
        visibility: 'mutuals_only',
        is_nsfw: true,
        user_bottle_id: 'ub-1',
        media: [],
      },
      p_ask_ids: [],
    },
  ]);

  const shareMap = await getBottleShareStatus(client, ['ub-1']);
  expect(shareMap.get('ub-1')).toBe('post-1');

  await pinUserBottle(client, 'ub-1');
  expect(rpcCalls[1]).toEqual(['pin_user_bottle', { p_bottle_id: 'ub-1' }]);
});

test('bottleMatchDetails detects hard limit conflicts and computes bidirectional affinity', () => {
  const details = bottleMatchDetails(
    { Hand: 90, Cane: 0, Blindfold: 75, Warm: 50 },
    { Hand: 80, Cane: 85, Blindfold: 0, Warm: 50 },
  );
  expect(details.percentage).toBe(50);
  expect(details.overlap).toEqual(['Hand']);
  expect(details.conflicts.map(c => c.label)).toEqual(['Cane', 'Blindfold']);
  expect(details.bidirectionalScore).toBe(58);
  expect(bottleMatchDetails({}, {}).bidirectionalScore).toBeNull();
});

test('getBottleTemplateCatalog normalizes creator relations and getTemplateRespondents calls RPC', async () => {
  const rpcCalls = [];
  const client = {
    async rpc(name, args) {
      rpcCalls.push([name, args]);
      return { data: [{ user_id: 'u-2', username: 'alice' }], error: null };
    },
    from(table) {
      expect(table).toBe('bottle_templates');
      return {
        select() {
          return {
            is() {
              return {
                order() {
                  return {
                    async order() {
                      return {
                        data: [
                          { id: 't1', title: 'Custom', usage_count: 12, creator: [{ username: 'bob', avatar_url: null }] },
                        ],
                        error: null,
                      };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  const catalog = await getBottleTemplateCatalog(client);
  expect(catalog[0].creator).toEqual({ username: 'bob', avatar_url: null });

  const resp = await getTemplateRespondents(client, 't1', { limit: 15, offset: 5 });
  expect(resp).toEqual([{ user_id: 'u-2', username: 'alice' }]);
  expect(rpcCalls).toEqual([['get_template_respondents', { p_template_id: 't1', p_limit: 15, p_offset: 5 }]]);
});

test('saveUserBottle inserts new bottles and updates only granted mutable columns for existing bottles', async () => {
  const ops = [];
  let existingRow = null;
  const client = {
    from(table) {
      if (table === 'bottle_templates') {
        return {
          select() {
            return {
              eq() {
                return {
                  async single() {
                    return {
                      data: {
                        id: 'tpl-1',
                        schema: [{ section_name: 'Tools', labels: ['Hand', 'Paddle'] }],
                      },
                      error: null,
                    };
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'user_bottles') {
        return {
          select() {
            return {
              eq() {
                return {
                  eq() {
                    return {
                      async maybeSingle() {
                        return { data: existingRow, error: null };
                      },
                    };
                  },
                };
              },
            };
          },
          insert(payload) {
            ops.push({ type: 'insert', payload });
            return {
              select() {
                return {
                  async single() {
                    return { data: { id: 'ub-1', ...payload }, error: null };
                  },
                };
              },
            };
          },
          update(payload) {
            ops.push({ type: 'update', payload });
            return {
              eq() {
                return {
                  eq() {
                    return {
                      select() {
                        return {
                          async single() {
                            return { data: { id: 'ub-1', ...payload }, error: null };
                          },
                        };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  await saveUserBottle(client, 'u-1', 'tpl-1', { Hand: 50 }, '#9370DB');
  expect(ops[0].type).toBe('insert');
  expect(ops[0].payload.user_id).toBe('u-1');
  expect(ops[0].payload.template_id).toBe('tpl-1');

  existingRow = { id: 'ub-1', answers: { Hand: 50, Paddle: 0, legacy_note: 'keep' } };
  await saveUserBottle(client, 'u-1', 'tpl-1', { Hand: 75, Paddle: 25 }, '#ef4444');
  expect(ops[1].type).toBe('update');
  expect(ops[1].payload.user_id).toBeUndefined();
  expect(ops[1].payload.template_id).toBeUndefined();
  expect(ops[1].payload.answers).toEqual({ Hand: 75, Paddle: 25, legacy_note: 'keep' });
  expect(ops[1].payload.color_hex).toBe('#ef4444');
});
