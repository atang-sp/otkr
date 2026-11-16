import { useLanguage } from '../../../components/Language';
import { View, Text, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useLocalSearchParams, Stack, useFocusEffect } from 'expo-router';
import { useState, useCallback, useRef } from 'react';
import { supabase } from '../../../utils/supabase';
import PostItem from '../../../components/PostItem';
import { PostList } from '../../../components/PostList';
import { loadPostPage, type TimelineCursor } from '@otkr/api';
import type { PostWithAuthor } from '@otkr/types';

export default function TagPage() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const tag = decodeURIComponent(name || '');
  const { t } = useLanguage();
  const [posts, setPosts] = useState<PostWithAuthor[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const cursor = useRef<TimelineCursor | null>(null);
  const requestId = useRef(0);
  const pageBusy = useRef(false);

  const fetchPosts = useCallback(async (older = false) => {
    if (older && (pageBusy.current || !cursor.current || !hasMore)) return;
    const request = older ? requestId.current : ++requestId.current;
    if (older) { pageBusy.current = true; setLoadingMore(true); }
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (request !== requestId.current) return;
      setUserId(user?.id ?? null);
      const page = await loadPostPage(supabase, { viewerId: user?.id ?? '', tag, before: older ? cursor.current || undefined : undefined });
      if (request !== requestId.current) return;
      setPosts(prev => older ? [...prev, ...page.posts.filter(p => !prev.some(e => e.id === p.id))] : page.posts);
      cursor.current = page.cursor; setHasMore(page.hasMore); setError('');
    } catch { if (request === requestId.current) setError(t('Loading failed. Please retry.')); }
    finally {
      if (older) pageBusy.current = false;
      if (request === requestId.current) { setLoading(false); setLoadingMore(false); }
    }
  }, [tag, hasMore, t]);

  useFocusEffect(useCallback(() => {
    void fetchPosts();
    return () => { requestId.current++; };
  }, [tag, t]));

  if (loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator size="large" /></View>;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: `#${tag}`, headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
      <PostList
        data={posts}
        keyExtractor={item => item.id}
        ListHeaderComponent={
          <View className="px-4 pt-4 pb-2 border-b border-border">
            <Text className="text-2xl font-bold text-foreground">#{tag}</Text>
            <Text className="text-sm text-muted-foreground mt-1">{t('Tag.postCount', { count: posts.length + (hasMore ? '+' : '') })}</Text>
          </View>
        }
        renderItem={({ item }) => (
          <PostItem item={item} currentUserId={userId ?? ''} initialLiked={item.initial_liked ?? false} initialReposted={item.initial_reposted ?? false} compact />
        )}
        ListEmptyComponent={
          <View className="py-10 items-center">
            <Text className="text-muted-foreground">{error || t('Tag.empty')}</Text>
          </View>
        }
        ListFooterComponent={hasMore ? <TouchableOpacity disabled={loadingMore} onPress={() => void fetchPosts(true)} className="p-4 items-center"><Text className="text-rose-400">{loadingMore ? t('Loading...') : t('Feed.loadMore')}</Text></TouchableOpacity> : null}
      />
    </View>
  );
}
