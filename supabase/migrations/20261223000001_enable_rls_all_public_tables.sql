-- Fix Supabase advisor `rls_disabled_in_public`.
-- Enables RLS on every ordinary/partitioned table in `public` that lacks it.
-- Tables with no policies become deny-all for anon/authenticated (service_role bypasses RLS).
-- Idempotent; also covers tables created manually outside migrations.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT n.nspname, c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND NOT c.relrowsecurity
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e') -- skip extension-owned tables (e.g. postgis spatial_ref_sys)
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', r.nspname, r.relname);
    RAISE NOTICE 'Enabled RLS on %.%', r.nspname, r.relname;
  END LOOP;
END $$;
