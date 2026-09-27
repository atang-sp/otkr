-- Add title column to posts table to support long-form articles, stories, and experience sharing
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS title TEXT;

CREATE INDEX IF NOT EXISTS idx_posts_title ON public.posts (title) WHERE title IS NOT NULL;
