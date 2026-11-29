-- ============================================================
-- Phase 2: Depth upgrades across Discover, Preference Bottles,
-- and Ask Box full lifecycle & anonymous anti-harassment
-- ============================================================

-- 1. Discover: add p_kink filtering + efficient aggregated filter options RPC
DO $migration$
DECLARE
  extension_schema TEXT := (
    SELECT n.nspname FROM pg_catalog.pg_extension e
    JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'postgis'
  );
BEGIN
  EXECUTE format($ddl$
DROP FUNCTION IF EXISTS public.discover_nearby(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, UUID[]);
CREATE FUNCTION public.discover_nearby(
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_radius_m INTEGER DEFAULT NULL,
  p_region TEXT DEFAULT NULL,
  p_role TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 20,
  p_offset INTEGER DEFAULT 0,
  p_include_city_only BOOLEAN DEFAULT false,
  p_exclude_ids UUID[] DEFAULT '{}',
  p_kink TEXT DEFAULT NULL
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
    AND (
      p_kink IS NULL
      OR (p.kinks IS NOT NULL AND EXISTS (
        SELECT 1 FROM unnest(p.kinks) k WHERE lower(k) = lower(p_kink)
      ))
    )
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

REVOKE ALL ON FUNCTION public.discover_nearby(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, UUID[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_nearby(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, UUID[], TEXT) TO authenticated;

DROP FUNCTION IF EXISTS public.discover_nearby_showcase(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, UUID[]);
CREATE FUNCTION public.discover_nearby_showcase(
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_radius_m INTEGER DEFAULT NULL,
  p_region TEXT DEFAULT NULL,
  p_role TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 10,
  p_offset INTEGER DEFAULT 0,
  p_include_city_only BOOLEAN DEFAULT false,
  p_exclude_ids UUID[] DEFAULT '{}',
  p_kink TEXT DEFAULT NULL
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
    AND (
      p_kink IS NULL
      OR (sc.kinks IS NOT NULL AND EXISTS (
        SELECT 1 FROM unnest(sc.kinks) k WHERE lower(k) = lower(p_kink)
      ))
    )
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

REVOKE ALL ON FUNCTION public.discover_nearby_showcase(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, UUID[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_nearby_showcase(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, UUID[], TEXT) TO authenticated;
$ddl$, extension_schema);
END;
$migration$;

CREATE OR REPLACE FUNCTION public.get_discover_filter_options() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_regions TEXT[];
  v_roles TEXT[];
  v_kinks TEXT[];
BEGIN
  IF NOT public.users_can_interact(v_uid) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  WITH visible_profiles AS (
    SELECT p.location_region, p.role, p.kinks
    FROM public.profiles p
    WHERE p.id <> v_uid
      AND NOT p.is_banned
      AND p.location_visibility <> 'hidden'
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id = v_uid AND b.blocked_id = p.id)
           OR (b.blocked_id = v_uid AND b.blocker_id = p.id)
      )
    UNION ALL
    SELECT sc.location_region, sc.role, sc.kinks
    FROM public.showcase_profiles sc
    WHERE sc.claimed_by IS NULL
  )
  SELECT
    coalesce((
      SELECT array_agg(val ORDER BY cnt DESC, val ASC) FROM (
        SELECT location_region AS val, count(*) AS cnt
        FROM visible_profiles
        WHERE nullif(btrim(location_region), '') IS NOT NULL
        GROUP BY location_region
        ORDER BY cnt DESC, location_region ASC
        LIMIT 50
      ) r
    ), '{}'::TEXT[]),
    coalesce((
      SELECT array_agg(val ORDER BY cnt DESC, val ASC) FROM (
        SELECT role AS val, count(*) AS cnt
        FROM visible_profiles
        WHERE nullif(btrim(role), '') IS NOT NULL
        GROUP BY role
        ORDER BY cnt DESC, role ASC
        LIMIT 30
      ) rl
    ), '{}'::TEXT[]),
    coalesce((
      SELECT array_agg(val ORDER BY cnt DESC, val ASC) FROM (
        SELECT btrim(k) AS val, count(*) AS cnt
        FROM visible_profiles, LATERAL unnest(coalesce(kinks, '{}')) k
        WHERE nullif(btrim(k), '') IS NOT NULL
        GROUP BY btrim(k)
        ORDER BY cnt DESC, btrim(k) ASC
        LIMIT 40
      ) kk
    ), '{}'::TEXT[])
  INTO v_regions, v_roles, v_kinks;

  RETURN jsonb_build_object('regions', v_regions, 'roles', v_roles, 'kinks', v_kinks);
END;
$$;
REVOKE ALL ON FUNCTION public.get_discover_filter_options() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_discover_filter_options() TO authenticated;

CREATE OR REPLACE FUNCTION public.unskip_discover_target(p_target_type TEXT, p_target_id UUID) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_target_type NOT IN ('profile', 'showcase') OR p_target_id IS NULL THEN
    RAISE EXCEPTION 'Invalid discover target' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.discover_skips
  WHERE viewer_id = auth.uid()
    AND target_type = p_target_type
    AND target_id = p_target_id;
END;
$$;
REVOKE ALL ON FUNCTION public.unskip_discover_target(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unskip_discover_target(TEXT, UUID) TO authenticated;

-- 2. Preference Bottles: 2 additional official templates + template respondents RPC
INSERT INTO public.bottle_templates (creator_id, title, description, is_public, schema)
SELECT
  NULL,
  'tpl_advanced_title',
  'tpl_advanced_desc',
  true,
  '[
    {
      "id": "adv_scenes",
      "section_name": "tpl_adv_scenes",
      "labels": ["adv_scene_home", "adv_scene_roleplay", "adv_scene_ceremony", "adv_scene_outdoor_safe", "adv_scene_after_work", "adv_scene_weekend"]
    },
    {
      "id": "adv_dynamics",
      "section_name": "tpl_adv_dynamics",
      "labels": ["adv_dyn_strict_rules", "adv_dyn_daily_checkin", "adv_dyn_contract", "adv_dyn_progress_log", "adv_dyn_praise", "adv_dyn_teasing"]
    },
    {
      "id": "adv_sensory",
      "section_name": "tpl_adv_sensory",
      "labels": ["adv_sen_blindfold", "adv_sen_restraint", "adv_sen_temperature", "adv_sen_tickling", "adv_sen_whisper", "adv_sen_mirror"]
    }
  ]'::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM public.bottle_templates WHERE creator_id IS NULL AND title = 'tpl_advanced_title'
);

INSERT INTO public.bottle_templates (creator_id, title, description, is_public, schema)
SELECT
  NULL,
  'tpl_limits_title',
  'tpl_limits_desc',
  true,
  '[
    {
      "id": "lim_physical",
      "section_name": "tpl_lim_physical",
      "labels": ["lim_face_slap", "lim_visible_marks", "lim_broken_skin", "lim_public_exposure", "lim_no_safeword_pause", "lim_long_restraint"]
    },
    {
      "id": "lim_privacy",
      "section_name": "tpl_lim_privacy",
      "labels": ["lim_photo_no_face", "lim_photo_face", "lim_video", "lim_offline_meet", "lim_real_identity", "lim_diary_share"]
    },
    {
      "id": "lim_care",
      "section_name": "tpl_lim_care",
      "labels": ["lim_aftercare_cuddle", "lim_aftercare_talk", "lim_check_next_day", "lim_std_check", "lim_safeword_traffic", "lim_emotional_support"]
    }
  ]'::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM public.bottle_templates WHERE creator_id IS NULL AND title = 'tpl_limits_title'
);

CREATE OR REPLACE FUNCTION public.get_template_respondents(
  p_template_id UUID,
  p_limit INTEGER DEFAULT 20,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE(
  user_id UUID,
  username TEXT,
  avatar_url TEXT,
  role TEXT,
  location_region TEXT,
  answers JSONB,
  color_hex TEXT,
  is_pinned BOOLEAN,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_limit INTEGER := GREATEST(1, LEAST(p_limit, 50));
  v_offset INTEGER := GREATEST(0, p_offset);
BEGIN
  IF NOT public.users_can_interact(v_uid) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.bottle_templates bt
    WHERE bt.id = p_template_id
      AND (bt.creator_id = v_uid OR ((bt.creator_id IS NULL OR public.users_can_interact(bt.creator_id)) AND bt.is_public))
  ) THEN
    RAISE EXCEPTION 'Template unavailable' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    ub.user_id,
    p.username,
    p.avatar_url,
    p.role,
    p.location_region,
    ub.answers,
    ub.color_hex,
    ub.is_pinned,
    ub.updated_at
  FROM public.user_bottles ub
  JOIN public.profiles p ON p.id = ub.user_id
  WHERE ub.template_id = p_template_id
    AND ub.user_id <> v_uid
    AND public.users_can_interact(ub.user_id)
  ORDER BY ub.is_pinned DESC, ub.updated_at DESC, ub.user_id ASC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;
REVOKE ALL ON FUNCTION public.get_template_respondents(UUID, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_template_respondents(UUID, INTEGER, INTEGER) TO authenticated;

-- 3. Ask Box: 4-level ask_permission, ask_prompt, reports expansion,
--    private ask_sender_blocks, rate limit, history/sent/restore/retract/Q&A RPCs
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS ask_permission TEXT NOT NULL DEFAULT 'everyone',
  ADD COLUMN IF NOT EXISTS ask_prompt TEXT;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_ask_permission_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_ask_permission_check
  CHECK (ask_permission IN ('everyone', 'followers', 'mutuals', 'off'));

REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE(username,bio,avatar_url,role,pronouns,location_region,kinks,allow_anonymous_asks,ask_permission,ask_prompt,muted_tags,push_token,latitude,longitude,location_visibility)
  ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_profile_input_write() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
  IF NEW.username IS DISTINCT FROM OLD.username THEN
    NEW.username:=btrim(NEW.username);
    IF NEW.username IS NULL OR NEW.username !~ '^[a-zA-Z0-9_]{3,30}$' THEN RAISE EXCEPTION 'Invalid username' USING ERRCODE='22023'; END IF;
  END IF;
  IF NEW.bio IS DISTINCT FROM OLD.bio THEN
    NEW.bio:=btrim(coalesce(NEW.bio,''));
    IF public.utf16_length(NEW.bio)>160 THEN RAISE EXCEPTION 'Invalid biography' USING ERRCODE='22023'; END IF;
  END IF;
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    NEW.role:=nullif(btrim(NEW.role),'');
    IF public.utf16_length(NEW.role)>50 THEN RAISE EXCEPTION 'Invalid role' USING ERRCODE='22023'; END IF;
  END IF;
  IF NEW.pronouns IS DISTINCT FROM OLD.pronouns THEN
    NEW.pronouns:=nullif(btrim(NEW.pronouns),'');
    IF public.utf16_length(NEW.pronouns)>50 THEN RAISE EXCEPTION 'Invalid pronouns' USING ERRCODE='22023'; END IF;
  END IF;
  IF NEW.location_region IS DISTINCT FROM OLD.location_region THEN
    NEW.location_region:=nullif(btrim(NEW.location_region),'');
    IF public.utf16_length(NEW.location_region)>100 THEN RAISE EXCEPTION 'Invalid region' USING ERRCODE='22023'; END IF;
  END IF;
  IF NEW.kinks IS DISTINCT FROM OLD.kinks THEN
    SELECT coalesce(array_agg(label ORDER BY first_position),'{}'::text[]) INTO NEW.kinks FROM (
      SELECT btrim(value) AS label,min(position) AS first_position FROM unnest(NEW.kinks) WITH ORDINALITY AS entry(value,position)
      WHERE btrim(value)<>'' GROUP BY btrim(value)
    ) labels;
    IF cardinality(NEW.kinks)>50 OR EXISTS(SELECT 1 FROM unnest(NEW.kinks) AS label WHERE public.utf16_length(label)>100) THEN RAISE EXCEPTION 'Invalid preferences' USING ERRCODE='22023'; END IF;
  END IF;
  IF NEW.latitude IS DISTINCT FROM OLD.latitude OR NEW.longitude IS DISTINCT FROM OLD.longitude THEN
    IF NEW.latitude IS NOT NULL AND (NEW.latitude < -90 OR NEW.latitude > 90) THEN
      RAISE EXCEPTION 'Invalid latitude' USING ERRCODE='22023';
    END IF;
    IF NEW.longitude IS NOT NULL AND (NEW.longitude < -180 OR NEW.longitude > 180) THEN
      RAISE EXCEPTION 'Invalid longitude' USING ERRCODE='22023';
    END IF;
    IF (NEW.latitude IS NULL) <> (NEW.longitude IS NULL) THEN
      RAISE EXCEPTION 'Latitude and longitude must both be set or both be null' USING ERRCODE='22023';
    END IF;
  END IF;
  IF NEW.location_visibility IS DISTINCT FROM OLD.location_visibility THEN
    IF NEW.location_visibility NOT IN ('precise', 'city_only', 'hidden') THEN
      RAISE EXCEPTION 'Invalid location_visibility' USING ERRCODE='22023';
    END IF;
  END IF;
  IF NEW.ask_permission IS DISTINCT FROM OLD.ask_permission THEN
    IF NEW.ask_permission NOT IN ('everyone', 'followers', 'mutuals', 'off') THEN
      RAISE EXCEPTION 'Invalid ask_permission' USING ERRCODE='22023';
    END IF;
  END IF;
  IF NEW.ask_prompt IS DISTINCT FROM OLD.ask_prompt THEN
    NEW.ask_prompt := nullif(btrim(NEW.ask_prompt), '');
    IF public.utf16_length(NEW.ask_prompt) > 200 THEN
      RAISE EXCEPTION 'Invalid ask prompt' USING ERRCODE='22023';
    END IF;
  END IF;
  RETURN NEW;
END $$;

ALTER TABLE public.reports DROP CONSTRAINT IF EXISTS reports_target_type_check;
ALTER TABLE public.reports ADD CONSTRAINT reports_target_type_check
  CHECK (target_type IN ('post', 'user', 'comment', 'ask', 'bottle_template'));

-- Private one-way block table for anonymous ask harassers:
-- No client SELECT access, so recipients never learn blocked_sender_id.
CREATE TABLE IF NOT EXISTS public.ask_sender_blocks (
  id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  source_ask_id UUID REFERENCES public.asks(id) ON DELETE SET NULL,
  source_preview TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (recipient_id, blocked_sender_id),
  CHECK (recipient_id <> blocked_sender_id)
);
ALTER TABLE public.ask_sender_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ask_sender_blocks FROM PUBLIC, anon, authenticated;

-- Extend users_can_interact with one-way shield: a sender blocked by p_other via
-- ask_sender_blocks cannot view/interact with p_other, while p_other never sees a
-- side-channel drop when viewing the anonymous sender.
CREATE OR REPLACE FUNCTION public.users_can_interact(p_other uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND NOT is_banned)
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = p_other AND NOT is_banned)
    AND NOT EXISTS (SELECT 1 FROM public.blocks WHERE
      (blocker_id = auth.uid() AND blocked_id = p_other) OR (blocked_id = auth.uid() AND blocker_id = p_other))
    AND NOT EXISTS (SELECT 1 FROM public.ask_sender_blocks sb WHERE
      sb.recipient_id = p_other AND sb.blocked_sender_id = auth.uid());
$$;

DROP POLICY IF EXISTS "Users can create asks" ON public.asks;
CREATE POLICY "Users can create asks" ON public.asks FOR INSERT TO authenticated
  WITH CHECK (
    asker_id = auth.uid()
    AND recipient_id <> auth.uid()
    AND public.users_can_interact(recipient_id)
    AND EXISTS (
      SELECT 1 FROM public.profiles target
      WHERE target.id = recipient_id
        AND (NOT is_anonymous OR target.allow_anonymous_asks)
        AND (
          target.ask_permission = 'everyone'
          OR (target.ask_permission = 'followers' AND EXISTS (
            SELECT 1 FROM public.follows f WHERE f.follower_id = auth.uid() AND f.following_id = recipient_id
          ))
          OR (target.ask_permission = 'mutuals' AND EXISTS (
            SELECT 1 FROM public.follows f1 WHERE f1.follower_id = auth.uid() AND f1.following_id = recipient_id
          ) AND EXISTS (
            SELECT 1 FROM public.follows f2 WHERE f2.follower_id = recipient_id AND f2.following_id = auth.uid()
          ))
        )
    )
  );

-- Rate-limit outgoing asks per user to curb anonymous spam bursts.
CREATE OR REPLACE FUNCTION public.validate_ask_rate_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_recent_pair INTEGER;
  v_recent_total INTEGER;
BEGIN
  IF NEW.asker_id = NEW.recipient_id THEN
    RETURN NEW;
  END IF;
  SELECT count(*) INTO v_recent_pair
  FROM public.asks
  WHERE asker_id = NEW.asker_id
    AND recipient_id = NEW.recipient_id
    AND created_at > NOW() - INTERVAL '10 minutes';
  IF v_recent_pair >= 5 THEN
    RAISE EXCEPTION 'Too many questions to this user recently. Please wait.' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO v_recent_total
  FROM public.asks
  WHERE asker_id = NEW.asker_id
    AND recipient_id <> NEW.asker_id
    AND created_at > NOW() - INTERVAL '1 hour';
  IF v_recent_total >= 20 THEN
    RAISE EXCEPTION 'Hourly question limit reached. Please try again later.' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_validate_ask_rate_limit ON public.asks;
CREATE TRIGGER trg_validate_ask_rate_limit
  BEFORE INSERT ON public.asks
  FOR EACH ROW EXECUTE FUNCTION public.validate_ask_rate_limit();

CREATE OR REPLACE FUNCTION public.get_inbox_asks(p_ask_ids uuid[] DEFAULT NULL)
RETURNS TABLE(id uuid,content text,is_anonymous boolean,status text,created_at timestamptz,asker_id uuid,asker_username text,asker_avatar_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT a.id,a.content,a.is_anonymous,a.status,a.created_at,
    CASE WHEN a.is_anonymous THEN NULL ELSE a.asker_id END,
    CASE WHEN a.is_anonymous THEN NULL ELSE p.username END,
    CASE WHEN a.is_anonymous THEN NULL ELSE p.avatar_url END
  FROM public.asks a LEFT JOIN public.profiles p ON p.id=a.asker_id
  WHERE a.recipient_id=auth.uid() AND a.status='PENDING' AND public.users_can_interact(a.asker_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.ask_sender_blocks sb
      WHERE sb.recipient_id = auth.uid() AND sb.blocked_sender_id = a.asker_id
    )
    AND (p_ask_ids IS NULL OR a.id=ANY(p_ask_ids))
  ORDER BY a.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.get_inbox_asks(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_inbox_asks(uuid[]) TO authenticated;

DROP FUNCTION IF EXISTS public.get_ask_profile(text);
CREATE FUNCTION public.get_ask_profile(p_username text)
RETURNS TABLE(
  id uuid,
  username text,
  avatar_url text,
  allow_anonymous_asks boolean,
  ask_permission text,
  ask_prompt text,
  can_ask boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT
    p.id,
    p.username,
    p.avatar_url,
    p.allow_anonymous_asks,
    p.ask_permission,
    p.ask_prompt,
    (
      auth.uid() IS NOT NULL
      AND auth.uid() <> p.id
      AND public.users_can_interact(p.id)
      AND NOT EXISTS (
        SELECT 1 FROM public.ask_sender_blocks sb
        WHERE sb.recipient_id = p.id AND sb.blocked_sender_id = auth.uid()
      )
      AND (
        p.ask_permission = 'everyone'
        OR (p.ask_permission = 'followers' AND EXISTS (
          SELECT 1 FROM public.follows f WHERE f.follower_id = auth.uid() AND f.following_id = p.id
        ))
        OR (p.ask_permission = 'mutuals' AND EXISTS (
          SELECT 1 FROM public.follows f1 WHERE f1.follower_id = auth.uid() AND f1.following_id = p.id
        ) AND EXISTS (
          SELECT 1 FROM public.follows f2 WHERE f2.follower_id = p.id AND f2.following_id = auth.uid()
        ))
      )
    ) AS can_ask
  FROM public.profiles p
  WHERE p.username = p_username
    AND NOT p.is_banned
    AND (auth.uid() IS NULL OR public.users_can_interact(p.id));
$$;
REVOKE ALL ON FUNCTION public.get_ask_profile(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_ask_profile(text) TO anon, authenticated;

-- Anonymous-preserving block & optional report RPC (never returns asker_id)
CREATE OR REPLACE FUNCTION public.block_anonymous_asker(
  p_ask_id UUID,
  p_report_reason TEXT DEFAULT NULL,
  p_report_details TEXT DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ask public.asks%ROWTYPE;
  v_reason TEXT := nullif(btrim(p_report_reason), '');
  v_details TEXT := nullif(btrim(p_report_details), '');
  v_reported BOOLEAN := false;
BEGIN
  IF NOT public.users_can_interact(v_uid) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ask FROM public.asks
  WHERE id = p_ask_id AND recipient_id = v_uid
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Question unavailable' USING ERRCODE = '42501';
  END IF;

  IF v_ask.asker_id = v_uid THEN
    UPDATE public.asks SET status = 'REJECTED' WHERE id = v_ask.id AND status = 'PENDING';
    RETURN jsonb_build_object('blocked', false, 'reported', false);
  END IF;

  INSERT INTO public.ask_sender_blocks (recipient_id, blocked_sender_id, source_ask_id, source_preview)
  VALUES (v_uid, v_ask.asker_id, v_ask.id, left(v_ask.content, 80))
  ON CONFLICT (recipient_id, blocked_sender_id) DO NOTHING;

  UPDATE public.asks
  SET status = 'REJECTED'
  WHERE recipient_id = v_uid AND asker_id = v_ask.asker_id AND status = 'PENDING';

  IF v_reason IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.reports
      WHERE reporter_id = v_uid AND target_type = 'ask' AND target_id = v_ask.id AND status = 'pending'
    ) THEN
      INSERT INTO public.reports (reporter_id, target_type, target_id, reason, details)
      VALUES (v_uid, 'ask', v_ask.id, left(v_reason, 200), left(v_details, 1000));
      v_reported := true;
    END IF;
  END IF;

  RETURN jsonb_build_object('blocked', true, 'reported', v_reported);
END;
$$;
REVOKE ALL ON FUNCTION public.block_anonymous_asker(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_anonymous_asker(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_ask_blocks()
RETURNS TABLE(id UUID, source_ask_id UUID, source_preview TEXT, created_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT sb.id, sb.source_ask_id, sb.source_preview, sb.created_at
  FROM public.ask_sender_blocks sb
  WHERE sb.recipient_id = auth.uid()
    AND public.users_can_interact(auth.uid())
  ORDER BY sb.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.get_ask_blocks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_ask_blocks() TO authenticated;

CREATE OR REPLACE FUNCTION public.unblock_anonymous_asker(p_block_id UUID) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.users_can_interact(auth.uid()) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.ask_sender_blocks
  WHERE recipient_id = auth.uid() AND (id = p_block_id OR source_ask_id = p_block_id);
END;
$$;
REVOKE ALL ON FUNCTION public.unblock_anonymous_asker(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unblock_anonymous_asker(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_inbox_history(
  p_status TEXT,
  p_limit INTEGER DEFAULT 30,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE(
  id UUID,
  content TEXT,
  is_anonymous BOOLEAN,
  status TEXT,
  post_id UUID,
  created_at TIMESTAMPTZ,
  asker_id UUID,
  asker_username TEXT,
  asker_avatar_url TEXT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_limit INTEGER := GREATEST(1, LEAST(p_limit, 50));
  v_offset INTEGER := GREATEST(0, p_offset);
BEGIN
  IF NOT public.users_can_interact(v_uid) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('ANSWERED', 'REJECTED') THEN
    RAISE EXCEPTION 'Invalid ask status' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    a.id,
    a.content,
    a.is_anonymous,
    a.status,
    a.post_id,
    a.created_at,
    CASE WHEN a.is_anonymous THEN NULL ELSE a.asker_id END,
    CASE WHEN a.is_anonymous THEN NULL ELSE p.username END,
    CASE WHEN a.is_anonymous THEN NULL ELSE p.avatar_url END
  FROM public.asks a
  LEFT JOIN public.profiles p ON p.id = a.asker_id
  WHERE a.recipient_id = v_uid
    AND a.status = p_status
    AND (p_status <> 'REJECTED' OR NOT EXISTS (
      SELECT 1 FROM public.ask_sender_blocks sb
      WHERE sb.recipient_id = v_uid AND sb.blocked_sender_id = a.asker_id
    ))
    AND (p_status <> 'ANSWERED' OR a.post_id IS NULL OR public.post_is_visible(a.post_id))
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;
REVOKE ALL ON FUNCTION public.get_inbox_history(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_inbox_history(TEXT, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.restore_ask(p_id UUID) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id UUID;
BEGIN
  IF NOT public.users_can_interact(auth.uid()) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  UPDATE public.asks
  SET status = 'PENDING'
  WHERE id = p_id AND recipient_id = auth.uid() AND status = 'REJECTED'
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Question unavailable' USING ERRCODE = '42501';
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.restore_ask(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_ask(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_sent_asks(p_limit INTEGER DEFAULT 30, p_offset INTEGER DEFAULT 0)
RETURNS TABLE(
  id UUID,
  recipient_id UUID,
  recipient_username TEXT,
  recipient_avatar_url TEXT,
  content TEXT,
  is_anonymous BOOLEAN,
  status TEXT,
  post_id UUID,
  created_at TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT
    a.id,
    a.recipient_id,
    p.username AS recipient_username,
    p.avatar_url AS recipient_avatar_url,
    a.content,
    a.is_anonymous,
    a.status,
    CASE WHEN a.status = 'ANSWERED' AND a.post_id IS NOT NULL AND public.post_is_visible(a.post_id) THEN a.post_id ELSE NULL END AS post_id,
    a.created_at
  FROM public.asks a
  JOIN public.profiles p ON p.id = a.recipient_id
  WHERE a.asker_id = auth.uid()
    AND a.recipient_id <> auth.uid()
    AND public.users_can_interact(a.recipient_id)
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT GREATEST(1, LEAST(p_limit, 50))
  OFFSET GREATEST(0, p_offset);
$$;
REVOKE ALL ON FUNCTION public.get_sent_asks(INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sent_asks(INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.retract_ask(p_id UUID) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id UUID;
BEGIN
  IF NOT public.users_can_interact(auth.uid()) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.asks
  WHERE id = p_id AND asker_id = auth.uid() AND recipient_id <> auth.uid() AND status = 'PENDING'
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Question unavailable or already processed' USING ERRCODE = '42501';
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.retract_ask(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retract_ask(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_profile_qa_post_ids(
  p_profile_id UUID,
  p_limit INTEGER DEFAULT 20,
  p_before_time TIMESTAMPTZ DEFAULT NULL,
  p_before_id UUID DEFAULT NULL
)
RETURNS TABLE(id UUID, created_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT p.id, p.created_at
  FROM public.posts p
  WHERE p.author_id = p_profile_id
    AND EXISTS (
      SELECT 1 FROM public.answered_asks aa WHERE aa.post_id = p.id
    )
    AND ((p_before_time IS NULL AND p_before_id IS NULL) OR (p.created_at, p.id) < (p_before_time, p_before_id))
  ORDER BY p.created_at DESC, p.id DESC
  LIMIT GREATEST(1, LEAST(p_limit, 50));
$$;
REVOKE ALL ON FUNCTION public.get_profile_qa_post_ids(UUID, INTEGER, TIMESTAMPTZ, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_profile_qa_post_ids(UUID, INTEGER, TIMESTAMPTZ, UUID) TO authenticated;
