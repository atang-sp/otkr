import { View, Text, FlatList, ActivityIndicator, RefreshControl } from 'react-native';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../../utils/supabase';
import PostItem from '../../components/PostItem';
import { useFocusEffect } from 'expo-router';

export default function FeedScreen() {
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

    const { data: postsData, error } = await supabase
      .from('posts')
      .select(`
        *,
        profiles:author_id(username, avatar_url),
        answered_asks(id, content, is_anonymous, asker_id)
      `)
      .order('created_at', { ascending: false })
      .limit(30);
      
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
      setData(postsData);
    } else if (error) {
      console.error('Error fetching feed:', error);
    }
    setLoading(false);
    setRefreshing(false);
  };

  useFocusEffect(
    useCallback(() => {
      fetchFeed();
    }, [])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchFeed();
  }, []);

  if (loading && !refreshing) {
    return (
      <View className="flex-1 justify-center items-center bg-black">
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-black">
      <FlatList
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
            tintColor="#ffffff" 
          />
        }
        ListEmptyComponent={
          <View className="py-10 items-center">
            <Text className="text-gray-400">No posts found.</Text>
          </View>
        }
        contentContainerStyle={{ paddingBottom: 20 }}
      />
    </View>
  );
}
