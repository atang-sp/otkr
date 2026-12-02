import type { Client } from './profile';
import type { EmbeddedBottle, PostMediaItem, TrailPost } from '@otkr/types';
import { BusinessError } from './rules';
import { getPostMediaItems, privatePostMediaKey, resolvePostMediaUrls } from './media';
import { bottleAnswers } from './preference-bottles';

export const POST_WITH_AUTHOR_SELECT =
  '*, profiles:author_id(username,avatar_url), answered_asks(id,content,is_anonymous,asker_id,asker_username,asker_avatar_url), embedded_bottle:user_bottle_id(*, bottle_templates(*))';

/** Fetch shared trails and viewer state through the caller's RLS-bound client. */
export async function presentPosts<T extends {
  id: string;
  author_id?: string;
  trail_ids?: string[] | null;
  image_url?: string | null;
  compressed_image_url?: string | null;
  width?: number | null;
  height?: number | null;
  media?: PostMediaItem[] | unknown;
  embedded_bottle?: EmbeddedBottle | null;
}>(client: Client, posts: T[], viewerId: string) {
  if (!posts.length) return [];
  const ids = posts.map(post => post.id);
  const trailIds = [...new Set(posts.flatMap(post => post.trail_ids || []))];
  const [trails, likes, reposts, bookmarks, commentCounts] = await Promise.all([
    trailIds.length ? client.from('posts').select('*, profiles:author_id(username, avatar_url)').in('id', trailIds) : Promise.resolve({ data: [], error: null }),
    client.from('likes').select('post_id').eq('user_id', viewerId).in('post_id', ids),
    client.from('reposts').select('post_id').eq('user_id', viewerId).in('post_id', ids),
    client.from('bookmarks').select('post_id').eq('user_id', viewerId).in('post_id', ids),
    client.from('comments').select('post_id').in('post_id', ids),
  ]);
  if (trails.error || likes.error || reposts.error || bookmarks.error || commentCounts.error) throw new BusinessError('database', 'Could not refresh post interactions. Please retry.');
  const commentsCountMap = new Map<string, number>();
  for (const row of commentCounts.data || []) {
    commentsCountMap.set(row.post_id, (commentsCountMap.get(row.post_id) || 0) + 1);
  }
  const combined = [...posts, ...(trails.data || [])];
  const foreignHD = combined.some(post => {
    if (post.author_id === viewerId) return false;
    if (privatePostMediaKey(post.image_url)?.endsWith('-hd.webp')) return true;
    return getPostMediaItems(post).some(item => privatePostMediaKey(item.image_url)?.endsWith('-hd.webp'));
  });
  let premium = false;
  if (foreignHD) {
    const viewer = await client.from('profiles').select('is_premium').eq('id', viewerId).maybeSingle();
    if (viewer.error || !viewer.data) throw new BusinessError('database', 'Could not refresh post permissions. Please retry.');
    premium = viewer.data.is_premium;
  }

  const gateItem = (authorId: string | undefined, item: PostMediaItem): PostMediaItem | null => {
    if (!premium && authorId !== viewerId && privatePostMediaKey(item.image_url)?.endsWith('-hd.webp')) {
      const sd = item.compressed_image_url ?? null;
      return sd ? { ...item, image_url: sd } : null;
    }
    return item;
  };
  const availableItems = <P extends {
    author_id?: string;
    image_url?: string | null;
    compressed_image_url?: string | null;
    width?: number | null;
    height?: number | null;
    media?: unknown;
  }>(post: P): PostMediaItem[] =>
    getPostMediaItems(post).flatMap(item => {
      const allowed = gateItem(post.author_id, item);
      return allowed ? [allowed] : [];
    });

  const mediaUrlsToSign = combined.flatMap(post => {
    const gated = availableItems(post);
    const topSd = post.compressed_image_url ?? null;
    const topHd = !premium && post.author_id !== viewerId && privatePostMediaKey(post.image_url)?.endsWith('-hd.webp')
      ? topSd
      : (post.image_url ?? null);
    return [
      topHd,
      topSd,
      ...gated.flatMap(item => [item.image_url, item.compressed_image_url]),
    ];
  });

  const mediaMap = await resolvePostMediaUrls(client, mediaUrlsToSign);

  const resolvePostMedia = <P extends {
    author_id?: string;
    image_url?: string | null;
    compressed_image_url?: string | null;
    width?: number | null;
    height?: number | null;
    media?: unknown;
  }>(post: P) => {
    const gated = availableItems(post);
    const resolvedItems: PostMediaItem[] = gated.map(item => ({
      ...item,
      image_url: mediaMap.get(item.image_url) || item.image_url,
      compressed_image_url: item.compressed_image_url
        ? (mediaMap.get(item.compressed_image_url) || item.compressed_image_url)
        : null,
    }));
    const rawFirst = resolvedItems[0];
    const fallbackHd = !premium && post.author_id !== viewerId && privatePostMediaKey(post.image_url)?.endsWith('-hd.webp')
      ? (post.compressed_image_url ?? null)
      : (post.image_url ?? null);
    const resolvedTopImage = rawFirst?.image_url ?? (fallbackHd ? (mediaMap.get(fallbackHd) || fallbackHd) : null);
    const resolvedTopCompressed = rawFirst?.compressed_image_url ?? (post.compressed_image_url ? (mediaMap.get(post.compressed_image_url) || post.compressed_image_url) : null);
    return {
      ...post,
      image_url: resolvedTopImage,
      compressed_image_url: resolvedTopCompressed,
      width: rawFirst?.width ?? post.width ?? null,
      height: rawFirst?.height ?? post.height ?? null,
      media: resolvedItems,
    };
  };

  const map = new Map((trails.data || []).map(post => [post.id, resolvePostMedia(post) as TrailPost]));
  const liked = new Set(likes.data?.map(row => row.post_id));
  const reposted = new Set(reposts.data?.map(row => row.post_id));
  const bookmarked = new Set(bookmarks.data?.map(row => row.post_id));

  // Batch-resolve viewer's bottle answers for posts that embed a bottle.
  const bottleTemplateIds = [...new Set(posts.flatMap(post =>
    post.embedded_bottle?.bottle_templates ? [post.embedded_bottle.template_id] : []))];
  const viewerBottleMap = new Map<string, Record<string, number>>();
  if (bottleTemplateIds.length && viewerId) {
    const { data: viewerBottles } = await client.from('user_bottles').select('template_id, answers')
      .eq('user_id', viewerId).in('template_id', bottleTemplateIds);
    for (const vb of viewerBottles || []) {
      const template = posts.find(p => p.embedded_bottle?.template_id === vb.template_id)?.embedded_bottle?.bottle_templates;
      viewerBottleMap.set(vb.template_id, bottleAnswers(vb.answers, template?.schema));
    }
  }

  return posts.map(post => ({
    ...resolvePostMedia(post),
    trail_posts: (post.trail_ids || []).flatMap(id => map.has(id) ? [map.get(id)!] : []),
    source_unavailable: (post.trail_ids || []).some(id => !map.has(id)),
    initial_liked: liked.has(post.id),
    initial_reposted: reposted.has(post.id),
    initial_bookmarked: bookmarked.has(post.id),
    comments_count: commentsCountMap.get(post.id) || 0,
    viewer_bottle_answers: post.embedded_bottle ? (viewerBottleMap.get(post.embedded_bottle.template_id) ?? null) : undefined,
  }));
}
