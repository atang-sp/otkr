import { notFound } from "next/navigation";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ChatRoom } from "./chat-room";

export const dynamic = "force-dynamic";

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: conversationId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?redirect=/messages/${conversationId}`);
  }

  // Fetch the conversation and verify participation
  const { data: conv } = await supabase
    .from("conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();

  if (!conv) {
    notFound();
  }

  if (conv.participant1_id !== user.id && conv.participant2_id !== user.id) {
    notFound(); // Not a participant
  }

  // Determine the other user
  const otherUserId = conv.participant1_id === user.id ? conv.participant2_id : conv.participant1_id;

  // Fetch the other user's profile
  const { data: otherProfile } = await supabase
    .from("profiles")
    .select("id, username, avatar_url")
    .eq("id", otherUserId)
    .single();

  if (!otherProfile) {
    notFound();
  }

  // Fetch initial messages
  const { data: initialMessages } = await supabase
    .from("messages")
    .select("id, sender_id, content, image_url, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(50); // Get last 50 messages for initial load

  // Mark messages from the other user as read
  // (We do this asynchronously, no need to await/block rendering)
  supabase
    .from("messages")
    .update({ is_read: true })
    .eq("conversation_id", conversationId)
    .eq("sender_id", otherUserId)
    .eq("is_read", false)
    .then(({ error }) => {
      if (error) console.error("Error marking messages as read:", error);
    });

  return (
    <div className="max-w-3xl mx-auto w-full p-2 md:p-6">
      <ChatRoom
        conversationId={conversationId}
        currentUserId={user.id}
        initialMessages={initialMessages || []}
        otherUser={otherProfile}
      />
    </div>
  );
}
