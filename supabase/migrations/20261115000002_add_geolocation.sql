-- ============================================================
-- GPS geolocation for Discover / nearby-people feature
-- ============================================================

ALTER TABLE public.profiles
ADD COLUMN latitude DOUBLE PRECISION,
ADD COLUMN longitude DOUBLE PRECISION;

COMMENT ON COLUMN public.profiles.latitude  IS 'GPS latitude  (-90 to 90), set by device when user opens Discover';
COMMENT ON COLUMN public.profiles.longitude IS 'GPS longitude (-180 to 180), set by device when user opens Discover';

-- Allow authenticated users to update their own coordinates.
-- (Existing REVOKE + column-level GRANT pattern from 20261003000002.)
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE(username,bio,avatar_url,role,pronouns,location_region,kinks,allow_anonymous_asks,muted_tags,push_token,latitude,longitude)
  ON public.profiles TO authenticated;

-- Extend the existing profile-input trigger to validate coordinates.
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
  RETURN NEW;
END $$;
