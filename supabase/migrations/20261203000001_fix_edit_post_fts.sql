-- Fix edit_post RPC: remove nonexistent `fts` column update (posts.search_vector is a generated column),
-- run as SECURITY DEFINER with search_path locked down so post_edit_history inserts and posts updates
-- work cleanly under RLS while enforcing ownership, ban status, 30-minute window, and content validation.

CREATE OR REPLACE FUNCTION public.edit_post(
  p_post_id uuid,
  p_caption text DEFAULT NULL,
  p_tags text[] DEFAULT '{}'
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_post public.posts%ROWTYPE;
  v_caption text := nullif(btrim(p_caption), '');
  v_tags text[];
BEGIN
  IF v_uid IS NULL OR NOT public.users_can_interact(v_uid) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_post FROM public.posts WHERE id = p_post_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_post.author_id <> v_uid THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  IF v_post.created_at < now() - interval '30 minutes' THEN
    RAISE EXCEPTION 'Edit window expired (30 min)' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(array_agg(tag ORDER BY first_index), '{}') INTO v_tags FROM (
    SELECT lower(btrim(value)) AS tag, min(ordinality) AS first_index
    FROM unnest(coalesce(p_tags, '{}')) WITH ORDINALITY AS t(value, ordinality)
    WHERE btrim(value) <> ''
    GROUP BY lower(btrim(value))
  ) normalized;

  IF cardinality(v_tags) > 10
     OR EXISTS (SELECT 1 FROM unnest(v_tags) tag WHERE public.utf16_length(tag) NOT BETWEEN 1 AND 30 OR tag ~ '[[:space:],，#]') THEN
    RAISE EXCEPTION 'Invalid post tags' USING ERRCODE = '22023';
  END IF;

  IF public.utf16_length(v_caption) > (CASE WHEN v_profile.is_premium THEN 50000 ELSE 10000 END) THEN
    RAISE EXCEPTION 'Invalid post content' USING ERRCODE = '22023';
  END IF;

  IF v_caption IS NULL
     AND nullif(btrim(v_post.image_url), '') IS NULL
     AND jsonb_array_length(coalesce(v_post.media, '[]'::jsonb)) = 0
     AND v_post.parent_post_id IS NULL
     AND v_post.user_bottle_id IS NULL THEN
    RAISE EXCEPTION 'Invalid post content' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.post_edit_history (post_id, caption, tags, edited_at)
  VALUES (p_post_id, v_post.caption, coalesce(v_post.tags, '{}'), coalesce(v_post.edited_at, v_post.created_at));

  UPDATE public.posts
  SET caption = v_caption,
      tags = v_tags,
      edited_at = now()
  WHERE id = p_post_id;
END;
$$;

REVOKE ALL ON FUNCTION public.edit_post(uuid, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_post(uuid, text, text[]) TO authenticated;

-- Restrict edit history visibility to viewers permitted to read the underlying post.
DROP POLICY IF EXISTS "post_edit_history_select" ON public.post_edit_history;
CREATE POLICY "post_edit_history_select" ON public.post_edit_history
  FOR SELECT TO authenticated
  USING (public.post_is_visible(post_id));
