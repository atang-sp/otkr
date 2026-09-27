"use server";

import { createClient } from "@/lib/supabase/server";

export async function sendMessage(conversationId: string, content: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not logged in" };
  }

  if (!content || !content.trim()) {
    return { success: false, error: "Message cannot be empty" };
  }

  const { error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      content: content.trim(),
    });

  if (error) {
    console.error("Failed to send message", error);
    // Might be blocked or invalid conversation
    return { success: false, error: "Failed to send message. You may be blocked." };
  }

  return { success: true };
}
