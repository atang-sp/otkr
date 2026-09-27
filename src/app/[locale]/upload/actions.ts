"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createPost(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "You must be signed in to post." };
  }

  const file = formData.get("image") as File | null;
  const hasFile = file && file instanceof File && file.size > 0;
  
  const title = String(formData.get("title") || "").trim() || null;
  const caption = String(formData.get("caption") || "").trim();
  const rawAskIds = String(formData.get("ask_ids") || "");
  const askIds = rawAskIds ? rawAskIds.split(',') : [];

  if (!hasFile && !caption) {
    return { error: "Please provide either an image or text content." };
  }

  if (title && title.length > 200) {
    return { error: "Title cannot exceed 200 characters." };
  }

  if (hasFile) {
    // 最大允许 20MB 原始图片
    const MAX_FILE_SIZE = 20 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE) {
      return { error: "Image file size cannot exceed 20MB." };
    }

    const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!allowedImageTypes.has(file.type)) {
      return { error: "Only valid JPG, PNG, and WebP images are allowed." };
    }
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_premium, username")
    .eq("id", user.id)
    .single();
    
  const isPremium = profile?.is_premium ?? false;
  const username = profile?.username;
  const maxCaptionLength = isPremium ? 50000 : 10000;

  if (caption.length > maxCaptionLength) {
    return { error: `Content cannot exceed ${maxCaptionLength} characters.` };
  }
  // 解析并清洗标签（支持空格、逗号与 # 前缀分隔）
  const rawTags = String(formData.get("tags") || "");
  const tags = Array.from(
    new Set(
      rawTags
        .split(/[\s,，#]+/)
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length > 0 && t.length <= 30)
    )
  ).slice(0, 10);

  const isNsfw =
    formData.get("is_nsfw") === "true" || formData.get("is_nsfw") === "on";
  const visibility = (formData.get("visibility") as string) || "public";

  let uploadResult: { originalUrl: string | null; compressedUrl: string | null; width: number | null; height: number | null } = {
    originalUrl: null,
    compressedUrl: null,
    width: null,
    height: null,
  };

  if (hasFile) {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const { processAndUploadImage } = await import("@/lib/image-service");
      const result = await processAndUploadImage(user.id, buffer, username);
      uploadResult = {
        originalUrl: result.originalUrl,
        compressedUrl: result.compressedUrl,
        width: result.width,
        height: result.height,
      };
    } catch (err: unknown) {
      console.error("[createPost] Image optimization or upload error:", err);
      return {
        error:
          err instanceof Error
            ? err.message
            : "Failed to process and upload image. Please try again.",
      };
    }
  }

  const { data: post, error: insertError } = await supabase.from("posts").insert({
    author_id: user.id,
    title,
    image_url: uploadResult.originalUrl,
    compressed_image_url: uploadResult.compressedUrl,
    caption: caption || null,
    tags,
    width: uploadResult.width,
    height: uploadResult.height,
    is_nsfw: isNsfw,
    visibility: visibility as "public" | "followers_only" | "mutuals_only" | "private" | undefined,
  }).select('id').single();

  if (insertError) {
    console.error("[createPost] Database insert error:", insertError.message);
    if (uploadResult.originalUrl) {
      const { deleteStoredImages } = await import("@/lib/image-service");
      await deleteStoredImages([
        uploadResult.originalUrl,
        uploadResult.compressedUrl as string,
      ]).catch((cleanupError: unknown) => {
        console.error("[createPost] Failed to clean up uploaded images:", cleanupError);
      });
    }
    return { error: "Failed to save post. Please try again." };
  }

  if (askIds.length > 0) {
    const { error: askUpdateError } = await supabase
      .from('asks')
      .update({ post_id: post.id, status: 'ANSWERED' })
      .in('id', askIds)
      .eq('recipient_id', user.id);
    
    if (askUpdateError) {
      console.error("[createPost] Failed to update asks:", askUpdateError);
    }
  }

  revalidatePath("/", "layout");
  redirect("/");
}
