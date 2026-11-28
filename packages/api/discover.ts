import type { Client } from './profile';
import type { Database, Profile } from '@otkr/types';
import { BusinessError } from './rules';
import { bottleAnswers, bottleCompatibility } from './preference-bottles';

export type ShowcaseProfile = Database['public']['Tables']['showcase_profiles']['Row'];

type BottleTemplate = Database['public']['Tables']['bottle_templates']['Row'];
type UserBottle = Database['public']['Tables']['user_bottles']['Row'];

export interface DiscoverFilters {
  region?: string | null;
  role?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  radiusKm?: number | null;
}

export interface DiscoverProfile extends Omit<Profile, 'latitude' | 'longitude' | 'location_visibility'> {
  location_visibility: string | null;
  compatibility: { percentage: number | null; overlap: string[]; localizeLabels?: boolean } | null;
  distance_km: number | null;
  is_showcase?: boolean;
  source_username?: string | null;
  source?: string | null;
}

export interface DiscoverResult {
  profiles: DiscoverProfile[];
  hasMore: boolean;
  nextOffset: number;
  nextShowcaseOffset: number;
}

/**
 * Privacy-preserving distance label. Returns null when distance is unknown
 * or >= 100km (caller should fall back to location_region only).
 */
export function formatDistanceLabel(distanceKm: number | null): string | null {
  if (distanceKm === null) return null;
  if (distanceKm < 1) return '< 1 km';
  if (distanceKm < 5) return '1-5 km';
  if (distanceKm < 20) return '5-20 km';
  if (distanceKm < 100) return 'sameCity';
  return null;
}

/** Haversine distance between two (lat, lng) pairs in kilometres. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180)
    * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Row shape returned by discover_nearby RPC. */
interface NearbyRow {
  id: string;
  username: string;
  avatar_url: string | null;
  bio: string | null;
  role: string | null;
  pronouns: string | null;
  kinks: string[] | null;
  location_region: string | null;
  is_premium: boolean;
  is_banned: boolean;
  invited_by: string | null;
  allow_anonymous_asks: boolean;
  muted_tags: string[] | null;
  push_token: string | null;
  created_at: string;
  distance_m: number | null;
}

/** Row shape returned by discover_nearby_showcase RPC. */
interface NearbyShowcaseRow {
  id: string;
  source: string;
  source_user_id: string;
  source_username: string;
  username: string;
  avatar_url: string | null;
  bio: string | null;
  role: string | null;
  kinks: string[] | null;
  location_region: string | null;
  created_at: string;
  distance_m: number | null;
}

/**
 * Load candidate profiles for the Discover page.
 *
 * Uses the discover_nearby PostgreSQL RPC (PostGIS spatial query) so that
 * distance computation, exclusion of self/followed/blocked, and radius
 * filtering all happen at the database level with GiST index support.
 *
 * Bottle compatibility is still computed in the application layer on the
 * already-filtered candidate set.
 */
export async function discoverProfiles(
  client: Client,
  viewerId: string,
  filters?: DiscoverFilters,
  options?: { limit?: number; offset?: number; showcaseOffset?: number },
): Promise<DiscoverResult> {
  const limit = Math.max(1, Math.min(50, Math.floor(options?.limit ?? 20)));
  const offset = Math.max(0, Math.floor(options?.offset ?? 0));
  const showcaseOffset = Math.max(0, Math.floor(options?.showcaseOffset ?? 0));

  const radiusM = filters?.radiusKm != null ? Math.round(filters.radiusKm * 1000) : null;

  // 1. Spatial query via RPC — all exclusion + geo-filtering in PostgreSQL
  const { data: nearbyData, error: nearbyError } = await client.rpc('discover_nearby', {
    p_lat: filters?.latitude ?? null,
    p_lng: filters?.longitude ?? null,
    p_radius_m: radiusM,
    p_region: filters?.region ?? null,
    p_role: filters?.role ?? null,
    p_limit: limit,
    p_offset: offset,
  });
  if (nearbyError) throw new BusinessError('database', 'Could not load discovery data.');

  const candidates: NearbyRow[] = (nearbyData as unknown as NearbyRow[]) || [];
  const realHasMore = candidates.length >= limit;
  const nextOffset = offset + candidates.length;

  // 2. Compute bottle compatibility for each candidate
  const candidateIds = candidates.map(p => p.id);
  const viewerBottleMap = new Map<string, { answers: Record<string, number>; templateId: string }>();
  const candidateBottleMap = new Map<string, UserBottle[]>();

  if (candidateIds.length) {
    const [viewerBottlesRes, candidateBottlesRes] = await Promise.all([
      client.from('user_bottles').select('*, bottle_templates(*)').eq('user_id', viewerId),
      client.from('user_bottles').select('*, bottle_templates(*)').in('user_id', candidateIds),
    ]);

    for (const vb of viewerBottlesRes.data || []) {
      const template = (vb as unknown as { bottle_templates: BottleTemplate | null }).bottle_templates;
      if (template) {
        viewerBottleMap.set(vb.template_id, {
          answers: bottleAnswers(vb.answers, template.schema),
          templateId: vb.template_id,
        });
      }
    }

    for (const cb of candidateBottlesRes.data || []) {
      const list = candidateBottleMap.get(cb.user_id) || [];
      list.push(cb);
      candidateBottleMap.set(cb.user_id, list);
    }
  }

  // 3. Build result with compatibility + distance (never expose raw coordinates)
  const profiles: DiscoverProfile[] = candidates.map(row => {
    const theirBottles = candidateBottleMap.get(row.id) || [];
    let bestMatch: { percentage: number | null; overlap: string[]; localizeLabels: boolean } | null = null;

    for (const cb of theirBottles) {
      const template = (cb as unknown as { bottle_templates: BottleTemplate | null }).bottle_templates;
      if (!template) continue;
      const viewerBottle = viewerBottleMap.get(cb.template_id);
      if (!viewerBottle) continue;

      const theirAnswers = bottleAnswers(cb.answers, template.schema);
      const match = bottleCompatibility(theirAnswers, viewerBottle.answers);
      if (match.percentage !== null && (bestMatch === null || bestMatch.percentage === null || match.percentage > bestMatch.percentage)) {
        const localizeLabels = !template.creator_id || template.title === 'SP纯小圈基础属性档案';
        bestMatch = { ...match, localizeLabels };
      }
    }

    const distKm = row.distance_m != null ? Math.round(row.distance_m / 100) / 10 : null;
    return {
      id: row.id,
      username: row.username,
      avatar_url: row.avatar_url,
      bio: row.bio,
      role: row.role,
      pronouns: row.pronouns,
      kinks: row.kinks,
      location_region: row.location_region,
      is_premium: row.is_premium,
      is_banned: row.is_banned,
      invited_by: row.invited_by,
      allow_anonymous_asks: row.allow_anonymous_asks,
      muted_tags: row.muted_tags,
      push_token: row.push_token,
      created_at: row.created_at,
      location_visibility: distKm !== null ? 'precise' : null,
      location_updated_at: null,
      compatibility: bestMatch,
      distance_km: distKm,
    };
  });

  // 4. Load unclaimed showcase profiles to fill sparse results
  const showcaseSlots = Math.max(0, limit - profiles.length);
  let showcaseHasMore = false;
  let nextShowcaseOffset = showcaseOffset;
  if (showcaseSlots > 0) {
    const queryLimit = showcaseSlots < 50 ? showcaseSlots + 1 : 50;
    const { data: scData, error: scError } = await client.rpc('discover_nearby_showcase', {
      p_lat: filters?.latitude ?? null,
      p_lng: filters?.longitude ?? null,
      p_radius_m: radiusM,
      p_region: filters?.region ?? null,
      p_role: filters?.role ?? null,
      p_limit: queryLimit,
      p_offset: showcaseOffset,
    });

    if (!scError) {
      const allShowcase = (scData as unknown as NearbyShowcaseRow[]) || [];
      showcaseHasMore = showcaseSlots < 50 ? allShowcase.length > showcaseSlots : allShowcase.length >= 50;
      const pageShowcase = allShowcase.slice(0, showcaseSlots);
      nextShowcaseOffset = showcaseOffset + pageShowcase.length;

      for (const sc of pageShowcase) {
        const distKm = sc.distance_m != null ? Math.round(sc.distance_m / 100) / 10 : null;
        profiles.push({
          id: sc.id,
          username: sc.username,
          avatar_url: sc.avatar_url,
          bio: sc.bio,
          role: sc.role,
          kinks: sc.kinks,
          location_region: sc.location_region,
          pronouns: null,
          is_premium: false,
          is_banned: false,
          invited_by: null,
          allow_anonymous_asks: false,
          muted_tags: null,
          push_token: null,
          created_at: sc.created_at,
          location_visibility: null,
          location_updated_at: null,
          compatibility: null,
          distance_km: distKm,
          is_showcase: true,
          source_username: sc.source_username,
          source: sc.source,
        });
      }
    }
  }

  // 5. Sort: real users first, then by distance ascending, then compatibility descending
  // (RPC already returns distance-sorted, but we merge with showcase here)
  profiles.sort((a, b) => {
    const aShowcase = a.is_showcase ? 1 : 0;
    const bShowcase = b.is_showcase ? 1 : 0;
    if (aShowcase !== bShowcase) return aShowcase - bShowcase;
    const aDist = a.distance_km ?? Infinity;
    const bDist = b.distance_km ?? Infinity;
    if (aDist !== bDist) return aDist - bDist;
    // Preserve database proximity order within each displayed distance band.
    if (a.distance_km !== null) return 0;
    const aScore = a.compatibility?.percentage ?? -1;
    const bScore = b.compatibility?.percentage ?? -1;
    return bScore - aScore;
  });

  const hasMore = realHasMore || showcaseHasMore;

  return { profiles: profiles.slice(0, limit), hasMore, nextOffset, nextShowcaseOffset };
}

/** Get distinct location_region values from all non-banned profiles + unclaimed showcase profiles. */
export async function getDistinctRegions(client: Client): Promise<string[]> {
  const [realRes, scRes] = await Promise.all([
    client.from('profiles').select('location_region').eq('is_banned', false).neq('location_visibility', 'hidden').not('location_region', 'is', null).order('location_region'),
    client.from('showcase_profiles').select('location_region').is('claimed_by', null).not('location_region', 'is', null),
  ]);
  if (realRes.error) throw new BusinessError('database', 'Could not load regions.');
  const all = [...(realRes.data || []), ...(scRes.data || [])];
  return [...new Set(all.map(p => p.location_region).filter((r): r is string => !!r))].sort();
}

/** Count non-banned users in a given location_region. */
export async function getRegionUserCount(client: Client, region: string): Promise<number> {
  const { count, error } = await client.from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('is_banned', false)
    .neq('location_visibility', 'hidden')
    .ilike('location_region', region);
  if (error) throw new BusinessError('database', 'Could not count region users.');
  return count ?? 0;
}

/** Get distinct role values from all non-banned profiles + unclaimed showcase profiles. */
export async function getDistinctRoles(client: Client): Promise<string[]> {
  const [realRes, scRes] = await Promise.all([
    client.from('profiles').select('role').eq('is_banned', false).neq('location_visibility', 'hidden').not('role', 'is', null).order('role'),
    client.from('showcase_profiles').select('role').is('claimed_by', null).not('role', 'is', null),
  ]);
  if (realRes.error) throw new BusinessError('database', 'Could not load roles.');
  const all = [...(realRes.data || []), ...(scRes.data || [])];
  return [...new Set(all.map(p => p.role).filter((r): r is string => !!r))].sort();
}

/** Claim a showcase profile by source + source_username. Returns true if claimed. */
export async function claimShowcaseProfile(client: Client, source: string, sourceUsername: string): Promise<boolean> {
  const { data, error } = await client.rpc('claim_showcase_profile', {
    p_source: source,
    p_source_username: sourceUsername,
  });
  if (error) throw new BusinessError('database', 'Could not claim the forum profile.');
  return !!data;
}

/** Get a showcase profile by source username (for the claim UI). */
export async function getShowcaseBySourceUsername(client: Client, source: string, sourceUsername: string): Promise<ShowcaseProfile | null> {
  const { data, error } = await client.from('showcase_profiles')
    .select('*')
    .eq('source', source)
    .eq('source_username', sourceUsername)
    .is('claimed_by', null)
    .maybeSingle();
  if (error) throw new BusinessError('database', 'Could not look up forum profile.');
  return data;
}
