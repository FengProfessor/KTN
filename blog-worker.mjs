// ============================================================================
// KHỔNG TỬ NHÍ — BLOG WORKER MODULE (SSR SEO + PRO CMS + /go TRACKING)
// ============================================================================
import {
  BLOG_CATEGORIES,
  BLOG_CATEGORY_MAP,
  CTA_PRESETS,
  KTN_DEFAULT_ORIGIN,
  buildBlogSecurityHeaders,
  computeServerSeoScore,
  convertLegacyIzTeachHtmlToCleanArticle,
  escapeHtml,
  extractTocAndMetrics,
  renderBlogDetailHtml,
  renderBlogListHtml,
  renderBlogNotFoundHtml,
  renderBlogRssXml,
  sanitizeBlogHtml,
  slugifyVietnamese,
  stripHtmlToText,
} from './blog-public-page.mjs';
import { isSafeBlogUrl, sanitizeAndScopeCss, stripStyleBreakout } from './blog-html-engine.mjs';

const ALLOWED_BLOG_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/heic',
  'image/heif',
]);
const ALLOWED_GIFT_FILE_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/zip',
  'application/x-zip-compressed',
]);
const MAX_BLOG_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_GIFT_FILE_BYTES = 25 * 1024 * 1024; // 25MB
const IZTEACH_LEGACY_BLOG_API =
  'https://knf3knbrd5.execute-api.ap-southeast-1.amazonaws.com/prod/post';

const RESERVED_SENIOR_ADMIN_EMAILS = new Set([
  'quanly@khongtunhi.com',
  'hocvienkhongtunhi123@gmail.com',
  'khongtunhi@gmail.com',
]);

const ANALYTICS_SETTINGS_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedAnalyticsSettings = null;
let cachedAnalyticsSettingsAt = 0;

export function clearBlogAnalyticsSettingsCache() {
  cachedAnalyticsSettings = null;
  cachedAnalyticsSettingsAt = 0;
}

const BLOG_TRACKING_QUERY_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'ttclid',
  'zarsrc',
  'gidzl',
  'ref',
  'nguon',
  'bai',
];

const BLOG_EDGE_CACHE_VERSION = '2';

function getNormalizedEdgeCacheKey(requestUrl) {
  try {
    const u = new URL(requestUrl);
    for (const p of BLOG_TRACKING_QUERY_PARAMS) {
      u.searchParams.delete(p);
    }
    u.searchParams.set('_ktn_cv', BLOG_EDGE_CACHE_VERSION);
    return new Request(u.toString(), { method: 'GET' });
  } catch {
    return null;
  }
}

function sanitizeStoredCustomCss(rawCss) {
  return stripStyleBreakout(
    String(rawCss || '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/@(?:import|charset)\b[^;]*;?/gi, '')
      .replace(/expression\s*\([^)]*\)/gi, '')
      .replace(/(?:javascript|vbscript)\s*:/gi, '')
      .replace(/(?:behavior|-moz-binding)\s*:[^;]+;?/gi, '')
  ).trim();
}

async function purgeBlogEdgeCache(origin, slugs = []) {
  try {
    if (typeof caches === 'undefined' || !caches.default) return;
    const cleanOrigin = String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '');
    const urls = [
      `${cleanOrigin}/blog`,
      `${cleanOrigin}/blog/rss.xml`,
      `${cleanOrigin}/sitemap.xml`,
      `${cleanOrigin}/llms.txt`,
      ...(Array.isArray(slugs) ? slugs : [slugs])
        .filter(Boolean)
        .map((s) => `${cleanOrigin}/blog/${encodeURIComponent(String(s))}`),
    ];
    await Promise.all(
      urls.flatMap((u) => {
        const versionedKey = getNormalizedEdgeCacheKey(u);
        const tasks = [caches.default.delete(new Request(u, { method: 'GET' })).catch(() => false)];
        if (versionedKey) {
          tasks.push(caches.default.delete(versionedKey).catch(() => false));
        }
        return tasks;
      })
    );
  } catch {
    // ignore cache purge errors
  }
}

function createNonceToken() {
  try {
    return crypto.randomUUID().replace(/-/g, '');
  } catch {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
}

const VN_TZ_OFFSET_MS = 7 * 60 * 60 * 1000;

function toVnDateKey(input = Date.now()) {
  const ms = typeof input === 'number' ? input : Date.parse(String(input || ''));
  if (!Number.isFinite(ms)) return '';
  return new Date(ms + VN_TZ_OFFSET_MS).toISOString().slice(0, 10);
}

function getVnDayStartIso(daysAgo = 0) {
  const vnDayStr = toVnDateKey(Date.now() - Math.max(0, daysAgo) * 86400000);
  if (!vnDayStr) return new Date().toISOString();
  return new Date(`${vnDayStr}T00:00:00+07:00`).toISOString();
}

function htmlResponse(html, status = 200, extraHeaders = {}) {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      ...extraHeaders,
    },
  });
}

function sortBlogPosts(rows = [], { preferPublishedDate = true } = {}) {
  return [...(Array.isArray(rows) ? rows : [])].sort((a, b) => {
    const featDiff = (b?.featured ? 1 : 0) - (a?.featured ? 1 : 0);
    if (featDiff !== 0) return featDiff;
    const ordA = Number.isFinite(Number(a?.display_order)) ? Number(a.display_order) : 1000;
    const ordB = Number.isFinite(Number(b?.display_order)) ? Number(b.display_order) : 1000;
    if (ordA !== ordB) return ordA - ordB;
    const tA = Date.parse(preferPublishedDate ? a?.published_at || a?.updated_at || 0 : a?.updated_at || a?.created_at || 0) || 0;
    const tB = Date.parse(preferPublishedDate ? b?.published_at || b?.updated_at || 0 : b?.updated_at || b?.created_at || 0) || 0;
    return tB - tA;
  });
}

function cleanPostForResponse(row) {
  if (!row || typeof row !== 'object') return null;
  return {
    id: row.id,
    slug: row.slug,
    legacyIzteachId: row.legacy_izteach_id || null,
    legacy_izteach_id: row.legacy_izteach_id || null,
    source: row.source || 'ktn_studio',
    title: row.title || '',
    seoTitle: row.seo_title || '',
    seo_title: row.seo_title || '',
    seoDescription: row.seo_description || '',
    seo_description: row.seo_description || '',
    focusKeyword: row.focus_keyword || '',
    focus_keyword: row.focus_keyword || '',
    secondaryKeywords: Array.isArray(row.secondary_keywords) ? row.secondary_keywords : [],
    secondary_keywords: Array.isArray(row.secondary_keywords) ? row.secondary_keywords : [],
    canonicalUrl: row.canonical_url || '',
    canonical_url: row.canonical_url || '',
    noindex: Boolean(row.noindex),
    renderMode: row.render_mode === 'scoped_html' ? 'scoped_html' : 'editorial',
    render_mode: row.render_mode === 'scoped_html' ? 'scoped_html' : 'editorial',
    customCss: row.custom_css || '',
    custom_css: row.custom_css || '',
    layoutWidth: row.layout_width === 'wide' ? 'wide' : 'standard',
    layout_width: row.layout_width === 'wide' ? 'wide' : 'standard',
    scheduledAt: row.scheduled_at || null,
    scheduled_at: row.scheduled_at || null,
    previewToken: row.preview_token || '',
    preview_token: row.preview_token || '',
    excerpt: row.excerpt || '',
    tldrSummary: row.tldr_summary || '',
    tldr_summary: row.tldr_summary || '',
    giftFile: row.gift_file_json && typeof row.gift_file_json === 'object' ? row.gift_file_json : null,
    gift_file_json: row.gift_file_json && typeof row.gift_file_json === 'object' ? row.gift_file_json : null,
    coverImageUrl: row.cover_image_url || '',
    cover_image_url: row.cover_image_url || '',
    coverImageAlt: row.cover_image_alt || '',
    cover_image_alt: row.cover_image_alt || '',
    category: row.category || 'tieng-trung-tre-em',
    tags: Array.isArray(row.tags) ? row.tags : [],
    contentJson: row.content_json || {},
    content_json: row.content_json || {},
    contentHtml: row.content_html || '',
    content_html: row.content_html || '',
    tocJson: Array.isArray(row.toc_json) ? row.toc_json : [],
    toc_json: Array.isArray(row.toc_json) ? row.toc_json : [],
    faqJson: Array.isArray(row.faq_json) ? row.faq_json : [],
    faq_json: Array.isArray(row.faq_json) ? row.faq_json : [],
    ctaPreset: row.cta_preset || 'kids_chinese',
    cta_preset: row.cta_preset || 'kids_chinese',
    authorEmail: row.author_email || '',
    author_email: row.author_email || '',
    authorDisplayName: row.author_display_name || '',
    author_display_name: row.author_display_name || '',
    authorTitle: row.author_title || '',
    author_title: row.author_title || '',
    status: row.status || 'draft',
    reviewNote: row.review_note || '',
    review_note: row.review_note || '',
    reviewedBy: row.reviewed_by || '',
    reviewed_by: row.reviewed_by || '',
    reviewedAt: row.reviewed_at || null,
    reviewed_at: row.reviewed_at || null,
    featured: Boolean(row.featured),
    displayOrder: Number.isFinite(Number(row.display_order)) ? Number(row.display_order) : 1000,
    display_order: Number.isFinite(Number(row.display_order)) ? Number(row.display_order) : 1000,
    wordCount: Number(row.word_count || 0),
    word_count: Number(row.word_count || 0),
    readingTimeMinutes: Number(row.reading_time_minutes || 1),
    reading_time_minutes: Number(row.reading_time_minutes || 1),
    seoScore: Number(row.seo_score || 0),
    seo_score: Number(row.seo_score || 0),
    viewCount: Number(row.view_count || 0),
    view_count: Number(row.view_count || 0),
    uniqueReaderCount: Number(row.unique_reader_count || 0),
    unique_reader_count: Number(row.unique_reader_count || 0),
    giftClickCount: Number(row.gift_click_count || 0),
    gift_click_count: Number(row.gift_click_count || 0),
    consultClickCount: Number(row.consult_click_count || 0),
    consult_click_count: Number(row.consult_click_count || 0),
    readCompleteCount: Number(row.read_complete_count || 0),
    read_complete_count: Number(row.read_complete_count || 0),
    publishedAt: row.published_at || null,
    published_at: row.published_at || null,
    createdAt: row.created_at || null,
    created_at: row.created_at || null,
    updatedAt: row.updated_at || null,
    updated_at: row.updated_at || null,
    updatedBy: row.updated_by || null,
  };
}

async function ensureUniqueBlogSlug(supabaseRequest, env, desiredInput, excludePostId = null) {
  let base = slugifyVietnamese(desiredInput);
  if (!base) base = `bai-viet-${Date.now().toString(36)}`;

  let candidate = base;
  for (let suffix = 1; suffix <= 40; suffix++) {
    const checkSlug = suffix === 1 ? base : `${base.slice(0, 88)}-${suffix}`;
    const [postRes, redirectRes] = await Promise.all([
      supabaseRequest(
        env,
        `ktn_blog_posts?slug=eq.${encodeURIComponent(checkSlug)}&select=id&limit=1`
      ).catch(() => ({ ok: false, data: [] })),
      supabaseRequest(
        env,
        `ktn_blog_slug_redirects?old_slug=eq.${encodeURIComponent(checkSlug)}&select=post_id&limit=1`
      ).catch(() => ({ ok: false, data: [] })),
    ]);

    const existingPost = postRes?.ok && Array.isArray(postRes.data) ? postRes.data[0] : null;
    const existingRedirect =
      redirectRes?.ok && Array.isArray(redirectRes.data) ? redirectRes.data[0] : null;

    const conflictsPost = existingPost && String(existingPost.id) !== String(excludePostId || '');
    const conflictsRedirect =
      existingRedirect && String(existingRedirect.post_id) !== String(excludePostId || '');

    if (!conflictsPost && !conflictsRedirect) {
      candidate = checkSlug;
      return candidate;
    }
  }
  return `${base.slice(0, 82)}-${Date.now().toString(36)}`;
}

function normalizeCategory(rawCategory) {
  const clean = String(rawCategory || '').trim().toLowerCase();
  if (BLOG_CATEGORY_MAP[clean]) return clean;
  return 'tieng-trung-tre-em';
}

function normalizeCtaPreset(rawPreset, category) {
  const clean = String(rawPreset || '').trim().toLowerCase();
  if (clean === 'none') return 'none';
  if (clean && Object.prototype.hasOwnProperty.call(CTA_PRESETS, clean)) return clean;
  if (category === 'gia-su-k12') return 'k12_tutor';
  if (category === 'tieng-trung-nguoi-di-lam') return 'adult_chinese';
  return 'kids_chinese';
}

function normalizeFaqList(rawFaq) {
  if (!Array.isArray(rawFaq)) return [];
  return rawFaq
    .map((item) => ({
      question: String(item?.question || '').trim().slice(0, 260),
      answer: String(item?.answer || '').trim().slice(0, 1500),
    }))
    .filter((item) => item.question && item.answer)
    .slice(0, 15);
}

function normalizeTagsList(rawTags) {
  const arr = Array.isArray(rawTags)
    ? rawTags
    : typeof rawTags === 'string'
    ? rawTags.split(',')
    : [];
  const dedup = [];
  const seen = new Set();
  for (const t of arr) {
    const clean = String(t || '').trim().replace(/^#+/, '').slice(0, 40);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    dedup.push(clean);
    if (dedup.length >= 10) break;
  }
  return dedup;
}

function normalizeGiftFile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rawUrl = String(raw.url || '').trim();
  if (!rawUrl) return null;
  const isSafeRelative = rawUrl.startsWith('/') && !rawUrl.startsWith('//');
  const isSafeHttp = /^https?:\/\/[^\s]+$/i.test(rawUrl);
  if (!isSafeRelative && !isSafeHttp) return null;
  return {
    title: String(raw.title || 'Tài liệu học tập miễn phí').trim().slice(0, 160),
    url: rawUrl.slice(0, 500),
    description: String(raw.description || '').trim().slice(0, 320),
    formatLabel: String(raw.formatLabel || 'Tài liệu 0đ').trim().slice(0, 60),
    buttonLabel: String(raw.buttonLabel || 'Tải / Mở file miễn phí ngay').trim().slice(0, 80),
  };
}

function inferBlogUploadMimeFromFilename(rawName, isGiftUpload) {
  const lower = String(rawName || '').trim().toLowerCase();
  if (isGiftUpload) {
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.docx')) {
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
    if (lower.endsWith('.doc')) return 'application/msword';
    if (lower.endsWith('.zip')) return 'application/zip';
    return 'application/pdf';
  }
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.heic')) return 'image/heic';
  if (lower.endsWith('.heif')) return 'image/heif';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'image/jpeg';
}

function sanitizeImageFilename(rawName, fileType) {
  const extByMime = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/avif': '.avif',
    'image/heic': '.heic',
    'image/heif': '.heif',
  };
  const fallbackExt = extByMime[fileType] || '.jpg';
  let clean = String(rawName || `blog_${Date.now()}${fallbackExt}`)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  const matchedImgExt = clean.match(/\.(jpe?g|png|webp|gif|avif|heic|heif)$/i);
  const finalImgExt = matchedImgExt ? matchedImgExt[0].toLowerCase() : fallbackExt;
  const imgStem = clean.replace(/\.[^.]+$/, '').slice(0, Math.max(12, 80 - finalImgExt.length));
  return `${imgStem || 'blog_img'}${finalImgExt}`;
}

function sanitizeGiftFilename(rawName, fileType) {
  const extByMime = {
    'application/pdf': '.pdf',
    'application/msword': '.doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'application/zip': '.zip',
    'application/x-zip-compressed': '.zip',
  };
  const fallbackExt = extByMime[fileType] || '.pdf';
  let clean = String(rawName || `tailieu_${Date.now()}${fallbackExt}`)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  const matchedGiftExt = clean.match(/\.(pdf|docx?|zip)$/i);
  const finalGiftExt = matchedGiftExt ? matchedGiftExt[0].toLowerCase() : fallbackExt;
  const giftStem = clean.replace(/\.[^.]+$/, '').slice(0, Math.max(12, 80 - finalGiftExt.length));
  return `${giftStem || 'tailieu'}${finalGiftExt}`;
}

const BLOG_BOT_UA_RE =
  /bot\b|crawl|spider|slurp|mediapartners|facebookexternalhit|facebot|twitterbot|linkedinbot|telegrambot|discordbot|slackbot|whatsapp.*bot|whatsapp\/\d.*preview|zalobot|zalo.*crawler|applebot|oai-searchbot|gptbot|chatgpt-user|claudebot|anthropic-ai|perplexitybot|bytespider|ahrefsbot|semrushbot|mj12bot|dotbot|petalbot|yandex|baiduspider|bingpreview|googlebot|lighthouse|gtmetrix|pingdom|uptimerobot/i;

const PREVIEW_CRAWLER_UA_RE =
  /facebookexternalhit|facebot|zalobot|zalo.*crawler|twitterbot|linkedinbot|telegrambot|slackbot|discordbot|whatsapp.*bot/i;

export function isAnalyticsBotUserAgent(ua) {
  const s = String(ua || '').trim();
  if (!s) return true;
  return BLOG_BOT_UA_RE.test(s);
}

export function isPreviewCrawlerUserAgent(ua) {
  return PREVIEW_CRAWLER_UA_RE.test(String(ua || '').trim());
}

export function classifyTrafficSource(
  rawReferrer = '',
  rawUtmSource = '',
  siteOrigin = KTN_DEFAULT_ORIGIN,
  opts = {}
) {
  const utm = String(rawUtmSource || '').trim().toLowerCase();
  const ua = String(opts?.userAgent || '').trim();
  const hints = opts?.queryHints && typeof opts.queryHints === 'object' ? opts.queryHints : {};
  let host = '';
  try {
    if (rawReferrer) host = new URL(String(rawReferrer).trim()).hostname.toLowerCase();
  } catch {
    host = '';
  }
  const combined = `${host} ${utm}`.trim();

  // 1. Ưu tiên nhận diện theo host hoặc token UTM trần (utm_source=facebook/zalo/tiktok/...)
  if (/(?:chatgpt\.com|openai\.com|perplexity\.ai|gemini\.google\.com|claude\.ai|copilot\.microsoft\.com|poe\.com|you\.com)/i.test(combined) || /^(?:chatgpt|openai|gemini|perplexity|claude|copilot|ai|ai_search)$/i.test(utm)) {
    return { channel: 'ai_search', referrerHost: host || utm };
  }
  if (/(?:google\.|bing\.com|coccoc\.com|duckduckgo\.com|yahoo\.com|search\.brave)/i.test(combined) || /^(?:google|coccoc|bing|duckduckgo|seo|search)$/i.test(utm) || Boolean(hints.gclid)) {
    return { channel: 'google', referrerHost: host || utm || 'google' };
  }
  if (/(?:facebook\.com|fb\.com|fb\.me|l\.facebook|m\.facebook|instagram\.com|threads\.net)/i.test(combined) || /^(?:facebook|fb|ig|instagram|threads|meta)$/i.test(utm) || Boolean(hints.fbclid)) {
    return { channel: 'facebook', referrerHost: host || utm || 'facebook' };
  }
  if (/(?:zalo\.me|chat\.zalo|zaloapp)/i.test(combined) || /^(?:zalo|zalo_oa|zalo_group)$/i.test(utm) || Boolean(hints.zarsrc || hints.gidzl)) {
    return { channel: 'zalo', referrerHost: host || utm || 'zalo' };
  }
  if (/(?:youtube\.com|youtu\.be|tiktok\.com)/i.test(combined) || /^(?:youtube|yt|tiktok|video)$/i.test(utm) || Boolean(hints.ttclid)) {
    return { channel: 'video', referrerHost: host || utm || 'tiktok' };
  }

  // 2. Dark Social từ In-App Browser khi referrer bị app ẩn
  if (ua && !isAnalyticsBotUserAgent(ua)) {
    if (/\bZalo\b/i.test(ua)) return { channel: 'zalo', referrerHost: host || utm || 'zalo-app' };
    if (/(?:FBAN|FBAV|FB_IAB|Instagram)/i.test(ua)) return { channel: 'facebook', referrerHost: host || utm || 'facebook-app' };
    if (/(?:BytedanceWebview|TikTok|musical_ly)/i.test(ua)) return { channel: 'video', referrerHost: host || utm || 'tiktok-app' };
  }

  if (!combined) return { channel: 'direct', referrerHost: '' };

  let siteHost = 'khongtunhi.com';
  try {
    siteHost = new URL(siteOrigin).hostname.toLowerCase();
  } catch {
    // ignore
  }
  if (host && (host === siteHost || host.endsWith(`.${siteHost}`))) {
    return { channel: 'internal', referrerHost: host };
  }
  return { channel: 'other', referrerHost: host || utm };
}

export function sanitizeAnalyticsSettingsInput(input = {}) {
  const ga4MeasurementId = String(input.ga4MeasurementId ?? input.ga4_measurement_id ?? '').trim().toUpperCase();
  const googleAdsId = String(input.googleAdsId ?? input.google_ads_id ?? '').trim().toUpperCase();
  const cfAnalyticsToken = String(input.cfAnalyticsToken ?? input.cf_analytics_token ?? '').trim();
  const googleSiteVerification = String(input.googleSiteVerification ?? input.google_site_verification ?? '').trim();
  const metaPixelId = String(input.metaPixelId ?? input.meta_pixel_id ?? '').trim();
  const clarityProjectId = String(input.clarityProjectId ?? input.clarity_project_id ?? '').trim();
  const indexnowKey = String(input.indexnowKey ?? input.indexnow_key ?? '').trim();

  if (ga4MeasurementId && !/^G-[A-Z0-9]{6,16}$/.test(ga4MeasurementId)) {
    return {
      ok: false,
      message: 'Mã Google Analytics 4 chưa đúng định dạng (ví dụ hợp lệ: G-ABC123XYZ9).',
    };
  }
  if (googleAdsId && !/^AW-[0-9]{7,16}$/.test(googleAdsId)) {
    return {
      ok: false,
      message: 'Mã Google Ads chưa đúng định dạng (ví dụ hợp lệ: AW-18528467582).',
    };
  }
  if (cfAnalyticsToken && !/^[a-f0-9]{16,64}$/i.test(cfAnalyticsToken)) {
    return {
      ok: false,
      message: 'Mã Cloudflare Web Analytics chỉ gồm chữ a–f và số (16–64 ký tự).',
    };
  }
  if (googleSiteVerification && !/^[a-zA-Z0-9_-]{10,120}$/.test(googleSiteVerification)) {
    return {
      ok: false,
      message: 'Mã xác minh Google Search Console chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới.',
    };
  }
  if (metaPixelId && !/^\d{8,20}$/.test(metaPixelId)) {
    return {
      ok: false,
      message: 'Mã Facebook Pixel chỉ gồm 8–20 chữ số.',
    };
  }
  if (clarityProjectId && !/^[a-z0-9]{6,20}$/i.test(clarityProjectId)) {
    return {
      ok: false,
      message: 'Mã Microsoft Clarity chỉ gồm 6–20 ký tự chữ và số.',
    };
  }
  if (indexnowKey && !/^[a-zA-Z0-9-]{8,128}$/.test(indexnowKey)) {
    return {
      ok: false,
      message: 'Mã IndexNow chỉ gồm chữ, số và dấu gạch ngang (8–128 ký tự).',
    };
  }

  return {
    ok: true,
    settings: {
      ga4MeasurementId,
      googleAdsId,
      cfAnalyticsToken,
      googleSiteVerification,
      metaPixelId,
      clarityProjectId,
      indexnowKey,
    },
  };
}

export async function loadBlogAnalyticsSettings(supabaseRequest, env, { bypassCache = false } = {}) {
  const now = Date.now();
  if (!bypassCache && cachedAnalyticsSettings && now - cachedAnalyticsSettingsAt < ANALYTICS_SETTINGS_CACHE_TTL_MS) {
    return cachedAnalyticsSettings;
  }
  const fallback = {
    ga4MeasurementId: String(env?.KTN_GA4_MEASUREMENT_ID || '').trim(),
    googleAdsId: String(env?.KTN_GOOGLE_ADS_ID || 'AW-18528467582').trim(),
    cfAnalyticsToken: String(env?.KTN_CF_ANALYTICS_TOKEN || '').trim(),
    googleSiteVerification: String(env?.KTN_GOOGLE_SITE_VERIFICATION || '').trim(),
    metaPixelId: String(env?.KTN_META_PIXEL_ID || '').trim(),
    clarityProjectId: String(env?.KTN_CLARITY_PROJECT_ID || '').trim(),
    indexnowKey: String(env?.KTN_INDEXNOW_KEY || '').trim(),
    updatedAt: null,
  };
  try {
    const res = await supabaseRequest(env, 'ktn_blog_analytics_settings?id=eq.default&limit=1');
    const row = res?.ok && Array.isArray(res.data) ? res.data[0] : null;
    const resolved = !row
      ? fallback
      : {
          ga4MeasurementId: String(row.ga4_measurement_id || fallback.ga4MeasurementId || '').trim(),
          googleAdsId:
            row.google_ads_id !== undefined
              ? String(row.google_ads_id || '').trim()
              : fallback.googleAdsId,
          cfAnalyticsToken: String(row.cf_analytics_token || fallback.cfAnalyticsToken || '').trim(),
          googleSiteVerification: String(row.google_site_verification || fallback.googleSiteVerification || '').trim(),
          metaPixelId: String(row.meta_pixel_id || fallback.metaPixelId || '').trim(),
          clarityProjectId: String(row.clarity_project_id || fallback.clarityProjectId || '').trim(),
          indexnowKey: String(row.indexnow_key || fallback.indexnowKey || '').trim(),
          updatedAt: row.updated_at || null,
        };
    cachedAnalyticsSettings = resolved;
    cachedAnalyticsSettingsAt = now;
    return resolved;
  } catch {
    return fallback;
  }
}

function isBlockedSsrfHost(rawHost) {
  let host = String(rawHost || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host.startsWith('::ffff:')) {
    const mapped = host.slice('::ffff:'.length);
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1], 16);
      const lo = Number.parseInt(hexMatch[2], 16);
      host = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    } else {
      host = mapped;
    }
  }
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1'
  ) {
    return true;
  }
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
    return true;
  }
  const m172 = host.match(/^172\.(\d{1,3})\./);
  if (m172) {
    const oct2 = Number.parseInt(m172[1], 10);
    if (oct2 >= 16 && oct2 <= 31) return true;
  }
  const m100 = host.match(/^100\.(\d{1,3})\./);
  if (m100) {
    const oct2 = Number.parseInt(m100[1], 10);
    if (oct2 >= 64 && oct2 <= 127) return true;
  }
  if (/^(?:fc|fd)[0-9a-f]{2}:/i.test(host) || /^fe[89ab][0-9a-f]:/i.test(host)) {
    return true;
  }
  return false;
}

function sniffImageMagicMime(bytes) {
  if (!bytes || bytes.length < 12) return '';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
  return '';
}

function sanitizeTrackingCodeSlug(rawCode) {
  return String(rawCode || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

const TRUSTED_SHORTLINK_HOSTS = new Set([
  'khongtunhi.com',
  'www.khongtunhi.com',
  'izteach.vn',
  'www.izteach.vn',
  'drive.google.com',
  'docs.google.com',
  'forms.gle',
  'youtube.com',
  'www.youtube.com',
  'youtu.be',
  'zalo.me',
  'facebook.com',
  'www.facebook.com',
  'fb.com',
  'm.me',
  'tiktok.com',
  'www.tiktok.com',
]);

function isTrustedTrackingDestinationHost(hostname, origin = KTN_DEFAULT_ORIGIN) {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host) return false;
  if (
    TRUSTED_SHORTLINK_HOSTS.has(host) ||
    host.endsWith('.khongtunhi.com') ||
    host.endsWith('.izteach.vn')
  ) {
    return true;
  }
  try {
    const originHost = new URL(String(origin || KTN_DEFAULT_ORIGIN)).hostname.toLowerCase();
    if (host === originHost || (originHost === 'localhost' && (host === 'localhost' || host === '127.0.0.1'))) {
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

function sanitizeTrackingDestinationUrl(rawUrl, origin = KTN_DEFAULT_ORIGIN) {
  const safe = isSafeBlogUrl(rawUrl, { allowRelative: true });
  if (!safe || safe.startsWith('javascript:') || safe.startsWith('data:')) return '';
  if (safe.startsWith('/') && !safe.startsWith('//')) {
    return safe;
  }
  if (/^https?:\/\//i.test(safe)) {
    try {
      const parsed = new URL(safe);
      if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
        return '';
      }
      if (!isTrustedTrackingDestinationHost(parsed.hostname, origin)) {
        return '';
      }
      return parsed.toString();
    } catch {
      return '';
    }
  }
  if (safe.startsWith('#')) return `${String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '')}${safe}`;
  return '';
}

function buildMergedRedirectUrl(linkRow, inboundSearchParams, origin = KTN_DEFAULT_ORIGIN) {
  const cleanOrigin = String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '');
  const destRaw = String(linkRow?.destination_url || '/blog').trim();
  const isRel = destRaw.startsWith('/') && !destRaw.startsWith('//');
  const dest = new URL(destRaw, cleanOrigin);

  const pairs = [
    ['utm_source', linkRow?.utm_source],
    ['utm_medium', linkRow?.utm_medium],
    ['utm_campaign', linkRow?.utm_campaign],
    ['utm_content', linkRow?.utm_content],
    ['ref', linkRow?.ref_code],
  ];
  for (const [k, v] of pairs) {
    const val = String(v || '').trim();
    if (val && !dest.searchParams.has(k)) {
      dest.searchParams.set(k, val);
    }
  }
  if (inboundSearchParams) {
    for (const [k, v] of inboundSearchParams.entries()) {
      if (v && !dest.searchParams.has(k) && k.length <= 40) {
        dest.searchParams.set(k, String(v).slice(0, 120));
      }
    }
  }
  return isRel ? `${cleanOrigin}${dest.pathname}${dest.search}${dest.hash}` : dest.toString();
}

async function computeVisitorHashFallback(request, env, todayUtc) {
  const ip = request.headers.get('CF-Connecting-IP') || (env?.KTN_TRUST_XFF === 'true' ? request.headers.get('X-Forwarded-For') : '') || 'local';
  const ua = request.headers.get('User-Agent') || 'ua';
  const salt = env?.KTN_SESSION_SECRET || 'ktn-blog-fallback';
  const data = new TextEncoder().encode(`${ip}|${ua}|${todayUtc}|${salt}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 10)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `srv_${hex}`;
}

async function savePostRevisionSnapshot(supabaseRequest, env, postRow, actorEmail, note = '') {
  if (!postRow?.id) return;
  try {
    const existingRes = await supabaseRequest(
      env,
      `ktn_blog_revisions?post_id=eq.${encodeURIComponent(postRow.id)}&select=version_num&order=version_num.desc&limit=1`
    ).catch(() => null);
    const prevVer = Number(existingRes?.data?.[0]?.version_num || 0);
    await supabaseRequest(env, 'ktn_blog_revisions', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        post_id: postRow.id,
        version_num: prevVer + 1,
        title: postRow.title || '',
        slug: postRow.slug || '',
        render_mode: postRow.render_mode || 'editorial',
        content_html: postRow.content_html || '',
        custom_css: postRow.custom_css || '',
        seo_title: postRow.seo_title || '',
        seo_description: postRow.seo_description || '',
        saved_by: actorEmail || postRow.updated_by || '',
        note: String(note || '').slice(0, 200),
      },
    }).catch(() => null);
  } catch {
    // ignore if table not migrated yet
  }
}

async function pingIndexNowIfConfigured(supabaseRequest, env, origin, urls = []) {
  try {
    const settings = await loadBlogAnalyticsSettings(supabaseRequest, env);
    const key = String(settings?.indexnowKey || '').trim();
    if (!key || !Array.isArray(urls) || urls.length === 0) return;
    const cleanOrigin = String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '');
    const host = new URL(cleanOrigin).hostname;
    await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host,
        key,
        keyLocation: `${cleanOrigin}/${key}.txt`,
        urlList: urls.slice(0, 20),
      }),
    }).catch(() => null);
  } catch {
    // ignore non-blocking ping errors
  }
}

export async function publishScheduledBlogPosts(env, deps) {
  const { supabaseRequest } = deps || {};
  if (typeof supabaseRequest !== 'function') return { ok: true, publishedCount: 0 };
  const nowIso = new Date().toISOString();
  try {
    const dueRes = await supabaseRequest(
      env,
      `ktn_blog_posts?status=eq.scheduled&scheduled_at=lte.${encodeURIComponent(nowIso)}&select=id,slug,title&limit=20`
    ).catch(() => null);
    const duePosts = dueRes?.ok && Array.isArray(dueRes.data) ? dueRes.data : [];
    if (duePosts.length === 0) return { ok: true, publishedCount: 0 };

    let publishedCount = 0;
    const publishedUrls = [];
    for (const p of duePosts) {
      const upd = await supabaseRequest(env, `ktn_blog_posts?id=eq.${encodeURIComponent(p.id)}`, {
        method: 'PATCH',
        body: {
          status: 'published',
          published_at: nowIso,
          updated_at: nowIso,
          updated_by: 'cron-scheduler',
        },
      }).catch(() => null);
      if (upd?.ok) {
        publishedCount += 1;
        if (p.slug) publishedUrls.push(`${KTN_DEFAULT_ORIGIN}/blog/${encodeURIComponent(p.slug)}`);
      }
    }
    if (publishedCount > 0) {
      await purgeBlogEdgeCache(KTN_DEFAULT_ORIGIN, duePosts.map((p) => p.slug));
      await pingIndexNowIfConfigured(supabaseRequest, env, KTN_DEFAULT_ORIGIN, publishedUrls);
    }
    return { ok: true, publishedCount };
  } catch {
    return { ok: false, publishedCount: 0 };
  }
}

export async function fetchPublishedBlogLlmsPosts(env, deps) {
  const { supabaseRequest } = deps || {};
  if (typeof supabaseRequest !== 'function') return [];
  try {
    const res = await supabaseRequest(
      env,
      'ktn_blog_posts?status=eq.published&select=slug,title,seo_description,excerpt,tldr_summary,category,gift_file_json,updated_at,published_at&order=featured.desc,display_order.asc,published_at.desc&limit=50'
    );
    if (!res?.ok || !Array.isArray(res.data)) return [];
    return sortBlogPosts(res.data.filter((r) => r && r.slug), { preferPublishedDate: true });
  } catch {
    return [];
  }
}

export async function fetchPublishedBlogSitemapEntries(env, deps) {
  const { supabaseRequest } = deps || {};
  if (typeof supabaseRequest !== 'function') return [];
  try {
    let res = await fetchPaginatedBlogPosts(
      supabaseRequest,
      env,
      'ktn_blog_posts?status=eq.published&select=slug,title,cover_image_url,noindex,updated_at,published_at&order=featured.desc,display_order.asc,published_at.desc',
      1000,
      5
    );
    if (!res?.ok) {
      res = await fetchPaginatedBlogPosts(
        supabaseRequest,
        env,
        'ktn_blog_posts?status=eq.published&select=slug,title,cover_image_url,updated_at,published_at&order=featured.desc,display_order.asc,published_at.desc',
        1000,
        5
      );
    }
    if (!res?.ok || !Array.isArray(res.data)) return [];
    return sortBlogPosts(
      res.data.filter((r) => r && r.slug && !r.noindex),
      { preferPublishedDate: true }
    );
  } catch {
    return [];
  }
}

async function fetchPaginatedBlogPosts(supabaseRequest, env, basePath, pageSize = 500, maxPages = 10) {
  const combined = [];
  let firstRes = null;
  const sep = basePath.includes('?') ? '&' : '?';
  for (let page = 0; page < maxPages; page += 1) {
    const offset = page * pageSize;
    const res = await supabaseRequest(env, `${basePath}${sep}limit=${pageSize}&offset=${offset}`).catch(() => null);
    if (page === 0) firstRes = res;
    if (!res?.ok || !Array.isArray(res.data)) {
      if (page === 0) return res || { ok: false, data: [] };
      break;
    }
    combined.push(...res.data);
    if (res.data.length < pageSize) break;
  }
  return { ...(firstRes || {}), ok: true, data: combined };
}

export async function handleBlogRequest(request, env, ctx, deps) {
  const {
    supabaseRequest,
    jsonResponse,
    extractSessionFromRequest,
    normalizeEmail,
    isSeniorAdminSession,
    getIzTeachAdminToken,
    IZTEACH_ENDPOINTS,
    DEFAULT_VENDOR_ID,
    KTN_PUBLIC_CHAT_SCRIPT_TAG,
    computeTeacherCredentialHmac,
    revokeAllUserSessionsBefore,
    recordAdminAuditLog,
    getWriterCredentialMeta,
    saveWriterCredentialMeta,
    getWriterPasswordStatusMap,
  } = deps;

  const url = new URL(request.url);
  const path = url.pathname;
  const isEnBlog = path === '/en/blog' || path === '/en/blog/' || path.startsWith('/en/blog/');
  const effectivePath = isEnBlog ? (path.slice(3) || '/blog') : path;
  const blogLang = isEnBlog ? 'en' : 'vi';
  const origin = url.origin || KTN_DEFAULT_ORIGIN;
  const injectChatScript = env?.KTN_CONSULTATIONS_ENABLED === 'true' ? KTN_PUBLIC_CHAT_SCRIPT_TAG || '' : '';

  // --------------------------------------------------------------------------
  // 1. PUBLIC SSR ROUTES (/go/:code, /blog/rss.xml, /blog/preview/:token, /blog, /blog/:slug, /blog-detail/:legacyId)
  // --------------------------------------------------------------------------
  if (path.startsWith('/go/') && (request.method === 'GET' || request.method === 'HEAD')) {
    const codeRaw = decodeURIComponent(path.slice('/go/'.length)).split('/')[0].trim();
    const code = sanitizeTrackingCodeSlug(codeRaw);
    if (!code) {
      return htmlResponse(request.method === 'HEAD' ? null : renderBlogNotFoundHtml({ recentPosts: [], origin, injectChatScript }), 404, {
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'no-store',
      });
    }

    const linkRes = await supabaseRequest(
      env,
      `ktn_tracking_links?code=eq.${encodeURIComponent(code)}&limit=1`
    ).catch(() => ({ ok: false, data: [] }));
    const linkRow = linkRes?.ok && Array.isArray(linkRes.data) ? linkRes.data[0] : null;
    const isExpired = Boolean(linkRow?.expires_at && Date.parse(linkRow.expires_at) < Date.now());
    if (!linkRow || linkRow.active === false || isExpired) {
      return htmlResponse(request.method === 'HEAD' ? null : renderBlogNotFoundHtml({ recentPosts: [], origin, injectChatScript }), 404, {
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'no-store',
      });
    }

    const ua = request.headers.get('User-Agent') || '';
    if (isPreviewCrawlerUserAgent(ua) && (linkRow.og_title || linkRow.og_image || /^https?:\/\//i.test(linkRow.destination_url || ''))) {
      const ogTitle = escapeHtml(linkRow.og_title || linkRow.label || 'Học Viện Khổng Tử Nhí');
      const ogDesc = escapeHtml(linkRow.og_description || 'Cẩm nang học tiếng Trung trẻ em & Gia sư lớp 1–12 — Học Viện Khổng Tử Nhí');
      const ogImg = escapeHtml(linkRow.og_image || 'https://d21acfi38wn3iy.cloudfront.net/resource/documents/3529cd2b-7af6-4fda-887c-392a79393d6a/sofl-remake/real_class_student_desk.jpg');
      const targetPreview = escapeHtml(buildMergedRedirectUrl(linkRow, url.searchParams, origin));
      return htmlResponse(
        request.method === 'HEAD'
          ? null
          : `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>${ogTitle}</title><meta property="og:title" content="${ogTitle}"><meta property="og:description" content="${ogDesc}"><meta property="og:image" content="${ogImg}"><meta property="og:url" content="${targetPreview}"></head><body><p><a href="${targetPreview}">${ogTitle}</a></p></body></html>`,
        200,
        {
          'X-Robots-Tag': 'noindex, nofollow',
          'Cache-Control': 'no-store',
        }
      );
    }

    const targetLocation = buildMergedRedirectUrl(linkRow, url.searchParams, origin);
    if (request.method === 'GET' && !isAnalyticsBotUserAgent(ua)) {
      const trackJob = (async () => {
        const rpcRes = await supabaseRequest(env, 'rpc/increment_ktn_tracking_link_click', {
          method: 'POST',
          body: { p_code: code },
        }).catch(() => null);
        if (!rpcRes?.ok) {
          await supabaseRequest(env, `ktn_tracking_links?code=eq.${encodeURIComponent(code)}`, {
            method: 'PATCH',
            body: {
              click_count: Number(linkRow.click_count || 0) + 1,
              updated_at: new Date().toISOString(),
            },
          }).catch(() => null);
        }
        if (linkRow.post_id) {
          const visitorFallback = await computeVisitorHashFallback(request, env, toVnDateKey());
          const { channel, referrerHost } = classifyTrafficSource(
            request.headers.get('Referer') || '',
            linkRow.utm_source || '',
            origin,
            { userAgent: ua }
          );
          await supabaseRequest(env, 'ktn_blog_events', {
            method: 'POST',
            headers: { Prefer: 'return=minimal' },
            body: {
              post_id: linkRow.post_id,
              slug: code,
              event_type: 'shortlink_click',
              visitor_hash: visitorFallback,
              source_channel: channel,
              referrer_host: referrerHost || null,
              utm_source: linkRow.utm_source || null,
              utm_medium: linkRow.utm_medium || null,
              utm_campaign: linkRow.utm_campaign || null,
              utm_content: linkRow.utm_content || null,
              ref_code: linkRow.ref_code || code,
              target_url: targetLocation.slice(0, 300),
              link_label: linkRow.label || code,
              device_type: /mobile|android|iphone|ipad/i.test(ua) ? 'mobile' : 'desktop',
              created_at: new Date().toISOString(),
            },
          }).catch(() => null);
        }
      })();
      if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(trackJob);
      } else {
        await trackJob;
      }
    }

    return new Response(null, {
      status: 302,
      headers: {
        Location: targetLocation,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'X-Robots-Tag': 'noindex, nofollow',
        'X-KTN-Edge-Mode': 'ktn-go-redirect',
      },
    });
  }

  if (path === '/blog/rss.xml' && (request.method === 'GET' || request.method === 'HEAD')) {
    let posts = [];
    const res = await supabaseRequest(
      env,
      'ktn_blog_posts?status=eq.published&select=slug,title,seo_description,excerpt,tldr_summary,author_display_name,published_at,updated_at,noindex,featured,display_order&order=featured.desc,display_order.asc,published_at.desc&limit=30'
    ).catch(() => null);
    if (res?.ok && Array.isArray(res.data)) {
      posts = sortBlogPosts(res.data, { preferPublishedDate: true });
    } else {
      const fb = await supabaseRequest(
        env,
        'ktn_blog_posts?status=eq.published&select=slug,title,seo_description,excerpt,tldr_summary,author_display_name,published_at,updated_at,featured,display_order&order=featured.desc,display_order.asc,published_at.desc&limit=30'
      ).catch(() => ({ ok: false, data: [] }));
      if (fb?.ok && Array.isArray(fb.data)) posts = sortBlogPosts(fb.data, { preferPublishedDate: true });
    }
    const xml = renderBlogRssXml({ posts, origin });
    return new Response(request.method === 'HEAD' ? null : xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    });
  }

  if (path.startsWith('/blog/preview/') && (request.method === 'GET' || request.method === 'HEAD')) {
    const token = decodeURIComponent(path.slice('/blog/preview/'.length)).split('/')[0].trim();
    const postRes = token
      ? await supabaseRequest(env, `ktn_blog_posts?preview_token=eq.${encodeURIComponent(token)}&limit=1`).catch(() => ({
          ok: false,
          data: [],
        }))
      : { ok: false, data: [] };
    const found = postRes?.ok && Array.isArray(postRes.data) ? postRes.data[0] : null;
    const nonce = createNonceToken();
    const secHeaders = buildBlogSecurityHeaders(nonce);
    if (!found) {
      return htmlResponse(
        request.method === 'HEAD' ? null : renderBlogNotFoundHtml({ recentPosts: [], origin, injectChatScript, nonce }),
        404,
        { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store', ...secHeaders }
      );
    }
    const analyticsConfig = await loadBlogAnalyticsSettings(supabaseRequest, env);
    const html = renderBlogDetailHtml({
      post: found,
      relatedPosts: [],
      origin,
      injectChatScript,
      analyticsConfig,
      nonce,
      isPreview: true,
    });
    return htmlResponse(request.method === 'HEAD' ? null : html, 200, {
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-KTN-Edge-Mode': 'ktn-blog-preview',
      ...secHeaders,
    });
  }

  if ((effectivePath === '/blog' || effectivePath === '/blog/') && (request.method === 'GET' || request.method === 'HEAD')) {
    const rawTab = String(url.searchParams.get('tab') || '').trim().toLowerCase();
    let category = String(url.searchParams.get('chuyen-muc') || '').trim().toLowerCase();
    if (!category && rawTab === 'gia-su') category = 'gia-su-k12';
    if (!category && rawTab === 'tieng-trung') category = '';
    if (category && !BLOG_CATEGORY_MAP[category]) category = '';

    const query = String(url.searchParams.get('q') || '').trim().slice(0, 80);
    const pageNum = Math.max(1, Number.parseInt(url.searchParams.get('trang') || '1', 10) || 1);
    const pageSize = 12;

    const hasStaffSessionHint =
      Boolean(request.headers.get('Authorization')) ||
      /(?:^|;\s*)ktn_webapp_token=/.test(request.headers.get('Cookie') || '');
    const allowBlogNoCache = url.searchParams.has('nocache') && hasStaffSessionHint;
    const canUseEdgeCache =
      request.method === 'GET' &&
      !query &&
      !allowBlogNoCache &&
      typeof caches !== 'undefined' &&
      Boolean(caches.default);
    const cacheKey = canUseEdgeCache ? getNormalizedEdgeCacheKey(request.url) : null;
    if (cacheKey) {
      const cachedRes = await caches.default.match(cacheKey).catch(() => null);
      if (cachedRes) {
        const hitHeaders = new Headers(cachedRes.headers);
        hitHeaders.set('X-KTN-Edge-Cache', 'HIT');
        return new Response(request.method === 'HEAD' ? null : cachedRes.body, {
          status: cachedRes.status,
          headers: hitHeaders,
        });
      }
    }

    let posts = [];
    const [res, analyticsConfig] = await Promise.all([
      fetchPaginatedBlogPosts(
        supabaseRequest,
        env,
        'ktn_blog_posts?status=eq.published&select=id,slug,title,seo_title,seo_description,excerpt,tldr_summary,gift_file_json,cover_image_url,cover_image_alt,category,tags,author_display_name,author_title,featured,display_order,reading_time_minutes,published_at,updated_at&order=featured.desc,display_order.asc,published_at.desc',
        500,
        10
      ).catch(() => ({ ok: false, data: [] })),
      loadBlogAnalyticsSettings(supabaseRequest, env),
    ]);

    if (res?.ok && Array.isArray(res.data)) {
      posts = sortBlogPosts(res.data, { preferPublishedDate: true });
    }

    const giftPosts = posts
      .filter((p) => p.category === 'tai-lieu-mien-phi' || Boolean(p?.gift_file_json?.url))
      .slice(0, 3);

    if (category) {
      posts = posts.filter((p) => p.category === category);
    } else if (rawTab === 'tieng-trung' || isEnBlog) {
      posts = posts.filter((p) => p.category !== 'gia-su-k12');
    }

    if (query) {
      const qLower = query.toLowerCase();
      posts = posts.filter((p) => {
        const hay = `${p.title || ''} ${p.excerpt || ''} ${p.seo_description || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
        return hay.includes(qLower);
      });
    }

    const total = posts.length;
    const startIdx = (pageNum - 1) * pageSize;
    const pagedPosts = posts.slice(startIdx, startIdx + pageSize);
    const nonce = createNonceToken();
    const secHeaders = buildBlogSecurityHeaders(nonce);

    const html = renderBlogListHtml({
      posts: pagedPosts,
      giftPosts,
      total,
      page: pageNum,
      pageSize,
      category,
      query,
      origin,
      injectChatScript,
      analyticsConfig,
      nonce,
      lang: blogLang,
    });
    const resp = htmlResponse(request.method === 'HEAD' ? null : html, 200, {
      'Cache-Control': query ? 'no-store' : 'public, max-age=60, s-maxage=180, stale-while-revalidate=600',
      'X-KTN-Edge-Mode': 'ktn-blog-ssr',
      'X-KTN-Edge-Cache': query ? 'BYPASS' : 'MISS',
      ...(query ? { 'X-Robots-Tag': 'noindex, follow' } : {}),
      ...secHeaders,
    });
    if (cacheKey) {
      const putPromise = caches.default.put(cacheKey, resp.clone()).catch(() => null);
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putPromise);
      else await putPromise;
    }
    return resp;
  }

  if (effectivePath.startsWith('/blog/') && (request.method === 'GET' || request.method === 'HEAD')) {
    const rawSlug = decodeURIComponent(effectivePath.slice('/blog/'.length)).replace(/^\/+|\/+$/g, '');
    const nonce = createNonceToken();
    const secHeaders = buildBlogSecurityHeaders(nonce);

    if (!rawSlug || rawSlug.includes('/')) {
      const recentRes = await supabaseRequest(
        env,
        'ktn_blog_posts?status=eq.published&select=slug,title&order=featured.desc,display_order.asc,published_at.desc&limit=5'
      ).catch(() => ({ ok: false, data: [] }));
      const html = renderBlogNotFoundHtml({
        recentPosts: Array.isArray(recentRes?.data) ? recentRes.data : [],
        origin,
        injectChatScript,
        nonce,
        lang: blogLang,
      });
      return htmlResponse(request.method === 'HEAD' ? null : html, 404, {
        'X-Robots-Tag': 'noindex, follow',
        ...secHeaders,
      });
    }

    const hasStaffSessionHint =
      Boolean(request.headers.get('Authorization')) ||
      /(?:^|;\s*)ktn_webapp_token=/.test(request.headers.get('Cookie') || '');
    const allowPostNoCache = url.searchParams.has('nocache') && hasStaffSessionHint;
    const canUseEdgeCache =
      request.method === 'GET' &&
      !allowPostNoCache &&
      typeof caches !== 'undefined' &&
      Boolean(caches.default);
    const cacheKey = canUseEdgeCache ? getNormalizedEdgeCacheKey(request.url) : null;
    if (cacheKey) {
      const cachedRes = await caches.default.match(cacheKey).catch(() => null);
      if (cachedRes) {
        const hitHeaders = new Headers(cachedRes.headers);
        hitHeaders.set('X-KTN-Edge-Cache', 'HIT');
        return new Response(request.method === 'HEAD' ? null : cachedRes.body, {
          status: cachedRes.status,
          headers: hitHeaders,
        });
      }
    }

    const postRes = await supabaseRequest(
      env,
      `ktn_blog_posts?slug=eq.${encodeURIComponent(rawSlug)}&limit=1`
    ).catch(() => ({ ok: false, data: [] }));
    const found = postRes?.ok && Array.isArray(postRes.data) ? postRes.data[0] : null;

    if (found && found.status === 'published') {
      const [relRes, analyticsConfig] = await Promise.all([
        supabaseRequest(
          env,
          `ktn_blog_posts?status=eq.published&id=neq.${encodeURIComponent(found.id)}&select=id,slug,title,cover_image_url,cover_image_alt,category,reading_time_minutes,published_at&order=featured.desc,display_order.asc,published_at.desc&limit=12`
        ).catch(() => ({ ok: false, data: [] })),
        loadBlogAnalyticsSettings(supabaseRequest, env),
      ]);
      const allRel = sortBlogPosts(Array.isArray(relRes?.data) ? relRes.data : [], {
        preferPublishedDate: true,
      });
      const sameCat = allRel.filter((r) => r.category === found.category);
      const otherCat = allRel.filter((r) => r.category !== found.category);
      const relatedPosts = [...sameCat, ...otherCat].slice(0, 3);

      const html = renderBlogDetailHtml({
        post: found,
        relatedPosts,
        origin,
        injectChatScript,
        analyticsConfig,
        nonce,
        lang: blogLang,
      });
      const resp = htmlResponse(request.method === 'HEAD' ? null : html, 200, {
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
        'X-KTN-Edge-Mode': 'ktn-blog-ssr',
        'X-KTN-Edge-Cache': 'MISS',
        ...(found.noindex || isEnBlog ? { 'X-Robots-Tag': 'noindex, follow' } : {}),
        ...secHeaders,
      });
      if (cacheKey) {
        const putPromise = caches.default.put(cacheKey, resp.clone()).catch(() => null);
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putPromise);
        else await putPromise;
      }
      return resp;
    }

    // Kiểm tra bảng redirect 301 khi bài đã xuất bản bị đổi đường dẫn
    const redRes = await supabaseRequest(
      env,
      `ktn_blog_slug_redirects?old_slug=eq.${encodeURIComponent(rawSlug)}&select=post_id&limit=1`
    ).catch(() => ({ ok: false, data: [] }));
    const redRow = redRes?.ok && Array.isArray(redRes.data) ? redRes.data[0] : null;
    if (redRow?.post_id) {
      const targetRes = await supabaseRequest(
        env,
        `ktn_blog_posts?id=eq.${encodeURIComponent(redRow.post_id)}&status=eq.published&select=slug&limit=1`
      ).catch(() => ({ ok: false, data: [] }));
      const targetPost = targetRes?.ok && Array.isArray(targetRes.data) ? targetRes.data[0] : null;
      if (targetPost?.slug && targetPost.slug !== rawSlug) {
        const redirectBase = isEnBlog ? '/en/blog' : '/blog';
        return new Response(null, {
          status: 301,
          headers: {
            Location: `${origin}${redirectBase}/${encodeURIComponent(targetPost.slug)}${url.search || ''}`,
            'Cache-Control': 'public, max-age=3600',
          },
        });
      }
    }

    const recentRes = await supabaseRequest(
      env,
      'ktn_blog_posts?status=eq.published&select=slug,title&order=featured.desc,display_order.asc,published_at.desc&limit=5'
    ).catch(() => ({ ok: false, data: [] }));
    const html = renderBlogNotFoundHtml({
      recentPosts: Array.isArray(recentRes?.data) ? recentRes.data : [],
      origin,
      injectChatScript,
      nonce,
      lang: blogLang,
    });
    return htmlResponse(request.method === 'HEAD' ? null : html, 404, {
      'X-Robots-Tag': 'noindex, follow',
      ...secHeaders,
    });
  }

  if (path.startsWith('/blog-detail/') && (request.method === 'GET' || request.method === 'HEAD')) {
    const legacyId = decodeURIComponent(path.slice('/blog-detail/'.length)).split('/')[0].trim();
    if (!legacyId) return null;
    const legacyRes = await supabaseRequest(
      env,
      `ktn_blog_posts?legacy_izteach_id=eq.${encodeURIComponent(legacyId)}&select=id,slug,status&limit=1`
    ).catch(() => ({ ok: false, data: [] }));
    const legacyPost = legacyRes?.ok && Array.isArray(legacyRes.data) ? legacyRes.data[0] : null;
    if (!legacyPost) {
      // Chưa đồng bộ bài cũ này -> giữ nguyên hành vi cũ đi qua origin izTeach
      return null;
    }
    if (legacyPost.status === 'published' && legacyPost.slug) {
      return new Response(null, {
        status: 301,
        headers: {
          Location: `${origin}/blog/${encodeURIComponent(legacyPost.slug)}`,
          'Cache-Control': 'public, max-age=300',
        },
      });
    }
    // Bài cũ đã bị quản lý ẩn / gỡ khỏi hệ thống -> trả 404 sạch, không rò qua origin cũ
    const nonce = createNonceToken();
    const recentRes = await supabaseRequest(
      env,
      'ktn_blog_posts?status=eq.published&select=slug,title&order=featured.desc,display_order.asc,published_at.desc&limit=5'
    ).catch(() => ({ ok: false, data: [] }));
    const html = renderBlogNotFoundHtml({
      recentPosts: Array.isArray(recentRes?.data) ? recentRes.data : [],
      origin,
      injectChatScript,
      nonce,
      lang: blogLang,
    });
    return htmlResponse(request.method === 'HEAD' ? null : html, 404, {
      'X-Robots-Tag': 'noindex, follow',
      ...buildBlogSecurityHeaders(nonce),
    });
  }

  if (path === '/api/ktn/blog/public' && request.method === 'GET') {
    const category = String(url.searchParams.get('category') || '').trim().toLowerCase();
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 30)));
    const catFilter = category && BLOG_CATEGORY_MAP[category] ? `&category=eq.${encodeURIComponent(category)}` : '';
    const res = await supabaseRequest(
      env,
      `ktn_blog_posts?status=eq.published${catFilter}&select=id,slug,title,excerpt,cover_image_url,cover_image_alt,category,author_display_name,featured,display_order,reading_time_minutes,published_at,updated_at&order=featured.desc,display_order.asc,published_at.desc&limit=${limit}`
    ).catch(() => ({ ok: false, data: [] }));
    const posts =
      res?.ok && Array.isArray(res.data)
        ? sortBlogPosts(res.data, { preferPublishedDate: true }).map(cleanPostForResponse)
        : [];
    return jsonResponse({ ok: true, posts }, 200, {
      'Cache-Control': 'public, max-age=60',
    });
  }

  // 1b. Public reader tracking beacon (lượt đọc, đọc hết bài, nhận file 0đ, tư vấn, bấm link ngoài)
  if (path === '/api/ktn/blog/public/track' && request.method === 'POST') {
    const ua = request.headers.get('User-Agent') || '';
    if (isAnalyticsBotUserAgent(ua)) {
      return jsonResponse({ ok: true, counted: false, ignored: 'bot' });
    }

    // Rate-limit nhẹ theo IP (60 req/60s) chống spam tracking công khai
    const clientIp = request.headers.get('CF-Connecting-IP') || (env?.KTN_TRUST_XFF === 'true' ? request.headers.get('X-Forwarded-For') : '') || 'local';
    if (!globalThis.__ktnBlogTrackRateMap) globalThis.__ktnBlogTrackRateMap = new Map();
    const rlNow = Date.now();
    const rlEntry = globalThis.__ktnBlogTrackRateMap.get(clientIp);
    if (rlEntry && rlNow - rlEntry.windowStart < 60000) {
      if (rlEntry.count >= 60) {
        return jsonResponse({ ok: true, counted: false, ignored: 'rate_limited' });
      }
      rlEntry.count += 1;
    } else {
      if (globalThis.__ktnBlogTrackRateMap.has(clientIp)) {
        globalThis.__ktnBlogTrackRateMap.delete(clientIp);
      }
      globalThis.__ktnBlogTrackRateMap.set(clientIp, { windowStart: rlNow, count: 1 });
      while (globalThis.__ktnBlogTrackRateMap.size > 1000) {
        const oldestTrackIp = globalThis.__ktnBlogTrackRateMap.keys().next().value;
        if (oldestTrackIp === undefined) break;
        globalThis.__ktnBlogTrackRateMap.delete(oldestTrackIp);
      }
    }

    const rawText = await request.text().catch(() => '');
    let body = {};
    try {
      body = rawText ? JSON.parse(rawText) : {};
    } catch {
      body = {};
    }

    const eventType = String(body.eventType || 'view').trim().toLowerCase();
    const allowedEvents = new Set([
      'view',
      'read_complete',
      'gift_click',
      'consult_click',
      'share_click',
      'outbound_click',
      'cta_click',
      'shortlink_click',
    ]);
    if (!allowedEvents.has(eventType)) {
      return jsonResponse({ ok: false, message: 'Loại sự kiện không hợp lệ.' }, 400);
    }

    const slug = String(body.slug || '').trim().slice(0, 180);
    const postIdInput = String(body.postId || '').trim().slice(0, 80);
    if (!slug && !postIdInput) {
      return jsonResponse({ ok: false, message: 'Thiếu thông tin bài viết.' }, 400);
    }

    const lookupFilter = postIdInput
      ? `id=eq.${encodeURIComponent(postIdInput)}`
      : `slug=eq.${encodeURIComponent(slug)}`;
    const postRes = await supabaseRequest(
      env,
      `ktn_blog_posts?${lookupFilter}&status=eq.published&limit=1`
    ).catch(() => ({ ok: false, data: [] }));
    const postRow = postRes?.ok && Array.isArray(postRes.data) ? postRes.data[0] : null;
    if (!postRow) {
      return jsonResponse({ ok: true, counted: false, ignored: 'post_not_found' });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const todayVn = toVnDateKey(nowMs);
    let visitorHash = String(body.visitorId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (!visitorHash || visitorHash === 'anon') {
      visitorHash = await computeVisitorHashFallback(request, env, todayVn);
    }

    const { channel, referrerHost } = classifyTrafficSource(
      body.referrer || request.headers.get('Referer') || '',
      body.utmSource || '',
      origin,
      { userAgent: ua, queryHints: body.queryHints }
    );
    const deviceRaw = String(body.deviceType || '').trim().toLowerCase();
    const deviceType = deviceRaw === 'mobile' || deviceRaw === 'tablet' ? deviceRaw : 'desktop';
    const readSeconds = Math.min(3600, Math.max(0, Math.round(Number(body.readSeconds || 0) || 0)));
    const maxScrollPct = Math.min(100, Math.max(0, Math.round(Number(body.maxScrollPct || 0) || 0)));
    const utmSource = String(body.utmSource || '').trim().slice(0, 80) || null;
    const utmMedium = String(body.utmMedium || '').trim().slice(0, 80) || null;
    const utmCampaign = String(body.utmCampaign || '').trim().slice(0, 80) || null;
    const utmContent = String(body.utmContent || '').trim().slice(0, 80) || null;
    const utmTerm = String(body.utmTerm || '').trim().slice(0, 80) || null;
    const refCode = String(body.refCode || '').trim().slice(0, 64) || null;
    const targetUrl = String(body.targetUrl || '').trim().slice(0, 300) || null;
    const linkLabel = String(body.linkLabel || '').trim().slice(0, 80) || null;

    // Chống đếm ảo khi tải lại trang / bấm đúp
    const recentRes = await supabaseRequest(
      env,
      `ktn_blog_events?post_id=eq.${encodeURIComponent(postRow.id)}&visitor_hash=eq.${encodeURIComponent(visitorHash)}&order=created_at.desc&limit=25`
    ).catch(() => ({ ok: false, data: [] }));
    const recentEvents = recentRes?.ok && Array.isArray(recentRes.data) ? recentRes.data : [];

    let isDuplicate = false;
    let isNewDailyReader = false;

    if (eventType === 'view') {
      const hasRecentView = recentEvents.some(
        (ev) => ev.event_type === 'view' && nowMs - Date.parse(ev.created_at || 0) < 30 * 60 * 1000
      );
      if (hasRecentView) {
        isDuplicate = true;
      } else {
        const seenToday = recentEvents.some(
          (ev) => ev.event_type === 'view' && toVnDateKey(ev.created_at) === todayVn
        );
        isNewDailyReader = !seenToday;
      }
    } else if (eventType === 'read_complete') {
      isDuplicate = recentEvents.some(
        (ev) => ev.event_type === 'read_complete' && toVnDateKey(ev.created_at) === todayVn
      );
    } else {
      isDuplicate = recentEvents.some(
        (ev) => ev.event_type === eventType && nowMs - Date.parse(ev.created_at || 0) < 10 * 1000
      );
    }

    if (isDuplicate) {
      return jsonResponse({ ok: true, counted: false, deduped: true, sourceChannel: channel });
    }

    const baseEventBody = {
      post_id: postRow.id,
      slug: postRow.slug,
      event_type: eventType,
      visitor_hash: visitorHash,
      source_channel: channel,
      referrer_host: referrerHost || null,
      utm_source: utmSource,
      utm_campaign: utmCampaign,
      device_type: deviceType,
      read_seconds: readSeconds,
      max_scroll_pct: maxScrollPct,
      created_at: nowIso,
    };

    let insertRes = await supabaseRequest(env, 'ktn_blog_events', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: {
        ...baseEventBody,
        utm_medium: utmMedium,
        utm_content: utmContent,
        utm_term: utmTerm,
        ref_code: refCode,
        target_url: targetUrl,
        link_label: linkLabel,
      },
    }).catch(() => null);

    // Fallback nếu Supabase live chưa chạy migration mở rộng cột ktn_blog_events
    if (!insertRes?.ok) {
      const legacySafeType =
        eventType === 'outbound_click' || eventType === 'cta_click' || eventType === 'shortlink_click'
          ? 'share_click'
          : eventType;
      insertRes = await supabaseRequest(env, 'ktn_blog_events', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: { ...baseEventBody, event_type: legacySafeType },
      }).catch(() => null);
    }

    if (!insertRes?.ok) {
      return jsonResponse({ ok: true, counted: false, ignored: 'storage_unavailable' });
    }

    const counterFields = [];
    if (eventType === 'view') {
      counterFields.push('view_count');
      if (isNewDailyReader) counterFields.push('unique_reader_count');
    } else if (eventType === 'gift_click') {
      counterFields.push('gift_click_count');
    } else if (eventType === 'consult_click' || eventType === 'cta_click') {
      counterFields.push('consult_click_count');
    } else if (eventType === 'read_complete') {
      counterFields.push('read_complete_count');
    }

    if (counterFields.length > 0) {
      let rpcWorked = true;
      for (const f of counterFields) {
        const rpcRes = await supabaseRequest(env, 'rpc/increment_ktn_blog_post_counter', {
          method: 'POST',
          body: { p_post_id: postRow.id, p_field: f },
        }).catch(() => null);
        if (!rpcRes?.ok) {
          rpcWorked = false;
          break;
        }
      }
      if (!rpcWorked) {
        const counterPatch = {};
        if (counterFields.includes('view_count')) counterPatch.view_count = Number(postRow.view_count || 0) + 1;
        if (counterFields.includes('unique_reader_count')) counterPatch.unique_reader_count = Number(postRow.unique_reader_count || 0) + 1;
        if (counterFields.includes('gift_click_count')) counterPatch.gift_click_count = Number(postRow.gift_click_count || 0) + 1;
        if (counterFields.includes('consult_click_count')) counterPatch.consult_click_count = Number(postRow.consult_click_count || 0) + 1;
        if (counterFields.includes('read_complete_count')) counterPatch.read_complete_count = Number(postRow.read_complete_count || 0) + 1;
        await supabaseRequest(env, `ktn_blog_posts?id=eq.${encodeURIComponent(postRow.id)}`, {
          method: 'PATCH',
          body: counterPatch,
        }).catch(() => null);
      }
    }

    return jsonResponse({
      ok: true,
      counted: true,
      eventType,
      sourceChannel: channel,
    });
  }

  // --------------------------------------------------------------------------
  // 2. WRITER ACCOUNTS PROVISIONING (/api/ktn/admin/writers — SENIOR ADMIN ONLY)
  // --------------------------------------------------------------------------
  if (path === '/api/ktn/admin/writers' && request.method === 'GET') {
    const session = await extractSessionFromRequest(request, env);
    if (!session || !isSeniorAdminSession(session)) {
      return jsonResponse(
        {
          ok: false,
          error: 'SENIOR_ADMIN_ONLY',
          message: 'Chỉ Quản lý cấp cao mới được xem danh sách tài khoản Người viết bài.',
        },
        session ? 403 : 401
      );
    }
    const [wRes, pwdMap] = await Promise.all([
      supabaseRequest(env, 'ktn_blog_writers?order=created_at.desc&limit=200'),
      getWriterPasswordStatusMap(env).catch(() => ({})),
    ]);
    const rows = wRes?.ok && Array.isArray(wRes.data) ? wRes.data : [];
    const writers = rows.map((w) => ({
      email: w.email,
      name: w.name,
      displayAuthorName: w.display_author_name || w.name,
      display_author_name: w.display_author_name || w.name,
      authorTitle: w.author_title || 'Ban biên tập Học Viện Khổng Tử Nhí',
      author_title: w.author_title || 'Ban biên tập Học Viện Khổng Tử Nhí',
      active: w.active !== false,
      has_custom_password: Boolean(pwdMap[normalizeEmail(w.email)]),
      created_at: w.created_at,
      updated_at: w.updated_at,
      updated_by: w.updated_by || null,
    }));
    return jsonResponse({ ok: true, writers });
  }

  if (path === '/api/ktn/admin/writers' && request.method === 'PUT') {
    const session = await extractSessionFromRequest(request, env);
    if (!session || !isSeniorAdminSession(session)) {
      return jsonResponse(
        {
          ok: false,
          error: 'SENIOR_ADMIN_ONLY',
          message: 'Chỉ Quản lý cấp cao mới được tạo hoặc khóa tài khoản Người viết bài.',
        },
        session ? 403 : 401
      );
    }
    const body = await request.json().catch(() => ({}));
    const cleanEmail = normalizeEmail(body.email || '');
    const cleanName = String(body.name || '').trim();
    const displayAuthorName = String(body.displayAuthorName || body.display_author_name || cleanName).trim();
    const authorTitle = String(
      body.authorTitle || body.author_title || 'Ban biên tập Học Viện Khổng Tử Nhí'
    ).trim();
    const rawPassword = typeof body.password === 'string' ? body.password.trim() : '';
    const active = body.active !== false;

    if (!cleanEmail || !cleanEmail.includes('@')) {
      return jsonResponse({ ok: false, message: 'Vui lòng nhập email hợp lệ.' }, 400);
    }
    if (!cleanName) {
      return jsonResponse({ ok: false, message: 'Vui lòng nhập họ tên người viết bài.' }, 400);
    }
    if (RESERVED_SENIOR_ADMIN_EMAILS.has(cleanEmail)) {
      return jsonResponse(
        {
          ok: false,
          error: 'RESERVED_SENIOR_ADMIN_EMAIL',
          message: 'Email này thuộc tài khoản Quản lý cấp cao, không thể chuyển sang Người viết bài.',
        },
        400
      );
    }

    const existingRes = await supabaseRequest(
      env,
      `ktn_blog_writers?email=eq.${encodeURIComponent(cleanEmail)}&limit=1`
    ).catch(() => ({ ok: false, data: [] }));
    const existing =
      existingRes?.ok && Array.isArray(existingRes.data) && existingRes.data[0]
        ? existingRes.data[0]
        : null;

    if (!existing && rawPassword.length < 8) {
      return jsonResponse(
        {
          ok: false,
          error: 'PASSWORD_TOO_SHORT',
          message: 'Tài khoản Người viết bài mới cần mật khẩu tối thiểu 8 ký tự.',
        },
        400
      );
    }
    if (rawPassword && (rawPassword.length < 8 || rawPassword.length > 128)) {
      return jsonResponse(
        {
          ok: false,
          error: 'PASSWORD_TOO_SHORT',
          message: 'Mật khẩu phải từ 8 đến 128 ký tự.',
        },
        400
      );
    }

    const nowIso = new Date().toISOString();
    const upsertRes = await supabaseRequest(env, 'ktn_blog_writers', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: {
        email: cleanEmail,
        name: cleanName,
        display_author_name: displayAuthorName || cleanName,
        author_title: authorTitle || 'Ban biên tập Học Viện Khổng Tử Nhí',
        active,
        updated_at: nowIso,
        updated_by: session.email,
      },
    });

    if (!upsertRes?.ok) {
      return jsonResponse({ ok: false, message: 'Không thể lưu tài khoản Người viết bài.' }, 502);
    }

    if (rawPassword) {
      const pwdHmac = await computeTeacherCredentialHmac(
        cleanEmail,
        rawPassword,
        env.KTN_SESSION_SECRET
      );
      const saveCred = await saveWriterCredentialMeta(
        env,
        cleanEmail,
        { passwordHmac: pwdHmac, pwdHmac, customPassword: true },
        session
      );
      if (!saveCred?.ok) {
        return jsonResponse(
          { ok: false, message: 'Đã lưu hồ sơ nhưng không lưu được mật khẩu mới.' },
          502
        );
      }
      await revokeAllUserSessionsBefore(env, cleanEmail, {
        cutoffMs: Date.now(),
        reason: 'WRITER_PASSWORD_UPDATED',
        actorEmail: session.email,
      }).catch(() => null);
    }

    if (!active) {
      await revokeAllUserSessionsBefore(env, cleanEmail, {
        cutoffMs: Date.now(),
        reason: 'WRITER_LOCKED_REVOKED',
        actorEmail: session.email,
      }).catch(() => null);
    }

    await recordAdminAuditLog(env, {
      actorEmail: session.email,
      actorName: session.name || session.email,
      actorRole: 'admin',
      actorTier: 'senior',
      action: existing
        ? active
          ? 'writer_updated'
          : 'writer_locked'
        : 'writer_created',
      targetType: 'blog_writer',
      targetId: cleanEmail,
      reason: active
        ? `${existing ? 'Cập nhật' : 'Tạo mới'} tài khoản Người viết bài ${cleanName}`
        : `Khóa tài khoản Người viết bài ${cleanName}`,
      metadata: { email: cleanEmail, name: cleanName, displayAuthorName, active },
    }).catch(() => null);

    const [wRes, pwdMap] = await Promise.all([
      supabaseRequest(env, 'ktn_blog_writers?order=created_at.desc&limit=200'),
      getWriterPasswordStatusMap(env).catch(() => ({})),
    ]);
    const rows = wRes?.ok && Array.isArray(wRes.data) ? wRes.data : [];
    const writers = rows.map((w) => ({
      email: w.email,
      name: w.name,
      displayAuthorName: w.display_author_name || w.name,
      display_author_name: w.display_author_name || w.name,
      authorTitle: w.author_title || 'Ban biên tập Học Viện Khổng Tử Nhí',
      author_title: w.author_title || 'Ban biên tập Học Viện Khổng Tử Nhí',
      active: w.active !== false,
      has_custom_password: Boolean(pwdMap[normalizeEmail(w.email)]),
      created_at: w.created_at,
      updated_at: w.updated_at,
      updated_by: w.updated_by || null,
    }));

    return jsonResponse({ ok: true, writers });
  }

  // --------------------------------------------------------------------------
  // 3. AUTHENTICATED BLOG STUDIO & EDITORIAL APIs (/api/ktn/blog/*)
  // --------------------------------------------------------------------------
  if (path.startsWith('/api/ktn/blog/')) {
    const session = await extractSessionFromRequest(request, env, { returnSessionError: true });
    if (!session || session.__sessionAuthFailure) {
      return jsonResponse(
        {
          ok: false,
          error: session?.error || 'UNAUTHORIZED',
          message: session?.message || 'Vui lòng đăng nhập để sử dụng khu vực Bài viết.',
        },
        401
      );
    }

    const isAdmin = session.role === 'admin'; // Cả Quản lý (ops) và Quản lý cấp cao (senior) đều có quyền
    const isWriter = session.role === 'writer';
    const canManageBlog = isAdmin || isWriter;
    const auditRole = isAdmin ? 'admin' : 'writer';
    const auditTier = isAdmin ? session.adminTier || 'senior' : 'writer';
    if (!canManageBlog) {
      return jsonResponse(
        {
          ok: false,
          error: 'BLOG_ROLE_FORBIDDEN',
          message: 'Chỉ Người viết bài và Quản lý mới có quyền truy cập khu vực Bài viết.',
        },
        403
      );
    }

    const actorEmail = normalizeEmail(session.email || '');

    // 3a. Upload URL ảnh hoặc file tài liệu tặng lên S3
    if (path === '/api/ktn/blog/upload-url' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const uploadKind = String(body.kind || 'image').trim().toLowerCase();
      const isGiftUpload = uploadKind === 'gift_file';
      const rawRequestedType = String(body.fileType || body.contentType || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const fileType =
        !rawRequestedType || rawRequestedType === 'application/octet-stream'
          ? inferBlogUploadMimeFromFilename(body.fileName, isGiftUpload)
          : rawRequestedType;

      if (isGiftUpload) {
        if (!ALLOWED_GIFT_FILE_MIMES.has(fileType)) {
          return jsonResponse(
            {
              ok: false,
              error: 'UNSUPPORTED_GIFT_FILE_TYPE',
              message: 'Chỉ hỗ trợ tài liệu tặng định dạng PDF, Word (.doc/.docx) hoặc ZIP.',
            },
            400
          );
        }
        if (body.fileSize !== undefined && body.fileSize !== null) {
          const sizeNum = Number(body.fileSize);
          if (!Number.isFinite(sizeNum) || sizeNum <= 0 || sizeNum > MAX_GIFT_FILE_BYTES) {
            return jsonResponse(
              {
                ok: false,
                error: 'GIFT_FILE_TOO_LARGE',
                message: 'Tệp tài liệu tặng không được vượt quá 25MB.',
              },
              400
            );
          }
        }
      } else {
        if (!ALLOWED_BLOG_IMAGE_MIMES.has(fileType)) {
          return jsonResponse(
            {
              ok: false,
              error: 'UNSUPPORTED_BLOG_IMAGE_TYPE',
              message: 'Chỉ hỗ trợ ảnh JPG, PNG, WEBP, GIF, AVIF hoặc HEIC cho bài viết.',
            },
            400
          );
        }
        if (body.fileSize !== undefined && body.fileSize !== null) {
          const sizeNum = Number(body.fileSize);
          if (!Number.isFinite(sizeNum) || sizeNum <= 0 || sizeNum > MAX_BLOG_IMAGE_BYTES) {
            return jsonResponse(
              {
                ok: false,
                error: 'BLOG_IMAGE_TOO_LARGE',
                message: 'Ảnh minh họa không được vượt quá 10MB.',
              },
              400
            );
          }
        }
      }

      const vendorId = env.IZTEACH_VENDOR_ID || DEFAULT_VENDOR_ID;
      const yyyyMm = new Date().toISOString().slice(0, 7);
      const cleanName = isGiftUpload
        ? sanitizeGiftFilename(body.fileName, fileType)
        : sanitizeImageFilename(body.fileName, fileType);
      const rand = Math.random().toString(36).slice(2, 8);
      const mediaKey = isGiftUpload
        ? `blog/files/${vendorId}/${yyyyMm}/${Date.now()}-${rand}-${cleanName}`
        : `blog/${vendorId}/${yyyyMm}/${Date.now()}-${rand}-${cleanName}`;
      const s3Key = `resource/${mediaKey}`;
      const maxBytes = isGiftUpload ? MAX_GIFT_FILE_BYTES : MAX_BLOG_IMAGE_BYTES;

      const hasActiveR2BlogPut = Boolean(
        (env?.KTN_MEDIA_R2 && typeof env.KTN_MEDIA_R2.put === 'function') ||
          (env?.KTN_MEDIA_BUCKET && typeof env.KTN_MEDIA_BUCKET.put === 'function')
      );
      if (hasActiveR2BlogPut && typeof deps?.buildR2PresignResponse === 'function') {
        const r2Payload = await deps.buildR2PresignResponse(url, env, {
          r2Key: mediaKey,
          fileType,
          maxBytes,
          owner: session.email,
          scope: 'blog',
        });
        return jsonResponse(r2Payload);
      }

      const { hasSupabaseStorageConfig } = await import('./r2-media-worker.mjs');
      const preferIzTeachS3 = String(env?.KTN_PREFER_IZTEACH_S3 || '').trim().toLowerCase() === 'true';
      if (
        hasSupabaseStorageConfig(env) &&
        typeof deps?.buildSupabaseUploadPresignResponse === 'function' &&
        !preferIzTeachS3
      ) {
        const sbPayload = await deps.buildSupabaseUploadPresignResponse(url, env, {
          objectKey: mediaKey,
          fileType,
          maxBytes,
          owner: session.email,
          scope: 'blog',
        });
        return jsonResponse(sbPayload);
      }

      if (typeof deps?.fetchIzTeachSignedPutUrl === 'function') {
        const presignRes = await deps.fetchIzTeachSignedPutUrl(env, s3Key, fileType);
        if (
          (presignRes.noToken || !presignRes.ok || !presignRes.signedUrl) &&
          hasSupabaseStorageConfig(env) &&
          typeof deps?.buildSupabaseUploadPresignResponse === 'function'
        ) {
          const sbPayload = await deps.buildSupabaseUploadPresignResponse(url, env, {
            objectKey: mediaKey,
            fileType,
            maxBytes,
            owner: session.email,
            scope: 'blog',
          });
          return jsonResponse(sbPayload);
        }
        if (presignRes.noToken) {
          return jsonResponse({ ok: false, message: 'Chưa cấu hình kết nối kho ảnh S3.' }, 503);
        }
        if (!presignRes.ok || !presignRes.signedUrl) {
          return jsonResponse(
            { ok: false, message: 'Không thể khởi tạo đường dẫn tải ảnh lên kho lưu trữ.' },
            presignRes.status || 502
          );
        }
        if (typeof deps?.buildS3PresignWithRelayResponse === 'function') {
          const relayPayload = await deps.buildS3PresignWithRelayResponse(url, env, {
            signedUrl: presignRes.signedUrl,
            s3Key,
            fileType: presignRes.fileType,
            maxBytes,
            owner: session.email,
            scope: 'blog',
            s3Data: presignRes.s3Data,
          });
          return jsonResponse(relayPayload);
        }
        const fileUrl = `https://d21acfi38wn3iy.cloudfront.net/${s3Key}`;
        return jsonResponse({
          ok: true,
          signedUrl: presignRes.signedUrl,
          uploadUrl: presignRes.signedUrl,
          signedContentType: presignRes.fileType,
          s3Key,
          fileUrl,
          publicUrl: fileUrl,
          cdnUrl: fileUrl,
        });
      }

      let adminToken = await getIzTeachAdminToken(env);
      if (!adminToken) {
        if (hasSupabaseStorageConfig(env) && typeof deps?.buildSupabaseUploadPresignResponse === 'function') {
          const sbPayload = await deps.buildSupabaseUploadPresignResponse(url, env, {
            objectKey: mediaKey,
            fileType,
            maxBytes,
            owner: session.email,
            scope: 'blog',
          });
          return jsonResponse(sbPayload);
        }
        return jsonResponse({ ok: false, message: 'Chưa cấu hình kết nối kho ảnh S3.' }, 503);
      }

      const normalizedType = String(fileType || 'application/octet-stream').split(';')[0].trim().toLowerCase() || 'application/octet-stream';
      const targetUrl = `${IZTEACH_ENDPOINTS.s3SignedUrl}?key=${encodeURIComponent(s3Key)}&contentType=${encodeURIComponent(normalizedType)}`;
      let s3Res = await fetch(targetUrl, { headers: { Authorization: adminToken } });
      if (s3Res.status === 401 || s3Res.status === 403) {
        const refreshed = await getIzTeachAdminToken(env, true);
        if (refreshed) {
          adminToken = refreshed;
          s3Res = await fetch(targetUrl, { headers: { Authorization: adminToken } });
        }
      }
      const s3Data = await s3Res.json().catch(() => null);
      const rawCandidate =
        typeof s3Data === 'string'
          ? s3Data
          : s3Data?.url ||
            s3Data?.signedUrl ||
            (typeof s3Data?.data === 'string' ? s3Data.data : s3Data?.data?.url || s3Data?.data?.signedUrl) ||
            null;
      const signedUrl =
        typeof rawCandidate === 'string' && /^(?:https?:\/\/|\/)/i.test(rawCandidate.trim())
          ? rawCandidate.trim()
          : null;
      if (!s3Res.ok || !signedUrl) {
        if (hasSupabaseStorageConfig(env) && typeof deps?.buildSupabaseUploadPresignResponse === 'function') {
          const sbPayload = await deps.buildSupabaseUploadPresignResponse(url, env, {
            objectKey: mediaKey,
            fileType,
            maxBytes,
            owner: session.email,
            scope: 'blog',
          });
          return jsonResponse(sbPayload);
        }
        return jsonResponse(
          { ok: false, message: 'Không thể khởi tạo đường dẫn tải ảnh lên kho lưu trữ.' },
          s3Res.status || 502
        );
      }

      const fileUrl = `https://d21acfi38wn3iy.cloudfront.net/${s3Key}`;
      return jsonResponse({
        ok: true,
        signedUrl,
        uploadUrl: signedUrl,
        signedContentType: normalizedType,
        s3Key,
        fileUrl,
        publicUrl: fileUrl,
        cdnUrl: fileUrl,
      });
    }

    // 3b. Kiểm tra trùng đường dẫn
    if (path === '/api/ktn/blog/check-slug' && request.method === 'GET') {
      const rawSlug = url.searchParams.get('slug') || '';
      const excludeId = url.searchParams.get('excludeId') || null;
      const normalized = slugifyVietnamese(rawSlug);
      if (!normalized) {
        return jsonResponse({ ok: true, slug: '', available: false, suggestedSlug: '' });
      }
      const suggestedSlug = await ensureUniqueBlogSlug(supabaseRequest, env, normalized, excludeId);
      return jsonResponse({
        ok: true,
        slug: normalized,
        available: suggestedSlug === normalized,
        suggestedSlug,
      });
    }

    // 3c. Kéo-thả sắp xếp thứ tự bài (Quản lý & Người viết bài)
    if (path === '/api/ktn/blog/reorder' && request.method === 'POST') {
      if (!canManageBlog) {
        return jsonResponse(
          {
            ok: false,
            error: 'ADMIN_ONLY',
            message: 'Chỉ Quản lý hoặc Người viết bài mới có quyền sắp xếp thứ tự bài viết.',
          },
          403
        );
      }
      const body = await request.json().catch(() => ({}));
      const orderedIds = Array.isArray(body.orderedIds)
        ? body.orderedIds.map((id) => String(id || '').trim()).filter(Boolean)
        : [];
      if (orderedIds.length === 0) {
        return jsonResponse({ ok: false, message: 'Danh sách sắp xếp đang trống.' }, 400);
      }

      const nowIso = new Date().toISOString();
      let updatedCount = 0;
      for (let i = 0; i < orderedIds.length; i++) {
        const postId = orderedIds[i];
        const orderVal = (i + 1) * 10;
        const patchRes = await supabaseRequest(
          env,
          `ktn_blog_posts?id=eq.${encodeURIComponent(postId)}`,
          {
            method: 'PATCH',
            body: {
              display_order: orderVal,
              updated_at: nowIso,
              updated_by: actorEmail,
            },
          }
        );
        if (patchRes?.ok) updatedCount += 1;
      }

      if (updatedCount > 0) {
        await purgeBlogEdgeCache(origin);
      }

      await recordAdminAuditLog(env, {
        actorEmail,
        actorName: session.name || actorEmail,
        actorRole: auditRole,
        actorTier: auditTier,
        action: 'blog_reordered',
        targetType: 'blog_post',
        targetId: 'batch',
        reason: `Sắp xếp lại thứ tự ${updatedCount} bài viết`,
        metadata: { count: updatedCount },
      }).catch(() => null);

      return jsonResponse({ ok: true, updatedCount });
    }

    // 3d. Đồng bộ 10 bài cũ từ izTeach về hệ thống mới (Quản lý & Người viết bài)
    if (path === '/api/ktn/blog/import-legacy' && request.method === 'POST') {
      if (!canManageBlog) {
        return jsonResponse(
          {
            ok: false,
            error: 'ADMIN_ONLY',
            message: 'Chỉ Quản lý hoặc Người viết bài mới có quyền đồng bộ bài viết cũ từ web.',
          },
          403
        );
      }

      const vendorId = env.IZTEACH_VENDOR_ID || DEFAULT_VENDOR_ID;
      const remoteUrl = `${IZTEACH_LEGACY_BLOG_API}?vendorId=${encodeURIComponent(vendorId)}&_limit=50&_skip=0`;
      const remoteRes = await fetch(remoteUrl).catch(() => null);
      if (!remoteRes || !remoteRes.ok) {
        return jsonResponse(
          { ok: false, message: 'Không thể kết nối lấy danh sách bài viết cũ lúc này.' },
          502
        );
      }
      const remotePayload = await remoteRes.json().catch(() => null);
      const remoteList = Array.isArray(remotePayload)
        ? remotePayload
        : Array.isArray(remotePayload?.data)
        ? remotePayload.data
        : [];

      const existingRes = await supabaseRequest(
        env,
        'ktn_blog_posts?legacy_izteach_id=not.is.null&select=legacy_izteach_id'
      ).catch(() => ({ ok: false, data: [] }));
      const existingIds = new Set(
        (Array.isArray(existingRes?.data) ? existingRes.data : [])
          .map((r) => String(r.legacy_izteach_id || '').trim())
          .filter(Boolean)
      );

      let importedCount = 0;
      let skippedCount = 0;
      const importedSlugs = [];

      for (let i = 0; i < remoteList.length; i++) {
        const item = remoteList[i];
        const legacyId = String(item?._id || item?.id || '').trim();
        if (!legacyId) continue;
        if (existingIds.has(legacyId)) {
          skippedCount += 1;
          continue;
        }

        const rawTitle = String(item.title || 'Bài viết Cẩm nang KTN').trim();
        const converted = convertLegacyIzTeachHtmlToCleanArticle(item.content || '', rawTitle);
        const slug = await ensureUniqueBlogSlug(supabaseRequest, env, rawTitle);
        const coverImageUrl = String(item.featuredImage || '').trim();
        const seoScore = computeServerSeoScore({
          title: rawTitle,
          seo_title: rawTitle,
          seo_description: converted.seoDescription,
          slug,
          cover_image_url: coverImageUrl,
          cover_image_alt: rawTitle,
          content_html: converted.contentHtml,
          word_count: converted.wordCount,
        });

        const nowIso = new Date().toISOString();
        const insertRes = await supabaseRequest(env, 'ktn_blog_posts', {
          method: 'POST',
          prefer: 'return=representation',
          body: {
            slug,
            legacy_izteach_id: legacyId,
            source: 'legacy_izteach',
            title: rawTitle,
            seo_title: rawTitle,
            seo_description: converted.seoDescription,
            focus_keyword: '',
            excerpt: converted.excerpt,
            cover_image_url: coverImageUrl,
            cover_image_alt: rawTitle,
            category: converted.category,
            tags: [],
            content_json: {},
            content_html: converted.contentHtml,
            toc_json: converted.toc,
            faq_json: [],
            cta_preset: converted.ctaPreset,
            author_email: actorEmail,
            author_display_name: String(item.authorName || 'Ban biên tập Khổng Tử Nhí').trim(),
            author_title: 'Đội ngũ chuyên môn Học Viện Khổng Tử Nhí',
            status: item.state === 'PUBLIC' ? 'published' : 'draft',
            featured: false,
            display_order: 100 + i * 10,
            word_count: converted.wordCount,
            reading_time_minutes: converted.readingTimeMinutes,
            seo_score: seoScore,
            published_at: item.createdAt || nowIso,
            created_at: item.createdAt || nowIso,
            updated_at: item.updatedAt || nowIso,
            updated_by: actorEmail,
          },
        });

        if (insertRes?.ok) {
          importedCount += 1;
          importedSlugs.push(slug);
          existingIds.add(legacyId);
        }
      }

      if (importedCount > 0) {
        await purgeBlogEdgeCache(origin, importedSlugs);
      }

      await recordAdminAuditLog(env, {
        actorEmail,
        actorName: session.name || actorEmail,
        actorRole: auditRole,
        actorTier: auditTier,
        action: 'blog_legacy_imported',
        targetType: 'blog_post',
        targetId: 'legacy_batch',
        reason: `Đồng bộ ${importedCount} bài viết cũ từ web`,
        metadata: { importedCount, skippedCount, totalRemote: remoteList.length },
      }).catch(() => null);

      return jsonResponse({
        ok: true,
        importedCount,
        skippedCount,
        totalRemote: remoteList.length,
        importedSlugs,
      });
    }

    // 3d-2. Cài đặt kết nối đo lường toàn site (GA4, Google Ads, GSC, Cloudflare, Meta Pixel, Clarity, IndexNow)
    if (path === '/api/ktn/blog/analytics/settings' && request.method === 'GET') {
      const settings = await loadBlogAnalyticsSettings(supabaseRequest, env);
      return jsonResponse({ ok: true, settings, canEdit: canManageBlog });
    }

    if (path === '/api/ktn/blog/analytics/settings' && request.method === 'PUT') {
      if (!canManageBlog) {
        return jsonResponse(
          {
            ok: false,
            error: 'ADMIN_ONLY',
            message: 'Chỉ Quản lý hoặc Người viết bài mới có quyền lưu mã kết nối đo lường.',
          },
          403
        );
      }
      const body = await request.json().catch(() => ({}));
      const validated = sanitizeAnalyticsSettingsInput(body);
      if (!validated.ok) {
        return jsonResponse({ ok: false, message: validated.message }, 400);
      }

      const nowIso = new Date().toISOString();
      const baseDbPayload = {
        id: 'default',
        ga4_measurement_id: validated.settings.ga4MeasurementId,
        cf_analytics_token: validated.settings.cfAnalyticsToken,
        google_site_verification: validated.settings.googleSiteVerification,
        meta_pixel_id: validated.settings.metaPixelId,
        updated_at: nowIso,
        updated_by: actorEmail,
      };
      const extendedDbPayload = {
        ...baseDbPayload,
        google_ads_id: validated.settings.googleAdsId,
        clarity_project_id: validated.settings.clarityProjectId,
        indexnow_key: validated.settings.indexnowKey,
      };

      const checkRes = await supabaseRequest(env, 'ktn_blog_analytics_settings?id=eq.default&limit=1').catch(
        () => null
      );
      const exists = Boolean(checkRes?.ok && Array.isArray(checkRes.data) && checkRes.data.length > 0);
      let saveRes = exists
        ? await supabaseRequest(env, 'ktn_blog_analytics_settings?id=eq.default', {
            method: 'PATCH',
            body: extendedDbPayload,
          }).catch(() => null)
        : await supabaseRequest(env, 'ktn_blog_analytics_settings', {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: extendedDbPayload,
          }).catch(() => null);

      if (!saveRes?.ok) {
        saveRes = exists
          ? await supabaseRequest(env, 'ktn_blog_analytics_settings?id=eq.default', {
              method: 'PATCH',
              body: baseDbPayload,
            }).catch(() => null)
          : await supabaseRequest(env, 'ktn_blog_analytics_settings', {
              method: 'POST',
              headers: { Prefer: 'return=representation' },
              body: baseDbPayload,
            }).catch(() => null);
      }

      if (!saveRes?.ok) {
        return jsonResponse(
          {
            ok: false,
            message:
              'Chưa lưu được cấu hình đo lường (hãy đảm bảo đã chạy bản cập nhật dữ liệu thống kê).',
          },
          500
        );
      }

      clearBlogAnalyticsSettingsCache();

      await recordAdminAuditLog(env, {
        actorEmail,
        actorName: session.name || actorEmail,
        actorRole: auditRole,
        actorTier: auditTier,
        action: 'blog_analytics_settings_updated',
        targetType: 'blog_analytics',
        targetId: 'default',
        reason: 'Cập nhật mã đo lường Google / Cloudflare / Clarity cho Blog & Toàn site',
        metadata: validated.settings,
      }).catch(() => null);

      const settings = await loadBlogAnalyticsSettings(supabaseRequest, env, { bypassCache: true });
      return jsonResponse({ ok: true, settings });
    }

    // 3d-3. Thống kê người đọc, nguồn truy cập, chiến dịch UTM & link rút gọn /go/
    if (path === '/api/ktn/blog/analytics' && request.method === 'GET') {
      const daysParam = String(url.searchParams.get('days') || '30').trim().toLowerCase();
      const days = daysParam === 'all' ? 0 : Math.min(365, Math.max(1, Number.parseInt(daysParam, 10) || 30));

      const baseCols =
        'id,slug,title,category,status,gift_file_json,author_display_name,author_email,featured,display_order,published_at,updated_at';
      const analyticsCols = `${baseCols},view_count,unique_reader_count,gift_click_count,consult_click_count,read_complete_count`;
      let postsRes = await supabaseRequest(
        env,
        `ktn_blog_posts?select=${analyticsCols}&limit=500`
      ).catch(() => null);
      if (!postsRes?.ok) {
        postsRes = await supabaseRequest(
          env,
          `ktn_blog_posts?select=${baseCols}&limit=500`
        ).catch(() => null);
      }

      const posts = postsRes?.ok && Array.isArray(postsRes.data) ? postsRes.data : [];
      const postMap = new Map(posts.map((p) => [String(p.id), p]));

      const sinceIso = days > 0 ? getVnDayStartIso(days - 1) : '';
      const sinceClause = sinceIso ? `created_at=gte.${encodeURIComponent(sinceIso)}&` : '';
      const [eventsRes, shortlinksRes] = await Promise.all([
        supabaseRequest(env, `ktn_blog_events?${sinceClause}order=created_at.desc&limit=5000`).catch(() => ({
          ok: false,
          data: [],
        })),
        supabaseRequest(env, 'ktn_tracking_links?order=click_count.desc,updated_at.desc&limit=100').catch(() => ({
          ok: false,
          data: [],
        })),
      ]);
      const rawEvents = eventsRes?.ok && Array.isArray(eventsRes.data) ? eventsRes.data : [];
      const scopedEvents = rawEvents.filter((ev) => postMap.has(String(ev.post_id)));

      const channelLabels = {
        google: 'Tìm kiếm Google / Cốc Cốc',
        ai_search: 'Trợ lý AI (ChatGPT, Gemini, Perplexity)',
        facebook: 'Facebook / Instagram',
        zalo: 'Zalo',
        video: 'YouTube / TikTok',
        internal: 'Từ trang khác trên web KTN',
        direct: 'Vào thẳng / Đã lưu link',
        other: 'Nguồn khác',
      };
      const sourceCounts = new Map();
      const deviceCounts = new Map([
        ['mobile', 0],
        ['desktop', 0],
        ['tablet', 0],
      ]);
      const dailyBuckets = new Map();
      const postWindowStats = new Map();
      const campaignBuckets = new Map();

      const chartDays = days > 0 ? Math.min(days, 30) : 14;
      for (let d = chartDays - 1; d >= 0; d--) {
        const key = toVnDateKey(Date.now() - d * 86400000);
        dailyBuckets.set(key, { date: key, views: 0, giftClicks: 0, consultClicks: 0 });
      }

      let windowViews = 0;
      let windowGiftClicks = 0;
      let windowConsultClicks = 0;
      let windowReadCompletes = 0;
      let windowOutboundClicks = 0;
      let readSecTotal = 0;
      let readSecCount = 0;
      const uniqueVisitorSet = new Set();

      for (const ev of scopedEvents) {
        const pid = String(ev.post_id);
        const evType = String(ev.event_type || '');
        const dayKey = toVnDateKey(ev.created_at);
        const bucket = dailyBuckets.get(dayKey);
        const pStat = postWindowStats.get(pid) || {
          views: 0,
          uniqueSet: new Set(),
          giftClicks: 0,
          consultClicks: 0,
          readCompletes: 0,
          readSecSum: 0,
          readSecSamples: 0,
        };

        if (evType === 'view') {
          windowViews += 1;
          if (ev.visitor_hash) uniqueVisitorSet.add(String(ev.visitor_hash));
          pStat.views += 1;
          if (ev.visitor_hash) pStat.uniqueSet.add(String(ev.visitor_hash));
          if (bucket) bucket.views += 1;

          const ch = String(ev.source_channel || 'direct');
          sourceCounts.set(ch, (sourceCounts.get(ch) || 0) + 1);

          const dev = String(ev.device_type || 'desktop');
          deviceCounts.set(dev, (deviceCounts.get(dev) || 0) + 1);
        } else if (evType === 'gift_click') {
          windowGiftClicks += 1;
          pStat.giftClicks += 1;
          if (bucket) bucket.giftClicks += 1;
        } else if (evType === 'consult_click' || evType === 'cta_click') {
          windowConsultClicks += 1;
          pStat.consultClicks += 1;
          if (bucket) bucket.consultClicks += 1;
        } else if (evType === 'read_complete') {
          windowReadCompletes += 1;
          pStat.readCompletes += 1;
        } else if (evType === 'outbound_click') {
          windowOutboundClicks += 1;
        }

        const cName = String(ev.utm_campaign || '').trim();
        const cSource = String(ev.utm_source || ev.source_channel || '').trim();
        if (cName || ev.utm_source || evType === 'shortlink_click') {
          const cMedium = String(ev.utm_medium || '').trim();
          const cKey = `${cName || '(không đặt tên)'}::${cSource || 'direct'}::${cMedium}`;
          const cBucket = campaignBuckets.get(cKey) || {
            campaign: cName || '(không đặt tên đợt)',
            utmSource: cSource || 'direct',
            utmMedium: cMedium,
            views: 0,
            giftClicks: 0,
            consultClicks: 0,
            outboundClicks: 0,
            shortlinkClicks: 0,
          };
          if (evType === 'view') cBucket.views += 1;
          else if (evType === 'gift_click') cBucket.giftClicks += 1;
          else if (evType === 'consult_click' || evType === 'cta_click') cBucket.consultClicks += 1;
          else if (evType === 'outbound_click') cBucket.outboundClicks += 1;
          else if (evType === 'shortlink_click') cBucket.shortlinkClicks += 1;
          campaignBuckets.set(cKey, cBucket);
        }

        const rSec = Number(ev.read_seconds || 0);
        if (rSec > 0 && (evType === 'read_complete' || evType === 'gift_click' || evType === 'consult_click')) {
          readSecTotal += rSec;
          readSecCount += 1;
          pStat.readSecSum += rSec;
          pStat.readSecSamples += 1;
        }
        postWindowStats.set(pid, pStat);
      }

      const allTimeTotals = posts.reduce(
        (acc, p) => {
          acc.views += Number(p.view_count || 0);
          acc.uniqueReaders += Number(p.unique_reader_count || 0);
          acc.giftClicks += Number(p.gift_click_count || 0);
          acc.consultClicks += Number(p.consult_click_count || 0);
          acc.readCompletes += Number(p.read_complete_count || 0);
          return acc;
        },
        { views: 0, uniqueReaders: 0, giftClicks: 0, consultClicks: 0, readCompletes: 0 }
      );

      // Sửa chuẩn bộ lọc thời gian: chỉ dùng allTimeTotals khi chọn Toàn thời gian (days === 0)
      const useAllTimeTotals = days === 0;
      const eventsCoverAllViews = rawEvents.length < 5000 && windowViews >= allTimeTotals.views;
      const totalViews = useAllTimeTotals ? Math.max(allTimeTotals.views, windowViews) : windowViews;
      const totalUniqueReaders = useAllTimeTotals
        ? eventsCoverAllViews
          ? uniqueVisitorSet.size
          : Math.max(allTimeTotals.uniqueReaders, uniqueVisitorSet.size)
        : uniqueVisitorSet.size;
      const totalGiftClicks = useAllTimeTotals ? Math.max(allTimeTotals.giftClicks, windowGiftClicks) : windowGiftClicks;
      const totalConsultClicks = useAllTimeTotals
        ? Math.max(allTimeTotals.consultClicks, windowConsultClicks)
        : windowConsultClicks;
      const totalReadCompletes = useAllTimeTotals
        ? Math.max(allTimeTotals.readCompletes, windowReadCompletes)
        : windowReadCompletes;

      const completionRatePct =
        totalViews > 0 ? Math.min(100, Math.round((totalReadCompletes / totalViews) * 100)) : 0;
      const avgReadSeconds = readSecCount > 0 ? Math.round(readSecTotal / readSecCount) : 0;

      const totalSourceViews = Array.from(sourceCounts.values()).reduce((s, n) => s + n, 0);
      const sources = Array.from(sourceCounts.entries())
        .map(([channel, count]) => ({
          channel,
          label: channelLabels[channel] || channelLabels.other,
          count,
          percent: totalSourceViews > 0 ? Math.round((count / totalSourceViews) * 100) : 0,
        }))
        .sort((a, b) => b.count - a.count);

      const totalDevices = Array.from(deviceCounts.values()).reduce((s, n) => s + n, 0);
      const devices = [
        { device: 'mobile', label: 'Điện thoại', count: deviceCounts.get('mobile') || 0 },
        { device: 'desktop', label: 'Máy tính', count: deviceCounts.get('desktop') || 0 },
        { device: 'tablet', label: 'Máy tính bảng', count: deviceCounts.get('tablet') || 0 },
      ].map((d) => ({
        ...d,
        percent: totalDevices > 0 ? Math.round((d.count / totalDevices) * 100) : 0,
      }));

      const topPosts = posts
        .filter((p) => p.status === 'published' || Number(p.view_count || 0) > 0)
        .map((p) => {
          const wStat = postWindowStats.get(String(p.id));
          const views = useAllTimeTotals ? Math.max(Number(p.view_count || 0), wStat?.views || 0) : wStat?.views || 0;
          const giftClicks = useAllTimeTotals
            ? Math.max(Number(p.gift_click_count || 0), wStat?.giftClicks || 0)
            : wStat?.giftClicks || 0;
          const consultClicks = useAllTimeTotals
            ? Math.max(Number(p.consult_click_count || 0), wStat?.consultClicks || 0)
            : wStat?.consultClicks || 0;
          const readCompletes = useAllTimeTotals
            ? Math.max(Number(p.read_complete_count || 0), wStat?.readCompletes || 0)
            : wStat?.readCompletes || 0;
          const pAvgSec =
            wStat && wStat.readSecSamples > 0 ? Math.round(wStat.readSecSum / wStat.readSecSamples) : 0;
          const postEventsCoverAllViews = rawEvents.length < 5000 && (wStat?.views || 0) >= Number(p.view_count || 0);
          const uniqueReaders = useAllTimeTotals
            ? postEventsCoverAllViews
              ? wStat
                ? wStat.uniqueSet.size
                : 0
              : Math.max(Number(p.unique_reader_count || 0), wStat ? wStat.uniqueSet.size : 0)
            : wStat
            ? wStat.uniqueSet.size
            : 0;

          return {
            id: p.id,
            slug: p.slug,
            title: p.title,
            category: p.category,
            hasGift: Boolean(p.gift_file_json?.url || p.category === 'tai-lieu-mien-phi'),
            authorDisplayName: p.author_display_name || 'Ban biên tập KTN',
            views,
            uniqueReaders,
            giftClicks,
            consultClicks,
            readCompletes,
            completionRatePct: views > 0 ? Math.min(100, Math.round((readCompletes / views) * 100)) : 0,
            avgReadSeconds: pAvgSec,
          };
        })
        .sort((a, b) => b.views - a.views || b.giftClicks + b.consultClicks - (a.giftClicks + a.consultClicks))
        .slice(0, 20);

      const publishedPosts = posts
        .filter((p) => p.status === 'published')
        .sort(
          (a, b) =>
            Number(Boolean(b.featured)) - Number(Boolean(a.featured)) ||
            Number(a.display_order || 9999) - Number(b.display_order || 9999) ||
            String(b.published_at || b.updated_at || '').localeCompare(
              String(a.published_at || a.updated_at || '')
            )
        )
        .map((p) => ({
          id: p.id,
          slug: p.slug,
          title: p.title,
          category: p.category,
        }));

      const campaigns = Array.from(campaignBuckets.values())
        .sort((a, b) => b.views + b.shortlinkClicks - (a.views + a.shortlinkClicks))
        .slice(0, 30);

      const shortlinks = (shortlinksRes?.ok && Array.isArray(shortlinksRes.data) ? shortlinksRes.data : []).map((l) => ({
        code: l.code,
        postId: l.post_id || null,
        destinationUrl: l.destination_url,
        utmSource: l.utm_source || '',
        utmMedium: l.utm_medium || '',
        utmCampaign: l.utm_campaign || '',
        utmContent: l.utm_content || '',
        refCode: l.ref_code || '',
        label: l.label || '',
        clickCount: Number(l.click_count || 0),
        active: l.active !== false,
        updatedAt: l.updated_at || l.created_at || null,
      }));

      return jsonResponse({
        ok: true,
        days: days === 0 ? 'all' : String(days),
        scope: canManageBlog ? 'all' : 'mine',
        summary: {
          totalViews,
          uniqueReaders: totalUniqueReaders,
          giftClicks: totalGiftClicks,
          consultClicks: totalConsultClicks,
          readCompletes: totalReadCompletes,
          outboundClicks: windowOutboundClicks,
          completionRatePct,
          avgReadSeconds,
          publishedCount: publishedPosts.length,
        },
        dailyTrend: Array.from(dailyBuckets.values()),
        sources,
        devices,
        topPosts,
        publishedPosts,
        campaigns,
        shortlinks,
      });
    }

    // 3d-4. Tải ảnh từ URL ngoài về máy chủ S3/CloudFront KTN (chống SSRF + kiểm tra magic bytes)
    if (path === '/api/ktn/blog/mirror-image' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const rawImageUrl = String(body.imageUrl || body.url || '').trim();
      let currentUrl;
      try {
        currentUrl = new URL(rawImageUrl);
      } catch {
        return jsonResponse({ ok: false, message: 'Đường dẫn ảnh không hợp lệ.' }, 400);
      }
      if (currentUrl.protocol !== 'https:' || isBlockedSsrfHost(currentUrl.hostname)) {
        return jsonResponse({ ok: false, message: 'Chỉ hỗ trợ tải ảnh từ đường dẫn HTTPS công khai.' }, 400);
      }

      let remoteRes = null;
      let hopUrl = currentUrl;
      for (let hop = 0; hop < 3; hop++) {
        const fetchOpts = { method: 'GET', redirect: 'manual' };
        if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
          fetchOpts.signal = AbortSignal.timeout(8000);
        }
        remoteRes = await fetch(hopUrl.toString(), fetchOpts).catch(() => null);
        if (!remoteRes) break;
        if (remoteRes.status >= 300 && remoteRes.status < 400) {
          const loc = remoteRes.headers.get('location');
          if (!loc) break;
          try {
            const nextU = new URL(loc, hopUrl);
            if (nextU.protocol !== 'https:' || isBlockedSsrfHost(nextU.hostname)) {
              return jsonResponse({ ok: false, message: 'Chuyển hướng ảnh trỏ tới địa chỉ không an toàn.' }, 400);
            }
            hopUrl = nextU;
            continue;
          } catch {
            return jsonResponse({ ok: false, message: 'Đường dẫn chuyển hướng ảnh không hợp lệ.' }, 400);
          }
        }
        break;
      }
      if (!remoteRes || !remoteRes.ok) {
        return jsonResponse({ ok: false, message: 'Không thể tải ảnh từ nguồn ngoài lúc này.' }, 502);
      }
      const declaredRemoteLen = Number(remoteRes.headers.get('content-length') || 0);
      if (Number.isFinite(declaredRemoteLen) && declaredRemoteLen > MAX_BLOG_IMAGE_BYTES) {
        try { await remoteRes.body?.cancel?.(); } catch {}
        return jsonResponse({ ok: false, message: 'Ảnh quá lớn (>10MB) hoặc dữ liệu ảnh trống.' }, 400);
      }
      let bytes = null;
      if (remoteRes.body && typeof remoteRes.body.getReader === 'function') {
        const reader = remoteRes.body.getReader();
        const chunks = [];
        let totalRead = 0;
        let tooLarge = false;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const u8 = value instanceof Uint8Array ? value : new Uint8Array(value);
            totalRead += u8.byteLength;
            if (totalRead > MAX_BLOG_IMAGE_BYTES) {
              tooLarge = true;
              try { await reader.cancel(); } catch {}
              break;
            }
            chunks.push(u8);
          }
        } catch {
          bytes = null;
        }
        if (tooLarge) {
          return jsonResponse({ ok: false, message: 'Ảnh quá lớn (>10MB) hoặc dữ liệu ảnh trống.' }, 400);
        }
        if (totalRead > 12) {
          bytes = new Uint8Array(totalRead);
          let off = 0;
          for (const c of chunks) {
            bytes.set(c, off);
            off += c.byteLength;
          }
        }
      } else {
        const arrBuf = await remoteRes.arrayBuffer().catch(() => null);
        if (arrBuf && arrBuf.byteLength > 12 && arrBuf.byteLength <= MAX_BLOG_IMAGE_BYTES) {
          bytes = new Uint8Array(arrBuf);
        }
      }
      if (!bytes || bytes.byteLength <= 12 || bytes.byteLength > MAX_BLOG_IMAGE_BYTES) {
        return jsonResponse({ ok: false, message: 'Ảnh quá lớn (>10MB) hoặc dữ liệu ảnh trống.' }, 400);
      }
      const realMime = sniffImageMagicMime(bytes);
      if (!realMime) {
        return jsonResponse({ ok: false, message: 'Tệp tải về không phải định dạng ảnh JPG/PNG/WebP/GIF hợp lệ.' }, 400);
      }

      const vendorId = env.IZTEACH_VENDOR_ID || DEFAULT_VENDOR_ID;
      const yyyyMm = new Date().toISOString().slice(0, 7);
      const rawBase = decodeURIComponent(hopUrl.pathname.split('/').pop() || 'mirrored-image');
      const cleanName = sanitizeImageFilename(rawBase, realMime);
      const mediaKey = `blog/${vendorId}/${yyyyMm}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${cleanName}`;
      const s3Key = `resource/${mediaKey}`;
      let fileUrl = '';

      if (env?.KTN_MEDIA_R2 && typeof env.KTN_MEDIA_R2.put === 'function') {
        await env.KTN_MEDIA_R2.put(mediaKey, bytes, {
          httpMetadata: { contentType: realMime },
          customMetadata: {
            owner: String(actorEmail || ''),
            scope: 'blog',
            uploadedAt: new Date().toISOString(),
          },
        });
        const publicBase = String(env.KTN_MEDIA_R2_PUBLIC_BASE || '').trim().replace(/\/+$/, '');
        fileUrl = publicBase ? `${publicBase}/${mediaKey}` : `${url.origin}/api/ktn/media/r2/${mediaKey}`;
      } else {
        const { hasSupabaseStorageConfig, putObjectToSupabaseStorage } = await import('./r2-media-worker.mjs');
        const preferIzTeachS3 = String(env?.KTN_PREFER_IZTEACH_S3 || '').trim().toLowerCase() === 'true';
        if (hasSupabaseStorageConfig(env) && !preferIzTeachS3) {
          const sbPut = await putObjectToSupabaseStorage(env, mediaKey, bytes, realMime);
          if (!sbPut.ok) {
            return jsonResponse({ ok: false, message: 'Lưu ảnh lên kho lưu trữ không thành công.' }, sbPut.status || 502);
          }
          fileUrl = `${url.origin}/api/ktn/media/r2/${mediaKey}`;
        } else {
          const adminToken = await getIzTeachAdminToken(env);
          let uploadedToS3 = false;
          if (adminToken) {
            const s3Res = await fetch(
              `${IZTEACH_ENDPOINTS.s3SignedUrl}?key=${encodeURIComponent(s3Key)}&contentType=${encodeURIComponent(realMime)}`,
              { headers: { Authorization: adminToken } }
            ).catch(() => null);
            const s3Data = s3Res ? await s3Res.json().catch(() => null) : null;
            const signedUrl =
              typeof s3Data === 'string'
                ? s3Data
                : s3Data?.url ||
                  s3Data?.signedUrl ||
                  (typeof s3Data?.data === 'string' ? s3Data.data : s3Data?.data?.url || s3Data?.data?.signedUrl) ||
                  null;
            if (s3Res && s3Res.ok && signedUrl) {
              const putRes = await fetch(signedUrl, {
                method: 'PUT',
                headers: { 'Content-Type': realMime },
                body: bytes,
              }).catch(() => null);
              if (putRes && putRes.ok) {
                fileUrl = `https://d21acfi38wn3iy.cloudfront.net/${s3Key}`;
                uploadedToS3 = true;
              }
            }
          }
          if (!uploadedToS3) {
            if (hasSupabaseStorageConfig(env)) {
              const sbPut = await putObjectToSupabaseStorage(env, mediaKey, bytes, realMime);
              if (sbPut.ok) {
                fileUrl = `${url.origin}/api/ktn/media/r2/${mediaKey}`;
              } else {
                return jsonResponse({ ok: false, message: 'Lưu ảnh lên kho lưu trữ không thành công.' }, sbPut.status || 502);
              }
            } else {
              return jsonResponse({ ok: false, message: adminToken ? 'Lưu ảnh lên kho S3 không thành công.' : 'Chưa cấu hình kết nối kho ảnh S3.' }, adminToken ? 502 : 503);
            }
          }
        }
      }
      await supabaseRequest(env, 'ktn_blog_media', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: {
          file_url: fileUrl,
          file_name: cleanName,
          alt_text: String(body.alt || '').trim().slice(0, 240),
          mime_type: realMime,
          file_size: bytes.byteLength,
          uploaded_by: actorEmail,
        },
      }).catch(() => null);

      return jsonResponse({
        ok: true,
        fileUrl,
        mimeType: realMime,
        fileSize: bytes.byteLength,
      });
    }

    // 3d-5. Kho Ảnh & Media tập trung (/api/ktn/blog/media)
    if (path === '/api/ktn/blog/media' && request.method === 'GET') {
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
      const res = await supabaseRequest(env, 'ktn_blog_media?order=created_at.desc&limit=200').catch(() => ({
        ok: false,
        data: [],
      }));
      let items = res?.ok && Array.isArray(res.data) ? res.data : [];
      if (q) {
        items = items.filter((m) =>
          `${m.file_name || ''} ${m.alt_text || ''} ${m.file_url || ''}`.toLowerCase().includes(q)
        );
      }
      return jsonResponse({
        ok: true,
        media: items.map((m) => ({
          id: m.id,
          fileUrl: m.file_url,
          fileName: m.file_name || '',
          altText: m.alt_text || '',
          mimeType: m.mime_type || 'image/webp',
          fileSize: Number(m.file_size || 0),
          width: m.width || null,
          height: m.height || null,
          uploadedBy: m.uploaded_by || null,
          createdAt: m.created_at || null,
        })),
      });
    }

    if (path === '/api/ktn/blog/media' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const fileUrl = isSafeBlogUrl(body.fileUrl || body.url, { allowRelative: false });
      if (!fileUrl) {
        return jsonResponse({ ok: false, message: 'Đường dẫn ảnh không hợp lệ.' }, 400);
      }
      const ins = await supabaseRequest(env, 'ktn_blog_media', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: {
          file_url: fileUrl.slice(0, 600),
          file_name: String(body.fileName || 'blog-image').trim().slice(0, 140),
          alt_text: String(body.altText || '').trim().slice(0, 240),
          mime_type: String(body.mimeType || 'image/webp').trim().slice(0, 60),
          file_size: Math.max(0, Number(body.fileSize || 0) || 0),
          width: Number.isFinite(Number(body.width)) ? Number(body.width) : null,
          height: Number.isFinite(Number(body.height)) ? Number(body.height) : null,
          uploaded_by: actorEmail,
        },
      }).catch(() => null);
      const item = ins?.ok && Array.isArray(ins.data) ? ins.data[0] : null;
      return jsonResponse({
        ok: true,
        item: item
          ? {
              id: item.id,
              fileUrl: item.file_url,
              fileName: item.file_name || '',
              altText: item.alt_text || '',
              mimeType: item.mime_type || '',
              fileSize: Number(item.file_size || 0),
              width: item.width || null,
              height: item.height || null,
              createdAt: item.created_at || null,
            }
          : null,
      });
    }

    const mediaIdMatch = path.match(/^\/api\/ktn\/blog\/media\/([^/]+)$/);
    if (mediaIdMatch) {
      const mediaId = decodeURIComponent(mediaIdMatch[1]);
      if (request.method === 'PATCH') {
        const body = await request.json().catch(() => ({}));
        const patch = await supabaseRequest(env, `ktn_blog_media?id=eq.${encodeURIComponent(mediaId)}`, {
          method: 'PATCH',
          prefer: 'return=representation',
          body: {
            ...(body.altText !== undefined ? { alt_text: String(body.altText || '').trim().slice(0, 240) } : {}),
            ...(body.fileName !== undefined ? { file_name: String(body.fileName || '').trim().slice(0, 140) } : {}),
          },
        }).catch(() => null);
        return jsonResponse({ ok: Boolean(patch?.ok), item: patch?.data?.[0] || null });
      }
      if (request.method === 'DELETE') {
        const del = await supabaseRequest(env, `ktn_blog_media?id=eq.${encodeURIComponent(mediaId)}`, {
          method: 'DELETE',
        }).catch(() => null);
        return jsonResponse({ ok: Boolean(del?.ok), deletedId: mediaId });
      }
    }

    // 3d-6. Link rút gọn thương hiệu & dò traffic (/api/ktn/blog/links, quick-pack)
    if (path === '/api/ktn/blog/links/quick-pack' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const postId = body.postId ? String(body.postId).trim() : null;
      const slug = slugifyVietnamese(String(body.slug || body.title || 'bai-viet')).slice(0, 72) || 'bai-viet';
      const destinationUrl = sanitizeTrackingDestinationUrl(
        body.destinationUrl || `/blog/${encodeURIComponent(slug)}`,
        origin
      );
      if (!destinationUrl) {
        return jsonResponse({ ok: false, message: 'Đường dẫn đích không hợp lệ.' }, 400);
      }
      const campaignSlug = slugifyVietnamese(String(body.campaign || '')).slice(0, 60);
      const channels = Array.isArray(body.channels) && body.channels.length > 0
        ? body.channels
        : ['facebook', 'zalo', 'tiktok', 'youtube', 'seeding'];

      const channelMeta = {
        facebook: { suffix: 'fb', utmSource: 'facebook', utmMedium: 'social', label: 'Facebook' },
        zalo: { suffix: 'zalo', utmSource: 'zalo', utmMedium: 'social', label: 'Zalo' },
        tiktok: { suffix: 'tt', utmSource: 'tiktok', utmMedium: 'social', label: 'TikTok' },
        youtube: { suffix: 'yt', utmSource: 'youtube', utmMedium: 'video', label: 'YouTube' },
        seeding: { suffix: 'ctv', utmSource: 'seeding', utmMedium: 'referral', label: 'CTV / Seeding' },
        email: { suffix: 'mail', utmSource: 'email', utmMedium: 'email', label: 'Email' },
      };

      const shortBase = slug.slice(0, 26).replace(/-+$/g, '');
      const campSuffix = campaignSlug ? `-${campaignSlug.slice(0, 14).replace(/-+$/g, '')}` : '';
      const links = [];

      const hashSlug4 = (rawSlug) => {
        let h = 2166136261;
        for (let i = 0; i < rawSlug.length; i += 1) {
          h ^= rawSlug.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        return (h >>> 0).toString(36).slice(0, 4).padStart(4, '0');
      };
      const normalizeTargetPath = (u) => {
        try {
          const parsed = new URL(String(u || ''), origin);
          return parsed.pathname.replace(/\/+$/, '') || '/';
        } catch {
          return String(u || '').trim().replace(/\/+$/, '');
        }
      };

      for (const chKey of channels) {
        const meta = channelMeta[String(chKey || '').toLowerCase()] || {
          suffix: sanitizeTrackingCodeSlug(chKey) || 'link',
          utmSource: String(chKey || 'other').toLowerCase(),
          utmMedium: 'social',
          label: String(chKey || 'Link chia sẻ'),
        };
        let code = sanitizeTrackingCodeSlug(`${shortBase}${campSuffix}-${meta.suffix}`);
        const nowIso = new Date().toISOString();
        const existingRes = await supabaseRequest(
          env,
          `ktn_tracking_links?code=eq.${encodeURIComponent(code)}&limit=1`
        ).catch(() => null);
        let existingLink = existingRes?.ok && Array.isArray(existingRes.data) ? existingRes.data[0] : null;
        if (existingLink) {
          const samePost = Boolean(postId && existingLink.post_id && existingLink.post_id === postId);
          const sameDest = normalizeTargetPath(existingLink.destination_url) === normalizeTargetPath(destinationUrl);
          if (samePost || sameDest) {
            links.push({
              channel: chKey,
              label: meta.label,
              code: existingLink.code,
              shortUrl: `${origin}/go/${encodeURIComponent(existingLink.code)}`,
              destinationUrl: existingLink.destination_url,
              utmSource: existingLink.utm_source || meta.utmSource,
              utmMedium: existingLink.utm_medium || meta.utmMedium,
              utmCampaign: existingLink.utm_campaign || campaignSlug,
              clickCount: Number(existingLink.click_count || 0),
            });
            continue;
          }
          const slugHash = hashSlug4(slug);
          const collisionBase = slug.slice(0, 21).replace(/-+$/g, '');
          code = sanitizeTrackingCodeSlug(`${collisionBase}-${slugHash}${campSuffix}-${meta.suffix}`);
          const hashExistingRes = await supabaseRequest(
            env,
            `ktn_tracking_links?code=eq.${encodeURIComponent(code)}&limit=1`
          ).catch(() => null);
          existingLink = hashExistingRes?.ok && Array.isArray(hashExistingRes.data) ? hashExistingRes.data[0] : null;
          if (
            existingLink &&
            ((postId && existingLink.post_id === postId) ||
              normalizeTargetPath(existingLink.destination_url) === normalizeTargetPath(destinationUrl))
          ) {
            links.push({
              channel: chKey,
              label: meta.label,
              code: existingLink.code,
              shortUrl: `${origin}/go/${encodeURIComponent(existingLink.code)}`,
              destinationUrl: existingLink.destination_url,
              utmSource: existingLink.utm_source || meta.utmSource,
              utmMedium: existingLink.utm_medium || meta.utmMedium,
              utmCampaign: existingLink.utm_campaign || campaignSlug,
              clickCount: Number(existingLink.click_count || 0),
            });
            continue;
          }
        }
        const rowBody = {
          code,
          post_id: postId,
          destination_url: destinationUrl,
          utm_source: meta.utmSource,
          utm_medium: meta.utmMedium,
          utm_campaign: campaignSlug,
          utm_content: meta.suffix,
          ref_code: meta.utmSource === 'seeding' ? code : '',
          label: `${meta.label}${body.title ? ` · ${String(body.title).slice(0, 60)}` : ''}`,
          active: true,
          created_by: actorEmail,
          created_at: nowIso,
          updated_at: nowIso,
        };
        const ins = await supabaseRequest(env, 'ktn_tracking_links', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=representation',
          body: rowBody,
        }).catch(() => null);
        const saved = ins?.ok && Array.isArray(ins.data) ? ins.data[0] : rowBody;
        links.push({
          channel: chKey,
          label: meta.label,
          code: saved.code,
          shortUrl: `${origin}/go/${encodeURIComponent(saved.code)}`,
          destinationUrl: saved.destination_url,
          utmSource: saved.utm_source,
          utmMedium: saved.utm_medium,
          utmCampaign: saved.utm_campaign || '',
          clickCount: Number(saved.click_count || 0),
        });
      }

      return jsonResponse({ ok: true, links });
    }

    if (path === '/api/ktn/blog/links' && request.method === 'GET') {
      const postIdFilter = url.searchParams.get('postId');
      const postClause = postIdFilter ? `post_id=eq.${encodeURIComponent(postIdFilter)}&` : '';
      const res = await supabaseRequest(
        env,
        `ktn_tracking_links?${postClause}order=updated_at.desc,created_at.desc&limit=200`
      ).catch(() => ({ ok: false, data: [] }));
      const rows = res?.ok && Array.isArray(res.data) ? res.data : [];
      return jsonResponse({
        ok: true,
        links: rows.map((l) => ({
          code: l.code,
          shortUrl: `${origin}/go/${encodeURIComponent(l.code)}`,
          postId: l.post_id || null,
          destinationUrl: l.destination_url,
          utmSource: l.utm_source || '',
          utmMedium: l.utm_medium || '',
          utmCampaign: l.utm_campaign || '',
          utmContent: l.utm_content || '',
          refCode: l.ref_code || '',
          label: l.label || '',
          ogTitle: l.og_title || '',
          ogDescription: l.og_description || '',
          ogImage: l.og_image || '',
          clickCount: Number(l.click_count || 0),
          uniqueClickCount: Number(l.unique_click_count || 0),
          active: l.active !== false,
          expiresAt: l.expires_at || null,
          createdBy: l.created_by || null,
          createdAt: l.created_at || null,
          updatedAt: l.updated_at || null,
        })),
      });
    }

    if (path === '/api/ktn/blog/links' && (request.method === 'POST' || request.method === 'PUT')) {
      const body = await request.json().catch(() => ({}));
      const destinationUrl = sanitizeTrackingDestinationUrl(body.destinationUrl || body.destination_url, origin);
      if (!destinationUrl) {
        return jsonResponse({ ok: false, message: 'Vui lòng nhập đường dẫn đích hợp lệ.' }, 400);
      }
      let code = sanitizeTrackingCodeSlug(body.code || body.label || '');
      if (!code || code.length < 2) {
        code = `ktn-${Math.random().toString(36).slice(2, 8)}`;
      }
      const nowIso = new Date().toISOString();
      const rowPayload = {
        code,
        post_id: body.postId || body.post_id || null,
        destination_url: destinationUrl.slice(0, 600),
        utm_source: String(body.utmSource ?? body.utm_source ?? '').trim().slice(0, 60),
        utm_medium: String(body.utmMedium ?? body.utm_medium ?? '').trim().slice(0, 60),
        utm_campaign: String(body.utmCampaign ?? body.utm_campaign ?? '').trim().slice(0, 80),
        utm_content: String(body.utmContent ?? body.utm_content ?? '').trim().slice(0, 80),
        ref_code: String(body.refCode ?? body.ref_code ?? '').trim().slice(0, 64),
        label: String(body.label || code).trim().slice(0, 120),
        og_title: String(body.ogTitle ?? body.og_title ?? '').trim().slice(0, 140),
        og_description: String(body.ogDescription ?? body.og_description ?? '').trim().slice(0, 240),
        og_image: isSafeBlogUrl(String(body.ogImage ?? body.og_image ?? '').trim(), { allowRelative: true }).slice(0, 400),
        active: body.active !== false,
        expires_at: body.expiresAt || body.expires_at || null,
        created_by: actorEmail,
        updated_at: nowIso,
      };
      const saveRes = await supabaseRequest(env, 'ktn_tracking_links', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: rowPayload,
      }).catch(() => null);
      if (!saveRes?.ok || !saveRes.data?.[0]) {
        return jsonResponse({ ok: false, message: 'Chưa thể lưu link rút gọn lúc này. Vui lòng thử lại sau ít phút.' }, 500);
      }
      const saved = saveRes.data[0];
      return jsonResponse({
        ok: true,
        link: {
          code: saved.code,
          shortUrl: `${origin}/go/${encodeURIComponent(saved.code)}`,
          postId: saved.post_id || null,
          destinationUrl: saved.destination_url,
          utmSource: saved.utm_source || '',
          utmMedium: saved.utm_medium || '',
          utmCampaign: saved.utm_campaign || '',
          utmContent: saved.utm_content || '',
          refCode: saved.ref_code || '',
          label: saved.label || '',
          clickCount: Number(saved.click_count || 0),
          active: saved.active !== false,
        },
      });
    }

    const linkCodeMatch = path.match(/^\/api\/ktn\/blog\/links\/([^/]+)$/);
    if (linkCodeMatch && request.method === 'DELETE') {
      const code = decodeURIComponent(linkCodeMatch[1]);
      const del = await supabaseRequest(env, `ktn_tracking_links?code=eq.${encodeURIComponent(code)}`, {
        method: 'DELETE',
      }).catch(() => null);
      return jsonResponse({ ok: Boolean(del?.ok), deletedCode: code });
    }

    // 3d-7. Quản lý chuyển hướng 301 (/api/ktn/blog/redirects)
    if (path === '/api/ktn/blog/redirects' && request.method === 'GET') {
      const [redRes, postsRes] = await Promise.all([
        supabaseRequest(env, 'ktn_blog_slug_redirects?order=created_at.desc&limit=200').catch(() => ({ ok: false, data: [] })),
        supabaseRequest(env, 'ktn_blog_posts?select=id,slug,title&limit=500').catch(() => ({ ok: false, data: [] })),
      ]);
      const pMap = new Map(
        (postsRes?.ok && Array.isArray(postsRes.data) ? postsRes.data : []).map((p) => [String(p.id), p])
      );
      const redirects = (redRes?.ok && Array.isArray(redRes.data) ? redRes.data : []).map((r) => {
        const target = pMap.get(String(r.post_id));
        return {
          oldSlug: r.old_slug,
          postId: r.post_id,
          targetSlug: target?.slug || '',
          targetTitle: target?.title || '',
          createdAt: r.created_at || null,
        };
      });
      return jsonResponse({ ok: true, redirects });
    }

    if (path === '/api/ktn/blog/redirects' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const oldSlug = slugifyVietnamese(String(body.oldSlug || ''));
      const postId = String(body.postId || '').trim();
      if (!oldSlug || !postId) {
        return jsonResponse({ ok: false, message: 'Vui lòng nhập đường dẫn cũ và chọn bài viết đích.' }, 400);
      }
      const saveRes = await supabaseRequest(env, 'ktn_blog_slug_redirects', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: {
          old_slug: oldSlug,
          post_id: postId,
          created_at: new Date().toISOString(),
        },
      }).catch(() => null);
      if (!saveRes?.ok) {
        return jsonResponse({ ok: false, message: 'Không thể lưu chuyển hướng 301.' }, 502);
      }
      return jsonResponse({ ok: true, oldSlug, postId });
    }

    const redirectSlugMatch = path.match(/^\/api\/ktn\/blog\/redirects\/([^/]+)$/);
    if (redirectSlugMatch && request.method === 'DELETE') {
      const oldSlug = decodeURIComponent(redirectSlugMatch[1]);
      const del = await supabaseRequest(env, `ktn_blog_slug_redirects?old_slug=eq.${encodeURIComponent(oldSlug)}`, {
        method: 'DELETE',
      }).catch(() => null);
      return jsonResponse({ ok: Boolean(del?.ok), deletedOldSlug: oldSlug });
    }

    // 3e. Danh sách bài viết (Quản lý & Người viết bài: toàn bộ bài trên hệ thống)
    if (path === '/api/ktn/blog/posts' && request.method === 'GET') {
      const statusFilter = String(url.searchParams.get('status') || '').trim().toLowerCase();
      const categoryFilter = String(url.searchParams.get('category') || '').trim().toLowerCase();
      const sourceFilter = String(url.searchParams.get('source') || '').trim().toLowerCase();
      const qFilter = String(url.searchParams.get('q') || '').trim().toLowerCase();

      const baseCols =
        'id,slug,legacy_izteach_id,source,title,seo_title,seo_description,focus_keyword,excerpt,cover_image_url,cover_image_alt,category,tags,toc_json,faq_json,cta_preset,author_email,author_display_name,author_title,status,review_note,reviewed_by,reviewed_at,featured,display_order,word_count,reading_time_minutes,seo_score,published_at,created_at,updated_at,updated_by';
      const proCols = `${baseCols},view_count,unique_reader_count,gift_click_count,consult_click_count,read_complete_count,render_mode,layout_width,scheduled_at,preview_token,canonical_url,noindex,secondary_keywords`;
      let res = await fetchPaginatedBlogPosts(
        supabaseRequest,
        env,
        `ktn_blog_posts?select=${proCols}&order=featured.desc,display_order.asc,updated_at.desc`,
        500,
        10
      );
      if (!res?.ok) {
        const analyticsCols = `${baseCols},view_count,unique_reader_count,gift_click_count,consult_click_count,read_complete_count`;
        res = await fetchPaginatedBlogPosts(
          supabaseRequest,
          env,
          `ktn_blog_posts?select=${analyticsCols}&order=featured.desc,display_order.asc,updated_at.desc`,
          500,
          10
        );
      }
      if (!res?.ok) {
        res = await fetchPaginatedBlogPosts(
          supabaseRequest,
          env,
          `ktn_blog_posts?select=${baseCols}&order=featured.desc,display_order.asc,updated_at.desc`,
          500,
          10
        );
      }
      if (!res?.ok) {
        return jsonResponse({ ok: false, message: 'Không thể tải danh sách bài viết.' }, 502);
      }
      const allRows = sortBlogPosts(Array.isArray(res.data) ? res.data : [], {
        preferPublishedDate: false,
      });

      const counts = {
        all: allRows.length,
        published: 0,
        pending_review: 0,
        needs_revision: 0,
        scheduled: 0,
        draft: 0,
        archived: 0,
        legacy: 0,
      };
      for (const r of allRows) {
        if (r.status && Object.prototype.hasOwnProperty.call(counts, r.status)) {
          counts[r.status] += 1;
        }
        if (r.source === 'legacy_izteach') counts.legacy += 1;
      }

      let filtered = allRows;
      if (statusFilter && statusFilter !== 'all') {
        filtered = filtered.filter((r) => r.status === statusFilter);
      }
      if (categoryFilter && categoryFilter !== 'all') {
        filtered = filtered.filter((r) => r.category === categoryFilter);
      }
      if (sourceFilter === 'legacy_izteach' || sourceFilter === 'ktn_studio') {
        filtered = filtered.filter((r) => r.source === sourceFilter);
      }
      if (qFilter) {
        filtered = filtered.filter((r) => {
          const hay = `${r.title || ''} ${r.slug || ''} ${r.author_display_name || ''} ${r.focus_keyword || ''}`.toLowerCase();
          return hay.includes(qFilter);
        });
      }

      const rawOffset = url.searchParams.get('offset');
      const rawLimit = url.searchParams.get('limit');
      const hasPagination = rawOffset !== null || rawLimit !== null;
      const totalFiltered = filtered.length;
      let resultPosts = filtered;
      let safeOffset = 0;
      let safeLimit = totalFiltered;
      if (hasPagination) {
        safeOffset = Math.max(0, Number.parseInt(rawOffset || '0', 10) || 0);
        const parsedLimit = Number.parseInt(rawLimit || '50', 10);
        safeLimit =
          Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 500) : 50;
        resultPosts = filtered.slice(safeOffset, safeOffset + safeLimit);
      }

      return jsonResponse({
        ok: true,
        posts: resultPosts.map(cleanPostForResponse),
        counts,
        ...(hasPagination
          ? {
              total: totalFiltered,
              offset: safeOffset,
              limit: safeLimit,
              hasMore: safeOffset + resultPosts.length < totalFiltered,
            }
          : {}),
      });
    }

    // 3f. Tạo bài viết mới
    if (path === '/api/ktn/blog/posts' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const title = String(body.title || '').trim();
      if (!title) {
        return jsonResponse({ ok: false, message: 'Vui lòng nhập tiêu đề bài viết.' }, 400);
      }

      const requestedStatus = String(body.status || 'draft').trim().toLowerCase();
      const allowedStatuses = new Set(['draft', 'pending_review', 'scheduled', 'published', 'archived']);
      const finalStatus = canManageBlog
        ? allowedStatuses.has(requestedStatus)
          ? requestedStatus
          : 'draft'
        : requestedStatus;

      const renderMode = body.renderMode === 'scoped_html' || body.render_mode === 'scoped_html' ? 'scoped_html' : 'editorial';
      const layoutWidth = body.layoutWidth === 'wide' || body.layout_width === 'wide' ? 'wide' : 'standard';
      const rawCustomCss = renderMode === 'scoped_html' ? String(body.customCss ?? body.custom_css ?? '').slice(0, 60000) : '';
      const cleanCustomCss = rawCustomCss ? sanitizeAndScopeCss(rawCustomCss, '.ktn-scoped-article') : '';
      const scheduledAtRaw = body.scheduledAt ?? body.scheduled_at ?? null;
      const scheduledAt = scheduledAtRaw && !Number.isNaN(Date.parse(String(scheduledAtRaw))) ? new Date(String(scheduledAtRaw)).toISOString() : null;
      const canonicalUrlRaw = String(body.canonicalUrl ?? body.canonical_url ?? '').trim();
      const canonicalUrl = canonicalUrlRaw ? isSafeBlogUrl(canonicalUrlRaw, { allowRelative: false }).slice(0, 500) : '';
      const noindex = Boolean(body.noindex);
      const secondaryKeywords = normalizeTagsList(body.secondaryKeywords ?? body.secondary_keywords ?? []);

      const category = normalizeCategory(body.category);
      const ctaPreset = normalizeCtaPreset(body.ctaPreset || body.cta_preset, category);
      const slug = await ensureUniqueBlogSlug(supabaseRequest, env, body.slug || title);
      const rawHtml = String(body.contentHtml || body.content_html || '');
      const cleanHtml = sanitizeBlogHtml(rawHtml, { mode: renderMode });
      const metrics = extractTocAndMetrics(cleanHtml);

      const seoTitle = String(body.seoTitle || body.seo_title || title).trim().slice(0, 140);
      const plainSummary = stripHtmlToText(metrics.html);
      const autoExcerpt = plainSummary.length > 200 ? `${plainSummary.slice(0, 197).trim()}...` : plainSummary;
      const excerpt = String(body.excerpt || autoExcerpt).trim().slice(0, 400);
      const seoDescription = String(body.seoDescription || body.seo_description || excerpt)
        .trim()
        .slice(0, 320);
      const focusKeyword = String(body.focusKeyword || body.focus_keyword || '').trim().slice(0, 100);
      const rawCoverImageUrl = String(body.coverImageUrl || body.cover_image_url || '').trim();
      const coverImageUrl = rawCoverImageUrl ? isSafeBlogUrl(rawCoverImageUrl, { allowRelative: true }) : '';
      const coverImageAlt = String(body.coverImageAlt || body.cover_image_alt || '').trim().slice(0, 240);
      const tags = normalizeTagsList(body.tags);
      const faqJson = normalizeFaqList(body.faqJson || body.faq_json);
      const tldrSummary = String(body.tldrSummary ?? body.tldr_summary ?? '').trim().slice(0, 600);
      const giftFileJson = normalizeGiftFile(body.giftFile ?? body.gift_file_json);

      const authorDisplayName = String(
        body.authorDisplayName ||
          body.author_display_name ||
          session.displayAuthorName ||
          session.name ||
          'Ban biên tập Học Viện Khổng Tử Nhí'
      ).trim();
      const authorTitle = String(
        body.authorTitle ||
          body.author_title ||
          session.authorTitle ||
          'Ban biên tập Học Viện Khổng Tử Nhí'
      ).trim();

      const seoScore = computeServerSeoScore({
        title,
        seo_title: seoTitle,
        seo_description: seoDescription,
        focus_keyword: focusKeyword,
        slug,
        cover_image_url: coverImageUrl,
        cover_image_alt: coverImageAlt,
        content_html: metrics.html,
        word_count: metrics.wordCount,
      });

      let displayOrder = 100;
      if (finalStatus === 'published') {
        const minRes = await supabaseRequest(
          env,
          'ktn_blog_posts?select=display_order&order=display_order.asc&limit=1'
        ).catch(() => ({ ok: false, data: [] }));
        const currentMin = Number(minRes?.data?.[0]?.display_order);
        if (Number.isFinite(currentMin)) {
          displayOrder = Math.max(1, currentMin - 10);
        }
      }

      const nowIso = new Date().toISOString();
      const baseInsertPayload = {
        slug,
        source: 'ktn_studio',
        title,
        seo_title: seoTitle,
        seo_description: seoDescription,
        focus_keyword: focusKeyword,
        excerpt,
        cover_image_url: coverImageUrl,
        cover_image_alt: coverImageAlt,
        category,
        tags,
        tldr_summary: tldrSummary,
        gift_file_json: giftFileJson,
        content_json: body.contentJson || body.content_json || {},
        content_html: metrics.html,
        toc_json: metrics.toc,
        faq_json: faqJson,
        cta_preset: ctaPreset,
        author_email: actorEmail,
        author_display_name: authorDisplayName,
        author_title: authorTitle,
        status: finalStatus,
        featured: canManageBlog ? Boolean(body.featured) : false,
        display_order: displayOrder,
        word_count: metrics.wordCount,
        reading_time_minutes: metrics.readingTimeMinutes,
        seo_score: seoScore,
        published_at: finalStatus === 'published' ? nowIso : null,
        reviewed_by: finalStatus === 'published' && canManageBlog ? actorEmail : null,
        reviewed_at: finalStatus === 'published' && canManageBlog ? nowIso : null,
        created_at: nowIso,
        updated_at: nowIso,
        updated_by: actorEmail,
      };

      const extendedInsertPayload = {
        ...baseInsertPayload,
        render_mode: renderMode,
        custom_css: cleanCustomCss ? sanitizeStoredCustomCss(rawCustomCss) : '',
        layout_width: layoutWidth,
        scheduled_at: finalStatus === 'scheduled' ? scheduledAt : null,
        canonical_url: canonicalUrl,
        noindex,
        secondary_keywords: secondaryKeywords,
      };

      let insRes = await supabaseRequest(env, 'ktn_blog_posts', {
        method: 'POST',
        prefer: 'return=representation',
        body: extendedInsertPayload,
      }).catch(() => null);

      if (!insRes?.ok) {
        const legacySafePayload = {
          ...baseInsertPayload,
          status: finalStatus === 'scheduled' ? 'draft' : finalStatus,
        };
        insRes = await supabaseRequest(env, 'ktn_blog_posts', {
          method: 'POST',
          prefer: 'return=representation',
          body: legacySafePayload,
        });
      }
      if (!insRes?.ok || !Array.isArray(insRes.data) || !insRes.data[0]) {
        return jsonResponse({ ok: false, message: 'Không thể lưu bài viết mới.' }, 502);
      }

      const createdRow = insRes.data[0];
      if (finalStatus === 'published') {
        await purgeBlogEdgeCache(origin, createdRow.slug);
        const pingJob = pingIndexNowIfConfigured(supabaseRequest, env, origin, [
          `${origin}/blog/${encodeURIComponent(createdRow.slug)}`,
        ]);
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(pingJob);
      }

      return jsonResponse({ ok: true, post: cleanPostForResponse(createdRow) }, 201);
    }

    // Route phục hồi phiên bản bài viết: POST /api/ktn/blog/posts/:id/revisions/:revId/restore
    const restoreMatch = path.match(/^\/api\/ktn\/blog\/posts\/([^/]+)\/revisions\/([^/]+)\/restore$/);
    if (restoreMatch && request.method === 'POST') {
      const postId = decodeURIComponent(restoreMatch[1]);
      const revId = decodeURIComponent(restoreMatch[2]);
      const [postRes, revRes] = await Promise.all([
        supabaseRequest(env, `ktn_blog_posts?id=eq.${encodeURIComponent(postId)}&limit=1`),
        supabaseRequest(env, `ktn_blog_revisions?id=eq.${encodeURIComponent(revId)}&post_id=eq.${encodeURIComponent(postId)}&limit=1`),
      ]);
      const existing = postRes?.ok && Array.isArray(postRes.data) ? postRes.data[0] : null;
      const rev = revRes?.ok && Array.isArray(revRes.data) ? revRes.data[0] : null;
      if (!existing || !rev) {
        return jsonResponse({ ok: false, message: 'Không tìm thấy bài viết hoặc phiên bản cần khôi phục.' }, 404);
      }
      await savePostRevisionSnapshot(supabaseRequest, env, existing, actorEmail, `Trước khi khôi phục v${rev.version_num}`);
      const restoredMode = rev.render_mode === 'scoped_html' ? 'scoped_html' : 'editorial';
      const sanitizedRevHtml = sanitizeBlogHtml(rev.content_html || '', { mode: restoredMode });
      const sanitizedRevCss =
        restoredMode === 'scoped_html' && rev.custom_css
          ? stripStyleBreakout(sanitizeAndScopeCss(rev.custom_css, '.ktn-scoped-article') ? rev.custom_css : '')
          : '';
      const metrics = extractTocAndMetrics(sanitizedRevHtml);
      const nowIso = new Date().toISOString();
      const updRes = await supabaseRequest(env, `ktn_blog_posts?id=eq.${encodeURIComponent(postId)}`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          title: rev.title || existing.title,
          render_mode: restoredMode,
          content_html: metrics.html,
          toc_json: metrics.toc,
          custom_css: sanitizedRevCss,
          seo_title: rev.seo_title || existing.seo_title,
          seo_description: rev.seo_description || existing.seo_description,
          word_count: metrics.wordCount,
          reading_time_minutes: metrics.readingTimeMinutes,
          updated_at: nowIso,
          updated_by: actorEmail,
        },
      }).catch(() => null);
      if (!updRes?.ok || !updRes.data?.[0]) {
        return jsonResponse({ ok: false, message: 'Không thể khôi phục phiên bản.' }, 502);
      }
      await purgeBlogEdgeCache(origin, existing.slug);
      return jsonResponse({ ok: true, post: cleanPostForResponse(updRes.data[0]) });
    }

    // Các route thao tác trên 1 bài viết cụ thể (/api/ktn/blog/posts/:id...)
    const postIdMatch = path.match(
      /^\/api\/ktn\/blog\/posts\/([^/]+)(?:\/(review|pin|revisions|duplicate|preview-token))?$/
    );
    if (postIdMatch) {
      const postId = decodeURIComponent(postIdMatch[1]);
      const actionSuffix = postIdMatch[2] || '';

      const existingRes = await supabaseRequest(
        env,
        `ktn_blog_posts?id=eq.${encodeURIComponent(postId)}&limit=1`
      );
      if (!existingRes?.ok) {
        return jsonResponse({ ok: false, message: 'Không thể tải thông tin bài viết.' }, 502);
      }
      const existing = Array.isArray(existingRes.data) ? existingRes.data[0] : null;
      if (!existing) {
        return jsonResponse({ ok: false, error: 'POST_NOT_FOUND', message: 'Không tìm thấy bài viết.' }, 404);
      }

      // GET /api/ktn/blog/posts/:id
      if (!actionSuffix && request.method === 'GET') {
        return jsonResponse({ ok: true, post: cleanPostForResponse(existing) });
      }

      // GET /api/ktn/blog/posts/:id/revisions
      if (actionSuffix === 'revisions' && request.method === 'GET') {
        const revRes = await supabaseRequest(
          env,
          `ktn_blog_revisions?post_id=eq.${encodeURIComponent(postId)}&order=created_at.desc&limit=25`
        ).catch(() => ({ ok: false, data: [] }));
        const rows = revRes?.ok && Array.isArray(revRes.data) ? revRes.data : [];
        return jsonResponse({
          ok: true,
          revisions: rows.map((r) => ({
            id: r.id,
            postId: r.post_id,
            versionNum: Number(r.version_num || 1),
            title: r.title || '',
            renderMode: r.render_mode || 'editorial',
            savedBy: r.saved_by || '',
            note: r.note || '',
            createdAt: r.created_at || null,
          })),
        });
      }

      // POST /api/ktn/blog/posts/:id/duplicate
      if (actionSuffix === 'duplicate' && request.method === 'POST') {
        const dupTitle = `${existing.title} (Bản sao)`;
        const dupSlug = await ensureUniqueBlogSlug(supabaseRequest, env, `${existing.slug}-ban-sao`);
        const nowIso = new Date().toISOString();
        const dupPayload = {
          slug: dupSlug,
          source: 'ktn_studio',
          title: dupTitle,
          seo_title: dupTitle.slice(0, 140),
          seo_description: existing.seo_description || existing.excerpt || '',
          focus_keyword: existing.focus_keyword || '',
          excerpt: existing.excerpt || '',
          cover_image_url: existing.cover_image_url || '',
          cover_image_alt: existing.cover_image_alt || '',
          category: existing.category || 'tieng-trung-tre-em',
          tags: Array.isArray(existing.tags) ? existing.tags : [],
          tldr_summary: existing.tldr_summary || '',
          gift_file_json: existing.gift_file_json || null,
          content_json: existing.content_json || {},
          content_html: existing.content_html || '',
          toc_json: Array.isArray(existing.toc_json) ? existing.toc_json : [],
          faq_json: Array.isArray(existing.faq_json) ? existing.faq_json : [],
          cta_preset: existing.cta_preset || 'kids_chinese',
          author_email: actorEmail,
          author_display_name: existing.author_display_name || session.name || 'Ban biên tập KTN',
          author_title: existing.author_title || '',
          status: 'draft',
          featured: false,
          display_order: 1000,
          word_count: Number(existing.word_count || 0),
          reading_time_minutes: Number(existing.reading_time_minutes || 1),
          seo_score: Number(existing.seo_score || 0),
          render_mode: existing.render_mode || 'editorial',
          custom_css: existing.custom_css || '',
          layout_width: existing.layout_width || 'standard',
          created_at: nowIso,
          updated_at: nowIso,
          updated_by: actorEmail,
        };
        let dupRes = await supabaseRequest(env, 'ktn_blog_posts', {
          method: 'POST',
          prefer: 'return=representation',
          body: dupPayload,
        }).catch(() => null);
        if (!dupRes?.ok) {
          const { render_mode, custom_css, layout_width, ...baseDup } = dupPayload;
          dupRes = await supabaseRequest(env, 'ktn_blog_posts', {
            method: 'POST',
            prefer: 'return=representation',
            body: baseDup,
          });
        }
        if (!dupRes?.ok || !dupRes.data?.[0]) {
          return jsonResponse({ ok: false, message: 'Không thể nhân bản bài viết.' }, 502);
        }
        return jsonResponse({ ok: true, post: cleanPostForResponse(dupRes.data[0]) }, 201);
      }

      // POST /api/ktn/blog/posts/:id/preview-token
      if (actionSuffix === 'preview-token' && request.method === 'POST') {
        const token = existing.preview_token || `prv_${createNonceToken().slice(0, 20)}`;
        await supabaseRequest(env, `ktn_blog_posts?id=eq.${encodeURIComponent(postId)}`, {
          method: 'PATCH',
          body: { preview_token: token },
        }).catch(() => null);
        return jsonResponse({
          ok: true,
          token,
          previewUrl: `${origin}/blog/preview/${encodeURIComponent(token)}`,
        });
      }

      // POST /api/ktn/blog/posts/:id/review (Quản lý & Người viết bài)
      if (actionSuffix === 'review' && request.method === 'POST') {
        if (!canManageBlog) {
          return jsonResponse(
            {
              ok: false,
              error: 'ADMIN_ONLY',
              message: 'Chỉ Quản lý hoặc Người viết bài mới có quyền duyệt hoặc ẩn bài viết.',
            },
            403
          );
        }
        const body = await request.json().catch(() => ({}));
        const action = String(body.action || '').trim().toLowerCase();
        const reviewNote = String(body.reviewNote || body.review_note || '').trim().slice(0, 1000);
        const nowIso = new Date().toISOString();

        const patch = {
          reviewed_by: actorEmail,
          reviewed_at: nowIso,
          updated_at: nowIso,
          updated_by: actorEmail,
        };
        if (action === 'approve') {
          patch.status = 'published';
          patch.review_note = reviewNote || '';
          if (!existing.published_at) patch.published_at = nowIso;
          if (typeof body.featured === 'boolean') patch.featured = body.featured;
        } else if (action === 'request_revision') {
          if (!reviewNote) {
            return jsonResponse(
              { ok: false, message: 'Vui lòng nhập góp ý để người viết biết cần chỉnh sửa điểm nào.' },
              400
            );
          }
          patch.status = 'needs_revision';
          patch.review_note = reviewNote;
        } else if (action === 'archive') {
          patch.status = 'archived';
          if (reviewNote) patch.review_note = reviewNote;
        } else if (action === 'restore_draft') {
          patch.status = 'draft';
        } else {
          return jsonResponse({ ok: false, message: 'Thao tác duyệt bài không hợp lệ.' }, 400);
        }

        const patchRes = await supabaseRequest(
          env,
          `ktn_blog_posts?id=eq.${encodeURIComponent(postId)}`,
          {
            method: 'PATCH',
            prefer: 'return=representation',
            body: patch,
          }
        );
        if (!patchRes?.ok || !patchRes.data?.[0]) {
          return jsonResponse({ ok: false, message: 'Không thể cập nhật trạng thái bài viết.' }, 502);
        }

        await purgeBlogEdgeCache(origin, existing.slug);
        if (action === 'approve') {
          const pingJob = pingIndexNowIfConfigured(supabaseRequest, env, origin, [
            `${origin}/blog/${encodeURIComponent(existing.slug)}`,
          ]);
          if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(pingJob);
        }

        await recordAdminAuditLog(env, {
          actorEmail,
          actorName: session.name || actorEmail,
          actorRole: auditRole,
          actorTier: auditTier,
          action: `blog_${action}`,
          targetType: 'blog_post',
          targetId: postId,
          reason: `${action}: ${existing.title}`,
          metadata: { slug: existing.slug, action, reviewNote },
        }).catch(() => null);

        return jsonResponse({ ok: true, post: cleanPostForResponse(patchRes.data[0]) });
      }

      // PATCH /api/ktn/blog/posts/:id/pin (Quản lý & Người viết bài)
      if (actionSuffix === 'pin' && (request.method === 'PATCH' || request.method === 'POST')) {
        if (!canManageBlog) {
          return jsonResponse(
            { ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý hoặc Người viết bài mới được ghim bài nổi bật.' },
            403
          );
        }
        const body = await request.json().catch(() => ({}));
        const nextFeatured = typeof body.featured === 'boolean' ? body.featured : !existing.featured;
        const patchRes = await supabaseRequest(
          env,
          `ktn_blog_posts?id=eq.${encodeURIComponent(postId)}`,
          {
            method: 'PATCH',
            prefer: 'return=representation',
            body: {
              featured: nextFeatured,
              updated_at: new Date().toISOString(),
              updated_by: actorEmail,
            },
          }
        );
        if (!patchRes?.ok || !patchRes.data?.[0]) {
          return jsonResponse({ ok: false, message: 'Không thể cập nhật ghim bài.' }, 502);
        }
        await purgeBlogEdgeCache(origin, existing.slug);
        return jsonResponse({ ok: true, post: cleanPostForResponse(patchRes.data[0]) });
      }

      // PUT /api/ktn/blog/posts/:id
      if (!actionSuffix && request.method === 'PUT') {
        const body = await request.json().catch(() => ({}));
        const requestedStatus = String(body.status || existing.status || 'draft').trim().toLowerCase();

        const allowedAdminStatuses = new Set([
          'draft',
          'pending_review',
          'needs_revision',
          'scheduled',
          'published',
          'archived',
        ]);
        const finalStatus = canManageBlog
          ? allowedAdminStatuses.has(requestedStatus)
            ? requestedStatus
            : existing.status
          : requestedStatus;

        const title = String(body.title ?? existing.title).trim();
        if (!title) {
          return jsonResponse({ ok: false, message: 'Tiêu đề bài viết không được để trống.' }, 400);
        }

        const renderMode =
          body.renderMode !== undefined || body.render_mode !== undefined
            ? (body.renderMode === 'scoped_html' || body.render_mode === 'scoped_html' ? 'scoped_html' : 'editorial')
            : existing.render_mode || 'editorial';
        const layoutWidth =
          body.layoutWidth !== undefined || body.layout_width !== undefined
            ? (body.layoutWidth === 'wide' || body.layout_width === 'wide' ? 'wide' : 'standard')
            : existing.layout_width || 'standard';
        const rawCustomCss =
          body.customCss !== undefined || body.custom_css !== undefined
            ? String(body.customCss ?? body.custom_css ?? '').slice(0, 60000)
            : String(existing.custom_css || '');
        const cleanCustomCss = renderMode === 'scoped_html' && rawCustomCss ? sanitizeAndScopeCss(rawCustomCss, '.ktn-scoped-article') : '';
        const scheduledAtRaw = body.scheduledAt !== undefined || body.scheduled_at !== undefined
          ? (body.scheduledAt ?? body.scheduled_at)
          : existing.scheduled_at;
        const scheduledAt =
          finalStatus === 'scheduled' && scheduledAtRaw && !Number.isNaN(Date.parse(String(scheduledAtRaw)))
            ? new Date(String(scheduledAtRaw)).toISOString()
            : null;
        const canonicalUrlRaw =
          body.canonicalUrl !== undefined || body.canonical_url !== undefined
            ? String(body.canonicalUrl ?? body.canonical_url ?? '').trim()
            : String(existing.canonical_url || '');
        const canonicalUrl = canonicalUrlRaw ? isSafeBlogUrl(canonicalUrlRaw, { allowRelative: false }).slice(0, 500) : '';
        const noindex = body.noindex !== undefined ? Boolean(body.noindex) : Boolean(existing.noindex);
        const secondaryKeywords =
          body.secondaryKeywords !== undefined || body.secondary_keywords !== undefined
            ? normalizeTagsList(body.secondaryKeywords ?? body.secondary_keywords)
            : normalizeTagsList(existing.secondary_keywords);

        const category = normalizeCategory(body.category ?? existing.category);
        const ctaPreset = normalizeCtaPreset(body.ctaPreset ?? body.cta_preset ?? existing.cta_preset, category);

        const desiredSlugRaw = body.slug !== undefined ? body.slug : existing.slug;
        const nextSlug = await ensureUniqueBlogSlug(supabaseRequest, env, desiredSlugRaw || title, postId);

        // Nếu bài đã từng xuất bản bị đổi đường dẫn -> lưu redirect 301 từ đường dẫn cũ
        if ((existing.status === 'published' || Boolean(existing.published_at)) && existing.slug && nextSlug !== existing.slug) {
          await supabaseRequest(env, 'ktn_blog_slug_redirects', {
            method: 'POST',
            prefer: 'resolution=merge-duplicates',
            body: {
              old_slug: existing.slug,
              post_id: postId,
              created_at: new Date().toISOString(),
            },
          }).catch(() => null);
        }

        const rawHtml =
          body.contentHtml !== undefined || body.content_html !== undefined
            ? String(body.contentHtml ?? body.content_html ?? '')
            : existing.content_html || '';
        const cleanHtml = sanitizeBlogHtml(rawHtml, { mode: renderMode });
        const metrics = extractTocAndMetrics(cleanHtml);

        // Tự động lưu bản sao phiên bản trước khi ghi đè nếu nội dung/tiêu đề thay đổi
        if (rawHtml !== existing.content_html || title !== existing.title || rawCustomCss !== (existing.custom_css || '')) {
          await savePostRevisionSnapshot(
            supabaseRequest,
            env,
            existing,
            actorEmail,
            String(body.revisionNote || 'Tự lưu trước khi cập nhật')
          );
        }

        const seoTitle = String(body.seoTitle ?? body.seo_title ?? existing.seo_title ?? title)
          .trim()
          .slice(0, 140);
        const plainSummary = stripHtmlToText(metrics.html);
        const autoExcerpt = plainSummary.length > 200 ? `${plainSummary.slice(0, 197).trim()}...` : plainSummary;
        const excerpt = String(body.excerpt ?? existing.excerpt ?? autoExcerpt).trim().slice(0, 400);
        const seoDescription = String(
          body.seoDescription ?? body.seo_description ?? existing.seo_description ?? excerpt
        )
          .trim()
          .slice(0, 320);
        const focusKeyword = String(body.focusKeyword ?? body.focus_keyword ?? existing.focus_keyword ?? '')
          .trim()
          .slice(0, 100);
        const rawCoverImageUrl = String(body.coverImageUrl ?? body.cover_image_url ?? existing.cover_image_url ?? '').trim();
        const coverImageUrl = rawCoverImageUrl ? isSafeBlogUrl(rawCoverImageUrl, { allowRelative: true }) : '';
        const coverImageAlt = String(body.coverImageAlt ?? body.cover_image_alt ?? existing.cover_image_alt ?? '')
          .trim()
          .slice(0, 240);
        const tags =
          body.tags !== undefined ? normalizeTagsList(body.tags) : normalizeTagsList(existing.tags);
        const faqJson =
          body.faqJson !== undefined || body.faq_json !== undefined
            ? normalizeFaqList(body.faqJson ?? body.faq_json)
            : normalizeFaqList(existing.faq_json);
        const tldrSummary = String(
          body.tldrSummary ?? body.tldr_summary ?? existing.tldr_summary ?? ''
        )
          .trim()
          .slice(0, 600);
        const giftFileJson =
          body.giftFile !== undefined || body.gift_file_json !== undefined
            ? normalizeGiftFile(body.giftFile ?? body.gift_file_json)
            : normalizeGiftFile(existing.gift_file_json);

        const authorDisplayName = String(
          body.authorDisplayName ?? body.author_display_name ?? existing.author_display_name ?? session.name
        ).trim();
        const authorTitle = String(
          body.authorTitle ?? body.author_title ?? existing.author_title ?? ''
        ).trim();

        const seoScore = computeServerSeoScore({
          title,
          seo_title: seoTitle,
          seo_description: seoDescription,
          focus_keyword: focusKeyword,
          slug: nextSlug,
          cover_image_url: coverImageUrl,
          cover_image_alt: coverImageAlt,
          content_html: metrics.html,
          word_count: metrics.wordCount,
        });

        const nowIso = new Date().toISOString();
        const baseUpdatePayload = {
          slug: nextSlug,
          title,
          seo_title: seoTitle,
          seo_description: seoDescription,
          focus_keyword: focusKeyword,
          excerpt,
          cover_image_url: coverImageUrl,
          cover_image_alt: coverImageAlt,
          category,
          tags,
          tldr_summary: tldrSummary,
          gift_file_json: giftFileJson,
          content_json:
            body.contentJson !== undefined || body.content_json !== undefined
              ? body.contentJson ?? body.content_json ?? {}
              : existing.content_json || {},
          content_html: metrics.html,
          toc_json: metrics.toc,
          faq_json: faqJson,
          cta_preset: ctaPreset,
          author_display_name: authorDisplayName,
          author_title: authorTitle,
          status: finalStatus,
          ...(canManageBlog && typeof body.featured === 'boolean' ? { featured: body.featured } : {}),
          ...(finalStatus === 'published' && !existing.published_at ? { published_at: nowIso } : {}),
          ...(finalStatus === 'published' && canManageBlog ? { reviewed_by: actorEmail, reviewed_at: nowIso } : {}),
          word_count: metrics.wordCount,
          reading_time_minutes: metrics.readingTimeMinutes,
          seo_score: seoScore,
          updated_at: nowIso,
          updated_by: actorEmail,
        };

        const extendedUpdatePayload = {
          ...baseUpdatePayload,
          render_mode: renderMode,
          custom_css: cleanCustomCss ? sanitizeStoredCustomCss(rawCustomCss) : '',
          layout_width: layoutWidth,
          scheduled_at: scheduledAt,
          canonical_url: canonicalUrl,
          noindex,
          secondary_keywords: secondaryKeywords,
        };

        let updRes = await supabaseRequest(
          env,
          `ktn_blog_posts?id=eq.${encodeURIComponent(postId)}`,
          {
            method: 'PATCH',
            prefer: 'return=representation',
            body: extendedUpdatePayload,
          }
        ).catch(() => null);

        if (!updRes?.ok) {
          const legacyUpdatePayload = {
            ...baseUpdatePayload,
            status: finalStatus === 'scheduled' ? existing.status || 'draft' : finalStatus,
          };
          updRes = await supabaseRequest(
            env,
            `ktn_blog_posts?id=eq.${encodeURIComponent(postId)}`,
            {
              method: 'PATCH',
              prefer: 'return=representation',
              body: legacyUpdatePayload,
            }
          );
        }

        if (!updRes?.ok || !updRes.data?.[0]) {
          return jsonResponse({ ok: false, message: 'Không thể cập nhật bài viết.' }, 502);
        }

        const updatedRow = updRes.data[0];
        await purgeBlogEdgeCache(origin, [existing.slug, updatedRow.slug]);
        if (finalStatus === 'published') {
          const pingJob = pingIndexNowIfConfigured(supabaseRequest, env, origin, [
            `${origin}/blog/${encodeURIComponent(updatedRow.slug)}`,
          ]);
          if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(pingJob);
        }

        return jsonResponse({ ok: true, post: cleanPostForResponse(updatedRow) });
      }

      // DELETE /api/ktn/blog/posts/:id
      if (!actionSuffix && request.method === 'DELETE') {
        const delRes = await supabaseRequest(
          env,
          `ktn_blog_posts?id=eq.${encodeURIComponent(postId)}`,
          { method: 'DELETE' }
        );
        if (!delRes?.ok) {
          return jsonResponse({ ok: false, message: 'Không thể xóa bài viết.' }, 502);
        }
        await purgeBlogEdgeCache(origin, existing.slug);
        if (canManageBlog) {
          await recordAdminAuditLog(env, {
            actorEmail,
            actorName: session.name || actorEmail,
            actorRole: auditRole,
            actorTier: auditTier,
            action: 'blog_deleted',
            targetType: 'blog_post',
            targetId: postId,
            reason: `Xóa bài viết: ${existing.title}`,
            metadata: { slug: existing.slug },
          }).catch(() => null);
        }
        return jsonResponse({ ok: true, deletedId: postId });
      }
    }
  }

  return jsonResponse({ ok: false, error: 'NOT_FOUND', message: 'Endpoint bài viết không tồn tại.' }, 404);
}
