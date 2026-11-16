import type { Client } from './profile';
import { BusinessError } from './rules';
import { normalizeComment } from './comments';
import type { CommentWithAuthor } from '@otkr/types';

export async function addComment(client: Client, postId: string, text: string, parentCommentId?: string | null) {
  const content = text.trim();
  if (!content || content.length > 500) throw new BusinessError('validation', 'Comment must contain 1-500 characters.');
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  const { data, error } = await client.from('comments').insert({ post_id: postId, author_id: user.id, content, ...(parentCommentId ? { parent_comment_id: parentCommentId } : {}) }).select('*, profiles:author_id(username, avatar_url)').single();
  if (error || !data) throw new BusinessError('database', 'Comment was not saved. Please retry.');
  return normalizeComment(data as unknown as CommentWithAuthor);
}
export async function removeComment(client: Client, commentId: string) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  const { count, error } = await client.from('comments').delete({ count: 'exact' }).eq('id', commentId).eq('author_id', user.id);
  if (error || count !== 1) throw new BusinessError('forbidden', 'Comment was not deleted. It may be unavailable or belong to another user.');
}
export async function rejectAsk(client: Client, askId: string) {
  const { error } = await client.rpc('reject_ask', { p_id: askId });
  if (error) throw new BusinessError('database', 'Question was not dismissed. Please retry.');
}

export async function toggleLike(client: Client, postId: string): Promise<{ liked: boolean }> {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  if (!postId) throw new BusinessError('validation', 'Invalid post ID.');
  const { data: existing } = await client.from('likes').select('post_id').eq('post_id', postId).eq('user_id', user.id).maybeSingle();
  if (existing) {
    const { error } = await client.from('likes').delete().eq('post_id', postId).eq('user_id', user.id);
    if (error) throw new BusinessError('database', 'Like was not removed. Please retry.');
    return { liked: false };
  }
  const { error } = await client.from('likes').insert({ post_id: postId, user_id: user.id });
  if (error) throw new BusinessError('database', 'Like was not saved. Please retry.');
  return { liked: true };
}

export async function toggleRepost(client: Client, postId: string): Promise<{ reposted: boolean }> {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  if (!postId) throw new BusinessError('validation', 'Invalid post ID.');
  const { data: existing } = await client.from('reposts').select('post_id').eq('post_id', postId).eq('user_id', user.id).maybeSingle();
  if (existing) {
    const { error } = await client.from('reposts').delete().eq('post_id', postId).eq('user_id', user.id);
    if (error) throw new BusinessError('database', 'Repost was not removed. Please retry.');
    return { reposted: false };
  }
  const { error } = await client.from('reposts').insert({ post_id: postId, user_id: user.id });
  if (error) throw new BusinessError('database', 'Repost was not saved. Please retry.');
  return { reposted: true };
}

export async function loadFollowerPage(client: Client, userId: string, options: { before?: { id: string; created_at: string } | null; size?: number } = {}) {
  const size = Math.max(1, Math.min(100, options.size ?? 30));
  let query = client.from('follows').select('follower_id, created_at, profile:follower_id(id, username, avatar_url, bio, role)')
    .eq('following_id', userId).order('created_at', { ascending: false }).order('follower_id', { ascending: false }).limit(size + 1);
  if (options.before) query = query.or(`created_at.lt.${options.before.created_at},and(created_at.eq.${options.before.created_at},follower_id.lt.${options.before.id})`);
  const { data, error } = await query;
  if (error) throw new BusinessError('database', 'Could not load followers.');
  const rows = (data || []).slice(0, size);
  return { users: rows.map(r => ({ ...(Array.isArray(r.profile) ? r.profile[0] : r.profile), followed_at: r.created_at })), hasMore: (data?.length ?? 0) > size, cursor: rows.length ? { id: rows[rows.length - 1].follower_id, created_at: rows[rows.length - 1].created_at } : null };
}

export async function loadFollowingPage(client: Client, userId: string, options: { before?: { id: string; created_at: string } | null; size?: number } = {}) {
  const size = Math.max(1, Math.min(100, options.size ?? 30));
  let query = client.from('follows').select('following_id, created_at, profile:following_id(id, username, avatar_url, bio, role)')
    .eq('follower_id', userId).order('created_at', { ascending: false }).order('following_id', { ascending: false }).limit(size + 1);
  if (options.before) query = query.or(`created_at.lt.${options.before.created_at},and(created_at.eq.${options.before.created_at},following_id.lt.${options.before.id})`);
  const { data, error } = await query;
  if (error) throw new BusinessError('database', 'Could not load following list.');
  const rows = (data || []).slice(0, size);
  return { users: rows.map(r => ({ ...(Array.isArray(r.profile) ? r.profile[0] : r.profile), followed_at: r.created_at })), hasMore: (data?.length ?? 0) > size, cursor: rows.length ? { id: rows[rows.length - 1].following_id, created_at: rows[rows.length - 1].created_at } : null };
}

export async function toggleBookmark(client: Client, postId: string): Promise<{ bookmarked: boolean }> {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  if (!postId) throw new BusinessError('validation', 'Invalid post ID.');
  const { data: existing } = await client.from('bookmarks').select('post_id').eq('post_id', postId).eq('user_id', user.id).maybeSingle();
  if (existing) {
    const { error } = await client.from('bookmarks').delete().eq('post_id', postId).eq('user_id', user.id);
    if (error) throw new BusinessError('database', 'Bookmark was not removed. Please retry.');
    return { bookmarked: false };
  }
  const { error } = await client.from('bookmarks').insert({ post_id: postId, user_id: user.id });
  if (error) throw new BusinessError('database', 'Bookmark was not saved. Please retry.');
  return { bookmarked: true };
}

export async function loadBookmarkPage(client: Client, options: { viewerId: string; before?: { id: string; created_at: string } | null; size?: number }) {
  const size = Math.max(1, Math.min(100, options.size ?? 30));
  let query = client.from('bookmarks').select('post_id, created_at')
    .eq('user_id', options.viewerId).order('created_at', { ascending: false }).order('post_id', { ascending: false }).limit(size + 1);
  if (options.before) query = query.or(`created_at.lt.${options.before.created_at},and(created_at.eq.${options.before.created_at},post_id.lt.${options.before.id})`);
  const { data, error } = await query;
  if (error) throw new BusinessError('database', 'Could not load bookmarks.');
  const rows = (data || []).slice(0, size);
  if (!rows.length) return { posts: [] as import('@otkr/types').PostWithAuthor[], hasMore: false, cursor: null };
  const ids = rows.map(r => r.post_id);
  const { data: postData, error: postError } = await client.from('posts')
    .select('*, profiles:author_id(username,avatar_url), answered_asks(id,content,is_anonymous,asker_id), embedded_bottle:user_bottle_id(*, bottle_templates(*))')
    .in('id', ids);
  if (postError) throw new BusinessError('database', 'Could not load bookmarks.');
  const { presentPosts } = await import('./presentation');
  const posts = await presentPosts(client, postData || [], options.viewerId);
  const orderMap = new Map(ids.map((id, i) => [id, i]));
  posts.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
  return { posts, hasMore: (data?.length ?? 0) > size, cursor: rows.length ? { id: rows[rows.length - 1].post_id, created_at: rows[rows.length - 1].created_at } : null };
}

export async function toggleFollow(client: Client, targetId: string): Promise<{ following: boolean }> {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  if (!targetId || user.id === targetId) throw new BusinessError('validation', 'Invalid target user.');
  const { data: existing } = await client.from('follows').select('follower_id').eq('follower_id', user.id).eq('following_id', targetId).maybeSingle();
  if (existing) {
    const { error } = await client.from('follows').delete().eq('follower_id', user.id).eq('following_id', targetId);
    if (error) throw new BusinessError('database', 'Unfollow failed. Please retry.');
    return { following: false };
  }
  const { error } = await client.from('follows').insert({ follower_id: user.id, following_id: targetId });
  if (error) throw new BusinessError('database', 'Follow failed. Please retry.');
  return { following: true };
}

export async function toggleCommentLike(client: Client, commentId: string) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  const { data: existing } = await client.from('comment_likes').select('user_id').eq('user_id', user.id).eq('comment_id', commentId).maybeSingle();
  if (existing) {
    const { error } = await client.from('comment_likes').delete().eq('user_id', user.id).eq('comment_id', commentId);
    if (error) throw new BusinessError('database', 'Unlike comment failed.');
    return { liked: false };
  }
  const { error } = await client.from('comment_likes').insert({ user_id: user.id, comment_id: commentId });
  if (error) throw new BusinessError('database', 'Like comment failed.');
  return { liked: true };
}
