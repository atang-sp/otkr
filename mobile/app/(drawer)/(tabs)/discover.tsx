import { useLanguage } from '../../../components/Language';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, ScrollView, FlatList, Modal, Pressable, Linking, Platform, Alert, Switch } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { supabase } from '../../../utils/supabase';
import {
  discoverProfiles,
  getDiscoverFilterOptions,
  getRegionUserCount,
  getProfile,
  getLocationVisibility,
  setLocationVisibility,
  toggleFollow as apiToggleFollow,
  updateLocation,
  skipDiscoverTarget,
  unskipDiscoverTarget,
  clearDiscoverSkips,
  touchLastActive,
  allocateShowcaseInvite,
  getOrCreateConversation,
  getUserBottlesWithTemplates,
  formatDistanceLabel,
} from '@otkr/api';
import type { DiscoverProfile, LocationVisibility } from '@otkr/api';
import DiscoverCard from '../../../components/DiscoverCard';
import { localizeRole } from '../../../utils/profile-labels';
import { useLocation, type Coords, type LocationStatus } from '../../../hooks/useLocation';
import * as LucideIcons from 'lucide-react-native';

const FORUM_BASE_URL = 'https://atang-sp.run.place';

const RADIUS_OPTIONS = [10, 25, 50, 100, 300, null] as const;
const COMPAT_OPTIONS = [50, 75, 90, null] as const;

interface ViewerLocationState {
  userId: string;
  visibility: LocationVisibility;
  status: LocationStatus;
  coords: Coords | null;
}

interface ActiveDiscoverFilters {
  region: string | null;
  role: string | null;
  kink: string | null;
  minCompat: number | null;
  radius: number | null;
  includeCityOnly: boolean;
}

function buildScopeKey(loc: ViewerLocationState, filters: ActiveDiscoverFilters): string {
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

export default function DiscoverScreen() {
  const { t, errorText } = useLanguage();
  const router = useRouter();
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

  const [locationInfo, setLocationInfo] = useState<ViewerLocationState | null>(null);

  // Filters & view mode
  const [viewMode, setViewMode] = useState<'cards' | 'grid'>('cards');
  const [regions, setRegions] = useState<string[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [kinkOptions, setKinkOptions] = useState<string[]>([]);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const [selectedKink, setSelectedKink] = useState<string | null>(null);
  const [selectedMinCompat, setSelectedMinCompat] = useState<number | null>(null);
  const [selectedRadius, setSelectedRadius] = useState<number | null>(null);
  const [selectedIncludeCityOnly, setSelectedIncludeCityOnly] = useState(false);
  const [draftRegion, setDraftRegion] = useState<string | null>(null);
  const [draftRole, setDraftRole] = useState<string | null>(null);
  const [draftKink, setDraftKink] = useState<string | null>(null);
  const [draftMinCompat, setDraftMinCompat] = useState<number | null>(null);
  const [draftRadius, setDraftRadius] = useState<number | null>(null);
  const [draftIncludeCityOnly, setDraftIncludeCityOnly] = useState(false);
  const [filterVisible, setFilterVisible] = useState(false);
  const [privacyModalVisible, setPrivacyModalVisible] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [hasViewerBottles, setHasViewerBottles] = useState(true);
  const [resettingSkips, setResettingSkips] = useState(false);
  const [skipHistory, setSkipHistory] = useState<DiscoverProfile[]>([]);
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const [viewerRegion, setViewerRegion] = useState<string | null>(null);
  const [regionCount, setRegionCount] = useState<number | null>(null);
  const filtersRef = useRef<ActiveDiscoverFilters>({
    region: selectedRegion,
    role: selectedRole,
    kink: selectedKink,
    minCompat: selectedMinCompat,
    radius: selectedRadius,
    includeCityOnly: selectedIncludeCityOnly,
  });

  // Showcase invite modal
  const [inviteTarget, setInviteTarget] = useState<DiscoverProfile | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [inviteStatus, setInviteStatus] = useState<string | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);

  const loadProfiles = useCallback(async (
    loc: ViewerLocationState,
    reset = false,
    filterOverride?: ActiveDiscoverFilters,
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
      const filters = {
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

      const result = await discoverProfiles(supabase, loc.userId, filters, {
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
    try {
      const options = await getDiscoverFilterOptions(supabase);
      setRegions(options.regions);
      setRoles(options.roles);
      setKinkOptions(options.kinks);
    } catch { /* filters are optional */ }
  }, []);

  const loadViewerRegion = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const profile = await getProfile(supabase, user.id);
      const region = profile.location_region;
      setViewerRegion(region);
      if (region) {
        const count = await getRegionUserCount(supabase, region);
        setRegionCount(count);
      } else {
        setRegionCount(null);
      }
      const bottles = await getUserBottlesWithTemplates(supabase, user.id);
      setHasViewerBottles(bottles.length > 0);
    } catch { /* non-critical */ }
  }, []);

  const syncLocationAndMaybeLoad = useCallback(async (forceReload = false) => {
    const locReq = ++locationRequestId.current;
    if (forceReload || profilesRef.current.length === 0) {
      setLoading(true);
      setError(null);
    }
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('Please sign in again.');
      if (locReq !== locationRequestId.current) return;
      setUserId(user.id);
      void touchLastActive(supabase).catch(() => { /* non-critical */ });

      const visibility = await getLocationVisibility(supabase, user.id).catch((): LocationVisibility => 'precise');
      if (locReq !== locationRequestId.current) return;

      let status: LocationStatus = 'idle';
      let coords: Coords | null = null;
      if (visibility === 'precise') {
        const res = await requestLocation();
        if (locReq !== locationRequestId.current) return;
        status = res.status;
        coords = res.coords;
        if (coords) {
          void updateLocation(supabase, user.id, coords).catch(() => { /* non-critical */ });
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
    const nextFilters: ActiveDiscoverFilters = {
      region: selectedRegion,
      role: selectedRole,
      kink: selectedKink,
      minCompat: selectedMinCompat,
      radius: selectedRadius,
      includeCityOnly: selectedIncludeCityOnly,
    };
    filtersRef.current = nextFilters;
    if (!locationInfo) return;
    const nextScope = buildScopeKey(locationInfo, nextFilters);
    if (loadedScope.current !== nextScope) {
      void loadProfiles(locationInfo, true, nextFilters);
    }
  }, [locationInfo, selectedRegion, selectedRole, selectedKink, selectedMinCompat, selectedRadius, selectedIncludeCityOnly, loadProfiles]);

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

  const handleResetSkips = async () => {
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
  };

  const handleMessage = async (profileId: string) => {
    try {
      const conversation = await getOrCreateConversation(supabase, profileId);
      router.push(`/messages/${conversation.id}`);
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
    }
  };

  const handleChangePrivacy = async (nextVisibility: LocationVisibility) => {
    if (!userId || savingPrivacy) return;
    setSavingPrivacy(true);
    try {
      await setLocationVisibility(supabase, userId, nextVisibility);
      setPrivacyModalVisible(false);
      await syncLocationAndMaybeLoad(true);
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleFollow = async (profileId: string) => {
    if (!userId) return;
    const target = profilesRef.current.find(p => p.id === profileId);
    if (!target || target.is_showcase) return;
    try {
      const res = await apiToggleFollow(supabase, profileId);
      setFollowedIds(prev => {
        const next = new Set(prev);
        if (res.following) next.add(profileId);
        else next.delete(profileId);
        return next;
      });
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
    }
  };

  const handleInviteShowcase = async (profileId: string) => {
    if (!userId) return;
    const target = profilesRef.current.find(p => p.id === profileId);
    if (!target) return;

    setInviteTarget(target);
    setInviteCode(null);
    setInviteStatus(null);
    setInviteError(null);
    setInviteCopied(false);
    setInviteLoading(true);
    try {
      const allocation = await allocateShowcaseInvite(supabase, target.id);
      setInviteCode(allocation.code);
      setInviteStatus(allocation.status);
    } catch (err) {
      setInviteError(errorText(err));
    } finally {
      setInviteLoading(false);
    }
  };

  const copyInviteCode = async () => {
    if (!inviteCode) return;
    try {
      await Clipboard.setStringAsync(inviteCode);
      setInviteCopied(true);
    } catch {
      Alert.alert(t('Error'), t('Failed to copy'));
    }
  };

  const hasCoords = locationInfo?.userId === userId && !!locationInfo?.coords;
  const isPreciseMode = locationInfo?.userId === userId && locationInfo?.visibility === 'precise';
  const showLocationDenied = isPreciseMode && locationInfo?.status === 'denied';
  const showLocationUnavailable = isPreciseMode && locationInfo?.status === 'unavailable';
  const showLocationPrompt = showLocationDenied || showLocationUnavailable;
  const hasRadiusFilter = hasCoords && selectedRadius !== null;
  const hasActiveFilters = !!(selectedRegion || selectedRole || selectedKink || (selectedMinCompat && selectedMinCompat > 0) || hasRadiusFilter);
  const currentProfile = profiles[currentIndex];
  const nextProfile = profiles[currentIndex + 1];
  const exhausted = !loading && (viewMode === 'cards' ? currentIndex >= profiles.length : profiles.length === 0);

  return (
    <View className="flex-1 bg-background">
      {/* Compact status & filter toolbar (AppHeader renders tab title above) */}
      <View className="flex-row items-center justify-between px-4 py-2.5">
        <View className="flex-row items-center gap-2">
          {hasCoords && (
            <TouchableOpacity
              onPress={() => setPrivacyModalVisible(true)}
              accessibilityRole="button"
              className="flex-row items-center bg-green-500/20 rounded-full px-2.5 py-1"
            >
              <LucideIcons.Navigation size={11} color="#22c55e" />
              <Text className="text-green-500 text-xs font-medium ml-1">GPS</Text>
            </TouchableOpacity>
          )}
          {showLocationPrompt && (
            <TouchableOpacity
              onPress={() => void syncLocationAndMaybeLoad(true)}
              className="flex-row items-center bg-yellow-500/20 rounded-full px-2.5 py-1"
            >
              <LucideIcons.MapPinOff size={11} color="#eab308" />
              <Text className="text-yellow-500 text-xs font-medium ml-1">{t("定位关闭")}</Text>
            </TouchableOpacity>
          )}
          {locationInfo?.visibility === 'city_only' && (
            <TouchableOpacity
              onPress={() => setPrivacyModalVisible(true)}
              accessibilityRole="button"
              className="flex-row items-center bg-card border border-border rounded-full px-2.5 py-1"
            >
              <LucideIcons.MapPin size={11} color="#a1a1aa" />
              <Text className="text-muted-foreground text-xs ml-1">{t("Settings.locationCityOnly")}</Text>
            </TouchableOpacity>
          )}
          {locationInfo?.visibility === 'hidden' && (
            <TouchableOpacity
              onPress={() => setPrivacyModalVisible(true)}
              accessibilityRole="button"
              className="flex-row items-center bg-card border border-border rounded-full px-2.5 py-1"
            >
              <LucideIcons.EyeOff size={11} color="#a1a1aa" />
              <Text className="text-muted-foreground text-xs ml-1">{t("Settings.locationHidden")}</Text>
            </TouchableOpacity>
          )}
        </View>
        <View className="flex-row items-center gap-2">
          {viewMode === 'cards' && skipHistory.length > 0 && (
            <TouchableOpacity
              onPress={handleUndoSkip}
              accessibilityRole="button"
              accessibilityLabel={t("Discover.undoSkip")}
              className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/30"
            >
              <LucideIcons.RotateCcw size={13} color="#fbbf24" />
              <Text className="text-amber-300 text-xs font-medium">{t("Discover.undoSkip")}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => setViewMode(prev => prev === 'cards' ? 'grid' : 'cards')}
            accessibilityRole="button"
            accessibilityLabel={viewMode === 'cards' ? t("Discover.gridView") : t("Discover.cardView")}
            className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full bg-card border border-border"
          >
            {viewMode === 'cards'
              ? <LucideIcons.LayoutGrid size={14} color="#a1a1aa" />
              : <LucideIcons.Layers size={14} color="#a1a1aa" />}
            <Text className="text-muted-foreground text-xs font-medium">
              {viewMode === 'cards' ? t("Discover.gridView") : t("Discover.cardView")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              setDraftRegion(selectedRegion);
              setDraftRole(selectedRole);
              setDraftKink(selectedKink);
              setDraftMinCompat(selectedMinCompat);
              setDraftRadius(selectedRadius);
              setDraftIncludeCityOnly(selectedIncludeCityOnly);
              setFilterVisible(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={t("筛选")}
            className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full bg-card border border-border"
          >
            <LucideIcons.SlidersHorizontal size={16} color={hasActiveFilters ? '#f43f5e' : '#a1a1aa'} />
            <Text className={`text-xs font-medium ${hasActiveFilters ? 'text-rose-400' : 'text-muted-foreground'}`}>
              {t("筛选")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {!hasViewerBottles && (
        <TouchableOpacity
          onPress={() => router.push('/bottles')}
          accessibilityRole="button"
          className="mx-4 mb-2 px-3.5 py-2 bg-purple-500/15 border border-purple-500/30 rounded-xl flex-row items-center justify-between"
        >
          <Text className="text-purple-300 text-xs flex-1 mr-2">{t('Discover.fillBottleForMatch')}</Text>
          <LucideIcons.ChevronRight size={14} color="#c084fc" />
        </TouchableOpacity>
      )}

      {/* Location permission / availability banner */}
      {showLocationPrompt && (
        <View className="mx-4 mb-2 p-3.5 bg-yellow-500/10 border border-yellow-500/30 rounded-2xl">
          <View className="flex-row items-center mb-1.5">
            <LucideIcons.MapPinOff size={16} color="#eab308" />
            <Text className="text-yellow-500 font-bold text-sm ml-2">
              {showLocationDenied ? t("Settings.locationPermissionTitle") : t("Discover.locationUnavailableTitle")}
            </Text>
          </View>
          <Text className="text-muted-foreground text-xs mb-3">
            {showLocationDenied ? t("Settings.locationPermissionBody") : t("Discover.locationUnavailableBody")}
          </Text>
          <View className="flex-row gap-2">
            {showLocationDenied && Platform.OS !== 'web' && (
              <TouchableOpacity
                onPress={() => {
                  if (Platform.OS === 'ios') void Linking.openURL('app-settings:');
                  else if (Platform.OS === 'android') void Linking.openSettings();
                }}
                className="flex-1 bg-yellow-500/20 rounded-full py-2 items-center"
              >
                <Text className="text-yellow-500 text-xs font-bold">{t("Settings.locationPermissionOpenSettings")}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => void syncLocationAndMaybeLoad(true)}
              className="flex-1 bg-card border border-border rounded-full py-2 items-center"
            >
              <Text className="text-foreground text-xs">{t("Settings.locationPermissionRetry")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Active filter chips */}
      {hasActiveFilters && (
        <View className="flex-row flex-wrap gap-2 px-4 pb-2">
          {hasRadiusFilter && (
            <TouchableOpacity onPress={() => { setSelectedRadius(null); }} className="flex-row items-center bg-rose-500/20 rounded-full px-3 py-1.5">
              <LucideIcons.Navigation size={12} color="#f43f5e" />
              <Text className="text-rose-400 text-sm ml-1">{t('Discover.radiusKm', { count: selectedRadius! })}</Text>
              <LucideIcons.X size={12} color="#f43f5e" style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          )}
          {selectedRegion && (
            <TouchableOpacity onPress={() => { setSelectedRegion(null); }} className="flex-row items-center bg-rose-500/20 rounded-full px-3 py-1.5">
              <LucideIcons.MapPin size={12} color="#f43f5e" />
              <Text className="text-rose-400 text-sm ml-1">{selectedRegion}</Text>
              <LucideIcons.X size={12} color="#f43f5e" style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          )}
          {selectedRole && (
            <TouchableOpacity onPress={() => { setSelectedRole(null); }} className="flex-row items-center bg-rose-500/20 rounded-full px-3 py-1.5">
              <Text className="text-rose-400 text-sm">{localizeRole(t, selectedRole)}</Text>
              <LucideIcons.X size={12} color="#f43f5e" style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          )}
          {selectedKink && (
            <TouchableOpacity onPress={() => { setSelectedKink(null); }} className="flex-row items-center bg-rose-500/20 rounded-full px-3 py-1.5">
              <Text className="text-rose-400 text-sm">#{selectedKink}</Text>
              <LucideIcons.X size={12} color="#f43f5e" style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          )}
          {selectedMinCompat !== null && selectedMinCompat > 0 && (
            <TouchableOpacity onPress={() => { setSelectedMinCompat(null); }} className="flex-row items-center bg-purple-500/20 rounded-full px-3 py-1.5">
              <Text className="text-purple-300 text-sm">{t('Discover.minCompatChip', { count: selectedMinCompat })}</Text>
              <LucideIcons.X size={12} color="#c084fc" style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Card / Grid area */}
      <View className="flex-1 justify-center items-center px-4">
        {loading && profiles.length === 0 ? (
          <ActivityIndicator size="large" color="#9370DB" />
        ) : error ? (
          <View className="items-center">
            <Text className="text-muted-foreground mb-4">{error}</Text>
            <TouchableOpacity onPress={() => void syncLocationAndMaybeLoad(true)} className="p-3">
              <Text className="text-purple-400">{t("重新加载")}</Text>
            </TouchableOpacity>
          </View>
        ) : exhausted ? (
          <View className="items-center px-8">
            <LucideIcons.Users size={48} color="#3f3f46" />
            <Text className="text-foreground text-lg font-bold mt-4 text-center">
              {t("暂时没有更多人了")}
            </Text>
            {viewerRegion && regionCount !== null && (
              <Text className="text-muted-foreground text-sm mt-2 text-center">
                {t("Discover.regionCount", { region: viewerRegion, count: regionCount })}
              </Text>
            )}
            <Text className="text-muted-foreground text-sm mt-2 text-center">
              {t("邀请你附近的朋友加入，成为这里的第一批人")}
            </Text>
            <TouchableOpacity onPress={() => router.push('/settings/invites')} className="mt-6 bg-rose-500 rounded-full px-6 py-3">
              <Text className="text-white font-bold">{t("邀请朋友")}</Text>
            </TouchableOpacity>
            {skipHistory.length > 0 && (
              <TouchableOpacity
                onPress={handleUndoSkip}
                className="mt-3 bg-amber-500/20 border border-amber-500/30 rounded-full px-6 py-2.5"
              >
                <Text className="text-amber-300 text-sm font-medium">{t("Discover.undoSkip")}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => void handleResetSkips()}
              disabled={resettingSkips}
              className="mt-3 bg-card border border-border rounded-full px-6 py-2.5"
            >
              <Text className="text-foreground text-sm">
                {resettingSkips ? t("处理中…") : t("Discover.resetSkips")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => void syncLocationAndMaybeLoad(true)} className="mt-2 px-6 py-2.5">
              <Text className="text-muted-foreground">{t("重新发现")}</Text>
            </TouchableOpacity>
          </View>
        ) : viewMode === 'grid' ? (
          <FlatList
            data={profiles}
            key="grid"
            numColumns={2}
            className="w-full flex-1"
            contentContainerStyle={{ paddingBottom: 96, gap: 10 }}
            columnWrapperStyle={{ gap: 10 }}
            keyExtractor={item => `${item.is_showcase ? 'sc' : 'u'}-${item.id}`}
            onEndReached={() => {
              if (hasMore && !loading && locationInfo) void loadProfiles(locationInfo, false);
            }}
            onEndReachedThreshold={0.4}
            renderItem={({ item }) => {
              const distText = formatDistanceLabel(item.distance_km);
              const displayDist = distText === 'sameCity' ? t('Discover.sameCity') : distText;
              const isFollowed = followedIds.has(item.id);
              return (
                <TouchableOpacity
                  onPress={() => {
                    if (item.is_showcase) {
                      if (item.source_username) {
                        void Linking.openURL(`${FORUM_BASE_URL}/u/${item.source_username}/summary`);
                      }
                    } else {
                      router.push(`/profile/${item.username}`);
                    }
                  }}
                  className="flex-1 bg-card border border-border rounded-2xl p-3"
                >
                  <View className="items-center mb-2">
                    <Image
                      source={item.avatar_url ? { uri: item.avatar_url } : require('../../../assets/icon.png')}
                      style={{ width: 64, height: 64, borderRadius: 32 }}
                      contentFit="cover"
                    />
                  </View>
                  <Text className="text-foreground font-bold text-sm text-center" numberOfLines={1}>
                    @{item.username}
                  </Text>
                  <View className="flex-row flex-wrap justify-center gap-1 mt-1">
                    {!!item.role && (
                      <Text className="text-purple-300 text-[11px]" numberOfLines={1}>{localizeRole(t, item.role)}</Text>
                    )}
                    {item.activity_band === 'today' && (
                      <Text className="text-emerald-400 text-[10px]">· {t('Discover.activeToday')}</Text>
                    )}
                  </View>
                  <Text className="text-muted-foreground text-[11px] text-center mt-0.5" numberOfLines={1}>
                    {[displayDist, item.location_region].filter(Boolean).join(' · ') || (item.is_showcase ? t('Discover.fromForum') : '')}
                  </Text>
                  {item.compatibility?.percentage != null && (
                    <View className="mt-1.5 self-center bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 rounded-full">
                      <Text className="text-rose-300 text-[11px] font-bold">{item.compatibility.percentage}%</Text>
                    </View>
                  )}
                  <TouchableOpacity
                    onPress={(e) => {
                      e.stopPropagation();
                      if (item.is_showcase) void handleInviteShowcase(item.id);
                      else void handleFollow(item.id);
                    }}
                    className={`mt-2.5 py-1.5 rounded-full items-center ${item.is_showcase ? 'bg-amber-500/20' : isFollowed ? 'bg-muted' : 'bg-rose-500/20'}`}
                  >
                    <Text className={`text-xs font-semibold ${item.is_showcase ? 'text-amber-300' : isFollowed ? 'text-muted-foreground' : 'text-rose-300'}`}>
                      {item.is_showcase ? t('邀请加入') : isFollowed ? t('Profile.following') : t('关注')}
                    </Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            }}
            ListFooterComponent={loading ? <ActivityIndicator color="#9370DB" className="my-4" /> : null}
          />
        ) : currentProfile ? (
          <View className="w-full flex-1 justify-center items-center">
            {nextProfile && (
              <DiscoverCard
                key={`back-${nextProfile.id}`}
                profile={nextProfile}
                isBackCard
                onDismiss={() => {}}
                onFollow={() => {}}
                forumBaseUrl={FORUM_BASE_URL}
              />
            )}
            <DiscoverCard
              key={currentProfile.id}
              profile={currentProfile}
              onDismiss={handleDismiss}
              onSkip={handleSkip}
              onFollow={handleFollow}
              onMessage={(id) => void handleMessage(id)}
              onInvite={handleInviteShowcase}
              forumBaseUrl={FORUM_BASE_URL}
            />
          </View>
        ) : null}
      </View>

      {/* Filter modal */}
      <Modal visible={filterVisible} transparent animationType="slide" onRequestClose={() => setFilterVisible(false)}>
        <Pressable onPress={() => setFilterVisible(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
          <Pressable onPress={e => e.stopPropagation()} className="bg-background rounded-t-3xl p-6" style={{ maxHeight: '85%' }}>
            <View className="flex-row justify-between items-center mb-4">
              <Text className="text-xl font-bold text-foreground">{t("筛选")}</Text>
              <TouchableOpacity onPress={() => setFilterVisible(false)}>
                <LucideIcons.X size={20} color="#a1a1aa" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Radius filter — only shown when GPS is available */}
              {hasCoords && (
                <View className="mb-6">
                  <Text className="text-foreground font-bold mb-3">{t("距离")}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View className="flex-row gap-2">
                      {RADIUS_OPTIONS.map(opt => {
                        const active = draftRadius === opt;
                        return (
                          <TouchableOpacity
                            key={String(opt)}
                            onPress={() => setDraftRadius(active ? null : opt)}
                            className={`px-4 py-2 rounded-full ${active ? 'bg-rose-500' : 'bg-card border border-border'}`}
                          >
                            <Text className={active ? 'text-white font-bold' : 'text-foreground'}>
                              {opt === null ? t("不限") : t('Discover.radiusKm', { count: opt })}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </ScrollView>
                  {draftRadius !== null && !draftRegion && (
                    <View className="flex-row items-center justify-between mt-4 bg-card border border-border rounded-xl px-3.5 py-2.5">
                      <Text className="text-foreground text-sm flex-1 mr-2">{t("Discover.includeCityOnly")}</Text>
                      <Switch value={draftIncludeCityOnly} onValueChange={setDraftIncludeCityOnly} />
                    </View>
                  )}
                </View>
              )}

              <FilterSection
                title={t("地区")}
                options={regions}
                selected={draftRegion}
                onSelect={setDraftRegion}
              />

              <FilterSection
                title={t("角色")}
                options={roles}
                selected={draftRole}
                onSelect={setDraftRole}
                formatOption={(option) => localizeRole(t, option)}
              />

              {kinkOptions.length > 0 && (
                <FilterSection
                  title={t("Discover.kinkFilter")}
                  options={kinkOptions}
                  selected={draftKink}
                  onSelect={setDraftKink}
                />
              )}

              <View className="mb-6">
                <Text className="text-foreground font-bold mb-3">{t("Discover.minCompatTitle")}</Text>
                <View className="flex-row flex-wrap gap-2">
                  {COMPAT_OPTIONS.map(opt => {
                    const active = draftMinCompat === opt;
                    return (
                      <TouchableOpacity
                        key={String(opt)}
                        onPress={() => setDraftMinCompat(active ? null : opt)}
                        className={`px-4 py-2 rounded-full ${active ? 'bg-purple-600' : 'bg-card border border-border'}`}
                      >
                        <Text className={active ? 'text-white font-bold' : 'text-foreground'}>
                          {opt === null ? t("不限") : `≥ ${opt}%`}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </ScrollView>

            <View className="flex-row gap-3 mt-4">
              <TouchableOpacity
                onPress={() => {
                  setDraftRegion(null);
                  setDraftRole(null);
                  setDraftKink(null);
                  setDraftMinCompat(null);
                  setDraftRadius(null);
                  setDraftIncludeCityOnly(false);
                  setSelectedRegion(null);
                  setSelectedRole(null);
                  setSelectedKink(null);
                  setSelectedMinCompat(null);
                  setSelectedRadius(null);
                  setSelectedIncludeCityOnly(false);
                  setFilterVisible(false);
                }}
                accessibilityRole="button"
                className="flex-1 bg-card border border-border rounded-full py-3 items-center"
              >
                <Text className="text-muted-foreground font-medium">{t("清除所有筛选")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setSelectedRegion(draftRegion);
                  setSelectedRole(draftRole);
                  setSelectedKink(draftKink);
                  setSelectedMinCompat(draftMinCompat);
                  setSelectedRadius(draftRadius);
                  setSelectedIncludeCityOnly(draftIncludeCityOnly);
                  setFilterVisible(false);
                }}
                accessibilityRole="button"
                className="flex-1 bg-rose-500 rounded-full py-3 items-center"
              >
                <Text className="text-white font-bold">{t("Discover.applyFilters")}</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Showcase invite modal */}
      <Modal visible={!!inviteTarget} transparent animationType="fade" onRequestClose={() => setInviteTarget(null)}>
        <Pressable onPress={() => setInviteTarget(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 }}>
          <Pressable onPress={e => e.stopPropagation()} className="bg-card border border-border rounded-3xl p-6">
            <View className="flex-row justify-between items-center mb-3">
              <Text className="text-lg font-bold text-foreground flex-1 pr-2">
                {t('Discover.inviteModalTitle', { username: inviteTarget?.username ?? '' })}
              </Text>
              <TouchableOpacity onPress={() => setInviteTarget(null)}>
                <LucideIcons.X size={20} color="#a1a1aa" />
              </TouchableOpacity>
            </View>

            <Text className="text-muted-foreground text-sm mb-4">
              {t('Discover.inviteModalDesc')}
            </Text>

            {inviteLoading ? (
              <View className="py-6 items-center">
                <ActivityIndicator color="#f43f5e" />
              </View>
            ) : inviteError ? (
              <Text className="text-red-400 text-sm mb-4">{inviteError}</Text>
            ) : inviteCode ? (
              <View className="bg-background border border-border rounded-2xl p-4 mb-4 items-center">
                <Text className="text-muted-foreground text-xs mb-1">{t('Discover.inviteCodeLabel')}</Text>
                <Text className="font-mono text-2xl font-bold text-foreground tracking-wider">{inviteCode}</Text>
                <TouchableOpacity
                  onPress={() => void copyInviteCode()}
                  className="mt-3 bg-rose-500 rounded-full px-5 py-2 flex-row items-center"
                >
                  <LucideIcons.Copy size={14} color="#ffffff" />
                  <Text className="text-white font-bold text-sm ml-1.5">
                    {inviteCopied ? t('Discover.inviteCodeCopied') : t('Discover.copyInviteCode')}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text className="text-muted-foreground text-sm mb-4">
                {inviteStatus === 'all_allocated' ? t('Discover.allInvitesAllocated') : t('Discover.noUnusedInvites')}
              </Text>
            )}

            <View className="flex-row gap-2">
              {!!inviteTarget?.source_username && (
                <TouchableOpacity
                  onPress={() => {
                    const sourceUser = inviteTarget.source_username;
                    setInviteTarget(null);
                    if (sourceUser) void Linking.openURL(`${FORUM_BASE_URL}/u/${sourceUser}/summary`);
                  }}
                  className="flex-1 bg-amber-500/20 rounded-full py-3 items-center flex-row justify-center"
                >
                  <LucideIcons.ExternalLink size={15} color="#f59e0b" />
                  <Text className="text-amber-500 font-bold text-sm ml-1.5">{t('在论坛查看')}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={() => {
                  setInviteTarget(null);
                  router.push('/settings/invites');
                }}
                className="flex-1 bg-muted rounded-full py-3 items-center"
              >
                <Text className="text-foreground font-bold text-sm">{t('Discover.manageInvites')}</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Quick location privacy switcher modal */}
      <Modal visible={privacyModalVisible} transparent animationType="fade" onRequestClose={() => setPrivacyModalVisible(false)}>
        <Pressable onPress={() => setPrivacyModalVisible(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 }}>
          <Pressable onPress={e => e.stopPropagation()} className="bg-card border border-border rounded-3xl p-6">
            <View className="flex-row justify-between items-center mb-4">
              <Text className="text-lg font-bold text-foreground">{t('Discover.quickPrivacyTitle')}</Text>
              <TouchableOpacity onPress={() => setPrivacyModalVisible(false)}>
                <LucideIcons.X size={20} color="#a1a1aa" />
              </TouchableOpacity>
            </View>
            {([
              { value: 'precise' as LocationVisibility, label: t('Settings.locationPrecise'), desc: t('Settings.locationPreciseDesc'), icon: LucideIcons.Navigation },
              { value: 'city_only' as LocationVisibility, label: t('Settings.locationCityOnly'), desc: t('Settings.locationCityOnlyDesc'), icon: LucideIcons.MapPin },
              { value: 'hidden' as LocationVisibility, label: t('Settings.locationHidden'), desc: t('Settings.locationHiddenDesc'), icon: LucideIcons.EyeOff },
            ]).map(opt => {
              const active = locationInfo?.visibility === opt.value;
              const Icon = opt.icon;
              return (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => void handleChangePrivacy(opt.value)}
                  disabled={savingPrivacy}
                  className={`flex-row items-center p-3 rounded-xl mb-2 ${active ? 'bg-rose-500/20 border border-rose-500/40' : 'bg-background border border-border'}`}
                >
                  <Icon size={18} color={active ? '#f43f5e' : '#a1a1aa'} />
                  <View className="flex-1 ml-3">
                    <Text className={`text-sm font-bold ${active ? 'text-rose-400' : 'text-foreground'}`}>{opt.label}</Text>
                    <Text className="text-xs text-muted-foreground">{opt.desc}</Text>
                  </View>
                  {active && <LucideIcons.Check size={16} color="#f43f5e" />}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function FilterSection({ title, options, selected, onSelect, formatOption }: {
  title: string;
  options: string[];
  selected: string | null;
  onSelect: (value: string | null) => void;
  formatOption?: (value: string) => string;
}) {
  if (!options.length) return null;
  return (
    <View className="mb-6">
      <Text className="text-foreground font-bold mb-3">{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View className="flex-row gap-2">
          {options.map(option => (
            <TouchableOpacity
              key={option}
              onPress={() => onSelect(selected === option ? null : option)}
              className={`px-4 py-2 rounded-full ${selected === option ? 'bg-rose-500' : 'bg-card border border-border'}`}
            >
              <Text className={selected === option ? 'text-white font-bold' : 'text-foreground'}>
                {formatOption ? formatOption(option) : option}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
