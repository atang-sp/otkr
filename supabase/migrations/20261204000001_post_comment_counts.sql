-- ============================================================
-- Aggregate comment counts inside Postgres instead of shipping rows
-- ============================================================
-- The feed used to select every visible comment row just to count them
-- client-side (one row per comment per post). Aggregating in the database keeps
-- the exact RLS semantics (SECURITY INVOKER, so invisible comments are still
-- excluded per viewer) while returning at most one row per post.

CREATE OR REPLACE FUNCTION public.post_comment_counts(p_post_ids UUID[])
RETURNS TABLE (post_id UUID, comment_count INTEGER)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT c.post_id, COUNT(*)::INTEGER
  FROM public.comments c
  WHERE c.post_id = ANY(p_post_ids)
  GROUP BY c.post_id;
$$;

REVOKE ALL ON FUNCTION public.post_comment_counts(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_comment_counts(UUID[]) TO authenticated;
