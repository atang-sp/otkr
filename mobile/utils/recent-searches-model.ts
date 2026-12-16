export const MAX_RECENT_SEARCHES = 8;
export const MAX_RECENT_SEARCH_LENGTH = 80;

export function normalizeRecentSearch(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().replace(/\s+/g, ' ');
  if (!normalized) return null;
  return normalized.slice(0, MAX_RECENT_SEARCH_LENGTH);
}

export function sanitizeRecentSearches(values: readonly unknown[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const normalized = normalizeRecentSearch(value);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
    if (result.length >= MAX_RECENT_SEARCHES) break;
  }
  return result;
}

export function parseRecentSearches(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? sanitizeRecentSearches(parsed) : [];
  } catch {
    return [];
  }
}

export function addRecentSearchToList(list: readonly string[], query: unknown): string[] {
  const normalized = normalizeRecentSearch(query);
  if (!normalized) return sanitizeRecentSearches(list);
  const key = normalized.toLowerCase();
  const rest = list.filter(item => normalizeRecentSearch(item)?.toLowerCase() !== key);
  return sanitizeRecentSearches([normalized, ...rest]);
}

export function recentSearchesStorageKey(userId: string): string {
  return `otkr.recentSearches.v1:${userId}`;
}
