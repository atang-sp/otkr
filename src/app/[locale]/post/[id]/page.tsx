
import { getInterfaceText } from "@/i18n/interface-text";
import { notFound } from "next/navigation";
import { redirect } from "next/navigation";
import Image from "next/image";
import { Link } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { PostActions } from "./post-actions";
import { Comments } from "./comments";
import type { PostWithAuthor } from "@otkr/types";
import { getTranslations } from "next-intl/server";
import { PostContentGate } from "@/components/post-content-gate";
import { SensitivePostImage } from "./sensitive-image";
import { TrailRenderer } from "@/components/trail-renderer";
import { presentPosts, loadCommentPage } from "@otkr/api";
import { Lock, Users, UserCheck, BookOpen } from "lucide-react";
import { MarkdownContent } from "@/components/markdown-content";

export const dynamic = "force-dynamic";

interface PostPageProps {
  params: Promise<{ id: string }>;
}

export default async function PostPage({ params }: PostPageProps) {
  const ui = await getInterfaceText();

  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/login?redirect=${encodeURIComponent(`/post/${id}`)}`);
  }

  const { data: rawPost, error: postError } = await supabase
    .from("posts")
    .select(
      `
      *,
      profiles:author_id (username, avatar_url),
      answered_asks (id, content, is_anonymous, asker_id)
    `
    )
    .eq("id", id)
    .maybeSingle();

  if (postError) throw new Error('Could not load this post.');
  if (!rawPost) {
    notFound();
  }

  const commentPage = await loadCommentPage(supabase, id)
    .then(page => ({ ...page, loadError: false }))
    .catch(() => ({ comments: [], cursor: null, hasMore: false, loadError: true }));

  const [post] = await presentPosts(supabase, [rawPost as unknown as PostWithAuthor], user.id);
  const comments = commentPage.comments;
  const isOwner = user.id === post.author_id;

  let canViewHighResolution = false;
  if (user) {
    const { data: viewerProfile } = await supabase
      .from("profiles")
      .select("is_premium")
      .eq("id", user.id)
      .maybeSingle();
    canViewHighResolution = viewerProfile?.is_premium === true;
  }
  const displayImageUrl = canViewHighResolution
    ? post.image_url
    : post.compressed_image_url || post.image_url;

  let isLiked = false;
  if (user) {
    const { data: like } = await supabase
      .from("likes")
      .select("post_id")
      .eq("post_id", post.id)
      .eq("user_id", user.id)
      .maybeSingle();
    isLiked = !!like;
  }

  const publishDate = new Date(post.created_at).toLocaleString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const t = await getTranslations("Post");
  const authorName = post.profiles?.username || "anonymous";
  const wordCount = post.caption ? post.caption.trim().replace(/\s+/g, ' ').length : 0;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 300));

  if (!displayImageUrl) {
    // Focused reading layout for text-only posts & long-form articles
    return (
      <PostContentGate key={post.id} post={post}><div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 md:py-10">
        <div className="flex flex-col gap-6">
          {/* Asks (if any) */}
          {post.answered_asks && post.answered_asks.length > 0 && (
            <div className="space-y-3 mb-2">
              {post.answered_asks.map((ask) => (
                <div key={ask.id} className="bg-muted/40 border border-border/60 rounded-2xl p-5">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                    <span className="font-bold text-foreground">
                      {ui(ask.is_anonymous ? 'Chat.anonymous' : 'Notifications.someone')}
                    </span>
                    <span>{ui("Parity.asked")}</span>
                  </div>
                  <p className="text-[15px] leading-relaxed">{ask.content}</p>
                </div>
              ))}
            </div>
          )}

          {/* Author Header & Post Actions */}
          <div className="flex items-center justify-between pb-4 border-b border-border/40">
            <Link
              href={`/profile/${authorName}`}
              className="flex items-center gap-3 group"
            >
              {post.profiles?.avatar_url ? (
                <Image
                  src={post.profiles.avatar_url}
                  alt={authorName}
                  width={48}
                  height={48}
                  className="w-12 h-12 rounded-full object-cover border border-border/50 group-hover:border-rose-400 transition-colors"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center font-bold text-lg border border-border/50 group-hover:border-rose-400 transition-colors">
                  {authorName.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <div className="font-bold text-foreground group-hover:text-rose-400 transition-colors">
                  {authorName}
                </div>
                <div className="text-xs text-muted-foreground flex items-center gap-1">
                  {publishDate}
                  {post.visibility === "private" && <span title={ui("Mobile.p5")}><Lock size={12} className="text-muted-foreground" /></span>}
                  {post.visibility === "followers_only" && <span title={ui("Profile.followers")}><Users size={12} className="text-muted-foreground" /></span>}
                  {post.visibility === "mutuals_only" && <span title={ui("Mobile.p6")}><UserCheck size={12} className="text-muted-foreground" /></span>}
                </div>
              </div>
            </Link>

            <PostActions
              postId={post.id}
              isOwner={isOwner}
              initialLikesCount={post.likes_count}
              initialIsLiked={isLiked}
              currentUserId={user?.id}
            />
          </div>

          {/* Trails */}
          {post.trail_posts && post.trail_posts.length > 0 && (
            <div className="mb-2">
              <TrailRenderer trail={post.trail_posts} />
            </div>
          )}

          {/* Article Title & Reading Stats */}
          {post.title ? (
            <div className="space-y-2 pt-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-400">
                <BookOpen className="w-4 h-4" />
                <span>{t("articleBadge")}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-foreground tracking-tight leading-tight">
                {post.title}
              </h1>
              {wordCount > 0 && (
                <div className="text-xs text-muted-foreground font-mono">
                  {t("wordsCount", { count: wordCount })} · {t("readingTime", { minutes: readingMinutes })}
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-400/90 pt-1">
              <BookOpen className="w-4 h-4" />
              <span>{t("articleBadge")}</span>
            </div>
          )}

          {/* Full Markdown Content */}
          {post.caption && (
            <div className="py-2 text-foreground/95">
              <MarkdownContent content={post.caption} className="text-base sm:text-[17px] leading-relaxed" />
            </div>
          )}

          {/* Tags */}
          {post.tags && post.tags.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {post.tags.map((tag) => (
                <Link
                  key={tag}
                  href={`/?tag=${encodeURIComponent(tag)}`}
                  className="px-3 py-1.5 rounded-full bg-muted/50 text-rose-400/90 text-xs font-mono hover:bg-muted hover:text-rose-300 transition-colors"
                >
                  #{tag}
                </Link>
              ))}
            </div>
          )}

          <hr className="border-border/40" />

          {/* Comments */}
          <Comments
            key={post.id}
            postId={post.id}
            initialComments={comments}
            initialCursor={commentPage.cursor}
            initialHasMore={commentPage.hasMore}
            initialError={commentPage.loadError}
            currentUserId={user?.id}
          />
        </div>
      </div></PostContentGate>
    );
  }

  return (
    <PostContentGate key={post.id} post={post}><div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 md:py-10">
      <div className="flex flex-col lg:flex-row gap-8 items-start">
        {/* Image Section - Takes up more space */}
        <div className="w-full lg:w-2/3 bg-stone-950 rounded-2xl overflow-hidden shadow-xl border border-border/20 flex items-center justify-center">
          <SensitivePostImage
            src={displayImageUrl}
            alt={post.title || post.caption || "Post Image"}
            width={post.width || 1200}
            height={post.height || 1600}
            isNsfw={false}
            sensitiveTag={null}
          />
        </div>

        {/* Details Section */}
        <div className="flex flex-col gap-6 sticky top-20 w-full lg:w-1/3">
          {/* Asks */}
          {post.answered_asks && post.answered_asks.length > 0 && (
            <div className="space-y-3 mb-2">
              {post.answered_asks.map((ask) => (
                <div key={ask.id} className="bg-muted/40 border border-border/60 rounded-2xl p-5">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                    <span className="font-bold text-foreground">
                      {ui(ask.is_anonymous ? 'Chat.anonymous' : 'Notifications.someone')}
                    </span>
                    <span>{ui("Parity.asked")}</span>
                  </div>
                  <p className="text-[15px] leading-relaxed">{ask.content}</p>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between">
            <Link
              href={`/profile/${authorName}`}
              className="flex items-center gap-3 group"
            >
              {post.profiles?.avatar_url ? (
                <Image
                  src={post.profiles.avatar_url}
                  alt={authorName}
                  width={48}
                  height={48}
                  className="w-12 h-12 rounded-full object-cover border border-border/50 group-hover:border-rose-400 transition-colors"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center font-bold text-lg border border-border/50 group-hover:border-rose-400 transition-colors">
                  {authorName.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <div className="font-bold text-foreground group-hover:text-rose-400 transition-colors">
                  {authorName}
                </div>
                <div className="text-xs text-muted-foreground flex items-center gap-1">
                  {publishDate}
                  {post.visibility === "private" && <span title={ui("Mobile.p5")}><Lock size={12} className="text-muted-foreground" /></span>}
                  {post.visibility === "followers_only" && <span title={ui("Profile.followers")}><Users size={12} className="text-muted-foreground" /></span>}
                  {post.visibility === "mutuals_only" && <span title={ui("Mobile.p6")}><UserCheck size={12} className="text-muted-foreground" /></span>}
                </div>
              </div>
            </Link>

            <PostActions
              postId={post.id}
              isOwner={isOwner}
              initialLikesCount={post.likes_count}
              initialIsLiked={isLiked}
              currentUserId={user?.id}
            />
          </div>

          <hr className="border-border/40" />

          {/* Trails */}
          {post.trail_posts && post.trail_posts.length > 0 && (
            <div className="mb-2">
              <TrailRenderer trail={post.trail_posts} />
            </div>
          )}
          
          {/* Article Title if present */}
          {post.title && (
            <div className="space-y-1">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-purple-400">
                <BookOpen className="w-3.5 h-3.5" />
                <span>{t("articleBadge")}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-foreground leading-snug">
                {post.title}
              </h2>
              {wordCount > 0 && (
                <div className="text-xs text-muted-foreground font-mono">
                  {t("wordsCount", { count: wordCount })} · {t("readingTime", { minutes: readingMinutes })}
                </div>
              )}
            </div>
          )}

          {/* Caption with Markdown Content */}
          {post.caption && (
            <div className="text-foreground/90 leading-relaxed text-sm">
              <MarkdownContent content={post.caption} isCompact />
            </div>
          )}

          {post.tags && post.tags.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {post.tags.map((tag) => (
                <Link
                  key={tag}
                  href={`/?tag=${encodeURIComponent(tag)}`}
                  className="px-3 py-1.5 rounded-full bg-muted/50 text-rose-400/90 text-xs font-mono hover:bg-muted hover:text-rose-300 transition-colors"
                >
                  #{tag}
                </Link>
              ))}
            </div>
          )}

          <hr className="border-border/40" />

          <Comments
            key={post.id}
            postId={post.id}
            initialComments={comments}
            initialCursor={commentPage.cursor}
            initialHasMore={commentPage.hasMore}
            initialError={commentPage.loadError}
            currentUserId={user?.id}
          />
        </div>
      </div>
    </div></PostContentGate>
  );
}
