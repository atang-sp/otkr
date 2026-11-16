CREATE OR REPLACE FUNCTION public.get_for_you_feed_ids(
  p_limit integer DEFAULT 31,
  p_before_time timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_tag text DEFAULT NULL
) RETURNS TABLE(post_id uuid, score float, created_at timestamptz) LANGUAGE plpgsql STABLE SECURITY INVOKER AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  RETURN QUERY
  WITH
    -- Posts from 2nd-degree connections (friends of friends)
    second_degree AS (
      SELECT DISTINCT f2.following_id AS author_id
      FROM public.follows f1
      JOIN public.follows f2 ON f1.following_id = f2.follower_id
      WHERE f1.follower_id = v_uid
        AND f2.following_id <> v_uid
        AND NOT EXISTS (SELECT 1 FROM public.follows WHERE follower_id = v_uid AND following_id = f2.following_id)
    ),
    -- Interaction scores: authors the viewer has liked/reposted/commented on
    interaction_authors AS (
      SELECT p.author_id, count(*)::float AS weight
      FROM (
        SELECT post_id FROM public.likes WHERE user_id = v_uid
        UNION ALL
        SELECT post_id FROM public.reposts WHERE user_id = v_uid
        UNION ALL
        SELECT post_id FROM public.comments WHERE author_id = v_uid
      ) AS interactions
      JOIN public.posts p ON p.id = interactions.post_id
      WHERE p.author_id <> v_uid
      GROUP BY p.author_id
    ),
    -- Candidate posts (recent, not from self, not already followed)
    candidates AS (
      SELECT
        p.id AS post_id,
        p.created_at,
        p.author_id,
        p.likes_count,
        p.reposts_count,
        CASE WHEN sd.author_id IS NOT NULL THEN 2.0 ELSE 0 END AS second_degree_score,
        coalesce(ia.weight, 0) * 0.5 AS interaction_score,
        ln(greatest(p.likes_count + p.reposts_count, 1) + 1) AS popularity_score
      FROM public.posts p
      LEFT JOIN second_degree sd ON sd.author_id = p.author_id
      LEFT JOIN interaction_authors ia ON ia.author_id = p.author_id
      LEFT JOIN public.blocks b1 ON b1.blocker_id = v_uid AND b1.blocked_id = p.author_id
      LEFT JOIN public.blocks b2 ON b2.blocker_id = p.author_id AND b2.blocked_id = v_uid
      WHERE p.author_id <> v_uid
        AND p.visibility = 'public'
        AND b1.blocker_id IS NULL AND b2.blocker_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.follows WHERE follower_id = v_uid AND following_id = p.author_id)
        AND p.created_at > now() - interval '7 days'
        AND (p_tag IS NULL OR p.tags @> ARRAY[lower(p_tag)])
        AND (p_before_time IS NULL OR p.created_at < p_before_time OR (p.created_at = p_before_time AND p.id < p_before_id))
    )
  SELECT
    c.post_id,
    (c.second_degree_score + c.interaction_score + c.popularity_score)::float AS score,
    c.created_at
  FROM candidates c
  ORDER BY score DESC, c.created_at DESC, c.post_id DESC
  LIMIT p_limit;
END;
$$;
