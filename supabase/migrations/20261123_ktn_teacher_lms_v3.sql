-- Teacher LMS V3: Session lifecycle status (scheduled/taught/postponed),
-- makeup metadata, replay recording URL, and composite query indexes.
-- Idempotent & backward-compatible with existing ktn_class_sessions rows.

BEGIN;

ALTER TABLE IF EXISTS public.ktn_class_sessions
  ADD COLUMN IF NOT EXISTS session_date TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'scheduled',
  ADD COLUMN IF NOT EXISTS postpone_reason TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS makeup_date TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS makeup_time TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS taught_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS recording_url TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS summary TEXT DEFAULT '';

DO $$
BEGIN
  IF to_regclass('public.ktn_class_sessions') IS NOT NULL THEN
    UPDATE public.ktn_class_sessions
    SET status = 'scheduled'
    WHERE status IS NULL
       OR status NOT IN ('scheduled', 'taught', 'postponed');

    ALTER TABLE public.ktn_class_sessions
      DROP CONSTRAINT IF EXISTS ktn_class_sessions_status_check;

    ALTER TABLE public.ktn_class_sessions
      ADD CONSTRAINT ktn_class_sessions_status_check
      CHECK (status IN ('scheduled', 'taught', 'postponed'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_ktn_class_sessions_class_status_num
  ON public.ktn_class_sessions (class_code, status, session_num ASC);

CREATE INDEX IF NOT EXISTS idx_ktn_class_sessions_class_date
  ON public.ktn_class_sessions (class_code, session_date);

COMMIT;
