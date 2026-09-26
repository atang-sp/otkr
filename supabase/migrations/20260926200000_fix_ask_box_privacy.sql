-- Fix the RLS privacy hole where recipients could see asker_id of anonymous asks
DROP POLICY IF EXISTS "Asks are viewable by participants" ON public.asks;
CREATE POLICY "Asks are viewable by participants"
  ON public.asks FOR SELECT
  TO authenticated USING (
    auth.uid() = asker_id
    OR 
    (auth.uid() = recipient_id AND is_anonymous = false)
  );

-- Create a secure RPC for the frontend to fetch pending inbox asks safely
CREATE OR REPLACE FUNCTION public.get_inbox_asks(p_ask_ids UUID[] DEFAULT NULL)
RETURNS TABLE (
    id UUID,
    content TEXT,
    is_anonymous BOOLEAN,
    status TEXT,
    created_at TIMESTAMPTZ,
    asker_id UUID,
    asker_username TEXT,
    asker_avatar_url TEXT
)
LANGUAGE sql
SECURITY DEFINER SET search_path = public
AS $$
    SELECT
        a.id,
        a.content,
        a.is_anonymous,
        a.status,
        a.created_at,
        CASE WHEN a.is_anonymous THEN NULL ELSE a.asker_id END AS asker_id,
        CASE WHEN a.is_anonymous THEN NULL ELSE p.username END AS asker_username,
        CASE WHEN a.is_anonymous THEN NULL ELSE p.avatar_url END AS asker_avatar_url
    FROM public.asks a
    LEFT JOIN public.profiles p ON a.asker_id = p.id
    WHERE a.recipient_id = auth.uid() 
      AND a.status = 'PENDING'
      AND (p_ask_ids IS NULL OR a.id = ANY(p_ask_ids));
$$;

-- Prevent recipient from bypassing privacy by un-anonymizing asks via UPDATE
CREATE OR REPLACE FUNCTION public.asks_protect_immutable_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.asker_id IS DISTINCT FROM OLD.asker_id OR
       NEW.recipient_id IS DISTINCT FROM OLD.recipient_id OR
       NEW.is_anonymous IS DISTINCT FROM OLD.is_anonymous OR
       NEW.content IS DISTINCT FROM OLD.content OR
       NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Cannot update immutable columns on asks table (asker_id, recipient_id, is_anonymous, content, created_at)';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_asks_update_protect_columns
    BEFORE UPDATE ON public.asks
    FOR EACH ROW EXECUTE PROCEDURE public.asks_protect_immutable_columns();
