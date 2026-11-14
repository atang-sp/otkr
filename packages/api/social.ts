import type { Client } from './profile';
import { BusinessError } from './rules';
import { normalizeComment } from './comments';
import type { CommentWithAuthor } from '@otkr/types';

export async function addComment(client: Client, postId: string, text: string) {
  const content = text.trim();
  if (!content || content.length > 500) throw new BusinessError('validation', 'Comment must contain 1-500 characters.');
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  const { data, error } = await client.from('comments').insert({ post_id: postId, author_id: user.id, content }).select('*, profiles:author_id(username, avatar_url)').single();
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
