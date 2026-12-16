import { useLanguage } from '../../../components/Language';
import { View, Text, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import { supabase } from '../../../utils/supabase';
import PostItem from '../../../components/PostItem';
import { PostList } from '../../../components/PostList';
import { loadPostPage, type TimelineCursor } from '@otkr/api';
import type { PostWithAuthor } from '@otkr/types';
import { useInfiniteQuery } from '../../../hooks/useInfiniteQuery';
import { useAccountNavigation } from '../../../components/AccountNavigation';

export default function TagPage() {
  const { name } = useLocalSearchParams<{ name: string }>();
  let tag = name || '';
  try { tag = decodeURIComponent(tag); } catch { /* Keep the raw param if it was not URI encoded. */ }
  const { t } = useLanguage();
  const { session } = useAccountNavigation();
  const userId = session?.user.id ?? null;

  const feed = useInfiniteQuery<PostWithAuthor, TimelineCursor>(
    tag ? `tag:${tag}:${userId ?? ''}` : null,
    async (cursor) => {
      const page = await loadPostPage(supabase, {
        viewerId: userId ?? '',
        tag,
        before: cursor ?? undefined,
      });
      return { items: page.posts, cursor: page.cursor, hasMore: page.hasMore };
    },
    { staleTime: 30_000 },
  );

  if (feed.loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator size="large" /></View>;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: `#${tag}`, headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
      <PostList
        data={feed.items}
        keyExtractor={item => item.id}
        ListHeaderComponent={
          <View className="px-4 pt-4 pb-2 border-b border-border">
            <Text className="text-2xl font-bold text-foreground">#{tag}</Text>
            <Text className="text-sm text-muted-foreground mt-1">{t('Tag.postCount', { count: feed.items.length + (feed.hasMore ? '+' : '') })}</Text>
          </View>
        }
        renderItem={({ item }) => (
          <PostItem item={item} currentUserId={userId ?? ''} initialLiked={item.initial_liked ?? false} initialReposted={item.initial_reposted ?? false} compact />
        )}
        ListEmptyComponent={
          <View className="py-10 items-center">
            {feed.error ? (
              <TouchableOpacity accessibilityRole="button" onPress={() => void feed.refresh()} className="p-3">
                <Text className="text-rose-400">{t('Loading failed. Please retry.')} {t('Retry')}</Text>
              </TouchableOpacity>
            ) : (
              <Text className="text-muted-foreground">{t('Tag.empty')}</Text>
            )}
          </View>
        }
        ListFooterComponent={
          feed.moreError ? (
            <TouchableOpacity accessibilityRole="button" onPress={() => void feed.refresh()} className="p-4 items-center">
              <Text className="text-rose-400">{t('Loading failed. Please retry.')} {t('Retry')}</Text>
            </TouchableOpacity>
          ) : feed.hasMore ? (
            <TouchableOpacity disabled={feed.loadingMore} onPress={() => void feed.loadMore()} className="p-4 items-center">
              <Text className="text-rose-400">{feed.loadingMore ? t('Loading...') : t('Feed.loadMore')}</Text>
            </TouchableOpacity>
          ) : null
        }
      />
    </View>
  );
}
