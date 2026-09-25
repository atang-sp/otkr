import {
  DeleteObjectsCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { ImageStorage } from "./types";

const R2_KEYS = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
  "R2_PUBLIC_URL",
] as const;

export function hasR2Config(): boolean {
  return R2_KEYS.every((key) => !!process.env[key]?.trim());
}

export function createR2ImageStorage(): ImageStorage {
  if (!hasR2Config()) {
    throw new Error("Cloudflare R2 configuration is incomplete.");
  }

  const accountId = process.env.R2_ACCOUNT_ID!.trim();
  const bucketName = process.env.R2_BUCKET_NAME!.trim();
  const publicUrlValue = process.env.R2_PUBLIC_URL!.trim();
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

  const client = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!.trim(),
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!.trim(),
    },
  });

  return {
    async upload(key, body) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: key,
          Body: body,
          ContentType: "image/webp",
          CacheControl: "public, max-age=31536000, immutable",
        })
      );
      return new URL(key, publicUrl).toString();
    },
    async deleteKeys(keys) {
      if (keys.length === 0) return;
      await client.send(
        new DeleteObjectsCommand({
          Bucket: bucketName,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        })
      );
    },
    keyFromPublicUrl(value) {
      try {
        const url = new URL(value);
        if (
          url.origin !== publicUrl.origin ||
          !url.pathname.startsWith(publicUrl.pathname)
        ) {
          return null;
        }
        const key = decodeURIComponent(
          url.pathname.slice(publicUrl.pathname.length)
        );
        return key || null;
      } catch {
        return null;
      }
    },
  };
}
