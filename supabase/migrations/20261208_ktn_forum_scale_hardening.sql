-- ============================================================================
-- KHỔNG TỬ NHÍ — FORUM & SYSTEM SCALE HARDENING (2026-12-08)
-- Mục đích:
--   1. Chuẩn hóa schema SQL cho bài tập trên diễn đàn (entry_type, homework_*)
--      để bỏ hoàn toàn dual-write/quét full ktn_dlp_alerts.
--   2. Backfill dữ liệu cũ từ ktn_dlp_alerts (FORUM_QUESTION / FORUM_ANSWER) sang
--      bảng SQL chuẩn, an toàn với dữ liệu JSON lỗi.
--   3. Bổ sung composite index cho truy vấn phân trang, lọc khóa/buổi học và
--      cron dọn dẹp dữ liệu cũ (notifications, zalo_oa_events, arena_score_events,
--      admin_audit_logs).
-- 100% Idempotent & an toàn trên cả PGlite lẫn Supabase Live.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Mở rộng cột thật cho ktn_forum_questions & ktn_forum_answers
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.ktn_forum_questions') IS NOT NULL THEN
    ALTER TABLE public.ktn_forum_questions
      ADD COLUMN IF NOT EXISTS entry_type TEXT NOT NULL DEFAULT 'qa',
      ADD COLUMN IF NOT EXISTS homework_id TEXT,
      ADD COLUMN IF NOT EXISTS homework_score NUMERIC(5,2),
      ADD COLUMN IF NOT EXISTS homework_status TEXT,
      ADD COLUMN IF NOT EXISTS homework_graded_by_name TEXT,
      ADD COLUMN IF NOT EXISTS homework_graded_at TIMESTAMPTZ;
  END IF;

  IF to_regclass('public.ktn_forum_answers') IS NOT NULL THEN
    ALTER TABLE public.ktn_forum_answers
      ADD COLUMN IF NOT EXISTS homework_score NUMERIC(5,2),
      ADD COLUMN IF NOT EXISTS homework_status TEXT;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Backfill 1 lần các metadata bài tập từ ktn_dlp_alerts (nếu có)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  r RECORD;
  v_json JSONB;
  v_entry_type TEXT;
  v_hw_id TEXT;
  v_hw_status TEXT;
  v_hw_score NUMERIC(5,2);
  v_graded_by TEXT;
  v_graded_at TIMESTAMPTZ;
  v_raw_score TEXT;
  v_raw_graded_at TEXT;
BEGIN
  IF to_regclass('public.ktn_dlp_alerts') IS NOT NULL
     AND to_regclass('public.ktn_forum_questions') IS NOT NULL THEN
    FOR r IN
      SELECT id, blocked_content
      FROM public.ktn_dlp_alerts
      WHERE room_id = 'FORUM_QUESTION'
        AND blocked_content IS NOT NULL
        AND BTRIM(blocked_content) LIKE '{%'
    LOOP
      BEGIN
        v_json := r.blocked_content::jsonb;
        v_entry_type := NULLIF(BTRIM(COALESCE(v_json->>'entry_type', v_json->>'entryType', '')), '');
        v_hw_id := NULLIF(BTRIM(COALESCE(v_json->>'homework_id', v_json->>'homeworkId', '')), '');
        v_hw_status := NULLIF(BTRIM(COALESCE(v_json->>'homework_status', v_json->>'homeworkStatus', '')), '');
        v_graded_by := NULLIF(BTRIM(COALESCE(v_json->>'homework_graded_by_name', v_json->>'homeworkGradedByName', '')), '');

        v_raw_score := NULLIF(BTRIM(COALESCE(v_json->>'homework_score', v_json->>'homeworkScore', '')), '');
        v_hw_score := CASE
          WHEN v_raw_score ~ '^-?\d+(\.\d+)?$' THEN v_raw_score::numeric(5,2)
          ELSE NULL
        END;

        v_raw_graded_at := NULLIF(BTRIM(COALESCE(v_json->>'homework_graded_at', v_json->>'homeworkGradedAt', '')), '');
        v_graded_at := NULL;
        IF v_raw_graded_at IS NOT NULL THEN
          BEGIN
            v_graded_at := v_raw_graded_at::timestamptz;
          EXCEPTION WHEN OTHERS THEN
            v_graded_at := NULL;
          END;
        END IF;

        IF v_entry_type IS NOT NULL OR v_hw_id IS NOT NULL OR v_hw_score IS NOT NULL OR v_hw_status IS NOT NULL THEN
          UPDATE public.ktn_forum_questions q
          SET
            entry_type = CASE
              WHEN COALESCE(v_entry_type, '') = 'homework_submission' OR v_hw_id IS NOT NULL THEN 'homework_submission'
              ELSE COALESCE(NULLIF(q.entry_type, ''), v_entry_type, 'qa')
            END,
            homework_id = COALESCE(q.homework_id, v_hw_id),
            homework_score = COALESCE(q.homework_score, v_hw_score),
            homework_status = COALESCE(q.homework_status, v_hw_status),
            homework_graded_by_name = COALESCE(q.homework_graded_by_name, v_graded_by),
            homework_graded_at = COALESCE(q.homework_graded_at, v_graded_at)
          WHERE q.id = COALESCE(NULLIF(BTRIM(v_json->>'id'), ''), r.id);
        END IF;
      EXCEPTION WHEN OTHERS THEN
        CONTINUE;
      END;
    END LOOP;
  END IF;

  IF to_regclass('public.ktn_dlp_alerts') IS NOT NULL
     AND to_regclass('public.ktn_forum_answers') IS NOT NULL THEN
    FOR r IN
      SELECT id, blocked_content
      FROM public.ktn_dlp_alerts
      WHERE room_id = 'FORUM_ANSWER'
        AND blocked_content IS NOT NULL
        AND BTRIM(blocked_content) LIKE '{%'
    LOOP
      BEGIN
        v_json := r.blocked_content::jsonb;
        v_hw_status := NULLIF(BTRIM(COALESCE(v_json->>'homework_status', v_json->>'homeworkStatus', '')), '');
        v_raw_score := NULLIF(BTRIM(COALESCE(v_json->>'homework_score', v_json->>'homeworkScore', '')), '');
        v_hw_score := CASE
          WHEN v_raw_score ~ '^-?\d+(\.\d+)?$' THEN v_raw_score::numeric(5,2)
          ELSE NULL
        END;

        IF v_hw_score IS NOT NULL OR v_hw_status IS NOT NULL THEN
          UPDATE public.ktn_forum_answers a
          SET
            homework_score = COALESCE(a.homework_score, v_hw_score),
            homework_status = COALESCE(a.homework_status, v_hw_status)
          WHERE a.id = COALESCE(NULLIF(BTRIM(v_json->>'id'), ''), r.id);
        END IF;
      EXCEPTION WHEN OTHERS THEN
        CONTINUE;
      END;
    END LOOP;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. Composite indexes cho phân trang diễn đàn & retention dọn dẹp
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.ktn_forum_questions') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_forum_questions' AND column_name = 'course_id')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_forum_questions' AND column_name = 'lesson_num')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_forum_questions' AND column_name = 'created_at') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_forum_questions_course_lesson_created
        ON public.ktn_forum_questions (course_id, lesson_num, created_at DESC);
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_forum_questions' AND column_name = 'entry_type')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_forum_questions' AND column_name = 'status')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_forum_questions' AND column_name = 'created_at') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_forum_questions_entry_status_created
        ON public.ktn_forum_questions (entry_type, status, created_at DESC);
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_forum_questions' AND column_name = 'homework_id') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_forum_questions_homework_id
        ON public.ktn_forum_questions (homework_id)
        WHERE homework_id IS NOT NULL;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_forum_questions' AND column_name = 'student_email')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_forum_questions' AND column_name = 'course_id')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_forum_questions' AND column_name = 'lesson_num') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_forum_questions_student_course_lesson
        ON public.ktn_forum_questions (LOWER(student_email), course_id, lesson_num, created_at DESC);
    END IF;
  END IF;

  IF to_regclass('public.ktn_forum_answers') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_forum_answers' AND column_name = 'author_email')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_forum_answers' AND column_name = 'created_at') THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_forum_answers_author_created
      ON public.ktn_forum_answers (LOWER(author_email), created_at DESC);
  END IF;

  IF to_regclass('public.ktn_notifications') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_notifications' AND column_name = 'read')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_notifications' AND column_name = 'created_at') THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_notifications_read_created
      ON public.ktn_notifications (read, created_at ASC);
  END IF;

  IF to_regclass('public.ktn_admin_audit_logs') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_admin_audit_logs' AND column_name = 'created_at') THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_admin_audit_logs_created
      ON public.ktn_admin_audit_logs (created_at DESC);
  END IF;

  IF to_regclass('public.ktn_zalo_oa_events') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_zalo_oa_events' AND column_name = 'created_at') THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_zalo_oa_events_created
      ON public.ktn_zalo_oa_events (created_at DESC);
  END IF;

  IF to_regclass('public.ktn_arena_score_events') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_arena_score_events' AND column_name = 'created_at') THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_arena_score_events_created
      ON public.ktn_arena_score_events (created_at DESC);
  END IF;
END $$;

COMMIT;
