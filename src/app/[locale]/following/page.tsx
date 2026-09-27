import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Link } from "@/i18n/routing";
import Image from "next/image";
import { createClient } from "@/lib/supabase/server";
import { SingleColumnFeed } from "@/components/single-column-feed";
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

  const { data: tagPrefs } = await supabase
    .from("user_tag_prefs")
    .select("tag, action")
    .eq("user_id", user.id);
  
  const mutedTags = tagPrefs?.filter(p => p.action === "mute").map(p => p.tag) || [];
  const blurredTags = tagPrefs?.filter(p => p.action === "blur").map(p => p.tag) || [];

  if (followingIds.length > 0) {
    // Fetch posts from followed users
    let query = supabase
      .from("posts")
      .select(
        `
        *,
        profiles:author_id (username, avatar_url),
        answered_asks (id, content, is_anonymous, asker_id)
      `
      )
      .in("author_id", followingIds)
      .order("created_at", { ascending: false });

    if (mutedTags.length > 0) {
      query = query.not("tags", "ov", `{${mutedTags.join(",")}}`);
    }

    const { data: rawPosts } = await query;

    if (rawPosts) {
      const allTrailIds = new Set<string>();
      rawPosts.forEach(p => {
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

      posts = (rawPosts as unknown as PostWithAuthor[]).map((post) => ({
        ...post,
        image_url: post.compressed_image_url || post.image_url,
        trail_posts: post.trail_ids?.map(id => trailPostsMap.get(id)).filter(Boolean) || []
      }));
    }

    if (posts.length > 0) {
      const { data: userLikes } = await supabase
        .from("likes")
        .select("post_id")
        .eq("user_id", user.id);
      if (userLikes) likedPostIds = userLikes.map((l) => l.post_id);
    }
  } else {
    // Empty state: Fetch recommended creators
    const { data: creators } = await supabase
      .from("profiles")
      .select("*")
      .neq("id", user.id)
      .limit(5);
    
    if (creators) recommendedCreators = creators;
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

      {followingIds.length > 0 ? (
        posts.length > 0 ? (
          <SingleColumnFeed
            initialPosts={posts}
            initialLikedPostIds={likedPostIds}
            currentUserId={user.id}
            currentUserMutedTags={blurredTags}
          />
        ) : (
          <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
            <Users className="w-10 h-10 text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold text-foreground mb-1">
              No recent posts
            </h3>
            <p className="text-sm text-muted-foreground max-w-sm mb-6">
              The creators you follow haven&apos;t posted anything yet.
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
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
          <Users className="w-10 h-10 text-rose-400 mb-4" />
          <h3 className="text-lg font-semibold text-foreground mb-1">
            You aren&apos;t following anyone yet
          </h3>
          <p className="text-sm text-muted-foreground max-w-sm mb-8">
            When you follow creators, their posts will show up here.
          </p>

          {recommendedCreators.length > 0 && (
            <div className="w-full max-w-md bg-card rounded-xl p-4 border border-border/50 text-left shadow-sm">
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
