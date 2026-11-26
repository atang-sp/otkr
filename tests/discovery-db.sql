BEGIN;
SET LOCAL search_path = public, extensions;
SELECT assert_true(
  (SELECT count(*)=1 FROM discovery_private.profile_locations WHERE profile_id::text LIKE '70000000-%'),
  'legacy precise location survives migration and other modes discard stored GPS'
);
SELECT assert_true(
  (SELECT ST_Distance(geo, ST_SetSRID(ST_MakePoint(20,20),4326)::geography) BETWEEN 199 AND 401
   FROM discovery_private.profile_locations WHERE profile_id='70000000-0000-4000-8000-000000000002'),
  'migrated GPS is offset even when the old client stored its original location'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
SELECT assert_true(
  (SELECT latitude IS NULL AND longitude IS NULL AND location_updated_at IS NULL FROM profiles WHERE username='geo_legacy'),
  'existing profile query exposes no stored GPS or timestamp'
);
SELECT assert_true(
  (SELECT latitude IS NULL AND longitude IS NULL FROM showcase_profiles WHERE username='geo_forum'),
  'existing showcase query exposes no stored GPS'
);
SELECT assert_true(
  NOT has_schema_privilege(current_user, 'discovery_private', 'USAGE'),
  'authenticated cannot read either private location table'
);
SELECT assert_true(
  (SELECT count(*)=1 FROM search_profiles('geo_legacy') WHERE username='geo_legacy'),
  'profile search can use pg_trgm outside public'
);
SELECT assert_true(
  (SELECT count(*)=1 FROM discover_nearby(20,20,10000) WHERE username='geo_legacy' AND distance_m=500),
  'precise discovery returns a distance band'
);
SELECT assert_true(
  (SELECT count(*)=1 FROM discover_nearby(0,0) WHERE username='geo_legacy'),
  'default discovery has no radius cap'
);
SELECT assert_true(
  (SELECT count(*)=0 FROM discover_nearby(0,0,10000) WHERE username='geo_legacy'),
  'explicit radius excludes distant GPS profiles'
);
SELECT assert_true(
  (SELECT count(*)=1 FROM discover_nearby(0,0,10000,'Other City') WHERE username='geo_city' AND distance_m IS NULL),
  'city-only profile exposes region without GPS radius or distance'
);
SELECT assert_true(
  (SELECT count(*)=0 FROM discover_nearby(20,20,NULL,'Hidden City') WHERE username='geo_hidden'),
  'hidden profile is excluded even for unlimited discovery'
);
SELECT assert_true(
  (SELECT count(*)=1 FROM discover_nearby_showcase(0,0,NULL) WHERE username='geo_forum'),
  'unlimited showcase discovery preserves migrated locations'
);
SELECT assert_true(
  (SELECT count(*)=0 FROM discover_nearby_showcase(0,0,10000) WHERE username='geo_forum'),
  'showcase discovery honors explicit radius'
);

SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000002',true);
UPDATE profiles SET location_visibility='hidden' WHERE id=auth.uid();
-- A client that started fetching before the privacy change may still send a write.
UPDATE profiles SET latitude=0, longitude=0 WHERE id=auth.uid();
SELECT assert_true(
  (SELECT count(*)=1 FROM discover_nearby_showcase(0,0,10000) WHERE username='geo_forum' AND distance_m IS NULL),
  'hidden viewer cannot use coordinates supplied by an older client'
);
UPDATE profiles SET location_visibility='precise' WHERE id=auth.uid();
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
SELECT assert_true(
  (SELECT count(*)=1 FROM discover_nearby(0,0,10000,'Test City') WHERE username='geo_legacy' AND distance_m IS NULL),
  're-enabling GPS does not restore a hidden or previously stored location'
);

SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000002',true);
UPDATE profiles SET latitude=0, longitude=0 WHERE id=auth.uid();
UPDATE profiles SET latitude=20, longitude=20 WHERE id=auth.uid();
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
SELECT assert_true(
  (SELECT count(*)=1 FROM discover_nearby(0,0,10000) WHERE username='geo_legacy' AND distance_m=500),
  'existing coordinate write updates private discovery location without rapid resampling'
);
SELECT assert_true(
  (SELECT latitude IS NULL AND longitude IS NULL FROM profiles WHERE username='geo_legacy'),
  'public coordinates stay empty after a new GPS write'
);

SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000002',true);
UPDATE profiles SET location_visibility='city_only' WHERE id=auth.uid();
UPDATE profiles SET latitude=20, longitude=20 WHERE id=auth.uid();
RESET ROLE;
SELECT assert_true(
  NOT EXISTS (SELECT 1 FROM discovery_private.profile_locations WHERE profile_id='70000000-0000-4000-8000-000000000002'),
  'city-only mode clears stored location and rejects subsequent writes'
);

SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN
    PERFORM discover_nearby();
    RAISE EXCEPTION 'anonymous discover access accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
ROLLBACK;
