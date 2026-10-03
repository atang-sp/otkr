-- Apply the same 400-tag boundary to incremental mobile/direct writes and
-- atomic Web replacement. Existing preferences are never rewritten or trimmed.
CREATE OR REPLACE FUNCTION public.validate_tag_preference_write() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
  NEW.tag := lower(btrim(NEW.tag));
  IF NEW.tag IS NULL OR public.utf16_length(NEW.tag) NOT BETWEEN 1 AND 30 OR NEW.tag ~ '[[:space:],，#]' THEN
    RAISE EXCEPTION 'Invalid tag preference' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.user_settings(user_id) VALUES (NEW.user_id) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM public.user_settings WHERE user_id=NEW.user_id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM public.user_tag_prefs WHERE user_id=NEW.user_id AND tag=NEW.tag) THEN
    -- A row version change makes Repeatable Read contenders serialize/retry
    -- instead of using a stale count after waiting for the account lock.
    UPDATE public.user_settings SET user_id=NEW.user_id WHERE user_id=NEW.user_id;
    IF (SELECT count(*) FROM public.user_tag_prefs WHERE user_id=NEW.user_id AND id<>NEW.id)>=400 THEN
      RAISE EXCEPTION 'Use at most 400 preferences, each no longer than 30 characters.' USING ERRCODE='22023';
    END IF;
  END IF;
  RETURN NEW;
END $$;
