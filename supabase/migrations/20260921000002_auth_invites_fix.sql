-- ============================================================
-- Migration: Fix invites verification, claiming & profile creation
-- ============================================================

-- 1. 更新 handle_new_user 函数，优先使用 user metadata 中的 username 与 invited_by，并做重名兜底
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  desired_username TEXT;
  final_username TEXT;
BEGIN
  desired_username := NULLIF(TRIM(NEW.raw_user_meta_data->>'username'), '');
  IF desired_username IS NULL THEN
    desired_username := SPLIT_PART(NEW.email, '@', 1);
  END IF;

  final_username := desired_username;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE username = final_username) THEN
    final_username := desired_username || '_' || SUBSTRING(MD5(RANDOM()::TEXT) FROM 1 FOR 4);
  END IF;

  INSERT INTO public.profiles (id, username, invited_by)
  VALUES (
    NEW.id,
    final_username,
    NULLIF(NEW.raw_user_meta_data->>'invited_by', '')::UUID
  )
  ON CONFLICT (id) DO UPDATE
    SET username = EXCLUDED.username,
        invited_by = COALESCE(EXCLUDED.invited_by, public.profiles.invited_by);

  RETURN NEW;
END;
$$;

-- 2. 允许系统种子邀请码的 created_by 为 NULL（解决冷启动首位用户“鸡生蛋蛋生鸡”问题）
ALTER TABLE public.invites ALTER COLUMN created_by DROP NOT NULL;

-- 3. 添加未登录用户校验邀请码函数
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
  );
END;
$$;

-- 4. RLS 策略补充：允许公开查询未被使用的邀请码，允许登录用户标记已使用
DROP POLICY IF EXISTS "Allow public to verify unused invites" ON public.invites;
CREATE POLICY "Allow public to verify unused invites"
  ON public.invites FOR SELECT
  TO anon, authenticated
  USING (used_by IS NULL);

DROP POLICY IF EXISTS "Users can claim unused invite" ON public.invites;
CREATE POLICY "Users can claim unused invite"
  ON public.invites FOR UPDATE
  TO authenticated
  USING (used_by IS NULL)
  WITH CHECK (used_by = auth.uid());

-- 5. 允许公开核验用户名是否存在
DROP POLICY IF EXISTS "Allow public to view usernames" ON public.profiles;
CREATE POLICY "Allow public to view usernames"
  ON public.profiles FOR SELECT
  TO anon, authenticated
  USING (true);

-- 6. 预先插入一枚冷启动初始种子邀请码（供首次体验注册）
INSERT INTO public.invites (code, created_by)
VALUES ('OTKR2026', NULL)
ON CONFLICT (code) DO NOTHING;
