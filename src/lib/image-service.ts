import sharp from "sharp";
import { deleteStoredImageUrls, getImageStorage } from "@/lib/storage";
import { uploadImageVariants } from "./image-upload";
import { encodePostImage } from "./image-encoding";
import type { Client } from '@otkr/api';

const MAX_INPUT_PIXELS = 40_000_000;

export interface ProcessedImages {
  originalUrl: string;
  compressedUrl: string;
  width: number;
  height: number;
}

/** Generate WebP variants, then upload them through the selected storage provider. */
export async function processAndUploadImage(
  userId: string,
  buffer: Buffer,
  username: string | undefined,
  client: Client
): Promise<ProcessedImages> {
  const { highResBuffer, lowResBuffer, width, height } = await encodePostImage(buffer, username);
  const storage = await getImageStorage(client, 'post');
  const urls = await uploadImageVariants(storage, userId, highResBuffer, lowResBuffer);
  return { ...urls, width, height };
}

/** Upload one square avatar instead of creating an unused HD copy. */
export async function processAndUploadAvatar(
  userId: string,
  buffer: Buffer,
  client: Client
): Promise<string> {
  const avatarBuffer = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize({ width: 400, height: 400, fit: "cover", withoutEnlargement: true })
    .webp({ quality: 80, effort: 4 })
    .toBuffer();

  const storage = await getImageStorage(client);
  const key = `${userId}/avatars/${Date.now()}-${crypto.randomUUID()}.webp`;
  try {
    return await storage.upload(key, avatarBuffer);
  } catch (error) {
    await storage.deleteKeys([key]).catch(() => undefined);
    throw error;
  }
}

/** Delete only URLs recognized by a configured storage provider. */
export async function deleteStoredImages(
  urls: Array<string | null | undefined>,
  client: Client,
  ownerId?: string
): Promise<void> {
  await deleteStoredImageUrls(urls, client, ownerId);
}
