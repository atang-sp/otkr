import { useLanguage } from '../../components/Language';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, FlatList, Keyboard } from 'react-native';
import { Image } from 'expo-image';
import { Stack, Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { supabase } from '../../utils/supabase';
import PostItem from '../../components/PostItem';
import { searchPosts, searchProfiles, getTrendingTags, loadPostPage, normalizeTags } from '@otkr/api';
import type { PostWithAuthor } from '@otkr/types';
import * as LucideIcons from 'lucide-react-native';
import { localizeRole } from '../../utils/profile-labels';
import { useQuery } from '../../hooks/useQuery';
import { useAccountNavigation } from '../../components/AccountNavigation';

type ProfileResult = { id: string; username: string; avatar_url: string | null; bio: string | null; role: string | null };
type SearchTab = 'posts' | 'people' | 'tags';
type SearchResult =
  | { kind: 'posts'; posts: PostWithAuthor[] }
  | { kind: 'people'; profiles: ProfileResult[] }
  | { kind: 'tags'; matches: string[]; posts: PostWithAuthor[] };

export default function SearchScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  const { session } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [activeTab, setActiveTab] = useState<SearchTab>('posts');

  const trending = useQuery('trending:tags', () => getTrendingTags(supabase), { staleTime: 300_000 });

  async function runSearch(tab: SearchTab, text: string): Promise<SearchResult> {
    const viewerId = userId ?? '';
    if (tab === 'posts') {
      const result = await searchPosts(supabase, text, viewerId);
      return { kind: 'posts', posts: result.posts };
    }
    if (tab === 'people') {
      const result = await searchProfiles(supabase, text);
      return { kind: 'people', profiles: result.users as ProfileResult[] };
    }
    const rawTokens = text.split(/[\s,]+/).map(token => token.replace(/^#+/, '').trim().toLowerCase()).filter(Boolean);
    if (!rawTokens.length) return { kind: 'tags', matches: [], posts: [] };
    const trendingTags = trending.data ?? await getTrendingTags(supabase).catch(() => []);
    const trendingMatches = trendingTags.filter(tag =>
      rawTokens.some(token => tag.toLowerCase().includes(token))
    );
    let validTags: string[] = [];
    try {
      validTags = normalizeTags(rawTokens.join(','));
    } catch {
      validTags = [];
    }

    let foundPosts: PostWithAuthor[] = [];
    if (validTags.length === 1) {
      const page = await loadPostPage(supabase, { viewerId, tag: validTags[0] });
      foundPosts = page.posts;
    }
    if (foundPosts.length === 0) {
      const fallback = await searchPosts(supabase, rawTokens.join(' '), viewerId);
      foundPosts = fallback.posts.filter(post =>
        (post.tags || []).some(tag =>
          rawTokens.some(token => tag.toLowerCase().includes(token))
        )
      );
    }
    const postTags = foundPosts.flatMap(post => post.tags || []).filter(tag =>
      rawTokens.some(token => tag.toLowerCase().includes(token))
    );
    return { kind: 'tags', matches: [...new Set([...trendingMatches, ...postTags])], posts: foundPosts };
  }

  const searched = submitted.length > 0;
  const result = useQuery<SearchResult>(
    searched ? `search:${activeTab}:${submitted}:${userId ?? ''}` : null,
    () => runSearch(activeTab, submitted),
    { staleTime: 60_000 },
  );
  const searchLoading = searched && result.loading;

  const submit = (tabOverride?: SearchTab) => {
    const text = query.trim();
    if (!text) return;
    const target = tabOverride ?? activeTab;
    if (target !== activeTab) setActiveTab(target);
    if (text === submitted && target === activeTab) {
      void result.refresh();
    } else {
      setSubmitted(text);
    }
  };

  const reset = () => {
    setQuery('');
    setSubmitted('');
  };

  const posts = result.data?.kind === 'posts' ? result.data.posts
    : result.data?.kind === 'tags' ? result.data.posts
    : [];
  const profiles = result.data?.kind === 'people' ? result.data.profiles : [];
  const tagMatches = result.data?.kind === 'tags' ? result.data.matches : [];
  const noResults = <View className="py-10 items-center"><Text className="text-muted-foreground">{t('Search.noResults')}</Text></View>;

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
      ) : searched && result.error ? (
        <View className="flex-1 justify-center items-center p-6">
          <Text className="text-muted-foreground mb-4">{t('Mobile.p30')}</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => void result.refresh()} className="p-3">
            <Text className="text-rose-400">{t('Retry')}</Text>
          </TouchableOpacity>
        </View>
      ) : !searched ? (
        <View className="p-4">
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
          ListEmptyComponent={noResults}
        />
      ) : activeTab === 'tags' ? (
        <FlatList
          data={posts}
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
          ListEmptyComponent={tagMatches.length === 0 ? noResults : null}
        />
      ) : (
        <FlatList
          data={posts}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <PostItem item={item} currentUserId={userId || ''} initialLiked={item.initial_liked ?? false} initialReposted={item.initial_reposted ?? false} />
          )}
          ListEmptyComponent={noResults}
        />
      )}
    </View>
  );
}
