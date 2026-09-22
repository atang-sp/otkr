import { MasonryFeed } from "@/components/masonry-feed";
import { createClient } from "@/lib/supabase/server";
import type { PostWithAuthor } from "@/lib/supabase/types";
import Link from "next/link";
import { Plus } from "lucide-react";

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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      {/* Page header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground tracking-tight">
            Explore
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            A private community for OTK & spanking art · Invite only
          </p>
        </div>

        {user && (
          <Link
            href="/upload"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-rose-500 hover:bg-rose-600 text-white transition-colors shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            New Post
          </Link>
        )}
      </div>

      {/* Masonry photo feed */}
      <MasonryFeed
        initialPosts={posts}
        initialLikedPostIds={likedPostIds}
        currentUserId={user?.id ?? null}
      />
    </div>
  );
}
