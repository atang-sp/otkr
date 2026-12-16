import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@otkr/types';
import { ASK_PERMISSIONS, BusinessError, type AskPermission, validateAskPermission, validateAskPrompt } from './rules';

// Public operations only: do not couple consumers to SDK private class members
// (SSR and native clients can resolve through different package instances).
export type Client = Pick<SupabaseClient<Database>, 'from' | 'rpc' | 'auth' | 'storage' | 'channel' | 'removeChannel'>;

/**
 * Resolve the signed-in user id from the locally persisted session.
 * `auth.getUser()` performs a network round-trip; RLS still enforces the
 * identity and permissions of every read and write on the database side.
 */
export async function requireViewerId(client: Client): Promise<string> {
  const auth = client.auth;
  if (typeof auth.getSession === 'function') {
    try {
      const { data, error } = await auth.getSession();
      const sessionUserId = data.session?.user?.id;
      if (!error && sessionUserId) return sessionUserId;
      if (!error && !sessionUserId) throw new BusinessError('unauthorized', 'Please sign in again.');
    } catch (error) {
      if (error instanceof BusinessError) throw error;
    }
  }
  const { data: { user } } = await auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  return user.id;
}

export async function getProfile(supabase: Client, userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function getProfileByUsername(supabase: Client, username: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('username', username)
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function updateProfile(
  supabase: Client,
  userId: string,
  updates: Database['public']['Tables']['profiles']['Update']
) {
  const { data, error } = await supabase
    .from('profiles')
    .update({ ...updates })
    .eq('id', userId)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function getFollowStatus(client: Client, followerId: string, followingId: string): Promise<boolean> {
  if (followerId === followingId) return false;
  const { data, error } = await client.from('follows').select('created_at').eq('follower_id', followerId).eq('following_id', followingId).maybeSingle();
  if (error) throw new BusinessError('database', 'Could not check follow status.');
  return !!data;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getFollowRelationship(
  client: Client,
  viewerId: string,
  targetId: string,
): Promise<{ viewerFollows: boolean; followsViewer: boolean }> {
  if (!viewerId || !targetId || viewerId === targetId) {
    return { viewerFollows: false, followsViewer: false };
  }
  if (!UUID_PATTERN.test(viewerId) || !UUID_PATTERN.test(targetId)) {
    throw new BusinessError('validation', 'Invalid user.');
  }
  const { data, error } = await client.from('follows').select('follower_id, following_id')
    .or(`and(follower_id.eq.${viewerId},following_id.eq.${targetId}),and(follower_id.eq.${targetId},following_id.eq.${viewerId})`);
  if (error) throw new BusinessError('database', 'Could not check follow status.');
  return {
    viewerFollows: (data || []).some(row => row.follower_id === viewerId && row.following_id === targetId),
    followsViewer: (data || []).some(row => row.follower_id === targetId && row.following_id === viewerId),
  };
}

export async function getBlockStatus(client: Client, currentUserId: string, targetId: string): Promise<{ blockedByMe: boolean; blockedByThem: boolean }> {
  if (currentUserId === targetId) return { blockedByMe: false, blockedByThem: false };
  if (!UUID_PATTERN.test(currentUserId) || !UUID_PATTERN.test(targetId)) {
    throw new BusinessError('validation', 'Invalid user.');
  }
  const { data, error } = await client.from('blocks').select('blocker_id')
    .or(`and(blocker_id.eq.${currentUserId},blocked_id.eq.${targetId}),and(blocker_id.eq.${targetId},blocked_id.eq.${currentUserId})`);
  if (error) throw new BusinessError('database', 'Could not check block status.');
  return {
    blockedByMe: (data || []).some(b => b.blocker_id === currentUserId),
    blockedByThem: (data || []).some(b => b.blocker_id === targetId),
  };
}

export async function getFollowCounts(client: Client, userId: string): Promise<{ followers: number; following: number }> {
  const [followers, following] = await Promise.all([
    client.from('follows').select('follower_id', { count: 'exact', head: true }).eq('following_id', userId),
    client.from('follows').select('following_id', { count: 'exact', head: true }).eq('follower_id', userId),
  ]);
  if (followers.error || following.error) throw new BusinessError('database', 'Could not load follow counts.');
  return { followers: followers.count ?? 0, following: following.count ?? 0 };
}

export async function getPostCount(client: Client, authorId: string): Promise<number> {
  const { count, error } = await client.from('posts').select('id', { count: 'exact', head: true }).eq('author_id', authorId);
  if (error) throw new BusinessError('database', 'Could not load post count.');
  return count ?? 0;
}

export async function getRecommendedCreators(client: Client, excludeUserId: string, limit = 5) {
  const { data, error } = await client.from('profiles').select('*').neq('id', excludeUserId).limit(limit);
  if (error) throw new BusinessError('database', 'Could not load recommended creators.');
  return data || [];
}

export async function getViewerPremium(client: Client, userId: string): Promise<boolean> {
  const { data, error } = await client.from('profiles').select('is_premium').eq('id', userId).maybeSingle();
  if (error) throw new BusinessError('database', 'Could not check premium status.');
  return data?.is_premium === true;
}

export async function getProfileWithInviter(client: Client, userId: string) {
  const { data, error } = await client.from('profiles')
    .select('*, invited_by_profile:profiles!invited_by(username, avatar_url)')
    .eq('id', userId).single();
  if (error) throw new BusinessError('database', 'Could not load profile.');
  const row = data as unknown as typeof data & { invited_by_profile: { username: string; avatar_url: string | null } | Array<{ username: string; avatar_url: string | null }> | null };
  return { ...row, invited_by_profile: Array.isArray(row.invited_by_profile) ? row.invited_by_profile[0] ?? null : row.invited_by_profile };
}

export interface ProfileAskSettings {
  allowAnonymousAsks: boolean;
  askPermission: AskPermission;
  askPrompt: string | null;
}

export async function getProfileAskSettings(client: Client, userId: string): Promise<ProfileAskSettings> {
  const { data, error } = await client
    .from('profiles')
    .select('allow_anonymous_asks, ask_permission, ask_prompt')
    .eq('id', userId)
    .single();
  if (error) throw new BusinessError('database', 'Could not load ask settings.');
  const perm = ASK_PERMISSIONS.includes(data.ask_permission as AskPermission)
    ? (data.ask_permission as AskPermission)
    : 'everyone';
  return {
    allowAnonymousAsks: data.allow_anonymous_asks,
    askPermission: perm,
    askPrompt: data.ask_prompt ?? null,
  };
}

export async function updateProfileAskSettings(
  client: Client,
  userId: string,
  settings: Partial<ProfileAskSettings>,
): Promise<void> {
  const patch: Database['public']['Tables']['profiles']['Update'] = {};
  if (settings.allowAnonymousAsks !== undefined) patch.allow_anonymous_asks = settings.allowAnonymousAsks;
  if (settings.askPermission !== undefined) patch.ask_permission = validateAskPermission(settings.askPermission);
  if (settings.askPrompt !== undefined) patch.ask_prompt = validateAskPrompt(settings.askPrompt);
  const { error } = await client.from('profiles').update(patch).eq('id', userId).select('id').single();
  if (error) throw new BusinessError('database', 'Setting was not saved. Please retry.');
}

export async function getAnonymousAsksAllowed(client: Client, userId: string): Promise<boolean> {
  const { data, error } = await client.from('profiles').select('allow_anonymous_asks').eq('id', userId).single();
  if (error) throw new BusinessError('database', 'Could not load ask settings.');
  return data.allow_anonymous_asks;
}

export async function setAnonymousAsksAllowed(client: Client, userId: string, value: boolean): Promise<void> {
  const { error } = await client.from('profiles').update({ allow_anonymous_asks: value }).eq('id', userId).select('id').single();
  if (error) throw new BusinessError('database', 'Setting was not saved. Please retry.');
}

/**
 * Apply random offset to coordinates for privacy (200-500m uniform disk).
 * The stored value is never the user's exact GPS position.
 */
function fuzzyCoords(lat: number, lng: number, radiusMeters = 400): { latitude: number; longitude: number } {
  const angle = Math.random() * 2 * Math.PI;
  const dist = 200 + Math.random() * (radiusMeters - 200);
  const dLat = (dist * Math.cos(angle)) / 111_320;
  const dLng = (dist * Math.sin(angle)) / (111_320 * Math.cos(lat * Math.PI / 180));
  return {
    latitude: Math.max(-90, Math.min(90, lat + dLat)),
    longitude: Math.max(-180, Math.min(180, lng + dLng)),
  };
}

export async function updateLocation(
  client: Client,
  userId: string,
  coords: { latitude: number; longitude: number },
): Promise<void> {
  if (!Number.isFinite(coords.latitude) || coords.latitude < -90 || coords.latitude > 90) {
    throw new BusinessError('validation', 'Invalid latitude.');
  }
  if (!Number.isFinite(coords.longitude) || coords.longitude < -180 || coords.longitude > 180) {
    throw new BusinessError('validation', 'Invalid longitude.');
  }
  const fuzzed = fuzzyCoords(coords.latitude, coords.longitude);
  const { error } = await client.from('profiles')
    .update({ latitude: fuzzed.latitude, longitude: fuzzed.longitude })
    .eq('id', userId)
    .eq('location_visibility', 'precise');
  if (error) throw new BusinessError('database', 'Could not update location.');
}

export type LocationVisibility = 'precise' | 'city_only' | 'hidden';

export async function setLocationVisibility(
  client: Client,
  userId: string,
  visibility: LocationVisibility,
): Promise<void> {
  const valid: LocationVisibility[] = ['precise', 'city_only', 'hidden'];
  if (!valid.includes(visibility)) throw new BusinessError('validation', 'Invalid location visibility.');
  const { error } = await client.from('profiles')
    .update({ location_visibility: visibility })
    .eq('id', userId);
  if (error) throw new BusinessError('database', 'Could not update location visibility.');
}

export async function getLocationVisibility(
  client: Client,
  userId: string,
): Promise<LocationVisibility> {
  const { data, error } = await client.from('profiles')
    .select('location_visibility')
    .eq('id', userId)
    .single();
  if (error) throw new BusinessError('database', 'Could not load location visibility.');
  const visibility = data.location_visibility;
  if (visibility === 'precise' || visibility === 'city_only' || visibility === 'hidden') return visibility;
  throw new BusinessError('database', 'Could not load location visibility.');
}
