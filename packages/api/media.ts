import type { Client } from './profile';
import type { PostMediaItem } from '@otkr/types';
import { BusinessError, MAX_POST_IMAGES } from './rules';

export const POST_MEDIA_BUCKET = 'post-media';
export const POST_MEDIA_PREFIX = 'otkr-media://post-media/';

export function privatePostMediaKey(value: string | null | undefined): string | null {
  if (!value?.startsWith(POST_MEDIA_PREFIX)) return null;
  const key = value.slice(POST_MEDIA_PREFIX.length);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/posts\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-(hd|sd)\.webp$/i.test(key)) throw new BusinessError('storage', 'Image reference is unavailable.');
  return key;
}

export function isSignedPostMedia(value: string | null | undefined) {
  try { return !!value && new URL(value).pathname.includes('/storage/v1/object/sign/post-media/'); } catch { return false; }
}

export async function refreshPostMediaUrl(client: Client, value: string) {
  if (!isSignedPostMedia(value)) return value;
  const key = decodeURIComponent(new URL(value).pathname.split('/storage/v1/object/sign/post-media/')[1]);
  const reference = POST_MEDIA_PREFIX + key;
  privatePostMediaKey(reference);
  return (await resolvePostMediaUrls(client, [reference])).get(reference)!;
}

/** Normalize a post's media list, falling back to legacy single-image columns. */
export function getPostMediaItems(post: {
  media?: unknown;
  image_url?: string | null;
  compressed_image_url?: string | null;
  width?: number | null;
  height?: number | null;
}): PostMediaItem[] {
  const items: PostMediaItem[] = [];
  if (Array.isArray(post.media)) {
    for (const raw of post.media) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const entry = raw as Record<string, unknown>;
      const img = typeof entry.image_url === 'string' && entry.image_url.trim() ? entry.image_url.trim() : null;
      const comp = typeof entry.compressed_image_url === 'string' && entry.compressed_image_url.trim() ? entry.compressed_image_url.trim() : null;
      const primary = img || comp;
      if (!primary) continue;
      const width = typeof entry.width === 'number' && Number.isFinite(entry.width) && entry.width > 0 ? Math.round(entry.width) : null;
      const height = typeof entry.height === 'number' && Number.isFinite(entry.height) && entry.height > 0 ? Math.round(entry.height) : null;
      items.push({ image_url: primary, compressed_image_url: comp, width, height });
      if (items.length >= MAX_POST_IMAGES) break;
    }
  }
  if (items.length > 0) return items;
  const legacy = post.image_url || post.compressed_image_url;
  if (!legacy) return [];
  return [{
    image_url: legacy,
    compressed_image_url: post.compressed_image_url ?? null,
    width: post.width ?? null,
    height: post.height ?? null,
  }];
}

/** Validate client-supplied pre-uploaded media references belong to the publishing user. */
export function validateOwnedPostMedia(raw: unknown, ownerUserId: string): PostMediaItem[] {
  if (!Array.isArray(raw)) throw new BusinessError('validation', 'Invalid post media.');
  if (raw.length > MAX_POST_IMAGES) throw new BusinessError('validation', `You can attach at most ${MAX_POST_IMAGES} images per post.`);
  const seen = new Set<string>();
  const normalized: PostMediaItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new BusinessError('validation', 'Invalid post media.');
    const entry = item as Record<string, unknown>;
    const imageUrl = typeof entry.image_url === 'string' ? entry.image_url.trim() : '';
    const compressedUrl = typeof entry.compressed_image_url === 'string' ? entry.compressed_image_url.trim() : '';
    if (!imageUrl) throw new BusinessError('validation', 'Invalid post media.');
    const hdKey = privatePostMediaKey(imageUrl);
    if (!hdKey || !hdKey.startsWith(`${ownerUserId}/posts/`)) {
      throw new BusinessError('forbidden', 'Invalid media ownership.');
    }
    if (seen.has(hdKey)) throw new BusinessError('validation', 'Duplicate post media.');
    seen.add(hdKey);
    if (compressedUrl) {
      const sdKey = privatePostMediaKey(compressedUrl);
      if (!sdKey || !sdKey.startsWith(`${ownerUserId}/posts/`) || !sdKey.endsWith('-sd.webp')) {
        throw new BusinessError('forbidden', 'Invalid media ownership.');
      }
    }
    const width = entry.width == null ? null : Number(entry.width);
    const height = entry.height == null ? null : Number(entry.height);
    if ((width !== null && (!Number.isInteger(width) || width <= 0 || width > 20000))
      || (height !== null && (!Number.isInteger(height) || height <= 0 || height > 20000))) {
      throw new BusinessError('validation', 'Invalid post media dimensions.');
    }
    normalized.push({
      image_url: imageUrl,
      compressed_image_url: compressedUrl || null,
      width,
      height,
    });
  }
  return normalized;
}

/** Mint short-lived links using the viewer session and Storage RLS. No service key. */
export async function resolvePostMediaUrls(client: Client, values: (string | null | undefined)[]) {
  const references = [...new Set(values.filter((value): value is string => !!value && value.startsWith(POST_MEDIA_PREFIX)))];
  const map = new Map<string, string>();
  if (!references.length) return map;
  const keys = references.map(value => privatePostMediaKey(value)!);
  const { data, error } = await client.storage.from(POST_MEDIA_BUCKET).createSignedUrls(keys, 60);
  if (error || !data || data.length !== keys.length || data.some(item => item.error || !item.signedUrl)) throw new BusinessError('storage', 'Images could not be loaded. Refresh to retry.');
  for (let i = 0; i < references.length; i++) {
    const item = data.find(value => value.path === keys[i]);
    if (!item?.signedUrl) throw new BusinessError('storage', 'Images could not be loaded. Refresh to retry.');
    map.set(references[i], item.signedUrl);
  }
  return map;
}
