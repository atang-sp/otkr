export const MAX_FOLLOWED_TAGS = 20;

export function normalizeFollowedTag(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const tag = value.trim().replace(/^#+/, '').toLowerCase();
  if (!tag || tag.length > 30 || /[\s,，]/.test(tag)) return null;
  return tag;
}

export function sanitizeFollowedTags(values: readonly unknown[]): string[] {
  const tags: string[] = [];
  for (const value of values) {
    const tag = normalizeFollowedTag(value);
    if (!tag || tags.includes(tag)) continue;
    tags.push(tag);
    if (tags.length >= MAX_FOLLOWED_TAGS) break;
  }
  return tags;
}

export function parseFollowedTags(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? sanitizeFollowedTags(parsed) : [];
  } catch {
    return [];
  }
}

export function toggleFollowedTagInList(list: readonly string[], value: string): string[] {
  const tag = normalizeFollowedTag(value);
  if (!tag) return [...list];
  if (list.includes(tag)) return list.filter(item => item !== tag);
  return [tag, ...list].slice(0, MAX_FOLLOWED_TAGS);
}

export function followedTagsStorageKey(userId: string): string {
  return `otkr.followedTags.v1:${userId}`;
}
