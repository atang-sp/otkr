import { SingleColumnFeed } from "@/components/single-column-feed";
import { createClient } from "@/lib/supabase/server";
import type { PostWithAuthor } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 从 posts 表获取真实数据，关联 profiles 查询作者信息
  const { data: rawPosts, error: postsError } = await supabase
    .from("posts")
    .select(`
      id,
      author_id,
      image_url,
      caption,
      tags,
      width,
      height,
      is_nsfw,
      likes_count,
      created_at,
      profiles:author_id (
        username,
        avatar_url
      )
    `)
    .order("created_at", { ascending: false });

  if (postsError) {
    console.error("[HomePage] Error fetching posts:", postsError.message);
  }

  const posts = (rawPosts as unknown as PostWithAuthor[]) || [];

  // 获取当前登录用户已点赞的帖子 ID 列表
  let likedPostIds: string[] = [];
  if (user && posts.length > 0) {
    const { data: userLikes } = await supabase
      .from("likes")
      .select("post_id")
      .eq("user_id", user.id);

    if (userLikes) {
      likedPostIds = userLikes.map((l) => l.post_id);
    }
  }

  return (
    <div className="w-full">
      {/* Sticky Mobile/Desktop Header */}
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border/50 flex flex-col pt-3 px-4 pb-0">
        <h1 className="text-xl font-bold text-foreground tracking-tight pb-3">
          Explore
        </h1>
        {/* Fake tab navigation for Twitter feel */}
        <div className="flex w-full mt-1 relative h-[53px]">
           <div className="flex-1 flex justify-center hover:bg-muted/50 transition cursor-pointer relative h-full">
             <div className="py-4 text-[15px] font-bold text-foreground">For you</div>
             <div className="absolute bottom-0 h-1 w-14 bg-rose-500 rounded-full"></div>
           </div>
           <div className="flex-1 flex justify-center hover:bg-muted/50 transition cursor-pointer h-full">
             <div className="py-4 text-[15px] font-medium text-muted-foreground">Following</div>
           </div>
        </div>
      </div>

      {/* Feed */}
      <SingleColumnFeed
        initialPosts={posts}
        initialLikedPostIds={likedPostIds}
        currentUserId={user?.id ?? null}
      />
    </div>
  );
}
