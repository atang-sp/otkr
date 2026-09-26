"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type ToggleRepostResult =
  | { success: true; reposted: boolean }
  | { success: false; error: string };

export async function toggleRepost(postId: string): Promise<ToggleRepostResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Please sign in to repost posts." };
  }

  if (!postId) {
    return { success: false, error: "Invalid post ID." };
  }

  try {
    const { data: existingRepost, error: checkError } = await supabase
      .from("reposts")
      .select("post_id")
      .eq("post_id", postId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (checkError) {
      console.error("[toggleRepost] check error:", checkError.message);
      return { success: false, error: checkError.message };
    }

    if (existingRepost) {
      // Un-repost
      const { error: deleteError } = await supabase
        .from("reposts")
        .delete()
        .eq("post_id", postId)
        .eq("user_id", user.id);

      if (deleteError) {
        console.error("[toggleRepost] delete error:", deleteError.message);
        return { success: false, error: deleteError.message };
      }

      revalidatePath("/", "layout");
      return { success: true, reposted: false };
    } else {
      // Repost
      const { error: insertError } = await supabase
        .from("reposts")
        .insert({
          post_id: postId,
          user_id: user.id,
        });

      if (insertError) {
        console.error("[toggleRepost] insert error:", insertError.message);
        return { success: false, error: insertError.message };
      }

      revalidatePath("/", "layout");
      return { success: true, reposted: true };
    }
  } catch (err: unknown) {
    console.error("[toggleRepost] unexpected error:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to toggle repost.",
    };
  }
}
