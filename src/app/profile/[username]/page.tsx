import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MasonryFeed } from "@/components/masonry-feed";
import { ProfileHeader } from "./profile-header";
import type { PostWithAuthor, Profile } from "@/lib/supabase/types";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

  const decodedUsername = decodeURIComponent(username);

  // Fetch the target profile
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("username", decodedUsername)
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
  let fetchPosts = true;

  if (tab === "likes") {
    const { data: userLikes } = await supabase
      .from("likes")
      .select("post_id")
      .eq("user_id", profile.id);

    if (!userLikes || userLikes.length === 0) {
      fetchPosts = false;
    } else {
      const postIds = userLikes.map((l) => l.post_id);
      const { data: rawPosts } = await supabase
        .from("posts")
        .select(
          `
          id, author_id, image_url, caption, tags, width, height, is_nsfw, likes_count, created_at,
          profiles:author_id (username, avatar_url)
        `
        )
        .in("id", postIds)
        .order("created_at", { ascending: false });
      if (rawPosts) posts = rawPosts as unknown as PostWithAuthor[];
    }
  } else {
    // default to posts
    const { data: rawPosts } = await supabase
      .from("posts")
      .select(
        `
        id, author_id, image_url, caption, tags, width, height, is_nsfw, likes_count, created_at,
        profiles:author_id (username, avatar_url)
      `
      )
      .eq("author_id", profile.id)
      .order("created_at", { ascending: false });
    if (rawPosts) posts = rawPosts as unknown as PostWithAuthor[];
  }

  // Fetch current user liked post IDs for MasonryFeed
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
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <ProfileHeader
        profile={profile}
        isOwner={isOwner}
        initialIsFollowing={isFollowing}
        currentUserId={currentUser?.id}
      />

      <div className="mt-10">
        <Tabs defaultValue={tab} className="w-full">
          <TabsList className="mb-6">
            <TabsTrigger value="posts" render={<Link href={`/profile/${username}?tab=posts`} />}>
              Posts
            </TabsTrigger>
            <TabsTrigger value="likes" render={<Link href={`/profile/${username}?tab=likes`} />}>
              Likes
            </TabsTrigger>
          </TabsList>
          
          <div className="mt-4">
            {posts.length > 0 ? (
              <MasonryFeed
                initialPosts={posts}
                initialLikedPostIds={currentUserLikedPostIds}
                currentUserId={currentUser?.id ?? null}
              />
            ) : (
              <div className="text-center py-20 text-muted-foreground bg-muted/20 rounded-xl border border-border/40">
                {tab === "likes"
                  ? "This user hasn't liked any posts yet."
                  : "This user hasn't published any posts yet."}
              </div>
            )}
          </div>
        </Tabs>
      </div>
    </div>
  );
}
