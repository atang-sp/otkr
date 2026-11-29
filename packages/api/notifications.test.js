import { expect, test } from 'bun:test';
import { extractNotificationRoute, sanitizeNotificationRoute } from './notifications';
import {
  buildMessageCopy,
  buildMessagePushData,
  buildNotificationCopy,
  buildNotificationPushData,
  collectPushTokens,
  extractDeadPushTokens,
  isAuthorizedPushRequest,
  normalizePushLocale,
  sanitizeInternalRoute,
} from '../../supabase/functions/push-notification/logic';

test('sanitizeNotificationRoute allows only whitelisted internal routes and blocks open redirects', () => {
  const uuid = '11111111-1111-4111-8111-111111111111';
  expect(sanitizeNotificationRoute('/asks/inbox')).toBe('/asks/inbox');
  expect(sanitizeNotificationRoute(`/post/${uuid}`)).toBe(`/post/${uuid}`);
  expect(sanitizeNotificationRoute(`/messages/${uuid}`)).toBe(`/messages/${uuid}`);
  expect(sanitizeNotificationRoute('/profile/alice_123')).toBe('/profile/alice_123');
  expect(sanitizeNotificationRoute('/admin/reports')).toBe('/admin/reports');
  expect(sanitizeNotificationRoute('/tag/sp')).toBe('/tag/sp');

  expect(sanitizeNotificationRoute('https://evil.example/phish')).toBeNull();
  expect(sanitizeNotificationRoute('//evil.example/phish')).toBeNull();
  expect(sanitizeNotificationRoute('/post/../../settings')).toBeNull();
  expect(sanitizeNotificationRoute('/post/not-a-uuid')).toBeNull();
  expect(sanitizeNotificationRoute('/asks/inbox?redirect=https://evil.example')).toBeNull();
  expect(extractNotificationRoute({ route: '/asks/inbox' })).toBe('/asks/inbox');
  expect(extractNotificationRoute({ route: 'javascript:alert(1)' })).toBeNull();
  expect(sanitizeInternalRoute('/messages/' + uuid)).toBe(`/messages/${uuid}`);
});

test('push notification copy and route protect anonymous ask identity across all 7 locales', () => {
  const locales = ['en', 'zh', 'ja', 'de', 'ru', 'es', 'fr'];
  const askId = '22222222-2222-4222-8222-222222222222';
  const postId = '33333333-3333-4333-8333-333333333333';

  for (const locale of locales) {
    const anonCopy = buildNotificationCopy(locale, 'ASK_RECEIVED', {
      actorUsername: 'secret_asker',
      isAnonymousAsk: true,
    });
    expect(anonCopy.body).not.toContain('secret_asker');

    const likeCopy = buildNotificationCopy(locale, 'LIKE', { actorUsername: 'alice' });
    expect(likeCopy.body).toContain('@alice');

    const msgCopy = buildMessageCopy(locale, { content: null, image_url: 'https://cdn.example/a.jpg' }, 'bob');
    expect(msgCopy.title).toBe('@bob');
    expect(msgCopy.body.length).toBeGreaterThan(0);
  }

  const anonData = buildNotificationPushData(
    { id: 'notif-1', type: 'ASK_RECEIVED', ask_id: askId, actor_id: 'secret-uid' },
    { actorUsername: 'secret_asker', isAnonymousAsk: true },
  );
  expect(anonData).toEqual({
    route: '/asks/inbox',
    type: 'ASK_RECEIVED',
    notification_id: 'notif-1',
    ask_id: askId,
  });
  expect(JSON.stringify(anonData)).not.toContain('secret');

  const answerData = buildNotificationPushData({ id: 'notif-2', type: 'ASK_ANSWERED', post_id: postId });
  expect(answerData).toEqual({
    route: `/post/${postId}`,
    type: 'ASK_ANSWERED',
    post_id: postId,
    notification_id: 'notif-2',
  });

  const followData = buildNotificationPushData({ id: 'notif-3', type: 'FOLLOW' }, { actorUsername: 'alice' });
  expect(followData).toEqual({
    route: '/profile/alice',
    type: 'FOLLOW',
    notification_id: 'notif-3',
  });

  const convId = '44444444-4444-4444-8444-444444444444';
  expect(buildMessagePushData({ id: 'm1', conversation_id: convId })).toEqual({
    route: `/messages/${convId}`,
    type: 'MESSAGE',
    conversation_id: convId,
    message_id: 'm1',
  });
});

test('token collection, DeviceNotRegistered cleanup extraction, locale fallback, and webhook auth', () => {
  expect(normalizePushLocale('ja')).toBe('ja');
  expect(normalizePushLocale('unknown')).toBe('zh');

  const tokens = collectPushTokens(
    [
      { token: 'ExponentPushToken[aaa]' },
      { token: 'ExponentPushToken[aaa]' },
      { token: 'invalid-token' },
    ],
    'ExpoPushToken[bbb]',
  );
  expect(tokens).toEqual(['ExponentPushToken[aaa]', 'ExpoPushToken[bbb]']);

  const outcome = extractDeadPushTokens(tokens, {
    data: [
      { status: 'error', details: { error: 'DeviceNotRegistered' } },
      { status: 'ok' },
    ],
  });
  expect(outcome).toEqual({
    sent: 1,
    deadTokens: ['ExponentPushToken[aaa]'],
  });

  expect(
    isAuthorizedPushRequest(new Headers({ Authorization: 'Bearer svc-secret' }), {
      serviceKey: 'svc-secret',
      webhookSecret: 'wh-secret',
    }),
  ).toBe(true);
  expect(
    isAuthorizedPushRequest(new Headers({ 'x-webhook-secret': 'wh-secret' }), {
      serviceKey: 'svc-secret',
      webhookSecret: 'wh-secret',
    }),
  ).toBe(true);
  expect(
    isAuthorizedPushRequest(new Headers({ Authorization: 'Bearer wrong' }), {
      serviceKey: 'svc-secret',
      webhookSecret: 'wh-secret',
    }),
  ).toBe(false);
});
