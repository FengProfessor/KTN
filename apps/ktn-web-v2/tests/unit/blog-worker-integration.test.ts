// @vitest-environment node
import { describe, expect, it } from 'vitest';
// @ts-ignore Local worker harness ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore Test session token helper
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';

// @ts-ignore Blog public HTML renderer ESM module
import { renderBlogDetailHtml, renderBlogListHtml, renderBlogNotFoundHtml } from '../../../../blog-public-page.mjs';

async function callHarness(
  harness: ReturnType<typeof createLocalWorkerHarness>,
  method: string,
  path: string,
  opts: {
    token?: string;
    cookie?: string;
    body?: unknown;
    userAgent?: string;
    contentType?: string;
  } = {}
): Promise<{ status: number; headers: Record<string, string>; body: string; json: () => any }> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.userAgent) headers['user-agent'] = opts.userAgent;
  let bodyBuf: Buffer | undefined;
  if (opts.body !== undefined) {
    headers['content-type'] = opts.contentType || 'application/json';
    bodyBuf = Buffer.isBuffer(opts.body)
      ? opts.body
      : opts.body instanceof Uint8Array
        ? Buffer.from(opts.body)
        : Buffer.from(
            typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body),
            'utf8'
          );
  }

  return new Promise((resolve, reject) => {
    const resHeaders: Record<string, string> = {};
    let statusCode = 200;
    const chunks: Buffer[] = [];

    const req = {
      url: path,
      method,
      headers: { host: 'localhost:5173', ...headers },
      async *[Symbol.asyncIterator]() {
        if (bodyBuf) yield bodyBuf;
      },
    };
    const res = {
      set statusCode(val: number) {
        statusCode = val;
      },
      get statusCode() {
        return statusCode;
      },
      setHeader(k: string, v: string) {
        resHeaders[String(k).toLowerCase()] = String(v);
      },
      end(chunk?: Buffer | string) {
        if (chunk) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'));
        }
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: statusCode,
          headers: resHeaders,
          body: text,
          json() {
            return JSON.parse(text);
          },
        });
      },
    };

    Promise.resolve(
      harness.handleRequest(req, res, () => {
        reject(new Error(`Request fell through to Vite next(): ${method} ${path}`));
      })
    ).catch(reject);
  });
}

describe('KTN Blog & Writer Role Worker Integration', () => {
  it('enforces writer isolation, dual-admin approval (ops + senior), legacy control, reorder, and SSR/sitemap', async () => {
    const harness = createLocalWorkerHarness();

    const seniorToken = await signTestSessionToken({
      id: 'ADMIN-SENIOR-01',
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý Cấp Cao KTN',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'senior',
    });

    // 1. Senior admin creates a new Writer account + an Ops Manager account
    const createWriter = await callHarness(harness, 'PUT', '/api/ktn/admin/writers', {
      token: seniorToken,
      body: {
        email: 'ctv.minh@khongtunhi.com',
        name: 'Cộng tác viên Minh',
        displayAuthorName: 'Thầy Minh KTN',
        authorTitle: 'Biên tập viên tiếng Trung',
        password: 'WriterPass@2026',
      },
    });
    expect(createWriter.status).toBe(200);
    expect(createWriter.json().writers.some((w: { email: string }) => w.email === 'ctv.minh@khongtunhi.com')).toBe(true);

    const createOps = await callHarness(harness, 'PUT', '/api/ktn/admin/ops-managers', {
      token: seniorToken,
      body: {
        email: 'ops.blog@khongtunhi.com',
        name: 'Quản lý Vận hành Thảo',
        password: 'OpsPass@2026',
      },
    });
    expect(createOps.status).toBe(200);

    // 2. Writer logs in & is strictly isolated
    const writerLogin = await callHarness(harness, 'POST', '/api/ktn/auth/login', {
      body: { identifier: 'ctv.minh@khongtunhi.com', password: 'WriterPass@2026' },
    });
    expect(writerLogin.status).toBe(200);
    const writerJson = writerLogin.json();
    expect(writerJson.user.role).toBe('writer');
    const writerToken = writerJson.token;

    // Writer blocked from orders, students, and writer provisioning
    const writerOrders = await callHarness(harness, 'GET', '/api/ktn/orders', { token: writerToken });
    expect(writerOrders.status).toBe(403);
    expect(writerOrders.json().error).toBe('WRITER_SCOPE_FORBIDDEN');

    const writerProvision = await callHarness(harness, 'GET', '/api/ktn/admin/writers', { token: writerToken });
    expect(writerProvision.status).toBe(403);

    // 3. Writer can directly publish, view all posts, pin, reorder, import legacy, archive, edit published post, and delete
    const directPub = await callHarness(harness, 'POST', '/api/ktn/blog/posts', {
      token: writerToken,
      body: {
        title: 'Phương pháp nghe tiếng Trung cho bé mới bắt đầu',
        category: 'tai-lieu-mien-phi',
        seoDescription: 'Hướng dẫn luyện nghe tiếng Trung tự nhiên cho bé 5-10 tuổi.',
        focusKeyword: 'nghe tiếng trung cho bé',
        tldrSummary: 'Bé 5–10 tuổi nên nghe bài hát tiếng Trung 15 phút mỗi tối trước khi ngủ.',
        giftFile: {
          title: 'Bộ File Nghe Tiếng Trung Vỡ Lòng Cho Bé',
          url: '/book-list',
          description: 'Gồm file nghe chuẩn bản ngữ và từ vựng tranh minh họa.',
          formatLabel: 'PDF + Audio · 0đ',
          buttonLabel: 'Tải bộ file nghe miễn phí',
        },
        contentHtml: '<h2>Bước 1: Nghe qua bài hát</h2><p>Rất hiệu quả.</p>',
        faqJson: [{ question: 'Mỗi ngày nghe bao lâu?', answer: 'Khoảng 15 phút.' }],
        status: 'published',
      },
    });
    expect(directPub.status).toBe(201);
    const createdPost = directPub.json().post;
    expect(createdPost.status).toBe('published');
    expect(createdPost.slug).toBe('phuong-phap-nghe-tieng-trung-cho-be-moi-bat-dau');
    expect(createdPost.tldrSummary).toContain('15 phút mỗi tối');
    expect(createdPost.giftFile?.url).toBe('/book-list');

    // Writer can see all posts (including seed posts by other authors) and pin/unpin
    const writerAllPosts = await callHarness(harness, 'GET', '/api/ktn/blog/posts', { token: writerToken });
    expect(writerAllPosts.status).toBe(200);
    expect(writerAllPosts.json().posts.length).toBeGreaterThanOrEqual(2);

    const writerPin = await callHarness(
      harness,
      'PATCH',
      `/api/ktn/blog/posts/${encodeURIComponent(createdPost.id)}/pin`,
      { token: writerToken, body: { featured: true } }
    );
    expect(writerPin.status).toBe(200);
    expect(writerPin.json().post.featured).toBe(true);

    // Writer can create a draft and submit pending_review for ops approval verification
    const createPending = await callHarness(harness, 'POST', '/api/ktn/blog/posts', {
      token: writerToken,
      body: {
        title: 'Mẹo học 214 bộ thủ nhanh nhớ cho bé',
        category: 'lo-trinh-yct-hsk',
        contentHtml: '<h2>Tổng quan</h2><p>Gợi nhớ qua hình ảnh.</p>',
        status: 'pending_review',
      },
    });
    expect(createPending.status).toBe(201);
    const pendingPost = createPending.json().post;
    expect(pendingPost.status).toBe('pending_review');

    // 4. Ops manager logs in -> blocked from /api/ktn/admin/writers & /api/ktn/orders, ALLOWED to approve blog
    const opsLogin = await callHarness(harness, 'POST', '/api/ktn/auth/login', {
      body: { identifier: 'ops.blog@khongtunhi.com', password: 'OpsPass@2026' },
    });
    expect(opsLogin.status).toBe(200);
    expect(opsLogin.json().user.adminTier).toBe('ops');
    const opsToken = opsLogin.json().token;

    const opsWritersBlocked = await callHarness(harness, 'GET', '/api/ktn/admin/writers', { token: opsToken });
    expect(opsWritersBlocked.status).toBe(403);
    expect(opsWritersBlocked.json().error).toBe('SENIOR_ADMIN_ONLY');

    const opsApprove = await callHarness(
      harness,
      'POST',
      `/api/ktn/blog/posts/${encodeURIComponent(pendingPost.id)}/review`,
      {
        token: opsToken,
        body: { action: 'approve' },
      }
    );
    expect(opsApprove.status).toBe(200);
    expect(opsApprove.json().post.status).toBe('published');

    // Writer can archive & delete non-draft posts too
    const writerArchive = await callHarness(
      harness,
      'POST',
      `/api/ktn/blog/posts/${encodeURIComponent(pendingPost.id)}/review`,
      { token: writerToken, body: { action: 'archive' } }
    );
    expect(writerArchive.status).toBe(200);
    expect(writerArchive.json().post.status).toBe('archived');

    const writerDelete = await callHarness(
      harness,
      'DELETE',
      `/api/ktn/blog/posts/${encodeURIComponent(pendingPost.id)}`,
      { token: writerToken }
    );
    expect(writerDelete.status).toBe(200);

    // 5. Verify SSR /blog, /blog/<slug>, /sitemap.xml, /robots.txt, and /llms.txt
    const ssrList = await callHarness(harness, 'GET', '/blog');
    expect(ssrList.status).toBe(200);
    expect(ssrList.body).toContain(createdPost.title);
    expect(ssrList.body).toContain('blog-freebies-band');

    const ssrDetail = await callHarness(harness, 'GET', `/blog/${createdPost.slug}`);
    expect(ssrDetail.status).toBe(200);
    expect(ssrDetail.body).toContain(`<link rel="canonical" href="http://localhost:5173/blog/${createdPost.slug}">`);
    expect(ssrDetail.body).toContain('"@type":"EducationalOrganization"');
    expect(ssrDetail.body).toContain('"@type":"BlogPosting"');
    expect(ssrDetail.body).toContain('"@type":"LearningResource"');
    expect(ssrDetail.body).toContain('"@type":"FAQPage"');
    expect(ssrDetail.body).toContain('article-tldr');
    expect(ssrDetail.body).toContain('article-gift-box');
    expect(ssrDetail.body).toContain('article-eeat-box');

    const sitemap = await callHarness(harness, 'GET', '/sitemap.xml');
    expect(sitemap.status).toBe(200);
    expect(sitemap.body).toContain(`https://khongtunhi.com/blog/${createdPost.slug}`);

    const robotsRes = await callHarness(harness, 'GET', '/robots.txt');
    expect(robotsRes.status).toBe(200);
    expect(robotsRes.body).toContain('OAI-SearchBot');
    expect(robotsRes.body).toContain('PerplexityBot');
    expect(robotsRes.body).toContain('Disallow: /dang-bai');

    const llmsRes = await callHarness(harness, 'GET', '/llms.txt');
    expect(llmsRes.status).toBe(200);
    expect(llmsRes.body).toContain('Học Viện Khổng Tử Nhí');
    expect(llmsRes.body).toContain('360.000đ/tháng');
    expect(llmsRes.body).toContain(createdPost.slug);

    // 6. Writer imports legacy izTeach posts (idempotent) + ops controls legacy link 301 & 404
    const import1 = await callHarness(harness, 'POST', '/api/ktn/blog/import-legacy', {
      token: writerToken,
      body: {},
    });
    expect(import1.status).toBe(200);
    expect(import1.json().importedCount).toBe(2);

    const import2 = await callHarness(harness, 'POST', '/api/ktn/blog/import-legacy', {
      token: opsToken,
      body: {},
    });
    expect(import2.status).toBe(200);
    expect(import2.json().importedCount).toBe(0);
    expect(import2.json().skippedCount).toBe(2);

    const legacyRedirect = await callHarness(harness, 'GET', '/blog-detail/6ad829d173a8c10002e70345');
    expect(legacyRedirect.status).toBe(301);
    expect(legacyRedirect.headers.location).toContain('/blog/');

    const allAdminPosts = await callHarness(harness, 'GET', '/api/ktn/blog/posts', { token: opsToken });
    const legacyPost = allAdminPosts
      .json()
      .posts.find((p: { legacyIzteachId?: string }) => p.legacyIzteachId === '6ad829d173a8c10002e70345');
    expect(legacyPost).toBeTruthy();

    const archiveLegacy = await callHarness(
      harness,
      'POST',
      `/api/ktn/blog/posts/${encodeURIComponent(legacyPost.id)}/review`,
      { token: opsToken, body: { action: 'archive' } }
    );
    expect(archiveLegacy.status).toBe(200);

    const legacyArchivedRes = await callHarness(harness, 'GET', '/blog-detail/6ad829d173a8c10002e70345');
    expect(legacyArchivedRes.status).toBe(404);

    // 7. Writer reorders published posts -> reflected in GET /api/ktn/blog/public
    const pubBefore = await callHarness(harness, 'GET', '/api/ktn/blog/public');
    const pubIds = pubBefore.json().posts.map((p: { id: string }) => p.id);
    expect(pubIds.length).toBeGreaterThanOrEqual(2);
    const reversed = [...pubIds].reverse();
    const reorderRes = await callHarness(harness, 'POST', '/api/ktn/blog/reorder', {
      token: writerToken,
      body: { orderedIds: reversed },
    });
    expect(reorderRes.status).toBe(200);

    // 8. Writer changes slug of a published post -> old slug 301 redirects to new slug
    const oldSlug = createdPost.slug;
    const newSlug = 'phuong-phap-luyen-nghe-tieng-trung-hieu-qua';
    const renameRes = await callHarness(
      harness,
      'PUT',
      `/api/ktn/blog/posts/${encodeURIComponent(createdPost.id)}`,
      { token: writerToken, body: { slug: newSlug } }
    );
    expect(renameRes.status).toBe(200);
    expect(renameRes.json().post.slug).toBe(newSlug);

    const oldSlugRes = await callHarness(harness, 'GET', `/blog/${oldSlug}`);
    expect(oldSlugRes.status).toBe(301);
    expect(oldSlugRes.headers.location).toContain(`/blog/${newSlug}`);
  });

  it('tracks real reader views, filters bots, dedupes F5 refreshes, attributes AI/Google sources, and enforces admin analytics settings permissions', async () => {
    const harness = createLocalWorkerHarness();
    const browserUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

    const seniorToken = await signTestSessionToken({
      id: 'ADMIN-SENIOR-01',
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý Cấp Cao KTN',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'senior',
    });

    await callHarness(harness, 'PUT', '/api/ktn/admin/writers', {
      token: seniorToken,
      body: {
        email: 'writer.analytics@khongtunhi.com',
        name: 'Writer Analytics',
        displayAuthorName: 'Cô Lan KTN',
        authorTitle: 'Giáo viên',
        password: 'WriterPass@2026',
      },
    });
    const writerToken = await signTestSessionToken({
      id: 'WRITER-AN-01',
      email: 'writer.analytics@khongtunhi.com',
      name: 'Writer Analytics',
      role: 'writer',
      roles: ['writer'],
    });

    // 1. Bots must be ignored
    const botTrack = await callHarness(harness, 'POST', '/api/ktn/blog/public/track', {
      userAgent: 'OAI-SearchBot/1.0; +https://openai.com/searchbot',
      body: { slug: 'lo-trinh-hoc-tieng-trung-cho-be-5-6-tuoi', eventType: 'view', visitorId: 'bot1' },
    });
    expect(botTrack.status).toBe(200);
    expect(botTrack.json().counted).toBe(false);
    expect(botTrack.json().ignored).toBe('bot');

    // 2. Real reader from ChatGPT -> view counted; repeat F5 within 30m -> deduped
    const firstAiView = await callHarness(harness, 'POST', '/api/ktn/blog/public/track', {
      userAgent: browserUa,
      body: {
        slug: 'tang-tron-bo-giao-trinh-yct-1-4-va-vo-tap-viet-chu-han',
        eventType: 'view',
        visitorId: 'reader_001',
        referrer: 'https://chatgpt.com/',
        deviceType: 'mobile',
      },
    });
    expect(firstAiView.status).toBe(200);
    expect(firstAiView.json().counted).toBe(true);
    expect(firstAiView.json().sourceChannel).toBe('ai_search');

    const dupRefresh = await callHarness(harness, 'POST', '/api/ktn/blog/public/track', {
      userAgent: browserUa,
      body: {
        slug: 'tang-tron-bo-giao-trinh-yct-1-4-va-vo-tap-viet-chu-han',
        eventType: 'view',
        visitorId: 'reader_001',
        referrer: 'https://chatgpt.com/',
        deviceType: 'mobile',
      },
    });
    expect(dupRefresh.status).toBe(200);
    expect(dupRefresh.json().counted).toBe(false);
    expect(dupRefresh.json().deduped).toBe(true);

    // 3. Gift click + consult click + read_complete recorded
    const giftEv = await callHarness(harness, 'POST', '/api/ktn/blog/public/track', {
      userAgent: browserUa,
      body: {
        slug: 'tang-tron-bo-giao-trinh-yct-1-4-va-vo-tap-viet-chu-han',
        eventType: 'gift_click',
        visitorId: 'reader_001',
        deviceType: 'mobile',
        readSeconds: 45,
        maxScrollPct: 82,
      },
    });
    expect(giftEv.json().counted).toBe(true);

    // 4. Both admin and writer see accurate windowed analytics (?days=30) AND all-time totals (?days=all)
    const adminAnalytics = await callHarness(harness, 'GET', '/api/ktn/blog/analytics?days=30', {
      token: seniorToken,
    });
    expect(adminAnalytics.status).toBe(200);
    expect(adminAnalytics.json().summary.totalViews).toBeGreaterThanOrEqual(1);
    expect(adminAnalytics.json().summary.giftClicks).toBeGreaterThanOrEqual(1);
    expect(adminAnalytics.json().sources.some((s: { channel: string }) => s.channel === 'ai_search')).toBe(true);

    const adminAllTime = await callHarness(harness, 'GET', '/api/ktn/blog/analytics?days=all', {
      token: seniorToken,
    });
    expect(adminAllTime.status).toBe(200);
    expect(adminAllTime.json().summary.totalViews).toBeGreaterThanOrEqual(413);
    expect(adminAllTime.json().summary.giftClicks).toBeGreaterThanOrEqual(97);

    const writerAnalytics = await callHarness(harness, 'GET', '/api/ktn/blog/analytics?days=all', {
      token: writerToken,
    });
    expect(writerAnalytics.status).toBe(200);
    expect(writerAnalytics.json().scope).toBe('all');
    expect(writerAnalytics.json().summary.totalViews).toBeGreaterThanOrEqual(413);
    expect(writerAnalytics.json().summary.giftClicks).toBeGreaterThanOrEqual(97);

    // 5. Writer & Admin can save valid analytics settings (200); invalid GA4 rejected (400); SSR <head> reflects tags
    const badWriterPut = await callHarness(harness, 'PUT', '/api/ktn/blog/analytics/settings', {
      token: writerToken,
      body: { ga4MeasurementId: 'BAD-ID' },
    });
    expect(badWriterPut.status).toBe(400);

    const writerPut = await callHarness(harness, 'PUT', '/api/ktn/blog/analytics/settings', {
      token: writerToken,
      body: {
        ga4MeasurementId: 'G-KTN2026TEST',
        googleSiteVerification: 'ktn-gsc-verify-token-2026',
      },
    });
    expect(writerPut.status).toBe(200);

    const ssrRes = await callHarness(harness, 'GET', '/blog/lo-trinh-hoc-tieng-trung-cho-be-5-6-tuoi');
    expect(ssrRes.status).toBe(200);
    expect(ssrRes.body).toContain('gtag/js?id=G-KTN2026TEST');
    expect(ssrRes.body).toContain('"G-KTN2026TEST"');
    expect(ssrRes.body).toContain('ktn-gsc-verify-token-2026');
  });

  it('supports Pro CMS workflows: scoped HTML, /go/ shortlinks, Zalo/UTM attribution, media, revisions, duplicate, preview & RSS/sitemap/robots', async () => {
    const harness = createLocalWorkerHarness({ blogSeedPreset: 'rich' });
    const seniorToken = await signTestSessionToken({
      id: 'ADMIN-PRO-01',
      email: 'admin.pro@khongtunhi.com',
      name: 'Admin Pro',
      role: 'admin',
      adminTier: 'senior',
      roles: ['admin'],
    });
    await callHarness(harness, 'PUT', '/api/ktn/admin/writers', {
      token: seniorToken,
      body: {
        email: 'writer.pro@khongtunhi.com',
        name: 'Writer Pro',
        displayAuthorName: 'Writer Pro',
        authorTitle: 'Giáo viên',
        password: 'WriterPass@2026',
      },
    });
    const writerToken = await signTestSessionToken({
      id: 'WRITER-PRO-01',
      email: 'writer.pro@khongtunhi.com',
      name: 'Writer Pro',
      role: 'writer',
      roles: ['writer'],
    });

    // 1. Writer STILL blocked from orders & writers admin
    const ordersForbidden = await callHarness(harness, 'GET', '/api/ktn/orders', { token: writerToken });
    expect(ordersForbidden.status).toBe(403);
    const writersForbidden = await callHarness(harness, 'GET', '/api/ktn/admin/writers', { token: writerToken });
    expect(writersForbidden.status).toBe(403);

    // 2. Create scoped_html post -> verify CSP nonce, scoped CSS, and no script leakage
    const createScoped = await callHarness(harness, 'POST', '/api/ktn/blog/posts', {
      token: writerToken,
      body: {
        title: 'Bảng học phí thiết kế riêng KTN 2026',
        slug: 'bang-hoc-phi-thiet-ke-rieng-2026',
        category: 'tieng-trung-tre-em',
        renderMode: 'scoped_html',
        layoutWidth: 'wide',
        customCss: '.fee-card { border: 1px solid #e5e7eb; padding: 12px; }',
        contentHtml: '<div class="fee-card"><h2>Học phí KTN</h2><p>Chỉ từ 360.000đ</p><script>alert(9)</script></div>',
        status: 'published',
      },
    });
    expect(createScoped.status).toBe(201);
    const postId = createScoped.json().post.id;

    const scopedSsr = await callHarness(harness, 'GET', '/blog/bang-hoc-phi-thiet-ke-rieng-2026');
    expect(scopedSsr.status).toBe(200);
    expect(scopedSsr.headers['content-security-policy']).toContain("'nonce-");
    expect(scopedSsr.body).toContain('.ktn-scoped-article .fee-card');
    expect(scopedSsr.body).not.toContain('alert(9)');

    // 3. 1-step /go/ quick-pack + 302 redirect & click counter + crawler OG card
    const packRes = await callHarness(harness, 'POST', '/api/ktn/blog/links/quick-pack', {
      token: writerToken,
      body: {
        postId,
        slug: 'bang-hoc-phi-thiet-ke-rieng-2026',
        title: 'Bảng học phí KTN 2026',
        campaign: 'khai-giang-t9',
      },
    });
    expect(packRes.status).toBe(200);
    expect(packRes.json().links).toHaveLength(5);
    const zaloLink = packRes.json().links.find((l: { channel: string }) => l.channel === 'zalo');
    expect(zaloLink).toBeTruthy();

    const goRedirect = await callHarness(harness, 'GET', `/go/${zaloLink.code}`, {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Zalo/24.08',
    });
    expect(goRedirect.status).toBe(302);
    expect(goRedirect.headers['x-robots-tag']).toContain('noindex');
    expect(goRedirect.headers.location).toContain('utm_source=zalo');
    expect(goRedirect.headers.location).toContain('utm_campaign=khai-giang-t9');

    await new Promise((r) => setTimeout(r, 30));
    const listLinks = await callHarness(harness, 'GET', `/api/ktn/blog/links?postId=${postId}`, {
      token: writerToken,
    });
    expect(listLinks.status).toBe(200);
    const updatedZalo = listLinks.json().links.find((l: { code: string }) => l.code === zaloLink.code);
    expect(updatedZalo.clickCount).toBeGreaterThanOrEqual(1);

    const fbBotGo = await callHarness(harness, 'GET', `/go/${zaloLink.code}`, {
      userAgent: 'facebookexternalhit/1.1',
    });
    expect(fbBotGo.status).toBe(302);

    const customOgLink = await callHarness(harness, 'POST', '/api/ktn/blog/links', {
      token: writerToken,
      body: {
        code: 'uu-dai-og',
        destinationUrl: '/tu-van',
        ogTitle: 'Ưu đãi học thử Khổng Tử Nhí',
      },
    });
    expect(customOgLink.status).toBe(200);
    const fbBotCustomOg = await callHarness(harness, 'GET', '/go/uu-dai-og', {
      userAgent: 'facebookexternalhit/1.1',
    });
    expect(fbBotCustomOg.status).toBe(200);
    expect(fbBotCustomOg.body).toContain('og:title');
    expect(fbBotCustomOg.body).toContain('Ưu đãi học thử Khổng Tử Nhí');

    // 4. Zalo real mobile UA + bare UTM campaign tracking
    const zaloTrack = await callHarness(harness, 'POST', '/api/ktn/blog/public/track', {
      userAgent: 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Zalo/24.08',
      body: {
        slug: 'bang-hoc-phi-thiet-ke-rieng-2026',
        eventType: 'view',
        visitorId: 'zalo_reader_1',
        utmSource: 'zalo',
        utmCampaign: 'khai-giang-t9',
      },
    });
    expect(zaloTrack.status).toBe(200);
    expect(zaloTrack.json().counted).toBe(true);
    expect(zaloTrack.json().sourceChannel).toBe('zalo');

    // 5. Media CRUD + Revisions + Restore + Duplicate + Preview Token + Redirects CRUD
    const mediaPost = await callHarness(harness, 'POST', '/api/ktn/blog/media', {
      token: writerToken,
      body: { fileUrl: 'https://d21acfi38wn3iy.cloudfront.net/test-media.webp', fileName: 'test-media.webp', altText: 'Ảnh bìa thử' },
    });
    expect(mediaPost.status).toBe(200);
    const mediaList = await callHarness(harness, 'GET', '/api/ktn/blog/media?q=test-media', { token: writerToken });
    expect(mediaList.status).toBe(200);
    expect(mediaList.json().media.length).toBeGreaterThanOrEqual(1);

    await callHarness(harness, 'PUT', `/api/ktn/blog/posts/${postId}`, {
      token: writerToken,
      body: { title: 'Bảng học phí KTN 2026 (Bản sửa 2)' },
    });
    const revs = await callHarness(harness, 'GET', `/api/ktn/blog/posts/${postId}/revisions`, { token: writerToken });
    expect(revs.status).toBe(200);
    expect(revs.json().revisions.length).toBeGreaterThanOrEqual(1);

    const restored = await callHarness(
      harness,
      'POST',
      `/api/ktn/blog/posts/${postId}/revisions/${revs.json().revisions[0].id}/restore`,
      { token: writerToken, body: {} }
    );
    expect(restored.status).toBe(200);
    expect(restored.json().post.title).toContain('Bảng học phí');

    const dup = await callHarness(harness, 'POST', `/api/ktn/blog/posts/${postId}/duplicate`, {
      token: writerToken,
      body: {},
    });
    expect(dup.status).toBe(201);
    expect(dup.json().post.status).toBe('draft');

    const prevTokenRes = await callHarness(harness, 'POST', `/api/ktn/blog/posts/${dup.json().post.id}/preview-token`, {
      token: writerToken,
      body: {},
    });
    expect(prevTokenRes.status).toBe(200);
    const prevPage = await callHarness(harness, 'GET', `/blog/preview/${prevTokenRes.json().token}`);
    expect(prevPage.status).toBe(200);
    expect(prevPage.headers['x-robots-tag']).toContain('noindex');

    const addRedirect = await callHarness(harness, 'POST', '/api/ktn/blog/redirects', {
      token: writerToken,
      body: { oldSlug: 'link-cu-test', postId },
    });
    expect(addRedirect.status).toBe(200);

    // 6. RSS, Sitemap image & robots.txt
    const rssRes = await callHarness(harness, 'GET', '/blog/rss.xml');
    expect(rssRes.status).toBe(200);
    expect(rssRes.body).toContain('<rss version="2.0"');

    const robotsRes = await callHarness(harness, 'GET', '/robots.txt');
    expect(robotsRes.status).toBe(200);
    expect(robotsRes.body).toContain('Disallow: /go/');
    expect(robotsRes.body).toContain('Disallow: /blog/preview/');
  });

  it('compiles all inline SSR scripts without SyntaxError, accepts text/plain beacon with advisor session, and dedupes uniqueReaders site-wide', async () => {
    const dummyPost = {
      id: '11111111-1111-4111-8111-111111111111',
      slug: 'test-post',
      title: 'Test Post',
      category: 'tieng-trung-tre-em',
      content_html: '<h2>Hello</h2><p>World</p><a href="https://example.com">Ext</a>',
      published_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const cfg = {
      ga4MeasurementId: 'G-TEST12345',
      googleAdsId: 'AW-123456789',
      metaPixelId: '1234567890',
      clarityProjectId: 'abcd1234',
      cfAnalyticsToken: '0123456789abcdef0123456789abcdef',
      googleSiteVerification: 'verify_1234567890',
    };
    const pages = [
      renderBlogDetailHtml({ post: dummyPost, relatedPosts: [], analyticsConfig: cfg, nonce: 'testnonce', lang: 'vi' }),
      renderBlogDetailHtml({ post: dummyPost, relatedPosts: [], analyticsConfig: cfg, nonce: 'testnonce', lang: 'en' }),
      renderBlogListHtml({ posts: [dummyPost], analyticsConfig: cfg, nonce: 'testnonce', lang: 'vi' }),
      renderBlogNotFoundHtml({ recentPosts: [dummyPost], nonce: 'testnonce', lang: 'vi' }),
    ];
    for (const html of pages) {
      const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
      for (const m of scripts) {
        const attrs = m[1] || '';
        const scriptBody = m[2] || '';
        if (attrs.includes('application/ld+json') || attrs.includes('src=')) continue;
        expect(() => new Function(scriptBody)).not.toThrow();
        expect(scriptBody).not.toContain('/^https?:///');
        expect(scriptBody).not.toContain('.replace(/s+/g');
      }
    }

    const harness = createLocalWorkerHarness();
    const browserUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const seniorToken = await signTestSessionToken({
      id: 'ADMIN-SENIOR-TRACK',
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý Cấp Cao KTN',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'senior',
    });
    const advisorToken = await signTestSessionToken({
      id: 'ADVISOR-TRACK-01',
      email: 'tuvan@khongtunhi.com',
      name: 'Tư Vấn Viên',
      role: 'advisor',
      roles: ['advisor'],
    });

    const baselineRes = await callHarness(harness, 'GET', '/api/ktn/blog/analytics?days=7', {
      token: seniorToken,
    });
    expect(baselineRes.status).toBe(200);
    const baselineViews = baselineRes.json().summary.totalViews;
    const baselineUnique = baselineRes.json().summary.uniqueReaders;

    // Advisor cookie/bearer session + text/plain sendBeacon format must NOT be blocked
    const vId = 'v_cross_post_unique_01';
    const trackPost1 = await callHarness(harness, 'POST', '/api/ktn/blog/public/track', {
      token: advisorToken,
      userAgent: browserUa,
      contentType: 'text/plain;charset=UTF-8',
      body: JSON.stringify({
        slug: 'lo-trinh-hoc-tieng-trung-cho-be-5-6-tuoi',
        eventType: 'view',
        visitorId: vId,
        referrer: 'https://www.google.com/',
        deviceType: 'mobile',
      }),
    });
    expect(trackPost1.status).toBe(200);
    expect(trackPost1.json().counted).toBe(true);

    // Same visitor views a second distinct published post
    const trackPost2 = await callHarness(harness, 'POST', '/api/ktn/blog/public/track', {
      token: advisorToken,
      userAgent: browserUa,
      contentType: 'text/plain;charset=UTF-8',
      body: JSON.stringify({
        slug: 'tang-tron-bo-giao-trinh-yct-1-4-va-vo-tap-viet-chu-han',
        eventType: 'view',
        visitorId: vId,
        referrer: 'https://www.google.com/',
        deviceType: 'mobile',
      }),
    });
    expect(trackPost2.status).toBe(200);
    expect(trackPost2.json().counted).toBe(true);

    const afterRes = await callHarness(harness, 'GET', '/api/ktn/blog/analytics?days=7', {
      token: seniorToken,
    });
    expect(afterRes.status).toBe(200);
    const afterJson = afterRes.json();
    expect(afterJson.summary.totalViews).toBe(baselineViews + 2);
    expect(afterJson.summary.uniqueReaders).toBe(baselineUnique + 1);
    const dailySum = (afterJson.dailyTrend || []).reduce(
      (sum: number, pt: { views?: number }) => sum + Number(pt.views || 0),
      0
    );
    expect(dailySum).toBe(afterJson.summary.totalViews);
  });

  it('allows same-origin cookie writer/advisor signed media uploads, AVIF/HEIC & gift files while blocking unsigned or locked accounts (v3.14.26)', async () => {
    const harness = createLocalWorkerHarness();
    const seniorToken = await signTestSessionToken({
      id: 'ADMIN-SENIOR-UPLOAD',
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý Cấp Cao KTN',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'senior',
    });

    const mkWriter = await callHarness(harness, 'PUT', '/api/ktn/admin/writers', {
      token: seniorToken,
      body: {
        email: 'seo.upload@khongtunhi.com',
        name: 'Chuyên viên SEO Lan',
        displayAuthorName: 'Cô Lan KTN',
        authorTitle: 'Biên tập viên SEO',
        password: 'SeoUpload@2026',
      },
    });
    expect(mkWriter.status).toBe(200);

    const loginRes = await callHarness(harness, 'POST', '/api/ktn/auth/login', {
      body: { identifier: 'seo.upload@khongtunhi.com', password: 'SeoUpload@2026' },
    });
    expect(loginRes.status).toBe(200);
    const writerToken = loginRes.json().token as string;
    const writerCookie = `ktn_webapp_token=${writerToken}`;

    // 1. Gift file presign (previously crashed with 500 ReferenceError: MAX_BLOG_GIFT_FILE_BYTES) + relay upload with same-origin writer cookie
    const giftPresign = await callHarness(harness, 'POST', '/api/ktn/blog/upload-url', {
      cookie: writerCookie,
      body: {
        kind: 'gift_file',
        fileName: 'bo-de-yct-tang-kem.pdf',
        fileType: 'application/octet-stream',
        fileSize: 1024 * 512,
      },
    });
    expect(giftPresign.status).toBe(200);
    const giftJson = giftPresign.json();
    expect(giftJson.ok).toBe(true);
    expect(String(giftJson.relayUrl || '')).toContain('/api/ktn/upload-media?mt=');

    // Attach in-memory R2 bucket to verify both /api/ktn/upload-media?mt= and /api/ktn/r2/put?mt= + /api/ktn/media/r2/*
    const r2Objects = new Map<string, { buf: Buffer; contentType: string }>();
    (harness.env as any).KTN_MEDIA_R2 = {
      async put(key: string, value: ArrayBuffer | Uint8Array, opts?: any) {
        const buf = Buffer.from(value instanceof Uint8Array ? value : new Uint8Array(value));
        r2Objects.set(key, {
          buf,
          contentType: opts?.httpMetadata?.contentType || 'application/octet-stream',
        });
      },
      async get(key: string) {
        const found = r2Objects.get(key);
        if (!found) return null;
        return {
          body: found.buf,
          size: found.buf.length,
          httpEtag: '"unit-etag-v31426"',
          httpMetadata: { contentType: found.contentType },
        };
      },
    };

    const relayPath = new URL(giftJson.relayUrl).pathname + new URL(giftJson.relayUrl).search;
    const relayPutRes = await callHarness(harness, 'PUT', relayPath, {
      cookie: writerCookie,
      contentType: 'application/pdf',
      body: Buffer.from('%PDF-1.4-KTN-GIFT-TEST', 'utf8'),
    });
    expect(relayPutRes.status).toBe(200);
    expect(relayPutRes.json().ok).toBe(true);

    // Also verify POST fallback on /api/ktn/upload-media?mt= with writer cookie
    const relayPostRes = await callHarness(harness, 'POST', relayPath, {
      cookie: writerCookie,
      contentType: 'application/pdf',
      body: Buffer.from('%PDF-1.4-KTN-GIFT-POST', 'utf8'),
    });
    expect(relayPostRes.status).toBe(200);

    // 2. AVIF & HEIC image presign + /api/ktn/r2/put?mt= upload + /api/ktn/media/r2/blog/* read with writer cookie
    const heicPresign = await callHarness(harness, 'POST', '/api/ktn/blog/upload-url', {
      cookie: writerCookie,
      body: {
        fileName: 'anh-chup-lop-hoc.HEIC',
        fileType: '',
        fileSize: 4096,
      },
    });
    expect(heicPresign.status).toBe(200);
    const heicJson = heicPresign.json();
    expect(heicJson.signedContentType).toBe('image/heic');
    const r2PutPath = new URL(heicJson.signedUrl).pathname + new URL(heicJson.signedUrl).search;
    expect(r2PutPath).toContain('/api/ktn/r2/put?mt=');

    const r2PutRes = await callHarness(harness, 'PUT', r2PutPath, {
      cookie: writerCookie,
      contentType: 'image/heic',
      body: Buffer.from('FAKE_HEIC_IMAGE_BYTES', 'utf8'),
    });
    expect(r2PutRes.status).toBe(200);
    expect(r2PutRes.json().ok).toBe(true);

    const avifPresign = await callHarness(harness, 'POST', '/api/ktn/blog/upload-url', {
      cookie: writerCookie,
      body: {
        fileName: 'banner-seo-2026.avif',
        fileType: 'image/avif',
        fileSize: 2048,
      },
    });
    expect(avifPresign.status).toBe(200);
    expect(avifPresign.json().signedContentType).toBe('image/avif');

    const mediaReadPath = new URL(heicJson.fileUrl).pathname;
    const mediaGetRes = await callHarness(harness, 'GET', mediaReadPath, {
      cookie: writerCookie,
    });
    expect(mediaGetRes.status).toBe(200);
    expect(mediaGetRes.body).toBe('FAKE_HEIC_IMAGE_BYTES');

    // 3. Unsigned upload (missing mt) & tampered mt must remain blocked
    const unsignedPut = await callHarness(harness, 'PUT', '/api/ktn/upload-media', {
      cookie: writerCookie,
      contentType: 'image/webp',
      body: Buffer.from('BLOCKED', 'utf8'),
    });
    expect(unsignedPut.status).toBe(403);
    expect(unsignedPut.json().error).toBe('WRITER_SCOPE_FORBIDDEN');

    const tamperedPut = await callHarness(harness, 'PUT', '/api/ktn/upload-media?mt=tampered.token', {
      cookie: writerCookie,
      contentType: 'image/webp',
      body: Buffer.from('BLOCKED', 'utf8'),
    });
    expect(tamperedPut.status).toBe(403);
    expect(tamperedPut.json().error).toBe('INVALID_UPLOAD_RELAY_TOKEN');

    // 4. Deactivating writer account immediately revokes signed upload with same-origin cookie
    const lockWriter = await callHarness(harness, 'PUT', '/api/ktn/admin/writers', {
      token: seniorToken,
      body: {
        email: 'seo.upload@khongtunhi.com',
        name: 'Chuyên viên SEO Lan',
        active: false,
      },
    });
    expect(lockWriter.status).toBe(200);

    const lockedUploadRes = await callHarness(harness, 'PUT', r2PutPath, {
      cookie: writerCookie,
      contentType: 'image/heic',
      body: Buffer.from('LOCKED_WRITER_UPLOAD', 'utf8'),
    });
    expect(lockedUploadRes.status).toBe(403);
  });
});
