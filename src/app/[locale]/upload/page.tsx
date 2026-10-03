import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { UploadForm } from "./upload-form";
import { Link } from "@/i18n/routing";
import { ArrowLeft } from "lucide-react";
import { Database } from "@otkr/types";
import { parseAskIds } from '@otkr/api';
import { DataLoadError } from '@/components/data-load-error';
import { getInterfaceText } from '@/i18n/interface-text';

export const metadata = {
  title: "New Post · OTKr",
  description: "Share photography or artwork with the OTKr community.",
};

export default async function UploadPage(props: { searchParams: Promise<{ asks?: string }> }) {
  const ui = await getInterfaceText();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirect=/upload");
  }

  const searchParams = await props.searchParams;
  let asksData: (Database['public']['Functions']['get_inbox_asks']['Returns'][number] & { profiles: { username: string; avatar_url: string | null } | null })[] = [];
  let contextError = false;
  if (searchParams.asks) {
    try {
      const askIds = parseAskIds(searchParams.asks);
      if (!askIds.length) throw new Error();
      const { data, error } = await supabase
        .rpc('get_inbox_asks', { p_ask_ids: askIds });
      if (error || !data || data.length !== askIds.length || data.some(ask => ask.status !== 'PENDING')) throw new Error();
        asksData = data.map((ask) => ({
          ...ask,
          profiles: ask.asker_username ? {
            username: ask.asker_username,
            avatar_url: ask.asker_avatar_url,
          } : null
        }));
    } catch { contextError = true; }
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_premium")
    .eq("id", user.id)
    .single();

  const t = await getTranslations("Upload");

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
      {/* Back button & Header */}
      <div className="mb-6 space-y-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {t("cancel")}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {asksData.length > 0 ? ui('Chat.answerSelected') : t("createPost")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {asksData.length > 0 ? ui('Chat.selectedCount', { count: asksData.length }) : t("uploadDesc")}
        </p>
      </div>

      <div className="bg-card border border-border/60 rounded-2xl p-6 sm:p-8 shadow-sm">
        {contextError ? <><p role="alert">{ui('Parity.questionsUnavailable')}</p><DataLoadError /></> : <UploadForm asks={asksData} isPremium={profile?.is_premium ?? false} />}
      </div>
    </div>
  );
}
