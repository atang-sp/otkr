-- Match JavaScript string.length for supplementary Unicode characters.
CREATE FUNCTION public.utf16_length(p_value text) RETURNS bigint
LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
  SELECT coalesce(sum(CASE WHEN ascii(character)>65535 THEN 2 ELSE 1 END),0)
    FROM regexp_split_to_table(p_value,'') character;
$$;
-- Additive parity support. Never rewrite historical posts, asks or messages.
CREATE TABLE public.user_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  show_sensitive boolean NOT NULL DEFAULT false,
  default_post_visibility public.post_visibility NOT NULL DEFAULT 'public',
  locale text NOT NULL DEFAULT 'zh' CHECK (locale IN ('en','zh','ja','de','ru','es','fr'))
);
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own settings" ON public.user_settings
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_settings TO authenticated;

-- Serialized, atomic replacement: an invalid insert rolls back the delete.
CREATE FUNCTION public.replace_tag_preferences(p_preferences jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_preferences) IS DISTINCT FROM 'array' OR jsonb_array_length(p_preferences) > 400 THEN
    RAISE EXCEPTION 'Invalid preferences' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.user_settings(user_id) VALUES (v_uid) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM public.user_settings WHERE user_id = v_uid FOR UPDATE;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_preferences) AS e
    WHERE public.utf16_length(e->>'tag') NOT BETWEEN 1 AND 30 OR e->>'tag' IS NULL
      OR e->>'tag' !~ '^[^[:space:],，#]+$' OR e->>'action' IS NULL OR e->>'action' NOT IN ('mute','blur')) THEN
    RAISE EXCEPTION 'Invalid tag preference' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.user_tag_prefs WHERE user_id = v_uid;
  INSERT INTO public.user_tag_prefs(user_id, tag, action)
    SELECT v_uid, lower(e->>'tag'), (e->>'action')::public.tag_action
    FROM jsonb_array_elements(p_preferences) AS e;
END;
$$;
REVOKE ALL ON FUNCTION public.replace_tag_preferences(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_tag_preferences(jsonb) TO authenticated;

-- Definer is needed to update anonymous questions without exposing asker_id.
-- The caller's identity is derived solely from auth.uid(), never JSON payload.
CREATE FUNCTION public.publish_post(p_post jsonb, p_ask_ids uuid[] DEFAULT '{}')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_title text := nullif(btrim(p_post->>'title'), '');
  v_caption text := nullif(btrim(p_post->>'caption'), '');
  v_visibility public.post_visibility := coalesce(nullif(p_post->>'visibility',''), 'public')::public.post_visibility;
  v_id uuid;
  v_count integer;
  v_tags text[];
  v_parent public.posts%ROWTYPE;
  v_parent_id uuid := nullif(p_post->>'parent_post_id','')::uuid;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF v_uid IS NULL OR NOT FOUND OR v_profile.is_banned THEN
    RAISE EXCEPTION 'Authentication required or account unavailable' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_post) IS DISTINCT FROM 'object'
    OR (v_caption IS NULL AND nullif(p_post->>'image_url','') IS NULL AND v_parent_id IS NULL)
    OR public.utf16_length(v_title) > 200
    OR public.utf16_length(v_caption) > (CASE WHEN v_profile.is_premium THEN 50000 ELSE 10000 END) THEN
    RAISE EXCEPTION 'Invalid post content' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_post->'tags') IS DISTINCT FROM 'array' OR jsonb_array_length(p_post->'tags') > 10 THEN
    RAISE EXCEPTION 'Invalid post tags' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(array_agg(tag ORDER BY first_index), '{}') INTO v_tags FROM (
    SELECT lower(btrim(value)) AS tag, min(ordinality) AS first_index
    FROM jsonb_array_elements_text(p_post->'tags') WITH ORDINALITY
    GROUP BY lower(btrim(value))
  ) normalized;
  IF EXISTS (SELECT 1 FROM unnest(v_tags) tag WHERE public.utf16_length(tag) NOT BETWEEN 1 AND 30 OR tag ~ '[[:space:],，#]') THEN
    RAISE EXCEPTION 'Invalid post tag' USING ERRCODE = '22023';
  END IF;
  p_ask_ids := coalesce(p_ask_ids, '{}');
  IF cardinality(p_ask_ids) > 50 OR array_position(p_ask_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Invalid selected questions' USING ERRCODE = '22023';
  END IF;
  SELECT count(DISTINCT id) INTO v_count FROM unnest(p_ask_ids) id;
  IF v_count <> cardinality(p_ask_ids) THEN RAISE EXCEPTION 'Duplicate questions'; END IF;
  PERFORM 1 FROM public.asks WHERE id = ANY(p_ask_ids) ORDER BY id FOR UPDATE;
  SELECT count(*) INTO v_count FROM public.asks WHERE id = ANY(p_ask_ids) AND recipient_id = v_uid AND status = 'PENDING';
  IF v_count <> cardinality(p_ask_ids) THEN
    RAISE EXCEPTION 'Questions unavailable or already answered' USING ERRCODE = '42501';
  END IF;
  IF v_parent_id IS NOT NULL THEN
    IF cardinality(p_ask_ids)>0 OR NOT public.post_is_visible(v_parent_id) THEN
      RAISE EXCEPTION 'Source unavailable' USING ERRCODE='42501';
    END IF;
    SELECT * INTO v_parent FROM public.posts WHERE id=v_parent_id FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE='42501'; END IF;
  END IF;
  INSERT INTO public.posts(author_id, title, caption, tags, visibility, is_nsfw, image_url, compressed_image_url, width, height, parent_post_id, root_post_id, trail_ids)
    VALUES (v_uid, v_title, v_caption, v_tags, v_visibility,
      coalesce((p_post->>'is_nsfw')::boolean, false) OR coalesce(v_parent.is_nsfw,false),
      CASE WHEN v_parent_id IS NULL THEN nullif(p_post->>'image_url','') ELSE v_parent.image_url END,
      CASE WHEN v_parent_id IS NULL THEN nullif(p_post->>'compressed_image_url','') ELSE v_parent.compressed_image_url END,
      CASE WHEN v_parent_id IS NULL THEN (p_post->>'width')::integer ELSE v_parent.width END,
      CASE WHEN v_parent_id IS NULL THEN (p_post->>'height')::integer ELSE v_parent.height END,
      v_parent_id,CASE WHEN v_parent_id IS NOT NULL THEN coalesce(v_parent.root_post_id,v_parent.id) END,
      CASE WHEN v_parent_id IS NOT NULL THEN coalesce(v_parent.trail_ids,'{}') || v_parent.id ELSE '{}' END) RETURNING id INTO v_id;
  UPDATE public.asks SET post_id = v_id, status = 'ANSWERED' WHERE id = ANY(p_ask_ids) AND recipient_id = v_uid;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.publish_post(jsonb, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_post(jsonb, uuid[]) TO authenticated;
