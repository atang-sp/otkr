import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MasonryFeed } from "@/components/masonry-feed";
import { ProfileHeader } from "./profile-header";
import type { PostWithAuthor, Database } from "@/lib/supabase/types";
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

  const { data: tagPrefs } = await supabase
    .from("user_tag_prefs")
    .select("tag, action")
    .eq("user_id", currentUser.id);
  const mutedTags = tagPrefs?.filter((p) => p.action === "mute").map((p) => p.tag) || [];
  const blurredTags = tagPrefs?.filter((p) => p.action === "blur").map((p) => p.tag) || [];

  // Fetch posts based on tab
  let posts: (PostWithAuthor & { is_reposted?: boolean; reposts_count?: number })[] = [];

  if (tab === "collections") {
    // 获取该用户收录 (repost) 的帖子，按收录时间排序
    const { data: userReposts } = await supabase
      .from("reposts")
      .select("post_id")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false });

    if (userReposts && userReposts.length > 0) {
      const postIds = userReposts.map((r) => r.post_id);
      let query = supabase
        .from("posts")
        .select(`*, profiles:author_id (username, avatar_url), answered_asks (id, content, is_anonymous, asker_id)`)
        .in("id", postIds);
        
      if (mutedTags.length > 0) {
        query = query.not("tags", "ov", `{${mutedTags.join(",")}}`);
      }
        
      const { data: rawPosts } = await query;
        
      if (rawPosts) {
        // Map raw posts to dict for easy access
        const postMap = new Map(rawPosts.map((p) => [p.id, p as unknown as PostWithAuthor]));
        
        // Ensure posts are sorted by repost created_at order
        posts = postIds
          .map((id) => postMap.get(id))
          .filter(Boolean)
          .map((post) => ({
            ...post!,
            image_url: post!.compressed_image_url || post!.image_url,
          }));
      }
    }
  } else {
    // 默认: Originals (获取用户发布的原创帖子)
    let query = supabase
      .from("posts")
      .select(
        `
        *,
        profiles:author_id (username, avatar_url),
        answered_asks (id, content, is_anonymous, asker_id)
      `
      )
      .eq("author_id", profile.id)
      .order("created_at", { ascending: false });
      
    if (mutedTags.length > 0) {
      query = query.not("tags", "ov", `{${mutedTags.join(",")}}`);
    }
      
    const { data: rawPosts } = await query;
    if (rawPosts) {
      posts = (rawPosts as unknown as PostWithAuthor[]).map((post) => ({
        ...post,
        image_url: post.compressed_image_url || post.image_url,
      }));
    }
  }


  // Fetch trail posts for reblog chains
  const allTrailIds = new Set<string>();
  posts.forEach(p => {
    if (p.trail_ids && p.trail_ids.length > 0) {
      p.trail_ids.forEach(id => allTrailIds.add(id));
    }
  });

  const trailPostsMap = new Map();
  if (allTrailIds.size > 0) {
    const { data: trails } = await supabase
      .from("posts")
      .select("*, profiles:author_id (username, avatar_url)")
      .in("id", Array.from(allTrailIds));
      
    if (trails) trails.forEach(t => trailPostsMap.set(t.id, t));
  }
  
  posts = posts.map(p => ({
    ...p,
    trail_posts: p.trail_ids?.map(id => trailPostsMap.get(id)).filter(Boolean) || []
  }));

  // Fetch current user liked and reposted post IDs for Feed
  let currentUserLikedPostIds: string[] = [];
  let currentUserRepostedPostIds: string[] = [];
  let userBottles: (Database['public']['Tables']['user_bottles']['Row'] & { bottle_templates: Database['public']['Tables']['bottle_templates']['Row'] })[] = [];
  let currentUserBottles: (Database['public']['Tables']['user_bottles']['Row'] & { bottle_templates: Database['public']['Tables']['bottle_templates']['Row'] })[] = [];
  let userTemplates: any[] = [];

  if (tab === "bottles") {
    userBottles = await getUserBottles(profile.id) as any;
    if (currentUser && !isOwner) {
      currentUserBottles = await getUserBottles(currentUser.id) as any;
    }
  } else if (tab === "templates" && isOwner) {
    const { data } = await supabase
      .from("bottle_templates")
      .select("*")
      .eq("creator_id", profile.id)
      .order("created_at", { ascending: false });
    if (data) userTemplates = data;
  } else if (currentUser && posts.length > 0) {
    const { data: userLikes } = await supabase
      .from("likes")
      .select("post_id")
      .eq("user_id", currentUser.id);

    if (userLikes) {
      currentUserLikedPostIds = userLikes.map((l) => l.post_id);
    }

    const { data: userReposts } = await supabase
      .from("reposts")
      .select("post_id")
      .eq("user_id", currentUser.id);

    if (userReposts) {
      currentUserRepostedPostIds = userReposts.map((r) => r.post_id);
    }
  }

  return (
    <div className="w-full relative">
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border/50 px-4 py-3 flex items-center gap-6">
        <div className="flex flex-col">
          <h1 className="text-xl font-bold text-foreground leading-tight">{profile.username}</h1>
          <span className="text-[13px] text-muted-foreground leading-tight">{posts.length} posts</span>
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
              <span>Created Templates</span>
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
                    title={bottle.bottle_templates.title}
                    description={bottle.bottle_templates.description as any}
                    sections={(bottle.bottle_templates.schema as any).map((sec: any) => ({
                      ...sec,
                      section_name: sec.label || sec.section_name,
                      labels: sec.options || sec.labels || []
                    }))}
                    initialAnswers={bottle.answers as any}
                    initialColor={bottle.color_hex}
                    isEditable={false}
                    username={profile.username}
                    viewerAnswers={viewerBottle?.answers as any}
                  />
                )})}
              </div>
            ) : (
              <div className="text-center py-16 px-4 border border-dashed border-border/60 rounded-2xl my-4 bg-card/40">
                <div className="w-12 h-12 rounded-full bg-purple-500/10 text-purple-400 flex items-center justify-center mx-auto mb-3">
                  <Sparkles className="w-6 h-6" />
                </div>
                <p className="text-base font-semibold text-foreground">
                  {isOwner ? "你尚未制作属性瓶子" : "该用户尚未制作属性瓶子"}
                </p>
                <p className="text-sm text-muted-foreground mt-1 max-w-sm mx-auto mb-5">
                  {isOwner
                    ? "滑动或点击瓶子调整水位，生成你的专属属性图鉴并展示在个人主页。"
                    : "当TA完成属性测试后，图鉴将在这里公开展示。"}
                </p>
                {isOwner && (
                  <Link
                    href="/bottles"
                    className={buttonVariants() + " bg-rose-500 hover:bg-rose-600 text-white font-medium inline-flex items-center"}
                  >
                    <Sparkles className="w-4 h-4 mr-2" />
                    去创建我的属性瓶子
                  </Link>
                )}
              </div>
            )
          ) : posts.length > 0 ? (
            <MasonryFeed
              initialPosts={posts}
              initialLikedPostIds={currentUserLikedPostIds}
              initialRepostedPostIds={currentUserRepostedPostIds}
              currentUserId={currentUser?.id ?? null}
              currentUserMutedTags={blurredTags}
            />
          ) : (
            <div className="text-center py-20 px-4 text-muted-foreground">
              <p className="text-[15px]">
                {tab === "collections"
                  ? "This user hasn't collected any posts yet."
                  : "This user hasn't published any posts yet."}
              </p>
            </div>
          )}
        </div>
      </Tabs>
    </div>
  );
}
