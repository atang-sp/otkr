import { View, Text, ActivityIndicator, RefreshControl, TouchableOpacity } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useState, useCallback } from 'react';
import { supabase } from '../../../utils/supabase';
import PostItem from '../../../components/PostItem';
import { useFocusEffect } from 'expo-router';
import { useColorScheme } from 'nativewind';

export default function FeedScreen() {
  const { colorScheme } = useColorScheme();
  const [activeTab, setActiveTab] = useState<'forYou' | 'following'>('forYou');
  const [data, setData] = useState<any[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [repostedIds, setRepostedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  const fetchFeed = async () => {
    
    const { data: userData } = await supabase.auth.getUser();
    const currentUserId = userData?.user?.id || null;
    setUserId(currentUserId);

    let mutedTags: string[] = [];
    let blurredTags: string[] = [];
    if (currentUserId) {
      const { data: tagPrefs } = await supabase
        .from('user_tag_prefs')
        .select('tag, action')
        .eq('user_id', currentUserId);
        
      mutedTags = tagPrefs?.filter(p => p.action === 'mute').map(p => p.tag) || [];
      blurredTags = tagPrefs?.filter(p => p.action === 'blur').map(p => p.tag) || [];
    }

    let query = supabase
      .from('posts')
      .select(`
        *,
        profiles:author_id(username, avatar_url),
        answered_asks(id, content, is_anonymous, asker_id)
      `)
      .order('created_at', { ascending: false })
      .limit(30);

    if (mutedTags.length > 0) {
      query = query.not('tags', 'ov', `{${mutedTags.join(',')}}`);
    }


    if (activeTab === 'following' && currentUserId) {
      const { data: follows } = await supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', currentUserId);
      const followingIds = follows?.map(f => f.following_id) || [];
      if (followingIds.length > 0) {
        query = query.in('author_id', followingIds);
      } else {
        setData([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }
    }

    const { data: postsData, error } = await query;
      
    if (postsData && currentUserId) {
      const postIds = postsData.map(p => p.id);
      
      const { data: likesData } = await supabase
        .from('likes')
        .select('post_id')
        .eq('user_id', currentUserId)
        .in('post_id', postIds);
        
      const { data: repostsData } = await supabase
        .from('reposts')
        .select('post_id')
        .eq('user_id', currentUserId)
        .in('post_id', postIds);

      setLikedIds(new Set(likesData?.map(l => l.post_id) || []));
      setRepostedIds(new Set(repostsData?.map(r => r.post_id) || []));
    }

    if (!error && postsData) {
      // Fetch trail posts
      const allTrailIds = new Set<string>();
      postsData.forEach(p => {
        if (p.trail_ids && p.trail_ids.length > 0) {
          p.trail_ids.forEach((id: string) => allTrailIds.add(id));
        }
      });
    
      const trailPostsMap = new Map();
      if (allTrailIds.size > 0) {
        const { data: trails } = await supabase
          .from('posts')
          .select('*, profiles:author_id(username, avatar_url)')
          .in('id', Array.from(allTrailIds));
          
        if (trails) {
          trails.forEach(t => trailPostsMap.set(t.id, t));
        }
      }

      
      const postsWithTrails = postsData.map(p => {
        const hasBlurredTag = p.tags?.some((tag: string) => blurredTags.includes(tag));
        return {
          ...p,
          is_nsfw: p.is_nsfw || hasBlurredTag,
          trail_posts: p.trail_ids?.map((id: string) => trailPostsMap.get(id)).filter(Boolean) || []
        };
      });


      setData(postsWithTrails);
    } else if (error) {
      console.error('Error fetching feed:', error);
    }
    setLoading(false);
    setRefreshing(false);
  };

  useFocusEffect(
    useCallback(() => {
      fetchFeed();
    }, [activeTab])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchFeed();
  }, [activeTab]);

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row w-full h-12 border-b border-border relative z-10">
        <TouchableOpacity 
          className="flex-1 justify-center items-center relative h-full"
          accessibilityRole="tab" accessibilityState={{ selected: activeTab === 'forYou' }}
          onPress={() => { if (activeTab !== 'forYou') { setLoading(true); setActiveTab('forYou'); } }}
        >
          <Text className={`text-base ${activeTab === 'forYou' ? 'text-foreground font-bold' : 'text-muted-foreground font-medium'}`}>For You</Text>
          {activeTab === 'forYou' && <View className="absolute bottom-0 h-1 w-14 bg-rose-500 rounded-full" />}
        </TouchableOpacity>
        <TouchableOpacity 
          className="flex-1 justify-center items-center relative h-full"
          accessibilityRole="tab" accessibilityState={{ selected: activeTab === 'following' }}
          onPress={() => { if (activeTab !== 'following') { setLoading(true); setActiveTab('following'); } }}
        >
          <Text className={`text-base ${activeTab === 'following' ? 'text-foreground font-bold' : 'text-muted-foreground font-medium'}`}>Following</Text>
          {activeTab === 'following' && <View className="absolute bottom-0 h-1 w-14 bg-rose-500 rounded-full" />}
        </TouchableOpacity>
      </View>

      {loading && !refreshing ? (
        <View className="flex-1 justify-center items-center bg-background">
          <ActivityIndicator size="large" color={colorScheme === 'dark' ? '#ffffff' : '#000000'} />
        </View>
      ) : (
        <FlashList
          data={data}
          keyExtractor={(item) => item.id?.toString()}
          renderItem={({ item }) => (
            <PostItem 
              item={item} 
              currentUserId={userId || ''} 
              initialLiked={likedIds.has(item.id)}
              initialReposted={repostedIds.has(item.id)}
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
              <Text className="text-muted-foreground">{activeTab === 'following' ? "You aren't following anyone yet or they haven't posted." : "No posts found."}</Text>
            </View>
          }
          contentContainerStyle={{ paddingBottom: 88 }}
        />
      )}
    </View>
  );
}
