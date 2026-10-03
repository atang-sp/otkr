-- Validate new questions without rewriting historical rows. Answer/reject
-- mutations go through the ownership-checked RPCs; recipients cannot forge
-- asker identity, target or answer linkage through arbitrary UPDATE columns.
CREATE FUNCTION public.validate_ask_write() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
  NEW.content := btrim(NEW.content);
  IF NEW.content IS NULL OR public.utf16_length(NEW.content) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Invalid question' USING ERRCODE='22023';
  END IF;
  IF NEW.status<>'PENDING' OR NEW.post_id IS NOT NULL THEN RAISE EXCEPTION 'New questions must be pending' USING ERRCODE='22023'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_ask_write BEFORE INSERT ON public.asks FOR EACH ROW EXECUTE FUNCTION public.validate_ask_write();
REVOKE UPDATE ON public.asks FROM authenticated;

CREATE FUNCTION public.validate_tag_preference_write() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
  NEW.tag := lower(btrim(NEW.tag));
  IF NEW.tag IS NULL OR public.utf16_length(NEW.tag) NOT BETWEEN 1 AND 30 OR NEW.tag ~ '[[:space:],，#]' THEN
    RAISE EXCEPTION 'Invalid tag preference' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_tag_preference_write BEFORE INSERT OR UPDATE ON public.user_tag_prefs FOR EACH ROW EXECUTE FUNCTION public.validate_tag_preference_write();
