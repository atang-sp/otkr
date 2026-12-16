import { requireViewerId, type Client } from './profile';
import { BusinessError } from './rules';

const ALLOWED_STATIC_NOTIFICATION_ROUTES = new Set([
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

const ALLOWED_NOTIFICATION_ROUTE_PATTERNS: readonly RegExp[] = [
  /^\/post\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^\/messages\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^\/profile\/[a-zA-Z0-9_]{1,60}(?:\/(?:ask|followers|following))?$/,
  /^\/bottles\/(?:template\/)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^\/tag\/[^/?#\\]{1,64}$/,
];

/** Restrict notification deep links to whitelisted internal app routes. */
export function sanitizeNotificationRoute(route: unknown): string | null {
  if (typeof route !== 'string') return null;
  const trimmed = route.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('?') || trimmed.includes('#')) {
    return null;
  }
  if (ALLOWED_STATIC_NOTIFICATION_ROUTES.has(trimmed)) return trimmed;
  return ALLOWED_NOTIFICATION_ROUTE_PATTERNS.some((pattern) => pattern.test(trimmed)) ? trimmed : null;
}

export function extractNotificationRoute(data: unknown): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  return sanitizeNotificationRoute((data as Record<string, unknown>).route);
}

export async function registerPushToken(client: Client, token: string, platform = 'expo') {
  const userId = await requireViewerId(client);
  const { error } = await client.from('push_tokens').upsert(
    { user_id: userId, token, platform },
    { onConflict: 'user_id,token' }
  );
  if (error) throw new BusinessError('database', 'Could not register push token.');
}

export async function unregisterPushToken(client: Client, token: string) {
  const userId = await requireViewerId(client);
  const [tokensResult, profileResult] = await Promise.all([
    client.from('push_tokens').delete().eq('user_id', userId).eq('token', token),
    client.from('profiles').update({ push_token: null }).eq('id', userId).eq('push_token', token),
  ]);
  if (tokensResult.error || profileResult.error) throw new BusinessError('database', 'Could not unregister push token.');
}
