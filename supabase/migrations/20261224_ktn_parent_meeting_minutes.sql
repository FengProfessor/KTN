-- ============================================================================
-- KHỔNG TỬ NHÍ — NÂNG CẤP CHỐT NGÀY HỌP PHỤ HUYNH & BIÊN BẢN GỬI TRUNG TÂM (2026-12-24)
-- Bổ sung vào bảng ktn_parent_meeting_events:
--   - scheduled_date        : Ngày họp trong ngày do Giáo viên/Quản lý chốt (YYYY-MM-DD)
--   - scheduled_by_email    : Người chốt ngày họp
--   - scheduled_at          : Thời điểm chốt ngày họp
--   - evening_nudge_sent_at : Dấu thời gian nhắc riêng Giáo viên buổi tối (20:00 VN) nếu chưa nộp biên bản
--   - minutes_data          : JSONB lưu biên bản có cấu trúc (điểm danh PH tham dự, tình hình lớp,
--                             ý kiến PH / đề xuất cần TT hỗ trợ, tệp biên bản đính kèm)
-- Idempotent 100%, tương thích PGlite & Supabase Production.
-- ============================================================================

BEGIN;

ALTER TABLE public.ktn_parent_meeting_events
  ADD COLUMN IF NOT EXISTS scheduled_date TEXT NULL,
  ADD COLUMN IF NOT EXISTS scheduled_by_email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS evening_nudge_sent_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS minutes_data JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_ktn_pm_events_scheduled_date
  ON public.ktn_parent_meeting_events (status, scheduled_date)
  WHERE scheduled_date IS NOT NULL;

COMMIT;
