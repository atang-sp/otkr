import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SingleColumnFeed } from "@/components/single-column-feed";
import { ProfileHeader } from "./profile-header";
import type { PostWithAuthor } from "@/lib/supabase/types";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Link from "next/link";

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

  // Check follow status if logged in
  let isFollowing = false;
  if (currentUser && currentUser.id !== profile.id) {
    const { data: followRecord } = await supabase
      .from("follows")
      .select("created_at")
      .eq("follower_id", currentUser.id)
      .eq("following_id", profile.id)
      .maybeSingle();
    isFollowing = !!followRecord;
  }

  const isOwner = currentUser?.id === profile.id;

  // Fetch posts based on tab
  let posts: PostWithAuthor[] = [];

  if (tab === "likes") {
    const { data: userLikes } = await supabase
      .from("likes")
      .select("post_id")
      .eq("user_id", profile.id);

    if (userLikes && userLikes.length > 0) {
      const postIds = userLikes.map((l) => l.post_id);
      const { data: rawPosts } = await supabase
        .from("posts")
        .select(
          `
          *,
          profiles:author_id (username, avatar_url)
        `
        )
        .in("id", postIds)
        .order("created_at", { ascending: false });
      if (rawPosts) {
        posts = (rawPosts as unknown as PostWithAuthor[]).map((post) => ({
          ...post,
          image_url: post.compressed_image_url || post.image_url,
        }));
      }
    }
  } else {
    // default to posts
    const { data: rawPosts } = await supabase
      .from("posts")
      .select(
        `
        *,
        profiles:author_id (username, avatar_url)
      `
      )
      .eq("author_id", profile.id)
      .order("created_at", { ascending: false });
    if (rawPosts) {
      posts = (rawPosts as unknown as PostWithAuthor[]).map((post) => ({
        ...post,
        image_url: post.compressed_image_url || post.image_url,
      }));
    }
  }

  // Fetch current user liked post IDs for Feed
  let currentUserLikedPostIds: string[] = [];
  if (currentUser && posts.length > 0) {
    const { data: userLikes } = await supabase
      .from("likes")
      .select("post_id")
      .eq("user_id", currentUser.id);

    if (userLikes) {
      currentUserLikedPostIds = userLikes.map((l) => l.post_id);
    }
  }

  return (
    <div className="w-full relative">
      {/* Sticky header for Twitter feel */}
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
            Posts
          </TabsTrigger>
          <TabsTrigger 
            value="likes" 
            render={<Link href={`/profile/${username}?tab=likes`} />}
            className="flex-1 rounded-none data-[state=active]:bg-muted/50 data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-rose-500 hover:bg-muted/30 transition h-full font-bold text-[15px]"
          >
            Likes
          </TabsTrigger>
        </TabsList>
        
        <div className="w-full">
          {posts.length > 0 ? (
            <SingleColumnFeed
              initialPosts={posts}
              initialLikedPostIds={currentUserLikedPostIds}
              currentUserId={currentUser?.id ?? null}
            />
          ) : (
            <div className="text-center py-20 px-4 text-muted-foreground">
              <p className="text-[15px]">
                {tab === "likes"
                  ? "This user hasn't liked any posts yet."
                  : "This user hasn't published any posts yet."}
              </p>
            </div>
          )}
        </div>
      </Tabs>
    </div>
  );
}
