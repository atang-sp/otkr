import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { InboxClient } from "./inbox-client";
import { getTranslations } from "next-intl/server";

export default async function InboxPage() {
  const t = await getTranslations("Chat");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: asks, error } = await supabase
    .rpc("get_inbox_asks")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching asks:", error);
  }

  // The RPC now guarantees asker_id/username/avatar_url are null for anon asks.
  // We still need to map to the format expected by InboxClient, which expects `profiles`
  const formattedAsks = (asks || []).map(ask => ({
    ...ask,
    profiles: ask.asker_username ? {
      username: ask.asker_username,
      avatar_url: ask.asker_avatar_url,
    } : null
  }));

  return (
    <div className="max-w-2xl mx-auto py-8 px-4 w-full h-full min-h-screen">
      <h1 className="text-2xl font-bold mb-6">{t("askInbox")}</h1>
      <InboxClient initialAsks={formattedAsks} />
    </div>
  );
}
