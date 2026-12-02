import { useLanguage } from '../../../../components/Language';
import { View, Text, TouchableOpacity, ActivityIndicator, FlatList } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, Stack, Link } from 'expo-router';
import { useState, useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { supabase } from '../../../../utils/supabase';
import { loadFollowingPage, getProfileByUsername } from '@otkr/api';
import { localizeRole } from '../../../../utils/profile-labels';

type FollowUser = { id: string; username: string; avatar_url: string | null; bio: string | null; role: string | null; followed_at: string };

export default function FollowingScreen() {
  const { username } = useLocalSearchParams();
  const { t } = useLanguage();
  const [users, setUsers] = useState<FollowUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const cursor = useRef<{ id: string; created_at: string } | null>(null);
  const requestId = useRef(0);

  const fetchPage = useCallback(async (older = false) => {
    const request = older ? requestId.current : ++requestId.current;
    if (older) setLoadingMore(true);
    try {
      const profile = await getProfileByUsername(supabase, String(username));
      if (request !== requestId.current) return;
      const page = await loadFollowingPage(supabase, profile.id, { before: older ? cursor.current : undefined });
      if (request !== requestId.current) return;
      setUsers(prev => older ? [...prev, ...page.users.filter((u: FollowUser) => !prev.some(e => e.id === u.id))] : page.users);
      cursor.current = page.cursor;
      setHasMore(page.hasMore);
    } catch { /* ignore */ }
    finally {
      if (request === requestId.current) { setLoading(false); setLoadingMore(false); }
    }
  }, [username]);

  useFocusEffect(useCallback(() => { void fetchPage(); return () => { requestId.current++; }; }, [fetchPage]));

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t('Profile.following') }} />
      {loading ? (
        <View className="flex-1 justify-center items-center"><ActivityIndicator size="large" color="#ffffff" /></View>
      ) : (
        <FlatList
          data={users}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <Link href={`/profile/${item.username}`} asChild>
              <TouchableOpacity className="flex-row items-center px-4 py-3 border-b border-border">
                <Image source={item.avatar_url ? { uri: item.avatar_url } : require('../../../../assets/icon.png')} className="w-12 h-12 rounded-full bg-muted mr-3" />
                <View className="flex-1 min-w-0">
                  <Text numberOfLines={1} className="text-base font-bold text-foreground">{item.username}</Text>
                  {!!item.role && <Text numberOfLines={1} className="text-xs text-rose-400">{localizeRole(t, item.role)}</Text>}
                  {!!item.bio && <Text numberOfLines={2} className="text-sm text-muted-foreground mt-0.5">{item.bio}</Text>}
                </View>
              </TouchableOpacity>
            </Link>
          )}
          ListEmptyComponent={<View className="py-10 items-center"><Text className="text-muted-foreground">{t('Profile.noFollowing')}</Text></View>}
          ListFooterComponent={hasMore ? <TouchableOpacity disabled={loadingMore} onPress={() => void fetchPage(true)} className="p-4 items-center"><Text className="text-rose-400">{loadingMore ? t('Loading...') : t('Feed.loadMore')}</Text></TouchableOpacity> : null}
          onEndReached={() => { if (hasMore && !loadingMore) void fetchPage(true); }}
          onEndReachedThreshold={0.5}
        />
      )}
    </View>
  );
}
