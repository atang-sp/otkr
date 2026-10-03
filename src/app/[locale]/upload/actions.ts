"use server";

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { failure } from '@otkr/api';
import { createClient } from '@/lib/supabase/server';
import { publishPost } from '@/lib/user-operations';

export async function createPost(formData: FormData) {
  try {
    await publishPost(await createClient(), formData);
  } catch (error) {
    return failure(error);
  }
  revalidatePath('/', 'layout');
  redirect('/');
}
