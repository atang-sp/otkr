CREATE OR REPLACE FUNCTION public.get_ask_profile(p_username TEXT)
RETURNS TABLE(id UUID, username TEXT, avatar_url TEXT, allow_anonymous_asks BOOLEAN)
LANGUAGE sql
SECURITY DEFINER SET search_path = public
AS $$
  SELECT id, username, avatar_url, allow_anonymous_asks
  FROM public.profiles
  WHERE username = p_username;
$$;
REVOKE ALL ON FUNCTION public.get_ask_profile(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_ask_profile(TEXT) TO anon, authenticated;
