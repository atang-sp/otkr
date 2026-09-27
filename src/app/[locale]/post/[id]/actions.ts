"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function deletePost(postId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not logged in" };
  }

  // Fetch the post to verify ownership and remember all stored variants.
  const { data: post, error: fetchError } = await supabase
    .from("posts")
    .select("*")
    .eq("id", postId)
    .maybeSingle();

  if (fetchError || !post) {
    return { error: "Post not found" };
  }

  if (post.author_id !== user.id) {
    return { error: "You can only delete your own posts" };
  }

  // Delete the row first so a storage failure can never leave a live post with
  // a broken image. RLS and the author filter both enforce ownership.
  const { error: dbError, count } = await supabase
    .from("posts")
    .delete({ count: "exact" })
    .eq("id", postId)
    .eq("author_id", user.id);

  if (dbError || count !== 1) {
    console.error("Failed to delete post from db:", dbError);
    return { error: "Failed to delete post" };
  }

  const { deleteStoredImages } = await import("@/lib/image-service");
  const imageUrls = [post.image_url, post.compressed_image_url];
  await deleteStoredImages(imageUrls).catch((storageError: unknown) => {
    // The post is already gone; log an orphan for later cleanup rather than
    // presenting a failed deletion to the user.
    console.error("Failed to delete post images:", storageError);
  });

  revalidatePath("/", "layout");
  return { success: true };
}
