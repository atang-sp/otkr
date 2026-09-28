import sharp from "sharp";
import { deleteStoredImageUrls, getImageStorage } from "@/lib/storage";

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
  username?: string
): Promise<ProcessedImages> {
  const rawMetadata = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  if (!rawMetadata.width || !rawMetadata.height) {
    throw new Error("Could not parse image dimensions.");
  }

  const orientation = rawMetadata.orientation || 1;
  const isRotated = orientation >= 5;
  const width = isRotated ? rawMetadata.height : rawMetadata.width;
  const height = isRotated ? rawMetadata.width : rawMetadata.height;

  // Auto-rotate the image to its upright orientation before any further processing
  let image = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).rotate();

  if (username) {
    // Use a square SVG of size Math.min(width, height) to guarantee it's never larger than the base image,
    // regardless of whether EXIF orientation swap was applied by Sharp automatically or not.
    const S = Math.min(rawMetadata.width, rawMetadata.height);
    const fontSize = Math.max(16, Math.floor(S * 0.03));
    const svgWatermark = `
      <svg width="${S}" height="${S}">
        <text x="20" y="${S - 20}" font-family="sans-serif" font-weight="bold" font-size="${fontSize}px" fill="rgba(255, 255, 255, 0.6)" stroke="rgba(0, 0, 0, 0.6)" stroke-width="2">@${username}</text>
      </svg>
    `;
    image = image.composite([{ input: Buffer.from(svgWatermark), gravity: 'southwest', blend: 'over' }]);
  }

  const [highResBuffer, lowResBuffer] = await Promise.all([
    image.clone().resize({ width: 1920, withoutEnlargement: true })
      .webp({ quality: 85, effort: 4 }).toBuffer(),
    image.clone().resize({ width: 800, withoutEnlargement: true })
      .webp({ quality: 60, effort: 4 }).toBuffer(),
  ]);
  const highResMeta = await sharp(highResBuffer).metadata();
  if (!highResMeta.width || !highResMeta.height) {
    throw new Error("Could not determine processed image dimensions.");
  }

  const storage = await getImageStorage();
  // The first path segment is the owner ID required by Supabase Storage RLS.
  const highResKey = `${userId}/posts/${crypto.randomUUID()}-hd.webp`;
  const lowResKey = `${userId}/posts/${crypto.randomUUID()}-sd.webp`;
  try {
    const [originalUrl, compressedUrl] = await Promise.all([
      storage.upload(highResKey, highResBuffer),
      storage.upload(lowResKey, lowResBuffer),
    ]);
    return {
      originalUrl,
      compressedUrl,
      width: highResMeta.width,
      height: highResMeta.height,
    };
  } catch (error) {
    // A parallel upload may have succeeded.
    await storage.deleteKeys([highResKey, lowResKey]).catch(() => undefined);
    throw error;
  }
}

/** Upload one square avatar instead of creating an unused HD copy. */
export async function processAndUploadAvatar(
  userId: string,
  buffer: Buffer
): Promise<string> {
  const avatarBuffer = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize({ width: 400, height: 400, fit: "cover", withoutEnlargement: true })
    .webp({ quality: 80, effort: 4 })
    .toBuffer();

  const storage = await getImageStorage();
  const key = `${userId}/avatars/${Date.now()}-${crypto.randomUUID()}.webp`;
  return storage.upload(key, avatarBuffer);
}

/** Delete only URLs recognized by a configured storage provider. */
export async function deleteStoredImages(
  urls: Array<string | null | undefined>
): Promise<void> {
  await deleteStoredImageUrls(urls);
}
