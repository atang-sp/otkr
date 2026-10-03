import type { Client } from './profile';
import { BusinessError } from './rules';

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
