-- ============================================================
-- PostGIS spatial indexing for Discover / nearby-people
-- Phase 1: %1$I.geography column + GiST index + sync trigger
-- Phase 2: Privacy columns (location_visibility, location_updated_at)
-- Phase 3: discover_nearby RPC
-- ============================================================

-- 1. Enable PostGIS (Supabase projects have it available but not always enabled)
CREATE EXTENSION IF NOT EXISTS postgis;

DO $migration$
DECLARE
  extension_schema TEXT := (
    SELECT n.nspname FROM pg_catalog.pg_extension e
    JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'postgis'
  );
BEGIN
  EXECUTE format($ddl$
-- 2. Add geography column to profiles + backfill from existing lat/lng
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS geo %1$I.geography(Point, 4326),
  ADD COLUMN IF NOT EXISTS location_visibility TEXT NOT NULL DEFAULT 'precise',
  ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMPTZ;

UPDATE public.profiles
SET geo = %1$I.ST_SetSRID(%1$I.ST_MakePoint(longitude, latitude), 4326)::%1$I.geography,
    location_updated_at = NOW()
WHERE latitude IS NOT NULL AND longitude IS NOT NULL AND geo IS NULL;

CREATE INDEX IF NOT EXISTS profiles_geo_gist_idx ON public.profiles USING gist(geo);

-- 3. Add geography column to showcase_profiles + backfill
ALTER TABLE public.showcase_profiles
  ADD COLUMN IF NOT EXISTS geo %1$I.geography(Point, 4326);

UPDATE public.showcase_profiles
SET geo = %1$I.ST_SetSRID(%1$I.ST_MakePoint(longitude, latitude), 4326)::%1$I.geography
WHERE latitude IS NOT NULL AND longitude IS NOT NULL AND geo IS NULL;

CREATE INDEX IF NOT EXISTS showcase_geo_gist_idx ON public.showcase_profiles USING gist(geo);

-- 4. Trigger: keep geo column in sync when lat/lng change on profiles
CREATE OR REPLACE FUNCTION public.sync_profile_geo() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
    NEW.geo := %1$I.ST_SetSRID(%1$I.ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::%1$I.geography;
  ELSE
    NEW.geo := NULL;
  END IF;
  IF NEW.latitude IS DISTINCT FROM OLD.latitude OR NEW.longitude IS DISTINCT FROM OLD.longitude THEN
    NEW.location_updated_at := NOW();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_geo ON public.profiles;
CREATE TRIGGER trg_sync_profile_geo
  BEFORE INSERT OR UPDATE OF latitude, longitude ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_geo();

-- 5. Grant UPDATE on new columns to authenticated
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE(username,bio,avatar_url,role,pronouns,location_region,kinks,allow_anonymous_asks,muted_tags,push_token,latitude,longitude,location_visibility)
  ON public.profiles TO authenticated;

-- 6. Validate location_visibility values in the existing input trigger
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
  -- Validate GPS coordinates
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
  -- Validate location_visibility
  IF NEW.location_visibility IS DISTINCT FROM OLD.location_visibility THEN
    IF NEW.location_visibility NOT IN ('precise', 'city_only', 'hidden') THEN
      RAISE EXCEPTION 'Invalid location_visibility' USING ERRCODE='22023';
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- 8. discover_nearby RPC — spatial query with exclusion logic in PostgreSQL
CREATE OR REPLACE FUNCTION public.discover_nearby(
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_radius_m INTEGER DEFAULT 100000,
  p_region TEXT DEFAULT NULL,
  p_role TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 20,
  p_offset INTEGER DEFAULT 0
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
  distance_m DOUBLE PRECISION
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_viewer_id UUID := auth.uid();
  v_point %1$I.geography;
  v_limit INTEGER := GREATEST(1, LEAST(p_limit, 50));
  v_offset INTEGER := GREATEST(0, p_offset);
BEGIN
  IF v_viewer_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  IF p_lat IS NOT NULL AND p_lng IS NOT NULL THEN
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
    p.push_token,
    p.created_at,
    CASE
      WHEN v_point IS NOT NULL AND p.geo IS NOT NULL
        THEN %1$I.ST_Distance(p.geo, v_point)
      ELSE NULL
    END AS distance_m
  FROM public.profiles p
  WHERE p.id <> v_viewer_id
    AND NOT p.is_banned
    AND p.location_visibility <> 'hidden'
    -- Exclude already-followed
    AND NOT EXISTS (
      SELECT 1 FROM public.follows f
      WHERE f.follower_id = v_viewer_id AND f.following_id = p.id
    )
    -- Exclude blocked (both directions)
    AND NOT EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker_id = v_viewer_id AND b.blocked_id = p.id)
         OR (b.blocked_id = v_viewer_id AND b.blocker_id = p.id)
    )
    -- Geo-radius filter (only when viewer has coords AND profile has geo)
    AND (
      v_point IS NULL
      OR p.geo IS NULL
      OR %1$I.ST_DWithin(p.geo, v_point, p_radius_m)
    )
    -- Text filters
    AND (p_region IS NULL OR p.location_region ILIKE p_region)
    AND (p_role IS NULL OR p.role = p_role)
  ORDER BY
    CASE WHEN v_point IS NOT NULL AND p.geo IS NOT NULL
         THEN %1$I.ST_Distance(p.geo, v_point)
         ELSE 1e18
    END ASC,
    p.created_at DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.discover_nearby(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_nearby(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER) TO authenticated;

-- 9. Showcase nearby RPC — same pattern for showcase_profiles
CREATE OR REPLACE FUNCTION public.discover_nearby_showcase(
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_radius_m INTEGER DEFAULT 100000,
  p_region TEXT DEFAULT NULL,
  p_role TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 10,
  p_offset INTEGER DEFAULT 0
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
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  IF p_lat IS NOT NULL AND p_lng IS NOT NULL THEN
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
      WHEN v_point IS NOT NULL AND sc.geo IS NOT NULL
        THEN %1$I.ST_Distance(sc.geo, v_point)
      ELSE NULL
    END AS distance_m
  FROM public.showcase_profiles sc
  WHERE sc.claimed_by IS NULL
    AND (
      v_point IS NULL
      OR sc.geo IS NULL
      OR %1$I.ST_DWithin(sc.geo, v_point, p_radius_m)
    )
    AND (p_region IS NULL OR sc.location_region ILIKE p_region)
    AND (p_role IS NULL OR sc.role = p_role)
  ORDER BY
    CASE WHEN v_point IS NOT NULL AND sc.geo IS NOT NULL
         THEN %1$I.ST_Distance(sc.geo, v_point)
         ELSE 1e18
    END ASC,
    sc.created_at DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.discover_nearby_showcase(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_nearby_showcase(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER) TO authenticated;
$ddl$, extension_schema);
END;
$migration$;
