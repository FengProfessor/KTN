-- Teacher Attendance & Monthly Payroll Reconciliation:
-- Adds explicit teacher attribution columns (taught_by_email, teacher_code)
-- to public.ktn_class_sessions, safely backfills existing taught rows,
-- and adds payroll/audit query indexes.
-- Idempotent & backward-compatible.

BEGIN;

ALTER TABLE IF EXISTS public.ktn_class_sessions
  ADD COLUMN IF NOT EXISTS taught_by_email TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS teacher_code TEXT DEFAULT '';

DO $$
BEGIN
  IF to_regclass('public.ktn_class_sessions') IS NOT NULL THEN
    -- Ensure non-null empty string defaults on existing rows
    UPDATE public.ktn_class_sessions
    SET
      taught_by_email = COALESCE(taught_by_email, ''),
      teacher_code = COALESCE(teacher_code, '')
    WHERE taught_by_email IS NULL OR teacher_code IS NULL;

    -- Backfill taught_by_email from updated_by when status = 'taught' and updated_by is a real teacher
    IF to_regclass('public.ktn_teachers') IS NOT NULL THEN
      UPDATE public.ktn_class_sessions s
      SET
        taught_by_email = LOWER(TRIM(t.email)),
        teacher_code = CASE
          WHEN COALESCE(TRIM(s.teacher_code), '') = '' THEN COALESCE(t.code, '')
          ELSE s.teacher_code
        END
      FROM public.ktn_teachers t
      WHERE COALESCE(TRIM(s.taught_by_email), '') = ''
        AND s.status = 'taught'
        AND COALESCE(TRIM(s.updated_by), '') <> ''
        AND LOWER(TRIM(s.updated_by)) = LOWER(TRIM(t.email));
    END IF;

    -- Fallback backfill from ktn_classes.teacher_email / ktn_classes.teacher_code
    IF to_regclass('public.ktn_classes') IS NOT NULL THEN
      UPDATE public.ktn_class_sessions s
      SET
        taught_by_email = CASE
          WHEN COALESCE(TRIM(s.taught_by_email), '') = '' THEN LOWER(TRIM(COALESCE(c.teacher_email, '')))
          ELSE s.taught_by_email
        END,
        teacher_code = CASE
          WHEN COALESCE(TRIM(s.teacher_code), '') = '' THEN TRIM(COALESCE(c.teacher_code, ''))
          ELSE s.teacher_code
        END
      FROM public.ktn_classes c
      WHERE s.class_code = c.id
        AND (COALESCE(TRIM(s.taught_by_email), '') = '' OR COALESCE(TRIM(s.teacher_code), '') = '');
    END IF;

    -- Secondary backfill of teacher_code from ktn_teachers by taught_by_email
    IF to_regclass('public.ktn_teachers') IS NOT NULL THEN
      UPDATE public.ktn_class_sessions s
      SET teacher_code = COALESCE(t.code, '')
      FROM public.ktn_teachers t
      WHERE COALESCE(TRIM(s.teacher_code), '') = ''
        AND COALESCE(TRIM(s.taught_by_email), '') <> ''
        AND LOWER(TRIM(s.taught_by_email)) = LOWER(TRIM(t.email));
    END IF;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_ktn_class_sessions_status_date
  ON public.ktn_class_sessions (status, session_date);

CREATE INDEX IF NOT EXISTS idx_ktn_class_sessions_taught_at
  ON public.ktn_class_sessions (taught_at DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_ktn_class_sessions_taught_by_email
  ON public.ktn_class_sessions (LOWER(taught_by_email), session_date);

COMMIT;
