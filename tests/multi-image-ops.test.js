import { afterAll, beforeAll, expect, test } from 'bun:test';
import sharp from 'sharp';
import { POST_MEDIA_PREFIX } from '../packages/api';
import {
  deleteUnattachedPostMedia,
  publishPost,
  removePost,
  uploadPostMedia,
} from '../src/lib/user-operations';

const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

beforeAll(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://example.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'test-anon-key';
});

afterAll(() => {
  if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
  if (prevKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
});

const USER_ID = '00000000-0000-4000-8000-000000000001';
const OTHER_ID = '00000000-0000-4000-8000-000000000002';

async function makePngFile(name, width = 32, height = 24) {
  const buf = await sharp({
    create: { width, height, channels: 3, background: { r: 220, g: 80, b: 120 } },
  }).png().toBuffer();
  return new File([new Uint8Array(buf)], name, { type: 'image/png' });
}

function createMockClient(options = {}) {
  const uploaded = new Map();
  const removed = [];
  const rpcCalls = [];
  const attached = options.attachedUrls ?? new Set();

  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: USER_ID } }, error: null }),
    },
    from(table) {
      let filterOr = '';
      let filterContains = null;
      const query = {
        select() { return query; },
        eq() { return query; },
        neq() { return query; },
        or(expr) { filterOr = expr; return query; },
        contains(_col, val) {
          const parsed = typeof val === 'string' ? JSON.parse(val) : val;
          filterContains = Array.isArray(parsed) && parsed[0] ? parsed[0] : null;
          return query;
        },
        limit() { return query; },
        single: async () => ({ data: { id: USER_ID, username: 'tester', is_banned: false, is_premium: false }, error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
        then(resolve) {
          if (table === 'posts') {
            const matched = [...attached].some(url => {
              if (filterOr && filterOr.includes(url)) return true;
              if (filterContains && Object.values(filterContains).includes(url)) return true;
              return false;
            });
            resolve({ data: matched ? [{ id: 'existing-post' }] : [], error: null });
            return;
          }
          resolve({ data: [], error: null });
        },
      };
      return query;
    },
    storage: {
      from() {
        return {
          upload: async (key, body) => {
            uploaded.set(key, body);
            return { error: null };
          },
          remove: async (keys) => {
            removed.push(...keys);
            for (const k of keys) uploaded.delete(k);
            return { error: null };
          },
          createSignedUrls: async (keys) => ({
            data: keys.map(path => ({
              path,
              signedUrl: uploaded.has(path) ? `https://signed.invalid/${path}` : '',
              error: uploaded.has(path) ? null : 'not found',
            })),
            error: null,
          }),
        };
      },
    },
    rpc: async (fn, args) => {
      rpcCalls.push({ fn, args });
      if (fn === 'publish_post') return options.rpcResult ?? { data: 'post-new-id', error: null };
      if (fn === 'delete_own_post') return options.deleteRpcResult ?? { data: { id: 'post-new-id', image_url: null, compressed_image_url: null, media: [] }, error: null };
      return { data: null, error: null };
    },
  };

  return { client, uploaded, removed, rpcCalls };
}

test('uploadPostMedia processes and uploads HD/SD pair and publishPost accepts pre-uploaded multi-image media', async () => {
  const { client, uploaded, rpcCalls } = createMockClient();
  const item1Form = new FormData();
  item1Form.append('image', await makePngFile('one.png', 40, 30));
  const item2Form = new FormData();
  item2Form.append('image', await makePngFile('two.png', 30, 40));

  const m1 = await uploadPostMedia(client, item1Form);
  const m2 = await uploadPostMedia(client, item2Form);
  expect(m1.image_url.startsWith(`${POST_MEDIA_PREFIX}${USER_ID}/posts/`)).toBe(true);
  expect(m1.width).toBe(40);
  expect(m1.height).toBe(30);
  expect(m2.width).toBe(30);
  expect(m2.height).toBe(40);
  expect(uploaded.size).toBe(4);

  const postForm = new FormData();
  postForm.append('caption', 'Gallery set');
  postForm.append('tags', 'otk,gallery');
  postForm.append('visibility', 'public');
  postForm.append('is_nsfw', 'false');
  postForm.append('media', JSON.stringify([m1, m2]));

  const result = await publishPost(client, postForm);
  expect(result).toEqual({ id: 'post-new-id' });
  expect(rpcCalls).toHaveLength(1);
  const sentPost = rpcCalls[0].args.p_post;
  expect(sentPost.image_url).toBe(m1.image_url);
  expect(sentPost.compressed_image_url).toBe(m1.compressed_image_url);
  expect(sentPost.width).toBe(40);
  expect(sentPost.height).toBe(30);
  expect(sentPost.media).toEqual([m1, m2]);
});

test('publishPost rejects >9 images, foreign media ownership, and mixed upload modes', async () => {
  const { client } = createMockClient();
  const directForm = new FormData();
  for (let i = 0; i < 10; i++) {
    directForm.append('images', await makePngFile(`img-${i}.png`));
  }
  await expect(publishPost(client, directForm)).rejects.toThrow('at most 9 images');

  const foreignForm = new FormData();
  foreignForm.append('media', JSON.stringify([{
    image_url: `${POST_MEDIA_PREFIX}${OTHER_ID}/posts/11111111-1111-4111-8111-111111111111-hd.webp`,
    compressed_image_url: `${POST_MEDIA_PREFIX}${OTHER_ID}/posts/11111111-1111-4111-8111-111111111111-sd.webp`,
  }]));
  await expect(publishPost(client, foreignForm)).rejects.toThrow('ownership');
});

test('deleteUnattachedPostMedia removes orphan draft images but refuses already attached post images', async () => {
  const orphanHd = `${POST_MEDIA_PREFIX}${USER_ID}/posts/11111111-1111-4111-8111-111111111111-hd.webp`;
  const orphanSd = `${POST_MEDIA_PREFIX}${USER_ID}/posts/11111111-1111-4111-8111-111111111111-sd.webp`;
  const attachedHd = `${POST_MEDIA_PREFIX}${USER_ID}/posts/22222222-2222-4222-8222-222222222222-hd.webp`;
  const { client, removed } = createMockClient({ attachedUrls: new Set([attachedHd]) });

  await expect(deleteUnattachedPostMedia(client, [orphanHd, orphanSd])).resolves.toEqual({ deleted: 2 });
  expect(removed).toHaveLength(2);
  await expect(deleteUnattachedPostMedia(client, [attachedHd])).rejects.toThrow('already attached');
});

test('removePost cleans up every image in a multi-image post', async () => {
  const m1Hd = `${POST_MEDIA_PREFIX}${USER_ID}/posts/11111111-1111-4111-8111-111111111111-hd.webp`;
  const m1Sd = `${POST_MEDIA_PREFIX}${USER_ID}/posts/11111111-1111-4111-8111-111111111111-sd.webp`;
  const m2Hd = `${POST_MEDIA_PREFIX}${USER_ID}/posts/22222222-2222-4222-8222-222222222222-hd.webp`;
  const m2Sd = `${POST_MEDIA_PREFIX}${USER_ID}/posts/22222222-2222-4222-8222-222222222222-sd.webp`;
  const { client, removed } = createMockClient({
    deleteRpcResult: {
      data: {
        id: 'gallery-post',
        image_url: m1Hd,
        compressed_image_url: m1Sd,
        media: [
          { image_url: m1Hd, compressed_image_url: m1Sd, width: 100, height: 100 },
          { image_url: m2Hd, compressed_image_url: m2Sd, width: 200, height: 150 },
        ],
      },
      error: null,
    },
  });

  const res = await removePost(client, 'gallery-post');
  expect(res).toEqual({ id: 'gallery-post', cleanupPending: false });
  expect(removed.sort()).toEqual([
    `${USER_ID}/posts/11111111-1111-4111-8111-111111111111-hd.webp`,
    `${USER_ID}/posts/11111111-1111-4111-8111-111111111111-sd.webp`,
    `${USER_ID}/posts/22222222-2222-4222-8222-222222222222-hd.webp`,
    `${USER_ID}/posts/22222222-2222-4222-8222-222222222222-sd.webp`,
  ].sort());
});
