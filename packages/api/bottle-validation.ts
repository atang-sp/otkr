import { BusinessError } from './rules';
import { bottleSections } from './preference-bottles';
export type TemplateSection = { id: string; section_name: string; labels: string[] };
export function validateTemplateMetadata(input: unknown) {
  if (!input || typeof input !== 'object') throw new BusinessError('validation', 'Invalid template.');
  const body = input as Record<string, unknown>;
  const title = String(body.title ?? '').trim();
  const description = String(body.description ?? '').trim();
  if (!title || title.length > 100 || description.length > 1000) throw new BusinessError('validation', 'Provide a title (1–100 characters) and description (up to 1000).');
  if (body.isPublic !== undefined && typeof body.isPublic !== 'boolean') throw new BusinessError('validation', 'Invalid template visibility.');
  return { title, description, is_public: body.isPublic !== false };
}
export function validateTemplate(input: unknown) {
  const metadata = validateTemplateMetadata(input);
  const body = input as Record<string, unknown>;
  if (!Array.isArray(body.schema) || !body.schema.length || body.schema.length > 20) throw new BusinessError('validation', 'Add 1–20 sections.');
  const labels = new Set<string>(), ids = new Set<string>();
  const schema = body.schema.map((value, index): TemplateSection => {
    if (!value || typeof value !== 'object') throw new BusinessError('validation', 'Invalid section.');
    const section = value as Record<string, unknown>;
    const id = String(section.id || `section-${index}`), name = String(section.section_name || '').trim();
    if (!name || name.length > 100 || ids.has(id)) throw new BusinessError('validation', 'Provide distinct sections with names up to 100 characters.');
    ids.add(id);
    if (!Array.isArray(section.labels) || !section.labels.length || section.labels.length > 50) throw new BusinessError('validation', 'Each section needs 1–50 preference bottles.');
    return { id, section_name: name, labels: section.labels.map(label => {
      if (typeof label !== 'string' || !label.trim() || label.trim().length > 100 || labels.has(label.trim())) throw new BusinessError('validation', 'Bottle labels must be distinct and 1–100 characters.');
      labels.add(label.trim()); return label.trim();
    }) };
  });
  if (labels.size > 200) throw new BusinessError('validation', 'Use up to 200 bottles in a template.');
  return { ...metadata, schema };
}
export function validateBottleAnswers(schema: unknown, answers: unknown): string[] {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return ['Invalid answers.'];
  const values = answers as Record<string, unknown>;
  const labels = new Set(bottleSections(schema).flatMap(section => section.labels));
  if (!labels.size) return ['This historical template requires its original editor.'];
  return Object.entries(values).flatMap(([label, value]) => !labels.has(label) ? [`Unknown preference: ${label}`]
    : typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100 ? [`Preference ${label} must be between 0 and 100.`] : []);
}
export function normalizeBottleInput(schema: unknown, answers: unknown, color: unknown) {
  const errors = validateBottleAnswers(schema, answers);
  if (errors.length) throw new BusinessError('validation', errors.join(' '));
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) throw new BusinessError('validation', 'Select a valid bottle color.');
  const values = answers as Record<string, number>;
  return { answers: Object.fromEntries(bottleSections(schema).flatMap(section => section.labels.map(label => [label, Math.round(values[label] ?? 0)]))), color_hex: color };
}
