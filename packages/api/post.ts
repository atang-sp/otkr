import { timelineCursorFilter, type TimelineCursor } from './pagination';
import { presentPosts } from './presentation';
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
    .select('*, profiles:author_id(username, avatar_url), answered_asks(id, content, is_anonymous, asker_id), embedded_bottle:user_bottle_id(*, bottle_templates(*))')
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

export async function loadPostPage(client: Client, options: { viewerId: string; authorId?: string; authorIds?: string[]; following?: boolean; tag?: string | null; before?: TimelineCursor; size?: number }) {
  const size = Math.max(1,Math.min(100,Math.floor(options.size ?? 30)));
  if (options.authorIds?.length === 0) return { posts: [], hasMore: false, cursor: null };
  // Validate the cursor even for the RPC path.
  if (options.before) timelineCursorFilter(options.before,'lt');
  let followingPage: { id: string; created_at: string }[] | undefined;
  if (options.following) {
    const tags = options.tag ? normalizeTags(options.tag) : [];
    if (options.tag && tags.length !== 1) throw new BusinessError('validation','Select one valid tag.');
    const result = await client.rpc('get_following_post_ids', { p_limit: size + 1, p_before_time: options.before?.created_at, p_before_id: options.before?.id, p_tag: tags[0] });
    if (result.error) throw new BusinessError('database','Could not load the feed. Please retry.');
    followingPage = result.data || [];
    if (!followingPage.length) return { posts: [], hasMore: false, cursor: null };
  }
  let query = client.from('posts').select('*, profiles:author_id(username,avatar_url), answered_asks(id,content,is_anonymous,asker_id), embedded_bottle:user_bottle_id(*, bottle_templates(*))')
    .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(size+1);
  if (options.authorId) query=query.eq('author_id',options.authorId);
  if (options.authorIds) query=query.in('author_id',options.authorIds);
  if (followingPage) query=query.in('id',followingPage.slice(0,size).map(row=>row.id));
  if (options.tag) {
    const normalized=normalizeTags(options.tag);
    if (normalized.length !== 1) throw new BusinessError('validation','Select one valid tag.');
    query=query.contains('tags',normalized);
  }
  if (options.before) query=query.or(timelineCursorFilter(options.before,'lt'));
  const {data,error}=await query;
  if (error) throw new BusinessError('database','Could not load the feed. Please retry.');
  const rows=(data || []).slice(0,size);
  const cursorRows = followingPage?.slice(0,size) || rows;
  return { posts: await presentPosts(client,rows,options.viewerId), hasMore:(followingPage?.length ?? data?.length ?? 0)>size, cursor:cursorRows.length ? { id:cursorRows[cursorRows.length-1].id,created_at:cursorRows[cursorRows.length-1].created_at } : null };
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
  const commentPage = await loadCommentPage(client, postId).catch(() => ({ comments: [], cursor: null, hasMore: false, loadError: true }));
  const [post] = await presentPosts(client, [raw as unknown as PostWithAuthor], viewerId);
  const isLiked = await getLikeStatus(client, postId, viewerId);
  const isPremium = await getViewerPremium(client, viewerId);
  const displayImageUrl = isPremium ? post.image_url : (post.compressed_image_url || post.image_url);
  return { post, comments: commentPage.comments, commentCursor: commentPage.cursor, commentHasMore: commentPage.hasMore, commentLoadError: 'loadError' in commentPage ? (commentPage as { loadError: boolean }).loadError : false, isLiked, isPremium, displayImageUrl, isOwner: viewerId === post.author_id };
}

export async function loadProfileActivityPage(client: Client, options: { kind: 'likes' | 'reposts'; profileId: string; viewerId: string; before?: TimelineCursor; size?: number; tag?: string | null }) {
  const size=Math.max(1,Math.min(100,Math.floor(options.size ?? 30)));
  let query=client.from(options.kind).select(options.tag ? 'post_id,created_at,post:post_id!inner(*, profiles:author_id(username,avatar_url), answered_asks(id,content,is_anonymous,asker_id), embedded_bottle:user_bottle_id(*, bottle_templates(*)))' : 'post_id,created_at,post:post_id(*, profiles:author_id(username,avatar_url), answered_asks(id,content,is_anonymous,asker_id), embedded_bottle:user_bottle_id(*, bottle_templates(*)))')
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
