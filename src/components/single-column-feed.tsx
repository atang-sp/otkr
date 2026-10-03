"use client";
import { useInterfaceText } from "@/hooks/use-interface-text";


import { useState, useTransition, useRef } from "react";
import Image from "next/image";
import { PostImage } from "@/components/post-image";
import { Link } from "@/i18n/routing";
import { useTranslations } from "next-intl";
import { Heart, MessageCircle, Share, EyeOff, Plus, Repeat, Lock, Users, UserCheck, BookOpen } from "lucide-react";
import { useRouter } from "@/i18n/routing";
import { cn } from "@/lib/utils";
import type { PostWithAuthor } from "@otkr/types";
import { toggleLike } from "@/app/actions/like";
import { useReaderPreferences } from "./user-preferences";
import { contentDecision } from "@otkr/api";
import { getSensitiveTag } from "@/lib/content-warning";
import { ReblogDialog } from "./reblog-dialog";
import { TrailRenderer } from "./trail-renderer";
import { MarkdownContent } from "@/components/markdown-content";

export function SingleColumnFeed({
  initialPosts,
  initialLikedPostIds,
  initialRepostedPostIds = [],
  currentUserId,
  initialActiveTag = null,
  currentUserMutedTags = [],
  onTagChange,
}: {
  initialPosts: PostWithAuthor[];
  initialLikedPostIds: string[];
  initialRepostedPostIds?: string[];
  currentUserId: string | null;
  initialActiveTag?: string | null;
  currentUserMutedTags?: string[];
  onTagChange?: (tag: string | null) => void;
}) {
  const ui = useInterfaceText();

  const likedSet = new Set(initialLikedPostIds);
  const repostedSet = new Set(initialRepostedPostIds);
  const [activeTag, setActiveTag] = useState<string | null>(initialActiveTag);
  const changeTag = (value: string | null) => { setActiveTag(value); onTagChange?.(value); };

  const filteredPosts = activeTag
    ? initialPosts.filter((p) => p.tags?.includes(activeTag))
    : initialPosts;

  return (
    <div className="w-full">
      {/* Active Tag Filter Indicator */}
      {activeTag && (
        <div className="px-4 py-3 bg-muted/30 border-b border-border/50 flex items-center justify-between">
          <p className="text-sm">
            {ui("Parity.tagFilter")}<span className="font-bold text-rose-400">#{activeTag}</span>
          </p>
          <button
            onClick={() => changeTag(null)}
            className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
          >
            {ui("Feed.clearFilter")}</button>
        </div>
      )}

      {/* Empty State */}
      {filteredPosts.length === 0 && (
        <div className="p-8 text-center flex flex-col items-center border-b border-border/50">
          {activeTag ? (
            <p className="text-muted-foreground">{ui("Parity.noTagPosts")}{activeTag}.</p>
          ) : (
            <>
              <h3 className="text-lg font-semibold text-foreground mb-1">{ui("Profile.noPosts")}</h3>
              <p className="text-sm text-muted-foreground max-w-sm mb-6">
                {ui("Parity.emptyFeed")}</p>
              <Link
                href={currentUserId ? "/upload" : "/login?redirect=/upload"}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-sm font-medium transition-colors shadow-sm"
              >
                <Plus className="w-4 h-4" />
                {ui(currentUserId ? 'Parity.publishFirst' : 'Parity.signInPost')}
              </Link>
            </>
          )}
        </div>
      )}

      {/* Feed List */}
      <div className="flex flex-col pb-32">
        {filteredPosts.map((post) => (
          <FeedPostCard
            key={post.id}
            post={post}
            initiallyLiked={likedSet.has(post.id)}
            initiallyReposted={repostedSet.has(post.id)}
            currentUserId={currentUserId}
            onTagClick={(tag: string) => changeTag(tag)}
            currentUserMutedTags={currentUserMutedTags}
          />
        ))}
      </div>
    </div>
  );
}

export function FeedPostCard({
  post,
  initiallyLiked,
  initiallyReposted,
  currentUserId,
  onTagClick,
  currentUserMutedTags,
}: {
  post: PostWithAuthor & { is_reposted?: boolean; reposts_count?: number };
  initiallyLiked: boolean;
  initiallyReposted: boolean;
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
  const publishedDate = (() => {
    try {
      const normalized = post.created_at?.includes("T")
        ? post.created_at
        : post.created_at?.replace(" ", "T");
      const d = new Date(normalized);
      if (isNaN(d.getTime())) return "";
      return new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }).format(d);
    } catch {
      return "";
    }
  })();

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

  async function handleShareClick() {
    const url = new URL(`/post/${post.id}`, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: post.caption || "OTKr post", url });
      } else {
        await navigator.clipboard.writeText(url);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      console.error("Failed to share post", error);
    }
  }

  if (!loaded || decision === "hide" || post.source_unavailable) return null;
  if (isSensitive && !isRevealed) return <div className="p-6 border-b border-border text-center">
    <button type="button" onClick={() => setLocallyRevealed(revealToken)} className="w-full p-6 rounded-xl bg-card text-foreground">{t('sensitiveContent')} · {t('revealContent')}</button>
  </div>;

  return (
    <article className="border-b border-border/50 px-4 py-3 hover:bg-muted/10 transition cursor-pointer flex gap-3">
      {/* Left Avatar */}
      <Link href={`/profile/${authorName}`} className="w-10 h-10 bg-rose-500/20 text-rose-300 rounded-full shrink-0 overflow-hidden cursor-pointer hover:opacity-90 mt-1 flex items-center justify-center font-bold">
        {post.profiles?.avatar_url ? (
          <Image
            src={post.profiles.avatar_url}
            alt={authorName}
            width={40}
            height={40}
            className="w-full h-full object-cover"
          />
        ) : (
          authorInitial
        )}
      </Link>
      
      {/* Right Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Header */}
        <div className="flex items-center gap-1 text-[15px] leading-tight mb-1">
          <Link href={`/profile/${authorName}`} className="font-bold text-foreground hover:underline cursor-pointer truncate">
            {authorName}
          </Link>
          <span className="text-muted-foreground truncate">@{authorName}</span>
          <span className="text-muted-foreground">·</span>
          <time dateTime={post.created_at} className="text-muted-foreground flex items-center gap-1">
            {publishedDate}
            {post.visibility === "private" && <span title={ui("Mobile.p5")}><Lock size={12} className="text-muted-foreground" /></span>}
            {post.visibility === "followers_only" && <span title={ui("Profile.followers")}><Users size={12} className="text-muted-foreground" /></span>}
            {post.visibility === "mutuals_only" && <span title={ui("Mobile.p6")}><UserCheck size={12} className="text-muted-foreground" /></span>}
          </time>
        </div>
        
        
        {/* Trails */}
        {post.trail_posts && post.trail_posts.length > 0 && (
          <div className="mt-2">
            <TrailRenderer trail={post.trail_posts} />
          </div>
        )}

        {/* Title (for articles) */}
        {post.title && (
          <Link href={`/post/${post.id}`} className="block group/title mt-1.5 mb-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-400 mb-0.5">
              <BookOpen className="w-3.5 h-3.5" />
              <span>{t("articleBadge")}</span>
            </div>
            <h2 className="text-[17px] sm:text-lg font-bold text-foreground group-hover/title:text-rose-400 transition-colors leading-snug">
              {post.title}
            </h2>
          </Link>
        )}
        
        {/* Caption / Content with Markdown */}
        {post.caption && (
          <div className="text-[15px] text-foreground leading-normal mt-0.5">
            <MarkdownContent content={post.caption} isCompact />
          </div>
        )}

        {/* Tags */}
        {post.tags && post.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1.5">
            {post.tags.map((tag: string) => (
              <button
                key={tag}
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onTagClick?.(tag);
                }}
                className="text-[14px] text-rose-400 hover:underline"
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
        
        {/* Asks (if any) */}
        {post.answered_asks && post.answered_asks.length > 0 && (
          <div className="mt-3 space-y-2 mb-3">
            {post.answered_asks.map((ask) => (
              <div key={ask.id} className="bg-muted/30 border border-border/50 rounded-2xl p-4">
                <div className="flex items-center gap-1.5 text-[13px] text-muted-foreground mb-1.5">
                  <span className="font-bold text-foreground">
                    {ui(ask.is_anonymous ? 'Chat.anonymous' : 'Notifications.someone')}
                  </span>
                  <span>{ui("Parity.asked")}</span>
                </div>
                <p className="text-[15px] leading-snug">{ask.content}</p>
              </div>
            ))}
          </div>
        )}
        
        {/* Media */}
        {post.image_url && (
        <Link
          href={`/post/${post.id}`}
          className="mt-3 relative rounded-2xl overflow-hidden border border-border/50 flex justify-center items-center group max-h-[512px] bg-black block"
        >
          {isSensitive && !isRevealed && (
            <div 
              className="absolute inset-0 bg-background/90 backdrop-blur-2xl z-10 flex flex-col items-center justify-center cursor-pointer transition hover:bg-background/80"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setLocallyRevealed(revealToken);
              }}
            >
              <EyeOff size={32} className="mb-2 text-foreground/80" />
              <span className="font-bold text-[17px] text-foreground">
                {sensitiveTag ? `Content Warning: ${sensitiveTag}` : ui('Mobile.p7')}
              </span>
              <span className="text-[15px] text-rose-500 mt-1 hover:underline">{ui("Post.revealContent")}</span>
            </div>
          )}
          <PostImage
            src={post.image_url}
            alt={post.caption || `Post by ${authorName}`}
            width={post.width || 600}
            height={post.height || 800}
            className={cn(
              "w-full max-h-[512px] object-cover transition duration-300",
              isSensitive && !isRevealed ? "blur-xl scale-110" : ""
            )}
            sizes="(max-width: 600px) 100vw, 600px"
            loading="lazy"
          />
        </Link>
        )}
        
        {/* Actions */}
        <div className="flex items-center justify-between text-muted-foreground mt-3 max-w-[425px]">
          <Link href={`/post/${post.id}`} className="flex items-center gap-2 group transition flex-1" title={ui("Post.comments")}>
            <div className="p-2 rounded-full group-hover:bg-blue-500/10 group-hover:text-blue-500 transition -ml-2"><MessageCircle size={18.5} /></div>
            <span className="sr-only">{ui("Post.comments")}</span>
          </Link>
          <button 
            className="flex items-center gap-2 group transition flex-1"
            onClick={handleRepostClick}
            title={ui(isReposted ? 'Parity.undoRepost' : 'Parity.quickRepost')}
          >
            <div className={cn(
              "p-2 rounded-full transition",
              isReposted ? "text-green-500" : "group-hover:bg-green-500/10 group-hover:text-green-500"
            )}>
              <Repeat size={18.5} className={isReposted ? "text-green-500" : ""} />
            </div>
            <span className={cn(
              "text-[13px] transition",
              isReposted ? "text-green-500" : "group-hover:text-green-500"
            )}>{repostsCount}</span>
          </button>
          <button 
            className="flex items-center gap-2 group transition flex-1"
            onClick={handleLikeClick}
            disabled={isPending}
            title={ui(isLiked ? 'Parity.unlike' : 'Parity.like')}
          >
            <div className={cn(
              "p-2 rounded-full transition",
              isLiked ? "text-rose-500" : "group-hover:bg-rose-500/10 group-hover:text-rose-500"
            )}>
              <Heart size={18.5} className={isLiked ? "fill-current" : ""} />
            </div>
            <span className={cn(
              "text-[13px] transition",
              isLiked ? "text-rose-500" : "group-hover:text-rose-500"
            )}>{likesCount}</span>
          </button>
          <button
            type="button"
            onClick={handleShareClick}
            className="flex items-center gap-2 group transition flex-1 justify-end pr-2"
            title={ui("Parity.share")}
          >
            <div className="p-2 rounded-full group-hover:bg-blue-500/10 group-hover:text-blue-500 transition"><Share size={18.5} /></div>
          </button>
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
    </article>
  );
}
