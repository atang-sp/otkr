export { bottleSections, bottleLevel, bottleAnswers, bottleCompatibility, bottleMatchDetails, type BottleSection, type BottleMatchDetails, type BottleMatchItem } from '@otkr/api';

/** Translate a bottle template title, description, section, or label with `Bottle.` prefix fallback. */
export function bottleText(t: (key: string, values?: Record<string, string | number>) => string, key: string): string {
  const prefixed = t('Bottle.' + key);
  return prefixed !== 'Bottle.' + key ? prefixed : t(key);
}

/** Determine whether a bottle template should use built-in official localization. */
export function shouldLocalizeBottleTemplate(template: { creator_id?: string | null; title?: string | null }): boolean {
  return !template.creator_id || template.title === 'SP纯小圈基础属性档案';
}
