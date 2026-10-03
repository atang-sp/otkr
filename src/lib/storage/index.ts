import { createR2ImageStorage, hasR2Config } from "./r2";
import { createSupabaseImageStorage, createPrivatePostStorage } from "./supabase";
import type { ImageStorage } from "./types";
import type { Client } from '@otkr/api';

export type StorageProvider = "supabase" | "r2";

function selectedProvider(): StorageProvider {
  const value = process.env.IMAGE_STORAGE_PROVIDER?.trim() || "supabase";
  if (value !== "supabase" && value !== "r2") {
    throw new Error(`Unsupported IMAGE_STORAGE_PROVIDER: ${value}`);
  }
  return value;
}

export async function getImageStorage(client?: Client, purpose: 'avatar' | 'post' = 'avatar'): Promise<ImageStorage> {
  if (purpose === 'post') return createPrivatePostStorage(client);
  return selectedProvider() === "r2"
    ? createR2ImageStorage()
    : createSupabaseImageStorage(client);
}

/** Delete URLs from the active provider and any still-configured prior provider. */
export async function deleteStoredImageUrls(urls: Array<string | null | undefined>, client?: Client, ownerId?: string) {
  const providers: ImageStorage[] = [await createSupabaseImageStorage(client), await createPrivatePostStorage(client)];
  if (hasR2Config()) providers.push(createR2ImageStorage());

  let firstError: unknown;
  for (const provider of providers) {
    const keys = [...new Set(urls.flatMap((url) => {
      if (!url) return [];
      const key = provider.keyFromPublicUrl(url);
      return key && (!ownerId || key.startsWith(`${ownerId}/`)) ? [key] : [];
    }))];
    try {
      await provider.deleteKeys(keys);
    } catch (error) {
      firstError ??= error;
    }
  }
  if (firstError) throw firstError;
}
