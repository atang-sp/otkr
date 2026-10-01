import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, Image } from 'react-native';
import { useEffect, useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useRouter } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';
import { getBlocks, unblockUser } from '@otkr/api';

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
      try {
        const data = await getBlocks(supabase, user.id);
        if (data) setBlocks(data);
      } catch (error) {
        console.error(error);
      }
    }
    setLoading(false);
  };

  const handleUnblock = async (blockedId: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      try {
        await unblockUser(supabase, user.id, blockedId);
        fetchBlocks();
      } catch (error) {
        console.error(error);
      }
    }
  };

  if (loading) {
    return (
      <View className="flex-1 bg-background justify-center items-center">
        <ActivityIndicator color="white" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center p-4 border-b border-border pt-12">
        <TouchableOpacity onPress={() => router.back()} className="mr-4">
          <LucideIcons.ArrowLeft size={24} color="#ffffff" />
        </TouchableOpacity>
        <Text className="text-foreground text-xl font-bold">Blocked Users</Text>
      </View>

      <FlatList
        data={blocks}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <View className="flex-row items-center p-4 border-b border-border">
            <Image 
              source={{ uri: item.blocked?.avatar_url || 'https://via.placeholder.com/150' }}
              className="w-10 h-10 rounded-full mr-3 bg-card"
            />
            <View className="flex-1">
              <Text className="text-foreground font-bold">{item.blocked?.display_name || item.blocked?.username}</Text>
              <Text className="text-muted-foreground text-sm">@{item.blocked?.username}</Text>
            </View>
            <TouchableOpacity 
              className="bg-muted px-3 py-1.5 rounded-full"
              onPress={() => handleUnblock(item.blocked_id)}
            >
              <Text className="text-foreground font-bold text-sm">Unblock</Text>
            </TouchableOpacity>
          </View>
        )}
        ListEmptyComponent={
          <View className="py-20 items-center">
            <Text className="text-muted-foreground">No blocked users.</Text>
          </View>
        }
      />
    </View>
  );
}
