-- Preserve historical rows while closing direct-client RLS bypasses.
CREATE FUNCTION public.users_can_interact(p_other uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND NOT is_banned)
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = p_other AND NOT is_banned)
    AND NOT EXISTS (SELECT 1 FROM public.blocks WHERE
      (blocker_id = auth.uid() AND blocked_id = p_other) OR (blocked_id = auth.uid() AND blocker_id = p_other));
$$;
REVOKE ALL ON FUNCTION public.users_can_interact(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.users_can_interact(uuid) TO authenticated;

-- UNION deduplicates traversal, including old/cyclic trails. Every referenced
-- source must still be readable; a copied image must not bypass source privacy.
CREATE FUNCTION public.post_is_visible(p_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH RECURSIVE ids(id) AS (
    SELECT p_id
    UNION
    SELECT unnest(array_remove(ARRAY[p.parent_post_id,p.root_post_id] || coalesce(p.trail_ids,'{}'),NULL))
    FROM public.posts p JOIN ids ON p.id = ids.id
  )
  SELECT auth.uid() IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ids LEFT JOIN public.posts p ON p.id=ids.id
    WHERE p.id IS NULL OR NOT (
      p.author_id=auth.uid() OR (public.users_can_interact(p.author_id) AND (
        p.visibility='public'
        OR (p.visibility IN ('followers_only','mutuals_only') AND EXISTS (
          SELECT 1 FROM public.follows WHERE follower_id=auth.uid() AND following_id=p.author_id
        ) AND (p.visibility='followers_only' OR EXISTS (
          SELECT 1 FROM public.follows WHERE follower_id=p.author_id AND following_id=auth.uid()
        )))
      ))
    )
  );
$$;
REVOKE ALL ON FUNCTION public.post_is_visible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_is_visible(uuid) TO authenticated;
DROP POLICY IF EXISTS "Posts visibility policy" ON public.posts;
CREATE POLICY "Posts visibility policy" ON public.posts FOR SELECT TO authenticated USING (public.post_is_visible(id));

DROP POLICY IF EXISTS "Profiles are viewable by authenticated users" ON public.profiles;
CREATE POLICY "Profiles are viewable by authenticated users" ON public.profiles FOR SELECT TO authenticated
  USING (id=auth.uid() OR public.users_can_interact(id));
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE(username,bio,avatar_url,role,pronouns,location_region,kinks,allow_anonymous_asks,muted_tags,push_token)
  ON public.profiles TO authenticated;

DROP POLICY IF EXISTS "Users can manage own follows" ON public.follows;
CREATE POLICY "Users can manage own follows" ON public.follows FOR ALL TO authenticated
  USING (follower_id=auth.uid()) WITH CHECK (follower_id=auth.uid() AND follower_id<>following_id AND public.users_can_interact(following_id));
DROP POLICY IF EXISTS "Comments are viewable by authenticated users" ON public.comments;
CREATE POLICY "Comments are viewable by authenticated users" ON public.comments FOR SELECT TO authenticated
  USING (public.post_is_visible(post_id) AND public.users_can_interact(author_id));
DROP POLICY IF EXISTS "Users can insert own comments" ON public.comments;
CREATE POLICY "Users can insert own comments" ON public.comments FOR INSERT TO authenticated
  WITH CHECK (author_id=auth.uid() AND public.users_can_interact(author_id) AND public.post_is_visible(post_id));

DROP POLICY IF EXISTS "Users can manage own likes" ON public.likes;
CREATE POLICY "Users can manage own likes" ON public.likes FOR ALL TO authenticated
  USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid() AND public.users_can_interact(user_id) AND public.post_is_visible(post_id));
DROP POLICY IF EXISTS "Likes are viewable by authenticated users" ON public.likes;
CREATE POLICY "Likes are viewable by authenticated users" ON public.likes FOR SELECT TO authenticated USING (public.post_is_visible(post_id));
DROP POLICY IF EXISTS "Users can manage own reposts" ON public.reposts;
CREATE POLICY "Users can manage own reposts" ON public.reposts FOR ALL TO authenticated
  USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid() AND public.users_can_interact(user_id) AND public.post_is_visible(post_id));
DROP POLICY IF EXISTS "Reposts are viewable by authenticated users" ON public.reposts;
CREATE POLICY "Reposts are viewable by authenticated users" ON public.reposts FOR SELECT TO authenticated USING (public.post_is_visible(post_id));

DROP POLICY IF EXISTS "Users can create asks" ON public.asks;
DROP POLICY IF EXISTS "Users can insert asks if not blocked" ON public.asks;
CREATE POLICY "Users can create asks" ON public.asks FOR INSERT TO authenticated
  WITH CHECK (asker_id=auth.uid() AND recipient_id<>auth.uid() AND public.users_can_interact(recipient_id)
    AND (NOT is_anonymous OR EXISTS (SELECT 1 FROM public.profiles WHERE id=recipient_id AND allow_anonymous_asks)));
CREATE OR REPLACE FUNCTION public.get_ask_profile(p_username text)
RETURNS TABLE(id uuid,username text,avatar_url text,allow_anonymous_asks boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id,p.username,p.avatar_url,p.allow_anonymous_asks FROM public.profiles p
  WHERE p.username=p_username AND NOT p.is_banned AND
    (auth.uid() IS NULL OR public.users_can_interact(p.id));
$$;

-- Existing message content and participants are immutable to either client.
REVOKE UPDATE ON public.messages FROM authenticated;
GRANT UPDATE(is_read) ON public.messages TO authenticated;

CREATE FUNCTION public.send_text_message(p_id uuid,p_conversation_id uuid,p_content text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_message public.messages%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR nullif(btrim(p_content),'') IS NULL OR length(p_content)>10000 THEN
    RAISE EXCEPTION 'Invalid message' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_message FROM public.messages WHERE id=p_id AND sender_id=auth.uid();
  IF FOUND THEN
    IF v_message.conversation_id<>p_conversation_id OR v_message.content<>btrim(p_content) THEN
      RAISE EXCEPTION 'Message ID already used' USING ERRCODE='22023';
    END IF;
    RETURN to_jsonb(v_message);
  END IF;
  INSERT INTO public.messages(id,conversation_id,sender_id,content)
    VALUES(p_id,p_conversation_id,auth.uid(),btrim(p_content)) RETURNING * INTO v_message;
  RETURN to_jsonb(v_message);
END;
$$;
REVOKE ALL ON FUNCTION public.send_text_message(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.send_text_message(uuid,uuid,text) TO authenticated;

CREATE FUNCTION public.reject_ask(p_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.users_can_interact(auth.uid()) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
  UPDATE public.asks SET status='REJECTED' WHERE id=p_id AND recipient_id=auth.uid() AND status='PENDING' RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'Question unavailable' USING ERRCODE='42501'; END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_ask(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_ask(uuid) TO authenticated;

-- Both the direct view and the definer RPC must honor answer-post visibility.
CREATE OR REPLACE VIEW public.answered_asks WITH (security_barrier) AS
  SELECT a.id,a.recipient_id,CASE WHEN a.is_anonymous THEN NULL ELSE a.asker_id END AS asker_id,
    a.content,a.is_anonymous,a.status,a.post_id,a.created_at
  FROM public.asks a WHERE a.post_id IS NOT NULL AND a.status='ANSWERED' AND public.post_is_visible(a.post_id);
REVOKE ALL ON public.answered_asks FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.answered_asks TO authenticated;
CREATE OR REPLACE FUNCTION public.get_post_asks(p_post_id uuid)
RETURNS TABLE(id uuid,recipient_id uuid,asker_id uuid,content text,is_anonymous boolean,status text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.id,a.recipient_id,CASE WHEN a.is_anonymous THEN NULL ELSE a.asker_id END,
    a.content,a.is_anonymous,a.status,a.created_at FROM public.asks a
  WHERE a.post_id=p_post_id AND a.status='ANSWERED' AND public.post_is_visible(p_post_id);
$$;
REVOKE ALL ON FUNCTION public.get_post_asks(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_post_asks(uuid) TO authenticated;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='user_settings') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.user_settings;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='user_tag_prefs') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.user_tag_prefs;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='notifications') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    END IF;
  END IF;
END $$;
