-- Migration: Seed & activate real HSK 3 (3.0) course (6b1817bc5c4bbe2a8257d2ef)
-- Idempotent across repeated executions.

BEGIN;

-- 1. Deactivate legacy placeholder HSK3 course ID if present
UPDATE public.ktn_courses
SET active = false,
    updated_at = NOW()
WHERE course_id = '6b0300000000000000000003';

-- 2. Upsert real izTeach HSK 3 (3.0) course into ktn_courses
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
  thumb_url,
  is_bundle,
  bundle_course_ids,
  active,
  sort_order,
  synced_from_izteach_at,
  updated_at
)
VALUES (
  '6b1817bc5c4bbe2a8257d2ef',
  'HSK3-30',
  'Khóa học Tiêu Chuẩn New HSK 3 (3.0)',
  'HSK3 3.0',
  'TIÊU CHUẨN MỚI 3.0',
  'Mọi lứa tuổi',
  18,
  360000,
  600000,
  'https://d21acfi38wn3iy.cloudfront.net/resource/documents/3529cd2b-7af6-4fda-887c-392a79393d6a/1796777912856-hsk3_gemini_thumb.png',
  false,
  '[]'::jsonb,
  true,
  3,
  NOW(),
  NOW()
)
ON CONFLICT (course_id) DO UPDATE
SET code = EXCLUDED.code,
    title = EXCLUDED.title,
    short_title = EXCLUDED.short_title,
    badge = EXCLUDED.badge,
    age_group = EXCLUDED.age_group,
    lessons_count = EXCLUDED.lessons_count,
    price = EXCLUDED.price,
    old_price = EXCLUDED.old_price,
    thumb_url = EXCLUDED.thumb_url,
    active = true,
    sort_order = EXCLUDED.sort_order,
    synced_from_izteach_at = NOW(),
    updated_at = NOW();

-- 3. Merge HSK 3 (3.0) pricing entry into ktn_payment_config.course_prices (preserving existing entries)
UPDATE public.ktn_payment_config
SET course_prices = COALESCE(course_prices, '{}'::jsonb) || jsonb_build_object(
      '6b1817bc5c4bbe2a8257d2ef',
      jsonb_build_object(
        'price', 360000,
        'title', 'Khóa học Tiêu Chuẩn New HSK 3 (3.0)'
      )
    ),
    updated_at = NOW()
WHERE id = 'default';

COMMIT;
