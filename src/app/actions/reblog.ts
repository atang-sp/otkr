"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function createReblog(
  parentPostId: string,
  caption: string,
  tags: string[],
  visibility: "public" | "followers_only" | "mutuals_only" | "private"
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Unauthorized" };
  }

  // 1. Fetch parent post
  const { data: parentPost, error: parentError } = await supabase
    .from("posts")
    .select("*")
    .eq("id", parentPostId)
    .single();

  if (parentError || !parentPost) {
    return { success: false, error: "Parent post not found" };
  }

  // 2. Compute root and trail
  const root_post_id = parentPost.root_post_id || parentPost.id;
  const trail_ids = [...(parentPost.trail_ids || []), parentPost.id];
  
  // 3. We copy the image info so we don't have to resolve the root post just to render the image
  // Unless we want the image to belong ONLY to root, but copying references is cheap and fast for queries.
  const image_url = parentPost.image_url;
  const compressed_image_url = parentPost.compressed_image_url;
  const width = parentPost.width;
  const height = parentPost.height;

  const { data: newPost, error: insertError } = await supabase
    .from("posts")
    .insert({
      author_id: user.id,
      caption: caption || null,
      tags: tags || [],
      visibility,
      parent_post_id: parentPostId,
      root_post_id,
      trail_ids,
      image_url,
      compressed_image_url,
      width,
      height
    })
    .select("id")
    .single();

  if (insertError) {
    console.error("Reblog error:", insertError.message);
    return { success: false, error: insertError.message };
  }

  revalidatePath("/", "layout");
  return { success: true, postId: newPost.id };
}
