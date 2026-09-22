import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

export interface ProcessedImage {
  buffer: Buffer;
  width: number;
  height: number;
  mimeType: string;
}

/**
 * 使用 sharp 压缩图片并转换为 WebP 格式
 * 限制最大宽度 1920px，保持宽高比
 */
export async function optimizeImage(buffer: Buffer): Promise<ProcessedImage> {
  const image = sharp(buffer);
  const metadata = await image.metadata();

  if (!metadata.width || !metadata.height) {
    throw new Error("Could not parse image dimensions.");
  }

  const maxWidth = 1920;
  const shouldResize = metadata.width > maxWidth;

  let pipeline = image;
  if (shouldResize) {
    pipeline = pipeline.resize({ width: maxWidth, withoutEnlargement: true });
  }

  const webpBuffer = await pipeline.webp({ quality: 82, effort: 4 }).toBuffer();
  const finalMeta = await sharp(webpBuffer).metadata();

  return {
    buffer: webpBuffer,
    width: finalMeta.width || metadata.width,
    height: finalMeta.height || metadata.height,
    mimeType: "image/webp",
  };
}

/**
 * 将图片上传至 Storage 并返回可公开访问的 URL
 * 默认使用 Supabase Storage 'posts' 存储桶
 */
export async function uploadPostImage(
  supabase: SupabaseClient<Database>,
  userId: string,
  buffer: Buffer
): Promise<{ imageUrl: string; width: number; height: number }> {
  const optimized = await optimizeImage(buffer);
  const fileName = `${userId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.webp`;

  const { error: uploadError } = await supabase.storage
    .from("posts")
    .upload(fileName, optimized.buffer, {
      contentType: "image/webp",
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadError) {
    console.error("[storage.uploadPostImage] failed:", uploadError);
    throw new Error(`Failed to upload image: ${uploadError.message}`);
  }

  const { data: publicUrlData } = supabase.storage
    .from("posts")
    .getPublicUrl(fileName);

  return {
    imageUrl: publicUrlData.publicUrl,
    width: optimized.width,
    height: optimized.height,
  };
}
