-- Apply trusted rules to legacy direct inserts as well as the shared RPC.
CREATE FUNCTION public.validate_post_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_parent public.posts%ROWTYPE; v_premium boolean;
BEGIN
  IF NEW.author_id IS DISTINCT FROM auth.uid() OR NOT public.users_can_interact(NEW.author_id) THEN
    RAISE EXCEPTION 'Unauthorized post' USING ERRCODE='42501';
  END IF;
  SELECT is_premium INTO v_premium FROM public.profiles WHERE id=NEW.author_id;
  NEW.title := nullif(btrim(NEW.title),''); NEW.caption := nullif(btrim(NEW.caption),'');
  IF public.utf16_length(NEW.title)>200 OR public.utf16_length(NEW.caption)>(CASE WHEN v_premium THEN 50000 ELSE 10000 END) OR cardinality(NEW.tags)>10
    OR EXISTS (SELECT 1 FROM unnest(NEW.tags) t WHERE public.utf16_length(t) NOT BETWEEN 1 AND 30 OR t ~ '[[:space:],，#]') THEN
    RAISE EXCEPTION 'Invalid post' USING ERRCODE='22023';
  END IF;
  IF NEW.parent_post_id IS NOT NULL THEN
    IF NOT public.post_is_visible(NEW.parent_post_id) THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE='42501'; END IF;
    SELECT * INTO v_parent FROM public.posts WHERE id=NEW.parent_post_id FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Source unavailable' USING ERRCODE='42501'; END IF;
    NEW.root_post_id := coalesce(v_parent.root_post_id,v_parent.id);
    NEW.trail_ids := coalesce(v_parent.trail_ids,'{}') || v_parent.id;
    NEW.image_url := v_parent.image_url; NEW.compressed_image_url := v_parent.compressed_image_url;
    NEW.width := v_parent.width; NEW.height := v_parent.height;
    NEW.is_nsfw := NEW.is_nsfw OR v_parent.is_nsfw;
  ELSIF NEW.root_post_id IS NOT NULL OR cardinality(NEW.trail_ids)>0 THEN
    RAISE EXCEPTION 'Source required' USING ERRCODE='22023';
  END IF;
  IF NEW.caption IS NULL AND NEW.image_url IS NULL AND NEW.parent_post_id IS NULL THEN RAISE EXCEPTION 'Content required' USING ERRCODE='22023'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_post_write BEFORE INSERT ON public.posts FOR EACH ROW EXECUTE FUNCTION public.validate_post_write();

CREATE OR REPLACE FUNCTION public.get_inbox_asks(p_ask_ids uuid[] DEFAULT NULL)
RETURNS TABLE(id uuid,content text,is_anonymous boolean,status text,created_at timestamptz,asker_id uuid,asker_username text,asker_avatar_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT a.id,a.content,a.is_anonymous,a.status,a.created_at,
    CASE WHEN a.is_anonymous THEN NULL ELSE a.asker_id END,
    CASE WHEN a.is_anonymous THEN NULL ELSE p.username END,
    CASE WHEN a.is_anonymous THEN NULL ELSE p.avatar_url END
  FROM public.asks a LEFT JOIN public.profiles p ON p.id=a.asker_id
  WHERE a.recipient_id=auth.uid() AND a.status='PENDING' AND public.users_can_interact(a.asker_id)
    AND (p_ask_ids IS NULL OR a.id=ANY(p_ask_ids));
$$;
REVOKE ALL ON FUNCTION public.get_inbox_asks(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_inbox_asks(uuid[]) TO authenticated;

DROP POLICY "Users can view their conversations" ON public.conversations;
CREATE POLICY "Users can view their conversations" ON public.conversations FOR SELECT TO authenticated
  USING ((participant1_id=auth.uid() AND public.users_can_interact(participant2_id)) OR (participant2_id=auth.uid() AND public.users_can_interact(participant1_id)));
DROP POLICY "Users can create conversations if not blocked" ON public.conversations;
CREATE POLICY "Users can create conversations if not blocked" ON public.conversations FOR INSERT TO authenticated
  WITH CHECK ((participant1_id=auth.uid() AND public.users_can_interact(participant2_id)) OR (participant2_id=auth.uid() AND public.users_can_interact(participant1_id)));
DROP POLICY "Users can mark messages as read" ON public.messages;
CREATE POLICY "Users can mark messages as read" ON public.messages FOR UPDATE TO authenticated
  USING (sender_id<>auth.uid() AND EXISTS (SELECT 1 FROM public.conversations WHERE id=conversation_id))
  WITH CHECK (is_read AND sender_id<>auth.uid() AND EXISTS (SELECT 1 FROM public.conversations WHERE id=conversation_id));

-- A transaction-level lock handles two retry requests with the same UUID even
-- when they arrive concurrently. No duplicate row or notification is created.
CREATE OR REPLACE FUNCTION public.send_text_message(p_id uuid,p_conversation_id uuid,p_content text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_message public.messages%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.users_can_interact(auth.uid()) OR nullif(btrim(p_content),'') IS NULL OR public.utf16_length(p_content)>10000 THEN
    RAISE EXCEPTION 'Invalid message' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text,0));
  SELECT * INTO v_message FROM public.messages WHERE id=p_id AND sender_id=auth.uid();
  IF FOUND THEN
    IF v_message.conversation_id<>p_conversation_id OR v_message.content<>btrim(p_content) THEN RAISE EXCEPTION 'Message ID already used' USING ERRCODE='22023'; END IF;
    RETURN to_jsonb(v_message);
  END IF;
  INSERT INTO public.messages(id,conversation_id,sender_id,content) VALUES(p_id,p_conversation_id,auth.uid(),btrim(p_content)) RETURNING * INTO v_message;
  RETURN to_jsonb(v_message);
END $$;

CREATE FUNCTION public.validate_comment_write() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
  NEW.content := btrim(NEW.content);
  IF public.utf16_length(NEW.content) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Invalid comment' USING ERRCODE='22023'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_comment_write BEFORE INSERT ON public.comments FOR EACH ROW EXECUTE FUNCTION public.validate_comment_write();

-- Owners may delete a quote even after the source becomes unreadable. Returning
-- storage references is limited to standalone originals owned by the caller.
CREATE FUNCTION public.delete_own_post(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_post public.posts%ROWTYPE;
BEGIN
  IF NOT public.users_can_interact(auth.uid()) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
  DELETE FROM public.posts WHERE id=p_id AND author_id=auth.uid() RETURNING * INTO v_post;
  IF NOT FOUND THEN RAISE EXCEPTION 'Post unavailable or not owned' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('id',v_post.id,'image_url',CASE WHEN v_post.parent_post_id IS NULL AND v_post.root_post_id IS NULL AND coalesce(cardinality(v_post.trail_ids),0)=0 THEN v_post.image_url END,
    'compressed_image_url',CASE WHEN v_post.parent_post_id IS NULL AND v_post.root_post_id IS NULL AND coalesce(cardinality(v_post.trail_ids),0)=0 THEN v_post.compressed_image_url END);
END $$;
REVOKE ALL ON FUNCTION public.delete_own_post(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.delete_own_post(uuid) TO authenticated;

-- Existing discovery RPCs must honor the same row permissions as direct reads.
ALTER FUNCTION public.get_mixed_feed(uuid,uuid,integer,integer) SECURITY INVOKER;
ALTER FUNCTION public.get_trending_tags() SECURITY INVOKER;
REVOKE ALL ON FUNCTION public.get_mixed_feed(uuid,uuid,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_mixed_feed(uuid,uuid,integer,integer) TO authenticated;
REVOKE ALL ON FUNCTION public.get_trending_tags() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_trending_tags() TO authenticated;

-- The settings block list exposes only the caller's own list and the minimal
-- identity needed to unblock. It does not reopen profile or content access.
CREATE FUNCTION public.get_own_blocks()
RETURNS TABLE(blocker_id uuid,blocked_id uuid,created_at timestamptz,blocked jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT b.blocker_id,b.blocked_id,b.created_at,jsonb_build_object('id',p.id,'username',p.username,'avatar_url',p.avatar_url)
  FROM public.blocks b JOIN public.profiles p ON p.id=b.blocked_id
  WHERE b.blocker_id=auth.uid() AND EXISTS (SELECT 1 FROM public.profiles me WHERE me.id=auth.uid() AND NOT me.is_banned)
  ORDER BY b.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.get_own_blocks() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_own_blocks() TO authenticated;

CREATE FUNCTION public.validate_message_write() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
  NEW.content := btrim(NEW.content);
  IF NEW.content IS NOT NULL AND public.utf16_length(NEW.content) NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'Invalid message' USING ERRCODE='22023'; END IF;
  NEW.is_read := false;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_message_write BEFORE INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.validate_message_write();

-- Enforce the existing two-unused-invite rule for old direct clients too.
CREATE FUNCTION public.validate_invite_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF NEW.created_by IS DISTINCT FROM auth.uid() OR NOT public.users_can_interact(auth.uid()) THEN RAISE EXCEPTION 'Unauthorized invite' USING ERRCODE='42501'; END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(auth.uid()::text));
    IF NEW.used_by IS NOT NULL OR NEW.used_at IS NOT NULL OR (SELECT count(*) FROM public.invites WHERE created_by=auth.uid() AND used_by IS NULL)>=2 THEN RAISE EXCEPTION 'Two unused invite limit reached' USING ERRCODE='22023'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_invite_write BEFORE INSERT ON public.invites FOR EACH ROW EXECUTE FUNCTION public.validate_invite_write();
