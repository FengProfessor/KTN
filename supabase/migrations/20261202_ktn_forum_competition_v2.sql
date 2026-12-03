-- ============================================================================
-- Migration: 20261202_ktn_forum_competition_v2.sql
-- Purpose:
--   1. Upgrade Lesson Q&A Forum tables for SLA tracking (2h business / 12h),
--      60-minute claim TTL, verified audio answers, and VN month keys.
--   2. Add idempotent monthly competition period lock table
--      (ktn_forum_competition_periods) with RLS service_role policy.
-- Note: Safe & idempotent (IF NOT EXISTS / DROP CONSTRAINT IF EXISTS).
-- ============================================================================

-- 1. Extend ktn_forum_questions for Claim TTL (60m) & SLA Reminder tracking
ALTER TABLE public.ktn_forum_questions
  ADD COLUMN IF NOT EXISTS claim_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS first_response_business_minutes INTEGER,
  ADD COLUMN IF NOT EXISTS sla_reminded_2h_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sla_reminded_12h_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_ktn_forum_questions_status_created_asc
  ON public.ktn_forum_questions (status, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_ktn_forum_questions_claim_expires
  ON public.ktn_forum_questions (status, claim_expires_at);

-- 2. Extend ktn_forum_answers for verified pronunciation audio & response SLA
ALTER TABLE public.ktn_forum_answers
  ADD COLUMN IF NOT EXISTS audio_url TEXT,
  ADD COLUMN IF NOT EXISTS audio_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS response_business_minutes INTEGER;

-- 3. Extend ktn_teacher_contribution_events for VN month keys, audio, fast SLA & revocations
ALTER TABLE public.ktn_teacher_contribution_events
  ADD COLUMN IF NOT EXISTS month_key TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS revoked_event_id TEXT;

ALTER TABLE public.ktn_teacher_contribution_events
  DROP CONSTRAINT IF EXISTS ktn_teacher_contribution_events_event_type_check;

ALTER TABLE public.ktn_teacher_contribution_events
  ADD CONSTRAINT ktn_teacher_contribution_events_event_type_check
  CHECK (event_type IN (
    'substantive_answer',
    'answer_created',
    'fast_response',
    'marked_helpful',
    'helpful_vote',
    'accepted_answer',
    'verified_guidance_video',
    'video_attached',
    'audio_attached',
    'long_pending_resolved',
    'answer_hidden_revoke',
    'period_bonus',
    'admin_adjustment',
    'admin_adjust',
    'admin_revoke'
  ));

UPDATE public.ktn_teacher_contribution_events
SET month_key = TO_CHAR(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM')
WHERE COALESCE(month_key, '') = '' AND created_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ktn_teacher_contrib_month_email
  ON public.ktn_teacher_contribution_events (month_key, LOWER(teacher_email), created_at DESC);

-- 4. Monthly Competition Period Lock & Snapshot table
CREATE TABLE IF NOT EXISTS public.ktn_forum_competition_periods (
  month_key TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'open'
    CONSTRAINT ktn_forum_competition_periods_status_check
    CHECK (status IN ('open', 'locked')),
  locked_at TIMESTAMPTZ,
  locked_by_email TEXT,
  locked_by_name TEXT,
  lock_note TEXT NOT NULL DEFAULT '',
  unlocked_at TIMESTAMPTZ,
  unlocked_by_email TEXT,
  unlock_reason TEXT NOT NULL DEFAULT '',
  points_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  snapshot_leaderboard JSONB NOT NULL DEFAULT '[]'::jsonb,
  snapshot_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.ktn_forum_competition_periods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_only_ktn_forum_competition_periods
  ON public.ktn_forum_competition_periods;

CREATE POLICY service_role_only_ktn_forum_competition_periods
  ON public.ktn_forum_competition_periods
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

GRANT ALL ON TABLE public.ktn_forum_competition_periods TO service_role;
