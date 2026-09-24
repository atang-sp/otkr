import { randomUUID } from 'node:crypto';
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import sharp from 'sharp';

const accountId = process.env.R2_ACCOUNT_ID?.trim();
const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
const bucket = process.env.R2_BUCKET_NAME?.trim();
const publicUrl = process.env.R2_PUBLIC_URL?.trim();

if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicUrl) {
  console.error('R2 release check requires all five R2 environment variables.');
  process.exit(1);
}

const baseUrl = new URL(publicUrl.endsWith('/') ? publicUrl : `${publicUrl}/`);
if (baseUrl.protocol !== 'https:') {
  console.error('R2_PUBLIC_URL must use HTTPS.');
  process.exit(1);
}

const client = new S3Client({
  region: 'auto',
  endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId, secretAccessKey },
});
const key = `release-checks/${randomUUID()}.webp`;
const image = await sharp({
  create: { width: 2, height: 2, channels: 3, background: '#e879a5' },
}).webp().toBuffer();

let uploaded = false;
try {
  await client.send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: image,
    ContentType: 'image/webp',
  }));
  uploaded = true;

  const url = new URL(key, baseUrl);
  let readable = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await fetch(url, { cache: 'no-store' });
    if (response.ok) {
      const body = Buffer.from(await response.arrayBuffer());
      readable = body.equals(image);
      break;
    }
    if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 1000));
  }

  if (!readable) throw new Error('The uploaded image was not readable at R2_PUBLIC_URL.');
  console.log('R2 upload and public image read passed.');
} catch (error) {
  console.error(`R2 release check failed: ${error instanceof Error ? error.name : 'unknown error'}.`);
  process.exitCode = 1;
} finally {
  if (uploaded) {
    try {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      console.log('R2 test object removed.');
    } catch (error) {
      console.error(`R2 test cleanup failed: ${error instanceof Error ? error.name : 'unknown error'}.`);
      process.exitCode = 1;
    }
  }
}
