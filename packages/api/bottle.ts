import type { Client } from './profile';
import { BusinessError } from './rules';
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
  const { data: previous, error: readError } = await client.from('user_bottles').select('answers').eq('user_id', userId).eq('template_id', templateId).maybeSingle();
  if (readError) throw new BusinessError('database', 'Existing preferences could not be loaded. Please retry.');
  const preserved = preserveHistoricalAnswers(template.schema, previous?.answers, input.answers);
  const { data, error } = await client.from('user_bottles').upsert({ user_id: userId, template_id: templateId, ...input, answers: preserved, updated_at: new Date().toISOString() }, { onConflict: 'user_id,template_id' }).select('*').single();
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
  const { data, error } = await client.from('user_bottles').select('*, bottle_templates(*)').eq('user_id', userId).order('updated_at', { ascending: false });
  if (error) throw new BusinessError('database', 'Could not load preference bottles.');
  return data || [];
}

export async function getSavedBottle(client: Client, userId: string, templateId: string) {
  const { data, error } = await client.from('user_bottles').select('*').eq('user_id', userId).eq('template_id', templateId).maybeSingle();
  if (error) throw new BusinessError('database', 'Could not load saved bottle.');
  return data;
}

export async function getAllBottleTemplates(client: Client) {
  const { data, error } = await client.from('bottle_templates').select('*').order('created_at', { ascending: false });
  if (error) throw new BusinessError('database', 'Could not load templates.');
  return data || [];
}

export async function getUserTemplates(client: Client, userId: string) {
  const { data, error } = await client.from('bottle_templates').select('*').is('archived_at', null).eq('creator_id', userId).order('created_at', { ascending: false });
  if (error) throw new BusinessError('database', 'Could not load your templates.');
  return data || [];
}

export async function shareBottleToFeed(client: Client, userId: string, userBottleId: string, caption?: string) {
  const { data: bottle, error: bottleError } = await client.from('user_bottles').select('*, bottle_templates(*)').eq('id', userBottleId).eq('user_id', userId).single();
  if (bottleError || !bottle) throw new BusinessError('not_found', 'Bottle not found or does not belong to you.');
  const { data: existing } = await client.from('posts').select('id').eq('user_bottle_id', userBottleId).maybeSingle();
  if (existing) throw new BusinessError('conflict', 'This bottle has already been shared.');
  const { data: post, error: postError } = await client.from('posts').insert({
    author_id: userId,
    caption: caption?.trim() || null,
    user_bottle_id: userBottleId,
  }).select('*').single();
  if (postError || !post) throw new BusinessError('database', 'Could not share bottle. Please retry.');
  return post;
}

export async function getBottleShareStatus(client: Client, userBottleIds: string[]) {
  if (!userBottleIds.length) return new Set<string>();
  const { data } = await client.from('posts').select('user_bottle_id').in('user_bottle_id', userBottleIds).not('user_bottle_id', 'is', null);
  return new Set((data || []).map(row => row.user_bottle_id!));
}

export async function archiveBottleTemplate(client: Client, id: string) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  const { data, error } = await client.from('bottle_templates').update({ archived_at: new Date().toISOString() }).eq('id', id).eq('creator_id', user.id).select('id').single();
  if (error || !data) throw new BusinessError('forbidden', 'Template was not deleted. You can only manage your own templates.');
  return data;
}
