-- Wave 3: Hot composite indexes and retention support (idempotent & guarded)
-- Safe across fresh, PGlite, and partial Supabase snapshots.

DO $$
BEGIN
  IF to_regclass('public.ktn_arena_matches') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_arena_matches' AND column_name = 'player2_name'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_arena_matches' AND column_name = 'started_at'
     ) THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_arena_matches_waiting_room_code
      ON public.ktn_arena_matches (player2_name, started_at DESC)
      WHERE status = 'waiting_room';
  END IF;

  IF to_regclass('public.ktn_arena_matches') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_arena_matches' AND column_name = 'status'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_arena_matches' AND column_name = 'ends_at'
     ) THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_arena_matches_status_ends_at
      ON public.ktn_arena_matches (status, ends_at);
  END IF;

  IF to_regclass('public.ktn_orders') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_orders' AND column_name = 'phone'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_orders' AND column_name = 'created_at'
     ) THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_orders_phone_created
      ON public.ktn_orders (phone, created_at DESC)
      WHERE phone IS NOT NULL;
  END IF;

  IF to_regclass('public.ktn_orders') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_orders' AND column_name = 'created_at'
     ) THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_orders_created_at_desc
      ON public.ktn_orders (created_at DESC);
  END IF;

  IF to_regclass('public.ktn_students') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_students' AND column_name = 'phone'
     ) THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_students_phone
      ON public.ktn_students (phone)
      WHERE phone IS NOT NULL;
  END IF;

  IF to_regclass('public.ktn_sync_events') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_sync_events' AND column_name = 'created_at'
     ) THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_sync_events_created_at
      ON public.ktn_sync_events (created_at DESC);
  END IF;

  IF to_regclass('public.ktn_blog_events') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ktn_blog_events' AND column_name = 'created_at'
     ) THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_blog_events_created_at
      ON public.ktn_blog_events (created_at DESC);
  END IF;
END $$;
