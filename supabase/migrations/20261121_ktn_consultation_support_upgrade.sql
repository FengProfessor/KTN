-- KTN Consultation / Support Upgrade (Additive, Idempotent, PGlite-Safe)
-- Extends ktn_consultations with ticket, SLA, and customer verification fields.
-- Preserves existing 20261114-20261120 tables, views, and RPC contracts.

BEGIN;

-- 0. DEFENSIVE ROLE CHECK
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    BEGIN
      CREATE ROLE service_role NOLOGIN;
    EXCEPTION WHEN insufficient_privilege OR duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- 1. ADDITIVE COLUMNS ON public.ktn_consultations
ALTER TABLE IF EXISTS public.ktn_consultations
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'tuyen_sinh',
  ADD COLUMN IF NOT EXISTS ticket_code text,
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS sla_due_at timestamptz,
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz,
  ADD COLUMN IF NOT EXISTS verified_phone text,
  ADD COLUMN IF NOT EXISTS verified_student_code text REFERENCES public.ktn_students(code) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS ticket_meta jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  ALTER TABLE public.ktn_consultations DROP CONSTRAINT IF EXISTS ktn_consultations_category_check;
  ALTER TABLE public.ktn_consultations
    ADD CONSTRAINT ktn_consultations_category_check
    CHECK (category IN (
      'tuyen_sinh', 'nghi_hoc', 'hoc_bu', 'bao_luu',
      'hoc_phi', 'khieu_nai', 'ky_thuat', 'khac'
    ));

  ALTER TABLE public.ktn_consultations DROP CONSTRAINT IF EXISTS ktn_consultations_priority_check;
  ALTER TABLE public.ktn_consultations
    ADD CONSTRAINT ktn_consultations_priority_check
    CHECK (priority IN ('low', 'normal', 'high', 'urgent'));
END $$;

-- 2. INDEXES FOR TICKET, SLA, CATEGORY & VERIFICATION LOOKUPS
CREATE UNIQUE INDEX IF NOT EXISTS ktn_consultations_ticket_code_uidx
  ON public.ktn_consultations (ticket_code)
  WHERE ticket_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS ktn_consultations_category_status_idx
  ON public.ktn_consultations (category, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS ktn_consultations_sla_due_idx
  ON public.ktn_consultations (sla_due_at)
  WHERE status <> 'closed' AND resolved_at IS NULL AND sla_due_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS ktn_consultations_verified_phone_idx
  ON public.ktn_consultations (verified_phone)
  WHERE verified_phone IS NOT NULL;

CREATE INDEX IF NOT EXISTS ktn_consultations_verified_student_code_idx
  ON public.ktn_consultations (verified_student_code)
  WHERE verified_student_code IS NOT NULL;

-- 3. TICKET CODE SEQUENCE
CREATE SEQUENCE IF NOT EXISTS public.ktn_consultation_ticket_seq
  START WITH 1001
  INCREMENT BY 1;

-- 4. ADDITIVE SUPPORT INBOX VIEW (preserves ktn_consultation_inbox 22-col contract untouched)
DROP VIEW IF EXISTS public.ktn_consultation_support_inbox;
CREATE VIEW public.ktn_consultation_support_inbox WITH (security_invoker = true) AS
SELECT
  c.id, c.channel, c.external_id, c.owner_email, c.status, c.outcome,
  c.follow_up_at, c.queued_at, c.first_reply_at, c.last_customer_at,
  c.last_reply_at, c.next_review_at, c.created_at, c.updated_at,
  coalesce(c.last_customer_at > coalesce(c.last_reply_at, '-infinity'), false) AS reply_pending,
  exists (
    SELECT 1 FROM public.ktn_consultation_orders l
    JOIN public.ktn_orders o USING (order_id)
    WHERE l.consultation_id = c.id AND o.payment_status = 'paid' AND o.approval_status <> 'approved'
  ) AS has_paid_pending,
  c.customer_name, c.customer_phone, c.zalo_user_id, c.source_tag, c.lead_meta, c.student_code,
  c.category, c.ticket_code, c.priority, c.sla_due_at, c.resolved_at,
  c.verified_phone, c.verified_student_code, c.verified_at, c.ticket_meta,
  coalesce(
    c.status <> 'closed'
    AND c.resolved_at IS NULL
    AND (
      (c.sla_due_at IS NOT NULL AND c.sla_due_at < now())
      OR (c.follow_up_at IS NOT NULL AND c.follow_up_at < now())
    ),
    false
  ) AS is_overdue
FROM public.ktn_consultations c
WHERE c.last_customer_at IS NOT NULL
   OR c.last_reply_at IS NOT NULL
   OR c.ticket_code IS NOT NULL
   OR exists (SELECT 1 FROM public.ktn_consultation_orders l WHERE l.consultation_id = c.id);

REVOKE ALL ON public.ktn_consultation_support_inbox FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.ktn_consultation_support_inbox FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.ktn_consultation_support_inbox FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT ON public.ktn_consultation_support_inbox TO service_role;
  END IF;
END $$;

-- 5. UPDATE ktn_consultation_action TO MAINTAIN resolved_at ON close/reopen/customer-reopen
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
      target := CASE WHEN p_action = 'claim' THEN p_actor ELSE nullif(p_payload->>'email', '') END;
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

-- 6. ATOMIC SUPPORT TICKET CREATION RPC
CREATE OR REPLACE FUNCTION public.ktn_consultation_create_ticket(
  p_id uuid,
  p_category text,
  p_priority text DEFAULT 'normal',
  p_sla_due_at timestamptz DEFAULT NULL,
  p_ticket_meta jsonb DEFAULT '{}'::jsonb,
  p_actor text DEFAULT NULL,
  p_ticket_code text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  c public.ktn_consultations;
  v_category text := lower(coalesce(nullif(btrim(p_category), ''), ''));
  v_priority text := lower(coalesce(nullif(btrim(p_priority), ''), 'normal'));
  v_ticket_code text;
  v_meta jsonb := CASE WHEN jsonb_typeof(p_ticket_meta) = 'object' THEN p_ticket_meta ELSE '{}'::jsonb END;
  v_actor text := nullif(btrim(p_actor), '');
  clock_time timestamptz := now();
BEGIN
  IF v_category NOT IN ('tuyen_sinh', 'nghi_hoc', 'hoc_bu', 'bao_luu', 'hoc_phi', 'khieu_nai', 'ky_thuat', 'khac') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;
  IF v_priority NOT IN ('low', 'normal', 'high', 'urgent') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;

  SELECT * INTO c FROM public.ktn_consultations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  v_ticket_code := coalesce(
    nullif(btrim(p_ticket_code), ''),
    c.ticket_code,
    'KTN-' || lpad(nextval('public.ktn_consultation_ticket_seq')::text, 6, '0')
  );

  UPDATE public.ktn_consultations SET
    category = v_category,
    ticket_code = v_ticket_code,
    priority = v_priority,
    sla_due_at = CASE
      WHEN p_sla_due_at IS NOT NULL THEN p_sla_due_at
      WHEN status = 'closed' THEN clock_time + interval '4 hours'
      ELSE coalesce(sla_due_at, clock_time + interval '4 hours')
    END,
    resolved_at = NULL,
    outcome = CASE WHEN status = 'closed' THEN NULL ELSE outcome END,
    status = CASE WHEN owner_email IS NULL THEN 'waiting' ELSE 'open' END,
    queued_at = coalesce(queued_at, clock_time),
    ticket_meta = coalesce(ticket_meta, '{}'::jsonb) || v_meta,
    updated_at = clock_time
  WHERE id = c.id RETURNING * INTO c;

  INSERT INTO public.ktn_consultation_events (consultation_id, actor_email, kind, detail)
  VALUES (
    c.id,
    v_actor,
    'ticket_created',
    jsonb_build_object(
      'ticket_code', v_ticket_code,
      'category', v_category,
      'priority', v_priority,
      'sla_due_at', c.sla_due_at
    )
  );

  RETURN jsonb_build_object('ok', true, 'ticket_code', v_ticket_code, 'conversation', to_jsonb(c));
END
$$;

-- 7. REVOKE / GRANT FUNCTION & SEQUENCE PRIVILEGES
DO $$
DECLARE signature text;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'ktn_consultation_action(uuid,text,text,boolean,jsonb)',
    'ktn_consultation_create_ticket(uuid,text,text,timestamptz,jsonb,text,text)'
  ] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION public.' || signature || ' FROM PUBLIC';
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE 'REVOKE ALL ON FUNCTION public.' || signature || ' FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE 'REVOKE ALL ON FUNCTION public.' || signature || ' FROM authenticated';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE 'GRANT EXECUTE ON FUNCTION public.' || signature || ' TO service_role';
    END IF;
  END LOOP;

  IF to_regclass('public.ktn_consultation_ticket_seq') IS NOT NULL THEN
    REVOKE ALL ON SEQUENCE public.ktn_consultation_ticket_seq FROM PUBLIC;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      REVOKE ALL ON SEQUENCE public.ktn_consultation_ticket_seq FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      REVOKE ALL ON SEQUENCE public.ktn_consultation_ticket_seq FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      GRANT USAGE, SELECT ON SEQUENCE public.ktn_consultation_ticket_seq TO service_role;
    END IF;
  END IF;
END $$;

COMMIT;
