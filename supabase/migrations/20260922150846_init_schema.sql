-- 1. Add is_banned to profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Update handle_new_user trigger
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  desired_username TEXT;
  final_username TEXT;
  passed_invite_code TEXT;
  valid_invite RECORD;
BEGIN
  passed_invite_code := NULLIF(TRIM(NEW.raw_user_meta_data->>'invite_code'), '');

  -- 严格邀请制：除了特定的管理员后门，其余必须有邀请码
  IF passed_invite_code IS NULL THEN
    RAISE EXCEPTION 'Invite code is required to register.';
  END IF;

  -- 验证邀请码并锁定行
  SELECT invite.* INTO valid_invite FROM public.invites invite
  WHERE invite.code = UPPER(passed_invite_code)
    AND invite.used_by IS NULL
    AND (
      invite.created_by IS NULL OR EXISTS (
        SELECT 1 FROM public.profiles inviter
        WHERE inviter.id = invite.created_by AND inviter.is_banned = FALSE
      )
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or already used invite code.';
  END IF;

  desired_username := NULLIF(TRIM(NEW.raw_user_meta_data->>'username'), '');
  IF desired_username IS NULL THEN
    desired_username := SPLIT_PART(NEW.email, '@', 1);
  END IF;

  -- 避免重名冲突
  final_username := desired_username;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE username = final_username) THEN
    final_username := desired_username || '_' || SUBSTRING(MD5(RANDOM()::TEXT) FROM 1 FOR 4);
  END IF;

  -- 创建 Profile
  INSERT INTO public.profiles (id, username, invited_by)
  VALUES (
    NEW.id,
    final_username,
    valid_invite.created_by
  )
  ON CONFLICT (id) DO UPDATE
    SET username = EXCLUDED.username,
        invited_by = COALESCE(EXCLUDED.invited_by, public.profiles.invited_by);

  -- 核销邀请码
  UPDATE public.invites
  SET used_by = NEW.id, used_at = NOW()
  WHERE id = valid_invite.id;

  RETURN NEW;
END;
$$;

-- 确保 trigger 挂载正确
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- 3. Add chained ban function
CREATE OR REPLACE FUNCTION public.ban_user_and_downstream(target_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  WITH RECURSIVE downstream AS (
    SELECT id FROM public.profiles WHERE id = target_user_id
    UNION
    SELECT p.id FROM public.profiles p
    INNER JOIN downstream d ON p.invited_by = d.id
  )
  UPDATE public.profiles
  SET is_banned = TRUE
  WHERE id IN (SELECT id FROM downstream);
END;
$$;

REVOKE ALL ON FUNCTION public.ban_user_and_downstream(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ban_user_and_downstream(UUID) TO service_role;

-- 4. Seed invite code creation function (optional, but good for testing)
CREATE OR REPLACE FUNCTION public.generate_invite_code()
RETURNS TEXT
LANGUAGE sql
AS $$
  SELECT UPPER(SUBSTRING(MD5(RANDOM()::TEXT || CLOCK_TIMESTAMP()::TEXT) FROM 1 FOR 12));
$$;

INSERT INTO public.invites (code, created_by)
VALUES ('MASTER01', NULL)
ON CONFLICT (code) DO NOTHING;

-- 5. R2 image variants and comments (both are already used by the app)
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS compressed_image_url TEXT;

CREATE TABLE IF NOT EXISTS public.comments (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  post_id       UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content       TEXT NOT NULL CHECK (CHAR_LENGTH(content) BETWEEN 1 AND 500),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS posts_created_at_idx
  ON public.posts (created_at DESC);
CREATE INDEX IF NOT EXISTS comments_post_created_at_idx
  ON public.comments (post_id, created_at);
CREATE INDEX IF NOT EXISTS likes_user_id_idx
  ON public.likes (user_id);
CREATE INDEX IF NOT EXISTS follows_follower_id_idx
  ON public.follows (follower_id);
CREATE INDEX IF NOT EXISTS profiles_invited_by_idx
  ON public.profiles (invited_by);

ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Comments are viewable by everyone" ON public.comments;
CREATE POLICY "Comments are viewable by everyone"
  ON public.comments FOR SELECT
  TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS "Users can insert own comments" ON public.comments;
CREATE POLICY "Users can insert own comments"
  ON public.comments FOR INSERT
  TO authenticated WITH CHECK (
    auth.uid() = author_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  );

DROP POLICY IF EXISTS "Users can delete own comments" ON public.comments;
CREATE POLICY "Users can delete own comments"
  ON public.comments FOR DELETE
  TO authenticated USING (
    auth.uid() = author_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  );

-- 6. Keep invite codes private. Anonymous callers can only receive a boolean.
CREATE OR REPLACE FUNCTION public.check_invite_code(code_input TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.invites
    WHERE code = UPPER(TRIM(code_input))
      AND used_by IS NULL
      AND (
        created_by IS NULL OR EXISTS (
          SELECT 1 FROM public.profiles inviter
          WHERE inviter.id = invites.created_by AND inviter.is_banned = FALSE
        )
      )
  );
END;
$$;

DROP POLICY IF EXISTS "Allow public to verify unused invites" ON public.invites;
DROP POLICY IF EXISTS "Users can claim unused invite" ON public.invites;
REVOKE ALL ON FUNCTION public.check_invite_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_invite_code(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_invite_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  current_user_id UUID := auth.uid();
  new_code TEXT;
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(current_user_id::TEXT));

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = current_user_id AND is_banned = FALSE
  ) THEN
    RAISE EXCEPTION 'This account has been suspended.';
  END IF;

  IF (
    SELECT COUNT(*) FROM public.invites
    WHERE created_by = current_user_id AND used_by IS NULL
  ) >= 3 THEN
    RAISE EXCEPTION 'You already have 3 unused invite codes.';
  END IF;

  LOOP
    new_code := public.generate_invite_code();
    BEGIN
      INSERT INTO public.invites (code, created_by)
      VALUES (new_code, current_user_id);
      RETURN new_code;
    EXCEPTION WHEN unique_violation THEN
      -- Retry a collision.
    END;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.create_invite_code() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_invite_code() TO authenticated;

-- 7. Banned users cannot mutate community data or unban themselves.
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (username, avatar_url, bio) ON public.profiles TO authenticated;

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated USING (
    auth.uid() = id AND is_banned = FALSE
  ) WITH CHECK (
    auth.uid() = id AND is_banned = FALSE
  );

DROP POLICY IF EXISTS "Users can insert own posts" ON public.posts;
CREATE POLICY "Users can insert own posts"
  ON public.posts FOR INSERT
  TO authenticated WITH CHECK (
    auth.uid() = author_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  );

DROP POLICY IF EXISTS "Users can delete own posts" ON public.posts;
CREATE POLICY "Users can delete own posts"
  ON public.posts FOR DELETE
  TO authenticated USING (
    auth.uid() = author_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  );

DROP POLICY IF EXISTS "Users can create invites" ON public.invites;
CREATE POLICY "Users can create invites"
  ON public.invites FOR INSERT
  TO authenticated WITH CHECK (
    auth.uid() = created_by
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  );

DROP POLICY IF EXISTS "Users can manage own likes" ON public.likes;
CREATE POLICY "Users can manage own likes"
  ON public.likes FOR ALL
  TO authenticated USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  ) WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  );

DROP POLICY IF EXISTS "Users can manage own follows" ON public.follows;
CREATE POLICY "Users can manage own follows"
  ON public.follows FOR ALL
  TO authenticated USING (
    auth.uid() = follower_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  ) WITH CHECK (
    auth.uid() = follower_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  );
