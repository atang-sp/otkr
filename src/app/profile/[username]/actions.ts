"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { uploadPostImage } from "@/lib/image-service";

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

  if (avatarFile && avatarFile.size > 0) {
    if (avatarFile.size > 5 * 1024 * 1024) {
      return { error: "Avatar size must be less than 5MB" };
    }

    try {
      const arrayBuffer = await avatarFile.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      // We reuse the uploadPostImage which uploads to "posts" bucket for now
      const result = await uploadPostImage(supabase, user.id, buffer);
      avatarUrl = result.imageUrl;
    } catch (err: unknown) {
      return { error: "Failed to upload avatar image" };
    }
  }

  const updateData: any = { username, bio };
  if (avatarUrl) {
    updateData.avatar_url = avatarUrl;
  }

  const { error } = await supabase
    .from("profiles")
    .update(updateData)
    .eq("id", user.id);

  if (error) {
    console.error("Update profile error", error);
    return { error: "Failed to update profile" };
  }

  // If username changed, we should probably redirect, but we'll let the client handle it if needed
  // Since we rely on the old username in the URL, if they change it, they will get a 404 on refresh unless redirected.
  // We'll revalidate layout to update navbar, and we can trigger a hard redirect via a different approach or let the user handle it.
  revalidatePath("/", "layout");
  
  return { success: true, newUsername: username };
}
