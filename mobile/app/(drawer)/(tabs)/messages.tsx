import { View, Text, FlatList, ActivityIndicator, Image, TouchableOpacity } from 'react-native';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../../../utils/supabase';
import { Link, useFocusEffect } from 'expo-router';

export default function MessagesScreen() {
  const [conversations, setConversations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);

  const fetchConversations = async () => {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData?.user) {
      setLoading(false);
      return;
    }
    setUserId(userData.user.id);

    const { data } = await supabase
      .from('conversations')
      .select('*, participant1:participant1_id(username, avatar_url), participant2:participant2_id(username, avatar_url)')
      .or(`participant1_id.eq.${userData.user.id},participant2_id.eq.${userData.user.id}`)
      .order('updated_at', { ascending: false });

    if (data) setConversations(data);
    setLoading(false);
  };

  useFocusEffect(
    useCallback(() => {
      fetchConversations();
    }, [])
  );

  if (loading) {
    return (
      <View className="flex-1 bg-background justify-center items-center">
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={conversations}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const otherUser = item.participant1_id === userId ? item.participant2 : item.participant1;
          return (
            <Link href={`/messages/${item.id}`} asChild>
              <TouchableOpacity className="flex-row items-center p-4 border-b border-border bg-background">
                <Image 
                  source={{ uri: otherUser?.avatar_url || 'https://via.placeholder.com/150' }}
                  className="w-12 h-12 rounded-full mr-3 bg-card"
                />
                <View className="flex-1">
                  <Text className="text-foreground text-base font-bold">{otherUser?.username || 'Unknown User'}</Text>
                  {item.last_message_content && (
                    <Text className="text-muted-foreground mt-1" numberOfLines={1}>{item.last_message_content}</Text>
                  )}
                </View>
              </TouchableOpacity>
            </Link>
          );
        }}
        ListEmptyComponent={
          <View className="py-10 items-center">
            <Text className="text-muted-foreground">No messages yet.</Text>
          </View>
        }
      />
    </View>
  );
}
