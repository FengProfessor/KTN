-- ============================================================================
-- KHỔNG TỬ NHÍ — KTN CLASS SCHEDULES V2 METADATA COLUMNS (2026-12-06)
-- 100% Idempotent: an toàn khi chạy trên DB trống (PGlite) lẫn Supabase Live.
-- Bổ sung 6 cột metadata từ CLASS_SCHEDULE_CONFIG để đọc/ghi hoàn toàn qua bảng
-- ktn_class_schedules, giảm tải cho bảng ktn_dlp_alerts.
-- ============================================================================

DO $$
BEGIN
  IF to_regclass('public.ktn_class_schedules') IS NOT NULL THEN
    ALTER TABLE public.ktn_class_schedules
      ADD COLUMN IF NOT EXISTS session_meeting_urls JSONB NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE public.ktn_class_schedules
      ADD COLUMN IF NOT EXISTS last_meeting_url TEXT NOT NULL DEFAULT '';
    ALTER TABLE public.ktn_class_schedules
      ADD COLUMN IF NOT EXISTS last_meeting_url_at TIMESTAMPTZ;
    ALTER TABLE public.ktn_class_schedules
      ADD COLUMN IF NOT EXISTS updated_by_name TEXT NOT NULL DEFAULT '';
    ALTER TABLE public.ktn_class_schedules
      ADD COLUMN IF NOT EXISTS updated_by_role TEXT NOT NULL DEFAULT '';
    ALTER TABLE public.ktn_class_schedules
      ADD COLUMN IF NOT EXISTS history JSONB NOT NULL DEFAULT '[]'::jsonb;

    CREATE INDEX IF NOT EXISTS idx_ktn_class_schedules_status
      ON public.ktn_class_schedules (status);

    IF to_regclass('public.ktn_dlp_alerts') IS NOT NULL THEN
      DECLARE
        v_row RECORD;
        v_cfg JSONB;
        v_class_code TEXT;
        v_days_of_week JSONB;
        v_day_of_week TEXT;
        v_schedule_slots JSONB;
        v_start_time TEXT;
        v_end_time TEXT;
        v_timezone TEXT;
        v_effective_from TEXT;
        v_effective_until TEXT;
        v_mode TEXT;
        v_meeting_url TEXT;
        v_custom_sessions JSONB;
        v_exceptions JSONB;
        v_status TEXT;
        v_updated_by TEXT;
        v_updated_at TIMESTAMPTZ;
        v_session_meeting_urls JSONB;
        v_last_meeting_url TEXT;
        v_last_meeting_url_at TIMESTAMPTZ;
        v_updated_by_name TEXT;
        v_updated_by_role TEXT;
        v_history JSONB;
      BEGIN
        FOR v_row IN
          SELECT id, blocked_content, created_at
          FROM public.ktn_dlp_alerts
          WHERE room_id = 'CLASS_SCHEDULE_CONFIG'
            AND id LIKE 'SCHED_CFG_%'
        LOOP
          BEGIN
            v_class_code := UPPER(BTRIM(REGEXP_REPLACE(v_row.id, '^SCHED_CFG_', '')));
            IF v_class_code = '' OR v_row.blocked_content IS NULL OR BTRIM(v_row.blocked_content) = '' THEN
              CONTINUE;
            END IF;

            v_cfg := v_row.blocked_content::jsonb;
            IF jsonb_typeof(v_cfg) <> 'object' THEN
              CONTINUE;
            END IF;

            v_days_of_week := CASE
              WHEN jsonb_typeof(v_cfg->'daysOfWeek') = 'array' THEN v_cfg->'daysOfWeek'
              ELSE '[]'::jsonb
            END;
            SELECT COALESCE(string_agg(val, ','), '')
              INTO v_day_of_week
            FROM jsonb_array_elements_text(v_days_of_week) AS val;

            v_schedule_slots := CASE
              WHEN jsonb_typeof(v_cfg->'scheduleSlots') = 'array' THEN v_cfg->'scheduleSlots'
              ELSE '[]'::jsonb
            END;
            v_start_time := COALESCE(NULLIF(BTRIM(v_cfg->>'startTime'), ''), '19:30');
            v_end_time := COALESCE(NULLIF(BTRIM(v_cfg->>'endTime'), ''), '20:30');
            v_timezone := COALESCE(NULLIF(BTRIM(v_cfg->>'timezone'), ''), 'Asia/Ho_Chi_Minh');
            v_effective_from := NULLIF(BTRIM(v_cfg->>'effectiveFrom'), '');
            v_effective_until := NULLIF(BTRIM(v_cfg->>'effectiveUntil'), '');
            v_mode := COALESCE(NULLIF(BTRIM(COALESCE(v_cfg->>'scheduleMode', v_cfg->>'mode')), ''), 'weekly');
            v_meeting_url := COALESCE(v_cfg->>'meetingUrl', v_cfg->>'meeting_url', '');
            v_custom_sessions := CASE
              WHEN jsonb_typeof(v_cfg->'customSessions') = 'array' THEN v_cfg->'customSessions'
              ELSE '[]'::jsonb
            END;
            v_exceptions := CASE
              WHEN jsonb_typeof(v_cfg->'exceptions') = 'array' THEN v_cfg->'exceptions'
              ELSE '[]'::jsonb
            END;
            v_status := COALESCE(NULLIF(BTRIM(v_cfg->>'status'), ''), 'unconfirmed');
            v_updated_by := NULLIF(BTRIM(COALESCE(v_cfg->>'updatedBy', v_cfg->>'updated_by')), '');
            v_updated_at := COALESCE(
              NULLIF(BTRIM(COALESCE(v_cfg->>'updatedAt', v_cfg->>'updated_at')), '')::timestamptz,
              v_row.created_at,
              NOW()
            );

            v_session_meeting_urls := CASE
              WHEN jsonb_typeof(v_cfg->'sessionMeetingUrls') = 'object' THEN v_cfg->'sessionMeetingUrls'
              ELSE '{}'::jsonb
            END;
            v_last_meeting_url := COALESCE(v_cfg->>'lastMeetingUrl', '');
            v_last_meeting_url_at := NULLIF(BTRIM(v_cfg->>'lastMeetingUrlAt'), '')::timestamptz;
            v_updated_by_name := COALESCE(v_cfg->>'updatedByName', '');
            v_updated_by_role := COALESCE(v_cfg->>'updatedByRole', '');
            v_history := CASE
              WHEN jsonb_typeof(v_cfg->'history') = 'array' THEN v_cfg->'history'
              ELSE '[]'::jsonb
            END;

            UPDATE public.ktn_class_schedules
            SET
              session_meeting_urls = CASE
                WHEN session_meeting_urls = '{}'::jsonb THEN v_session_meeting_urls
                ELSE session_meeting_urls
              END,
              last_meeting_url = CASE
                WHEN last_meeting_url = '' THEN v_last_meeting_url
                ELSE last_meeting_url
              END,
              last_meeting_url_at = COALESCE(last_meeting_url_at, v_last_meeting_url_at),
              updated_by_name = CASE
                WHEN updated_by_name = '' THEN v_updated_by_name
                ELSE updated_by_name
              END,
              updated_by_role = CASE
                WHEN updated_by_role = '' THEN v_updated_by_role
                ELSE updated_by_role
              END,
              history = CASE
                WHEN history = '[]'::jsonb THEN v_history
                ELSE history
              END
            WHERE class_code = v_class_code
              AND (
                session_meeting_urls = '{}'::jsonb
                OR history = '[]'::jsonb
                OR last_meeting_url = ''
                OR updated_by_name = ''
                OR updated_by_role = ''
              );

            IF NOT FOUND THEN
              BEGIN
                INSERT INTO public.ktn_class_schedules (
                  class_code,
                  day_of_week,
                  days_of_week,
                  schedule_slots,
                  start_time,
                  end_time,
                  timezone,
                  effective_from,
                  effective_until,
                  mode,
                  meeting_url,
                  custom_sessions,
                  exceptions,
                  status,
                  updated_by,
                  updated_at,
                  session_meeting_urls,
                  last_meeting_url,
                  last_meeting_url_at,
                  updated_by_name,
                  updated_by_role,
                  history
                ) VALUES (
                  v_class_code,
                  v_day_of_week,
                  v_days_of_week,
                  v_schedule_slots,
                  v_start_time,
                  v_end_time,
                  v_timezone,
                  v_effective_from,
                  v_effective_until,
                  v_mode,
                  v_meeting_url,
                  v_custom_sessions,
                  v_exceptions,
                  v_status,
                  v_updated_by,
                  v_updated_at,
                  v_session_meeting_urls,
                  v_last_meeting_url,
                  v_last_meeting_url_at,
                  v_updated_by_name,
                  v_updated_by_role,
                  v_history
                )
                ON CONFLICT (class_code) DO NOTHING;
              EXCEPTION WHEN OTHERS THEN
                NULL;
              END;
            END IF;
          EXCEPTION WHEN OTHERS THEN
            NULL;
          END;
        END LOOP;
      END;
    END IF;
  END IF;
END $$;
