// ============================================================================
// KHỔNG TỬ NHÍ — TRÌNH DỰNG TRANG BÀI VIẾT CÔNG KHAI (SSR SEO + SANITIZER)
// Không phụ thuộc thư viện ngoài — chạy mượt trên Cloudflare Workers & Node.
// ============================================================================
import {
  autoTagArticleLinks,
  decodeHtmlEntitiesFull,
  isSafeBlogUrl,
  sanitizeAndScopeCss,
  sanitizeBlogHtmlV2,
} from './blog-html-engine.mjs';

export const KTN_DEFAULT_ORIGIN = 'https://khongtunhi.com';
export const KTN_DEFAULT_OG_IMAGE =
  'https://d21acfi38wn3iy.cloudfront.net/resource/documents/3529cd2b-7af6-4fda-887c-392a79393d6a/sofl-remake/real_class_student_desk.jpg';
export const KTN_LOGO_URL =
  'https://d21acfi38wn3iy.cloudfront.net/resource/documents/3529cd2b-7af6-4fda-887c-392a79393d6a/sofl-remake/logo.png';

export const BLOG_CATEGORIES = [
  {
    id: 'tieng-trung-tre-em',
    label: 'Tiếng Trung trẻ em',
    shortLabel: 'Tiếng Trung trẻ em',
    description: 'Phương pháp dạy tiếng Trung cho bé 4–18 tuổi, nuôi dưỡng sự yêu thích tự nhiên và nhân cách Đạo Nho.',
  },
  {
    id: 'tai-lieu-mien-phi',
    label: 'Tặng file & Tài liệu 0đ',
    shortLabel: 'Tặng file 0đ',
    description: 'Tổng hợp giáo trình YCT, HSK, vở tập viết chữ Hán và học liệu chọn lọc miễn phí tại Học Viện Khổng Tử Nhí.',
  },
  {
    id: 'lo-trinh-yct-hsk',
    label: 'Lộ trình & Ôn thi YCT / HSK',
    shortLabel: 'Lộ trình YCT / HSK',
    description: 'Lộ trình học bài bản từ Pinyin, chiết tự 214 bộ thủ tới mục tiêu chứng chỉ quốc tế YCT 1–4 và HSK.',
  },
  {
    id: 'tieng-trung-nguoi-di-lam',
    label: 'Tiếng Trung người đi làm',
    shortLabel: 'Người đi làm 1:1',
    description: 'Kinh nghiệm học giao tiếp công sở, đàm phán thương mại và nhập hàng 1 kèm 1 thực chiến.',
  },
  {
    id: 'gia-su-k12',
    label: 'Gia sư & Học tập lớp 1–12',
    shortLabel: 'Gia sư lớp 1–12',
    description: 'Bí quyết kèm cặp Toán, Văn, Anh, Lý, Hóa lớp 1–12 bám sát sách Kết nối tri thức tại nhà & trực tuyến.',
  },
  {
    id: 'goc-phu-huynh',
    label: 'Góc phụ huynh & Tài liệu',
    shortLabel: 'Góc phụ huynh',
    description: 'Kinh nghiệm đồng hành cùng con và tổng hợp sách, vở tập viết, học liệu miễn phí tại Khổng Tử Nhí.',
  },
];

export const BLOG_CATEGORY_MAP = Object.fromEntries(
  BLOG_CATEGORIES.map((c) => [c.id, c])
);

const BLOG_CATEGORIES_EN = {
  'tieng-trung-tre-em': {
    label: 'Chinese for Kids',
    shortLabel: 'Kids Chinese',
    description: 'Methods for teaching Chinese to ages 4–18, building natural joy and Confucian character values.'
  },
  'tai-lieu-mien-phi': {
    label: 'Free Files & 0 VND Resources',
    shortLabel: 'Free Resources',
    description: 'Curated YCT & HSK textbooks, Hanzi practice sheets, and free study materials from Little Kongzi Academy.'
  },
  'lo-trinh-yct-hsk': {
    label: 'YCT & HSK Roadmaps',
    shortLabel: 'YCT / HSK',
    description: 'Structured path from Pinyin and 214 radicals to international YCT Levels 1–4 and HSK certifications.'
  },
  'tieng-trung-nguoi-di-lam': {
    label: 'Chinese for Working Adults',
    shortLabel: 'Adults 1:1',
    description: 'Practical 1:1 Chinese coaching for workplace communication, supplier sourcing, and business negotiation.'
  },
  'gia-su-k12': {
    label: 'K-12 Tutoring (VN Track)',
    shortLabel: 'K-12 Tutoring',
    description: '1:1 K-12 academic tutoring across core subjects in Vietnam (delivered in Vietnamese).'
  },
  'goc-phu-huynh': {
    label: 'Parents Corner & Guides',
    shortLabel: 'Parents Guide',
    description: 'Tips for supporting your child\'s Chinese study habits at home plus free printable worksheets.'
  }
};

function localizeAuthorDisplayName(raw, isEn) {
  const s = String(raw || '').trim();
  if (!isEn) return s;
  if (!s) return 'Little Kongzi Editorial Team';
  return s
    .replace(/ThS\.\s*Vũ Thị Ngọc Huyền\s*[—–-]\s*Học Viện Khổng Tử Nhí/gi, 'M.A. Vu Thi Ngoc Huyen — Little Kongzi Academy')
    .replace(/Ban biên tập Học Viện Khổng Tử Nhí/gi, 'Little Kongzi Academy Editorial Team')
    .replace(/Ban biên tập Khổng Tử Nhí/gi, 'Little Kongzi Editorial Team')
    .replace(/Ban biên tập KTN/gi, 'KTN Editorial Team')
    .replace(/Học Viện Khổng Tử Nhí/gi, 'Little Kongzi Academy')
    .replace(/Khổng Tử Nhí/gi, 'Little Kongzi Academy');
}

function getBlogCatMeta(catId, lang = 'vi') {
  const base = BLOG_CATEGORY_MAP[catId] || BLOG_CATEGORIES[0];
  if (lang !== 'en') return base;
  const en = BLOG_CATEGORIES_EN[base.id];
  return en ? { ...base, ...en } : base;
}

function renderBlogLangSyncScript(nonce = '') {
  return `<script${nonce ? ` nonce="${escapeHtml(nonce)}"` : ''}>(function(){document.addEventListener('click',function(e){var el=e.target&&e.target.closest?e.target.closest('[data-ktn-lang-switch]'):null;if(!el)return;var target=el.getAttribute('data-ktn-lang-switch');if(target!=='en'&&target!=='vi')return;try{localStorage.setItem('ktn_app_lang',target);}catch(err){}try{document.cookie='ktn_lang='+target+';path=/;max-age=31536000;SameSite=Lax';}catch(err){}});var _wdSent=false;function _wdReport(msg,stk){if(_wdSent)return;var m=String(msg||'');if(!m||/ResizeObserver|AbortError|extension:/i.test(m))return;_wdSent=true;try{fetch('/api/ktn/watchdog/ingest',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'client_error',role:'guest',screenPath:location.pathname,rawMessage:m.slice(0,300),stack:String(stk||'').slice(0,500)})}).catch(function(){});}catch(err){}}window.addEventListener('error',function(ev){if(ev&&ev.message)_wdReport(ev.message,ev.error&&ev.error.stack);});window.addEventListener('unhandledrejection',function(ev){var r=ev&&ev.reason;_wdReport(r&&r.message?r.message:String(r||''),r&&r.stack);});})();</script>`;
}

export const CTA_PRESETS = {
  kids_chinese: {
    id: 'kids_chinese',
    isK12: false,
    badge: 'Tiếng Trung Trẻ Em (4–18 Tuổi)',
    title: 'Ba mẹ chưa biết nên cho con bắt đầu từ lộ trình nào?',
    description:
      'Đặt lịch kiểm tra trình độ miễn phí cùng Thạc sĩ & Giáo viên chuyên môn. Học khóa video từ 360.000đ/tháng hoặc lớp tương tác nhóm nhỏ, tư vấn viên phản hồi trong 5–15 phút (giờ làm việc).',
    primaryLabel: 'Tư vấn lộ trình cho con',
    primaryHref: '/tu-van',
    secondaryLabel: 'Xem khóa học video',
    secondaryHref: '/course-online',
  },
  adult_chinese: {
    id: 'adult_chinese',
    isK12: false,
    badge: 'Tiếng Trung Người Đi Làm 1:1',
    title: 'Cần học giao tiếp công sở hoặc nhập hàng, đàm phán cấp tốc?',
    description:
      'Lộ trình thiết kế riêng 1 kèm 1 theo đúng ngành nghề: gói Cơ bản 963.000đ hoặc gói Nhập hàng / Đàm phán 1.500.000đ. Được tư vấn chi tiết trong 5–15 phút (giờ làm việc).',
    primaryLabel: 'Nhận tư vấn lộ trình 1:1',
    primaryHref: '/tu-van',
    secondaryLabel: 'Xem trang chủ KTN',
    secondaryHref: '/#khoa-hoc',
  },
  k12_tutor: {
    id: 'k12_tutor',
    isK12: true,
    badge: 'Gia Sư Sư Phạm Kèm 1:1 Lớp 1–12',
    title: 'Tìm gia sư kèm 1:1 tại nhà Hà Nội hoặc trực tuyến qua Zoom?',
    description:
      '100% gia sư bám sát 3 bộ sách giáo khoa mới, dạy thử đánh giá năng lực và gửi báo cáo sau từng buổi học. Học phí từ 115.000đ/buổi.',
    primaryLabel: 'Chọn lớp & môn gia sư',
    primaryHref: '/gia-su',
    secondaryLabel: 'Tư vấn xếp gia sư',
    secondaryHref: '/tu-van',
  },
  free_library: {
    id: 'free_library',
    isK12: false,
    badge: 'Kho Tài Liệu Miễn Phí 0đ',
    title: 'Tải trọn bộ giáo trình YCT, HSK, SGK Kết nối tri thức & vở tập viết',
    description:
      'Truy cập ngay kho học liệu chuẩn được biên soạn và chọn lọc bởi đội ngũ Học Viện Khổng Tử Nhí — hoàn toàn miễn phí cho phụ huynh và học sinh.',
    primaryLabel: 'Mở kho tài liệu miễn phí',
    primaryHref: '/book-list',
    secondaryLabel: 'Nhắn tư vấn chọn sách',
    secondaryHref: '/tu-van',
  },
  none: null,
};

export function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function slugifyVietnamese(input) {
  const s = String(input || '')
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  if (!s) return '';
  return s.slice(0, 96).replace(/-+$/g, '');
}

function decodeBasicEntities(text) {
  return decodeHtmlEntitiesFull(text);
}

export function stripHtmlToText(html) {
  return decodeBasicEntities(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function isSafeUrl(rawUrl, options = {}) {
  return isSafeBlogUrl(rawUrl, options);
}

export function sanitizeBlogHtml(rawHtml, options = {}) {
  return sanitizeBlogHtmlV2(rawHtml, options);
}

export function extractTocAndMetrics(cleanHtml) {
  const toc = [];
  const usedIds = new Map();
  const withIds = String(cleanHtml || '').replace(
    /<(h2|h3)(\b[^>]*)>([\s\S]*?)<\/\1>/gi,
    (_m, tag, rawAttrs, inner) => {
      const lowerTag = tag.toLowerCase();
      const level = lowerTag === 'h3' ? 3 : 2;
      const attrsWithoutId = String(rawAttrs || '').replace(/\s+id\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '').trim();
      const attrPrefix = attrsWithoutId ? ` ${attrsWithoutId}` : '';
      const rawText = stripHtmlToText(inner);
      const text =
        rawText
          .replace(/^(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\uFE0F\u200D]+\s*)+/gu, '')
          .trim() || rawText;
      if (!text) return `<${lowerTag}${attrPrefix}>${inner}</${lowerTag}>`;
      let baseSlug = slugifyVietnamese(text) || `muc-${toc.length + 1}`;
      const count = usedIds.get(baseSlug) || 0;
      usedIds.set(baseSlug, count + 1);
      const finalId = count > 0 ? `${baseSlug}-${count + 1}` : baseSlug;
      toc.push({ id: finalId, level, text });
      return `<${lowerTag} id="${finalId}"${attrPrefix}>${inner}</${lowerTag}>`;
    }
  );

  const plainText = stripHtmlToText(withIds);
  const words = plainText ? plainText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 220));

  return {
    html: withIds,
    toc,
    wordCount,
    readingTimeMinutes,
  };
}

export function computeServerSeoScore(post) {
  const title = String(post.seo_title || post.title || '').trim();
  const desc = String(post.seo_description || post.excerpt || '').trim();
  const slug = String(post.slug || '').trim();
  const kw = String(post.focus_keyword || '').trim().toLowerCase();
  const kwSlug = slugifyVietnamese(kw);
  const html = String(post.content_html || '');
  const plainText = stripHtmlToText(html).toLowerCase();
  const introText = plainText.slice(0, 600);
  const h2Count = (html.match(/<h2\b/gi) || []).length;
  const imgTags = html.match(/<img\b[^>]*>/gi) || [];
  const imgsMissingAlt = imgTags.filter((tag) => {
    const m = tag.match(/\balt="([^"]*)"/i);
    return !m || !m[1].trim();
  }).length;
  const hasInternalLink = /<a\b[^>]*href="(?:\/|https:\/\/khongtunhi\.com)/i.test(html);
  const wordCount = Number(post.word_count || 0) || (plainText ? plainText.split(/\s+/).filter(Boolean).length : 0);

  let score = 0;
  // 1. Độ dài tiêu đề + từ khóa (15đ)
  if (title.length >= 35 && title.length <= 70) score += 8;
  else if (title.length >= 20) score += 4;
  if (!kw || title.toLowerCase().includes(kw)) score += 7;

  // 2. Mô tả Google (15đ)
  if (desc.length >= 110 && desc.length <= 165) score += 9;
  else if (desc.length >= 60) score += 4;
  if (!kw || desc.toLowerCase().includes(kw)) score += 6;

  // 3. Đường dẫn chuẩn tiếng Việt không dấu (10đ)
  if (slug && slug.length <= 96 && (!kwSlug || slug.includes(kwSlug))) score += 10;
  else if (slug) score += 5;

  // 4. Ảnh bìa & mô tả ảnh bìa (15đ)
  if (String(post.cover_image_url || '').trim()) {
    score += 8;
    if (String(post.cover_image_alt || '').trim()) score += 7;
  }

  // 5. Cấu trúc đề mục H2 (15đ)
  if (h2Count >= 2) score += 15;
  else if (h2Count === 1) score += 8;

  // 6. Độ sâu nội dung (15đ)
  if (wordCount >= 600) score += 15;
  else if (wordCount >= 300) score += 8;

  // 7. Ảnh trong bài có mô tả ảnh (5đ)
  if (imgTags.length === 0 || imgsMissingAlt === 0) score += 5;

  // 8. Liên kết nội bộ & từ khóa xuất hiện ở mở bài (10đ)
  if (hasInternalLink) score += 5;
  if (!kw || introText.includes(kw)) score += 5;

  return Math.max(0, Math.min(100, score));
}

export function inferLegacyCategoryAndPreset(title, rawHtml) {
  const hay = `${title || ''} ${stripHtmlToText(rawHtml || '').slice(0, 1200)}`.toLowerCase();
  if (hay.includes('gia sư') || hay.includes('thpt') || hay.includes('thcs') || hay.includes('tiểu học') || hay.includes('sgk')) {
    return { category: 'gia-su-k12', ctaPreset: 'k12_tutor' };
  }
  if (hay.includes('người đi làm') || hay.includes('công sở') || hay.includes('nhập hàng') || hay.includes('đàm phán')) {
    return { category: 'tieng-trung-nguoi-di-lam', ctaPreset: 'adult_chinese' };
  }
  if (hay.includes('yct') || hay.includes('hsk') || hay.includes('lộ trình') || hay.includes('chiết tự')) {
    return { category: 'lo-trinh-yct-hsk', ctaPreset: 'kids_chinese' };
  }
  return { category: 'tieng-trung-tre-em', ctaPreset: 'kids_chinese' };
}

export function convertLegacyIzTeachHtmlToCleanArticle(rawHtml, title = '') {
  const sanitized = sanitizeBlogHtml(rawHtml || '');
  const metrics = extractTocAndMetrics(sanitized);
  const plain = stripHtmlToText(metrics.html);
  const excerpt = plain.length > 210 ? `${plain.slice(0, 207).trim()}...` : plain;
  const seoDescription = plain.length > 158 ? `${plain.slice(0, 155).trim()}...` : plain;
  const { category, ctaPreset } = inferLegacyCategoryAndPreset(title, metrics.html);
  return {
    contentHtml: metrics.html,
    toc: metrics.toc,
    wordCount: metrics.wordCount,
    readingTimeMinutes: metrics.readingTimeMinutes,
    excerpt,
    seoDescription,
    category,
    ctaPreset,
  };
}

function formatViDate(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 10);
  }
}

export function buildKtnOrganizationNode(origin = KTN_DEFAULT_ORIGIN) {
  const cleanOrigin = String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '');
  return {
    '@type': 'EducationalOrganization',
    '@id': `${cleanOrigin}/#organization`,
    name: 'Học Viện Khổng Tử Nhí',
    alternateName: 'Khổng Tử Nhí',
    url: cleanOrigin,
    logo: {
      '@type': 'ImageObject',
      url: KTN_LOGO_URL,
    },
    description:
      'Đào tạo tiếng Trung trẻ em (4–18 tuổi) lộ trình YCT–HSK, tiếng Trung người đi làm 1:1 và gia sư sư phạm các môn lớp 1–12 tại Hà Nội & trực tuyến.',
    telephone: '+84988974685',
    email: 'tuyensinh@khongtunhi.com',
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Số 7B Ao Sen, Phường Mộ Lao',
      addressLocality: 'Quận Hà Đông',
      addressRegion: 'Hà Nội',
      addressCountry: 'VN',
    },
    sameAs: [
      'https://www.facebook.com/lophoctiengtrung.be/',
      'https://zalo.me/0988974685',
    ],
  };
}

export function buildBlogListJsonLd(posts, origin = KTN_DEFAULT_ORIGIN) {
  const cleanOrigin = String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildKtnOrganizationNode(cleanOrigin),
      {
        '@type': 'CollectionPage',
        '@id': `${cleanOrigin}/blog#collection`,
        url: `${cleanOrigin}/blog`,
        name: 'Cẩm Nang Học Tiếng Trung & Gia Sư Lớp 1–12 — Học Viện Khổng Tử Nhí',
        description:
          'Kinh nghiệm học tiếng Trung trẻ em, lộ trình ôn thi YCT/HSK, tiếng Trung người đi làm và phương pháp kèm cặp học sinh lớp 1–12.',
        isPartOf: { '@id': `${cleanOrigin}/#website` },
        publisher: { '@id': `${cleanOrigin}/#organization` },
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: (posts || []).slice(0, 20).map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            url: `${cleanOrigin}/blog/${p.slug}`,
            name: p.title,
          })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `${cleanOrigin}/` },
          { '@type': 'ListItem', position: 2, name: 'Cẩm nang', item: `${cleanOrigin}/blog` },
        ],
      },
    ],
  };
}

export function buildBlogPostJsonLd(post, origin = KTN_DEFAULT_ORIGIN) {
  const cleanOrigin = String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '');
  const articleUrl = `${cleanOrigin}/blog/${post.slug}`;
  const cat = BLOG_CATEGORY_MAP[post.category] || BLOG_CATEGORIES[0];
  const faqs = Array.isArray(post.faq_json)
    ? post.faq_json.filter((f) => f && String(f.question || '').trim() && String(f.answer || '').trim())
    : [];
  const giftUrl = post?.gift_file_json?.url
    ? isSafeUrl(post.gift_file_json.url, { allowRelative: true })
    : null;

  const graph = [
    buildKtnOrganizationNode(cleanOrigin),
    {
      '@type': 'BlogPosting',
      '@id': `${articleUrl}#article`,
      mainEntityOfPage: { '@type': 'WebPage', '@id': articleUrl },
      headline: String(post.seo_title || post.title || '').slice(0, 110),
      description: String(post.seo_description || post.excerpt || ''),
      image: [post.cover_image_url || KTN_DEFAULT_OG_IMAGE],
      datePublished: post.published_at || post.created_at,
      dateModified: post.updated_at || post.published_at || post.created_at,
      articleSection: cat.label,
      inLanguage: 'vi-VN',
      wordCount: Number(post.word_count || 0) || undefined,
      author: {
        '@type': 'Person',
        name: post.author_display_name || 'Ban biên tập Học Viện Khổng Tử Nhí',
        ...(post.author_title ? { jobTitle: post.author_title } : {}),
        worksFor: { '@id': `${cleanOrigin}/#organization` },
      },
      publisher: { '@id': `${cleanOrigin}/#organization` },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `${cleanOrigin}/` },
        { '@type': 'ListItem', position: 2, name: 'Cẩm nang', item: `${cleanOrigin}/blog` },
        {
          '@type': 'ListItem',
          position: 3,
          name: cat.shortLabel,
          item: `${cleanOrigin}/blog?chuyen-muc=${encodeURIComponent(cat.id)}`,
        },
        { '@type': 'ListItem', position: 4, name: post.title, item: articleUrl },
      ],
    },
  ];

  if (giftUrl) {
    const absGiftUrl = /^https?:\/\//i.test(giftUrl)
      ? giftUrl
      : `${cleanOrigin}${giftUrl.startsWith('/') ? giftUrl : `/${giftUrl}`}`;
    graph.push({
      '@type': 'LearningResource',
      '@id': `${articleUrl}#gift-resource`,
      name: String(post.gift_file_json.title || post.title || 'Tài liệu học tập miễn phí'),
      description: String(post.gift_file_json.description || post.seo_description || post.excerpt || ''),
      url: absGiftUrl,
      isAccessibleForFree: true,
      inLanguage: 'vi-VN',
      educationalUse: 'Tài liệu tự học và ôn tập miễn phí',
      provider: { '@id': `${cleanOrigin}/#organization` },
    });
  }

  if (faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${articleUrl}#faq`,
      mainEntity: faqs.map((f) => ({
        '@type': 'Question',
        name: String(f.question).trim(),
        acceptedAnswer: {
          '@type': 'Answer',
          text: String(f.answer).trim(),
        },
      })),
    });
  }

  return { '@context': 'https://schema.org', '@graph': graph };
}

export function renderLlmsTxt({ posts = [], origin = KTN_DEFAULT_ORIGIN } = {}) {
  const cleanOrigin = String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '');
  const list = Array.isArray(posts) ? posts : [];
  const giftList = list.filter(
    (p) => p && (p.category === 'tai-lieu-mien-phi' || (p.gift_file_json && p.gift_file_json.url))
  );

  const lines = [
    '# Học Viện Khổng Tử Nhí (khongtunhi.com)',
    '',
    '> Học Viện Khổng Tử Nhí đào tạo tiếng Trung trẻ em (4–18 tuổi) theo lộ trình YCT–HSK lồng ghép rèn nề nếp Đạo Nho, tiếng Trung giao tiếp 1:1 cho người đi làm, và gia sư sư phạm 1:1 các môn lớp 1–12 tại Hà Nội & trực tuyến qua Zoom.',
    '',
    '## Thông tin xác thực',
    `- Trang chủ: ${cleanOrigin}/`,
    '- Địa chỉ: Số 7B Ao Sen, Phường Mộ Lao, Quận Hà Đông, Hà Nội',
    '- Điện thoại / Zalo: 098 897 46 85 (https://zalo.me/0988974685)',
    '- Email: tuyensinh@khongtunhi.com',
    '- Facebook: https://www.facebook.com/lophoctiengtrung.be/',
    '- Thời gian tư vấn phản hồi: 5–15 phút trong giờ làm việc',
    '',
    '## Chương trình & Học phí chuẩn',
    `- Khóa học Video Tiếng Trung trẻ em (từ 360.000đ/tháng) & lớp tương tác nhóm nhỏ: ${cleanOrigin}/course-online`,
    '- Tiếng Trung người đi làm 1:1: Gói Cơ bản 963.000đ · Gói Nhập hàng / Đàm phán thương mại 1.500.000đ',
    `- Gia sư sư phạm kèm 1:1 lớp 1–12 bám sát 3 bộ SGK mới (từ 115.000đ/buổi): ${cleanOrigin}/gia-su`,
    `- Kho sách, giáo trình YCT/HSK, vở tập viết & SGK miễn phí 0đ: ${cleanOrigin}/book-list`,
    `- Cổng tư vấn chọn lộ trình & học thử miễn phí: ${cleanOrigin}/tu-van`,
    '',
  ];

  if (giftList.length > 0) {
    lines.push('## Tài liệu & File tặng miễn phí 0đ');
    for (const p of giftList.slice(0, 12)) {
      const summary = String(p.tldr_summary || p.seo_description || p.excerpt || '').replace(/\s+/g, ' ').trim();
      lines.push(`- [${p.title}](${cleanOrigin}/blog/${encodeURIComponent(p.slug)}): ${summary}`);
    }
    lines.push('');
  }

  lines.push('## Cẩm nang & Lộ trình học tập nổi bật');
  for (const p of list.slice(0, 25)) {
    const summary = String(p.tldr_summary || p.seo_description || p.excerpt || '').replace(/\s+/g, ' ').trim();
    lines.push(`- [${p.title}](${cleanOrigin}/blog/${encodeURIComponent(p.slug)})${summary ? `: ${summary}` : ''}`);
  }
  lines.push('');
  lines.push('## English Pages');
  lines.push(`- English Homepage: ${cleanOrigin}/en`);
  lines.push(`- Chinese Study Guides (English shell): ${cleanOrigin}/en/blog`);
  lines.push(`- Interactive Chinese Flashcards (HSK & YCT): ${cleanOrigin}/en/flashcards/`);
  lines.push(`- Online Admissions & Support (English): ${cleanOrigin}/en/tu-van`);
  lines.push('');
  return lines.join('\n');
}

function getAuthorInitials(name) {
  const clean = String(name || 'Khổng Tử Nhí')
    .replace(/^(?:ThS|TS|PGS|GS|BS|CN|Cô|Thầy)\.\s*/i, '')
    .trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'KT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export function buildBlogSecurityHeaders(nonce) {
  const cleanNonce = String(nonce || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const cspParts = [
    "default-src 'self'",
    `script-src 'self'${cleanNonce ? ` 'nonce-${cleanNonce}'` : " 'unsafe-inline'"} https://www.googletagmanager.com https://www.google-analytics.com https://googleads.g.doubleclick.net https://connect.facebook.net https://static.cloudflareinsights.com https://www.clarity.ms https://*.clarity.ms`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' https://www.google-analytics.com https://analytics.google.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://www.google.com https://*.doubleclick.net https://www.googleadservices.com https://cloudflareinsights.com https://www.facebook.com https://connect.facebook.net https://*.clarity.ms",
    "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://*.youtube-nocookie.com",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
  ];
  return {
    'Content-Security-Policy': cspParts.join('; '),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'SAMEORIGIN',
  };
}

export function renderAnalyticsHeadTags(analyticsConfig, options = {}) {
  const cfg = analyticsConfig && typeof analyticsConfig === 'object' ? analyticsConfig : {};
  const nonce = String(options.nonce || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const nonceAttr = nonce ? ` nonce="${nonce}"` : '';
  const hasExistingGtag = Boolean(options.hasExistingGtag);
  const existingIds = new Set(
    Array.isArray(options.existingGtagIds)
      ? options.existingGtagIds.map((id) => String(id || '').trim().toUpperCase())
      : []
  );

  const gscRaw = String(cfg.googleSiteVerification || '').trim();
  const ga4Raw = String(cfg.ga4MeasurementId || '').trim().toUpperCase();
  const gadsRaw = String(cfg.googleAdsId || '').trim().toUpperCase();
  const cfRaw = String(cfg.cfAnalyticsToken || '').trim();
  const pixelRaw = String(cfg.metaPixelId || '').trim();
  const clarityRaw = String(cfg.clarityProjectId || '').trim();

  const tags = [];
  if (/^[a-zA-Z0-9_-]{10,120}$/.test(gscRaw)) {
    tags.push(`<meta name="google-site-verification" content="${escapeHtml(gscRaw)}">`);
  }

  const validGtagIds = [];
  if (/^G-[A-Z0-9]{6,16}$/.test(ga4Raw) && !existingIds.has(ga4Raw)) {
    validGtagIds.push(ga4Raw);
  }
  if (/^AW-[0-9]{7,16}$/.test(gadsRaw) && !existingIds.has(gadsRaw)) {
    validGtagIds.push(gadsRaw);
  }

  if (validGtagIds.length > 0) {
    if (!hasExistingGtag) {
      tags.push(
        `<script${nonceAttr} async src="https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(validGtagIds[0])}"></script>`,
        `<script${nonceAttr}>window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){dataLayer.push(arguments);};gtag('js',new Date());${validGtagIds
          .map((id) => `gtag('config',${JSON.stringify(id)});`)
          .join('')}</script>`
      );
    } else {
      tags.push(
        `<script${nonceAttr}>window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){dataLayer.push(arguments);};${validGtagIds
          .map((id) => `gtag('config',${JSON.stringify(id)});`)
          .join('')}</script>`
      );
    }
  }

  if (/^[a-f0-9]{16,64}$/i.test(cfRaw)) {
    const cfJson = JSON.stringify({ token: cfRaw }).replace(/'/g, '&#39;');
    tags.push(`<script${nonceAttr} defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${cfJson}'></script>`);
  }
  if (/^\d{8,20}$/.test(pixelRaw)) {
    const safePix = JSON.stringify(pixelRaw);
    tags.push(
      `<script${nonceAttr}>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${safePix});fbq('track','PageView');</script>`
    );
  }
  if (/^[a-z0-9]{6,20}$/i.test(clarityRaw)) {
    tags.push(
      `<script${nonceAttr}>(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script",${JSON.stringify(clarityRaw)});</script>`
    );
  }

  // First-Party 30-day Attribution (ktn_attr_v1) + tự động nối vào POST /api/ktn/leads
  if (options.includeAttribution !== false) {
    tags.push(
      `<script${nonceAttr}>(function(){if(typeof window==='undefined')return;if(window.__ktnAttrLoaded)return;window.__ktnAttrLoaded=true;try{var KEY='ktn_attr_v1',qp=new URLSearchParams(window.location.search||''),p=window.location.pathname||'/',slug=p.indexOf('/blog/')===0?decodeURIComponent(p.slice(6)).replace(/^\\/+|\\/+$/g,''):'',refHost='';if(document.referrer){try{refHost=new URL(document.referrer).hostname;}catch(e){}}var touch={ts:new Date().toISOString(),landing_path:p.slice(0,180),blog_slug:(qp.get('bai')||slug||'').slice(0,120),nguon:(qp.get('nguon')||'').slice(0,40),utm_source:(qp.get('utm_source')||'').slice(0,60),utm_medium:(qp.get('utm_medium')||'').slice(0,60),utm_campaign:(qp.get('utm_campaign')||'').slice(0,80),utm_content:(qp.get('utm_content')||'').slice(0,80),ref:(qp.get('ref')||'').slice(0,60),fbclid:(qp.get('fbclid')||'').slice(0,80),gclid:(qp.get('gclid')||'').slice(0,80),ttclid:(qp.get('ttclid')||'').slice(0,80),zarsrc:(qp.get('zarsrc')||'').slice(0,40),referrer_host:refHost.slice(0,100)};var stored=null;try{stored=JSON.parse(localStorage.getItem(KEY)||'null');}catch(e){}if(!stored||typeof stored!=='object'||!stored.first_touch||Date.now()-Date.parse(stored.first_touch.ts||0)>30*86400000){stored={first_touch:touch,last_touch:touch};}else if(touch.blog_slug||touch.utm_source||touch.ref||touch.fbclid||touch.gclid||touch.zarsrc||(refHost&&refHost.indexOf('khongtunhi.com')===-1)){stored.last_touch=touch;}var raw=JSON.stringify(stored);try{localStorage.setItem(KEY,raw);}catch(e){}try{document.cookie=KEY+'='+encodeURIComponent(raw)+'; path=/; max-age=2592000; SameSite=Lax';}catch(e){}var origFetch=window.fetch;if(typeof origFetch==='function'){window.fetch=function(input,init){try{var urlStr=typeof input==='string'?input:(input&&input.url?input.url:'');if(urlStr&&urlStr.indexOf('/api/ktn/leads')!==-1&&init&&typeof init.body==='string'&&(!init.method||String(init.method).toUpperCase()==='POST')){var parsed=JSON.parse(init.body);if(parsed&&typeof parsed==='object'&&!parsed.attribution){parsed.attribution=stored;init=Object.assign({},init,{body:JSON.stringify(parsed)});}}}catch(e){}return origFetch.call(this,input,init);};}}catch(e){}})();</script>`
    );
  }

  return tags.join('\n  ');
}

export function renderBlogRssXml({ posts = [], origin = KTN_DEFAULT_ORIGIN } = {}) {
  const cleanOrigin = String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '');
  const list = (Array.isArray(posts) ? posts : []).filter((p) => p && p.slug && !p.noindex).slice(0, 30);
  const escXml = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const items = list
    .map((p) => {
      const link = `${cleanOrigin}/blog/${encodeURIComponent(p.slug)}`;
      const pubDate = new Date(p.published_at || p.updated_at || Date.now()).toUTCString();
      const desc = p.seo_description || p.excerpt || p.tldr_summary || '';
      return `    <item>
      <title>${escXml(p.title)}</title>
      <link>${escXml(link)}</link>
      <guid isPermaLink="true">${escXml(link)}</guid>
      <pubDate>${escXml(pubDate)}</pubDate>
      <description>${escXml(desc)}</description>
      <author>${escXml(p.author_display_name || 'Ban biên tập Học Viện Khổng Tử Nhí')}</author>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Cẩm Nang Học Viện Khổng Tử Nhí</title>
    <link>${escXml(cleanOrigin)}/blog</link>
    <atom:link href="${escXml(cleanOrigin)}/blog/rss.xml" rel="self" type="application/rss+xml" />
    <description>Lộ trình tiếng Trung trẻ em 4–18 tuổi, ôn thi YCT/HSK, tiếng Trung người đi làm và gia sư lớp 1–12.</description>
    <language>vi</language>
${items}
  </channel>
</rss>`;
}

function renderSharedHead({
  title,
  description,
  canonical,
  ogType = 'website',
  ogImage = KTN_DEFAULT_OG_IMAGE,
  publishedAt = '',
  modifiedAt = '',
  jsonLd = null,
  extraCss = '',
  analyticsConfig = null,
  noindex = false,
  nonce = '',
  origin = KTN_DEFAULT_ORIGIN,
  lang = 'vi',
  alternates = [],
}) {
  const isEn = String(lang || '').toLowerCase() === 'en';
  const safeJsonLd = jsonLd ? JSON.stringify(jsonLd).replace(/</g, '\\u003c') : '';
  const cleanOrigin = String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '');
  const analyticsHeadHtml = renderAnalyticsHeadTags(analyticsConfig, { nonce });
  const robotsContent = noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large';
  const altLinksHtml = (Array.isArray(alternates) ? alternates : [])
    .filter((a) => a && a.hreflang && a.href)
    .map((a) => `<link rel="alternate" hreflang="${escapeHtml(a.hreflang)}" href="${escapeHtml(a.href)}">`)
    .join('\n  ');
  return `<!DOCTYPE html>
<html lang="${isEn ? 'en' : 'vi'}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="robots" content="${robotsContent}">
  ${analyticsHeadHtml}
  <link rel="canonical" href="${escapeHtml(canonical)}">
  ${altLinksHtml}
  <link rel="alternate" type="application/rss+xml" title="${isEn ? 'Little Kongzi Academy Guides' : 'Cẩm Nang Học Viện Khổng Tử Nhí'}" href="${escapeHtml(cleanOrigin)}/blog/rss.xml">
  <link rel="icon" type="image/png" href="/icons/icon-192.png">
  <meta property="og:type" content="${escapeHtml(ogType)}">
  <meta property="og:site_name" content="${isEn ? 'Little Kongzi Academy' : 'Học Viện Khổng Tử Nhí'}">
  <meta property="og:locale" content="${isEn ? 'en_US' : 'vi_VN'}">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="${escapeHtml(ogImage)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(ogImage)}">
  ${publishedAt ? `<meta property="article:published_time" content="${escapeHtml(publishedAt)}">` : ''}
  ${modifiedAt ? `<meta property="article:modified_time" content="${escapeHtml(modifiedAt)}">` : ''}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Lora:ital,wght@0,500;0,600;0,700;1,400;1,600&display=swap">
  ${safeJsonLd ? `<script type="application/ld+json">${safeJsonLd}</script>` : ''}
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    :root {
      --ktn-paper: #FFFFFF;
      --ktn-surface: #FFFFFF;
      --ktn-band: #F9FAFB;
      --ktn-line: #E5E7EB;
      --ktn-ink: #111827;
      --ktn-muted: #4B5563;
      --ktn-red: #B91C1C;
      --ktn-red-dark: #991B1B;
      --ktn-red-soft: #F3F4F6;
      --ktn-k12: #111827;
      --ktn-k12-soft: #F3F4F6;
      --font-sans: 'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      --font-display: 'Lora', Georgia, 'Times New Roman', serif;
    }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: var(--font-sans);
      background: var(--ktn-paper);
      color: var(--ktn-ink);
      line-height: 1.68;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
    }
    a { color: inherit; }
    img { max-width: 100%; height: auto; }
    a:focus-visible, button:focus-visible, input:focus-visible, summary:focus-visible {
      outline: 2px solid var(--ktn-red);
      outline-offset: 2px;
    }
    .ktn-skip {
      position: absolute;
      left: 16px;
      top: -64px;
      z-index: 100;
      background: var(--ktn-ink);
      color: #FFFFFF;
      padding: 10px 16px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      transition: top .15s ease;
    }
    .ktn-skip:focus { top: 12px; }
    .ktn-container { max-width: 1120px; margin: 0 auto; padding: 0 16px; }
    @media (min-width: 640px) { .ktn-container { padding: 0 24px; } }
    .ktn-header {
      position: sticky;
      top: 0;
      z-index: 40;
      background: rgba(255, 255, 255, 0.96);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--ktn-line);
    }
    .ktn-header-inner {
      max-width: 1120px;
      margin: 0 auto;
      padding: 8px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .ktn-brand {
      display: flex;
      align-items: center;
      gap: 8px;
      text-decoration: none;
      font-weight: 700;
      color: var(--ktn-ink);
      font-size: 14px;
      white-space: nowrap;
      min-width: 0;
      letter-spacing: -0.01em;
    }
    .ktn-brand span { overflow: hidden; text-overflow: ellipsis; }
    .ktn-brand img { width: 32px; height: 32px; object-fit: contain; flex-shrink: 0; border-radius: 6px; }
    .ktn-nav {
      display: none;
      align-items: center;
      gap: 20px;
      font-size: 14px;
      font-weight: 600;
      color: #3F3A36;
    }
    .ktn-nav a {
      position: relative;
      text-decoration: none;
      padding: 8px 0;
      white-space: nowrap;
      transition: color .15s ease;
    }
    .ktn-nav a::after {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      bottom: 4px;
      height: 2px;
      background: var(--ktn-red);
      transform: scaleX(0);
      transform-origin: left;
      transition: transform .18s ease;
    }
    .ktn-nav a:hover, .ktn-nav a.is-active { color: var(--ktn-red); }
    .ktn-nav a:hover::after, .ktn-nav a.is-active::after { transform: scaleX(1); }
    .ktn-header-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
    .ktn-btn-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-height: 44px;
      padding: 0 16px;
      border-radius: 999px;
      font-size: 13.5px;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      transition: background-color .15s ease, border-color .15s ease, transform .1s ease;
    }
    .ktn-btn-pill:active { transform: translateY(1px); }
    .ktn-btn-outline {
      background: var(--ktn-surface);
      color: var(--ktn-ink);
      border: 1px solid #D1D5DB;
    }
    .ktn-btn-outline:hover { border-color: var(--ktn-ink); background: var(--ktn-band); }
    .ktn-header .ktn-btn-outline { display: none; }
    .ktn-header .ktn-btn-pill { min-height: 40px; padding: 0 13px; font-size: 13px; }
    .ktn-btn-primary {
      background: var(--ktn-red);
      color: #FFFFFF;
      border: 1px solid var(--ktn-red);
    }
    .ktn-btn-primary:hover { background: var(--ktn-red-dark); border-color: var(--ktn-red-dark); }
    .ktn-mobile-menu { position: static; display: inline-flex; align-items: center; }
    .ktn-mobile-toggle {
      list-style: none;
      width: 40px;
      height: 40px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 10px;
      border: 1px solid #D1D5DB;
      background: #FFFFFF;
      color: var(--ktn-ink);
      cursor: pointer;
    }
    .ktn-mobile-toggle::-webkit-details-marker { display: none; }
    .ktn-mobile-menu[open] .ktn-icon-open { display: none; }
    .ktn-mobile-menu:not([open]) .ktn-icon-close { display: none; }
    .ktn-mobile-menu:not([open]) .ktn-mobile-drawer { display: none; }
    .ktn-mobile-drawer {
      position: absolute;
      left: 0;
      right: 0;
      top: 100%;
      background: #FFFFFF;
      border-bottom: 1px solid var(--ktn-line);
      box-shadow: 0 12px 32px rgba(17, 24, 39, 0.08);
      padding: 10px 16px 16px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      z-index: 50;
    }
    .ktn-mobile-drawer > a {
      min-height: 44px;
      display: flex;
      align-items: center;
      padding: 0 8px;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 600;
      color: var(--ktn-ink);
      text-decoration: none;
    }
    .ktn-mobile-drawer > a:hover,
    .ktn-mobile-drawer > a.is-active {
      color: var(--ktn-red);
      background: #F9FAFB;
    }
    .ktn-mobile-drawer-actions {
      margin-top: 8px;
      padding-top: 10px;
      border-top: 1px solid var(--ktn-line);
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .ktn-mobile-drawer-actions .ktn-btn-outline { display: inline-flex; }
    @media (min-width: 640px) {
      .ktn-header-inner { padding: 10px 24px; gap: 12px; }
      .ktn-brand { font-size: 15.5px; gap: 10px; }
      .ktn-brand img { width: 36px; height: 36px; }
      .ktn-header .ktn-btn-pill { min-height: 44px; padding: 0 16px; font-size: 13.5px; }
      .ktn-header .ktn-btn-outline { display: inline-flex; }
    }
    @media (min-width: 900px) {
      .ktn-nav { display: flex; }
      .ktn-mobile-menu { display: none; }
    }
    .ktn-footer {
      margin-top: 64px;
      background: #111827;
      color: #D1D5DB;
      border-top: 1px solid #1F2937;
      padding: 44px 16px 92px;
      font-size: 14px;
    }
    .ktn-footer-grid {
      max-width: 1120px;
      margin: 0 auto;
      padding: 0 8px;
      display: grid;
      grid-template-columns: 1fr;
      gap: 28px;
    }
    .ktn-footer h3 {
      margin: 0 0 12px;
      font-family: var(--font-display);
      font-size: 17px;
      font-weight: 600;
      color: #FFFFFF;
    }
    .ktn-footer p { margin: 6px 0; color: #D1D5DB; line-height: 1.65; }
    .ktn-footer ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
    .ktn-footer a { text-decoration: none; color: #E5E7EB; display: inline-flex; min-height: 36px; align-items: center; }
    .ktn-footer a:hover { color: #FFFFFF; text-decoration: underline; text-underline-offset: 3px; }
    @media (min-width: 768px) {
      .ktn-footer { padding: 52px 24px 56px; }
      .ktn-footer-grid { padding: 0; grid-template-columns: 1.35fr 1fr 1fr; gap: 36px; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
    }
    .ktn-lang-pill {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 2px;
      border-radius: 999px;
      border: 1px solid var(--ktn-line);
      background: var(--ktn-band);
      font-size: 11px;
      font-weight: 700;
      line-height: 1;
      text-decoration: none;
      flex-shrink: 0;
    }
    .ktn-lang-pill span {
      padding: 5px 7px;
      border-radius: 999px;
      color: var(--ktn-muted);
    }
    .ktn-lang-pill span.is-active {
      background: var(--ktn-red);
      color: #FFFFFF;
    }
    .article-en-notice {
      margin: 0 0 22px;
      padding: 14px 16px;
      border-radius: 12px;
      border: 1px solid #FCD34D;
      background: #FFFBEB;
      color: #78350F;
      font-size: 14px;
      line-height: 1.55;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .article-en-notice a {
      color: #991B1B;
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 3px;
      white-space: nowrap;
    }
    @media (max-width: 390px) {
      .ktn-brand { font-size: 12.5px; gap: 6px; }
      .ktn-brand img { width: 28px; height: 28px; }
      .ktn-header-actions { gap: 5px; }
      .ktn-header .ktn-btn-pill { min-height: 36px; padding: 0 10px; font-size: 11.5px; }
      .ktn-lang-pill span { padding: 4px 5px; font-size: 10.5px; }
      .ktn-mobile-toggle { width: 36px; height: 36px; }
    }
    ${extraCss}
  </style>
</head>`;
}

function renderSharedHeader(activePath = '/blog', { consultHref = '/tu-van', lang = 'vi', switchHref = '' } = {}) {
  const isEn = String(lang || '').toLowerCase() === 'en';
  const targetLang = isEn ? 'vi' : 'en';
  const toggleHref = switchHref || (isEn ? '/blog' : '/en/blog');
  const effectiveConsult = isEn && consultHref === '/tu-van' ? '/en/tu-van' : consultHref;
  const homeHref = isEn ? '/en' : '/';
  const blogHref = isEn ? '/en/blog' : '/blog';
  const portalHref = isEn ? '/hoc?lang=en' : '/hoc';
  const thirdNav = isEn
    ? `<a href="/en/flashcards/">Flashcards</a>`
    : `<a href="/gia-su">Gia sư lớp 1–12</a>`;
  return `
<a href="#noi-dung-chinh" class="ktn-skip">${isEn ? 'Skip to main content' : 'Chuyển đến nội dung chính'}</a>
<header class="ktn-header">
  <div class="ktn-header-inner">
    <a href="${homeHref}" class="ktn-brand">
      <img src="${KTN_LOGO_URL}" alt="${isEn ? 'Little Kongzi Academy' : 'Học Viện Khổng Tử Nhí'}" width="36" height="36">
      <span>${isEn ? 'Little Kongzi Academy' : 'Học Viện Khổng Tử Nhí'}</span>
    </a>
    <nav class="ktn-nav" aria-label="${isEn ? 'Main navigation' : 'Điều hướng chính'}">
      <a href="${homeHref}">${isEn ? 'Home' : 'Trang chủ'}</a>
      <a href="${isEn ? '/course-online?lang=en' : '/course-online'}">${isEn ? 'Online Courses' : 'Khóa học video'}</a>
      ${thirdNav}
      <a href="${isEn ? '/book-list?lang=en' : '/book-list'}">${isEn ? 'Free Library' : 'Kho tài liệu 0đ'}</a>
      <a href="${blogHref}" class="${activePath === '/blog' ? 'is-active' : ''}">${isEn ? 'Guides' : 'Cẩm nang'}</a>
    </nav>
    <div class="ktn-header-actions">
      <a href="${escapeHtml(toggleHref)}" class="ktn-lang-pill" data-ktn-lang-switch="${targetLang}" hreflang="${isEn ? 'vi-VN' : 'en'}" aria-label="${isEn ? 'Switch to Vietnamese' : 'Switch to English'}">
        <span class="${isEn ? '' : 'is-active'}">VI</span>
        <span class="${isEn ? 'is-active' : ''}">EN</span>
      </a>
      <a href="${portalHref}" class="ktn-btn-pill ktn-btn-outline">${isEn ? 'Student Portal' : 'Sổ Liên Lạc'}</a>
      <a href="${escapeHtml(effectiveConsult)}" data-ktn-track="consult_click" class="ktn-btn-pill ktn-btn-primary">${isEn ? 'Consultation' : 'Tư vấn 0đ'}</a>
      <details class="ktn-mobile-menu">
        <summary class="ktn-mobile-toggle" aria-label="${isEn ? 'Open navigation menu' : 'Mở menu điều hướng'}">
          <svg class="ktn-icon-open" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>
          <svg class="ktn-icon-close" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </summary>
        <nav class="ktn-mobile-drawer" aria-label="${isEn ? 'Mobile navigation' : 'Điều hướng di động'}">
          <a href="${homeHref}">${isEn ? 'Home' : 'Trang chủ'}</a>
          <a href="${isEn ? '/course-online?lang=en' : '/course-online'}">${isEn ? 'Online Courses' : 'Khóa học video'}</a>
          ${thirdNav}
          <a href="${isEn ? '/book-list?lang=en' : '/book-list'}">${isEn ? 'Free Library' : 'Kho tài liệu 0đ'}</a>
          <a href="${blogHref}" class="${activePath === '/blog' ? 'is-active' : ''}">${isEn ? 'Guides' : 'Cẩm nang'}</a>
          <div class="ktn-mobile-drawer-actions">
            <a href="${portalHref}" class="ktn-btn-pill ktn-btn-outline">${isEn ? 'Student Portal' : 'Sổ Liên Lạc'}</a>
            <a href="${escapeHtml(effectiveConsult)}" data-ktn-track="consult_click" class="ktn-btn-pill ktn-btn-primary">${isEn ? 'Consultation' : 'Tư vấn 0đ'}</a>
          </div>
        </nav>
      </details>
    </div>
  </div>
</header>`;
}

function renderSharedFooter({ consultHref = '/tu-van', lang = 'vi' } = {}) {
  const isEn = String(lang || '').toLowerCase() === 'en';
  const effectiveConsult = isEn && consultHref === '/tu-van' ? '/en/tu-van' : consultHref;
  const baseListHref = isEn ? '/en/blog' : '/blog';
  const cats = isEn ? BLOG_CATEGORIES.filter((c) => c.id !== 'gia-su-k12') : BLOG_CATEGORIES;
  return `
<footer class="ktn-footer">
  <div class="ktn-footer-grid">
    <div>
      <h3>${isEn ? 'Little Kongzi Academy' : 'Học Viện Khổng Tử Nhí'}</h3>
      <p>${isEn
        ? 'Online Chinese education for children (ages 4–18) and 1:1 Chinese coaching for working adults.'
        : 'Đào tạo tiếng Trung trẻ em (4–18 tuổi), tiếng Trung người đi làm 1:1 và gia sư sư phạm các môn lớp 1–12.'}</p>
      <p>${isEn
        ? 'Address: 7B Ao Sen, Mo Lao Ward, Ha Dong District, Hanoi'
        : 'Địa chỉ: Số 7B Ao Sen, Phường Mộ Lao, Quận Hà Đông, Hà Nội'}</p>
      <p>Hotline: <a href="tel:0988974685">098 897 46 85</a> · Email: tuyensinh@khongtunhi.com</p>
    </div>
    <div>
      <h3>${isEn ? 'Guide Categories' : 'Chuyên mục cẩm nang'}</h3>
      <ul>
        ${cats
          .map((c) => {
            const meta = getBlogCatMeta(c.id, lang);
            return `<li><a href="${baseListHref}?chuyen-muc=${encodeURIComponent(c.id)}">${escapeHtml(meta.label)}</a></li>`;
          })
          .join('')}
      </ul>
    </div>
    <div>
      <h3>${isEn ? 'Quick Links' : 'Khám phá nhanh'}</h3>
      <ul>
        <li><a href="${isEn ? '/en' : '/'}">${isEn ? 'Little Kongzi Academy Homepage' : 'Trang chủ Học Viện Khổng Tử Nhí'}</a></li>
        <li><a href="/course-online">${isEn ? 'Video courses from 360,000 VND/mo' : 'Khóa học video từ 360.000đ/tháng'}</a></li>
        <li>${isEn ? '<a href="/en/flashcards/">Chinese Flashcards (HSK & YCT)</a>' : '<a href="/gia-su">Gia sư kèm 1:1 lớp 1–12</a>'}</li>
        <li><a href="/book-list">${isEn ? 'Free Books & Worksheets Library' : 'Kho sách & tài liệu miễn phí'}</a></li>
        <li><a href="${escapeHtml(effectiveConsult)}" data-ktn-track="consult_click">${isEn ? 'Chat with an advisor' : 'Nhắn tin tư vấn lộ trình'}</a></li>
      </ul>
    </div>
  </div>
</footer>`;
}

export function renderBlogListHtml({
  posts = [],
  giftPosts = [],
  total = 0,
  page = 1,
  pageSize = 12,
  category = '',
  query = '',
  origin = KTN_DEFAULT_ORIGIN,
  injectChatScript = '',
  analyticsConfig = null,
  nonce = '',
  lang = 'vi',
}) {
  const isEn = String(lang || '').toLowerCase() === 'en';
  const cleanOrigin = String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '');
  const activeCatRaw = BLOG_CATEGORY_MAP[category] || null;
  const activeCat = activeCatRaw ? getBlogCatMeta(activeCatRaw.id, lang) : null;
  const pageTitle = activeCat
    ? isEn
      ? `${activeCat.label} — Study Guides · Little Kongzi Academy`
      : `${activeCat.label} — Cẩm Nang Học Viện Khổng Tử Nhí`
    : isEn
      ? 'Chinese Study Guides & Free Resources — Little Kongzi Academy'
      : 'Cẩm Nang Học Tiếng Trung & Gia Sư Lớp 1–12 — Học Viện Khổng Tử Nhí';
  const pageDesc = activeCat
    ? activeCat.description
    : isEn
      ? 'Structured Chinese learning guides for kids ages 4–18, YCT/HSK exam tips, working adult 1:1 coaching, and free study materials.'
      : 'Lộ trình tiếng Trung trẻ em 4–18 tuổi, ôn thi YCT/HSK, tiếng Trung người đi làm và gia sư kèm 1:1 lớp 1–12.';
  const canonicalParams = new URLSearchParams();
  if (activeCat) canonicalParams.set('chuyen-muc', activeCat.id);
  if (page > 1) canonicalParams.set('trang', String(page));
  const qsCanon = canonicalParams.toString() ? `?${canonicalParams.toString()}` : '';
  const viCanonical = `${cleanOrigin}/blog${qsCanon}`;
  const enCanonical = `${cleanOrigin}/en/blog${qsCanon}`;
  const canonical = isEn ? enCanonical : viCanonical;
  const listAlternates = [
    { hreflang: 'vi-VN', href: viCanonical },
    { hreflang: 'en', href: enCanonical },
    { hreflang: 'x-default', href: viCanonical },
  ];

  const showFeatured = page === 1 && !query && !activeCat && posts.length > 0;
  const featuredPost = showFeatured ? posts[0] : null;
  const gridPosts = showFeatured ? posts.slice(1) : posts;
  const totalPages = Math.max(1, Math.ceil((total || posts.length) / pageSize));
  const gridLayoutClass =
    gridPosts.length === 1 ? 'is-single' : gridPosts.length === 2 ? 'is-pair' : '';

  const extraCss = `
    .blog-masthead {
      padding: 24px 0 18px;
      border-bottom: 1px solid var(--ktn-line);
      background: var(--ktn-paper);
    }
    .blog-masthead-top {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .blog-eyebrow {
      display: inline-block;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: .07em;
      text-transform: uppercase;
      color: var(--ktn-red);
      margin: 0 0 8px;
    }
    .blog-masthead h1 {
      font-family: var(--font-display);
      font-size: clamp(26px, 3.6vw, 40px);
      line-height: 1.2;
      letter-spacing: -0.015em;
      margin: 0 0 8px;
      font-weight: 700;
      color: var(--ktn-ink);
    }
    .blog-masthead-lead {
      margin: 0;
      max-width: 60ch;
      color: var(--ktn-muted);
      font-size: 15px;
      line-height: 1.6;
    }
    .blog-search {
      display: flex;
      gap: 8px;
      width: 100%;
    }
    .blog-search input {
      flex: 1;
      min-width: 0;
      height: 44px;
      padding: 0 14px;
      border-radius: 10px;
      border: 1px solid #D1D5DB;
      background: var(--ktn-surface);
      color: var(--ktn-ink);
      font-family: inherit;
      font-size: 14px;
    }
    .blog-search input::placeholder { color: #6B7280; }
    .blog-search button {
      height: 44px;
      padding: 0 18px;
      border-radius: 10px;
      border: 0;
      background: var(--ktn-red);
      color: #FFFFFF;
      font-family: inherit;
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color .15s ease, transform .1s ease;
    }
    .blog-search button:hover { background: var(--ktn-red-dark); }
    .blog-search button:active { transform: translateY(1px); }
    .blog-cats {
      margin-top: 16px;
      display: flex;
      flex-wrap: nowrap;
      gap: 8px;
      overflow-x: auto;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
      padding-bottom: 2px;
    }
    .blog-cats::-webkit-scrollbar { display: none; }
    .blog-cat-pill {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      min-height: 44px;
      padding: 0 15px;
      border-radius: 999px;
      border: 1px solid var(--ktn-line);
      background: var(--ktn-surface);
      font-size: 13.5px;
      font-weight: 600;
      color: #3F3A36;
      text-decoration: none;
      white-space: nowrap;
      transition: border-color .15s ease, color .15s ease, background-color .15s ease;
    }
    .blog-cat-pill:hover { border-color: var(--ktn-red); color: var(--ktn-red); }
    .blog-cat-pill.is-active { background: var(--ktn-ink); border-color: var(--ktn-ink); color: #FFFFFF; }
    .blog-section { padding-top: 24px; }
    .blog-featured {
      display: grid;
      grid-template-columns: 1fr;
      background: var(--ktn-surface);
      border: 1px solid var(--ktn-line);
      border-radius: 14px;
      overflow: hidden;
      text-decoration: none;
      transition: transform .18s ease, border-color .18s ease;
    }
    .blog-featured:hover { transform: translateY(-2px); border-color: #9CA3AF; }
    .blog-featured-img { aspect-ratio: 16/10; background: var(--ktn-band); overflow: hidden; }
    .blog-featured-img img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform .35s ease;
    }
    .blog-featured:hover .blog-featured-img img { transform: scale(1.03); }
    .blog-featured-body {
      padding: 20px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 10px;
      min-width: 0;
    }
    .blog-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      width: fit-content;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--ktn-line);
      font-size: 12px;
      font-weight: 600;
      background: var(--ktn-band);
      color: #374151;
    }
    .blog-badge.is-k12 { background: var(--ktn-band); color: #374151; }
    .blog-badge.is-gift { background: var(--ktn-band); color: #374151; }
    .blog-badges-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .blog-freebies-band {
      margin-top: 28px;
      padding: 20px;
      border-radius: 14px;
      border: 1px solid var(--ktn-line);
      background: var(--ktn-band);
    }
    .blog-freebies-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px 16px;
      margin-bottom: 14px;
    }
    .blog-freebies-head h2 {
      font-family: var(--font-display);
      margin: 0;
      font-size: 19px;
      color: var(--ktn-ink);
    }
    .blog-freebies-links { display: flex; flex-wrap: wrap; gap: 12px; font-size: 13.5px; font-weight: 600; color: var(--ktn-red-dark); }
    .blog-freebies-links a { text-decoration: none; min-height: 36px; display: inline-flex; align-items: center; }
    .blog-freebies-links a:hover { text-decoration: underline; text-underline-offset: 3px; }
    .blog-freebies-grid { display: grid; grid-template-columns: 1fr; gap: 12px; }
    .blog-freebie-card {
      background: var(--ktn-surface);
      border: 1px solid var(--ktn-line);
      border-radius: 12px;
      padding: 15px 16px;
      text-decoration: none;
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      transition: transform .15s ease, border-color .15s ease;
    }
    .blog-freebie-card:hover { transform: translateY(-2px); border-color: #9CA3AF; }
    .blog-freebie-card h3 { font-family: var(--font-display); margin: 0; font-size: 15.5px; line-height: 1.38; color: var(--ktn-ink); }
    .blog-freebie-card p { margin: 0; font-size: 13px; color: var(--ktn-muted); line-height: 1.5; }
    .blog-freebie-cta { margin-top: auto; padding-top: 4px; font-size: 13px; font-weight: 700; color: var(--ktn-red); }
    @media (min-width: 768px) {
      .blog-freebies-band { padding: 24px 26px; }
      .blog-freebies-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
    }
    .blog-featured-body h2 {
      font-family: var(--font-display);
      margin: 0;
      font-size: clamp(20px, 2.5vw, 28px);
      line-height: 1.28;
      font-weight: 700;
      color: var(--ktn-ink);
    }
    .blog-featured-body p {
      margin: 0;
      color: var(--ktn-muted);
      font-size: 15px;
      line-height: 1.6;
    }
    .blog-meta {
      font-size: 13px;
      color: var(--ktn-muted);
      display: flex;
      flex-wrap: wrap;
      gap: 8px 12px;
      align-items: center;
      padding-top: 4px;
    }
    .blog-read-more {
      margin-top: 6px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 13.5px;
      font-weight: 700;
      color: var(--ktn-red);
      transition: transform .15s ease;
    }
    .blog-featured:hover .blog-read-more { transform: translateX(3px); }
    .blog-section-head {
      margin: 34px 0 16px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--ktn-line);
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .blog-section-head h2 {
      margin: 0;
      font-size: 13px;
      font-weight: 700;
      letter-spacing: .06em;
      text-transform: uppercase;
      color: var(--ktn-muted);
    }
    .blog-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 20px;
      margin-top: 20px;
    }
    .blog-card {
      background: var(--ktn-surface);
      border: 1px solid var(--ktn-line);
      border-radius: 14px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      text-decoration: none;
      min-width: 0;
      transition: transform .18s ease, border-color .18s ease;
    }
    .blog-card:hover { transform: translateY(-2px); border-color: #9CA3AF; }
    .blog-card-img { aspect-ratio: 16/10; background: var(--ktn-band); overflow: hidden; }
    .blog-card-img img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transition: transform .35s ease;
    }
    .blog-card:hover .blog-card-img img { transform: scale(1.025); }
    .blog-card-body { padding: 18px; display: flex; flex-direction: column; gap: 10px; flex: 1; min-width: 0; }
    .blog-card-body h3 {
      font-family: var(--font-display);
      margin: 0;
      font-size: 18px;
      line-height: 1.38;
      font-weight: 700;
      color: var(--ktn-ink);
    }
    .blog-card-body p {
      margin: 0;
      font-size: 14px;
      line-height: 1.6;
      color: var(--ktn-muted);
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .blog-card-footer {
      margin-top: auto;
      padding-top: 12px;
      border-top: 1px solid var(--ktn-band);
      font-size: 12.5px;
      color: var(--ktn-muted);
      display: flex;
      flex-wrap: wrap;
      gap: 6px 12px;
      justify-content: space-between;
    }
    .blog-pagination { margin-top: 36px; display: flex; justify-content: center; gap: 8px; flex-wrap: wrap; }
    .blog-page-link {
      min-width: 44px;
      height: 44px;
      padding: 0 14px;
      border-radius: 10px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 1px solid var(--ktn-line);
      background: var(--ktn-surface);
      text-decoration: none;
      font-weight: 600;
      font-size: 14px;
    }
    .blog-page-link:hover { border-color: var(--ktn-ink); }
    .blog-page-link.is-active { background: var(--ktn-ink); border-color: var(--ktn-ink); color: #FFFFFF; }
    .blog-empty {
      margin-top: 28px;
      padding: 40px 20px;
      text-align: center;
      background: var(--ktn-surface);
      border: 1px solid var(--ktn-line);
      border-radius: 14px;
    }
    .blog-empty h2 { font-family: var(--font-display); margin: 0 0 8px; font-size: 22px; }
    .blog-empty p { color: var(--ktn-muted); margin: 0 0 18px; }
    @media (max-width: 640px) {
      .blog-masthead { padding: 16px 0 14px; }
      .blog-eyebrow { margin-bottom: 4px; font-size: 11px; }
      .blog-masthead h1 { font-size: 24px; margin-bottom: 6px; }
      .blog-cat-pill { min-height: 36px; padding: 0 13px; font-size: 13px; }
    }
    @media (min-width: 768px) {
      .blog-masthead { padding: 34px 0 22px; }
      .blog-masthead-top { flex-direction: row; align-items: flex-end; justify-content: space-between; gap: 28px; }
      .blog-search { max-width: 340px; flex-shrink: 0; }
      .blog-cats { flex-wrap: wrap; overflow-x: visible; margin-top: 20px; }
      .blog-featured { grid-template-columns: 1.22fr 1fr; }
      .blog-featured-body { padding: 30px 32px; }
      .blog-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .blog-grid.is-single { grid-template-columns: 1fr; }
      .blog-grid.is-single .blog-card { flex-direction: row; }
      .blog-grid.is-single .blog-card-img { width: 42%; flex-shrink: 0; aspect-ratio: 16/10; }
      .blog-grid.is-single .blog-card-body { padding: 26px 28px; justify-content: center; }
      .blog-grid.is-single .blog-card-body h3 { font-size: 22px; }
      .blog-grid.is-pair { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (min-width: 1024px) {
      .blog-grid:not(.is-single):not(.is-pair) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    }
  `;

  const listBasePath = isEn ? '/en/blog' : '/blog';
  const listCats = isEn
    ? BLOG_CATEGORIES.filter((c) => c.id !== 'gia-su-k12' || category === 'gia-su-k12')
    : BLOG_CATEGORIES;
  const renderCard = (post) => {
    const cat = getBlogCatMeta(post.category, lang);
    const isK12 = post.category === 'gia-su-k12';
    const hasGift = Boolean(post?.gift_file_json?.url);
    return `
      <a class="blog-card" href="${listBasePath}/${encodeURIComponent(post.slug)}">
        <div class="blog-card-img">
          <img src="${escapeHtml(post.cover_image_url || KTN_DEFAULT_OG_IMAGE)}" alt="${escapeHtml(post.cover_image_alt || post.title)}" loading="lazy" decoding="async">
        </div>
        <div class="blog-card-body">
          <div class="blog-badges-row">
            <span class="blog-badge ${isK12 ? 'is-k12' : ''}">${escapeHtml(cat.shortLabel)}</span>
            ${hasGift && post.category !== 'tai-lieu-mien-phi' ? `<span class="blog-badge is-gift">${isEn ? 'Free 0 VND file' : 'Tặng file 0đ'}</span>` : ''}
          </div>
          <h3>${escapeHtml(post.title)}</h3>
          <p>${escapeHtml(post.excerpt || post.seo_description || '')}</p>
          <div class="blog-card-footer">
            <span>${escapeHtml(localizeAuthorDisplayName(post.author_display_name || (isEn ? 'Little Kongzi Academy' : 'Khổng Tử Nhí'), isEn))}</span>
            <span>${Number(post.reading_time_minutes || 3)} ${isEn ? 'min read' : 'phút đọc'} · ${escapeHtml(formatViDate(post.published_at || post.updated_at))}</span>
          </div>
        </div>
      </a>`;
  };

  const normalizedGiftPosts = (Array.isArray(giftPosts) ? giftPosts : [])
    .filter((g) => !featuredPost || g.slug !== featuredPost.slug)
    .slice(0, 3);
  const showGiftBand = page === 1 && !query && !activeCat && normalizedGiftPosts.length > 0;

  const buildPageHref = (pNum) => {
    const sp = new URLSearchParams();
    if (activeCat) sp.set('chuyen-muc', activeCat.id);
    if (query) sp.set('q', query);
    if (pNum > 1) sp.set('trang', String(pNum));
    return `${listBasePath}${sp.toString() ? `?${sp.toString()}` : ''}`;
  };

  return `${renderSharedHead({
    title: pageTitle,
    description: pageDesc,
    canonical,
    jsonLd: buildBlogListJsonLd(posts, cleanOrigin),
    extraCss,
    analyticsConfig,
    noindex: Boolean(query),
    nonce,
    origin: cleanOrigin,
    lang,
    alternates: listAlternates,
  })}
<body>
  ${renderSharedHeader('/blog', { lang, switchHref: `${isEn ? '/blog' : '/en/blog'}${qsCanon}` })}
  <main id="noi-dung-chinh">
    <section class="blog-masthead">
      <div class="ktn-container">
        <div class="blog-masthead-top">
          <div>
            <p class="blog-eyebrow">${isEn ? 'Study Guides · Little Kongzi Academy' : 'Cẩm nang học tập · Học Viện Khổng Tử Nhí'}</p>
            <h1>${activeCat ? escapeHtml(activeCat.label) : (isEn ? 'Chinese Study Roadmaps & Parenting Guides' : 'Kiến thức Tiếng Trung & Đồng hành cùng con')}</h1>
            <p class="blog-masthead-lead">${escapeHtml(pageDesc)}</p>
          </div>
          <form class="blog-search" method="GET" action="${listBasePath}">
            ${activeCat ? `<input type="hidden" name="chuyen-muc" value="${escapeHtml(activeCat.id)}">` : ''}
            <input type="search" name="q" value="${escapeHtml(query)}" placeholder="${isEn ? 'Search roadmaps, YCT, HSK...' : 'Tìm lộ trình, YCT, HSK, gia sư...'}" aria-label="${isEn ? 'Search articles' : 'Tìm bài viết'}">
            <button type="submit">${isEn ? 'Search' : 'Tìm bài'}</button>
          </form>
        </div>
        <div class="blog-cats" role="navigation" aria-label="${isEn ? 'Article categories' : 'Chuyên mục bài viết'}">
          <a href="${listBasePath}" class="blog-cat-pill ${!activeCat ? 'is-active' : ''}">${isEn ? 'All Guides' : 'Tất cả'}</a>
          ${listCats
            .map((c) => {
              const cm = getBlogCatMeta(c.id, lang);
              return `<a href="${listBasePath}?chuyen-muc=${encodeURIComponent(c.id)}" class="blog-cat-pill ${
                activeCat?.id === c.id ? 'is-active' : ''
              }">${escapeHtml(cm.shortLabel)}</a>`;
            })
            .join('')}
        </div>
      </div>
    </section>

    <div class="ktn-container blog-section">
      ${
        featuredPost
          ? `<a class="blog-featured" href="${listBasePath}/${encodeURIComponent(featuredPost.slug)}">
              <div class="blog-featured-img">
                <img src="${escapeHtml(featuredPost.cover_image_url || KTN_DEFAULT_OG_IMAGE)}" alt="${escapeHtml(
              featuredPost.cover_image_alt || featuredPost.title
            )}" fetchpriority="high" decoding="async">
              </div>
              <div class="blog-featured-body">
                <span class="blog-badge ${featuredPost.category === 'gia-su-k12' ? 'is-k12' : ''}">
                  ${featuredPost.featured ? (isEn ? '★ Featured · ' : '★ Bài nổi bật · ') : ''}${escapeHtml(
              getBlogCatMeta(featuredPost.category, lang).shortLabel
            )}
                </span>
                <h2>${escapeHtml(featuredPost.title)}</h2>
                <p>${escapeHtml(featuredPost.excerpt || featuredPost.seo_description || '')}</p>
                <div class="blog-meta">
                  <span>${isEn ? 'Author: ' : 'Tác giả: '}<strong>${escapeHtml(localizeAuthorDisplayName(featuredPost.author_display_name || (isEn ? 'KTN Editorial Team' : 'Ban biên tập KTN'), isEn))}</strong></span>
                  <span>· ${Number(featuredPost.reading_time_minutes || 4)} ${isEn ? 'min read' : 'phút đọc'}</span>
                  <span>· ${escapeHtml(formatViDate(featuredPost.published_at || featuredPost.updated_at))}</span>
                </div>
                <span class="blog-read-more">${isEn ? 'Read article →' : 'Đọc bài viết →'}</span>
              </div>
            </a>`
          : ''
      }

      ${
        showGiftBand
          ? `<section class="blog-freebies-band" aria-label="${isEn ? 'Free study files' : 'Tài liệu tặng miễn phí'}">
              <div class="blog-freebies-head">
                <h2>${isEn ? 'Featured Free Guides &amp; 0 VND Worksheets' : 'Tài liệu &amp; File tặng miễn phí nổi bật'}</h2>
                <div class="blog-freebies-links">
                  <a href="${listBasePath}?chuyen-muc=tai-lieu-mien-phi">${isEn ? 'View freebie guides →' : 'Xem bài tặng file →'}</a>
                  <a href="/book-list">${isEn ? 'Open 0 VND Library →' : 'Mở kho 34 tài liệu 0đ →'}</a>
                </div>
              </div>
              <div class="blog-freebies-grid">
                ${normalizedGiftPosts
                  .map((g) => {
                    const fmt = String(g?.gift_file_json?.formatLabel || (isEn ? 'Free 0 VND file' : 'Tài liệu 0đ')).trim();
                    const gDesc = String(g?.gift_file_json?.description || g.excerpt || g.seo_description || '').trim();
                    return `<a class="blog-freebie-card" href="${listBasePath}/${encodeURIComponent(g.slug)}">
                      <span class="blog-badge is-gift">${escapeHtml(fmt)}</span>
                      <h3>${escapeHtml(g?.gift_file_json?.title || g.title)}</h3>
                      ${gDesc ? `<p>${escapeHtml(gDesc)}</p>` : ''}
                      <span class="blog-freebie-cta">${isEn ? 'Open guide &amp; download →' : 'Mở bài &amp; Tải file →'}</span>
                    </a>`;
                  })
                  .join('')}
              </div>
            </section>`
          : ''
      }

      ${
        gridPosts.length > 0
          ? `${
              featuredPost
                ? `<div class="blog-section-head">
                    <h2>${isEn ? 'More Study Guides' : 'Bài viết mới khác'}</h2>
                  </div>`
                : ''
            }
            <div class="blog-grid ${gridLayoutClass}">${gridPosts.map(renderCard).join('')}</div>`
          : !featuredPost
          ? `<div class="blog-empty">
              <h2>${isEn ? 'No matching articles found' : 'Chưa có bài viết phù hợp'}</h2>
              <p>${isEn ? 'Try another category or browse all study guides.' : 'Bạn thử chọn chuyên mục khác hoặc quay lại danh sách toàn bộ cẩm nang nhé.'}</p>
              <a href="${listBasePath}" class="ktn-btn-pill ktn-btn-primary">${isEn ? 'View all guides' : 'Xem tất cả bài viết'}</a>
            </div>`
          : ''
      }

      ${
        totalPages > 1
          ? `<nav class="blog-pagination" aria-label="${isEn ? 'Pagination' : 'Phân trang'}">
              ${Array.from({ length: totalPages }, (_, i) => i + 1)
                .map(
                  (n) =>
                    `<a href="${buildPageHref(n)}" class="blog-page-link ${n === page ? 'is-active' : ''}">${n}</a>`
                )
                .join('')}
            </nav>`
          : ''
      }
    </div>
  </main>
  ${renderSharedFooter({ lang })}
  ${renderBlogLangSyncScript(nonce)}
  ${injectChatScript || ''}
</body>
</html>`;
}

export function renderBlogDetailHtml({
  post,
  relatedPosts = [],
  origin = KTN_DEFAULT_ORIGIN,
  injectChatScript = '',
  analyticsConfig = null,
  nonce = '',
  isPreview = false,
  lang = 'vi',
}) {
  const isEn = String(lang || '').toLowerCase() === 'en';
  const cleanOrigin = String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '');
  const cat = getBlogCatMeta(post.category, lang);
  const isK12 = post.category === 'gia-su-k12';
  const seoTitle = post.seo_title || `${post.title} — ${isEn ? 'Little Kongzi Academy' : 'Học Viện Khổng Tử Nhí'}`;
  const seoDesc = post.seo_description || post.excerpt || cat.description;
  const defaultCanonical = `${cleanOrigin}/blog/${encodeURIComponent(post.slug)}`;
  const customCanonical = post.canonical_url ? isSafeUrl(post.canonical_url, { allowRelative: false }) : '';
  const canonical = isEn ? defaultCanonical : (customCanonical || defaultCanonical);
  const detailAlternates = isEn
    ? [
        { hreflang: 'vi-VN', href: defaultCanonical },
        { hreflang: 'x-default', href: defaultCanonical },
      ]
    : [];
  const toc = Array.isArray(post.toc_json) ? post.toc_json : [];
  const faqs = Array.isArray(post.faq_json)
    ? post.faq_json.filter((f) => f && String(f.question || '').trim() && String(f.answer || '').trim())
    : [];
  const cta =
    post.cta_preset === 'none'
      ? null
      : CTA_PRESETS[post.cta_preset] || (isK12 ? CTA_PRESETS.k12_tutor : CTA_PRESETS.kids_chinese);
  const tags = Array.isArray(post.tags) ? post.tags.filter(Boolean) : [];
  const authorName = localizeAuthorDisplayName(post.author_display_name || 'Ban biên tập Khổng Tử Nhí', isEn);
  const authorInitials = getAuthorInitials(authorName);
  const tldrText = String(post.tldr_summary || '').trim();
  const isScopedMode = post.render_mode === 'scoped_html';
  const isWideLayout = post.layout_width === 'wide';
  const safeContentHtml = autoTagArticleLinks(
    sanitizeBlogHtmlV2(post.content_html || '', { mode: isScopedMode ? 'scoped_html' : 'editorial' }),
    { slug: post.slug || '', siteOrigin: cleanOrigin }
  );
  const scopedCss = isScopedMode && post.custom_css ? sanitizeAndScopeCss(post.custom_css, '.ktn-scoped-article') : '';

  const rawGift = post.gift_file_json && typeof post.gift_file_json === 'object' ? post.gift_file_json : null;
  const giftSafeUrl = rawGift?.url ? isSafeUrl(rawGift.url, { allowRelative: true }) : null;
  const giftFile = giftSafeUrl
    ? {
        url: giftSafeUrl,
        isExternal: /^https?:\/\//i.test(giftSafeUrl) && !giftSafeUrl.startsWith(KTN_DEFAULT_ORIGIN),
        title: String(rawGift.title || post.title || 'Bộ tài liệu miễn phí').trim(),
        description: String(
          rawGift.description || 'Tải trực tiếp bộ học liệu miễn phí do đội ngũ Học Viện Khổng Tử Nhí tổng hợp.'
        ).trim(),
        formatLabel: String(rawGift.formatLabel || 'Tài liệu 0đ').trim(),
        buttonLabel: String(rawGift.buttonLabel || 'Tải / Mở file miễn phí ngay').trim(),
      }
    : null;
  const hasAsideContent = Boolean(giftFile || toc.length >= 2 || cta);
  const detailBaseConsult = isEn ? '/en/tu-van' : '/tu-van';
  const consultBlogHref = `${detailBaseConsult}?nguon=blog&bai=${encodeURIComponent(post.slug || '')}`;
  const consultGiftHref = `${detailBaseConsult}?nguon=tang-file&bai=${encodeURIComponent(post.slug || '')}`;
  const withBlogSource = (href) => {
    const raw = String(href || '').trim();
    if (!raw) return raw;
    if ((raw === '/tu-van' || raw.startsWith('/tu-van#')) && !raw.includes('?')) {
      const hashIdx = raw.indexOf('#');
      const qs = `?nguon=blog&bai=${encodeURIComponent(post.slug || '')}`;
      return hashIdx >= 0 ? `${detailBaseConsult}${qs}${raw.slice(hashIdx)}` : `${detailBaseConsult}${qs}`;
    }
    return raw;
  };
  const ctaPrimaryHref = cta ? withBlogSource(cta.primaryHref) : '';
  const ctaSecondaryHref = cta ? withBlogSource(cta.secondaryHref) : '';

  const extraCss = `
    .ktn-read-progress {
      position: fixed;
      top: 0;
      left: 0;
      width: 0%;
      height: 2.5px;
      z-index: 60;
      background: ${isK12 ? 'var(--ktn-k12)' : 'var(--ktn-red)'};
      pointer-events: none;
    }
    .ktn-preview-bar {
      background: #111827;
      color: #FFFFFF;
      font-size: 13px;
      font-weight: 600;
      text-align: center;
      padding: 8px 16px;
    }
    .article-shell { max-width: ${isWideLayout ? '1160px' : '1060px'}; margin: 0 auto; padding: 24px 16px 20px; }
    .article-layout { display: grid; grid-template-columns: 1fr; gap: 36px; align-items: start; }
    .article-main { min-width: 0; max-width: ${isWideLayout ? '1060px' : '720px'}; width: 100%; }
    .ktn-scoped-article { font-size: 16px; line-height: 1.75; color: var(--ktn-ink); max-width: 100%; overflow-wrap: anywhere; contain: layout style; }
    .ktn-scoped-article h2, .ktn-scoped-article h3 { scroll-margin-top: 84px; }
    .article-aside { display: none; }
    .article-breadcrumb {
      font-size: 13px;
      color: var(--ktn-muted);
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      margin-bottom: 16px;
    }
    .article-breadcrumb a { text-decoration: none; color: var(--ktn-muted); min-height: 36px; display: inline-flex; align-items: center; }
    .article-breadcrumb a:hover { color: var(--ktn-red); text-decoration: underline; text-underline-offset: 3px; }
    .article-badge {
      display: inline-flex;
      align-items: center;
      min-height: 32px;
      padding: 4px 12px;
      border-radius: 999px;
      border: 1px solid var(--ktn-line);
      font-size: 12.5px;
      font-weight: 600;
      background: var(--ktn-band);
      color: #374151;
      text-decoration: none;
    }
    .article-badge.is-k12 { background: var(--ktn-band); color: #374151; }
    .article-title {
      font-family: var(--font-display);
      font-size: clamp(26px, 4.1vw, 40px);
      line-height: 1.22;
      letter-spacing: -0.015em;
      font-weight: 700;
      color: var(--ktn-ink);
      margin: 14px 0 16px;
      overflow-wrap: anywhere;
    }
    .article-author-bar {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px 0;
      border-top: 1px solid var(--ktn-line);
      border-bottom: 1px solid var(--ktn-line);
      font-size: 13.5px;
      color: var(--ktn-muted);
      margin-bottom: 24px;
    }
    .author-avatar {
      width: 40px;
      height: 40px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      font-weight: 700;
      flex-shrink: 0;
      background: var(--ktn-band);
      color: var(--ktn-ink);
      border: 1px solid var(--ktn-line);
    }
    .author-info { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 2px 12px; align-items: baseline; }
    .author-info strong { color: var(--ktn-ink); }
    .article-cover {
      margin: 0 0 28px;
      border-radius: 14px;
      overflow: hidden;
      border: 1px solid var(--ktn-line);
      background: var(--ktn-band);
    }
    .article-cover img { width: 100%; max-height: 460px; object-fit: cover; display: block; }
    .article-toc-mobile {
      background: var(--ktn-surface);
      border: 1px solid var(--ktn-line);
      border-radius: 12px;
      padding: 14px 18px;
      margin-bottom: 24px;
    }
    .article-toc-mobile summary {
      font-weight: 700;
      font-size: 14.5px;
      cursor: pointer;
      color: var(--ktn-ink);
      min-height: 36px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      list-style: none;
    }
    .article-toc-mobile summary::after { content: '+'; font-size: 18px; color: var(--ktn-muted); }
    .article-toc-mobile[open] summary::after { content: '−'; }
    .article-toc-mobile ul, .aside-toc ul {
      list-style: none;
      margin: 10px 0 0;
      padding-left: 0;
      display: grid;
      gap: 6px;
      font-size: 14px;
    }
    .article-toc-mobile li.toc-sub, .aside-toc li.toc-sub {
      margin-left: 0;
      padding-left: 12px;
      border-left: 2px solid var(--ktn-line);
      font-size: 13.5px;
      color: var(--ktn-muted);
    }
    .article-toc-mobile a, .aside-toc a {
      text-decoration: none;
      color: var(--ktn-ink);
      display: block;
      padding: 3px 0;
      line-height: 1.45;
    }
    .article-toc-mobile a:hover, .aside-toc a:hover { color: var(--ktn-red); text-decoration: underline; text-underline-offset: 3px; }
    .article-prose {
      font-size: 17px;
      line-height: 1.82;
      color: var(--ktn-ink);
      overflow-wrap: anywhere;
    }
    .article-prose h2 {
      font-family: var(--font-display);
      font-size: clamp(21px, 2.5vw, 26px);
      line-height: 1.32;
      margin: 34px 0 12px;
      color: var(--ktn-ink);
      scroll-margin-top: 84px;
      padding-top: 8px;
    }
    .article-prose h3 {
      font-size: 18.5px;
      line-height: 1.4;
      margin: 24px 0 10px;
      color: var(--ktn-ink);
      scroll-margin-top: 84px;
    }
    .article-prose p { margin: 0 0 18px; }
    .article-prose code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.9em;
      background: var(--ktn-band);
      border: 1px solid var(--ktn-line);
      color: var(--ktn-ink);
      padding: 2px 6px;
      border-radius: 5px;
      font-weight: 600;
    }
    .article-prose hr {
      border: 0;
      border-top: 1px solid var(--ktn-line);
      margin: 28px 0;
    }
    .article-prose ul, .article-prose ol { margin: 0 0 20px; padding-left: 22px; }
    .article-prose li { margin-bottom: 8px; }
    .article-prose a { color: var(--ktn-red); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
    .article-prose blockquote {
      font-family: var(--font-display);
      margin: 26px 0;
      padding: 16px 20px;
      border-left: 3px solid #D1D5DB;
      background: var(--ktn-band);
      border-radius: 0 10px 10px 0;
      font-style: italic;
      font-size: 17.5px;
      color: var(--ktn-ink);
    }
    .article-prose::after { content: ""; display: table; clear: both; }
    .article-prose figure { margin: 24px 0; text-align: center; }
    .article-prose img { max-width: 100%; height: auto; border-radius: 12px; margin: 12px auto; display: block; border: 1px solid var(--ktn-line); }
    .article-prose img[data-ktn-width="20"] { width: 20%; }
    .article-prose img[data-ktn-width="25"] { width: 25%; }
    .article-prose img[data-ktn-width="30"] { width: 30%; }
    .article-prose img[data-ktn-width="35"] { width: 35%; }
    .article-prose img[data-ktn-width="40"] { width: 40%; }
    .article-prose img[data-ktn-width="45"] { width: 45%; }
    .article-prose img[data-ktn-width="50"] { width: 50%; }
    .article-prose img[data-ktn-width="55"] { width: 55%; }
    .article-prose img[data-ktn-width="60"] { width: 60%; }
    .article-prose img[data-ktn-width="65"] { width: 65%; }
    .article-prose img[data-ktn-width="70"] { width: 70%; }
    .article-prose img[data-ktn-width="75"] { width: 75%; }
    .article-prose img[data-ktn-width="80"] { width: 80%; }
    .article-prose img[data-ktn-width="85"] { width: 85%; }
    .article-prose img[data-ktn-width="90"] { width: 90%; }
    .article-prose img[data-ktn-width="95"] { width: 95%; }
    .article-prose img[data-ktn-width="100"] { width: 100%; }
    .article-prose img[data-ktn-layout="center"], .article-prose img.ktn-img-center { display: block; margin: 16px auto; float: none; }
    .article-prose img[data-ktn-layout="left"], .article-prose img.ktn-img-left { display: block; margin: 16px auto 16px 0; float: none; }
    .article-prose img[data-ktn-layout="right"], .article-prose img.ktn-img-right { display: block; margin: 16px 0 16px auto; float: none; }
    .article-prose img[data-ktn-layout="wrap-left"], .article-prose img.ktn-img-wrap-left { float: left; margin: 6px 22px 14px 0; max-width: 65%; }
    .article-prose img[data-ktn-layout="wrap-right"], .article-prose img.ktn-img-wrap-right { float: right; margin: 6px 0 14px 22px; max-width: 65%; }
    .article-prose h2, .article-prose h3, .article-prose h4, .article-prose hr, .article-prose blockquote, .article-prose .ktn-table-wrap, .article-prose .ktn-callout, .article-prose .ktn-inline-cta, .article-prose .ktn-media-text, .article-prose iframe, .article-prose details { clear: both; }
    .article-prose .ktn-media-text {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 24px;
      align-items: center;
      margin: 26px 0;
    }
    .article-prose .ktn-media-text-left.ktn-media-ratio-35 { grid-template-columns: minmax(0, 35fr) minmax(0, 65fr); }
    .article-prose .ktn-media-text-right.ktn-media-ratio-35 { grid-template-columns: minmax(0, 65fr) minmax(0, 35fr); }
    .article-prose .ktn-media-text-left.ktn-media-ratio-60 { grid-template-columns: minmax(0, 60fr) minmax(0, 40fr); }
    .article-prose .ktn-media-text-right.ktn-media-ratio-60 { grid-template-columns: minmax(0, 40fr) minmax(0, 60fr); }
    .article-prose .ktn-media-text-right .ktn-media-text-media { order: 2; }
    .article-prose .ktn-media-text-right .ktn-media-text-body { order: 1; }
    .article-prose .ktn-media-text-media img { width: 100%; max-width: 100%; height: auto; margin: 0; border-radius: 12px; display: block; object-fit: cover; border: 1px solid var(--ktn-line); }
    .article-prose .ktn-media-text-body > :first-child { margin-top: 0; }
    .article-prose .ktn-media-text-body > :last-child { margin-bottom: 0; }
    .article-prose figcaption { font-size: 13px; color: var(--ktn-muted); margin-top: 8px; }
    .article-prose iframe { width: 100%; aspect-ratio: 16/9; border: 0; border-radius: 12px; margin: 20px 0; }
    .ktn-table-wrap { width: 100%; max-width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; scrollbar-width: thin; margin: 22px 0; border-radius: 10px; border: 1px solid var(--ktn-line); background: var(--ktn-surface); }
    .ktn-table-wrap table { width: 100%; border-collapse: collapse; min-width: 440px; font-size: 14.5px; }
    .ktn-table-wrap th { background: var(--ktn-band); color: var(--ktn-ink); text-align: left; padding: 11px 14px; border-bottom: 1px solid var(--ktn-line); font-weight: 700; }
    .ktn-table-wrap td { padding: 11px 14px; border-bottom: 1px solid var(--ktn-line); vertical-align: top; }
    @media (max-width: 640px) {
      .ktn-table-wrap table { min-width: 100%; font-size: 13.5px; }
      .ktn-table-wrap th, .ktn-table-wrap td { padding: 9px 10px; }
      .article-prose img[data-ktn-layout="wrap-left"],
      .article-prose img.ktn-img-wrap-left,
      .article-prose img[data-ktn-layout="wrap-right"],
      .article-prose img.ktn-img-wrap-right { float: none; width: 100%; max-width: 100%; margin: 14px auto; }
      .article-prose .ktn-media-text,
      .article-prose .ktn-media-text-left.ktn-media-ratio-35,
      .article-prose .ktn-media-text-right.ktn-media-ratio-35,
      .article-prose .ktn-media-text-left.ktn-media-ratio-60,
      .article-prose .ktn-media-text-right.ktn-media-ratio-60 { grid-template-columns: 1fr; gap: 14px; }
      .article-prose .ktn-media-text-right .ktn-media-text-media,
      .article-prose .ktn-media-text-right .ktn-media-text-body { order: 0; }
    }
    .ktn-callout { margin: 24px 0; padding: 18px 20px; border-radius: 12px; border: 1px solid var(--ktn-line); border-left: 3px solid var(--ktn-ink); background: var(--ktn-band); }
    .ktn-callout-note { border-left-color: var(--ktn-ink); background: var(--ktn-band); }
    .ktn-callout-expert { border-left-color: var(--ktn-red); background: var(--ktn-band); border-color: var(--ktn-line); }
    .article-tldr {
      margin: 0 0 24px;
      padding: 18px 20px;
      border-radius: 12px;
      border: 1px solid var(--ktn-line);
      border-left: 3px solid var(--ktn-ink);
      background: var(--ktn-band);
    }
    .article-tldr-label {
      margin: 0 0 6px;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: .06em;
      text-transform: uppercase;
      color: var(--ktn-ink);
    }
    .article-tldr p:last-child { margin: 0; font-size: 15.5px; line-height: 1.65; color: var(--ktn-ink); font-weight: 500; }
    .article-gift-box {
      margin: 0 0 28px;
      padding: 22px 20px;
      border-radius: 14px;
      border: 1px solid var(--ktn-line);
      border-left: 3px solid var(--ktn-red);
      background: var(--ktn-band);
    }
    .article-gift-badge {
      display: inline-flex;
      align-items: center;
      padding: 4px 11px;
      border-radius: 999px;
      border: 1px solid var(--ktn-line);
      font-size: 12px;
      font-weight: 600;
      background: var(--ktn-surface);
      color: #374151;
    }
    .article-gift-box h2 { font-family: var(--font-display); margin: 10px 0 6px; font-size: 20px; line-height: 1.32; color: var(--ktn-ink); }
    .article-gift-box p { margin: 0 0 16px; font-size: 14.5px; line-height: 1.6; color: var(--ktn-muted); }
    .article-gift-actions { display: flex; flex-wrap: wrap; gap: 10px; }
    .article-eeat-box {
      margin-top: 28px;
      padding: 18px 20px;
      border-radius: 14px;
      border: 1px solid var(--ktn-line);
      background: var(--ktn-surface);
      display: flex;
      align-items: flex-start;
      gap: 14px;
    }
    .article-eeat-box h2 { font-family: var(--font-display); margin: 0 0 4px; font-size: 16px; color: var(--ktn-ink); }
    .article-eeat-box p { margin: 2px 0; font-size: 13.5px; line-height: 1.55; color: var(--ktn-muted); }
    .aside-gift { border-left: 3px solid var(--ktn-red); background: var(--ktn-surface); border-color: var(--ktn-line); }
    .aside-gift h3 { font-family: var(--font-display); margin: 8px 0 6px; font-size: 16px; line-height: 1.35; color: var(--ktn-ink); }
    .aside-gift p { margin: 0 0 12px; font-size: 13px; color: var(--ktn-muted); line-height: 1.5; }
    .aside-gift .ktn-btn-pill { width: 100%; }
    .ktn-inline-cta { margin: 24px 0; padding: 18px 20px; border-radius: 12px; border: 1px solid var(--ktn-line); border-left: 4px solid var(--ktn-red); background: var(--ktn-band); }
    .ktn-inline-cta p:last-child { margin-bottom: 0; }
    .article-tags { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 28px; padding-top: 20px; border-top: 1px solid var(--ktn-line); }
    .article-tag { font-size: 12.5px; padding: 5px 11px; border-radius: 999px; background: var(--ktn-band); color: var(--ktn-ink); }
    .article-faq { margin-top: 32px; background: var(--ktn-surface); border: 1px solid var(--ktn-line); border-radius: 14px; padding: 22px; }
    .article-faq h2 { font-family: var(--font-display); margin: 0 0 12px; font-size: 21px; }
    .article-faq details { border-top: 1px solid var(--ktn-band); padding: 12px 0; }
    .article-faq details:first-of-type { border-top: 0; }
    .article-faq summary {
      font-weight: 600;
      cursor: pointer;
      font-size: 15.5px;
      color: var(--ktn-ink);
      min-height: 36px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      list-style: none;
    }
    .article-faq summary::after { content: '+'; font-size: 18px; color: var(--ktn-muted); flex-shrink: 0; }
    .article-faq details[open] summary::after { content: '−'; }
    .article-faq details p { margin: 10px 0 0; font-size: 15px; line-height: 1.65; color: var(--ktn-muted); }
    .article-cta-box {
      margin-top: 32px;
      border-radius: 14px;
      padding: 26px 22px;
      background: var(--ktn-band);
      border: 1px solid var(--ktn-line);
      border-left: 3px solid var(--ktn-red);
    }
    .article-cta-box.is-k12 { border-left-color: var(--ktn-ink); background: var(--ktn-band); border-color: var(--ktn-line); }
    .article-cta-box h2 { font-family: var(--font-display); margin: 10px 0 8px; font-size: 22px; line-height: 1.3; color: var(--ktn-ink); }
    .article-cta-box p { margin: 0 0 18px; font-size: 15px; color: var(--ktn-muted); }
    .article-cta-actions { display: flex; flex-wrap: wrap; gap: 10px; }
    .article-cta-box.is-k12 .ktn-btn-primary { background: var(--ktn-red); border-color: var(--ktn-red); }
    .article-cta-box.is-k12 .ktn-btn-primary:hover { background: var(--ktn-red-dark); border-color: var(--ktn-red-dark); }
    .aside-card {
      background: var(--ktn-surface);
      border: 1px solid var(--ktn-line);
      border-radius: 14px;
      padding: 18px;
      margin-bottom: 16px;
    }
    .aside-card h2 {
      margin: 0 0 8px;
      font-size: 12.5px;
      font-weight: 700;
      letter-spacing: .06em;
      text-transform: uppercase;
      color: var(--ktn-muted);
    }
    .aside-cta {
      border-left: 3px solid var(--ktn-red);
      background: var(--ktn-surface);
    }
    .aside-cta h3 {
      font-family: var(--font-display);
      margin: 8px 0;
      font-size: 17px;
      line-height: 1.35;
      color: var(--ktn-ink);
    }
    .aside-cta p { margin: 0 0 14px; font-size: 13.5px; color: var(--ktn-muted); line-height: 1.55; }
    .aside-cta .ktn-btn-pill { width: 100%; }
    .aside-cta.is-k12 .ktn-btn-primary { background: var(--ktn-red); border-color: var(--ktn-red); }
    .related-sec { margin-top: 44px; padding-top: 28px; border-top: 1px solid var(--ktn-line); }
    .related-sec h2 { font-family: var(--font-display); font-size: 22px; margin: 0 0 18px; }
    .related-grid { display: grid; grid-template-columns: 1fr; gap: 18px; }
    .related-card {
      background: var(--ktn-surface);
      border: 1px solid var(--ktn-line);
      border-radius: 14px;
      overflow: hidden;
      text-decoration: none;
      display: flex;
      flex-direction: column;
      transition: transform .18s ease, border-color .18s ease;
    }
    .related-card:hover { transform: translateY(-2px); border-color: #9CA3AF; }
    .related-card-img { aspect-ratio: 16/10; overflow: hidden; background: var(--ktn-band); }
    .related-card-img img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .35s ease; }
    .related-card:hover .related-card-img img { transform: scale(1.025); }
    .related-card-body { padding: 15px; display: flex; flex-direction: column; gap: 6px; }
    .related-card-body h3 { font-family: var(--font-display); margin: 0; font-size: 16px; line-height: 1.38; color: var(--ktn-ink); }
    .related-card-body span { font-size: 12.5px; color: var(--ktn-muted); }
    @media (min-width: 768px) {
      .article-shell { padding: 32px 24px 24px; }
      .related-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    }
    @media (min-width: 1040px) {
      .article-layout { grid-template-columns: ${hasAsideContent && !(isWideLayout && !toc.length && !giftFile) ? 'minmax(0, 1fr) 276px' : 'minmax(0, 1fr)'}; gap: 44px; }
      .article-toc-mobile { display: none; }
      .article-aside { display: block; position: sticky; top: 84px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .ktn-read-progress { display: none; }
    }
    ${scopedCss}
  `;

  return `${renderSharedHead({
    title: seoTitle,
    description: seoDesc,
    canonical,
    ogType: 'article',
    ogImage: post.cover_image_url || KTN_DEFAULT_OG_IMAGE,
    publishedAt: post.published_at || post.created_at || '',
    modifiedAt: post.updated_at || post.published_at || '',
    jsonLd: buildBlogPostJsonLd(post, cleanOrigin),
    extraCss,
    analyticsConfig,
    noindex: Boolean(post.noindex || isPreview || isEn),
    nonce,
    origin: cleanOrigin,
    lang,
    alternates: detailAlternates,
  })}
<body>
  ${
    isPreview
      ? `<div class="ktn-preview-bar" role="status">Chế độ Xem trước bản nháp (chưa xuất bản công khai · chặn Google lập chỉ mục)</div>`
      : ''
  }
  <div class="ktn-read-progress" id="ktn-read-progress" aria-hidden="true"></div>
  ${renderSharedHeader('/blog', {
    consultHref: consultBlogHref,
    lang,
    switchHref: isEn
      ? `/blog/${encodeURIComponent(post.slug)}`
      : `/en/blog/${encodeURIComponent(post.slug)}`,
  })}
  <main id="noi-dung-chinh" class="article-shell">
    <nav class="article-breadcrumb" aria-label="${isEn ? 'Breadcrumb' : 'Vị trí trang'}">
      <a href="${isEn ? '/en' : '/'}">${isEn ? 'Home' : 'Trang chủ'}</a>
      <span aria-hidden="true">/</span>
      <a href="${isEn ? '/en/blog' : '/blog'}">${isEn ? 'Guides' : 'Cẩm nang'}</a>
    </nav>

    ${
      isEn
        ? `<div class="article-en-notice" role="note">
            <span><strong>Language Note:</strong> This article's body text is written in Vietnamese. Need an English explanation or personalized Chinese study roadmap?</span>
            <a href="${escapeHtml(consultBlogHref)}">Ask our advisor in English →</a>
          </div>`
        : ''
    }

    <div class="article-layout">
      <article class="article-main">
        <a href="${isEn ? '/en/blog' : '/blog'}?chuyen-muc=${encodeURIComponent(cat.id)}" class="article-badge ${isK12 ? 'is-k12' : ''}">${escapeHtml(cat.label)}</a>
        <h1 class="article-title">${escapeHtml(post.title)}</h1>
        <div class="article-author-bar">
          <span class="author-avatar" aria-hidden="true">${escapeHtml(authorInitials)}</span>
          <div class="author-info">
            <span>${isEn ? 'Author: ' : 'Tác giả: '}<strong>${escapeHtml(authorName)}</strong>${
              post.author_title ? ` (${escapeHtml(post.author_title)})` : ''
            }</span>
            <span>· ${Number(post.reading_time_minutes || 3)} ${isEn ? 'min read' : 'phút đọc'}</span>
            <span>· ${isEn ? 'Updated ' : 'Cập nhật '}${escapeHtml(formatViDate(post.updated_at || post.published_at))}</span>
          </div>
        </div>

        ${
          post.cover_image_url
            ? `<figure class="article-cover">
                <img src="${escapeHtml(post.cover_image_url)}" alt="${escapeHtml(
                post.cover_image_alt || post.title
              )}" fetchpriority="high" decoding="async">
              </figure>`
            : ''
        }

        ${
          toc.length >= 2
            ? `<details class="article-toc-mobile">
                <summary>${isEn ? `Table of contents (${toc.length} sections)` : `Nội dung chính trong bài (${toc.length} mục)`}</summary>
                <ul>
                  ${toc
                    .map(
                      (item) =>
                        `<li class="${item.level === 3 ? 'toc-sub' : ''}"><a href="#${escapeHtml(
                          item.id
                        )}">${escapeHtml(item.text)}</a></li>`
                    )
                    .join('')}
                </ul>
              </details>`
            : ''
        }

        ${
          tldrText
            ? `<section class="article-tldr" aria-label="${isEn ? 'Quick summary' : 'Tóm tắt nhanh'}">
                <p class="article-tldr-label">${isEn ? 'Quick Summary for Busy Parents' : 'Tóm tắt nhanh cho ba mẹ bận rộn'}</p>
                <p>${escapeHtml(tldrText)}</p>
              </section>`
            : ''
        }

        ${
          giftFile
            ? `<section class="article-gift-box" aria-label="${isEn ? 'Free study download' : 'Tài liệu tặng miễn phí'}">
                <span class="article-gift-badge">${escapeHtml(giftFile.formatLabel)}</span>
                <h2>${escapeHtml(giftFile.title)}</h2>
                <p>${escapeHtml(giftFile.description)}</p>
                <div class="article-gift-actions">
                  <a href="${escapeHtml(giftFile.url)}"${
                giftFile.isExternal ? ' target="_blank" rel="noopener noreferrer"' : ''
              } data-ktn-track="gift_click" class="ktn-btn-pill ktn-btn-primary">${escapeHtml(giftFile.buttonLabel)}</a>
                  <a href="${escapeHtml(consultGiftHref)}" data-ktn-track="consult_click" class="ktn-btn-pill ktn-btn-outline">${isEn ? 'Get study guide &amp; plan (0 VND)' : 'Nhận kèm hướng dẫn &amp; lịch ôn (0đ)'}</a>
                </div>
              </section>`
            : ''
        }

        <div class="${isScopedMode ? 'ktn-scoped-article' : 'article-prose'}">
          ${safeContentHtml}
        </div>

        <section class="article-eeat-box" aria-label="${isEn ? 'Editorial verification' : 'Thông tin chuyên môn và kiểm duyệt'}">
          <span class="author-avatar" aria-hidden="true">${escapeHtml(authorInitials)}</span>
          <div>
            <h2>${escapeHtml(authorName)}${post.author_title ? ` · ${escapeHtml(post.author_title)}` : ''}</h2>
            <p>${isEn
              ? 'Authored &amp; reviewed academically by Little Kongzi Academy (7B Ao Sen, Ha Dong, Hanoi).'
              : 'Biên soạn &amp; kiểm duyệt học thuật bởi đội ngũ Học Viện Khổng Tử Nhí (Số 7B Ao Sen, Hà Đông, Hà Nội).'}</p>
            <p>${isEn ? 'Last updated: ' : 'Cập nhật nội dung: '}${escapeHtml(formatViDate(post.updated_at || post.published_at))} · ${isEn ? 'Admissions hotline: ' : 'Cần tư vấn lộ trình trực tiếp gọi '}<a href="tel:0988974685">098 897 46 85</a>.</p>
          </div>
        </section>

        ${
          tags.length > 0
            ? `<div class="article-tags">${tags
                .map((t) => `<span class="article-tag">#${escapeHtml(t)}</span>`)
                .join('')}</div>`
            : ''
        }

        ${
          faqs.length > 0
            ? `<section class="article-faq" aria-label="${isEn ? 'Frequently asked questions' : 'Câu hỏi thường gặp'}">
                <h2>${isEn ? 'Frequently Asked Questions' : 'Câu hỏi thường gặp'}</h2>
                ${faqs
                  .map(
                    (f, idx) => `<details ${idx === 0 ? 'open' : ''}>
                      <summary>${escapeHtml(f.question)}</summary>
                      <p>${escapeHtml(f.answer)}</p>
                    </details>`
                  )
                  .join('')}
              </section>`
            : ''
        }

        ${
          cta
            ? `<section class="article-cta-box ${cta.isK12 ? 'is-k12' : ''}">
                <span class="article-badge ${cta.isK12 ? 'is-k12' : ''}">${isEn ? (cta.isK12 ? '1:1 K-12 Tutoring (VN)' : 'Little Kongzi Academy · Chinese') : escapeHtml(cta.badge)}</span>
                <h2>${isEn ? 'Want a personalized study roadmap?' : escapeHtml(cta.title)}</h2>
                <p>${isEn ? 'Book a free consultation with our academic advisor — response within 5–15 minutes (business hours).' : escapeHtml(cta.description)}</p>
                <div class="article-cta-actions">
                  <a href="${escapeHtml(ctaPrimaryHref)}" data-ktn-track="consult_click" class="ktn-btn-pill ktn-btn-primary">${isEn ? 'Chat with an Advisor (Free)' : escapeHtml(cta.primaryLabel)}</a>
                  <a href="${escapeHtml(ctaSecondaryHref)}" data-ktn-track="${
                    String(cta.secondaryHref || '').includes('/book-list') ? 'gift_click' : 'consult_click'
                  }" class="ktn-btn-pill ktn-btn-outline">${isEn ? 'Browse Courses' : escapeHtml(cta.secondaryLabel)}</a>
                </div>
              </section>`
            : ''
        }
      </article>

      <aside class="article-aside" aria-label="${isEn ? 'Table of contents and consultation' : 'Mục lục và tư vấn'}">
        ${
          giftFile
            ? `<div class="aside-card aside-gift">
                <span class="article-gift-badge">${escapeHtml(giftFile.formatLabel)}</span>
                <h3>${escapeHtml(giftFile.title)}</h3>
                <p>${isEn ? 'Download for free or ask our teachers how to use it effectively.' : 'Tải miễn phí về máy hoặc hỏi cô hướng dẫn cách dùng cho bé.'}</p>
                <a href="${escapeHtml(giftFile.url)}"${
                giftFile.isExternal ? ' target="_blank" rel="noopener noreferrer"' : ''
              } data-ktn-track="gift_click" class="ktn-btn-pill ktn-btn-primary">${escapeHtml(giftFile.buttonLabel)}</a>
              </div>`
            : ''
        }
        ${
          toc.length >= 2
            ? `<div class="aside-card aside-toc">
                <h2>${isEn ? 'On this page' : 'Mục lục bài viết'}</h2>
                <ul>
                  ${toc
                    .map(
                      (item) =>
                        `<li class="${item.level === 3 ? 'toc-sub' : ''}"><a href="#${escapeHtml(
                          item.id
                        )}">${escapeHtml(item.text)}</a></li>`
                    )
                    .join('')}
                </ul>
              </div>`
            : ''
        }
        ${
          !giftFile && cta
            ? `<div class="aside-card aside-cta ${cta.isK12 ? 'is-k12' : ''}">
                <span class="article-badge ${cta.isK12 ? 'is-k12' : ''}">${isEn ? 'Little Kongzi Academy' : escapeHtml(cta.badge)}</span>
                <h3>${isEn ? 'Need help choosing the right roadmap?' : (cta.isK12 ? 'Cần tìm gia sư hợp trình độ con?' : 'Cần tư vấn lộ trình phù hợp?')}</h3>
                <p>${isEn ? 'Advisors reply in 5–15 minutes (business hours) with a free 0 VND trial check.' : 'Chuyên viên học thuật phản hồi trong 5–15 phút (giờ làm việc), kiểm tra đầu vào miễn phí.'}</p>
                <a href="${escapeHtml(ctaPrimaryHref)}" data-ktn-track="consult_click" class="ktn-btn-pill ktn-btn-primary">${isEn ? 'Chat with an Advisor' : escapeHtml(cta.primaryLabel)}</a>
              </div>`
            : ''
        }
      </aside>
    </div>

    ${
      relatedPosts.length > 0
        ? `<section class="related-sec">
            <h2>${isEn ? 'Related Guides' : 'Bài viết liên quan'}</h2>
            <div class="related-grid">
              ${relatedPosts
                .slice(0, 3)
                .map(
                  (r) => `<a class="related-card" href="${isEn ? '/en/blog/' : '/blog/'}${encodeURIComponent(r.slug)}">
                    <div class="related-card-img">
                      <img src="${escapeHtml(r.cover_image_url || KTN_DEFAULT_OG_IMAGE)}" alt="${escapeHtml(
                    r.cover_image_alt || r.title
                  )}" loading="lazy" decoding="async">
                    </div>
                    <div class="related-card-body">
                      <h3>${escapeHtml(r.title)}</h3>
                      <span>${Number(r.reading_time_minutes || 3)} ${isEn ? 'min read' : 'phút đọc'}</span>
                    </div>
                  </a>`
                )
                .join('')}
            </div>
          </section>`
        : ''
    }
  </main>
  ${renderSharedFooter({ consultHref: consultBlogHref, lang })}
  ${renderBlogLangSyncScript(nonce)}
  <script${nonce ? ` nonce="${escapeHtml(nonce)}"` : ''}>
    (function(){
      var bar = document.getElementById('ktn-read-progress');
      if (!bar) return;
      var update = function() {
        var doc = document.documentElement;
        var total = doc.scrollHeight - doc.clientHeight;
        bar.style.width = total > 0 ? Math.min(100, Math.max(0, (window.scrollY / total) * 100)).toFixed(1) + '%' : '0%';
      };
      window.addEventListener('scroll', update, { passive: true });
      update();
    })();
  </script>
  <script${nonce ? ` nonce="${escapeHtml(nonce)}"` : ''}>
    (function(){
      var isPreview = ${JSON.stringify(Boolean(isPreview))};
      if (isPreview) return;
      var slug = ${JSON.stringify(String(post.slug || ''))};
      var postId = ${JSON.stringify(String(post.id || ''))};
      if (!slug && !postId) return;
      var dayKey = new Date().toISOString().slice(0, 10);
      var legacyVidKey = 'ktn_blog_vid_' + dayKey;
      var vidKey = 'ktn_blog_vid';
      var vid = '';
      try {
        vid = localStorage.getItem(vidKey) || localStorage.getItem(legacyVidKey) || '';
        if (!vid) {
          vid = 'v_' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
        }
        localStorage.setItem(vidKey, vid);
      } catch (e) {
        vid = 'v_' + Math.random().toString(36).slice(2, 12);
      }
      var qp = new URLSearchParams(window.location.search || '');
      var w = window.innerWidth || 1200;
      var dev = w < 768 ? 'mobile' : (w < 1024 ? 'tablet' : 'desktop');
      var activeSec = 0;
      var maxPct = 0;
      var sentComplete = false;
      var timer = setInterval(function(){
        if (document.visibilityState === 'visible') activeSec += 1;
      }, 1000);
      var trackUrl = '/api/ktn/blog/public/track';
      var queryHints = {
        zarsrc: qp.get('zarsrc') || '',
        gidzl: qp.get('gidzl') || '',
        fbclid: qp.get('fbclid') || '',
        gclid: qp.get('gclid') || '',
        ttclid: qp.get('ttclid') || ''
      };
      var sendEv = function(evType, useBeacon, extraMeta) {
        var meta = extraMeta && typeof extraMeta === 'object' ? extraMeta : {};
        var payload = JSON.stringify({
          slug: slug,
          postId: postId,
          eventType: evType,
          visitorId: vid,
          referrer: document.referrer || '',
          utmSource: qp.get('utm_source') || '',
          utmMedium: qp.get('utm_medium') || '',
          utmCampaign: qp.get('utm_campaign') || '',
          utmContent: qp.get('utm_content') || '',
          utmTerm: qp.get('utm_term') || '',
          refCode: qp.get('ref') || '',
          queryHints: queryHints,
          targetUrl: meta.targetUrl || '',
          linkLabel: meta.linkLabel || '',
          deviceType: dev,
          readSeconds: Math.min(3600, activeSec),
          maxScrollPct: maxPct
        });
        var tryBeacon = function() {
          if (!navigator.sendBeacon) return false;
          try {
            return navigator.sendBeacon(trackUrl, new Blob([payload], { type: 'text/plain;charset=UTF-8' }));
          } catch (e) {
            return false;
          }
        };
        var tryFetch = function(keepaliveFlag) {
          if (typeof fetch !== 'function') return false;
          try {
            fetch(trackUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: payload,
              keepalive: Boolean(keepaliveFlag),
              credentials: 'omit'
            })
              .then(function(r){ return r.text(); })
              .catch(function(){});
            return true;
          } catch (e) {
            return false;
          }
        };
        if (useBeacon) {
          if (!tryBeacon()) {
            tryFetch(true);
          }
        } else {
          if (!tryFetch(true)) {
            tryBeacon();
          }
        }
        if (typeof window.gtag === 'function') {
          try {
            window.gtag('event', 'blog_' + evType, {
              article_slug: slug,
              device_type: dev,
              target_url: meta.targetUrl || undefined
            });
          } catch (e) {}
        }
        if (typeof window.fbq === 'function' && (evType === 'gift_click' || evType === 'consult_click')) {
          try { window.fbq('track', evType === 'consult_click' ? 'Lead' : 'ViewContent', { content_name: slug }); } catch (e) {}
        }
      };
      var checkScroll = function() {
        var doc = document.documentElement;
        var total = doc.scrollHeight - doc.clientHeight;
        if (total > 0) {
          var pct = Math.min(100, Math.max(0, Math.round((window.scrollY / total) * 100)));
          if (pct > maxPct) maxPct = pct;
        }
        if (!sentComplete && maxPct >= 75) {
          sentComplete = true;
          sendEv('read_complete', false);
        }
      };
      window.addEventListener('scroll', checkScroll, { passive: true });
      document.addEventListener('click', function(e) {
        var a = e.target && e.target.closest ? e.target.closest('a,button') : null;
        if (!a) return;
        var href = a.getAttribute('href') || '';
        var label = (a.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
        var explicit = a.getAttribute('data-ktn-track');
        if (explicit) {
          sendEv(explicit, true, { targetUrl: href.slice(0, 300), linkLabel: label });
          return;
        }
        if (href.indexOf('/book-list') !== -1 || href.indexOf('/bo-thu') !== -1) {
          sendEv('gift_click', true, { targetUrl: href.slice(0, 300), linkLabel: label });
        } else if (href.indexOf('/tu-van') !== -1 || href.indexOf('zalo.me') !== -1 || href.indexOf('tel:') === 0) {
          sendEv('consult_click', true, { targetUrl: href.slice(0, 300), linkLabel: label });
        } else if (new RegExp('^https?://', 'i').test(href) && href.indexOf(window.location.hostname) === -1) {
          sendEv('outbound_click', true, { targetUrl: href.slice(0, 300), linkLabel: label });
        }
      });
      var flushReadComplete = function() {
        if (!sentComplete && (maxPct >= 60 || activeSec >= 20)) {
          sentComplete = true;
          sendEv('read_complete', true);
        }
      };
      document.addEventListener('visibilitychange', function() {
        if (document.visibilityState === 'hidden') flushReadComplete();
      });
      window.addEventListener('pagehide', function() {
        clearInterval(timer);
        flushReadComplete();
      });
      sendEv('view', false);
      checkScroll();
    })();
  </script>
  ${injectChatScript || ''}
</body>
</html>`;
}

export function renderBlogNotFoundHtml({
  recentPosts = [],
  origin = KTN_DEFAULT_ORIGIN,
  injectChatScript = '',
  nonce = '',
  lang = 'vi',
}) {
  const isEn = String(lang || '').toLowerCase() === 'en';
  const cleanOrigin = String(origin || KTN_DEFAULT_ORIGIN).replace(/\/$/, '');
  const listPath = isEn ? '/en/blog' : '/blog';
  const extraCss = `
    .nf-box { max-width: 720px; margin: 44px auto; background: var(--ktn-surface); border: 1px solid var(--ktn-line); border-radius: 14px; padding: 36px 22px; text-align: center; }
    .nf-box h1 { font-family: var(--font-display); margin: 0 0 10px; font-size: 28px; color: var(--ktn-ink); }
    .nf-box p { color: var(--ktn-muted); margin: 0 0 22px; }
    .nf-list { text-align: left; margin-top: 26px; border-top: 1px solid var(--ktn-line); padding-top: 18px; display: grid; gap: 10px; }
    .nf-list a { font-weight: 600; color: var(--ktn-red); text-decoration: none; min-height: 36px; display: inline-flex; align-items: center; }
    .nf-list a:hover { text-decoration: underline; text-underline-offset: 3px; }
  `;
  return `${renderSharedHead({
    title: isEn ? 'Article Not Found — Little Kongzi Academy' : 'Không tìm thấy bài viết — Học Viện Khổng Tử Nhí',
    description: isEn
      ? 'The study guide you requested is currently unavailable or moved to a new URL.'
      : 'Bài viết bạn tìm hiện không còn hiển thị hoặc đã chuyển sang đường dẫn mới.',
    canonical: `${cleanOrigin}${listPath}`,
    extraCss,
    noindex: true,
    nonce,
    origin: cleanOrigin,
    lang,
  })}
<body>
  ${renderSharedHeader('/blog', { lang })}
  <main id="noi-dung-chinh" class="ktn-container">
    <div class="nf-box">
      <h1>${isEn ? 'This study guide is currently unavailable' : 'Bài viết này hiện không còn hiển thị'}</h1>
      <p>${isEn ? 'The link may have changed or the guide is being updated.' : 'Có thể đường dẫn đã thay đổi hoặc bài viết đang được cập nhật nội dung mới.'}</p>
      <a href="${listPath}" class="ktn-btn-pill ktn-btn-primary">${isEn ? 'Back to Study Guides' : 'Quay về trang Cẩm nang'}</a>
      ${
        recentPosts.length > 0
          ? `<div class="nf-list">
              <strong>${isEn ? 'Latest study guides:' : 'Bài viết mới nhất dành cho ba mẹ & học viên:'}</strong>
              ${recentPosts
                .slice(0, 5)
                .map((p) => `<a href="${listPath}/${encodeURIComponent(p.slug)}">→ ${escapeHtml(p.title)}</a>`)
                .join('')}
            </div>`
          : ''
      }
    </div>
  </main>
  ${renderSharedFooter({ lang })}
  ${renderBlogLangSyncScript(nonce)}
  ${injectChatScript || ''}
</body>
</html>`;
}
