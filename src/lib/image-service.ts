import sharp from "sharp";
import {
  DeleteObjectsCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const MAX_INPUT_PIXELS = 40_000_000;

type R2Config = {
  bucketName: string;
  publicUrl: URL;
  client: S3Client;
};

export interface ProcessedImages {
  originalUrl: string;
  compressedUrl: string;
  width: number;
  height: number;
}

function getR2Config(): R2Config {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();
  const publicUrlValue = process.env.R2_PUBLIC_URL?.trim();

  if (
    !accountId ||
    !accessKeyId ||
    !secretAccessKey ||
    !bucketName ||
    !publicUrlValue
  ) {
    throw new Error("Cloudflare R2 configuration is incomplete.");
  }

  let publicUrl: URL;
  try {
    publicUrl = new URL(
      publicUrlValue.endsWith("/") ? publicUrlValue : `${publicUrlValue}/`
    );
  } catch {
    throw new Error("R2_PUBLIC_URL must be a valid absolute URL.");
  }

  if (publicUrl.protocol !== "https:") {
    throw new Error("R2_PUBLIC_URL must use HTTPS.");
  }

  return {
    bucketName,
    publicUrl,
    client: new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
}

function publicObjectUrl(publicUrl: URL, key: string): string {
  return new URL(key, publicUrl).toString();
}

async function uploadWebp(
  config: R2Config,
  key: string,
  body: Buffer
): Promise<void> {
  await config.client.send(
    new PutObjectCommand({
      Bucket: config.bucketName,
      Key: key,
      Body: body,
      ContentType: "image/webp",
      CacheControl: "public, max-age=31536000, immutable",
    })
  );
}

async function deleteKeys(config: R2Config, keys: string[]): Promise<void> {
  if (keys.length === 0) return;

  await config.client.send(
    new DeleteObjectsCommand({
      Bucket: config.bucketName,
      Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
    })
  );
}

/** Generates HD and bandwidth-friendly WebP variants and uploads them to R2. */
export async function processAndUploadImage(
  userId: string,
  buffer: Buffer
): Promise<ProcessedImages> {
  const image = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS });
  const metadata = await image.metadata();

  if (!metadata.width || !metadata.height) {
    throw new Error("Could not parse image dimensions.");
  }

  const [highResBuffer, lowResBuffer] = await Promise.all([
    image
      .clone()
      .rotate()
      .resize({ width: 1920, withoutEnlargement: true })
      .webp({ quality: 85, effort: 4 })
      .toBuffer(),
    image
      .clone()
      .rotate()
      .resize({ width: 800, withoutEnlargement: true })
      .webp({ quality: 60, effort: 4 })
      .toBuffer(),
  ]);

  const highResMeta = await sharp(highResBuffer).metadata();
  if (!highResMeta.width || !highResMeta.height) {
    throw new Error("Could not determine processed image dimensions.");
  }

  const config = getR2Config();
  // Use unrelated object names so the public SD URL does not reveal the HD URL.
  const highResKey = `posts/${userId}/${crypto.randomUUID()}-hd.webp`;
  const lowResKey = `posts/${userId}/${crypto.randomUUID()}-sd.webp`;

  try {
    await Promise.all([
      uploadWebp(config, highResKey, highResBuffer),
      uploadWebp(config, lowResKey, lowResBuffer),
    ]);
  } catch (error) {
    // One parallel upload may have succeeded.
    await deleteKeys(config, [highResKey, lowResKey]).catch(() => undefined);
    throw error;
  }

  return {
    originalUrl: publicObjectUrl(config.publicUrl, highResKey),
    compressedUrl: publicObjectUrl(config.publicUrl, lowResKey),
    width: highResMeta.width,
    height: highResMeta.height,
  };
}

/** Uploads one square avatar instead of creating an unused HD copy. */
export async function processAndUploadAvatar(
  userId: string,
  buffer: Buffer
): Promise<string> {
  const avatarBuffer = await sharp(buffer, {
    limitInputPixels: MAX_INPUT_PIXELS,
  })
    .rotate()
    .resize({ width: 400, height: 400, fit: "cover", withoutEnlargement: true })
    .webp({ quality: 80, effort: 4 })
    .toBuffer();

  const config = getR2Config();
  const key = `avatars/${userId}/${Date.now()}-${crypto.randomUUID()}.webp`;
  await uploadWebp(config, key, avatarBuffer);
  return publicObjectUrl(config.publicUrl, key);
}

/** Deletes only URLs that belong to the configured R2 public base URL. */
export async function deleteStoredImages(
  urls: Array<string | null | undefined>
): Promise<void> {
  const config = getR2Config();
  const basePath = config.publicUrl.pathname;
  const keys = urls.flatMap((value) => {
    if (!value) return [];

    try {
      const url = new URL(value);
      if (
        url.origin !== config.publicUrl.origin ||
        !url.pathname.startsWith(basePath)
      ) {
        return [];
      }

      const key = decodeURIComponent(url.pathname.slice(basePath.length));
      return key ? [key] : [];
    } catch {
      return [];
    }
  });

  await deleteKeys(config, [...new Set(keys)]);
}
