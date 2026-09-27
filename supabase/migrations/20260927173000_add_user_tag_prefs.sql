CREATE TYPE public.tag_action AS ENUM ('mute', 'blur');

CREATE TABLE public.user_tag_prefs (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tag           TEXT NOT NULL,
  action        public.tag_action NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, tag)
);

CREATE INDEX user_tag_prefs_user_id_action_idx ON public.user_tag_prefs (user_id, action);

ALTER TABLE public.user_tag_prefs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own tag prefs"
  ON public.user_tag_prefs FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "Users can manage own tag prefs"
  ON public.user_tag_prefs FOR ALL
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
