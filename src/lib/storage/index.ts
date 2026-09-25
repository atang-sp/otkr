import { createR2ImageStorage, hasR2Config } from "./r2";
import { createSupabaseImageStorage } from "./supabase";
import type { ImageStorage } from "./types";

export type StorageProvider = "supabase" | "r2";

function selectedProvider(): StorageProvider {
  const value = process.env.IMAGE_STORAGE_PROVIDER?.trim() || "supabase";
  if (value !== "supabase" && value !== "r2") {
    throw new Error(`Unsupported IMAGE_STORAGE_PROVIDER: ${value}`);
  }
  return value;
}

export async function getImageStorage(): Promise<ImageStorage> {
  return selectedProvider() === "r2"
    ? createR2ImageStorage()
    : createSupabaseImageStorage();
}

/** Delete URLs from the active provider and any still-configured prior provider. */
export async function deleteStoredImageUrls(urls: Array<string | null | undefined>) {
  const providers: ImageStorage[] = [await createSupabaseImageStorage()];
  if (hasR2Config()) providers.push(createR2ImageStorage());

  let firstError: unknown;
  for (const provider of providers) {
    const keys = [...new Set(urls.flatMap((url) => {
      if (!url) return [];
      const key = provider.keyFromPublicUrl(url);
      return key ? [key] : [];
    }))];
    try {
      await provider.deleteKeys(keys);
    } catch (error) {
      firstError ??= error;
    }
  }
  if (firstError) throw firstError;
}
