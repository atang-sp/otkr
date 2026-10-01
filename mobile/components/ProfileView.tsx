/* eslint-disable */
import { View, Text, FlatList, ActivityIndicator, Image, TouchableOpacity, Alert } from 'react-native';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../utils/supabase';
import PostItem from './PostItem';
import * as LucideIcons from 'lucide-react-native';
import { MasonryList } from './MasonryList';
import { useRouter, Link } from 'expo-router';

export default function ProfileView({ username, isCurrentUser, currentUserId }: { username: string, isCurrentUser: boolean, currentUserId: string | null }) {
  const [profile, setProfile] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'posts' | 'reposts' | 'likes' | 'bottles'>('posts');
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
    } else if (tab === 'bottles') {
      const { data: userBottles } = await supabase
        .from('user_bottles')
        .select('*, bottle_templates(*)')
        .eq('user_id', profileId);
      
      if (userBottles) setPosts(userBottles);
      else setPosts([]);
      return;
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
      <View className="flex-1 bg-background justify-center items-center">
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  if (!profile) {
    return (
      <View className="flex-1 bg-background justify-center items-center">
        <Text className="text-foreground">Profile not found.</Text>
      </View>
    );
  }

  return (
        <View className="flex-1 bg-background">
      <MasonryList
        key={activeTab}
        data={posts}
        numColumns={activeTab === 'bottles' ? 1 : 2}
        ListHeaderComponent={

          <View className="p-4 border-b border-border">
            <View className="flex-row items-center justify-between mb-4">
              <Image 
                source={{ uri: profile.avatar_url || 'https://via.placeholder.com/150' }}
                className="w-20 h-20 rounded-full bg-card"
              />
              {!isCurrentUser && currentUserId && (
                <View className="flex-row space-x-2">
                  <Link href={`/profile/${username}/ask`} asChild>
                    <TouchableOpacity className="px-4 py-2 rounded-full bg-muted">
                      <Text className="font-bold text-foreground">Ask</Text>
                    </TouchableOpacity>
                  </Link>
                  <TouchableOpacity 
                    className="px-4 py-2 rounded-full bg-muted"
                    onPress={handleMessage}
                  >
                    <Text className="font-bold text-foreground">Message</Text>
                  </TouchableOpacity>
                  <TouchableOpacity 
                    className={`px-4 py-2 rounded-full ${isFollowing ? 'bg-muted' : 'bg-white'}`}
                    onPress={handleFollowToggle}
                  >
                    <Text className={`font-bold ${isFollowing ? 'text-foreground' : 'text-black'}`}>
                      {isFollowing ? 'Following' : 'Follow'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity 
                    className={`px-3 py-2 rounded-full bg-muted`}
                    onPress={handleBlockToggle}
                  >
                    <LucideIcons.HelpCircle size={18} color={isBlocked ? '#ef4444' : '#9ca3af'} />
                  </TouchableOpacity>
                </View>
              )}
            </View>
                        <Text className="text-xl font-bold text-foreground mb-1">{profile.display_name || profile.username}</Text>
            <Text className="text-sm text-muted-foreground mb-3">@{profile.username}</Text>

            <View className="flex-row flex-wrap gap-2 mb-3">
              {!!profile.role && (
                <View className="px-2 py-0.5 rounded-md bg-rose-500/10 border border-rose-500/20">
                  <Text className="text-rose-500 text-xs font-medium">{profile.role}</Text>
                </View>
              )}
              {!!profile.pronouns && (
                <View className="px-2 py-0.5 rounded-md bg-muted">
                  <Text className="text-muted-foreground text-xs font-medium">{profile.pronouns}</Text>
                </View>
              )}
              {!!profile.location_region && (
                <View className="px-2 py-0.5 rounded-md bg-muted">
                  <Text className="text-muted-foreground text-xs font-medium">📍 {profile.location_region}</Text>
                </View>
              )}
              {profile.kinks && profile.kinks.map((kink: string) => (
                <View key={kink} className="px-2 py-0.5 rounded-md bg-indigo-500/10">
                  <Text className="text-indigo-400 text-xs font-medium">{kink}</Text>
                </View>
              ))}
            </View>

            {!!profile.bio && <Text className="text-base text-muted-foreground mb-4">{profile.bio}</Text>}


                        <View className="flex-row border-b border-border">
              {(['posts', 'reposts', 'likes', 'bottles'] as const).map(tab => (

                <TouchableOpacity 
                  key={tab}
                  className={`flex-1 py-3 items-center border-b-2 ${activeTab === tab ? 'border-white' : 'border-transparent'}`}
                  onPress={() => setActiveTab(tab)}
                >
                  <Text className={`font-bold capitalize ${activeTab === tab ? 'text-foreground' : 'text-muted-foreground'}`}>{tab}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        }
        
        renderItem={({ item }) => {
          if (activeTab === 'bottles') {
            const template = item.bottle_templates;
            if (!template) return null;
            return (
              <View className="p-4 border-b border-border bg-background">
                <Text className="text-xl font-bold text-foreground mb-2">{template.title}</Text>
                {!!template.description && <Text className="text-muted-foreground mb-4">{template.description}</Text>}
                
                <View className="bg-card rounded-xl p-4 border border-border">
                  {(template.schema || []).map((sec: any, i: number) => {
                    const key = sec.id || sec.section_name;
                    const options = sec.options || sec.labels || ['Low', 'High'];
                    const currentVal = item.answers?.[key] || 0;
                    return (
                      <View key={i} className="mb-4 last:mb-0">
                        <View className="flex-row justify-between mb-1">
                          <Text className="text-foreground font-medium text-sm">{sec.label || sec.section_name}</Text>
                          <Text style={{ color: item.color_hex || '#9370DB' }} className="text-sm font-bold">{options[currentVal]}</Text>
                        </View>
                        <View className="flex-row justify-between h-2 items-center">
                          {options.map((_: any, idx: number) => (
                            <View 
                              key={idx}
                              className={`flex-1 h-full mx-0.5 rounded-full ${idx <= currentVal ? '' : 'bg-muted'}`}
                              style={idx <= currentVal ? { backgroundColor: item.color_hex || '#9370DB' } : {}}
                            />
                          ))}
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          }
          return (
            <PostItem 
              item={item} 
              currentUserId={currentUserId || ''} 
              initialLiked={false} 
              initialReposted={false} 
              compact={true}
            />
          );
        }}
        ListEmptyComponent={
          <View className="py-10 items-center">
            <Text className="text-muted-foreground">No {activeTab} yet.</Text>
          </View>
        }
      />
    </View>
  );
}
