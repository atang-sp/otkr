import { View, Text, FlatList, ActivityIndicator, Image, RefreshControl } from 'react-native';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../../utils/supabase';

export default function FeedScreen() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetchFeed();
  }, []);

  const fetchFeed = async () => {
    const { data, error } = await supabase
      .from('posts')
      .select('*, profiles(username, avatar_url)')
      .order('created_at', { ascending: false })
      .limit(20);
      
    if (!error && data) {
      setData(data);
    } else if (error) {
      console.error('Error fetching feed:', error);
    }
    setLoading(false);
    setRefreshing(false);
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchFeed();
  }, []);

  const renderItem = ({ item }: { item: any }) => {
    const profile = item.profiles || {};
    const username = profile.username || 'Anonymous';
    const avatarUrl = profile.avatar_url || 'https://via.placeholder.com/150';
    const date = new Date(item.created_at).toLocaleString();

    return (
      <View className="p-4 border-b border-gray-200 bg-white">
        <View className="flex-row items-center mb-3">
          <Image 
            source={{ uri: avatarUrl }} 
            className="w-10 h-10 rounded-full mr-3"
            style={{ width: 40, height: 40, borderRadius: 20 }}
          />
          <View>
            <Text className="text-base font-bold text-black">{username}</Text>
            <Text className="text-xs text-gray-500">{date}</Text>
          </View>
        </View>
        
        {item.title ? <Text className="text-lg font-bold text-black mb-1">{item.title}</Text> : null}
        
        <Text className="text-base text-gray-800 mb-3">{item.content || ""}</Text>
        
        {item.image_url && (
          <Image 
            source={{ uri: item.image_url }} 
            className="w-full h-48 rounded-lg mt-2 mb-2"
            resizeMode="cover"
            style={{ width: '100%', height: 200, borderRadius: 8 }}
          />
        )}
      </View>
    );
  };

  if (loading && !refreshing) {
    return (
      <View className="flex-1 justify-center items-center bg-white">
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-gray-100">
      <FlatList
        data={data}
        keyExtractor={(item) => item.id?.toString()}
        renderItem={renderItem}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={
          <View className="py-10 items-center">
            <Text className="text-gray-500">No posts found.</Text>
          </View>
        }
        contentContainerStyle={{ paddingBottom: 20 }}
      />
    </View>
  );
}
