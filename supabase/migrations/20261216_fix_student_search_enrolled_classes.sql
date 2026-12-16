-- ============================================================================
-- Migration: 20261216_fix_student_search_enrolled_classes.sql
-- Purpose:
--   1. Fix public.ktn_students_update_search_fields() so NEW.search_text includes
--      all class codes in NEW.enrolled_classes (not only primary NEW.class_code),
--      and NEW.has_live_class treats non-empty enrolled_classes as live-class active.
--   2. Backfill existing multi-class students so newly added secondary classes
--      (e.g. LOPTHUPHAP, LO3-T3-T5, LO5-T7-CN) are searchable immediately in DB RPC.
-- Idempotent & safe for production re-runs.
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'ktn_normalize_vi')
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_students' AND column_name = 'search_text'
     ) THEN
    CREATE OR REPLACE FUNCTION public.ktn_students_update_search_fields()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    AS $fn$
    DECLARE
      v_enrolled_text TEXT := '';
      v_has_enrolled BOOLEAN := FALSE;
    BEGIN
      v_has_enrolled := (
        NEW.enrolled_classes IS NOT NULL
        AND jsonb_typeof(NEW.enrolled_classes) = 'array'
        AND jsonb_array_length(NEW.enrolled_classes) > 0
      );

      IF v_has_enrolled THEN
        SELECT COALESCE(string_agg(elem, ' '), '')
        INTO v_enrolled_text
        FROM jsonb_array_elements_text(NEW.enrolled_classes) AS elem;
      END IF;

      NEW.has_live_class := (
        (NEW.class_code IS NOT NULL AND LENGTH(TRIM(NEW.class_code)) > 0)
        OR v_has_enrolled
      );

      NEW.has_online_courses := (
        NEW.online_courses IS NOT NULL
        AND jsonb_typeof(NEW.online_courses) = 'array'
        AND jsonb_array_length(NEW.online_courses) > 0
      );

      NEW.search_text := public.ktn_normalize_vi(
        COALESCE(NEW.code, '') || ' ' ||
        COALESCE(NEW.name, '') || ' ' ||
        REPLACE(public.ktn_normalize_vi(COALESCE(NEW.name, '')), ' ', '') || ' ' ||
        COALESCE(NEW.email, '') || ' ' ||
        COALESCE(NEW.phone, '') || ' ' ||
        COALESCE(NEW.parent_phone, '') || ' ' ||
        COALESCE(NEW.parent_name, '') || ' ' ||
        COALESCE(NEW.class_code, '') || ' ' ||
        COALESCE(v_enrolled_text, '')
      );
      RETURN NEW;
    END;
    $fn$;

    UPDATE public.ktn_students
    SET updated_at = COALESCE(updated_at, NOW())
    WHERE enrolled_classes IS NOT NULL
      AND jsonb_typeof(enrolled_classes) = 'array'
      AND jsonb_array_length(enrolled_classes) > 0;
  END IF;
END $$;
