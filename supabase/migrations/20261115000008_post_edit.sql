CREATE TABLE IF NOT EXISTS public.post_edit_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  caption text,
  tags text[] NOT NULL DEFAULT '{}',
  edited_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.post_edit_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "post_edit_history_select" ON public.post_edit_history FOR SELECT USING (true);

ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS edited_at timestamptz;

CREATE OR REPLACE FUNCTION public.edit_post(
  p_post_id uuid,
  p_caption text DEFAULT NULL,
  p_tags text[] DEFAULT '{}'
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE
  v_post public.posts;
BEGIN
  SELECT * INTO v_post FROM public.posts WHERE id = p_post_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Post not found'; END IF;
  IF v_post.author_id <> auth.uid() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF v_post.created_at < now() - interval '30 minutes' THEN RAISE EXCEPTION 'Edit window expired (30 min)'; END IF;

  INSERT INTO public.post_edit_history (post_id, caption, tags, edited_at)
  VALUES (p_post_id, v_post.caption, coalesce(v_post.tags, '{}'), coalesce(v_post.edited_at, v_post.created_at));

  UPDATE public.posts
  SET caption = p_caption, tags = p_tags, edited_at = now(),
      fts = to_tsvector('simple', coalesce(p_caption, ''))
  WHERE id = p_post_id;
END;
$$;
