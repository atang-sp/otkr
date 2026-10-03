-- Filter follows inside SQL so a >1000-person follow list never becomes a
-- truncated REST result or an unbounded URL. All post policies still apply.
CREATE FUNCTION public.get_following_post_ids(p_limit integer DEFAULT 31, p_before_time timestamptz DEFAULT NULL, p_before_id uuid DEFAULT NULL, p_tag text DEFAULT NULL)
RETURNS TABLE(id uuid,created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT p.id,p.created_at FROM public.posts p
  WHERE EXISTS(SELECT 1 FROM public.follows f WHERE f.follower_id=auth.uid() AND f.following_id=p.author_id)
    AND (p_tag IS NULL OR p.tags @> ARRAY[p_tag])
    AND ((p_before_time IS NULL AND p_before_id IS NULL) OR (p.created_at,p.id)<(p_before_time,p_before_id))
  ORDER BY p.created_at DESC,p.id DESC LIMIT greatest(1,least(p_limit,101));
$$;
REVOKE ALL ON FUNCTION public.get_following_post_ids(integer,timestamptz,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_following_post_ids(integer,timestamptz,uuid,text) TO authenticated;

-- Enforce the shared profile boundaries for direct clients too. Only changed
-- fields are normalized, so editing a switch never rewrites legacy biography.
CREATE FUNCTION public.validate_profile_input_write() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
  IF NEW.username IS DISTINCT FROM OLD.username THEN
    NEW.username:=btrim(NEW.username);
    IF NEW.username IS NULL OR NEW.username !~ '^[a-zA-Z0-9_]{3,30}$' THEN RAISE EXCEPTION 'Invalid username' USING ERRCODE='22023'; END IF;
  END IF;
  IF NEW.bio IS DISTINCT FROM OLD.bio THEN
    NEW.bio:=btrim(coalesce(NEW.bio,''));
    IF public.utf16_length(NEW.bio)>160 THEN RAISE EXCEPTION 'Invalid biography' USING ERRCODE='22023'; END IF;
  END IF;
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    NEW.role:=nullif(btrim(NEW.role),'');
    IF public.utf16_length(NEW.role)>50 THEN RAISE EXCEPTION 'Invalid role' USING ERRCODE='22023'; END IF;
  END IF;
  IF NEW.pronouns IS DISTINCT FROM OLD.pronouns THEN
    NEW.pronouns:=nullif(btrim(NEW.pronouns),'');
    IF public.utf16_length(NEW.pronouns)>50 THEN RAISE EXCEPTION 'Invalid pronouns' USING ERRCODE='22023'; END IF;
  END IF;
  IF NEW.location_region IS DISTINCT FROM OLD.location_region THEN
    NEW.location_region:=nullif(btrim(NEW.location_region),'');
    IF public.utf16_length(NEW.location_region)>100 THEN RAISE EXCEPTION 'Invalid region' USING ERRCODE='22023'; END IF;
  END IF;
  IF NEW.kinks IS DISTINCT FROM OLD.kinks THEN
    SELECT coalesce(array_agg(label ORDER BY first_position),'{}'::text[]) INTO NEW.kinks FROM (
      SELECT btrim(value) AS label,min(position) AS first_position FROM unnest(NEW.kinks) WITH ORDINALITY AS entry(value,position)
      WHERE btrim(value)<>'' GROUP BY btrim(value)
    ) labels;
    IF cardinality(NEW.kinks)>50 OR EXISTS(SELECT 1 FROM unnest(NEW.kinks) AS label WHERE public.utf16_length(label)>100) THEN RAISE EXCEPTION 'Invalid preferences' USING ERRCODE='22023'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_profile_input_write BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.validate_profile_input_write();
