-- Move discovery locations out of public profile rows. Keep latitude and
-- longitude as write-only inputs for clients that already update profiles.
CREATE SCHEMA discovery_private;
REVOKE ALL ON SCHEMA discovery_private FROM PUBLIC, anon, authenticated;

DO $migration$
DECLARE
  extension_schema TEXT := (
    SELECT n.nspname FROM pg_catalog.pg_extension e
    JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'postgis'
  );
BEGIN
  EXECUTE format($ddl$
CREATE TABLE discovery_private.profile_locations (
  profile_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE
    DEFERRABLE INITIALLY DEFERRED,
  geo %1$I.geography(Point, 4326) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE discovery_private.showcase_locations (
  profile_id UUID PRIMARY KEY REFERENCES public.showcase_profiles(id) ON DELETE CASCADE,
  geo %1$I.geography(Point, 4326) NOT NULL
);
CREATE INDEX profile_locations_geo_idx ON discovery_private.profile_locations USING gist(geo);
CREATE INDEX showcase_locations_geo_idx ON discovery_private.showcase_locations USING gist(geo);
ALTER TABLE discovery_private.profile_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE discovery_private.showcase_locations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA discovery_private FROM PUBLIC, anon, authenticated;

INSERT INTO discovery_private.profile_locations (profile_id, geo, updated_at)
SELECT id, %1$I.ST_Project(geo, 200 + random() * 200, random() * 2 * pi()),
       coalesce(location_updated_at, NOW())
FROM public.profiles
WHERE location_visibility = 'precise' AND NOT is_banned AND geo IS NOT NULL;

INSERT INTO discovery_private.showcase_locations (profile_id, geo)
SELECT id, coalesce(geo, %1$I.ST_SetSRID(%1$I.ST_MakePoint(longitude, latitude), 4326)::%1$I.geography)
FROM public.showcase_profiles
WHERE geo IS NOT NULL OR (latitude IS NOT NULL AND longitude IS NOT NULL);

DROP TRIGGER trg_sync_profile_geo ON public.profiles;
UPDATE public.profiles SET latitude = NULL, longitude = NULL, location_updated_at = NULL
WHERE latitude IS NOT NULL OR longitude IS NOT NULL OR location_updated_at IS NOT NULL;
UPDATE public.showcase_profiles SET latitude = NULL, longitude = NULL
WHERE latitude IS NOT NULL OR longitude IS NOT NULL;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_location_inputs_not_stored CHECK (
    latitude IS NULL AND longitude IS NULL AND location_updated_at IS NULL
  );
ALTER TABLE public.showcase_profiles
  ADD CONSTRAINT showcase_coordinates_not_public CHECK (latitude IS NULL AND longitude IS NULL);
COMMENT ON COLUMN public.profiles.latitude IS 'Legacy GPS write input. The public value is always null.';
COMMENT ON COLUMN public.profiles.longitude IS 'Legacy GPS write input. The public value is always null.';

CREATE OR REPLACE FUNCTION public.sync_profile_geo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.location_visibility <> 'precise' OR NEW.is_banned THEN
    DELETE FROM discovery_private.profile_locations WHERE profile_id = NEW.id;
  ELSIF NEW.latitude IS NOT NULL OR NEW.longitude IS NOT NULL THEN
    IF NEW.latitude IS NULL OR NEW.longitude IS NULL
       OR NEW.latitude NOT BETWEEN -90 AND 90 OR NEW.longitude NOT BETWEEN -180 AND 180 THEN
      RAISE EXCEPTION 'Invalid location coordinates' USING ERRCODE = '22023';
    END IF;
    -- Older clients can send unmodified GPS coordinates.
    INSERT INTO discovery_private.profile_locations AS saved (profile_id, geo)
    VALUES (NEW.id, %1$I.ST_Project(
      %1$I.ST_SetSRID(%1$I.ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::%1$I.geography,
      200 + random() * 200,
      random() * 2 * pi()
    ))
    ON CONFLICT (profile_id) DO UPDATE SET geo = EXCLUDED.geo, updated_at = EXCLUDED.updated_at
    WHERE saved.updated_at <= EXCLUDED.updated_at - INTERVAL '10 minutes';
  END IF;

  NEW.latitude := NULL;
  NEW.longitude := NULL;
  NEW.location_updated_at := NULL;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_profile_geo() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_sync_profile_geo
  BEFORE INSERT OR UPDATE OF latitude, longitude, location_visibility, is_banned ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_geo();

-- Keep the existing RPC signature and response columns for installed clients.
-- Return distances in the same bands the discovery cards already display.
CREATE OR REPLACE FUNCTION public.discover_nearby(
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_radius_m INTEGER DEFAULT NULL,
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
    END::DOUBLE PRECISION AS distance_m
  FROM public.profiles p
  LEFT JOIN discovery_private.profile_locations location ON location.profile_id = p.id AND p.location_visibility = 'precise'
  CROSS JOIN LATERAL (SELECT %1$I.ST_Distance(location.geo, v_point) AS meters) distance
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
    -- Radius applies only when both accounts use GPS discovery.
    AND (
      v_point IS NULL
      OR p_radius_m IS NULL
      OR location.geo IS NULL
      OR %1$I.ST_DWithin(location.geo, v_point, p_radius_m)
    )
    -- Text filters
    AND (p_region IS NULL OR p.location_region ILIKE p_region)
    AND (p_role IS NULL OR p.role = p_role)
  ORDER BY
    distance.meters ASC NULLS LAST,
    p.created_at DESC,
    p.id ASC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.discover_nearby(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_nearby(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.discover_nearby_showcase(
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_radius_m INTEGER DEFAULT NULL,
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
    AND (
      v_point IS NULL
      OR p_radius_m IS NULL
      OR location.geo IS NULL
      OR %1$I.ST_DWithin(location.geo, v_point, p_radius_m)
    )
    AND (p_region IS NULL OR sc.location_region ILIKE p_region)
    AND (p_role IS NULL OR sc.role = p_role)
  ORDER BY
    distance.meters ASC NULLS LAST,
    sc.created_at DESC,
    sc.id ASC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.discover_nearby_showcase(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_nearby_showcase(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, TEXT, INTEGER, INTEGER) TO authenticated;

ALTER TABLE public.profiles DROP COLUMN geo;
ALTER TABLE public.showcase_profiles DROP COLUMN geo;
$ddl$, extension_schema);
END;
$migration$;
