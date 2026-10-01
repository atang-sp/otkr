import type { Client } from './profile';
import type { Database } from '@otkr/types';

export async function createAsk(
  supabase: Client,
  askData: Database['public']['Tables']['asks']['Insert']
) {
  const { data, error } = await supabase
    .from('asks')
    .insert([askData])
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}
