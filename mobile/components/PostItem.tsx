import { View, Text, TouchableOpacity, Pressable, Alert } from 'react-native';
import { Image } from 'expo-image';
import { useState } from 'react';
import * as LucideIcons from 'lucide-react-native';
import { Link, usePathname, useRouter } from 'expo-router';
import { supabase } from '../utils/supabase';

interface PostItemProps {
  item: any;
  currentUserId: string;
  initialLiked: boolean;
  initialReposted: boolean;
  compact?: boolean;
}

export default function PostItem({ item, currentUserId, initialLiked, initialReposted, compact = false }: PostItemProps) {
  const router = useRouter();
  const pathname = usePathname();
  const isDetail = pathname === `/post/${item.id}`;
  const [liked, setLiked] = useState(initialLiked);
  const [likeCount, setLikeCount] = useState(item.likes_count || 0);
  const [reposted, setReposted] = useState(initialReposted);
  const [repostCount, setRepostCount] = useState(item.reposts_count || 0);
  const [revealNsfw, setRevealNsfw] = useState(false);
  
  const profile = item.profiles || {};
  const username = profile.username || 'Anonymous';
  const avatarSource = profile.avatar_url ? { uri: profile.avatar_url } : require('../assets/icon.png');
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

  const handleQuickRepost = async () => {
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

  const showRepostOptions = () => {
    Alert.alert(
      "Repost",
      "Choose an action",
      [
        {
          text: reposted ? "Undo Quick Repost" : "Quick Repost",
          onPress: handleQuickRepost
        },
        {
          text: "Reblog with comment",
          onPress: () => {
            router.push(`/reblog/${item.id}`);
          }
        },
        {
          text: "Cancel",
          style: "cancel"
        }
      ]
    );
  };

  return (
    <View className={compact ? "p-2 mb-2 bg-card rounded-xl" : "flex-row px-4 py-3 border-b border-border bg-background"}>
      {!compact && <Link href={`/profile/${username}`} asChild>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`查看 ${username} 的个人主页`} className="mr-3">
          <Image source={avatarSource} className="w-10 h-10 rounded-full bg-muted" />
        </TouchableOpacity>
      </Link>}
      <View className="flex-1 min-w-0">
      <View className="flex-row justify-between items-center mb-3">
        <Link href={`/profile/${username}`} asChild>
          <TouchableOpacity className="flex-row items-center flex-1">
            {compact && <Image source={avatarSource} className="w-10 h-10 rounded-full mr-3 bg-muted" />}
            <View className="flex-1 min-w-0">
              <Text numberOfLines={1} className="text-base font-bold text-foreground">{username}</Text>
              <Text className="text-xs text-muted-foreground">{date}</Text>
            </View>
          </TouchableOpacity>
        </Link>
        <TouchableOpacity 
          className="w-12 h-12 items-center justify-center"
          accessibilityRole="button" accessibilityLabel="更多动态操作"
          onPress={() => {
            Alert.alert("More Options", "What would you like to do?", [
              { text: "Report Post", style: "destructive", onPress: async () => {
                const { error } = await (supabase as any).from('reports').insert({
                  reporter_id: currentUserId,
                  target_type: 'post',
                  target_id: item.id,
                  reason: 'Inappropriate Content'
                });
                if (!error) Alert.alert("Reported", "The post has been reported.");
                else Alert.alert("Error", "Could not submit report.");
              }},
              { text: "Cancel", style: "cancel" }
            ]);
          }}
        >
          <LucideIcons.MoreHorizontal size={20} color="#9ca3af" />
        </TouchableOpacity>
      </View>
      
      <Pressable disabled={isDetail} accessibilityRole={isDetail ? undefined : 'button'} accessibilityLabel={isDetail ? undefined : '查看动态详情'} onPress={() => router.push(`/post/${item.id}`)}>
      {!compact && item.trail_posts && item.trail_posts.length > 0 && (
        <View className="mb-3">
          {item.trail_posts.map((t: any, i: number) => (
            <View key={t.id} className="mb-2">
              <Link href={`/profile/${t.profiles?.username}`} asChild>
                <TouchableOpacity className="flex-row items-center mb-1">
                  {t.profiles?.avatar_url ? (
                    <Image source={{ uri: t.profiles.avatar_url }} className="w-4 h-4 rounded-full mr-1.5" />
                  ) : (
                    <View className="w-4 h-4 rounded-full bg-rose-500/20 items-center justify-center mr-1.5">
                      <Text className="text-[8px] font-bold text-rose-300">{t.profiles?.username?.[0]?.toUpperCase()}</Text>
                    </View>
                  )}
                  <Text className="font-bold text-[14px] text-foreground">{t.profiles?.username}</Text>
                </TouchableOpacity>
              </Link>
              <View className="pl-3 border-l-2 border-border pb-2">
                <Text className="text-[15px] text-muted-foreground">{t.caption}</Text>
              </View>
            </View>
          ))}
        </View>
      )}

      
      {!!item.title && <Text className="text-lg font-bold text-foreground mb-2">{item.title}</Text>}
      {!!item.caption && <Text className="text-base text-muted-foreground mb-3">{item.caption}</Text>}

      {item.visibility && item.visibility !== 'public' && (
        <View className="flex-row items-center mb-2 bg-muted/50 self-start px-2 py-1 rounded-md">
          {item.visibility === 'mutuals_only' ? (
            <LucideIcons.Users size={12} color="#9ca3af" />
          ) : (
            <LucideIcons.Lock size={12} color="#9ca3af" />
          )}
          <Text className="text-xs text-muted-foreground ml-1 capitalize">{item.visibility.replace('_', ' ')}</Text>
        </View>
      )}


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
            <View key={ask.id} className="bg-card border border-border rounded-xl p-3">
              <View className="flex-row items-center mb-1">
                <Text className="text-xs font-bold text-foreground">
                  {ask.is_anonymous ? "Anonymous" : "User"}
                </Text>
                <Text className="text-xs text-muted-foreground ml-1">asked:</Text>
              </View>
              <Text className="text-sm text-muted-foreground">{ask.content}</Text>
            </View>
          ))}
        </View>
      )}

      
      {item.image_url && (
        <View className={`relative w-full ${compact ? "h-48" : "h-64"} mt-2 mb-3 rounded-lg overflow-hidden bg-card`}>
          <Image 
            source={{ uri: item.compressed_image_url || item.image_url }} 
            className="w-full h-full"
            contentFit="cover"
            blurRadius={item.is_nsfw && !revealNsfw ? 20 : 0}
          />
          {item.is_nsfw && !revealNsfw && (
            <TouchableOpacity 
              className="absolute inset-0 bg-background/70 flex items-center justify-center"
              onPress={(event) => { event.stopPropagation(); setRevealNsfw(true); }}
            >
              <LucideIcons.EyeOff size={32} color="#9ca3af" />
              <Text className="text-muted-foreground font-bold mt-2">Sensitive Content</Text>
              <Text className="text-muted-foreground text-xs mt-1">Tap to reveal</Text>
            </TouchableOpacity>
          )}
        </View>
      )}


      </Pressable>
      <View className="flex-row items-center justify-between mt-1">
        <Link href={`/post/${item.id}`} asChild>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="评论动态" className="flex-1 min-h-12 flex-row items-center">
            <LucideIcons.MessageCircle size={20} color="#9ca3af" />
            <Text className="ml-2 text-sm text-muted-foreground">{item.comments_count > 0 ? item.comments_count : ''}</Text>
          </TouchableOpacity>
        </Link>
        <TouchableOpacity onPress={showRepostOptions} accessibilityRole="button" accessibilityLabel="转发动态" className="flex-1 min-h-12 flex-row items-center justify-center">
          <LucideIcons.Repeat size={20} color={reposted ? "#10b981" : "#9ca3af"} />
          <Text className={`ml-2 text-sm ${reposted ? "text-green-500" : "text-muted-foreground"}`}>{repostCount > 0 ? repostCount : ''}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleLike} accessibilityRole="button" accessibilityLabel={liked ? '取消喜欢' : '喜欢动态'} accessibilityState={{ selected: liked }} className="flex-1 min-h-12 flex-row items-center justify-end">
          <LucideIcons.Heart size={20} color={liked ? "#ef4444" : "#9ca3af"} fill={liked ? "#ef4444" : "none"} />
          <Text className={`ml-2 text-sm ${liked ? "text-red-500" : "text-muted-foreground"}`}>{likeCount > 0 ? likeCount : ''}</Text>
        </TouchableOpacity>
      </View>
      </View>
    </View>
  );
}
