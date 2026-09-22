"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type ToggleLikeResult =
  | { success: true; liked: boolean }
  | { success: false; error: string };

export async function toggleLike(postId: string): Promise<ToggleLikeResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Please sign in to like posts." };
  }

  if (!postId) {
    return { success: false, error: "Invalid post ID." };
  }

  try {
    // 检查当前用户是否已经点赞过该帖子
    const { data: existingLike, error: checkError } = await supabase
      .from("likes")
      .select("post_id")
      .eq("post_id", postId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (checkError) {
      console.error("[toggleLike] check error:", checkError.message);
      return { success: false, error: checkError.message };
    }

    if (existingLike) {
      // 取消点赞（通过 DB 触发器 on_like_change 自动将 posts.likes_count - 1）
      const { error: deleteError } = await supabase
        .from("likes")
        .delete()
        .eq("post_id", postId)
        .eq("user_id", user.id);

      if (deleteError) {
        console.error("[toggleLike] delete error:", deleteError.message);
        return { success: false, error: deleteError.message };
      }

      revalidatePath("/", "layout");
      return { success: true, liked: false };
    } else {
      // 增加点赞（通过 DB 触发器 on_like_change 自动将 posts.likes_count + 1）
      const { error: insertError } = await supabase
        .from("likes")
        .insert({
          post_id: postId,
          user_id: user.id,
        });

      if (insertError) {
        console.error("[toggleLike] insert error:", insertError.message);
        return { success: false, error: insertError.message };
      }

      revalidatePath("/", "layout");
      return { success: true, liked: true };
    }
  } catch (err: unknown) {
    console.error("[toggleLike] unexpected error:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to toggle like.",
    };
  }
}
