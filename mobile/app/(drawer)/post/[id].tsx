import { useLanguage } from '../../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, FlatList, ActivityIndicator, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { useLocalSearchParams, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../../utils/supabase';
import PostItem from '../../../components/PostItem';
import { ContentGate } from '../../../components/ContentPreferences';
import { addComment, removeComment, presentPosts, loadCommentPage, mergeComments, type TimelineCursor } from '@otkr/api';
import type { CommentWithAuthor, PostWithAuthor } from '@otkr/types';

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PostDetail key={id} id={id} />;
}
function PostDetail({ id }: { id: string }) {
  const { t } = useLanguage();
  const headerHeight = useHeaderHeight();
  const [post, setPost] = useState<PostWithAuthor | null>(null);
  const [comments, setComments] = useState<CommentWithAuthor[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [commentsError, setCommentsError] = useState(false);
  const [cursor, setCursor] = useState<TimelineCursor | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState(false);
  const epoch = useRef(0), historyBusy = useRef(false), sendBusy = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; epoch.current++; }; }, []);

  const reload = useCallback(async () => {
    const ticket = ++epoch.current;
    setLoading(true); setLoadError(false); setCommentsError(false);
    historyBusy.current = false; setHistoryLoading(false);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError && authError.name !== 'AuthSessionMissingError') throw authError;
      const { data: rawPost, error } = await supabase.from('posts')
        .select('*, profiles:author_id(username, avatar_url), answered_asks(id, content, is_anonymous, asker_id)').eq('id', id).maybeSingle();
      if (error) throw error;
      const displayed = rawPost ? (await presentPosts(supabase, [rawPost as unknown as PostWithAuthor], user?.id ?? ''))[0] : null;
      if (epoch.current !== ticket) return;
      setUserId(user?.id ?? null); setPost(displayed);
      if (!displayed) { setComments([]); setHasMore(false); return; }
      try {
        const page = await loadCommentPage(supabase, id);
        if (epoch.current !== ticket) return;
        setComments(page.comments); setCursor(page.cursor); setHasMore(page.hasMore);
      } catch { if (epoch.current === ticket) { setCommentsError(true); setComments([]); setCursor(null); setHasMore(false); } }
    } catch { if (epoch.current === ticket) { setPost(null); setLoadError(true); } }
    finally { if (epoch.current === ticket) setLoading(false); }
  }, [id]);
  useFocusEffect(useCallback(() => { void reload(); return () => { epoch.current++; }; }, [reload]));

  const loadHistory = async (restart = false) => {
    if (historyBusy.current) return;
    historyBusy.current = true; setHistoryLoading(true); setCommentsError(false);
    const ticket = epoch.current;
    try {
      const page = await loadCommentPage(supabase, id, { after: restart ? null : cursor });
      if (ticket !== epoch.current) return;
      setComments(previous => mergeComments(restart ? [] : previous, page.comments));
      setCursor(page.cursor); setHasMore(page.hasMore);
    } catch { if (ticket === epoch.current) setCommentsError(true); }
    finally { if (ticket === epoch.current) { historyBusy.current = false; setHistoryLoading(false); } }
  };
  const submitComment = async () => {
    if (!commentText.trim() || !userId || sendBusy.current) return;
    sendBusy.current = true; setSubmitting(true); setActionError(false);
    const draft = commentText;
    try {
      const comment = await addComment(supabase, id, draft);
      if (alive.current) { setComments(previous => mergeComments(previous, [comment])); setCommentText(previous => previous === draft ? '' : previous); }
    } catch { if (alive.current) setActionError(true); }
    finally { sendBusy.current = false; if (alive.current) setSubmitting(false); }
  };
  const deleteComment = (commentId: string) => Alert.alert(t('Delete comment'), t('Delete this comment?'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Delete'), style: 'destructive', onPress: async () => {
      try { await removeComment(supabase, commentId); if (alive.current) setComments(previous => previous.filter(row => row.id !== commentId)); }
      catch { if (alive.current) setActionError(true); }
    } },
  ]);
  const retry = <TouchableOpacity accessibilityRole="button" onPress={() => void reload()}><Text className="text-rose-400 p-4">{t('Retry')}</Text></TouchableOpacity>;
  if (loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator size="large" /></View>;
  if (loadError) return <View className="flex-1 bg-background justify-center items-center"><Text className="text-foreground">{t('Loading failed. Please retry.')}</Text>{retry}</View>;
  if (!post) return <View className="flex-1 bg-background justify-center items-center"><Text className="text-foreground">{t('Post not found.')}</Text>{retry}</View>;
  return <ContentGate post={post}><KeyboardAvoidingView className="flex-1 bg-background" behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={headerHeight}>
    <Stack.Screen options={{ title: t('Post'), headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
    <FlatList testID="comment-history" data={comments} keyExtractor={row => row.id}
      ListHeaderComponent={<View className="mb-4"><PostItem item={post} currentUserId={userId ?? ''} initialLiked={post.initial_liked ?? false} initialReposted={post.initial_reposted ?? false} warningRevealed /><Text className="text-foreground font-bold text-lg px-4 mt-4 mb-2">{t('Comments')}</Text></View>}
      renderItem={({ item }) => <View className="px-4 py-3 border-b border-border"><View className="flex-row items-center mb-1"><Text className="text-sm font-bold text-foreground mr-2">{item.profiles?.username ?? t('Anonymous')}</Text><Text className="text-xs text-muted-foreground">{new Date(item.created_at).toLocaleDateString()}</Text></View><Text className="text-base text-muted-foreground">{item.content}</Text>{item.author_id === userId && <TouchableOpacity accessibilityRole="button" onPress={() => deleteComment(item.id)}><Text className="text-red-400 py-2">{t('Delete comment')}</Text></TouchableOpacity>}</View>}
      ListEmptyComponent={!commentsError ? <View className="px-4 py-8 items-center"><Text className="text-muted-foreground">{t('No comments yet. Be the first to reply!')}</Text></View> : null}
      ListFooterComponent={<View className="items-center p-4">{commentsError && <Text className="text-rose-400">{t('Loading failed. Please retry.')}</Text>}{(hasMore || commentsError) && <TouchableOpacity accessibilityRole="button" disabled={historyLoading} onPress={() => void loadHistory(!cursor)}><Text className="text-rose-400 p-4">{t(historyLoading ? 'Auth.checking' : commentsError ? 'Retry' : 'Feed.loadMore')}</Text></TouchableOpacity>}</View>} />
    {actionError && <Text accessibilityRole="alert" className="text-rose-400 px-4">{t('Operation failed. Please retry.')}</Text>}
    {userId ? <View className="flex-row items-center p-3 border-t border-border bg-background"><TextInput testID="comment-input" className="flex-1 bg-card text-foreground rounded-full px-4 py-2 mr-2" placeholder={t('Write a comment...')} placeholderTextColor="#666" value={commentText} onChangeText={setCommentText} multiline maxLength={500} /><TouchableOpacity accessibilityRole="button" onPress={() => void submitComment()} disabled={submitting || !commentText.trim()} className="px-4 py-2 rounded-full bg-rose-500"><Text className="font-bold text-foreground">{t('Post')}</Text></TouchableOpacity></View> : <View className="p-4 border-t border-border"><Text className="text-muted-foreground">{t('Log in to comment')}</Text></View>}
  </KeyboardAvoidingView></ContentGate>;
}
