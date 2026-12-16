export type DraftVisibility = 'public' | 'followers_only' | 'mutuals_only' | 'private';

export const DRAFT_VISIBILITIES: readonly DraftVisibility[] = ['public', 'followers_only', 'mutuals_only', 'private'];
export const MAX_DRAFTS = 20;
export const MAX_DRAFT_TITLE = 200;
export const MAX_DRAFT_CAPTION = 50000;
export const MAX_DRAFT_TAGS = 300;

export interface PostDraft {
  id: string;
  title: string;
  caption: string;
  tags: string;
  visibility: DraftVisibility;
  isNsfw: boolean;
  selectedBottleId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface DraftInput {
  title: string;
  caption: string;
  tags: string;
  visibility: string;
  isNsfw: boolean;
  selectedBottleId: string | null;
}

export function createDraftId(now = Date.now()): string {
  return `draft-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeVisibility(value: unknown): DraftVisibility {
  return DRAFT_VISIBILITIES.includes(value as DraftVisibility) ? value as DraftVisibility : 'public';
}

function boundedString(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

export function hasDraftContent(draft: Pick<PostDraft, 'title' | 'caption' | 'tags' | 'selectedBottleId'>): boolean {
  return Boolean(draft.title.trim() || draft.caption.trim() || draft.tags.trim() || draft.selectedBottleId);
}

export function makeDraft(
  input: DraftInput,
  existing?: Pick<PostDraft, 'id' | 'createdAt'> | null,
  now = Date.now(),
): PostDraft {
  return {
    id: existing?.id ?? createDraftId(now),
    title: boundedString(input.title, MAX_DRAFT_TITLE),
    caption: boundedString(input.caption, MAX_DRAFT_CAPTION),
    tags: boundedString(input.tags, MAX_DRAFT_TAGS),
    visibility: normalizeVisibility(input.visibility),
    isNsfw: input.isNsfw === true,
    selectedBottleId: typeof input.selectedBottleId === 'string' && input.selectedBottleId ? input.selectedBottleId : null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

export function upsertDraft(list: readonly PostDraft[], draft: PostDraft, max = MAX_DRAFTS): PostDraft[] {
  return [draft, ...list.filter(item => item.id !== draft.id)]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, max);
}

export function removeDraft(list: readonly PostDraft[], id: string): PostDraft[] {
  return list.filter(item => item.id !== id);
}

export function parseDraftList(raw: unknown): PostDraft[] {
  if (typeof raw !== 'string' || !raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const drafts: PostDraft[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== 'string' || !row.id || seen.has(row.id)) continue;
    const now = Date.now();
    const createdAt = typeof row.createdAt === 'number' && Number.isFinite(row.createdAt) ? row.createdAt : now;
    const updatedAt = typeof row.updatedAt === 'number' && Number.isFinite(row.updatedAt) ? row.updatedAt : createdAt;
    const draft: PostDraft = {
      id: row.id,
      title: boundedString(row.title, MAX_DRAFT_TITLE),
      caption: boundedString(row.caption, MAX_DRAFT_CAPTION),
      tags: boundedString(row.tags, MAX_DRAFT_TAGS),
      visibility: normalizeVisibility(row.visibility),
      isNsfw: row.isNsfw === true,
      selectedBottleId: typeof row.selectedBottleId === 'string' && row.selectedBottleId ? row.selectedBottleId : null,
      createdAt,
      updatedAt,
    };
    if (!hasDraftContent(draft)) continue;
    seen.add(draft.id);
    drafts.push(draft);
  }
  return drafts.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_DRAFTS);
}

export function draftPreview(draft: Pick<PostDraft, 'title' | 'caption'>): { title: string; excerpt: string } {
  const title = draft.title.trim();
  const caption = draft.caption.trim();
  return {
    title,
    excerpt: caption.length > 140 ? `${caption.slice(0, 139)}…` : caption,
  };
}
