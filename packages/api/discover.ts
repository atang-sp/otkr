import type { Client } from './profile';
import type { Database, Profile } from '@otkr/types';
import { BusinessError } from './rules';
import { bottleAnswers, bottleCompatibility } from './preference-bottles';

type BottleTemplate = Database['public']['Tables']['bottle_templates']['Row'];
type UserBottle = Database['public']['Tables']['user_bottles']['Row'];

export interface DiscoverFilters {
  region?: string | null;
  role?: string | null;
}

export interface DiscoverProfile extends Profile {
  compatibility: { percentage: number | null; overlap: string[] } | null;
}

/**
 * Load candidate profiles for the Discover page.
 *
 * Excludes: self, already-followed, blocked (both directions), banned.
 * Supports optional region / role filters.
 * Returns profiles sorted by most recently active, with bottle compatibility
 * computed against the viewer's own bottles.
 */
export async function discoverProfiles(
  client: Client,
  viewerId: string,
  filters?: DiscoverFilters,
  options?: { limit?: number; offset?: number },
): Promise<{ profiles: DiscoverProfile[]; hasMore: boolean }> {
  const limit = Math.max(1, Math.min(50, Math.floor(options?.limit ?? 20)));
  const offset = Math.max(0, Math.floor(options?.offset ?? 0));

  // 1. IDs to exclude: self, followed, blocked (both directions)
  const [followingRes, blocksRes] = await Promise.all([
    client.from('follows').select('following_id').eq('follower_id', viewerId),
    client.from('blocks').select('blocker_id, blocked_id')
      .or(`blocker_id.eq.${viewerId},blocked_id.eq.${viewerId}`),
  ]);
  if (followingRes.error || blocksRes.error) {
    throw new BusinessError('database', 'Could not load discovery data.');
  }

  const excludeIds = new Set<string>([viewerId]);
  for (const f of followingRes.data || []) excludeIds.add(f.following_id);
  for (const b of blocksRes.data || []) {
    excludeIds.add(b.blocker_id);
    excludeIds.add(b.blocked_id);
  }

  // 2. Query profiles (exclude banned, apply filters)
  let query = client.from('profiles')
    .select('*')
    .eq('is_banned', false)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit); // fetch limit + 1 handled below

  if (filters?.region) {
    query = query.ilike('location_region', filters.region);
  }
  if (filters?.role) {
    query = query.eq('role', filters.role);
  }

  const { data: allProfiles, error: profileError } = await query;
  if (profileError) throw new BusinessError('database', 'Could not load profiles.');

  // Client-side filter out excluded IDs (can't easily do NOT IN with PostgREST
  // when the list is dynamic and potentially large)
  const candidates = (allProfiles || []).filter(p => !excludeIds.has(p.id));

  // 3. Compute bottle compatibility for each candidate
  const candidateIds = candidates.map(p => p.id);
  const viewerBottleMap = new Map<string, { answers: Record<string, number>; templateId: string }>();
  const candidateBottleMap = new Map<string, UserBottle[]>();

  if (candidateIds.length) {
    const [viewerBottlesRes, candidateBottlesRes] = await Promise.all([
      client.from('user_bottles').select('*, bottle_templates(*)').eq('user_id', viewerId),
      client.from('user_bottles').select('*, bottle_templates(*)').in('user_id', candidateIds),
    ]);

    // Index viewer bottles by template_id
    for (const vb of viewerBottlesRes.data || []) {
      const template = (vb as unknown as { bottle_templates: BottleTemplate | null }).bottle_templates;
      if (template) {
        viewerBottleMap.set(vb.template_id, {
          answers: bottleAnswers(vb.answers, template.schema),
          templateId: vb.template_id,
        });
      }
    }

    // Group candidate bottles by user_id
    for (const cb of candidateBottlesRes.data || []) {
      const list = candidateBottleMap.get(cb.user_id) || [];
      list.push(cb);
      candidateBottleMap.set(cb.user_id, list);
    }
  }

  // 4. Build result with compatibility
  const profiles: DiscoverProfile[] = candidates.map(profile => {
    const theirBottles = candidateBottleMap.get(profile.id) || [];
    let bestMatch: { percentage: number | null; overlap: string[] } | null = null;

    for (const cb of theirBottles) {
      const template = (cb as unknown as { bottle_templates: BottleTemplate | null }).bottle_templates;
      if (!template) continue;
      const viewerBottle = viewerBottleMap.get(cb.template_id);
      if (!viewerBottle) continue;

      const theirAnswers = bottleAnswers(cb.answers, template.schema);
      const match = bottleCompatibility(theirAnswers, viewerBottle.answers);
      if (match.percentage !== null && (bestMatch === null || bestMatch.percentage === null || match.percentage > bestMatch.percentage)) {
        bestMatch = match;
      }
    }

    return { ...profile, compatibility: bestMatch };
  });

  // Sort: profiles with compatibility first (desc), then the rest
  profiles.sort((a, b) => {
    const aScore = a.compatibility?.percentage ?? -1;
    const bScore = b.compatibility?.percentage ?? -1;
    return bScore - aScore;
  });

  const hasMore = (allProfiles || []).length > candidates.length ? true : candidates.length >= limit;

  return { profiles: profiles.slice(0, limit), hasMore };
}

/** Get distinct location_region values from all non-banned profiles. */
export async function getDistinctRegions(client: Client): Promise<string[]> {
  const { data, error } = await client.from('profiles')
    .select('location_region')
    .eq('is_banned', false)
    .not('location_region', 'is', null)
    .order('location_region');
  if (error) throw new BusinessError('database', 'Could not load regions.');
  const regions = [...new Set((data || []).map(p => p.location_region).filter((r): r is string => !!r))];
  return regions;
}

/** Get distinct role values from all non-banned profiles. */
export async function getDistinctRoles(client: Client): Promise<string[]> {
  const { data, error } = await client.from('profiles')
    .select('role')
    .eq('is_banned', false)
    .not('role', 'is', null)
    .order('role');
  if (error) throw new BusinessError('database', 'Could not load roles.');
  const roles = [...new Set((data || []).map(p => p.role).filter((r): r is string => !!r))];
  return roles;
}
