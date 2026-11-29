import { BusinessError, parseAskIds, validateImage, validatePostInput, validateProfileInput, type Client } from '@otkr/api';
import { processAndUploadImage, processAndUploadAvatar, deleteStoredImages } from './image-service';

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

export async function publishPost(client: Client, form: FormData) {
  const { user, profile } = await identity(client);
  const file = formImage(form, 'image');
  const parentId = String(form.get('parent_post_id') || '');
  const userBottleId = String(form.get('user_bottle_id') || '').trim() || null;
  if (parentId && (file || form.get('ask_ids') || userBottleId)) throw new BusinessError('validation', 'A reblog cannot also upload an image, attach a bottle, or answer questions.');
  if (userBottleId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userBottleId)) {
    throw new BusinessError('validation', 'Invalid preference bottle.');
  }
  const input = validatePostInput({ title: form.get('title'), caption: form.get('caption'), tags: String(form.get('tags') || ''), visibility: form.get('visibility'), is_nsfw: form.get('is_nsfw') }, { hasImage: !!file || !!parentId || !!userBottleId, isPremium: profile.is_premium });
  const askIds = parseAskIds(String(form.get('ask_ids') || ''));
  if (file) validateImage(file, 'post');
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
  const images = file ? await processAndUploadImage(user.id, Buffer.from(await file.arrayBuffer()), profile.username, client) : null;
  const { data, error } = await client.rpc('publish_post', {
    p_post: {
      ...input,
      parent_post_id: parentId || null,
      user_bottle_id: userBottleId,
      image_url: images?.originalUrl ?? null,
      compressed_image_url: images?.compressedUrl ?? null,
      width: images?.width ?? null,
      height: images?.height ?? null,
    },
    p_ask_ids: askIds,
  });
  if (error || !data) {
    if (images) await deleteStoredImages([images.originalUrl, images.compressedUrl], client, user.id).catch(() => undefined);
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
  const post = data as { id: string; image_url: string | null; compressed_image_url: string | null };
  let cleanupPending = false;
  await deleteStoredImages([post.image_url, post.compressed_image_url], client, user.id).catch(() => { cleanupPending = true; });
  return { id: postId, cleanupPending };
}
