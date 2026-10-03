"use server";
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { addComment as addSharedComment, removeComment, failure } from '@otkr/api';
import type { CommentWithAuthor } from '@otkr/types';

export async function addComment(postId: string, content: string) {
  try {
    const comment = await addSharedComment(await createClient(), postId, content);
    revalidatePath(`/post/${postId}`);
    return { success: true, comment: comment as unknown as CommentWithAuthor };
  } catch (error) { return failure(error); }
}
export async function deleteComment(commentId: string) {
  try {
    await removeComment(await createClient(), commentId);
    revalidatePath('/post/[id]', 'page');
    return { success: true };
  } catch (error) { return failure(error); }
}
