"use client";

import { useTranslations } from "next-intl";

import { useState, useTransition } from "react";
import Image from "next/image";
import { Link } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { addComment, deleteComment } from "./comment-actions";
import { Trash2 } from "lucide-react";
import type { CommentWithAuthor } from "@/lib/supabase/types";

export function Comments({
  postId,
  initialComments,
  currentUserId,
}: {
  postId: string;
  initialComments: CommentWithAuthor[];
  currentUserId?: string;
}) {
  const t = useTranslations("Post");
  const [comments, setComments] = useState(initialComments);
  const [newComment, setNewComment] = useState("");
  const [isPending, startTransition] = useTransition();

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim() || isPending) return;

    startTransition(async () => {
      const result = await addComment(postId, newComment);
      if (result?.error) {
        alert(result.error);
      } else if (result?.comment) {
        setComments((current) => [...current, result.comment]);
        setNewComment("");
      }
    });
  };

  const handleDeleteComment = (commentId: string) => {
    if (!confirm("Delete this comment?")) return;

    startTransition(async () => {
      const result = await deleteComment(commentId);
      if (result?.error) {
        alert(result.error);
      } else {
        setComments((current) => current.filter((comment) => comment.id !== commentId));
      }
    });
  };

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-bold text-foreground">
        Comments ({comments.length})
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
                    {new Intl.DateTimeFormat("en-US", {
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
              {isPending ? "Posting..." : "Post Comment"}
            </Button>
          </div>
        </form>
      ) : (
        <div className="text-sm text-muted-foreground bg-muted/20 p-4 rounded-lg text-center border border-dashed border-border/50">
          <Link href="/login" className="text-rose-400 hover:underline">
            Sign in
          </Link>{" "}
          to leave a comment.
        </div>
      )}
    </div>
  );
}
