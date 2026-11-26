import { useLanguage } from '../../../components/Language';
import { useCallback, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, ScrollView, Modal, Pressable, Linking, Platform } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { supabase } from '../../../utils/supabase';
import { discoverProfiles, getDistinctRegions, getDistinctRoles, getRegionUserCount, getProfile, getLocationVisibility, toggleFollow as apiToggleFollow, updateLocation } from '@otkr/api';
import type { DiscoverProfile } from '@otkr/api';
import DiscoverCard from '../../../components/DiscoverCard';
import { useLocation, type Coords } from '../../../hooks/useLocation';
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

export default function DiscoverScreen() {
  const { t, errorText } = useLanguage();
  const router = useRouter();
  const { denied: locationDenied, refresh: requestLocation } = useLocation();

  const [profiles, setProfiles] = useState<DiscoverProfile[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const offset = useRef(0);
  const requestId = useRef(0);
  const locationRequestId = useRef(0);
  const [viewerLocation, setViewerLocation] = useState<{ userId: string; coords: Coords | null } | null>(null);

  // Filters
  const [regions, setRegions] = useState<string[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const [selectedRadius, setSelectedRadius] = useState<number | null>(null);
  const [filterVisible, setFilterVisible] = useState(false);
  const [viewerRegion, setViewerRegion] = useState<string | null>(null);
  const [regionCount, setRegionCount] = useState<number | null>(null);

  const refreshLocation = useCallback(async () => {
    const request = ++locationRequestId.current;
    setViewerLocation(null);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || request !== locationRequestId.current) return;
      const visibility = await getLocationVisibility(supabase, user.id);
      if (request !== locationRequestId.current || visibility !== 'precise') return;

      const coords = await requestLocation();
      if (request !== locationRequestId.current) return;
      setViewerLocation({ userId: user.id, coords });
      if (coords) await updateLocation(supabase, user.id, coords);
    } catch { /* Discover can still use region and role filters. */ }
  }, [requestLocation]);

  useFocusEffect(useCallback(() => {
    void refreshLocation();
    return () => { locationRequestId.current++; };
  }, [refreshLocation]));

  const loadProfiles = useCallback(async (reset = false) => {
    const request = ++requestId.current;
    if (reset) {
      offset.current = 0;
      setCurrentIndex(0);
      setProfiles([]);
    }
    setLoading(true);
    setError(null);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error('Please sign in again.');
      if (request !== requestId.current) return;
      setUserId(auth.user.id);

      const coords = viewerLocation?.userId === auth.user.id ? viewerLocation.coords : null;
      const filters = {
        region: selectedRegion || undefined,
        role: selectedRole || undefined,
        latitude: coords?.latitude,
        longitude: coords?.longitude,
        radiusKm: coords ? selectedRadius : null,
      };

      const result = await discoverProfiles(supabase, auth.user.id, filters, {
        limit: 20,
        offset: offset.current,
      });
      if (request !== requestId.current) return;

      if (reset) {
        setProfiles(result.profiles);
        setCurrentIndex(0);
      } else {
        setProfiles(prev => [...prev, ...result.profiles.filter(p => !prev.some(e => e.id === p.id))]);
      }
      setHasMore(result.hasMore);
      offset.current += result.profiles.length;
    } catch (err) {
      if (request === requestId.current) setError(errorText(err));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [selectedRegion, selectedRole, selectedRadius, viewerLocation, errorText]);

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
      }
    } catch { /* non-critical */ }
  }, []);

  useFocusEffect(useCallback(() => {
    void loadProfiles(true);
    void loadFilters();
    void loadViewerRegion();
    return () => { requestId.current++; };
  }, [loadProfiles, loadFilters, loadViewerRegion]));

  const handleDismiss = useCallback(() => {
    setCurrentIndex(prev => {
      const next = prev + 1;
      if (next >= profiles.length - 3 && hasMore && !loading) {
        void loadProfiles(false);
      }
      return next;
    });
  }, [profiles.length, hasMore, loading, loadProfiles]);

  const handleFollow = async (profileId: string) => {
    if (!userId) return;
    const target = profiles.find(p => p.id === profileId);
    if (target?.is_showcase) return;
    try {
      await apiToggleFollow(supabase, profileId);
    } catch { /* silent */ }
  };

  const hasCoords = viewerLocation?.userId === userId && !!viewerLocation?.coords;
  const showLocationDenied = viewerLocation?.userId === userId && locationDenied;
  const hasRadiusFilter = hasCoords && selectedRadius !== null;
  const hasActiveFilters = !!(selectedRegion || selectedRole || hasRadiusFilter);
  const currentProfile = profiles[currentIndex];
  const exhausted = !loading && currentIndex >= profiles.length;

  return (
    <View className="flex-1 bg-background">
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 pt-14 pb-3">
        <View className="flex-row items-center gap-2">
          <Text className="text-2xl font-bold text-foreground">{t("发现")}</Text>
          {hasCoords && (
            <View className="flex-row items-center bg-green-500/20 rounded-full px-2 py-0.5">
              <LucideIcons.Navigation size={10} color="#22c55e" />
              <Text className="text-green-500 text-xs ml-1">GPS</Text>
            </View>
          )}
          {showLocationDenied && (
            <TouchableOpacity onPress={() => void refreshLocation()} className="flex-row items-center bg-yellow-500/20 rounded-full px-2 py-0.5">
              <LucideIcons.MapPinOff size={10} color="#eab308" />
              <Text className="text-yellow-500 text-xs ml-1">{t("定位关闭")}</Text>
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity
          onPress={() => setFilterVisible(true)}
          accessibilityRole="button"
          accessibilityLabel={t("筛选")}
          className="w-10 h-10 items-center justify-center rounded-full bg-card"
        >
          <LucideIcons.SlidersHorizontal size={18} color={hasActiveFilters ? '#f43f5e' : '#a1a1aa'} />
        </TouchableOpacity>
      </View>

      {/* Location permission banner */}
      {showLocationDenied && (
        <View className="mx-4 mb-3 p-4 bg-yellow-500/10 border border-yellow-500/30 rounded-2xl">
          <View className="flex-row items-center mb-2">
            <LucideIcons.MapPinOff size={16} color="#eab308" />
            <Text className="text-yellow-500 font-bold text-sm ml-2">{t("Settings.locationPermissionTitle")}</Text>
          </View>
          <Text className="text-muted-foreground text-xs mb-3">{t("Settings.locationPermissionBody")}</Text>
          <View className="flex-row gap-2">
            <TouchableOpacity
              onPress={() => {
                if (Platform.OS === 'ios') void Linking.openURL('app-settings:');
                else if (Platform.OS === 'android') void Linking.openSettings();
              }}
              className="flex-1 bg-yellow-500/20 rounded-full py-2 items-center"
            >
              <Text className="text-yellow-500 text-xs font-bold">{t("Settings.locationPermissionOpenSettings")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void refreshLocation()}
              className="flex-1 bg-card border border-border rounded-full py-2 items-center"
            >
              <Text className="text-foreground text-xs">{t("Settings.locationPermissionRetry")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Active filter chips */}
      {hasActiveFilters && (
        <View className="flex-row flex-wrap gap-2 px-4 pb-3">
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
            <TouchableOpacity onPress={() => void loadProfiles(true)} className="p-3">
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
            <TouchableOpacity onPress={() => void loadProfiles(true)} className="mt-3 px-6 py-3">
              <Text className="text-muted-foreground">{t("重新发现")}</Text>
            </TouchableOpacity>
          </View>
        ) : currentProfile ? (
          <DiscoverCard
            key={currentProfile.id}
            profile={currentProfile}
            onDismiss={handleDismiss}
            onFollow={handleFollow}
            forumBaseUrl={FORUM_BASE_URL}
          />
        ) : null}
      </View>

      {/* Filter modal */}
      <Modal visible={filterVisible} transparent animationType="slide">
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
                      const active = selectedRadius === opt.value;
                      return (
                        <TouchableOpacity
                          key={String(opt.value)}
                          onPress={() => { setSelectedRadius(active ? null : opt.value); setFilterVisible(false); }}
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
              selected={selectedRegion}
              onSelect={(value) => { setSelectedRegion(value); setFilterVisible(false); }}
            />

            <FilterSection
              title={t("角色")}
              options={roles}
              selected={selectedRole}
              onSelect={(value) => { setSelectedRole(value); setFilterVisible(false); }}
            />

            <TouchableOpacity
              onPress={() => { setSelectedRegion(null); setSelectedRole(null); setSelectedRadius(null); setFilterVisible(false); }}
              className="mt-4 py-3 items-center"
            >
              <Text className="text-muted-foreground">{t("清除所有筛选")}</Text>
            </TouchableOpacity>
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
