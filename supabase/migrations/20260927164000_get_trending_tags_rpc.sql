CREATE OR REPLACE FUNCTION get_trending_tags()
RETURNS TABLE (tag text, count bigint)
LANGUAGE sql
SECURITY DEFINER
AS $$
  WITH recent_posts AS (
    SELECT tags
    FROM posts
    ORDER BY created_at DESC
    LIMIT 200
  ),
  unnested_tags AS (
    SELECT unnest(tags) AS tag
    FROM recent_posts
  )
  SELECT tag, count(*) AS count
  FROM unnested_tags
  WHERE tag IS NOT NULL AND tag != ''
  GROUP BY tag
  ORDER BY count DESC
  LIMIT 5;
$$;
