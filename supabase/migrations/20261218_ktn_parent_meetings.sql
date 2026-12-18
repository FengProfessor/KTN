-- ============================================================================
-- KHỔNG TỬ NHÍ — HỆ THỐNG NHẮC LỊCH HỌP PHỤ HUYNH & MINH CHỨNG ĐÃ HỌP (2026-12-18)
-- Gồm 3 bảng:
--   1. ktn_parent_meeting_settings      (Cấu hình quy tắc mặc định, giờ gửi & mẫu câu)
--   2. ktn_parent_meeting_class_configs (Mốc họp từng lớp & trạng thái duyệt tay)
--   3. ktn_parent_meeting_events        (Theo dõi từng kỳ họp, nhịp 1/2, minh chứng ảnh/video)
-- Idempotent 100%, chạy an toàn trên PGlite lẫn Supabase Production.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.ktn_parent_meeting_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ktn_parent_meeting_class_configs (
  class_code TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  review_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending', 'approved')),
  milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
  repeat_every INTEGER NULL CHECK (repeat_every IS NULL OR repeat_every BETWEEN 1 AND 100),
  repeat_offset INTEGER NULL CHECK (repeat_offset IS NULL OR repeat_offset BETWEEN 1 AND 100),
  rule_key TEXT NOT NULL DEFAULT '',
  approved_by TEXT NOT NULL DEFAULT '',
  approved_at TIMESTAMPTZ NULL,
  updated_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ktn_parent_meeting_events (
  id TEXT PRIMARY KEY,
  class_code TEXT NOT NULL,
  milestone_session INTEGER NOT NULL CHECK (milestone_session >= 1),
  status TEXT NOT NULL DEFAULT 'due'
    CHECK (status IN ('due', 'completed', 'skipped')),
  phase1_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (phase1_status IN ('pending', 'queued', 'sent', 'skipped')),
  phase1_scheduled_for TIMESTAMPTZ NULL,
  phase1_sent_at TIMESTAMPTZ NULL,
  phase2_sent_at TIMESTAMPTZ NULL,
  last_reminded_at TIMESTAMPTZ NULL,
  teacher_nudge_count INTEGER NOT NULL DEFAULT 0 CHECK (teacher_nudge_count >= 0),
  last_teacher_nudge_at TIMESTAMPTZ NULL,
  held_date TEXT NULL,
  proof_image_url TEXT NOT NULL DEFAULT '',
  recording_url TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  completed_by_email TEXT NOT NULL DEFAULT '',
  completed_by_name TEXT NOT NULL DEFAULT '',
  completed_by_role TEXT NOT NULL DEFAULT '',
  completed_at TIMESTAMPTZ NULL,
  triggered_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ktn_parent_meeting_events_class_milestone UNIQUE (class_code, milestone_session)
);

CREATE INDEX IF NOT EXISTS idx_ktn_pm_class_configs_review
  ON public.ktn_parent_meeting_class_configs (review_status, enabled);

CREATE INDEX IF NOT EXISTS idx_ktn_pm_events_class
  ON public.ktn_parent_meeting_events (class_code, milestone_session);

CREATE INDEX IF NOT EXISTS idx_ktn_pm_events_queued
  ON public.ktn_parent_meeting_events (phase1_status, phase1_scheduled_for)
  WHERE phase1_status = 'queued';

CREATE INDEX IF NOT EXISTS idx_ktn_pm_events_status
  ON public.ktn_parent_meeting_events (status, last_reminded_at);

ALTER TABLE public.ktn_parent_meeting_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_parent_meeting_class_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_parent_meeting_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ktn_parent_meeting_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_parent_meeting_class_configs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_parent_meeting_events FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.ktn_parent_meeting_settings TO service_role;
GRANT ALL ON TABLE public.ktn_parent_meeting_class_configs TO service_role;
GRANT ALL ON TABLE public.ktn_parent_meeting_events TO service_role;

COMMIT;
