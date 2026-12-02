import { describe, expect, test } from 'bun:test';
import { canReadPost, contentDecision, normalizePreferences, normalizeTags, parseAskIds, validateImage, validatePostInput, validateProfileInput, validateTags, validatePasswordChange } from './rules';

describe('shared publishing rules', () => {
  test('title alone is not a post; image-only and text-only are valid', () => {
    expect(() => validatePostInput({ title: 'A title' }, { hasImage: false, isPremium: false })).toThrow('image or text');
    expect(validatePostInput({}, { hasImage: true, isPremium: false }).caption).toBeNull();
    expect(validatePostInput({}, { hasImage: true, imageCount: 9, isPremium: false }).caption).toBeNull();
    expect(() => validatePostInput({}, { hasImage: true, imageCount: 10, isPremium: false })).toThrow('at most 9 images');
    expect(validatePostInput({ caption: '  text  ' }, { hasImage: false, isPremium: false }).caption).toBe('text');
  });
  test('premium limit comes from trusted profile, and title boundary is shared', () => {
    const options = { hasImage: false, isPremium: false };
    expect(validatePostInput({ title: 't'.repeat(200), caption: 'c'.repeat(10000) }, options).title.length).toBe(200);
    expect(() => validatePostInput({ title: 't'.repeat(201), caption: 'x' }, options)).toThrow('200');
    expect(() => validatePostInput({ caption: 'c'.repeat(10001) }, options)).toThrow('10000');
    expect(validatePostInput({ caption: 'c'.repeat(50000) }, { ...options, isPremium: true }).caption.length).toBe(50000);
    expect(() => validatePostInput({ caption: 'c'.repeat(50001) }, { ...options, isPremium: true })).toThrow('50000');
  });
  test('normalizes all Web delimiters, case, duplicates and bounds', () => {
    expect(normalizeTags(' #SP，otk sp\n#Care,CARE ')).toEqual(['sp', 'otk', 'care']);
    expect(normalizeTags(['OTK', 'otk', 'x'.repeat(31)])).toEqual(['otk']);
    expect(normalizeTags(Array.from({ length: 12 }, (_, i) => `t${i}`))).toHaveLength(10);
  });
  test('rejects forged visibility and non-images', () => {
    expect(() => validatePostInput({ caption: 'x', visibility: 'admin' }, { hasImage: false, isPremium: true })).toThrow('visibility');
    expect(() => validateImage({ size: 1, type: 'image/svg+xml' }, 'post')).toThrow('JPG');
    expect(() => validateImage({ size: 5 * 1024 * 1024 + 1, type: 'image/png' }, 'avatar')).toThrow('5MB');
  });
  test('selected asks are unique, valid IDs and bounded', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(parseAskIds(`${id},${id}`)).toEqual([id]);
    expect(() => parseAskIds('not-a-question')).toThrow('Invalid');
  });
});

test('profile input is normalized without accepting privilege fields', () => {
  expect(validateProfileInput({ username: '  user_1 ', bio: ' hi ', role: ' switch ', pronouns: 'they', location_region: ' region ', kinks: 'SP,SP,over the knee', is_premium: true })).toEqual({ username: 'user_1', bio: 'hi', role: 'switch', pronouns: 'they', location_region: 'region', kinks: ['SP', 'over the knee'] });
  expect(() => validateProfileInput({ username: 'a/b' })).toThrow('Username');
  expect(() => validateProfileInput({ username: 'user', bio: 'x'.repeat(161) })).toThrow('160');
});

test('mute takes priority; explicit tag blur is preserved even with sensitive opt-in', () => {
  const prefs = normalizePreferences('SP,OTK', 'sp,care');
  expect(prefs).toEqual([{ tag: 'sp', action: 'mute' }, { tag: 'otk', action: 'mute' }, { tag: 'care', action: 'blur' }]);
  expect(contentDecision({ tags: ['SP'], is_nsfw: true }, prefs, true)).toBe('hide');
  expect(contentDecision({ tags: ['care'] }, prefs, true)).toBe('blur');
  expect(contentDecision({ tags: ['gore'] }, [], false)).toBe('blur');
  expect(contentDecision({ is_nsfw: true }, [], true)).toBe('show');
});
test('preferences never silently truncate or discard an invalid tag', () => {
  const tags = Array.from({ length: 400 }, (_, index) => 'tag' + index);
  expect(normalizePreferences(tags, ['tag0'])).toHaveLength(400);
  expect(() => normalizePreferences([...tags, 'extra'], [])).toThrow('400');
  expect(() => normalizePreferences([], ['😀'.repeat(16)])).toThrow('30');
});

test('all visibility/follow/block/login combinations follow the same contract', () => {
  for (const visibility of ['public', 'followers_only', 'mutuals_only', 'private']) {
    for (let bits = 0; bits < 32; bits++) {
      const [signedIn, isAuthor, blocked, followsAuthor, authorFollows] = [0, 1, 2, 3, 4].map(i => !!(bits & (1 << i)));
      const expected = signedIn && (isAuthor || (!blocked && (visibility === 'public' || (visibility === 'followers_only' && followsAuthor) || (visibility === 'mutuals_only' && followsAuthor && authorFollows))));
      expect(canReadPost({ signedIn, isAuthor, blocked, followsAuthor, authorFollows, visibility })).toBe(expected);
    }
  }
});

test('publishing rejects excess tags and UTF16 overflow without silently dropping user input', () => {
  expect(validateTags('#SP sp，care')).toEqual(['sp','care']);
  expect(()=>validateTags('😀'.repeat(16))).toThrow('30');
  expect(()=>validateTags(Array.from({length:11},(_,i)=>'tag'+i))).toThrow('10');
  expect(()=>validatePostInput({caption:'body',tags:['x'.repeat(31)]},{hasImage:false,isPremium:false})).toThrow('30');
});
test('both password reset flows require confirmation and at least eight characters', () => {
  expect(()=>validatePasswordChange('1234567','1234567')).toThrow('8');
  expect(()=>validatePasswordChange('12345678','87654321')).toThrow('match');
  expect(validatePasswordChange('12345678','12345678')).toBeUndefined();
});
