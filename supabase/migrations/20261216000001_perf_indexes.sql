CREATE INDEX IF NOT EXISTS follows_following_id_idx
  ON public.follows (following_id, follower_id);
CREATE INDEX IF NOT EXISTS blocks_blocked_id_idx
  ON public.blocks (blocked_id, blocker_id);

CREATE INDEX IF NOT EXISTS posts_author_created_at_idx
  ON public.posts (author_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS messages_conversation_created_at_idx
  ON public.messages (conversation_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS comments_author_id_idx
  ON public.comments (author_id);

CREATE INDEX IF NOT EXISTS conversations_participant1_updated_idx
  ON public.conversations (participant1_id, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS conversations_participant2_updated_idx
  ON public.conversations (participant2_id, updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS asks_pending_recipient_idx
  ON public.asks (recipient_id) WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS posts_media_image_url_idx
  ON public.posts (image_url)
  WHERE parent_post_id IS NULL AND root_post_id IS NULL AND image_url IS NOT NULL;
CREATE INDEX IF NOT EXISTS posts_media_compressed_image_url_idx
  ON public.posts (compressed_image_url)
  WHERE parent_post_id IS NULL AND root_post_id IS NULL AND compressed_image_url IS NOT NULL;
