"use client";
import { useInterfaceText } from "@/hooks/use-interface-text";


import { useTranslations } from "next-intl";

import { useState, useTransition, useRef } from "react";
import Masonry from "react-masonry-css";
import Image from "next/image";
import { PostImage } from "@/components/post-image";
import { Link } from "@/i18n/routing";
import { useRouter } from "@/i18n/routing";
import { Heart, Sparkles, Plus, Image as ImageIcon, EyeOff, Repeat, Lock, Users, UserCheck, BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { toggleLike } from "@/app/actions/like";
import type { PostWithAuthor } from "@otkr/types";
import { useReaderPreferences } from "./user-preferences";
import { contentDecision } from "@otkr/api";
import { getSensitiveTag } from "@/lib/content-warning";
import { ReblogDialog } from "./reblog-dialog";
import { TrailRenderer } from "./trail-renderer";

// Masonry breakpoints: columns at different viewport widths
const BREAKPOINTS = {
  default: 4,
  1280: 4,
  1024: 3,
  768: 2,
  640: 2,
  480: 1,
};

interface MasonryFeedProps {
  initialPosts: PostWithAuthor[];
  initialLikedPostIds?: string[];
  initialRepostedPostIds?: string[];
  currentUserId?: string | null;
  currentUserMutedTags?: string[];
  initialActiveTag?: string | null;
  onTagChange?: (tag: string | null) => void;
}

export function MasonryFeed({
  initialPosts,
  initialLikedPostIds = [],
  initialRepostedPostIds = [],
  currentUserId,
  currentUserMutedTags = [],
  initialActiveTag = null,
  onTagChange,
}: MasonryFeedProps) {
  const ui = useInterfaceText();

  const t = useTranslations("Post");
  const [activeTag, setActiveTag] = useState<string | null>(initialActiveTag);
  const changeTag = (value: string | null) => { setActiveTag(value); onTagChange?.(value); };

  // Extract all unique tags present in posts
  const availableTags = Array.from(
    new Set(initialPosts.flatMap((post) => post.tags || []))
  ).slice(0, 12);

  const filteredPosts = activeTag
    ? initialPosts.filter((post) => post.tags?.includes(activeTag))
    : initialPosts;

  const likedSet = new Set(initialLikedPostIds);
  const repostedSet = new Set(initialRepostedPostIds);

  return (
    <div className="space-y-6">
      {/* Optional Tag Filter Bar */}
      {availableTags.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-none text-xs">
          <button
            type="button"
            onClick={() => changeTag(null)}
            className={cn(
              "px-3 py-1.5 rounded-full font-medium transition-colors shrink-0",
              activeTag === null
                ? "bg-foreground text-background"
                : "bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted"
            )}
          >
            {ui("Parity.all")}</button>
          {availableTags.map((tag: string) => (
            <button
              key={tag}
              type="button"
              onClick={() => changeTag(activeTag === tag ? null : tag)}
              className={cn(
                "px-3 py-1.5 rounded-full transition-colors shrink-0 font-mono",
                activeTag === tag
                  ? "bg-rose-500 text-white font-medium"
                  : "bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {/* Empty State */}
      {filteredPosts.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center rounded-2xl border border-dashed border-border/70 bg-card/20">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-400 flex items-center justify-center mb-4">
            {activeTag ? <ImageIcon className="w-7 h-7" /> : <Sparkles className="w-7 h-7" />}
          </div>
          {activeTag ? (
            <>
              <h3 className="text-lg font-semibold text-foreground mb-1">
                {ui("Parity.noTagPosts")}{activeTag}
              </h3>
              <p className="text-xs text-muted-foreground mb-4">
                {ui("Feed.clearFilter")}</p>
              <button
                type="button"
                onClick={() => changeTag(null)}
                className="text-xs font-medium text-rose-400 hover:text-rose-300 underline underline-offset-4"
              >
                {ui("Feed.clearFilter")}</button>
            </>
          ) : (
            <>
              <h3 className="text-lg font-semibold text-foreground mb-1">
                {ui("Profile.noPosts")}</h3>
              <p className="text-xs text-muted-foreground max-w-sm mb-6">
                {ui("Parity.emptyFeed")}</p>
              <Link
                href={currentUserId ? "/upload" : "/login?redirect=/upload"}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-sm font-medium transition-colors shadow-sm"
              >
                <Plus className="w-4 h-4" />
                {ui(currentUserId ? 'Parity.publishFirst' : 'Parity.signInPost')}
              </Link>
            </>
          )}
        </div>
      )}

      {/* Masonry Grid */}
      {filteredPosts.length > 0 && (
        <Masonry
          breakpointCols={BREAKPOINTS}
          className="flex w-auto -ml-3"
          columnClassName="pl-3 bg-clip-padding"
        >
          {filteredPosts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              initiallyLiked={likedSet.has(post.id)}
              initiallyReposted={repostedSet.has(post.id)}
              currentUserId={currentUserId}
              onTagClick={(tag: string) => changeTag(tag)}
              currentUserMutedTags={currentUserMutedTags}
            />
          ))}
        </Masonry>
      )}
    </div>
  );
}

export function PostCard({
  post,
  initiallyLiked,
  initiallyReposted = false,
  currentUserId,
  onTagClick,
  currentUserMutedTags,
}: {
  post: PostWithAuthor & { is_reposted?: boolean; reposts_count?: number };
  initiallyLiked: boolean;
  initiallyReposted?: boolean;
  currentUserId?: string | null;
  onTagClick?: (tag: string) => void;
  currentUserMutedTags?: string[];
}) {
  const ui = useInterfaceText();

  const router = useRouter();
  const t = useTranslations("Post");
  const [isLiked, setIsLiked] = useState(initiallyLiked);
  const [likesCount, setLikesCount] = useState(post.likes_count || 0);
  const [isPending, startTransition] = useTransition();

  const [isReposted, setIsReposted] = useState(initiallyReposted);
  const [repostsCount, setRepostsCount] = useState(post.reposts_count || 0);
  const [isReblogDialogOpen, setIsReblogDialogOpen] = useState(false);
  const [interactionError, setInteractionError] = useState('');
  const likeBusy = useRef(false);
  const [snapshot, setSnapshot] = useState([initiallyLiked, initiallyReposted, post.likes_count, post.reposts_count]);
  if (snapshot[0] !== initiallyLiked || snapshot[1] !== initiallyReposted || snapshot[2] !== post.likes_count || snapshot[3] !== post.reposts_count) {
    setSnapshot([initiallyLiked, initiallyReposted, post.likes_count, post.reposts_count]);
    setIsLiked(initiallyLiked); setIsReposted(initiallyReposted);
    setLikesCount(post.likes_count || 0); setRepostsCount(post.reposts_count || 0);
  }

  // NSFW state
  const { prefs, settings, loaded } = useReaderPreferences();
  const decision = [post, ...(post.trail_posts || [])].map(entry => contentDecision(entry, prefs, settings?.show_sensitive)).reduce((state, next) => state === "hide" || next === "hide" ? "hide" : state === "blur" || next === "blur" ? "blur" : "show", "show");
  const [locallyRevealed, setLocallyRevealed] = useState<string | null>(null);
  const revealToken = JSON.stringify([post.id, post.tags, post.trail_posts, prefs, settings?.show_sensitive]);
  const sensitiveTag = getSensitiveTag(post.tags, currentUserMutedTags);
  const isSensitive = decision === "blur";
  const isRevealed = !isSensitive || locallyRevealed === revealToken;

  const authorName = post.profiles?.username || "anonymous";
  const authorInitial = authorName.charAt(0).toUpperCase();

  function handleLikeClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();

    if (!currentUserId) {
      router.push(`/login?redirect=/`);
      return;
    }

    if (likeBusy.current) return;
    likeBusy.current = true;
    setInteractionError('');
    startTransition(async () => {
      try {
        const result = await toggleLike(post.id);
        if (!result.success) throw new Error(result.error);
        setIsLiked(result.liked);
        if (result.liked !== isLiked) setLikesCount(previous => Math.max(0, previous + (result.liked ? 1 : -1)));
      } catch { setInteractionError(t('operationFailed')); }
      finally { likeBusy.current = false; }
    });
  }

  function handleRepostClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();

    if (!currentUserId) {
      router.push(`/login?redirect=/`);
      return;
    }

    setIsReblogDialogOpen(true);
  }

  function handleQuickRepostSuccess(reposted: boolean) {
    setIsReposted(reposted);
    setRepostsCount((prev: number) => (reposted ? prev + 1 : Math.max(0, prev - 1)));
  }

  if (!loaded || decision === "hide" || post.source_unavailable) return null;
  if (isSensitive && !isRevealed) return <div className="p-6 border-b border-border text-center">
    <button type="button" onClick={() => setLocallyRevealed(revealToken)} className="w-full p-6 rounded-xl bg-card text-foreground">{t('sensitiveContent')} · {t('revealContent')}</button>
  </div>;

  return (
    <div className="mb-3 group relative rounded-xl overflow-hidden bg-card border border-border/50 hover:border-border transition-all duration-200 shadow-sm flex flex-col">
      {/* Image or Text container */}
      <Link
        href={`/post/${post.id}`}
        className={cn(
          "relative w-full overflow-hidden block",
          post.image_url ? "bg-stone-900/60" : "bg-card p-4 pb-2"
        )}
      >
        {/* Asks (if any) */}
        {post.answered_asks && post.answered_asks.length > 0 && (
          <div className="space-y-2 mb-3">
            {post.answered_asks.map((ask) => (
              <div key={ask.id} className="bg-muted/40 border border-border/60 rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
                  <span className="font-bold text-foreground">
                    {ui(ask.is_anonymous ? 'Chat.anonymous' : 'Notifications.someone')}
                  </span>
                  <span>{ui("Parity.asked")}</span>
                </div>
                <p className="text-sm leading-snug">{ask.content}</p>
              </div>
            ))}
          </div>
        )}

        {post.image_url ? (
          <PostImage
            src={post.image_url}
            alt={post.caption || `Post by ${authorName}`}
            width={post.width || 600}
            height={post.height || 800}
            className={cn(
              "w-full h-auto object-cover group-hover:scale-[1.015] transition-all duration-500",
              isSensitive && !isRevealed ? "blur-xl scale-110" : ""
            )}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            loading="lazy"
          />
        ) : (
          <div className="mb-2">
            {post.title ? (
              <div className="mb-2">
                <div className="flex items-center gap-1 text-[11px] font-semibold text-purple-400 mb-1">
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>{t("articleBadge")}</span>
                </div>
                <h3 className="font-bold text-foreground text-[15px] leading-snug line-clamp-2">
                  {post.title}
                </h3>
              </div>
            ) : (
              <div className="flex items-center gap-1 text-[11px] font-semibold text-purple-400/90 mb-1.5">
                <BookOpen className="w-3 h-3 shrink-0" />
                <span>{t("articleBadge")}</span>
              </div>
            )}
            {post.caption && (
              <p className="text-[13px] text-foreground/80 whitespace-pre-wrap line-clamp-6 leading-relaxed">
                {post.caption}
              </p>
            )}
            <span className="inline-flex items-center gap-1 text-xs text-rose-400 mt-2 font-medium">
              {t("readArticle")} →
            </span>
          </div>
        )}

        {/* NSFW Overlay & Badge */}
        {isSensitive && (
          <>
            {!isRevealed && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/40 text-white gap-2 pointer-events-none">
                <div className="w-10 h-10 rounded-full bg-black/60 flex items-center justify-center backdrop-blur-sm pointer-events-auto transition-transform hover:scale-110"
                     onClick={(e) => {
                       e.preventDefault();
                       e.stopPropagation();
                       setLocallyRevealed(revealToken);
                     }}>
                  <EyeOff className="w-5 h-5" />
                </div>
                <span className="text-xs font-medium tracking-wide uppercase shadow-black drop-shadow-md px-2 text-center">
                  {sensitiveTag ? `Warning: ${sensitiveTag}` : ui('Post.revealContent')}
                </span>
              </div>
            )}
            <div className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded bg-black/60 backdrop-blur-md text-[10px] font-mono font-medium text-stone-300 border border-white/10 z-20">
              18+
            </div>
          </>
        )}
      </Link>

      {/* Post Metadata Card Footer */}
      <div className="p-3 space-y-2">
        
        {/* Trails */}
        {post.trail_posts && post.trail_posts.length > 0 && (
          <TrailRenderer trail={post.trail_posts} />
        )}
        
        {/* Title & Caption for posts with image */}
        {post.image_url && post.title && (
          <div className="space-y-0.5">
            <div className="flex items-center gap-1 text-[10px] font-semibold text-purple-400">
              <BookOpen className="w-3 h-3 shrink-0" />
              <span>{t("articleBadge")}</span>
            </div>
            <h4 className="text-xs font-bold text-foreground line-clamp-1 leading-snug">
              {post.title}
            </h4>
          </div>
        )}
        {post.image_url && post.caption && (
          <p className="text-xs text-foreground/90 font-medium line-clamp-2 leading-snug">
            {post.caption}
          </p>
        )}

        {/* Tags */}
        {post.tags && post.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {post.tags.slice(0, 4).map((tag: string) => (
              <button
                key={tag}
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onTagClick?.(tag);
                }}
                className="text-[11px] font-mono text-rose-400/80 hover:text-rose-300 transition-colors"
              >
                #{tag}
              </button>
            ))}
          </div>
        )}

        {/* Bottom bar: Author & Like interaction */}
        <div className="flex items-center justify-between pt-1 border-t border-border/40 text-xs">
          {/* Author */}
          <Link
            href={`/profile/${authorName}`}
            className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors group/author min-w-0"
          >
            {post.profiles?.avatar_url ? (
              <Image
                src={post.profiles.avatar_url}
                alt={authorName}
                width={20}
                height={20}
                className="w-5 h-5 rounded-full object-cover"
              />
            ) : (
              <div className="w-5 h-5 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center font-bold text-[10px] shrink-0">
                {authorInitial}
              </div>
            )}
            <span className="truncate font-medium text-[11px] flex items-center gap-1">
              @{authorName}
              {post.visibility === "private" && <span title={ui("Mobile.p5")}><Lock size={10} className="text-muted-foreground" /></span>}
              {post.visibility === "followers_only" && <span title={ui("Profile.followers")}><Users size={10} className="text-muted-foreground" /></span>}
              {post.visibility === "mutuals_only" && <span title={ui("Mobile.p6")}><UserCheck size={10} className="text-muted-foreground" /></span>}
            </span>
          </Link>

          {/* Interactive Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRepostClick}
              className={cn(
                "flex items-center gap-1.5 px-2 py-1 rounded-md transition-colors text-xs font-mono",
                isReposted
                  ? "text-green-500 bg-green-500/10 hover:bg-green-500/20"
                  : "text-muted-foreground hover:text-green-500 hover:bg-muted/60"
              )}
              title={ui(currentUserId ? (isReposted ? 'Parity.undoRepost' : 'Parity.quickRepost') : 'Parity.signInRepost')}
            >
              <Repeat
                className={cn(
                  "w-3.5 h-3.5 transition-transform",
                  isReposted ? "text-green-500 scale-110" : ""
                )}
              />
              <span>{repostsCount}</span>
            </button>
            <button
              type="button"
              onClick={handleLikeClick}
            disabled={isPending}
            className={cn(
              "flex items-center gap-1.5 px-2 py-1 rounded-md transition-colors text-xs font-mono",
              isLiked
                ? "text-rose-400 bg-rose-500/10 hover:bg-rose-500/20"
                : "text-muted-foreground hover:text-rose-400 hover:bg-muted/60"
            )}
            title={ui(currentUserId ? (isLiked ? 'Parity.unlike' : 'Parity.like') : 'Parity.signInLike')}
          >
            <Heart
              className={cn(
                "w-3.5 h-3.5 transition-transform",
                isLiked ? "fill-rose-500 text-rose-500 scale-110" : ""
              )}
            />
            <span>{likesCount}</span>
          </button>
          </div>
        </div>
      </div>
      {interactionError && <p role="alert" className="p-3 text-destructive">{interactionError}</p>}
      <ReblogDialog 
        post={post}
        open={isReblogDialogOpen}
        onOpenChange={setIsReblogDialogOpen}
        onQuickRepostSuccess={handleQuickRepostSuccess}
        isReposted={isReposted}
      />
    </div>
  );
}
