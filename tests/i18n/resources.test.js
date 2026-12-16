import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { locales, languages, messages, translate, translateError, resolveTranslationKey } from '../../packages/i18n';
import { officialBottleAliases } from '../../packages/i18n/official-bottle-aliases';
import { formatDate, formatRelativeTime, formatTime } from '../../mobile/utils/time';
import { localizePronouns, localizeRole } from '../../mobile/utils/profile-labels';

function findDuplicateJsonKeys(text) {
  let i = 0;
  const n = text.length;
  const duplicates = [];

  const skipWs = () => {
    while (i < n && /\s/.test(text[i])) i++;
  };

  const readString = () => {
    i++; // opening quote
    let out = '';
    while (i < n) {
      const ch = text[i++];
      if (ch === '\\') {
        const esc = text[i++];
        if (esc === 'u') {
          out += String.fromCharCode(parseInt(text.slice(i, i + 4), 16));
          i += 4;
        } else {
          const escapes = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
          out += escapes[esc] ?? esc;
        }
      } else if (ch === '"') {
        return out;
      } else {
        out += ch;
      }
    }
    throw new Error('Unterminated JSON string');
  };

  const parseValue = (path) => {
    skipWs();
    const ch = text[i];
    if (ch === '{') {
      i++;
      skipWs();
      const seen = new Set();
      if (text[i] === '}') { i++; return; }
      while (i < n) {
        skipWs();
        const key = readString();
        const fullPath = path ? `${path}.${key}` : key;
        if (seen.has(key)) duplicates.push(fullPath);
        seen.add(key);
        skipWs();
        if (text[i] !== ':') throw new Error(`Expected ':' at offset ${i}`);
        i++;
        parseValue(fullPath);
        skipWs();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === '}') { i++; return; }
        throw new Error(`Expected ',' or '}' at offset ${i}`);
      }
    } else if (ch === '[') {
      i++;
      skipWs();
      if (text[i] === ']') { i++; return; }
      while (i < n) {
        parseValue(`${path}[]`);
        skipWs();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === ']') { i++; return; }
        throw new Error(`Expected ',' or ']' at offset ${i}`);
      }
    } else if (ch === '"') {
      readString();
    } else {
      while (i < n && !/[,\]\}\s]/.test(text[i])) i++;
    }
  };

  parseValue('');
  return duplicates;
}

const flattenCatalog = (value, prefix = '') =>
  Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      typeof entry === 'string' ? [[prefix + key, entry]] : Object.entries(flattenCatalog(entry, prefix + key + '.'))
    )
  );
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
    expect(translateError(locale, 'You can attach at most 9 images per post.')).toBe(messages[locale].Validation.tooManyImages);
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

test('raw locale JSON files contain no duplicate keys at any nesting depth', () => {
  for (const locale of locales) {
    const fileUrl = new URL(`../../packages/i18n/messages/${locale}.json`, import.meta.url);
    const raw = readFileSync(fileUrl, 'utf8');
    expect(findDuplicateJsonKeys(raw)).toEqual([]);
  }
});

test('merged Settings, Sidebar.about, bottle aliases, Time, Tag, Post, Discover, and Profile keys resolve and localize', () => {
  const mustBeTranslatedKeys = [
    'Settings.language',
    'Settings.tagMuting',
    'Settings.blockedUsers',
    'Settings.saved',
    'Settings.locationVisibility',
    'Sidebar.about',
    'Discover.applyFilters',
    'Profile.fillBottlesCta',
    'Time.justNow',
    'Time.minutesAgo',
    'Time.hoursAgo',
    'Time.daysAgo',
    'Tag.postCount',
    'Tag.empty',
    'Post.edit',
    'Post.editCaption',
    'Post.editTags',
    'Post.editWindowNote',
    'Post.editWindowExpired',
    'Post.saveEdit',
    'Post.editSaved',
    'Post.edited',
    'Post.reportReason',
    'Post.reportSpam',
    'Post.reportInappropriate',
    'Post.reportHarassment',
    'Post.quoteReposts',
    'Post.moreQuoteReposts',
    'Bottle.pinned',
    'Bottle.pin',
    'Bottle.viewSharedPost',
    'Bottle.liveSyncHint',
    'Bottle.shareTitle',
    'Bottle.shareCaptionPlaceholder',
    'Bottle.shareSubmit',
    'Bottle.attachOptional',
    'Bottle.scaleLegend',
    'Bottle.confirmAllZeroTitle',
    'Bottle.confirmAllZeroBody',
    'Bottle.tryTemplate',
    'Bottle.tryAndCompare',
    'Bottle.posterDownloaded',
    'Discover.activeToday',
    'Discover.activeThisWeek',
    'Discover.includeCityOnly',
    'Discover.radiusKm',
    'Discover.distanceLt1',
    'Discover.distance1to5',
    'Discover.distance5to20',
    'Discover.resetSkips',
    'Discover.fillBottleForMatch',
    'Discover.allInvitesAllocated',
    'Discover.quickPrivacyTitle',
    'Discover.undoSkip',
    'Discover.gridView',
    'Discover.cardView',
    'Discover.minCompatChip',
    'Discover.minCompatTitle',
    'Discover.kinkFilter',
    'Bottle.tpl_advanced_title',
    'Bottle.tpl_limits_title',
    'Bottle.dragHint',
    'Bottle.bidirectionalLabel',
    'Bottle.conflictAlertTitle',
    'Bottle.searchPlaceholder',
    'Bottle.forkTemplate',
    'Bottle.respondentsHeading',
    'Profile.qaTab',
    'Settings.askPermissionTitle',
    'Settings.askPromptLabel',
    'Asks.pendingBanner',
    'Asks.tabPending',
    'Asks.tabAnswered',
    'Asks.tabRejected',
    'Asks.tabSent',
    'Asks.blockAnonAction',
    'Asks.blockAndReportBtn',
    'Asks.manageAnonBlocks',
    'Asks.closedOff',
    'Asks.randomPromptBtn',
    'Admin.reportsTitle',
    'Admin.forbidden',
    'Admin.anonymousAskBadge',
    'Admin.resolveActionBtn',
    'Admin.action_delete_post',
    'Admin.action_archive_template',
    'Admin.action_block_ask_sender',
    'Admin.action_ban_user',
    'Admin.cannotBanAdmin',
  ];

  const englishCatalog = flattenCatalog(messages.en);
  const universalAllowlist = new Set([
    'Auth.emailPlaceholder',
    'Bottle.posture_otk',
    'Bottle.other_cosplay',
  ]);
  const cognateAllowlist = {
    de: new Set(['Bottle.type_warm', 'Bottle.tool_hand', 'Discover.region']),
    fr: new Set(['Post.articleBadge', 'Mobile.p4', 'Bottle.type', 'Discover.distance']),
  };

  for (const locale of locales) {
    const catalog = flattenCatalog(messages[locale]);
    for (const key of mustBeTranslatedKeys) {
      expect(typeof catalog[key]).toBe('string');
      expect(catalog[key].length).toBeGreaterThan(0);
      if (locale !== 'en') expect(catalog[key]).not.toBe(englishCatalog[key]);
    }
    if (locale !== 'en') {
      const localeCognates = cognateAllowlist[locale] || new Set();
      const sameAsEnglish = Object.keys(englishCatalog).filter(
        key => catalog[key] === englishCatalog[key] && !universalAllowlist.has(key) && !localeCognates.has(key)
      );
      expect(sameAsEnglish).toEqual([]);
    }
  }

  expect(resolveTranslationKey('关于')).toBe('Sidebar.about');
  expect(resolveTranslationKey('About')).toBe('Sidebar.about');
  expect(resolveTranslationKey('已屏蔽用户')).toBe('Settings.blockedUsers');
  expect(resolveTranslationKey('已保存')).toBe('Mobile.savedTitle');
  expect(resolveTranslationKey('bottle_title')).toBe('Bottle.bottle_title');
  expect(resolveTranslationKey('bottle_desc')).toBe('Bottle.bottle_desc');

  for (const locale of locales) {
    expect(translate(locale, '关于')).toBe(messages[locale].Sidebar.about);
    expect(translate(locale, 'About')).toBe(messages[locale].Sidebar.about);
    expect(translate(locale, '已屏蔽用户')).toBe(messages[locale].Settings.blockedUsers);
    expect(translate(locale, '已保存')).toBe(messages[locale].Mobile.savedTitle);
    expect(translate(locale, 'bottle_title')).toBe(messages[locale].Bottle.bottle_title);
    expect(translate(locale, 'bottle_desc')).toBe(messages[locale].Bottle.bottle_desc);
    expect(translate(locale, 'Time.justNow')).toBe(messages[locale].Time.justNow);
    expect(translate(locale, 'Time.minutesAgo', { count: 5 })).toContain('5');
    expect(translate(locale, 'Time.hoursAgo', { count: 3 })).toContain('3');
    expect(translate(locale, 'Time.daysAgo', { count: 2 })).toContain('2');
  }
});

test('formatRelativeTime uses localized Time keys when t is provided and falls back to English', () => {
  const now = Date.now();
  const isoAgo = (ms) => new Date(now - ms).toISOString();
  const zhT = (key, values) => translate('zh', key, values);
  const jaT = (key, values) => translate('ja', key, values);

  expect(formatRelativeTime(isoAgo(10 * 1000))).toBe('just now');
  expect(formatRelativeTime(isoAgo(5 * 60 * 1000))).toBe('5m');
  expect(formatRelativeTime(isoAgo(3 * 60 * 60 * 1000))).toBe('3h');
  expect(formatRelativeTime(isoAgo(2 * 24 * 60 * 60 * 1000))).toBe('2d');

  expect(formatRelativeTime(isoAgo(10 * 1000), zhT)).toBe(messages.zh.Time.justNow);
  expect(formatRelativeTime(isoAgo(5 * 60 * 1000), zhT)).toBe('5分钟前');
  expect(formatRelativeTime(isoAgo(3 * 60 * 60 * 1000), zhT)).toBe('3小时前');
  expect(formatRelativeTime(isoAgo(2 * 24 * 60 * 60 * 1000), zhT)).toBe('2天前');

  expect(formatRelativeTime(isoAgo(10 * 1000), jaT)).toBe(messages.ja.Time.justNow);
  expect(formatRelativeTime(isoAgo(5 * 60 * 1000), jaT)).toBe('5分前');
  expect(formatRelativeTime('2025-01-15T12:00:00Z', zhT, 'zh')).toBe(formatDate('2025-01-15T12:00:00Z', 'zh'));
  expect(formatDate('2025-01-15T12:00:00Z', 'ja')).toBe(new Date('2025-01-15T12:00:00Z').toLocaleDateString('ja'));
  expect(formatTime('2025-01-15T12:34:00Z', 'en')).toBe(new Date('2025-01-15T12:34:00Z').toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' }));
});

test('localizeRole and localizePronouns translate known values across all 7 locales and preserve custom text', () => {
  for (const locale of locales) {
    const t = (key, values) => translate(locale, key, values);
    expect(localizeRole(t, 'Switch')).toBe(messages[locale].Profile.role_switch);
    expect(localizeRole(t, ' dom ')).toBe(messages[locale].Profile.role_dom);
    expect(localizeRole(t, 'Sub')).toBe(messages[locale].Profile.role_sub);
    expect(localizeRole(t, 'Custom Role')).toBe('Custom Role');
    expect(localizeRole(t, '')).toBe('');
    expect(localizePronouns(t, 'She/Her')).toBe(messages[locale].Profile.pronouns_she_her);
    expect(localizePronouns(t, 'they / them')).toBe(messages[locale].Profile.pronouns_they_them);
    expect(localizePronouns(t, 'Ze/Zir')).toBe('Ze/Zir');
    expect(localizePronouns(t, null)).toBe('');
  }
});
