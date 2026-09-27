import { getTranslations } from "next-intl/server";
import { SingleColumnFeed } from "@/components/single-column-feed";
import { createClient } from "@/lib/supabase/server";
import type { PostWithAuthor } from "@/lib/supabase/types";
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

  const { data: tagPrefs } = await supabase
    .from("user_tag_prefs")
    .select("tag, action")
    .eq("user_id", user.id);
  
  const mutedTags = tagPrefs?.filter(p => p.action === "mute").map(p => p.tag) || [];
  const blurredTags = tagPrefs?.filter(p => p.action === "blur").map(p => p.tag) || [];

  // 从 posts 表获取真实数据，关联 profiles 查询作者信息
  let query = supabase
    .from("posts")
    .select(`
      *,
      profiles:author_id (
        username,
        avatar_url
      ),
      answered_asks (
        id,
        content,
        is_anonymous,
        asker_id
      )
    `)
    .order("created_at", { ascending: false });
    
  if (mutedTags.length > 0) {
    query = query.not("tags", "ov", `{${mutedTags.join(",")}}`);
  }
    
  const { data: rawPosts, error: postsError } = await query;

  if (postsError) {
    console.error("[HomePage] Error fetching posts:", postsError.message);
  }

  // Collect all trail_ids for batch fetching
  const allTrailIds = new Set<string>();
  rawPosts?.forEach(p => {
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
      
    if (trails) {
       trails.forEach(t => trailPostsMap.set(t.id, t));
    }
  }

  const posts = ((rawPosts as unknown as PostWithAuthor[]) || []).map((post) => ({
    ...post,
    image_url: post.compressed_image_url || post.image_url,
    trail_posts: post.trail_ids?.map(id => trailPostsMap.get(id)).filter(Boolean) || []
  }));

  // 获取当前登录用户已点赞和已收录的帖子 ID 列表
  let likedPostIds: string[] = [];
  let repostedPostIds: string[] = [];
  if (posts.length > 0) {
    const { data: userLikes } = await supabase
      .from("likes")
      .select("post_id")
      .eq("user_id", user.id);

    if (userLikes) {
      likedPostIds = userLikes.map((l) => l.post_id);
    }

    const { data: userReposts } = await supabase
      .from("reposts")
      .select("post_id")
      .eq("user_id", user.id);
      
    if (userReposts) {
      repostedPostIds = userReposts.map((r) => r.post_id);
    }
  }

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
      <SingleColumnFeed
        initialPosts={posts}
        initialLikedPostIds={likedPostIds}
        initialRepostedPostIds={repostedPostIds}
        currentUserId={user.id}
        initialActiveTag={initialActiveTag}
        currentUserMutedTags={blurredTags}
      />
    </div>
  );
}
