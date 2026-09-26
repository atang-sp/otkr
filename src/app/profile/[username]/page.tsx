import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MasonryFeed } from "@/components/masonry-feed";
import { ProfileHeader } from "./profile-header";
import type { PostWithAuthor } from "@/lib/supabase/types";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Link from "next/link";
import { getUserBottles } from "@/app/actions/bottles";
import { BottleGrid } from "@/components/bottles/bottle-grid";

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
  const supabase = await createClient();
  const {
    data: { user: currentUser },
  } = await supabase.auth.getUser();
  if (!currentUser) {
    redirect(`/login?redirect=${encodeURIComponent(`/profile/${username}`)}`);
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

  const { data: currentUserProfile } = await supabase
    .from("profiles")
    .select("muted_tags")
    .eq("id", currentUser.id)
    .single();
  const mutedTags = currentUserProfile?.muted_tags || [];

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
        query = query.not("tags", "ov", mutedTags);
      }
      
      const { data: rawPosts } = await query;
        
      if (rawPosts) {
        // Map raw posts to dict for easy access
        const postMap = new Map(rawPosts.map((p) => [p.id, p]));
        
        // Ensure posts are sorted by repost created_at order
        posts = postIds
          .map((id) => postMap.get(id))
          .filter(Boolean)
          .map((post: any) => ({
            ...post,
            image_url: post.compressed_image_url || post.image_url,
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
      query = query.not("tags", "ov", mutedTags);
    }
    
    const { data: rawPosts } = await query;
    if (rawPosts) {
      posts = (rawPosts as any[]).map((post) => ({
        ...post,
        image_url: post.compressed_image_url || post.image_url,
      }));
    }
  }

  // Fetch current user liked and reposted post IDs for Feed
  let currentUserLikedPostIds: string[] = [];
  let currentUserRepostedPostIds: string[] = [];
  let userBottles: any[] = [];

  if (tab === "bottles") {
    userBottles = await getUserBottles(profile.id);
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
            原创 (Originals)
          </TabsTrigger>
          <TabsTrigger 
            value="collections" 
            render={<Link href={`/profile/${username}?tab=collections`} />}
            className="flex-1 rounded-none data-[state=active]:bg-muted/50 data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-rose-500 hover:bg-muted/30 transition h-full font-bold text-[15px]"
          >
            收录 (Collections)
          </TabsTrigger>
          <TabsTrigger 
            value="bottles" 
            render={<Link href={`/profile/${username}?tab=bottles`} />}
            className="flex-1 rounded-none data-[state=active]:bg-muted/50 data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-rose-500 hover:bg-muted/30 transition h-full font-bold text-[15px]"
          >
            属性瓶子 (Bottles)
          </TabsTrigger>
        </TabsList>
        
        <div className="w-full p-4">
          {tab === "bottles" ? (
            userBottles.length > 0 ? (
              <div className="space-y-12">
                {userBottles.map((bottle) => (
                  <BottleGrid
                    key={bottle.id}
                    title={bottle.bottle_templates.title}
                    description={bottle.bottle_templates.description}
                    sections={bottle.bottle_templates.sections}
                    initialAnswers={bottle.answers}
                    initialColor={bottle.color_hex}
                    isEditable={false}
                  />
                ))}
              </div>
            ) : (
              <div className="text-center py-20 px-4 text-muted-foreground">
                <p className="text-[15px]">This user hasn't created any attribute bottles yet.</p>
                {isOwner && (
                  <Link href="/bottles" className="text-rose-500 hover:underline mt-4 inline-block">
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
