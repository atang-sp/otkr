-- Records written before discovery locations were moved out of public tables.
SET session_replication_role = replica;
INSERT INTO auth.users(id) VALUES
  ('70000000-0000-4000-8000-000000000001'),
  ('70000000-0000-4000-8000-000000000002'),
  ('70000000-0000-4000-8000-000000000003'),
  ('70000000-0000-4000-8000-000000000004');
INSERT INTO public.profiles(id,username,location_region,location_visibility) VALUES
  ('70000000-0000-4000-8000-000000000001','geo_viewer','Test City','precise'),
  ('70000000-0000-4000-8000-000000000002','geo_legacy','Test City','precise'),
  ('70000000-0000-4000-8000-000000000003','geo_city','Other City','city_only'),
  ('70000000-0000-4000-8000-000000000004','geo_hidden','Hidden City','hidden');
SET session_replication_role = origin;
UPDATE public.profiles SET latitude=20, longitude=20 WHERE username IN ('geo_legacy','geo_city','geo_hidden');
INSERT INTO public.showcase_profiles(source_user_id,source_username,username,latitude,longitude)
VALUES ('geo-forum','geo_forum','geo_forum',20,20);
