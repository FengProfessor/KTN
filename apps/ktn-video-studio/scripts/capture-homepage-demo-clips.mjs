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
const OUT_DESKTOP_DIR = path.join(STUDIO_ROOT, 'public/homepage-demo-clips/desktop');
const OUT_MOBILE_DIR = path.join(STUDIO_ROOT, 'public/homepage-demo-clips/mobile');
const PROMO_DESKTOP_DIR = path.join(STUDIO_ROOT, 'public/promo-clips/desktop');
const PROMO_MOBILE_DIR = path.join(STUDIO_ROOT, 'public/promo-clips/mobile');
const MANIFEST_PATH = path.join(STUDIO_ROOT, 'src/data/homepage-demo-clips-manifest.json');

const ONLY_MOBILE = process.argv.includes('--only-mobile');
const ONLY_DESKTOP = process.argv.includes('--only-desktop');
const ONLY_CLIP_RAW = (process.argv.find((a) => a.startsWith('--clip=')) || '').split('=')[1] || '';
const ONLY_CLIPS = new Set(ONLY_CLIP_RAW.split(',').map((s) => s.trim()).filter(Boolean));
const shouldRecKey = (k) => ONLY_CLIPS.size === 0 || ONLY_CLIPS.has(k);

const requireFromWeb = createRequire(path.join(KTN_WEB_ROOT, 'package.json'));
const { chromium } = requireFromWeb('playwright');

const PORT = 5182;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const VIEWPORT_DESKTOP = { width: 1440, height: 900 };
const VIEWPORT_MOBILE = { width: 390, height: 844 };

fs.mkdirSync(OUT_DESKTOP_DIR, { recursive: true });
fs.mkdirSync(OUT_MOBILE_DIR, { recursive: true });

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
      }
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
    await page.waitForTimeout(180);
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
    await page.waitForTimeout(160);
    await page.evaluate(([cx, cy]) => {
      window.__ktnMoveCursor?.(cx, cy, false);
      window.__ktnShowHalo?.(null);
    }, [tx, ty]);
  } else {
    await locator.click({ force: true, timeout: 2500 });
  }
  if (pauseAfterMs > 0) await page.waitForTimeout(pauseAfterMs);
}

async function smoothHover(page, locator, dwellMs = 1100) {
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
  } else {
    await page.waitForTimeout(dwellMs);
  }
}

function probeClipSec(mp4Path) {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', mp4Path],
    { encoding: 'utf8' }
  ).trim();
  return Number(parseFloat(out).toFixed(2));
}

async function recordClip({ browser, mode, clipId, routeSetupFn, prepareFn, actionFn }) {
  const isMobile = mode === 'mobile';
  const viewport = isMobile ? VIEWPORT_MOBILE : VIEWPORT_DESKTOP;
  const outDir = isMobile ? OUT_MOBILE_DIR : OUT_DESKTOP_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `ktn-hdemo-${mode}-${clipId}-`));

  const context = await browser.newContext({
    viewport,
    isMobile,
    hasTouch: isMobile,
    recordVideo: { dir: tmpDir, size: viewport },
  });
  const recStartMs = Date.now();
  const page = await context.newPage();
  await injectVisibleCursorScript(page, isMobile);
  if (routeSetupFn) {
    await routeSetupFn(page);
  }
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
    '-crf', '16',
    '-g', '10',
    '-keyint_min', '10',
    '-movflags', '+faststart',
    outMp4,
  ]);

  fs.rmSync(tmpDir, { recursive: true, force: true });
  const durationSec = probeClipSec(outMp4);
  console.log(`  [${mode.toUpperCase()}] ${clipId}.mp4 -> ${durationSec}s`);
  return { file: `homepage-demo-clips/${mode}/${clipId}.mp4`, durationSec };
}

function buildCleanSeedNotifications() {
  const now = Date.now();
  const iso = (minAgo) => new Date(now - minAgo * 60 * 1000).toISOString();
  return [
    {
      id: 'HD-NOTIF-1',
      type: 'class_reminder',
      classCode: 'YCT2-04',
      title: 'Nhắc lịch học · Còn 30 phút nữa vào lớp',
      body: 'Buổi 18 lớp YCT2-04 bắt đầu lúc 19:30 cùng cô Lâm Mỹ Linh. Bấm để mở phòng Zoom ngay.',
      actionUrl: '/classrooms?class=YCT2-04',
      createdAt: iso(5),
      read: false,
    },
    {
      id: 'HD-NOTIF-2',
      type: 'homework_graded',
      classCode: 'YCT2-04',
      courseId: '6adadba969897b0002482ca5',
      lessonNum: 1,
      title: 'Cô đã chấm bài · 9.5/10',
      body: 'Cô Mỹ Linh: Con phát âm thanh 3 rõ ràng, nét chữ đều tay. Con tiếp tục phát huy nhé!',
      actionUrl: '/learning?courseId=6adadba969897b0002482ca5&lesson=1&tab=homework',
      createdAt: iso(28),
      read: false,
    },
    {
      id: 'HD-NOTIF-3',
      type: 'homework_assigned',
      classCode: 'YCT2-04',
      lessonNum: 2,
      title: 'Bài tập mới · Hạn nộp trước Thứ 6',
      body: 'Thu âm đọc 5 câu hội thoại chào hỏi & chụp ảnh vở tập viết chữ Hán bài 2.',
      actionUrl: '/classrooms?class=YCT2-04',
      createdAt: iso(75),
      read: false,
    },
    {
      id: 'HD-NOTIF-4',
      type: 'chat_group_message',
      classCode: 'YCT2-04',
      roomId: 'class:YCT2-04',
      title: 'Tin nhắn mới · Nhóm lớp YCT2-04',
      body: 'Cô Mỹ Linh đã trả lời câu hỏi về cách đọc âm bật hơi và gửi phiếu ôn tập cuối tuần.',
      actionUrl: '/chat?room=class:YCT2-04',
      createdAt: iso(110),
      read: true,
    },
    {
      id: 'HD-NOTIF-5',
      type: 'order_approved',
      classCode: 'YCT2-04',
      title: 'Học vụ & Học phí · Kỳ học mới rõ ràng',
      body: 'Thông báo lịch học phí kỳ mới kèm mã VietQR tự động xác nhận ngay trên Sổ liên lạc.',
      actionUrl: '/classrooms?class=YCT2-04',
      createdAt: iso(240),
      read: true,
    },
  ];
}

async function runForMode(browser, mode) {
  const clips = {};

  // 1. Web video lessons + course track + timestamped note
  if (shouldRecKey('web_video_notes')) {
    clips.web_video_notes = await recordClip({
      browser,
      mode,
      clipId: 'd01_web_video_notes',
      prepareFn: async (page) => {
        await page.goto(`${BASE_URL}/#/learning?courseId=6adadba969897b0002482ca5&lesson=1`, { waitUntil: 'networkidle' });
        await page.waitForSelector('[data-testid="tab-lesson-overview"]', { timeout: 15000 });
        await page.waitForTimeout(400);
      },
      actionFn: async (page, isMobile) => {
        const progressPill = page.locator('[data-testid="learning-course-progress-pill"]').first();
        if (await progressPill.isVisible().catch(() => false)) {
          await smoothHover(page, progressPill, 1100);
        }
        const lesson2Btn = page.locator('[data-testid="lesson-sidebar-item-2"]').first();
        if (!isMobile && (await lesson2Btn.isVisible().catch(() => false))) {
          await smoothHover(page, lesson2Btn, 900);
        }
        const notesTab = page.locator('[data-testid="sidebar-tab-notes"]').first();
        if (await notesTab.isVisible().catch(() => false)) {
          await smoothClick(page, notesTab, 600);
          const noteInput = page.locator('[data-testid="lesson-note-input"]').first();
          if (await noteInput.isVisible().catch(() => false)) {
            await smoothClick(page, noteInput, 250);
            await noteInput.fill('Nhớ luyện phát âm thanh 3 câu chào hỏi');
            await page.waitForTimeout(350);
            const saveBtn = page.locator('[data-testid="lesson-note-save-btn"]').first();
            await smoothClick(page, saveBtn, 1600);
          }
        } else {
          // Mobile: open syllabus drawer briefly then hover lesson header
          const drawerToggle = page.locator('[data-testid="mobile-lesson-drawer-toggle"]').first();
          if (await drawerToggle.isVisible().catch(() => false)) {
            await smoothClick(page, drawerToggle, 1400);
            await page.locator('[data-testid="mobile-lesson-drawer"] button').first().click().catch(() => {});
          }
          await page.waitForTimeout(2000);
        }
        await page.waitForTimeout(1600);
      },
    });
  }

  // 2. Web structured curriculum materials + detailed exercises (NO focus on karaoke underline)
  if (shouldRecKey('web_curriculum_exercises')) {
    clips.web_curriculum_exercises = await recordClip({
      browser,
      mode,
      clipId: 'd02_web_curriculum_exercises',
      prepareFn: async (page) => {
        await page.goto(`${BASE_URL}/#/learning?courseId=6adadba969897b0002482ca5&lesson=1`, { waitUntil: 'networkidle' });
        await page.waitForSelector('[data-testid="tab-lesson-materials"]', { timeout: 15000 });
        await page.evaluate(() => {
          const el = document.querySelector('[data-testid="tab-lesson-overview"]');
          if (el) window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 64), behavior: 'instant' });
        });
        await page.waitForTimeout(300);
      },
      actionFn: async (page) => {
        const matTab = page.locator('[data-testid="tab-lesson-materials"]').first();
        await smoothClick(page, matTab, 1600, { skipScroll: true });

        const hwTab = page.locator('[data-testid="tab-lesson-homework"]').first();
        await smoothClick(page, hwTab, 900, { skipScroll: true });

        const sbtWorkspace = page.locator('[data-testid="interactive-sbt-workspace"]').first();
        if (await sbtWorkspace.isVisible({ timeout: 5000 }).catch(() => false)) {
          await sbtWorkspace.scrollIntoViewIfNeeded().catch(() => {});
          await page.waitForTimeout(500);
          const firstOpt = page.locator('[data-testid^="sbt-opt-"]').first();
          if (await firstOpt.isVisible().catch(() => false)) {
            await smoothClick(page, firstOpt, 700);
          }
          const secondOpt = page.locator('[data-testid^="sbt-opt-"]').nth(4);
          if (await secondOpt.isVisible().catch(() => false)) {
            await smoothClick(page, secondOpt, 700);
          }
          const checkBtn = page.locator('[data-testid="worksheet-check-btn"]').first();
          if (await checkBtn.isVisible().catch(() => false)) {
            await smoothClick(page, checkBtn, 1600);
          } else {
            await page.waitForTimeout(1600);
          }
        } else {
          const mockBtn = page.locator('[data-testid="switch-book-mock-btn"]').first();
          if (await mockBtn.isVisible().catch(() => false)) {
            await smoothClick(page, mockBtn, 1500);
          }
          await page.waitForTimeout(1800);
        }
      },
    });
  }

  // 3. Pre-recorded video WITH real teacher coaching (homework photo/voice + grading feedback + Q&A forum)
  if (shouldRecKey('web_teacher_coaching')) {
    clips.web_teacher_coaching = await recordClip({
      browser,
      mode,
      clipId: 'd03_web_teacher_coaching',
      routeSetupFn: async (page) => {
        await page.route('**/api/ktn/forum/questions*', async (route) => {
          const now = Date.now();
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              ok: true,
              totalCount: 1,
              openCount: 0,
              pagination: { limit: 20, offset: 0, total: 1, hasMore: false },
              questions: [
                {
                  id: 'fq-sample-l1',
                  course_id: '6adadba969897b0002482ca5',
                  course_title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
                  unit_id: 'lesson-1',
                  lesson_number: 1,
                  lesson_title_snapshot: 'Bài 1: AI小语，你好！',
                  student_id: 'KTN-2026-089',
                  student_name: 'Bé Nguyễn Hoàng Ngân',
                  title: 'Cách phát âm thanh điệu khi chào hỏi trong Bài 1',
                  content: 'Cô ơi, ở phút 02:15 khi hai thanh 3 đi liền nhau trong câu 你好 thì mình đọc thế nào cho tự nhiên ạ?',
                  video_timestamp_seconds: 135,
                  video_timestamp_label: '02:15',
                  attachments: [],
                  status: 'answered',
                  accepted_answer_id: 'fa-sample-1',
                  answersCount: 1,
                  isFollowing: true,
                  followCount: 2,
                  isOwnQuestion: true,
                  created_at: new Date(now - 3600_000).toISOString(),
                  answers: [
                    {
                      id: 'fa-sample-1',
                      question_id: 'fq-sample-l1',
                      author_name: 'Cô Lâm Mỹ Linh',
                      author_role: 'teacher',
                      teacher_title: 'Giáo viên',
                      content: 'Chào Ngân nhé! Khi hai âm tiết mang thanh 3 đứng liền nhau (ví dụ: 你好 nǐ hǎo), âm tiết đầu đọc nhẹ lên như thanh 2 (ní hǎo) để câu nói tự nhiên hơn nha con.',
                      attachments: [],
                      video_url: null,
                      video_verified: false,
                      is_accepted: true,
                      helpful_count: 3,
                      viewerHasVotedHelpful: false,
                      created_at: new Date(now - 1800_000).toISOString(),
                    },
                  ],
                },
              ],
            }),
          });
        });
      },
      prepareFn: async (page) => {
        await page.goto(`${BASE_URL}/#/learning?courseId=6adadba969897b0002482ca5&lesson=1`, { waitUntil: 'networkidle' });
        await page.waitForSelector('[data-testid="tab-lesson-homework"]', { timeout: 15000 });
        await page.locator('[data-testid="tab-lesson-homework"]').first().click();
        await page.waitForSelector('[data-testid="homework-submission-panel"]', { timeout: 10000 });
        await page.waitForTimeout(400);
      },
      actionFn: async (page) => {
        const gradeCard = page.locator('[data-testid="teacher-grading-result-card"], [data-testid="homework-status-graded"]').first();
        if (await gradeCard.isVisible().catch(() => false)) {
          await smoothHover(page, gradeCard, 1800);
        }
        const resubmitBtn = page.locator('[data-testid="resubmit-homework-toggle-btn"]').first();
        if (await resubmitBtn.isVisible().catch(() => false)) {
          await smoothClick(page, resubmitBtn, 700);
        }
        const recordBtn = page.locator('[data-testid="homework-start-record-btn"]').first();
        if (await recordBtn.isVisible().catch(() => false)) {
          await smoothHover(page, recordBtn, 1000);
        }
        const forumTab = page.locator('[data-testid="tab-lesson-forum"]').first();
        await smoothClick(page, forumTab, 1200);
        const forumPanel = page.locator('[data-testid="lesson-forum-panel"]').first();
        if (await forumPanel.isVisible().catch(() => false)) {
          await smoothHover(page, forumPanel, 2200);
        } else {
          await page.waitForTimeout(2000);
        }
      },
    });
  }

  // 4. Quality tracking system: student attendance & homework grading in StudentHome -> Classrooms
  if (shouldRecKey('zoom_quality_classbook')) {
    clips.zoom_quality_classbook = await recordClip({
      browser,
      mode,
      clipId: 'd04_zoom_quality_classbook',
      prepareFn: async (page) => {
        await page.goto(`${BASE_URL}/#/`, { waitUntil: 'networkidle' });
        await page.waitForSelector('[data-testid="student-dashboard-page"]', { timeout: 15000 });
        await page.waitForTimeout(350);
      },
      actionFn: async (page, isMobile) => {
        const hwSec = page.locator('[data-testid="student-priority-homework-section"]').first();
        if (await hwSec.isVisible().catch(() => false)) {
          await smoothHover(page, hwSec, 1700);
        }
        const navCls = page.locator(isMobile ? '[data-testid="mobile-nav-classrooms"]' : '[data-testid="nav-classrooms"]').first();
        await smoothClick(page, navCls, 1100);
        await page.waitForSelector('[data-testid="live-classroom-card"]', { timeout: 12000 });
        const attBadge = page.locator('[data-testid="student-attendance-summary-badge"]').first();
        if (await attBadge.isVisible().catch(() => false)) {
          await smoothHover(page, attBadge, 1500);
        }
        const sessionSel = page.locator('[data-testid="classroom-session-selector"]').first();
        if (await sessionSel.isVisible().catch(() => false)) {
          await smoothHover(page, sessionSel, 2100);
        } else {
          await page.waitForTimeout(2000);
        }
      },
    });
  }

  // 5. Focused class chat room (not distracted like Facebook / Zalo) + pinned bar
  if (shouldRecKey('zoom_focused_chat')) {
    clips.zoom_focused_chat = await recordClip({
      browser,
      mode,
      clipId: 'd05_zoom_focused_chat',
      prepareFn: async (page) => {
        await page.goto(`${BASE_URL}/#/chat`, { waitUntil: 'networkidle' });
        await page.waitForSelector('[data-testid="zalo-chat-workspace"]', { timeout: 15000 });
        const room = page.locator('[data-testid^="chat-room-item-"]').first();
        if (await room.isVisible().catch(() => false)) {
          await room.click();
          await page.waitForTimeout(600);
        }
      },
      actionFn: async (page) => {
        const pinned = page.locator('[data-testid="pinned-announcement-banner"]').first();
        if (await pinned.isVisible().catch(() => false)) {
          await smoothHover(page, pinned, 2000);
        }
        const msgArea = page.locator('[data-testid="chat-message-scroll-area"]').first();
        if (await msgArea.isVisible().catch(() => false)) {
          await smoothHover(page, msgArea, 1800);
        }
        const voiceBtn = page.locator('[data-testid="open-voice-recorder-btn"]').first();
        if (await voiceBtn.isVisible().catch(() => false)) {
          await smoothHover(page, voiceBtn, 1100);
        }
        const inputBox = page.locator('[data-testid="chat-composer-input"]').first();
        if (await inputBox.isVisible().catch(() => false)) {
          await smoothHover(page, inputBox, 1600);
        } else {
          await page.waitForTimeout(1600);
        }
      },
    });
  }

  // 6. Four types of notifications (Schedule / Homework / Chat / Important-Tuition)
  if (shouldRecKey('notifications_4types')) {
    clips.notifications_4types = await recordClip({
      browser,
      mode,
      clipId: 'd06_notifications_4types',
      routeSetupFn: async (page) => {
        const sampleNotifs = buildCleanSeedNotifications();
        await page.route('**/api/ktn/notifications*', async (route) => {
          const url = route.request().url();
          if (url.includes('/summary')) {
            await route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                ok: true,
                unreadCount: 3,
                totalCount: sampleNotifs.length,
                latestAt: sampleNotifs[0].createdAt,
                settings: { chat: true, homework: true, grades: true, schedule: true, important: true, reminder10Min: true },
              }),
            });
            return;
          }
          if (url.includes('/settings')) {
            await route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                ok: true,
                settings: { chat: true, homework: true, grades: true, schedule: true, important: true, reminder10Min: true },
              }),
            });
            return;
          }
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              ok: true,
              notifications: sampleNotifs,
              readIds: sampleNotifs.filter((n) => n.read).map((n) => n.id),
              unreadCount: 3,
              totalCount: sampleNotifs.length,
              settings: { chat: true, homework: true, grades: true, schedule: true, important: true, reminder10Min: true },
            }),
          });
        });
      },
      prepareFn: async (page) => {
        await page.goto(`${BASE_URL}/#/notifications`, { waitUntil: 'networkidle' });
        await page.waitForSelector('[data-testid="notification-center-page"]', { timeout: 15000 });
        await page.waitForSelector('[data-testid="notification-item-HD-NOTIF-1"]', { timeout: 10000 });
        await page.waitForTimeout(350);
      },
      actionFn: async (page) => {
        await smoothHover(page, page.locator('[data-testid="notification-item-HD-NOTIF-1"]').first(), 1200);
        await smoothClick(page, page.locator('[data-testid="notif-filter-schedule"]').first(), 1100);
        await smoothClick(page, page.locator('[data-testid="notif-filter-homework"]').first(), 1100);
        await smoothClick(page, page.locator('[data-testid="notif-filter-chat"]').first(), 1100);
        await smoothClick(page, page.locator('[data-testid="notif-filter-important"]').first(), 1100);
        await smoothClick(page, page.locator('[data-testid="notif-filter-all"]').first(), 1300);
      },
    });
  }

  return clips;
}

function collectSharedPromoClips(promoDir, prefix) {
  const sharedKeys = [
    ['schedule_zoom', '01_schedule_zoom.mp4'],
    ['radicals_combine', '03_radicals_combine.mp4'],
    ['flashcards_write', '04_flashcards_write.mp4'],
    ['games_pvp', '05_games_pvp.mp4'],
    ['leaderboard', '06_leaderboard.mp4'],
  ];
  const out = {};
  for (const [k, file] of sharedKeys) {
    const p = path.join(promoDir, file);
    if (!fs.existsSync(p)) {
      throw new Error(`Thiếu clip tái sử dụng: ${p}`);
    }
    out[k] = { file: `promo-clips/${prefix}/${file}`, durationSec: probeClipSec(p) };
  }
  return out;
}

function readExistingHomeClips(modeDir, mode) {
  const keys = [
    ['web_video_notes', 'd01_web_video_notes.mp4'],
    ['web_curriculum_exercises', 'd02_web_curriculum_exercises.mp4'],
    ['web_teacher_coaching', 'd03_web_teacher_coaching.mp4'],
    ['zoom_quality_classbook', 'd04_zoom_quality_classbook.mp4'],
    ['zoom_focused_chat', 'd05_zoom_focused_chat.mp4'],
    ['notifications_4types', 'd06_notifications_4types.mp4'],
  ];
  const out = {};
  for (const [k, f] of keys) {
    const p = path.join(modeDir, f);
    if (fs.existsSync(p)) {
      out[k] = { file: `homepage-demo-clips/${mode}/${f}`, durationSec: probeClipSec(p) };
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
  console.log('[HomeDemoClips] Khởi chạy Vite server cho ktn-web-v2 tại cổng', PORT);
  const viteProc = startViteServer();
  let browser;
  try {
    await waitForServer(BASE_URL);
    const executablePath = resolveBrowserExecutable();
    browser = await chromium.launch({ headless: true, executablePath });

    const desktopExisting = ONLY_CLIPS.size > 0 || ONLY_MOBILE ? readExistingHomeClips(OUT_DESKTOP_DIR, 'desktop') : {};
    const desktopRecorded = ONLY_MOBILE ? {} : await runForMode(browser, 'desktop');
    const desktopShared = collectSharedPromoClips(PROMO_DESKTOP_DIR, 'desktop');

    const mobileExisting = ONLY_CLIPS.size > 0 || ONLY_DESKTOP ? readExistingHomeClips(OUT_MOBILE_DIR, 'mobile') : {};
    const mobileRecorded = ONLY_DESKTOP ? {} : await runForMode(browser, 'mobile');
    const mobileShared = collectSharedPromoClips(PROMO_MOBILE_DIR, 'mobile');

    const manifest = {
      generatedAt: new Date().toISOString(),
      desktop: { ...desktopShared, ...desktopExisting, ...desktopRecorded },
      mobile: { ...mobileShared, ...mobileExisting, ...mobileRecorded },
    };
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');
    console.log('[HomeDemoClips] Hoàn tất & đã lưu manifest:', MANIFEST_PATH);
  } finally {
    if (browser) await browser.close().catch(() => {});
    try {
      viteProc.kill();
    } catch {}
  }
}

main().catch((err) => {
  console.error('[HomeDemoClips] Lỗi:', err);
  process.exit(1);
});
