-- ============================================================================
-- KTN v3.14.27 — High-Selectivity Composite & Partial Indexes (Zero Destructive DDL)
-- Eliminates sequential scans on attendance sheets, Arena leaderboard windows,
-- pending homework queues, unapproved paid orders, and public blog listings.
-- ============================================================================

DO $$
BEGIN
  IF to_regclass('public.ktn_attendance') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_ktn_attendance_class_lesson ON public.ktn_attendance (class_code, lesson_num)';
  END IF;

  IF to_regclass('public.ktn_arena_score_events') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_ktn_arena_events_student_type_created ON public.ktn_arena_score_events (student_email, play_type, created_at DESC)';
  END IF;

  IF to_regclass('public.ktn_homeworks') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_ktn_homeworks_pending_submitted ON public.ktn_homeworks (submitted_at DESC) WHERE status = ''pending''';
  END IF;

  IF to_regclass('public.ktn_orders') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_ktn_orders_payment_unapproved_created ON public.ktn_orders (payment_status, created_at DESC) WHERE approved_at IS NULL';
  END IF;

  IF to_regclass('public.ktn_blog_posts') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_ktn_blog_posts_public_listing ON public.ktn_blog_posts (featured DESC, display_order ASC, updated_at DESC)';
  END IF;
END
$$;
