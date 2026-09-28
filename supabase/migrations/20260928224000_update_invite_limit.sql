CREATE OR REPLACE FUNCTION public.create_invite_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  current_user_id UUID := auth.uid();
  new_code TEXT;
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(current_user_id::TEXT));

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = current_user_id AND is_banned = FALSE
  ) THEN
    RAISE EXCEPTION 'This account has been suspended.';
  END IF;

  IF (
    SELECT COUNT(*) FROM public.invites
    WHERE created_by = current_user_id AND used_by IS NULL
  ) >= 2 THEN
    RAISE EXCEPTION 'You already have 2 unused invite codes.';
  END IF;

  LOOP
    new_code := public.generate_invite_code();
    BEGIN
      INSERT INTO public.invites (code, created_by)
      VALUES (new_code, current_user_id);
      RETURN new_code;
    EXCEPTION WHEN unique_violation THEN
      -- Retry a collision.
    END;
  END LOOP;
END;
$$;
