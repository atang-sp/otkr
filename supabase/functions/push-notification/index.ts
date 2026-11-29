import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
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
  type DirectPushPayload,
  type MessageRecord,
  type NotificationRecord,
  type PushLocale,
  type WebhookPayload,
} from './logic.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

interface PushEnvelope {
  recipientId: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function resolveLocale(
  supabase: ReturnType<typeof createClient>,
  userId: string,
): Promise<PushLocale> {
  const { data } = await supabase
    .from('user_settings')
    .select('locale')
    .eq('user_id', userId)
    .maybeSingle();
  return normalizePushLocale(data?.locale);
}

async function resolveNotificationWebhook(
  supabase: ReturnType<typeof createClient>,
  record: NotificationRecord,
): Promise<PushEnvelope | null> {
  const recipientId = typeof record.recipient_id === 'string' ? record.recipient_id : '';
  const type = String(record.type ?? 'OTHER').toUpperCase();
  const actorId = typeof record.actor_id === 'string' ? record.actor_id : null;

  if (!recipientId || (actorId && actorId === recipientId)) {
    return null;
  }

  let isAnonymousAsk = false;
  if ((type === 'ASK_RECEIVED' || type === 'ASK') && record.ask_id) {
    const { data: ask } = await supabase
      .from('asks')
      .select('is_anonymous')
      .eq('id', record.ask_id)
      .maybeSingle();
    isAnonymousAsk = ask ? Boolean(ask.is_anonymous) || !actorId : !actorId;
  } else if (type === 'ASK_RECEIVED' && !actorId) {
    isAnonymousAsk = true;
  }

  let actorUsername: string | null = null;
  if (actorId && !isAnonymousAsk) {
    const { data: actor } = await supabase
      .from('profiles')
      .select('username')
      .eq('id', actorId)
      .maybeSingle();
    actorUsername = actor?.username ?? null;
  }

  const locale = await resolveLocale(supabase, recipientId);
  const copy = buildNotificationCopy(locale, type, { actorUsername, isAnonymousAsk });
  const data = buildNotificationPushData(record, { actorUsername, isAnonymousAsk });

  return { recipientId, title: copy.title, body: copy.body, data };
}

async function resolveMessageWebhook(
  supabase: ReturnType<typeof createClient>,
  record: MessageRecord,
): Promise<PushEnvelope | null> {
  const conversationId = typeof record.conversation_id === 'string' ? record.conversation_id : '';
  const senderId = typeof record.sender_id === 'string' ? record.sender_id : '';
  if (!conversationId || !senderId) {
    return null;
  }

  const { data: conv } = await supabase
    .from('conversations')
    .select('participant1_id, participant2_id')
    .eq('id', conversationId)
    .maybeSingle();
  if (!conv) return null;

  const recipientId =
    conv.participant1_id === senderId
      ? conv.participant2_id
      : conv.participant2_id === senderId
        ? conv.participant1_id
        : null;
  if (!recipientId || recipientId === senderId) {
    return null;
  }

  const { data: blocks } = await supabase
    .from('blocks')
    .select('blocker_id')
    .or(
      `and(blocker_id.eq.${senderId},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${senderId})`,
    )
    .limit(1);
  if (blocks?.length) {
    return null;
  }

  const [{ data: sender }, locale] = await Promise.all([
    supabase.from('profiles').select('username').eq('id', senderId).maybeSingle(),
    resolveLocale(supabase, recipientId),
  ]);

  const copy = buildMessageCopy(locale, record, sender?.username ?? null);
  const data = buildMessagePushData(record);

  return { recipientId, title: copy.title, body: copy.body, data };
}

function resolveDirectPayload(payload: DirectPushPayload): PushEnvelope | null {
  const recipientId = typeof payload.user_id === 'string' ? payload.user_id.trim() : '';
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  const body = typeof payload.body === 'string' ? payload.body.trim() : '';
  if (!recipientId || !title || !body) return null;

  const safeData: Record<string, unknown> = { ...(payload.data ?? {}) };
  const route = sanitizeInternalRoute(safeData.route);
  if (route) {
    safeData.route = route;
  } else {
    delete safeData.route;
  }
  if (payload.type) {
    safeData.type = payload.type;
  }

  return { recipientId, title, body, data: safeData };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const webhookSecret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!isAuthorizedPushRequest(req.headers, { serviceKey, webhookSecret })) {
    return new Response('Unauthorized', { status: 401 });
  }

  let rawBody: WebhookPayload | DirectPushPayload;
  try {
    rawBody = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload' }, 400);
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    serviceKey!,
  );

  let envelope: PushEnvelope | null = null;
  if (rawBody && typeof rawBody === 'object' && 'table' in rawBody) {
    const webhook = rawBody as WebhookPayload;
    if (webhook.type !== 'INSERT' || !webhook.record) {
      return jsonResponse({ sent: 0, ignored: true });
    }
    if (webhook.table === 'notifications') {
      envelope = await resolveNotificationWebhook(supabase, webhook.record as NotificationRecord);
    } else if (webhook.table === 'messages') {
      envelope = await resolveMessageWebhook(supabase, webhook.record as MessageRecord);
    } else {
      return jsonResponse({ sent: 0, ignored: true });
    }
  } else {
    // Direct invocation never inserts back into public.notifications.
    envelope = resolveDirectPayload(rawBody as DirectPushPayload);
  }

  if (!envelope) {
    return jsonResponse({ sent: 0, ignored: true });
  }

  const [{ data: recipientProfile }, { data: tokenRows }] = await Promise.all([
    supabase
      .from('profiles')
      .select('push_token, is_banned')
      .eq('id', envelope.recipientId)
      .maybeSingle(),
    supabase
      .from('push_tokens')
      .select('token')
      .eq('user_id', envelope.recipientId),
  ]);

  if (!recipientProfile || recipientProfile.is_banned) {
    return jsonResponse({ sent: 0, skipped: 'unavailable' });
  }

  const tokens = collectPushTokens(tokenRows, recipientProfile.push_token);
  if (!tokens.length) {
    return jsonResponse({ sent: 0 });
  }

  const messages = tokens.map((token) => ({
    to: token,
    sound: 'default',
    title: envelope.title,
    body: envelope.body,
    data: envelope.data,
  }));

  let sent = 0;
  const deadTokens = new Set<string>();

  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const chunkTokens = tokens.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(chunk),
    });

    if (!res.ok) {
      continue;
    }

    let payload: { data?: Array<{ status?: string; details?: { error?: string } }> } | null = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    const result = extractDeadPushTokens(chunkTokens, payload);
    sent += result.sent;
    for (const dead of result.deadTokens) {
      deadTokens.add(dead);
    }
  }

  if (deadTokens.size > 0) {
    const stale = [...deadTokens];
    const { error: cleanupError } = await supabase.rpc('cleanup_invalid_push_tokens', {
      p_tokens: stale,
    });
    if (cleanupError) {
      await Promise.all([
        supabase.from('push_tokens').delete().eq('user_id', envelope.recipientId).in('token', stale),
        supabase.from('profiles').update({ push_token: null }).eq('id', envelope.recipientId).in('push_token', stale),
      ]);
    }
  }

  return jsonResponse({ sent, cleaned: deadTokens.size });
});
