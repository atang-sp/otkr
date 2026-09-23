-- One-time reconstruction of migration tracking for the existing production DB.
-- This records a verified final state, not proof that each historical file ran.
-- See supabase/MIGRATIONS.md before executing.
BEGIN;

DO $$
DECLARE
  expected_tables text[] := ARRAY['comments','follows','invites','likes','posts','profiles'];
  actual_tables text[];
BEGIN
  SELECT array_agg(c.relname ORDER BY c.relname) INTO actual_tables
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r';
  IF actual_tables IS DISTINCT FROM expected_tables THEN
    RAISE EXCEPTION 'Public table inventory changed';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public') <> 36 THEN
    RAISE EXCEPTION 'Public column inventory changed';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public') <> 14
     OR (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
         AND policyname IN ('Allow authenticated uploads to posts bucket',
                            'Allow public read access on posts bucket',
                            'Allow users to delete own posts storage')) <> 3 THEN
    RAISE EXCEPTION 'Policy inventory changed';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = ANY(expected_tables) AND NOT c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'A public table has RLS disabled';
  END IF;
  IF (SELECT count(*) FROM pg_policies
      WHERE schemaname = 'public' AND tablename IN ('profiles','posts','comments','likes','follows')
        AND cmd = 'SELECT' AND roles @> ARRAY['anon']::name[]) > 0 THEN
    RAISE EXCEPTION 'Anonymous content read policy present';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'posts' AND public) THEN
    RAISE EXCEPTION 'Expected public image bucket missing';
  END IF;
  IF (SELECT count(*) FROM public.invites WHERE code IN ('OTKR2026','MASTER01')
        AND created_by IS NULL AND used_by IS NULL) <> 2 THEN
    RAISE EXCEPTION 'Public seed invitation state changed';
  END IF;
END;
$$;

CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text PRIMARY KEY,
  statements text[],
  name text
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations) THEN
    RAISE EXCEPTION 'Migration history already exists; review it instead of baselining';
  END IF;
END;
$$;

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES
  ('20260921000001', 'initial_schema'),
  ('20260921000002', 'auth_invites_fix'),
  ('20260922000001', 'posts_storage_and_feed'),
  ('20260922150846', 'init_schema'),
  ('20260923000001', 'require_login_for_content');

COMMIT;
