-- Support multi-image gallery/carousel posts (1..9 images) while keeping
-- image_url, compressed_image_url, width, and height synced with media[0]
-- for backwards compatibility across feeds, notifications, and legacy readers.

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS media JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Backfill single-image rows that do not yet have media entries.
UPDATE public.posts
SET media = jsonb_build_array(
  jsonb_strip_nulls(
    jsonb_build_object(
      'image_url', image_url,
      'compressed_image_url', compressed_image_url,
      'width', width,
      'height', height
    )
  )
)
WHERE media = '[]'::jsonb
  AND (image_url IS NOT NULL OR compressed_image_url IS NOT NULL);

ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_media_check;
ALTER TABLE public.posts ADD CONSTRAINT posts_media_check
  CHECK (jsonb_typeof(media) = 'array' AND jsonb_array_length(media) <= 9);

ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS post_content_check;
ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_content_check;
ALTER TABLE public.posts ADD CONSTRAINT posts_content_check
  CHECK (
    image_url IS NOT NULL
    OR jsonb_array_length(media) > 0
    OR (caption IS NOT NULL AND trim(caption) <> '')
    OR user_bottle_id IS NOT NULL
  );

CREATE INDEX IF NOT EXISTS idx_posts_media_gin
  ON public.posts USING gin (media jsonb_path_ops);

-- Normalize & validate a posts.media JSONB array and verify owner folder on
-- private media references when publishing original posts.
CREATE OR REPLACE FUNCTION public.normalize_post_media(
  p_media jsonb,
  p_author_id uuid DEFAULT NULL,
  p_legacy_image_url text DEFAULT NULL,
  p_legacy_compressed_url text DEFAULT NULL,
  p_legacy_width text DEFAULT NULL,
  p_legacy_height text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
  v_result jsonb := '[]'::jsonb;
  v_elem jsonb;
  v_img text;
  v_comp text;
  v_w_text text;
  v_h_text text;
  v_w integer;
  v_h integer;
BEGIN
  IF p_media IS NULL OR p_media = '[]'::jsonb THEN
    IF nullif(btrim(p_legacy_image_url), '') IS NOT NULL
       OR nullif(btrim(p_legacy_compressed_url), '') IS NOT NULL THEN
      v_w_text := nullif(btrim(p_legacy_width), '');
      v_h_text := nullif(btrim(p_legacy_height), '');
      IF (v_w_text IS NOT NULL AND v_w_text !~ '^[1-9][0-9]{0,5}$')
         OR (v_h_text IS NOT NULL AND v_h_text !~ '^[1-9][0-9]{0,5}$') THEN
        RAISE EXCEPTION 'Invalid post media dimensions' USING ERRCODE = '22023';
      END IF;
      p_media := jsonb_build_array(
        jsonb_strip_nulls(
          jsonb_build_object(
            'image_url', nullif(btrim(p_legacy_image_url), ''),
            'compressed_image_url', nullif(btrim(p_legacy_compressed_url), ''),
            'width', CASE WHEN v_w_text IS NOT NULL THEN v_w_text::integer ELSE NULL END,
            'height', CASE WHEN v_h_text IS NOT NULL THEN v_h_text::integer ELSE NULL END
          )
        )
      );
    ELSE
      RETURN '[]'::jsonb;
    END IF;
  END IF;

  IF jsonb_typeof(p_media) IS DISTINCT FROM 'array' OR jsonb_array_length(p_media) > 9 THEN
    RAISE EXCEPTION 'Invalid post media' USING ERRCODE = '22023';
  END IF;

  FOR v_elem IN SELECT value FROM jsonb_array_elements(p_media) LOOP
    IF jsonb_typeof(v_elem) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Invalid post media' USING ERRCODE = '22023';
    END IF;
    v_img := nullif(btrim(v_elem->>'image_url'), '');
    v_comp := nullif(btrim(v_elem->>'compressed_image_url'), '');
    IF v_img IS NULL AND v_comp IS NULL THEN
      RAISE EXCEPTION 'Invalid post media' USING ERRCODE = '22023';
    END IF;
    IF v_img IS NULL THEN
      v_img := v_comp;
    END IF;

    IF p_author_id IS NOT NULL THEN
      IF v_img LIKE 'otkr-media://post-media/%'
         AND split_part(substr(v_img, length('otkr-media://post-media/') + 1), '/', 1) IS DISTINCT FROM p_author_id::text THEN
        RAISE EXCEPTION 'Invalid post media ownership' USING ERRCODE = '42501';
      END IF;
      IF v_comp IS NOT NULL
         AND v_comp LIKE 'otkr-media://post-media/%'
         AND split_part(substr(v_comp, length('otkr-media://post-media/') + 1), '/', 1) IS DISTINCT FROM p_author_id::text THEN
        RAISE EXCEPTION 'Invalid post media ownership' USING ERRCODE = '42501';
      END IF;
    END IF;

    v_w_text := nullif(btrim(v_elem->>'width'), '');
    v_h_text := nullif(btrim(v_elem->>'height'), '');
    IF (v_w_text IS NOT NULL AND v_w_text !~ '^[1-9][0-9]{0,5}$')
       OR (v_h_text IS NOT NULL AND v_h_text !~ '^[1-9][0-9]{0,5}$') THEN
      RAISE EXCEPTION 'Invalid post media dimensions' USING ERRCODE = '22023';
    END IF;
    v_w := CASE WHEN v_w_text IS NOT NULL THEN v_w_text::integer ELSE NULL END;
    v_h := CASE WHEN v_h_text IS NOT NULL THEN v_h_text::integer ELSE NULL END;

    v_result := v_result || jsonb_build_array(
      jsonb_strip_nulls(
        jsonb_build_object(
          'image_url', v_img,
          'compressed_image_url', v_comp,
          'width', v_w,
          'height', v_h
        )
      )
    );
  END LOOP;

  RETURN v_result;
END $$;

CREATE OR REPLACE FUNCTION public.validate_post_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_parent public.posts%ROWTYPE;
  v_premium boolean;
  v_media jsonb;
  v_first jsonb;
BEGIN
  IF NEW.author_id IS DISTINCT FROM auth.uid() OR NOT public.users_can_interact(NEW.author_id) THEN
    RAISE EXCEPTION 'Unauthorized post' USING ERRCODE = '42501';
  END IF;
  SELECT is_premium INTO v_premium FROM public.profiles WHERE id = NEW.author_id;
  NEW.title := nullif(btrim(NEW.title), '');
  NEW.caption := nullif(btrim(NEW.caption), '');
  IF public.utf16_length(NEW.title) > 200
     OR public.utf16_length(NEW.caption) > (CASE WHEN v_premium THEN 50000 ELSE 10000 END)
     OR cardinality(NEW.tags) > 10
     OR EXISTS (SELECT 1 FROM unnest(NEW.tags) t WHERE public.utf16_length(t) NOT BETWEEN 1 AND 30 OR t ~ '[[:space:],，#]') THEN
    RAISE EXCEPTION 'Invalid post' USING ERRCODE = '22023';
  END IF;
  IF NEW.user_bottle_id IS NOT NULL THEN
    IF NEW.parent_post_id IS NOT NULL THEN
      RAISE EXCEPTION 'Invalid post' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.user_bottles ub
      WHERE ub.id = NEW.user_bottle_id AND ub.user_id = NEW.author_id
    ) THEN
      RAISE EXCEPTION 'Bottle unavailable' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NEW.parent_post_id IS NOT NULL THEN
    IF NOT public.post_is_visible(NEW.parent_post_id) THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE = '42501'; END IF;
    SELECT * INTO v_parent FROM public.posts WHERE id = NEW.parent_post_id FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE = '42501'; END IF;
    NEW.root_post_id := coalesce(v_parent.root_post_id, v_parent.id);
    NEW.trail_ids := coalesce(v_parent.trail_ids, '{}') || v_parent.id;
    NEW.image_url := v_parent.image_url;
    NEW.compressed_image_url := v_parent.compressed_image_url;
    NEW.width := v_parent.width;
    NEW.height := v_parent.height;
    NEW.media := public.normalize_post_media(
      v_parent.media,
      NULL,
      v_parent.image_url,
      v_parent.compressed_image_url,
      v_parent.width::text,
      v_parent.height::text
    );
    NEW.is_nsfw := NEW.is_nsfw OR v_parent.is_nsfw;
  ELSIF NEW.root_post_id IS NOT NULL OR cardinality(NEW.trail_ids) > 0 THEN
    RAISE EXCEPTION 'Source required' USING ERRCODE = '22023';
  ELSE
    v_media := public.normalize_post_media(
      NEW.media,
      NEW.author_id,
      NEW.image_url,
      NEW.compressed_image_url,
      NEW.width::text,
      NEW.height::text
    );
    NEW.media := v_media;
    IF jsonb_array_length(v_media) > 0 THEN
      v_first := v_media->0;
      NEW.image_url := nullif(btrim(v_first->>'image_url'), '');
      NEW.compressed_image_url := nullif(btrim(v_first->>'compressed_image_url'), '');
      NEW.width := CASE WHEN nullif(btrim(v_first->>'width'), '') IS NOT NULL THEN (v_first->>'width')::integer ELSE NULL END;
      NEW.height := CASE WHEN nullif(btrim(v_first->>'height'), '') IS NOT NULL THEN (v_first->>'height')::integer ELSE NULL END;
    ELSE
      NEW.image_url := NULL;
      NEW.compressed_image_url := NULL;
      NEW.width := NULL;
      NEW.height := NULL;
    END IF;
  END IF;
  IF NEW.caption IS NULL AND NEW.image_url IS NULL AND jsonb_array_length(coalesce(NEW.media, '[]'::jsonb)) = 0 AND NEW.parent_post_id IS NULL AND NEW.user_bottle_id IS NULL THEN
    RAISE EXCEPTION 'Content required' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.publish_post(p_post jsonb, p_ask_ids uuid[] DEFAULT '{}')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_title text := nullif(btrim(p_post->>'title'), '');
  v_caption text := nullif(btrim(p_post->>'caption'), '');
  v_visibility public.post_visibility := coalesce(nullif(p_post->>'visibility', ''), 'public')::public.post_visibility;
  v_id uuid;
  v_count integer;
  v_tags text[];
  v_parent public.posts%ROWTYPE;
  v_parent_id uuid := nullif(p_post->>'parent_post_id', '')::uuid;
  v_user_bottle_id uuid := nullif(p_post->>'user_bottle_id', '')::uuid;
  v_media jsonb;
  v_first jsonb;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF v_uid IS NULL OR NOT FOUND OR v_profile.is_banned THEN
    RAISE EXCEPTION 'Authentication required or account unavailable' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_post) IS DISTINCT FROM 'object'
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

  IF v_parent_id IS NULL THEN
    v_media := public.normalize_post_media(
      p_post->'media',
      v_uid,
      p_post->>'image_url',
      p_post->>'compressed_image_url',
      p_post->>'width',
      p_post->>'height'
    );
  ELSE
    IF (p_post ? 'media' AND jsonb_typeof(p_post->'media') = 'array' AND jsonb_array_length(p_post->'media') > 0)
       OR nullif(btrim(p_post->>'image_url'), '') IS NOT NULL
       OR nullif(btrim(p_post->>'compressed_image_url'), '') IS NOT NULL THEN
      RAISE EXCEPTION 'A reblog cannot also attach media' USING ERRCODE = '22023';
    END IF;
    v_media := '[]'::jsonb;
  END IF;

  IF v_caption IS NULL AND jsonb_array_length(v_media) = 0 AND v_parent_id IS NULL AND v_user_bottle_id IS NULL THEN
    RAISE EXCEPTION 'Invalid post content' USING ERRCODE = '22023';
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
    IF cardinality(p_ask_ids) > 0 OR v_user_bottle_id IS NOT NULL OR NOT public.post_is_visible(v_parent_id) THEN
      RAISE EXCEPTION 'Source unavailable' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO v_parent FROM public.posts WHERE id = v_parent_id FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE = '42501'; END IF;
    v_media := public.normalize_post_media(
      v_parent.media,
      NULL,
      v_parent.image_url,
      v_parent.compressed_image_url,
      v_parent.width::text,
      v_parent.height::text
    );
  END IF;

  IF v_user_bottle_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.user_bottles WHERE id = v_user_bottle_id AND user_id = v_uid) THEN
      RAISE EXCEPTION 'Bottle unavailable' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM public.posts WHERE user_bottle_id = v_user_bottle_id) THEN
      RAISE EXCEPTION 'This bottle has already been shared' USING ERRCODE = '23505';
    END IF;
  END IF;

  v_first := CASE WHEN jsonb_array_length(v_media) > 0 THEN v_media->0 ELSE NULL END;

  INSERT INTO public.posts(
    author_id, title, caption, tags, visibility, is_nsfw,
    image_url, compressed_image_url, width, height, media,
    parent_post_id, root_post_id, trail_ids, user_bottle_id
  )
  VALUES (
    v_uid, v_title, v_caption, v_tags, v_visibility,
    coalesce((p_post->>'is_nsfw')::boolean, false) OR coalesce(v_parent.is_nsfw, false),
    CASE WHEN v_first IS NOT NULL THEN nullif(btrim(v_first->>'image_url'), '') ELSE NULL END,
    CASE WHEN v_first IS NOT NULL THEN nullif(btrim(v_first->>'compressed_image_url'), '') ELSE NULL END,
    CASE WHEN v_first IS NOT NULL AND nullif(btrim(v_first->>'width'), '') IS NOT NULL THEN (v_first->>'width')::integer ELSE NULL END,
    CASE WHEN v_first IS NOT NULL AND nullif(btrim(v_first->>'height'), '') IS NOT NULL THEN (v_first->>'height')::integer ELSE NULL END,
    v_media,
    v_parent_id,
    CASE WHEN v_parent_id IS NOT NULL THEN coalesce(v_parent.root_post_id, v_parent.id) END,
    CASE WHEN v_parent_id IS NOT NULL THEN coalesce(v_parent.trail_ids, '{}') || v_parent.id ELSE '{}' END,
    v_user_bottle_id
  ) RETURNING id INTO v_id;

  UPDATE public.asks SET post_id = v_id, status = 'ANSWERED' WHERE id = ANY(p_ask_ids) AND recipient_id = v_uid;
  RETURN v_id;
END;
$$;

-- Return all media entries when deleting an original post so storage cleanup removes every file.
CREATE OR REPLACE FUNCTION public.delete_own_post(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_post public.posts%ROWTYPE;
  v_is_original boolean;
BEGIN
  IF NOT public.users_can_interact(auth.uid()) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.posts WHERE id = p_id AND author_id = auth.uid() RETURNING * INTO v_post;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Post unavailable or not owned' USING ERRCODE = '42501';
  END IF;
  v_is_original := v_post.parent_post_id IS NULL
    AND v_post.root_post_id IS NULL
    AND coalesce(cardinality(v_post.trail_ids), 0) = 0;
  RETURN jsonb_build_object(
    'id', v_post.id,
    'image_url', CASE WHEN v_is_original THEN v_post.image_url END,
    'compressed_image_url', CASE WHEN v_is_original THEN v_post.compressed_image_url END,
    'media', CASE WHEN v_is_original THEN coalesce(v_post.media, '[]'::jsonb) ELSE '[]'::jsonb END
  );
END $$;

-- Update Storage RLS so all images inside posts.media (not only media[0]) can be
-- signed by authorized viewers while preserving premium HD vs SD gating.
DROP POLICY IF EXISTS "Read visible parity post media" ON storage.objects;
CREATE POLICY "Read visible parity post media" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'post-media'
    AND (
      name LIKE '%-sd.webp'
      OR EXISTS (
        SELECT 1 FROM public.profiles viewer
        WHERE viewer.id = auth.uid() AND viewer.is_premium
      )
    )
    AND EXISTS (
      SELECT 1 FROM public.posts p
      WHERE p.parent_post_id IS NULL
        AND p.root_post_id IS NULL
        AND (storage.foldername(name))[1] = p.author_id::text
        AND (
          'otkr-media://post-media/' || name IN (p.image_url, p.compressed_image_url)
          OR p.media @> jsonb_build_array(jsonb_build_object('image_url', 'otkr-media://post-media/' || name))
          OR p.media @> jsonb_build_array(jsonb_build_object('compressed_image_url', 'otkr-media://post-media/' || name))
        )
    )
  );
