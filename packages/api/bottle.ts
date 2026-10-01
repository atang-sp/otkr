import type { Client } from './profile';

export async function getBottleTemplate(supabase: Client, id: string) {
  const { data, error } = await supabase
    .from('bottle_templates')
    .select('*')
    .eq('id', id)
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function saveUserBottle(
  supabase: Client,
  userId: string,
  templateId: string,
  answers: any,
  color: string
) {
  const { error } = await supabase
    .from('user_bottles')
    .upsert({
      user_id: userId,
      template_id: templateId,
      answers,
      color_hex: color,
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id, template_id' } as any);

  if (error) {
    throw error;
  }
}
