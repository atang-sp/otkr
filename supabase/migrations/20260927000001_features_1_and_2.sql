-- Feature 1: Tag Muting
ALTER TABLE public.profiles ADD COLUMN muted_tags TEXT[] DEFAULT '{}';

-- Feature 2: Per-post Privacy
CREATE TYPE post_visibility AS ENUM ('public', 'followers_only', 'mutuals_only', 'private');
ALTER TABLE public.posts ADD COLUMN visibility post_visibility NOT NULL DEFAULT 'public';

-- Drop existing select policy on posts
DROP POLICY IF EXISTS "Posts are viewable by authenticated users" ON public.posts;

-- Recreate policy for posts incorporating visibility, blocks, and author
CREATE POLICY "Posts visibility policy"
ON public.posts
FOR SELECT
TO authenticated
USING (
  -- Users can always see their own posts
  author_id = auth.uid()
  OR
  (
    -- Check if not blocked in either direction
    NOT EXISTS (
      SELECT 1 FROM public.blocks 
      WHERE (blocker_id = author_id AND blocked_id = auth.uid())
         OR (blocker_id = auth.uid() AND blocked_id = author_id)
    )
    AND
    (
      visibility = 'public'
      OR
      (visibility = 'followers_only' AND EXISTS (
        SELECT 1 FROM public.follows 
        WHERE follower_id = auth.uid() AND following_id = author_id
      ))
      OR
      (visibility = 'mutuals_only' AND EXISTS (
        SELECT 1 FROM public.follows 
        WHERE follower_id = auth.uid() AND following_id = author_id
      ) AND EXISTS (
        SELECT 1 FROM public.follows 
        WHERE follower_id = author_id AND following_id = auth.uid()
      ))
    )
  )
);
