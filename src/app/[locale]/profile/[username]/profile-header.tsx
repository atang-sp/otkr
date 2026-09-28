"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { EditProfileDialog } from "./edit-profile-dialog";
import { useTranslations } from "next-intl";
import { toggleFollow, toggleBlock } from "./actions";
import type { Profile } from "@/lib/supabase/types";
import { useRouter, Link } from "@/i18n/routing";
import { CalendarDays, Ban, Sparkles, Settings, MessageSquare, Link as LinkIcon } from "lucide-react";

interface ProfileHeaderProps {
  profile: Profile;
  isOwner: boolean;
  initialIsFollowing: boolean;
  initialIsBlocked?: boolean;
  currentUserId?: string;
}

export function ProfileHeader({
  profile,
  isOwner,
  initialIsFollowing,
  initialIsBlocked = false,
  currentUserId,
}: ProfileHeaderProps) {
  const t = useTranslations("Profile");
  const router = useRouter();
  const [isFollowing, setIsFollowing] = useState(initialIsFollowing);
  const [isBlocked, setIsBlocked] = useState(initialIsBlocked);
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
        setIsFollowing(!nextState);
      }
    });
  };

  const handleBlockToggle = () => {
    if (!currentUserId) {
      router.push("/login");
      return;
    }

    const nextState = !isBlocked;
    setIsBlocked(nextState);
    if (nextState) setIsFollowing(false);

    startTransition(async () => {
      const result = await toggleBlock(profile.id);
      if (!result.success) {
        setIsBlocked(!nextState);
      }
    });
  };

    const handleCopyAskLink = () => {
    const url = typeof window !== 'undefined' ? `${window.location.origin}/profile/${profile.username}/ask` : '';
    navigator.clipboard.writeText(url);
    alert('Ask Box link copied! Share it on Twitter to get questions.');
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
              <div className="flex items-center gap-2 flex-wrap">
                <EditProfileDialog profile={profile} />
                <Link
                  href="/bottles"
                  className={buttonVariants({ variant: "outline" }) + " gap-1.5 font-medium"}
                >
                  <Sparkles className="w-4 h-4 text-purple-400" />
                  <span>{t("bottlesTab")}</span>
                </Link>
                <Button variant="outline" size="sm" onClick={handleCopyAskLink} className="gap-1.5 font-medium border-rose-500/30 text-rose-500 hover:bg-rose-500/10">
                  <LinkIcon className="w-4 h-4" />
                  <span>Share Ask Box</span>
                </Button>
                <Link
                  href="/settings"
                  className={buttonVariants({ variant: "outline", size: "icon" })}
                  title={t("settings")}
                >
                  <Settings className="w-4 h-4" />
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  variant={isFollowing ? "outline" : "default"}
                  className={!isFollowing ? "bg-foreground text-background hover:bg-foreground/90" : ""}
                  onClick={handleFollowToggle}
                  disabled={isPending || isBlocked}
                >
                  {isFollowing ? "Following" : "Follow"}
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className={isBlocked ? "bg-destructive/10 text-destructive border-destructive/20 hover:bg-destructive/20" : "text-muted-foreground"}
                  onClick={handleBlockToggle}
                  disabled={isPending}
                  title={isBlocked ? t("unblockUser") : t("blockUser")}
                >
                  <Ban className="w-4 h-4" />
                </Button>
                
                {!isBlocked && (
                  <>
                    <Button variant="outline" onClick={() => router.push(`/messages/new?to=${profile.id}`)}>{t("message")}</Button>
                    <Button variant="outline" className="gap-1.5 border-rose-500/30 text-rose-500 hover:bg-rose-500/10" onClick={() => router.push(`/profile/${profile.username}/ask`)}>
                      <MessageSquare className="w-4 h-4" />
                      <span>Ask</span>
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1 pb-2">
          {profile.role && (
            <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-500 text-xs font-medium border border-rose-500/20">
              {profile.role}
            </span>
          )}
          {profile.pronouns && (
            <span className="px-2 py-0.5 rounded-md bg-muted text-muted-foreground text-xs font-medium">
              {profile.pronouns}
            </span>
          )}
          {profile.location_region && (
            <span className="px-2 py-0.5 rounded-md bg-muted text-muted-foreground text-xs font-medium">
              📍 {profile.location_region}
            </span>
          )}
          {profile.kinks && profile.kinks.map(kink => (
            <span key={kink} className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-xs font-medium">
              {kink}
            </span>
          ))}
        </div>

        {profile.bio && (
          <div className="text-sm text-foreground/90 whitespace-pre-wrap max-w-2xl leading-relaxed">
            {profile.bio}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground pt-2">
          <div className="flex items-center gap-1.5">
            <CalendarDays className="w-4 h-4" />
            <span>{t("joined", { date: joinDate })}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
