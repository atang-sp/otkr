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
  if (!file || !(file instanceof File) || file.size === 0) {
    return { error: "Please select an image to upload." };
  }

  // 最大允许 20MB 原始图片
  const MAX_FILE_SIZE = 20 * 1024 * 1024;
  if (file.size > MAX_FILE_SIZE) {
    return { error: "Image file size cannot exceed 20MB." };
  }

  const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
  if (!allowedImageTypes.has(file.type)) {
    return { error: "Only valid JPG, PNG, and WebP images are allowed." };
  }

  const caption = String(formData.get("caption") || "").trim();
  if (caption.length > 1000) {
    return { error: "Caption cannot exceed 1000 characters." };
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

  let uploadResult: { originalUrl: string; compressedUrl: string; width: number; height: number };

  try {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const { processAndUploadImage } = await import("@/lib/image-service");
    uploadResult = await processAndUploadImage(user.id, buffer);
  } catch (err: unknown) {
    console.error("[createPost] Image optimization or upload error:", err);
    return {
      error:
        err instanceof Error
          ? err.message
          : "Failed to process and upload image. Please try again.",
    };
  }

  const { error: insertError } = await supabase.from("posts").insert({
    author_id: user.id,
    image_url: uploadResult.originalUrl,
    compressed_image_url: uploadResult.compressedUrl,
    caption: caption || null,
    tags,
    width: uploadResult.width,
    height: uploadResult.height,
    is_nsfw: isNsfw,
  });

  if (insertError) {
    console.error("[createPost] Database insert error:", insertError.message);
    const { deleteStoredImages } = await import("@/lib/image-service");
    await deleteStoredImages([
      uploadResult.originalUrl,
      uploadResult.compressedUrl,
    ]).catch((cleanupError: unknown) => {
      console.error("[createPost] Failed to clean up uploaded images:", cleanupError);
    });
    return { error: "Failed to save post. Please try again." };
  }

  revalidatePath("/", "layout");
  redirect("/");
}
