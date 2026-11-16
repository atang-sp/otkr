#!/usr/bin/env node
// One-shot script: find and delete posts tagged with acceptance/test markers.
// Usage: SUPABASE_SERVICE_ROLE_KEY=... node scripts/cleanup-test-posts.mjs [--yes]
import { createClient } from '@supabase/supabase-js';
import { createInterface } from 'node:readline';

const url = process.env.SUPABASE_URL || 'https://tgxvpgnxfztvtyqnxjvt.supabase.co';
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) { console.error('Set SUPABASE_SERVICE_ROLE_KEY.'); process.exit(1); }

const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const autoConfirm = process.argv.includes('--yes');

const POST_MEDIA_BUCKET = 'post-media';
const POST_MEDIA_PREFIX = 'otkr-media://post-media/';

function mediaKey(value) {
  if (!value?.startsWith(POST_MEDIA_PREFIX)) return null;
  return value.slice(POST_MEDIA_PREFIX.length);
}

function publicBucketKey(value) {
  if (!value) return null;
  try {
    const u = new URL(value);
    const prefix = '/storage/v1/object/public/posts/';
    if (u.pathname.startsWith(prefix)) return decodeURIComponent(u.pathname.slice(prefix.length));
  } catch {}
  return null;
}

async function findTestPosts() {
  // Search by tags
  const { data: byTag, error: e1 } = await client.from('posts')
    .select('id, author_id, caption, tags, image_url, compressed_image_url, created_at')
    .or('tags.cs.{realacceptance},tags.cs.{parityacceptance}')
    .order('created_at', { ascending: false })
    .limit(500);
  if (e1) throw new Error('Query by tags failed: ' + e1.message);

  // Search by caption marker prefix
  const { data: byCaption, error: e2 } = await client.from('posts')
    .select('id, author_id, caption, tags, image_url, compressed_image_url, created_at')
    .or('caption.like.otkr-real-%,caption.like.otkr-parity-%')
    .order('created_at', { ascending: false })
    .limit(500);
  if (e2) throw new Error('Query by caption failed: ' + e2.message);

  const map = new Map();
  for (const post of [...(byTag || []), ...(byCaption || [])]) map.set(post.id, post);
  return [...map.values()];
}

async function deleteStorageFiles(posts) {
  const privateKeys = [];
  const publicKeys = [];
  for (const post of posts) {
    for (const field of [post.image_url, post.compressed_image_url]) {
      const pk = mediaKey(field);
      if (pk) { privateKeys.push(pk); continue; }
      const bk = publicBucketKey(field);
      if (bk) publicKeys.push(bk);
    }
  }
  if (privateKeys.length) {
    const { error } = await client.storage.from(POST_MEDIA_BUCKET).remove(privateKeys);
    if (error) console.warn('Private storage cleanup partial failure:', error.message);
    else console.log(`Removed ${privateKeys.length} files from ${POST_MEDIA_BUCKET}.`);
  }
  if (publicKeys.length) {
    const { error } = await client.storage.from('posts').remove(publicKeys);
    if (error) console.warn('Public storage cleanup partial failure:', error.message);
    else console.log(`Removed ${publicKeys.length} files from posts bucket.`);
  }
}

async function confirm(message) {
  if (autoConfirm) return true;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => {
    rl.question(message + ' (y/N) ', answer => { rl.close(); resolve(answer.trim().toLowerCase() === 'y'); });
  });
}

const posts = await findTestPosts();
if (!posts.length) { console.log('No test posts found.'); process.exit(0); }

console.log(`Found ${posts.length} test post(s):\n`);
for (const p of posts) {
  const caption = (p.caption || '').slice(0, 80);
  console.log(`  ${p.id}  ${p.created_at}  author=${p.author_id.slice(0,8)}  tags=${(p.tags||[]).join(',')}  "${caption}"`);
}
console.log();

if (!await confirm(`Delete all ${posts.length} post(s) and their storage files?`)) {
  console.log('Aborted.'); process.exit(0);
}

await deleteStorageFiles(posts);

const ids = posts.map(p => p.id);
const batchSize = 50;
let deleted = 0;
for (let i = 0; i < ids.length; i += batchSize) {
  const batch = ids.slice(i, i + batchSize);
  const { error } = await client.from('posts').delete().in('id', batch);
  if (error) { console.error(`Batch delete failed at offset ${i}:`, error.message); process.exitCode = 1; }
  else deleted += batch.length;
}

// Clean up orphaned acceptance test artifacts in asks table
const { data: orphanAsks, error: askError } = await client.from('asks')
  .select('id')
  .or('content.like.otkr-real-%,content.like.otkr-parity-%')
  .limit(200);
if (!askError && orphanAsks?.length) {
  const { error } = await client.from('asks').delete().in('id', orphanAsks.map(a => a.id));
  if (error) console.warn('Asks cleanup failed:', error.message);
  else console.log(`Removed ${orphanAsks.length} test ask(s).`);
}

console.log(`Done. Deleted ${deleted}/${posts.length} post(s).`);
