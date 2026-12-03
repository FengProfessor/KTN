-- KTN PWA Push Recovery: delivery tracking table (QUEUED -> SENT -> DELIVERED_ACK / FAILED / EXPIRED_410 / SKIPPED)
-- + idempotent expansion of ktn_push_subscriptions.user_role constraint.

BEGIN;

CREATE TABLE IF NOT EXISTS public.ktn_push_delivery_logs (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  user_email TEXT NOT NULL,
  user_role TEXT NOT NULL DEFAULT '',
  class_code TEXT NOT NULL DEFAULT '',
  endpoint_hash TEXT NOT NULL,
  endpoint_origin TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'SENT', 'DELIVERED_ACK', 'FAILED', 'EXPIRED_410', 'SKIPPED')),
  http_status INTEGER NOT NULL DEFAULT 0,
  gateway_error TEXT NOT NULL DEFAULT '',
  queued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  acked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ktn_push_delivery_logs_event
  ON public.ktn_push_delivery_logs (event_id, queued_at DESC);

CREATE INDEX IF NOT EXISTS idx_ktn_push_delivery_logs_user
  ON public.ktn_push_delivery_logs (user_email, queued_at DESC);

CREATE INDEX IF NOT EXISTS idx_ktn_push_delivery_logs_status
  ON public.ktn_push_delivery_logs (status, updated_at DESC);

DO $$
DECLARE
  r RECORD;
BEGIN
  IF to_regclass('public.ktn_push_subscriptions') IS NOT NULL THEN
    FOR r IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.ktn_push_subscriptions'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%user_role%'
    LOOP
      EXECUTE format('ALTER TABLE public.ktn_push_subscriptions DROP CONSTRAINT IF EXISTS %I', r.conname);
    END LOOP;

    ALTER TABLE public.ktn_push_subscriptions
      ADD CONSTRAINT ktn_push_subscriptions_user_role_check
      CHECK (user_role IN ('student', 'teacher', 'admin', 'advisor', 'staff'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    BEGIN
      CREATE ROLE service_role NOLOGIN;
    EXCEPTION WHEN insufficient_privilege OR duplicate_object THEN
      NULL;
    END;
  END IF;

  IF to_regclass('public.ktn_push_delivery_logs') IS NOT NULL THEN
    ALTER TABLE public.ktn_push_delivery_logs ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.ktn_push_delivery_logs FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON TABLE public.ktn_push_delivery_logs FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      REVOKE ALL ON TABLE public.ktn_push_delivery_logs FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      GRANT ALL ON TABLE public.ktn_push_delivery_logs TO service_role;
      DROP POLICY IF EXISTS service_role_only_ktn_push_delivery_logs ON public.ktn_push_delivery_logs;
      CREATE POLICY service_role_only_ktn_push_delivery_logs
        ON public.ktn_push_delivery_logs
        AS PERMISSIVE
        FOR ALL
        TO service_role
        USING (true)
        WITH CHECK (true);
    END IF;
  END IF;
END $$;

COMMIT;
