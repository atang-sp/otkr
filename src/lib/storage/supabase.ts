import { createClient } from "@/lib/supabase/server";
import type { ImageStorage } from "./types";
import type { Client } from '@otkr/api';
import { POST_MEDIA_BUCKET, POST_MEDIA_PREFIX, privatePostMediaKey } from '@otkr/api';

const BUCKET = "posts";
/** All new post images use a private bucket, including public-to-members posts. */
export async function createPrivatePostStorage(client?: Client): Promise<ImageStorage> {
  const bucket = (client ?? await createClient()).storage.from(POST_MEDIA_BUCKET);
  return {
    async upload(key, body) {
      const { error } = await bucket.upload(key, body, { contentType: 'image/webp', cacheControl: '0', upsert: false });
      if (error) throw error;
      return POST_MEDIA_PREFIX + key;
    },
    async deleteKeys(keys) { if (keys.length) { const { error } = await bucket.remove(keys); if (error) throw error; } },
    keyFromPublicUrl: privatePostMediaKey,
  };
}

export async function createSupabaseImageStorage(client?: Client): Promise<ImageStorage> {
  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!projectUrl || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("Supabase Storage configuration is incomplete.");
  }

  const origin = new URL(projectUrl).origin;
  const pathPrefix = `/storage/v1/object/public/${BUCKET}/`;
  const bucket = (client ?? await createClient()).storage.from(BUCKET);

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
