import { randomUUID } from 'node:crypto';

const provider = process.env.IMAGE_STORAGE_PROVIDER?.trim() || 'supabase';
if (provider === 'r2') {
  await import('./check-r2.mjs');
} else if (provider === 'supabase') {
  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!projectUrl || !anonKey) {
    throw new Error('Supabase Storage configuration is incomplete.');
  }
  const url = new URL(projectUrl);
  if (url.protocol !== 'https:') {
    throw new Error('Supabase project URL must use HTTPS.');
  }

  // Anonymous reads of a missing object distinguish a public, existing bucket
  // from an absent or inaccessible bucket without needing a service-role key.
  const probe = new URL(
    `/storage/v1/object/public/posts/release-checks/${randomUUID()}.webp`,
    url,
  );
  const response = await fetch(probe, { cache: 'no-store' });
  const body = await response.json().catch(() => ({}));
  if (body.error !== 'not_found' || body.message !== 'Object not found') {
    throw new Error('Supabase posts public bucket is unavailable.');
  }
  console.log('Supabase posts public bucket is reachable.');
  console.log('Authenticated upload and delete still require a signed-in smoke test.');
} else {
  throw new Error(`Unsupported IMAGE_STORAGE_PROVIDER: ${provider}`);
}
