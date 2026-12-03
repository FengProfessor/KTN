import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STUDIO_ROOT = path.resolve(__dirname, '..');
const KTN_WEB_ROOT = path.resolve(STUDIO_ROOT, '../ktn-web-v2');
const OUT_DESKTOP_DIR = path.join(STUDIO_ROOT, 'public/promo-clips/desktop');
const OUT_MOBILE_DIR = path.join(STUDIO_ROOT, 'public/promo-clips/mobile');
const MANIFEST_PATH = path.join(STUDIO_ROOT, 'src/data/promo-clips-manifest.json');

const ONLY_MOBILE = process.argv.includes('--only-mobile');
const ONLY_DESKTOP = process.argv.includes('--only-desktop');
const ONLY_CLIP_RAW = (process.argv.find((a) => a.startsWith('--clip=')) || '').split('=')[1] || '';
const ONLY_CLIPS = new Set(ONLY_CLIP_RAW.split(',').map((s) => s.trim()).filter(Boolean));
const shouldRecKey = (k) => ONLY_CLIPS.size === 0 || ONLY_CLIPS.has(k);
const requireFromWeb = createRequire(path.join(KTN_WEB_ROOT, 'package.json'));
const { chromium } = requireFromWeb('playwright');

const PORT = 5181;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const VIEWPORT_DESKTOP = { width: 1440, height: 900 };
const VIEWPORT_MOBILE = { width: 390, height: 844 };

fs.mkdirSync(OUT_DESKTOP_DIR, { recursive: true });
fs.mkdirSync(OUT_MOBILE_DIR, { recursive: true });

function loadHsk1MeaningMap() {
  const raw = fs.readFileSync(
    path.join(KTN_WEB_ROOT, 'src/features/games/data/staticVocabulary.ts'),
    'utf8'
  );
  const m = raw.match(/const HSK1_WORDS:\s*GameWord\[\]\s*=\s*(\[[\s\S]*?\]);/);
  if (!m) return {};
  const arr = JSON.parse(m[1]);
  const map = {};
  for (const w of arr) {
    if (w.hanzi && w.meaning) map[w.hanzi] = w.meaning;
  }
  return map;
}

const HSK1_MAP = loadHsk1MeaningMap();

function startViteServer() {
  const viteBin = path.join(KTN_WEB_ROOT, 'node_modules/vite/bin/vite.js');
  const child = spawn(
    process.execPath,
    [viteBin, '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'],
    {
      cwd: KTN_WEB_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, BROWSER: 'none' },
    }
  );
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
  throw new Error(`Vite server did not start within ${timeoutMs}ms`);
}

async function loginOnPage(page, email, password) {
  await page.goto(`${BASE_URL}/#/login`, { waitUntil: 'networkidle' });
  await page.waitForSelector('input[type="email"], input[name="email"]', { timeout: 15000 });
  await page.locator('input[type="email"], input[name="email"]').first().fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForSelector('[data-testid="compact-top-header"], [data-testid="admin-classes-section"]', { timeout: 15000 });
  await page.waitForTimeout(450);
}

async function waitForFonts(page) {
  await page.evaluate(async () => {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
  });
  await page.waitForTimeout(300);
}

async function suppressDistractions(page) {
  await page.evaluate(() => {
    document
      .querySelectorAll('[role="status"], [data-testid*="toast"], [data-testid="mobile-pwa-install-banner"]')
      .forEach((el) => {
        el.style.display = 'none';
      });
  });
}

async function injectVisibleCursorScript(page, isMobile) {
  await page.addInitScript((mob) => {
    try {
      if ('Notification' in window) {
        let permState = 'default';
        Object.defineProperty(Notification, 'permission', {
          configurable: true,
          get: () => permState,
        });
        Notification.requestPermission = () =>
          new Promise((resolve) => {
            setTimeout(() => {
              permState = 'default';
              resolve('default');
            }, 3000);
          });
      }
      localStorage.setItem(
        'ktn_games_high_scores',
        JSON.stringify({
          'zombie-defender_hsk1': 1850,
          'memory-flip_hsk1': 1420,
          'speed-blitz_hsk1': 1680,
          'balloon-pop_hsk1': 1340,
          'wordcrush-solo_hsk1': 1920,
        })
      );
      localStorage.setItem('ktn_install_banner_dismissed_until', String(Date.now() + 86400000));
      localStorage.setItem(
        'ktn_student_intro_v1:hoangngan@khongtunhi.com',
        JSON.stringify({ version: 1, acknowledged: true, acknowledgedAt: '2026-12-01T00:00:00.000Z' })
      );
      sessionStorage.setItem('ktn_tuition_overlay_snoozed_v1', '1');
    } catch {}

    window.__ktnCursor = {
      el: null,
      halo: null,
      visible: false,
      x: mob ? 195 : 720,
      y: mob ? 420 : 450,
    };

    const ensureDom = () => {
      if (!document.head || !document.body) return;
      if (!document.getElementById('ktn-promo-cursor-style')) {
        const style = document.createElement('style');
        style.id = 'ktn-promo-cursor-style';
        style.textContent = `
          @keyframes ktn-promo-ripple {
            0% { transform: translate(-50%, -50%) scale(0.35); opacity: 0.95; }
            100% { transform: translate(-50%, -50%) scale(2.6); opacity: 0; }
          }
          @keyframes ktn-halo-pulse {
            0%, 100% { box-shadow: 0 0 0 3px rgba(153, 27, 27, 0.85), 0 0 0 8px rgba(251, 191, 36, 0.45); }
            50% { box-shadow: 0 0 0 4px rgba(153, 27, 27, 0.95), 0 0 0 12px rgba(251, 191, 36, 0.65); }
          }
          .ktn-promo-tap {
            position: fixed;
            width: 38px;
            height: 38px;
            border-radius: 999px;
            border: 3.5px solid #991B1B;
            background: rgba(251, 191, 36, 0.42);
            pointer-events: none;
            z-index: 9999998;
            animation: ktn-promo-ripple 0.72s cubic-bezier(0.22, 1, 0.36, 1) forwards;
          }
          #ktn-promo-target-halo {
            position: fixed;
            border-radius: 14px;
            pointer-events: none;
            z-index: 9999997;
            transition: opacity 0.16s ease, left 0.14s ease, top 0.14s ease, width 0.14s ease, height 0.14s ease;
            animation: ktn-halo-pulse 1s ease-in-out infinite;
            opacity: 0;
          }
          #ktn-promo-cursor {
            position: fixed;
            left: 0;
            top: 0;
            pointer-events: none;
            z-index: 9999999;
            opacity: 0;
            transition: opacity 0.18s ease, transform 0.09s ease-out;
            filter: drop-shadow(0 5px 10px rgba(0, 0, 0, 0.34));
          }
        `;
        document.head.appendChild(style);
      }

      if (!document.getElementById('ktn-promo-target-halo')) {
        const halo = document.createElement('div');
        halo.id = 'ktn-promo-target-halo';
        document.body.appendChild(halo);
        window.__ktnCursor.halo = halo;
      }

      if (!document.getElementById('ktn-promo-cursor')) {
        const wrap = document.createElement('div');
        wrap.id = 'ktn-promo-cursor';
        wrap.innerHTML = mob
          ? `<div style="position:relative;width:44px;height:44px;transform:translate(-14px,-8px);">
               <span style="position:absolute;left:5px;top:-1px;width:18px;height:18px;border-radius:999px;background:rgba(251,191,36,0.48);border:2px solid #991B1B;"></span>
               <svg width="36" height="36" viewBox="0 0 36 36" style="position:relative;z-index:2;">
                 <path d="M13 6 C13 4.2 15.8 4.2 15.8 6 L15.8 14.5 C16.6 13.7 18.6 13.9 19 15.2 C20 14.5 22 14.8 22.3 16.2 C23.3 15.8 25 16.4 25 18 L25 24.5 C25 28.8 21.8 32 17.5 32 L15.2 32 C12.4 32 10.6 30.2 9.4 27.6 L6.8 21.8 C6 20.1 7.6 18.6 9.3 19.4 L13 21.2 Z" fill="#FFFFFF" stroke="#991B1B" stroke-width="2.4" stroke-linejoin="round"/>
               </svg>
             </div>`
          : `<div style="position:relative;width:42px;height:42px;transform:translate(-3px,-3px);">
               <span style="position:absolute;left:-7px;top:-7px;width:22px;height:22px;border-radius:999px;background:rgba(251,191,36,0.46);"></span>
               <svg width="36" height="40" viewBox="0 0 32 36" style="position:relative;z-index:2;">
                 <path d="M4 3 L26 16 L15.5 18.5 L20.5 29 L16.2 31 L11.2 20.5 L4 27 Z" fill="#FFFFFF" stroke="#991B1B" stroke-width="2.6" stroke-linejoin="round"/>
               </svg>
             </div>`;
        document.body.appendChild(wrap);
        window.__ktnCursor.el = wrap;
      }
    };

    window.__ktnSetCursorVisible = (vis) => {
      ensureDom();
      window.__ktnCursor.visible = vis;
      if (window.__ktnCursor.el) {
        window.__ktnCursor.el.style.opacity = vis ? '1' : '0';
      }
      if (!vis && window.__ktnCursor.halo) {
        window.__ktnCursor.halo.style.opacity = '0';
      }
    };

    window.__ktnMoveCursor = (x, y, pressed = false) => {
      ensureDom();
      window.__ktnCursor.x = x;
      window.__ktnCursor.y = y;
      const el = window.__ktnCursor.el;
      if (el) {
        el.style.opacity = '1';
        el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${pressed ? 0.8 : 1})`;
      }
    };

    window.__ktnShowHalo = (rect) => {
      ensureDom();
      const h = window.__ktnCursor.halo;
      if (!h) return;
      if (!rect) {
        h.style.opacity = '0';
        return;
      }
      h.style.left = `${Math.max(2, rect.x - 4)}px`;
      h.style.top = `${Math.max(2, rect.y - 4)}px`;
      h.style.width = `${rect.w + 8}px`;
      h.style.height = `${rect.h + 8}px`;
      h.style.opacity = '1';
    };

    window.__ktnSpawnRipple = (x, y) => {
      ensureDom();
      const ring = document.createElement('div');
      ring.className = 'ktn-promo-tap';
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      document.body.appendChild(ring);
      setTimeout(() => ring.remove(), 750);
    };

    window.addEventListener('DOMContentLoaded', ensureDom, { once: true });
    document.addEventListener(
      'pointermove',
      (ev) => {
        if (!window.__ktnCursor.visible) return;
        window.__ktnMoveCursor(ev.clientX, ev.clientY, false);
      },
      true
    );
    document.addEventListener(
      'pointerdown',
      (ev) => {
        if (!window.__ktnCursor.visible) return;
        window.__ktnMoveCursor(ev.clientX, ev.clientY, true);
        window.__ktnSpawnRipple(ev.clientX, ev.clientY);
        setTimeout(() => window.__ktnMoveCursor(ev.clientX, ev.clientY, false), 140);
      },
      true
    );
  }, isMobile);
}

async function moveCursorToPoint(page, tx, ty, steps = 16) {
  const cur = await page.evaluate(() => ({
    x: window.__ktnCursor?.x ?? 300,
    y: window.__ktnCursor?.y ?? 300,
  }));
  await page.evaluate(() => window.__ktnSetCursorVisible?.(true));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const x = cur.x + (tx - cur.x) * ease;
    const y = cur.y + (ty - cur.y) * ease;
    await page.mouse.move(x, y);
    await page.evaluate(([cx, cy]) => window.__ktnMoveCursor?.(cx, cy, false), [x, y]);
    await page.waitForTimeout(22);
  }
}

async function smoothClick(page, locator, pauseAfterMs = 700, { skipScroll = false } = {}) {
  if (!skipScroll) {
    await locator.scrollIntoViewIfNeeded({ timeout: 2500 }).catch(() => {});
    await page.waitForTimeout(160);
  }
  const box = await locator.boundingBox({ timeout: 2500 }).catch(() => null);
  if (box) {
    const vp = page.viewportSize();
    const tx = Math.max(8, Math.min(vp.width - 8, box.x + box.width / 2));
    const ty = Math.max(8, Math.min(vp.height - 8, box.y + box.height / 2));
    await moveCursorToPoint(page, tx, ty, 15);
    await page.evaluate(
      (r) => window.__ktnShowHalo?.(r),
      { x: box.x, y: box.y, w: box.width, h: box.height }
    );
    await page.waitForTimeout(260);
    await page.evaluate(([cx, cy]) => {
      window.__ktnMoveCursor?.(cx, cy, true);
      window.__ktnSpawnRipple?.(cx, cy);
    }, [tx, ty]);
    await page.mouse.click(tx, ty);
    await page.waitForTimeout(150);
    await page.evaluate(([cx, cy]) => {
      window.__ktnMoveCursor?.(cx, cy, false);
      window.__ktnShowHalo?.(null);
    }, [tx, ty]);
  } else {
    await locator.click({ force: true, timeout: 2500 });
  }
  if (pauseAfterMs > 0) await page.waitForTimeout(pauseAfterMs);
}

async function smoothHover(page, locator, dwellMs = 1000) {
  await locator.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const box = await locator.boundingBox({ timeout: 2000 }).catch(() => null);
  if (box) {
    const vp = page.viewportSize();
    const tx = Math.max(8, Math.min(vp.width - 8, box.x + box.width / 2));
    const ty = Math.max(8, Math.min(vp.height - 8, box.y + box.height / 2));
    await moveCursorToPoint(page, tx, ty, 14);
    await page.evaluate(
      (r) => window.__ktnShowHalo?.(r),
      { x: box.x, y: box.y, w: box.width, h: box.height }
    );
    await page.waitForTimeout(dwellMs);
    await page.evaluate(() => window.__ktnShowHalo?.(null));
  }
}

async function configureOfficialClassSchedules(browser) {
  console.log('[PromoClips] Cài lịch học chính thức YCT2-04 & YCT3-02...');
  const context = await browser.newContext({ viewport: VIEWPORT_DESKTOP });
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
      if (active !== cfg.days.includes(d)) await dayBtn.click();
    }
    await page.locator('[data-testid="schedule-start-time-input"]').fill(cfg.startTime);
    await page.locator('[data-testid="schedule-end-time-input"]').fill(cfg.endTime);
    await page.locator('[data-testid="schedule-effective-from-input"]').fill('2026-11-01');
    await page.locator('[data-testid="schedule-meeting-url-input"]').fill(cfg.meetingUrl);
    await page.locator('[data-testid="save-class-schedule-btn"]').click();
    await page.waitForSelector('[data-testid="class-schedule-modal"]', { state: 'detached', timeout: 10000 });
    await page.waitForTimeout(350);
  }
  await context.close();
}

function probeClipSec(mp4Path) {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', mp4Path],
    { encoding: 'utf8' }
  ).trim();
  return Number(parseFloat(out).toFixed(2));
}

async function recordClip({ browser, mode, clipId, prepareFn, actionFn }) {
  const isMobile = mode === 'mobile';
  const viewport = isMobile ? VIEWPORT_MOBILE : VIEWPORT_DESKTOP;
  const outDir = isMobile ? OUT_MOBILE_DIR : OUT_DESKTOP_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `ktn-rec-${mode}-${clipId}-`));

  const context = await browser.newContext({
    viewport,
    isMobile,
    hasTouch: isMobile,
    recordVideo: { dir: tmpDir, size: viewport },
  });
  const recStartMs = Date.now();
  const page = await context.newPage();
  await injectVisibleCursorScript(page, isMobile);
  await loginOnPage(page, 'hoangngan@khongtunhi.com', 'Ktn@2026!');

  await prepareFn(page, isMobile);
  await waitForFonts(page);
  await suppressDistractions(page);
  await page.evaluate(() => window.__ktnSetCursorVisible?.(true));
  await page.waitForTimeout(300);

  const actionStartSec = Math.max(0.15, (Date.now() - recStartMs) / 1000);
  await actionFn(page, isMobile);
  await suppressDistractions(page);
  await page.waitForTimeout(350);

  const videoObj = page.video();
  await context.close();
  const webmPath = await videoObj.path();
  const outMp4 = path.join(outDir, `${clipId}.mp4`);

  const vf = isMobile
    ? 'fps=30,scale=780:1688:flags=lanczos,format=yuv420p'
    : 'fps=30,format=yuv420p';

  execFileSync('ffmpeg', [
    '-y',
    '-v', 'error',
    '-ss', actionStartSec.toFixed(2),
    '-i', webmPath,
    '-an',
    '-vf', vf,
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '15',
    '-g', '10',
    '-keyint_min', '10',
    '-movflags', '+faststart',
    outMp4,
  ]);

  fs.rmSync(tmpDir, { recursive: true, force: true });
  const durationSec = probeClipSec(outMp4);
  console.log(`  [${mode.toUpperCase()}] ${clipId}.mp4 -> ${durationSec}s (trimmed ${actionStartSec.toFixed(1)}s setup)`);
  return { file: `promo-clips/${mode}/${clipId}.mp4`, durationSec };
}

async function runForMode(browser, mode) {
  const modeDir = mode === 'mobile' ? OUT_MOBILE_DIR : OUT_DESKTOP_DIR;
  const clips = ONLY_CLIPS.size > 0 ? readExistingModeClips(modeDir, mode) : {};
  const shouldRec = shouldRecKey;

  // 1. StudentHome + New Practice Dock + Click Schedule YCT2-04 -> Popover "Vào phòng học"
  if (shouldRec('schedule_zoom')) clips.schedule_zoom = await recordClip({
    browser,
    mode,
    clipId: '01_schedule_zoom',
    prepareFn: async (page) => {
      await page.goto(`${BASE_URL}/#/`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="student-schedule-calendar"]', { timeout: 15000 });
      await page.evaluate(([x, y]) => window.__ktnMoveCursor?.(x, y, false), mode === 'mobile' ? [190, 620] : [920, 720]);
    },
    actionFn: async (page, isMobile) => {
      // Hover 4-tile practice dock first to highlight new StudentHome layout (Flashcard / Bộ thủ / Trò chơi / BXH)
      const dock = page.locator('[data-testid="chinese-discovery-section"]').first();
      if (await dock.isVisible().catch(() => false)) {
        await smoothHover(page, page.locator('[data-testid="student-card-leaderboard-btn"]').first(), 650);
      }
      await page.locator('[data-testid="student-schedule-calendar"]').first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(350);

      if (isMobile) {
        const jumpBtn = page.locator('[data-testid="student-calendar-mobile-jump-btn"]');
        if (await jumpBtn.isVisible().catch(() => false)) {
          await smoothClick(page, jumpBtn, 450);
        } else {
          const activeDotDay = page.locator('[data-testid^="student-calendar-mobile-day-"]:has(span.bg-red-700)').first();
          if (await activeDotDay.isVisible().catch(() => false)) {
            await smoothClick(page, activeDotDay, 450);
          }
        }
        const mobBlock = page.locator('[data-testid^="student-calendar-mobile-block-YCT2-04-"]').first();
        await mobBlock.waitFor({ state: 'visible', timeout: 8000 });
        await smoothClick(page, mobBlock, 650);
      } else {
        const deskBlock = page.locator('[data-testid^="student-calendar-block-YCT2-04-"]').first();
        await deskBlock.waitFor({ state: 'visible', timeout: 8000 });
        await smoothClick(page, deskBlock, 650);
      }

      await page.waitForSelector('[data-testid="student-calendar-popover"]', { timeout: 8000 });
      const joinBtn = page.locator('[data-testid="student-calendar-join-meeting-btn"]');
      if (await joinBtn.isVisible().catch(() => false)) {
        await smoothHover(page, joinBtn, 1800);
      } else {
        await page.waitForTimeout(1600);
      }
    },
  });

  // 2. Pre-recorded Course Lessons + Materials + Graded Homework
  if (shouldRec('learning_homework')) clips.learning_homework = await recordClip({
    browser,
    mode,
    clipId: '02_learning_homework',
    prepareFn: async (page) => {
      await page.goto(`${BASE_URL}/#/learning?courseId=6adadba969897b0002482ca5&lesson=1`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="tab-lesson-homework"]', { timeout: 15000 });
      await page.evaluate(() => {
        const tabsEl = document.querySelector('[data-testid="tab-lesson-overview"]');
        if (tabsEl) {
          const top = tabsEl.getBoundingClientRect().top + window.scrollY - 64;
          window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
        }
      });
      await page.waitForTimeout(250);
    },
    actionFn: async (page) => {
      const matTab = page.locator('[data-testid="tab-lesson-materials"]').first();
      await smoothClick(page, matTab, 1100, { skipScroll: true });
      const hwTab = page.locator('[data-testid="tab-lesson-homework"]').first();
      await smoothClick(page, hwTab, 650, { skipScroll: true });
      const graded = page.locator('[data-testid="homework-status-graded"], [data-testid="homework-submission-panel"]').first();
      await smoothHover(page, graded, 2000);
    },
  });

  // 3. Radicals Morph -> Multi-color X-ray peek -> Ghép chữ ("cùng tạo tiếng Trung nào")
  if (shouldRec('radicals_combine')) clips.radicals_combine = await recordClip({
    browser,
    mode,
    clipId: '03_radicals_combine',
    prepareFn: async (page) => {
      await page.goto(`${BASE_URL}/#/radicals`, { waitUntil: 'networkidle' });
      const guideConfirm = page.locator('[data-testid="radicals-guide-confirm-btn"]');
      if (await guideConfirm.isVisible({ timeout: 2500 }).catch(() => false)) {
        await guideConfirm.click();
        await page.waitForTimeout(350);
      }
      await page.waitForSelector('[data-testid="radical-morph-stage"]', { timeout: 15000 });
    },
    actionFn: async (page) => {
      const morphBtn = page.locator('[data-testid="radical-morph-animate-btn"]');
      await smoothClick(page, morphBtn, 1500);
      const tabAlchemy = page.locator('[data-testid="radicals-tab-alchemy"]');
      await smoothClick(page, tabAlchemy, 650);
      const ingNv = page.locator('[data-testid="alchemy-ing-nv"]');
      const ingZi = page.locator('[data-testid="alchemy-ing-zi"]');
      await ingNv.waitFor({ state: 'visible', timeout: 8000 });
      await smoothClick(page, ingNv, 450);
      await smoothClick(page, ingZi, 850);
      const resultCard = page.locator('[data-testid="alchemy-result-card"]');
      await smoothHover(page, resultCard, 1800);
    },
  });

  // 4. Flashcards flip + Mễ Tự Cách practice write
  if (shouldRec('flashcards_write')) clips.flashcards_write = await recordClip({
    browser,
    mode,
    clipId: '04_flashcards_write',
    prepareFn: async (page) => {
      await page.goto(`${BASE_URL}/#/flashcards`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="flashcards-reveal-btn"]', { timeout: 15000 });
    },
    actionFn: async (page) => {
      const revealBtn = page.locator('[data-testid="flashcards-reveal-btn"]');
      await smoothClick(page, revealBtn, 1200);
      await page.waitForSelector('[data-testid="flashcard-back-write-btn"]', { timeout: 8000 });
      const backWriteBtn = page.locator('[data-testid="flashcard-back-write-btn"]').first();
      await smoothClick(page, backWriteBtn, 700);
      await page.waitForSelector('[data-testid="flashcard-write-modal"]', { timeout: 10000 });
      const sampleBtn = page.locator('[data-testid="flashcard-write-modal"] button', { hasText: /Xem mẫu|Animate/i }).first();
      if (await sampleBtn.isVisible().catch(() => false)) {
        await smoothClick(page, sampleBtn, 2000);
      } else {
        await page.waitForTimeout(1800);
      }
    },
  });

  // 5. New Games Hub (Mascots + Zombie Defender + WordCrush 1v1 PvP Live Match)
  if (shouldRec('games_pvp')) clips.games_pvp = await recordClip({
    browser,
    mode,
    clipId: '05_games_pvp',
    prepareFn: async (page) => {
      await page.goto(`${BASE_URL}/#/games`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="game-hub-view"]', { timeout: 15000 });
    },
    actionFn: async (page) => {
      // Quick Zombie burst showing 2.5D Courtyard + Scholar Defender, then straight to WordCrush 1v1 Board!
      const zombiePlayBtn = page.locator('[data-testid="play-btn-zombie-defender"]');
      await smoothClick(page, zombiePlayBtn, 300);
      await page.waitForSelector('[data-testid="zombie-target-hanzi"]', { timeout: 10000 });
      await page.waitForTimeout(250);

      await page.locator('[data-testid="zombie-courtyard-battlefield"]').scrollIntoViewIfNeeded().catch(() => {});
      const targetHanzi = ((await page.locator('[data-testid="zombie-target-hanzi"]').textContent()) || '').trim();
      const expectedMeaning = HSK1_MAP[targetHanzi] || '';
      const clickInfo = await page.evaluate((exp) => {
        const cards = Array.from(document.querySelectorAll('[data-testid^="zombie-bubble-"]'));
        for (const el of cards) {
          const txt = (el.textContent || '').trim();
          const r = el.getBoundingClientRect();
          if (exp && txt && (txt === exp || exp.includes(txt) || txt.includes(exp.split(',')[0]))) {
            return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
          }
        }
        const first = cards[0]?.getBoundingClientRect();
        return first ? { x: first.left + first.width / 2, y: first.top + first.height / 2, w: first.width, h: first.height } : null;
      }, expectedMeaning);
      if (clickInfo) {
        const vp = page.viewportSize();
        const vx = Math.max(10, Math.min(vp.width - 10, clickInfo.x));
        const vy = Math.max(10, Math.min(vp.height - 10, clickInfo.y));
        await moveCursorToPoint(page, vx, vy, 8);
        await page.evaluate(
          (r) => window.__ktnShowHalo?.(r),
          { x: clickInfo.x - clickInfo.w / 2, y: clickInfo.y - clickInfo.h / 2, w: clickInfo.w, h: clickInfo.h }
        );
        await page.waitForTimeout(100);
        await page.evaluate(([cx, cy]) => {
          window.__ktnMoveCursor?.(cx, cy, true);
          window.__ktnSpawnRipple?.(cx, cy);
        }, [vx, vy]);
        await page.mouse.click(vx, vy);
        await page.waitForTimeout(550);
        await page.evaluate(() => window.__ktnShowHalo?.(null));
      }

      // Return -> Switch to WordCrush Pinyin 1v1 PvP -> Launch instant bot match!
      const backBtn = page.locator('[data-testid="game-hud-back-btn"]');
      if (await backBtn.isVisible().catch(() => false)) {
        await smoothClick(page, backBtn, 220);
        const pvpTab = page.locator('[data-testid="hub-tab-pvp"]');
        if (await pvpTab.isVisible().catch(() => false)) {
          await smoothClick(page, pvpTab, 250);
          const quickBotBtn = page.locator('[data-testid="pvp-quick-bot-btn"]').first();
          await quickBotBtn.waitFor({ state: 'visible', timeout: 8000 });
          await smoothClick(page, quickBotBtn, 250);
          await page.waitForSelector('[data-testid="pvp-live-arena"]', { timeout: 10000 });
          const hintBtn = page.locator('[data-testid="wordcrush-hint-btn"]').first();
          if (await hintBtn.isVisible().catch(() => false)) {
            await smoothClick(page, hintBtn, 220);
          }
          const targetGridAnchor = page.locator('[data-testid="wordcrush-formed-hanzi"]').first();
          if (await targetGridAnchor.isVisible().catch(() => false)) {
            await targetGridAnchor.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' })).catch(() => {});
          } else {
            await page.locator('[data-testid="pvp-live-arena"]').scrollIntoViewIfNeeded().catch(() => {});
          }
          await page.waitForTimeout(200);
          const sampleCell = page.locator('[data-wc-cell="1"][data-solved="0"]').nth(2);
          if (await sampleCell.isVisible().catch(() => false)) {
            await smoothHover(page, sampleCell, 1200);
          } else {
            await page.waitForTimeout(1200);
          }
        }
      }
    },
  });

  // 6. Real Online Leaderboard (/leaderboard) with Top 3 Podium & Class Filter & Class Cup
  if (shouldRec('leaderboard')) clips.leaderboard = await recordClip({
    browser,
    mode,
    clipId: '06_leaderboard',
    prepareFn: async (page) => {
      await page.goto(`${BASE_URL}/#/leaderboard`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="arena-leaderboard-panel"]', { timeout: 15000 });
      await page.waitForSelector('[data-testid="leaderboard-podium"]', { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(400);
    },
    actionFn: async (page) => {
      const podium = page.locator('[data-testid="leaderboard-podium"]').first();
      const scopeClass = page.locator('[data-testid="lb-scope-class"]').first();
      const viewClassCup = page.locator('[data-testid="lb-view-classcup"]').first();
      if (await podium.isVisible().catch(() => false)) {
        await smoothHover(page, podium, 900);
      } else {
        await smoothHover(page, page.locator('[data-testid="arena-leaderboard-panel"]').first(), 900);
      }
      if (await scopeClass.isVisible().catch(() => false)) {
        await smoothClick(page, scopeClass, 1100);
      }
      if (await viewClassCup.isVisible().catch(() => false)) {
        await smoothClick(page, viewClassCup, 1350);
      }
      await page.waitForTimeout(700);
    },
  });

  // 7. Student Chat with Teacher
  if (shouldRec('chat_notifications')) clips.chat_notifications = await recordClip({
    browser,
    mode,
    clipId: '07_chat_notifications',
    prepareFn: async (page) => {
      await page.goto(`${BASE_URL}/#/chat`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="chat-conversation-list"]', { timeout: 15000 });
      const room = page.locator('[data-testid^="chat-room-item-"]').first();
      if (await room.isVisible().catch(() => false)) {
        await room.click();
        await page.waitForTimeout(600);
      }
    },
    actionFn: async (page) => {
      const inputBox = page.locator('[data-testid="zalo-chat-workspace"] textarea, [data-testid="zalo-chat-workspace"] input[placeholder]').last();
      if (await inputBox.isVisible().catch(() => false)) {
        await smoothHover(page, inputBox, 1300);
      }
      await page.waitForTimeout(2000);
    },
  });

  // 8A. Desktop Download & Install flow (header download icon -> Tải cho Windows)
  if (mode === 'desktop' && shouldRec('install_desktop')) clips.install_desktop = await recordClip({
    browser,
    mode,
    clipId: '08_install_desktop',
    prepareFn: async (page) => {
      await page.route('https://khongtunhi.com/**', (route) => route.fulfill({ status: 200, body: 'ok' })).catch(() => {});
      page.on('download', (d) => d.cancel().catch(() => {}));
      await page.goto(`${BASE_URL}/#/`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="header-pwa-install-btn"]', { timeout: 15000 });
      await page.evaluate(() => window.__ktnMoveCursor?.(900, 480, false));
    },
    actionFn: async (page) => {
      const dlBtn = page.locator('[data-testid="header-pwa-install-btn"]').first();
      await smoothClick(page, dlBtn, 750);
      await page.waitForSelector('[data-testid="pwa-install-guide-modal"]', { timeout: 8000 });
      const winBtn = page.locator('[data-testid="download-windows-exe-btn"]').first();
      await winBtn.waitFor({ state: 'visible', timeout: 8000 });
      await winBtn.evaluate((el) => {
        el.addEventListener('click', (e) => e.preventDefault(), { capture: true });
      });
      await smoothClick(page, winBtn, 1900);
    },
  });

  // 8B. Desktop Enable Notifications (Bell -> Bật ngay -> Bật thông báo button)
  if (mode === 'desktop' && shouldRec('notif_desktop')) clips.notif_desktop = await recordClip({
    browser,
    mode,
    clipId: '09_notif_desktop',
    prepareFn: async (page) => {
      await page.goto(`${BASE_URL}/#/`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="header-notification-bell"]', { timeout: 15000 });
      await page.evaluate(() => window.__ktnMoveCursor?.(820, 420, false));
    },
    actionFn: async (page) => {
      const bellBtn = page.locator('[data-testid="header-notification-bell"]').first();
      await smoothClick(page, bellBtn, 650);
      await page.waitForSelector('[data-testid="header-notification-dropdown"]', { timeout: 8000 });
      const enableCta = page.locator('[data-testid="header-notif-enable-push-cta"] button').first();
      if (await enableCta.isVisible().catch(() => false)) {
        await smoothClick(page, enableCta, 650);
      } else {
        await page.goto(`${BASE_URL}/#/notifications`, { waitUntil: 'networkidle' });
      }
      await page.waitForSelector('[data-testid="enable-web-push-btn"]', { timeout: 10000 });
      const pushBtn = page.locator('[data-testid="enable-web-push-btn"]').first();
      await pushBtn.scrollIntoViewIfNeeded().catch(() => {});
      await smoothClick(page, pushBtn, 1600);
    },
  });

  // 8C. Mobile Install Home Screen Screenshot + Modal Clip
  if (mode === 'mobile' && shouldRec('install_mobile')) clips.install_mobile = await recordClip({
    browser,
    mode,
    clipId: '08_install_mobile',
    prepareFn: async (page) => {
      await page.goto(`${BASE_URL}/#/`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="header-pwa-install-btn"]', { timeout: 15000 });
      await page.waitForSelector('[data-testid="chinese-discovery-section"], [data-testid="student-schedule-calendar"]', { timeout: 15000 });
      await waitForFonts(page);
      await suppressDistractions(page);
      await page.evaluate(() => window.__ktnSetCursorVisible?.(false));
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(OUT_MOBILE_DIR, 'install_mobile_home.png'), type: 'png' });
    },
    actionFn: async (page) => {
      const dlBtn = page.locator('[data-testid="header-pwa-install-btn"]').first();
      await smoothClick(page, dlBtn, 700);
      await page.waitForSelector('[data-testid="pwa-install-guide-modal"]', { timeout: 8000 });
      await smoothClick(page, page.locator('[data-testid="install-tab-android"]'), 850);
      await smoothClick(page, page.locator('[data-testid="install-tab-iphone"]'), 950);
    },
  });

  // 8D. Mobile Enable Notifications (Bottom nav Thông báo -> Bật thông báo)
  if (mode === 'mobile' && shouldRec('notif_mobile')) clips.notif_mobile = await recordClip({
    browser,
    mode,
    clipId: '09_notif_mobile',
    prepareFn: async (page) => {
      await page.goto(`${BASE_URL}/#/`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="mobile-nav-notifications"]', { timeout: 15000 });
      await page.evaluate(() => window.__ktnMoveCursor?.(195, 520, false));
    },
    actionFn: async (page) => {
      const navNotif = page.locator('[data-testid="mobile-nav-notifications"]').first();
      await smoothClick(page, navNotif, 750);
      await page.waitForSelector('[data-testid="enable-web-push-btn"]', { timeout: 10000 });
      const pushBtn = page.locator('[data-testid="enable-web-push-btn"]').first();
      await pushBtn.scrollIntoViewIfNeeded().catch(() => {});
      await smoothClick(page, pushBtn, 1800);
    },
  });

  return clips;
}

function readExistingModeClips(modeDir, prefix) {
  const keys = [
    ['schedule_zoom', '01_schedule_zoom.mp4'],
    ['learning_homework', '02_learning_homework.mp4'],
    ['radicals_combine', '03_radicals_combine.mp4'],
    ['flashcards_write', '04_flashcards_write.mp4'],
    ['games_pvp', '05_games_pvp.mp4'],
    ['leaderboard', '06_leaderboard.mp4'],
    ['chat_notifications', '07_chat_notifications.mp4'],
    ['install_desktop', '08_install_desktop.mp4'],
    ['notif_desktop', '09_notif_desktop.mp4'],
    ['install_mobile', '08_install_mobile.mp4'],
    ['notif_mobile', '09_notif_mobile.mp4'],
  ];
  const out = {};
  for (const [k, f] of keys) {
    const p = path.join(modeDir, f);
    if (fs.existsSync(p)) {
      out[k] = { file: `promo-clips/${prefix}/${f}`, durationSec: probeClipSec(p) };
    }
  }
  return out;
}

function resolveBrowserExecutable() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

async function main() {
  console.log('[PromoClips] Khởi chạy Vite server cho ktn-web-v2 tại cổng', PORT);
  const viteProc = startViteServer();
  let browser;
  try {
    await waitForServer(BASE_URL);
    const executablePath = resolveBrowserExecutable();
    browser = await chromium.launch({ headless: true, executablePath });
    if (shouldRecKey('schedule_zoom') || shouldRecKey('install_mobile') || shouldRecKey('install_desktop')) {
      await configureOfficialClassSchedules(browser);
    }

    const desktopClips = ONLY_MOBILE
      ? readExistingModeClips(OUT_DESKTOP_DIR, 'desktop')
      : await (async () => {
          console.log('[PromoClips] Quay 7 clip có con trỏ chuột rõ nét — Máy tính (1440x900)...');
          return runForMode(browser, 'desktop');
        })();

    const mobileClips = ONLY_DESKTOP
      ? readExistingModeClips(OUT_MOBILE_DIR, 'mobile')
      : await (async () => {
          console.log('[PromoClips] Quay 7 clip có con trỏ chạm rõ nét — Điện thoại (390x844)...');
          return runForMode(browser, 'mobile');
        })();

    const manifest = {
      generatedAt: new Date().toISOString(),
      desktop: desktopClips,
      mobile: mobileClips,
    };
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');
    console.log('[PromoClips] Đã hoàn tất 14 clip thật & lưu manifest:', MANIFEST_PATH);
  } finally {
    if (browser) await browser.close().catch(() => {});
    try {
      viteProc.kill();
    } catch {}
  }
}

main().catch((err) => {
  console.error('[PromoClips] Lỗi:', err);
  process.exit(1);
});
