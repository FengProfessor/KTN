-- ============================================================================
-- KHỔNG TỬ NHÍ — ĐỒNG BỘ BẢNG GIÁ VIDEO 360K/THÁNG · 1.080K/3 THÁNG & SKU HSK-MINI
-- Áp dụng theo góp ý bảng giá Google Sheet (2026-11-24). Idempotent.
-- ============================================================================

ALTER TABLE IF EXISTS public.ktn_payment_config
  ALTER COLUMN default_amount SET DEFAULT 360000;

ALTER TABLE IF EXISTS public.ktn_orders
  ALTER COLUMN amount SET DEFAULT 360000;

ALTER TABLE IF EXISTS public.ktn_courses
  ALTER COLUMN price SET DEFAULT 360000;

ALTER TABLE IF EXISTS public.ktn_courses
  ALTER COLUMN old_price SET DEFAULT 600000;

-- 1. Đồng bộ giá tất cả khóa Video lẻ (360.000đ/tháng, giá niêm yết 600.000đ)
UPDATE public.ktn_courses
SET price = 360000,
    old_price = 600000,
    updated_at = NOW()
WHERE COALESCE(is_bundle, FALSE) = FALSE
  AND course_id <> 'BUNDLE_YCT_ALL';

-- 2. Giữ nguyên gói Trọn bộ 6 khóa COMBO-6 ở mức ưu đãi 2.990.000đ (giá gốc 6.000.000đ)
UPDATE public.ktn_courses
SET price = 2990000,
    old_price = 6000000,
    updated_at = NOW()
WHERE course_id = 'BUNDLE_YCT_ALL';

-- 3. Bổ sung / cập nhật 3 SKU đầu lộ trình: MINI-01 (5–6t), KIDS-01 (7–11t), HSK-MINI (12–18t)
INSERT INTO public.ktn_courses (
  course_id,
  code,
  title,
  short_title,
  badge,
  age_group,
  lessons_count,
  price,
  old_price,
  is_bundle,
  bundle_course_ids,
  active,
  sort_order
)
VALUES
  (
    '65e7636a0a1b61000825c2ef',
    'MINI-01',
    'Tiếng Trung Trẻ Em Mini 1 (Khóa học cho bé 5 – 6 tuổi)',
    'Tiếng Trung Trẻ Em Mini 1',
    'MẦM NON MINI 1',
    '5 – 6 tuổi',
    20,
    360000,
    600000,
    FALSE,
    '[]'::jsonb,
    TRUE,
    12
  ),
  (
    '65e769bd637339000870618f',
    'KIDS-01',
    'Tiếng Trung Trẻ Em 1 (Lộ trình 6 – 11 tuổi)',
    'Tiếng Trung Trẻ Em 1',
    'CẤP ĐỘ 01',
    '6 – 11 tuổi',
    20,
    360000,
    600000,
    FALSE,
    '[]'::jsonb,
    TRUE,
    13
  ),
  (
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
  code = EXCLUDED.code,
  title = EXCLUDED.title,
  short_title = EXCLUDED.short_title,
  badge = EXCLUDED.badge,
  age_group = EXCLUDED.age_group,
  lessons_count = EXCLUDED.lessons_count,
  price = EXCLUDED.price,
  old_price = EXCLUDED.old_price,
  is_bundle = EXCLUDED.is_bundle,
  bundle_course_ids = EXCLUDED.bundle_course_ids,
  active = EXCLUDED.active,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

-- 4. Đồng bộ default_amount từ mức cũ 890000 sang 360000 (không ghi đè nếu đã tùy biến khác 890000)
UPDATE public.ktn_payment_config
SET default_amount = 360000,
    updated_at = NOW()
WHERE id = 'default'
  AND default_amount = 890000;
