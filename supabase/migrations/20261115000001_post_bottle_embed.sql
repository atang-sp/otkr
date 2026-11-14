ALTER TABLE posts ADD COLUMN user_bottle_id UUID REFERENCES user_bottles(id) ON DELETE SET NULL;
CREATE INDEX idx_posts_user_bottle_id ON posts(user_bottle_id) WHERE user_bottle_id IS NOT NULL;
-- Prevent duplicate shares: each user_bottle can appear in at most one post.
CREATE UNIQUE INDEX idx_posts_user_bottle_unique ON posts(user_bottle_id) WHERE user_bottle_id IS NOT NULL;
