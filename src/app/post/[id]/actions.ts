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

  // Fetch the post to verify ownership and get image URL
  const { data: post } = await supabase
    .from("posts")
    .select("author_id, image_url")
    .eq("id", postId)
    .single();

  if (!post) {
    return { error: "Post not found" };
  }

  if (post.author_id !== user.id) {
    return { error: "You can only delete your own posts" };
  }

  // Extract storage path from public URL
  // Example URL: https://xxx.supabase.co/storage/v1/object/public/posts/123/456.webp
  try {
    const urlParts = post.image_url.split("/public/posts/");
    if (urlParts.length > 1) {
      const filePath = urlParts[1];
      
      // Delete from storage
      const { error: storageError } = await supabase.storage
        .from("posts")
        .remove([filePath]);

      if (storageError) {
        console.error("Failed to delete image from storage:", storageError);
        // Continue to delete from DB anyway to prevent orphaned DB records
      }
    }
  } catch (err) {
    console.error("Error parsing image URL for deletion", err);
  }

  // Delete from database
  const { error: dbError } = await supabase
    .from("posts")
    .delete()
    .eq("id", postId);

  if (dbError) {
    console.error("Failed to delete post from db:", dbError);
    return { error: "Failed to delete post" };
  }

  revalidatePath("/", "layout");
  return { success: true };
}
