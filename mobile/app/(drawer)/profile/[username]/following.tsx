import { useLanguage } from '../../../../components/Language';
import { View, Text, TouchableOpacity, ActivityIndicator, FlatList } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, Stack, Link } from 'expo-router';
import { supabase } from '../../../../utils/supabase';
import { loadFollowingPage, getProfileByUsername } from '@otkr/api';
import { localizeRole } from '../../../../utils/profile-labels';
import { useInfiniteQuery } from '../../../../hooks/useInfiniteQuery';
import { useQuery } from '../../../../hooks/useQuery';

type FollowUser = { id: string; username: string; avatar_url: string | null; bio: string | null; role: string | null; followed_at: string };
type FollowCursor = { id: string; created_at: string };

export default function FollowingScreen() {
  const params = useLocalSearchParams<{ username?: string | string[] }>();
  const username = Array.isArray(params.username) ? params.username[0] ?? '' : params.username ?? '';
  const { t } = useLanguage();
  const profile = useQuery(
    username ? `profile-id:${username}` : null,
    async () => (await getProfileByUsername(supabase, username)).id,
    { staleTime: 300_000 },
  );
  const feed = useInfiniteQuery<FollowUser, FollowCursor>(
    profile.data ? `following:${profile.data}` : null,
    async (cursor) => {
      const page = await loadFollowingPage(supabase, profile.data as string, { before: cursor ?? undefined });
      return { items: page.users as FollowUser[], cursor: page.cursor, hasMore: page.hasMore };
    },
    { staleTime: 30_000 },
  );

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t('Profile.following') }} />
      {feed.loading || profile.loading ? (
        <View className="flex-1 justify-center items-center"><ActivityIndicator size="large" color="#ffffff" /></View>
      ) : (
        <FlatList
          data={feed.items}
          keyExtractor={item => item.id}
          refreshing={feed.refreshing}
          onRefresh={() => void feed.refresh()}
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
          ListEmptyComponent={profile.error || feed.error
            ? <View className="py-10 items-center"><TouchableOpacity accessibilityRole="button" onPress={() => { void profile.refresh(); void feed.refresh(); }}><Text className="text-rose-400">{t('Loading failed. Please retry.')} {t('Retry')}</Text></TouchableOpacity></View>
            : <View className="py-10 items-center"><Text className="text-muted-foreground">{t('Profile.noFollowing')}</Text></View>}
          ListFooterComponent={feed.hasMore ? <TouchableOpacity disabled={feed.loadingMore} onPress={() => void feed.loadMore()} className="p-4 items-center"><Text className="text-rose-400">{feed.loadingMore ? t('Loading...') : t('Feed.loadMore')}</Text></TouchableOpacity> : null}
          onEndReached={() => { if (feed.hasMore && !feed.loadingMore) void feed.loadMore(); }}
          onEndReachedThreshold={0.5}
        />
      )}
    </View>
  );
}
