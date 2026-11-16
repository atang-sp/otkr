-- Following feed that includes shelf reposts from followed users.
-- Unlike get_following_post_ids (originals only), this merges posts and reposts
-- into a single deduplicated timeline sorted by action time.

CREATE FUNCTION public.get_following_feed_ids(
  p_limit integer DEFAULT 31,
  p_before_time timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_tag text DEFAULT NULL
)
RETURNS TABLE(post_id uuid, action_at timestamptz, feed_type text, reposter_id uuid, reposter_username text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  WITH feed AS (
    -- Original posts by followed users
    SELECT p.id AS post_id, p.created_at AS action_at, 'original'::text AS feed_type,
           NULL::uuid AS reposter_id, NULL::text AS reposter_username
    FROM public.posts p
    WHERE EXISTS(SELECT 1 FROM public.follows f WHERE f.follower_id=auth.uid() AND f.following_id=p.author_id)
      AND (p_tag IS NULL OR p.tags @> ARRAY[p_tag])

    UNION ALL

    -- Shelf reposts by followed users (exclude self-reposts)
    SELECT r.post_id, r.created_at AS action_at, 'repost'::text AS feed_type,
           r.user_id AS reposter_id, prof.username AS reposter_username
    FROM public.reposts r
    JOIN public.posts p ON p.id = r.post_id
    JOIN public.profiles prof ON prof.id = r.user_id
    WHERE EXISTS(SELECT 1 FROM public.follows f WHERE f.follower_id=auth.uid() AND f.following_id=r.user_id)
      AND (p_tag IS NULL OR p.tags @> ARRAY[p_tag])
      AND p.author_id != r.user_id
  ),
  ranked AS (
    SELECT feed.post_id, feed.action_at, feed.feed_type, feed.reposter_id, feed.reposter_username,
           ROW_NUMBER() OVER (PARTITION BY feed.post_id ORDER BY feed.action_at DESC) AS rn
    FROM feed
  )
  SELECT r.post_id, r.action_at, r.feed_type, r.reposter_id, r.reposter_username
  FROM ranked r
  WHERE r.rn = 1
    AND ((p_before_time IS NULL AND p_before_id IS NULL) OR (r.action_at, r.post_id) < (p_before_time, p_before_id))
  ORDER BY r.action_at DESC, r.post_id DESC
  LIMIT greatest(1, least(p_limit, 101));
$$;
REVOKE ALL ON FUNCTION public.get_following_feed_ids(integer,timestamptz,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_following_feed_ids(integer,timestamptz,uuid,text) TO authenticated;
