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

-- Phase 1 assertions: strict radius toggle, cooldown skips, activity band, and distinct showcase invites
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000003',true);
UPDATE profiles SET role='CityFilterTest' WHERE id=auth.uid();
SELECT touch_last_active();
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
SELECT assert_true(
  (SELECT count(*)=0 FROM discover_nearby(0,0,10000,NULL,'CityFilterTest',20,0,false) WHERE username='geo_city'),
  'strict radius without region excludes city-only accounts by default'
);
SELECT assert_true(
  (SELECT count(*)=1 FROM discover_nearby(0,0,10000,NULL,'CityFilterTest',20,0,true) WHERE username='geo_city'),
  'includeCityOnly toggle retains city-only accounts under radius filter'
);
SELECT assert_true(
  (SELECT activity_band='today' FROM discover_nearby(0,0,NULL,NULL,'CityFilterTest',20,0) WHERE username='geo_city'),
  'touch_last_active surfaces coarse today activity band'
);
SELECT skip_discover_target('profile', '70000000-0000-4000-8000-000000000003');
SELECT assert_true(
  (SELECT count(*)=0 FROM discover_nearby(0,0,NULL,NULL,'CityFilterTest',20,0) WHERE username='geo_city'),
  'skipped profile is excluded within 7-day cooldown window'
);
SELECT clear_discover_skips();
SELECT assert_true(
  (SELECT count(*)=1 FROM discover_nearby(0,0,NULL,NULL,'CityFilterTest',20,0) WHERE username='geo_city'),
  'clearing discover skips restores skipped profiles'
);

SELECT skip_discover_target('profile', '70000000-0000-4000-8000-000000000003');
SELECT unskip_discover_target('profile', '70000000-0000-4000-8000-000000000003');
SELECT assert_true(
  (SELECT count(*)=1 FROM discover_nearby(0,0,NULL,NULL,'CityFilterTest',20,0) WHERE username='geo_city'),
  'unskip_discover_target restores individual skipped profile'
);

RESET ROLE;
UPDATE profiles SET kinks = ARRAY['Bondage', 'Cane'] WHERE id = '70000000-0000-4000-8000-000000000003';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
SELECT assert_true(
  (SELECT count(*)=1 FROM discover_nearby(0,0,NULL,NULL,'CityFilterTest',20,0,true,'{}'::uuid[],'bondage') WHERE username='geo_city'),
  'discover_nearby p_kink filters case-insensitively by preference tag'
);
SELECT assert_true(
  (SELECT count(*)=0 FROM discover_nearby(0,0,NULL,NULL,'CityFilterTest',20,0,true,'{}'::uuid[],'nonexistent_kink')),
  'discover_nearby p_kink excludes non-matching profiles'
);
SELECT assert_true(
  (SELECT (get_discover_filter_options()->'kinks') ? 'Bondage' AND (get_discover_filter_options()->'roles') ? 'CityFilterTest'),
  'get_discover_filter_options returns visible roles and kinks'
);

RESET ROLE;
INSERT INTO public.showcase_profiles(id, source, source_user_id, source_username, username)
VALUES
  ('71000000-0000-4000-8000-000000000001', 'discourse', 's1', 'forum_s1', 'forum_s1'),
  ('71000000-0000-4000-8000-000000000002', 'discourse', 's2', 'forum_s2', 'forum_s2'),
  ('71000000-0000-4000-8000-000000000003', 'discourse', 's3', 'forum_s3', 'forum_s3');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
DO $$ DECLARE v1 jsonb; v2 jsonb; v3 jsonb;
BEGIN
  v1 := allocate_showcase_invite('71000000-0000-4000-8000-000000000001');
  v2 := allocate_showcase_invite('71000000-0000-4000-8000-000000000002');
  v3 := allocate_showcase_invite('71000000-0000-4000-8000-000000000003');
  PERFORM assert_true(v1->>'code' IS NOT NULL AND v2->>'code' IS NOT NULL AND v1->>'code' <> v2->>'code', 'distinct showcase targets receive distinct invite codes');
  PERFORM assert_true(v3->>'status' = 'all_allocated' AND v3->>'code' IS NULL, 'third showcase reports all_allocated instead of duplicating a code');
  PERFORM assert_true((allocate_showcase_invite('71000000-0000-4000-8000-000000000001'))->>'code' = v1->>'code', 're-inviting same showcase returns its allocated code');
END $$;

SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN
    PERFORM discover_nearby();
    RAISE EXCEPTION 'anonymous discover access accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
ROLLBACK;
