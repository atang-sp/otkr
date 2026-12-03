import {
  BusinessError,
  MAX_POST_IMAGES,
  POST_MEDIA_BUCKET,
  parseAskIds,
  privatePostMediaKey,
  validateImage,
  validateOwnedPostMedia,
  validatePostInput,
  validateProfileInput,
  type Client,
} from '@otkr/api';
import type { PostMediaItem } from '@otkr/types';
import { processAndUploadImage, processAndUploadAvatar, deleteStoredImages, type ProcessedImages } from './image-service';

async function identity(client: Client) {
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) throw new BusinessError('unauthorized', 'Please sign in again.');
  const { data: profile, error: profileError } = await client.from('profiles').select('*').eq('id', user.id).single();
  if (profileError || !profile) throw new BusinessError('forbidden', 'Profile is unavailable.');
  if (profile.is_banned) throw new BusinessError('forbidden', 'This account cannot perform this operation.');
  return { user, profile };
}

function formImage(form: FormData, field: string): File | undefined {
  const value = form.get(field);
  return value instanceof File && value.size > 0 ? value : undefined;
}

function formPostImages(form: FormData): File[] {
  const entries = [...form.getAll('images'), ...form.getAll('image')];
  return entries.filter((value): value is File => value instanceof File && value.size > 0);
}

async function cleanupUploadedImages(items: ProcessedImages[], client: Client, userId: string) {
  if (!items.length) return;
  const urls = items.flatMap(item => [item.originalUrl, item.compressedUrl]);
  await deleteStoredImages(urls, client, userId).catch(() => undefined);
}

/** Upload and process one post image variant pair; returns metadata for publishPost. */
export async function uploadPostMedia(client: Client, form: FormData): Promise<PostMediaItem> {
  const { user, profile } = await identity(client);
  const file = formImage(form, 'image');
  if (!file) throw new BusinessError('validation', 'Please select a valid JPG, PNG, or WebP image.');
  validateImage(file, 'post');
  const uploaded = await processAndUploadImage(user.id, Buffer.from(await file.arrayBuffer()), profile.username, client);
  return {
    image_url: uploaded.originalUrl,
    compressed_image_url: uploaded.compressedUrl,
    width: uploaded.width,
    height: uploaded.height,
  };
}

/** Remove an unattached draft media pair owned by the authenticated user. */
export async function deleteUnattachedPostMedia(client: Client, urls: Array<string | null | undefined>) {
  const { user } = await identity(client);
  const normalized = [...new Set(urls.map(u => (typeof u === 'string' ? u.trim() : '')).filter(Boolean))];
  if (!normalized.length) throw new BusinessError('validation', 'No media specified.');
  if (normalized.length > MAX_POST_IMAGES * 2) throw new BusinessError('validation', 'Too many media entries.');

  for (const url of normalized) {
    const key = privatePostMediaKey(url);
    if (!key || !key.startsWith(`${user.id}/posts/`)) {
      throw new BusinessError('forbidden', 'Invalid media ownership.');
    }
    const field = key.endsWith('-sd.webp') ? 'compressed_image_url' : 'image_url';
    const [{ data: legacyRef, error: legacyErr }, { data: mediaRef, error: mediaErr }] = await Promise.all([
      client.from('posts').select('id').eq('author_id', user.id).or(`image_url.eq.${url},compressed_image_url.eq.${url}`).limit(1),
      client.from('posts').select('id').eq('author_id', user.id).contains('media', JSON.stringify([{ [field]: url }])).limit(1),
    ]);
    if (legacyErr || mediaErr) {
      throw new BusinessError('database', 'Could not verify media attachment status.');
    }
    if ((legacyRef && legacyRef.length > 0) || (mediaRef && mediaRef.length > 0)) {
      throw new BusinessError('conflict', 'Media is already attached to a post.');
    }
  }

  await deleteStoredImages(normalized, client, user.id);
  return { deleted: normalized.length };
}

export async function publishPost(client: Client, form: FormData) {
  const { user, profile } = await identity(client);
  const files = formPostImages(form);
  const rawMedia = String(form.get('media') || '').trim();
  const parentId = String(form.get('parent_post_id') || '');
  const userBottleId = String(form.get('user_bottle_id') || '').trim() || null;

  if (files.length > 0 && rawMedia) {
    throw new BusinessError('validation', 'Cannot combine uploaded media references with direct file uploads.');
  }
  if (parentId && (files.length > 0 || rawMedia || form.get('ask_ids') || userBottleId)) {
    throw new BusinessError('validation', 'A reblog cannot also upload an image, attach a bottle, or answer questions.');
  }
  if (userBottleId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userBottleId)) {
    throw new BusinessError('validation', 'Invalid preference bottle.');
  }

  let preUploadedMedia: PostMediaItem[] = [];
  if (rawMedia) {
    let parsed: unknown;
    try { parsed = JSON.parse(rawMedia); }
    catch { throw new BusinessError('validation', 'Invalid post media.'); }
    preUploadedMedia = validateOwnedPostMedia(parsed, user.id);
  }

  const imageCount = files.length + preUploadedMedia.length;
  const input = validatePostInput(
    { title: form.get('title'), caption: form.get('caption'), tags: String(form.get('tags') || ''), visibility: form.get('visibility'), is_nsfw: form.get('is_nsfw') },
    { hasImage: imageCount > 0 || !!parentId || !!userBottleId, imageCount, isPremium: profile.is_premium },
  );
  const askIds = parseAskIds(String(form.get('ask_ids') || ''));
  for (const file of files) validateImage(file, 'post');

  // Verify uploaded private objects exist and belong to the caller before creating a post row.
  if (preUploadedMedia.length > 0 && client.storage?.from) {
    const keys = preUploadedMedia.flatMap(item => {
      const result: string[] = [];
      const hd = privatePostMediaKey(item.image_url);
      if (hd) result.push(hd);
      const sd = privatePostMediaKey(item.compressed_image_url);
      if (sd) result.push(sd);
      return result;
    });
    if (keys.length) {
      const { data: signed, error: signError } = await client.storage.from(POST_MEDIA_BUCKET).createSignedUrls(keys, 10);
      if (signError || !signed || signed.length !== keys.length || signed.some(entry => entry.error || !entry.signedUrl)) {
        throw new BusinessError('storage', 'Some uploaded images could not be verified. Please retry.');
      }
    }
  }

  // Check ownership/status before uploading. The transaction rechecks under lock.
  if (askIds.length) {
    const { data, error } = await client.rpc('get_inbox_asks', { p_ask_ids: askIds });
    if (error || data?.length !== askIds.length) throw new BusinessError('conflict', 'Some selected questions are unavailable or already answered.');
  }
  if (userBottleId) {
    const [{ data: bottle, error: bottleError }, { data: existing }] = await Promise.all([
      client.from('user_bottles').select('id').eq('id', userBottleId).eq('user_id', user.id).maybeSingle(),
      client.from('posts').select('id').eq('user_bottle_id', userBottleId).maybeSingle(),
    ]);
    if (bottleError || !bottle) throw new BusinessError('not_found', 'Bottle not found or does not belong to you.');
    if (existing) throw new BusinessError('conflict', 'This bottle has already been shared.');
  }

  const uploadedNow: ProcessedImages[] = [];
  if (files.length > 0) {
    try {
      for (const file of files) {
        const processed = await processAndUploadImage(user.id, Buffer.from(await file.arrayBuffer()), profile.username, client);
        uploadedNow.push(processed);
      }
    } catch (error) {
      await cleanupUploadedImages(uploadedNow, client, user.id);
      throw error;
    }
  }

  const finalMedia: PostMediaItem[] = preUploadedMedia.length
    ? preUploadedMedia
    : uploadedNow.map(item => ({
        image_url: item.originalUrl,
        compressed_image_url: item.compressedUrl,
        width: item.width,
        height: item.height,
      }));
  const lead = finalMedia[0];

  const { data, error } = await client.rpc('publish_post', {
    p_post: {
      ...input,
      parent_post_id: parentId || null,
      user_bottle_id: userBottleId,
      media: finalMedia,
      image_url: lead?.image_url ?? null,
      compressed_image_url: lead?.compressed_image_url ?? null,
      width: lead?.width ?? null,
      height: lead?.height ?? null,
    },
    p_ask_ids: askIds,
  });
  if (error || !data) {
    await cleanupUploadedImages(uploadedNow, client, user.id);
    throw new BusinessError('database', 'The post was not saved. Please retry; selected questions have not been answered.');
  }
  return { id: data };
}

export async function saveProfile(client: Client, form: FormData) {
  const { user, profile } = await identity(client);
  const input = validateProfileInput({ username: form.get('username'), bio: form.get('bio'), role: form.get('role'), pronouns: form.get('pronouns'), location_region: form.get('location_region'), kinks: String(form.get('kinks') || '') });
  const { data: existing, error: conflictError } = await client.from('profiles').select('id').eq('username', input.username).neq('id', user.id).maybeSingle();
  if (conflictError) throw new BusinessError('database', 'Could not check username availability.');
  if (existing) throw new BusinessError('conflict', 'Username is already taken.');
  const file = formImage(form, 'avatar');
  if (file) validateImage(file, 'avatar');
  const avatar = file ? await processAndUploadAvatar(user.id, Buffer.from(await file.arrayBuffer()), client) : undefined;
  const { data, error } = await client.from('profiles').update({ ...input, ...(avatar ? { avatar_url: avatar } : {}) }).eq('id', user.id).select('*').single();
  if (error || !data) {
    if (avatar) await deleteStoredImages([avatar], client, user.id).catch(() => undefined);
    throw new BusinessError(error?.code === '23505' ? 'conflict' : 'database', error?.code === '23505' ? 'Username is already taken.' : 'Profile was not saved. Please retry.');
  }
  if (avatar && profile.avatar_url) await deleteStoredImages([profile.avatar_url], client, user.id).catch(() => undefined);
  return { username: data.username, profile: data };
}

export async function removePost(client: Client, postId: string) {
  const { user } = await identity(client);
  const { data, error } = await client.rpc('delete_own_post', { p_id: postId });
  if (error || !data) throw new BusinessError('forbidden', 'Post was not deleted. It is unavailable or is not owned by your account.');
  const post = data as {
    id: string;
    image_url: string | null;
    compressed_image_url: string | null;
    media?: PostMediaItem[] | null;
  };
  const allUrls = [
    post.image_url,
    post.compressed_image_url,
    ...(Array.isArray(post.media) ? post.media.flatMap(item => [item?.image_url, item?.compressed_image_url]) : []),
  ];
  let cleanupPending = false;
  await deleteStoredImages(allUrls, client, user.id).catch(() => { cleanupPending = true; });
  return { id: postId, cleanupPending };
}
