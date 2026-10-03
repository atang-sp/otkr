"use server";

import { revalidatePath } from 'next/cache';
import { failure } from '@otkr/api';
import { createClient } from '@/lib/supabase/server';
import { removePost } from '@/lib/user-operations';

export async function deletePost(postId: string) {
  try {
    const result = await removePost(await createClient(), postId);
    revalidatePath('/', 'layout');
    return { success: true, ...result };
  } catch (error) {
    return failure(error);
  }
}
