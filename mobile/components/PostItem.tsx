import { View, Text, TouchableOpacity, Image, Alert } from 'react-native';
import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { supabase } from '../utils/supabase';

interface PostItemProps {
  item: any;
  currentUserId: string;
  initialLiked: boolean;
  initialReposted: boolean;
}

export default function PostItem({ item, currentUserId, initialLiked, initialReposted }: PostItemProps) {
  const [liked, setLiked] = useState(initialLiked);
  const [likeCount, setLikeCount] = useState(item.likes_count || 0);
  const [reposted, setReposted] = useState(initialReposted);
  const [repostCount, setRepostCount] = useState(item.reposts_count || 0);
  
  const profile = item.profiles || {};
  const username = profile.username || 'Anonymous';
  const avatarUrl = profile.avatar_url || 'https://via.placeholder.com/150';
  const date = new Date(item.created_at).toLocaleDateString();

  const handleLike = async () => {
    if (!currentUserId) return;
    const newLiked = !liked;
    setLiked(newLiked);
    setLikeCount((prev: number) => newLiked ? prev + 1 : prev - 1);

    if (newLiked) {
      const { error } = await supabase.from('likes').insert({ post_id: item.id, user_id: currentUserId });
      if (error) {
        setLiked(!newLiked);
        setLikeCount((prev: number) => prev - 1);
      }
    } else {
      const { error } = await supabase.from('likes').delete().eq('post_id', item.id).eq('user_id', currentUserId);
      if (error) {
        setLiked(!newLiked);
        setLikeCount((prev: number) => prev + 1);
      }
    }
  };

  const handleRepost = async () => {
    if (!currentUserId) return;
    const newReposted = !reposted;
    setReposted(newReposted);
    setRepostCount((prev: number) => newReposted ? prev + 1 : prev - 1);

    if (newReposted) {
      const { error } = await supabase.from('reposts').insert({ post_id: item.id, user_id: currentUserId });
      if (error) {
        setReposted(!newReposted);
        setRepostCount((prev: number) => prev - 1);
      }
    } else {
      const { error } = await supabase.from('reposts').delete().eq('post_id', item.id).eq('user_id', currentUserId);
      if (error) {
        setReposted(!newReposted);
        setRepostCount((prev: number) => prev + 1);
      }
    }
  };

  return (
    <View className="p-4 border-b border-zinc-800 bg-black">
      <Link href={`/profile/${username}`} asChild>
        <TouchableOpacity className="flex-row items-center mb-3">
          <Image 
            source={{ uri: avatarUrl }} 
            className="w-10 h-10 rounded-full mr-3 bg-zinc-800"
          />
          <View>
            <Text className="text-base font-bold text-white">{username}</Text>
            <Text className="text-xs text-gray-500">{date}</Text>
          </View>
        </TouchableOpacity>
      </Link>
      
      {!!item.title && <Text className="text-lg font-bold text-white mb-2">{item.title}</Text>}
      {!!item.caption && <Text className="text-base text-gray-300 mb-3">{item.caption}</Text>}

      {item.tags && item.tags.length > 0 && (
        <View className="flex-row flex-wrap gap-1 mb-2">
          {item.tags.map((tag: string) => (
            <Text key={tag} className="text-sm text-rose-400">#{tag}</Text>
          ))}
        </View>
      )}

      {item.answered_asks && item.answered_asks.length > 0 && (
        <View className="mt-1 space-y-2 mb-3">
          {item.answered_asks.map((ask: any) => (
            <View key={ask.id} className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
              <View className="flex-row items-center mb-1">
                <Text className="text-xs font-bold text-white">
                  {ask.is_anonymous ? "Anonymous" : "User"}
                </Text>
                <Text className="text-xs text-gray-400 ml-1">asked:</Text>
              </View>
              <Text className="text-sm text-gray-300">{ask.content}</Text>
            </View>
          ))}
        </View>
      )}

      {item.image_url && (
        <Image 
          source={{ uri: item.compressed_image_url || item.image_url }} 
          className="w-full h-64 rounded-lg mt-2 mb-3 bg-zinc-900"
          resizeMode="cover"
        />
      )}

      <View className="flex-row items-center mt-2 space-x-6">
        <TouchableOpacity onPress={handleLike} className="flex-row items-center">
          <Ionicons name={liked ? "heart" : "heart-outline"} size={20} color={liked ? "#ef4444" : "#9ca3af"} />
          <Text className={`ml-2 text-sm ${liked ? "text-red-500" : "text-gray-400"}`}>{likeCount > 0 ? likeCount : ''}</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={handleRepost} className="flex-row items-center ml-6">
          <Ionicons name={reposted ? "repeat" : "repeat-outline"} size={20} color={reposted ? "#10b981" : "#9ca3af"} />
          <Text className={`ml-2 text-sm ${reposted ? "text-green-500" : "text-gray-400"}`}>{repostCount > 0 ? repostCount : ''}</Text>
        </TouchableOpacity>

        <Link href={`/post/${item.id}`} asChild>
          <TouchableOpacity className="flex-row items-center ml-6">
            <Ionicons name="chatbubble-outline" size={20} color="#9ca3af" />
            <Text className="ml-2 text-sm text-gray-400">{item.comments_count > 0 ? item.comments_count : ''}</Text>
          </TouchableOpacity>
        </Link>
      </View>
    </View>
  );
}
