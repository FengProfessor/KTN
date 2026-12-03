-- ============================================================================
-- KHỔNG TỬ NHÍ — HỆ THỐNG ĐĂNG BÀI CHUẨN SEO & VAI TRÒ NGƯỜI VIẾT BÀI (2026-12-01)
-- Bảng: ktn_blog_writers, ktn_blog_posts, ktn_blog_slug_redirects
-- Idempotent 100%, khóa RLS chặt cho service_role (Cloudflare Worker BFF).
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.ktn_blog_writers (
  email TEXT PRIMARY KEY CHECK (email = lower(email)),
  name TEXT NOT NULL,
  display_author_name TEXT NOT NULL DEFAULT '',
  author_title TEXT NOT NULL DEFAULT 'Ban biên tập Học Viện Khổng Tử Nhí',
  author_avatar_url TEXT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NULL
);

CREATE TABLE IF NOT EXISTS public.ktn_blog_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  legacy_izteach_id TEXT NULL UNIQUE,
  source TEXT NOT NULL DEFAULT 'ktn_studio'
    CHECK (source IN ('ktn_studio', 'legacy_izteach')),
  title TEXT NOT NULL,
  seo_title TEXT NULL,
  seo_description TEXT NULL,
  focus_keyword TEXT NULL,
  excerpt TEXT NULL,
  cover_image_url TEXT NULL,
  cover_image_alt TEXT NULL,
  category TEXT NOT NULL DEFAULT 'tieng-trung-tre-em'
    CHECK (category IN (
      'tieng-trung-tre-em',
      'tai-lieu-mien-phi',
      'lo-trinh-yct-hsk',
      'tieng-trung-nguoi-di-lam',
      'gia-su-k12',
      'goc-phu-huynh'
    )),
  tags TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  tldr_summary TEXT NULL,
  gift_file_json JSONB NULL,
  content_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  content_html TEXT NOT NULL DEFAULT '',
  toc_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  faq_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  cta_preset TEXT NOT NULL DEFAULT 'kids_chinese'
    CHECK (cta_preset IN (
      'kids_chinese',
      'adult_chinese',
      'k12_tutor',
      'free_library',
      'none'
    )),
  author_email TEXT NOT NULL,
  author_display_name TEXT NOT NULL,
  author_title TEXT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN (
      'draft',
      'pending_review',
      'needs_revision',
      'published',
      'archived'
    )),
  review_note TEXT NULL,
  reviewed_by TEXT NULL,
  reviewed_at TIMESTAMPTZ NULL,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  display_order INTEGER NOT NULL DEFAULT 1000,
  word_count INTEGER NOT NULL DEFAULT 0,
  reading_time_minutes INTEGER NOT NULL DEFAULT 1,
  seo_score INTEGER NOT NULL DEFAULT 0,
  published_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NULL
);

ALTER TABLE public.ktn_blog_posts
  ADD COLUMN IF NOT EXISTS tldr_summary TEXT NULL,
  ADD COLUMN IF NOT EXISTS gift_file_json JSONB NULL;

ALTER TABLE public.ktn_blog_posts
  DROP CONSTRAINT IF EXISTS ktn_blog_posts_category_check;

ALTER TABLE public.ktn_blog_posts
  ADD CONSTRAINT ktn_blog_posts_category_check
    CHECK (category IN (
      'tieng-trung-tre-em',
      'tai-lieu-mien-phi',
      'lo-trinh-yct-hsk',
      'tieng-trung-nguoi-di-lam',
      'gia-su-k12',
      'goc-phu-huynh'
    ));

CREATE TABLE IF NOT EXISTS public.ktn_blog_slug_redirects (
  old_slug TEXT PRIMARY KEY,
  post_id UUID NOT NULL REFERENCES public.ktn_blog_posts(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ktn_blog_posts_public_order
  ON public.ktn_blog_posts (status, featured DESC, display_order ASC, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_ktn_blog_posts_category_order
  ON public.ktn_blog_posts (category, status, featured DESC, display_order ASC, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_ktn_blog_posts_author
  ON public.ktn_blog_posts (author_email, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_ktn_blog_posts_legacy_id
  ON public.ktn_blog_posts (legacy_izteach_id)
  WHERE legacy_izteach_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ktn_blog_slug_redirects_post_id
  ON public.ktn_blog_slug_redirects (post_id);

ALTER TABLE public.ktn_blog_writers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_blog_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ktn_blog_slug_redirects ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ktn_blog_writers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_blog_posts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ktn_blog_slug_redirects FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.ktn_blog_writers TO service_role;
GRANT ALL ON TABLE public.ktn_blog_posts TO service_role;
GRANT ALL ON TABLE public.ktn_blog_slug_redirects TO service_role;

COMMIT;
