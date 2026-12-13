import { useLanguage } from '../../../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, FlatList, ActivityIndicator, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { useLocalSearchParams, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../../../utils/supabase';
import { formatDate } from '../../../../utils/time';
import PostItem from '../../../../components/PostItem';
import { ContentGate } from '../../../../components/ContentPreferences';
import { useAccountNavigation } from '../../../../components/AccountNavigation';
import { addComment, removeComment, presentPosts, getPostWithAuthor, loadCommentPage, mergeComments, toggleCommentLike as apiToggleCommentLike, loadQuoteReposts, type TimelineCursor } from '@otkr/api';
import type { CommentWithAuthor, PostWithAuthor } from '@otkr/types';
import * as LucideIcons from 'lucide-react-native';

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PostDetail key={id} id={id} />;
}
function PostDetail({ id }: { id: string }) {
  const { t, locale } = useLanguage();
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
  // The drawer provider already tracks the session; asking the auth server on
  // every open would add a round trip per focus.
  const { session } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [replyTarget, setReplyTarget] = useState<{ id: string; username: string } | null>(null);
  const [expandedReplies, setExpandedReplies] = useState<Record<string, CommentWithAuthor[]>>({});
  const [quoteReposts, setQuoteReposts] = useState<PostWithAuthor[]>([]);
  const [likedComments, setLikedComments] = useState<Set<string>>(new Set());
  const [commentLikeCounts, setCommentLikeCounts] = useState<Record<string, number>>({});
  const epoch = useRef(0), historyBusy = useRef(false), sendBusy = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; epoch.current++; }; }, []);

  const reload = useCallback(async () => {
    const ticket = ++epoch.current;
    setLoading(true); setLoadError(false); setCommentsError(false);
    historyBusy.current = false; setHistoryLoading(false);
    try {
      const rawPost = await getPostWithAuthor(supabase, id);
      const displayed = rawPost ? (await presentPosts(supabase, [rawPost as unknown as PostWithAuthor], userId ?? ''))[0] : null;
      if (epoch.current !== ticket) return;
      setPost(displayed);
      if (!displayed) { setComments([]); setExpandedReplies({}); setHasMore(false); return; }
      try {
        const page = await loadCommentPage(supabase, id);
        if (epoch.current !== ticket) return;
        setComments(page.comments); setExpandedReplies({}); setCursor(page.cursor); setHasMore(page.hasMore);
        const counts: Record<string, number> = {};
        for (const c of page.comments) counts[c.id] = c.like_count ?? 0;
        setCommentLikeCounts(counts);
        if (userId) {
          const cIds = page.comments.map(c => c.id);
          if (cIds.length) {
            const { data: myLikes } = await supabase.from('comment_likes').select('comment_id').eq('user_id', userId).in('comment_id', cIds);
            if (epoch.current === ticket && myLikes) setLikedComments(new Set(myLikes.map(r => r.comment_id)));
          }
        }
      } catch { if (epoch.current === ticket) { setCommentsError(true); setComments([]); setCursor(null); setHasMore(false); } }
      try {
        const qr = await loadQuoteReposts(supabase, id, userId ?? '');
        if (epoch.current === ticket) setQuoteReposts(qr.posts);
      } catch { /* ignore */ }
    } catch { if (epoch.current === ticket) { setPost(null); setLoadError(true); } }
    finally { if (epoch.current === ticket) setLoading(false); }
  }, [id, userId]);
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
    const parentId = replyTarget?.id ?? null;
    try {
      const comment = await addComment(supabase, id, draft, parentId);
      if (alive.current) {
        if (parentId) {
          setExpandedReplies(prev => ({ ...prev, [parentId]: [...(prev[parentId] || []), comment] }));
          setComments(prev => prev.map(c => c.id === parentId ? { ...c, reply_count: (c.reply_count || 0) + 1 } : c));
        } else {
          setComments(previous => mergeComments(previous, [comment]));
        }
        setCommentText(previous => previous === draft ? '' : previous);
        setReplyTarget(null);
      }
    } catch { if (alive.current) setActionError(true); }
    finally { sendBusy.current = false; if (alive.current) setSubmitting(false); }
  };
  const loadReplies = async (commentId: string) => {
    try {
      const page = await loadCommentPage(supabase, id, { parentId: commentId, size: 50 });
      if (alive.current) setExpandedReplies(prev => ({ ...prev, [commentId]: page.comments }));
    } catch { /* ignore */ }
  };
  const likeCommentBusy = useRef(false);
  const handleCommentLike = async (commentId: string) => {
    if (!userId || likeCommentBusy.current) return;
    likeCommentBusy.current = true;
    try {
      const { liked } = await apiToggleCommentLike(supabase, commentId);
      if (!alive.current) return;
      setLikedComments(prev => { const next = new Set(prev); liked ? next.add(commentId) : next.delete(commentId); return next; });
      setCommentLikeCounts(prev => ({ ...prev, [commentId]: Math.max(0, (prev[commentId] ?? 0) + (liked ? 1 : -1)) }));
    } catch { /* ignore */ }
    finally { likeCommentBusy.current = false; }
  };
  const deleteComment = (commentId: string, parentCommentId?: string) => Alert.alert(t('Delete comment'), t('Delete this comment?'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Delete'), style: 'destructive', onPress: async () => {
      try {
        await removeComment(supabase, commentId);
        if (!alive.current) return;
        if (parentCommentId) {
          setExpandedReplies(previous => {
            const list = previous[parentCommentId];
            if (!list) return previous;
            const filtered = list.filter(reply => reply.id !== commentId);
            if (filtered.length > 0) return { ...previous, [parentCommentId]: filtered };
            const next = { ...previous };
            delete next[parentCommentId];
            return next;
          });
          setComments(previous => previous.map(row => row.id === parentCommentId
            ? { ...row, reply_count: Math.max(0, (row.reply_count || 0) - 1) }
            : row));
        } else {
          setComments(previous => previous.filter(row => row.id !== commentId));
          setExpandedReplies(previous => {
            if (!(commentId in previous)) return previous;
            const next = { ...previous };
            delete next[commentId];
            return next;
          });
        }
      } catch { if (alive.current) setActionError(true); }
    } },
  ]);
  const retry = <TouchableOpacity accessibilityRole="button" onPress={() => void reload()}><Text className="text-rose-400 p-4">{t('Retry')}</Text></TouchableOpacity>;
  if (loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator size="large" /></View>;
  if (loadError) return <View className="flex-1 bg-background justify-center items-center"><Text className="text-foreground">{t('Loading failed. Please retry.')}</Text>{retry}</View>;
  if (!post) return <View className="flex-1 bg-background justify-center items-center"><Text className="text-foreground">{t('Post not found.')}</Text>{retry}</View>;
  return <ContentGate post={post}><KeyboardAvoidingView className="flex-1 bg-background" behavior="padding" keyboardVerticalOffset={headerHeight}>
    <Stack.Screen options={{ title: t('Post'), headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
    <FlatList testID="comment-history" data={comments} keyExtractor={row => row.id}
      ListHeaderComponent={<View className="mb-4"><PostItem item={post} currentUserId={userId ?? ''} initialLiked={post.initial_liked ?? false} initialReposted={post.initial_reposted ?? false} warningRevealed />
        {quoteReposts.length > 0 && <View className="px-4 mt-4 mb-2"><Text className="text-foreground font-bold text-lg mb-2">{t('Post.quoteReposts', { count: quoteReposts.length })}</Text>{quoteReposts.slice(0, 3).map(qr => <View key={qr.id} className="border border-border rounded-lg mb-2 p-3"><Text className="text-sm font-bold text-foreground">{qr.profiles?.username ?? 'Anonymous'}</Text><Text className="text-sm text-muted-foreground mt-1" numberOfLines={2}>{qr.caption}</Text></View>)}{quoteReposts.length > 3 && <Text className="text-rose-400 text-xs">{t('Post.moreQuoteReposts', { count: quoteReposts.length - 3 })}</Text>}</View>}
        <Text className="text-foreground font-bold text-lg px-4 mt-4 mb-2">{t('Comments')}</Text></View>}
      renderItem={({ item }) => <View className="px-4 py-3 border-b border-border">
        <View className="flex-row items-center mb-1"><Text className="text-sm font-bold text-foreground mr-2">{item.profiles?.username ?? t('Anonymous')}</Text><Text className="text-xs text-muted-foreground">{formatDate(item.created_at, locale)}</Text></View>
        <Text className="text-base text-muted-foreground">{item.content}</Text>
        <View className="flex-row items-center mt-1.5 gap-4">
          {userId && <TouchableOpacity onPress={() => setReplyTarget({ id: item.id, username: item.profiles?.username ?? 'Anonymous' })} className="flex-row items-center"><LucideIcons.Reply size={14} color="#9ca3af" /><Text className="text-xs text-muted-foreground ml-1">{t('Post.reply')}</Text></TouchableOpacity>}
          {userId && <TouchableOpacity onPress={() => void handleCommentLike(item.id)} className="flex-row items-center"><LucideIcons.Heart size={14} color={likedComments.has(item.id) ? "#ef4444" : "#9ca3af"} fill={likedComments.has(item.id) ? "#ef4444" : "none"} />{(commentLikeCounts[item.id] ?? item.like_count ?? 0) > 0 && <Text className={`text-xs ml-1 ${likedComments.has(item.id) ? "text-red-500" : "text-muted-foreground"}`}>{commentLikeCounts[item.id] ?? item.like_count ?? 0}</Text>}</TouchableOpacity>}
          {item.author_id === userId && <TouchableOpacity accessibilityRole="button" onPress={() => deleteComment(item.id)}><Text className="text-red-400 text-xs">{t('Delete comment')}</Text></TouchableOpacity>}
        </View>
        {(item.reply_count > 0 || (expandedReplies[item.id]?.length ?? 0) > 0) && (
          <View className="ml-4 mt-2 border-l-2 border-border pl-3">
            {expandedReplies[item.id]?.length ? expandedReplies[item.id].map(reply => (
              <View key={reply.id} className="py-2">
                <View className="flex-row items-center mb-0.5"><Text className="text-xs font-bold text-foreground mr-2">{reply.profiles?.username ?? t('Anonymous')}</Text><Text className="text-[10px] text-muted-foreground">{formatDate(reply.created_at, locale)}</Text></View>
                <Text className="text-sm text-muted-foreground">{reply.content}</Text>
                {reply.author_id === userId && <TouchableOpacity accessibilityRole="button" onPress={() => deleteComment(reply.id, item.id)}><Text className="text-red-400 text-xs mt-1">{t('Delete comment')}</Text></TouchableOpacity>}
              </View>
            )) : (
              <TouchableOpacity onPress={() => void loadReplies(item.id)}>
                <Text className="text-rose-400 text-xs py-1">{t('Post.showReplies', { count: item.reply_count })}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>}
      ListEmptyComponent={!commentsError ? <View className="px-4 py-8 items-center"><Text className="text-muted-foreground">{t('No comments yet. Be the first to reply!')}</Text></View> : null}
      ListFooterComponent={<View className="items-center p-4">{commentsError && <Text className="text-rose-400">{t('Loading failed. Please retry.')}</Text>}{(hasMore || commentsError) && <TouchableOpacity accessibilityRole="button" disabled={historyLoading} onPress={() => void loadHistory(!cursor)}><Text className="text-rose-400 p-4">{t(historyLoading ? 'Auth.checking' : commentsError ? 'Retry' : 'Feed.loadMore')}</Text></TouchableOpacity>}</View>} />
    {actionError && <Text accessibilityRole="alert" className="text-rose-400 px-4">{t('Operation failed. Please retry.')}</Text>}
    {userId ? <View className="border-t border-border bg-background">
      {replyTarget && <View className="flex-row items-center px-3 pt-2"><Text className="text-xs text-muted-foreground flex-1">{t('Post.replyingTo', { username: replyTarget.username })}</Text><TouchableOpacity onPress={() => setReplyTarget(null)}><LucideIcons.X size={14} color="#9ca3af" /></TouchableOpacity></View>}
      <View className="flex-row items-center p-3"><TextInput testID="comment-input" className="flex-1 bg-card border border-border text-foreground rounded-full px-4 py-2 mr-2" placeholder={replyTarget ? t('Post.replyPlaceholder') : t('Write a comment...')} placeholderTextColor="#71717a" value={commentText} onChangeText={setCommentText} multiline maxLength={500} /><TouchableOpacity accessibilityRole="button" onPress={() => void submitComment()} disabled={submitting || !commentText.trim()} className="px-4 py-2 rounded-full bg-rose-500"><Text className="font-bold text-white">{t('Post')}</Text></TouchableOpacity></View>
    </View> : <View className="p-4 border-t border-border"><Text className="text-muted-foreground">{t('Log in to comment')}</Text></View>}
  </KeyboardAvoidingView></ContentGate>;
}
