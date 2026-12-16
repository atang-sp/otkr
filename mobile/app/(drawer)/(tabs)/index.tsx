import { useLanguage } from '../../../components/Language';
import { View, Text, ActivityIndicator, RefreshControl, TouchableOpacity, ScrollView } from 'react-native';
import { loadPostPage, normalizeTags, getTrendingTags, type TimelineCursor } from '@otkr/api';
import type { PostWithAuthor } from '@otkr/types';
import { FlashList } from '@shopify/flash-list';
import { useState, useCallback, useMemo } from 'react';
import { supabase } from '../../../utils/supabase';
import PostItem from '../../../components/PostItem';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useColorScheme } from 'nativewind';
import { useAccountNavigation } from '../../../components/AccountNavigation';
import { useQuery } from '../../../hooks/useQuery';
import { useFollowedTags } from '../../../hooks/useFollowedTags';
import { invalidateQueries } from '../../../utils/query-cache';

export default function FeedScreen() {
  const { t } = useLanguage();
  const { colorScheme } = useColorScheme();
  const router = useRouter();
  const { session } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const { tags: followedTags } = useFollowedTags(userId);
  const { tag: tagParam } = useLocalSearchParams<{ tag?: string }>();
  let activeTag: string | null = null;
  try { activeTag = tagParam ? normalizeTags(tagParam)[0] || null : null; } catch { /* Invalid deep-link filter falls back to all posts. */ }
  const [activeTab, setActiveTab] = useState<'forYou' | 'following'>('forYou');
  // Appended pages are tied to the first page they extend, so a revalidated or
  // cached first page automatically drops them without an effect.
  const [appended, setAppended] = useState<{
    anchor: unknown;
    posts: PostWithAuthor[];
    cursor: TimelineCursor | null;
    hasMore: boolean;
  } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  // Keyed by tab + tag, so switching back to a tab renders from cache instead of
  // re-downloading page one, and a focus revalidation keeps the list on screen.
  const feedKey = userId ? `feed:${activeTab}:${activeTag ?? ''}:${userId}` : null;
  const feed = useQuery(feedKey, () => loadPostPage(supabase, {
    viewerId: userId as string,
    following: activeTab === 'following',
    forYou: activeTab === 'forYou',
    tag: activeTag,
  }), { staleTime: 30_000 });
  const trending = useQuery('trending:tags', () => getTrendingTags(supabase), { staleTime: 300_000 });

  const older = appended && appended.anchor === feed.data ? appended : null;
  const cursor = older ? older.cursor : feed.data?.cursor ?? null;
  const hasMore = older ? older.hasMore : feed.data?.hasMore ?? false;

  const posts = useMemo<PostWithAuthor[]>(() => {
    const first = feed.data?.posts ?? [];
    if (!older?.posts.length) return first;
    const seen = new Set(first.map(post => post.id));
    return [...first, ...older.posts.filter(post => !seen.has(post.id))];
  }, [feed.data, older]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !cursor || !hasMore || !userId) return;
    setLoadingMore(true);
    try {
      const page = await loadPostPage(supabase, {
        viewerId: userId,
        following: activeTab === 'following',
        forYou: activeTab === 'forYou',
        tag: activeTag,
        before: cursor,
      });
      const previous = older?.posts ?? [];
      const seen = new Set([...(feed.data?.posts ?? []), ...previous].map(post => post.id));
      setAppended({
        anchor: feed.data,
        posts: [...previous, ...page.posts.filter(post => !seen.has(post.id))],
        cursor: page.cursor,
        hasMore: page.hasMore,
      });
      setPageError(null);
    } catch {
      setPageError(t('Feed.loadError'));
    } finally {
      setLoadingMore(false);
    }
  }, [activeTab, activeTag, cursor, feed.data, hasMore, loadingMore, older, t, userId]);

  const reload = useCallback(() => {
    setPageError(null);
    // Deleting a post also invalidates the other tabs' cached pages.
    invalidateQueries('feed:');
    void feed.refresh();
  }, [feed]);

  const errorMessage = feed.error ? t('Feed.loadError') : pageError;

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row w-full h-12 border-b border-border relative z-10">
        <TouchableOpacity 
          className="flex-1 justify-center items-center relative h-full"
          accessibilityRole="tab" accessibilityState={{ selected: activeTab === 'forYou' }}
          onPress={() => { if (activeTab !== 'forYou') setActiveTab('forYou'); }}
        >
          <Text className={`text-base ${activeTab === 'forYou' ? 'text-foreground font-bold' : 'text-muted-foreground font-medium'}`}>{t("For You")}</Text>
          {activeTab === 'forYou' && <View className="absolute bottom-0 h-1 w-14 bg-rose-500 rounded-full" />}
        </TouchableOpacity>
        <TouchableOpacity 
          className="flex-1 justify-center items-center relative h-full"
          accessibilityRole="tab" accessibilityState={{ selected: activeTab === 'following' }}
          onPress={() => { if (activeTab !== 'following') setActiveTab('following'); }}
        >
          <Text className={`text-base ${activeTab === 'following' ? 'text-foreground font-bold' : 'text-muted-foreground font-medium'}`}>{t("Following")}</Text>
          {activeTab === 'following' && <View className="absolute bottom-0 h-1 w-14 bg-rose-500 rounded-full" />}
        </TouchableOpacity>
      </View>

      {followedTags.length > 0 && (
        <View className="border-b border-border py-1.5">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 8, alignItems: 'center' }}>
            <Text className="text-muted-foreground text-xs font-semibold">{t('Tag.followed')}</Text>
            {followedTags.map(tag => {
              const active = activeTag === tag;
              return (
                <TouchableOpacity
                  key={tag}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => router.setParams({ tag: active ? undefined : tag })}
                  className={`px-2.5 py-1 rounded-full border ${active ? 'bg-rose-500 border-rose-500' : 'bg-card border-border'}`}
                >
                  <Text className={`text-xs ${active ? 'text-white font-bold' : 'text-rose-400'}`}>#{tag}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}
      {!!activeTag && <View className="flex-row items-center justify-between px-4 py-2"><Text className="text-rose-400">#{activeTag}</Text><TouchableOpacity onPress={() => router.setParams({ tag: undefined })}><Text className="text-muted-foreground">{t('Feed.clearFilter')}</Text></TouchableOpacity></View>}
      {!activeTag && (trending.data?.length ?? 0) > 0 && <View className="flex-row flex-wrap px-3 py-2">{trending.data!.map(tag=><TouchableOpacity key={tag} onPress={()=>router.setParams({tag})} className="p-2"><Text className="text-rose-400">#{tag}</Text></TouchableOpacity>)}</View>}
      {errorMessage && <TouchableOpacity accessibilityRole="button" onPress={reload} className="p-3"><Text className="text-red-400">{errorMessage} {t("Tap to retry.")}</Text></TouchableOpacity>}
      {feed.loading ? (
        <View className="flex-1 justify-center items-center bg-background">
          <ActivityIndicator size="large" color={colorScheme === 'dark' ? '#ffffff' : '#000000'} />
        </View>
      ) : (
        <FlashList
          data={posts}
          keyExtractor={(item) => item.feed_comment ? `${item.id}-c-${item.feed_comment.id}` : item.id?.toString()}
          renderItem={({ item }) => (
            <PostItem 
              item={item} 
              currentUserId={userId || ''} 
              onDeleted={reload}
              initialLiked={item.initial_liked ?? false}
              initialReposted={item.initial_reposted ?? false}
            />
          )}
          refreshControl={
            <RefreshControl 
              refreshing={feed.refreshing} 
              onRefresh={() => void feed.refresh()} 
              tintColor={colorScheme === 'dark' ? '#ffffff' : '#000000'} 
            />
          }
          ListEmptyComponent={
            <View className="py-10 items-center">
              <Text className="text-muted-foreground">{activeTab === "following" ? t("You aren't following anyone yet or they haven't posted.") : t("No posts found.")}</Text>
            </View>
          }
          ListFooterComponent={hasMore ? <TouchableOpacity disabled={loadingMore} onPress={()=>void loadMore()} accessibilityRole="button" className="p-4 items-center"><Text className="text-rose-400">{loadingMore ? t('Loading...') : t('Feed.loadMore')}</Text></TouchableOpacity> : null}
          contentContainerStyle={{ paddingBottom: 88 }}
        />
      )}
    </View>
  );
}
