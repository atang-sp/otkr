import { timelineCursorFilter, type TimelineCursor } from './pagination';
import { POST_WITH_AUTHOR_SELECT, presentPosts } from './presentation';
import { normalizeTags, BusinessError } from './rules';
import type { Client } from './profile';
import { getViewerPremium } from './profile';
import { loadCommentPage } from './comments';
import type { Database, PostWithAuthor } from '@otkr/types';

export async function getPost(supabase: Client, postId: string) {
  const { data, error } = await supabase
    .from('posts')
    .select('*')
    .eq('id', postId)
    .single();

  if (error) {
    throw error;
  }
  return data;
}

/** Resolve the author explicitly: posts has more than one profile relationship. */
export async function getPostWithAuthor(client: Client, postId: string) {
  const { data, error } = await client.from('posts')
    .select(POST_WITH_AUTHOR_SELECT)
    .eq('id', postId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function createPost(
  supabase: Client,
  postData: Database['public']['Tables']['posts']['Insert']
) {
  const { data, error } = await supabase
    .from('posts')
    .insert([postData])
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function loadPostPage(client: Client, options: { viewerId: string; authorId?: string; authorIds?: string[]; following?: boolean; forYou?: boolean; tag?: string | null; before?: TimelineCursor; size?: number }) {
  const size = Math.max(1,Math.min(100,Math.floor(options.size ?? 30)));
  if (options.authorIds?.length === 0) return { posts: [], hasMore: false, cursor: null };
  if (options.before) timelineCursorFilter(options.before,'lt');
  type FeedEntry = { post_id: string; action_at: string; feed_type: string; reposter_id: string | null; reposter_username: string | null; comment_id: string | null; comment_content: string | null };
  let feedPage: FeedEntry[] | undefined;
  let followingPage: { id: string; created_at: string }[] | undefined;
  let followingIds: string[] | undefined;
  if (options.following) {
    const tags = options.tag ? normalizeTags(options.tag) : [];
    if (options.tag && tags.length !== 1) throw new BusinessError('validation','Select one valid tag.');
    const result = await client.rpc('get_following_feed_ids', { p_limit: size + 1, p_before_time: options.before?.created_at, p_before_id: options.before?.id, p_tag: tags[0] });
    if (result.error) throw new BusinessError('database','Could not load the feed. Please retry.');
    feedPage = (result.data || []) as FeedEntry[];
    if (!feedPage.length) return { posts: [], hasMore: false, cursor: null };
    const fp = feedPage;
    followingPage = fp.map(f => ({ id: f.post_id, created_at: f.action_at }));
    followingIds = [...new Set(followingPage.slice(0, size).map(row => row.id))];
  }
  let forYouPage: { id: string; created_at: string }[] | undefined;
  let forYouFallback = false;
  if (options.forYou && !options.following) {
    const tags = options.tag ? normalizeTags(options.tag) : [];
    if (options.tag && tags.length !== 1) throw new BusinessError('validation','Select one valid tag.');
    const result = await client.rpc('get_for_you_feed_ids', { p_limit: size + 1, p_before_time: options.before?.created_at, p_before_id: options.before?.id, p_tag: tags[0] });
    if (result.error) throw new BusinessError('database','Could not load the feed. Please retry.');
    const rows = result.data || [];
    if (!rows.length) {
      if (options.before) return { posts: [], hasMore: false, cursor: null };
      // A quiet community (or a brand-new follow graph with no recent posts)
      // should still land on readable posts instead of an empty first screen.
      forYouFallback = true;
    } else {
      forYouPage = rows.map(r => ({ id: r.post_id, created_at: r.created_at }));
    }
  }
  let query = client.from('posts').select(POST_WITH_AUTHOR_SELECT)
    .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(size+1);
  if (options.authorId) query=query.eq('author_id',options.authorId);
  if (options.authorIds) query=query.in('author_id',options.authorIds);
  if (followingIds) query=query.in('id',followingIds);
  if (forYouPage) query=query.in('id',forYouPage.slice(0,size).map(row=>row.id));
  if (forYouFallback) query=query.eq('visibility','public').neq('author_id',options.viewerId);
  if (options.tag) {
    const normalized=normalizeTags(options.tag);
    if (normalized.length !== 1) throw new BusinessError('validation','Select one valid tag.');
    query=query.contains('tags',normalized);
  }
  if (options.before && !followingPage && !forYouPage) query=query.or(timelineCursorFilter(options.before,'lt'));
  const {data,error}=await query;
  if (error) throw new BusinessError('database','Could not load the feed. Please retry.');
  const rows=(data || []).slice(0,size);
  let posts = await presentPosts(client,rows,options.viewerId);
  if (feedPage) {
    const feedEntries = feedPage.slice(0, size);
    const postMap = new Map(posts.map(p => [p.id, p]));
    posts = feedEntries.flatMap(entry => {
      const post = postMap.get(entry.post_id);
      if (!post) return [];
      return [{
        ...post,
        feed_type: (entry.feed_type as 'original' | 'repost' | 'comment') ?? 'original',
        reposter: entry.reposter_id ? { id: entry.reposter_id, username: entry.reposter_username! } : null,
        feed_comment: entry.feed_type === 'comment' && entry.comment_id
          ? { id: entry.comment_id, content: entry.comment_content!, author: { id: entry.reposter_id!, username: entry.reposter_username! } }
          : null,
      }];
    });
  }
  if (forYouPage) {
    const orderMap = new Map(forYouPage.slice(0,size).map((r, i) => [r.id, i]));
    posts.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
  }
  const cursorRows = followingPage?.slice(0,size) || forYouPage?.slice(0,size) || rows;
  return { posts, hasMore:(followingPage?.length ?? forYouPage?.length ?? data?.length ?? 0)>size, cursor:cursorRows.length ? { id:cursorRows[cursorRows.length-1].id,created_at:cursorRows[cursorRows.length-1].created_at } : null };
}

export async function getLikeStatus(client: Client, postId: string, userId: string): Promise<boolean> {
  const { data, error } = await client.from('likes').select('post_id').eq('post_id', postId).eq('user_id', userId).maybeSingle();
  if (error) throw new BusinessError('database', 'Could not check like status.');
  return !!data;
}

export async function getTrendingTags(client: Client): Promise<string[]> {
  const { data, error } = await client.rpc('get_trending_tags');
  if (error) throw new BusinessError('database', 'Could not load trending tags.');
  return (data || []).map((row: { tag: string }) => row.tag);
}

export async function loadPostDetail(client: Client, postId: string, viewerId: string) {
  const raw = await getPostWithAuthor(client, postId);
  if (!raw) return null;
  const [commentPage, presented, isLiked, isPremium] = await Promise.all([
    loadCommentPage(client, postId).catch(() => ({ comments: [], cursor: null, hasMore: false, loadError: true })),
    presentPosts(client, [raw as unknown as PostWithAuthor], viewerId),
    getLikeStatus(client, postId, viewerId),
    getViewerPremium(client, viewerId),
  ]);
  const post = presented[0];
  const displayImageUrl = isPremium ? post.image_url : (post.compressed_image_url || post.image_url);
  return { post, comments: commentPage.comments, commentCursor: commentPage.cursor, commentHasMore: commentPage.hasMore, commentLoadError: 'loadError' in commentPage ? (commentPage as { loadError: boolean }).loadError : false, isLiked, isPremium, displayImageUrl, isOwner: viewerId === post.author_id };
}

export async function loadProfileActivityPage(client: Client, options: { kind: 'likes' | 'reposts'; profileId: string; viewerId: string; before?: TimelineCursor; size?: number; tag?: string | null }) {
  const size=Math.max(1,Math.min(100,Math.floor(options.size ?? 30)));
  let query=client.from(options.kind).select(options.tag ? `post_id,created_at,post:post_id!inner(${POST_WITH_AUTHOR_SELECT})` : `post_id,created_at,post:post_id(${POST_WITH_AUTHOR_SELECT})`)
    .eq('user_id',options.profileId).order('created_at',{ascending:false}).order('post_id',{ascending:false}).limit(size+1);
  if (options.before) query=query.or(timelineCursorFilter(options.before,'lt','post_id'));
  if (options.tag) {
    const normalized=normalizeTags(options.tag);
    if (normalized.length!==1) throw new BusinessError('validation','Select one valid tag.');
    query=query.contains('post.tags',normalized);
  }
  const {data,error}=await query;
  if (error) throw new BusinessError('database','Could not load profile activity. Please retry.');
  const rows=(data || []).slice(0,size);
  return { posts: await presentPosts(client,rows.flatMap(row=>row.post ? [row.post] : []),options.viewerId),hasMore:(data?.length ?? 0)>size,cursor:rows.length ? {id:rows[rows.length-1].post_id,created_at:rows[rows.length-1].created_at} : null };
}

export async function editPost(client: Client, postId: string, caption: string | null, tags: string[]) {
  const normalized = normalizeTags(tags.join(','));
  const { error } = await client.rpc('edit_post', { p_post_id: postId, p_caption: caption ?? undefined, p_tags: normalized });
  if (error) {
    if (error.message?.includes('Edit window expired')) throw new BusinessError('validation', 'Edit window expired (30 min).');
    if (error.message?.includes('Invalid post')) throw new BusinessError('validation', 'Please provide valid post content and tags.');
    if (error.message?.includes('Not authorized')) throw new BusinessError('unauthorized', 'Not authorized to edit this post.');
    throw new BusinessError('database', 'Edit failed. Please retry.');
  }
}

export async function getPostEditHistory(client: Client, postId: string) {
  const { data, error } = await client.from('post_edit_history').select('*').eq('post_id', postId).order('edited_at', { ascending: false });
  if (error) throw new BusinessError('database', 'Could not load edit history.');
  return data || [];
}

export async function loadProfileQaPosts(
  client: Client,
  options: { profileId: string; viewerId: string; before?: TimelineCursor; size?: number },
) {
  const size = Math.max(1, Math.min(50, Math.floor(options.size ?? 20)));
  if (options.before) timelineCursorFilter(options.before, 'lt');
  const { data: idRows, error: rpcError } = await client.rpc('get_profile_qa_post_ids', {
    p_profile_id: options.profileId,
    p_limit: size + 1,
    p_before_time: options.before?.created_at ?? null,
    p_before_id: options.before?.id ?? null,
  });
  if (rpcError) throw new BusinessError('database', 'Could not load answered questions.');
  const sliced = (idRows || []).slice(0, size);
  if (!sliced.length) return { posts: [] as PostWithAuthor[], hasMore: false, cursor: null };

  const ids = sliced.map(row => row.id);
  const { data: postData, error: postError } = await client
    .from('posts')
    .select(POST_WITH_AUTHOR_SELECT)
    .in('id', ids);
  if (postError) throw new BusinessError('database', 'Could not load answered questions.');
  const posts = await presentPosts(client, (postData || []) as unknown as PostWithAuthor[], options.viewerId);
  const orderMap = new Map(ids.map((id, i) => [id, i]));
  posts.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
  const last = sliced[sliced.length - 1];
  return {
    posts,
    hasMore: (idRows?.length ?? 0) > size,
    cursor: last ? { id: last.id, created_at: last.created_at } : null,
  };
}
