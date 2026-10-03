"use server";
import { createClient } from '@/lib/supabase/server';
import { failure, sendTextMessage } from '@otkr/api';

export async function sendMessage(conversationId: string, content: string, messageId: string) {
  try {
    const message = await sendTextMessage(await createClient(), conversationId, content, messageId);
    return { success: true, message };
  } catch (error) { return { success: false, ...failure(error) }; }
}
