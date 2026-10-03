
import { getInterfaceText } from "@/i18n/interface-text";
import { bottleSections, bottleAnswers, loadPostPage, loadProfileActivityPage } from "@otkr/api";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PostTimeline } from "@/components/post-timeline";
import { DataLoadError } from "@/components/data-load-error";
import { ProfileHeader } from "./profile-header";
import type { PostWithAuthor, Database } from "@otkr/types";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link } from "@/i18n/routing";
import { getUserBottles } from "@/app/actions/bottles";
import { BottleGrid } from "@/components/bottles/bottle-grid";
import { Sparkles, LayoutTemplate } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { TemplateManager } from "@/components/bottles/TemplateManager";

export const dynamic = "force-dynamic";

interface ProfilePageProps {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ tab?: string }>;
}

export default async function ProfilePage({
  params,
  searchParams,
}: ProfilePageProps) {
  const ui = await getInterfaceText();

  const { username } = await params;
  const { tab = "posts" } = await searchParams;
  const t = await getTranslations("Profile");
  const supabase = await createClient();
  const {
    data: { user: currentUser },
  } = await supabase.auth.getUser();
  if (!currentUser) {
    redirect(`/login?redirect=${encodeURIComponent(`/profile/${username}`)}`);
  }

  if (username === "me") {
    if (!currentUser) {
      redirect(`/login?redirect=${encodeURIComponent(`/profile/me`)}`);
    }
    const { data: myProfile } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", currentUser.id)
      .single();
    
    if (myProfile?.username) {
      redirect(`/profile/${myProfile.username}`);
    } else {
      notFound();
    }
  }

  // Fetch the target profile
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("username", username)
    .single();

  if (!profile) {
    notFound();
  }

  // Check follow and block status if logged in
  let isFollowing = false;
  let isBlocked = false;
  if (currentUser && currentUser.id !== profile.id) {
    const { data: followRecord } = await supabase
      .from("follows")
      .select("created_at")
      .eq("follower_id", currentUser.id)
      .eq("following_id", profile.id)
      .maybeSingle();
    isFollowing = !!followRecord;

    const { data: blockRecord } = await supabase
      .from("blocks")
      .select("blocker_id")
      .or(`and(blocker_id.eq.${currentUser.id},blocked_id.eq.${profile.id}),and(blocker_id.eq.${profile.id},blocked_id.eq.${currentUser.id})`);
      
    if (blockRecord && blockRecord.length > 0) {
      const blockedByThem = blockRecord.some(b => b.blocker_id === profile.id);
      if (blockedByThem) {
        notFound(); // Pretend profile doesn't exist
      }
      isBlocked = blockRecord.some(b => b.blocker_id === currentUser.id);
    }
  }

  const isOwner = currentUser?.id === profile.id;
  const postCount = await supabase.from('posts').select('id', { count: 'exact', head: true }).eq('author_id', profile.id);

  let page = { posts: [] as PostWithAuthor[], hasMore: false, cursor: null as { id: string; created_at: string } | null };
  let loadError = false;
  if (tab !== 'bottles' && tab !== 'templates') {
    try {
      page = tab === 'collections'
        ? await loadProfileActivityPage(supabase, { viewerId: currentUser.id, profileId: profile.id, kind: 'reposts' })
        : await loadPostPage(supabase, { viewerId: currentUser.id, authorId: profile.id });
    } catch { loadError = true; }
  }
  let userBottles: (Database['public']['Tables']['user_bottles']['Row'] & { bottle_templates: Database['public']['Tables']['bottle_templates']['Row'] })[] = [];
  let currentUserBottles: (Database['public']['Tables']['user_bottles']['Row'] & { bottle_templates: Database['public']['Tables']['bottle_templates']['Row'] })[] = [];
  let userTemplates: Database['public']['Tables']['bottle_templates']['Row'][] = [];

  if (tab === "bottles") {
    userBottles = await getUserBottles(profile.id);
    if (currentUser && !isOwner) {
      currentUserBottles = await getUserBottles(currentUser.id);
    }
  } else if (tab === "templates" && isOwner) {
    const { data } = await supabase
      .from("bottle_templates")
      .select("*")
      .is("archived_at", null)
      .eq("creator_id", profile.id)
      .order("created_at", { ascending: false });
    if (data) userTemplates = data;
  }
  return (
    <div className="w-full relative">
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border/50 px-4 py-3 flex items-center gap-6">
        <div className="flex flex-col">
          <h1 className="text-xl font-bold text-foreground leading-tight">{profile.username}</h1>
          {!postCount.error && <span className="text-[13px] text-muted-foreground leading-tight">{postCount.count ?? 0} {ui("Profile.postsTab")}</span>}
        </div>
      </div>
      
      <div className="px-4 py-6 border-b border-border/50">
        <ProfileHeader
          profile={profile}
          isOwner={isOwner}
          initialIsFollowing={isFollowing}
          initialIsBlocked={isBlocked}
          currentUserId={currentUser?.id}
        />
      </div>

      <Tabs defaultValue={tab} className="w-full">
        <TabsList className="w-full flex bg-transparent border-b border-border/50 rounded-none h-[53px] p-0">
          <TabsTrigger 
            value="posts" 
            render={<Link href={`/profile/${username}?tab=posts`} />}
            className="flex-1 rounded-none data-[state=active]:bg-muted/50 data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-rose-500 hover:bg-muted/30 transition h-full font-bold text-[15px]"
          >
            {t("postsTab")}
          </TabsTrigger>
          <TabsTrigger 
            value="collections" 
            render={<Link href={`/profile/${username}?tab=collections`} />}
            className="flex-1 rounded-none data-[state=active]:bg-muted/50 data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-rose-500 hover:bg-muted/30 transition h-full font-bold text-[15px]"
          >
            {t("repostsTab")}
          </TabsTrigger>
          <TabsTrigger 
            value="bottles" 
            render={<Link href={`/profile/${username}?tab=bottles`} />}
            className="flex-1 rounded-none data-[state=active]:bg-muted/50 data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-rose-500 hover:bg-muted/30 transition h-full font-bold text-[15px] flex items-center justify-center gap-1.5"
          >
            <Sparkles className="w-4 h-4 text-purple-400 shrink-0" />
            <span>{t("bottlesTab")}</span>
          </TabsTrigger>
          {isOwner && (
            <TabsTrigger 
              value="templates" 
              render={<Link href={`/profile/${username}?tab=templates`} />}
              className="flex-1 rounded-none data-[state=active]:bg-muted/50 data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-rose-500 hover:bg-muted/30 transition h-full font-bold text-[15px] flex items-center justify-center gap-1.5"
            >
              <LayoutTemplate className="w-4 h-4 text-blue-400 shrink-0" />
              <span>{ui("Parity.allTemplates")}</span>
            </TabsTrigger>
          )}
        </TabsList>
        
        <div className="w-full p-4">
          {tab === "templates" && isOwner ? (
            <TemplateManager templates={userTemplates} />
          ) : tab === "bottles" ? (
            userBottles.length > 0 ? (
              <div className="space-y-12">
                {userBottles.map((bottle) => {
                  const viewerBottle = currentUserBottles.find(b => b.template_id === bottle.template_id);
                  return (
                  <BottleGrid
                    key={bottle.id}
                    title={bottle.bottle_templates.creator_id ? bottle.bottle_templates.title : ui(bottle.bottle_templates.title)}
                    description={bottle.bottle_templates.description ? bottle.bottle_templates.creator_id ? bottle.bottle_templates.description : ui(bottle.bottle_templates.description) : undefined}
                    sections={bottleSections(bottle.bottle_templates.schema)}
                    initialAnswers={bottleAnswers(bottle.answers, bottle.bottle_templates.schema)}
                    initialColor={bottle.color_hex}
                    isEditable={false}
                    username={profile.username}
                    viewerAnswers={bottleAnswers(viewerBottle?.answers, bottle.bottle_templates.schema)}
                    localizeLabels={!bottle.bottle_templates.creator_id}
                  />
                )})}
              </div>
            ) : (
              <div className="text-center py-16 px-4 border border-dashed border-border/60 rounded-2xl my-4 bg-card/40">
                <div className="w-12 h-12 rounded-full bg-purple-500/10 text-purple-400 flex items-center justify-center mx-auto mb-3">
                  <Sparkles className="w-6 h-6" />
                </div>
                <p className="text-base font-semibold text-foreground">
                  {ui(isOwner ? 'Parity.ownBottleEmpty' : 'Parity.otherBottleEmpty')}
                </p>
                <p className="text-sm text-muted-foreground mt-1 max-w-sm mx-auto mb-5">
                  {isOwner ? ui('Bottle.page_desc') : ui('Parity.otherBottleEmpty')}
                </p>
                {isOwner && (
                  <Link
                    href="/bottles"
                    className={buttonVariants() + " bg-rose-500 hover:bg-rose-600 text-white font-medium inline-flex items-center"}
                  >
                    <Sparkles className="w-4 h-4 mr-2" />
                    {ui("Mobile.p34")}</Link>
                )}
              </div>
            )
          ) : (
            <>{loadError && <DataLoadError />}<PostTimeline key={profile.id + ':' + tab} viewerId={currentUser.id}
              scope={tab === 'collections' ? { kind: 'reposts', profileId: profile.id } : { kind: 'feed', authorId: profile.id }}
              initialPage={page} masonry /></>
          )}
        </div>
      </Tabs>
    </div>
  );
}
