-- ============================================================================
-- KHỔNG TỬ NHÍ — WEB-START ANCHOR FOR CLASS SCHEDULES (2026-12-11)
-- 100% Idempotent: an toàn khi chạy trên DB trống (PGlite) lẫn Supabase Live.
-- Lưu mốc "Buổi bắt đầu chấm trên web" + "Từ ngày" cho từng lớp học,
-- giúp loại bỏ cảnh báo thiếu công cho các buổi đã học trước khi lên web.
-- ============================================================================

DO $$
BEGIN
  IF to_regclass('public.ktn_class_schedules') IS NOT NULL THEN
    ALTER TABLE public.ktn_class_schedules
      ADD COLUMN IF NOT EXISTS web_start_date TEXT;
    ALTER TABLE public.ktn_class_schedules
      ADD COLUMN IF NOT EXISTS web_start_session_num INTEGER;
    ALTER TABLE public.ktn_class_schedules
      ADD COLUMN IF NOT EXISTS web_start_updated_by TEXT;
    ALTER TABLE public.ktn_class_schedules
      ADD COLUMN IF NOT EXISTS web_start_updated_at TIMESTAMPTZ;

    CREATE INDEX IF NOT EXISTS idx_ktn_class_schedules_web_start_date
      ON public.ktn_class_schedules (web_start_date)
      WHERE web_start_date IS NOT NULL;
  END IF;
END $$;
