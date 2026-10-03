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
