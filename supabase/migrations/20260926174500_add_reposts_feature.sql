-- 1. 创建 reposts 收录/转发表
CREATE TABLE public.reposts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- 确保每个用户对每个帖子只能收录一次
    UNIQUE(user_id, post_id)
);

-- 创建索引以优化联合查询性能
CREATE INDEX reposts_user_id_idx ON public.reposts(user_id);
CREATE INDEX reposts_post_id_idx ON public.reposts(post_id);

-- 添加 posts 表的 reposts_count 统计字段，提升查询性能（类似于 likes_count）
ALTER TABLE public.posts ADD COLUMN reposts_count INTEGER NOT NULL DEFAULT 0;

-- 2. 自动更新 posts.reposts_count 的触发器
CREATE OR REPLACE FUNCTION public.handle_repost_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.posts SET reposts_count = reposts_count + 1 WHERE id = NEW.post_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.posts SET reposts_count = reposts_count - 1 WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER on_repost_change
  AFTER INSERT OR DELETE ON public.reposts
  FOR EACH ROW EXECUTE PROCEDURE public.handle_repost_change();

-- 3. 配置 RLS (Row Level Security)
ALTER TABLE public.reposts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Reposts are viewable by authenticated users" 
    ON public.reposts FOR SELECT 
    TO authenticated USING (TRUE);

CREATE POLICY "Users can manage own reposts" 
    ON public.reposts FOR ALL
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

-- 4. 编写混合信息流的 RPC 函数 (UNION)
DROP TYPE IF EXISTS public.feed_post CASCADE;
CREATE TYPE public.feed_post AS (
    id UUID,
    author_id UUID,
    image_url TEXT,
    compressed_image_url TEXT,
    caption TEXT,
    tags TEXT[],
    width INTEGER,
    height INTEGER,
    is_nsfw BOOLEAN,
    created_at TIMESTAMPTZ,
    
    feed_type TEXT,
    action_timestamp TIMESTAMPTZ,
    reposter_id UUID,
    
    likes_count INTEGER,
    reposts_count INTEGER,
    
    is_liked BOOLEAN,
    is_reposted BOOLEAN
);

CREATE OR REPLACE FUNCTION public.get_mixed_feed(
    p_target_user_id UUID, 
    p_viewer_id UUID,      
    p_limit INT DEFAULT 20,
    p_offset INT DEFAULT 0
)
RETURNS SETOF public.feed_post
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    WITH combined_feed AS (
        -- [部分 A] 该用户的原创 Posts
        SELECT 
            p.id, p.author_id, p.image_url, p.compressed_image_url, 
            p.caption, p.tags, p.width, p.height, p.is_nsfw, p.created_at,
            'original' AS feed_type,
            p.created_at AS action_timestamp,
            NULL::UUID AS reposter_id,
            p.likes_count,
            p.reposts_count
        FROM public.posts p
        WHERE (p_target_user_id IS NULL OR p.author_id = p_target_user_id)
        
        UNION ALL
        
        -- [部分 B] 该用户收录的 Posts (Reposts)
        SELECT 
            p.id, p.author_id, p.image_url, p.compressed_image_url, 
            p.caption, p.tags, p.width, p.height, p.is_nsfw, p.created_at,
            'repost' AS feed_type,
            r.created_at AS action_timestamp,
            r.user_id AS reposter_id,
            p.likes_count,
            p.reposts_count
        FROM public.reposts r
        JOIN public.posts p ON p.id = r.post_id
        WHERE (p_target_user_id IS NULL OR r.user_id = p_target_user_id)
    )
    SELECT 
        cf.id, cf.author_id, cf.image_url, cf.compressed_image_url, 
        cf.caption, cf.tags, cf.width, cf.height, cf.is_nsfw, cf.created_at,
        cf.feed_type, cf.action_timestamp, cf.reposter_id,
        cf.likes_count, cf.reposts_count,
        
        -- 判断当前 viewer 是否已点赞/收录
        EXISTS (
            SELECT 1 FROM public.likes l 
            WHERE l.post_id = cf.id AND l.user_id = p_viewer_id
        ) AS is_liked,
        
        EXISTS (
            SELECT 1 FROM public.reposts r3 
            WHERE r3.post_id = cf.id AND r3.user_id = p_viewer_id
        ) AS is_reposted
        
    FROM combined_feed cf
    ORDER BY cf.action_timestamp DESC
    LIMIT p_limit
    OFFSET p_offset;
END;
$$;
