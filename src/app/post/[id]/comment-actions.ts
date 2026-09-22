"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { CommentWithAuthor } from "@/lib/supabase/types";

export async function addComment(postId: string, content: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "You must be signed in to comment." };
  }

  const normalizedContent = content.trim();
  if (!normalizedContent) {
    return { error: "Comment cannot be empty." };
  }
  if (normalizedContent.length > 500) {
    return { error: "Comment cannot exceed 500 characters." };
  }

  const { data, error } = await supabase
    .from("comments")
    .insert({
      post_id: postId,
      author_id: user.id,
      content: normalizedContent,
    })
    .select(
      `
      *,
      profiles:author_id (username, avatar_url)
    `
    )
    .single();

  if (error) {
    console.error("Failed to add comment:", error);
    return { error: "Failed to post comment." };
  }

  revalidatePath(`/post/${postId}`);
  return { success: true, comment: data as unknown as CommentWithAuthor };
}

export async function deleteComment(commentId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not signed in" };
  }

  // Delete directly; RLS will prevent deletion if not the author
  const { error } = await supabase
    .from("comments")
    .delete()
    .eq("id", commentId)
    .eq("author_id", user.id);

  if (error) {
    console.error("Failed to delete comment:", error);
    return { error: "Failed to delete comment." };
  }

  revalidatePath(`/post/[id]`, "page");
  return { success: true };
}
