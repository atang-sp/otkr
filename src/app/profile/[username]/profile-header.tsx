"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { EditProfileDialog } from "./edit-profile-dialog";
import { toggleFollow } from "./actions";
import type { Profile } from "@/lib/supabase/types";
import { useRouter } from "next/navigation";
import { CalendarDays, Link as LinkIcon, MapPin } from "lucide-react";

interface ProfileHeaderProps {
  profile: Profile;
  isOwner: boolean;
  initialIsFollowing: boolean;
  currentUserId?: string;
}

export function ProfileHeader({
  profile,
  isOwner,
  initialIsFollowing,
  currentUserId,
}: ProfileHeaderProps) {
  const router = useRouter();
  const [isFollowing, setIsFollowing] = useState(initialIsFollowing);
  const [isPending, startTransition] = useTransition();

  const handleFollowToggle = () => {
    if (!currentUserId) {
      router.push("/login");
      return;
    }

    const nextState = !isFollowing;
    setIsFollowing(nextState);

    startTransition(async () => {
      const result = await toggleFollow(profile.id);
      if (!result.success) {
        // Revert on error
        setIsFollowing(!nextState);
      }
    });
  };

  const joinDate = new Date(profile.created_at).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  return (
    <div className="flex flex-col md:flex-row gap-6 md:gap-10 items-start">
      <div className="shrink-0">
        {profile.avatar_url ? (
          <Image
            src={profile.avatar_url}
            alt={profile.username}
            width={120}
            height={120}
            className="w-24 h-24 md:w-32 md:h-32 rounded-full object-cover border-4 border-background shadow-md"
          />
        ) : (
          <div className="w-24 h-24 md:w-32 md:h-32 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center text-4xl font-bold border-4 border-background shadow-md">
            {profile.username.charAt(0).toUpperCase()}
          </div>
        )}
      </div>

      <div className="flex-1 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">
              {profile.username}
            </h1>
            <p className="text-sm text-muted-foreground">@{profile.username}</p>
          </div>

          <div className="flex items-center gap-3">
            {isOwner ? (
              <EditProfileDialog profile={profile} />
            ) : (
              <Button
                variant={isFollowing ? "outline" : "default"}
                className={!isFollowing ? "bg-foreground text-background hover:bg-foreground/90" : ""}
                onClick={handleFollowToggle}
                disabled={isPending}
              >
                {isFollowing ? "Following" : "Follow"}
              </Button>
            )}
          </div>
        </div>

        {profile.bio && (
          <div className="text-sm text-foreground/90 whitespace-pre-wrap max-w-2xl leading-relaxed">
            {profile.bio}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground pt-2">
          <div className="flex items-center gap-1.5">
            <CalendarDays className="w-4 h-4" />
            <span>Joined {joinDate}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
