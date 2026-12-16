import { useLanguage } from '../../components/Language';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, FlatList, Keyboard } from 'react-native';
import { Image } from 'expo-image';
import { Stack, Link, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { supabase } from '../../utils/supabase';
import PostItem from '../../components/PostItem';
import { searchPosts, searchProfiles, getTrendingTags, loadPostPage, normalizeTags, type TimelineCursor } from '@otkr/api';
import type { PostWithAuthor } from '@otkr/types';
import * as LucideIcons from 'lucide-react-native';
import { localizeRole } from '../../utils/profile-labels';
import { useQuery } from '../../hooks/useQuery';
import { useInfiniteQuery } from '../../hooks/useInfiniteQuery';
import { useRecentSearches } from '../../hooks/useRecentSearches';
import { useAccountNavigation } from '../../components/AccountNavigation';

type ProfileResult = { id: string; username: string; avatar_url: string | null; bio: string | null; role: string | null };
type SearchTab = 'posts' | 'people' | 'tags';
type TagSearchCursor =
  | { kind: 'tag'; tag: string; before: TimelineCursor }
  | { kind: 'offset'; offset: number };

function searchTokens(text: string) {
  return text.split(/[\s,]+/).map(token => token.replace(/^#+/, '').trim().toLowerCase()).filter(Boolean);
}

export default function SearchScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  const { session } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [activeTab, setActiveTab] = useState<SearchTab>('posts');
  const { searches: recentSearches, add: addRecentSearch, clear: clearRecentSearches } = useRecentSearches(userId);

  const trending = useQuery('trending:tags', () => getTrendingTags(supabase), { staleTime: 300_000 });
  const searched = submitted.length > 0;
  const viewerId = userId ?? '';

  const postSearch = useInfiniteQuery<PostWithAuthor, number>(
    searched && activeTab === 'posts' ? `search:posts:${submitted}:${viewerId}` : null,
    async (offset) => {
      const page = await searchPosts(supabase, submitted, viewerId, { offset: offset ?? 0 });
      return { items: page.posts, cursor: page.hasMore ? page.nextOffset : null, hasMore: page.hasMore };
    },
    { staleTime: 60_000 },
  );

  const peopleSearch = useInfiniteQuery<ProfileResult, number>(
    searched && activeTab === 'people' ? `search:people:${submitted}:${viewerId}` : null,
    async (offset) => {
      const page = await searchProfiles(supabase, submitted, { offset: offset ?? 0 });
      return { items: page.users as ProfileResult[], cursor: page.hasMore ? page.nextOffset : null, hasMore: page.hasMore };
    },
    { staleTime: 60_000 },
  );

  const tagSearch = useInfiniteQuery<PostWithAuthor, TagSearchCursor>(
    searched && activeTab === 'tags' ? `search:tags:${submitted}:${viewerId}` : null,
    async (cursor) => {
      const tokens = searchTokens(submitted);
      if (!tokens.length) return { items: [], cursor: null, hasMore: false };
      if (cursor?.kind === 'offset') {
        const page = await searchPosts(supabase, tokens.join(' '), viewerId, { offset: cursor.offset });
        const items = page.posts.filter(post => (post.tags || []).some(tag => tokens.some(token => tag.toLowerCase().includes(token))));
        return { items, cursor: page.hasMore ? { kind: 'offset', offset: page.nextOffset } : null, hasMore: page.hasMore };
      }
      if (cursor?.kind === 'tag') {
        const page = await loadPostPage(supabase, { viewerId, tag: cursor.tag, before: cursor.before });
        return { items: page.posts, cursor: page.hasMore && page.cursor ? { kind: 'tag', tag: cursor.tag, before: page.cursor } : null, hasMore: page.hasMore };
      }
      let validTags: string[] = [];
      try {
        validTags = normalizeTags(tokens.join(','));
      } catch {
        validTags = [];
      }
      if (validTags.length === 1) {
        const page = await loadPostPage(supabase, { viewerId, tag: validTags[0] });
        return { items: page.posts, cursor: page.hasMore && page.cursor ? { kind: 'tag', tag: validTags[0], before: page.cursor } : null, hasMore: page.hasMore };
      }
      const page = await searchPosts(supabase, tokens.join(' '), viewerId);
      const items = page.posts.filter(post => (post.tags || []).some(tag => tokens.some(token => tag.toLowerCase().includes(token))));
      return { items, cursor: page.hasMore ? { kind: 'offset', offset: page.nextOffset } : null, hasMore: page.hasMore };
    },
    { staleTime: 60_000 },
  );

  const activeLoading = activeTab === 'posts' ? postSearch.loading : activeTab === 'people' ? peopleSearch.loading : tagSearch.loading;
  const searchLoading = searched && activeLoading;
  const activeError = activeTab === 'posts' ? postSearch.error : activeTab === 'people' ? peopleSearch.error : tagSearch.error;
  const refreshActive = () => {
    if (activeTab === 'posts') return postSearch.refresh();
    if (activeTab === 'people') return peopleSearch.refresh();
    return tagSearch.refresh();
  };

  const submit = (tabOverride?: SearchTab) => {
    const text = query.trim();
    if (!text) return;
    void addRecentSearch(text);
    const target = tabOverride ?? activeTab;
    if (target !== activeTab) setActiveTab(target);
    if (text === submitted && target === activeTab) {
      void refreshActive();
    } else {
      setSubmitted(text);
    }
  };

  const reset = () => {
    setQuery('');
    setSubmitted('');
  };

  const profiles = peopleSearch.items;
  const tagMatches = useMemo(() => {
    if (activeTab !== 'tags' || !searched) return [];
    const tokens = searchTokens(submitted);
    if (!tokens.length) return [];
    const trendingMatches = (trending.data ?? []).filter(tag => tokens.some(token => tag.toLowerCase().includes(token)));
    const postTags = tagSearch.items
      .flatMap(post => post.tags || [])
      .filter(tag => tokens.some(token => tag.toLowerCase().includes(token)));
    return [...new Set([...trendingMatches, ...postTags])];
  }, [activeTab, searched, submitted, tagSearch.items, trending.data]);

  const noResults = <View className="py-10 items-center"><Text className="text-muted-foreground">{t('Search.noResults')}</Text></View>;

  const renderFooter = (hasMore: boolean, loadingMore: boolean, moreError: unknown, onLoadMore: () => void, onRetry: () => void) => {
    if (moreError) {
      return (
        <TouchableOpacity accessibilityRole="button" onPress={onRetry} className="p-4 items-center">
          <Text className="text-rose-400">{t('Loading failed. Please retry.')} {t('Retry')}</Text>
        </TouchableOpacity>
      );
    }
    if (!hasMore) return null;
    return (
      <TouchableOpacity accessibilityRole="button" disabled={loadingMore} onPress={onLoadMore} className="p-4 items-center">
        <Text className="text-rose-400">{loadingMore ? t('Loading...') : t('Feed.loadMore')}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t('Search.title') }} />
      <View className="px-4 pt-3 pb-2">
        <View className="flex-row items-center bg-card border border-border rounded-full pl-4 pr-1.5 py-1.5">
          <LucideIcons.Search size={18} color="#9ca3af" />
          <TextInput
            testID="search-input"
            className="flex-1 text-foreground ml-2 text-base"
            placeholder={t('Search.placeholder')}
            placeholderTextColor="#71717a"
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => submit()}
            returnKeyType="search"
            autoCapitalize="none"
          />
          {!!query && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('Post.cancel')} onPress={reset} className="p-1.5">
              <LucideIcons.X size={16} color="#9ca3af" />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            testID="search-submit"
            accessibilityRole="button"
            accessibilityLabel={t('Search.title')}
            disabled={!query.trim() || searchLoading}
            onPress={() => { Keyboard.dismiss(); submit(); }}
            className={`ml-1 px-3.5 py-1.5 rounded-full ${query.trim() ? 'bg-rose-500' : 'bg-muted'}`}
          >
            <Text className={`text-xs font-bold ${query.trim() ? 'text-white' : 'text-muted-foreground'}`}>
              {t('Search.title')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <View className="flex-row border-b border-border">
        {(['posts', 'people', 'tags'] as const).map(tab => (
          <TouchableOpacity
            key={tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === tab }}
            className={`flex-1 py-2.5 items-center border-b-2 ${activeTab === tab ? 'border-rose-500' : 'border-transparent'}`}
            onPress={() => {
              if (tab === activeTab) return;
              setActiveTab(tab);
            }}
          >
            <Text className={`text-sm font-bold ${activeTab === tab ? 'text-foreground' : 'text-muted-foreground'}`}>
              {t(`Search.tab_${tab}`)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {searchLoading ? (
        <View className="flex-1 justify-center items-center"><ActivityIndicator size="large" color="#f43f5e" /></View>
      ) : searched && activeError ? (
        <View className="flex-1 justify-center items-center p-6">
          <Text className="text-muted-foreground mb-4">{t('Mobile.p30')}</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => void refreshActive()} className="p-3">
            <Text className="text-rose-400">{t('Retry')}</Text>
          </TouchableOpacity>
        </View>
      ) : !searched ? (
        <View className="p-4">
          {recentSearches.length > 0 && (
            <View className="mb-5">
              <View className="flex-row items-center justify-between mb-3">
                <Text className="text-foreground font-bold">{t('Search.recent')}</Text>
                <TouchableOpacity testID="search-clear-recent" accessibilityRole="button" onPress={() => void clearRecentSearches()}>
                  <Text className="text-muted-foreground text-xs">{t('Search.clearRecent')}</Text>
                </TouchableOpacity>
              </View>
              <View className="flex-row flex-wrap gap-2">
                {recentSearches.map(term => (
                  <TouchableOpacity
                    key={term}
                    testID={`search-recent-${term}`}
                    accessibilityRole="button"
                    onPress={() => {
                      setQuery(term);
                      setSubmitted(term);
                      void addRecentSearch(term);
                    }}
                    className="px-3 py-1.5 bg-card border border-border rounded-full"
                  >
                    <Text className="text-foreground text-sm">{term}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
          {(trending.data?.length ?? 0) > 0 && <>
            <Text className="text-foreground font-bold mb-3">{t('Search.trending')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {trending.data!.map(tag => (
                <TouchableOpacity key={tag} onPress={() => router.push(`/tag/${encodeURIComponent(tag)}`)} className="px-3 py-1.5 bg-card rounded-full">
                  <Text className="text-rose-400">#{tag}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>}
        </View>
      ) : activeTab === 'people' ? (
        <FlatList
          data={profiles}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <Link href={`/profile/${item.username}`} asChild>
              <TouchableOpacity className="flex-row items-center px-4 py-3 border-b border-border">
                <Image source={item.avatar_url ? { uri: item.avatar_url } : require('../../assets/icon.png')} className="w-12 h-12 rounded-full bg-muted mr-3" />
                <View className="flex-1 min-w-0">
                  <Text numberOfLines={1} className="text-base font-bold text-foreground">{item.username}</Text>
                  {!!item.role && <Text numberOfLines={1} className="text-xs text-rose-400">{localizeRole(t, item.role)}</Text>}
                  {!!item.bio && <Text numberOfLines={2} className="text-sm text-muted-foreground mt-0.5">{item.bio}</Text>}
                </View>
              </TouchableOpacity>
            </Link>
          )}
          ListFooterComponent={renderFooter(peopleSearch.hasMore, peopleSearch.loadingMore, peopleSearch.moreError, () => void peopleSearch.loadMore(), () => void peopleSearch.refresh())}
          ListEmptyComponent={noResults}
        />
      ) : activeTab === 'tags' ? (
        <FlatList
          data={tagSearch.items}
          keyExtractor={item => item.id}
          ListHeaderComponent={tagMatches.length > 0 ? (
            <View className="px-4 pt-3 pb-2 border-b border-border flex-row flex-wrap gap-2">
              {tagMatches.map(tag => (
                <TouchableOpacity
                  key={tag}
                  onPress={() => router.push(`/tag/${encodeURIComponent(tag)}`)}
                  className="px-3 py-1.5 bg-card rounded-full border border-border"
                >
                  <Text className="text-rose-400">#{tag}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          renderItem={({ item }) => (
            <PostItem item={item} currentUserId={userId || ''} initialLiked={item.initial_liked ?? false} initialReposted={item.initial_reposted ?? false} />
          )}
          ListFooterComponent={renderFooter(tagSearch.hasMore, tagSearch.loadingMore, tagSearch.moreError, () => void tagSearch.loadMore(), () => void tagSearch.refresh())}
          ListEmptyComponent={tagMatches.length === 0 ? noResults : null}
        />
      ) : (
        <FlatList
          data={postSearch.items}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <PostItem item={item} currentUserId={userId || ''} initialLiked={item.initial_liked ?? false} initialReposted={item.initial_reposted ?? false} />
          )}
          ListFooterComponent={renderFooter(postSearch.hasMore, postSearch.loadingMore, postSearch.moreError, () => void postSearch.loadMore(), () => void postSearch.refresh())}
          ListEmptyComponent={noResults}
        />
      )}
    </View>
  );
}
