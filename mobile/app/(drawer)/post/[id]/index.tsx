import { useLanguage } from '../../../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, FlatList, ActivityIndicator, TextInput, TouchableOpacity, KeyboardAvoidingView, Alert, Modal, ScrollView } from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../../../utils/supabase';
import { formatDate } from '../../../../utils/time';
import PostItem from '../../../../components/PostItem';
import ReportReasonSheet, { type ReportReason } from '../../../../components/ReportReasonSheet';
import { ContentGate } from '../../../../components/ContentPreferences';
import { useAccountNavigation } from '../../../../components/AccountNavigation';
import { addComment, removeComment, presentPosts, getPostWithAuthor, getPostEditHistory, loadCommentPage, mergeComments, submitReport, toggleCommentLike as apiToggleCommentLike, loadQuoteReposts, type TimelineCursor } from '@otkr/api';
import type { CommentWithAuthor, PostWithAuthor } from '@otkr/types';
import * as LucideIcons from 'lucide-react-native';
import { useQuery } from '../../../../hooks/useQuery';
import { useInfiniteQuery } from '../../../../hooks/useInfiniteQuery';
import { peekQuery, setQueryData } from '../../../../utils/query-cache';

type PostState = { post: PostWithAuthor | null; quoteReposts: PostWithAuthor[] };
type CommentLikeState = { liked: boolean; count: number };
const EMPTY_LIKED: Set<string> = new Set();

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PostDetail key={id} id={id} />;
}
function PostDetail({ id }: { id: string }) {
  const { t, locale, errorText } = useLanguage();
  const headerHeight = useHeaderHeight();
  const router = useRouter();
  const [commentText, setCommentText] = useState('');
  const { session } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [replyTarget, setReplyTarget] = useState<{ id: string; username: string } | null>(null);
  const [reportTarget, setReportTarget] = useState<CommentWithAuthor | null>(null);
  const [showAllQuotes, setShowAllQuotes] = useState(false);
  const [historyVisible, setHistoryVisible] = useState(false);
  const [expandedReplies, setExpandedReplies] = useState<Record<string, CommentWithAuthor[]>>({});
  const [likeState, setLikeState] = useState<Record<string, CommentLikeState>>({});
  const likeCommentBusy = useRef(false);
  const reportPending = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const postKey = `post:${id}:${userId ?? ''}`;
  const postQuery = useQuery<PostState>(postKey, async () => {
    const rawPost = await getPostWithAuthor(supabase, id);
    if (!rawPost) return { post: null, quoteReposts: [] };
    const [displayed, quoteReposts] = await Promise.all([
      presentPosts(supabase, [rawPost as unknown as PostWithAuthor], userId ?? '').then(result => result[0] ?? null),
      loadQuoteReposts(supabase, id, userId ?? '').then(result => result.posts).catch(() => []),
    ]);
    if (!displayed) return { post: null, quoteReposts: [] };
    return { post: displayed, quoteReposts };
  }, { staleTime: 30_000 });

  const historyKey = historyVisible ? `post-edit-history:${id}:${userId ?? ''}` : null;
  const historyQuery = useQuery<Awaited<ReturnType<typeof getPostEditHistory>>>(
    historyKey,
    () => getPostEditHistory(supabase, id),
    { staleTime: 60_000 },
  );

  const loadComments = useCallback(async (cursor: TimelineCursor | null) => {
    const page = await loadCommentPage(supabase, id, { after: cursor ?? undefined });
    return { items: page.comments, cursor: page.cursor, hasMore: page.hasMore };
  }, [id]);
  const commentsKey = `post:${id}:${userId ?? ''}:comments`;
  const comments = useInfiniteQuery<CommentWithAuthor, TimelineCursor>(commentsKey, loadComments, { staleTime: 30_000 });
  const { updateAllItems } = comments;

  const loadedIds = comments.items.map(comment => comment.id);
  const likesKey = userId && loadedIds.length ? `post:${id}:${userId}:comment-likes:${loadedIds.join(',')}` : null;
  const likedQuery = useQuery<Set<string>>(likesKey, async () => {
    const { data, error } = await supabase.from('comment_likes').select('comment_id').eq('user_id', userId as string).in('comment_id', loadedIds);
    if (error) throw error;
    return new Set((data ?? []).map(row => row.comment_id));
  }, { staleTime: 60_000 });
  const baseLiked = likedQuery.data ?? EMPTY_LIKED;

  const isLiked = (comment: CommentWithAuthor) => likeState[comment.id]?.liked ?? baseLiked.has(comment.id);
  const likeCount = (comment: CommentWithAuthor) => likeState[comment.id]?.count ?? comment.like_count ?? 0;

  const bumpPostCommentCount = (delta: number) => {
    const current = peekQuery<PostState>(postKey);
    if (!current?.post) return;
    setQueryData(postKey, {
      ...current,
      post: { ...current.post, comments_count: Math.max(0, (current.post.comments_count ?? 0) + delta) },
    });
  };

  const submitComment = async () => {
    if (!commentText.trim() || !userId || submitting) return;
    setSubmitting(true); setActionError(false);
    const draft = commentText;
    const parentId = replyTarget?.id ?? null;
    try {
      const comment = await addComment(supabase, id, draft, parentId);
      if (!alive.current) return;
      if (parentId) {
        setExpandedReplies(previous => ({
          ...previous,
          [parentId]: mergeComments(previous[parentId] ?? [], [comment]),
        }));
        updateAllItems(items => items.map(row => row.id === parentId
          ? { ...row, reply_count: (row.reply_count || 0) + 1 }
          : row));
      } else {
        updateAllItems(items => mergeComments(items, [comment]));
      }
      bumpPostCommentCount(1);
      setCommentText(previous => previous === draft ? '' : previous);
      setReplyTarget(null);
    } catch { if (alive.current) setActionError(true); }
    finally { if (alive.current) setSubmitting(false); }
  };

  const loadReplies = async (commentId: string) => {
    try {
      const page = await loadCommentPage(supabase, id, { parentId: commentId, size: 50 });
      if (alive.current) setExpandedReplies(previous => ({ ...previous, [commentId]: page.comments }));
    } catch { /* ignore */ }
  };

  const handleCommentLike = async (comment: CommentWithAuthor) => {
    if (!userId || likeCommentBusy.current) return;
    likeCommentBusy.current = true;
    const previousEntry = likeState[comment.id];
    const wasLiked = previousEntry?.liked ?? baseLiked.has(comment.id);
    const previousCount = previousEntry?.count ?? comment.like_count ?? 0;
    const nextLiked = !wasLiked;
    setActionError(false);
    setLikeState(previous => ({
      ...previous,
      [comment.id]: { liked: nextLiked, count: Math.max(0, previousCount + (nextLiked ? 1 : -1)) },
    }));
    try {
      const { liked } = await apiToggleCommentLike(supabase, comment.id);
      if (!alive.current) return;
      setLikeState(previous => ({
        ...previous,
        [comment.id]: {
          liked,
          count: Math.max(0, previousCount + (liked ? 1 : 0) - (wasLiked ? 1 : 0)),
        },
      }));
    } catch {
      if (!alive.current) return;
      setLikeState(previous => {
        const next = { ...previous };
        if (previousEntry) next[comment.id] = previousEntry;
        else delete next[comment.id];
        return next;
      });
      setActionError(true);
    }
    finally { likeCommentBusy.current = false; }
  };

  const deleteComment = (commentId: string, parentCommentId?: string) => Alert.alert(t('Delete comment'), t('Delete this comment?'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Delete'), style: 'destructive', onPress: async () => {
      try {
        const removed = comments.items.find(row => row.id === commentId);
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
          updateAllItems(items => items.map(row => row.id === parentCommentId
            ? { ...row, reply_count: Math.max(0, (row.reply_count || 0) - 1) }
            : row));
          bumpPostCommentCount(-1);
        } else {
          updateAllItems(items => items.filter(row => row.id !== commentId));
          setExpandedReplies(previous => {
            if (!(commentId in previous)) return previous;
            const next = { ...previous };
            delete next[commentId];
            return next;
          });
          bumpPostCommentCount(-(1 + (removed?.reply_count || 0)));
        }
      } catch { if (alive.current) setActionError(true); }
    } },
  ]);

  const submitCommentReport = async (comment: CommentWithAuthor, reason: ReportReason) => {
    if (reportPending.current) return;
    reportPending.current = true;
    try {
      await submitReport(supabase, 'comment', comment.id, reason);
      if (alive.current) Alert.alert(t('Reported'), t('Post.commentReported'));
    } catch (error) {
      if (alive.current) Alert.alert(t('Error'), errorText(error));
    } finally {
      reportPending.current = false;
    }
  };

  const reload = () => {
    void postQuery.refresh();
    void comments.refresh();
  };
  const retry = <TouchableOpacity accessibilityRole="button" onPress={reload}><Text className="text-rose-400 p-4">{t('Retry')}</Text></TouchableOpacity>;

  if (postQuery.loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator size="large" /></View>;
  if (postQuery.error) return <View className="flex-1 bg-background justify-center items-center"><Text className="text-foreground">{t('Loading failed. Please retry.')}</Text>{retry}</View>;
  const post = postQuery.data?.post;
  if (!post) return <View className="flex-1 bg-background justify-center items-center"><Text className="text-foreground">{t('Post not found.')}</Text>{retry}</View>;
  const quoteReposts = postQuery.data?.quoteReposts ?? [];
  const commentsError = !!(comments.error || comments.moreError);

  return <ContentGate post={post}><KeyboardAvoidingView className="flex-1 bg-background" behavior="padding" keyboardVerticalOffset={headerHeight}>
    <Stack.Screen options={{ title: t('Post'), headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
    <FlatList testID="comment-history" data={comments.items} keyExtractor={row => row.id}
      ListHeaderComponent={<View className="mb-4"><PostItem item={post} currentUserId={userId ?? ''} initialLiked={post.initial_liked ?? false} initialReposted={post.initial_reposted ?? false} warningRevealed />
        {!!post.edited_at && <TouchableOpacity testID="post-edit-history-open" accessibilityRole="button" onPress={() => setHistoryVisible(true)} className="px-4 pt-2"><Text className="text-xs text-rose-400">{t('Post.editHistory')}</Text></TouchableOpacity>}
        {quoteReposts.length > 0 && <View className="px-4 mt-4 mb-2"><Text className="text-foreground font-bold text-lg mb-2">{t('Post.quoteReposts', { count: quoteReposts.length })}</Text>{(showAllQuotes ? quoteReposts : quoteReposts.slice(0, 3)).map(qr => <TouchableOpacity key={qr.id} testID={`quote-repost-${qr.id}`} accessibilityRole="button" onPress={() => router.push(`/post/${qr.id}`)} className="border border-border rounded-lg mb-2 p-3"><Text className="text-sm font-bold text-foreground">{qr.profiles?.username ?? 'Anonymous'}</Text>{!!qr.caption && <Text className="text-sm text-muted-foreground mt-1" numberOfLines={showAllQuotes ? undefined : 2}>{qr.caption}</Text>}</TouchableOpacity>)}{quoteReposts.length > 3 && !showAllQuotes && <TouchableOpacity testID="quote-reposts-expand" accessibilityRole="button" onPress={() => setShowAllQuotes(true)}><Text className="text-rose-400 text-xs">{t('Post.moreQuoteReposts', { count: quoteReposts.length - 3 })}</Text></TouchableOpacity>}</View>}
        <Text className="text-foreground font-bold text-lg px-4 mt-4 mb-2">{t('Comments')}</Text></View>}
      renderItem={({ item }) => <View className="px-4 py-3 border-b border-border">
        <View className="flex-row items-center mb-1"><Text className="text-sm font-bold text-foreground mr-2">{item.profiles?.username ?? t('Anonymous')}</Text><Text className="text-xs text-muted-foreground">{formatDate(item.created_at, locale)}</Text></View>
        <Text className="text-base text-muted-foreground">{item.content}</Text>
        <View className="flex-row items-center mt-1.5 gap-4">
          {userId && <TouchableOpacity onPress={() => setReplyTarget({ id: item.id, username: item.profiles?.username ?? 'Anonymous' })} className="flex-row items-center"><LucideIcons.Reply size={14} color="#9ca3af" /><Text className="text-xs text-muted-foreground ml-1">{t('Post.reply')}</Text></TouchableOpacity>}
          {userId && <TouchableOpacity onPress={() => void handleCommentLike(item)} className="flex-row items-center"><LucideIcons.Heart size={14} color={isLiked(item) ? "#ef4444" : "#9ca3af"} fill={isLiked(item) ? "#ef4444" : "none"} />{likeCount(item) > 0 && <Text className={`text-xs ml-1 ${isLiked(item) ? "text-red-500" : "text-muted-foreground"}`}>{likeCount(item)}</Text>}</TouchableOpacity>}
          {item.author_id === userId && <TouchableOpacity accessibilityRole="button" onPress={() => deleteComment(item.id)}><Text className="text-red-400 text-xs">{t('Delete comment')}</Text></TouchableOpacity>}
          {userId && item.author_id !== userId && (
            <TouchableOpacity testID={`report-comment-${item.id}`} accessibilityRole="button" accessibilityLabel={t('Post.reportComment')} onPress={() => setReportTarget(item)} className="flex-row items-center">
              <LucideIcons.Flag size={14} color="#9ca3af" />
              <Text className="text-xs text-muted-foreground ml-1">{t('Post.reportComment')}</Text>
            </TouchableOpacity>
          )}
        </View>
        {(item.reply_count > 0 || (expandedReplies[item.id]?.length ?? 0) > 0) && (
          <View className="ml-4 mt-2 border-l-2 border-border pl-3">
            {expandedReplies[item.id]?.length ? expandedReplies[item.id].map(reply => (
              <View key={reply.id} className="py-2">
                <View className="flex-row items-center mb-0.5"><Text className="text-xs font-bold text-foreground mr-2">{reply.profiles?.username ?? t('Anonymous')}</Text><Text className="text-[10px] text-muted-foreground">{formatDate(reply.created_at, locale)}</Text></View>
                <Text className="text-sm text-muted-foreground">{reply.content}</Text>
                {reply.author_id === userId && <TouchableOpacity accessibilityRole="button" onPress={() => deleteComment(reply.id, item.id)}><Text className="text-red-400 text-xs mt-1">{t('Delete comment')}</Text></TouchableOpacity>}
                {userId && reply.author_id !== userId && (
                  <TouchableOpacity testID={`report-reply-${reply.id}`} accessibilityRole="button" accessibilityLabel={t('Post.reportComment')} onPress={() => setReportTarget(reply)}>
                    <Text className="text-xs text-muted-foreground mt-1">{t('Post.reportComment')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )) : (
              <TouchableOpacity onPress={() => void loadReplies(item.id)}>
                <Text className="text-rose-400 text-xs py-1">{t('Post.showReplies', { count: item.reply_count })}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>}
      ListEmptyComponent={comments.loading ? <View className="py-8 items-center"><ActivityIndicator /></View> : !commentsError ? <View className="px-4 py-8 items-center"><Text className="text-muted-foreground">{t('No comments yet. Be the first to reply!')}</Text></View> : null}
      ListFooterComponent={<View className="items-center p-4">{commentsError && <Text className="text-rose-400">{t('Loading failed. Please retry.')}</Text>}{(comments.hasMore || commentsError) && <TouchableOpacity accessibilityRole="button" disabled={comments.loadingMore} onPress={() => commentsError ? void comments.refresh() : void comments.loadMore()}><Text className="text-rose-400 p-4">{t(comments.loadingMore ? 'Auth.checking' : commentsError ? 'Retry' : 'Feed.loadMore')}</Text></TouchableOpacity>}</View>} />
    {actionError && <Text accessibilityRole="alert" className="text-rose-400 px-4">{t('Operation failed. Please retry.')}</Text>}
    {userId ? <View className="border-t border-border bg-background">
      {replyTarget && <View className="flex-row items-center px-3 pt-2"><Text className="text-xs text-muted-foreground flex-1">{t('Post.replyingTo', { username: replyTarget.username })}</Text><TouchableOpacity onPress={() => setReplyTarget(null)}><LucideIcons.X size={14} color="#9ca3af" /></TouchableOpacity></View>}
      <View className="flex-row items-center p-3"><TextInput testID="comment-input" className="flex-1 bg-card border border-border text-foreground rounded-full px-4 py-2 mr-2" placeholder={replyTarget ? t('Post.replyPlaceholder') : t('Write a comment...')} placeholderTextColor="#71717a" value={commentText} onChangeText={setCommentText} multiline maxLength={500} /><TouchableOpacity accessibilityRole="button" onPress={() => void submitComment()} disabled={submitting || !commentText.trim()} className="px-4 py-2 rounded-full bg-rose-500"><Text className="font-bold text-white">{t('Post')}</Text></TouchableOpacity></View>
    </View> : <View className="p-4 border-t border-border"><Text className="text-muted-foreground">{t('Log in to comment')}</Text></View>}
    <ReportReasonSheet
      visible={!!reportTarget}
      title={t('Post.reportComment')}
      message={t('Post.reportCommentReason')}
      onClose={() => setReportTarget(null)}
      onSelect={reason => { if (reportTarget) void submitCommentReport(reportTarget, reason); }}
    />
    <Modal visible={historyVisible} transparent animationType="fade" onRequestClose={() => setHistoryVisible(false)}>
      <View className="flex-1 bg-black/70 justify-center px-4">
        <View testID="post-edit-history-modal" className="bg-background border border-border rounded-2xl p-4" style={{ maxHeight: '70%' }}>
          <View className="flex-row items-center justify-between mb-3">
            <Text className="text-foreground text-lg font-bold">{t('Post.editHistory')}</Text>
            <TouchableOpacity testID="post-edit-history-close" accessibilityRole="button" onPress={() => setHistoryVisible(false)}>
              <Text className="text-rose-400">{t('Close')}</Text>
            </TouchableOpacity>
          </View>
          {historyQuery.loading ? <ActivityIndicator color="#fb7185" /> : historyQuery.error ? (
            <TouchableOpacity accessibilityRole="button" onPress={() => void historyQuery.refresh()} className="py-3">
              <Text className="text-rose-400">{t('Loading failed. Please retry.')} {t('Retry')}</Text>
            </TouchableOpacity>
          ) : !(historyQuery.data?.length) ? (
            <Text className="text-muted-foreground py-3">{t('Post.editHistoryEmpty')}</Text>
          ) : (
            <ScrollView>
              {historyQuery.data!.map((row, index) => (
                <View key={row.id ?? String(index)} testID={`edit-history-row-${index}`} className="border-b border-border py-3">
                  <Text className="text-xs text-muted-foreground mb-1">{formatDate(row.edited_at, locale)}</Text>
                  <Text className="text-sm text-foreground">{row.caption || t('Post.editHistoryNoCaption')}</Text>
                  {(row.tags?.length ?? 0) > 0 && <Text className="text-xs text-rose-400 mt-1">{row.tags.map((tag: string) => `#${tag}`).join(' ')}</Text>}
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  </KeyboardAvoidingView></ContentGate>;
}
