-- ============================================================
-- Phase 3.1: Database triggers for real-time push webhooks
-- ============================================================

DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_net') THEN
    CREATE EXTENSION IF NOT EXISTS pg_net;
  END IF;
END
$migration$;

CREATE OR REPLACE FUNCTION public.dispatch_push_webhook()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_url TEXT;
  v_jwt TEXT;
  v_secret TEXT;
  v_payload JSONB;
BEGIN
  IF to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') IS NULL
     OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RETURN NEW;
  END IF;

  EXECUTE $q$
    SELECT
      MAX(CASE WHEN name = 'push_notification_url' THEN decrypted_secret END),
      MAX(CASE WHEN name = 'push_notification_anon_jwt' THEN decrypted_secret END),
      MAX(CASE WHEN name = 'push_notification_webhook_secret' THEN decrypted_secret END)
    FROM vault.decrypted_secrets
    WHERE name IN (
      'push_notification_url',
      'push_notification_anon_jwt',
      'push_notification_webhook_secret'
    )
  $q$
  INTO v_url, v_jwt, v_secret;

  IF v_url IS NULL OR v_jwt IS NULL OR v_secret IS NULL THEN
    RETURN NEW;
  END IF;

  v_payload := jsonb_build_object(
    'type', TG_OP,
    'table', TG_TABLE_NAME,
    'schema', TG_TABLE_SCHEMA,
    'record', to_jsonb(NEW),
    'old_record', NULL
  );

  EXECUTE $http$
    SELECT net.http_post(
      url := $1,
      body := $2,
      params := $3,
      headers := $4,
      timeout_milliseconds := $5
    )
  $http$
  USING
    v_url,
    v_payload,
    '{}'::jsonb,
    jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_jwt,
      'x-webhook-secret', v_secret
    ),
    5000;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Never fail primary notification or message writes if async webhook dispatch fails.
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.dispatch_push_webhook() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS push_on_notification_insert ON public.notifications;
CREATE TRIGGER push_on_notification_insert
  AFTER INSERT ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.dispatch_push_webhook();

DROP TRIGGER IF EXISTS push_on_message_insert ON public.messages;
CREATE TRIGGER push_on_message_insert
  AFTER INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.dispatch_push_webhook();
