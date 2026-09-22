-- ============================================================
-- Migration: Posts storage bucket, public feed, and likes
-- ============================================================

-- 1. 创建 posts 存储桶（公开可访问）
INSERT INTO storage.buckets (id, name, public)
VALUES ('posts', 'posts', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 2. 存储策略：允许已认证用户上传图片到 posts 桶
DROP POLICY IF EXISTS "Allow authenticated uploads to posts bucket" ON storage.objects;
CREATE POLICY "Allow authenticated uploads to posts bucket"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'posts');

-- 3. 存储策略：允许公开读取 posts 桶中的图片
DROP POLICY IF EXISTS "Allow public read access on posts bucket" ON storage.objects;
CREATE POLICY "Allow public read access on posts bucket"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'posts');

-- 4. 存储策略：允许作者删除自己的图片
DROP POLICY IF EXISTS "Allow users to delete own posts storage" ON storage.objects;
CREATE POLICY "Allow users to delete own posts storage"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'posts' AND auth.uid()::text = (storage.foldername(name))[1]);

-- 5. 确保 posts 表允许未登录用户和已登录用户公开读取
DROP POLICY IF EXISTS "Posts are viewable by everyone" ON public.posts;
CREATE POLICY "Posts are viewable by everyone"
  ON public.posts FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- 6. 将 handle_like_change 设置为 SECURITY DEFINER，确保点赞触发器可在 RLS 环境下顺利更新 posts.likes_count
CREATE OR REPLACE FUNCTION public.handle_like_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.posts SET likes_count = likes_count + 1 WHERE id = NEW.post_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.posts SET likes_count = GREATEST(0, likes_count - 1) WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;

