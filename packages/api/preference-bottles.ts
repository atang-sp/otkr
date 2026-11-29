export interface BottleSection {
  section_name: string;
  labels: string[];
}

export function bottleSections(schema: unknown): BottleSection[] {
  if (!Array.isArray(schema)) return [];
  return schema.flatMap((section) => {
    if (!section || typeof section !== 'object') return [];
    const field = section as Record<string, unknown>;
    const labels = field.labels ?? (field.type === 'tags' ? field.options : []);
    return [{
      section_name: String(field.section_name ?? field.label ?? ''),
      labels: Array.isArray(labels) ? labels.filter((label): label is string => typeof label === 'string') : [],
    }];
  });
}

export function bottleLevel(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.max(0, Math.min(100, value))) : 0;
}

export function bottleAnswers(value: unknown, schema?: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const stored = value as Record<string, unknown>;
  const labels = schema ? new Set(bottleSections(schema).flatMap(section => section.labels)) : null;
  const result: Record<string, number> = {};
  // Historical tag fields stored selected labels under the field ID. Reading
  // them does not rewrite the old array; explicit percentages take precedence.
  if (Array.isArray(schema)) for (const field of schema) {
    if (field?.type !== 'tags' || !Array.isArray(field.options) || !Array.isArray(stored[field.id])) continue;
    for (const label of field.options) if (typeof label === 'string') result[label] = (stored[field.id] as unknown[]).includes(label) ? 100 : 0;
  }
  for (const [label, level] of Object.entries(stored)) if (typeof level === 'number' && (!labels || labels.has(label))) result[label] = bottleLevel(level);
  return result;
}

/** Keep opaque historical fields while editing the known SP percentages. */
export function preserveHistoricalAnswers(schema: unknown, stored: unknown, percentages: Record<string, number>) {
  const labels = new Set(bottleSections(schema).flatMap(section => section.labels));
  const historical = stored && typeof stored === 'object' && !Array.isArray(stored)
    ? Object.fromEntries(Object.entries(stored).filter(([key]) => !labels.has(key))) : {};
  return { ...historical, ...percentages };
}

/** Preserve the Web rule: overlap among the profile owner's >50% preferences. */
export function bottleCompatibility(owner: unknown, viewer: unknown) {
  const profile = bottleAnswers(owner), mine = bottleAnswers(viewer);
  const important = Object.keys(profile).filter(label => profile[label] > 50);
  const overlap = important.filter(label => mine[label] > 50);
  return { percentage: important.length ? Math.round(overlap.length / important.length * 100) : null, overlap };
}

export interface BottleMatchItem {
  label: string;
  ownerLevel: number;
  viewerLevel: number;
}

export interface BottleMatchDetails {
  percentage: number | null;
  overlap: string[];
  bidirectionalScore: number | null;
  conflicts: BottleMatchItem[];
  items: BottleMatchItem[];
}

/** Detailed bottle comparison including conflicts (>=75% vs 0% hard limit) and bidirectional affinity. */
export function bottleMatchDetails(owner: unknown, viewer: unknown): BottleMatchDetails {
  const base = bottleCompatibility(owner, viewer);
  const profile = bottleAnswers(owner);
  const mine = bottleAnswers(viewer);
  const labels = [...new Set([...Object.keys(profile), ...Object.keys(mine)])];
  const items: BottleMatchItem[] = labels
    .map(label => ({ label, ownerLevel: profile[label] ?? 0, viewerLevel: mine[label] ?? 0 }))
    .sort((a, b) => Math.max(b.ownerLevel, b.viewerLevel) - Math.max(a.ownerLevel, a.viewerLevel) || a.label.localeCompare(b.label));
  const conflicts = items.filter(
    item => (item.ownerLevel >= 75 && item.viewerLevel === 0) || (item.viewerLevel >= 75 && item.ownerLevel === 0),
  );
  const active = items.filter(item => item.ownerLevel > 0 || item.viewerLevel > 0);
  const bidirectionalScore = active.length
    ? Math.round(active.reduce((sum, item) => sum + (100 - Math.abs(item.ownerLevel - item.viewerLevel)), 0) / active.length)
    : null;
  return { ...base, bidirectionalScore, conflicts, items };
}
