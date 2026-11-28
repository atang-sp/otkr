import { expect, test } from 'bun:test';
import { locales, languages, messages, translate, translateError, resolveTranslationKey } from '../../packages/i18n';
import { officialBottleAliases } from '../../packages/i18n/official-bottle-aliases';
test('native and Web expose the same seven locales, including all new native keys', () => {
  expect(languages.map(language => language.code).sort()).toEqual([...locales].sort());
  const keys = Object.keys(messages.en.Mobile).sort();
  for (const locale of locales) expect(Object.keys(messages[locale].Mobile).sort()).toEqual(keys);
});
test('the historical official schema has complete display translations while answer keys stay unchanged', () => {
  for (const [source, key] of Object.entries(officialBottleAliases)) {
    expect(resolveTranslationKey(source)).toBe(key);
    for (const locale of locales) expect(translate(locale, source)).not.toBe(key);
  }
  expect(translate('en', '规矩与惩罚 (Rules)')).toBe('Rules and discipline');
  expect(translate('ja', '巴掌')).toBe(messages.ja.Bottle.tool_hand);
});
test('errors localize validation limits and hide arbitrary backend details in every language', () => {
  for (const locale of locales) {
    expect(translateError(locale, new Error('Comment must contain 1-500 characters.'))).toBe(messages[locale].Validation.comment);
    expect(translateError(locale, new Error('Content cannot exceed 10000 characters.'))).toContain('10000');
    expect(translateError(locale, 'Role cannot exceed 50 characters.')).toContain('50');
    expect(translateError(locale, 'backend-token=test-secret postgres-private-detail')).toBe(messages[locale].Mobile.p31);
  }
});
test('every shared locale contains the complete catalog and matching placeholders', () => {
  const flatten = (value, prefix = '') => Object.fromEntries(Object.entries(value).flatMap(([key, entry]) => typeof entry === 'string' ? [[prefix + key, entry]] : Object.entries(flatten(entry, prefix + key + '.'))));
  const english = flatten(messages.en);
  for (const locale of locales) {
    const catalog = flatten(messages[locale]);
    expect(Object.keys(catalog).sort()).toEqual(Object.keys(english).sort());
    for (const [key, value] of Object.entries(english)) expect(catalog[key].match(/\{\w+\}/g)?.sort() || []).toEqual(value.match(/\{\w+\}/g)?.sort() || []);
  }
});
test('locale changes translate reusable Web labels and new native prompts', () => {
  expect(translate('zh', 'For You')).toBe(messages.zh.Feed.forYou);
  expect(translate('ja', '保存海报')).not.toBe('保存海报');
  expect(translate('de', 'Create New Post')).toBe(messages.de.Upload.createPost);
  expect(translate('zh', 'Mobile.emptyTab', { tab: '喜欢' })).toBe('暂无喜欢。');
  expect(translate('fr', 'user supplied arbitrary title')).toBe('user supplied arbitrary title');
  for (const label of ['发现', '筛选', '距离', '不限', '地区', '角色']) {
    const key = resolveTranslationKey(label);
    expect(key).not.toBeNull();
    for (const locale of locales) {
      if (locale !== 'zh') expect(translate(locale, label)).not.toBe(label);
    }
  }
});
