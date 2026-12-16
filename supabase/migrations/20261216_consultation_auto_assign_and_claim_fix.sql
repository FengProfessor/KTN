-- Fix auto_assign to only assign to frontline advisors (role = 'advisor'),
-- allow managers (senior/ops) to claim directly without failing ktn_advisors lookup,
-- and ensure HSK_MINI is present in ktn_consultation_guidance.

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

UPDATE public.ktn_consultation_guidance
SET
  course_ids = CASE
    WHEN course_ids ? 'HSK_MINI' THEN course_ids
    ELSE course_ids || '["HSK_MINI"]'::jsonb
  END,
  duration_presets = COALESCE(duration_presets, '{}'::jsonb) || '{"HSK_MINI": "1m"}'::jsonb,
  updated_at = now()
WHERE id = 'default';
