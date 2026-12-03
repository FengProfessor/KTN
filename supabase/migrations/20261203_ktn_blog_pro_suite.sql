-- ============================================================================
-- KHỔNG TỬ NHÍ — BỘ CẨM NANG PRO CMS, ĐẨY FILE HTML & 1 BƯỚC GẮN LINK DÒ TRAFFIC
-- Migration: 2026-12-03 (Idempotent 100%, khóa RLS chặt cho service_role)
-- ============================================================================

BEGIN;

-- 1. Mở rộng bảng bài viết (Chế độ thiết kế HTML riêng, Hẹn giờ đăng, SEO nâng cao)
ALTER TABLE public.ktn_blog_posts
  ADD COLUMN IF NOT EXISTS render_mode TEXT NOT NULL DEFAULT 'editorial',
  ADD COLUMN IF NOT EXISTS custom_css TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS layout_width TEXT NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS preview_token TEXT NULL,
  ADD COLUMN IF NOT EXISTS canonical_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS noindex BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS secondary_keywords TEXT[] NOT NULL DEFAULT '{}'::TEXT[];

ALTER TABLE public.ktn_blog_posts
  DROP CONSTRAINT IF EXISTS ktn_blog_posts_render_mode_check;
ALTER TABLE public.ktn_blog_posts
  ADD CONSTRAINT ktn_blog_posts_render_mode_check
    CHECK (render_mode IN ('editorial', 'scoped_html'));

ALTER TABLE public.ktn_blog_posts
  DROP CONSTRAINT IF EXISTS ktn_blog_posts_layout_width_check;
ALTER TABLE public.ktn_blog_posts
  ADD CONSTRAINT ktn_blog_posts_layout_width_check
    CHECK (layout_width IN ('standard', 'wide'));

ALTER TABLE public.ktn_blog_posts
  DROP CONSTRAINT IF EXISTS ktn_blog_posts_status_check;
ALTER TABLE public.ktn_blog_posts
  ADD CONSTRAINT ktn_blog_posts_status_check
    CHECK (status IN (
      'draft',
      'pending_review',
      'needs_revision',
      'scheduled',
      'published',
      'archived'
    ));

CREATE INDEX IF NOT EXISTS idx_ktn_blog_posts_scheduled
  ON public.ktn_blog_posts (status, scheduled_at ASC)
  WHERE status = 'scheduled' AND scheduled_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ktn_blog_posts_preview_token
  ON public.ktn_blog_posts (preview_token)
  WHERE preview_token IS NOT NULL;

-- 2. Mở rộng bảng sự kiện đo lường blog (UTM đầy đủ + link ra ngoài / link rút gọn)
ALTER TABLE public.ktn_blog_events
  ADD COLUMN IF NOT EXISTS utm_medium TEXT NULL,
  ADD COLUMN IF NOT EXISTS utm_content TEXT NULL,
  ADD COLUMN IF NOT EXISTS utm_term TEXT NULL,
  ADD COLUMN IF NOT EXISTS ref_code TEXT NULL,
  ADD COLUMN IF NOT EXISTS target_url TEXT NULL,
  ADD COLUMN IF NOT EXISTS link_label TEXT NULL;

ALTER TABLE public.ktn_blog_events
  DROP CONSTRAINT IF EXISTS ktn_blog_events_event_type_check;
ALTER TABLE public.ktn_blog_events
  ADD CONSTRAINT ktn_blog_events_event_type_check
    CHECK (event_type IN (
      'view',
      'read_complete',
      'gift_click',
      'consult_click',
      'share_click',
      'outbound_click',
      'cta_click',
      'shortlink_click'
    ));

CREATE INDEX IF NOT EXISTS idx_ktn_blog_events_campaign
  ON public.ktn_blog_events (utm_campaign, utm_source, created_at DESC)
  WHERE utm_campaign IS NOT NULL;

-- 3. Mở rộng cấu hình đo lường toàn site (Google Ads, Microsoft Clarity, IndexNow)
ALTER TABLE public.ktn_blog_analytics_settings
  ADD COLUMN IF NOT EXISTS google_ads_id TEXT NOT NULL DEFAULT 'AW-18528467582',
  ADD COLUMN IF NOT EXISTS clarity_project_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS indexnow_key TEXT NOT NULL DEFAULT '';

-- 4. Bảng Link Rút Gọn Thương Hiệu & Dò Traffic (khongtunhi.com/go/:code)
CREATE TABLE IF NOT EXISTS public.ktn_tracking_links (
  code TEXT PRIMARY KEY,
  post_id UUID NULL REFERENCES public.ktn_blog_posts(id) ON DELETE SET NULL,
  destination_url TEXT NOT NULL,
  utm_source TEXT NOT NULL DEFAULT '',
  utm_medium TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  utm_content TEXT NOT NULL DEFAULT '',
  ref_code TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  og_title TEXT NOT NULL DEFAULT '',
  og_description TEXT NOT NULL DEFAULT '',
  og_image TEXT NOT NULL DEFAULT '',
  click_count INTEGER NOT NULL DEFAULT 0,
  unique_click_count INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ NULL,
  created_by TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ktn_tracking_links_post
  ON public.ktn_tracking_links (post_id, updated_at DESC);

-- 5. Bảng Kho Ảnh & Media Tập Trung
CREATE TABLE IF NOT EXISTS public.ktn_blog_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_url TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL DEFAULT '',
  alt_text TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT 'image/webp',
  file_size INTEGER NOT NULL DEFAULT 0,
  width INTEGER NULL,
  height INTEGER NULL,
  uploaded_by TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ktn_blog_media_created
  ON public.ktn_blog_media (created_at DESC);

-- 6. Bảng Lịch Sử Phiên Bản Bài Viết (Khôi phục 1 chạm)
CREATE TABLE IF NOT EXISTS public.ktn_blog_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.ktn_blog_posts(id) ON DELETE CASCADE,
  version_num INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL DEFAULT '',
  slug TEXT NOT NULL DEFAULT '',
  render_mode TEXT NOT NULL DEFAULT 'editorial',
  content_html TEXT NOT NULL DEFAULT '',
  custom_css TEXT NOT NULL DEFAULT '',
  seo_title TEXT NULL,
  seo_description TEXT NULL,
  saved_by TEXT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ktn_blog_revisions_post
  ON public.ktn_blog_revisions (post_id, created_at DESC);

-- 7. RPC cộng nguyên tử (tránh race condition khi nhiều phụ huynh mở bài/link cùng lúc)
CREATE OR REPLACE FUNCTION public.increment_ktn_blog_post_counter(
  p_post_id UUID,
  p_field TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF p_field = 'view_count' THEN
    UPDATE public.ktn_blog_posts SET view_count = view_count + 1 WHERE id = p_post_id;
  ELSIF p_field = 'unique_reader_count' THEN
    UPDATE public.ktn_blog_posts SET unique_reader_count = unique_reader_count + 1 WHERE id = p_post_id;
  ELSIF p_field = 'gift_click_count' THEN
    UPDATE public.ktn_blog_posts SET gift_click_count = gift_click_count + 1 WHERE id = p_post_id;
  ELSIF p_field = 'consult_click_count' THEN
    UPDATE public.ktn_blog_posts SET consult_click_count = consult_click_count + 1 WHERE id = p_post_id;
  ELSIF p_field = 'read_complete_count' THEN
    UPDATE public.ktn_blog_posts SET read_complete_count = read_complete_count + 1 WHERE id = p_post_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_ktn_tracking_link_click(
  p_code TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.ktn_tracking_links
     SET click_count = click_count + 1,
         updated_at = NOW()
   WHERE code = p_code;
END;
$$;

-- 8. Khóa RLS chặt chẽ cho service_role
ALTER TABLE public.ktn_tracking_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_blog_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_blog_revisions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ktn_tracking_links FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_blog_media FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_blog_revisions FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.ktn_tracking_links TO service_role;
GRANT ALL ON TABLE public.ktn_blog_media TO service_role;
GRANT ALL ON TABLE public.ktn_blog_revisions TO service_role;

COMMIT;
