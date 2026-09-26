"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";

export async function toggleFollow(followingId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not logged in" };
  }

  if (user.id === followingId) {
    return { success: false, error: "Cannot follow yourself" };
  }

  // Check if following
  const { data: followRecord } = await supabase
    .from("follows")
    .select("*")
    .eq("follower_id", user.id)
    .eq("following_id", followingId)
    .maybeSingle();

  if (followRecord) {
    // Unfollow
    const { error } = await supabase
      .from("follows")
      .delete()
      .eq("follower_id", user.id)
      .eq("following_id", followingId);

    if (error) {
      console.error("Unfollow error", error);
      return { success: false, error: "Failed to unfollow" };
    }
  } else {
    // Follow
    const { error } = await supabase.from("follows").insert({
      follower_id: user.id,
      following_id: followingId,
    });

    if (error) {
      console.error("Follow error", error);
      return { success: false, error: "Failed to follow" };
    }
  }

  revalidatePath("/profile/[username]", "page");
  revalidatePath("/following");
  return { success: true };
}

export async function updateProfile(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not logged in" };
  }

  const username = String(formData.get("username") || "").trim();
  const bio = String(formData.get("bio") || "").trim();
  const avatarFile = formData.get("avatar") as File | null;

  if (!username) {
    return { error: "Username is required" };
  }
  if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
    return {
      error: "Username must be 3-30 characters (letters, numbers, and underscores only)",
    };
  }
  if (bio.length > 160) {
    return { error: "Bio cannot exceed 160 characters" };
  }

  // Check for username conflicts
  const { data: existingUser } = await supabase
    .from("profiles")
    .select("id")
    .eq("username", username)
    .neq("id", user.id)
    .maybeSingle();

  if (existingUser) {
    return { error: "Username is already taken" };
  }

  let avatarUrl: string | undefined = undefined;
  let previousAvatarUrl: string | null = null;

  if (avatarFile && avatarFile.size > 0) {
    if (avatarFile.size > 5 * 1024 * 1024) {
      return { error: "Avatar size must be less than 5MB" };
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(avatarFile.type)) {
      return { error: "Avatar must be a JPG, PNG, or WebP image" };
    }

    try {
      const { data: currentProfile } = await supabase
        .from("profiles")
        .select("avatar_url")
        .eq("id", user.id)
        .single();
      previousAvatarUrl = currentProfile?.avatar_url ?? null;

      const arrayBuffer = await avatarFile.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const { processAndUploadAvatar } = await import("@/lib/image-service");
      avatarUrl = await processAndUploadAvatar(user.id, buffer);
    } catch (error: unknown) {
      console.error("Avatar upload error", error);
      return { error: "Failed to upload avatar image" };
    }
  }

  const updateData: Database["public"]["Tables"]["profiles"]["Update"] = {
    username,
    bio,
    role: formData.get("role") ? String(formData.get("role")).trim() : null,
    pronouns: formData.get("pronouns") ? String(formData.get("pronouns")).trim() : null,
    location_region: formData.get("location_region") ? String(formData.get("location_region")).trim() : null,
    kinks: formData.get("kinks") 
      ? String(formData.get("kinks"))
          .split(",")
          .map(k => k.trim())
          .filter(Boolean) 
      : null,
    muted_tags: formData.get("muted_tags") 
      ? String(formData.get("muted_tags"))
          .split(",")
          .map(k => k.trim().toLowerCase())
          .filter(Boolean) 
      : [],
  };
  if (avatarUrl) {
    updateData.avatar_url = avatarUrl;
  }

  const { error } = await supabase
    .from("profiles")
    .update(updateData)
    .eq("id", user.id);

  if (error) {
    console.error("Update profile error", error);
    if (avatarUrl) {
      const { deleteStoredImages } = await import("@/lib/image-service");
      await deleteStoredImages([avatarUrl]).catch((cleanupError: unknown) => {
        console.error("Failed to clean up new avatar", cleanupError);
      });
    }
    return { error: "Failed to update profile" };
  }

  if (avatarUrl && previousAvatarUrl) {
    const { deleteStoredImages } = await import("@/lib/image-service");
    await deleteStoredImages([previousAvatarUrl]).catch((cleanupError: unknown) => {
      console.error("Failed to remove previous avatar", cleanupError);
    });

  }

  // If username changed, we should probably redirect, but we'll let the client handle it if needed
  // Since we rely on the old username in the URL, if they change it, they will get a 404 on refresh unless redirected.
  // We'll revalidate layout to update navbar, and we can trigger a hard redirect via a different approach or let the user handle it.
  revalidatePath("/", "layout");
  
  return { success: true, newUsername: username };
}

export async function toggleBlock(targetId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not logged in" };
  }

  if (user.id === targetId) {
    return { success: false, error: "Cannot block yourself" };
  }

  // Check if blocked
  const { data: blockRecord } = await supabase
    .from("blocks")
    .select("*")
    .eq("blocker_id", user.id)
    .eq("blocked_id", targetId)
    .maybeSingle();

  if (blockRecord) {
    // Unblock
    const { error } = await supabase
      .from("blocks")
      .delete()
      .eq("blocker_id", user.id)
      .eq("blocked_id", targetId);

    if (error) {
      console.error("Unblock error", error);
      return { success: false, error: "Failed to unblock" };
    }
  } else {
    // Block
    const { error } = await supabase.from("blocks").insert({
      blocker_id: user.id,
      blocked_id: targetId,
    });

    if (error) {
      console.error("Block error", error);
      return { success: false, error: "Failed to block" };
    }
  }

  revalidatePath("/profile/[username]", "page");
  revalidatePath("/following");
  return { success: true };
}
