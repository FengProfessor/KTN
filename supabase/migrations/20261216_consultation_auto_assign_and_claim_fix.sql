-- Fix auto_assign to only assign to frontline advisors (role = 'advisor'),
-- allow managers (senior/ops) to claim directly without failing ktn_advisors lookup,
-- and ensure HSK_MINI is active in ktn_courses and present in ktn_consultation_guidance (text[], <= 10).

ALTER TABLE IF EXISTS public.ktn_consultations
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

CREATE OR REPLACE FUNCTION public.ktn_consultation_auto_assign(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE target text;
BEGIN
  PERFORM 1 FROM public.ktn_consultations WHERE id = p_id AND status = 'waiting' AND owner_email IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.ktn_consultation_advisor_counters(email)
    SELECT email FROM public.ktn_advisors WHERE active AND role = 'advisor' ON CONFLICT DO NOTHING;
  SELECT counter.email INTO target FROM public.ktn_consultation_advisor_counters counter
    JOIN public.ktn_advisors advisor ON advisor.email = counter.email
    WHERE advisor.active AND advisor.role = 'advisor'
    ORDER BY counter.last_assigned_at, counter.email
    LIMIT 1 FOR UPDATE OF counter SKIP LOCKED;
  IF target IS NULL THEN RETURN false; END IF;
  PERFORM public.ktn_consultation_action(p_id, 'assign', NULL, true, jsonb_build_object('email', target));
  UPDATE public.ktn_consultation_advisor_counters SET last_assigned_at = clock_timestamp() WHERE email = target;
  RETURN true;
END
$$;

CREATE OR REPLACE FUNCTION public.ktn_consultation_action(
  p_id uuid, p_action text, p_actor text DEFAULT NULL, p_admin boolean DEFAULT false,
  p_payload jsonb DEFAULT '{}'
) RETURNS jsonb LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  c public.ktn_consultations;
  m public.ktn_consultation_messages;
  target text;
  text_body text := nullif(btrim(p_payload->>'body'), '');
  sender_type text;
  delivery_state text;
  v_client_req_id text;
  v_msg_ext_id text;
  clock_time timestamptz := now();
BEGIN
  SELECT * INTO c FROM public.ktn_consultations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;

  IF p_action = 'customer' THEN
    IF c.channel IN ('messenger', 'zalo_oa') AND nullif(p_payload->>'external_id', '') IS NULL THEN
      RETURN jsonb_build_object('error', 'invalid');
    END IF;
    sender_type := 'customer';
  ELSIF p_action = 'external' THEN
    IF c.channel NOT IN ('messenger', 'zalo_oa') OR nullif(p_payload->>'external_id', '') IS NULL THEN
      RETURN jsonb_build_object('error', 'invalid');
    END IF;
    sender_type := 'external';
    UPDATE public.ktn_consultation_messages
      SET delivery = 'failed',
          delivery_note = CASE WHEN c.channel = 'zalo_oa' THEN 'Đã có phản hồi từ Zalo OA' ELSE 'Đã có phản hồi từ Fanpage' END
      WHERE consultation_id = c.id AND sender = 'bot' AND delivery = 'queued';
  ELSIF p_action = 'bot' THEN
    IF c.status <> 'bot' OR c.owner_email IS NOT NULL OR
       (p_payload->>'after_id') IS DISTINCT FROM (
         SELECT id::text FROM public.ktn_consultation_messages
         WHERE consultation_id = c.id ORDER BY created_at DESC, id DESC LIMIT 1
       ) THEN RETURN jsonb_build_object('error', 'conflict'); END IF;
    sender_type := 'bot';
  ELSIF p_action = 'queue' THEN
    IF c.status <> 'bot' OR c.owner_email IS NOT NULL OR (p_payload->>'after_id') IS DISTINCT FROM (
      SELECT id::text FROM public.ktn_consultation_messages
      WHERE consultation_id = c.id ORDER BY created_at DESC, id DESC LIMIT 1
    ) THEN RETURN jsonb_build_object('error', 'conflict'); END IF;
    UPDATE public.ktn_consultations
      SET status = 'waiting', queued_at = coalesce(queued_at, clock_time), updated_at = clock_time
      WHERE id = c.id RETURNING * INTO c;
    IF text_body IS NOT NULL THEN
      INSERT INTO public.ktn_consultation_messages (consultation_id, sender, body, delivery)
        VALUES (c.id, 'system', text_body, CASE WHEN c.channel IN ('messenger', 'zalo_oa') THEN 'queued' ELSE 'sent' END);
    END IF;
    INSERT INTO public.ktn_consultation_events (consultation_id, kind) VALUES (c.id, 'queued');
    RETURN jsonb_build_object('conversation', to_jsonb(c));
  ELSE
    IF NOT p_admin AND (p_actor IS NULL OR NOT exists (SELECT 1 FROM public.ktn_advisors WHERE email = p_actor AND active)) THEN
      RETURN jsonb_build_object('error', 'forbidden');
    END IF;
    IF p_action = 'claim' OR p_action = 'assign' THEN
      IF (p_action = 'assign' AND NOT p_admin) OR c.status = 'closed' OR
         (p_action = 'claim' AND c.owner_email IS NOT NULL) THEN
        RETURN jsonb_build_object('error', 'conflict');
      END IF;
      target := lower(nullif(btrim(CASE WHEN p_action = 'claim' THEN p_actor ELSE p_payload->>'email' END), ''));
      IF p_action = 'claim' AND p_admin AND target IS NOT NULL THEN
        INSERT INTO public.ktn_advisors (email, name, active, role, updated_at)
        VALUES (target, coalesce(nullif(btrim(p_payload->>'actor_name'), ''), target), true, 'manager', clock_time)
        ON CONFLICT (email) DO UPDATE
          SET active = true,
              updated_at = clock_time;
      END IF;
      IF target IS NOT NULL AND NOT exists (SELECT 1 FROM public.ktn_advisors WHERE email = target AND active) THEN
        RETURN jsonb_build_object('error', 'invalid');
      END IF;
      INSERT INTO public.ktn_consultation_events (consultation_id, actor_email, kind, detail)
        VALUES (c.id, p_actor, 'assigned', jsonb_build_object('from', c.owner_email, 'to', target));
      UPDATE public.ktn_consultation_messages
        SET delivery = 'failed', delivery_note = 'Đã chuyển cho tư vấn viên'
        WHERE consultation_id = c.id AND sender = 'bot' AND delivery = 'queued';
      UPDATE public.ktn_consultations
        SET owner_email = target,
            status = CASE WHEN target IS NULL THEN 'waiting' ELSE 'open' END,
            queued_at = coalesce(queued_at, clock_time),
            updated_at = clock_time
        WHERE id = c.id RETURNING * INTO c;
      RETURN jsonb_build_object('conversation', to_jsonb(c));
    END IF;
    IF NOT p_admin AND c.owner_email IS DISTINCT FROM p_actor THEN
      RETURN jsonb_build_object('error', 'forbidden');
    END IF;
    IF p_action IN ('note', 'follow_up', 'close', 'reopen') THEN
      IF p_action = 'note' AND text_body IS NULL THEN RETURN jsonb_build_object('error', 'invalid'); END IF;
      IF p_action = 'close' AND coalesce(p_payload->>'outcome', '') NOT IN ('registered', 'declined', 'no_response', 'other') THEN
        RETURN jsonb_build_object('error', 'invalid');
      END IF;
      IF p_action = 'close' THEN
        UPDATE public.ktn_consultation_messages SET delivery = 'failed', delivery_note = 'Đã đóng ca'
          WHERE consultation_id = c.id AND sender = 'bot' AND delivery = 'queued';
      END IF;
      IF p_action = 'follow_up' AND c.status = 'closed' THEN
        RETURN jsonb_build_object('error', 'conflict');
      END IF;
      UPDATE public.ktn_consultations SET
        follow_up_at = CASE WHEN p_action = 'follow_up' THEN (p_payload->>'at')::timestamptz WHEN p_action = 'close' THEN NULL ELSE follow_up_at END,
        outcome = CASE WHEN p_action = 'close' THEN p_payload->>'outcome' WHEN p_action = 'reopen' THEN NULL ELSE outcome END,
        status = CASE WHEN p_action = 'close' THEN 'closed' WHEN p_action = 'reopen' THEN CASE WHEN owner_email IS NULL THEN 'waiting' ELSE 'open' END ELSE status END,
        resolved_at = CASE WHEN p_action = 'close' THEN clock_time WHEN p_action = 'reopen' THEN NULL ELSE resolved_at END,
        updated_at = clock_time
      WHERE id = c.id RETURNING * INTO c;
      INSERT INTO public.ktn_consultation_events (consultation_id, actor_email, kind, detail)
        VALUES (c.id, p_actor, p_action, p_payload);
      RETURN jsonb_build_object('conversation', to_jsonb(c));
    END IF;
    IF p_action <> 'reply' OR c.status = 'closed' OR c.status = 'bot' THEN
      RETURN jsonb_build_object('error', 'conflict');
    END IF;
    sender_type := CASE WHEN p_admin THEN 'manager' ELSE 'advisor' END;
  END IF;

  IF text_body IS NULL OR length(text_body) > 4000 THEN RETURN jsonb_build_object('error', 'invalid'); END IF;
  IF c.channel = 'messenger' AND sender_type IN ('advisor', 'manager', 'bot') THEN
    IF c.last_customer_at IS NULL OR c.last_customer_at < clock_time - interval '24 hours' THEN
      RETURN jsonb_build_object('error', 'window_closed');
    END IF;
    delivery_state := 'queued';
  ELSIF c.channel = 'zalo_oa' AND sender_type IN ('advisor', 'manager', 'bot') THEN
    delivery_state := 'queued';
  ELSE
    delivery_state := 'sent';
  END IF;

  v_client_req_id := coalesce(
    nullif(btrim(p_payload->>'client_request_id'), ''),
    CASE WHEN coalesce(p_payload->>'external_id', '') LIKE 'staff:%' THEN p_payload->>'external_id' ELSE NULL END
  );
  v_msg_ext_id := nullif(p_payload->>'external_id', '');

  INSERT INTO public.ktn_consultation_messages (consultation_id, sender, actor_email, body, external_id, client_request_id, delivery)
  VALUES (c.id, sender_type, p_actor, text_body, v_msg_ext_id, v_client_req_id, delivery_state)
  ON CONFLICT DO NOTHING RETURNING * INTO m;
  IF m.id IS NULL THEN RETURN jsonb_build_object('duplicate', true); END IF;

  UPDATE public.ktn_consultations SET
    last_customer_at = CASE WHEN sender_type = 'customer' THEN greatest(last_customer_at, least(clock_time, coalesce((p_payload->>'at')::timestamptz, clock_time))) ELSE last_customer_at END,
    status = CASE WHEN sender_type = 'customer' AND status = 'closed' THEN CASE WHEN owner_email IS NULL THEN 'waiting' ELSE 'open' END
                  WHEN sender_type = 'external' AND status = 'bot' THEN 'waiting' ELSE status END,
    outcome = CASE WHEN sender_type = 'customer' AND status = 'closed' THEN NULL ELSE outcome END,
    resolved_at = CASE WHEN sender_type = 'customer' AND status = 'closed' THEN NULL ELSE resolved_at END,
    queued_at = CASE WHEN status = 'waiting' OR (sender_type = 'customer' AND status = 'closed') OR sender_type = 'external' THEN coalesce(queued_at, clock_time) ELSE queued_at END,
    first_reply_at = CASE WHEN sender_type IN ('advisor', 'manager') AND delivery_state = 'sent' THEN coalesce(first_reply_at, clock_time) ELSE first_reply_at END,
    last_reply_at = CASE WHEN delivery_state = 'sent' AND sender_type IN ('advisor', 'manager', 'bot', 'external') THEN clock_time ELSE last_reply_at END,
    next_review_at = CASE WHEN sender_type IN ('advisor', 'manager') AND delivery_state = 'sent' THEN clock_time ELSE next_review_at END,
    updated_at = clock_time
  WHERE id = c.id RETURNING * INTO c;

  RETURN jsonb_build_object('conversation', to_jsonb(c), 'message', to_jsonb(m));
END
$$;

INSERT INTO public.ktn_courses (
  course_id, code, title, short_title, badge, age_group,
  lessons_count, price, old_price, is_bundle, bundle_course_ids, active, sort_order
)
VALUES (
  'HSK_MINI',
  'HSK-MINI',
  'Khóa học Tiếng Trung Cấp 2–3 HSK Mini',
  'HSK Mini',
  'HSK MINI CẤP 2–3',
  '12 – 18 tuổi',
  20,
  360000,
  600000,
  FALSE,
  '[]'::jsonb,
  TRUE,
  14
)
ON CONFLICT (course_id) DO UPDATE SET
  active = TRUE,
  updated_at = NOW();

UPDATE public.ktn_consultation_guidance
SET
  course_ids = CASE
    WHEN 'HSK_MINI' = ANY(COALESCE(course_ids, ARRAY[]::text[]))
      THEN course_ids
    WHEN cardinality(COALESCE(course_ids, ARRAY[]::text[])) < 10
      THEN array_append(COALESCE(course_ids, ARRAY[]::text[]), 'HSK_MINI')
    ELSE (
      (
        array_remove(
          array_remove(COALESCE(course_ids, ARRAY[]::text[]), '65e76a533f5e7c00086715d7'),
          '66028938bfd6c90008b816e1'
        )
      )[1:9] || ARRAY['HSK_MINI']::text[]
    )
  END,
  duration_presets = COALESCE(duration_presets, '{}'::jsonb) || jsonb_build_object(
    'HSK_MINI',
    CASE
      WHEN duration_presets ? 'HSK_MINI'
        AND duration_presets->'HSK_MINI' <> '"unlimited"'::jsonb
        THEN duration_presets->'HSK_MINI'
      ELSE '"1m"'::jsonb
    END
  ),
  updated_at = now()
WHERE id = 'default';
