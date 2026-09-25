import { createClient } from "@/lib/supabase/server";
import type { ImageStorage } from "./types";

const BUCKET = "posts";

export async function createSupabaseImageStorage(): Promise<ImageStorage> {
  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!projectUrl || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("Supabase Storage configuration is incomplete.");
  }

  const origin = new URL(projectUrl).origin;
  const pathPrefix = `/storage/v1/object/public/${BUCKET}/`;
  const bucket = (await createClient()).storage.from(BUCKET);

  return {
    async upload(key, body) {
      const { error } = await bucket.upload(key, body, {
        contentType: "image/webp",
        cacheControl: "31536000",
        upsert: false,
      });
      if (error) throw error;
      return bucket.getPublicUrl(key).data.publicUrl;
    },
    async deleteKeys(keys) {
      if (keys.length === 0) return;
      const { error } = await bucket.remove(keys);
      if (error) throw error;
    },
    keyFromPublicUrl(value) {
      try {
        const url = new URL(value);
        if (url.origin !== origin || !url.pathname.startsWith(pathPrefix)) {
          return null;
        }
        const key = decodeURIComponent(url.pathname.slice(pathPrefix.length));
        return key || null;
      } catch {
        return null;
      }
    },
  };
}
