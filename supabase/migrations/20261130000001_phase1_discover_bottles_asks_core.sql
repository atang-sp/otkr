-- ============================================================
-- Phase 1: Core fixes & loop closures for Discover, Bottles,
-- Ask Box, and Admin privilege isolation
-- ============================================================

-- 1. Admin privilege isolation (decouple from user-editable profiles.role)
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_users FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid())
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND NOT is_banned);
$$;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

GRANT SELECT, UPDATE ON public.reports TO authenticated;
DROP POLICY IF EXISTS "Admins can view all reports" ON public.reports;
CREATE POLICY "Admins can view all reports" ON public.reports
  FOR SELECT TO authenticated USING (public.is_admin());
DROP POLICY IF EXISTS "Admins can update reports" ON public.reports;
CREATE POLICY "Admins can update reports" ON public.reports
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 2. Discover: 7-day cooldown skips, activity freshness, and showcase invite allocations
CREATE TABLE IF NOT EXISTS public.discover_skips (
  viewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('profile', 'showcase')),
  target_id UUID NOT NULL,
  skipped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (viewer_id, target_type, target_id)
);
CREATE INDEX IF NOT EXISTS discover_skips_viewer_time_idx
  ON public.discover_skips (viewer_id, skipped_at DESC);
ALTER TABLE public.discover_skips ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own discover skips" ON public.discover_skips
  FOR ALL TO authenticated
  USING (viewer_id = auth.uid())
  WITH CHECK (viewer_id = auth.uid() AND public.users_can_interact(auth.uid()));
REVOKE ALL ON public.discover_skips FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.discover_skips TO authenticated;

CREATE OR REPLACE FUNCTION public.skip_discover_target(p_target_type TEXT, p_target_id UUID) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF NOT public.users_can_interact(v_uid) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_target_type NOT IN ('profile', 'showcase') OR p_target_id IS NULL THEN
    RAISE EXCEPTION 'Invalid discover target' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.discover_skips (viewer_id, target_type, target_id, skipped_at)
  VALUES (v_uid, p_target_type, p_target_id, NOW())
  ON CONFLICT (viewer_id, target_type, target_id) DO UPDATE
    SET skipped_at = EXCLUDED.skipped_at;
END;
$$;
REVOKE ALL ON FUNCTION public.skip_discover_target(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.skip_discover_target(TEXT, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_discover_skips() RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.discover_skips WHERE viewer_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.clear_discover_skips() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_discover_skips() TO authenticated;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.touch_last_active() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF;
  UPDATE public.profiles
  SET last_active_at = NOW()
  WHERE id = auth.uid()
    AND NOT is_banned
    AND (last_active_at IS NULL OR last_active_at <= NOW() - INTERVAL '15 minutes');
END;
$$;
REVOKE ALL ON FUNCTION public.touch_last_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_last_active() TO authenticated;

CREATE TABLE IF NOT EXISTS public.showcase_invite_allocations (
  inviter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  showcase_id UUID NOT NULL REFERENCES public.showcase_profiles(id) ON DELETE CASCADE,
  invite_id UUID NOT NULL REFERENCES public.invites(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (inviter_id, showcase_id),
  UNIQUE (invite_id)
);
ALTER TABLE public.showcase_invite_allocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own showcase allocations" ON public.showcase_invite_allocations
  FOR SELECT TO authenticated USING (inviter_id = auth.uid());
REVOKE ALL ON public.showcase_invite_allocations FROM PUBLIC, anon;
GRANT SELECT ON public.showcase_invite_allocations TO authenticated;

CREATE OR REPLACE FUNCTION public.allocate_showcase_invite(p_showcase_id UUID) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing_code TEXT;
  v_invite_id UUID;
  v_invite_code TEXT;
  v_unused_count INTEGER;
  v_new_code TEXT;
BEGIN
  IF NOT public.users_can_interact(v_uid) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.showcase_profiles WHERE id = p_showcase_id AND claimed_by IS NULL
  ) THEN
    RAISE EXCEPTION 'Showcase profile unavailable' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('invite:' || v_uid::TEXT));

  -- 1. Return existing unused invite already allocated to this showcase target
  SELECT i.code INTO v_existing_code
  FROM public.showcase_invite_allocations a
  JOIN public.invites i ON i.id = a.invite_id
  WHERE a.inviter_id = v_uid
    AND a.showcase_id = p_showcase_id
    AND i.used_by IS NULL;

  IF v_existing_code IS NOT NULL THEN
    RETURN jsonb_build_object('code', v_existing_code, 'status', 'existing_for_target');
  END IF;

  -- 2. Otherwise pick an unallocated unused invite
  SELECT i.id, i.code INTO v_invite_id, v_invite_code
  FROM public.invites i
  WHERE i.created_by = v_uid
    AND i.used_by IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.showcase_invite_allocations a WHERE a.invite_id = i.id
    )
  ORDER BY i.created_at ASC
  LIMIT 1;

  IF v_invite_id IS NOT NULL THEN
    INSERT INTO public.showcase_invite_allocations (inviter_id, showcase_id, invite_id)
    VALUES (v_uid, p_showcase_id, v_invite_id)
    ON CONFLICT (inviter_id, showcase_id) DO UPDATE SET invite_id = EXCLUDED.invite_id, created_at = NOW();
    RETURN jsonb_build_object('code', v_invite_code, 'status', 'allocated');
  END IF;

  -- 3. Create a new invite if below the 2-unused limit
  SELECT COUNT(*) INTO v_unused_count
  FROM public.invites
  WHERE created_by = v_uid AND used_by IS NULL;

  IF v_unused_count < 2 THEN
    LOOP
      v_new_code := public.generate_invite_code();
      BEGIN
        INSERT INTO public.invites (code, created_by)
        VALUES (v_new_code, v_uid)
        RETURNING id INTO v_invite_id;
        INSERT INTO public.showcase_invite_allocations (inviter_id, showcase_id, invite_id)
        VALUES (v_uid, p_showcase_id, v_invite_id)
        ON CONFLICT (inviter_id, showcase_id) DO UPDATE SET invite_id = EXCLUDED.invite_id, created_at = NOW();
        RETURN jsonb_build_object('code', v_new_code, 'status', 'created_and_allocated');
      EXCEPTION WHEN unique_violation THEN
        -- Retry random code collision
      END;
    END LOOP;
  END IF;

  -- 4. All 2 unused invites are already allocated to other showcase profiles
  RETURN jsonb_build_object('code', NULL, 'status', 'all_allocated');
END;
$$;
REVOKE ALL ON FUNCTION public.allocate_showcase_invite(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.allocate_showcase_invite(UUID) TO authenticated;

-- 3. Rebuild discover_nearby & discover_nearby_showcase with cooldown skips,
--    strict radius filtering toggle, activity sorting, and exclude-IDs pagination
DO $migration$
DECLARE
  extension_schema TEXT := (
    SELECT n.nspname FROM pg_catalog.pg_extension e
    JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'postgis'
  );
BEGIN
  EXECUTE format($ddl$
DROP FUNCTION IF EXISTS public.discover_nearby(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER);
CREATE FUNCTION public.discover_nearby(
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_radius_m INTEGER DEFAULT NULL,
  p_region TEXT DEFAULT NULL,
  p_role TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 20,
  p_offset INTEGER DEFAULT 0,
  p_include_city_only BOOLEAN DEFAULT false,
  p_exclude_ids UUID[] DEFAULT '{}'
)
RETURNS TABLE(
  id UUID,
  username TEXT,
  avatar_url TEXT,
  bio TEXT,
  role TEXT,
  pronouns TEXT,
  kinks TEXT[],
  location_region TEXT,
  is_premium BOOLEAN,
  is_banned BOOLEAN,
  invited_by UUID,
  allow_anonymous_asks BOOLEAN,
  muted_tags TEXT[],
  push_token TEXT,
  created_at TIMESTAMPTZ,
  distance_m DOUBLE PRECISION,
  activity_band TEXT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_viewer_id UUID := auth.uid();
  v_point %1$I.geography;
  v_limit INTEGER := GREATEST(1, LEAST(p_limit, 50));
  v_offset INTEGER := GREATEST(0, p_offset);
BEGIN
  IF NOT public.users_can_interact(v_viewer_id) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  IF p_lat BETWEEN -90 AND 90 AND p_lng BETWEEN -180 AND 180
     AND EXISTS (
       SELECT 1 FROM public.profiles viewer
       WHERE viewer.id = auth.uid() AND viewer.location_visibility = 'precise'
     ) THEN
    v_point := %1$I.ST_SetSRID(%1$I.ST_MakePoint(p_lng, p_lat), 4326)::%1$I.geography;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.username,
    p.avatar_url,
    p.bio,
    p.role,
    p.pronouns,
    p.kinks,
    p.location_region,
    p.is_premium,
    p.is_banned,
    p.invited_by,
    p.allow_anonymous_asks,
    p.muted_tags,
    NULL::TEXT AS push_token,
    p.created_at,
    CASE
      WHEN distance.meters IS NULL THEN NULL
      WHEN distance.meters < 1000 THEN 500
      WHEN distance.meters < 5000 THEN 3000
      WHEN distance.meters < 20000 THEN 12000
      WHEN distance.meters < 100000 THEN 50000
      ELSE 100000
    END::DOUBLE PRECISION AS distance_m,
    CASE
      WHEN p.last_active_at IS NOT NULL AND p.last_active_at > NOW() - INTERVAL '24 hours' THEN 'today'
      WHEN p.last_active_at IS NOT NULL AND p.last_active_at > NOW() - INTERVAL '7 days' THEN 'week'
      ELSE NULL
    END AS activity_band
  FROM public.profiles p
  LEFT JOIN discovery_private.profile_locations location ON location.profile_id = p.id AND p.location_visibility = 'precise'
  CROSS JOIN LATERAL (SELECT %1$I.ST_Distance(location.geo, v_point) AS meters) distance
  WHERE p.id <> v_viewer_id
    AND NOT p.is_banned
    AND p.location_visibility <> 'hidden'
    AND NOT (p.id = ANY(coalesce(p_exclude_ids, '{}')))
    AND NOT EXISTS (
      SELECT 1 FROM public.follows f
      WHERE f.follower_id = v_viewer_id AND f.following_id = p.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker_id = v_viewer_id AND b.blocked_id = p.id)
         OR (b.blocked_id = v_viewer_id AND b.blocker_id = p.id)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.discover_skips ds
      WHERE ds.viewer_id = v_viewer_id
        AND ds.target_type = 'profile'
        AND ds.target_id = p.id
        AND ds.skipped_at > NOW() - INTERVAL '7 days'
    )
    AND (
      v_point IS NULL
      OR p_radius_m IS NULL
      OR ((p_region IS NOT NULL OR coalesce(p_include_city_only, false)) AND location.geo IS NULL)
      OR %1$I.ST_DWithin(location.geo, v_point, p_radius_m)
    )
    AND (p_region IS NULL OR p.location_region ILIKE p_region)
    AND (p_role IS NULL OR p.role = p_role)
  ORDER BY
    CASE
      WHEN distance.meters IS NULL THEN NULL
      WHEN distance.meters < 1000 THEN 500
      WHEN distance.meters < 5000 THEN 3000
      WHEN distance.meters < 20000 THEN 12000
      WHEN distance.meters < 100000 THEN 50000
      ELSE 100000
    END ASC NULLS LAST,
    coalesce(p.last_active_at, p.created_at) DESC,
    p.id ASC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.discover_nearby(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_nearby(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, UUID[]) TO authenticated;

DROP FUNCTION IF EXISTS public.discover_nearby_showcase(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER);
CREATE FUNCTION public.discover_nearby_showcase(
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_radius_m INTEGER DEFAULT NULL,
  p_region TEXT DEFAULT NULL,
  p_role TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 10,
  p_offset INTEGER DEFAULT 0,
  p_include_city_only BOOLEAN DEFAULT false,
  p_exclude_ids UUID[] DEFAULT '{}'
)
RETURNS TABLE(
  id UUID,
  source TEXT,
  source_user_id TEXT,
  source_username TEXT,
  username TEXT,
  avatar_url TEXT,
  bio TEXT,
  role TEXT,
  kinks TEXT[],
  location_region TEXT,
  created_at TIMESTAMPTZ,
  distance_m DOUBLE PRECISION
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_point %1$I.geography;
  v_limit INTEGER := GREATEST(1, LEAST(p_limit, 50));
  v_offset INTEGER := GREATEST(0, p_offset);
BEGIN
  IF NOT public.users_can_interact(auth.uid()) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  IF p_lat BETWEEN -90 AND 90 AND p_lng BETWEEN -180 AND 180
     AND EXISTS (
       SELECT 1 FROM public.profiles viewer
       WHERE viewer.id = auth.uid() AND viewer.location_visibility = 'precise'
     ) THEN
    v_point := %1$I.ST_SetSRID(%1$I.ST_MakePoint(p_lng, p_lat), 4326)::%1$I.geography;
  END IF;

  RETURN QUERY
  SELECT
    sc.id,
    sc.source,
    sc.source_user_id,
    sc.source_username,
    sc.username,
    sc.avatar_url,
    sc.bio,
    sc.role,
    sc.kinks,
    sc.location_region,
    sc.created_at,
    CASE
      WHEN distance.meters IS NULL THEN NULL
      WHEN distance.meters < 1000 THEN 500
      WHEN distance.meters < 5000 THEN 3000
      WHEN distance.meters < 20000 THEN 12000
      WHEN distance.meters < 100000 THEN 50000
      ELSE 100000
    END::DOUBLE PRECISION AS distance_m
  FROM public.showcase_profiles sc
  LEFT JOIN discovery_private.showcase_locations location ON location.profile_id = sc.id
  CROSS JOIN LATERAL (SELECT %1$I.ST_Distance(location.geo, v_point) AS meters) distance
  WHERE sc.claimed_by IS NULL
    AND NOT (sc.id = ANY(coalesce(p_exclude_ids, '{}')))
    AND NOT EXISTS (
      SELECT 1 FROM public.discover_skips ds
      WHERE ds.viewer_id = auth.uid()
        AND ds.target_type = 'showcase'
        AND ds.target_id = sc.id
        AND ds.skipped_at > NOW() - INTERVAL '7 days'
    )
    AND (
      v_point IS NULL
      OR p_radius_m IS NULL
      OR ((p_region IS NOT NULL OR coalesce(p_include_city_only, false)) AND location.geo IS NULL)
      OR %1$I.ST_DWithin(location.geo, v_point, p_radius_m)
    )
    AND (p_region IS NULL OR sc.location_region ILIKE p_region)
    AND (p_role IS NULL OR sc.role = p_role)
  ORDER BY
    CASE
      WHEN distance.meters IS NULL THEN NULL
      WHEN distance.meters < 1000 THEN 500
      WHEN distance.meters < 5000 THEN 3000
      WHEN distance.meters < 20000 THEN 12000
      WHEN distance.meters < 100000 THEN 50000
      ELSE 100000
    END ASC NULLS LAST,
    sc.created_at DESC,
    sc.id ASC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.discover_nearby_showcase(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_nearby_showcase(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, UUID[]) TO authenticated;
$ddl$, extension_schema);
END;
$migration$;

-- 4. Bottles: fix post_content_check / posts_content_check & validate_post_write
--    for bottle-only shares, support user_bottle_id in publish_post, and enforce single pinned bottle per user
ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS post_content_check;
ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_content_check;
ALTER TABLE public.posts ADD CONSTRAINT posts_content_check
  CHECK (image_url IS NOT NULL OR (caption IS NOT NULL AND trim(caption) <> '') OR user_bottle_id IS NOT NULL);

CREATE OR REPLACE FUNCTION public.validate_post_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_parent public.posts%ROWTYPE; v_premium boolean;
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
    NEW.is_nsfw := NEW.is_nsfw OR v_parent.is_nsfw;
  ELSIF NEW.root_post_id IS NOT NULL OR cardinality(NEW.trail_ids) > 0 THEN
    RAISE EXCEPTION 'Source required' USING ERRCODE = '22023';
  END IF;
  IF NEW.caption IS NULL AND NEW.image_url IS NULL AND NEW.parent_post_id IS NULL AND NEW.user_bottle_id IS NULL THEN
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
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF v_uid IS NULL OR NOT FOUND OR v_profile.is_banned THEN
    RAISE EXCEPTION 'Authentication required or account unavailable' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_post) IS DISTINCT FROM 'object'
    OR (v_caption IS NULL AND nullif(p_post->>'image_url', '') IS NULL AND v_parent_id IS NULL AND v_user_bottle_id IS NULL)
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
    IF cardinality(p_ask_ids) > 0 OR v_user_bottle_id IS NOT NULL OR NOT public.post_is_visible(v_parent_id) THEN
      RAISE EXCEPTION 'Source unavailable' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO v_parent FROM public.posts WHERE id = v_parent_id FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE = '42501'; END IF;
  END IF;
  IF v_user_bottle_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.user_bottles WHERE id = v_user_bottle_id AND user_id = v_uid) THEN
      RAISE EXCEPTION 'Bottle unavailable' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM public.posts WHERE user_bottle_id = v_user_bottle_id) THEN
      RAISE EXCEPTION 'This bottle has already been shared' USING ERRCODE = '23505';
    END IF;
  END IF;
  INSERT INTO public.posts(author_id, title, caption, tags, visibility, is_nsfw, image_url, compressed_image_url, width, height, parent_post_id, root_post_id, trail_ids, user_bottle_id)
    VALUES (
      v_uid, v_title, v_caption, v_tags, v_visibility,
      coalesce((p_post->>'is_nsfw')::boolean, false) OR coalesce(v_parent.is_nsfw, false),
      CASE WHEN v_parent_id IS NULL THEN nullif(p_post->>'image_url', '') ELSE v_parent.image_url END,
      CASE WHEN v_parent_id IS NULL THEN nullif(p_post->>'compressed_image_url', '') ELSE v_parent.compressed_image_url END,
      CASE WHEN v_parent_id IS NULL THEN (p_post->>'width')::integer ELSE v_parent.width END,
      CASE WHEN v_parent_id IS NULL THEN (p_post->>'height')::integer ELSE v_parent.height END,
      v_parent_id,
      CASE WHEN v_parent_id IS NOT NULL THEN coalesce(v_parent.root_post_id, v_parent.id) END,
      CASE WHEN v_parent_id IS NOT NULL THEN coalesce(v_parent.trail_ids, '{}') || v_parent.id ELSE '{}' END,
      v_user_bottle_id
    ) RETURNING id INTO v_id;
  UPDATE public.asks SET post_id = v_id, status = 'ANSWERED' WHERE id = ANY(p_ask_ids) AND recipient_id = v_uid;
  RETURN v_id;
END;
$$;

UPDATE public.user_bottles SET is_pinned = false WHERE is_pinned IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS user_bottles_one_pinned_per_user_idx
  ON public.user_bottles (user_id) WHERE is_pinned = true;

CREATE OR REPLACE FUNCTION public.pin_user_bottle(p_bottle_id UUID DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF NOT public.users_can_interact(v_uid) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_bottle_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.user_bottles WHERE id = p_bottle_id AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Bottle unavailable' USING ERRCODE = '42501';
  END IF;
  UPDATE public.user_bottles SET is_pinned = false
  WHERE user_id = v_uid AND is_pinned = true AND id IS DISTINCT FROM p_bottle_id;
  IF p_bottle_id IS NOT NULL THEN
    UPDATE public.user_bottles SET is_pinned = true
    WHERE id = p_bottle_id AND user_id = v_uid;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.pin_user_bottle(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pin_user_bottle(UUID) TO authenticated;

-- 5. Ask Box: expose non-anonymous asker identity on answered_asks / get_post_asks,
--    revert asks cleanly when answer post is deleted, and stop self-ask welcome notifications
CREATE OR REPLACE VIEW public.answered_asks WITH (security_barrier) AS
  SELECT
    a.id,
    a.recipient_id,
    CASE WHEN a.is_anonymous THEN NULL ELSE a.asker_id END AS asker_id,
    a.content,
    a.is_anonymous,
    a.status,
    a.post_id,
    a.created_at,
    CASE WHEN a.is_anonymous THEN NULL ELSE p.username END AS asker_username,
    CASE WHEN a.is_anonymous THEN NULL ELSE p.avatar_url END AS asker_avatar_url
  FROM public.asks a
  LEFT JOIN public.profiles p ON p.id = a.asker_id
  WHERE a.post_id IS NOT NULL AND a.status = 'ANSWERED' AND public.post_is_visible(a.post_id);
REVOKE ALL ON public.answered_asks FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.answered_asks TO authenticated;

DROP FUNCTION IF EXISTS public.get_post_asks(uuid);
CREATE FUNCTION public.get_post_asks(p_post_id uuid)
RETURNS TABLE(
  id uuid,
  recipient_id uuid,
  asker_id uuid,
  asker_username text,
  asker_avatar_url text,
  content text,
  is_anonymous boolean,
  status text,
  created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT
    a.id,
    a.recipient_id,
    CASE WHEN a.is_anonymous THEN NULL ELSE a.asker_id END,
    CASE WHEN a.is_anonymous THEN NULL ELSE p.username END,
    CASE WHEN a.is_anonymous THEN NULL ELSE p.avatar_url END,
    a.content,
    a.is_anonymous,
    a.status,
    a.created_at
  FROM public.asks a
  LEFT JOIN public.profiles p ON p.id = a.asker_id
  WHERE a.post_id = p_post_id AND a.status = 'ANSWERED' AND public.post_is_visible(p_post_id);
$$;
REVOKE ALL ON FUNCTION public.get_post_asks(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_post_asks(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_answer_post_deleted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.asks
  SET status = 'PENDING', post_id = NULL
  WHERE post_id = OLD.id AND status = 'ANSWERED';
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS on_answer_post_deleted ON public.posts;
CREATE TRIGGER on_answer_post_deleted
  BEFORE DELETE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.handle_answer_post_deleted();

CREATE OR REPLACE FUNCTION public.handle_ask_received_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.asker_id IS DISTINCT FROM NEW.recipient_id THEN
    INSERT INTO public.notifications (recipient_id, actor_id, type, ask_id)
    VALUES (
      NEW.recipient_id,
      CASE WHEN NEW.is_anonymous THEN NULL ELSE NEW.asker_id END,
      'ASK_RECEIVED',
      NEW.id
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_ask_answered_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.post_id IS NOT NULL AND OLD.post_id IS NULL AND NEW.asker_id IS DISTINCT FROM NEW.recipient_id THEN
    INSERT INTO public.notifications (recipient_id, actor_id, type, post_id, ask_id)
    VALUES (NEW.asker_id, NEW.recipient_id, 'ASK_ANSWERED', NEW.post_id, NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
