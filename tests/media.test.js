import { expect, test } from 'bun:test';
import { POST_MEDIA_PREFIX, SIGNED_POST_MEDIA_TTL_SECONDS, getPostMediaItems, privatePostMediaKey, resolvePostMediaUrls, refreshPostMediaUrl, presentPosts, validateOwnedPostMedia } from '../packages/api';
const key = '00000000-0000-4000-8000-000000000001/posts/11111111-1111-4111-8111-111111111111-hd.webp';
test('protected references sign through the current session, deduplicate, and preserve public legacy URLs', async () => {
  const calls = [];
  const client = { storage: { from: bucket => ({ createSignedUrls: async (keys, lifetime) => {
    calls.push({ bucket, keys, lifetime });
    return { data: keys.map(path => ({ path, signedUrl: 'https://fixture.supabase.co/storage/v1/object/sign/post-media/' + path + '?token=synthetic' })), error: null };
  } }) } };
  const reference = POST_MEDIA_PREFIX + key;
  const result = await resolvePostMediaUrls(client, [reference, reference, 'https://legacy.example.invalid/photo.webp']);
  expect(calls).toEqual([{ bucket: 'post-media', keys: [key], lifetime: SIGNED_POST_MEDIA_TTL_SECONDS }]);
  expect(result.size).toBe(1);
  await refreshPostMediaUrl(client, result.get(reference));
  expect(calls.length).toBe(2);
  expect(privatePostMediaKey('https://legacy.example.invalid/photo.webp')).toBeNull();
  expect(() => privatePostMediaKey(POST_MEDIA_PREFIX + '../private')).toThrow();
});
test('fresh signed URLs are reused per viewer namespace and refreshed on demand', async () => {
  const calls = [];
  const client = { storage: { from: () => ({ createSignedUrls: async (keys, lifetime) => {
    calls.push({ keys, lifetime });
    return { data: keys.map(path => ({ path, signedUrl: `https://fixture.invalid/${calls.length}/${path}` })), error: null };
  } }) } };
  const reference = POST_MEDIA_PREFIX + key;
  const first = await resolvePostMediaUrls(client, [reference], { namespace: 'viewer-a' });
  const again = await resolvePostMediaUrls(client, [reference], { namespace: 'viewer-a' });
  expect(again.get(reference)).toBe(first.get(reference));
  expect(calls).toHaveLength(1);
  const other = await resolvePostMediaUrls(client, [reference], { namespace: 'viewer-b' });
  expect(other.get(reference)).not.toBe(first.get(reference));
  expect(calls).toHaveLength(2);
  const forced = await resolvePostMediaUrls(client, [reference], { namespace: 'viewer-a', force: true });
  expect(forced.get(reference)).not.toBe(first.get(reference));
  expect(calls).toHaveLength(3);
});

test('post presentation signs only SD for an ordinary viewer, with trusted premium and own-upload exceptions', async () => {
  for (const premium of [false, true]) {
    const signed = [], owner = key.split('/')[0], viewer = '00000000-0000-4000-8000-000000000002';
    const client = {
      from(table) { const query = { then: resolve => resolve(table === 'profiles' ? { data: { is_premium: premium } } : { data: [] }) }; for (const method of ['select','eq','in','maybeSingle']) query[method] = () => query; return query; },
      rpc: async () => ({ data: null, error: { message: 'function not found' } }),
      storage: { from: () => ({ createSignedUrls: async keys => { signed.push(...keys); return { data: keys.map(path => ({ path, signedUrl: 'https://fixture.invalid/' + path })) }; } }) },
    };
    const post = { id: 'post', author_id: owner, image_url: POST_MEDIA_PREFIX + key, compressed_image_url: POST_MEDIA_PREFIX + key.replace('-hd.', '-sd.') };
    const [displayed] = await presentPosts(client, [post], viewer);
    expect(signed.includes(key)).toBe(premium);
    expect(displayed.image_url.endsWith(premium ? '-hd.webp' : '-sd.webp')).toBe(true);
    signed.length = 0;
    await presentPosts(client, [post], owner);
    expect(signed).toContain(key);
  }
});
test('partial or unauthorized signing fails closed instead of exposing stored references', async () => {
  const client = { storage: { from: () => ({ createSignedUrls: async () => ({ data: [{ path: key, error: 'denied', signedUrl: '' }], error: null }) }) } };
  await expect(resolvePostMediaUrls(client, [POST_MEDIA_PREFIX + key])).rejects.toThrow('Images could not be loaded');
});

test('multi-image posts sign all items in one batch and downgrade foreign HD images for ordinary viewers', async () => {
  const owner = key.split('/')[0];
  const viewer = '00000000-0000-4000-8000-000000000002';
  const hd2 = `${owner}/posts/22222222-2222-4222-8222-222222222222-hd.webp`;
  const sd2 = `${owner}/posts/22222222-2222-4222-8222-222222222222-sd.webp`;
  const hd3 = `${owner}/posts/33333333-3333-4333-8333-333333333333-hd.webp`;
  const sd3 = `${owner}/posts/33333333-3333-4333-8333-333333333333-sd.webp`;
  const post = {
    id: 'gallery-post',
    author_id: owner,
    image_url: POST_MEDIA_PREFIX + key,
    compressed_image_url: POST_MEDIA_PREFIX + key.replace('-hd.', '-sd.'),
    width: 1200,
    height: 900,
    media: [
      { image_url: POST_MEDIA_PREFIX + key, compressed_image_url: POST_MEDIA_PREFIX + key.replace('-hd.', '-sd.'), width: 1200, height: 900 },
      { image_url: POST_MEDIA_PREFIX + hd2, compressed_image_url: POST_MEDIA_PREFIX + sd2, width: 1080, height: 1350 },
      { image_url: POST_MEDIA_PREFIX + hd3, compressed_image_url: POST_MEDIA_PREFIX + sd3, width: 800, height: 800 },
    ],
  };

  for (const premium of [false, true]) {
    const calls = [];
    const client = {
      from(table) {
        const query = { then: resolve => resolve(table === 'profiles' ? { data: { is_premium: premium } } : { data: [] }) };
        for (const method of ['select', 'eq', 'in', 'maybeSingle']) query[method] = () => query;
        return query;
      },
      rpc: async () => ({ data: null, error: { message: 'function not found' } }),
      storage: {
        from: () => ({
          createSignedUrls: async keys => {
            calls.push(keys);
            return { data: keys.map(path => ({ path, signedUrl: 'https://fixture.invalid/' + path })) };
          },
        }),
      },
    };
    const [displayed] = await presentPosts(client, [post], viewer);
    expect(calls).toHaveLength(premium ? 2 : 1);
    expect(displayed.media).toHaveLength(3);
    const signedKeys = calls.flat();
    expect(signedKeys.filter(path => path.endsWith('-sd.webp'))).toHaveLength(3);
    expect(signedKeys.filter(path => path.endsWith('-hd.webp'))).toHaveLength(premium ? 3 : 0);
    expect(displayed.media.every(item => item.image_url.endsWith(premium ? '-hd.webp' : '-sd.webp'))).toBe(true);
    expect(displayed.media[1].width).toBe(1080);
    expect(displayed.media[1].height).toBe(1350);
  }
});

test('getPostMediaItems and validateOwnedPostMedia enforce bounds, fallback, and ownership', () => {
  const owner = key.split('/')[0];
  const foreign = '00000000-0000-4000-8000-000000000009';
  expect(getPostMediaItems({ image_url: POST_MEDIA_PREFIX + key, width: 100, height: 200 })).toEqual([
    { image_url: POST_MEDIA_PREFIX + key, compressed_image_url: null, width: 100, height: 200 },
  ]);

  const valid = Array.from({ length: 9 }, (_, i) => ({
    image_url: `${POST_MEDIA_PREFIX}${owner}/posts/11111111-1111-4111-8111-11111111111${i}-hd.webp`,
    compressed_image_url: `${POST_MEDIA_PREFIX}${owner}/posts/11111111-1111-4111-8111-11111111111${i}-sd.webp`,
    width: 800,
    height: 600,
  }));
  expect(validateOwnedPostMedia(valid, owner)).toHaveLength(9);
  expect(() => validateOwnedPostMedia([...valid, valid[0]], owner)).toThrow('9 images');
  expect(() => validateOwnedPostMedia([{ image_url: `${POST_MEDIA_PREFIX}${foreign}/posts/11111111-1111-4111-8111-111111111110-hd.webp` }], owner)).toThrow('ownership');
  expect(() => validateOwnedPostMedia([valid[0], valid[0]], owner)).toThrow('Duplicate');
});
