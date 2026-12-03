-- ============================================================================
-- KTN NOTIFICATIONS, PUSH DELIVERY & DATABASE BOOST MIGRATION (2026-11-26)
-- 1. Align ktn_canonical_course_id(text) with Worker COURSE_CHAT_ALIASES (+HSK_MINI).
-- 2. Protect ktn_push_delivery_logs against ACK downgrade race (DELIVERED_ACK
--    can never be overwritten back to QUEUED/SENT by late batch upserts).
-- 3. Upgrade ktn_get_notification_bundle(...):
--    - Restore missing columns: teacher_feedback (student/admin homeworks),
--      course_id (admin orders & homeworks), score (admin homeworks).
--    - Eliminate unconditional 500+500 forum scans for students without courses
--      and inactive teachers; scope student forum answers to relevant questions.
--    - Skip student teachers/courses table scans when no private teacher messages exist.
--    - Include multi-class students via aliases (__class:<CODE>) in teacher branch.
-- 4. Add high-impact composite, functional, partial & GIN indexes matching live
--    Worker and RPC query predicates (100% defensive & idempotent).
-- ============================================================================

BEGIN;

-- 1. Safe JSONB parser helper (never crashes on malformed legacy blocked_content)
CREATE OR REPLACE FUNCTION public.ktn_try_parse_jsonb(p_raw TEXT)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF p_raw IS NULL OR BTRIM(p_raw) = '' THEN
    RETURN '{}'::jsonb;
  END IF;
  RETURN p_raw::jsonb;
EXCEPTION WHEN OTHERS THEN
  RETURN '{}'::jsonb;
END;
$$;

-- 2. Keep canonical course IDs in sync with Worker COURSE_CHAT_ALIASES
CREATE OR REPLACE FUNCTION public.ktn_canonical_course_id(p_raw TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT CASE LOWER(BTRIM(COALESCE(p_raw, '')))
    WHEN 'hsk1' THEN '6adadba969897b0002482ca5'
    WHEN 'hsk1-30' THEN '6adadba969897b0002482ca5'
    WHEN 'hsk2' THEN '6af2d9719a8b000002ad4bc0'
    WHEN 'hsk2-30' THEN '6af2d9719a8b000002ad4bc0'
    WHEN 'hsk2-3.0' THEN '6af2d9719a8b000002ad4bc0'
    WHEN 'cfk1' THEN '65e7704a9ea90c00080d5195'
    WHEN 'cfk-01' THEN '65e7704a9ea90c00080d5195'
    WHEN 'cfk' THEN '65e7704a9ea90c00080d5195'
    WHEN '65e7688d524c58000836593b' THEN '65e7704a9ea90c00080d5195'
    WHEN 'cfk-03' THEN '661528ea42af880008944573'
    WHEN 'mini-01' THEN '65e7636a0a1b61000825c2ef'
    WHEN 'mini-02' THEN '6600fa477c18b80008c53c88'
    WHEN 'mini-03' THEN '6600fa7da2bfe10008834e13'
    WHEN 'yct1' THEN '65e769bd637339000870618f'
    WHEN 'kids-01' THEN '65e769bd637339000870618f'
    WHEN 'kids-02' THEN '66028938bfd6c90008b816e1'
    WHEN 'kids-03' THEN '6638bd09a7367400085c7ab2'
    WHEN 'kids-04' THEN '678d14b960eae20002ddf8fe'
    WHEN 'kids-05' THEN '67a7290a5fdc26000238b4e9'
    WHEN 'kids-06' THEN '67a869302ecb9c000257d966'
    WHEN 'junior-01' THEN '65e772a1767c56000829518e'
    WHEN 'junior-03' THEN '6638c76dfac274000876cd13'
    WHEN 'yct-04' THEN '6983672f409cc20002e530b8'
    WHEN 'pron-01' THEN '65e76a533f5e7c00086715d7'
    WHEN 'hanzi-01' THEN '67bebce067dba000027d8119'
    WHEN 'hsk-mini' THEN 'HSK_MINI'
    WHEN 'hsk_mini' THEN 'HSK_MINI'
    ELSE LOWER(BTRIM(COALESCE(p_raw, '')))
  END;
$$;

-- 3. Monotonic ACK protection on ktn_push_delivery_logs (prevents race downgrade)
CREATE OR REPLACE FUNCTION public.ktn_push_delivery_logs_protect_ack()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status = 'DELIVERED_ACK' AND NEW.status IN ('QUEUED', 'SENT', 'FAILED', 'SKIPPED') THEN
    NEW.status := 'DELIVERED_ACK';
    IF NEW.status = 'DELIVERED_ACK' AND COALESCE(NEW.gateway_error, '') <> '' THEN
      NEW.gateway_error := COALESCE(OLD.gateway_error, '');
    END IF;
  END IF;
  IF OLD.acked_at IS NOT NULL AND NEW.acked_at IS NULL THEN
    NEW.acked_at := OLD.acked_at;
  END IF;
  IF OLD.sent_at IS NOT NULL AND NEW.sent_at IS NULL THEN
    NEW.sent_at := OLD.sent_at;
  END IF;
  IF NEW.status = 'DELIVERED_ACK' AND NEW.acked_at IS NULL THEN
    NEW.acked_at := COALESCE(OLD.acked_at, NOW());
  END IF;
  NEW.updated_at := GREATEST(COALESCE(NEW.updated_at, NOW()), COALESCE(OLD.updated_at, NOW()));
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.ktn_push_delivery_logs') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_ktn_push_delivery_logs_protect_ack ON public.ktn_push_delivery_logs;
    CREATE TRIGGER trg_ktn_push_delivery_logs_protect_ack
      BEFORE UPDATE ON public.ktn_push_delivery_logs
      FOR EACH ROW
      EXECUTE FUNCTION public.ktn_push_delivery_logs_protect_ack();
  END IF;
END $$;

-- 4. High-impact functional, partial & GIN indexes matching live queries
DO $$
BEGIN
  -- 4.1 ktn_dlp_alerts: functional index matching LOWER(BTRIM(COALESCE(sender_email,'')))
  IF to_regclass('public.ktn_dlp_alerts') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_dlp_alerts' AND column_name = 'room_id')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_dlp_alerts' AND column_name = 'sender_email')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_dlp_alerts' AND column_name = 'created_at') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_dlp_alerts_room_norm_sender_created
        ON public.ktn_dlp_alerts (room_id, LOWER(BTRIM(COALESCE(sender_email, ''))), created_at DESC);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_dlp_alerts' AND column_name = 'room_id')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_dlp_alerts' AND column_name = 'reason')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_dlp_alerts' AND column_name = 'created_at') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_dlp_alerts_room_reason_created
        ON public.ktn_dlp_alerts (room_id, reason, created_at DESC);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_dlp_alerts' AND column_name = 'room_id')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_dlp_alerts' AND column_name = 'created_at') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_dlp_alerts_retention_cleanup
        ON public.ktn_dlp_alerts (created_at ASC)
        WHERE room_id IN ('AUTH_REVOKED', 'PUSH_EVENT_DEDUP', 'CLASS_REMINDER_LOG');
    END IF;
  END IF;

  -- 4.2 ktn_students: GIN indexes on aliases & enrolled_classes JSONB for multi-class lookups
  IF to_regclass('public.ktn_students') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'ktn_students'
        AND column_name = 'aliases' AND data_type = 'jsonb'
    ) THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_students_aliases_gin
        ON public.ktn_students USING GIN (aliases jsonb_path_ops);
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'ktn_students'
        AND column_name = 'enrolled_classes' AND data_type = 'jsonb'
    ) THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_students_enrolled_classes_gin
        ON public.ktn_students USING GIN (enrolled_classes jsonb_path_ops);
    END IF;
  END IF;

  -- 4.3 ktn_messages: partial indexes for teacher private inbox + daily video retention cleanup
  IF to_regclass('public.ktn_messages') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_messages' AND column_name = 'room_id')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_messages' AND column_name = 'sender_role')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_messages' AND column_name = 'created_at') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_messages_student_priv_created
        ON public.ktn_messages (created_at DESC, id DESC)
        WHERE room_id LIKE 'student:%' AND sender_role = 'student';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_messages' AND column_name = 'attachment_url')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_messages' AND column_name = 'created_at') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_messages_active_attachments_created
        ON public.ktn_messages (created_at ASC, id ASC)
        WHERE attachment_url IS NOT NULL AND attachment_url <> '' AND attachment_url NOT LIKE '#%';
      CREATE INDEX IF NOT EXISTS idx_ktn_messages_active_videos_created
        ON public.ktn_messages (created_at ASC, id ASC)
        WHERE attachment_url IS NOT NULL
          AND attachment_url <> ''
          AND attachment_url NOT LIKE '#%'
          AND (
            attachment_url ILIKE '%kind=video%'
            OR attachment_url ILIKE '%mime=video%'
            OR attachment_url ILIKE '%.mp4%'
            OR attachment_url ILIKE '%.mov%'
            OR attachment_url ILIKE '%.m4v%'
          );
    END IF;
  END IF;

  -- 4.4 ktn_homeworks: functional indexes matching ktn_get_notification_bundle predicates
  IF to_regclass('public.ktn_homeworks') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_homeworks' AND column_name = 'student_email')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_homeworks' AND column_name = 'updated_at') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_homeworks_norm_student_updated
        ON public.ktn_homeworks (LOWER(BTRIM(COALESCE(student_email, ''))), updated_at DESC);
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_homeworks' AND column_name = 'class_code')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_homeworks' AND column_name = 'status')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_homeworks' AND column_name = 'submitted_at') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_homeworks_norm_class_status_submitted
        ON public.ktn_homeworks (UPPER(BTRIM(COALESCE(class_code, ''))), status, submitted_at DESC);
    END IF;
  END IF;

  -- 4.5 ktn_class_sessions: normalized class_code + updated_at DESC
  IF to_regclass('public.ktn_class_sessions') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_class_sessions' AND column_name = 'class_code')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_class_sessions' AND column_name = 'updated_at') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_class_sessions_norm_class_updated
        ON public.ktn_class_sessions (UPPER(BTRIM(class_code)), updated_at DESC);
    END IF;
  END IF;

  -- 4.6 ktn_push_delivery_logs: retention cleanup & fallback ACK index
  IF to_regclass('public.ktn_push_delivery_logs') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_ktn_push_delivery_logs_queued_at
      ON public.ktn_push_delivery_logs (queued_at ASC);
    CREATE INDEX IF NOT EXISTS idx_ktn_push_delivery_logs_event_status
      ON public.ktn_push_delivery_logs (event_id, status);
  END IF;

  -- 4.7 ktn_push_subscriptions: self & admin diagnostics ordering
  IF to_regclass('public.ktn_push_subscriptions') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_push_subscriptions' AND column_name = 'user_email')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'ktn_push_subscriptions' AND column_name = 'updated_at') THEN
      CREATE INDEX IF NOT EXISTS idx_ktn_push_subs_user_updated
        ON public.ktn_push_subscriptions (user_email, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ktn_push_subs_updated
        ON public.ktn_push_subscriptions (updated_at DESC);
    END IF;
  END IF;
END $$;

-- 5. Upgraded single-roundtrip notification bundler RPC
CREATE OR REPLACE FUNCTION public.ktn_get_notification_bundle(
  p_email TEXT,
  p_role TEXT DEFAULT 'student',
  p_session_classes TEXT[] DEFAULT '{}',
  p_session_courses TEXT[] DEFAULT '{}'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email TEXT := LOWER(BTRIM(COALESCE(p_email, '')));
  v_role TEXT := LOWER(BTRIM(COALESCE(p_role, 'student')));
  v_user_alerts JSONB := '[]'::jsonb;
  v_schedule_events JSONB := '[]'::jsonb;
  v_forum_questions_tbl JSONB := '[]'::jsonb;
  v_forum_questions_alerts JSONB := '[]'::jsonb;

  v_stu public.ktn_students%ROWTYPE;
  v_classes TEXT[] := '{}';
  v_courses TEXT[] := '{}';
  v_rooms TEXT[] := '{}';
  v_stu_classes JSONB := '[]'::jsonb;
  v_stu_homeworks JSONB := '[]'::jsonb;
  v_stu_sessions JSONB := '[]'::jsonb;
  v_stu_messages JSONB := '[]'::jsonb;
  v_stu_teachers JSONB := '[]'::jsonb;
  v_stu_courses JSONB := '[]'::jsonb;
  v_has_priv_teacher_msg BOOLEAN := FALSE;
  v_forum_follows_tbl JSONB := '[]'::jsonb;
  v_forum_follows_alerts JSONB := '[]'::jsonb;
  v_followed_q_ids TEXT[] := '{}';
  v_relevant_q_ids TEXT[] := '{}';
  v_relevant_ans_reasons TEXT[] := '{}';
  v_forum_answers_tbl JSONB := '[]'::jsonb;
  v_forum_answers_alerts JSONB := '[]'::jsonb;

  v_tea public.ktn_teachers%ROWTYPE;
  v_tea_active BOOLEAN := FALSE;
  v_assigned_classes TEXT[] := '{}';
  v_assigned_courses TEXT[] := '{}';
  v_tea_rooms TEXT[] := '{}';
  v_tea_classes JSONB := '[]'::jsonb;
  v_tea_courses JSONB := '[]'::jsonb;
  v_tea_homeworks JSONB := '[]'::jsonb;
  v_tea_group_msgs JSONB := '[]'::jsonb;
  v_tea_class_students JSONB := '[]'::jsonb;
  v_tea_class_stu_rooms TEXT[] := '{}';
  v_tea_class_priv_msgs JSONB := '[]'::jsonb;
  v_tea_course_priv_msgs JSONB := '[]'::jsonb;
  v_priv_student_emails TEXT[] := '{}';
  v_tea_extra_priv_students JSONB := '[]'::jsonb;
  v_grant_reqs_tbl JSONB := '[]'::jsonb;
  v_grant_reqs_alerts JSONB := '[]'::jsonb;

  v_adm_classes JSONB := '[]'::jsonb;
  v_adm_orders JSONB := '[]'::jsonb;
  v_adm_homeworks JSONB := '[]'::jsonb;
  v_adm_messages JSONB := '[]'::jsonb;
BEGIN
  IF v_email = '' THEN
    RETURN jsonb_build_object('version', 1, 'error', 'MISSING_EMAIL');
  END IF;

  -- Fetch state rows (NOTIF_PREFS, NOTIF_READ_STATE) independently from unbounded event rows
  -- so high notification volume (>200) can NEVER evict user prefs or read state.
  SELECT COALESCE(
    jsonb_agg(
      to_jsonb(t)
      ORDER BY t.created_at DESC NULLS LAST, (t.id = 'NPREF_' || v_email) DESC
    ),
    '[]'::jsonb
  )
  INTO v_user_alerts
  FROM (
    (
      SELECT *
      FROM public.ktn_dlp_alerts
      WHERE room_id = 'NOTIF_PREFS'
        AND (
          LOWER(BTRIM(COALESCE(sender_email, ''))) = v_email
          OR id = ('NPREF_' || v_email)
        )
      ORDER BY created_at DESC NULLS LAST, (id = 'NPREF_' || v_email) DESC
      LIMIT 5
    )
    UNION ALL
    (
      SELECT *
      FROM public.ktn_dlp_alerts
      WHERE room_id = 'NOTIF_READ_STATE'
        AND LOWER(BTRIM(COALESCE(sender_email, ''))) = v_email
      ORDER BY created_at DESC NULLS LAST
      LIMIT 50
    )
    UNION ALL
    (
      SELECT *
      FROM public.ktn_dlp_alerts
      WHERE room_id = 'KTN_LIFECYCLE_NOTIFICATION'
        AND LOWER(BTRIM(COALESCE(sender_email, ''))) = v_email
      ORDER BY created_at DESC NULLS LAST
      LIMIT 40
    )
    UNION ALL
    (
      SELECT *
      FROM public.ktn_dlp_alerts
      WHERE room_id = 'CLASS_REMINDER_LOG'
        AND LOWER(BTRIM(COALESCE(sender_email, ''))) = v_email
      ORDER BY created_at DESC NULLS LAST
      LIMIT 20
    )
  ) t;

  -- Role 1: Student
  IF v_role = 'student' THEN
    SELECT *
    INTO v_stu
    FROM public.ktn_students
    WHERE LOWER(BTRIM(email)) = v_email
    LIMIT 1;

    IF v_stu.email IS NOT NULL THEN
      SELECT COALESCE(ARRAY_AGG(DISTINCT cls_item), '{}')
      INTO v_classes
      FROM (
        SELECT UPPER(BTRIM(v_stu.class_code)) AS cls_item
        WHERE v_stu.class_code IS NOT NULL AND BTRIM(v_stu.class_code) <> ''
        UNION ALL
        SELECT UPPER(BTRIM(elem))
        FROM jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(to_jsonb(v_stu)->'enrolled_classes') = 'array'
               THEN to_jsonb(v_stu)->'enrolled_classes' ELSE '[]'::jsonb END
        ) AS elem
        WHERE BTRIM(elem) <> ''
        UNION ALL
        SELECT UPPER(BTRIM(SUBSTRING(elem FROM 9)))
        FROM jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(to_jsonb(v_stu)->'aliases') = 'array'
               THEN to_jsonb(v_stu)->'aliases' ELSE '[]'::jsonb END
        ) AS elem
        WHERE LOWER(elem) LIKE '__class:%' AND BTRIM(SUBSTRING(elem FROM 9)) <> ''
      ) c_src
      WHERE cls_item IS NOT NULL AND cls_item <> '';

      SELECT COALESCE(ARRAY_AGG(DISTINCT cid_norm), '{}')
      INTO v_courses
      FROM (
        SELECT public.ktn_canonical_course_id(
          CASE
            WHEN jsonb_typeof(elem) = 'string' THEN elem #>> '{}'
            WHEN jsonb_typeof(elem) = 'object' THEN COALESCE(elem->>'id', elem->>'_id', '')
            ELSE ''
          END
        ) AS cid_norm
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(to_jsonb(v_stu)->'online_courses') = 'array'
               THEN to_jsonb(v_stu)->'online_courses' ELSE '[]'::jsonb END
        ) AS elem
      ) oc_src
      WHERE cid_norm <> '';
    END IF;

    SELECT COALESCE(ARRAY_AGG(DISTINCT r), '{}')
    INTO v_rooms
    FROM (
      SELECT 'student:' || v_email AS r
      UNION ALL
      SELECT c FROM unnest(v_classes) AS c
      UNION ALL
      SELECT 'class:' || c FROM unnest(v_classes) AS c
      UNION ALL
      SELECT 'course:' || cid FROM unnest(v_courses) AS cid
      UNION ALL
      SELECT 'course:' || LOWER(cid) FROM unnest(v_courses) AS cid
    ) rm;

    IF CARDINALITY(v_classes) > 0 THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
      INTO v_schedule_events
      FROM (
        SELECT *
        FROM public.ktn_dlp_alerts
        WHERE room_id = 'CLASS_SCHEDULE_EVENT'
        ORDER BY created_at DESC NULLS LAST
        LIMIT 20
      ) t;

      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
      INTO v_stu_classes
      FROM (
        SELECT id, active, teacher_email, teacher_code
        FROM public.ktn_classes
        WHERE UPPER(BTRIM(id)) = ANY(v_classes)
      ) t;

      SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.updated_at DESC NULLS LAST), '[]'::jsonb)
      INTO v_stu_sessions
      FROM (
        SELECT *
        FROM public.ktn_class_sessions
        WHERE UPPER(BTRIM(class_code)) = ANY(v_classes)
        ORDER BY updated_at DESC NULLS LAST
        LIMIT 10
      ) t;
    END IF;

    SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.updated_at DESC NULLS LAST), '[]'::jsonb)
    INTO v_stu_homeworks
    FROM (
      SELECT
        id,
        student_email,
        student_name,
        class_code,
        course_id,
        lesson_num,
        lesson_title,
        status,
        score,
        teacher_feedback,
        graded_at,
        submitted_at,
        updated_at
      FROM public.ktn_homeworks
      WHERE LOWER(BTRIM(COALESCE(student_email, ''))) = v_email
      ORDER BY updated_at DESC NULLS LAST
      LIMIT 20
    ) t;

    SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
    INTO v_stu_messages
    FROM (
      SELECT *
      FROM public.ktn_messages
      WHERE room_id = ANY(v_rooms)
        AND LOWER(BTRIM(COALESCE(sender_email, ''))) <> v_email
      ORDER BY created_at DESC NULLS LAST
      LIMIT 10
    ) t;

    -- Only load teacher/course directory when a private teacher message exists in v_stu_messages
    SELECT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(v_stu_messages) AS m
      WHERE (m->>'room_id') ILIKE 'student:%'
        AND COALESCE(m->>'sender_role', '') = 'teacher'
    )
    INTO v_has_priv_teacher_msg;

    IF v_has_priv_teacher_msg THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
      INTO v_stu_teachers
      FROM (
        SELECT
          code,
          email,
          active,
          aliases,
          COALESCE((to_jsonb(ktn_teachers)->'assigned_courses'), '[]'::jsonb) AS assigned_courses
        FROM public.ktn_teachers
        WHERE COALESCE(active, true) = true
        LIMIT 1000
      ) t;

      SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
      INTO v_stu_courses
      FROM (
        SELECT
          course_id,
          code,
          (to_jsonb(ktn_courses)->>'teacher_email') AS teacher_email
        FROM public.ktn_courses
      ) t;
    END IF;

    -- Only query forum tables if the student actually has online courses
    IF CARDINALITY(v_courses) > 0 THEN
      IF to_regclass('public.ktn_forum_questions') IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
        INTO v_forum_questions_tbl
        FROM (
          SELECT *
          FROM public.ktn_forum_questions
          WHERE public.ktn_canonical_course_id(COALESCE(course_id, '')) = ANY(v_courses)
          ORDER BY created_at DESC NULLS LAST
          LIMIT 500
        ) t;
      END IF;

      SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
      INTO v_forum_questions_alerts
      FROM (
        SELECT *
        FROM public.ktn_dlp_alerts
        WHERE room_id = 'FORUM_QUESTION'
        ORDER BY created_at DESC NULLS LAST
        LIMIT 500
      ) t;

      IF to_regclass('public.ktn_forum_follows') IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
        INTO v_forum_follows_tbl
        FROM (
          SELECT *
          FROM public.ktn_forum_follows
          WHERE LOWER(BTRIM(COALESCE(user_email, ''))) = v_email
          ORDER BY created_at DESC NULLS LAST
          LIMIT 500
        ) t;
      END IF;

      SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
      INTO v_forum_follows_alerts
      FROM (
        SELECT *
        FROM public.ktn_dlp_alerts
        WHERE room_id = 'FORUM_FOLLOW'
          AND LOWER(BTRIM(COALESCE(sender_email, ''))) = v_email
        ORDER BY created_at DESC NULLS LAST
        LIMIT 500
      ) t;

      -- Scope forum answers strictly to questions authored or followed by this student
      SELECT COALESCE(ARRAY_AGG(DISTINCT fq_id), '{}')
      INTO v_followed_q_ids
      FROM (
        SELECT f->>'question_id' AS fq_id
        FROM jsonb_array_elements(v_forum_follows_tbl) AS f
        WHERE COALESCE(f->>'following', 'true') <> 'false'
          AND COALESCE(f->>'notify_mode', 'immediate') <> 'off'
        UNION ALL
        SELECT COALESCE(p->>'question_id', p->>'questionId', '') AS fq_id
        FROM jsonb_array_elements(v_forum_follows_alerts) AS fa
        CROSS JOIN LATERAL (SELECT public.ktn_try_parse_jsonb(fa->>'blocked_content') AS p) parsed
        WHERE COALESCE(p->>'following', 'true') <> 'false'
          AND COALESCE(p->>'notify_mode', 'immediate') <> 'off'
      ) fsrc
      WHERE fq_id IS NOT NULL AND fq_id <> '';

      SELECT COALESCE(ARRAY_AGG(DISTINCT rq_id), '{}')
      INTO v_relevant_q_ids
      FROM (
        SELECT q->>'id' AS rq_id
        FROM jsonb_array_elements(v_forum_questions_tbl) AS q
        WHERE COALESCE(q->>'status', '') <> 'hidden'
          AND (
            LOWER(BTRIM(COALESCE(q->>'student_email', ''))) = v_email
            OR (q->>'id') = ANY(v_followed_q_ids)
          )
        UNION ALL
        SELECT COALESCE(NULLIF(BTRIM(p->>'id'), ''), qa->>'id') AS rq_id
        FROM jsonb_array_elements(v_forum_questions_alerts) AS qa
        CROSS JOIN LATERAL (SELECT public.ktn_try_parse_jsonb(qa->>'blocked_content') AS p) parsed
        WHERE COALESCE(p->>'status', '') <> 'hidden'
          AND public.ktn_canonical_course_id(COALESCE(p->>'course_id', '')) = ANY(v_courses)
          AND (
            LOWER(BTRIM(COALESCE(p->>'student_email', ''))) = v_email
            OR COALESCE(NULLIF(BTRIM(p->>'id'), ''), qa->>'id') = ANY(v_followed_q_ids)
          )
      ) rsrc
      WHERE rq_id IS NOT NULL AND rq_id <> '';

      IF CARDINALITY(v_relevant_q_ids) > 0 THEN
        SELECT COALESCE(ARRAY_AGG('FORUM_A_' || qid), '{}')
        INTO v_relevant_ans_reasons
        FROM unnest(v_relevant_q_ids) AS qid;

        IF to_regclass('public.ktn_forum_answers') IS NOT NULL THEN
          SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
          INTO v_forum_answers_tbl
          FROM (
            SELECT *
            FROM public.ktn_forum_answers
            WHERE question_id = ANY(v_relevant_q_ids)
            ORDER BY created_at DESC NULLS LAST
            LIMIT 200
          ) t;
        END IF;

        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
        INTO v_forum_answers_alerts
        FROM (
          SELECT *
          FROM public.ktn_dlp_alerts
          WHERE room_id = 'FORUM_ANSWER'
            AND reason = ANY(v_relevant_ans_reasons)
          ORDER BY created_at DESC NULLS LAST
          LIMIT 200
        ) t;
      END IF;
    END IF;

    RETURN jsonb_build_object(
      'version', 1,
      'role', 'student',
      'user_alerts', v_user_alerts,
      'schedule_events', v_schedule_events,
      'student', CASE WHEN v_stu.email IS NOT NULL THEN to_jsonb(v_stu) ELSE NULL END,
      'classes', v_stu_classes,
      'homeworks', v_stu_homeworks,
      'class_sessions', v_stu_sessions,
      'messages', v_stu_messages,
      'teachers', v_stu_teachers,
      'courses', v_stu_courses,
      'forum_questions_tbl', v_forum_questions_tbl,
      'forum_questions_alerts', v_forum_questions_alerts,
      'forum_follows_tbl', v_forum_follows_tbl,
      'forum_follows_alerts', v_forum_follows_alerts,
      'forum_answers_tbl', v_forum_answers_tbl,
      'forum_answers_alerts', v_forum_answers_alerts
    );
  END IF;

  IF v_role NOT IN ('teacher', 'admin') THEN
    RETURN jsonb_build_object(
      'version', 1,
      'role', v_role,
      'user_alerts', v_user_alerts,
      'error', 'UNSUPPORTED_ROLE'
    );
  END IF;

  -- Role 2: Teacher
  IF v_role = 'teacher' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
    INTO v_tea_classes
    FROM (
      SELECT id, active, teacher_email, teacher_code
      FROM public.ktn_classes
      ORDER BY created_at ASC, id ASC
      LIMIT 2000
    ) t;

    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
    INTO v_tea_courses
    FROM (
      SELECT
        course_id,
        code,
        active,
        (to_jsonb(ktn_courses)->>'teacher_email') AS teacher_email
      FROM public.ktn_courses
    ) t;

    SELECT *
    INTO v_tea
    FROM public.ktn_teachers
    WHERE LOWER(BTRIM(email)) = v_email
    LIMIT 1;

    v_tea_active := (v_tea.email IS NOT NULL AND COALESCE(v_tea.active, true) = true);

    IF v_tea_active THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
      INTO v_forum_questions_alerts
      FROM (
        SELECT *
        FROM public.ktn_dlp_alerts
        WHERE room_id = 'FORUM_QUESTION'
        ORDER BY created_at DESC NULLS LAST
        LIMIT 200
      ) t;

      IF to_regclass('public.ktn_forum_questions') IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
        INTO v_forum_questions_tbl
        FROM (
          SELECT *
          FROM public.ktn_forum_questions
          WHERE status IN ('open', 'claimed')
          ORDER BY created_at DESC NULLS LAST
          LIMIT 200
        ) t;
      END IF;

      SELECT COALESCE(ARRAY_AGG(DISTINCT UPPER(BTRIM(c.id))), '{}')
      INTO v_assigned_classes
      FROM public.ktn_classes c
      WHERE COALESCE(c.active, true) = true
        AND (
          LOWER(BTRIM(COALESCE(c.teacher_email, ''))) = v_email
          OR (
            BTRIM(COALESCE(c.teacher_email, '')) = ''
            AND v_tea.code IS NOT NULL
            AND BTRIM(v_tea.code) <> ''
            AND UPPER(BTRIM(COALESCE(c.teacher_code, ''))) = UPPER(BTRIM(v_tea.code))
          )
        );

      SELECT COALESCE(ARRAY_AGG(DISTINCT cid_item), '{}')
      INTO v_assigned_courses
      FROM (
        SELECT LOWER(BTRIM(elem)) AS cid_item
        FROM jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(to_jsonb(v_tea)->'assigned_courses') = 'array'
               THEN to_jsonb(v_tea)->'assigned_courses' ELSE '[]'::jsonb END
        ) AS elem
        WHERE BTRIM(elem) <> ''
        UNION ALL
        SELECT LOWER(BTRIM(SUBSTRING(elem FROM 10)))
        FROM jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(to_jsonb(v_tea)->'aliases') = 'array'
               THEN to_jsonb(v_tea)->'aliases' ELSE '[]'::jsonb END
        ) AS elem
        WHERE LOWER(elem) LIKE '__course:%' AND BTRIM(SUBSTRING(elem FROM 10)) <> ''
        UNION ALL
        SELECT LOWER(BTRIM(crs.course_id))
        FROM public.ktn_courses crs
        WHERE COALESCE(crs.active, true) = true
          AND LOWER(BTRIM(COALESCE((to_jsonb(crs)->>'teacher_email'), ''))) = v_email
      ) cs_src
      WHERE cid_item <> '';

      SELECT COALESCE(ARRAY_AGG(DISTINCT r), '{}')
      INTO v_tea_rooms
      FROM (
        SELECT c AS r FROM unnest(v_assigned_classes) AS c
        UNION ALL
        SELECT 'class:' || c FROM unnest(v_assigned_classes) AS c
        UNION ALL
        SELECT 'course:' || cid FROM unnest(v_assigned_courses) AS cid
        UNION ALL
        SELECT 'course:' || public.ktn_canonical_course_id(cid) FROM unnest(v_assigned_courses) AS cid
        UNION ALL
        SELECT 'course:' || LOWER(public.ktn_canonical_course_id(cid)) FROM unnest(v_assigned_courses) AS cid
      ) trm;

      IF CARDINALITY(v_assigned_classes) > 0 THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
        INTO v_schedule_events
        FROM (
          SELECT *
          FROM public.ktn_dlp_alerts
          WHERE room_id = 'CLASS_SCHEDULE_EVENT'
          ORDER BY created_at DESC NULLS LAST
          LIMIT 20
        ) t;

        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.submitted_at DESC NULLS LAST), '[]'::jsonb)
        INTO v_tea_homeworks
        FROM (
          SELECT id, student_email, student_name, class_code, course_id, lesson_num, lesson_title, status, submitted_at, updated_at
          FROM public.ktn_homeworks
          WHERE UPPER(BTRIM(COALESCE(class_code, ''))) = ANY(v_assigned_classes)
            AND status = 'pending'
          ORDER BY submitted_at DESC NULLS LAST
          LIMIT 15
        ) t;

        -- Include primary class_code, multi-class aliases (__class:<CODE> / lowercase), AND enrolled_classes JSONB
        SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
        INTO v_tea_class_students
        FROM (
          SELECT s.*
          FROM public.ktn_students s
          WHERE UPPER(BTRIM(COALESCE(s.class_code, ''))) = ANY(v_assigned_classes)
             OR (
               jsonb_typeof(s.aliases) = 'array'
               AND EXISTS (
                 SELECT 1
                 FROM unnest(v_assigned_classes) AS ac
                 WHERE s.aliases @> jsonb_build_array('__class:' || ac)
                    OR s.aliases @> jsonb_build_array('__class:' || LOWER(ac))
               )
             )
             OR (
               jsonb_typeof(to_jsonb(s)->'enrolled_classes') = 'array'
               AND EXISTS (
                 SELECT 1
                 FROM jsonb_array_elements_text(to_jsonb(s)->'enrolled_classes') AS ec
                 WHERE UPPER(BTRIM(ec)) = ANY(v_assigned_classes)
               )
             )
          ORDER BY s.updated_at DESC NULLS LAST, s.code ASC
          LIMIT 500
        ) t;

        SELECT COALESCE(ARRAY_AGG(DISTINCT 'student:' || LOWER(BTRIM(s->>'email'))), '{}')
        INTO v_tea_class_stu_rooms
        FROM jsonb_array_elements(v_tea_class_students) AS s
        WHERE BTRIM(COALESCE(s->>'email', '')) <> ''
          AND COALESCE(LOWER(BTRIM(s->>'account_status')), COALESCE(LOWER(BTRIM(s->>'status')), '')) NOT IN ('deleted', 'archived', 'suspended', 'locked');

        IF CARDINALITY(v_tea_class_stu_rooms) > 0 THEN
          SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
          INTO v_tea_class_priv_msgs
          FROM (
            SELECT *
            FROM public.ktn_messages
            WHERE room_id = ANY(v_tea_class_stu_rooms[1:400])
              AND sender_role = 'student'
            ORDER BY created_at DESC NULLS LAST
            LIMIT 30
          ) t;
        END IF;
      END IF;

      IF CARDINALITY(v_tea_rooms) > 0 THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
        INTO v_tea_group_msgs
        FROM (
          SELECT *
          FROM public.ktn_messages
          WHERE room_id = ANY(v_tea_rooms)
          ORDER BY created_at DESC NULLS LAST
          LIMIT 15
        ) t;
      END IF;

      -- Only scan global student private rooms when this teacher actually owns online courses
      -- (or matches the legacy linh.lam null-field fallback). Class-only teachers already get
      -- all their enrolled students' private messages from v_tea_class_priv_msgs above.
      IF CARDINALITY(v_assigned_courses) > 0
         OR (
           v_email = 'linh.lam@khongtunhi.com'
           AND (to_jsonb(v_tea)->'assigned_courses' IS NULL OR jsonb_typeof(to_jsonb(v_tea)->'assigned_courses') = 'null')
           AND (to_jsonb(v_tea)->'aliases' IS NULL OR jsonb_typeof(to_jsonb(v_tea)->'aliases') = 'null')
         ) THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
        INTO v_tea_course_priv_msgs
        FROM (
          SELECT *
          FROM public.ktn_messages
          WHERE room_id LIKE 'student:%'
            AND sender_role = 'student'
          ORDER BY created_at DESC NULLS LAST
          LIMIT 50
        ) t;
      END IF;

      SELECT COALESCE(ARRAY_AGG(DISTINCT pe.s_em), '{}')
      INTO v_priv_student_emails
      FROM (
        SELECT CASE
          WHEN (m->>'room_id') ILIKE 'student:%' THEN LOWER(BTRIM(SUBSTRING(m->>'room_id' FROM 9)))
          ELSE LOWER(BTRIM(COALESCE(m->>'sender_email', '')))
        END AS s_em
        FROM jsonb_array_elements(v_tea_class_priv_msgs || v_tea_course_priv_msgs) AS m
      ) pe
      WHERE pe.s_em <> '';

      IF CARDINALITY(v_priv_student_emails) > 0 THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
        INTO v_tea_extra_priv_students
        FROM (
          SELECT *
          FROM public.ktn_students
          WHERE LOWER(BTRIM(email)) = ANY(v_priv_student_emails)
        ) t;
      END IF;

      IF to_regclass('public.ktn_course_grant_requests') IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
        INTO v_grant_reqs_tbl
        FROM (
          SELECT *
          FROM public.ktn_course_grant_requests
          WHERE LOWER(BTRIM(COALESCE(teacher_email, ''))) = v_email
          ORDER BY created_at DESC NULLS LAST
          LIMIT 100
        ) t;
      END IF;

      SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
      INTO v_grant_reqs_alerts
      FROM (
        SELECT *
        FROM public.ktn_dlp_alerts
        WHERE room_id = 'COURSE_GRANT_REQUEST'
        ORDER BY created_at DESC NULLS LAST
        LIMIT 200
      ) t;
    END IF;

    RETURN jsonb_build_object(
      'version', 1,
      'role', 'teacher',
      'user_alerts', v_user_alerts,
      'schedule_events', v_schedule_events,
      'teacher', CASE WHEN v_tea.email IS NOT NULL THEN to_jsonb(v_tea) ELSE NULL END,
      'teacher_active', v_tea_active,
      'classes', v_tea_classes,
      'courses', v_tea_courses,
      'homeworks', v_tea_homeworks,
      'group_messages', v_tea_group_msgs,
      'class_students', v_tea_class_students,
      'class_priv_messages', v_tea_class_priv_msgs,
      'course_priv_messages', v_tea_course_priv_msgs,
      'extra_priv_students', v_tea_extra_priv_students,
      'forum_questions_tbl', v_forum_questions_tbl,
      'forum_questions_alerts', v_forum_questions_alerts,
      'course_grant_requests_tbl', v_grant_reqs_tbl,
      'course_grant_requests_alerts', v_grant_reqs_alerts
    );
  END IF;

  -- Role 3: Admin (explicitly guarded — never fall through for non-admin roles)
  IF v_role = 'admin' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
    INTO v_schedule_events
    FROM (
      SELECT *
      FROM public.ktn_dlp_alerts
      WHERE room_id = 'CLASS_SCHEDULE_EVENT'
      ORDER BY created_at DESC NULLS LAST
      LIMIT 20
    ) t;

    SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
    INTO v_forum_questions_alerts
    FROM (
      SELECT *
      FROM public.ktn_dlp_alerts
      WHERE room_id = 'FORUM_QUESTION'
      ORDER BY created_at DESC NULLS LAST
      LIMIT 200
    ) t;

    IF to_regclass('public.ktn_forum_questions') IS NOT NULL THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
      INTO v_forum_questions_tbl
      FROM (
        SELECT *
        FROM public.ktn_forum_questions
        WHERE status = 'open'
        ORDER BY created_at DESC NULLS LAST
        LIMIT 50
      ) t;
    END IF;

    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
    INTO v_adm_classes
    FROM (
      SELECT id, active, teacher_email, teacher_code
      FROM public.ktn_classes
      LIMIT 2000
    ) t;

    SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
    INTO v_adm_orders
    FROM (
      SELECT order_id, student_name, student_email, course_id, course_name, approval_status, created_at
      FROM public.ktn_orders
      ORDER BY created_at DESC NULLS LAST
      LIMIT 10
    ) t;

    SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.updated_at DESC NULLS LAST), '[]'::jsonb)
    INTO v_adm_homeworks
    FROM (
      SELECT
        id,
        student_email,
        student_name,
        class_code,
        course_id,
        lesson_num,
        lesson_title,
        status,
        score,
        teacher_feedback,
        graded_at,
        submitted_at,
        updated_at
      FROM public.ktn_homeworks
      ORDER BY updated_at DESC NULLS LAST
      LIMIT 5
    ) t;

    SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
    INTO v_adm_messages
    FROM (
      SELECT *
      FROM public.ktn_messages
      ORDER BY created_at DESC NULLS LAST
      LIMIT 5
    ) t;

    IF to_regclass('public.ktn_course_grant_requests') IS NOT NULL THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
      INTO v_grant_reqs_tbl
      FROM (
        SELECT *
        FROM public.ktn_course_grant_requests
        WHERE status = 'pending'
        ORDER BY created_at DESC NULLS LAST
        LIMIT 100
      ) t;
    END IF;

    SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC NULLS LAST), '[]'::jsonb)
    INTO v_grant_reqs_alerts
    FROM (
      SELECT *
      FROM public.ktn_dlp_alerts
      WHERE room_id = 'COURSE_GRANT_REQUEST'
      ORDER BY created_at DESC NULLS LAST
      LIMIT 200
    ) t;

    RETURN jsonb_build_object(
      'version', 1,
      'role', 'admin',
      'user_alerts', v_user_alerts,
      'schedule_events', v_schedule_events,
      'classes', v_adm_classes,
      'orders', v_adm_orders,
      'homeworks', v_adm_homeworks,
      'messages', v_adm_messages,
      'forum_questions_tbl', v_forum_questions_tbl,
      'forum_questions_alerts', v_forum_questions_alerts,
      'course_grant_requests_tbl', v_grant_reqs_tbl,
      'course_grant_requests_alerts', v_grant_reqs_alerts
    );
  END IF;

  RETURN jsonb_build_object(
    'version', 1,
    'role', v_role,
    'user_alerts', v_user_alerts,
    'error', 'UNSUPPORTED_ROLE'
  );
END;
$$;

-- 6. Atomic, lost-update-free notification mark-read RPC
-- Serializes concurrent mark-read requests per user via transaction-scoped advisory lock,
-- merges all legacy + deterministic NREAD_<email> rows, caps at the 500 most recent IDs,
-- refreshes created_at = NOW() to prevent eviction, and syncs ktn_notifications.read = true.
CREATE OR REPLACE FUNCTION public.ktn_mark_notifications_read(
  p_email TEXT,
  p_ids TEXT[],
  p_sender_name TEXT DEFAULT '',
  p_sender_role TEXT DEFAULT 'student'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email TEXT := LOWER(BTRIM(COALESCE(p_email, '')));
  v_sender_name TEXT := COALESCE(NULLIF(BTRIM(COALESCE(p_sender_name, '')), ''), v_email);
  v_sender_role TEXT := COALESCE(NULLIF(LOWER(BTRIM(COALESCE(p_sender_role, ''))), ''), 'student');
  v_clean_ids TEXT[] := '{}';
  v_merged_ids TEXT[] := '{}';
  v_row_id TEXT;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_email = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'MISSING_EMAIL');
  END IF;

  SELECT COALESCE(ARRAY_AGG(clean_id ORDER BY first_ord), '{}')
  INTO v_clean_ids
  FROM (
    SELECT BTRIM(val) AS clean_id, MIN(ord) AS first_ord
    FROM unnest(COALESCE(p_ids, '{}')) WITH ORDINALITY AS u(val, ord)
    WHERE val IS NOT NULL AND BTRIM(val) <> ''
    GROUP BY BTRIM(val)
  ) d;

  IF CARDINALITY(v_clean_ids) = 0 THEN
    RETURN jsonb_build_object('ok', true, 'marked_count', 0, 'total_read_count', 0);
  END IF;

  -- Serialize concurrent mark-read transactions for this user only (zero table lock contention)
  PERFORM pg_advisory_xact_lock(hashtext('ktn_nread:' || v_email));

  WITH existing_items AS (
    SELECT
      BTRIM(elem) AS nid,
      ROW_NUMBER() OVER (ORDER BY r.created_at ASC NULLS FIRST, r.id ASC, e.ord ASC) AS seq
    FROM public.ktn_dlp_alerts r
    CROSS JOIN LATERAL (
      SELECT public.ktn_try_parse_jsonb(r.blocked_content) AS parsed
    ) p
    CROSS JOIN LATERAL jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(p.parsed) = 'array' THEN p.parsed ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS e(elem, ord)
    WHERE r.room_id = 'NOTIF_READ_STATE'
      AND LOWER(BTRIM(COALESCE(r.sender_email, ''))) = v_email
      AND elem IS NOT NULL
      AND BTRIM(elem) <> ''
  ),
  incoming_items AS (
    SELECT
      val AS nid,
      COALESCE((SELECT MAX(seq) FROM existing_items), 0) + ord AS seq
    FROM unnest(v_clean_ids) WITH ORDINALITY AS i(val, ord)
  ),
  deduped AS (
    SELECT nid, MAX(seq) AS last_seq
    FROM (
      SELECT nid, seq FROM existing_items
      UNION ALL
      SELECT nid, seq FROM incoming_items
    ) all_ids
    GROUP BY nid
  ),
  capped AS (
    SELECT nid, last_seq
    FROM deduped
    ORDER BY last_seq DESC
    LIMIT 500
  )
  SELECT COALESCE(ARRAY_AGG(nid ORDER BY last_seq ASC), '{}')
  INTO v_merged_ids
  FROM capped;

  v_row_id := 'NREAD_' || v_email;

  INSERT INTO public.ktn_dlp_alerts (
    id,
    room_id,
    sender_email,
    sender_name,
    sender_role,
    blocked_content,
    reason,
    resolved,
    created_at
  )
  VALUES (
    v_row_id,
    'NOTIF_READ_STATE',
    v_email,
    v_sender_name,
    v_sender_role,
    to_jsonb(v_merged_ids)::text,
    'NOTIFICATION_READ_STATE',
    true,
    v_now
  )
  ON CONFLICT (id) DO UPDATE SET
    room_id = 'NOTIF_READ_STATE',
    sender_email = v_email,
    sender_name = EXCLUDED.sender_name,
    sender_role = EXCLUDED.sender_role,
    blocked_content = EXCLUDED.blocked_content,
    reason = 'NOTIFICATION_READ_STATE',
    resolved = true,
    created_at = v_now;

  -- Compact legacy duplicate NOTIF_READ_STATE rows now safely merged into NREAD_<email>
  DELETE FROM public.ktn_dlp_alerts
  WHERE room_id = 'NOTIF_READ_STATE'
    AND LOWER(BTRIM(COALESCE(sender_email, ''))) = v_email
    AND id <> v_row_id;

  -- Keep normalized ktn_notifications table in sync when deployed
  IF to_regclass('public.ktn_notifications') IS NOT NULL THEN
    BEGIN
      UPDATE public.ktn_notifications
      SET read = true,
          read_at = COALESCE(read_at, v_now)
      WHERE LOWER(BTRIM(COALESCE(recipient_email, ''))) = v_email
        AND id = ANY(v_clean_ids)
        AND read IS DISTINCT FROM true;
    EXCEPTION WHEN undefined_column THEN
      UPDATE public.ktn_notifications
      SET read = true
      WHERE LOWER(BTRIM(COALESCE(recipient_email, ''))) = v_email
        AND id = ANY(v_clean_ids)
        AND read IS DISTINCT FROM true;
    END;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_row_id,
    'marked_count', CARDINALITY(v_clean_ids),
    'total_read_count', CARDINALITY(v_merged_ids),
    'ids', to_jsonb(v_clean_ids)
  );
END;
$$;

-- 7. Strict privilege lockdown (service_role only)
DO $$
BEGIN
  IF to_regprocedure('public.ktn_try_parse_jsonb(text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.ktn_try_parse_jsonb(text) FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON FUNCTION public.ktn_try_parse_jsonb(text) FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      REVOKE ALL ON FUNCTION public.ktn_try_parse_jsonb(text) FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      GRANT EXECUTE ON FUNCTION public.ktn_try_parse_jsonb(text) TO service_role;
    END IF;
  END IF;

  IF to_regprocedure('public.ktn_canonical_course_id(text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.ktn_canonical_course_id(text) FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON FUNCTION public.ktn_canonical_course_id(text) FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      REVOKE ALL ON FUNCTION public.ktn_canonical_course_id(text) FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      GRANT EXECUTE ON FUNCTION public.ktn_canonical_course_id(text) TO service_role;
    END IF;
  END IF;

  IF to_regprocedure('public.ktn_push_delivery_logs_protect_ack()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.ktn_push_delivery_logs_protect_ack() FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON FUNCTION public.ktn_push_delivery_logs_protect_ack() FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      REVOKE ALL ON FUNCTION public.ktn_push_delivery_logs_protect_ack() FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      GRANT EXECUTE ON FUNCTION public.ktn_push_delivery_logs_protect_ack() TO service_role;
    END IF;
  END IF;

  IF to_regprocedure('public.ktn_get_notification_bundle(text,text,text[],text[])') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.ktn_get_notification_bundle(text,text,text[],text[]) FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON FUNCTION public.ktn_get_notification_bundle(text,text,text[],text[]) FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      REVOKE ALL ON FUNCTION public.ktn_get_notification_bundle(text,text,text[],text[]) FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      GRANT EXECUTE ON FUNCTION public.ktn_get_notification_bundle(text,text,text[],text[]) TO service_role;
    END IF;
  END IF;

  IF to_regprocedure('public.ktn_mark_notifications_read(text,text[],text,text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.ktn_mark_notifications_read(text,text[],text,text) FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON FUNCTION public.ktn_mark_notifications_read(text,text[],text,text) FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      REVOKE ALL ON FUNCTION public.ktn_mark_notifications_read(text,text[],text,text) FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      GRANT EXECUTE ON FUNCTION public.ktn_mark_notifications_read(text,text[],text,text) TO service_role;
    END IF;
  END IF;
END $$;

COMMIT;
