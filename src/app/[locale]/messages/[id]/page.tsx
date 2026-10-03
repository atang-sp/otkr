import { notFound } from "next/navigation";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ChatRoom } from "./chat-room";
import { loadMessagePage, mergeMessages } from '@otkr/api';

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
  const page = await loadMessagePage(supabase, conversationId);

  return (
    <div className="max-w-3xl mx-auto w-full p-2 md:p-6">
      <ChatRoom
        key={conversationId}
        conversationId={conversationId}
        currentUserId={user.id}
        initialMessages={mergeMessages([], page.messages)}
        initialHasOlder={page.hasMore}
        otherUser={otherProfile}
      />
    </div>
  );
}
