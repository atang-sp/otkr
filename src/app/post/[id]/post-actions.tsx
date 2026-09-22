"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Heart, Link as LinkIcon, Trash2 } from "lucide-react";
import { toggleLike } from "@/app/actions/like";
import { deletePost } from "./actions";
import { useRouter } from "next/navigation";

interface PostActionsProps {
  postId: string;
  isOwner: boolean;
  initialLikesCount: number;
  initialIsLiked: boolean;
  currentUserId?: string;
}

export function PostActions({
  postId,
  isOwner,
  initialLikesCount,
  initialIsLiked,
  currentUserId,
}: PostActionsProps) {
  const router = useRouter();
  const [isLiked, setIsLiked] = useState(initialIsLiked);
  const [likesCount, setLikesCount] = useState(initialLikesCount);
  const [isPendingLike, startTransitionLike] = useTransition();
  const [isPendingDelete, startTransitionDelete] = useTransition();

  const handleLike = () => {
    if (!currentUserId) {
      router.push("/login");
      return;
    }

    const nextLiked = !isLiked;
    setIsLiked(nextLiked);
    setLikesCount((prev) => (nextLiked ? prev + 1 : Math.max(0, prev - 1)));

    startTransitionLike(async () => {
      const result = await toggleLike(postId);
      if (!result.success) {
        setIsLiked(!nextLiked);
        setLikesCount((prev) => (!nextLiked ? prev + 1 : Math.max(0, prev - 1)));
      }
    });
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      alert("Link copied to clipboard!");
    } catch (error) {
      console.error("Failed to copy link", error);
      alert("Could not copy the link. Please copy it from the address bar.");
    }
  };

  const handleDelete = () => {
    if (!confirm("Are you sure you want to delete this post? This action cannot be undone.")) return;

    startTransitionDelete(async () => {
      const result = await deletePost(postId);
      if (result?.error) {
        alert(result.error);
      } else {
        router.push("/");
      }
    });
  };

  return (
    <div className="flex items-center gap-2">
      <Button
        variant="ghost"
        size="icon"
        onClick={handleLike}
        disabled={isPendingLike}
        className={isLiked ? "text-rose-500 hover:text-rose-600" : "text-muted-foreground hover:text-rose-400"}
      >
        <Heart className={`w-5 h-5 ${isLiked ? "fill-current" : ""}`} />
        <span className="sr-only">Like</span>
      </Button>
      <span className="text-sm font-mono font-medium -ml-1 mr-2">{likesCount}</span>

      <Button
        variant="ghost"
        size="icon"
        onClick={handleCopyLink}
        className="text-muted-foreground hover:text-foreground"
      >
        <LinkIcon className="w-5 h-5" />
        <span className="sr-only">Copy Link</span>
      </Button>

      {isOwner && (
        <Button
          variant="ghost"
          size="icon"
          onClick={handleDelete}
          disabled={isPendingDelete}
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="w-5 h-5" />
          <span className="sr-only">Delete Post</span>
        </Button>
      )}
    </div>
  );
}
