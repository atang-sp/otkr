-- Add threading support to comments: parent_comment_id for replies, reply_count for denormalized counts.

ALTER TABLE public.comments ADD COLUMN parent_comment_id UUID REFERENCES public.comments(id) ON DELETE CASCADE;
ALTER TABLE public.comments ADD COLUMN reply_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX comments_parent_id_idx ON public.comments(parent_comment_id) WHERE parent_comment_id IS NOT NULL;

-- Trigger to maintain reply_count on the parent comment
CREATE OR REPLACE FUNCTION public.handle_comment_reply_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.parent_comment_id IS NOT NULL THEN
    UPDATE public.comments SET reply_count = reply_count + 1 WHERE id = NEW.parent_comment_id;
  ELSIF TG_OP = 'DELETE' AND OLD.parent_comment_id IS NOT NULL THEN
    UPDATE public.comments SET reply_count = reply_count - 1 WHERE id = OLD.parent_comment_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER on_comment_reply_change
  AFTER INSERT OR DELETE ON public.comments
  FOR EACH ROW EXECUTE PROCEDURE public.handle_comment_reply_change();
