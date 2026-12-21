-- ============================================================================
-- KHỔNG TỬ NHÍ — PER-SHIFT SESSION SLOT START TIME (2026-12-21)
-- 100% Idempotent: an toàn khi chạy trên DB trống (PGlite) lẫn Supabase Live.
-- Lưu giờ bắt đầu ca (HH:MM) cho từng buổi dạy để tách độc lập 2+ ca cùng ngày.
-- ============================================================================

BEGIN;

ALTER TABLE IF EXISTS public.ktn_class_sessions
  ADD COLUMN IF NOT EXISTS slot_start_time TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_ktn_class_sessions_class_date_slot
  ON public.ktn_class_sessions (class_code, session_date, slot_start_time);

COMMIT;
