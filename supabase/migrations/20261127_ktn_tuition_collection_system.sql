-- ============================================================================
-- KHỔNG TỬ NHÍ — HỆ THỐNG THU HỌC PHÍ & NHẮC PHÍ ĐA LUỒNG (2026-11-27)
-- Chuẩn hóa bảng kế hoạch thu phí theo lớp, sổ thu phí từng học viên và log nhắc phí.
-- Idempotent 100%, dùng được lặp lại an toàn trên mọi môi trường Supabase / PostgreSQL.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.ktn_class_tuition_plans (
  class_code TEXT PRIMARY KEY,
  cycle_label TEXT NOT NULL DEFAULT '',
  default_amount INTEGER NOT NULL DEFAULT 0 CHECK (default_amount >= 0),
  due_date DATE NULL,
  warn_days_before INTEGER NOT NULL DEFAULT 5 CHECK (warn_days_before BETWEEN 1 AND 30),
  overlay_mode TEXT NOT NULL DEFAULT 'gentle_banner'
    CHECK (overlay_mode IN ('gentle_banner', 'blocking_modal')),
  strict_lock BOOLEAN NOT NULL DEFAULT FALSE,
  marked_fully_paid BOOLEAN NOT NULL DEFAULT FALSE,
  bank_note TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ktn_student_tuition_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_code TEXT NOT NULL,
  student_email TEXT NOT NULL,
  student_code TEXT NULL,
  student_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'unpaid'
    CHECK (status IN ('paid', 'partial', 'unpaid', 'exempt')),
  amount_due INTEGER NOT NULL DEFAULT 0 CHECK (amount_due >= 0),
  amount_paid INTEGER NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  due_date DATE NULL,
  paid_at TIMESTAMPTZ NULL,
  paid_method TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  transfer_claimed_at TIMESTAMPTZ NULL,
  transfer_note TEXT NOT NULL DEFAULT '',
  teacher_reported_at TIMESTAMPTZ NULL,
  teacher_report_note TEXT NOT NULL DEFAULT '',
  last_reminded_at TIMESTAMPTZ NULL,
  reminder_count INTEGER NOT NULL DEFAULT 0 CHECK (reminder_count >= 0),
  updated_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ktn_student_tuition_ledger_class_email UNIQUE (class_code, student_email)
);

ALTER TABLE public.ktn_student_tuition_ledger
  ADD COLUMN IF NOT EXISTS teacher_reported_at TIMESTAMPTZ NULL;
ALTER TABLE public.ktn_student_tuition_ledger
  ADD COLUMN IF NOT EXISTS teacher_report_note TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.ktn_tuition_reminder_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id TEXT NOT NULL UNIQUE,
  class_code TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  recipient_role TEXT NOT NULL DEFAULT 'student'
    CHECK (recipient_role IN ('student', 'teacher', 'admin')),
  reminder_type TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'in_app_and_push',
  sent_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ktn_class_tuition_plans_due_date
  ON public.ktn_class_tuition_plans (marked_fully_paid, due_date);

CREATE INDEX IF NOT EXISTS idx_ktn_student_tuition_ledger_class_due
  ON public.ktn_student_tuition_ledger (class_code, status, due_date);

CREATE INDEX IF NOT EXISTS idx_ktn_student_tuition_ledger_student_status
  ON public.ktn_student_tuition_ledger (LOWER(student_email), status);

CREATE INDEX IF NOT EXISTS idx_ktn_tuition_reminder_logs_class_created
  ON public.ktn_tuition_reminder_logs (class_code, created_at DESC);

ALTER TABLE public.ktn_class_tuition_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_student_tuition_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_tuition_reminder_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ktn_class_tuition_plans FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_student_tuition_ledger FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_tuition_reminder_logs FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.ktn_class_tuition_plans TO service_role;
GRANT ALL ON TABLE public.ktn_student_tuition_ledger TO service_role;
GRANT ALL ON TABLE public.ktn_tuition_reminder_logs TO service_role;

COMMIT;
