import { View, Text, FlatList, ActivityIndicator, Image, TouchableOpacity } from 'react-native';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../../../utils/supabase';
import { Link } from 'expo-router';
import { useFocusEffect } from 'expo-router';

export default function NotificationsScreen() {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchNotifications = async () => {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData?.user) {
      setLoading(false);
      return;
    }

    const { data } = await supabase
      .from('notifications')
      .select('*, actor:actor_id(username, avatar_url), post:post_id(id, caption, image_url)')
      .eq('recipient_id', userData.user.id)
      .order('created_at', { ascending: false })
      .limit(30);

    if (data) setNotifications(data);
    setLoading(false);
  };

  useFocusEffect(
    useCallback(() => {
      fetchNotifications();
    }, [])
  );

  const renderItem = ({ item }: { item: any }) => {
    const actor = item.actor || {};
    let message = '';
    
    switch (item.type) {
      case 'like': message = 'liked your post'; break;
      case 'repost': message = 'reposted your post'; break;
      case 'comment': message = 'commented on your post'; break;
      case 'follow': message = 'started following you'; break;
      case 'ask': message = 'sent you an ask'; break;
      default: message = 'interacted with you'; break;
    }

    return (
      <Link href={item.post_id ? `/post/${item.post_id}` : `/profile/${actor.username}`} asChild>
        <TouchableOpacity className="flex-row items-center p-4 border-b border-border bg-background">
          <Image 
            source={{ uri: actor.avatar_url || 'https://via.placeholder.com/150' }}
            className="w-12 h-12 rounded-full mr-3 bg-card"
          />
          <View className="flex-1">
            <Text className="text-foreground text-base">
              <Text className="font-bold">{actor.username || 'Someone'} </Text>
              <Text className="text-muted-foreground">{message}</Text>
            </Text>
            <Text className="text-xs text-muted-foreground mt-1">{new Date(item.created_at).toLocaleDateString()}</Text>
          </View>
        </TouchableOpacity>
      </Link>
    );
  };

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
        data={notifications}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListEmptyComponent={
          <View className="py-10 items-center">
            <Text className="text-muted-foreground">No notifications yet.</Text>
          </View>
        }
      />
    </View>
  );
}
