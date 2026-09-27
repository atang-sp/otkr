import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Link } from "@/i18n/routing";
import { getTranslations } from "next-intl/server";
import Image from "next/image";

export const dynamic = "force-dynamic";

export default async function MessagesPage() {
  const t = await getTranslations("Chat");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirect=/messages");
  }

  // Fetch conversations
  const { data: conversations, error } = await supabase
    .from("conversations")
    .select(`
      id,
      updated_at,
      participant1_id,
      participant2_id
    `)
    .or(`participant1_id.eq.${user.id},participant2_id.eq.${user.id}`)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("Error fetching conversations:", error);
  }

  // We need to fetch profiles for the OTHER participant
  const otherParticipantIds = (conversations || []).map(c => 
    c.participant1_id === user.id ? c.participant2_id : c.participant1_id
  );

  let profilesMap = new Map();
  if (otherParticipantIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, username, avatar_url")
      .in("id", otherParticipantIds);
      
    if (profiles) {
      profilesMap = new Map(profiles.map(p => [p.id, p]));
    }
  }

  return (
    <div className="max-w-2xl mx-auto w-full p-4 md:p-6">
      <h1 className="text-2xl font-bold mb-6">{t("messagesTitle")}</h1>
      
      {(!conversations || conversations.length === 0) ? (
        <div className="text-center py-20 text-muted-foreground border rounded-lg bg-card">
          <p>{t("noMessagesYet")}</p>
          <p className="text-sm mt-2">{t("noMessagesDesc")}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {conversations.map(conv => {
            const otherId = conv.participant1_id === user.id ? conv.participant2_id : conv.participant1_id;
            const profile = profilesMap.get(otherId);
            if (!profile) return null;

            return (
              <Link 
                key={conv.id} 
                href={`/messages/${conv.id}`}
                className="flex items-center gap-4 p-4 rounded-lg border bg-card hover:bg-accent/50 transition"
              >
                {profile.avatar_url ? (
                  <Image
                    src={profile.avatar_url}
                    alt={profile.username}
                    width={48}
                    height={48}
                    className="w-12 h-12 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold">
                    {profile.username.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="flex flex-col flex-1">
                  <span className="font-semibold">{profile.username}</span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(conv.updated_at).toLocaleString()}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
