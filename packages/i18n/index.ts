import { aliases } from './aliases';
import en from './messages/en.json';
import zh from './messages/zh.json';
import ja from './messages/ja.json';
import de from './messages/de.json';
import ru from './messages/ru.json';
import es from './messages/es.json';
import fr from './messages/fr.json';
export const locales = ['en','zh','ja','de','ru','es','fr'] as const;
export type Locale = typeof locales[number];
export const languages: { code: Locale; label: string }[] = [{ code: 'zh', label: '简体中文' },{ code: 'en', label: 'English' },{ code: 'ja', label: '日本語' },{ code: 'de', label: 'Deutsch' },{ code: 'ru', label: 'Русский' },{ code: 'es', label: 'Español' },{ code: 'fr', label: 'Français' }];
export const messages = { en, zh, ja, de, ru, es, fr };
export function isLocale(value: unknown): value is Locale { return locales.includes(value as Locale); }
function flatten(value: object, prefix = ''): Record<string, string> {
  return Object.fromEntries(Object.entries(value).flatMap(([key, entry]) => typeof entry === 'string' ? [[prefix + key, entry]] : Object.entries(flatten(entry, prefix + key + '.'))));
}
const catalog = Object.fromEntries(locales.map(locale => [locale, flatten(messages[locale])])) as Record<Locale, Record<string,string>>;
const sourceKeys = new Map([...Object.entries(catalog.en), ...Object.entries(catalog.zh)].map(([key, value]) => [value.toLowerCase(), key]));
export function resolveTranslationKey(source: string) {
  const alias = aliases[source] || source;
  return catalog.en[alias] ? alias : sourceKeys.get(alias.toLowerCase()) || null;
}
/** Reuses Web keys for native labels; never apply to user-generated content. */
export function translate(locale: Locale, keyOrSource: string, values: Record<string, string | number> = {}) {
  const key = resolveTranslationKey(keyOrSource) || keyOrSource;
  const template = catalog[locale][key] ?? catalog.en[key] ?? keyOrSource;
  return template.replace(/\{(\w+)\}/g, (match, name) => values[name] === undefined ? match : String(values[name]));
}

const errorAliases: Record<string, string> = {
  'Username must be 3-30 characters (letters, numbers, and underscores only).': 'Validation.username',
  'Bio cannot exceed 160 characters.': 'Validation.bio',
  'Question must contain 1-500 characters.': 'Validation.question',
  'Comment must contain 1-500 characters.': 'Validation.comment',
  'Use at most 10 tags, each no longer than 30 characters.': 'Validation.tags',
  'Use at most 50 preferences, each no longer than 100 characters.': 'Validation.preferences',
  'Use at most 400 preferences, each no longer than 30 characters.': 'Validation.preferences',
  'Invalid post visibility.': 'Validation.visibility',
  'Please provide either an image or text content.': 'Validation.needsContent',
  'You can attach at most 9 images per post.': 'Validation.tooManyImages',
  'Only JPG, PNG, and WebP images are allowed.': 'Validation.imageFormat',
  'Please select a valid JPG, PNG, or WebP image.': 'Validation.imageFormat',
  'Invalid login credentials': 'Validation.credentials',
  'Email not confirmed': 'Validation.emailUnconfirmed',
  'Too many questions to this user recently. Please wait.': 'Validation.askRatePair',
  'Hourly question limit reached. Please try again later.': 'Validation.askRateHourly',
  'Invalid question permission.': 'Validation.askPermission',
  'Ask prompt cannot exceed 200 characters.': 'Validation.askPromptLength',
  'Forbidden: admin access required': 'Admin.forbidden',
  'Cannot ban an administrator.': 'Admin.cannotBanAdmin',
  'Report not found.': 'Admin.reportNotFound',
  'Invalid moderation action.': 'Admin.invalidAction',
  'Invalid report status.': 'Admin.invalidFilter',
  'Invalid report target type.': 'Admin.invalidFilter',
  'Moderation note cannot exceed 1000 characters.': 'Admin.noteTooLong',
  'You have already reported this.': 'Post.alreadyReported',
};
/** Display known interface errors; never echo an arbitrary backend response. */
export function translateError(locale: Locale, error: unknown) {
  const source = typeof error === 'string' ? error : error instanceof Error ? error.message : '';
  const key = errorAliases[source] ?? resolveTranslationKey(source);
  if (key) return translate(locale, key);
  if (Object.values(catalog[locale]).includes(source)) return source;
  const length = /^(Title|Role|Pronouns|Region|Content) cannot exceed (\d+) characters\.$/.exec(source);
  if (length) return translate(locale, length[1] === 'Content' ? 'Validation.textLength' : 'Validation.fieldLength', {
    count: Number(length[2]), field: translate(locale, ({ Title: 'Mobile.p15', Role: 'Profile.role', Pronouns: 'Profile.pronouns', Region: 'Profile.location' } as Record<string, string>)[length[1]] ?? length[1]),
  });
  const image = /(?:Image must be less than (5|20)MB\.|Image size exceeds (20)MB limit\.|Avatar size must be less than (5)MB)/.exec(source);
  if (image) return translate(locale, 'Validation.imageSize', { count: Number(image[1] || image[2] || image[3]) });
  return translate(locale, 'Mobile.p31');
}
