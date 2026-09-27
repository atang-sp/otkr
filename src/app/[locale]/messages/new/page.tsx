import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function NewMessagePage({
  searchParams,
}: {
  searchParams: Promise<{ to?: string }>;
}) {
  const { to: targetUserId } = await searchParams;
  if (!targetUserId) {
    redirect("/messages");
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  if (user.id === targetUserId) {
    redirect("/messages"); // Can't message self
  }

  // Ensure conversation exists
  // First check if it exists
  const participant1 = user.id < targetUserId ? user.id : targetUserId;
  const participant2 = user.id < targetUserId ? targetUserId : user.id;

  let { data: conv } = await supabase
    .from("conversations")
    .select("id")
    .eq("participant1_id", participant1)
    .eq("participant2_id", participant2)
    .maybeSingle();

  if (!conv) {
    // Attempt to create it
    const { data: newConv, error } = await supabase
      .from("conversations")
      .insert({
        participant1_id: participant1,
        participant2_id: participant2,
      })
      .select("id")
      .single();

    if (error) {
      console.error("Failed to create conversation", error);
      redirect("/messages?error=blocked"); // Likely blocked
    }
    conv = newConv;
  }

  if (conv) {
    redirect(`/messages/${conv.id}`);
  }

  redirect("/messages");
}
