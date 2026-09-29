import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, Image } from 'react-native';
import { useEffect, useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

export default function BlocksScreen() {
  const [blocks, setBlocks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    fetchBlocks();
  }, []);

  const fetchBlocks = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data } = await supabase
        .from('blocks')
        .select('*, blocked:blocked_id(id, username, avatar_url, display_name)')
        .eq('blocker_id', user.id);
      if (data) setBlocks(data);
    }
    setLoading(false);
  };

  const handleUnblock = async (blockedId: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await supabase.from('blocks').delete().eq('blocker_id', user.id).eq('blocked_id', blockedId);
      fetchBlocks();
    }
  };

  if (loading) {
    return (
      <View className="flex-1 bg-black justify-center items-center">
        <ActivityIndicator color="white" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-black">
      <View className="flex-row items-center p-4 border-b border-zinc-800 pt-12">
        <TouchableOpacity onPress={() => router.back()} className="mr-4">
          <Ionicons name="arrow-back" size={24} color="#ffffff" />
        </TouchableOpacity>
        <Text className="text-white text-xl font-bold">Blocked Users</Text>
      </View>

      <FlatList
        data={blocks}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <View className="flex-row items-center p-4 border-b border-zinc-800">
            <Image 
              source={{ uri: item.blocked?.avatar_url || 'https://via.placeholder.com/150' }}
              className="w-10 h-10 rounded-full mr-3 bg-zinc-900"
            />
            <View className="flex-1">
              <Text className="text-white font-bold">{item.blocked?.display_name || item.blocked?.username}</Text>
              <Text className="text-gray-500 text-sm">@{item.blocked?.username}</Text>
            </View>
            <TouchableOpacity 
              className="bg-zinc-800 px-3 py-1.5 rounded-full"
              onPress={() => handleUnblock(item.blocked_id)}
            >
              <Text className="text-white font-bold text-sm">Unblock</Text>
            </TouchableOpacity>
          </View>
        )}
        ListEmptyComponent={
          <View className="py-20 items-center">
            <Text className="text-gray-500">No blocked users.</Text>
          </View>
        }
      />
    </View>
  );
}
