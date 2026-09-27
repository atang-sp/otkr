-- Add fields for Reblog Chains
ALTER TABLE public.posts 
ADD COLUMN parent_post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL,
ADD COLUMN root_post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL,
ADD COLUMN trail_ids UUID[] DEFAULT '{}'::UUID[];

-- Create indexes for tree traversal
CREATE INDEX idx_posts_parent_post_id ON public.posts(parent_post_id);
CREATE INDEX idx_posts_root_post_id ON public.posts(root_post_id);

