import { useLanguage } from '../../../../components/Language';
import { View, Text, TouchableOpacity, ActivityIndicator, FlatList } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, Stack, Link } from 'expo-router';
import { supabase } from '../../../../utils/supabase';
import { loadFollowingPage, getProfileByUsername } from '@otkr/api';
import { localizeRole } from '../../../../utils/profile-labels';
import { useInfiniteQuery } from '../../../../hooks/useInfiniteQuery';

type FollowUser = { id: string; username: string; avatar_url: string | null; bio: string | null; role: string | null; followed_at: string };
type FollowCursor = { id: string; created_at: string };

export default function FollowingScreen() {
  const { username } = useLocalSearchParams();
  const { t } = useLanguage();
  const feed = useInfiniteQuery<FollowUser, FollowCursor>(
    username ? `following:${String(username)}` : null,
    async (cursor) => {
      const profile = await getProfileByUsername(supabase, String(username));
      const page = await loadFollowingPage(supabase, profile.id, { before: cursor ?? undefined });
      return { items: page.users as FollowUser[], cursor: page.cursor, hasMore: page.hasMore };
    },
    { staleTime: 30_000 },
  );

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t('Profile.following') }} />
      {feed.loading ? (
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
          ListEmptyComponent={feed.error
            ? <View className="py-10 items-center"><TouchableOpacity accessibilityRole="button" onPress={() => void feed.refresh()}><Text className="text-rose-400">{t('Loading failed. Please retry.')}</Text></TouchableOpacity></View>
            : <View className="py-10 items-center"><Text className="text-muted-foreground">{t('Profile.noFollowing')}</Text></View>}
          ListFooterComponent={feed.hasMore ? <TouchableOpacity disabled={feed.loadingMore} onPress={() => void feed.loadMore()} className="p-4 items-center"><Text className="text-rose-400">{feed.loadingMore ? t('Loading...') : t('Feed.loadMore')}</Text></TouchableOpacity> : null}
          onEndReached={() => { if (feed.hasMore && !feed.loadingMore) void feed.loadMore(); }}
          onEndReachedThreshold={0.5}
        />
      )}
    </View>
  );
}
