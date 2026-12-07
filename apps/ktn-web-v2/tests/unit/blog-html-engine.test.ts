// @vitest-environment node
import { describe, expect, it } from 'vitest';
// @ts-ignore Zero-dep ESM worker HTML engine
import { autoTagArticleLinks, decodeHtmlEntitiesFull, sanitizeAndScopeCss, sanitizeBlogHtmlV2 } from '../../../../blog-html-engine.mjs';
// @ts-ignore Zero-dep ESM public blog renderer
import { buildBlogSecurityHeaders, extractTocAndMetrics, renderAnalyticsHeadTags, renderBlogDetailHtml, renderBlogRssXml } from '../../../../blog-public-page.mjs';

describe('blog-html-engine & blog-public-page security/render invariants', () => {
  it('blocks scripts, event handlers, obfuscated javascript: URLs and balances unclosed tags', () => {
    const dirty = `
      <section class="hero-card" style="padding:16px">
        <h2 class="sec-title">Lộ trình học <script>alert(1)</script></h2>
        <p onclick="steal()">Nội dung chưa đóng thẻ
        <img src="&#x6A;avascript:alert(1)" onerror="fetch('evil')" alt="bad" />
        <a href="javascript:void(0)">Bấm</a>
        <a href="https://example.com/tai-lieu" title="ngoài">Link ngoài</a>
        <iframe src="https://evil.example.com/x"></iframe>
        <iframe src="https://www.youtube.com/embed/abc12345"></iframe>
      </section>
    `;

    const cleanScoped = sanitizeBlogHtmlV2(dirty, { mode: 'scoped_html' });
    expect(cleanScoped).not.toContain('<script');
    expect(cleanScoped).not.toContain('alert(1)');
    expect(cleanScoped).not.toContain('onclick');
    expect(cleanScoped).not.toContain('onerror');
    expect(cleanScoped).not.toContain('javascript:');
    expect(cleanScoped).not.toContain('evil.example.com');
    expect(cleanScoped).toContain('youtube-nocookie.com/embed/abc12345');
    expect(cleanScoped).toContain('class="hero-card"');
    expect(cleanScoped).toContain('</p>');
    expect(cleanScoped).toContain('</section>');

    const cleanEditorial = sanitizeBlogHtmlV2(
      '<p class="foo" style="color:red">Đoạn văn <img src="https://khongtunhi.com/a.webp" width="800" height="450" alt="Ảnh" /></p>',
      { mode: 'editorial' }
    );
    expect(cleanEditorial).not.toContain('class="foo"');
    expect(cleanEditorial).not.toContain('style="color:red"');
    expect(cleanEditorial).toContain('width="800"');
    expect(cleanEditorial).toContain('height="450"');
  });

  it('decodes hex/decimal HTML entities cleanly without double decoding bugs', () => {
    expect(decodeHtmlEntitiesFull('&#x6A;&#97;vascript&#58;alert(1)')).toBe('javascript:alert(1)');
  });

  it('scopes arbitrary CSS under .ktn-scoped-article, supports @media/@keyframes and blocks fixed/import/</style>', () => {
    const rawCss = `
      @import url("https://evil.com/x.css");
      body { background: #fff; position: fixed; top: 0; }
      .card, .box > h2 { color: #111827; padding: 12px; }
      @media (max-width: 600px) {
        .card { padding: 8px; }
      }
      @keyframes fadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      </style><script>alert(1)</script>
    `;
    const scoped = sanitizeAndScopeCss(rawCss, '.ktn-scoped-article');
    expect(scoped).not.toContain('@import');
    expect(scoped).not.toContain('position: fixed');
    expect(scoped).not.toContain('</style>');
    expect(scoped).not.toContain('<script>');
    expect(scoped).toContain('.ktn-scoped-article');
    expect(scoped).toContain('.ktn-scoped-article .card');
    expect(scoped).toContain('.ktn-scoped-article .box > h2');
    expect(scoped).toContain('@media (max-width: 600px)');
    expect(scoped).toContain('@keyframes fadeIn');
  });

  it('auto-tags internal consultation links with nguon=blog & marks external links as outbound', () => {
    const html = `
      <p>
        <a href="/tu-van">Đăng ký tư vấn</a>
        <a href="https://partner.example.org/doc">Tài liệu tham khảo</a>
      </p>
    `;
    const tagged = autoTagArticleLinks(html, { slug: 'bai-test-ktn', siteOrigin: 'https://khongtunhi.com' });
    expect(tagged).toContain('nguon=blog');
    expect(tagged).toContain('bai=bai-test-ktn');
    expect(tagged).toContain('data-ktn-track="outbound_click"');
    expect(tagged).toContain('noopener');
  });

  it('preserves classes on H2/H3 in extractTocAndMetrics and skips CTA box when cta_preset is none', () => {
    const sample = `<h2 class="fancy-h2" data-ktn="1">Tổng quan YCT</h2><p>Nội dung bài viết mẫu.</p><h3 class="sub-h3">Chi tiết học</h3>`;
    const metrics = extractTocAndMetrics(sample);
    expect(metrics.toc).toHaveLength(2);
    expect(metrics.html).toContain('class="fancy-h2"');
    expect(metrics.html).toContain('class="sub-h3"');

    const htmlNoCta = renderBlogDetailHtml({
      post: {
        id: 'TEST-1',
        slug: 'test-scoped-article',
        title: 'Bài thiết kế riêng',
        category: 'tieng-trung-tre-em',
        render_mode: 'scoped_html',
        layout_width: 'wide',
        custom_css: '.hero-card { border: 1px solid #e5e7eb; }',
        content_html: '<div class="hero-card"><h2>Khung thiết kế</h2></div>',
        cta_preset: 'none',
        author_display_name: 'KTN Team',
        status: 'published',
      },
      nonce: 'nonce_test_123',
    });
    expect(htmlNoCta).toContain('ktn-scoped-article');
    expect(htmlNoCta).not.toContain('class="article-prose"');
    expect(htmlNoCta).not.toContain('Nhắn cô tư vấn');
    expect(htmlNoCta).toContain('nonce="nonce_test_123"');
  });

  it('builds strict CSP nonces, deduplicates existing AW gtag script, and generates valid RSS XML', () => {
    const headers = buildBlogSecurityHeaders('abc123nonce');
    expect(headers['Content-Security-Policy']).toContain("'nonce-abc123nonce'");
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');

    const headTags = renderAnalyticsHeadTags(
      {
        ga4MeasurementId: 'G-KTN123456',
        googleAdsId: 'AW-18528467582',
        googleSiteVerification: 'gsc_token_ok',
      },
      {
        hasExistingGtag: true,
        existingGtagIds: ['AW-18528467582'],
        nonce: 'n1',
      }
    );
    expect(headTags).not.toContain('googletagmanager.com/gtag/js?id=AW-18528467582');
    expect(headTags).toContain('G-KTN123456');
    expect(headTags).toContain('gtag(\'config\',"G-KTN123456")');
    expect(headTags).toContain('gsc_token_ok');
    expect(headTags).toContain('ktn_attr_v1');

    const rss = renderBlogRssXml({
      posts: [
        {
          slug: 'lo-trinh-tieng-trung',
          title: 'Lộ trình & Học liệu <2026>',
          excerpt: 'Hướng dẫn cho bé 5 tuổi',
          category: 'tieng-trung-tre-em',
          author_display_name: 'Ban biên tập KTN',
          published_at: '2026-12-01T00:00:00.000Z',
        },
      ],
      origin: 'https://khongtunhi.com',
    });
    expect(rss).toContain('<rss version="2.0"');
    expect(rss).toContain('Lộ trình &amp; Học liệu &lt;2026&gt;');
  });

  it('preserves safe image width/layout attributes & ktnMediaText 2-col blocks while stripping unsafe values', () => {
    const htmlWithLayouts = `
      <p>Đoạn mở đầu.</p>
      <img src="https://d21acfi38wn3iy.cloudfront.net/resource/blog/a.webp" alt="Ảnh ôm chữ" data-ktn-width="50" data-ktn-layout="wrap-left" class="evil-cls" style="position:fixed" onerror="alert(1)" />
      <img src="https://d21acfi38wn3iy.cloudfront.net/resource/blog/b.webp" alt="Ảnh xấu" data-ktn-width="999" data-ktn-layout="evil" />
      <div data-ktn-media-text="right" data-ktn-ratio="60" style="position:fixed">
        <div data-ktn-media-slot="image"><img src="https://d21acfi38wn3iy.cloudfront.net/resource/blog/c.webp" alt="Ảnh 2 cột" /></div>
        <div data-ktn-media-slot="body"><p>Nội dung bên cạnh ảnh.</p></div>
      </div>
    `;

    const cleaned = sanitizeBlogHtmlV2(htmlWithLayouts, { mode: 'editorial' });
    expect(cleaned).toContain('data-ktn-width="50"');
    expect(cleaned).toContain('data-ktn-layout="wrap-left"');
    expect(cleaned).toContain('class="ktn-img ktn-img-wrap-left"');
    expect(cleaned).not.toContain('evil-cls');
    expect(cleaned).not.toContain('position:fixed');
    expect(cleaned).not.toContain('onerror');
    expect(cleaned).not.toContain('data-ktn-width="999"');
    expect(cleaned).not.toContain('data-ktn-layout="evil"');

    expect(cleaned).toContain('data-ktn-media-text="right"');
    expect(cleaned).toContain('data-ktn-ratio="60"');
    expect(cleaned).toContain('class="ktn-media-text ktn-media-text-right ktn-media-ratio-60"');
    expect(cleaned).toContain('data-ktn-media-slot="image"');
    expect(cleaned).toContain('data-ktn-media-slot="body"');

    const renderedSsr = renderBlogDetailHtml({
      post: {
        id: 'TEST-IMG-LAYOUT',
        slug: 'test-img-layout',
        title: 'Bài test bố cục ảnh',
        category: 'tieng-trung-tre-em',
        content_html: cleaned,
        author_display_name: 'KTN Team',
        status: 'published',
      },
      nonce: 'nonce_layout_123',
    });
    expect(renderedSsr).toContain('.article-prose .ktn-media-text');
    expect(renderedSsr).toContain('.article-prose img.ktn-img-wrap-left');
    expect(renderedSsr).toContain('data-ktn-media-text="right"');
    expect(renderedSsr).toContain('data-ktn-layout="wrap-left"');
  });
});
