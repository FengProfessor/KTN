import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createServer } from 'file:///d:/Vibe/khongtunhi_sofl_style/apps/ktn-web-v2/node_modules/vite/dist/node/index.js';
import { chromium } from 'file:///d:/Vibe/khongtunhi_sofl_style/apps/ktn-web-v2/node_modules/@playwright/test/index.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, '..');
const SOFL_ROOT = path.resolve(STUDIO_ROOT, '../..');
const KTN_WEB_ROOT = path.resolve(STUDIO_ROOT, '../ktn-web-v2');
const CAPTURES_DIR = path.join(STUDIO_ROOT, 'public/captures');
const MANIFEST_PATH = path.join(STUDIO_ROOT, 'src/data/captures.json');

const VIEWPORT_DESKTOP = { width: 1440, height: 900 };
const require = createRequire(import.meta.url);

process.chdir(KTN_WEB_ROOT);

function resolveBrowserExecutable() {
  try {
    const puppeteer = require(path.join(SOFL_ROOT, 'node_modules/puppeteer'));
    const pPath = puppeteer.executablePath();
    if (pPath && fs.existsSync(pPath)) return pPath;
  } catch {
    // ignore
  }
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find((c) => fs.existsSync(c));
}

async function waitForFonts(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
}

async function dismissToasts(page) {
  await page.evaluate(() => {
    document.querySelectorAll('[role="status"], [data-testid*="toast"]').forEach((el) => {
      el.style.display = 'none';
    });
  });
}

async function measureBox(page, locator, viewport = VIEWPORT_DESKTOP) {
  try {
    const count = await locator.count();
    if (count === 0) return null;
    const first = locator.first();
    if (!(await first.isVisible().catch(() => false))) return null;
    const box = await first.boundingBox();
    if (!box) return null;
    return {
      x: Number((box.x / viewport.width).toFixed(4)),
      y: Number((box.y / viewport.height).toFixed(4)),
      w: Number((box.width / viewport.width).toFixed(4)),
      h: Number((box.height / viewport.height).toFixed(4)),
      cx: Number(((box.x + box.width / 2) / viewport.width).toFixed(4)),
      cy: Number(((box.y + box.height / 2) / viewport.height).toFixed(4)),
    };
  } catch {
    return null;
  }
}

fs.mkdirSync(CAPTURES_DIR, { recursive: true });
fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });

const server = await createServer({
  root: KTN_WEB_ROOT,
  configFile: path.join(KTN_WEB_ROOT, 'vite.config.ts'),
  server: { port: 0, host: '127.0.0.1' },
  logLevel: 'error',
});
await server.listen();
const baseUrl = `http://127.0.0.1:${server.httpServer.address().port}`;
console.log('[BlogCapture] Vite listening at', baseUrl);

const browser = await chromium.launch({
  headless: true,
  executablePath: resolveBrowserExecutable(),
  args: ['--no-sandbox', '--disable-setuid-sandbox'],
});

const existingManifest = fs.existsSync(MANIFEST_PATH)
  ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  : { generatedAt: '', screens: {} };

const newScreens = {};

try {
  // 1. Seed sạch 2 bài cho BTV Thu Minh để Quản lý cấp cao nhìn thấy đủ trạng thái ngay từ đầu
  const seedCtx = await browser.newContext();
  const seedPage = await seedCtx.newPage();
  const adminRes = await seedPage.request.post(`${baseUrl}/api/ktn/auth/login`, {
    data: {
      identifier: 'quanly@khongtunhi.com',
      password: process.env.KTN_STAFF_AND_TEST_PASSWORD || 'Ktn@2026!',
    },
  });
  const adminHeaders = { Authorization: `Bearer ${(await adminRes.json()).token}` };

  await seedPage.request.put(`${baseUrl}/api/ktn/admin/writers`, {
    headers: adminHeaders,
    data: {
      email: 'thuminh@khongtunhi.com',
      name: 'Biên tập viên Thu Minh',
      displayAuthorName: 'Cô Thu Minh',
      authorTitle: 'Giáo viên Tiếng Trung Tiểu học',
      password: 'ThuMinh@2026',
    },
  });
  const tmRes = await seedPage.request.post(`${baseUrl}/api/ktn/auth/login`, {
    data: { identifier: 'thuminh@khongtunhi.com', password: 'ThuMinh@2026' },
  });
  const tmHeaders = { Authorization: `Bearer ${(await tmRes.json()).token}` };

  await seedPage.request.post(`${baseUrl}/api/ktn/blog/posts`, {
    headers: tmHeaders,
    data: {
      title: 'Cách luyện phản xạ thanh điệu tiếng Trung cho bé 7 tuổi qua bài đồng dao',
      category: 'tieng-trung-tre-em',
      focusKeyword: 'luyện thanh điệu tiếng trung cho bé',
      status: 'pending_review',
      tldrSummary:
        'Bé 7 tuổi chỉ cần nghe và vỗ tay theo nhịp đồng dao 10 phút mỗi tối để phân biệt chuẩn 4 thanh điệu.',
      contentHtml:
        '<h2>1. Vì sao trẻ hay nhầm thanh 2 và thanh 3?</h2><p>Giai đoạn mới học, bé thường đọc gộp hai thanh nếu không có hình ảnh minh họa độ cao giọng.</p>',
    },
  });

  const tmRevRes = await seedPage.request.post(`${baseUrl}/api/ktn/blog/posts`, {
    headers: tmHeaders,
    data: {
      title: 'Kinh nghiệm chọn gia sư Toán lớp 6 cho con giữ phong độ đầu cấp',
      category: 'gia-su-k12',
      focusKeyword: 'gia sư toán lớp 6',
      status: 'pending_review',
      tldrSummary:
        'Phụ huynh lớp 6 nên chọn gia sư dạy chắc phần số nguyên và hình học trực quan 2 buổi/tuần.',
      contentHtml:
        '<h2>1. Điểm chuyển giao từ lớp 5 lên lớp 6</h2><p>Chương trình mới đòi hỏi học sinh hiểu bản chất phép tính thay vì làm theo mẫu.</p>',
    },
  });
  const tmRevId = (await tmRevRes.json())?.post?.id;
  if (tmRevId) {
    await seedPage.request.post(`${baseUrl}/api/ktn/blog/posts/${tmRevId}/review`, {
      headers: adminHeaders,
      data: {
        action: 'request_revision',
        reviewNote: 'Nhờ cô bổ sung thêm mức học phí gia sư K12 từ 115.000đ/buổi vào bảng tóm tắt.',
      },
    });
  }
  await seedCtx.close();

  // 2. Context Quản lý cấp cao (1440x900 HiDPI)
  const adminCtx = await browser.newContext({
    viewport: VIEWPORT_DESKTOP,
    deviceScaleFactor: 2,
  });
  const adminPage = await adminCtx.newPage();

  await adminPage.goto(`${baseUrl}/dang-bai`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await adminPage.locator('[data-testid="desk-login-email"]').waitFor({ timeout: 25000 });
  await adminPage.locator('[data-testid="desk-login-email"]').fill('quanly@khongtunhi.com');
  await adminPage
    .locator('[data-testid="desk-login-password"]')
    .fill(process.env.KTN_STAFF_AND_TEST_PASSWORD || 'Ktn@2026!');
  await adminPage.locator('[data-testid="desk-login-submit"]').click();
  await adminPage.locator('[data-testid="blog-workspace"]').waitFor({ timeout: 15000 });
  await waitForFonts(adminPage);
  await dismissToasts(adminPage);

  // 35. Danh sách bài viết Quản lý cấp cao
  const f35 = '35_blog_admin_list.png';
  await adminPage.screenshot({ path: path.join(CAPTURES_DIR, f35) });
  newScreens.blog_admin_list = {
    file: `captures/${f35}`,
    viewport: VIEWPORT_DESKTOP,
    targets: {
      statusTabs: await measureBox(
        adminPage,
        adminPage.locator('[data-testid="blog-workspace"] button:has-text("Tất cả")').locator('..')
      ),
      actionToolbar: await measureBox(
        adminPage,
        adminPage.locator('[data-testid="open-writers-modal-btn"]').locator('..')
      ),
      firstPostCard: await measureBox(
        adminPage,
        adminPage.locator('[data-testid^="blog-post-card-"]').first()
      ),
    },
  };
  console.log('[BlogCapture] Saved', f35);

  // 36. Modal Tác giả — Cấp tài khoản cho Biên tập viên Lan Anh
  await adminPage.click('[data-testid="open-writers-modal-btn"]');
  await adminPage.locator('[data-testid="blog-writers-panel"]').waitFor({ timeout: 5000 });
  const wp = adminPage.locator('[data-testid="blog-writers-panel"]');
  await wp.locator('input').nth(0).fill('Biên tập viên Lan Anh');
  await wp.locator('input').nth(1).fill('lananh@khongtunhi.com');
  await wp.locator('input').nth(2).fill('LanAnh@2026');
  await wp.locator('input').nth(3).fill('ThS. Vũ Thị Ngọc Huyền');
  await wp.locator('input').nth(4).fill('Chuyên gia giáo trình Tiếng Trung trẻ em');
  await adminPage.click('[data-testid="blog-writer-submit-btn"]');
  await adminPage.locator('[data-testid="writer-issued-credentials"]').waitFor({ timeout: 8000 });
  await waitForFonts(adminPage);
  await dismissToasts(adminPage);

  const f36 = '36_blog_admin_writers.png';
  await adminPage.screenshot({ path: path.join(CAPTURES_DIR, f36) });
  newScreens.blog_admin_writers = {
    file: `captures/${f36}`,
    viewport: VIEWPORT_DESKTOP,
    targets: {
      issuedCard: await measureBox(adminPage, adminPage.locator('[data-testid="writer-issued-credentials"]')),
      writerRow: await measureBox(adminPage, adminPage.locator('[data-testid="writer-row-lananh@khongtunhi.com"]')),
    },
  };
  console.log('[BlogCapture] Saved', f36);

  await adminPage.getByRole('button', { name: 'Đóng quản lý tác giả' }).click();
  await adminPage.waitForTimeout(250);

  // 37. Chế độ Sắp xếp bố cục bài viết
  await adminPage.click('[data-testid="toggle-reorder-mode-btn"]');
  await adminPage.locator('[data-testid="blog-reorder-mode"]').waitFor({ timeout: 5000 });
  await waitForFonts(adminPage);
  await dismissToasts(adminPage);

  const f37 = '37_blog_admin_reorder.png';
  await adminPage.screenshot({ path: path.join(CAPTURES_DIR, f37) });
  newScreens.blog_admin_reorder = {
    file: `captures/${f37}`,
    viewport: VIEWPORT_DESKTOP,
    targets: {
      reorderHeader: await measureBox(
        adminPage,
        adminPage.locator('[data-testid="blog-reorder-mode"] > div').first()
      ),
      firstReorderPinBtn: await measureBox(
        adminPage,
        adminPage.locator('[data-testid="blog-reorder-mode"] button:has-text("Đang ghim"), [data-testid="blog-reorder-mode"] button:has-text("Ghim đầu")').first()
      ),
    },
  };
  console.log('[BlogCapture] Saved', f37);

  await adminPage.getByRole('button', { name: 'Thoát sắp xếp' }).click();
  await adminPage.waitForTimeout(250);

  // 38. Tab Thống kê người đọc (Quản lý cấp cao)
  await adminPage.click('[data-testid="workspace-tab-analytics"]');
  await adminPage.locator('[data-testid="blog-analytics-panel"]').waitFor({ timeout: 8000 });
  await waitForFonts(adminPage);
  await dismissToasts(adminPage);

  const f38 = '38_blog_admin_analytics.png';
  await adminPage.screenshot({ path: path.join(CAPTURES_DIR, f38) });
  newScreens.blog_admin_analytics = {
    file: `captures/${f38}`,
    viewport: VIEWPORT_DESKTOP,
    targets: {
      kpiGrid: await measureBox(
        adminPage,
        adminPage.locator('[data-testid="analytics-kpi-views"]').locator('../..')
      ),
      sourcesCard: await measureBox(
        adminPage,
        adminPage.locator('[data-testid="analytics-sources-list"]').locator('../..')
      ),
    },
  };
  console.log('[BlogCapture] Saved', f38);

  // 39. Trang /blog công khai (nền trắng thuần)
  await adminPage.goto(`${baseUrl}/blog`, { waitUntil: 'domcontentloaded' });
  await waitForFonts(adminPage);
  const f39 = '39_blog_public_home.png';
  await adminPage.screenshot({ path: path.join(CAPTURES_DIR, f39) });
  newScreens.blog_public_home = {
    file: `captures/${f39}`,
    viewport: VIEWPORT_DESKTOP,
    targets: {
      masthead: await measureBox(adminPage, adminPage.locator('.blog-masthead')),
      featuredCard: await measureBox(adminPage, adminPage.locator('.blog-featured')),
    },
  };
  console.log('[BlogCapture] Saved', f39);
  await adminCtx.close();

  // 3. Seed 3 bài viết thuộc Lan Anh (Đã đăng, Cần sửa lại, Chờ duyệt)
  const laCtx = await browser.newContext();
  const laReqPage = await laCtx.newPage();
  const laAuth = await (
    await laReqPage.request.post(`${baseUrl}/api/ktn/auth/login`, {
      data: { identifier: 'lananh@khongtunhi.com', password: 'LanAnh@2026' },
    })
  ).json();
  const laHeaders = { Authorization: `Bearer ${laAuth.token}` };

  const pubPost = await (
    await laReqPage.request.post(`${baseUrl}/api/ktn/blog/posts`, {
      headers: laHeaders,
      data: {
        title: 'Mẹo giúp bé 5 tuổi nhớ nhanh 15 từ vựng hoa quả tiếng Trung',
        category: 'tu-vung-kien-thuc',
        focusKeyword: 'từ vựng hoa quả tiếng trung cho bé',
        status: 'pending_review',
        tldrSummary:
          'Bé 5 tuổi học qua thẻ hình trái cây kết hợp trò chơi đoán màu nhớ chắc 15 từ chỉ sau 1 tuần.',
        contentHtml:
          '<h2>1. Bắt đầu từ 5 loại quả quen thuộc</h2><p>Táo, chuối, dưa hấu, cam và dâu tây giúp bé phản xạ tự nhiên ngay trên bàn ăn.</p>',
      },
    })
  ).json();
  const pubId = pubPost?.post?.id;
  if (pubId) {
    await laReqPage.request.post(`${baseUrl}/api/ktn/blog/posts/${pubId}/review`, {
      headers: adminHeaders,
      data: { action: 'approve' },
    });
  }

  const needsRevTitle = 'Hướng dẫn ba mẹ chọn giáo trình YCT 1 cho bé lớp 1';
  const needPost = await (
    await laReqPage.request.post(`${baseUrl}/api/ktn/blog/posts`, {
      headers: laHeaders,
      data: {
        title: needsRevTitle,
        seoTitle: 'Hướng dẫn chọn giáo trình YCT 1 chuẩn cho bé lớp 1 tại nhà',
        seoDescription:
          'Ba mẹ tìm hiểu cách chọn giáo trình YCT 1 phù hợp trình độ bé lớp 1, kết hợp 214 bộ thủ và video Khổng Tử Nhí từ 360.000đ/tháng.',
        focusKeyword: 'giáo trình YCT 1 cho bé lớp 1',
        category: 'lo-trinh-yct-hsk',
        tags: ['YCT 1', 'tiếng trung tiểu học', '214 bộ thủ'],
        tldrSummary:
          'Bé lớp 1 mới làm quen nên dùng bộ YCT 1 kết hợp hình minh họa to rõ, nghe audio 15 phút mỗi ngày và học qua 214 bộ thủ.',
        status: 'pending_review',
        faqJson: [
          {
            question: 'Bé lớp 1 chưa biết Pinyin có học YCT 1 được không?',
            answer: 'Được ạ, 4 tuần đầu bé làm quen thanh điệu và bộ thủ trước khi ghép câu ngắn.',
          },
        ],
        contentHtml: `<h2>1. Vì sao lớp 1 là thời điểm đẹp để học giáo trình YCT 1?</h2>
<p>Ở lớp 1, trẻ bắt đầu quen mặt chữ cái và có khả năng ghi nhớ hình ảnh rất tốt. Khi chọn đúng <strong>giáo trình YCT 1 cho bé lớp 1</strong>, con tiếp cận tự nhiên giống tiếng Việt mà không bị áp lực bài tập.</p>
<div data-ktn-callout="expert" class="ktn-callout ktn-callout-expert"><p><strong>Góc chuyên gia Khổng Tử Nhí:</strong> Ba mẹ chỉ cần đồng hành cùng con 15 phút mỗi tối qua video minh họa, kết hợp khóa học video từ 360.000đ/tháng để con nghe giọng chuẩn ngay từ buổi đầu.</p></div>
<h2>2. Ba tiêu chí chọn sách và lộ trình tại nhà</h2>
<table><thead><tr><th>Tiêu chí</th><th>Nên ưu tiên</th><th>Thời lượng</th></tr></thead><tbody><tr><td>Hình ảnh &amp; Pinyin</td><td>Chữ to, có phiên âm và bộ thủ</td><td>15 phút/ngày</td></tr><tr><td>Ôn tập cuối tuần</td><td>Trò chơi ghép từ cùng ba mẹ</td><td>2 buổi/tuần</td></tr></tbody></table>`,
      },
    })
  ).json();
  const needsRevId = needPost?.post?.id;
  if (needsRevId) {
    await laReqPage.request.post(`${baseUrl}/api/ktn/blog/posts/${needsRevId}/review`, {
      headers: adminHeaders,
      data: {
        action: 'request_revision',
        reviewNote:
          'Nhờ cô rà lại phần Tóm tắt đầu bài và bổ sung thêm 1 câu hỏi thường gặp cho phụ huynh trước khi gửi duyệt lại nhé.',
      },
    });
  }

  await laReqPage.request.post(`${baseUrl}/api/ktn/blog/posts`, {
    headers: laHeaders,
    data: {
      title: 'Tặng bộ thẻ 24 bộ thủ cơ bản giúp bé nhớ nhanh chữ Hán',
      category: 'tai-lieu-mien-phi',
      focusKeyword: '24 bộ thủ cơ bản cho bé',
      status: 'pending_review',
      tldrSummary: 'Bộ thẻ 24 bộ thủ kèm hình minh họa trực quan giúp bé ghi nhớ gốc chữ Hán dễ dàng ngay tại nhà.',
      giftFile: {
        title: 'Bộ thẻ 24 bộ thủ cơ bản PDF',
        url: '/book-list',
        formatLabel: 'PDF · Miễn phí 0đ',
        buttonLabel: 'Mở & Tải bộ thẻ 0đ',
        description: 'Bản in màu A4 dành cho phụ huynh học cùng con 15 phút mỗi tối.',
      },
      contentHtml:
        '<h2>1. Bên trong bộ thẻ 24 bộ thủ có gì?</h2><p>Gồm 24 bộ thủ thông dụng nhất trong YCT 1–2 kèm ví dụ minh họa sinh động.</p>',
    },
  });
  await laCtx.close();

  // 4. Context Người đăng bài (1440x900 HiDPI)
  const writerCtx = await browser.newContext({
    viewport: VIEWPORT_DESKTOP,
    deviceScaleFactor: 2,
  });
  const wPage = await writerCtx.newPage();

  await wPage.goto(`${baseUrl}/dang-bai`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await wPage.locator('[data-testid="desk-login-email"]').waitFor({ timeout: 25000 });
  await wPage.locator('[data-testid="desk-login-email"]').fill('lananh@khongtunhi.com');
  await wPage.locator('[data-testid="desk-login-password"]').fill('LanAnh@2026');
  await wPage.locator('[data-testid="desk-login-submit"]').click();
  await wPage.locator('[data-testid="blog-workspace"]').waitFor({ timeout: 15000 });
  await waitForFonts(wPage);
  await dismissToasts(wPage);

  // 40. Màn hình Bài viết của tôi (Người đăng bài)
  const f40 = '40_blog_writer_list.png';
  await wPage.screenshot({ path: path.join(CAPTURES_DIR, f40) });
  newScreens.blog_writer_list = {
    file: `captures/${f40}`,
    viewport: VIEWPORT_DESKTOP,
    targets: {
      writerStatusTabs: await measureBox(
        wPage,
        wPage.locator('[data-testid="blog-workspace"] button:has-text("Tất cả")').locator('..')
      ),
      writerToolbar: await measureBox(
        wPage,
        wPage.locator('[data-testid="new-blog-post-btn"]').locator('..')
      ),
      revisionPostCard: await measureBox(
        wPage,
        wPage.locator(`[data-testid="blog-post-card-${needsRevId}"]`)
      ),
      publishedPostCard: await measureBox(
        wPage,
        wPage.locator(`[data-testid="blog-post-card-${pubId}"]`)
      ),
    },
  };
  console.log('[BlogCapture] Saved', f40);

  // 41. Mở bài Cần sửa lại ở trình soạn thảo
  await wPage.getByRole('button', { name: needsRevTitle }).click();
  await wPage.locator('[data-testid="blog-editor-page"]').waitFor({ timeout: 15000 });
  await wPage.locator('[data-testid="writer-revision-note-banner"]').waitFor({ timeout: 8000 });
  await waitForFonts(wPage);
  await dismissToasts(wPage);

  const f41 = '41_blog_writer_editor.png';
  await wPage.screenshot({ path: path.join(CAPTURES_DIR, f41) });
  newScreens.blog_writer_editor = {
    file: `captures/${f41}`,
    viewport: VIEWPORT_DESKTOP,
    targets: {
      revisionBanner: await measureBox(wPage, wPage.locator('[data-testid="writer-revision-note-banner"]')),
      editorCanvas: await measureBox(wPage, wPage.locator('.ProseMirror')),
      submitReviewBtn: await measureBox(wPage, wPage.locator('[data-testid="blog-submit-review-btn"]')),
    },
  };
  console.log('[BlogCapture] Saved', f41);

  // 42. Mở tab Kiểm tra bài ở cột phải
  await wPage.click('[data-testid="sidebar-tab-seo"]');
  await wPage.locator('[data-testid="seo-score-card"]').waitFor({ timeout: 5000 });
  await waitForFonts(wPage);
  await dismissToasts(wPage);

  const f42 = '42_blog_writer_seo.png';
  await wPage.screenshot({ path: path.join(CAPTURES_DIR, f42) });
  newScreens.blog_writer_seo = {
    file: `captures/${f42}`,
    viewport: VIEWPORT_DESKTOP,
    targets: {
      seoCard: await measureBox(wPage, wPage.locator('[data-testid="seo-score-card"]')),
      googlePreview: await measureBox(
        wPage,
        wPage.locator('[data-testid="seo-score-card"]').locator('..').locator('> div').first()
      ),
    },
  };
  console.log('[BlogCapture] Saved', f42);

  // 43. Tab Thống kê người đọc của Người đăng bài (cuộn thấy Tạo link chia sẻ, không có Kết nối Google)
  await wPage.locator('header button').first().click();
  await wPage.locator('[data-testid="blog-workspace"]').waitFor({ timeout: 15000 });
  await wPage.click('[data-testid="workspace-tab-analytics"]');
  await wPage.locator('[data-testid="blog-analytics-panel"]').waitFor({ timeout: 8000 });
  await wPage.locator('[data-testid="utm-builder-card"]').scrollIntoViewIfNeeded();
  await waitForFonts(wPage);
  await dismissToasts(wPage);

  const f43 = '43_blog_writer_analytics.png';
  await wPage.screenshot({ path: path.join(CAPTURES_DIR, f43) });
  newScreens.blog_writer_analytics = {
    file: `captures/${f43}`,
    viewport: VIEWPORT_DESKTOP,
    targets: {
      writerTopPosts: await measureBox(
        wPage,
        wPage.locator('[data-testid="blog-analytics-panel"] a[href^="/blog/"]').first().locator('../../..')
      ),
      writerUtmBuilder: await measureBox(wPage, wPage.locator('[data-testid="utm-builder-card"]')),
    },
  };
  console.log('[BlogCapture] Saved', f43);

  await writerCtx.close();

  // Kiểm tra nghiêm ngặt toàn bộ tọa độ khác null & hợp lệ
  const invalid = [];
  for (const [screenKey, screen] of Object.entries(newScreens)) {
    for (const [tKey, box] of Object.entries(screen.targets || {})) {
      if (!box || box.w <= 0 || box.h <= 0 || box.cx < 0 || box.cx > 1 || box.cy < 0 || box.cy > 1) {
        invalid.push(`${screenKey}.${tKey}`);
      }
    }
  }
  if (invalid.length > 0) {
    throw new Error(`Invalid or null measured targets: ${invalid.join(', ')}`);
  }

  const merged = {
    ...existingManifest,
    generatedAt: new Date().toISOString(),
    screens: {
      ...(existingManifest.screens || {}),
      ...newScreens,
    },
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(merged, null, 2), 'utf8');
  console.log(`[BlogCapture] Hoàn tất ${Object.keys(newScreens).length} màn hình blog! Đã gộp vào captures.json.`);
} finally {
  await browser.close();
  await server.close();
}
