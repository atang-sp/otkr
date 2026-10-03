import type { Client } from './profile';
import type { PostWithAuthor } from '@otkr/types';
import { BusinessError } from './rules';
import { privatePostMediaKey, resolvePostMediaUrls } from './media';

/** Fetch shared trails and viewer state through the caller's RLS-bound client. */
export async function presentPosts<T extends { id: string; author_id?: string; trail_ids?: string[] | null; image_url?: string | null; compressed_image_url?: string | null }>(client: Client, posts: T[], viewerId: string) {
  if (!posts.length) return [];
  const ids = posts.map(post => post.id);
  const trailIds = [...new Set(posts.flatMap(post => post.trail_ids || []))];
  const [trails, likes, reposts] = await Promise.all([
    trailIds.length ? client.from('posts').select('*, profiles:author_id(username, avatar_url)').in('id', trailIds) : Promise.resolve({ data: [], error: null }),
    client.from('likes').select('post_id').eq('user_id', viewerId).in('post_id', ids),
    client.from('reposts').select('post_id').eq('user_id', viewerId).in('post_id', ids),
  ]);
  if (trails.error || likes.error || reposts.error) throw new BusinessError('database', 'Could not refresh post interactions. Please retry.');
  const combined = [...posts, ...(trails.data || [])];
  const foreignHD = combined.some(post => post.author_id !== viewerId && privatePostMediaKey(post.image_url)?.endsWith('-hd.webp'));
  let premium = false;
  if (foreignHD) {
    const viewer = await client.from('profiles').select('is_premium').eq('id', viewerId).maybeSingle();
    if (viewer.error || !viewer.data) throw new BusinessError('database', 'Could not refresh post permissions. Please retry.');
    premium = viewer.data.is_premium;
  }
  const available = <P extends { author_id?: string; image_url?: string | null; compressed_image_url?: string | null }>(post: P): P =>
    !premium && post.author_id !== viewerId && privatePostMediaKey(post.image_url)?.endsWith('-hd.webp')
      ? { ...post, image_url: post.compressed_image_url ?? null } : post;
  const media = await resolvePostMediaUrls(client, combined.flatMap(post => [available(post).image_url, post.compressed_image_url]));
  const resolveMedia = <P extends { image_url?: string | null; compressed_image_url?: string | null }>(post: P) => ({ ...post,
    ...(post.image_url ? { image_url: media.get(post.image_url) || post.image_url } : {}),
    ...(post.compressed_image_url ? { compressed_image_url: media.get(post.compressed_image_url) || post.compressed_image_url } : {}),
  });
  const map = new Map((trails.data || []).map(post => [post.id, resolveMedia(available(post)) as PostWithAuthor]));
  const liked = new Set(likes.data?.map(row => row.post_id));
  const reposted = new Set(reposts.data?.map(row => row.post_id));
  return posts.map(post => ({ ...resolveMedia(available(post)),
    trail_posts: (post.trail_ids || []).flatMap(id => map.has(id) ? [map.get(id)!] : []),
    source_unavailable: (post.trail_ids || []).some(id => !map.has(id)),
    initial_liked: liked.has(post.id), initial_reposted: reposted.has(post.id),
  }));
}
