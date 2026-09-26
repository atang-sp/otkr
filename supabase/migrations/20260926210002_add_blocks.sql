-- ============================================================
-- Feature 1: 黑名单与防骚扰机制 (Block/Mute)
-- ============================================================

CREATE TABLE public.blocks (
  blocker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id != blocked_id)
);

ALTER TABLE public.blocks ENABLE ROW LEVEL SECURITY;

-- 权限控制：用户只能看到自己拉黑了谁，或者自己被谁拉黑了（用于前端过滤）
CREATE POLICY "Users can view blocks involving themselves"
  ON public.blocks FOR SELECT
  TO authenticated USING (auth.uid() = blocker_id OR auth.uid() = blocked_id);

CREATE POLICY "Users can block others"
  ON public.blocks FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = blocker_id);

CREATE POLICY "Users can unblock others"
  ON public.blocks FOR DELETE
  TO authenticated USING (auth.uid() = blocker_id);

-- 触发器：拉黑时，自动解除双方的关注关系 (Follows)
CREATE OR REPLACE FUNCTION public.handle_block()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  DELETE FROM public.follows 
  WHERE (follower_id = NEW.blocker_id AND following_id = NEW.blocked_id)
     OR (follower_id = NEW.blocked_id AND following_id = NEW.blocker_id);
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_block_created
  AFTER INSERT ON public.blocks
  FOR EACH ROW EXECUTE PROCEDURE public.handle_block();

-- ============================================================
-- 联防联动：在提问箱 (Ask Box) 中拦截被拉黑的用户
-- ============================================================

DROP POLICY IF EXISTS "Users can insert asks" ON public.asks;

CREATE POLICY "Users can insert asks if not blocked"
  ON public.asks FOR INSERT
  TO authenticated WITH CHECK (
    auth.uid() = asker_id 
    AND NOT EXISTS (
      -- 检查接收者是否拉黑了发送者
      SELECT 1 FROM public.blocks 
      WHERE blocker_id = recipient_id AND blocked_id = auth.uid()
    )
    AND NOT EXISTS (
      -- 检查发送者是否拉黑了接收者（拉黑别人后自己也不能给对方发）
      SELECT 1 FROM public.blocks 
      WHERE blocker_id = auth.uid() AND blocked_id = recipient_id
    )
  );
