"use client";

import { useState, useTransition } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useTranslations } from "next-intl";


import { Input } from "@/components/ui/input";
import { createReblog } from "@/app/actions/reblog";
import { toggleRepost } from "@/app/actions/repost";
import type { PostWithAuthor } from "@/lib/supabase/types";
import { Loader2 } from "lucide-react";

interface ReblogDialogProps {
  post: PostWithAuthor;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onQuickRepostSuccess: (reposted: boolean) => void;
  isReposted: boolean;
}

export function ReblogDialog({ post, open, onOpenChange, onQuickRepostSuccess, isReposted }: ReblogDialogProps) {
  const t = useTranslations("Post");
  const [caption, setCaption] = useState("");
  const [tags, setTags] = useState("");
  const [visibility, setVisibility] = useState<"public" | "followers_only" | "mutuals_only" | "private">("public");
  const [isPending, startTransition] = useTransition();

  const handleReblog = () => {
    startTransition(async () => {
      const tagArray = tags.split(",").map(t => t.trim().toLowerCase()).filter(Boolean);
      const res = await createReblog(post.id, caption, tagArray, visibility);
      if (res.success) {
        onOpenChange(false);
        // Clear state
        setCaption("");
        setTags("");
        setVisibility("public");
      } else {
        alert("Failed to reblog: " + res.error);
      }
    });
  };

  const handleQuickRepost = () => {
    startTransition(async () => {
      const res = await toggleRepost(post.id);
      if (res.success) {
        onQuickRepostSuccess(res.reposted);
        onOpenChange(false);
      } else {
        alert("Failed to quick repost: " + res.error);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{t("reblog")}</DialogTitle>
        </DialogHeader>
        
        <div className="space-y-4 py-4">
          <textarea
            placeholder={t("reblogWithComment")}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            className="w-full min-h-[100px] flex rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          />
          
          <div className="space-y-2">
            <label className="text-sm font-medium">Tags (comma separated)</label>
            <Input 
              placeholder="e.g. aesthetic, cool" 
              value={tags}
              onChange={(e) => setTags(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Visibility</label>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as "public" | "followers_only" | "mutuals_only" | "private")}
              className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="public" className="bg-background">Public</option>
              <option value="followers_only" className="bg-background">Followers Only</option>
              <option value="mutuals_only" className="bg-background">Mutuals Only</option>
              <option value="private" className="bg-background">Private (Only You)</option>
            </select>
          </div>
        </div>

        <DialogFooter className="flex flex-col sm:flex-row gap-2 sm:gap-0">
          <Button variant="outline" onClick={handleQuickRepost} disabled={isPending}>
            {isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            {isReposted ? "Undo Quick Repost" : "Quick Repost"}
          </Button>
          <Button onClick={handleReblog} disabled={isPending || (!caption && !tags)}>
            {isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            {t("publishReblog")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
