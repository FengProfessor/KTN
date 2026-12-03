import type { KtnBlogAnalyticsTopPost } from '@/types/ktn.types';
import { BLOG_CATEGORY_LABELS } from './blogConstants';
import { slugifyVietnamese } from './seoAnalyzer';

export type ExternalAnalyticsKind = 'ga4' | 'ads' | 'gsc' | 'cf' | 'pixel' | 'clarity' | 'indexnow';
export type ShareCampaignChannel = 'facebook' | 'zalo' | 'tiktok' | 'youtube' | 'seeding' | 'email';

export interface ExtractedAnalyticsIdResult {
  value: string;
  extracted: boolean;
  valid: boolean;
}

/**
 * Tự động bóc mã sạch ngay cả khi nhân viên dán nguyên cả thẻ <meta> hoặc <script>
 * từ Google Search Console, Google Analytics 4, Google Ads, Cloudflare Web Analytics,
 * Facebook Pixel, Microsoft Clarity hoặc IndexNow.
 */
export function extractAnalyticsId(
  kind: ExternalAnalyticsKind,
  rawInput: string
): ExtractedAnalyticsIdResult {
  const raw = String(rawInput || '').trim();
  if (!raw) {
    return { value: '', extracted: false, valid: true };
  }

  if (kind === 'ga4') {
    const gaMatch = raw.match(/\b(G-[A-Z0-9]{6,16})\b/i);
    if (gaMatch) {
      const clean = gaMatch[1].toUpperCase();
      return { value: clean, extracted: clean !== raw.toUpperCase(), valid: /^G-[A-Z0-9]{6,16}$/.test(clean) };
    }
    const upper = raw.toUpperCase();
    return { value: upper, extracted: false, valid: /^G-[A-Z0-9]{6,16}$/.test(upper) };
  }

  if (kind === 'ads') {
    const adsMatch = raw.match(/\b(AW-[0-9]{7,16})\b/i);
    if (adsMatch) {
      const clean = adsMatch[1].toUpperCase();
      return { value: clean, extracted: clean !== raw.toUpperCase(), valid: /^AW-[0-9]{7,16}$/.test(clean) };
    }
    const upper = raw.toUpperCase();
    return { value: upper, extracted: false, valid: /^AW-[0-9]{7,16}$/.test(upper) };
  }

  if (kind === 'gsc') {
    const metaContentMatch = raw.match(/\bcontent\s*=\s*["']([a-zA-Z0-9_-]{10,120})["']/i);
    if (metaContentMatch) {
      const clean = metaContentMatch[1].trim();
      return { value: clean, extracted: true, valid: /^[a-zA-Z0-9_-]{10,120}$/.test(clean) };
    }
    return { value: raw, extracted: false, valid: /^[a-zA-Z0-9_-]{10,120}$/.test(raw) };
  }

  if (kind === 'cf') {
    const tokenJsonMatch = raw.match(/["']token["']\s*:\s*["']([a-f0-9]{16,64})["']/i);
    if (tokenJsonMatch) {
      const clean = tokenJsonMatch[1].trim();
      return { value: clean, extracted: true, valid: /^[a-f0-9]{16,64}$/i.test(clean) };
    }
    const bareHexMatch = raw.length > 64 ? raw.match(/\b([a-f0-9]{24,64})\b/i) : null;
    if (bareHexMatch) {
      return { value: bareHexMatch[1], extracted: true, valid: true };
    }
    return { value: raw, extracted: false, valid: /^[a-f0-9]{16,64}$/i.test(raw) };
  }

  if (kind === 'clarity') {
    const clarityMatch =
      raw.match(/clarity\.ms\/tag\/([a-z0-9]{6,20})/i) ||
      raw.match(/["']([a-z0-9]{6,20})["']\s*\)\s*;?/i);
    if (clarityMatch) {
      const clean = clarityMatch[1].trim();
      return { value: clean, extracted: clean !== raw, valid: /^[a-z0-9]{6,20}$/i.test(clean) };
    }
    return { value: raw, extracted: false, valid: /^[a-z0-9]{6,20}$/i.test(raw) };
  }

  if (kind === 'indexnow') {
    const clean = raw.replace(/\.txt$/i, '').trim();
    return {
      value: clean,
      extracted: clean !== raw,
      valid: /^[a-zA-Z0-9-]{8,128}$/.test(clean),
    };
  }

  // Facebook / Meta Pixel ID (8–20 digits)
  const fbqMatch =
    raw.match(/fbq\s*\(\s*['"]init['"]\s*,\s*['"]?(\d{8,20})['"]?\s*\)/i) ||
    raw.match(/[?&]id=(\d{8,20})\b/i) ||
    (raw.length > 20 ? raw.match(/\b(\d{10,20})\b/) : null);
  if (fbqMatch) {
    const clean = fbqMatch[1];
    return { value: clean, extracted: clean !== raw, valid: /^\d{8,20}$/.test(clean) };
  }
  return { value: raw, extracted: false, valid: /^\d{8,20}$/.test(raw) };
}

const CHANNEL_MEDIUM_MAP: Record<ShareCampaignChannel, string> = {
  facebook: 'social',
  zalo: 'social',
  tiktok: 'social',
  youtube: 'video',
  seeding: 'referral',
  email: 'email',
};

/**
 * Tạo đường dẫn đi bài Facebook / Zalo / TikTok / YouTube / CTV chuẩn để tab Thống kê
 * và GA4 phân tách đúng nguồn khách, kênh và chiến dịch.
 */
export function buildCampaignShareUrl(
  origin: string,
  slug: string,
  channel: ShareCampaignChannel,
  campaignRaw?: string
): string {
  const cleanOrigin = String(origin || 'https://khongtunhi.com').replace(/\/$/, '');
  const cleanSlug = String(slug || '').trim().replace(/^\/+/, '');
  const sp = new URLSearchParams();
  sp.set('utm_source', channel);
  sp.set('utm_medium', CHANNEL_MEDIUM_MAP[channel] || 'social');
  const campaignSlug = slugifyVietnamese(String(campaignRaw || '').trim()).slice(0, 60);
  if (campaignSlug) {
    sp.set('utm_campaign', campaignSlug);
  }
  return `${cleanOrigin}/blog/${encodeURIComponent(cleanSlug)}?${sp.toString()}`;
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Xuất bảng Top bài viết sang tệp CSV có UTF-8 BOM để mở trực tiếp trên Excel
 * mà không bị lỗi phông tiếng Việt.
 */
export function buildBlogAnalyticsCsv(topPosts: KtnBlogAnalyticsTopPost[]): string {
  const headers = [
    'STT',
    'Tiêu đề bài viết',
    'Đường dẫn',
    'Chuyên mục',
    'Lượt đọc thực',
    'Người đọc riêng',
    'Lượt tải file 0đ',
    'Bấm hỏi tư vấn',
    'Tỷ lệ đọc hết (%)',
  ];
  const rows = (Array.isArray(topPosts) ? topPosts : []).map((p, idx) => [
    idx + 1,
    p.title,
    `https://khongtunhi.com/blog/${p.slug}`,
    BLOG_CATEGORY_LABELS[p.category] || p.category,
    p.views,
    p.uniqueReaders,
    p.giftClicks,
    p.consultClicks,
    p.completionRatePct,
  ]);
  const lines = [headers, ...rows].map((cols) => cols.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}
