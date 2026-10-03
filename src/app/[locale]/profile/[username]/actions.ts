"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { failure } from "@otkr/api";
import { saveProfile } from "@/lib/user-operations";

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
  try {
    const result = await saveProfile(await createClient(), formData);
    revalidatePath("/", "layout");
    return { success: true, newUsername: result.username };
  } catch (error) {
    return failure(error);
  }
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
