CREATE OR REPLACE FUNCTION public.get_for_you_feed_ids(
  p_limit integer DEFAULT 31,
  p_before_time timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_tag text DEFAULT NULL
) RETURNS TABLE(post_id uuid, score float, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY INVOKER AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  RETURN QUERY
  WITH second_degree AS (
    SELECT DISTINCT f2.following_id AS author_id
    FROM public.follows f1
    JOIN public.follows f2 ON f1.following_id = f2.follower_id
    WHERE f1.follower_id = v_uid
      AND f2.following_id <> v_uid
  ),
  interaction_authors AS (
    SELECT p.author_id, count(*)::float AS weight
    FROM (
      SELECT l.post_id FROM public.likes l WHERE l.user_id = v_uid
      UNION ALL
      SELECT r.post_id FROM public.reposts r WHERE r.user_id = v_uid
      UNION ALL
      SELECT c.post_id FROM public.comments c WHERE c.author_id = v_uid
    ) AS interactions
    JOIN public.posts p ON p.id = interactions.post_id
    WHERE p.author_id <> v_uid
    GROUP BY p.author_id
  ),
  ranked AS (
    SELECT p.id AS post_id, p.created_at,
      (CASE WHEN sd.author_id IS NOT NULL THEN 2.0 ELSE 0 END
        + coalesce(ia.weight, 0) * 0.5
        + ln(greatest(p.likes_count + p.reposts_count, 1) + 1))::float AS score
    FROM public.posts p
    LEFT JOIN second_degree sd ON sd.author_id = p.author_id
    LEFT JOIN interaction_authors ia ON ia.author_id = p.author_id
    LEFT JOIN public.blocks b1 ON b1.blocker_id = v_uid AND b1.blocked_id = p.author_id
    LEFT JOIN public.blocks b2 ON b2.blocker_id = p.author_id AND b2.blocked_id = v_uid
    WHERE p.author_id <> v_uid
      AND p.visibility = 'public'
      AND b1.blocker_id IS NULL AND b2.blocker_id IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.follows f WHERE f.follower_id = v_uid AND f.following_id = p.author_id
      )
      AND p.created_at > now() - interval '7 days'
      AND (p_tag IS NULL OR p.tags @> ARRAY[lower(p_tag)])
  )
  SELECT r.post_id, r.score, r.created_at
  FROM ranked r
  -- Recover the rank from the existing client cursor while the post is eligible.
  LEFT JOIN ranked anchor ON anchor.post_id = p_before_id AND anchor.created_at = p_before_time
  WHERE p_before_time IS NULL OR CASE
    -- Fall back to the original time/ID cursor if the anchor disappeared.
    WHEN anchor.post_id IS NULL THEN (r.created_at, r.post_id) < (p_before_time, p_before_id)
    ELSE (r.score, r.created_at, r.post_id) < (anchor.score, anchor.created_at, anchor.post_id)
  END
  ORDER BY r.score DESC, r.created_at DESC, r.post_id DESC
  LIMIT p_limit;
END;
$$;
