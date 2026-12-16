import { useLanguage } from '../../../components/Language';
import { View, Text, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useState } from 'react';
import { useLocalSearchParams, Stack } from 'expo-router';
import { supabase } from '../../../utils/supabase';
import PostItem from '../../../components/PostItem';
import { PostList } from '../../../components/PostList';
import { loadPostPage, muteTag, unmuteTag, type TimelineCursor } from '@otkr/api';
import type { PostWithAuthor } from '@otkr/types';
import { useInfiniteQuery } from '../../../hooks/useInfiniteQuery';
import { useFollowedTags } from '../../../hooks/useFollowedTags';
import { useAccountNavigation } from '../../../components/AccountNavigation';
import { useContentPreferences } from '../../../components/ContentPreferences';
import { invalidateQueries } from '../../../utils/query-cache';

export default function TagPage() {
  const { name } = useLocalSearchParams<{ name: string }>();
  let tag = name || '';
  try { tag = decodeURIComponent(tag); } catch { /* Keep the raw param if it was not URI encoded. */ }
  const { t, errorText } = useLanguage();
  const { session } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const normalizedTag = tag.trim().toLowerCase();
  const { prefs, refresh: refreshPreferences } = useContentPreferences();
  const activePref = prefs.find(pref => pref.tag === normalizedTag)?.action ?? null;
  const { tags: followedTags, toggleFollow } = useFollowedTags(userId);
  const followed = followedTags.includes(normalizedTag);
  const [prefSaving, setPrefSaving] = useState(false);
  const [prefError, setPrefError] = useState('');

  const updateTagPref = async (action: 'mute' | 'blur' | null) => {
    if (!userId || !normalizedTag || prefSaving) return;
    setPrefSaving(true);
    setPrefError('');
    try {
      if (action) await muteTag(supabase, userId, normalizedTag, action);
      else await unmuteTag(supabase, userId, normalizedTag);
      if (!await refreshPreferences()) throw new Error('Loading failed. Please retry.');
      invalidateQueries('feed:');
      invalidateQueries('tag:');
      invalidateQueries('post:');
    } catch (error) {
      setPrefError(errorText(error));
    } finally {
      setPrefSaving(false);
    }
  };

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
          <View className="px-4 pt-4 pb-3 border-b border-border">
            <View className="flex-row items-center justify-between">
              <Text className="text-2xl font-bold text-foreground flex-1 mr-2">#{tag}</Text>
              {!!userId && !!normalizedTag && (
                <TouchableOpacity
                  testID="tag-follow"
                  accessibilityRole="button"
                  accessibilityState={{ selected: followed }}
                  onPress={() => void toggleFollow(normalizedTag)}
                  className={`px-3 py-1.5 rounded-full border ${followed ? 'bg-rose-500 border-rose-500' : 'bg-card border-border'}`}
                >
                  <Text className={`text-xs font-bold ${followed ? 'text-white' : 'text-foreground'}`}>{t(followed ? 'Tag.unfollow' : 'Tag.follow')}</Text>
                </TouchableOpacity>
              )}
            </View>
            <Text className="text-sm text-muted-foreground mt-1">{t('Tag.postCount', { count: feed.items.length + (feed.hasMore ? '+' : '') })}</Text>
            {!!userId && !!normalizedTag && (
              <View className="flex-row flex-wrap items-center gap-2 mt-3">
                <TouchableOpacity
                  testID="tag-filter-hide"
                  accessibilityRole="button"
                  disabled={prefSaving}
                  accessibilityState={{ selected: activePref === 'mute' }}
                  onPress={() => void updateTagPref(activePref === 'mute' ? null : 'mute')}
                  className={`px-3 py-1.5 rounded-full border ${activePref === 'mute' ? 'bg-rose-500/20 border-rose-500' : 'bg-card border-border'} ${prefSaving ? 'opacity-60' : ''}`}
                >
                  <Text className={`text-xs font-semibold ${activePref === 'mute' ? 'text-rose-300' : 'text-muted-foreground'}`}>{t('Tag.hide')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="tag-filter-blur"
                  accessibilityRole="button"
                  disabled={prefSaving}
                  accessibilityState={{ selected: activePref === 'blur' }}
                  onPress={() => void updateTagPref(activePref === 'blur' ? null : 'blur')}
                  className={`px-3 py-1.5 rounded-full border ${activePref === 'blur' ? 'bg-amber-500/20 border-amber-500' : 'bg-card border-border'} ${prefSaving ? 'opacity-60' : ''}`}
                >
                  <Text className={`text-xs font-semibold ${activePref === 'blur' ? 'text-amber-300' : 'text-muted-foreground'}`}>{t('Tag.blur')}</Text>
                </TouchableOpacity>
                {!!activePref && (
                  <TouchableOpacity
                    testID="tag-filter-remove"
                    accessibilityRole="button"
                    disabled={prefSaving}
                    onPress={() => void updateTagPref(null)}
                    className="px-3 py-1.5 rounded-full border border-border bg-muted"
                  >
                    <Text className="text-xs font-semibold text-foreground">{t('Tag.unfilter')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            {!!prefError && <Text accessibilityRole="alert" className="text-rose-400 text-xs mt-2">{prefError}</Text>}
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
