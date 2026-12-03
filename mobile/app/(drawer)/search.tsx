import { useLanguage } from '../../components/Language';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, FlatList, Keyboard } from 'react-native';
import { Image } from 'expo-image';
import { Stack, Link, useRouter } from 'expo-router';
import { useState, useCallback, useRef } from 'react';
import { supabase } from '../../utils/supabase';
import PostItem from '../../components/PostItem';
import { searchPosts, searchProfiles, getTrendingTags, loadPostPage, normalizeTags } from '@otkr/api';
import type { PostWithAuthor } from '@otkr/types';
import * as LucideIcons from 'lucide-react-native';
import { useFocusEffect } from 'expo-router';
import { localizeRole } from '../../utils/profile-labels';

type ProfileResult = { id: string; username: string; avatar_url: string | null; bio: string | null; role: string | null };
type SearchTab = 'posts' | 'people' | 'tags';

export default function SearchScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SearchTab>('posts');
  const [posts, setPosts] = useState<PostWithAuthor[]>([]);
  const [profiles, setProfiles] = useState<ProfileResult[]>([]);
  const [tagMatches, setTagMatches] = useState<string[]>([]);
  const [tagPosts, setTagPosts] = useState<PostWithAuthor[]>([]);
  const [trending, setTrending] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const requestId = useRef(0);

  useFocusEffect(useCallback(() => {
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      setUserId(user?.id ?? null);
      try { setTrending(await getTrendingTags(supabase)); } catch { /* ignore */ }
    })();
  }, []));

  const resetResults = useCallback(() => {
    requestId.current++;
    setLoading(false);
    setSearched(false);
    setPosts([]);
    setProfiles([]);
    setTagMatches([]);
    setTagPosts([]);
  }, []);

  const doSearch = useCallback(async (tabOverride?: SearchTab) => {
    const q = query.trim();
    if (!q) return;
    const targetTab = tabOverride ?? activeTab;
    const request = ++requestId.current;
    setLoading(true); setSearched(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (request !== requestId.current) return;
      const viewerId = user?.id ?? '';
      setUserId(user?.id ?? null);
      if (targetTab === 'posts') {
        const result = await searchPosts(supabase, q, viewerId);
        if (request !== requestId.current) return;
        setPosts(result.posts);
      } else if (targetTab === 'people') {
        const result = await searchProfiles(supabase, q);
        if (request !== requestId.current) return;
        setProfiles(result.users);
      } else {
        const rawTokens = q.split(/[\s,]+/).map(token => token.replace(/^#+/, '').trim().toLowerCase()).filter(Boolean);
        if (!rawTokens.length) {
          setTagMatches([]);
          setTagPosts([]);
          return;
        }
        const trendingMatches = trending.filter(tag =>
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
          if (request !== requestId.current) return;
          foundPosts = page.posts;
        }
        if (foundPosts.length === 0) {
          const fallback = await searchPosts(supabase, rawTokens.join(' '), viewerId);
          if (request !== requestId.current) return;
          foundPosts = fallback.posts.filter(post =>
            (post.tags || []).some(tag =>
              rawTokens.some(token => tag.toLowerCase().includes(token))
            )
          );
        }
        const postTags = foundPosts.flatMap(post => post.tags || []).filter(tag =>
          rawTokens.some(token => tag.toLowerCase().includes(token))
        );
        setTagMatches([...new Set([...trendingMatches, ...postTags])]);
        setTagPosts(foundPosts);
      }
    } catch {
      if (request !== requestId.current) return;
      if (targetTab === 'posts') setPosts([]);
      else if (targetTab === 'people') setProfiles([]);
      else {
        setTagMatches([]);
        setTagPosts([]);
      }
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [query, activeTab, trending]);

  const handleQueryChange = (text: string) => {
    setQuery(text);
    if (!text.trim()) {
      resetResults();
    }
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
            onChangeText={handleQueryChange}
            onSubmitEditing={() => void doSearch()}
            returnKeyType="search"
            autoCapitalize="none"
          />
          {!!query && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('Post.cancel')} onPress={() => { setQuery(''); resetResults(); }} className="p-1.5">
              <LucideIcons.X size={16} color="#9ca3af" />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            testID="search-submit"
            accessibilityRole="button"
            accessibilityLabel={t('Search.title')}
            disabled={!query.trim() || loading}
            onPress={() => { Keyboard.dismiss(); void doSearch(); }}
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
              if (searched && query.trim()) {
                void doSearch(tab);
              } else {
                setSearched(false);
              }
            }}
          >
            <Text className={`text-sm font-bold ${activeTab === tab ? 'text-foreground' : 'text-muted-foreground'}`}>
              {t(`Search.tab_${tab}`)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <View className="flex-1 justify-center items-center"><ActivityIndicator size="large" color="#f43f5e" /></View>
      ) : !searched ? (
        <View className="p-4">
          {trending.length > 0 && <>
            <Text className="text-foreground font-bold mb-3">{t('Search.trending')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {trending.map(tag => (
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
          ListEmptyComponent={<View className="py-10 items-center"><Text className="text-muted-foreground">{t('Search.noResults')}</Text></View>}
        />
      ) : activeTab === 'tags' ? (
        <FlatList
          data={tagPosts}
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
          ListEmptyComponent={tagMatches.length === 0 ? <View className="py-10 items-center"><Text className="text-muted-foreground">{t('Search.noResults')}</Text></View> : null}
        />
      ) : (
        <FlatList
          data={posts}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <PostItem item={item} currentUserId={userId || ''} initialLiked={item.initial_liked ?? false} initialReposted={item.initial_reposted ?? false} />
          )}
          ListEmptyComponent={<View className="py-10 items-center"><Text className="text-muted-foreground">{t('Search.noResults')}</Text></View>}
        />
      )}
    </View>
  );
}
