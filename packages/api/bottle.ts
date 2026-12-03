import type { Client } from './profile';
import { getViewerPremium } from './profile';
import { BusinessError, normalizeVisibility, validateTags, type Visibility } from './rules';
import { bottleSections, preserveHistoricalAnswers } from './preference-bottles';
import { normalizeBottleInput, validateTemplate, validateTemplateMetadata } from './bottle-validation';
export async function getBottleTemplate(client: Client, id: string) {
  const { data, error } = await client.from('bottle_templates').select('*').eq('id', id).single();
  if (error || !data) throw new BusinessError('not_found', 'Template is unavailable.');
  return data;
}
export async function saveUserBottle(client: Client, userId: string, templateId: string, answers: unknown, color: string) {
  const template = await getBottleTemplate(client, templateId);
  const input = normalizeBottleInput(template.schema, answers, color);
  const { data: previous, error: readError } = await client.from('user_bottles').select('id, answers').eq('user_id', userId).eq('template_id', templateId).maybeSingle();
  if (readError) throw new BusinessError('database', 'Existing preferences could not be loaded. Please retry.');
  const preserved = preserveHistoricalAnswers(template.schema, previous?.answers, input.answers);
  const mutableFields = { ...input, answers: preserved, updated_at: new Date().toISOString() };

  // user_bottles grants column-level UPDATE on (answers, color_hex, updated_at, is_pinned) only,
  // so PostgREST UPSERT (which sets user_id and template_id on conflict) fails with 42501.
  if (previous) {
    const { data, error } = await client
      .from('user_bottles')
      .update(mutableFields)
      .eq('id', previous.id)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error || !data) throw new BusinessError('database', 'Preferences were not saved. Please retry.');
    return data;
  }

  const { data, error } = await client
    .from('user_bottles')
    .insert({ user_id: userId, template_id: templateId, ...mutableFields })
    .select('*')
    .single();
  if (error?.code === '23505') {
    const { data: raced, error: retryError } = await client
      .from('user_bottles')
      .update(mutableFields)
      .eq('user_id', userId)
      .eq('template_id', templateId)
      .select('*')
      .single();
    if (retryError || !raced) throw new BusinessError('database', 'Preferences were not saved. Please retry.');
    return raced;
  }
  if (error || !data) throw new BusinessError('database', 'Preferences were not saved. Please retry.');
  return data;
}
export async function saveBottleTemplate(client: Client, body: unknown, id?: string) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  const existing = id ? await getBottleTemplate(client, id) : null;
  if (existing && existing.creator_id !== user.id) throw new BusinessError('forbidden', 'You can only manage your own templates.');
  const proposed = body && typeof body === 'object' ? (body as Record<string, unknown>).schema : undefined;
  const unchanged = existing && (proposed === undefined || JSON.stringify(proposed) === JSON.stringify(existing.schema)
    || (existing.usage_count > 0 && JSON.stringify(bottleSections(proposed)) === JSON.stringify(bottleSections(existing.schema))));
  const input = unchanged ? { ...validateTemplateMetadata(body), schema: existing.schema } : validateTemplate(body);
  const schema = input.schema;
  const query = id ? client.from('bottle_templates').update({ ...input, schema }).eq('id', id).eq('creator_id', user.id)
    : client.from('bottle_templates').insert({ ...input, creator_id: user.id });
  const { data, error } = await query.select('*').single();
  if (error || !data) throw new BusinessError('conflict', 'Template was not saved. Used schemas cannot be changed.');
  return data;
}
export async function getUserBottlesWithTemplates(client: Client, userId: string) {
  const { data, error } = await client.from('user_bottles').select('*, bottle_templates(*)').eq('user_id', userId).order('is_pinned', { ascending: false }).order('updated_at', { ascending: false });
  if (error) throw new BusinessError('database', 'Could not load preference bottles.');
  return data || [];
}

export async function getSavedBottle(client: Client, userId: string, templateId: string) {
  const { data, error } = await client.from('user_bottles').select('*').eq('user_id', userId).eq('template_id', templateId).maybeSingle();
  if (error) throw new BusinessError('database', 'Could not load saved bottle.');
  return data;
}

export type BottleTemplateRow = import('@otkr/types').Database['public']['Tables']['bottle_templates']['Row'];
export interface BottleTemplateCatalogItem extends BottleTemplateRow {
  creator: { username: string; avatar_url: string | null } | null;
}

export async function getAllBottleTemplates(client: Client) {
  const { data, error } = await client.from('bottle_templates').select('*').order('created_at', { ascending: false });
  if (error) throw new BusinessError('database', 'Could not load templates.');
  return data || [];
}

export async function getBottleTemplateCatalog(client: Client): Promise<BottleTemplateCatalogItem[]> {
  const { data, error } = await client
    .from('bottle_templates')
    .select('*, creator:profiles!bottle_templates_creator_id_fkey(username, avatar_url)')
    .is('archived_at', null)
    .order('usage_count', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw new BusinessError('database', 'Could not load templates.');
  return (data || []).map((row) => {
    const raw = row as BottleTemplateRow & {
      creator?: { username: string; avatar_url: string | null } | Array<{ username: string; avatar_url: string | null }> | null;
    };
    const creator = Array.isArray(raw.creator) ? raw.creator[0] ?? null : raw.creator ?? null;
    return { ...raw, creator };
  });
}

export async function getTemplateRespondents(
  client: Client,
  templateId: string,
  options?: { limit?: number; offset?: number },
) {
  const limit = Math.max(1, Math.min(50, Math.floor(options?.limit ?? 20)));
  const offset = Math.max(0, Math.floor(options?.offset ?? 0));
  const { data, error } = await client.rpc('get_template_respondents', {
    p_template_id: templateId,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw new BusinessError('database', 'Could not load template respondents.');
  return data || [];
}

export async function getUserTemplates(client: Client, userId: string) {
  const { data, error } = await client.from('bottle_templates').select('*').is('archived_at', null).eq('creator_id', userId).order('created_at', { ascending: false });
  if (error) throw new BusinessError('database', 'Could not load your templates.');
  return data || [];
}

export interface ShareBottleOptions {
  caption?: string | null;
  visibility?: Visibility;
  isNsfw?: boolean;
  tags?: string | readonly string[];
}

export async function shareBottleToFeed(
  client: Client,
  userId: string,
  userBottleId: string,
  options?: string | ShareBottleOptions,
) {
  const opts: ShareBottleOptions = typeof options === 'string' ? { caption: options } : (options ?? {});
  const { data: bottle, error: bottleError } = await client.from('user_bottles').select('*, bottle_templates(*)').eq('id', userBottleId).eq('user_id', userId).single();
  if (bottleError || !bottle) throw new BusinessError('not_found', 'Bottle not found or does not belong to you.');
  const { data: existing } = await client.from('posts').select('id').eq('user_bottle_id', userBottleId).maybeSingle();
  if (existing) throw new BusinessError('conflict', 'This bottle has already been shared.');

  const caption = opts.caption?.trim() || null;
  if (caption) {
    const isPremium = await getViewerPremium(client, userId);
    const limit = isPremium ? 50000 : 10000;
    if (caption.length > limit) throw new BusinessError('validation', `Content cannot exceed ${limit} characters.`);
  }
  const tags = opts.tags ? validateTags(opts.tags) : [];
  const visibility = normalizeVisibility(opts.visibility);

  const { data: postId, error: postError } = await client.rpc('publish_post', {
    p_post: {
      title: null,
      caption,
      tags,
      visibility,
      is_nsfw: opts.isNsfw === true,
      user_bottle_id: userBottleId,
      media: [],
    },
    p_ask_ids: [],
  });
  if (postError?.code === '23505' || postError?.message?.includes('already been shared')) {
    throw new BusinessError('conflict', 'This bottle has already been shared.');
  }
  if (postError || !postId) {
    throw new BusinessError('database', 'Could not share bottle. Please retry.');
  }

  const { data: post } = await client.from('posts').select('*').eq('id', postId).maybeSingle();
  return post ?? {
    id: postId,
    author_id: userId,
    caption,
    visibility,
    is_nsfw: opts.isNsfw === true,
    tags,
    user_bottle_id: userBottleId,
  };
}

export async function getBottleShareStatus(client: Client, userBottleIds: string[]): Promise<Map<string, string>> {
  if (!userBottleIds.length) return new Map();
  const { data } = await client.from('posts').select('id, user_bottle_id').in('user_bottle_id', userBottleIds).not('user_bottle_id', 'is', null);
  return new Map((data || []).filter(row => row.user_bottle_id).map(row => [row.user_bottle_id!, row.id]));
}

export async function pinUserBottle(client: Client, bottleId: string | null): Promise<void> {
  const { error } = await client.rpc('pin_user_bottle', { p_bottle_id: bottleId });
  if (error) throw new BusinessError('database', 'Could not update pinned preference bottle.');
}

export async function archiveBottleTemplate(client: Client, id: string) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  const { data, error } = await client.from('bottle_templates').update({ archived_at: new Date().toISOString() }).eq('id', id).eq('creator_id', user.id).select('id').single();
  if (error || !data) throw new BusinessError('forbidden', 'Template was not deleted. You can only manage your own templates.');
  return data;
}
