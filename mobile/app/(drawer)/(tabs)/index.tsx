import { useLanguage } from '../../../components/Language';
import { View, Text, ActivityIndicator, RefreshControl, TouchableOpacity } from 'react-native';
import { loadPostPage, normalizeTags, getTrendingTags, type TimelineCursor } from '@otkr/api';
import type { PostWithAuthor } from '@otkr/types';
import { FlashList } from '@shopify/flash-list';
import { useState, useCallback, useRef } from 'react';
import { supabase } from '../../../utils/supabase';
import PostItem from '../../../components/PostItem';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useColorScheme } from 'nativewind';

export default function FeedScreen() {
  const { t } = useLanguage();
  const { colorScheme } = useColorScheme();
  const router = useRouter();
  const { tag: tagParam } = useLocalSearchParams<{ tag?: string }>();
  let activeTag: string | null = null;
  try { activeTag = tagParam ? normalizeTags(tagParam)[0] || null : null; } catch { /* Invalid deep-link filter falls back to all posts. */ }
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const cursor = useRef<TimelineCursor | null>(null);
  const pageBusy = useRef(false);
  const scope = useRef('');
  const [trending, setTrending] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<'forYou' | 'following'>('forYou');
  const [data, setData] = useState<PostWithAuthor[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  const requestId = useRef(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fetchFeed = useCallback(async (older = false) => {
    if (older && (pageBusy.current || !cursor.current || !hasMore)) return;
    const request = older ? requestId.current : ++requestId.current;
    const currentScope = activeTab + '|' + (activeTag || '');
    if (scope.current !== currentScope) { scope.current = currentScope; setData([]); cursor.current = null; setHasMore(false); }
    if (older) { pageBusy.current = true; setLoadingMore(true); }
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error('Authentication unavailable');
      if (request !== requestId.current) return;
      setUserId(user.id);
      const page = await loadPostPage(supabase,{ viewerId:user.id,following:activeTab==='following',forYou:activeTab==='forYou',tag:activeTag,before:older ? cursor.current || undefined : undefined });
      if (request !== requestId.current) return;
      setData(previous => older ? [...previous,...page.posts.filter(post=>!previous.some(existing=>existing.id===post.id))] : page.posts);
      cursor.current = page.cursor;
      setHasMore(page.hasMore); setErrorMessage(null);
      if (!older) {
        try { const tags = await getTrendingTags(supabase); if (request === requestId.current) setTrending(tags); } catch { /* Trending tags are non-critical. */ }
      }
    } catch { if (request === requestId.current) setErrorMessage(t('Feed.loadError')); }
    finally {
      if (older) pageBusy.current = false;
      if (request === requestId.current) { setLoading(false); setRefreshing(false); setLoadingMore(false); }
    }
  }, [activeTab, activeTag, hasMore, t]);

  useFocusEffect(useCallback(() => {
    void fetchFeed();
    return () => { requestId.current++; };
    // hasMore belongs to pagination and must not trigger a focus reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, activeTag, t]));

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchFeed();
  }, [fetchFeed]);

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row w-full h-12 border-b border-border relative z-10">
        <TouchableOpacity 
          className="flex-1 justify-center items-center relative h-full"
          accessibilityRole="tab" accessibilityState={{ selected: activeTab === 'forYou' }}
          onPress={() => { if (activeTab !== 'forYou') { setRefreshing(true); setActiveTab('forYou'); } }}
        >
          <Text className={`text-base ${activeTab === 'forYou' ? 'text-foreground font-bold' : 'text-muted-foreground font-medium'}`}>{t("For You")}</Text>
          {activeTab === 'forYou' && <View className="absolute bottom-0 h-1 w-14 bg-rose-500 rounded-full" />}
        </TouchableOpacity>
        <TouchableOpacity 
          className="flex-1 justify-center items-center relative h-full"
          accessibilityRole="tab" accessibilityState={{ selected: activeTab === 'following' }}
          onPress={() => { if (activeTab !== 'following') { setRefreshing(true); setActiveTab('following'); } }}
        >
          <Text className={`text-base ${activeTab === 'following' ? 'text-foreground font-bold' : 'text-muted-foreground font-medium'}`}>{t("Following")}</Text>
          {activeTab === 'following' && <View className="absolute bottom-0 h-1 w-14 bg-rose-500 rounded-full" />}
        </TouchableOpacity>
      </View>

      {!!activeTag && <View className="flex-row items-center justify-between px-4 py-2"><Text className="text-rose-400">#{activeTag}</Text><TouchableOpacity onPress={() => router.setParams({ tag: undefined })}><Text className="text-muted-foreground">{t('Feed.clearFilter')}</Text></TouchableOpacity></View>}
      {!activeTag && trending.length > 0 && <View className="flex-row flex-wrap px-3 py-2">{trending.map(tag=><TouchableOpacity key={tag} onPress={()=>router.setParams({tag})} className="p-2"><Text className="text-rose-400">#{tag}</Text></TouchableOpacity>)}</View>}
      {errorMessage && <TouchableOpacity accessibilityRole="button" onPress={() => void fetchFeed()} className="p-3"><Text className="text-red-400">{errorMessage} {t("Tap to retry.")}</Text></TouchableOpacity>}
      {loading && !refreshing ? (
        <View className="flex-1 justify-center items-center bg-background">
          <ActivityIndicator size="large" color={colorScheme === 'dark' ? '#ffffff' : '#000000'} />
        </View>
      ) : (
        <FlashList
          data={data}
          keyExtractor={(item) => item.feed_comment ? `${item.id}-c-${item.feed_comment.id}` : item.id?.toString()}
          renderItem={({ item }) => (
            <PostItem 
              item={item} 
              currentUserId={userId || ''} 
              onDeleted={() => void fetchFeed()}
              initialLiked={item.initial_liked ?? false}
              initialReposted={item.initial_reposted ?? false}
            />
          )}
          refreshControl={
            <RefreshControl 
              refreshing={refreshing} 
              onRefresh={onRefresh} 
              tintColor={colorScheme === 'dark' ? '#ffffff' : '#000000'} 
            />
          }
          ListEmptyComponent={
            <View className="py-10 items-center">
              <Text className="text-muted-foreground">{activeTab === "following" ? t("You aren't following anyone yet or they haven't posted.") : t("No posts found.")}</Text>
            </View>
          }
          ListFooterComponent={hasMore ? <TouchableOpacity disabled={loadingMore} onPress={()=>void fetchFeed(true)} accessibilityRole="button" className="p-4 items-center"><Text className="text-rose-400">{loadingMore ? t('Loading...') : t('Feed.loadMore')}</Text></TouchableOpacity> : null}
          contentContainerStyle={{ paddingBottom: 88 }}
        />
      )}
    </View>
  );
}
