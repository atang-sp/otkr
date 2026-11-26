import { expect, test } from 'bun:test';
import { discoverProfiles } from './discover';

test('unlimited discovery sends a null radius to real and showcase queries', async () => {
  const calls = [];
  const client = {
    async rpc(name, args) {
      calls.push([name, args.p_radius_m]);
      return { data: [], error: null };
    },
  };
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
