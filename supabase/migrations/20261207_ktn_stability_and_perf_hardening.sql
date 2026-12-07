-- ============================================================================
-- KHỔNG TỬ NHÍ — STABILITY & PERF HARDENING (2026-12-07)
-- 100% Idempotent: an toàn khi chạy lặp lại trên DB trống (PGlite) lẫn Supabase Live.
-- 1. Sửa lỗi PostgreSQL 42702 (ambiguous column "user_email") trong ktn_upsert_chat_read_state
--    bằng #variable_conflict use_column + khóa search_path & quyền service_role.
-- 2. Bổ sung index cho truy vấn read-receipts theo room_id trên ktn_chat_read_states.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.ktn_upsert_chat_read_state(
  p_email TEXT,
  p_room_id TEXT,
  p_msg_id TEXT DEFAULT NULL,
  p_read_at TIMESTAMPTZ DEFAULT NOW()
)
RETURNS TABLE (
  user_email TEXT,
  room_id TEXT,
  last_read_message_id TEXT,
  last_read_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_email TEXT := LOWER(BTRIM(COALESCE(p_email, '')));
  v_room TEXT := BTRIM(COALESCE(p_room_id, ''));
  v_ts TIMESTAMPTZ := COALESCE(p_read_at, NOW());
BEGIN
  IF v_email = '' OR v_room = '' THEN
    RETURN;
  END IF;

  INSERT INTO public.ktn_chat_read_states (user_email, room_id, last_read_message_id, last_read_at, updated_at)
  VALUES (v_email, v_room, p_msg_id, v_ts, NOW())
  ON CONFLICT (user_email, room_id) DO UPDATE
  SET
    last_read_message_id = CASE
      WHEN ktn_chat_read_states.last_read_at <= EXCLUDED.last_read_at
      THEN COALESCE(EXCLUDED.last_read_message_id, ktn_chat_read_states.last_read_message_id)
      ELSE ktn_chat_read_states.last_read_message_id
    END,
    last_read_at = GREATEST(ktn_chat_read_states.last_read_at, EXCLUDED.last_read_at),
    updated_at = NOW();

  RETURN QUERY
  SELECT c.user_email, c.room_id, c.last_read_message_id, c.last_read_at
  FROM public.ktn_chat_read_states c
  WHERE c.user_email = v_email AND c.room_id = v_room;
END;
$$;

DO $$
BEGIN
  IF to_regprocedure('public.ktn_upsert_chat_read_state(text,text,text,timestamptz)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.ktn_upsert_chat_read_state(TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON FUNCTION public.ktn_upsert_chat_read_state(TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      REVOKE ALL ON FUNCTION public.ktn_upsert_chat_read_state(TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      GRANT EXECUTE ON FUNCTION public.ktn_upsert_chat_read_state(TEXT, TEXT, TEXT, TIMESTAMPTZ) TO service_role;
    END IF;
  END IF;

  IF to_regclass('public.ktn_chat_read_states') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_chat_read_states' AND column_name = 'room_id'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_chat_read_states' AND column_name = 'updated_at'
     ) THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_chat_read_states_room_id
      ON public.ktn_chat_read_states (room_id, updated_at DESC);
  END IF;
END $$;
