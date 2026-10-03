import { expect, test } from 'bun:test';
import { POST_MEDIA_PREFIX, privatePostMediaKey, resolvePostMediaUrls, refreshPostMediaUrl, presentPosts } from '../packages/api';
const key = '00000000-0000-4000-8000-000000000001/posts/11111111-1111-4111-8111-111111111111-hd.webp';
test('protected references sign through the current session, deduplicate, and preserve public legacy URLs', async () => {
  const calls = [];
  const client = { storage: { from: bucket => ({ createSignedUrls: async (keys, lifetime) => {
    calls.push({ bucket, keys, lifetime });
    return { data: keys.map(path => ({ path, signedUrl: 'https://fixture.supabase.co/storage/v1/object/sign/post-media/' + path + '?token=synthetic' })), error: null };
  } }) } };
  const reference = POST_MEDIA_PREFIX + key;
  const result = await resolvePostMediaUrls(client, [reference, reference, 'https://legacy.example.invalid/photo.webp']);
  expect(calls).toEqual([{ bucket: 'post-media', keys: [key], lifetime: 60 }]);
  expect(result.size).toBe(1);
  await refreshPostMediaUrl(client, result.get(reference));
  expect(calls.length).toBe(2);
  expect(privatePostMediaKey('https://legacy.example.invalid/photo.webp')).toBeNull();
  expect(() => privatePostMediaKey(POST_MEDIA_PREFIX + '../private')).toThrow();
});
test('post presentation signs only SD for an ordinary viewer, with trusted premium and own-upload exceptions', async () => {
  for (const premium of [false, true]) {
    const signed = [], owner = key.split('/')[0], viewer = '00000000-0000-4000-8000-000000000002';
    const client = {
      from(table) { const query = { then: resolve => resolve(table === 'profiles' ? { data: { is_premium: premium } } : { data: [] }) }; for (const method of ['select','eq','in','maybeSingle']) query[method] = () => query; return query; },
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
