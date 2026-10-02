import { useHeaderHeight } from 'expo-router/react-navigation';
/* eslint-disable */
import { View, Text, FlatList, ActivityIndicator, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform } from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { supabase } from '../../../utils/supabase';
import PostItem from '../../../components/PostItem';

export default function PostScreen() {
  const { id: idParam } = useLocalSearchParams();
  const id = idParam as string;
  const headerHeight = useHeaderHeight();
  const router = useRouter();
  const [post, setPost] = useState<any>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [liked, setLiked] = useState(false);
  const [reposted, setReposted] = useState(false);

  useEffect(() => {
    fetchPostAndComments();
  }, [id]);

  const fetchPostAndComments = async () => {
    const { data: userData } = await supabase.auth.getUser();
    const currentUserId = userData?.user?.id || null;
    setUserId(currentUserId);

    // Fetch Post
    const { data: postData } = await supabase
      .from('posts')
      .select('*, profiles:author_id(username, avatar_url), answered_asks(id, content, is_anonymous, asker_id)')
      .eq('id', id as string)
      .single();

    if (postData) {
      setPost(postData);
      
      if (currentUserId) {
        const { data: likesData } = await supabase
          .from('likes')
          .select('post_id')
          .eq('user_id', currentUserId)
          .eq('post_id', id);
          
        const { data: repostsData } = await supabase
          .from('reposts')
          .select('post_id')
          .eq('user_id', currentUserId)
          .eq('post_id', id);

        setLiked(!!(likesData && likesData.length > 0));
        setReposted(!!(repostsData && repostsData.length > 0));
      }
    }

    // Fetch Comments
    const { data: commentsData } = await supabase
      .from('comments')
      .select('*, profiles:author_id(username, avatar_url)')
      .eq('post_id', id)
      .order('created_at', { ascending: true });

    if (commentsData) {
      setComments(commentsData);
    }
    
    setLoading(false);
  };

  const handlePostComment = async () => {
    if (!commentText.trim() || !userId) return;
    setSubmitting(true);
    
    const { data, error } = await supabase
      .from('comments')
      .insert({
        post_id: id,
        author_id: userId,
        content: commentText.trim()
      })
      .select('*, profiles:author_id(username, avatar_url)')
      .single();

    if (data && !error) {
      setComments([...comments, data]);
      setCommentText('');
    }
    setSubmitting(false);
  };

  if (loading) {
    return (
      <View className="flex-1 bg-background justify-center items-center">
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  if (!post) {
    return (
      <View className="flex-1 bg-background justify-center items-center">
        <Text className="text-foreground">Post not found.</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView 
      className="flex-1 bg-background"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={headerHeight}
    >
      <Stack.Screen options={{ title: 'Post', headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
      <FlatList
        data={comments}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View className="mb-4">
            <PostItem 
              item={post} 
              currentUserId={userId || ''} 
              initialLiked={liked} 
              initialReposted={reposted} 
            />
            <Text className="text-foreground font-bold text-lg px-4 mt-4 mb-2">Comments</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View className="px-4 py-3 border-b border-border">
            <View className="flex-row items-center mb-1">
              <Text className="text-sm font-bold text-foreground mr-2">{item.profiles?.username || 'Anonymous'}</Text>
              <Text className="text-xs text-muted-foreground">{new Date(item.created_at).toLocaleDateString()}</Text>
            </View>
            <Text className="text-base text-muted-foreground">{item.content}</Text>
          </View>
        )}
        ListEmptyComponent={
          <View className="px-4 py-8 items-center">
            <Text className="text-muted-foreground">No comments yet. Be the first to reply!</Text>
          </View>
        }
      />
      
      {/* Comment Input */}
      {userId ? (
        <View className="flex-row items-center p-3 border-t border-border bg-background">
          <TextInput
            className="flex-1 bg-card text-foreground rounded-full px-4 py-2 mr-2"
            placeholder="Write a comment..."
            placeholderTextColor="#666"
            value={commentText}
            onChangeText={setCommentText}
            multiline
          />
          <TouchableOpacity 
            onPress={handlePostComment}
            disabled={submitting || !commentText.trim()}
            className={`px-4 py-2 rounded-full ${commentText.trim() ? 'bg-rose-500' : 'bg-muted'}`}
          >
            <Text className={`font-bold ${commentText.trim() ? 'text-foreground' : 'text-muted-foreground'}`}>Post</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View className="p-4 border-t border-border bg-background items-center">
          <Text className="text-muted-foreground">Log in to comment</Text>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
