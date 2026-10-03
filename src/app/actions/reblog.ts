"use server";
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { publishPost } from '@/lib/user-operations';
import { failure } from '@otkr/api';
export async function createReblog(parentPostId: string, caption: string, tags: string[], visibility: 'public' | 'followers_only' | 'mutuals_only' | 'private', isNsfw = false) {
  try {
    const form = new FormData();
    form.set('parent_post_id', parentPostId); form.set('caption', caption); form.set('tags', tags.join(',')); form.set('visibility', visibility);
    form.set('is_nsfw', String(isNsfw));
    const result = await publishPost(await createClient(), form);
    revalidatePath('/', 'layout');
    return { success: true as const, postId: result.id };
  } catch (error) { return failure(error); }
}
