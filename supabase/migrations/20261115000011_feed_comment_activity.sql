-- Add comment activity from followed users to the Following feed.
-- Extends get_following_feed_ids with a 'comment' feed_type and two new
-- return columns (comment_id, comment_content) so the client can render
-- "X commented on Y's post" entries with inline context.

DROP FUNCTION IF EXISTS public.get_following_feed_ids(integer,timestamptz,uuid,text);

CREATE FUNCTION public.get_following_feed_ids(
  p_limit integer DEFAULT 31,
  p_before_time timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_tag text DEFAULT NULL
)
RETURNS TABLE(post_id uuid, action_at timestamptz, feed_type text, reposter_id uuid, reposter_username text, comment_id uuid, comment_content text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  WITH feed AS (
    -- Original posts by followed users
    SELECT p.id AS post_id, p.created_at AS action_at, 'original'::text AS feed_type,
           NULL::uuid AS reposter_id, NULL::text AS reposter_username,
           NULL::uuid AS comment_id, NULL::text AS comment_content
    FROM public.posts p
    WHERE EXISTS(SELECT 1 FROM public.follows f WHERE f.follower_id=auth.uid() AND f.following_id=p.author_id)
      AND (p_tag IS NULL OR p.tags @> ARRAY[p_tag])

    UNION ALL

    -- Shelf reposts by followed users (exclude self-reposts)
    SELECT r.post_id, r.created_at AS action_at, 'repost'::text AS feed_type,
           r.user_id AS reposter_id, prof.username AS reposter_username,
           NULL::uuid AS comment_id, NULL::text AS comment_content
    FROM public.reposts r
    JOIN public.posts p ON p.id = r.post_id
    JOIN public.profiles prof ON prof.id = r.user_id
    WHERE EXISTS(SELECT 1 FROM public.follows f WHERE f.follower_id=auth.uid() AND f.following_id=r.user_id)
      AND (p_tag IS NULL OR p.tags @> ARRAY[p_tag])
      AND p.author_id != r.user_id

    UNION ALL

    -- Top-level comments by followed users
    SELECT c.post_id, c.created_at AS action_at, 'comment'::text AS feed_type,
           c.author_id AS reposter_id, prof.username AS reposter_username,
           c.id AS comment_id, left(c.content, 300) AS comment_content
    FROM public.comments c
    JOIN public.profiles prof ON prof.id = c.author_id
    JOIN public.posts p ON p.id = c.post_id
    WHERE EXISTS(SELECT 1 FROM public.follows f WHERE f.follower_id=auth.uid() AND f.following_id=c.author_id)
      AND c.author_id != auth.uid()
      AND c.parent_comment_id IS NULL
      AND (p_tag IS NULL OR p.tags @> ARRAY[p_tag])
      AND NOT EXISTS(SELECT 1 FROM public.blocks b
                     WHERE (b.blocker_id = auth.uid() AND b.blocked_id = c.author_id)
                        OR (b.blocker_id = c.author_id AND b.blocked_id = auth.uid()))
  ),
  ranked AS (
    SELECT feed.post_id, feed.action_at, feed.feed_type,
           feed.reposter_id, feed.reposter_username,
           feed.comment_id, feed.comment_content,
           ROW_NUMBER() OVER (
             PARTITION BY feed.post_id, (CASE WHEN feed.feed_type = 'comment' THEN 1 ELSE 0 END)
             ORDER BY feed.action_at DESC
           ) AS rn
    FROM feed
  )
  SELECT r.post_id, r.action_at, r.feed_type, r.reposter_id, r.reposter_username,
         r.comment_id, r.comment_content
  FROM ranked r
  WHERE r.rn = 1
    AND ((p_before_time IS NULL AND p_before_id IS NULL) OR (r.action_at, r.post_id) < (p_before_time, p_before_id))
  ORDER BY r.action_at DESC, r.post_id DESC
  LIMIT greatest(1, least(p_limit, 101));
$$;

REVOKE ALL ON FUNCTION public.get_following_feed_ids(integer,timestamptz,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_following_feed_ids(integer,timestamptz,uuid,text) TO authenticated;
