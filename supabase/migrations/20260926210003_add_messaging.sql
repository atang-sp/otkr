-- ============================================================
-- Feature 2: 端到端的私信系统 (Private Messaging)
-- ============================================================

CREATE TABLE public.conversations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  participant1_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  participant2_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- 保证 1-on-1 对话的唯一性：按 UUID 字符串字典序排列存储
  CHECK (participant1_id < participant2_id),
  UNIQUE (participant1_id, participant2_id)
);

CREATE TABLE public.messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT,
  image_url TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- 不能同时为空，必须有文字或图片
  CHECK (content IS NOT NULL OR image_url IS NOT NULL)
);

-- 发送新消息时，自动更新会话的 updated_at 时间，用于置顶
CREATE OR REPLACE FUNCTION public.update_conversation_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.conversations SET updated_at = NOW() WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_message_inserted
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE PROCEDURE public.update_conversation_timestamp();

-- ============================================================
-- 行级安全策略 (RLS)
-- ============================================================

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- Conversations: 参与者可查看
CREATE POLICY "Users can view their conversations"
  ON public.conversations FOR SELECT
  TO authenticated USING (auth.uid() = participant1_id OR auth.uid() = participant2_id);

-- Conversations: 发起会话前检查是否被拉黑，或者拉黑了对方
CREATE POLICY "Users can create conversations if not blocked"
  ON public.conversations FOR INSERT
  TO authenticated WITH CHECK (
    (auth.uid() = participant1_id OR auth.uid() = participant2_id) 
    AND NOT EXISTS (
      SELECT 1 FROM public.blocks 
      WHERE (blocker_id = participant1_id AND blocked_id = participant2_id)
         OR (blocker_id = participant2_id AND blocked_id = participant1_id)
    )
  );

-- Messages: 参与者可查看消息
CREATE POLICY "Users can view messages in their conversations"
  ON public.messages FOR SELECT
  TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.conversations c 
      WHERE c.id = conversation_id AND (c.participant1_id = auth.uid() OR c.participant2_id = auth.uid())
    )
  );

-- Messages: 只有参与者能发送，且必须没有拉黑关系
CREATE POLICY "Users can send messages if conversation exists and not blocked"
  ON public.messages FOR INSERT
  TO authenticated WITH CHECK (
    auth.uid() = sender_id 
    AND EXISTS (
      SELECT 1 FROM public.conversations c 
      WHERE c.id = conversation_id AND (c.participant1_id = auth.uid() OR c.participant2_id = auth.uid())
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.blocks b
      JOIN public.conversations c ON c.id = conversation_id
      WHERE (b.blocker_id = c.participant1_id AND b.blocked_id = c.participant2_id)
         OR (b.blocker_id = c.participant2_id AND b.blocked_id = c.participant1_id)
    )
  );

-- Messages: 用户只能更新对方发来的消息（主要是更新 is_read 状态）
CREATE POLICY "Users can mark messages as read"
  ON public.messages FOR UPDATE
  TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.conversations c 
      WHERE c.id = conversation_id AND (c.participant1_id = auth.uid() OR c.participant2_id = auth.uid())
    )
    AND auth.uid() != sender_id -- 只能已读对方的消息，不能修改自己发的
  );
