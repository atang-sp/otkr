import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage() {
  const supabase = await createClient();
  const t = await getTranslations("Settings");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  const { data: prefs } = await supabase
    .from("user_tag_prefs")
    .select("tag, action")
    .eq("user_id", user.id);

  const mutedTags = prefs?.filter((p) => p.action === "mute").map((p) => p.tag) || [];
  const blurredTags = prefs?.filter((p) => p.action === "blur").map((p) => p.tag) || [];

  return (
    <div className="w-full max-w-2xl mx-auto p-4 py-8">
      <h1 className="text-2xl font-bold mb-6">{t("settings")}</h1>
      
      <div className="bg-card border rounded-2xl p-6 shadow-sm">
        <h2 className="text-xl font-semibold mb-1">Tag Preferences</h2>
        <p className="text-sm text-muted-foreground mb-6">Control what content you see in your feeds.</p>
        <SettingsForm initialMutedTags={mutedTags} initialBlurredTags={blurredTags} />
      </div>
    </div>
  );
}
