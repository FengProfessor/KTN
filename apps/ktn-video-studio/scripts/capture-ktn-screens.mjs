import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, '..');
const SOFL_ROOT = path.resolve(STUDIO_ROOT, '../..');
const GIASU_ROOT = path.resolve(SOFL_ROOT, '../khongtunhi_k12_ladipage');
const KTN_WEB_ROOT = path.resolve(STUDIO_ROOT, '../ktn-web-v2');
const CAPTURES_DIR = path.join(STUDIO_ROOT, 'public/captures');
const MANIFEST_PATH = path.join(STUDIO_ROOT, 'src/data/captures.json');

const requireFromWeb = createRequire(path.join(KTN_WEB_ROOT, 'package.json'));
const { chromium } = requireFromWeb('playwright');

const PORT = 5179;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const VIEWPORT_DESKTOP = { width: 1440, height: 900 };
const VIEWPORT_MOBILE = { width: 390, height: 844 };
const ONLY_SUITE2 = process.argv.includes('--only-suite2');
const ONLY_SCHEDULE = process.argv.includes('--only-schedule');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function startStaticServer(rootDirs, defaultFile = 'index.html') {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        let relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
        if (!relPath) relPath = defaultFile;

        let foundPath = null;
        for (const dir of rootDirs) {
          const candidate = path.resolve(dir, relPath);
          if (!candidate.startsWith(path.resolve(dir))) continue;
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            foundPath = candidate;
            break;
          }
        }
        if (!foundPath) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(foundPath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        fs.createReadStream(foundPath).pipe(res);
      } catch (err) {
        res.writeHead(500);
        res.end(String(err));
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function waitForVisibleImages(page) {
  await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img'));
    for (const img of imgs) {
      if (img.loading === 'lazy') img.loading = 'eager';
    }
    await Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((r) => {
          img.addEventListener('load', r, { once: true });
          img.addEventListener('error', r, { once: true });
          setTimeout(r, 3500);
        });
      })
    );
  });
  await page.waitForTimeout(300);
}

fs.mkdirSync(CAPTURES_DIR, { recursive: true });
fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });

async function waitForServer(url, timeoutMs = 45000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Vite dev server at ${url} did not become ready within ${timeoutMs}ms`);
}

function startViteServer() {
  const viteBin = path.join(KTN_WEB_ROOT, 'node_modules/vite/bin/vite.js');
  const child = spawn(process.execPath, [viteBin, '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
    cwd: KTN_WEB_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, BROWSER: 'none' },
  });
  child.stdout?.on('data', (d) => {
    const s = String(d).trim();
    if (s) process.stdout.write(`[Vite] ${s}\n`);
  });
  child.stderr?.on('data', (d) => {
    const s = String(d).trim();
    if (s) process.stderr.write(`[Vite:err] ${s}\n`);
  });
  return child;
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

async function dismissToasts(page) {
  await page.evaluate(() => {
    document.querySelectorAll('[role="status"], [data-testid*="toast"]').forEach((el) => {
      el.style.display = 'none';
    });
    // Also hide floating welcome toast banners at top of mobile view
    document.querySelectorAll('div').forEach((el) => {
      const t = (el.textContent || '').trim();
      const style = window.getComputedStyle(el);
      if (
        (style.position === 'fixed' || style.position === 'absolute') &&
        (t.includes('Chào Tư vấn viên') || t.includes('Chào Quản Lý') || t.includes('Đã nhận ca tư vấn')) &&
        el.getBoundingClientRect().height < 120
      ) {
        el.style.display = 'none';
      }
    });
  });
}

async function seedRealisticConsultations() {
  const leads = [
    {
      sourceTag: 'web_chat',
      firstMsg: 'Chào trung tâm, bé nhà chị 6 tuổi mới bắt đầu, chị muốn hỏi học phí Web và Zoom Lộ Mini ạ.',
      followUp: 'Bé nhà chị hơi mất tập trung, chị muốn gặp tư vấn viên xếp lịch học thử Zoom 0đ với cô nhé!',
      lead: { name: 'Chị Nguyễn Thu Hà', phone: '0912345678', targetGroup: 'Bé 6 tuổi (Lộ Mini)', goal: 'Học thử Zoom 0đ' },
    },
    {
      sourceTag: 'web_chat',
      firstMsg: 'Con anh lớp 3 (8 tuổi) đã từng học tiếng Trung ở nơi khác 4 tháng, muốn làm bài test xếp lớp đầu vào.',
      followUp: 'Anh muốn gặp tư vấn viên để sắp xếp lịch test đầu vào 200.000đ cuối tuần này.',
      lead: { name: 'Anh Trần Minh Quân', phone: '0988765432', targetGroup: 'Bé 8 tuổi (Lộ 1)', goal: 'Test đầu vào 200k' },
    },
    {
      sourceTag: 'web_chat',
      firstMsg: 'Chị hỏi khóa HSK Mini cho bạn lớp 7 (13 tuổi), học Web 3 tháng 1.080.000đ hay Zoom 40 buổi phù hợp hơn em?',
      followUp: 'Bạn tự giác tốt, chị muốn chốt gói Web HSK-MINI 3 tháng luôn, em tạo mã VietQR giúp chị nhé.',
      lead: { name: 'Chị Phạm Lan Anh', phone: '0909334455', targetGroup: 'Bé 13 tuổi (HSK-MINI)', goal: 'Chốt Web 3 tháng' },
    },
  ];

  let seeded = 0;
  for (const item of leads) {
    const startRes = await fetch(`${BASE_URL}/api/ktn/consultations/web/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceTag: item.sourceTag }),
    });
    const startJson = await startRes.json();
    const token = startJson.token;
    if (!token) {
      console.warn('[Capture] web/start did not return token:', startRes.status, startJson);
      continue;
    }

    const r1 = await fetch(`${BASE_URL}/api/ktn/consultations/web/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        body: item.firstMsg,
        requestId: crypto.randomUUID(),
        lead: item.lead,
      }),
    });
    const r2 = await fetch(`${BASE_URL}/api/ktn/consultations/web/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        body: item.followUp,
        requestId: crypto.randomUUID(),
        lead: item.lead,
      }),
    });
    if (r1.ok && r2.ok) seeded += 1;
    else console.warn('[Capture] seed message status:', r1.status, r2.status);
  }
  console.log(`[Capture] Đã tạo thành công ${seeded}/${leads.length} hội thoại mẫu thực.`);
}

async function loginOnPage(page, email, password) {
  await page.goto(`${BASE_URL}/#/login`, { waitUntil: 'networkidle' });
  await page.waitForSelector('input[type="email"], input[name="email"], input[placeholder*="email" i]', { timeout: 15000 });
  const emailInput = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i]').first();
  const passInput = page.locator('input[type="password"]').first();
  await emailInput.fill(email);
  await passInput.fill(password);
  const submitBtn = page.locator('button[type="submit"]').first();
  await submitBtn.click();
  await page.waitForTimeout(2000);
}

async function waitForFonts(page) {
  await page.evaluate(async () => {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
  });
  await page.waitForTimeout(500);
}

async function configureOfficialClassSchedules(browser) {
  console.log('[Capture] Cài lịch học chính thức thật cho YCT2-04 & YCT3-02 qua Admin UI...');
  const context = await browser.newContext({ viewport: VIEWPORT_DESKTOP, deviceScaleFactor: 1.5 });
  const page = await context.newPage();
  await loginOnPage(page, 'quanly@khongtunhi.com', 'Ktn@2026!');
  await page.goto(`${BASE_URL}/#/admin/classes`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="admin-classes-section"]', { timeout: 15000 });

  const configs = [
    {
      classCode: 'YCT2-04',
      days: [2, 5],
      startTime: '19:30',
      endTime: '20:45',
      meetingUrl: 'https://zoom.us/j/98897468502',
    },
    {
      classCode: 'YCT3-02',
      days: [3, 0],
      startTime: '19:30',
      endTime: '20:45',
      meetingUrl: 'https://zoom.us/j/98897468503',
    },
  ];

  for (const cfg of configs) {
    const btn = page.locator(`[data-testid="admin-edit-schedule-btn-${cfg.classCode}"]`).first();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await page.waitForSelector('[data-testid="class-schedule-modal"]', { timeout: 10000 });
    await page.locator('[data-testid="schedule-status-select"]').selectOption('confirmed');

    for (const d of [0, 1, 2, 3, 4, 5, 6]) {
      const dayBtn = page.locator(`[data-testid="schedule-day-btn-${d}"]`);
      const cls = (await dayBtn.getAttribute('class')) || '';
      const active = cls.includes('bg-red-800');
      const want = cfg.days.includes(d);
      if (active !== want) await dayBtn.click();
    }

    await page.locator('[data-testid="schedule-start-time-input"]').fill(cfg.startTime);
    await page.locator('[data-testid="schedule-end-time-input"]').fill(cfg.endTime);
    await page.locator('[data-testid="schedule-effective-from-input"]').fill('2026-11-01');
    await page.locator('[data-testid="schedule-meeting-url-input"]').fill(cfg.meetingUrl);
    await page.locator('[data-testid="save-class-schedule-btn"]').click();
    await page.waitForSelector('[data-testid="class-schedule-modal"]', { state: 'detached', timeout: 10000 });
    await page.waitForTimeout(500);
  }

  console.log('[Capture] Đã lưu lịch học chính thức & link Zoom cho YCT2-04 và YCT3-02.');
  await context.close();
}

async function main() {
  console.log('[Capture] Khởi chạy Vite server cho ktn-web-v2 tại cổng', PORT);
  const viteProc = startViteServer();
  const soflSrv = await startStaticServer([SOFL_ROOT], 'index.html');
  const giasuSrv = await startStaticServer([GIASU_ROOT, SOFL_ROOT], 'giasu.html');
  console.log('[Capture] Static Web KTN:', soflSrv.url, '| Gia sư K-12:', giasuSrv.url);

  const manifest = {
    capturedAt: new Date().toISOString(),
    desktopViewport: VIEWPORT_DESKTOP,
    mobileViewport: VIEWPORT_MOBILE,
    screens: {},
  };

  if (ONLY_SCHEDULE && fs.existsSync(MANIFEST_PATH)) {
    const existing = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    manifest.screens = { ...(existing?.screens || {}) };
  } else if (ONLY_SUITE2 && fs.existsSync(MANIFEST_PATH)) {
    const existing = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    const keepKeys = [
      'public_tuvan',
      'login_page',
      'advisor_inbox',
      'advisor_claimed',
      'advisor_vietqr',
      'advisor_mobile',
      'admin_bot_settings',
      'admin_staff_settings',
      'admin_ai_flags',
      'admin_analytics',
    ];
    for (const k of keepKeys) {
      if (existing?.screens?.[k]) {
        manifest.screens[k] = existing.screens[k];
      }
    }
  }

  let browser;
  try {
    await waitForServer(BASE_URL);
    if (!ONLY_SCHEDULE) {
      console.log('[Capture] Vite sẵn sàng. Đang nạp dữ liệu hội thoại mẫu...');
      await seedRealisticConsultations();
    }

    browser = await chromium.launch({ headless: true });

    if (!ONLY_SCHEDULE && (!ONLY_SUITE2 || Object.keys(manifest.screens).length < 10)) {
      console.log('[Capture] Chụp bộ 01–10...');

    // =========================================================================
    // 1. PUBLIC /tu-van PAGE (Khách hàng tương tác Bot trên Web công khai)
    // =========================================================================
    {
      const context = await browser.newContext({ viewport: VIEWPORT_DESKTOP, deviceScaleFactor: 1.5 });
      const page = await context.newPage();
      await page.goto(`${BASE_URL}/tu-van`, { waitUntil: 'networkidle' });
      await waitForFonts(page);
      await page.waitForTimeout(1500);

      // Click interactive buttons so the real Bot reply renders cleanly
      const kidsBtn = page.getByRole('button', { name: /Tìm khóa cho bé/i }).first();
      if (await kidsBtn.isVisible().catch(() => false)) {
        await kidsBtn.click();
        await page.waitForTimeout(1200);
      }
      const age56Btn = page.getByRole('button', { name: /5–6 tuổi|5-6 tuổi|Lộ Mini/i }).first();
      if (await age56Btn.isVisible().catch(() => false)) {
        await age56Btn.click();
        await page.waitForTimeout(1200);
      }

      const fileName = '01_public_tuvan.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, fileName) });
      manifest.screens.public_tuvan = {
        file: `captures/${fileName}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          quickButtons: await measureBox(page, page.getByRole('button', { name: /Học thử|VietQR|tư vấn viên|Tìm khóa/i })),
          chatInput: await measureBox(page, page.locator('textarea:visible, input[type="text"]:visible').first()),
        },
      };
      console.log('[Capture] Saved', fileName);
      await context.close();
    }

    // =========================================================================
    // 2. LOGIN PAGE (Production-clean appearance)
    // =========================================================================
    {
      const context = await browser.newContext({ viewport: VIEWPORT_DESKTOP, deviceScaleFactor: 1.5 });
      const page = await context.newPage();
      await page.goto(`${BASE_URL}/#/login`, { waitUntil: 'networkidle' });
      await waitForFonts(page);

      // Hide dev-only quick test block & demo button so screen matches production khongtunhi.com
      await page.evaluate(() => {
        document.querySelectorAll('div, button').forEach((el) => {
          const t = (el.textContent || '').trim();
          if (t === 'Xem giao diện Demo' || t.startsWith('Chọn nhanh vai trò kiểm thử')) {
            el.style.display = 'none';
          }
        });
      });

      const emailInput = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i]').first();
      const passInput = page.locator('input[type="password"]').first();
      await emailInput.fill('linh.tuvan@khongtunhi.com');
      await passInput.fill('••••••••');
      await page.waitForTimeout(400);

      const fileName = '02_login_page.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, fileName) });
      manifest.screens.login_page = {
        file: `captures/${fileName}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          emailInput: await measureBox(page, emailInput),
          passwordInput: await measureBox(page, passInput),
          submitBtn: await measureBox(page, page.locator('button[type="submit"]')),
        },
      };
      console.log('[Capture] Saved', fileName);
      await context.close();
    }

    // =========================================================================
    // 3-5. ADVISOR FLOW (Inbox 3-column, Claim + Quick Replies, VietQR Modal)
    // =========================================================================
    {
      const context = await browser.newContext({ viewport: VIEWPORT_DESKTOP, deviceScaleFactor: 1.5 });
      const page = await context.newPage();
      await loginOnPage(page, 'advisor1@khongtunhi.com', 'Ktn@2026!');
      await page.waitForTimeout(1600);
      await waitForFonts(page);
      await dismissToasts(page);

      // Select assigned thread (Anh Trần Minh Quân) so all 3 columns show cleanly alongside [Nhận ca] buttons on unclaimed items
      const openLead = page.getByText('Anh Trần Minh Quân').first();
      if (await openLead.isVisible().catch(() => false)) {
        await openLead.click();
        await page.waitForTimeout(1100);
      }
      await dismissToasts(page);

      // 3. Advisor Inbox Overview (3 columns with Bot messages + Nhận ca button!)
      const file3 = '03_advisor_inbox.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file3) });
      manifest.screens.advisor_inbox = {
        file: `captures/${file3}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          pushBtn: await measureBox(page, page.getByRole('button', { name: /Bật TB máy|Đã bật TB máy/i })),
          statusFilter: await measureBox(page, page.getByRole('button', { name: /Cần xử/i })),
          claimBtn: await measureBox(page, page.locator('[data-testid="crm-header-claim-btn"]').or(page.getByRole('button', { name: /Nhận ca/i }))),
          profilePanel: await measureBox(
            page,
            page
              .locator('aside, div')
              .filter({ hasText: 'HẸN LỊCH CHĂM SÓC' })
              .filter({ hasText: 'Tạo đơn & VietQR' })
              .last()
          ),
          createOrderBtn: await measureBox(page, page.getByRole('button', { name: /Tạo đơn QR|VietQR/i })),
        },
      };
      console.log('[Capture] Saved', file3);

      // Select Chị Phạm Lan Anh for Claim + Quick Reply + VietQR flow
      const lanAnhLead = page.getByText('Chị Phạm Lan Anh').first();
      if (await lanAnhLead.isVisible().catch(() => false)) {
        await lanAnhLead.click();
        await page.waitForTimeout(1000);
      }

      // 4. Click Nhận ca -> Open 6 Quick Replies popover
      const claimBtn = page.locator('[data-testid="crm-header-claim-btn"]').or(page.getByRole('button', { name: /Nhận ca/i })).first();
      if (await claimBtn.isVisible().catch(() => false)) {
        await claimBtn.click();
        await page.waitForTimeout(1200);
      }
      await dismissToasts(page);

      const quickReplyBtn = page.locator('[data-testid="crm-templates-toggle-btn"]').first();
      if (await quickReplyBtn.isVisible().catch(() => false)) {
        await quickReplyBtn.click();
        await page.waitForTimeout(700);
      }

      const file4 = '04_advisor_claimed_quickreply.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file4) });
      manifest.screens.advisor_claimed = {
        file: `captures/${file4}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          quickReplyBtn: await measureBox(page, page.locator('[data-testid="crm-saved-replies-popover"]').or(quickReplyBtn)),
          noteToggle: await measureBox(page, page.locator('[data-testid="crm-mode-note-btn"]')),
          createOrderBtn: await measureBox(page, page.getByRole('button', { name: /Tạo đơn QR/i })),
        },
      };
      console.log('[Capture] Saved', file4);

      // Close quick reply popover, then click Tạo đơn QR to open VietQR modal
      if (await quickReplyBtn.isVisible().catch(() => false)) {
        await quickReplyBtn.click();
        await page.waitForTimeout(300);
      }
      const createOrderBtn = page.getByRole('button', { name: /Tạo đơn QR/i }).first();
      if (await createOrderBtn.isVisible().catch(() => false)) {
        await createOrderBtn.click();
        await page.waitForTimeout(900);

        // Select HSK Mini course first (matches Chị Phạm Lan Anh's 13-year-old thread) + 3m duration (1.080.000đ)
        const modalSelects = page.locator('select');
        const selCount = await modalSelects.count();
        if (selCount >= 2) {
          const courseSelect = modalSelects.nth(selCount - 2);
          const hskOpt = await courseSelect.locator('option').evaluateAll((opts) => {
            const exact = opts.find((o) => /HSK Mini/i.test(o.textContent || ''));
            if (exact) return exact.value;
            const fallback = opts.find((o) => /Mini 1/i.test(o.textContent || ''));
            return fallback ? fallback.value : null;
          });
          if (hskOpt) await courseSelect.selectOption(hskOpt);
          await modalSelects.nth(selCount - 1).selectOption('3m').catch(() => {});
          await page.waitForTimeout(400);
        }
        const modalEmail = page.locator('input[type="email"]').last();
        if (await modalEmail.isVisible().catch(() => false)) {
          await modalEmail.fill('lananh.phuhuynh@gmail.com');
        }
        await page.waitForTimeout(400);

        const file5 = '05_advisor_vietqr_modal.png';
        await page.screenshot({ path: path.join(CAPTURES_DIR, file5) });
        manifest.screens.advisor_vietqr = {
          file: `captures/${file5}`,
          viewport: VIEWPORT_DESKTOP,
          targets: {
            duration3m: await measureBox(page, modalSelects.last()),
            submitOrder: await measureBox(page, page.getByRole('button', { name: /Tạo đơn & VietQR/i }).last()),
          },
        };
        console.log('[Capture] Saved', file5);
      }

      await context.close();
    }

    // =========================================================================
    // 6. ADVISOR MOBILE VIEW (390x844 — Android Chrome & iPhone Safari PWA)
    // =========================================================================
    {
      const context = await browser.newContext({
        viewport: VIEWPORT_MOBILE,
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      await loginOnPage(page, 'advisor1@khongtunhi.com', 'Ktn@2026!');
      await page.waitForTimeout(1600);
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(300);

      const file6 = '06_advisor_mobile.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file6) });
      manifest.screens.advisor_mobile = {
        file: `captures/${file6}`,
        viewport: VIEWPORT_MOBILE,
        targets: {
          pushBtn: await measureBox(page, page.getByRole('button', { name: /Bật TB máy|Đã bật TB máy/i }), VIEWPORT_MOBILE),
        },
      };
      console.log('[Capture] Saved', file6);
      await context.close();
    }

    // =========================================================================
    // 7-10. ADMIN / MANAGER FLOW (Settings Bot, Staff Creation, AI Flags, Analytics)
    // =========================================================================
    {
      const context = await browser.newContext({ viewport: VIEWPORT_DESKTOP, deviceScaleFactor: 1.5 });
      const page = await context.newPage();

      // Enrich Reports & Thread Flags responses for Manager quality control screenshots
      await page.route('**/api/ktn/consultations/staff/report**', async (route) => {
        const now = new Date();
        const iso = (minsAgo) => new Date(now.getTime() - minsAgo * 60000).toISOString();
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            start: iso(7 * 24 * 60),
            end: iso(0),
            responseMinutes: 2.4,
            conversations: [
              { id: 'c-1', channel: 'web', owner_email: 'advisor1@khongtunhi.com', status: 'closed', outcome: 'enrolled', created_at: iso(420), updated_at: iso(380), reply_pending: false, has_paid_pending: false, customer_name: 'Chị Nguyễn Thu Hà', customer_phone: '0912345678', source_tag: 'web_chat' },
              { id: 'c-2', channel: 'zalo_oa', owner_email: 'advisor1@khongtunhi.com', status: 'closed', outcome: 'enrolled', created_at: iso(300), updated_at: iso(250), reply_pending: false, has_paid_pending: false, customer_name: 'Anh Trần Minh Quân', customer_phone: '0988765432', source_tag: 'zalo_oa' },
              { id: 'c-3', channel: 'messenger', owner_email: 'advisor.an@khongtunhi.com', status: 'open', created_at: iso(120), updated_at: iso(90), reply_pending: false, has_paid_pending: false, customer_name: 'Chị Phạm Lan Anh', customer_phone: '0909334455', source_tag: 'messenger' },
              { id: 'c-4', channel: 'web', owner_email: 'advisor.an@khongtunhi.com', status: 'closed', outcome: 'enrolled', created_at: iso(600), updated_at: iso(540), reply_pending: false, has_paid_pending: false, customer_name: 'Anh Lê Quốc Bảo', customer_phone: '0977112233', source_tag: 'web_chat' },
              { id: 'c-5', channel: 'zalo_oa', owner_email: 'advisor1@khongtunhi.com', status: 'closed', outcome: 'enrolled', created_at: iso(900), updated_at: iso(840), reply_pending: false, has_paid_pending: false, customer_name: 'Chị Vũ Hương Giang', customer_phone: '0934556677', source_tag: 'zalo_oa' },
            ],
            assigned: [
              { consultation_id: 'c-1', owner_email: 'advisor1@khongtunhi.com', channel: 'web', assigned_at: iso(415) },
              { consultation_id: 'c-2', owner_email: 'advisor1@khongtunhi.com', channel: 'zalo_oa', assigned_at: iso(295) },
              { consultation_id: 'c-3', owner_email: 'advisor.an@khongtunhi.com', channel: 'messenger', assigned_at: iso(115) },
              { consultation_id: 'c-4', owner_email: 'advisor.an@khongtunhi.com', channel: 'web', assigned_at: iso(595) },
              { consultation_id: 'c-5', owner_email: 'advisor1@khongtunhi.com', channel: 'zalo_oa', assigned_at: iso(895) },
            ],
            overdue: [],
            flags: [
              { id: 'flg-1', consultation_id: 'c-3', message_id: 'msg-flag-1', severity: 'high', category: 'pricing_mismatch', reason: 'Báo gói Web 3 tháng 990.000đ — chưa khớp bảng giá chuẩn 1.080.000đ (23/11/2026).', status: 'open', created_at: iso(45) },
            ],
            paid: [
              { order_id: 'ORD-261124A', consultation_id: 'c-1', owner_email: 'advisor1@khongtunhi.com', channel: 'web', course_name: 'Tiếng Trung Trẻ Em Mini 1 (Combo 3 tháng)', amount: 1080000, approval_status: 'approved', paid_at: iso(385) },
              { order_id: 'ORD-261124B', consultation_id: 'c-2', owner_email: 'advisor1@khongtunhi.com', channel: 'zalo_oa', course_name: 'Trọn bộ 6 khóa Video (COMBO-6)', amount: 2990000, approval_status: 'approved', paid_at: iso(255) },
              { order_id: 'ORD-261124C', consultation_id: 'c-4', owner_email: 'advisor.an@khongtunhi.com', channel: 'web', course_name: 'HSK Mini — Tự học Web (3 tháng)', amount: 1080000, approval_status: 'approved', paid_at: iso(545) },
              { order_id: 'ORD-261124D', consultation_id: 'c-5', owner_email: 'advisor1@khongtunhi.com', channel: 'zalo_oa', course_name: 'Tiếng Trung Trẻ Em 1 (Gói 1 tháng)', amount: 360000, approval_status: 'approved', paid_at: iso(850) },
            ],
            revenue: 5510000,
          }),
        });
      });

      await page.route('**/api/ktn/consultations/staff/thread/*', async (route) => {
        const url = route.request().url();
        if (route.request().method() === 'GET' && !url.includes('/alerts') && !url.includes('/inbox')) {
          const resp = await route.fetch();
          const data = await resp.json();
          if (data && Array.isArray(data.flags) && data.flags.length === 0) {
            data.flags = [
              {
                id: 'flag-demo-price-01',
                consultation_id: data.conversation?.id || 'c-1',
                message_id: data.messages?.[0]?.id || 'm-1',
                severity: 'high',
                category: 'pricing_mismatch',
                reason:
                  'Cảnh báo kiểm soát giá: Tin nhắn có đề cập mức 990.000đ/3 tháng, sai lệch so với bảng giá chính thức 1.080.000đ/3 tháng (đồng bộ 23/11/2026). Quản lý vui lòng rà soát & nhắc tư vấn viên.',
                excerpt: '“Dạ gói Web 3 tháng bên em đang hỗ trợ ưu đãi còn 990.000đ cho bé chị nhé!”',
                status: 'pending',
                created_at: new Date(Date.now() - 15 * 60000).toISOString(),
              },
              {
                id: 'flag-demo-pron-02',
                consultation_id: data.conversation?.id || 'c-1',
                message_id: data.messages?.[1]?.id || 'm-2',
                severity: 'medium',
                category: 'policy_violation',
                reason:
                  'Lưu ý chính sách phát âm: Không khẳng định gói Web tự học có sửa phát âm trực tiếp; cần tách rõ Web (video mẫu + nộp bài cô chấm) và Zoom (cô sửa phát âm trực tiếp).',
                excerpt: '“Chị yên tâm học video trên Web cũng có cô chỉnh phát âm trực tiếp cho bé trong lúc học ạ.”',
                status: 'pending',
                created_at: new Date(Date.now() - 8 * 60000).toISOString(),
              },
            ];
          }
          await route.fulfill({ response: resp, json: data });
          return;
        }
        await route.continue();
      });

      await loginOnPage(page, 'quanly@khongtunhi.com', 'Ktn@2026!');
      await page.waitForTimeout(1600);

      // Navigate to Tư vấn CRM
      const consultNav = page.getByRole('link', { name: /Tư vấn/i }).or(page.getByRole('button', { name: /Tư vấn/i })).first();
      if (await consultNav.isVisible().catch(() => false)) {
        await consultNav.click();
        await page.waitForTimeout(1500);
      } else {
        await page.goto(`${BASE_URL}/#/consultations`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(1500);
      }
      await waitForFonts(page);
      await dismissToasts(page);

      // Select first thread so AI Flags tab has active thread & flags
      const leadBtn = page.getByText(/Chị Phạm Lan Anh|Anh Trần Minh Quân|Chị Nguyễn Thu Hà/i).first();
      if (await leadBtn.isVisible().catch(() => false)) {
        await leadBtn.click();
        await page.waitForTimeout(1100);
      }

      // 7. Admin Settings -> Bot & Pricing
      const settingsTab = page.getByRole('button', { name: /^Cài đặt$/i }).first();
      await settingsTab.click();
      await page.waitForTimeout(1200);
      await waitForFonts(page);
      await dismissToasts(page);

      const file7 = '07_admin_bot_settings.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file7) });
      manifest.screens.admin_bot_settings = {
        file: `captures/${file7}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          botToggle: await measureBox(page, page.locator('label:has([data-testid="crm-toggle-bot-enabled"])')),
          vietqrToggle: await measureBox(page, page.locator('label:has([data-testid="crm-toggle-checkout-enabled"])')),
          seedFaqBtn: await measureBox(page, page.locator('[data-testid="crm-load-draft-btn"]')),
          saveConfigBtn: await measureBox(page, page.locator('[data-testid="crm-save-guidance-btn"]')),
          settingsTab: await measureBox(page, settingsTab),
        },
      };
      console.log('[Capture] Saved', file7);

      // 8. Admin Settings -> Staff Creation using exact data-testids
      const staffHeading = page.getByText(/Nhân sự tư vấn & Phân quyền/i).first();
      await staffHeading.scrollIntoViewIfNeeded();
      await page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
        document.querySelectorAll('[data-testid="crm-advisor-credentials-banner"] *').forEach((el) => {
          if (el.childNodes.length === 1 && el.childNodes[0].nodeType === 3 && el.textContent?.includes('127.0.0.1')) {
            el.textContent = el.textContent.replace(/http:\/\/127\.0\.0\.1:\d+\/#\/login/g, 'https://khongtunhi.com/custom-page/so-lien-lac#/login');
          }
        });
      });
      await page.waitForTimeout(500);

      await page.locator('[data-testid="crm-new-advisor-email"]').fill('linh.tuvan@khongtunhi.com');
      await page.locator('[data-testid="crm-new-advisor-name"]').fill('Nguyễn Thùy Linh');
      await page.locator('[data-testid="crm-new-advisor-password"]').fill('KtnSale@2026');
      await page.waitForTimeout(300);

      const saveStaffBtn = page.locator('[data-testid="crm-add-advisor-btn"]');
      await saveStaffBtn.click();
      await page.waitForTimeout(1400);
      await dismissToasts(page);

      await staffHeading.scrollIntoViewIfNeeded();
      await page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
        document.querySelectorAll('[data-testid="crm-advisor-credentials-banner"] *').forEach((el) => {
          if (el.childNodes.length === 1 && el.childNodes[0].nodeType === 3 && el.textContent?.includes('127.0.0.1')) {
            el.textContent = el.textContent.replace(/http:\/\/127\.0\.0\.1:\d+\/#\/login/g, 'https://khongtunhi.com/custom-page/so-lien-lac#/login');
          }
        });
      });
      await page.waitForTimeout(500);

      const file8 = '08_admin_staff_settings.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file8) });
      manifest.screens.admin_staff_settings = {
        file: `captures/${file8}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          staffHeading: await measureBox(page, staffHeading),
          saveStaffBtn: await measureBox(page, saveStaffBtn),
          copyCredBtn: await measureBox(page, page.getByRole('button', { name: /Sao chép gửi nhân viên/i })),
          statusToggleBtn: await measureBox(page, page.getByRole('button', { name: /Đang hoạt động/i })),
        },
      };
      console.log('[Capture] Saved', file8);

      // 9. Admin AI Flags Tab
      const flagsTab = page.getByRole('button', { name: /Cảnh báo AI/i }).first();
      await flagsTab.scrollIntoViewIfNeeded();
      await flagsTab.click();
      await page.waitForTimeout(1200);
      await waitForFonts(page);
      await dismissToasts(page);

      const file9 = '09_admin_ai_flags.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file9) });
      manifest.screens.admin_ai_flags = {
        file: `captures/${file9}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          flagsTab: await measureBox(page, flagsTab),
          flagCard: await measureBox(page, page.locator('[data-testid="crm-flags-section"]')),
          firstFlagCard: await measureBox(page, page.locator('[data-testid^="crm-flag-card-"]').first()),
          confirmFlagBtn: await measureBox(page, page.locator('[data-testid^="crm-flag-confirm-"]').first()),
        },
      };
      console.log('[Capture] Saved', file9);

      // 10. Admin Analytics / Reports Tab
      const reportTab = page.getByRole('button', { name: /^Báo cáo$/i }).first();
      await reportTab.click();
      await page.waitForTimeout(1000);
      // Select "Tất cả kênh" so channel dropdown matches the multi-channel rows (Web / Zalo OA / Messenger)
      const channelSelect = page.locator('[data-testid="crm-report-channel-select"]');
      if (await channelSelect.isVisible().catch(() => false)) {
        await channelSelect.selectOption('');
        await page.waitForTimeout(800);
      }
      await waitForFonts(page);
      await dismissToasts(page);

      const file10 = '10_admin_analytics.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file10) });
      manifest.screens.admin_analytics = {
        file: `captures/${file10}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          reportTab: await measureBox(page, reportTab),
          kpiCards: await measureBox(page, page.locator('[data-testid="crm-analytics-panel"] .grid').first()),
          exportCsvBtn: await measureBox(page, page.locator('[data-testid="crm-export-csv-btn"]')),
        },
      };
      console.log('[Capture] Saved', file10);

      await context.close();
    }
    } // end if (!ONLY_SUITE2)

    if (!ONLY_SCHEDULE) {
    // =========================================================================
    // 11-14. WEBSITE CHÍNH KHỔNG TỬ NHÍ (khongtunhi.com · D:\Vibe\khongtunhi_sofl_style\index.html)
    // =========================================================================
    {
      const context = await browser.newContext({ viewport: VIEWPORT_DESKTOP, deviceScaleFactor: 1.5 });
      const page = await context.newPage();
      await page.goto(`${soflSrv.url}/index.html`, { waitUntil: 'load' });
      await waitForVisibleImages(page);
      await waitForFonts(page);

      // Scroll down briefly to force lazy images to load cleanly before jumping back up
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(600);

      const file11 = '11_web_ktn_hero.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file11) });
      manifest.screens.web_ktn_hero = {
        file: `captures/${file11}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          trialHeaderBtn: await measureBox(page, page.locator('header a[href="#dang-ky"]').first()),
          heroBanner: await measureBox(page, page.locator('main > section').first()),
          spotlightSection: await measureBox(page, page.locator('#spotlight .reels-carousel-container').first()),
        },
      };
      console.log('[Capture] Saved', file11);

      // 12. 4 Courses Grid (#khoa-hoc)
      const khoaHocSec = page.locator('#khoa-hoc');
      await khoaHocSec.scrollIntoViewIfNeeded();
      await waitForVisibleImages(page);
      await page.waitForTimeout(500);
      await page.evaluate(() => {
        const el = document.querySelector('#khoa-hoc');
        if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 76));
      });
      await page.waitForTimeout(400);

      const file12 = '12_web_ktn_courses.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file12) });
      manifest.screens.web_ktn_courses = {
        file: `captures/${file12}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          mamNonCard: await measureBox(page, page.locator('#khoa-hoc .hidden.md\\:grid > div').nth(0)),
          tieuHocCard: await measureBox(page, page.locator('#khoa-hoc .hidden.md\\:grid > div').nth(1)),
          vipCard: await measureBox(page, page.locator('#khoa-hoc .hidden.md\\:grid > div').nth(2)),
          thieuNienCard: await measureBox(page, page.locator('#khoa-hoc .hidden.md\\:grid > div').nth(3)),
        },
      };
      console.log('[Capture] Saved', file12);

      // 13. Free Book Library (#kho-tai-lieu)
      await page.evaluate(() => {
        const el = document.querySelector('#kho-tai-lieu .fl-heading');
        if (el) window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 82), behavior: 'instant' });
      });
      await waitForVisibleImages(page);
      await page.waitForTimeout(500);

      const file13 = '13_web_ktn_library.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file13) });
      manifest.screens.web_ktn_library = {
        file: `captures/${file13}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          filterBar: await measureBox(page, page.locator('#kho-tai-lieu .fl-filters').first()),
          searchInput: await measureBox(page, page.locator('#fl-search')),
          bookGrid: await measureBox(page, page.locator('#kho-tai-lieu .fl-grid').first()),
        },
      };
      console.log('[Capture] Saved', file13);

      // 14. Trial Registration Form (#dang-ky)
      await page.evaluate(() => {
        const el = document.querySelector('#dang-ky');
        if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 96));
      });
      await page.waitForTimeout(400);
      await page.locator('#input-name').fill('Chị Nguyễn Thu Hà');
      await page.locator('#dang-ky input[type="tel"]').fill('0912345678');
      await page.waitForTimeout(250);

      const file14 = '14_web_ktn_register.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file14) });
      manifest.screens.web_ktn_register = {
        file: `captures/${file14}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          nameInput: await measureBox(page, page.locator('#input-name')),
          phoneInput: await measureBox(page, page.locator('#dang-ky input[type="tel"]')),
          submitBtn: await measureBox(page, page.locator('#dang-ky button[type="submit"]')),
        },
      };
      console.log('[Capture] Saved', file14);
      await context.close();
    }

    // =========================================================================
    // 15-18. WEBSITE GIA SƯ K-12 1:1 (giasu.html)
    // =========================================================================
    {
      const context = await browser.newContext({ viewport: VIEWPORT_DESKTOP, deviceScaleFactor: 1.5 });
      const page = await context.newPage();
      await page.goto(`${giasuSrv.url}/giasu.html`, { waitUntil: 'load' });
      await waitForVisibleImages(page);
      await waitForFonts(page);

      // Select Lớp 6 · Toán · Học online (default cleanly populated), scroll to top
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(500);

      const file15 = '15_web_giasu_hero.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file15) });
      manifest.screens.web_giasu_hero = {
        file: `captures/${file15}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          gradeGrid: await measureBox(page, page.locator('[aria-label="Chọn lớp học"]')),
          subjectGroup: await measureBox(page, page.locator('[aria-label="Chọn môn học"]')),
          modeToggle: await measureBox(page, page.locator('[aria-label="Hình thức học"]')),
          heroApplyBtn: await measureBox(page, page.locator('#hero-apply-btn')),
        },
      };
      console.log('[Capture] Saved', file15);

      // 16. Compact Tuition Table & 1:1 Session Flow (#mon-hoc table + #quy-trinh)
      await page.evaluate(() => {
        const tbl = document.querySelector('#mon-hoc table.ktn-table');
        const box = tbl?.closest('.bg-white') || tbl;
        if (box) window.scrollTo(0, Math.max(0, box.getBoundingClientRect().top + window.scrollY - 90));
      });
      await page.waitForTimeout(450);

      const file16 = '16_web_giasu_tuition.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file16) });
      manifest.screens.web_giasu_tuition = {
        file: `captures/${file16}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          tuitionTable: await measureBox(page, page.locator('#mon-hoc table.ktn-table')),
          lessonSteps: await measureBox(page, page.locator('#quy-trinh .grid').first()),
          zaloReportCard: await measureBox(page, page.locator('#buoi-hoc-thuc-te')),
        },
      };
      console.log('[Capture] Saved', file16);

      // 17. Faculty & Verification Steps (#giao-vien)
      await page.evaluate(() => {
        const el = document.querySelector('#giao-vien');
        if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 96));
      });
      await waitForVisibleImages(page);
      await page.waitForTimeout(450);

      const file17 = '17_web_giasu_faculty.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file17) });
      manifest.screens.web_giasu_faculty = {
        file: `captures/${file17}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          facultyCard: await measureBox(page, page.locator('#giao-vien .lg\\:col-span-5')),
          verificationCard: await measureBox(page, page.locator('#giao-vien .lg\\:col-span-7')),
        },
      };
      console.log('[Capture] Saved', file17);

      // 18. Free K-12 KNTT Textbooks & Book List Link (#kho-tai-lieu-k12)
      await page.evaluate(() => {
        const el = document.querySelector('#kho-tai-lieu-k12');
        if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 96));
      });
      await waitForVisibleImages(page);
      await page.waitForTimeout(450);

      const file18 = '18_web_giasu_books.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file18) });
      manifest.screens.web_giasu_books = {
        file: `captures/${file18}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          allBooksBtn: await measureBox(page, page.locator('#kho-tai-lieu-k12 a[href="/book-list"]').first()),
          bookGrid: await measureBox(page, page.locator('#kho-tai-lieu-k12 .grid').first()),
        },
      };
      console.log('[Capture] Saved', file18);
      await context.close();
    }
    } // end if (!ONLY_SCHEDULE) for web_ktn & web_giasu

    await configureOfficialClassSchedules(browser);

    // =========================================================================
    // 19-24. STUDENT PORTAL (hoangngan@khongtunhi.com)
    // =========================================================================
    {
      const context = await browser.newContext({ viewport: VIEWPORT_DESKTOP, deviceScaleFactor: 1.5 });
      const page = await context.newPage();
      await loginOnPage(page, 'hoangngan@khongtunhi.com', 'Ktn@2026!');
      await page.waitForSelector('[data-testid="student-dashboard-page"]', { timeout: 15000 });
      await page.waitForSelector('[data-testid^="student-calendar-block-YCT2-04-"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(700);

      const file19 = '19_student_home.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file19) });
      manifest.screens.student_home = {
        file: `captures/${file19}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          nextClassCard: await measureBox(page, page.locator('[data-testid="student-next-class-card"]').first()),
          joinZoomBtn: await measureBox(page, page.locator('[data-testid="student-next-class-join-btn"], [data-testid="student-next-class-cta-btn"]').first()),
          scheduleCalendar: await measureBox(page, page.locator('[data-testid="student-schedule-calendar"]').first()),
          firstScheduleBlock: await measureBox(page, page.locator('[data-testid^="student-calendar-block-YCT2-04-"]').first()),
        },
      };
      console.log('[Capture] Saved', file19);

      // 19b. Click live YCT2-04 class block inside StudentScheduleCalendar to show interactive popover
      const stuCal = page.locator('[data-testid="student-schedule-calendar"]').first();
      await stuCal.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      const stuTargetBlock = page.locator('[data-testid^="student-calendar-block-YCT2-04-"]').first();
      await stuTargetBlock.click();
      await page.waitForSelector('[data-testid="student-calendar-popover"]', { timeout: 10000 });
      await dismissToasts(page);
      await page.waitForTimeout(450);

      const file19b = '19b_student_schedule_click.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file19b) });
      manifest.screens.student_schedule_click = {
        file: `captures/${file19b}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          clickedBlock: await measureBox(page, stuTargetBlock),
          studentPopover: await measureBox(page, page.locator('[data-testid="student-calendar-popover"]')),
          joinZoomBtn: await measureBox(page, page.locator('[data-testid="student-calendar-join-meeting-btn"]')),
          viewClassBtn: await measureBox(page, page.locator('[data-testid="student-calendar-view-class-btn"]')),
          openChatBtn: await measureBox(page, page.locator('[data-testid="student-calendar-open-chat-btn"]')),
        },
      };
      console.log('[Capture] Saved', file19b);

      if (!ONLY_SCHEDULE) {
      // 20. Student Learning Page (/learning)
      await page.goto(`${BASE_URL}/#/learning`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="tab-lesson-overview"], [data-testid="student-course-catalog-sections"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(700);

      const file20 = '20_student_learning.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file20) });
      manifest.screens.student_learning = {
        file: `captures/${file20}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          lessonHeader: await measureBox(page, page.locator('[data-testid="lesson-header-banner"], [data-testid="student-my-courses-section"]').first()),
          homeworkTab: await measureBox(page, page.locator('[data-testid="tab-lesson-homework"], [data-testid="tab-lesson-materials"]').first()),
          forumTab: await measureBox(page, page.locator('[data-testid="tab-lesson-forum"], [data-testid="curriculum-sidebar"]').first()),
          curriculumSidebar: await measureBox(page, page.locator('[data-testid="curriculum-sidebar"], [data-testid="student-explore-courses-section"]').first()),
        },
      };
      console.log('[Capture] Saved', file20);

      // 21. Flashcards Page (/flashcards)
      await page.goto(`${BASE_URL}/#/flashcards`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="flashcards-page"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(600);

      const file21 = '21_student_flashcards.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file21) });
      manifest.screens.student_flashcards = {
        file: `captures/${file21}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          levelTabs: await measureBox(page, page.locator('[data-testid="flashcards-level-tabs"]')),
          autoAudioBtn: await measureBox(page, page.locator('[data-testid="flashcards-auto-audio-btn"]')),
          writeBtn: await measureBox(page, page.locator('[data-testid="flashcards-write-btn"]').first()),
          rememberBtn: await measureBox(page, page.locator('[data-testid="flashcards-remember-btn"], [data-testid="flashcards-reveal-btn"]').first()),
        },
      };
      console.log('[Capture] Saved', file21);

      // 22. Mini-Games Hub (/games)
      await page.goto(`${BASE_URL}/#/games`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="game-hub-view"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(600);

      const file22 = '22_student_games.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file22) });
      manifest.screens.student_games = {
        file: `captures/${file22}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          levelSelector: await measureBox(page, page.locator('[data-testid="game-level-selector"]')),
          firstGameCard: await measureBox(page, page.locator('[data-testid^="game-mode-card-"]').first()),
          firstPlayBtn: await measureBox(page, page.locator('[data-testid^="play-btn-"]').first()),
        },
      };
      console.log('[Capture] Saved', file22);

      // 23. Live Classrooms & Homework (/classrooms)
      await page.goto(`${BASE_URL}/#/classrooms`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="classrooms-page"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(700);

      const file23 = '23_student_classrooms.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file23) });
      manifest.screens.student_classrooms = {
        file: `captures/${file23}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          liveClassCard: await measureBox(page, page.locator('[data-testid="live-classroom-card"]')),
          attendanceBadge: await measureBox(page, page.locator('[data-testid="student-attendance-summary-badge"]')),
          openChatBtn: await measureBox(page, page.locator('[data-testid="classroom-open-chat-btn"]')),
          homeworkArea: await measureBox(page, page.locator('[data-testid^="classroom-exercise-"], [data-testid="classroom-session-selector"]').first()),
        },
      };
      console.log('[Capture] Saved', file23);

      // 24. Student Chat (/chat)
      await page.goto(`${BASE_URL}/#/chat`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="chat-conversation-list"]', { timeout: 15000 });
      await waitForFonts(page);
      await page.waitForTimeout(600);
      const firstRoom = page.locator('[data-testid^="chat-room-item-"]').first();
      if (await firstRoom.isVisible().catch(() => false)) {
        await firstRoom.click();
        await page.waitForTimeout(700);
      }
      await dismissToasts(page);

      const file24 = '24_student_chat.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file24) });
      manifest.screens.student_chat = {
        file: `captures/${file24}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          roomList: await measureBox(page, page.locator('[data-testid="chat-conversation-list"]')),
          activeRoomItem: await measureBox(page, page.locator('[data-testid^="chat-room-item-"]').first()),
          pinnedBanner: await measureBox(page, page.locator('[data-testid="pinned-announcement-banner"]')),
          composerArea: await measureBox(page, page.locator('[data-testid="zalo-chat-workspace"] textarea, [data-testid="zalo-chat-workspace"] input[placeholder]').last()),
          fullComposer: await measureBox(page, page.locator('[data-testid="zalo-chat-workspace"] form').last()),
        },
      };
      console.log('[Capture] Saved', file24);
      } // end if (!ONLY_SCHEDULE) for student subpages 20-24
      await context.close();
    }

    // =========================================================================
    // 25-29. TEACHER PORTAL (linh.lam@khongtunhi.com)
    // =========================================================================
    {
      const context = await browser.newContext({ viewport: VIEWPORT_DESKTOP, deviceScaleFactor: 1.5 });
      const page = await context.newPage();
      await loginOnPage(page, 'linh.lam@khongtunhi.com', 'Ktn@2026!');
      await page.waitForSelector('[data-testid="teacher-calendar-week-grid"]', { timeout: 15000 });
      await page.waitForSelector('[data-testid^="calendar-block-YCT2-04-"]', { timeout: 15000 });
      await page.waitForSelector('[data-testid^="calendar-block-YCT3-02-"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(700);

      const file25 = '25_teacher_home.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file25) });
      const yct2Block = page.locator('[data-testid^="calendar-block-YCT2-04-"]').first();
      const yct3Block = page.locator('[data-testid^="calendar-block-YCT3-02-"]').first();
      manifest.screens.teacher_home = {
        file: `captures/${file25}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          weekRange: await measureBox(page, page.locator('[data-testid="calendar-week-range"]')),
          classLegend: await measureBox(page, page.locator('[data-testid="teacher-calendar-class-legend"]')),
          weekGrid: await measureBox(page, page.locator('[data-testid="teacher-calendar-week-grid"]')),
          yct2Block: await measureBox(page, yct2Block),
          yct3Block: await measureBox(page, yct3Block),
        },
      };
      console.log('[Capture] Saved', file25);

      // 25b. Click live YCT2-04 session block on Teacher schedule to capture interactive popover
      await yct2Block.click();
      await page.waitForSelector('[data-testid="calendar-session-popover"]', { timeout: 10000 });
      await dismissToasts(page);
      await page.waitForTimeout(450);

      const file25b = '25b_teacher_schedule_click.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file25b) });
      manifest.screens.teacher_schedule_click = {
        file: `captures/${file25b}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          clickedBlock: await measureBox(page, yct2Block),
          sessionPopover: await measureBox(page, page.locator('[data-testid="calendar-session-popover"]')),
          joinMeetingBtn: await measureBox(page, page.locator('[data-testid="teacher-popover-join-meeting-btn"], [data-testid="teacher-edit-meeting-link-btn"]').first()),
          taughtBtn: await measureBox(page, page.locator('[data-testid="calendar-action-taught-btn"]')),
          enterClassBtn: await measureBox(page, page.locator('[data-testid="calendar-action-enter-class-btn"]')),
        },
      };
      console.log('[Capture] Saved', file25b);

      if (!ONLY_SCHEDULE) {
      // 26. Teacher Class Sheet (/teacher)
      await page.goto(`${BASE_URL}/#/teacher`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="teacher-workspace"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(700);

      const file26 = '26_teacher_sheet.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file26) });
      manifest.screens.teacher_sheet = {
        file: `captures/${file26}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          classSidebar: await measureBox(page, page.locator('[data-testid="teacher-class-sidebar"]')),
          pendingPill: await measureBox(page, page.locator('[data-testid="global-pending-grading-pill"]')),
          createStudentBtn: await measureBox(page, page.locator('[data-testid="teacher-create-student-btn"]')),
          classSheet: await measureBox(page, page.locator('[data-testid="teacher-class-sheet"]')),
        },
      };
      console.log('[Capture] Saved', file26);

      // 27. Open Teacher Grading Popup directly on real homework cell
      const hwCell = page.locator('[data-testid^="sheet-hw-cell-"]').first();
      if (await hwCell.isVisible().catch(() => false)) {
        await hwCell.click();
        await page.waitForTimeout(900);
      } else {
        const pill = page.locator('[data-testid="global-pending-grading-pill"]');
        if (await pill.isVisible().catch(() => false)) {
          await pill.click();
          await page.waitForTimeout(500);
          const item = page.locator('[data-testid^="pending-drawer-item-"]').first();
          if (await item.isVisible().catch(() => false)) {
            await item.click();
            await page.waitForTimeout(700);
          }
        }
      }
      await page.waitForSelector('[data-testid="teacher-grading-popup"]', { timeout: 10000 });
      await dismissToasts(page);

      const file27 = '27_teacher_grading.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file27) });
      manifest.screens.teacher_grading = {
        file: `captures/${file27}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          gradingPopup: await measureBox(page, page.locator('[data-testid="teacher-grading-popup"]')),
          scoreInput: await measureBox(page, page.locator('[data-testid="teacher-score-input"], [data-testid="record-offline-hw-btn"]').first()),
          feedbackInput: await measureBox(page, page.locator('[data-testid="teacher-feedback-input"], [data-testid="remind-unsubmitted-hw-btn"]').first()),
          saveGradeBtn: await measureBox(page, page.locator('[data-testid="teacher-save-grade-btn"], [data-testid="close-grading-popup-btn"]').first()),
        },
      };
      console.log('[Capture] Saved', file27);

      // 28. Teacher Q&A Forum Inbox (/teacher?tab=forum)
      await page.goto(`${BASE_URL}/#/teacher?tab=forum`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="teacher-forum-inbox"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(700);

      const file28 = '28_teacher_forum.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file28) });
      manifest.screens.teacher_forum = {
        file: `captures/${file28}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          leaderboard: await measureBox(page, page.locator('[data-testid="teacher-forum-leaderboard"]')),
          forumInbox: await measureBox(page, page.locator('[data-testid="teacher-forum-inbox"]')),
        },
      };
      console.log('[Capture] Saved', file28);

      // 29. Teacher Class Chat (/chat)
      await page.goto(`${BASE_URL}/#/chat`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="chat-conversation-list"]', { timeout: 15000 });
      await waitForFonts(page);
      const tRoom = page.locator('[data-testid^="chat-room-item-"]').first();
      if (await tRoom.isVisible().catch(() => false)) {
        await tRoom.click();
        await page.waitForTimeout(700);
      }
      await dismissToasts(page);

      const file29 = '29_teacher_chat.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file29) });
      manifest.screens.teacher_chat = {
        file: `captures/${file29}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          newMessageBtn: await measureBox(page, page.locator('[data-testid="chat-new-message-btn"]')),
          roomList: await measureBox(page, page.locator('[data-testid="chat-conversation-list"]')),
          composerArea: await measureBox(page, page.locator('[data-testid="zalo-chat-workspace"] textarea, [data-testid="zalo-chat-workspace"] input[placeholder]').last()),
          fullComposer: await measureBox(page, page.locator('[data-testid="zalo-chat-workspace"] form').last()),
        },
      };
      console.log('[Capture] Saved', file29);
      } // end if (!ONLY_SCHEDULE) for teacher subpages 26-29
      await context.close();
    }

    if (!ONLY_SCHEDULE) {
    // =========================================================================
    // 30-34. ADMIN OPS PORTAL (quanly@khongtunhi.com)
    // =========================================================================
    {
      const context = await browser.newContext({ viewport: VIEWPORT_DESKTOP, deviceScaleFactor: 1.5 });
      const page = await context.newPage();
      await loginOnPage(page, 'quanly@khongtunhi.com', 'Ktn@2026!');
      await page.waitForSelector('[data-testid="admin-home-page"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(700);

      const file30 = '30_admin_overview.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file30) });
      manifest.screens.admin_overview = {
        file: `captures/${file30}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          summaryStrip: await measureBox(page, page.locator('[data-testid="admin-compact-summary"]')),
          kpiPendingOrders: await measureBox(page, page.locator('[data-testid="admin-kpi-pending-orders"]')),
          kpiUnassignedStudents: await measureBox(page, page.locator('[data-testid="admin-kpi-unassigned-students"]')),
          kpiActiveClasses: await measureBox(page, page.locator('[data-testid="admin-kpi-active-classes"]')),
          quickOrders: await measureBox(page, page.locator('[data-testid="admin-action-queue"], [data-testid="admin-quick-orders"]').first()),
        },
      };
      console.log('[Capture] Saved', file30);

      // 31. Admin Students (/admin/students)
      await page.goto(`${BASE_URL}/#/admin/students`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="admin-students-section"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(700);

      const file31 = '31_admin_students.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file31) });
      manifest.screens.admin_students = {
        file: `captures/${file31}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          bulkImportBtn: await measureBox(page, page.locator('[data-testid="admin-students-section"] [data-testid="open-bulk-import-modal-btn"]')),
          createStudentBtn: await measureBox(page, page.locator('[data-testid="admin-students-section"] [data-testid="admin-open-create-student-btn"]')),
          searchInput: await measureBox(page, page.locator('[data-testid="admin-search-input"]')),
        },
      };
      console.log('[Capture] Saved', file31);

      // 32. Admin Classes (/admin/classes)
      await page.goto(`${BASE_URL}/#/admin/classes`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="admin-classes-section"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(700);

      const file32 = '32_admin_classes.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file32) });
      manifest.screens.admin_classes = {
        file: `captures/${file32}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          createClassBtn: await measureBox(page, page.locator('[data-testid="admin-create-class-btn"]')),
          trackPills: await measureBox(page, page.locator('[data-testid="admin-class-track-pills"]')),
          firstClassRow: await measureBox(page, page.locator('[data-testid^="admin-class-row-"]').first()),
        },
      };
      console.log('[Capture] Saved', file32);

      // 33. Admin Teachers & Requests (/admin/teachers)
      await page.goto(`${BASE_URL}/#/admin/teachers`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="admin-teachers-section"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(700);

      const file33 = '33_admin_teachers.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file33) });
      manifest.screens.admin_teachers = {
        file: `captures/${file33}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          createTeacherBtn: await measureBox(page, page.locator('[data-testid="admin-teachers-section"] [data-testid="admin-open-create-teacher-btn"]')),
          firstTeacherRow: await measureBox(page, page.locator('[data-testid^="admin-teacher-row-"]').first()),
          courseRequestsInbox: await measureBox(page, page.locator('[data-testid="admin-course-requests-inbox"], [data-testid="admin-teachers-section"]').first()),
        },
      };
      console.log('[Capture] Saved', file33);

      // 34. Admin Orders & SePay Reconciliation (/admin/orders)
      await page.goto(`${BASE_URL}/#/admin/orders`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="admin-orders-section"]', { timeout: 15000 });
      await waitForFonts(page);
      await dismissToasts(page);
      await page.waitForTimeout(700);

      const file34 = '34_admin_orders.png';
      await page.screenshot({ path: path.join(CAPTURES_DIR, file34) });
      manifest.screens.admin_orders = {
        file: `captures/${file34}`,
        viewport: VIEWPORT_DESKTOP,
        targets: {
          sepayReconBtn: await measureBox(page, page.locator('[data-testid="admin-orders-toggle-recon-btn"]')),
          orderFilterBar: await measureBox(page, page.locator('[data-testid="admin-order-filter-bar"]')),
          firstOrderRow: await measureBox(page, page.locator('[data-testid^="admin-order-row-"]').first()),
        },
      };
      console.log('[Capture] Saved', file34);
      await context.close();
    }
    } // end if (!ONLY_SCHEDULE) for admin_ops

    // Strict check: ensure zero null targets slipped through
    const nullTargets = [];
    for (const [screenKey, screen] of Object.entries(manifest.screens)) {
      for (const [targetKey, box] of Object.entries(screen.targets || {})) {
        if (!box) nullTargets.push(`${screenKey}.${targetKey}`);
      }
    }
    if (nullTargets.length > 0) {
      throw new Error(`Measured null target boxes: ${nullTargets.join(', ')}`);
    }

    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');
    console.log(`[Capture] Hoàn tất ${Object.keys(manifest.screens).length} màn hình! Manifest lưu tại:`, MANIFEST_PATH);
  } finally {
    if (browser) await browser.close().catch(() => {});
    soflSrv?.server?.close?.();
    giasuSrv?.server?.close?.();
    viteProc.kill('SIGTERM');
    setTimeout(() => {
      try {
        viteProc.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, 1500);
  }
}

main().catch((err) => {
  console.error('[Capture] FAILED:', err);
  process.exit(1);
});
