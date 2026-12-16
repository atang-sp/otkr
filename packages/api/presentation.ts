import type { Client } from './profile';
import type { EmbeddedBottle, PostMediaItem, TrailPost } from '@otkr/types';
import { BusinessError } from './rules';
import { getPostMediaItems, privatePostMediaKey, resolvePostMediaUrls } from './media';
import { bottleAnswers } from './preference-bottles';

export const POST_WITH_AUTHOR_SELECT = 'id,author_id,title,caption,image_url,compressed_image_url,width,height,media,tags,is_nsfw,visibility,likes_count,reposts_count,created_at,edited_at,parent_post_id,root_post_id,trail_ids,user_bottle_id,profiles:author_id(username,avatar_url),answered_asks(id,content,is_anonymous,asker_id,asker_username,asker_avatar_url),embedded_bottle:user_bottle_id(*,bottle_templates(*))' as const;

const TRAIL_POST_SELECT = 'id,author_id,title,caption,image_url,compressed_image_url,width,height,media,tags,is_nsfw,visibility,likes_count,reposts_count,created_at,edited_at,parent_post_id,root_post_id,trail_ids,user_bottle_id,profiles:author_id(username,avatar_url)' as const;

interface CommentCountRow { post_id: string; comment_count: number }

/**
 * Count visible comments in Postgres instead of shipping one row per comment.
 * `post_comment_counts` is SECURITY INVOKER, so RLS still hides comments the
 * viewer may not see. While a project is still on the older schema the RPC does
 * not exist yet: fall back to the row scan so this client can ship first.
 */
async function loadCommentCounts(client: Client, ids: string[]): Promise<{ data: CommentCountRow[] | null; error: unknown }> {
  const aggregated = await client.rpc('post_comment_counts', { p_post_ids: ids });
  if (!aggregated.error && aggregated.data) return { data: aggregated.data, error: null };
  const rows = await client.from('comments').select('post_id').in('post_id', ids);
  if (rows.error) return { data: null, error: rows.error };
  const counts = new Map<string, number>();
  for (const row of rows.data ?? []) counts.set(row.post_id, (counts.get(row.post_id) ?? 0) + 1);
  return { data: [...counts].map(([post_id, comment_count]) => ({ post_id, comment_count })), error: null };
}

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
  const bottleTemplateIds = [...new Set(posts.flatMap(post =>
    post.embedded_bottle?.bottle_templates ? [post.embedded_bottle.template_id] : []))];
  const viewerBottlesQuery = bottleTemplateIds.length && viewerId
    ? client.from('user_bottles').select('template_id, answers').eq('user_id', viewerId).in('template_id', bottleTemplateIds)
    : Promise.resolve({ data: null, error: null });
  const hasForeignHD = (post: { author_id?: string; image_url?: string | null; media?: unknown }) => {
    if (post.author_id === viewerId) return false;
    if (privatePostMediaKey(post.image_url)?.endsWith('-hd.webp')) return true;
    return getPostMediaItems(post).some(item => privatePostMediaKey(item.image_url)?.endsWith('-hd.webp'));
  };
  const needsViewerPremium = posts.some(hasForeignHD);
  const viewerPremiumQuery = needsViewerPremium
    ? client.from('profiles').select('is_premium').eq('id', viewerId).maybeSingle()
    : Promise.resolve({ data: null, error: null });
  const prefetchUrls: string[] = [];
  for (const post of posts) {
    const owned = post.author_id === viewerId;
    const candidates = [
      post.image_url,
      post.compressed_image_url,
      ...getPostMediaItems(post).flatMap(item => [item.image_url, item.compressed_image_url]),
    ];
    for (const value of candidates) {
      if (!value) continue;
      const key = privatePostMediaKey(value);
      if (!key) continue;
      if (owned || key.endsWith('-sd.webp')) prefetchUrls.push(value);
    }
  }
  const prefetchSign = prefetchUrls.length && viewerId
    ? resolvePostMediaUrls(client, prefetchUrls, { namespace: viewerId }).then(
        () => ({ error: null }),
        () => ({ error: null }),
      )
    : Promise.resolve({ error: null });
  const [trails, likes, reposts, bookmarks, commentCounts, viewerBottles, viewerPremium] = await Promise.all([
    trailIds.length ? client.from('posts').select(TRAIL_POST_SELECT).in('id', trailIds) : Promise.resolve({ data: [], error: null }),
    client.from('likes').select('post_id').eq('user_id', viewerId).in('post_id', ids),
    client.from('reposts').select('post_id').eq('user_id', viewerId).in('post_id', ids),
    client.from('bookmarks').select('post_id').eq('user_id', viewerId).in('post_id', ids),
    loadCommentCounts(client, ids),
    viewerBottlesQuery,
    viewerPremiumQuery,
    prefetchSign,
  ]);
  if (trails.error || likes.error || reposts.error || bookmarks.error || commentCounts.error) throw new BusinessError('database', 'Could not refresh post interactions. Please retry.');
  const commentsCountMap = new Map((commentCounts.data ?? []).map(row => [row.post_id, row.comment_count] as const));
  let premium = false;
  if (needsViewerPremium) {
    if (viewerPremium.error || !viewerPremium.data) throw new BusinessError('database', 'Could not refresh post permissions. Please retry.');
    premium = viewerPremium.data.is_premium === true;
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

  const mediaUrlsToSign = posts.flatMap(post => {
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

  const mediaMap = await resolvePostMediaUrls(client, mediaUrlsToSign, { namespace: viewerId });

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
  const viewerBottleMap = new Map<string, Record<string, number>>();
  if (bottleTemplateIds.length && viewerId) {
    for (const vb of viewerBottles?.data || []) {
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
