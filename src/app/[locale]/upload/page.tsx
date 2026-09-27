import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { UploadForm } from "./upload-form";
import { Link } from "@/i18n/routing";
import { ArrowLeft } from "lucide-react";
import { Database } from "@/lib/supabase/types";

export const metadata = {
  title: "New Post · OTKr",
  description: "Share photography or artwork with the OTKr community.",
};

export default async function UploadPage(props: { searchParams: Promise<{ asks?: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirect=/upload");
  }

  const searchParams = await props.searchParams;
  let asksData: Database['public']['Tables']['asks']['Row'][] = [];
  if (searchParams.asks) {
    const askIds = searchParams.asks.split(',').filter(Boolean);
    if (askIds.length > 0) {
      const { data } = await supabase
        .rpc('get_inbox_asks', { p_ask_ids: askIds });
      
      if (data) {
        asksData = data.map((ask) => ({
          ...ask,
          profiles: ask.asker_username ? {
            username: ask.asker_username,
            avatar_url: ask.asker_avatar_url,
          } : null
        })) as unknown as Database['public']['Tables']['asks']['Row'][];
      }
    }
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_premium")
    .eq("id", user.id)
    .single();

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
      {/* Back button & Header */}
      <div className="mb-6 space-y-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Explore
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {asksData.length > 0 ? "Answer Questions" : "Create New Post"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {asksData.length > 0 ? "You are answering questions from your inbox." : "Share your spanking / OTK art and photography with the community."}
        </p>
      </div>

      <div className="bg-card border border-border/60 rounded-2xl p-6 sm:p-8 shadow-sm">
        <UploadForm asks={asksData} isPremium={profile?.is_premium ?? false} />
      </div>
    </div>
  );
}
