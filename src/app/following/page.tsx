import { redirect } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { createClient } from "@/lib/supabase/server";
import { MasonryFeed } from "@/components/masonry-feed";
import type { PostWithAuthor, Profile } from "@/lib/supabase/types";
import { Users } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function FollowingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirect=/following");
  }

  // Get list of followed users
  const { data: follows } = await supabase
    .from("follows")
    .select("following_id")
    .eq("follower_id", user.id);

  const followingIds = follows?.map((f) => f.following_id) || [];

  let posts: PostWithAuthor[] = [];
  let likedPostIds: string[] = [];
  let recommendedCreators: Profile[] = [];

  if (followingIds.length > 0) {
    // Fetch posts from followed users
    const { data: rawPosts } = await supabase
      .from("posts")
      .select(
        `
        id, author_id, image_url, caption, tags, width, height, is_nsfw, likes_count, created_at,
        profiles:author_id (username, avatar_url)
      `
      )
      .in("author_id", followingIds)
      .order("created_at", { ascending: false });

    if (rawPosts) posts = rawPosts as unknown as PostWithAuthor[];

    // Fetch likes for MasonryFeed
    if (posts.length > 0) {
      const { data: userLikes } = await supabase
        .from("likes")
        .select("post_id")
        .eq("user_id", user.id);
      if (userLikes) likedPostIds = userLikes.map((l) => l.post_id);
    }
  } else {
    // Empty state: Fetch recommended creators (e.g. premium users or most recent signups with avatars)
    const { data: creators } = await supabase
      .from("profiles")
      .select("*")
      .neq("id", user.id)
      .limit(5);
    
    if (creators) recommendedCreators = creators;
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-foreground tracking-tight">
          Following
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          Posts from creators you follow
        </p>
      </div>

      {followingIds.length > 0 ? (
        posts.length > 0 ? (
          <MasonryFeed
            initialPosts={posts}
            initialLikedPostIds={likedPostIds}
            currentUserId={user.id}
          />
        ) : (
          <div className="flex flex-col items-center justify-center py-20 px-4 text-center rounded-2xl border border-dashed border-border/70 bg-card/20">
            <Users className="w-10 h-10 text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold text-foreground mb-1">
              No recent posts
            </h3>
            <p className="text-sm text-muted-foreground max-w-sm mb-6">
              The creators you follow haven't posted anything yet.
            </p>
            <Link
              href="/"
              className="text-sm font-medium text-rose-400 hover:text-rose-300 underline underline-offset-4"
            >
              Explore more creators
            </Link>
          </div>
        )
      ) : (
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center rounded-2xl border border-dashed border-border/70 bg-card/20">
          <Users className="w-10 h-10 text-rose-400 mb-4" />
          <h3 className="text-lg font-semibold text-foreground mb-1">
            You aren't following anyone yet
          </h3>
          <p className="text-sm text-muted-foreground max-w-sm mb-8">
            When you follow creators, their posts will show up here.
          </p>

          {recommendedCreators.length > 0 && (
            <div className="w-full max-w-md bg-background rounded-xl p-4 border border-border text-left shadow-sm">
              <h4 className="text-sm font-semibold mb-4 text-foreground">
                Suggested Creators
              </h4>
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
                      View
                    </Link>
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
