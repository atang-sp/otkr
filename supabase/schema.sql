-- ============================================================
-- OTKr Database Schema
-- 在 Supabase Dashboard -> SQL Editor 里执行此文件
-- ============================================================

-- 启用 UUID 扩展（Supabase 默认已启用）
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- 1. PROFILES（用户资料，扩展 Supabase 内置的 auth.users）
-- ============================================================
CREATE TABLE public.profiles (
  id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username      TEXT UNIQUE NOT NULL,
  avatar_url    TEXT,
  bio           TEXT,
  is_premium    BOOLEAN NOT NULL DEFAULT FALSE,
  is_banned     BOOLEAN NOT NULL DEFAULT FALSE,
  invited_by    UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 新用户注册后自动创建 profile（通过 trigger）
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
  -- 此处假设所有正常注册必须带有 invite_code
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

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- ============================================================
-- 2. INVITES（邀请码，核心的"连坐机制"）
-- ============================================================
CREATE TABLE public.invites (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code          TEXT UNIQUE NOT NULL,          -- 高熵随机邀请码
  created_by    UUID REFERENCES public.profiles(id) ON DELETE CASCADE, -- 种子码可为 NULL
  used_by       UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  used_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 生成随机 12 位邀请码的函数
CREATE OR REPLACE FUNCTION public.generate_invite_code()
RETURNS TEXT
LANGUAGE sql
AS $$
  SELECT UPPER(SUBSTRING(MD5(RANDOM()::TEXT || CLOCK_TIMESTAMP()::TEXT) FROM 1 FOR 12));
$$;

-- 原子化检查配额并创建邀请码，防止并发请求绕过上限。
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
      -- Generate another code on the extremely unlikely collision.
    END;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.create_invite_code() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_invite_code() TO authenticated;

-- 校验邀请码是否有效函数（未登录用户可用）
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

REVOKE ALL ON FUNCTION public.check_invite_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_invite_code(TEXT) TO anon, authenticated;

-- 注册时只返回用户名是否可用，不公开读取用户资料。
CREATE OR REPLACE FUNCTION public.is_username_available(candidate TEXT)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER SET search_path = public
AS $$
  SELECT candidate ~ '^[a-zA-Z0-9_]{3,30}$'
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles WHERE username = candidate
    );
$$;
REVOKE ALL ON FUNCTION public.is_username_available(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_username_available(TEXT) TO anon, authenticated;

-- ============================================================
-- 3. POSTS（图片帖子，核心内容）
-- ============================================================
CREATE TABLE public.posts (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  author_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title         TEXT,                          -- 可选长文/经验贴标题
  image_url     TEXT,                          -- Cloudflare R2 / Supabase WebP 图片 URL (纯文字贴可选)
  compressed_image_url TEXT,                   -- 低流量标清版
  caption       TEXT,                          -- 内容或长文 Markdown
  tags          TEXT[] DEFAULT '{}',           -- 标签数组，如 ['spanking', 'otk', 'paddle']
  width         INTEGER,                       -- 原始宽度（瀑布流布局用）
  height        INTEGER,                       -- 原始高度（瀑布流布局用）
  is_nsfw       BOOLEAN NOT NULL DEFAULT TRUE,
  likes_count   INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 4. LIKES（点赞，防止重复点赞）
-- ============================================================
CREATE TABLE public.likes (
  post_id       UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)              -- 联合主键，天然防止重复点赞
);

-- 点赞后自动更新 posts.likes_count
CREATE OR REPLACE FUNCTION public.handle_like_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.posts SET likes_count = likes_count + 1 WHERE id = NEW.post_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.posts SET likes_count = likes_count - 1 WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER on_like_change
  AFTER INSERT OR DELETE ON public.likes
  FOR EACH ROW EXECUTE PROCEDURE public.handle_like_change();

-- ============================================================
-- 5. FOLLOWS（关注关系）
-- ============================================================
CREATE TABLE public.follows (
  follower_id   UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (follower_id, following_id),
  -- 不能关注自己
  CHECK (follower_id != following_id)
);

-- ============================================================
-- 6. COMMENTS
-- ============================================================
CREATE TABLE public.comments (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  post_id       UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content       TEXT NOT NULL CHECK (CHAR_LENGTH(content) BETWEEN 1 AND 500),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX posts_created_at_idx ON public.posts (created_at DESC);
CREATE INDEX comments_post_created_at_idx ON public.comments (post_id, created_at);
CREATE INDEX likes_user_id_idx ON public.likes (user_id);
CREATE INDEX follows_follower_id_idx ON public.follows (follower_id);
CREATE INDEX profiles_invited_by_idx ON public.profiles (invited_by);

-- ============================================================
-- 7. ROW LEVEL SECURITY (RLS) — 行级安全策略
--    确保用户只能读写自己有权限的数据
-- ============================================================

-- Profiles: 所有登录用户可读，只能修改自己的资料
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Profiles are viewable by authenticated users"
  ON public.profiles FOR SELECT
  TO authenticated USING (TRUE);
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated USING (
    auth.uid() = id AND is_banned = FALSE
  ) WITH CHECK (
    auth.uid() = id AND is_banned = FALSE
  );

-- 普通用户不能通过 REST API 修改会员、封禁或邀请链字段。
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (username, avatar_url, bio) ON public.profiles TO authenticated;

-- Posts: 所有登录用户可读，只能删除自己的帖子
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Posts are viewable by authenticated users"
  ON public.posts FOR SELECT
  TO authenticated USING (TRUE);
CREATE POLICY "Users can insert own posts"
  ON public.posts FOR INSERT
  TO authenticated WITH CHECK (
    auth.uid() = author_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  );
CREATE POLICY "Users can delete own posts"
  ON public.posts FOR DELETE
  TO authenticated USING (
    auth.uid() = author_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  );

-- Invites: 只能查看和创建自己的邀请码；允许公开核验未被使用的邀请码
ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own invites"
  ON public.invites FOR SELECT
  TO authenticated USING (auth.uid() = created_by);
CREATE POLICY "Users can create invites"
  ON public.invites FOR INSERT
  TO authenticated WITH CHECK (
    auth.uid() = created_by
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  );

-- Likes: 所有登录用户可读，只能操作自己的点赞
ALTER TABLE public.likes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Likes are viewable by authenticated users"
  ON public.likes FOR SELECT
  TO authenticated USING (TRUE);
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

-- Follows: 公开可读，只能操作自己的关注
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Follows are viewable by authenticated users"
  ON public.follows FOR SELECT
  TO authenticated USING (TRUE);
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

ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Comments are viewable by authenticated users"
  ON public.comments FOR SELECT
  TO authenticated USING (TRUE);
CREATE POLICY "Users can insert own comments"
  ON public.comments FOR INSERT
  TO authenticated WITH CHECK (
    auth.uid() = author_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  );
CREATE POLICY "Users can delete own comments"
  ON public.comments FOR DELETE
  TO authenticated USING (
    auth.uid() = author_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_banned = FALSE
    )
  );

-- ============================================================
-- 8. ADMIN FUNCTIONS (连坐封禁 - Chained Ban)
-- ============================================================
CREATE OR REPLACE FUNCTION public.ban_user_and_downstream(target_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  -- 使用 CTE 递归查找所有下线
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

-- ============================================================
-- 9. USER TAG PREFERENCES (Tag Muting & Content Warning)
-- ============================================================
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

-- Feature 8.3: Reblog Chains
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS parent_post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL;
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS root_post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL;
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS trail_ids UUID[] DEFAULT '{}'::UUID[];
CREATE INDEX IF NOT EXISTS idx_posts_parent_post_id ON public.posts(parent_post_id);
CREATE INDEX IF NOT EXISTS idx_posts_root_post_id ON public.posts(root_post_id);
