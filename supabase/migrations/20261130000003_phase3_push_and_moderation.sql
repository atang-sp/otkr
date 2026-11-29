-- ============================================================
-- Phase 3: Push Notification Token Cleanup & Admin Moderation
-- ============================================================

-- 1. Push token lookup index & service-role cleanup helper
CREATE INDEX IF NOT EXISTS idx_push_tokens_token
  ON public.push_tokens (token);

CREATE OR REPLACE FUNCTION public.cleanup_invalid_push_tokens(p_tokens TEXT[])
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted INTEGER := 0;
BEGIN
  IF p_tokens IS NULL OR cardinality(p_tokens) = 0 THEN
    RETURN 0;
  END IF;

  DELETE FROM public.push_tokens
  WHERE token = ANY(p_tokens);
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  UPDATE public.profiles
  SET push_token = NULL
  WHERE push_token = ANY(p_tokens);

  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_invalid_push_tokens(TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_invalid_push_tokens(TEXT[]) TO service_role;

-- 2. Reports metadata & moderation_actions audit trail
ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS resolution_action TEXT,
  ADD COLUMN IF NOT EXISTS resolution_note TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS reports_created_idx
  ON public.reports (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS reports_status_target_created_idx
  ON public.reports (status, target_type, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS public.moderation_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  report_id UUID REFERENCES public.reports(id) ON DELETE SET NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('post', 'user', 'comment', 'ask', 'bottle_template')),
  target_id UUID NOT NULL,
  target_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN (
    'mark_reviewed',
    'dismiss',
    'resolve_only',
    'delete_post',
    'delete_comment',
    'archive_template',
    'ban_user',
    'block_ask_sender'
  )),
  note TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS moderation_actions_report_idx
  ON public.moderation_actions (report_id, created_at DESC);

CREATE INDEX IF NOT EXISTS moderation_actions_created_idx
  ON public.moderation_actions (created_at DESC);

ALTER TABLE public.moderation_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.moderation_actions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.moderation_actions TO authenticated;

DROP POLICY IF EXISTS "Admins can view moderation actions" ON public.moderation_actions;
CREATE POLICY "Admins can view moderation actions"
  ON public.moderation_actions
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- 3. Admin report listing RPC with target previews and anonymous ask masking
CREATE OR REPLACE FUNCTION public.admin_list_reports(
  p_status TEXT DEFAULT NULL,
  p_target_type TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 30,
  p_before_time TIMESTAMPTZ DEFAULT NULL,
  p_before_id UUID DEFAULT NULL
)
RETURNS TABLE(
  id UUID,
  reporter_id UUID,
  reporter_username TEXT,
  reporter_avatar_url TEXT,
  target_type TEXT,
  target_id UUID,
  reason TEXT,
  details TEXT,
  status TEXT,
  resolution_action TEXT,
  resolution_note TEXT,
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  target_exists BOOLEAN,
  target_title TEXT,
  target_preview TEXT,
  target_author_id UUID,
  target_author_username TEXT,
  target_context_id UUID,
  target_status TEXT,
  target_is_anonymous BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit INTEGER := GREATEST(1, LEAST(COALESCE(p_limit, 30), 100));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_status IS NOT NULL AND p_status NOT IN ('pending', 'reviewed', 'resolved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid report status' USING ERRCODE = '22023';
  END IF;

  IF p_target_type IS NOT NULL AND p_target_type NOT IN ('post', 'user', 'comment', 'ask', 'bottle_template') THEN
    RAISE EXCEPTION 'Invalid report target type' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.reporter_id,
    rep.username AS reporter_username,
    rep.avatar_url AS reporter_avatar_url,
    r.target_type,
    r.target_id,
    r.reason,
    r.details,
    r.status,
    r.resolution_action,
    r.resolution_note,
    r.reviewed_by,
    r.reviewed_at,
    r.created_at,
    r.updated_at,
    CASE r.target_type
      WHEN 'post' THEN p.id IS NOT NULL
      WHEN 'comment' THEN c.id IS NOT NULL
      WHEN 'user' THEN tu.id IS NOT NULL
      WHEN 'bottle_template' THEN bt.id IS NOT NULL
      WHEN 'ask' THEN a.id IS NOT NULL
      ELSE FALSE
    END AS target_exists,
    CASE r.target_type
      WHEN 'post' THEN p.title
      WHEN 'bottle_template' THEN bt.title
      ELSE NULL
    END AS target_title,
    CASE r.target_type
      WHEN 'post' THEN left(coalesce(nullif(p.caption, ''), p.title, CASE WHEN p.image_url IS NOT NULL THEN '[Image]' ELSE '' END), 180)
      WHEN 'comment' THEN left(c.content, 180)
      WHEN 'user' THEN left(coalesce(nullif(tu.bio, ''), '@' || tu.username), 180)
      WHEN 'bottle_template' THEN left(coalesce(nullif(bt.description, ''), bt.title), 180)
      WHEN 'ask' THEN left(a.content, 180)
      ELSE NULL
    END AS target_preview,
    CASE r.target_type
      WHEN 'post' THEN p.author_id
      WHEN 'comment' THEN c.author_id
      WHEN 'user' THEN tu.id
      WHEN 'bottle_template' THEN bt.creator_id
      WHEN 'ask' THEN CASE WHEN a.id IS NOT NULL AND NOT a.is_anonymous THEN a.asker_id ELSE NULL END
      ELSE NULL
    END AS target_author_id,
    CASE r.target_type
      WHEN 'post' THEN pa.username
      WHEN 'comment' THEN ca.username
      WHEN 'user' THEN tu.username
      WHEN 'bottle_template' THEN btc.username
      WHEN 'ask' THEN CASE WHEN a.id IS NOT NULL AND NOT a.is_anonymous THEN aa.username ELSE NULL END
      ELSE NULL
    END AS target_author_username,
    CASE r.target_type
      WHEN 'comment' THEN c.post_id
      WHEN 'ask' THEN a.post_id
      ELSE NULL
    END AS target_context_id,
    CASE r.target_type
      WHEN 'post' THEN CASE WHEN p.id IS NULL THEN 'deleted' ELSE p.visibility::TEXT END
      WHEN 'comment' THEN CASE WHEN c.id IS NULL THEN 'deleted' ELSE 'active' END
      WHEN 'user' THEN CASE WHEN tu.id IS NULL THEN 'deleted' WHEN tu.is_banned THEN 'banned' ELSE 'active' END
      WHEN 'bottle_template' THEN CASE
        WHEN bt.id IS NULL THEN 'deleted'
        WHEN bt.archived_at IS NOT NULL THEN 'archived'
        WHEN bt.is_public THEN 'public'
        ELSE 'private'
      END
      WHEN 'ask' THEN CASE WHEN a.id IS NULL THEN 'deleted' ELSE a.status END
      ELSE NULL
    END AS target_status,
    COALESCE(r.target_type = 'ask' AND a.is_anonymous, FALSE) AS target_is_anonymous
  FROM public.reports r
  LEFT JOIN public.profiles rep ON rep.id = r.reporter_id
  LEFT JOIN public.posts p ON r.target_type = 'post' AND p.id = r.target_id
  LEFT JOIN public.profiles pa ON pa.id = p.author_id
  LEFT JOIN public.comments c ON r.target_type = 'comment' AND c.id = r.target_id
  LEFT JOIN public.profiles ca ON ca.id = c.author_id
  LEFT JOIN public.profiles tu ON r.target_type = 'user' AND tu.id = r.target_id
  LEFT JOIN public.bottle_templates bt ON r.target_type = 'bottle_template' AND bt.id = r.target_id
  LEFT JOIN public.profiles btc ON btc.id = bt.creator_id
  LEFT JOIN public.asks a ON r.target_type = 'ask' AND a.id = r.target_id
  LEFT JOIN public.profiles aa ON a.id IS NOT NULL AND NOT a.is_anonymous AND aa.id = a.asker_id
  WHERE (p_status IS NULL OR r.status = p_status)
    AND (p_target_type IS NULL OR r.target_type = p_target_type)
    AND (
      (p_before_time IS NULL AND p_before_id IS NULL)
      OR (r.created_at, r.id) < (p_before_time, p_before_id)
    )
  ORDER BY r.created_at DESC, r.id DESC
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_reports(TEXT, TEXT, INTEGER, TIMESTAMPTZ, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_reports(TEXT, TEXT, INTEGER, TIMESTAMPTZ, UUID) TO authenticated;

-- 4. Admin report resolution & enforcement RPC
CREATE OR REPLACE FUNCTION public.admin_resolve_report(
  p_report_id UUID,
  p_status TEXT,
  p_action TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_report public.reports%ROWTYPE;
  v_action TEXT := COALESCE(NULLIF(btrim(p_action), ''), CASE p_status
    WHEN 'reviewed' THEN 'mark_reviewed'
    WHEN 'rejected' THEN 'dismiss'
    WHEN 'resolved' THEN 'resolve_only'
    ELSE ''
  END);
  v_note TEXT := left(nullif(btrim(p_note), ''), 1000);
  v_target_user_id UUID := NULL;
  v_ask public.asks%ROWTYPE;
  v_metadata JSONB := '{}'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_report_id IS NULL THEN
    RAISE EXCEPTION 'Report ID is required' USING ERRCODE = '22023';
  END IF;

  IF p_status NOT IN ('reviewed', 'resolved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid report status' USING ERRCODE = '22023';
  END IF;

  IF v_action NOT IN (
    'mark_reviewed',
    'dismiss',
    'resolve_only',
    'delete_post',
    'delete_comment',
    'archive_template',
    'ban_user',
    'block_ask_sender'
  ) THEN
    RAISE EXCEPTION 'Invalid moderation action' USING ERRCODE = '22023';
  END IF;

  IF (p_status = 'reviewed' AND v_action <> 'mark_reviewed')
     OR (p_status = 'rejected' AND v_action <> 'dismiss')
     OR (p_status = 'resolved' AND v_action IN ('mark_reviewed', 'dismiss')) THEN
    RAISE EXCEPTION 'Action does not match target status' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_report
  FROM public.reports
  WHERE id = p_report_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Report not found' USING ERRCODE = '22023';
  END IF;

  IF v_action = 'delete_post' THEN
    IF v_report.target_type <> 'post' THEN
      RAISE EXCEPTION 'Action requires a post report' USING ERRCODE = '22023';
    END IF;
    SELECT author_id INTO v_target_user_id FROM public.posts WHERE id = v_report.target_id;
    DELETE FROM public.posts WHERE id = v_report.target_id;
    v_metadata := jsonb_build_object('deleted', v_target_user_id IS NOT NULL);
  ELSIF v_action = 'delete_comment' THEN
    IF v_report.target_type <> 'comment' THEN
      RAISE EXCEPTION 'Action requires a comment report' USING ERRCODE = '22023';
    END IF;
    SELECT author_id INTO v_target_user_id FROM public.comments WHERE id = v_report.target_id;
    DELETE FROM public.comments WHERE id = v_report.target_id;
    v_metadata := jsonb_build_object('deleted', v_target_user_id IS NOT NULL);
  ELSIF v_action = 'archive_template' THEN
    IF v_report.target_type <> 'bottle_template' THEN
      RAISE EXCEPTION 'Action requires a template report' USING ERRCODE = '22023';
    END IF;
    SELECT creator_id INTO v_target_user_id FROM public.bottle_templates WHERE id = v_report.target_id;
    UPDATE public.bottle_templates
    SET archived_at = COALESCE(archived_at, NOW()),
        is_public = FALSE
    WHERE id = v_report.target_id;
    v_metadata := jsonb_build_object('archived', FOUND);
  ELSIF v_action = 'block_ask_sender' THEN
    IF v_report.target_type <> 'ask' THEN
      RAISE EXCEPTION 'Action requires an ask report' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_ask FROM public.asks WHERE id = v_report.target_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target ask unavailable' USING ERRCODE = '22023';
    END IF;
    v_target_user_id := v_ask.asker_id;
    v_metadata := jsonb_build_object('is_anonymous', v_ask.is_anonymous);
    IF v_ask.asker_id <> v_ask.recipient_id THEN
      INSERT INTO public.ask_sender_blocks (recipient_id, blocked_sender_id, source_ask_id, source_preview)
      VALUES (v_ask.recipient_id, v_ask.asker_id, v_ask.id, left(v_ask.content, 80))
      ON CONFLICT (recipient_id, blocked_sender_id) DO NOTHING;

      UPDATE public.asks
      SET status = 'REJECTED'
      WHERE recipient_id = v_ask.recipient_id
        AND asker_id = v_ask.asker_id
        AND status = 'PENDING';
    ELSE
      UPDATE public.asks
      SET status = 'REJECTED'
      WHERE id = v_ask.id AND status = 'PENDING';
    END IF;
  ELSIF v_action = 'ban_user' THEN
    IF v_report.target_type = 'user' THEN
      v_target_user_id := v_report.target_id;
    ELSIF v_report.target_type = 'post' THEN
      SELECT author_id INTO v_target_user_id FROM public.posts WHERE id = v_report.target_id;
    ELSIF v_report.target_type = 'comment' THEN
      SELECT author_id INTO v_target_user_id FROM public.comments WHERE id = v_report.target_id;
    ELSIF v_report.target_type = 'bottle_template' THEN
      SELECT creator_id INTO v_target_user_id FROM public.bottle_templates WHERE id = v_report.target_id;
    ELSIF v_report.target_type = 'ask' THEN
      SELECT asker_id, is_anonymous INTO v_target_user_id, v_ask.is_anonymous
      FROM public.asks WHERE id = v_report.target_id;
      v_metadata := jsonb_build_object('is_anonymous', COALESCE(v_ask.is_anonymous, FALSE));
    END IF;

    IF v_target_user_id IS NULL THEN
      RAISE EXCEPTION 'Target user unavailable' USING ERRCODE = '22023';
    END IF;

    IF v_target_user_id = v_admin_id OR EXISTS (
      SELECT 1 FROM public.admin_users WHERE user_id = v_target_user_id
    ) THEN
      RAISE EXCEPTION 'Cannot ban an administrator' USING ERRCODE = '42501';
    END IF;

    PERFORM public.ban_user_and_downstream(v_target_user_id);
  END IF;

  UPDATE public.reports
  SET status = p_status,
      resolution_action = v_action,
      resolution_note = v_note,
      reviewed_by = v_admin_id,
      reviewed_at = NOW(),
      updated_at = NOW()
  WHERE id = p_report_id;

  INSERT INTO public.moderation_actions (
    admin_id,
    report_id,
    target_type,
    target_id,
    target_user_id,
    action,
    note,
    metadata
  )
  VALUES (
    v_admin_id,
    p_report_id,
    v_report.target_type,
    v_report.target_id,
    v_target_user_id,
    v_action,
    v_note,
    v_metadata
  );

  RETURN jsonb_build_object(
    'report_id', p_report_id,
    'status', p_status,
    'action', v_action,
    'target_type', v_report.target_type,
    'target_id', v_report.target_id,
    'executed', TRUE
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_resolve_report(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_report(UUID, TEXT, TEXT, TEXT) TO authenticated;
