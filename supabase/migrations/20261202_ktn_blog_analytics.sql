-- ============================================================================
-- KHỔNG TỬ NHÍ — ĐO LƯỜNG NGƯỜI ĐỌC & CHUYỂN ĐỔI BLOG SEO (2026-12-02)
-- Cột đếm tổng hợp trên ktn_blog_posts + bảng ktn_blog_events + ktn_blog_analytics_settings
-- Idempotent 100%, khóa RLS chặt cho service_role (Cloudflare Worker BFF).
-- ============================================================================

BEGIN;

ALTER TABLE public.ktn_blog_posts
  ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unique_reader_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gift_click_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS consult_click_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS read_complete_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.ktn_blog_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.ktn_blog_posts(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN ('view', 'read_complete', 'gift_click', 'consult_click', 'share_click')
  ),
  visitor_hash TEXT NOT NULL,
  source_channel TEXT NOT NULL DEFAULT 'direct',
  referrer_host TEXT NULL,
  utm_source TEXT NULL,
  utm_campaign TEXT NULL,
  device_type TEXT NOT NULL DEFAULT 'desktop',
  read_seconds INTEGER NOT NULL DEFAULT 0,
  max_scroll_pct INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ktn_blog_events_post_created
  ON public.ktn_blog_events (post_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ktn_blog_events_type_created
  ON public.ktn_blog_events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ktn_blog_events_dedupe
  ON public.ktn_blog_events (post_id, visitor_hash, event_type, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ktn_blog_analytics_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  ga4_measurement_id TEXT NOT NULL DEFAULT '',
  cf_analytics_token TEXT NOT NULL DEFAULT '',
  google_site_verification TEXT NOT NULL DEFAULT '',
  meta_pixel_id TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NULL
);

INSERT INTO public.ktn_blog_analytics_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.ktn_blog_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_blog_analytics_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ktn_blog_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_blog_analytics_settings FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.ktn_blog_events TO service_role;
GRANT ALL ON TABLE public.ktn_blog_analytics_settings TO service_role;

COMMIT;
