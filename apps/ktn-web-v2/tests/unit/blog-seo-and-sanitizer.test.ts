import { describe, expect, it } from 'vitest';
import {
  analyzeArticleSeo,
  convertMarkdownToSafeHtml,
  parseSmartPastedArticle,
  slugifyVietnamese,
} from '../../src/features/blog/seoAnalyzer';
import {
  buildBlogAnalyticsCsv,
  buildCampaignShareUrl,
  extractAnalyticsId,
} from '../../src/features/blog/analyticsHelpers';
import {
  buildBlogPostJsonLd,
  convertLegacyIzTeachHtmlToCleanArticle,
  extractTocAndMetrics,
  renderBlogDetailHtml,
  renderLlmsTxt,
  sanitizeBlogHtml,
// @ts-ignore ESM worker helper without .d.ts
} from '../../../../blog-public-page.mjs';

describe('KTN Blog SEO Analyzer & Slugifier', () => {
  it('converts Vietnamese titles with đ/Đ and accents into clean URL slugs', () => {
    expect(slugifyVietnamese('Độ tuổi vàng học Tiếng Trung cho bé 5–6 tuổi!')).toBe(
      'do-tuoi-vang-hoc-tieng-trung-cho-be-5-6-tuoi'
    );
    expect(slugifyVietnamese('  Đánh giá   năng lực & ôn thi HSK 3.0  ')).toBe(
      'danh-gia-nang-luc-on-thi-hsk-3-0'
    );
  });

  it('scores a minimal draft low and a complete SEO article >= 80', () => {
    const poor = analyzeArticleSeo({
      title: 'Ngắn',
      contentHtml: '<p>Nội dung ngắn</p>',
    });
    expect(poor.score).toBeLessThan(50);

    const longParagraphs = Array.from({ length: 12 }, (_, g) =>
      `<p>${Array.from({ length: 10 }, (_, j) => `chữ Hán lộ trình học tập số ${g * 10 + j + 1}`).join(' ')}</p>`
    ).join('');
    const rich = analyzeArticleSeo({
      title: 'Lộ trình học tiếng Trung cho bé 5 tuổi nhẹ nhàng hiệu quả',
      seoTitle: 'Lộ trình học tiếng Trung cho bé 5 tuổi nhẹ nhàng hiệu quả',
      seoDescription:
        'Khám phá lộ trình học tiếng Trung cho bé 5 tuổi tại Học Viện Khổng Tử Nhí qua Pinyin, đồng dao, 214 bộ thủ và video tương tác sinh động.',
      slug: 'lo-trinh-hoc-tieng-trung-cho-be-5-tuoi',
      focusKeyword: 'tiếng trung cho bé 5 tuổi',
      tldrSummary:
        'Bé 5 tuổi nên làm quen tiếng Trung qua nghe phản xạ và 214 bộ thủ tượng hình 15 phút mỗi ngày.',
      coverImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/blog/cover.jpg',
      coverImageAlt: 'Bé 5 tuổi vui học tiếng Trung',
      contentHtml: `<p>Giai đoạn 5 tuổi là lúc học tiếng trung cho bé 5 tuổi rất thuận lợi.</p>
        <h2>1. Vì sao nên bắt đầu sớm?</h2>${longParagraphs}
        <div data-ktn-callout="expert" class="ktn-callout ktn-callout-expert"><p><strong>Góc chuyên gia Khổng Tử Nhí:</strong> Cô giáo luôn cho bé nghe nhạc và đọc vần điệu trước khi viết nét.</p></div>
        <h2>2. Lộ trình học tại Khổng Tử Nhí</h2><p><img src="https://d21acfi38wn3iy.cloudfront.net/img.jpg" alt="Minh họa lớp học" /> Xem thêm <a href="/tu-van">tư vấn lộ trình</a>.</p>`,
      faqs: [
        { question: 'Bé 5 tuổi học được không?', answer: 'Hoàn toàn được ạ.' },
        { question: 'Học phí thế nào?', answer: 'Khóa video từ 360.000đ/tháng.' },
      ],
    });
    expect(rich.wordCount).toBeGreaterThanOrEqual(600);
    expect(rich.score).toBeGreaterThanOrEqual(85);
    expect(rich.gradeColor).toBe('green');
    expect(rich.warnings).toHaveLength(0);

    // Không cộng khống điểm từ khóa khi focusKeyword bỏ trống + cảnh báo chữ mẫu/câu sáo rỗng
    const noKeywordDraft = analyzeArticleSeo({
      title: 'Tặng trọn bộ [Tên tài liệu] cho bé 6 tuổi tại Học Viện',
      seoDescription: 'Đây là giải pháp toàn diện và nâng tầm trải nghiệm giúp bé 100% giỏi ngay sau một tuần học tại trung tâm.',
      slug: 'tang-tron-bo-tai-lieu',
      focusKeyword: '',
      contentHtml: '<p>Nội dung thử [độ tuổi] còn sót chữ mẫu.</p>',
    });
    const titleChk = noKeywordDraft.checks.find((c) => c.id === 'title');
    expect(titleChk?.passed).toBe(false);
    expect(titleChk?.points).toBeLessThan(15);
    expect(noKeywordDraft.warnings.some((w) => w.id === 'placeholder_leftover')).toBe(true);
    expect(noKeywordDraft.warnings.some((w) => w.id === 'ai_cliche')).toBe(true);
  });

  it('converts Markdown from AI assistants into clean HTML and ignores plain prose', () => {
    expect(convertMarkdownToSafeHtml('Đây chỉ là một đoạn văn bình thường.')).toBeNull();

    const md = `## 1. Giới thiệu lộ trình\n\nNội dung **rất quan trọng** cho bé.\n\n- Ý thứ nhất\n- Ý thứ hai\n\n| Cột A | Cột B |\n| --- | --- |\n| HSK1 | 360k |`;
    const html = convertMarkdownToSafeHtml(md);
    expect(html).toContain('<h2>1. Giới thiệu lộ trình</h2>');
    expect(html).toContain('<strong>rất quan trọng</strong>');
    expect(html).toContain('<ul><li>Ý thứ nhất</li><li>Ý thứ hai</li></ul>');
    expect(html).toContain('<table><thead><tr><th>Cột A</th><th>Cột B</th></tr></thead>');
  });
});

describe('KTN Server HTML Sanitizer, TOC, JSON-LD & Legacy Converter', () => {
  it('strips XSS vectors while keeping safe editorial structures and generating TOC ids', () => {
    const dirty = `
      <script>alert('xss')</script>
      <style>body { display: none; }</style>
      <h1>Tiêu đề phụ trong bài</h1>
      <p onclick="evil()">Đoạn văn <a href="javascript:alert(1)">xấu</a> và <a href="https://example.com">link ngoài</a>.</p>
      <img src="https://cdn.example.com/a.jpg" onerror="evil()" alt="Ảnh minh họa" />
      <table><thead><tr><th>Mục</th></tr></thead><tbody><tr><td>Nội dung</td></tr></tbody></table>
      <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>
      <iframe src="https://evil.example.com/embed"></iframe>
    `;
    const clean = sanitizeBlogHtml(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('<style');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('javascript:');
    expect(clean).not.toContain('evil.example.com');
    expect(clean).toContain('<h2>Tiêu đề phụ trong bài</h2>');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).toContain('<div class="ktn-table-wrap"><table>');
    expect(clean).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');

    const metrics = extractTocAndMetrics(clean);
    expect(metrics.toc).toHaveLength(1);
    expect(metrics.toc[0]).toMatchObject({
      id: 'tieu-de-phu-trong-bai',
      level: 2,
      text: 'Tiêu đề phụ trong bài',
    });
    expect(metrics.html).toContain('<h2 id="tieu-de-phu-trong-bai">');
  });

  it('builds EducationalOrganization + BlogPosting + BreadcrumbList + LearningResource + FAQPage JSON-LD', () => {
    const jsonLd = buildBlogPostJsonLd({
      slug: 'hoc-tieng-trung-tre-em',
      title: 'Học tiếng Trung trẻ em',
      seo_title: 'Học tiếng Trung trẻ em chuẩn sư phạm',
      seo_description: 'Mô tả ngắn chuẩn SEO.',
      tldr_summary: 'Trẻ 5 tuổi nên nghe phản xạ 15 phút mỗi ngày.',
      gift_file_json: {
        title: 'Bộ vở tập viết chữ Hán YCT 1',
        url: '/book-list',
        description: 'Tải miễn phí bản in A4.',
      },
      category: 'tai-lieu-mien-phi',
      author_display_name: 'ThS. Huyền',
      published_at: '2026-11-20T00:00:00Z',
      updated_at: '2026-11-21T00:00:00Z',
      word_count: 850,
      faq_json: [{ question: 'Bé 5 tuổi học được không?', answer: 'Được ạ.' }],
    });
    const types = jsonLd['@graph'].map((n: { '@type': string }) => n['@type']);
    expect(types).toEqual([
      'EducationalOrganization',
      'BlogPosting',
      'BreadcrumbList',
      'LearningResource',
      'FAQPage',
    ]);
    const org = jsonLd['@graph'][0] as { sameAs?: string[] };
    expect(org.sameAs).toContain('https://www.facebook.com/lophoctiengtrung.be/');

    const html = renderBlogDetailHtml({
      post: {
        slug: 'hoc-tieng-trung-tre-em',
        title: 'Học tiếng Trung trẻ em',
        tldr_summary: 'Trẻ 5 tuổi nên nghe phản xạ 15 phút mỗi ngày.',
        gift_file_json: {
          title: 'Bộ vở tập viết chữ Hán YCT 1',
          url: '/book-list',
          description: 'Tải miễn phí bản in A4.',
          formatLabel: 'PDF · 0đ',
          buttonLabel: 'Tải file ngay',
        },
        category: 'tai-lieu-mien-phi',
        author_display_name: 'ThS. Vũ Thị Ngọc Huyền',
        content_html: '<p>Nội dung bài viết.</p>',
      },
    });
    expect(html).toContain('article-tldr');
    expect(html).toContain('article-gift-box');
    expect(html).toContain('/tu-van?nguon=tang-file&amp;bai=hoc-tieng-trung-tre-em');
    expect(html).toContain('article-eeat-box');

    const llms = renderLlmsTxt({
      posts: [
        {
          slug: 'hoc-tieng-trung-tre-em',
          title: 'Học tiếng Trung trẻ em',
          category: 'tai-lieu-mien-phi',
          tldr_summary: 'Tóm tắt ngắn.',
        },
      ],
    });
    expect(llms).toContain('360.000đ/tháng');
    expect(llms).toContain('https://khongtunhi.com/blog/hoc-tieng-trung-tre-em');
  });

  it('parses pasted Word/Docs/AI article with full metadata, callouts, numbered FAQ, and trailing conclusion', () => {
    const raw = `Dưới đây là bài viết hoàn chỉnh chuẩn Học Viện Khổng Tử Nhí dành cho bạn:

# Lộ trình học YCT 1 cho bé 7 tuổi nhẹ nhàng tại nhà
Từ khóa chính: lộ trình học YCT 1 cho bé 7 tuổi
Tiêu đề Google: Lộ trình học YCT 1 cho bé 7 tuổi nhẹ nhàng hiệu quả
Mô tả Google: Hướng dẫn ba mẹ xây dựng lộ trình học YCT 1 cho bé 7 tuổi tại nhà qua Pinyin, bộ thủ và video Khổng Tử Nhí từ 360.000đ/tháng.
Thẻ chủ đề: tiếng trung trẻ em, YCT 1, 214 bộ thủ
Mô tả ảnh bìa: Bé 7 tuổi hào hứng luyện đọc Pinyin cùng cô giáo
Tóm tắt nhanh: Bé 7 tuổi chỉ cần 15 phút mỗi ngày học 5 từ kèm bộ thủ tượng hình là nắm chắc YCT 1 sau 3 tháng.

## 1. Trọng tâm giai đoạn đầu
Nội dung **quan trọng** cho phụ huynh khi ***đồng hành*** cùng con.

---

> **Góc chuyên gia Khổng Tử Nhí:** Ba mẹ không nên ép bé chép phạt chữ Hán trong tháng đầu tiên.

## 5. Câu hỏi thường gặp
**1. Bé 7 tuổi chưa học tiếng Trung bao giờ có học được không?**
Trả lời: Hoàn toàn được, lớp bắt đầu từ Pinyin và bộ thủ cơ bản.
2. Mỗi tuần học mấy buổi?
Đáp: 2 buổi tương tác cùng giáo viên.

## Lời kết đồng hành cùng ba mẹ
Nếu ba mẹ cần cô kiểm tra phát âm miễn phí cho bé, hãy [nhắn chuyên viên tư vấn](/tu-van) ngay nhé.`;
    const parsed = parseSmartPastedArticle(raw);
    expect(parsed.title).toBe('Lộ trình học YCT 1 cho bé 7 tuổi nhẹ nhàng tại nhà');
    expect(parsed.focusKeyword).toBe('lộ trình học YCT 1 cho bé 7 tuổi');
    expect(parsed.seoTitle).toBe('Lộ trình học YCT 1 cho bé 7 tuổi nhẹ nhàng hiệu quả');
    expect(parsed.seoDescription).toContain('360.000đ/tháng');
    expect(parsed.tags).toEqual(['tiếng trung trẻ em', 'YCT 1', '214 bộ thủ']);
    expect(parsed.coverImageAlt).toContain('Bé 7 tuổi hào hứng');
    expect(parsed.tldrSummary).toContain('15 phút mỗi ngày');
    expect(parsed.contentHtml).toContain('<h2>1. Trọng tâm giai đoạn đầu</h2>');
    expect(parsed.contentHtml).toContain('<strong><em>đồng hành</em></strong>');
    expect(parsed.contentHtml).toContain('data-ktn-callout="expert"');
    expect(parsed.contentHtml).toContain('<hr />');
    expect(parsed.contentHtml).toContain('Lời kết đồng hành cùng ba mẹ');
    expect(parsed.contentHtml).toContain('href="/tu-van"');
    expect(parsed.faqs).toHaveLength(2);
    expect(parsed.faqs[0].question).toBe('Bé 7 tuổi chưa học tiếng Trung bao giờ có học được không?');
    expect(parsed.faqs[0].answer).toContain('Pinyin');

    // Rich HTML từ Google Docs (có <b style="font-weight:normal"> và <table>)
    const docsHtml = `<b style="font-weight:normal"><h1>Học Tiếng Trung Qua Bộ Thủ</h1><h2>Vì sao dễ nhớ?</h2><table><tr><th>Bước</th><th>Thời lượng</th></tr><tr><td>Nghe kể chuyện</td><td>10 phút</td></tr></table></b>`;
    const docsParsed = parseSmartPastedArticle(
      'Học Tiếng Trung Qua Bộ Thủ\nVì sao dễ nhớ?\nNghe kể chuyện 10 phút',
      docsHtml
    );
    expect(docsParsed.title).toBe('Học Tiếng Trung Qua Bộ Thủ');
    expect(docsParsed.contentHtml).toContain('<table>');
    expect(docsParsed.contentHtml).toContain('<h2>Vì sao dễ nhớ?</h2>');
    expect(docsParsed.contentHtml).not.toContain('font-weight:normal');
  });

  it('cleans legacy izTeach HTML and infers K12 category & CTA preset', () => {
    const res = convertLegacyIzTeachHtmlToCleanArticle(
      `<script>gtag('js', new Date());</script><style>body:has(#x){color:red}</style><h2>Gia sư Toán lớp 6</h2><p>Bám sát sách Kết nối tri thức.</p>`,
      'Gia Sư Kèm 1:1 THCS (Lớp 6–9)'
    );
    expect(res.category).toBe('gia-su-k12');
    expect(res.ctaPreset).toBe('k12_tutor');
    expect(res.contentHtml).not.toContain('gtag');
    expect(res.contentHtml).not.toContain('<style');
    expect(res.contentHtml).toContain('Gia sư Toán lớp 6');
  });

  it('parses messy AI output: strips heading emojis, parses borderless tables, embeds YouTube, catches FAQ variants and removes trailing AI outros', () => {
    const messyAi = `Tuyệt vời! Dưới đây là bài viết dành cho phụ huynh:

# 🔥 Cách giúp bé nhớ nhanh chữ Hán

## 📌 1. Bảng lộ trình gợi ý

Giai đoạn | Hoạt động | Thời lượng
Tuần 1–2 | Nghe audio Pinyin | 10 phút
Tuần 3–4 | Ghép bộ thủ | 12 phút

https://www.youtube.com/watch?v=dQw4w9WgXcQ

## 👉 2. Câu hỏi thường gặp khi cho bé mới bắt đầu

**1. Học có khó không?**
Trả lời: Không khó nếu chia nhỏ 10 phút mỗi tối.
**2. Mỗi ngày mấy từ?**
Trả lời: 3–5 từ mới.

---
Bạn có muốn mình viết thêm bài đăng Facebook hoặc kịch bản video TikTok không? Nếu cần điều chỉnh giọng văn, cứ nhắn mình nhé!`;

    const parsed = parseSmartPastedArticle(messyAi);
    expect(parsed.title).toBe('Cách giúp bé nhớ nhanh chữ Hán');
    expect(parsed.contentHtml).toContain('<h2>1. Bảng lộ trình gợi ý</h2>');
    expect(parsed.contentHtml).toContain('<table><thead><tr><th>Giai đoạn</th>');
    expect(parsed.contentHtml).toContain('<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"');
    expect(parsed.contentHtml).not.toContain('kịch bản video TikTok');
    expect(parsed.contentHtml).not.toContain('Tuyệt vời');
    expect(parsed.faqs).toHaveLength(2);
    expect(parsed.faqs[0].question).toBe('Học có khó không?');
  });

  it('flags mismatched KTN tuition and AI clichés while keeping inline code & clean TOC in SSR sanitizer', () => {
    const seo = analyzeArticleSeo({
      title: 'Khóa học tiếng Trung giá rẻ bất ngờ',
      focusKeyword: 'tiếng trung trẻ em',
      contentHtml:
        '<p>Hành trình chinh phục tiếng trung trẻ em là chìa khóa vàng chỉ từ 200.000đ/tháng hoặc 50.000đ/buổi với công thức <code>x² + 2x = 0</code>.</p>',
    });
    const warningIds = seo.warnings.map((w) => w.id);
    expect(warningIds).toContain('tuition_mismatch');
    expect(warningIds).toContain('ai_cliche');

    const safe = sanitizeBlogHtml(
      '<h2>🔥 1. Công thức mẫu</h2><p>Giải <code>2x + 5 = 15</code></p><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>'
    );
    expect(safe).toContain('<code>2x + 5 = 15</code>');
    expect(safe).toContain('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    const metrics = extractTocAndMetrics(safe);
    expect(metrics.toc[0].text).toBe('1. Công thức mẫu');
  });

  it('injects validated GA4, Google Search Console, Cloudflare Analytics tags and tracking hooks safely in SSR detail HTML', () => {
    const html = renderBlogDetailHtml({
      post: {
        id: 'TEST-ANALYTICS-01',
        slug: 'tang-giao-trinh-yct-0d',
        title: 'Tặng giáo trình YCT 0đ cho bé',
        seo_description: 'Tải miễn phí giáo trình YCT chuẩn cho học sinh tiểu học.',
        category: 'tai-lieu-mien-phi',
        cta_preset: 'kids_chinese',
        content_html: '<p>Nội dung hướng dẫn ba mẹ.</p>',
        gift_file_json: {
          title: 'Bộ YCT 1-4 PDF',
          url: '/book-list',
          formatLabel: 'PDF 0đ',
          buttonLabel: 'Tải ngay',
        },
        author_display_name: 'ThS. Vũ Thị Ngọc Huyền',
        updated_at: '2026-12-01T00:00:00.000Z',
      },
      analyticsConfig: {
        ga4MeasurementId: 'G-KTN2026TEST',
        googleSiteVerification: 'ktn-gsc-verify-token-2026',
        cfAnalyticsToken: '0123456789abcdef0123456789abcdef',
        metaPixelId: '987654321012345',
      },
    });

    expect(html).toContain('gtag/js?id=G-KTN2026TEST');
    expect(html).toContain('name="google-site-verification" content="ktn-gsc-verify-token-2026"');
    expect(html).toContain('static.cloudflareinsights.com/beacon.min.js');
    expect(html).toContain("fbq('init',\"987654321012345\")");
    expect(html).toContain('data-ktn-track="gift_click"');
    expect(html).toContain('data-ktn-track="consult_click"');
    expect(html).toContain('/tu-van?nguon=blog&amp;bai=tang-giao-trinh-yct-0d');
    expect(html).toContain('/api/ktn/blog/public/track');

    // Malformed / XSS attempt must be blocked
    const unsafeAttempt = renderBlogDetailHtml({
      post: {
        id: 'TEST-XSS',
        slug: 'test-xss',
        title: 'Test',
        category: 'tieng-trung-tre-em',
        content_html: '<p>Ok</p>',
      },
      analyticsConfig: {
        ga4MeasurementId: 'G-BAD"><script>alert(1)</script>',
        googleSiteVerification: '" onerror="alert(1)',
        cfAnalyticsToken: 'not-hex',
        metaPixelId: 'abc<script>',
      },
    });
    expect(unsafeAttempt).not.toContain('alert(1)');
    expect(unsafeAttempt).not.toContain('google-site-verification');
    expect(unsafeAttempt).not.toContain('cloudflareinsights');
  });

  it('auto-extracts pasted GA4/GSC/Cloudflare/Pixel snippets, builds clean UTM links, and exports BOM-safe CSV', () => {
    expect(
      extractAnalyticsId('ga4', `<script async src="https://www.googletagmanager.com/gtag/js?id=g-ab12cd34ef"></script>`)
    ).toEqual({ value: 'G-AB12CD34EF', extracted: true, valid: true });

    expect(
      extractAnalyticsId('gsc', `<meta name="google-site-verification" content="ktn-verify-token_2026" />`)
    ).toEqual({ value: 'ktn-verify-token_2026', extracted: true, valid: true });

    expect(
      extractAnalyticsId('cf', `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "0123456789abcdef0123456789abcdef"}'></script>`)
    ).toEqual({ value: '0123456789abcdef0123456789abcdef', extracted: true, valid: true });

    expect(
      extractAnalyticsId('pixel', `fbq('init', '123456789012345');`)
    ).toEqual({ value: '123456789012345', extracted: true, valid: true });

    expect(
      buildCampaignShareUrl('https://khongtunhi.com/', 'tang-giao-trinh-yct', 'zalo', 'Tặng file tháng 12')
    ).toBe('https://khongtunhi.com/blog/tang-giao-trinh-yct?utm_source=zalo&utm_medium=social&utm_campaign=tang-file-thang-12');

    const csv = buildBlogAnalyticsCsv([
      {
        id: '1',
        slug: 'bai-test',
        title: 'Bài viết "chuẩn", có dấu phẩy',
        category: 'tai-lieu-mien-phi',
        hasGift: true,
        authorDisplayName: 'Cô Huyền',
        views: 150,
        uniqueReaders: 120,
        giftClicks: 40,
        consultClicks: 12,
        readCompletes: 95,
        completionRatePct: 63,
        avgReadSeconds: 80,
      },
    ]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Bài viết ""chuẩn"", có dấu phẩy"');
    expect(csv).toContain('https://khongtunhi.com/blog/bai-test');
  });

  it('flags sub-threshold K12 per-session tuition (<115.000đ/buổi) and accepts valid 115.000đ/buổi', () => {
    const lowK12 = analyzeArticleSeo({
      title: 'Gia sư K12 tại nhà cho học sinh tiểu học',
      category: 'gia-su-k12',
      contentHtml: '<p>Học phí gia sư kèm 1:1 chỉ từ 100.000đ/buổi cho học sinh lớp 3.</p>',
    });
    expect(lowK12.warnings.some((w) => w.id === 'tuition_mismatch')).toBe(true);

    const validK12 = analyzeArticleSeo({
      title: 'Gia sư K12 tại nhà cho học sinh tiểu học',
      category: 'gia-su-k12',
      contentHtml: '<p>Học phí gia sư kèm 1:1 tại Khổng Tử Nhí từ 115.000đ/buổi.</p>',
    });
    expect(validK12.warnings.some((w) => w.id === 'tuition_mismatch')).toBe(false);
  });

  it('cleans rich HTML drag-copy: strips AI chatter, metadata paragraphs, converts callouts, and deduplicates FAQs', () => {
    const richHtml = `
      <p>Dưới đây là bài viết hoàn chỉnh chuẩn SEO cho Học Viện Khổng Tử Nhí:</p>
      <h1>Lộ trình học YCT 1 cho bé 7 tuổi</h1>
      <p><strong>Từ khóa chính:</strong> học YCT 1 cho bé 7 tuổi</p>
      <p><strong>Tiêu đề Google:</strong> Lộ trình học YCT 1 cho bé 7 tuổi tại nhà</p>
      <p><strong>Mô tả Google:</strong> Hướng dẫn lộ trình YCT 1 nhẹ nhàng 15 phút mỗi ngày cùng Khổng Tử Nhí.</p>
      <p><strong>Tóm tắt nhanh:</strong> Bé 7 tuổi học YCT 1 hiệu quả khi kết hợp Pinyin và 214 bộ thủ tượng hình.</p>
      <h2>1. Bước khởi đầu nhẹ nhàng</h2>
      <p>Ba mẹ nên cho con làm quen phát âm qua video ngắn.</p>
      <blockquote><p><strong>Góc chuyên gia Khổng Tử Nhí:</strong> Không ép bé viết quá 15 phút mỗi tối.</p></blockquote>
      <h2>Câu hỏi thường gặp</h2>
      <p><strong>1. Bé 7 tuổi chưa biết chữ Hán có theo kịp không?</strong></p>
      <p>Hoàn toàn kịp vì chương trình đi từ nền tảng Pinyin.</p>
      <p>Hy vọng bài viết trên giúp ích cho ba mẹ nhé!</p>
    `;
    const plain = [
      'Dưới đây là bài viết hoàn chỉnh chuẩn SEO cho Học Viện Khổng Tử Nhí:',
      'Lộ trình học YCT 1 cho bé 7 tuổi',
      'Từ khóa chính: học YCT 1 cho bé 7 tuổi',
      'Tiêu đề Google: Lộ trình học YCT 1 cho bé 7 tuổi tại nhà',
      'Mô tả Google: Hướng dẫn lộ trình YCT 1 nhẹ nhàng 15 phút mỗi ngày cùng Khổng Tử Nhí.',
      'Tóm tắt nhanh: Bé 7 tuổi học YCT 1 hiệu quả khi kết hợp Pinyin và 214 bộ thủ tượng hình.',
      '1. Bước khởi đầu nhẹ nhàng',
      'Ba mẹ nên cho con làm quen phát âm qua video ngắn.',
      'Góc chuyên gia Khổng Tử Nhí: Không ép bé viết quá 15 phút mỗi tối.',
      'Câu hỏi thường gặp',
      '1. Bé 7 tuổi chưa biết chữ Hán có theo kịp không?',
      'Hoàn toàn kịp vì chương trình đi từ nền tảng Pinyin.',
      'Hy vọng bài viết trên giúp ích cho ba mẹ nhé!',
    ].join('\n');

    const parsed = parseSmartPastedArticle(plain, richHtml);
    expect(parsed.title).toBe('Lộ trình học YCT 1 cho bé 7 tuổi');
    expect(parsed.focusKeyword).toBe('học YCT 1 cho bé 7 tuổi');
    expect(parsed.seoTitle).toBe('Lộ trình học YCT 1 cho bé 7 tuổi tại nhà');
    expect(parsed.tldrSummary).toContain('214 bộ thủ tượng hình');
    expect(parsed.contentHtml).toContain('data-ktn-callout="expert"');
    expect(parsed.contentHtml).not.toContain('Dưới đây là bài viết');
    expect(parsed.contentHtml).not.toContain('Từ khóa chính:');
    expect(parsed.contentHtml).not.toContain('Tóm tắt nhanh:');
    expect(parsed.contentHtml).not.toContain('Câu hỏi thường gặp');
    expect(parsed.contentHtml).not.toContain('Hy vọng bài viết trên');
    expect(parsed.faqs.length).toBeGreaterThanOrEqual(1);
    expect(parsed.faqs[0].question).toContain('Bé 7 tuổi chưa biết chữ Hán');
  });
});
