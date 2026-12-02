import type { Database } from '@otkr/types';

export type Visibility = Database['public']['Enums']['post_visibility'];
export const VISIBILITIES: readonly Visibility[] = ['public', 'followers_only', 'mutuals_only', 'private'];
export type AskPermission = 'everyone' | 'followers' | 'mutuals' | 'off';
export const ASK_PERMISSIONS: readonly AskPermission[] = ['everyone', 'followers', 'mutuals', 'off'];
export const SENSITIVE_TAGS = ['blood', 'hardcore', 'gore', 'violence', 'nsfw'];
export const MAX_POST_IMAGES = 9;

export class BusinessError extends Error {
  constructor(public code: 'validation' | 'unauthorized' | 'forbidden' | 'not_found' | 'conflict' | 'network' | 'storage' | 'database', message: string) {
    super(message);
    this.name = 'BusinessError';
  }
}

export type ApiResult<T> = { data: T; error?: never; code?: never } | { data?: never; error: string; code: BusinessError['code'] };
export function failure(error: unknown): { error: string; code: BusinessError['code'] } {
  if (error instanceof BusinessError) return { error: error.message, code: error.code };
  return { error: 'The operation failed. Please try again.', code: 'database' };
}

export function normalizeTags(value: string | readonly string[] | null | undefined, maxItems = 10): string[] {
  return [...new Set((typeof value === 'string' ? value : (value ?? []).join(','))
    .split(/[\s,，#]+/).map(tag => tag.trim().toLowerCase()).filter(tag => tag.length > 0 && tag.length <= 30))].slice(0, maxItems);
}
export function validateTags(value: string | readonly string[] | null | undefined): string[] {
  const tags = [...new Set((typeof value === 'string' ? value : (value ?? []).join(','))
    .split(/[\s,，#]+/).map(tag => tag.trim().toLowerCase()).filter(Boolean))];
  if (tags.length > 10 || tags.some(tag => tag.length > 30)) throw new BusinessError('validation', 'Use at most 10 tags, each no longer than 30 characters.');
  return tags;
}
export function validatePasswordChange(password: string, confirmation: string) {
  if (password.length < 8) throw new BusinessError('validation', 'Password must be at least 8 characters long.');
  if (password !== confirmation) throw new BusinessError('validation', 'Passwords do not match.');
}
export function validateQuestionInput(value: string) {
  const content = value.trim();
  if (!content || content.length > 500) throw new BusinessError('validation', 'Question must contain 1-500 characters.');
  return content;
}

export function validateAskPermission(value: unknown): AskPermission {
  if (!ASK_PERMISSIONS.includes(value as AskPermission)) {
    throw new BusinessError('validation', 'Invalid question permission.');
  }
  return value as AskPermission;
}

export function validateAskPrompt(value: unknown): string | null {
  const prompt = String(value ?? '').trim() || null;
  if (prompt && prompt.length > 200) {
    throw new BusinessError('validation', 'Ask prompt cannot exceed 200 characters.');
  }
  return prompt;
}

export function normalizeVisibility(value: unknown): Visibility {
  if (value == null || value === '') return 'public';
  if (!VISIBILITIES.includes(value as Visibility)) throw new BusinessError('validation', 'Invalid post visibility.');
  return value as Visibility;
}

export function validatePostInput(input: { title?: unknown; caption?: unknown; tags?: string | readonly string[]; visibility?: unknown; is_nsfw?: unknown }, options: { hasImage: boolean; imageCount?: number; isPremium: boolean }) {
  const title = String(input.title ?? '').trim() || null;
  const caption = String(input.caption ?? '').trim() || null;
  const imageCount = options.imageCount ?? (options.hasImage ? 1 : 0);
  if (imageCount > MAX_POST_IMAGES) throw new BusinessError('validation', `You can attach at most ${MAX_POST_IMAGES} images per post.`);
  if (!options.hasImage && imageCount <= 0 && !caption) throw new BusinessError('validation', 'Please provide either an image or text content.');
  if (title && title.length > 200) throw new BusinessError('validation', 'Title cannot exceed 200 characters.');
  const limit = options.isPremium ? 50000 : 10000;
  if (caption && caption.length > limit) throw new BusinessError('validation', `Content cannot exceed ${limit} characters.`);
  return { title, caption, tags: validateTags(input.tags), visibility: normalizeVisibility(input.visibility), is_nsfw: input.is_nsfw === true || input.is_nsfw === 'true' || input.is_nsfw === 'on' };
}

export function validateImage(file: { size: number; type: string }, kind: 'post' | 'avatar') {
  const max = (kind === 'avatar' ? 5 : 20) * 1024 * 1024;
  if (file.size <= 0 || file.size > max) throw new BusinessError('validation', `Image must be less than ${kind === 'avatar' ? 5 : 20}MB.`);
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new BusinessError('validation', 'Only JPG, PNG, and WebP images are allowed.');
}

export function validateProfileInput(input: { username: unknown; bio?: unknown; role?: unknown; pronouns?: unknown; location_region?: unknown; kinks?: string | readonly string[] }) {
  const username = String(input.username ?? '').trim();
  if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) throw new BusinessError('validation', 'Username must be 3-30 characters (letters, numbers, and underscores only).');
  const bio = String(input.bio ?? '').trim();
  if (bio.length > 160) throw new BusinessError('validation', 'Bio cannot exceed 160 characters.');
  function field(value: unknown, label: string, max: number) {
    const normalized = String(value ?? '').trim() || null;
    if (normalized && normalized.length > max) throw new BusinessError('validation', `${label} cannot exceed ${max} characters.`);
    return normalized;
  }
  const rawKinks = typeof input.kinks === 'string' ? input.kinks.split(/[,，]+/) : input.kinks ?? [];
  const kinks = [...new Set(rawKinks.map(value => value.trim()).filter(Boolean))];
  if (kinks.length > 50 || kinks.some(value => value.length > 100)) throw new BusinessError('validation', 'Use at most 50 preferences, each no longer than 100 characters.');
  return { username, bio, role: field(input.role, 'Role', 50), pronouns: field(input.pronouns, 'Pronouns', 50), location_region: field(input.location_region, 'Region', 100), kinks };
}

export function parseAskIds(value: string): string[] {
  const ids = [...new Set(value.split(',').map(id => id.trim()).filter(Boolean))];
  if (ids.length > 50 || ids.some(id => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) throw new BusinessError('validation', 'Invalid selected questions.');
  return ids;
}

export type TagPreference = { tag: string; action: 'mute' | 'blur' };
export function normalizePreferences(muted: string | readonly string[], blurred: string | readonly string[]): TagPreference[] {
  const group = (value: string | readonly string[]) => [...new Set((typeof value === 'string' ? value : value.join(','))
    .split(/[\s,，#]+/).map(tag => tag.trim().toLowerCase()).filter(Boolean))];
  const mute = group(muted), blur = group(blurred).filter(tag => !mute.includes(tag));
  const tags = [...mute, ...blur];
  if (tags.length > 400 || tags.some(tag => tag.length > 30)) throw new BusinessError('validation', 'Use at most 400 preferences, each no longer than 30 characters.');
  return [...mute.map(tag => ({ tag, action: 'mute' as const })), ...blur.map(tag => ({ tag, action: 'blur' as const }))];
}

export function contentDecision(post: { tags?: string[] | null; is_nsfw?: boolean }, prefs: readonly TagPreference[], showSensitive = false): 'hide' | 'blur' | 'show' {
  const tags = normalizeTags(post.tags, 200);
  if (prefs.some(pref => pref.action === 'mute' && tags.includes(pref.tag.toLowerCase()))) return 'hide';
  if (prefs.some(pref => pref.action === 'blur' && tags.includes(pref.tag.toLowerCase()))) return 'blur';
  return !showSensitive && (post.is_nsfw || SENSITIVE_TAGS.some(tag => tags.includes(tag))) ? 'blur' : 'show';
}

/** UI semantics only; the database remains authoritative for access. */
export function canReadPost(input: { signedIn: boolean; isAuthor: boolean; blocked: boolean; followsAuthor: boolean; authorFollows: boolean; visibility: Visibility }): boolean {
  if (!input.signedIn) return false;
  if (input.isAuthor) return true;
  if (input.blocked) return false;
  return input.visibility === 'public' || (input.visibility === 'followers_only' && input.followsAuthor) || (input.visibility === 'mutuals_only' && input.followsAuthor && input.authorFollows);
}
