
import { getInterfaceText } from "@/i18n/interface-text";
import { loadPostPage } from "@otkr/api";
import { DataLoadError } from "@/components/data-load-error";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Link } from "@/i18n/routing";
import Image from "next/image";
import { createClient } from "@/lib/supabase/server";
import { PostTimeline } from "@/components/post-timeline";
import type { PostWithAuthor, Profile } from "@otkr/types";
import { Users } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function FollowingPage() {
  const ui = await getInterfaceText();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirect=/following");
  }

  const follows = await supabase.from('follows').select('following_id', { count: 'exact', head: true }).eq('follower_id', user.id);
  const followingCount = follows.count || 0;
  const followsError = !!follows.error;

  let page = { posts: [] as PostWithAuthor[], hasMore: false, cursor: null as { id: string; created_at: string } | null };
  let loadError = !!followsError;
  let recommendedCreators: Profile[] = [];
  if (followingCount) {
    try { page = await loadPostPage(supabase, { viewerId: user.id, following: true }); }
    catch { loadError = true; }
  } else if (!followsError) {
    const { data, error } = await supabase.from('profiles').select('*').neq('id', user.id).limit(5);
    if (error) loadError = true;
    else recommendedCreators = data || [];
  }

  const t = await getTranslations("Feed");
  return (
    <div className="w-full">
      {/* Sticky Mobile/Desktop Header */}
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border/50 flex flex-col pt-3 px-4 pb-0">
        <h1 className="text-xl font-bold text-foreground tracking-tight pb-3">{t("following")}</h1>
        {/* Fake tab navigation for Twitter feel */}
        <div className="flex w-full mt-1 relative h-[53px]">
           <Link href="/" className="flex-1 flex justify-center hover:bg-muted/50 transition cursor-pointer relative h-full">
             <div className="py-4 text-[15px] font-medium text-muted-foreground">{t("forYou")}</div>
           </Link>
           <div className="flex-1 flex justify-center hover:bg-muted/50 transition cursor-pointer relative h-full">
             <div className="py-4 text-[15px] font-bold text-foreground">{t("following")}</div>
             <div className="absolute bottom-0 h-1 w-14 bg-rose-500 rounded-full"></div>
           </div>
        </div>
      </div>

      {loadError && <DataLoadError />}
      {followingCount > 0 ? (
        page.posts.length > 0 ? (
          <PostTimeline viewerId={user.id} scope={{ kind: 'feed', following: true }} initialPage={page} />
        ) : (
          <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
            <Users className="w-10 h-10 text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold text-foreground mb-1">
              {ui("Profile.noPosts")}</h3>
            <p className="text-sm text-muted-foreground max-w-sm mb-6">
              {ui("Profile.noPosts")}</p>
            <Link
              href="/"
              className="text-sm font-medium text-rose-400 hover:text-rose-300 underline underline-offset-4"
            >
              {ui("Feed.findPeopleToFollow")}</Link>
          </div>
        )
      ) : (
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
          <Users className="w-10 h-10 text-rose-400 mb-4" />
          <h3 className="text-lg font-semibold text-foreground mb-1">
            {ui("Feed.noFollowingYet")}</h3>
          <p className="text-sm text-muted-foreground max-w-sm mb-8">
            {ui("Feed.noFollowingDesc")}</p>

          {recommendedCreators.length > 0 && (
            <div className="w-full max-w-md bg-card rounded-xl p-4 border border-border/50 text-left shadow-sm">
              <h4 className="text-sm font-semibold mb-4 text-foreground">
                {ui("Feed.findPeopleToFollow")}</h4>
              <div className="space-y-4">
                {recommendedCreators.map((creator) => (
                  <div key={creator.id} className="flex items-center justify-between">
                    <Link href={`/profile/${creator.username}`} className="flex items-center gap-3 group">
                      {creator.avatar_url ? (
                        <Image
                          src={creator.avatar_url}
                          alt={creator.username}
                          width={40}
                          height={40}
                          className="w-10 h-10 rounded-full object-cover border border-border/50 group-hover:border-rose-400 transition-colors"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center font-bold text-sm border border-border/50 group-hover:border-rose-400 transition-colors">
                          {creator.username.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="font-medium text-sm group-hover:text-rose-400 transition-colors">
                          {creator.username}
                        </div>
                        {creator.bio && (
                          <div className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                            {creator.bio}
                          </div>
                        )}
                      </div>
                    </Link>
                    <Link
                      href={`/profile/${creator.username}`}
                      className="text-xs font-medium bg-secondary text-secondary-foreground hover:bg-secondary/80 px-3 py-1.5 rounded-full transition-colors"
                    >
                      {ui("Parity.view")}</Link>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
