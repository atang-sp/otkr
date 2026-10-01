import type { Client } from './profile';
import type { Database } from '@otkr/types';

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
