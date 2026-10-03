import type { Client } from './profile';
import { validateQuestionInput } from './rules';
import type { Database } from '@otkr/types';

export async function createAsk(
  supabase: Client,
  askData: Database['public']['Tables']['asks']['Insert']
) {
  const { data, error } = await supabase
    .from('asks')
    .insert([{ ...askData, content: validateQuestionInput(askData.content) }])
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}
