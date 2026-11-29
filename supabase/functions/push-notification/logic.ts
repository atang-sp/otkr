export type PushLocale = 'en' | 'zh' | 'ja' | 'de' | 'ru' | 'es' | 'fr';

export interface NotificationRecord {
  id?: string | null;
  recipient_id?: string | null;
  actor_id?: string | null;
  type?: string | null;
  post_id?: string | null;
  comment_id?: string | null;
  ask_id?: string | null;
}

export interface MessageRecord {
  id?: string | null;
  conversation_id?: string | null;
  sender_id?: string | null;
  content?: string | null;
  image_url?: string | null;
}

export interface WebhookPayload {
  type?: string;
  table?: string;
  schema?: string;
  record?: Record<string, unknown> | null;
  old_record?: Record<string, unknown> | null;
}

export interface DirectPushPayload {
  user_id: string;
  type?: string;
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
}

const SUPPORTED_LOCALES: readonly PushLocale[] = ['en', 'zh', 'ja', 'de', 'ru', 'es', 'fr'];

const ALLOWED_STATIC_ROUTES = new Set([
  '/',
  '/notifications',
  '/messages',
  '/discover',
  '/bottles',
  '/asks/inbox',
  '/my-profile',
  '/search',
  '/settings',
  '/admin/reports',
]);

const ALLOWED_ROUTE_PATTERNS: readonly RegExp[] = [
  /^\/post\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^\/messages\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^\/profile\/[a-zA-Z0-9_]{1,60}(?:\/(?:ask|followers|following))?$/,
  /^\/bottles\/(?:template\/)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^\/tag\/[^/?#\\]{1,64}$/,
];

export function sanitizeInternalRoute(route: unknown): string | null {
  if (typeof route !== 'string') return null;
  const trimmed = route.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('?') || trimmed.includes('#')) {
    return null;
  }
  if (ALLOWED_STATIC_ROUTES.has(trimmed)) return trimmed;
  return ALLOWED_ROUTE_PATTERNS.some((pattern) => pattern.test(trimmed)) ? trimmed : null;
}

export function normalizePushLocale(locale: unknown): PushLocale {
  return SUPPORTED_LOCALES.includes(locale as PushLocale) ? (locale as PushLocale) : 'zh';
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isAuthorizedPushRequest(
  headers: Headers,
  env: { serviceKey?: string | null; webhookSecret?: string | null },
): boolean {
  const authHeader = headers.get('Authorization')?.trim() ?? '';
  const webhookHeader = headers.get('x-webhook-secret')?.trim() ?? '';
  const serviceKey = env.serviceKey?.trim() ?? '';
  const webhookSecret = env.webhookSecret?.trim() ?? '';

  if (serviceKey && constantTimeEquals(authHeader, `Bearer ${serviceKey}`)) {
    return true;
  }
  if (webhookSecret) {
    if (webhookHeader && constantTimeEquals(webhookHeader, webhookSecret)) return true;
    if (authHeader && constantTimeEquals(authHeader, `Bearer ${webhookSecret}`)) return true;
  }
  return false;
}

export function isValidExpoPushToken(token: unknown): token is string {
  return typeof token === 'string' && /^Expo(?:nent)?PushToken\[[^\]]+\]$/.test(token.trim());
}

export function collectPushTokens(
  tokenRows: ReadonlyArray<{ token?: string | null }> | null | undefined,
  legacyToken?: string | null,
): string[] {
  const seen = new Set<string>();
  for (const row of tokenRows ?? []) {
    const token = row?.token?.trim();
    if (token && isValidExpoPushToken(token)) seen.add(token);
  }
  const legacy = legacyToken?.trim();
  if (legacy && isValidExpoPushToken(legacy)) seen.add(legacy);
  return [...seen];
}

export function extractDeadPushTokens(
  sentTokens: readonly string[],
  expoResponse: { data?: Array<{ status?: string; details?: { error?: string } }> } | null | undefined,
): { sent: number; deadTokens: string[] } {
  const tickets = Array.isArray(expoResponse?.data) ? expoResponse.data : [];
  const deadTokens: string[] = [];
  let sent = 0;

  if (!tickets.length) {
    return { sent: sentTokens.length, deadTokens };
  }

  for (let i = 0; i < sentTokens.length; i++) {
    const ticket = tickets[i];
    if (!ticket) continue;
    if (ticket.status === 'ok') {
      sent++;
    } else if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
      deadTokens.push(sentTokens[i]);
    }
  }

  return { sent, deadTokens };
}

type CopyTemplate = {
  title: string;
  like: (actor: string) => string;
  comment: (actor: string) => string;
  repost: (actor: string) => string;
  follow: (actor: string) => string;
  inviteJoined: (actor: string) => string;
  askReceivedNamed: (actor: string) => string;
  askReceivedAnon: string;
  askAnswered: (actor: string) => string;
  other: (actor: string) => string;
  someone: string;
  messageTitleFallback: string;
  imagePreview: string;
};

const COPY: Record<PushLocale, CopyTemplate> = {
  zh: {
    title: 'OTKr',
    like: (a) => `${a} 赞了你的帖子`,
    comment: (a) => `${a} 评论了你的帖子`,
    repost: (a) => `${a} 收录了你的帖子`,
    follow: (a) => `${a} 关注了你`,
    inviteJoined: (a) => `${a} 使用你的邀请加入了社区`,
    askReceivedNamed: (a) => `${a} 向你提了一个问题`,
    askReceivedAnon: '你收到了一条新的匿名提问',
    askAnswered: (a) => `${a} 回答了你的问题`,
    other: (a) => `${a} 与你进行了互动`,
    someone: '某位用户',
    messageTitleFallback: '新私信',
    imagePreview: '[图片]',
  },
  en: {
    title: 'OTKr',
    like: (a) => `${a} liked your post`,
    comment: (a) => `${a} commented on your post`,
    repost: (a) => `${a} reposted your post`,
    follow: (a) => `${a} started following you`,
    inviteJoined: (a) => `${a} joined using your invite`,
    askReceivedNamed: (a) => `${a} sent you a question`,
    askReceivedAnon: 'You received a new anonymous question',
    askAnswered: (a) => `${a} answered your question`,
    other: (a) => `${a} interacted with you`,
    someone: 'Someone',
    messageTitleFallback: 'New message',
    imagePreview: '[Image]',
  },
  ja: {
    title: 'OTKr',
    like: (a) => `${a} があなたの投稿にいいねしました`,
    comment: (a) => `${a} があなたの投稿にコメントしました`,
    repost: (a) => `${a} があなたの投稿をリポストしました`,
    follow: (a) => `${a} があなたをフォローしました`,
    inviteJoined: (a) => `${a} があなたの招待で参加しました`,
    askReceivedNamed: (a) => `${a} から質問が届きました`,
    askReceivedAnon: '新しい匿名質問が届きました',
    askAnswered: (a) => `${a} があなたの質問に回答しました`,
    other: (a) => `${a} がリアクションしました`,
    someone: '誰か',
    messageTitleFallback: '新しいメッセージ',
    imagePreview: '[画像]',
  },
  de: {
    title: 'OTKr',
    like: (a) => `${a} gefällt dein Beitrag`,
    comment: (a) => `${a} hat deinen Beitrag kommentiert`,
    repost: (a) => `${a} hat deinen Beitrag geteilt`,
    follow: (a) => `${a} folgt dir jetzt`,
    inviteJoined: (a) => `${a} ist über deine Einladung beigetreten`,
    askReceivedNamed: (a) => `${a} hat dir eine Frage gesendet`,
    askReceivedAnon: 'Du hast eine neue anonyme Frage erhalten',
    askAnswered: (a) => `${a} hat deine Frage beantwortet`,
    other: (a) => `${a} hat mit dir interagiert`,
    someone: 'Jemand',
    messageTitleFallback: 'Neue Nachricht',
    imagePreview: '[Bild]',
  },
  ru: {
    title: 'OTKr',
    like: (a) => `${a} понравился ваш пост`,
    comment: (a) => `${a} прокомментировал(а) ваш пост`,
    repost: (a) => `${a} сделал(а) репост вашей записи`,
    follow: (a) => `${a} подписался(ась) на вас`,
    inviteJoined: (a) => `${a} присоединился(ась) по вашему приглашению`,
    askReceivedNamed: (a) => `${a} задал(а) вам вопрос`,
    askReceivedAnon: 'Вам поступил новый анонимный вопрос',
    askAnswered: (a) => `${a} ответил(а) на ваш вопрос`,
    other: (a) => `${a} взаимодействовал(а) с вами`,
    someone: 'Кто-то',
    messageTitleFallback: 'Новое сообщение',
    imagePreview: '[Изображение]',
  },
  es: {
    title: 'OTKr',
    like: (a) => `A ${a} le gustó tu publicación`,
    comment: (a) => `${a} comentó en tu publicación`,
    repost: (a) => `${a} compartió tu publicación`,
    follow: (a) => `${a} comenzó a seguirte`,
    inviteJoined: (a) => `${a} se unió con tu invitación`,
    askReceivedNamed: (a) => `${a} te envió una pregunta`,
    askReceivedAnon: 'Recibiste una nueva pregunta anónima',
    askAnswered: (a) => `${a} respondió tu pregunta`,
    other: (a) => `${a} interactuó contigo`,
    someone: 'Alguien',
    messageTitleFallback: 'Nuevo mensaje',
    imagePreview: '[Imagen]',
  },
  fr: {
    title: 'OTKr',
    like: (a) => `${a} a aimé votre publication`,
    comment: (a) => `${a} a commenté votre publication`,
    repost: (a) => `${a} a partagé votre publication`,
    follow: (a) => `${a} s'est abonné(e) à vous`,
    inviteJoined: (a) => `${a} a rejoint avec votre invitation`,
    askReceivedNamed: (a) => `${a} vous a envoyé une question`,
    askReceivedAnon: 'Vous avez reçu une nouvelle question anonyme',
    askAnswered: (a) => `${a} a répondu à votre question`,
    other: (a) => `${a} a interagi avec vous`,
    someone: 'Quelqu’un',
    messageTitleFallback: 'Nouveau message',
    imagePreview: '[Image]',
  },
};

export function buildNotificationCopy(
  locale: PushLocale,
  type: string,
  options: { actorUsername?: string | null; isAnonymousAsk?: boolean } = {},
): { title: string; body: string } {
  const c = COPY[locale] ?? COPY.zh;
  const normalized = type.toUpperCase() === 'ASK' ? 'ASK_RECEIVED' : type.toUpperCase();
  const actor = options.actorUsername ? `@${options.actorUsername}` : c.someone;

  switch (normalized) {
    case 'LIKE':
      return { title: c.title, body: c.like(actor) };
    case 'COMMENT':
      return { title: c.title, body: c.comment(actor) };
    case 'REPOST':
      return { title: c.title, body: c.repost(actor) };
    case 'FOLLOW':
      return { title: c.title, body: c.follow(actor) };
    case 'INVITE_JOINED':
      return { title: c.title, body: c.inviteJoined(actor) };
    case 'ASK_RECEIVED':
      return {
        title: c.title,
        body: options.isAnonymousAsk || !options.actorUsername ? c.askReceivedAnon : c.askReceivedNamed(actor),
      };
    case 'ASK_ANSWERED':
      return { title: c.title, body: c.askAnswered(actor) };
    default:
      return { title: c.title, body: c.other(actor) };
  }
}

export function buildNotificationPushData(
  record: NotificationRecord,
  options: { actorUsername?: string | null; isAnonymousAsk?: boolean } = {},
): Record<string, unknown> {
  const rawType = String(record.type ?? 'OTHER').toUpperCase();
  const type = rawType === 'ASK' ? 'ASK_RECEIVED' : rawType;

  if (type === 'ASK_RECEIVED') {
    // Preserve ask anonymity: never embed actor_id or actor_username in push data.
    return {
      route: '/asks/inbox',
      type,
      ...(record.id ? { notification_id: record.id } : {}),
      ...(record.ask_id ? { ask_id: record.ask_id } : {}),
    };
  }

  if (['LIKE', 'COMMENT', 'REPOST', 'ASK_ANSWERED'].includes(type) && record.post_id) {
    const route = sanitizeInternalRoute(`/post/${record.post_id}`) ?? '/notifications';
    return {
      route,
      type,
      post_id: record.post_id,
      ...(record.comment_id ? { comment_id: record.comment_id } : {}),
      ...(record.id ? { notification_id: record.id } : {}),
    };
  }

  if (options.actorUsername) {
    const route = sanitizeInternalRoute(`/profile/${options.actorUsername}`) ?? '/notifications';
    return {
      route,
      type,
      ...(record.id ? { notification_id: record.id } : {}),
    };
  }

  return {
    route: '/notifications',
    type,
    ...(record.id ? { notification_id: record.id } : {}),
  };
}

export function buildMessageCopy(
  locale: PushLocale,
  record: MessageRecord,
  senderUsername?: string | null,
): { title: string; body: string } {
  const c = COPY[locale] ?? COPY.zh;
  const title = senderUsername ? `@${senderUsername}` : c.messageTitleFallback;
  const trimmed = record.content?.trim() ?? '';
  if (!trimmed) {
    return { title, body: c.imagePreview };
  }
  const preview = trimmed.length > 100 ? `${trimmed.slice(0, 99)}…` : trimmed;
  return { title, body: preview };
}

export function buildMessagePushData(record: MessageRecord): Record<string, unknown> {
  const route = record.conversation_id
    ? sanitizeInternalRoute(`/messages/${record.conversation_id}`) ?? '/messages'
    : '/messages';
  return {
    route,
    type: 'MESSAGE',
    ...(record.conversation_id ? { conversation_id: record.conversation_id } : {}),
    ...(record.id ? { message_id: record.id } : {}),
  };
}
