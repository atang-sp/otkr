-- Retire templates without cascading through historical user_bottles.
ALTER TABLE public.bottle_templates ADD COLUMN archived_at timestamptz;
DROP POLICY "Templates are viewable by everyone" ON public.bottle_templates;
CREATE POLICY "Templates are viewable by everyone" ON public.bottle_templates FOR SELECT TO authenticated
  USING (creator_id=auth.uid() OR ((creator_id IS NULL OR public.users_can_interact(creator_id)) AND is_public));
CREATE POLICY "Creators update template metadata" ON public.bottle_templates FOR UPDATE TO authenticated
  USING (creator_id=auth.uid()) WITH CHECK (creator_id=auth.uid() AND public.users_can_interact(auth.uid()));
REVOKE DELETE, UPDATE ON public.bottle_templates FROM PUBLIC,anon,authenticated;
GRANT UPDATE(title,description,schema,is_public,archived_at) ON public.bottle_templates TO authenticated;
DROP POLICY "Users can create templates" ON public.bottle_templates;
CREATE POLICY "Users can create templates" ON public.bottle_templates FOR INSERT TO authenticated
  WITH CHECK (creator_id=auth.uid() AND public.users_can_interact(auth.uid()));

-- Definer has one task: maintain a trusted counter after an allowed answer write.
CREATE OR REPLACE FUNCTION public.increment_template_usage_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
  UPDATE public.bottle_templates SET usage_count=usage_count+1 WHERE id=NEW.template_id;
  RETURN NEW;
END $$;

CREATE FUNCTION public.validate_template_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_section jsonb; v_label jsonb; v_seen text[] := '{}';
BEGIN
  IF public.utf16_length(btrim(NEW.title)) NOT BETWEEN 1 AND 100 OR public.utf16_length(NEW.description)>1000 THEN RAISE EXCEPTION 'Invalid metadata' USING ERRCODE='22023'; END IF;
  IF TG_OP='INSERT' AND NEW.usage_count<>0 THEN RAISE EXCEPTION 'Usage counter is server-managed' USING ERRCODE='22023'; END IF;
  IF TG_OP='UPDATE' AND NEW.schema IS NOT DISTINCT FROM OLD.schema THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND EXISTS (SELECT 1 FROM public.user_bottles WHERE template_id=OLD.id) THEN
    RAISE EXCEPTION 'Used template schemas are immutable' USING ERRCODE='22023';
  END IF;
  IF public.utf16_length(btrim(NEW.title)) NOT BETWEEN 1 AND 100 OR public.utf16_length(NEW.description)>1000
    OR jsonb_typeof(NEW.schema) IS DISTINCT FROM 'array' OR jsonb_array_length(NEW.schema) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'Invalid template' USING ERRCODE='22023';
  END IF;
  FOR v_section IN SELECT * FROM jsonb_array_elements(NEW.schema) LOOP
    IF public.utf16_length(btrim(v_section->>'section_name')) NOT BETWEEN 1 AND 100 OR v_section->>'section_name' IS NULL
      OR jsonb_typeof(v_section->'labels') IS DISTINCT FROM 'array' OR jsonb_array_length(v_section->'labels') NOT BETWEEN 1 AND 50 THEN
      RAISE EXCEPTION 'Invalid template section' USING ERRCODE='22023';
    END IF;
    FOR v_label IN SELECT * FROM jsonb_array_elements(v_section->'labels') LOOP
      IF jsonb_typeof(v_label)<>'string' OR public.utf16_length(btrim(v_label#>>'{}')) NOT BETWEEN 1 AND 100 OR (v_label#>>'{}')=ANY(v_seen) THEN
        RAISE EXCEPTION 'Invalid or duplicate preference' USING ERRCODE='22023';
      END IF;
      v_seen := array_append(v_seen,v_label#>>'{}');
    END LOOP;
  END LOOP;
  IF cardinality(v_seen)>200 THEN RAISE EXCEPTION 'Too many preferences' USING ERRCODE='22023'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_template_write BEFORE INSERT OR UPDATE ON public.bottle_templates
  FOR EACH ROW EXECUTE FUNCTION public.validate_template_write();

-- Lock the template before validating answers: concurrent schema editing cannot
-- race the first fill. Existing archived answers remain editable by their owner.
CREATE FUNCTION public.validate_bottle_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_template public.bottle_templates%ROWTYPE; v_key text; v_value jsonb; v_labels text[]; v_previous jsonb;
BEGIN
  SELECT * INTO v_template FROM public.bottle_templates WHERE id=NEW.template_id FOR UPDATE;
  IF NOT FOUND OR (v_template.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.user_bottles WHERE user_id=NEW.user_id AND template_id=NEW.template_id)) THEN
    RAISE EXCEPTION 'Template unavailable' USING ERRCODE='42501';
  END IF;
  IF NEW.color_hex !~ '^#[0-9a-fA-F]{6}$' OR jsonb_typeof(NEW.answers) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid bottle input' USING ERRCODE='22023';
  END IF;
  SELECT array_agg(label) INTO v_labels FROM jsonb_array_elements(v_template.schema) sec
    CROSS JOIN LATERAL jsonb_array_elements_text(coalesce(sec->'labels',CASE WHEN sec->>'type'='tags' THEN sec->'options' END,'[]')) label;
  SELECT answers INTO v_previous FROM public.user_bottles WHERE user_id=NEW.user_id AND template_id=NEW.template_id;
  FOR v_key,v_value IN SELECT * FROM jsonb_each(coalesce(v_previous,'{}')) LOOP
    IF NOT (v_key=ANY(coalesce(v_labels,'{}'))) AND (NOT (NEW.answers ? v_key) OR NEW.answers->v_key IS DISTINCT FROM v_value) THEN
      RAISE EXCEPTION 'Historical fields must be preserved' USING ERRCODE='22023';
    END IF;
  END LOOP;
  FOR v_key,v_value IN SELECT * FROM jsonb_each(NEW.answers) LOOP
    -- Old typed fields can be retained verbatim, never introduced or modified.
    IF NOT (v_key=ANY(coalesce(v_labels,'{}'))) AND coalesce(v_previous ? v_key,false) AND v_previous->v_key=v_value THEN CONTINUE; END IF;
    IF NOT (v_key=ANY(coalesce(v_labels,'{}'))) OR jsonb_typeof(v_value)<>'number' THEN
      RAISE EXCEPTION 'Invalid preference value' USING ERRCODE='22023';
    END IF;
    IF (v_value::text)::numeric NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Preference out of range' USING ERRCODE='22023'; END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_bottle_write BEFORE INSERT OR UPDATE ON public.user_bottles
  FOR EACH ROW EXECUTE FUNCTION public.validate_bottle_write();
DROP POLICY "User bottles are viewable by everyone" ON public.user_bottles;
CREATE POLICY "User bottles are viewable by everyone" ON public.user_bottles FOR SELECT TO authenticated
  USING ((user_id=auth.uid() OR public.users_can_interact(user_id)) AND EXISTS (SELECT 1 FROM public.bottle_templates WHERE id=template_id));
DROP POLICY "Users can create their own bottle answers" ON public.user_bottles;
CREATE POLICY "Users can create their own bottle answers" ON public.user_bottles FOR INSERT TO authenticated
  WITH CHECK (user_id=auth.uid() AND public.users_can_interact(user_id) AND EXISTS (SELECT 1 FROM public.bottle_templates WHERE id=template_id));
DROP POLICY "Users can update their own bottle answers" ON public.user_bottles;
CREATE POLICY "Users can update their own bottle answers" ON public.user_bottles FOR UPDATE TO authenticated
  USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid() AND public.users_can_interact(user_id));
REVOKE UPDATE ON public.user_bottles FROM authenticated;
GRANT UPDATE(answers,color_hex,updated_at,is_pinned) ON public.user_bottles TO authenticated;
