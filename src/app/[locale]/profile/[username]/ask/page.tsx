import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import Image from "next/image";
import { Link } from "@/i18n/routing";
import { AskForm } from "./ask-form";
import { getTranslations } from "next-intl/server";

export default async function AskPage({ params }: { params: { username: string } }) {
  const t = await getTranslations("Chat");
  const supabase = await createClient();
  const { username } = params;

  const { data: { user } } = await supabase.auth.getUser();

  // Use the new RPC to get profile safely for both anon and authenticated
  const { data, error } = await (supabase as any)
    .rpc("get_ask_profile", { p_username: username });

  const profiles = data as { id: string; username: string; avatar_url: string; allow_anonymous_asks: boolean }[];

  if (error || !profiles || profiles.length === 0) {
    notFound();
  }

  const profile = profiles[0];

  return (
    <div className="max-w-xl mx-auto py-12 px-4">
      <div className="text-center mb-8">
        {profile.avatar_url ? (
          <Image
            src={profile.avatar_url}
            alt={profile.username}
            width={80}
            height={80}
            className="w-20 h-20 rounded-full mx-auto object-cover ring-4 ring-rose-500/20 mb-4"
          />
        ) : (
          <div className="w-20 h-20 rounded-full mx-auto bg-rose-500/20 text-rose-500 flex items-center justify-center font-bold text-2xl ring-4 ring-rose-500/20 mb-4">
            {profile.username.charAt(0).toUpperCase()}
          </div>
        )}
        <h1 className="text-2xl font-bold">Ask @{profile.username} a Question</h1>
        <p className="text-muted-foreground mt-2">
          Questions are {profile.allow_anonymous_asks ? "anonymous by default" : "public"}.
        </p>
      </div>

      <div className="bg-card border rounded-xl p-6 shadow-sm">
        <AskForm 
          recipientId={profile.id} 
          allowAnonymous={profile.allow_anonymous_asks} 
          username={profile.username}
          isLoggedIn={!!user}
        />
      </div>
    </div>
  );
}
