"use client";

import { useState, useTransition } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateProfile } from "./actions";
import type { Profile } from "@/lib/supabase/types";
import { useRouter } from "next/navigation";
import { prepareImageUpload } from "@/lib/prepare-image-upload";

export function EditProfileDialog({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [isPreparing, setIsPreparing] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    const formData = new FormData(e.currentTarget);

    const avatar = formData.get("avatar");
    if (avatar instanceof File && avatar.size > 0) {
      if (avatar.size > 5 * 1024 * 1024) {
        setError("Avatar size must be less than 5MB");
        return;
      }
      setIsPreparing(true);
      try {
        formData.set("avatar", await prepareImageUpload(avatar, 400));
      } catch (error) {
        setError(error instanceof Error ? error.message : "Could not prepare the avatar.");
        setIsPreparing(false);
        return;
      }
      setIsPreparing(false);
    }

    startTransition(async () => {
      try {
        const result = await updateProfile(formData);
        if (result?.error) {
          setError(result.error);
        } else {
          setOpen(false);
          if (result?.newUsername && result.newUsername !== profile.username) {
            router.replace(`/profile/${result.newUsername}`);
          } else {
            router.refresh();
          }
        }
      } catch {
        setError("Failed to save the profile. Please try again.");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" />}>
        Edit Profile
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Edit profile</DialogTitle>
            <DialogDescription>
              Make changes to your profile here. Click save when you&apos;re done.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                name="username"
                defaultValue={profile.username}
                maxLength={30}
                minLength={3}
                pattern="^[a-zA-Z0-9_]+$"
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="bio">Bio</Label>
              <textarea
                id="bio"
                name="bio"
                className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                defaultValue={profile.bio || ""}
                maxLength={160}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="role">Role (e.g. Spanker, Switch)</Label>
                <Input
                  id="role"
                  name="role"
                  defaultValue={profile.role || ""}
                  maxLength={30}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="pronouns">Pronouns</Label>
                <Input
                  id="pronouns"
                  name="pronouns"
                  defaultValue={profile.pronouns || ""}
                  maxLength={20}
                />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="location_region">Location</Label>
              <Input
                id="location_region"
                name="location_region"
                defaultValue={profile.location_region || ""}
                maxLength={50}
                placeholder="e.g. Tokyo, NY"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="kinks">Kinks (comma separated)</Label>
              <Input
                id="kinks"
                name="kinks"
                defaultValue={profile.kinks?.join(", ") || ""}
                maxLength={100}
                placeholder="e.g. OTK, Paddle, Strict"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="muted_tags">Muted Tags (comma separated)</Label>
              <Input
                id="muted_tags"
                name="muted_tags"
                defaultValue={profile.muted_tags?.join(", ") || ""}
                maxLength={200}
                placeholder="e.g. vanilla, sfw"
              />
              <p className="text-xs text-muted-foreground">
                Posts containing these tags will be hidden from your feed.
              </p>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="avatar">Avatar Image</Label>
              <Input
                id="avatar"
                name="avatar"
                type="file"
                accept="image/png, image/jpeg, image/webp"
              />
              <p className="text-[10px] text-muted-foreground">
                Max size 5MB. Leave empty to keep current.
              </p>
            </div>
            {error && (
              <p className="text-sm text-destructive font-medium">{error}</p>
            )}
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={isPending || isPreparing}>
              {isPending || isPreparing ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
