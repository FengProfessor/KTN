import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(APP_ROOT, '../..');
const SCREENSHOT_DIR = path.join(REPO_ROOT, 'docs/ui-v2/screenshots');
const REPORT_PATH = path.join(REPO_ROOT, 'docs/ui-v2/student-intro-popup-e2e-report.json');

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
const require = createRequire(import.meta.url);

function resolveBrowserExecutable() {
  try {
    const puppeteer = require('puppeteer');
    const pPath = puppeteer.executablePath();
    if (pPath && fs.existsSync(pPath)) return pPath;
  } catch {
    // fallback
  }
  for (const c of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
  ]) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

const results = [];
function recordTest(id, title, passed, details = '') {
  results.push({ id, title, passed, details, timestamp: new Date().toISOString() });
  console.log(`[KTN-INTRO E2E] ${passed ? '✅ PASS' : '❌ FAIL'} [${id}] ${title}${details ? ` — ${details}` : ''}`);
  if (!passed) {
    throw new Error(`Test [${id}] failed: ${title} (${details})`);
  }
}

async function runSuite() {
  console.log('[KTN-INTRO E2E] Starting Vite server...');
  const viteServer = await createServer({
    root: APP_ROOT,
    configFile: path.join(APP_ROOT, 'vite.config.ts'),
    server: { port: 0, host: '127.0.0.1' },
    logLevel: 'error',
  });
  await viteServer.listen();
  const address = viteServer.httpServer.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`[KTN-INTRO E2E] Listening at ${baseUrl}`);

  const browser = await chromium.launch({
    headless: true,
    executablePath: resolveBrowserExecutable(),
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    // 1. Check both static MP4 assets are reachable over HTTP
    const deskHead = await fetch(`${baseUrl}/videos/student-intro-desktop.mp4`, { method: 'HEAD' });
    const mobHead = await fetch(`${baseUrl}/videos/student-intro-mobile.mp4`, { method: 'HEAD' });
    recordTest(
      'INTRO-01',
      'Static Desktop (16:9) & Mobile (9:16) MP4 assets serve HTTP 200 with non-zero bytes',
      deskHead.status === 200 &&
        mobHead.status === 200 &&
        Number(deskHead.headers.get('content-length') || 0) > 10_000_000 &&
        Number(mobHead.headers.get('content-length') || 0) > 10_000_000,
      `desk=${deskHead.status} (${deskHead.headers.get('content-length')}), mob=${mobHead.status} (${mobHead.headers.get('content-length')})`
    );

    // 2. Desktop (1440x900) mandatory first-login intro modal
    const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const deskPage = await deskCtx.newPage();
    await deskPage.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' });
    await deskPage.click('[data-testid="quick-login-hoangngan@khongtunhi.com"]');
    await deskPage.waitForSelector('[data-testid="student-intro-video-modal"]', { timeout: 10000 });

    const deskVideoMeta = await deskPage.evaluate(async () => {
      const video = document.querySelector('[data-testid="student-intro-video-element"]');
      if (!video) return null;
      if (video.readyState < 1) {
        await new Promise((resolve) => {
          video.addEventListener('loadedmetadata', () => resolve(), { once: true });
          setTimeout(() => resolve(), 6000);
        });
      }
      return {
        variant: video.getAttribute('data-variant'),
        src: video.getAttribute('src') || '',
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        duration: Number(video.duration || 0),
        overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      };
    });

    const closeCountMandatory = await deskPage.locator('[data-testid="student-intro-close-btn"]').count();
    const ackDisabledInitially = await deskPage.isDisabled('[data-testid="student-intro-ack-btn"]');

    // Escape & forward scrub cheat blocked
    await deskPage.keyboard.press('Escape');
    const stillVisibleAfterEsc = await deskPage.isVisible('[data-testid="student-intro-video-modal"]');
    const lockHintVisible = await deskPage.isVisible('[data-testid="student-intro-lock-hint"]');

    const seekSkipCheck = await deskPage.evaluate(async () => {
      const video = document.querySelector('[data-testid="student-intro-video-element"]');
      if (!video) return { clampedBack: false, ackDisabled: true };
      video.currentTime = Math.max(10, Number(video.duration || 78) - 2);
      video.dispatchEvent(new Event('seeking'));
      video.dispatchEvent(new Event('timeupdate'));
      await new Promise((r) => setTimeout(r, 120));
      const ackBtn = document.querySelector('[data-testid="student-intro-ack-btn"]');
      return {
        clampedBack: video.currentTime < 5,
        currentTime: video.currentTime,
        ackDisabled: Boolean(ackBtn && ackBtn.disabled),
      };
    });

    await deskPage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'student-intro-popup-desktop-locked.png'),
    });

    // Progressive watch ticks across >= 94% unlock button
    await deskPage.evaluate(async () => {
      const video = document.querySelector('[data-testid="student-intro-video-element"]');
      if (!video) return;
      const dur = Number(video.duration || 78);
      const stopAt = Math.ceil(dur * 0.94);
      for (let t = 2; t <= stopAt; t += 2) {
        video.currentTime = Math.min(dur, t);
        video.dispatchEvent(new Event('timeupdate'));
      }
      await new Promise((r) => setTimeout(r, 80));
    });
    const ackUnlockedAfterWatch = !(await deskPage.isDisabled('[data-testid="student-intro-ack-btn"]'));

    // Toggle to Mobile view & back to Desktop
    await deskPage.click('[data-testid="student-intro-variant-mobile"]');
    await deskPage.waitForTimeout(300);
    const mobileToggleCheck = await deskPage.evaluate(async () => {
      const video = document.querySelector('[data-testid="student-intro-video-element"]');
      if (!video) return null;
      if (video.readyState < 1) {
        await new Promise((resolve) => {
          video.addEventListener('loadedmetadata', () => resolve(), { once: true });
          setTimeout(() => resolve(), 5000);
        });
      }
      return {
        variant: video.getAttribute('data-variant'),
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
      };
    });
    await deskPage.click('[data-testid="student-intro-variant-desktop"]');
    await deskPage.waitForTimeout(250);

    await deskPage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'student-intro-popup-desktop-unlocked.png'),
    });

    // Confirm "Đã hiểu, không hiển thị lại nữa" & reload persistence
    await deskPage.click('[data-testid="student-intro-ack-btn"]');
    await deskPage.waitForFunction(
      () => !document.querySelector('[data-testid="student-intro-video-modal"]'),
      null,
      { timeout: 4000 }
    );
    const ackStorageValue = await deskPage.evaluate(() =>
      window.localStorage.getItem('ktn_student_intro_v1:hoangngan@khongtunhi.com')
    );

    await deskPage.reload({ waitUntil: 'domcontentloaded' });
    await deskPage.waitForSelector('[data-testid="student-dashboard-page"]', { timeout: 10000 });
    await deskPage.waitForTimeout(400);
    const reopenedOnReload =
      (await deskPage.locator('[data-testid="student-intro-video-modal"]').count()) > 0;

    // Reopen from ProfilePage in Rewatch mode (X close + Escape enabled)
    await deskPage.click('[data-testid="header-profile-btn"]');
    await deskPage.waitForSelector('[data-testid="profile-rewatch-intro-btn"]', { timeout: 8000 });
    await deskPage.click('[data-testid="profile-rewatch-intro-btn"]');
    await deskPage.waitForSelector('[data-testid="student-intro-video-modal"]', { timeout: 5000 });
    const hasCloseInRewatch =
      (await deskPage.locator('[data-testid="student-intro-close-btn"]').count()) > 0;
    await deskPage.keyboard.press('Escape');
    await deskPage.waitForFunction(
      () => !document.querySelector('[data-testid="student-intro-video-modal"]'),
      null,
      { timeout: 3000 }
    );
    await deskCtx.close();

    recordTest(
      'INTRO-02',
      'Desktop (1440x900) mandatory watch-once locks X/Escape/skip, decodes 1920x1080 MP4, persists across reload, and reopens via Profile',
      Boolean(
        deskVideoMeta?.variant === 'desktop' &&
          deskVideoMeta?.videoWidth === 1920 &&
          deskVideoMeta?.videoHeight === 1080 &&
          deskVideoMeta?.duration > 60 &&
          deskVideoMeta?.overflow <= 2 &&
          closeCountMandatory === 0 &&
          ackDisabledInitially &&
          stillVisibleAfterEsc &&
          lockHintVisible &&
          seekSkipCheck.clampedBack &&
          seekSkipCheck.ackDisabled &&
          ackUnlockedAfterWatch &&
          mobileToggleCheck?.variant === 'mobile' &&
          mobileToggleCheck?.videoWidth === 1080 &&
          mobileToggleCheck?.videoHeight === 1920 &&
          ackStorageValue?.includes('"acknowledged":true') &&
          !reopenedOnReload &&
          hasCloseInRewatch
      ),
      JSON.stringify({ deskVideoMeta, seekSkipCheck, mobileToggleCheck, reopenedOnReload })
    );

    // 3. Mobile (390x844 & 320x568) mandatory first-login intro modal
    const mobCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const mobPage = await mobCtx.newPage();
    await mobPage.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' });
    await mobPage.click('[data-testid="quick-login-hoangngan@khongtunhi.com"]');
    await mobPage.waitForSelector('[data-testid="student-intro-video-modal"]', { timeout: 10000 });

    const mobMeta390 = await mobPage.evaluate(async () => {
      const video = document.querySelector('[data-testid="student-intro-video-element"]');
      if (!video) return null;
      if (video.readyState < 1) {
        await new Promise((resolve) => {
          video.addEventListener('loadedmetadata', () => resolve(), { once: true });
          setTimeout(() => resolve(), 6000);
        });
      }
      const ackBtn = document.querySelector('[data-testid="student-intro-ack-btn"]');
      const ackRect = ackBtn ? ackBtn.getBoundingClientRect() : null;
      return {
        variant: video.getAttribute('data-variant'),
        src: video.getAttribute('src') || '',
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        duration: Number(video.duration || 0),
        overflow390: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        ackVisibleInside390: Boolean(ackRect && ackRect.bottom <= window.innerHeight && ackRect.height >= 40),
      };
    });

    await mobPage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'student-intro-popup-mobile-390.png'),
    });

    await mobPage.setViewportSize({ width: 320, height: 568 });
    await mobPage.waitForTimeout(200);
    const mobMeta320 = await mobPage.evaluate(() => {
      const ackBtn = document.querySelector('[data-testid="student-intro-ack-btn"]');
      const ackRect = ackBtn ? ackBtn.getBoundingClientRect() : null;
      return {
        overflow320: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        ackVisibleInside320: Boolean(ackRect && ackRect.bottom <= window.innerHeight + 2),
      };
    });

    await mobPage.screenshot({
      path: path.join(SCREENSHOT_DIR, 'student-intro-popup-mobile-320.png'),
    });

    await mobPage.setViewportSize({ width: 390, height: 844 });
    await mobPage.evaluate(async () => {
      const video = document.querySelector('[data-testid="student-intro-video-element"]');
      if (!video) return;
      const dur = Number(video.duration || 84);
      const stopAt = Math.ceil(dur * 0.94);
      for (let t = 2; t <= stopAt; t += 2) {
        video.currentTime = Math.min(dur, t);
        video.dispatchEvent(new Event('timeupdate'));
      }
      await new Promise((r) => setTimeout(r, 80));
    });
    await mobPage.click('[data-testid="student-intro-enable-notif-btn"]');
    await mobPage.waitForURL('**/notifications', { timeout: 6000 });
    await mobCtx.close();

    recordTest(
      'INTRO-03',
      'Mobile (390x844 & 320x568) decodes 1080x1920 9:16 video, keeps CTA above the fold with zero horizontal overflow, and routes "Bật thông báo ngay" to /notifications',
      Boolean(
        mobMeta390?.variant === 'mobile' &&
          mobMeta390?.videoWidth === 1080 &&
          mobMeta390?.videoHeight === 1920 &&
          mobMeta390?.duration > 60 &&
          mobMeta390?.overflow390 <= 2 &&
          mobMeta390?.ackVisibleInside390 &&
          mobMeta320.overflow320 <= 2 &&
          mobMeta320.ackVisibleInside320
      ),
      JSON.stringify({ mobMeta390, mobMeta320 })
    );

    // 4. Non-student roles (Admin & Teacher) must NEVER see the student intro pop-up
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    await adminPage.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' });
    await adminPage.click('[data-testid="quick-login-quanly@khongtunhi.com"]');
    await adminPage.waitForSelector('[data-testid="admin-home-page"]', { timeout: 10000 });
    await adminPage.waitForTimeout(300);
    const adminSawIntro =
      (await adminPage.locator('[data-testid="student-intro-video-modal"]').count()) > 0;
    await adminPage.goto(`${baseUrl}/profile`, { waitUntil: 'domcontentloaded' });
    await adminPage.waitForSelector('[data-testid="profile-page"]', { timeout: 8000 });
    const adminHasStudentRewatch =
      (await adminPage.locator('[data-testid="profile-rewatch-intro-btn"]').count()) > 0;
    await adminCtx.close();

    recordTest(
      'INTRO-04',
      'Admin role never sees student intro pop-up or student rewatch button on Profile',
      !adminSawIntro && !adminHasStudentRewatch,
      `adminSawIntro=${adminSawIntro}, adminHasStudentRewatch=${adminHasStudentRewatch}`
    );
  } finally {
    await browser.close();
    await viteServer.close();
  }

  fs.writeFileSync(
    REPORT_PATH,
    JSON.stringify(
      {
        suite: 'KTN Student Intro Video Pop-up E2E Verification',
        total: results.length,
        passed: results.filter((r) => r.passed).length,
        failed: results.filter((r) => !r.passed).length,
        results,
      },
      null,
      2
    )
  );
  console.log(`\n[KTN-INTRO E2E] ALL ${results.length}/${results.length} TESTS PASSED!`);
}

runSuite().catch((err) => {
  console.error('[KTN-INTRO E2E] Fatal failure:', err);
  process.exit(1);
});
