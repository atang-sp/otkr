/* eslint-disable */
import { View, Text, FlatList, ActivityIndicator, Image, TouchableOpacity, Alert } from 'react-native';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../utils/supabase';
import PostItem from './PostItem';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, Link } from 'expo-router';

export default function ProfileView({ username, isCurrentUser, currentUserId }: { username: string, isCurrentUser: boolean, currentUserId: string | null }) {
  const [profile, setProfile] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'posts' | 'reposts' | 'likes'>('posts');
  const [isFollowing, setIsFollowing] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const router = useRouter();

  const fetchProfileAndData = useCallback(async () => {
    setLoading(true);

    const { data: profileData } = await supabase
      .from('profiles')
      .select('*')
      .eq('username', username)
      .single();

    if (profileData) {
      setProfile(profileData);

      if (currentUserId && !isCurrentUser) {
        const { data: followData } = await supabase
          .from('follows')
          .select('*')
          .eq('follower_id', currentUserId)
          .eq('following_id', profileData.id);
        setIsFollowing(!!(followData && followData.length > 0));

        const { data: blockData } = await supabase
          .from('blocks')
          .select('*')
          .eq('blocker_id', currentUserId)
          .eq('blocked_id', profileData.id);
        setIsBlocked(!!(blockData && blockData.length > 0));
      }

      await fetchTabData(activeTab, profileData.id);
    }
    setLoading(false);
  }, [username, currentUserId, isCurrentUser, activeTab]);

  const fetchTabData = async (tab: string, profileId: string) => {
    let query = supabase.from('posts').select('*, profiles:author_id(username, avatar_url), answered_asks(id, content, is_anonymous, asker_id)').order('created_at', { ascending: false }).limit(20);

    if (tab === 'posts') {
      query = query.eq('author_id', profileId);
    } else if (tab === 'reposts') {
      const { data: reposts } = await supabase.from('reposts').select('post_id').eq('user_id', profileId);
      const postIds = reposts?.map(r => r.post_id) || [];
      if (postIds.length > 0) {
        query = query.in('id', postIds);
      } else {
        setPosts([]);
        return;
      }
    } else if (tab === 'likes') {
      const { data: likes } = await supabase.from('likes').select('post_id').eq('user_id', profileId);
      const postIds = likes?.map(l => l.post_id) || [];
      if (postIds.length > 0) {
        query = query.in('id', postIds);
      } else {
        setPosts([]);
        return;
      }
    }

    const { data: postsData } = await query;
    if (postsData) setPosts(postsData);
    else setPosts([]);
  };

  useEffect(() => {
    fetchProfileAndData();
  }, [fetchProfileAndData]);

  const handleFollowToggle = async () => {
    if (!currentUserId || !profile) return;
    if (isFollowing) {
      await supabase.from('follows').delete().eq('follower_id', currentUserId).eq('following_id', profile.id);
      setIsFollowing(false);
    } else {
      await supabase.from('follows').insert({ follower_id: currentUserId, following_id: profile.id });
      setIsFollowing(true);
    }
  };

  const handleBlockToggle = async () => {
    if (!currentUserId || !profile) return;
    if (isBlocked) {
      await supabase.from('blocks').delete().eq('blocker_id', currentUserId).eq('blocked_id', profile.id);
      setIsBlocked(false);
    } else {
      Alert.alert('Block User', 'Are you sure you want to block this user?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Block', style: 'destructive', onPress: async () => {
          await supabase.from('blocks').insert({ blocker_id: currentUserId, blocked_id: profile.id });
          setIsBlocked(true);
          setIsFollowing(false);
        }}
      ]);
    }
  };

  const handleMessage = async () => {
    if (!currentUserId || !profile) return;
    
    // Check if conversation exists
    const { data: existing } = await supabase
      .from('conversations')
      .select('id')
      .or(`and(participant1_id.eq.${currentUserId},participant2_id.eq.${profile.id}),and(participant1_id.eq.${profile.id},participant2_id.eq.${currentUserId})`)
      .single();
      
    if (existing) {
      router.push(`/messages/${existing.id}`);
    } else {
      // Create new conversation
      const { data: newConv, error } = await supabase
        .from('conversations')
        .insert({
          participant1_id: currentUserId,
          participant2_id: profile.id,
          updated_at: new Date().toISOString()
        })
        .select('id')
        .single();
        
      if (newConv) {
        router.push(`/messages/${newConv.id}`);
      } else {
        console.error('Failed to create conversation', error);
      }
    }
  };

  if (loading) {
    return (
      <View className="flex-1 bg-black justify-center items-center">
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  if (!profile) {
    return (
      <View className="flex-1 bg-black justify-center items-center">
        <Text className="text-white">Profile not found.</Text>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-black">
      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View className="p-4 border-b border-zinc-800">
            <View className="flex-row items-center justify-between mb-4">
              <Image 
                source={{ uri: profile.avatar_url || 'https://via.placeholder.com/150' }}
                className="w-20 h-20 rounded-full bg-zinc-900"
              />
              {!isCurrentUser && currentUserId && (
                <View className="flex-row space-x-2">
                  <Link href={`/profile/${username}/ask`} asChild>
                    <TouchableOpacity className="px-4 py-2 rounded-full bg-zinc-800">
                      <Text className="font-bold text-white">Ask</Text>
                    </TouchableOpacity>
                  </Link>
                  <TouchableOpacity 
                    className="px-4 py-2 rounded-full bg-zinc-800"
                    onPress={handleMessage}
                  >
                    <Text className="font-bold text-white">Message</Text>
                  </TouchableOpacity>
                  <TouchableOpacity 
                    className={`px-4 py-2 rounded-full ${isFollowing ? 'bg-zinc-800' : 'bg-white'}`}
                    onPress={handleFollowToggle}
                  >
                    <Text className={`font-bold ${isFollowing ? 'text-white' : 'text-black'}`}>
                      {isFollowing ? 'Following' : 'Follow'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity 
                    className={`px-3 py-2 rounded-full bg-zinc-800`}
                    onPress={handleBlockToggle}
                  >
                    <Ionicons name="ban" size={18} color={isBlocked ? '#ef4444' : '#9ca3af'} />
                  </TouchableOpacity>
                </View>
              )}
            </View>
            <Text className="text-xl font-bold text-white mb-1">{profile.display_name || profile.username}</Text>
            <Text className="text-sm text-gray-400 mb-3">@{profile.username}</Text>
            {!!profile.bio && <Text className="text-base text-gray-300 mb-4">{profile.bio}</Text>}

            <View className="flex-row border-b border-zinc-800">
              {(['posts', 'reposts', 'likes'] as const).map(tab => (
                <TouchableOpacity 
                  key={tab}
                  className={`flex-1 py-3 items-center border-b-2 ${activeTab === tab ? 'border-white' : 'border-transparent'}`}
                  onPress={() => setActiveTab(tab)}
                >
                  <Text className={`font-bold capitalize ${activeTab === tab ? 'text-white' : 'text-gray-500'}`}>{tab}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <PostItem 
            item={item} 
            currentUserId={currentUserId || ''} 
            initialLiked={false} // Would ideally check if current user liked it
            initialReposted={false} 
          />
        )}
        ListEmptyComponent={
          <View className="py-10 items-center">
            <Text className="text-gray-500">No {activeTab} yet.</Text>
          </View>
        }
      />
    </View>
  );
}
