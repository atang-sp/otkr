import { StartConversation } from "@/components/start-conversation";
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

  return <StartConversation targetId={targetUserId} />;
}
