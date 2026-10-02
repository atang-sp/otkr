export interface BottleSection {
  section_name: string;
  labels: string[];
}

export function bottleSections(schema: unknown): BottleSection[] {
  if (!Array.isArray(schema)) return [];
  return schema.flatMap((section) => {
    if (!section || typeof section !== 'object') return [];
    const labels = section.labels ?? (section.type === 'tags' ? section.options : []);
    return [{
      section_name: String(section.section_name ?? section.label ?? ''),
      labels: Array.isArray(labels) ? labels.filter((label): label is string => typeof label === 'string') : [],
    }];
  });
}

export function bottleLevel(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.max(0, Math.min(100, value))) : 0;
}

export function bottleAnswers(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).map(([label, level]) => [label, bottleLevel(level)]));
}
