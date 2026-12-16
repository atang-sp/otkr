import { useLanguage } from './Language';
import { View, Text, TouchableOpacity, Pressable, Alert } from 'react-native';
import { Image } from 'expo-image';
import { PostGallery } from './PostGallery';
import { useRef, useState } from 'react';
import * as LucideIcons from 'lucide-react-native';
import { Link, usePathname, useRouter } from 'expo-router';
import { supabase } from '../utils/supabase';

import { useContentDecision } from './ContentPreferences';
import { serverOperation } from '../utils/server';
import { formatRelativeTime } from '../utils/time';
import MarkdownContent from './MarkdownContent';
import { useAccountNavigation } from './AccountNavigation';
import { RequestOutcomeUnknownError, getPostMediaItems, toggleLike as apiToggleLike, toggleRepost as apiToggleRepost, toggleBookmark as apiToggleBookmark, submitReport, blockUser } from '@otkr/api';
import { postShareUrl } from '../utils/share-links';
import { copyShareLink, shareContent } from '../utils/share';
import type { PostWithAuthor, TrailPost } from '@otkr/types';
import PreferenceBottleGrid from './PreferenceBottleGrid';
import ActionSheet, { type ActionSheetOption } from './ActionSheet';
import { invalidatePostCaches } from '../utils/query-cache';
import { bottleAnswers, bottleCompatibility, bottleSections, bottleText, shouldLocalizeBottleTemplate } from '../utils/preference-bottles';

interface PostItemProps {
  item: PostWithAuthor;
  currentUserId: string;
  initialLiked: boolean;
  initialReposted: boolean;
  compact?: boolean;
  onDeleted?: () => void;
  warningRevealed?: boolean;
}

function PostItemContent({ item, currentUserId, initialLiked, initialReposted, compact = false, onDeleted, warningRevealed = false }: PostItemProps) {
  const { t, locale, errorText } = useLanguage();
  const { profile: viewer } = useAccountNavigation();
  const router = useRouter();
  const pathname = usePathname();
  const isDetail = pathname === `/post/${item.id}`;
  const [liked, setLiked] = useState(initialLiked);
  const [likeCount, setLikeCount] = useState(item.likes_count || 0);
  const [reposted, setReposted] = useState(initialReposted);
  const [repostCount, setRepostCount] = useState(item.reposts_count || 0);
  const [bookmarked, setBookmarked] = useState(item.initial_bookmarked ?? false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<'unknown' | 'failed' | null>(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [menuEditWindow, setMenuEditWindow] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const { loaded, decision, token } = useContentDecision(item);
  const likePending = useRef(false);
  const repostPending = useRef(false);
  const bookmarkPending = useRef(false);
  const reportPending = useRef(false);
  const deletePendingRef = useRef(false);

  const hiddenByWarning = decision === 'blur' && revealed !== token && !warningRevealed;

  const profile = item.profiles;
  const username = profile?.username || 'Anonymous';
  const avatarSource = profile?.avatar_url ? { uri: profile.avatar_url } : require('../assets/icon.png');
  const date = formatRelativeTime(item.created_at, t, locale);
  const isEdited = !!item.edited_at;

  const handleLike = async () => {
    if (!currentUserId || likePending.current) return;
    likePending.current = true;
    const wasLiked = liked;
    const previousCount = likeCount;
    const nextLiked = !wasLiked;
    setLiked(nextLiked);
    setLikeCount(Math.max(0, previousCount + (nextLiked ? 1 : -1)));
    try {
      const { liked: nowLiked } = await apiToggleLike(supabase, item.id);
      if (nowLiked !== nextLiked) {
        setLiked(nowLiked);
        setLikeCount(Math.max(0, previousCount + (nowLiked ? 1 : 0) - (wasLiked ? 1 : 0)));
      }
    } catch (error) {
      setLiked(wasLiked);
      setLikeCount(previousCount);
      Alert.alert(t("Error"), errorText(error));
    } finally { likePending.current = false; }
  };
  const handleQuickRepost = async () => {
    if (!currentUserId || repostPending.current) return;
    repostPending.current = true;
    const wasReposted = reposted;
    const previousCount = repostCount;
    const nextReposted = !wasReposted;
    setReposted(nextReposted);
    setRepostCount(Math.max(0, previousCount + (nextReposted ? 1 : -1)));
    try {
      const { reposted: nowReposted } = await apiToggleRepost(supabase, item.id);
      if (nowReposted !== nextReposted) {
        setReposted(nowReposted);
        setRepostCount(Math.max(0, previousCount + (nowReposted ? 1 : 0) - (wasReposted ? 1 : 0)));
      }
      invalidatePostCaches();
    } catch (error) {
      setReposted(wasReposted);
      setRepostCount(previousCount);
      Alert.alert(t("Error"), errorText(error));
    } finally { repostPending.current = false; }
  };
  const handleBookmark = async () => {
    if (!currentUserId || bookmarkPending.current) return;
    bookmarkPending.current = true;
    const wasBookmarked = bookmarked;
    const nextBookmarked = !wasBookmarked;
    setBookmarked(nextBookmarked);
    try {
      const { bookmarked: now } = await apiToggleBookmark(supabase, item.id);
      setBookmarked(now);
    } catch (error) {
      setBookmarked(wasBookmarked);
      Alert.alert(t("Error"), errorText(error));
    } finally { bookmarkPending.current = false; }
  };
  const handleDelete = async () => {
    if (deletePendingRef.current || deletePending) return;
    deletePendingRef.current = true; setDeletePending(true); setDeleteError(null);
    try {
      await serverOperation(`/api/posts/${item.id}`, { method: 'DELETE', trackOutcome: true });
      invalidatePostCaches();
      if (isDetail) router.dismissTo('/(drawer)/(tabs)');
      else onDeleted?.();
    } catch (error) { setDeleteError(error instanceof RequestOutcomeUnknownError ? 'unknown' : 'failed'); }
    finally { deletePendingRef.current = false; setDeletePending(false); }
  };
  const submitPostReport = async (reason: string) => {
    if (reportPending.current) return;
    reportPending.current = true;
    try {
      await submitReport(supabase, 'post', item.id, reason);
      Alert.alert(t("Reported"), t("The post has been reported."));
    } catch (error) {
      Alert.alert(t("Error"), errorText(error));
    } finally { reportPending.current = false; }
  };
  const handleSharePost = async () => {
    const url = postShareUrl(item.id);
    const outcome = await shareContent({
      title: t('Share.post'),
      message: t('Share.postMessage', { username, url }),
      url,
    });
    if (outcome === 'copied') Alert.alert(t('Share.linkCopiedTitle'), url);
    else if (outcome === 'failed') Alert.alert(t('Error'), t('Share.shareFailed'));
  };
  const handleCopyPostLink = async () => {
    const url = postShareUrl(item.id);
    if (await copyShareLink(url)) Alert.alert(t('Share.linkCopiedTitle'), url);
    else Alert.alert(t('Error'), t('Parity.copyFailed'));
  };
  const handleBlockAuthor = () => {
    if (!currentUserId || currentUserId === item.author_id) return;
    Alert.alert(t('Block User'), t('Block this user? Manage blocked users in Settings.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Block'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await blockUser(supabase, currentUserId, item.author_id);
              invalidatePostCaches();
              if (isDetail) router.dismissTo('/(drawer)/(tabs)');
              else onDeleted?.();
            } catch (error) {
              Alert.alert(t('Error'), errorText(error));
            }
          })();
        },
      },
    ]);
  };
  const menuOptions: ActionSheetOption[] = [
    ...(currentUserId === item.author_id
      ? [
          ...(menuEditWindow ? [{ text: t("Post.edit"), onPress: () => router.push(`/post/${item.id}/edit`) }] : []),
          {
            text: t("Delete Post"),
            destructive: true,
            onPress: () => Alert.alert(t("Delete Post"), t("Delete this post? This cannot be undone."), [
              { text: t("Cancel"), style: 'cancel' },
              { text: t("Delete"), style: 'destructive', onPress: () => { void handleDelete(); } },
            ]),
          },
        ]
      : []),
    { text: t('Share.post'), onPress: () => { void handleSharePost(); } },
    { text: t('Share.copyPostLink'), onPress: () => { void handleCopyPostLink(); } },
    ...(currentUserId && currentUserId !== item.author_id
      ? [{ text: t('Post.blockAuthor', { username }), destructive: true, onPress: handleBlockAuthor }]
      : []),
    { text: t("Report Post"), destructive: true, onPress: () => setReportVisible(true) },
  ];
  const reportOptions: ActionSheetOption[] = [
    { text: t("Post.reportSpam"), onPress: () => { void submitPostReport('Spam'); } },
    { text: t("Post.reportInappropriate"), onPress: () => { void submitPostReport('Inappropriate Content'); } },
    { text: t("Post.reportHarassment"), onPress: () => { void submitPostReport('Harassment'); } },
  ];

  const showRepostOptions = () => {
    Alert.alert(
      t("Repost"),
      t("Choose an action"),
      [
        {
          text: t(reposted ? "Undo Quick Repost" : "Quick Repost"),
          onPress: handleQuickRepost
        },
        {
          text: t("Reblog with comment"),
          onPress: () => {
            router.push(`/reblog/${item.id}`);
          }
        },
        {
          text: t("Cancel"),
          style: "cancel"
        }
      ]
    );
  };

  const isRepost = !compact && item.feed_type === 'repost' && !!item.reposter;
  const isComment = !compact && item.feed_type === 'comment' && !!item.feed_comment;
  const mediaItems = getPostMediaItems(item);
  if (!loaded || decision === 'hide') return null;

  if (isComment) {
    const fc = item.feed_comment!;
    const leadMedia = mediaItems[0];
    return (
      <View className="border-b border-border bg-background">
        <View className="flex-row items-center px-4 pt-2 pb-0.5">
          <View className="w-10 mr-3 items-end">
            <LucideIcons.MessageCircle size={14} color="#6366f1" />
          </View>
          <Link href={`/profile/${fc.author.username}`} asChild>
            <TouchableOpacity>
              <Text className="text-sm text-indigo-400 font-medium">{t('Feed.commentedOn', { username: fc.author.username })}</Text>
            </TouchableOpacity>
          </Link>
        </View>
        <Pressable className="px-4 py-3" accessibilityRole="button" accessibilityLabel={t("Parity.view")} onPress={() => router.push(`/post/${item.id}`)}>
          <View className="bg-card border border-border rounded-xl p-3 mb-3">
            <View className="flex-row">
              <Link href={`/profile/${username}`} asChild>
                <TouchableOpacity className="mr-2.5">
                  <Image source={avatarSource} className="w-8 h-8 rounded-full bg-muted" />
                </TouchableOpacity>
              </Link>
              <View className="flex-1 min-w-0 mr-2">
                <Text numberOfLines={1} className="text-sm font-bold text-foreground">{username}</Text>
                {!!item.caption && <Text numberOfLines={2} className="text-sm text-muted-foreground mt-0.5">{item.caption}</Text>}
              </View>
              {leadMedia && (
                <View className="relative">
                  <Image source={{ uri: leadMedia.compressed_image_url || leadMedia.image_url }} className="w-14 h-14 rounded-lg bg-muted" contentFit="cover" />
                  {mediaItems.length > 1 && (
                    <View className="absolute bottom-1 right-1 bg-black/75 px-1 rounded">
                      <Text className="text-[10px] font-bold text-white">{mediaItems.length}</Text>
                    </View>
                  )}
                </View>
              )}
            </View>
          </View>
          <Text className="text-base text-foreground mb-1">{fc.content}</Text>
        </Pressable>
        <View className="flex-row items-center justify-between px-4 pb-3">
          <Link href={`/post/${item.id}`} asChild>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("评论动态")} className="flex-1 min-h-12 flex-row items-center">
              <LucideIcons.MessageCircle size={20} color="#9ca3af" />
              <Text className="ml-2 text-sm text-muted-foreground">{(item.comments_count ?? 0) > 0 ? item.comments_count : ''}</Text>
            </TouchableOpacity>
          </Link>
          <TouchableOpacity onPress={handleLike} accessibilityRole="button" accessibilityLabel={t(liked ? "Parity.unlike" : "Parity.like")} accessibilityState={{ selected: liked }} className="flex-1 min-h-12 flex-row items-center justify-center">
            <LucideIcons.Heart size={20} color={liked ? "#ef4444" : "#9ca3af"} fill={liked ? "#ef4444" : "none"} />
            <Text className={`ml-2 text-sm ${liked ? "text-red-500" : "text-muted-foreground"}`}>{likeCount > 0 ? likeCount : ''}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleBookmark} accessibilityRole="button" accessibilityLabel={t(bookmarked ? "Post.removeBookmark" : "Post.bookmark")} className="min-h-12 flex-row items-center justify-end pl-2">
            <LucideIcons.Bookmark size={20} color={bookmarked ? "#3b82f6" : "#9ca3af"} fill={bookmarked ? "#3b82f6" : "none"} />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View className={compact ? "p-2 mb-2 bg-card rounded-xl" : "border-b border-border bg-background"}>
      {isRepost && (
        <View className="flex-row items-center px-4 pt-2 pb-0.5">
          <View className="w-10 mr-3 items-end">
            <LucideIcons.Repeat size={14} color="#10b981" />
          </View>
          <Link href={`/profile/${item.reposter!.username}`} asChild>
            <TouchableOpacity>
              <Text className="text-sm text-green-500 font-medium">{t('Feed.repostedBy', { username: item.reposter!.username })}</Text>
            </TouchableOpacity>
          </Link>
        </View>
      )}
      <View className={compact ? "" : "flex-row px-4 py-3"}>
      {!compact && <Link href={`/profile/${username}`} asChild>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("Sidebar.profile") + " @" + username} className="mr-3">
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
              <Text className="text-xs text-muted-foreground">{date}{isEdited ? ` · ${t('Post.edited')}` : ''}</Text>
            </View>
          </TouchableOpacity>
        </Link>
        <TouchableOpacity
          disabled={deletePending}
          className="w-12 h-12 items-center justify-center"
          accessibilityRole="button" accessibilityLabel={t("更多动态操作")}
          onPress={() => {
            setMenuEditWindow(new Date(item.created_at).getTime() > Date.now() - 30 * 60 * 1000);
            setMenuVisible(true);
          }}
        >
          <LucideIcons.MoreHorizontal size={20} color="#9ca3af" />
        </TouchableOpacity>
      </View>

      <Pressable disabled={isDetail} accessibilityRole={isDetail ? undefined : 'button'} accessibilityLabel={isDetail ? undefined : t("Parity.view")} onPress={() => router.push(`/post/${item.id}`)}>
      {hiddenByWarning ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={event => { event.stopPropagation(); setRevealed(token); }}
          className="p-6 bg-card border border-rose-500/35 rounded-xl items-center mb-3"
        >
          <LucideIcons.EyeOff size={28} color="#fb7185" />
          <Text className="text-foreground font-semibold mt-2">{t("Sensitive Content")}</Text>
          <View className="mt-2.5 px-4 py-1.5 rounded-full bg-rose-500/20 border border-rose-500/40">
            <Text className="text-rose-300 text-xs font-semibold">{t("Tap to reveal")}</Text>
          </View>
        </TouchableOpacity>
      ) : <>
      {!compact && item.trail_posts && item.trail_posts.length > 0 && (
        <View className="mb-3">
          {item.trail_posts.map((t: TrailPost, i: number) => (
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


      {item.answered_asks && item.answered_asks.length > 0 && (
        <View className="mt-1 space-y-2 mb-3">
          {item.answered_asks.map((ask) => (
            <View key={ask.id} className="bg-card border border-border rounded-xl p-3">
              <View className="flex-row items-center mb-1 flex-wrap">
                {!ask.is_anonymous && ask.asker_username ? (
                  <Link href={`/profile/${ask.asker_username}`} asChild>
                    <TouchableOpacity>
                      <Text className="text-xs font-bold text-rose-400">@{ask.asker_username}</Text>
                    </TouchableOpacity>
                  </Link>
                ) : (
                  <Text className="text-xs font-bold text-foreground">
                    {ask.is_anonymous ? t("Anonymous") : t("User")}
                  </Text>
                )}
                <Text className="text-xs text-muted-foreground ml-1">{t("asked:")}</Text>
              </View>
              <Text className="text-sm text-foreground/90">{ask.content}</Text>
            </View>
          ))}
        </View>
      )}

      {!!item.title && <Text className="text-lg font-bold text-foreground mb-2">{item.title}</Text>}
      {!!item.caption && (isDetail ? <MarkdownContent content={item.caption} /> : <Text numberOfLines={6} className="text-base text-muted-foreground mb-3">{item.caption}</Text>)}

      {item.visibility && item.visibility !== 'public' && (
        <View className="flex-row items-center mb-2 bg-muted/50 self-start px-2 py-1 rounded-md">
          {item.visibility === 'mutuals_only' ? (
            <LucideIcons.Users size={12} color="#9ca3af" />
          ) : (
            <LucideIcons.Lock size={12} color="#9ca3af" />
          )}
          <Text className="text-xs text-muted-foreground ml-1">{t({ followers_only: 'Followers', mutuals_only: 'Mutuals', private: 'Only me' }[item.visibility as 'followers_only' | 'mutuals_only' | 'private'])}</Text>
        </View>
      )}


      {item.tags && item.tags.length > 0 && (
        <View className="flex-row flex-wrap gap-1 mb-2">
          {item.tags.map((tag: string) => (
            <TouchableOpacity key={tag} onPress={() => router.push(`/tag/${encodeURIComponent(tag)}`)} accessibilityRole="button"><Text className="text-sm text-rose-400">#{tag}</Text></TouchableOpacity>
          ))}
        </View>
      )}


      {!item.source_unavailable && mediaItems.length > 0 && (
        <PostGallery
          media={mediaItems}
          preferHd={isDetail && (!!viewer?.is_premium || currentUserId === item.author_id)}
          isDetail={isDetail}
          compact={compact}
        />
      )}

      {item.embedded_bottle?.bottle_templates && (() => {
        const eb = item.embedded_bottle;
        const tmpl = eb.bottle_templates!;
        const sections = bottleSections(tmpl.schema);
        const answers = bottleAnswers(eb.answers, tmpl.schema);
        const localizeLabels = shouldLocalizeBottleTemplate(tmpl);
        const match = item.viewer_bottle_answers ? bottleCompatibility(answers, item.viewer_bottle_answers) : null;
        return (
          <View className="bg-card border border-border rounded-2xl p-4 mt-2 mb-3">
            <TouchableOpacity activeOpacity={0.8} onPress={() => router.push(`/profile/${username}`)}>
              <Text className="text-foreground text-lg font-bold mb-2">{localizeLabels ? bottleText(t, tmpl.title) : tmpl.title}</Text>
              {match && match.percentage !== null && (
                <Text className="text-rose-400 mb-3">{t("Bottle.match", { percentage: match.percentage })} {match.overlap.length > 0 && <Text>{t("Parity.overlap", { labels: match.overlap.map(label => localizeLabels ? bottleText(t, label) : label).join(", ") })}</Text>}</Text>
              )}
              <PreferenceBottleGrid sections={sections} answers={answers} color={eb.color_hex || '#9370DB'} localizeLabels={localizeLabels} />
            </TouchableOpacity>
            {!tmpl.archived_at && (
              <TouchableOpacity
                onPress={() => router.push(`/bottles/${tmpl.id}`)}
                accessibilityRole="button"
                className="mt-2 pt-3 border-t border-border/60 items-center"
              >
                <Text className="text-purple-400 font-bold text-sm">{t("Bottle.tryTemplate")}</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })()}

      </>}
      </Pressable>
      {deleteError && <Text accessibilityRole="alert" className="text-rose-400 py-2">{t(deleteError === 'unknown' ? 'Post.deleteOutcomeUnknown' : 'Operation failed. Please retry.')}</Text>}
      <View className="flex-row items-center justify-between mt-1">
        <Link href={`/post/${item.id}`} asChild>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("评论动态")} className="flex-1 min-h-12 flex-row items-center">
            <LucideIcons.MessageCircle size={20} color="#9ca3af" />
            <Text className="ml-2 text-sm text-muted-foreground">{(item.comments_count ?? 0) > 0 ? item.comments_count : ''}</Text>
          </TouchableOpacity>
        </Link>
        <TouchableOpacity onPress={showRepostOptions} accessibilityRole="button" accessibilityLabel={t("转发动态")} className="flex-1 min-h-12 flex-row items-center justify-center">
          <LucideIcons.Repeat size={20} color={reposted ? "#10b981" : "#9ca3af"} />
          <Text className={`ml-2 text-sm ${reposted ? "text-green-500" : "text-muted-foreground"}`}>{repostCount > 0 ? repostCount : ''}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleLike} accessibilityRole="button" accessibilityLabel={t(liked ? "Parity.unlike" : "Parity.like")} accessibilityState={{ selected: liked }} className="flex-1 min-h-12 flex-row items-center justify-center">
          <LucideIcons.Heart size={20} color={liked ? "#ef4444" : "#9ca3af"} fill={liked ? "#ef4444" : "none"} />
          <Text className={`ml-2 text-sm ${liked ? "text-red-500" : "text-muted-foreground"}`}>{likeCount > 0 ? likeCount : ''}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleBookmark} accessibilityRole="button" accessibilityLabel={t(bookmarked ? "Post.removeBookmark" : "Post.bookmark")} className="min-h-12 flex-row items-center justify-end pl-2">
          <LucideIcons.Bookmark size={20} color={bookmarked ? "#3b82f6" : "#9ca3af"} fill={bookmarked ? "#3b82f6" : "none"} />
        </TouchableOpacity>
      </View>
      </View>
      </View>
      <ActionSheet
        visible={menuVisible}
        title={t("More Options")}
        message={t("What would you like to do?")}
        options={menuOptions}
        onClose={() => setMenuVisible(false)}
      />
      <ActionSheet
        visible={reportVisible}
        title={t("Report Post")}
        message={t("Post.reportReason")}
        options={reportOptions}
        onClose={() => setReportVisible(false)}
      />
    </View>
  );
}

export default function PostItem(props: PostItemProps) {
  return <PostItemContent key={[props.item.id, props.initialLiked, props.initialReposted, props.item.likes_count, props.item.reposts_count].join(':')} {...props} />;
}
