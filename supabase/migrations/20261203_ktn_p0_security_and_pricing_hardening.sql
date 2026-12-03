-- ============================================================================
-- KHỔNG TỬ NHÍ — P0 SECURITY & PRICING HARDENING (2026-12-03)
-- 100% Idempotent:
--  1) Làm sạch giá cũ 890.000đ trong ktn_payment_config.course_prices JSONB về 360.000đ
--  2) Khóa SECURITY DEFINER RPCs (SET search_path + REVOKE PUBLIC/anon/authenticated)
-- ============================================================================

-- 1. Đồng bộ giá khóa lẻ 890.000đ -> 360.000đ trong ktn_payment_config.course_prices
DO $$
DECLARE
  v_row RECORD;
  v_key TEXT;
  v_val JSONB;
  v_next JSONB;
  v_price NUMERIC;
BEGIN
  IF to_regclass('public.ktn_payment_config') IS NULL THEN
    RETURN;
  END IF;

  FOR v_row IN
    SELECT id, course_prices
    FROM public.ktn_payment_config
    WHERE course_prices IS NOT NULL AND jsonb_typeof(course_prices) = 'object'
  LOOP
    v_next := v_row.course_prices;
    FOR v_key, v_val IN SELECT * FROM jsonb_each(v_row.course_prices)
    LOOP
      IF v_key IN ('BUNDLE_YCT_ALL', 'COMBO-6') THEN
        CONTINUE;
      END IF;

      IF jsonb_typeof(v_val) = 'object' AND (v_val ? 'price') THEN
        v_price := NULLIF(v_val->>'price', '')::NUMERIC;
        IF v_price = 890000 THEN
          v_next := jsonb_set(v_next, ARRAY[v_key, 'price'], to_jsonb(360000), true);
        END IF;
      ELSIF jsonb_typeof(v_val) = 'number' THEN
        v_price := (v_val::TEXT)::NUMERIC;
        IF v_price = 890000 THEN
          v_next := jsonb_set(v_next, ARRAY[v_key], to_jsonb(360000), true);
        END IF;
      END IF;
    END LOOP;

    IF v_next IS DISTINCT FROM v_row.course_prices THEN
      UPDATE public.ktn_payment_config
         SET course_prices = v_next,
             updated_at = NOW()
       WHERE id = v_row.id;
    END IF;
  END LOOP;
END $$;

-- 2. Khóa SECURITY DEFINER RPCs tránh lộ cho PUBLIC / anon & ngăn search_path hijacking
DO $$
BEGIN
  IF to_regprocedure('public.increment_ktn_blog_post_counter(uuid,text)') IS NOT NULL THEN
    ALTER FUNCTION public.increment_ktn_blog_post_counter(UUID, TEXT)
      SET search_path = public, pg_temp;
    REVOKE ALL ON FUNCTION public.increment_ktn_blog_post_counter(UUID, TEXT)
      FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.increment_ktn_blog_post_counter(UUID, TEXT)
      TO service_role;
  END IF;

  IF to_regprocedure('public.increment_ktn_tracking_link_click(text)') IS NOT NULL THEN
    ALTER FUNCTION public.increment_ktn_tracking_link_click(TEXT)
      SET search_path = public, pg_temp;
    REVOKE ALL ON FUNCTION public.increment_ktn_tracking_link_click(TEXT)
      FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.increment_ktn_tracking_link_click(TEXT)
      TO service_role;
  END IF;

  IF to_regprocedure('public.ktn_upsert_chat_read_state(text,text,text,timestamptz)') IS NOT NULL THEN
    ALTER FUNCTION public.ktn_upsert_chat_read_state(TEXT, TEXT, TEXT, TIMESTAMPTZ)
      SET search_path = public, pg_temp;
  END IF;

  IF to_regprocedure('public.ktn_grade_homework_atomic(text,text,numeric,text,text,text,text)') IS NOT NULL THEN
    ALTER FUNCTION public.ktn_grade_homework_atomic(TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT)
      SET search_path = public, pg_temp;
  END IF;
END $$;
