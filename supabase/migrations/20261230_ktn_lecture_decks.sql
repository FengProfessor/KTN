-- ============================================================================
-- KHỔNG TỬ NHÍ — KHO BÀI GIẢNG HTML THEO LỘ (2026-12-30)
-- Bảng metadata bài giảng HTML chỉ xem / trình chiếu, không cho tải xuống.
-- Tệp HTML nén gzip lưu riêng tại kho private (prefix lecture-decks/).
-- Idempotent 100%, chạy an toàn trên PGlite lẫn Supabase Production.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.ktn_lecture_decks (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL,
  title TEXT NOT NULL,
  lesson_number INTEGER NULL CHECK (lesson_number IS NULL OR (lesson_number >= 1 AND lesson_number <= 500)),
  description TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT 'lecture.html',
  file_size INTEGER NOT NULL DEFAULT 0 CHECK (file_size >= 0),
  storage_key TEXT NOT NULL,
  storage_backend TEXT NOT NULL DEFAULT 'supabase' CHECK (storage_backend IN ('r2', 'supabase')),
  content_sha256 TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  uploaded_by_email TEXT NOT NULL DEFAULT '',
  uploaded_by_name TEXT NOT NULL DEFAULT '',
  uploaded_by_tier TEXT NOT NULL DEFAULT 'senior',
  updated_by_email TEXT NOT NULL DEFAULT '',
  updated_by_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ktn_lecture_decks_track_active
  ON public.ktn_lecture_decks (track_id, active, lesson_number, sort_order, created_at DESC);

ALTER TABLE public.ktn_lecture_decks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ktn_lecture_decks FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.ktn_lecture_decks TO service_role;

COMMIT;
