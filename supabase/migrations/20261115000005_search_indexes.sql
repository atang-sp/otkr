-- Full-text search indexes for posts and profiles using pg_trgm for pattern matching
-- and tsvector for ranked text search.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Posts: search on title + caption combined
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(caption, '')), 'B')
  ) STORED;
CREATE INDEX posts_search_idx ON public.posts USING gin(search_vector);
CREATE INDEX posts_tags_gin_idx ON public.posts USING gin(tags);

-- Profiles: search on username + bio combined
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', coalesce(username, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(bio, '')), 'B')
  ) STORED;
CREATE INDEX profiles_search_idx ON public.profiles USING gin(search_vector);

-- Search posts RPC: full-text + tag + trigram matching
CREATE FUNCTION public.search_posts(p_query text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, rank real)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT p.id, ts_rank(p.search_vector, websearch_to_tsquery('simple', p_query)) AS rank
  FROM public.posts p
  WHERE p.search_vector @@ websearch_to_tsquery('simple', p_query)
     OR p_query = ANY(p.tags)
  ORDER BY rank DESC, p.created_at DESC
  LIMIT greatest(1, least(p_limit, 100))
  OFFSET greatest(0, p_offset);
$$;
REVOKE ALL ON FUNCTION public.search_posts(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_posts(text, integer, integer) TO authenticated;

DO $migration$
DECLARE
  extension_schema TEXT := (
    SELECT n.nspname FROM pg_catalog.pg_extension e
    JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'pg_trgm'
  );
BEGIN
  EXECUTE format($ddl$
CREATE INDEX profiles_username_trgm_idx ON public.profiles USING gin(username %1$I.gin_trgm_ops);

-- Search profiles RPC: full-text + trigram matching on username
CREATE FUNCTION public.search_profiles(p_query text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, username text, avatar_url text, bio text, role text, similarity real)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT p.id, p.username, p.avatar_url, p.bio, p.role,
         greatest(
           ts_rank(p.search_vector, websearch_to_tsquery('simple', p_query)),
           %1$I.similarity(p.username, p_query)
         ) AS similarity
  FROM public.profiles p
  WHERE p.search_vector @@ websearch_to_tsquery('simple', p_query)
     OR p.username OPERATOR(%1$I.%%) p_query
  ORDER BY similarity DESC
  LIMIT greatest(1, least(p_limit, 100))
  OFFSET greatest(0, p_offset);
$$;
$ddl$, extension_schema);
END;
$migration$;
REVOKE ALL ON FUNCTION public.search_profiles(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_profiles(text, integer, integer) TO authenticated;
