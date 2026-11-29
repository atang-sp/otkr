import { expect, test } from 'bun:test';
import {
  discoverProfiles,
  formatDistanceLabel,
  getDiscoverFilterOptions,
  haversineKm,
  skipDiscoverTarget,
  unskipDiscoverTarget,
  clearDiscoverSkips,
  touchLastActive,
  allocateShowcaseInvite,
} from './discover';

function makeRow(id, overrides = {}) {
  return {
    id,
    username: `user_${id}`,
    avatar_url: null,
    bio: null,
    role: null,
    pronouns: null,
    kinks: [],
    location_region: 'Shanghai',
    is_premium: false,
    is_banned: false,
    invited_by: null,
    allow_anonymous_asks: true,
    muted_tags: [],
    push_token: null,
    created_at: '2026-11-20T00:00:00Z',
    distance_m: null,
    ...overrides,
  };
}

function makeShowcaseRow(id, overrides = {}) {
  return {
    id,
    source: 'discourse',
    source_user_id: `src_${id}`,
    source_username: `forum_${id}`,
    username: `forum_${id}`,
    avatar_url: null,
    bio: null,
    role: null,
    kinks: [],
    location_region: 'Shanghai',
    created_at: '2026-11-20T00:00:00Z',
    distance_m: null,
    ...overrides,
  };
}

function createMockClient({ nearby = [], showcase = [], viewerBottles = [], candidateBottles = [], rpcHandler } = {}) {
  return {
    async rpc(name, args) {
      if (rpcHandler) return rpcHandler(name, args);
      if (name === 'discover_nearby') {
        const start = args.p_offset ?? 0;
        return { data: nearby.slice(start, start + (args.p_limit ?? 20)), error: null };
      }
      if (name === 'discover_nearby_showcase') {
        const start = args.p_offset ?? 0;
        return { data: showcase.slice(start, start + (args.p_limit ?? 10)), error: null };
      }
      return { data: [], error: null };
    },
    from(table) {
      if (table !== 'user_bottles') throw new Error(`Unexpected table ${table}`);
      return {
        select() {
          return {
            async eq() { return { data: viewerBottles, error: null }; },
            async in(_col, ids) { return { data: candidateBottles.filter(b => ids.includes(b.user_id)), error: null }; },
          };
        },
      };
    },
  };
}

test('unlimited discovery sends a null radius to real and showcase queries', async () => {
  const calls = [];
  const client = createMockClient({
    rpcHandler(name, args) {
      calls.push([name, args.p_radius_m]);
      return { data: [], error: null };
    },
  });
  for (const radiusKm of [undefined, null, 25]) {
    await discoverProfiles(client, 'viewer', { latitude: 0, longitude: 0, radiusKm });
  }
  expect(calls).toEqual([
    ['discover_nearby', null],
    ['discover_nearby_showcase', null],
    ['discover_nearby', null],
    ['discover_nearby_showcase', null],
    ['discover_nearby', 25000],
    ['discover_nearby_showcase', 25000],
  ]);
});

test('formatDistanceLabel and haversineKm produce privacy-safe distance bands', () => {
  expect(formatDistanceLabel(null)).toBeNull();
  expect(formatDistanceLabel(0.5)).toBe('< 1 km');
  expect(formatDistanceLabel(1)).toBe('1-5 km');
  expect(formatDistanceLabel(4.9)).toBe('1-5 km');
  expect(formatDistanceLabel(5)).toBe('5-20 km');
  expect(formatDistanceLabel(19.9)).toBe('5-20 km');
  expect(formatDistanceLabel(20)).toBe('sameCity');
  expect(formatDistanceLabel(99.9)).toBe('sameCity');
  expect(formatDistanceLabel(100)).toBeNull();
  expect(Math.round(haversineKm(31.2304, 121.4737, 31.2304, 121.4737))).toBe(0);
  expect(haversineKm(31.2304, 121.4737, 39.9042, 116.4074)).toBeGreaterThan(1000);
});

test('discoverProfiles sorts real before showcase, preserves DB order in distance bands, and picks best bottle match', async () => {
  const templateA = { id: 'tpl-a', creator_id: null, title: 'bottle_title', schema: [{ section_name: 'Tools', labels: ['Hand', 'Paddle'] }] };
  const templateB = { id: 'tpl-b', creator_id: 'creator-1', title: 'Custom Roles', schema: [{ section_name: 'Roles', labels: ['Strict', 'Gentle'] }] };

  const client = createMockClient({
    nearby: [
      makeRow('near1', { distance_m: 3000 }),
      makeRow('near2', { distance_m: 3000 }),
      makeRow('cityLow', { distance_m: null }),
      makeRow('cityHigh', { distance_m: null }),
    ],
    showcase: [
      makeShowcaseRow('sc1', { distance_m: 500 }),
    ],
    viewerBottles: [
      { user_id: 'viewer', template_id: 'tpl-a', answers: { Hand: 90, Paddle: 80 }, bottle_templates: templateA },
      { user_id: 'viewer', template_id: 'tpl-b', answers: { Strict: 90, Gentle: 20 }, bottle_templates: templateB },
    ],
    candidateBottles: [
      { user_id: 'near2', template_id: 'tpl-a', answers: { Hand: 90, Paddle: 80 }, bottle_templates: templateA },
      { user_id: 'cityLow', template_id: 'tpl-b', answers: { Strict: 20, Gentle: 90 }, bottle_templates: templateB },
      { user_id: 'cityHigh', template_id: 'tpl-a', answers: { Hand: 90, Paddle: 10 }, bottle_templates: templateA },
      { user_id: 'cityHigh', template_id: 'tpl-b', answers: { Strict: 90, Gentle: 10 }, bottle_templates: templateB },
    ],
  });

  const result = await discoverProfiles(client, 'viewer', { latitude: 31.2, longitude: 121.4 }, { limit: 10 });
  expect(result.profiles.map(p => p.id)).toEqual(['near1', 'near2', 'cityHigh', 'cityLow', 'sc1']);
  expect(result.profiles.find(p => p.id === 'near1')?.location_visibility).toBe('precise');
  expect(result.profiles.find(p => p.id === 'cityHigh')?.location_visibility).toBeNull();
  expect(result.profiles.find(p => p.id === 'cityHigh')?.compatibility).toEqual({ percentage: 100, overlap: ['Hand'], localizeLabels: true });
  expect(result.profiles.find(p => p.id === 'cityLow')?.compatibility).toEqual({ percentage: 0, overlap: [], localizeLabels: false });
  expect(result.profiles.find(p => p.id === 'sc1')?.is_showcase).toBe(true);
});

test('discoverProfiles tracks real and showcase pagination offsets independently', async () => {
  const client = createMockClient({
    nearby: [makeRow('r1'), makeRow('r2'), makeRow('r3')],
    showcase: [makeShowcaseRow('s1'), makeShowcaseRow('s2'), makeShowcaseRow('s3')],
  });

  const page1 = await discoverProfiles(client, 'viewer', {}, { limit: 4, offset: 0, showcaseOffset: 0 });
  expect(page1.profiles.map(p => p.id)).toEqual(['r1', 'r2', 'r3', 's1']);
  expect(page1.hasMore).toBe(true);
  expect(page1.nextOffset).toBe(3);
  expect(page1.nextShowcaseOffset).toBe(1);

  const page2 = await discoverProfiles(client, 'viewer', {}, {
    limit: 4,
    offset: page1.nextOffset,
    showcaseOffset: page1.nextShowcaseOffset,
  });
  expect(page2.profiles.map(p => p.id)).toEqual(['s2', 's3']);
  expect(page2.hasMore).toBe(false);
  expect(page2.nextOffset).toBe(3);
  expect(page2.nextShowcaseOffset).toBe(3);
});

test('discoverProfiles prioritizes pinned bottles, filters >=100km visibility, forwards excludeIds and activity_band', async () => {
  const calls = [];
  const templateA = { id: 'tpl-a', creator_id: null, title: 'bottle_title', schema: [{ section_name: 'Tools', labels: ['Hand', 'Paddle'] }] };
  const templateB = { id: 'tpl-b', creator_id: 'c1', title: 'Custom', schema: [{ section_name: 'Roles', labels: ['Strict', 'Gentle'] }] };
  const client = {
    async rpc(name, args) {
      calls.push([name, args]);
      if (name === 'discover_nearby') {
        return {
          data: [
            makeRow('u1', { distance_m: 100000, activity_band: 'today' }),
          ],
          error: null,
        };
      }
      return { data: [], error: null };
    },
    from() {
      return {
        select() {
          return {
            async eq() {
              return {
                data: [
                  { user_id: 'viewer', template_id: 'tpl-a', answers: { Hand: 90, Paddle: 90 }, bottle_templates: templateA },
                  { user_id: 'viewer', template_id: 'tpl-b', answers: { Strict: 90, Gentle: 20 }, bottle_templates: templateB },
                ],
                error: null,
              };
            },
            async in() {
              return {
                data: [
                  { user_id: 'u1', template_id: 'tpl-a', is_pinned: false, answers: { Hand: 90, Paddle: 90 }, bottle_templates: templateA },
                  { user_id: 'u1', template_id: 'tpl-b', is_pinned: true, answers: { Strict: 90, Gentle: 90 }, bottle_templates: templateB },
                ],
                error: null,
              };
            },
          };
        },
      };
    },
  };

  const result = await discoverProfiles(
    client,
    'viewer',
    { latitude: 31.2, longitude: 121.4, radiusKm: 10, includeCityOnly: true },
    { excludeRealIds: ['seen-1'], excludeShowcaseIds: ['seen-sc-1'] },
  );

  expect(calls[0][1].p_include_city_only).toBe(true);
  expect(calls[0][1].p_exclude_ids).toEqual(['seen-1']);
  expect(calls[1][1].p_exclude_ids).toEqual(['seen-sc-1']);
  expect(result.profiles[0].location_visibility).toBeNull();
  expect(result.profiles[0].activity_band).toBe('today');
  expect(result.profiles[0].compatibility).toEqual({ percentage: 50, overlap: ['Strict'], localizeLabels: false });
});

test('skip, clear, touchLastActive, and allocateShowcaseInvite invoke RPCs cleanly', async () => {
  const rpcCalls = [];
  const client = {
    async rpc(name, args) {
      rpcCalls.push([name, args]);
      if (name === 'allocate_showcase_invite') {
        return { data: { code: 'ABCD1234', status: 'created_and_allocated' }, error: null };
      }
      return { data: null, error: null };
    },
  };

  await skipDiscoverTarget(client, 'profile', 'p-1');
  await clearDiscoverSkips(client);
  await touchLastActive(client);
  const alloc = await allocateShowcaseInvite(client, 'sc-1');

  expect(rpcCalls).toEqual([
    ['skip_discover_target', { p_target_type: 'profile', p_target_id: 'p-1' }],
    ['clear_discover_skips', undefined],
    ['touch_last_active', undefined],
    ['allocate_showcase_invite', { p_showcase_id: 'sc-1' }],
  ]);
  expect(alloc).toEqual({ code: 'ABCD1234', status: 'created_and_allocated' });
});

test('discoverProfiles forwards kink, applies minCompatibility threshold, and unskipDiscoverTarget/filterOptions call RPCs', async () => {
  const rpcCalls = [];
  const templateA = { id: 'tpl-a', creator_id: null, title: 'bottle_title', schema: [{ section_name: 'Tools', labels: ['Hand', 'Paddle'] }] };
  const client = {
    async rpc(name, args) {
      rpcCalls.push([name, args]);
      if (name === 'discover_nearby') {
        return { data: [makeRow('high'), makeRow('low')], error: null };
      }
      if (name === 'get_discover_filter_options') {
        return { data: { regions: ['Shanghai'], roles: ['Switch'], kinks: ['Bondage'] }, error: null };
      }
      return { data: null, error: null };
    },
    from() {
      return {
        select() {
          return {
            async eq() {
              return { data: [{ user_id: 'viewer', template_id: 'tpl-a', answers: { Hand: 90, Paddle: 10 }, bottle_templates: templateA }], error: null };
            },
            async in() {
              return {
                data: [
                  { user_id: 'high', template_id: 'tpl-a', answers: { Hand: 90, Paddle: 10 }, bottle_templates: templateA },
                  { user_id: 'low', template_id: 'tpl-a', answers: { Hand: 90, Paddle: 90 }, bottle_templates: templateA },
                ],
                error: null,
              };
            },
          };
        },
      };
    },
  };

  const result = await discoverProfiles(client, 'viewer', { kink: 'Bondage', minCompatibility: 75 });
  expect(rpcCalls[0][0]).toBe('discover_nearby');
  expect(rpcCalls[0][1].p_kink).toBe('Bondage');
  expect(rpcCalls.some(([n]) => n === 'discover_nearby_showcase')).toBe(false);
  expect(result.profiles.map(p => p.id)).toEqual(['high']);

  const options = await getDiscoverFilterOptions(client);
  expect(options).toEqual({ regions: ['Shanghai'], roles: ['Switch'], kinks: ['Bondage'] });

  await unskipDiscoverTarget(client, 'showcase', 'sc-9');
  expect(rpcCalls.at(-1)).toEqual(['unskip_discover_target', { p_target_type: 'showcase', p_target_id: 'sc-9' }]);
});
