-- 1. 改造 posts 表
ALTER TABLE public.posts ALTER COLUMN image_url DROP NOT NULL;
ALTER TABLE public.posts ADD CONSTRAINT post_content_check CHECK (image_url IS NOT NULL OR caption IS NOT NULL);

-- 2. 改造 profiles 表
ALTER TABLE public.profiles ADD COLUMN allow_anonymous_asks BOOLEAN NOT NULL DEFAULT true;

-- 3. 新增 asks 提问表
CREATE TABLE public.asks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    asker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT NOT NULL CHECK (char_length(content) > 0 AND char_length(content) <= 500),
    is_anonymous BOOLEAN NOT NULL DEFAULT true,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ANSWERED', 'REJECTED')),
    post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX asks_recipient_id_idx ON public.asks(recipient_id);
CREATE INDEX asks_asker_id_idx ON public.asks(asker_id);
CREATE INDEX asks_post_id_idx ON public.asks(post_id);
CREATE INDEX asks_status_idx ON public.asks(status);

-- 4. 扩展通知系统 (notifications)
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'ASK_RECEIVED';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'ASK_ANSWERED';

-- We must allow actor_id to be NULL for anonymous asks
ALTER TABLE public.notifications ALTER COLUMN actor_id DROP NOT NULL;
-- Add ask_id to notifications to link back to the ask
ALTER TABLE public.notifications ADD COLUMN ask_id UUID REFERENCES public.asks(id) ON DELETE CASCADE;

CREATE OR REPLACE FUNCTION public.handle_ask_received_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    INSERT INTO public.notifications (recipient_id, actor_id, type, ask_id)
    VALUES (
        NEW.recipient_id,
        CASE WHEN NEW.is_anonymous THEN NULL ELSE NEW.asker_id END,
        'ASK_RECEIVED',
        NEW.id
    );
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_ask_received
    AFTER INSERT ON public.asks
    FOR EACH ROW EXECUTE PROCEDURE public.handle_ask_received_notification();

CREATE OR REPLACE FUNCTION public.handle_ask_answered_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    IF NEW.post_id IS NOT NULL AND OLD.post_id IS NULL THEN
        INSERT INTO public.notifications (recipient_id, actor_id, type, post_id, ask_id)
        VALUES (NEW.asker_id, NEW.recipient_id, 'ASK_ANSWERED', NEW.post_id, NEW.id);
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_ask_answered
    AFTER UPDATE OF post_id ON public.asks
    FOR EACH ROW EXECUTE PROCEDURE public.handle_ask_answered_notification();

-- 5. 配置 RLS (Row Level Security) 核心安全逻辑
ALTER TABLE public.asks ENABLE ROW LEVEL SECURITY;

-- Asks table policies: Only participants can view
CREATE POLICY "Asks are viewable by participants"
  ON public.asks FOR SELECT
  TO authenticated USING (auth.uid() = recipient_id OR auth.uid() = asker_id);

CREATE POLICY "Users can create asks"
  ON public.asks FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = asker_id);

CREATE POLICY "Recipients can update their received asks"
  ON public.asks FOR UPDATE
  TO authenticated USING (auth.uid() = recipient_id);

-- Secure View / RPC function for strangers to view answered asks safely
CREATE OR REPLACE FUNCTION public.get_post_asks(p_post_id UUID)
RETURNS TABLE (
    id UUID,
    recipient_id UUID,
    asker_id UUID,
    content TEXT,
    is_anonymous BOOLEAN,
    status TEXT,
    created_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER SET search_path = public
AS $$
    SELECT
        a.id,
        a.recipient_id,
        CASE WHEN a.is_anonymous THEN NULL ELSE a.asker_id END AS asker_id,
        a.content,
        a.is_anonymous,
        a.status,
        a.created_at
    FROM public.asks a
    WHERE a.post_id = p_post_id AND a.status = 'ANSWERED';
$$;

-- Also create a Secure View which PostgREST might map automatically 
CREATE OR REPLACE VIEW public.answered_asks WITH (security_barrier) AS
SELECT
    id,
    recipient_id,
    CASE WHEN is_anonymous THEN NULL ELSE asker_id END AS asker_id,
    content,
    is_anonymous,
    status,
    post_id,
    created_at
FROM public.asks
WHERE post_id IS NOT NULL AND status = 'ANSWERED';

-- Allow authenticated users to select from the view
GRANT SELECT ON public.answered_asks TO authenticated;
GRANT SELECT ON public.answered_asks TO anon;
