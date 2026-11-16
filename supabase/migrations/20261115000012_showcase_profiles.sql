-- ============================================================
-- Showcase profiles: imported from external platforms (e.g. Discourse forum)
-- for cold-start display on the Discover page.
-- These are NOT real otkr accounts — no auth.users FK.
-- ============================================================

CREATE TABLE public.showcase_profiles (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  source          TEXT NOT NULL DEFAULT 'discourse',
  source_user_id  TEXT NOT NULL,
  source_username TEXT NOT NULL,
  username        TEXT NOT NULL,
  avatar_url      TEXT,
  bio             TEXT,
  role            TEXT,
  kinks           TEXT[] DEFAULT '{}',
  location_region TEXT,
  latitude        DOUBLE PRECISION,
  longitude       DOUBLE PRECISION,
  claimed_by      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(source, source_user_id)
);

ALTER TABLE public.showcase_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Showcase profiles are viewable by authenticated users"
  ON public.showcase_profiles FOR SELECT
  TO authenticated USING (TRUE);

-- Only service-role or admin can insert/update/delete (via scripts).
-- No INSERT/UPDATE/DELETE policies for authenticated — writes happen
-- through the service-role key in the import script.

-- Claim RPC: lets authenticated user claim a showcase profile by source username.
CREATE OR REPLACE FUNCTION public.claim_showcase_profile(
  p_source TEXT,
  p_source_username TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_showcase_id UUID;
BEGIN
  SELECT id INTO v_showcase_id
    FROM showcase_profiles
   WHERE source = p_source
     AND source_username = p_source_username
     AND claimed_by IS NULL
   FOR UPDATE SKIP LOCKED;

  IF v_showcase_id IS NULL THEN
    RETURN FALSE;
  END IF;

  UPDATE showcase_profiles
     SET claimed_by = auth.uid()
   WHERE id = v_showcase_id;

  RETURN TRUE;
END;
$$;
