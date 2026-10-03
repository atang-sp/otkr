-- Session/RLS-scoped inbox summaries avoid client-side row caps when counting
-- unread messages. There is no caller-supplied identity or privileged bypass.
CREATE FUNCTION public.get_conversation_inbox(p_limit integer DEFAULT 31, p_before_time timestamptz DEFAULT NULL, p_before_id uuid DEFAULT NULL)
RETURNS TABLE(id uuid,updated_at timestamptz,other_user_id uuid,username text,avatar_url text,last_message_content text,unread_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT c.id,c.updated_at,p.id,p.username,p.avatar_url,last_message.content,
    (SELECT count(*) FROM public.messages m WHERE m.conversation_id=c.id AND m.sender_id<>auth.uid() AND NOT m.is_read)
  FROM public.conversations c
  JOIN public.profiles p ON p.id=CASE WHEN c.participant1_id=auth.uid() THEN c.participant2_id ELSE c.participant1_id END
  LEFT JOIN LATERAL (SELECT m.content FROM public.messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) last_message ON true
  WHERE auth.uid() IN (c.participant1_id,c.participant2_id)
    AND (p_before_time IS NULL OR (c.updated_at,c.id)<(p_before_time,p_before_id))
  ORDER BY c.updated_at DESC,c.id DESC LIMIT greatest(1,least(coalesce(p_limit,31),101));
$$;
REVOKE ALL ON FUNCTION public.get_conversation_inbox(integer,timestamptz,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_conversation_inbox(integer,timestamptz,uuid) TO authenticated;
CREATE INDEX IF NOT EXISTS messages_unread_inbox_idx ON public.messages(conversation_id,sender_id) WHERE NOT is_read;
CREATE INDEX IF NOT EXISTS notifications_inbox_cursor_idx ON public.notifications(recipient_id,created_at DESC,id DESC);
