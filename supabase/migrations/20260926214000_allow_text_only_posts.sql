-- Make image_url optional to support text-only posts
ALTER TABLE public.posts ALTER COLUMN image_url DROP NOT NULL;

-- If a post has no image, it should have a caption
ALTER TABLE public.posts ADD CONSTRAINT posts_content_check CHECK (
  image_url IS NOT NULL OR (caption IS NOT NULL AND trim(caption) != '')
);
