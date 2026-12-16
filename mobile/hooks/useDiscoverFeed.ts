import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import {
  clearDiscoverSkips,
  discoverProfiles,
  getDiscoverFilterOptions,
  getLocationVisibility,
  getProfile,
  getRegionUserCount,
  getUserBottlesWithTemplates,
  setLocationVisibility,
  skipDiscoverTarget,
  toggleFollow as apiToggleFollow,
  touchLastActive,
  unskipDiscoverTarget,
  updateLocation,
} from '@otkr/api';
import type { DiscoverProfile, LocationVisibility } from '@otkr/api';
import { supabase } from '../utils/supabase';
import { invalidateQueries, isQueryStale, peekQuery, setQueryData } from '../utils/query-cache';
import { useLocation, type Coords, type LocationStatus } from './useLocation';

const FORUM_BASE_URL = 'https://atang-sp.run.place';

interface ViewerLocationState {
  userId: string;
  visibility: LocationVisibility;
  status: LocationStatus;
  coords: Coords | null;
}

export interface DiscoverFilters {
  region: string | null;
  role: string | null;
  kink: string | null;
  minCompat: number | null;
  radius: number | null;
  includeCityOnly: boolean;
}

export const EMPTY_DISCOVER_FILTERS: DiscoverFilters = {
  region: null,
  role: null,
  kink: null,
  minCompat: null,
  radius: null,
  includeCityOnly: false,
};

export function buildScopeKey(loc: ViewerLocationState, filters: DiscoverFilters): string {
  const activeRadius = loc.coords ? filters.radius : null;
  return [
    loc.userId,
    loc.visibility,
    loc.coords ? 'gps' : 'nogps',
    filters.region ?? '',
    filters.role ?? '',
    filters.kink ?? '',
    filters.minCompat ?? '',
    activeRadius ?? '',
    activeRadius !== null && filters.includeCityOnly ? 'city' : 'strict',
  ].join('|');
}

export function useDiscoverFeed(t: (key: string, values?: Record<string, string | number>) => string, errorText: (error: unknown) => string) {
  const { refresh: requestLocation } = useLocation();

  const [profiles, setProfiles] = useState<DiscoverProfile[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const realOffset = useRef(0);
  const showcaseOffset = useRef(0);
  const requestId = useRef(0);
  const locationRequestId = useRef(0);
  const loadedScope = useRef<string | null>(null);
  const profilesRef = useRef<DiscoverProfile[]>([]);
  const filtersLoaded = useRef(false);
  const locationCache = useRef<{ userId: string; status: LocationStatus; coords: Coords | null; at: number } | null>(null);
  const lastActivePing = useRef(0);
  const pendingFollows = useRef(new Set<string>());

  const [locationInfo, setLocationInfo] = useState<ViewerLocationState | null>(null);

  const [regions, setRegions] = useState<string[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [kinkOptions, setKinkOptions] = useState<string[]>([]);
  const [filters, setFilters] = useState<DiscoverFilters>(EMPTY_DISCOVER_FILTERS);
  const [hasViewerBottles, setHasViewerBottles] = useState(true);
  const [resettingSkips, setResettingSkips] = useState(false);
  const [skipHistory, setSkipHistory] = useState<DiscoverProfile[]>([]);
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const [viewerRegion, setViewerRegion] = useState<string | null>(null);
  const [regionCount, setRegionCount] = useState<number | null>(null);
  const filtersRef = useRef<DiscoverFilters>(filters);

  const loadProfiles = useCallback(async (
    loc: ViewerLocationState,
    reset = false,
    filterOverride?: DiscoverFilters,
  ) => {
    const request = ++requestId.current;
    const activeFilters = filterOverride ?? filtersRef.current;
    const scope = buildScopeKey(loc, activeFilters);

    if (reset) {
      realOffset.current = 0;
      showcaseOffset.current = 0;
      loadedScope.current = scope;
      profilesRef.current = [];
      setCurrentIndex(0);
      setSkipHistory([]);
      setProfiles([]);
    }
    setLoading(true);
    setError(null);
    try {
      const apiFilters = {
        region: activeFilters.region || undefined,
        role: activeFilters.role || undefined,
        kink: activeFilters.kink || undefined,
        minCompatibility: activeFilters.minCompat ?? undefined,
        latitude: loc.coords?.latitude,
        longitude: loc.coords?.longitude,
        radiusKm: loc.coords ? activeFilters.radius : null,
        includeCityOnly: activeFilters.includeCityOnly,
      };

      const excludeRealIds = reset
        ? undefined
        : profilesRef.current.filter(p => !p.is_showcase).map(p => p.id);
      const excludeShowcaseIds = reset
        ? undefined
        : profilesRef.current.filter(p => p.is_showcase).map(p => p.id);

      const result = await discoverProfiles(supabase, loc.userId, apiFilters, {
        limit: 20,
        offset: reset ? 0 : (excludeRealIds?.length ? 0 : realOffset.current),
        showcaseOffset: reset ? 0 : (excludeShowcaseIds?.length ? 0 : showcaseOffset.current),
        excludeRealIds,
        excludeShowcaseIds,
      });
      if (request !== requestId.current) return;

      if (reset) {
        profilesRef.current = result.profiles;
        setProfiles(result.profiles);
        setCurrentIndex(0);
      } else {
        const merged = [
          ...profilesRef.current,
          ...result.profiles.filter(p => !profilesRef.current.some(e => e.id === p.id)),
        ];
        profilesRef.current = merged;
        setProfiles(merged);
      }
      setHasMore(result.hasMore);
      realOffset.current = result.nextOffset;
      showcaseOffset.current = result.nextShowcaseOffset;
    } catch (err) {
      if (request === requestId.current) {
        if (reset) loadedScope.current = null;
        setError(errorText(err));
      }
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [errorText]);

  const loadFilters = useCallback(async () => {
    if (filtersLoaded.current) return;
    try {
      const options = await getDiscoverFilterOptions(supabase);
      setRegions(options.regions);
      setRoles(options.roles);
      setKinkOptions(options.kinks);
      filtersLoaded.current = true;
    } catch { /* filters are optional */ }
  }, []);

  const loadViewerRegion = useCallback(async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) return;
      type ViewerInfo = { region: string | null; regionCount: number | null; hasBottles: boolean };
      const cacheKey = `discover-viewer:${user.id}`;
      const cached = peekQuery<ViewerInfo>(cacheKey);
      if (cached && !isQueryStale(cacheKey, 60_000)) {
        setViewerRegion(cached.region);
        setRegionCount(cached.regionCount);
        setHasViewerBottles(cached.hasBottles);
        return;
      }
      const [profile, bottles] = await Promise.all([
        getProfile(supabase, user.id),
        getUserBottlesWithTemplates(supabase, user.id),
      ]);
      const region = profile.location_region;
      const count = region ? await getRegionUserCount(supabase, region) : null;
      const info: ViewerInfo = { region, regionCount: count, hasBottles: bottles.length > 0 };
      setQueryData(cacheKey, info);
      setViewerRegion(info.region);
      setRegionCount(info.regionCount);
      setHasViewerBottles(info.hasBottles);
    } catch { /* non-critical */ }
  }, []);

  const syncLocationAndMaybeLoad = useCallback(async (forceReload = false) => {
    const locReq = ++locationRequestId.current;
    if (forceReload || profilesRef.current.length === 0) {
      setLoading(true);
      setError(null);
    }
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) throw new Error('Please sign in again.');
      if (locReq !== locationRequestId.current) return;
      setUserId(user.id);
      if (Date.now() - lastActivePing.current > 60_000) {
        lastActivePing.current = Date.now();
        void touchLastActive(supabase).catch(() => { /* non-critical */ });
      }

      const visibility = await getLocationVisibility(supabase, user.id).catch((): LocationVisibility => 'precise');
      if (locReq !== locationRequestId.current) return;

      let status: LocationStatus = 'idle';
      let coords: Coords | null = null;
      if (visibility === 'precise') {
        const cached = locationCache.current;
        if (!forceReload && cached && cached.userId === user.id && Date.now() - cached.at < 60_000) {
          status = cached.status;
          coords = cached.coords;
        } else {
          const res = await requestLocation();
          if (locReq !== locationRequestId.current) return;
          status = res.status;
          coords = res.coords;
          locationCache.current = { userId: user.id, status, coords, at: Date.now() };
          if (coords) {
            void updateLocation(supabase, user.id, coords).catch(() => { /* non-critical */ });
          }
        }
      }

      const nextLoc: ViewerLocationState = { userId: user.id, visibility, status, coords };
      setLocationInfo(nextLoc);

      const nextScope = buildScopeKey(nextLoc, filtersRef.current);
      if (forceReload || loadedScope.current !== nextScope || profilesRef.current.length === 0) {
        await loadProfiles(nextLoc, true);
      } else {
        setLoading(false);
      }
    } catch (err) {
      if (locReq === locationRequestId.current) {
        setError(errorText(err));
        setLoading(false);
      }
    }
  }, [requestLocation, loadProfiles, errorText]);

  useFocusEffect(useCallback(() => {
    void syncLocationAndMaybeLoad(false);
    void loadFilters();
    void loadViewerRegion();
    return () => {
      locationRequestId.current++;
      requestId.current++;
    };
  }, [syncLocationAndMaybeLoad, loadFilters, loadViewerRegion]));

  useEffect(() => {
    filtersRef.current = filters;
    if (!locationInfo) return;
    const nextScope = buildScopeKey(locationInfo, filters);
    if (loadedScope.current !== nextScope) {
      void loadProfiles(locationInfo, true, filters);
    }
  }, [locationInfo, filters, loadProfiles]);

  const handleDismiss = useCallback(() => {
    setCurrentIndex(prev => {
      const next = prev + 1;
      if (next >= profilesRef.current.length - 3 && hasMore && !loading && locationInfo) {
        void loadProfiles(locationInfo, false);
      }
      return next;
    });
  }, [hasMore, loading, locationInfo, loadProfiles]);

  const handleSkip = useCallback((profile: DiscoverProfile) => {
    setSkipHistory(prev => [...prev.slice(-19), profile]);
    void skipDiscoverTarget(
      supabase,
      profile.is_showcase ? 'showcase' : 'profile',
      profile.id,
    ).catch(() => { /* non-critical */ });
  }, []);

  const handleUndoSkip = useCallback(() => {
    const lastSkipped = skipHistory[skipHistory.length - 1];
    if (!lastSkipped) return;
    setSkipHistory(prev => prev.slice(0, -1));
    const idx = profilesRef.current.findIndex(p => p.id === lastSkipped.id);
    if (idx >= 0) {
      setCurrentIndex(idx);
    } else {
      setCurrentIndex(prev => Math.max(0, prev - 1));
    }
    void unskipDiscoverTarget(
      supabase,
      lastSkipped.is_showcase ? 'showcase' : 'profile',
      lastSkipped.id,
    ).catch(() => { /* non-critical */ });
  }, [skipHistory]);

  const handleResetSkips = useCallback(async () => {
    if (resettingSkips) return;
    setResettingSkips(true);
    try {
      await clearDiscoverSkips(supabase);
      await syncLocationAndMaybeLoad(true);
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
    } finally {
      setResettingSkips(false);
    }
  }, [errorText, resettingSkips, syncLocationAndMaybeLoad, t]);

  const handleChangePrivacy = useCallback(async (nextVisibility: LocationVisibility) => {
    if (!userId) return false;
    try {
      await setLocationVisibility(supabase, userId, nextVisibility);
      return true;
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
      return false;
    }
  }, [errorText, t, userId]);

  const handleFollow = useCallback(async (profileId: string) => {
    if (!userId || pendingFollows.current.has(profileId)) return;
    const target = profilesRef.current.find(p => p.id === profileId);
    if (!target || target.is_showcase) return;
    pendingFollows.current.add(profileId);
    const wasFollowed = followedIds.has(profileId);
    const applyFollow = (following: boolean) => {
      setFollowedIds(prev => {
        const next = new Set(prev);
        if (following) next.add(profileId);
        else next.delete(profileId);
        return next;
      });
    };
    applyFollow(!wasFollowed);
    try {
      const res = await apiToggleFollow(supabase, profileId);
      applyFollow(res.following);
      invalidateQueries('feed:');
    } catch (err) {
      applyFollow(wasFollowed);
      Alert.alert(t('Error'), errorText(err));
    } finally {
      pendingFollows.current.delete(profileId);
    }
  }, [errorText, followedIds, t, userId]);

  const applyFilters = useCallback((next: DiscoverFilters) => {
    setFilters(next);
  }, []);

  const clearFilters = useCallback(() => {
    setFilters(EMPTY_DISCOVER_FILTERS);
  }, []);

  const loadMore = useCallback(() => {
    if (locationInfo) void loadProfiles(locationInfo, false);
  }, [loadProfiles, locationInfo]);

  const reload = useCallback(() => {
    void syncLocationAndMaybeLoad(true);
  }, [syncLocationAndMaybeLoad]);

  return {
    profiles,
    currentIndex,
    currentProfile: profiles[currentIndex],
    nextProfile: profiles[currentIndex + 1],
    loading,
    error,
    userId,
    hasMore,
    locationInfo,
    regions,
    roles,
    kinkOptions,
    filters,
    hasViewerBottles,
    resettingSkips,
    skipHistory,
    followedIds,
    viewerRegion,
    regionCount,
    handleDismiss,
    handleSkip,
    handleUndoSkip,
    handleResetSkips,
    handleChangePrivacy,
    handleFollow,
    applyFilters,
    clearFilters,
    loadMore,
    reload,
    forumBaseUrl: FORUM_BASE_URL,
  };
}
