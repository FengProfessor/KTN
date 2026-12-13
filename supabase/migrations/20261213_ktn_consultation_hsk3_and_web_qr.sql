-- Bo sung HSK 3 (3.0) vao cau hinh tu van (giu toi da 10 khoa theo R2 constraint) va chuan hoa duration_presets cho cac khoa video le
UPDATE public.ktn_consultation_guidance
SET
  course_ids = CASE
    WHEN '6b1817bc5c4bbe2a8257d2ef' = ANY(COALESCE(course_ids, ARRAY[]::text[]))
      THEN course_ids
    WHEN cardinality(COALESCE(course_ids, ARRAY[]::text[])) >= 10
      THEN array_append(
        array_remove(COALESCE(course_ids, ARRAY[]::text[]), '66028938bfd6c90008b816e1'),
        '6b1817bc5c4bbe2a8257d2ef'
      )
    ELSE array_append(COALESCE(course_ids, ARRAY[]::text[]), '6b1817bc5c4bbe2a8257d2ef')
  END,
  duration_presets = (
    COALESCE(
      (
        SELECT jsonb_object_agg(
          kv.key,
          CASE
            WHEN kv.key = 'BUNDLE_YCT_ALL' THEN kv.value
            WHEN kv.key = '__bot_flow' THEN kv.value
            WHEN kv.value = '"unlimited"'::jsonb THEN '"1m"'::jsonb
            ELSE kv.value
          END
        )
        FROM jsonb_each(COALESCE(duration_presets, '{}'::jsonb)) AS kv(key, value)
      ),
      '{}'::jsonb
    )
    || jsonb_build_object(
      '6b1817bc5c4bbe2a8257d2ef',
      CASE
        WHEN duration_presets ? '6b1817bc5c4bbe2a8257d2ef'
          AND duration_presets->'6b1817bc5c4bbe2a8257d2ef' <> '"unlimited"'::jsonb
          THEN duration_presets->'6b1817bc5c4bbe2a8257d2ef'
        ELSE '"1m"'::jsonb
      END
    )
  ),
  updated_at = now()
WHERE id = 'default';
