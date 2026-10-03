"use client";
import { useInterfaceText } from "@/hooks/use-interface-text";


import { useTranslations } from "next-intl";

import { useEffect, useRef, useState, useTransition } from "react";
import { useLocale } from 'next-intl';
import { loadCommentPage, mergeComments, type TimelineCursor } from '@otkr/api';
import { createClient } from '@/lib/supabase/client';
import Image from "next/image";
import { Link } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { addComment, deleteComment } from "./comment-actions";
import { Trash2 } from "lucide-react";
import type { CommentWithAuthor } from "@otkr/types";

export function Comments({
  postId,
  initialComments,
  currentUserId,
  initialCursor,
  initialHasMore,
  initialError = false,
}: {
  postId: string;
  initialComments: CommentWithAuthor[];
  currentUserId?: string;
  initialCursor: TimelineCursor | null;
  initialHasMore: boolean;
  initialError?: boolean;
}) {
  const ui = useInterfaceText();

  const t = useTranslations("Post");
  const [comments, setComments] = useState(initialComments);
  const [newComment, setNewComment] = useState("");
  const [isPending, startTransition] = useTransition();
  const locale = useLocale();
  const [cursor, setCursor] = useState(initialCursor);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadError, setLoadError] = useState(initialError);
  const [actionError, setActionError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const historyBusy = useRef(false), actionBusy = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const loadMore = async () => {
    if (historyBusy.current) return;
    historyBusy.current = true; setLoadingMore(true); setLoadError(false);
    try {
      const page = await loadCommentPage(createClient(), postId, { after: cursor });
      if (alive.current) { setComments(current => mergeComments(current, page.comments)); setCursor(page.cursor); setHasMore(page.hasMore); }
    } catch { if (alive.current) setLoadError(true); }
    finally { historyBusy.current = false; if (alive.current) setLoadingMore(false); }
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim() || actionBusy.current) return;
    actionBusy.current = true; setActionError(false);
    const draft = newComment;

    startTransition(async () => {
      try {
        const result = await addComment(postId, draft);
        if (!alive.current) return;
        if ('error' in result) setActionError(true);
        else if (result?.comment) { setComments(current => mergeComments(current, [result.comment])); setNewComment(current => current === draft ? '' : current); }
      } catch { if (alive.current) setActionError(true); }
      finally { actionBusy.current = false; }
    });
  };

  const handleDeleteComment = (commentId: string) => {
    if (actionBusy.current || !confirm(ui("Mobile.p22"))) return;
    actionBusy.current = true; setActionError(false);

    startTransition(async () => {
      try {
        const result = await deleteComment(commentId);
        if (!alive.current) return;
        if ('error' in result) setActionError(true);
        else setComments(current => current.filter(comment => comment.id !== commentId));
      } catch { if (alive.current) setActionError(true); }
      finally { actionBusy.current = false; }
    });
  };

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-bold text-foreground">
        {t("comments")} ({comments.length})
      </h3>

      <div className="space-y-4">
        {comments.map((comment) => {
          const author = comment.profiles || {
            username: "anonymous",
            avatar_url: null,
          };
          const isOwner = currentUserId === comment.author_id;

          return (
            <div key={comment.id} className="flex gap-3 group">
              <Link href={`/profile/${author.username}`} className="shrink-0">
                {author.avatar_url ? (
                  <Image
                    src={author.avatar_url}
                    alt={author.username}
                    width={32}
                    height={32}
                    className="w-8 h-8 rounded-full object-cover border border-border/50"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center font-bold text-xs border border-border/50">
                    {author.username.charAt(0).toUpperCase()}
                  </div>
                )}
              </Link>
              <div className="flex-1 space-y-1 bg-muted/30 p-3 rounded-lg border border-border/50 relative">
                <div className="flex items-center justify-between">
                  <Link
                    href={`/profile/${author.username}`}
                    className="font-medium text-sm text-foreground hover:text-rose-400 transition-colors"
                  >
                    {author.username}
                  </Link>
                  <time
                    dateTime={comment.created_at}
                    className="text-[10px] text-muted-foreground"
                  >
                    {new Intl.DateTimeFormat(locale, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                      timeZone: "UTC",
                    }).format(new Date(comment.created_at))}
                  </time>
                </div>
                <p className="text-sm text-foreground/90 whitespace-pre-wrap">
                  {comment.content}
                </p>
                {isOwner && (
                  <button
                    aria-label={t('deleteComment')}
                    disabled={isPending}
                    onClick={() => handleDeleteComment(comment.id)}
                    className="absolute top-2 right-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {loadError && <p role="alert" className="text-rose-400">{ui('Mobile.p30')}</p>}
      {(hasMore || loadError) && <Button variant="outline" onClick={() => void loadMore()} disabled={loadingMore}>{ui(loadingMore ? 'Auth.checking' : loadError ? 'Mobile.p29' : 'Feed.loadMore')}</Button>}
      {actionError && <p role="alert" className="text-rose-400">{ui('Mobile.p31')}</p>}

      {currentUserId ? (
        <form onSubmit={handleAddComment} className="mt-4 flex flex-col gap-3">
          <textarea
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            placeholder={t("addComment")}
            className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            maxLength={500}
            required
          />
          <div className="flex justify-end">
            <Button type="submit" disabled={isPending || !newComment.trim()}>
              {isPending ? ui("Auth.checking") : t("postComment")}
            </Button>
          </div>
        </form>
      ) : (
        <div className="text-sm text-muted-foreground bg-muted/20 p-4 rounded-lg text-center border border-dashed border-border/50">
          <Link href="/login" className="text-rose-400 hover:underline">
            {ui("Auth.signInBtn")}</Link>{" "}
          {ui("Post.addComment")}
        </div>
      )}
    </div>
  );
}
