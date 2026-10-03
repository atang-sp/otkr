-- Stable keyset reads for long comment threads on Web and native.
CREATE INDEX IF NOT EXISTS comments_post_history_idx
  ON public.comments (post_id, created_at, id);
