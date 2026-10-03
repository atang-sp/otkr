"use client";
import { useInterfaceText } from "@/hooks/use-interface-text";


import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Heart, Link as LinkIcon, Trash2 } from "lucide-react";
import { toggleLike } from "@/app/actions/like";
import { deletePost } from "./actions";
import { useRouter } from "@/i18n/routing";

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
  const ui = useInterfaceText();

  const router = useRouter();
  const [isLiked, setIsLiked] = useState(initialIsLiked);
  const [likesCount, setLikesCount] = useState(initialLikesCount);
  const [isPendingLike, startTransitionLike] = useTransition();
  const [isPendingDelete, startTransitionDelete] = useTransition();
  const [error, setError] = useState('');

  const handleLike = () => {
    if (!currentUserId) {
      router.push("/login");
      return;
    }

    const nextLiked = !isLiked;
    setIsLiked(nextLiked);
    setLikesCount((prev) => (nextLiked ? prev + 1 : Math.max(0, prev - 1)));

    startTransitionLike(async () => {
      try {
      const result = await toggleLike(postId);
      if (!result.success) throw new Error();
      setError('');
      } catch {
        setIsLiked(!nextLiked);
        setLikesCount((prev) => (!nextLiked ? prev + 1 : Math.max(0, prev - 1)));
        setError(ui('Mobile.p31'));
      }
    });
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      alert(ui('Parity.copied'));
    } catch {
      setError(ui('Parity.copyFailed'));
    }
  };

  const handleDelete = () => {
    if (!confirm(ui('Mobile.p21'))) return;

    startTransitionDelete(async () => {
      try {
      const result = await deletePost(postId);
      if ('error' in result) {
        setError(ui('Mobile.p31'));
      } else {
        router.push("/");
      }
      } catch { setError(ui('Mobile.p31')); }
    });
  };

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {error && <p role="alert" className="w-full text-destructive">{error}</p>}
      <Button
        variant="ghost"
        size="icon"
        onClick={handleLike}
        disabled={isPendingLike}
        className={isLiked ? "text-rose-500 hover:text-rose-600" : "text-muted-foreground hover:text-rose-400"}
      >
        <Heart className={`w-5 h-5 ${isLiked ? "fill-current" : ""}`} />
        <span className="sr-only">{ui("Parity.like")}</span>
      </Button>
      <span className="text-sm font-mono font-medium -ml-1 mr-2">{likesCount}</span>

      <Button
        variant="ghost"
        size="icon"
        onClick={handleCopyLink}
        className="text-muted-foreground hover:text-foreground"
      >
        <LinkIcon className="w-5 h-5" />
        <span className="sr-only">{ui("Parity.copyLink")}</span>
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
          <span className="sr-only">{ui("Mobile.p20")}</span>
        </Button>
      )}
    </div>
  );
}
