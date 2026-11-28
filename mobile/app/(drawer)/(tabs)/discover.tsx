import { useLanguage } from '../../../components/Language';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, ScrollView, Modal, Pressable, Linking, Platform, Alert } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { supabase } from '../../../utils/supabase';
import {
  discoverProfiles,
  getDistinctRegions,
  getDistinctRoles,
  getRegionUserCount,
  getProfile,
  getLocationVisibility,
  toggleFollow as apiToggleFollow,
  updateLocation,
  getInvites,
  createInviteCode,
  MAX_UNUSED_INVITES,
} from '@otkr/api';
import type { DiscoverProfile, LocationVisibility } from '@otkr/api';
import DiscoverCard from '../../../components/DiscoverCard';
import { useLocation, type Coords, type LocationStatus } from '../../../hooks/useLocation';
import * as LucideIcons from 'lucide-react-native';

const FORUM_BASE_URL = 'https://atang-sp.run.place';

const RADIUS_OPTIONS = [
  { label: '10 km', value: 10 },
  { label: '25 km', value: 25 },
  { label: '50 km', value: 50 },
  { label: '100 km', value: 100 },
  { label: '300 km', value: 300 },
  { value: null },
] as const;

interface ViewerLocationState {
  userId: string;
  visibility: LocationVisibility;
  status: LocationStatus;
  coords: Coords | null;
}

function buildScopeKey(
  loc: ViewerLocationState,
  region: string | null,
  role: string | null,
  radius: number | null,
): string {
  const activeRadius = loc.coords ? radius : null;
  return [
    loc.userId,
    loc.visibility,
    loc.coords ? 'gps' : 'nogps',
    region ?? '',
    role ?? '',
    activeRadius ?? '',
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

  // Filters
  const [regions, setRegions] = useState<string[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const [selectedRadius, setSelectedRadius] = useState<number | null>(null);
  const [draftRegion, setDraftRegion] = useState<string | null>(null);
  const [draftRole, setDraftRole] = useState<string | null>(null);
  const [draftRadius, setDraftRadius] = useState<number | null>(null);
  const [filterVisible, setFilterVisible] = useState(false);
  const [viewerRegion, setViewerRegion] = useState<string | null>(null);
  const [regionCount, setRegionCount] = useState<number | null>(null);
  const filtersRef = useRef({ region: selectedRegion, role: selectedRole, radius: selectedRadius });

  // Showcase invite modal
  const [inviteTarget, setInviteTarget] = useState<DiscoverProfile | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);

  const loadProfiles = useCallback(async (
    loc: ViewerLocationState,
    reset = false,
    filterOverride?: { region: string | null; role: string | null; radius: number | null },
  ) => {
    const request = ++requestId.current;
    const activeFilters = filterOverride ?? filtersRef.current;
    const scope = buildScopeKey(loc, activeFilters.region, activeFilters.role, activeFilters.radius);

    if (reset) {
      realOffset.current = 0;
      showcaseOffset.current = 0;
      loadedScope.current = scope;
      profilesRef.current = [];
      setCurrentIndex(0);
      setProfiles([]);
    }
    setLoading(true);
    setError(null);
    try {
      const filters = {
        region: activeFilters.region || undefined,
        role: activeFilters.role || undefined,
        latitude: loc.coords?.latitude,
        longitude: loc.coords?.longitude,
        radiusKm: loc.coords ? activeFilters.radius : null,
      };

      const result = await discoverProfiles(supabase, loc.userId, filters, {
        limit: 20,
        offset: realOffset.current,
        showcaseOffset: showcaseOffset.current,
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
      const [regionList, roleList] = await Promise.all([
        getDistinctRegions(supabase),
        getDistinctRoles(supabase),
      ]);
      setRegions(regionList);
      setRoles(roleList);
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

      const nextScope = buildScopeKey(
        nextLoc,
        filtersRef.current.region,
        filtersRef.current.role,
        filtersRef.current.radius,
      );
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
    filtersRef.current = { region: selectedRegion, role: selectedRole, radius: selectedRadius };
    if (!locationInfo) return;
    const nextScope = buildScopeKey(locationInfo, selectedRegion, selectedRole, selectedRadius);
    if (loadedScope.current !== nextScope) {
      void loadProfiles(locationInfo, true, {
        region: selectedRegion,
        role: selectedRole,
        radius: selectedRadius,
      });
    }
  }, [locationInfo, selectedRegion, selectedRole, selectedRadius, loadProfiles]);

  const handleDismiss = useCallback(() => {
    setCurrentIndex(prev => {
      const next = prev + 1;
      if (next >= profilesRef.current.length - 3 && hasMore && !loading && locationInfo) {
        void loadProfiles(locationInfo, false);
      }
      return next;
    });
  }, [hasMore, loading, locationInfo, loadProfiles]);

  const handleFollow = async (profileId: string) => {
    if (!userId) return;
    const target = profilesRef.current.find(p => p.id === profileId);
    if (!target || target.is_showcase) return;
    try {
      await apiToggleFollow(supabase, profileId);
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
    setInviteError(null);
    setInviteCopied(false);
    setInviteLoading(true);
    try {
      const existing = await getInvites(supabase, userId);
      const unused = existing.filter(item => !item.used_by);
      if (unused.length > 0) {
        setInviteCode(unused[0].code);
      } else if (existing.filter(item => !item.used_by).length < MAX_UNUSED_INVITES) {
        const created = await createInviteCode(supabase);
        setInviteCode(created);
      }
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
  const hasActiveFilters = !!(selectedRegion || selectedRole || hasRadiusFilter);
  const currentProfile = profiles[currentIndex];
  const exhausted = !loading && currentIndex >= profiles.length;

  return (
    <View className="flex-1 bg-background">
      {/* Compact status & filter toolbar (AppHeader renders tab title above) */}
      <View className="flex-row items-center justify-between px-4 py-2.5">
        <View className="flex-row items-center gap-2">
          {hasCoords && (
            <View className="flex-row items-center bg-green-500/20 rounded-full px-2.5 py-1">
              <LucideIcons.Navigation size={11} color="#22c55e" />
              <Text className="text-green-500 text-xs font-medium ml-1">GPS</Text>
            </View>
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
            <View className="flex-row items-center bg-card border border-border rounded-full px-2.5 py-1">
              <LucideIcons.MapPin size={11} color="#a1a1aa" />
              <Text className="text-muted-foreground text-xs ml-1">{t("Settings.locationCityOnly")}</Text>
            </View>
          )}
          {locationInfo?.visibility === 'hidden' && (
            <View className="flex-row items-center bg-card border border-border rounded-full px-2.5 py-1">
              <LucideIcons.EyeOff size={11} color="#a1a1aa" />
              <Text className="text-muted-foreground text-xs ml-1">{t("Settings.locationHidden")}</Text>
            </View>
          )}
        </View>
        <TouchableOpacity
          onPress={() => {
            setDraftRegion(selectedRegion);
            setDraftRole(selectedRole);
            setDraftRadius(selectedRadius);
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
              <Text className="text-rose-400 text-sm ml-1">{selectedRadius} km</Text>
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
              <Text className="text-rose-400 text-sm">{selectedRole}</Text>
              <LucideIcons.X size={12} color="#f43f5e" style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Card area */}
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
            <TouchableOpacity onPress={() => void syncLocationAndMaybeLoad(true)} className="mt-3 px-6 py-3">
              <Text className="text-muted-foreground">{t("重新发现")}</Text>
            </TouchableOpacity>
          </View>
        ) : currentProfile ? (
          <DiscoverCard
            key={currentProfile.id}
            profile={currentProfile}
            onDismiss={handleDismiss}
            onFollow={handleFollow}
            onInvite={handleInviteShowcase}
            forumBaseUrl={FORUM_BASE_URL}
          />
        ) : null}
      </View>

      {/* Filter modal */}
      <Modal visible={filterVisible} transparent animationType="slide" onRequestClose={() => setFilterVisible(false)}>
        <Pressable onPress={() => setFilterVisible(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
          <Pressable onPress={e => e.stopPropagation()} className="bg-background rounded-t-3xl p-6" style={{ maxHeight: '80%' }}>
            <View className="flex-row justify-between items-center mb-6">
              <Text className="text-xl font-bold text-foreground">{t("筛选")}</Text>
              <TouchableOpacity onPress={() => setFilterVisible(false)}>
                <LucideIcons.X size={20} color="#a1a1aa" />
              </TouchableOpacity>
            </View>

            {/* Radius filter — only shown when GPS is available */}
            {hasCoords && (
              <View className="mb-6">
                <Text className="text-foreground font-bold mb-3">{t("距离")}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View className="flex-row gap-2">
                    {RADIUS_OPTIONS.map(opt => {
                      const active = draftRadius === opt.value;
                      return (
                        <TouchableOpacity
                          key={String(opt.value)}
                          onPress={() => setDraftRadius(active ? null : opt.value)}
                          className={`px-4 py-2 rounded-full ${active ? 'bg-rose-500' : 'bg-card border border-border'}`}
                        >
                          <Text className={active ? 'text-white font-bold' : 'text-foreground'}>
                            {opt.value === null ? t("不限") : opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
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
            />

            <View className="flex-row gap-3 mt-4">
              <TouchableOpacity
                onPress={() => {
                  setDraftRegion(null);
                  setDraftRole(null);
                  setDraftRadius(null);
                  setSelectedRegion(null);
                  setSelectedRole(null);
                  setSelectedRadius(null);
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
                  setSelectedRadius(draftRadius);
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
                {t('Discover.noUnusedInvites')}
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
    </View>
  );
}

function FilterSection({ title, options, selected, onSelect }: {
  title: string;
  options: string[];
  selected: string | null;
  onSelect: (value: string | null) => void;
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
                {option}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
