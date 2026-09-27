import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SettingsForm } from "./settings-form";
import { BlockedUsersList, type BlockedUser } from "./blocked-users-list";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Globe, Tag, UserX } from "lucide-react";

export default async function SettingsPage() {
  const supabase = await createClient();
  const t = await getTranslations("Settings");
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // 1. Tag preferences
  const { data: prefs } = await supabase
    .from("user_tag_prefs")
    .select("tag, action")
    .eq("user_id", user.id);

  const mutedTags = prefs?.filter((p) => p.action === "mute").map((p) => p.tag) || [];
  const blurredTags = prefs?.filter((p) => p.action === "blur").map((p) => p.tag) || [];

  // 2. Blocked users
  const { data: blockRecords } = await supabase
    .from("blocks")
    .select("blocked_id, created_at")
    .eq("blocker_id", user.id)
    .order("created_at", { ascending: false });

  let blockedUsers: BlockedUser[] = [];
  if (blockRecords && blockRecords.length > 0) {
    const ids = blockRecords.map((b) => b.blocked_id);
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, username, avatar_url")
      .in("id", ids);

    if (profiles) {
      const profileMap = new Map(profiles.map((p) => [p.id, p]));
      blockedUsers = blockRecords.map((b) => {
        const p = profileMap.get(b.blocked_id);
        return {
          id: b.blocked_id,
          username: p?.username || "user",
          avatar_url: p?.avatar_url || null,
          blocked_at: b.created_at,
        };
      });
    }
  }

  return (
    <div className="w-full max-w-2xl mx-auto p-4 py-8 space-y-6">
      <h1 className="text-2xl font-bold text-foreground">{t("settings")}</h1>

      {/* Card 1: Language */}
      <section className="bg-card border border-border/60 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <Globe className="w-5 h-5 text-rose-500" />
          <h2 className="text-lg font-semibold text-foreground">{t("language")}</h2>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          {t("languageDesc")}
        </p>
        <LanguageSwitcher variant="grid" />
      </section>

      {/* Card 2: Tag Preferences */}
      <section className="bg-card border border-border/60 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <Tag className="w-5 h-5 text-rose-500" />
          <h2 className="text-lg font-semibold text-foreground">{t("tagMuting")}</h2>
        </div>
        <p className="text-sm text-muted-foreground mb-6">
          {t("tagMutingDesc")}
        </p>
        <SettingsForm initialMutedTags={mutedTags} initialBlurredTags={blurredTags} />
      </section>

      {/* Card 3: Blocked Users */}
      <section className="bg-card border border-border/60 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <UserX className="w-5 h-5 text-rose-500" />
          <h2 className="text-lg font-semibold text-foreground">{t("blockedUsers")}</h2>
        </div>
        <p className="text-sm text-muted-foreground mb-5">
          {t("blockedUsersDesc")}
        </p>
        <BlockedUsersList
          initialBlockedUsers={blockedUsers}
          tNoBlockedUsers={t("noBlockedUsers")}
          tUnblock={t("unblock")}
          tUnblocking={t("unblocking")}
        />
      </section>
    </div>
  );
}
