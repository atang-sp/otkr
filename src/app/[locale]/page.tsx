import { loadPostPage } from "@otkr/api";
import { DataLoadError } from "@/components/data-load-error";
import { getTranslations } from "next-intl/server";
import { PostTimeline } from "@/components/post-timeline";
import { createClient } from "@/lib/supabase/server";
import type { PostWithAuthor } from "@otkr/types";
import { Link } from "@/i18n/routing";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tag?: string | string[] }>;
}) {
  const requestedTag = (await searchParams).tag;
  const initialActiveTag =
    typeof requestedTag === "string" && requestedTag.length <= 30
      ? requestedTag.toLowerCase()
      : null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  let page = { posts: [] as PostWithAuthor[], hasMore: false, cursor: null as { id: string; created_at: string } | null };
  let loadError = false;
  try { page = await loadPostPage(supabase, { viewerId: user.id, tag: initialActiveTag }); }
  catch { loadError = true; }

  const t = await getTranslations("Feed");
  return (
    <div className="w-full">
      {/* Sticky Mobile/Desktop Header */}
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border/50 flex flex-col pt-3 px-4 pb-0">
        <h1 className="text-xl font-bold text-foreground tracking-tight pb-3">{t("explore")}</h1>
        {/* Fake tab navigation for Twitter feel */}
        <div className="flex w-full mt-1 relative h-[53px]">
           <div className="flex-1 flex justify-center hover:bg-muted/50 transition cursor-pointer relative h-full">
             <div className="py-4 text-[15px] font-bold text-foreground">{t("forYou")}</div>
             <div className="absolute bottom-0 h-1 w-14 bg-rose-500 rounded-full"></div>
           </div>
           <Link href="/following" className="flex-1 flex justify-center hover:bg-muted/50 transition cursor-pointer h-full">
             <div className="py-4 text-[15px] font-medium text-muted-foreground">{t("following")}</div>
           </Link>
        </div>
      </div>

      {/* Feed */}
      {loadError && <DataLoadError />}
      <PostTimeline key={initialActiveTag || ''} viewerId={user.id} scope={{ kind: 'feed' }} initialPage={page} initialTag={initialActiveTag} />
    </div>
  );
}
