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
BEGIN
  desired_username := NULLIF(TRIM(NEW.raw_user_meta_data->>'username'), '');
  IF desired_username IS NULL THEN
    desired_username := SPLIT_PART(NEW.email, '@', 1);
  END IF;

  -- 避免重名冲突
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

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- ============================================================
-- 2. INVITES（邀请码，核心的"连坐机制"）
-- ============================================================
CREATE TABLE public.invites (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code          TEXT UNIQUE NOT NULL,          -- 8位随机邀请码
  created_by    UUID REFERENCES public.profiles(id) ON DELETE CASCADE, -- 种子码可为 NULL
  used_by       UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  used_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 生成随机 8 位邀请码的函数
CREATE OR REPLACE FUNCTION public.generate_invite_code()
RETURNS TEXT
LANGUAGE sql
AS $$
  SELECT UPPER(SUBSTRING(MD5(RANDOM()::TEXT) FROM 1 FOR 8));
$$;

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
  );
END;
$$;

-- ============================================================
-- 3. POSTS（图片帖子，核心内容）
-- ============================================================
CREATE TABLE public.posts (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  author_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  image_url     TEXT NOT NULL,                 -- Cloudflare R2 WebP 图片 URL
  caption       TEXT,                          -- 可选文字说明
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
-- 6. ROW LEVEL SECURITY (RLS) — 行级安全策略
--    确保用户只能读写自己有权限的数据
-- ============================================================

-- Profiles: 所有登录用户可读，只能修改自己的资料
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Profiles are viewable by authenticated users"
  ON public.profiles FOR SELECT
  TO authenticated USING (TRUE);
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated USING (auth.uid() = id);

-- Posts: 所有登录用户可读，只能删除自己的帖子
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Posts are viewable by authenticated users"
  ON public.posts FOR SELECT
  TO authenticated USING (TRUE);
CREATE POLICY "Users can insert own posts"
  ON public.posts FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = author_id);
CREATE POLICY "Users can delete own posts"
  ON public.posts FOR DELETE
  TO authenticated USING (auth.uid() = author_id);

-- Invites: 只能查看和创建自己的邀请码；允许公开核验未被使用的邀请码
ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own invites"
  ON public.invites FOR SELECT
  TO authenticated USING (auth.uid() = created_by);
CREATE POLICY "Users can create invites"
  ON public.invites FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "Allow public to verify unused invites"
  ON public.invites FOR SELECT
  TO anon, authenticated
  USING (used_by IS NULL);
CREATE POLICY "Users can claim unused invite"
  ON public.invites FOR UPDATE
  TO authenticated
  USING (used_by IS NULL)
  WITH CHECK (used_by = auth.uid());

-- Likes: 所有登录用户可读，只能操作自己的点赞
ALTER TABLE public.likes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Likes are viewable by authenticated users"
  ON public.likes FOR SELECT
  TO authenticated USING (TRUE);
CREATE POLICY "Users can manage own likes"
  ON public.likes FOR ALL
  TO authenticated USING (auth.uid() = user_id);

-- Follows: 公开可读，只能操作自己的关注
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Follows are viewable by authenticated users"
  ON public.follows FOR SELECT
  TO authenticated USING (TRUE);
CREATE POLICY "Users can manage own follows"
  ON public.follows FOR ALL
  TO authenticated USING (auth.uid() = follower_id);
