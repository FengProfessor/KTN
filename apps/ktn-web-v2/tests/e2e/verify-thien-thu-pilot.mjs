import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';

const require = createRequire(import.meta.url);

const BASE_URL = process.env.KTN_BASE_URL || 'http://127.0.0.1:4173';
const OUTPUT_DIR = path.resolve(
  process.env.THIEN_THU_OUT_DIR ||
    'C:\\Users\\tapho\\.gemini\\antigravity\\brain\\b320a049-cbda-40b6-ad71-fb79bff2f1d4\\scratch\\pilot_evidence'
);

function resolveBrowserExecutable() {
  try {
    const pwPath = chromium.executablePath();
    if (pwPath && fs.existsSync(pwPath)) return pwPath;
  } catch {
    // fallback below
  }
  try {
    const puppeteer = require('puppeteer');
    const pPath = puppeteer.executablePath();
    if (pPath && fs.existsSync(pPath)) return pPath;
  } catch {
    // fallback below
  }
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

async function sampleCanvasColors(page) {
  return page.evaluate(() => {
    if (window.__THREE_GAME_TEST_HOOKS__) {
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(16);
    }
    const canvas = document.querySelector('[data-testid="thien-thu-webgl-canvas"]');
    if (!(canvas instanceof HTMLCanvasElement)) {
      return { found: false, uniqueColors: 0, width: 0, height: 0 };
    }
    const probe = document.createElement('canvas');
    probe.width = 48;
    probe.height = 48;
    const ctx = probe.getContext('2d');
    if (!ctx) return { found: true, uniqueColors: 0, width: canvas.width, height: canvas.height };
    ctx.drawImage(canvas, 0, 0, 48, 48);
    const data = ctx.getImageData(0, 0, 48, 48).data;
    const set = new Set();
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] >> 4;
      const g = data[i + 1] >> 4;
      const b = data[i + 2] >> 4;
      set.add(`${r}-${g}-${b}`);
    }
    return {
      found: true,
      uniqueColors: set.size,
      width: canvas.width,
      height: canvas.height,
    };
  });
}

async function assertNoHorizontalOverflow(page, label) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  if (dims.scrollWidth > dims.clientWidth) {
    throw new Error(`[OVERFLOW] ${label}: scrollWidth ${dims.scrollWidth} > clientWidth ${dims.clientWidth}`);
  }
  return dims;
}

async function runAudit() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const exePath = resolveBrowserExecutable();
  const browser = await chromium.launch({
    executablePath: exePath,
    headless: true,
    args: [
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--no-sandbox',
    ],
  });

  const consoleErrors = [];
  const pageErrors = [];
  const report = {
    baseUrl: BASE_URL,
    outputDir: OUTPUT_DIR,
    desktopStats: {},
    mobileStats: {},
    overflowChecks: [],
    canvasSamples: [],
  };

  try {
    // 1. DESKTOP 1366x860 AUDIT
    const desktopCtx = await browser.newContext({
      viewport: { width: 1366, height: 860 },
      deviceScaleFactor: 1,
    });
    await desktopCtx.addInitScript(() => {
      try {
        for (const id of ['hoangngan@khongtunhi.com', 'taphong2002@gmail.com', 'student_both@khongtunhi.com', 'guest']) {
          window.localStorage.setItem(
            `ktn_student_intro_v1:${id}`,
            JSON.stringify({ version: 1, acknowledged: true, acknowledgedAt: '2026-12-01T00:00:00.000Z' })
          );
        }
      } catch {}
    });
    const dPage = await desktopCtx.newPage();
    dPage.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (!txt.includes('status of 401')) {
          consoleErrors.push(`[desktop] ${txt}`);
        }
      }
    });
    dPage.on('pageerror', (err) => pageErrors.push(`[desktop] ${err.message}`));

    await dPage.goto(`${BASE_URL}/games?demo=1&e2e=1`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await dPage.waitForSelector('[data-testid="thien-thu-pilot-banner"]', { timeout: 12000 });
    // Đảm bảo 4 game kinh điển vẫn nguyên vẹn
    for (const classicId of ['memory-flip', 'speed-blitz', 'balloon-pop', 'zombie-defender']) {
      await dPage.waitForSelector(`[data-testid="game-mode-card-${classicId}"]`, { timeout: 5000 });
    }
    report.overflowChecks.push({
      label: 'desktop-hub-1366',
      ...(await assertNoHorizontalOverflow(dPage, 'desktop-hub-1366')),
    });
    await dPage.screenshot({ path: path.join(OUTPUT_DIR, '01_gamehub_banner_desktop.png') });

    // Mở game 3D qua nút trên Banner
    await dPage.click('[data-testid="play-btn-thien-thu"]');
    await dPage.waitForSelector('[data-testid="thien-thu-webgl-canvas"]', { timeout: 30000 });
    await dPage.waitForFunction(() => Boolean(window.__THREE_GAME_TEST_HOOKS__), null, { timeout: 15000 });

    // Ải 1: Thủy Giới (Desktop)
    await dPage.click('[data-testid="thien-thu-start-stage-btn"]');
    await dPage.waitForFunction(() => Boolean(window.__THIEN_THU_V11_WATER_READY__), null, { timeout: 15000 }).catch(() => {});
    await dPage.evaluate(() => {
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(2500);
      window.__THREE_GAME_TEST_HOOKS__.debugAutoForgeNext();
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(900);
    });
    const dWaterSample = await sampleCanvasColors(dPage);
    const dWaterState = await dPage.evaluate(() => window.__THREE_GAME_TEST_HOOKS__.getState());
    report.desktopStats.water = { ...dWaterSample, drawCalls: dWaterState.drawCalls };
    report.canvasSamples.push({ label: 'desktop-water', ...dWaterSample });
    await dPage.screenshot({ path: path.join(OUTPUT_DIR, '03_stage1_water_boat_active_desktop.png') });

    // Ải 2: Lục Giới (Desktop)
    await dPage.click('[data-testid="pilot-stage-tab-stage_2_2"]');
    await dPage.click('[data-testid="thien-thu-start-stage-btn"]');
    await dPage.evaluate(() => {
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(2400);
      window.__THREE_GAME_TEST_HOOKS__.debugAutoForgeNext();
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(800);
    });
    const dLandSample = await sampleCanvasColors(dPage);
    const dLandState = await dPage.evaluate(() => window.__THREE_GAME_TEST_HOOKS__.getState());
    report.desktopStats.land = { ...dLandSample, drawCalls: dLandState.drawCalls };
    report.canvasSamples.push({ label: 'desktop-land', ...dLandSample });
    await dPage.screenshot({ path: path.join(OUTPUT_DIR, '04_stage2_land_deercart_jump_desktop.png') });

    // Ải 3: Thiên Giới (Desktop)
    await dPage.click('[data-testid="pilot-stage-tab-stage_6_1_pilot"]');
    await dPage.click('[data-testid="thien-thu-start-stage-btn"]');
    await dPage.evaluate(() => {
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(2400);
      window.__THREE_GAME_TEST_HOOKS__.debugAutoForgeNext();
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(800);
    });
    const dSkySample = await sampleCanvasColors(dPage);
    const dSkyState = await dPage.evaluate(() => window.__THREE_GAME_TEST_HOOKS__.getState());
    report.desktopStats.sky = { ...dSkySample, drawCalls: dSkyState.drawCalls };
    report.canvasSamples.push({ label: 'desktop-sky', ...dSkySample });
    await dPage.screenshot({ path: path.join(OUTPUT_DIR, '05_stage3_sky_crane_khuevandai_desktop.png') });

    // Bảo Tàng Cổ Vật 3D & 30 Chữ Hán (/bao-tang-thien-thu)
    await dPage.goto(`${BASE_URL}/bao-tang-thien-thu?demo=1&e2e=1`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await dPage.waitForSelector('[data-testid="thien-thu-museum-canvas"]', { timeout: 12000 });
    await dPage.waitForFunction(() => Boolean(window.__THIEN_THU_MUSEUM_HOOKS__), null, { timeout: 10000 });
    report.overflowChecks.push({
      label: 'desktop-museum-1366',
      ...(await assertNoHorizontalOverflow(dPage, 'desktop-museum-1366')),
    });
    await dPage.evaluate(() => {
      window.__THIEN_THU_MUSEUM_HOOKS__.setTab('compounds');
      window.__THIEN_THU_MUSEUM_HOOKS__.selectItem('明');
    });
    await dPage.waitForTimeout(350);
    await dPage.screenshot({ path: path.join(OUTPUT_DIR, '07_museum_hanzi_ming_desktop.png') });

    await dPage.evaluate(() => {
      window.__THIEN_THU_MUSEUM_HOOKS__.setTab('flowers');
      window.__THIEN_THU_MUSEUM_HOOKS__.selectItem('sen-man-khai');
    });
    await dPage.waitForTimeout(350);
    await dPage.screenshot({ path: path.join(OUTPUT_DIR, '08_museum_flower_lotus_desktop.png') });

    await dPage.evaluate(() => {
      window.__THIEN_THU_MUSEUM_HOOKS__.setTab('vehicles');
      window.__THIEN_THU_MUSEUM_HOOKS__.selectItem('thanh_ngoc_thuyen');
    });
    await dPage.waitForTimeout(350);
    await dPage.screenshot({ path: path.join(OUTPUT_DIR, '09_museum_obong_boat_desktop.png') });

    await desktopCtx.close();

    // 2. MOBILE 390x844 + 320x568 OVERFLOW AUDIT
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    await mobileCtx.addInitScript(() => {
      try {
        for (const id of ['hoangngan@khongtunhi.com', 'taphong2002@gmail.com', 'student_both@khongtunhi.com', 'guest']) {
          window.localStorage.setItem(
            `ktn_student_intro_v1:${id}`,
            JSON.stringify({ version: 1, acknowledged: true, acknowledgedAt: '2026-12-01T00:00:00.000Z' })
          );
        }
      } catch {}
    });
    const mPage = await mobileCtx.newPage();
    mPage.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (!txt.includes('status of 401')) {
          consoleErrors.push(`[mobile] ${txt}`);
        }
      }
    });
    mPage.on('pageerror', (err) => pageErrors.push(`[mobile] ${err.message}`));

    await mPage.goto(`${BASE_URL}/games?demo=1&e2e=1`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await mPage.waitForSelector('[data-testid="thien-thu-pilot-banner"]', { timeout: 12000 });
    report.overflowChecks.push({
      label: 'mobile-hub-390',
      ...(await assertNoHorizontalOverflow(mPage, 'mobile-hub-390')),
    });
    await mPage.screenshot({ path: path.join(OUTPUT_DIR, '01_gamehub_banner_mobile.png') });

    // Mở trực tiếp bằng nút CTA trên sảnh
    await mPage.click('[data-testid="play-btn-thien-thu"]');
    await mPage.waitForSelector('[data-testid="thien-thu-scroll-intro"]', { timeout: 25000 });
    await mPage.waitForFunction(() => Boolean(window.__THREE_GAME_TEST_HOOKS__), null, { timeout: 15000 });
    report.overflowChecks.push({
      label: 'mobile-intro-390',
      ...(await assertNoHorizontalOverflow(mPage, 'mobile-intro-390')),
    });
    await mPage.screenshot({ path: path.join(OUTPUT_DIR, '02_scroll_story_intro_mobile.png') });

    // Ải 1: Thủy Giới (Mobile 390x844)
    await mPage.click('[data-testid="thien-thu-start-stage-btn"]');
    await mPage.waitForFunction(() => Boolean(window.__THIEN_THU_V11_WATER_READY__), null, { timeout: 15000 }).catch(() => {});
    await mPage.evaluate(() => {
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(2000);
      window.__THREE_GAME_TEST_HOOKS__.debugAutoForgeNext();
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(600);
    });
    report.overflowChecks.push({
      label: 'mobile-3d-hud-390',
      ...(await assertNoHorizontalOverflow(mPage, 'mobile-3d-hud-390')),
    });
    const mWaterSample = await sampleCanvasColors(mPage);
    const mWaterState = await dPageSafeState(mPage);
    report.mobileStats.water = { ...mWaterSample, drawCalls: mWaterState.drawCalls };
    report.canvasSamples.push({ label: 'mobile-water', ...mWaterSample });
    await mPage.screenshot({ path: path.join(OUTPUT_DIR, '03_stage1_water_boat_active_mobile.png') });

    // Ải 2: Lục Giới (Mobile)
    await mPage.click('[data-testid="pilot-stage-tab-stage_2_2"]');
    await mPage.click('[data-testid="thien-thu-start-stage-btn"]');
    await mPage.evaluate(() => {
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(2200);
      window.__THREE_GAME_TEST_HOOKS__.debugAutoForgeNext();
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(600);
    });
    const mLandState = await dPageSafeState(mPage);
    const mLandSample = await sampleCanvasColors(mPage);
    report.mobileStats.land = {
      ...mLandSample,
      drawCalls: mLandState.drawCalls,
    };
    report.canvasSamples.push({ label: 'mobile-land', ...mLandSample });
    await mPage.screenshot({ path: path.join(OUTPUT_DIR, '04_stage2_land_deercart_jump_mobile.png') });

    // Ải 3: Thiên Giới (Mobile) + Victory Modal
    await mPage.click('[data-testid="pilot-stage-tab-stage_6_1_pilot"]');
    await mPage.click('[data-testid="thien-thu-start-stage-btn"]');
    await mPage.evaluate(() => {
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(2200);
      window.__THREE_GAME_TEST_HOOKS__.debugAutoForgeNext();
      window.__THREE_GAME_TEST_HOOKS__.advanceTime(600);
    });
    const mSkyState = await dPageSafeState(mPage);
    const mSkySample = await sampleCanvasColors(mPage);
    report.mobileStats.sky = {
      ...mSkySample,
      drawCalls: mSkyState.drawCalls,
    };
    report.canvasSamples.push({ label: 'mobile-sky', ...mSkySample });
    await mPage.screenshot({ path: path.join(OUTPUT_DIR, '05_stage3_sky_crane_khuevandai_mobile.png') });

    // Kiểm tra Màn Vinh Danh Bia Đá & Góc Phụ Huynh
    await mPage.evaluate(() => {
      window.__THREE_GAME_TEST_HOOKS__.debugTriggerVictory();
    });
    await mPage.waitForSelector('[data-testid="thien-thu-victory-modal"]', { timeout: 5000 });
    await mPage.waitForSelector('[data-testid="thien-thu-parent-card"]', { timeout: 5000 });
    report.overflowChecks.push({
      label: 'mobile-victory-390',
      ...(await assertNoHorizontalOverflow(mPage, 'mobile-victory-390')),
    });
    await mPage.screenshot({ path: path.join(OUTPUT_DIR, '06_victory_bia_da_parent_card_mobile.png') });

    // Kiểm tra thêm màn hình siêu nhỏ 320x568 + tuyến công khai /thien-thu & /bao-tang-thien-thu
    await mPage.setViewportSize({ width: 320, height: 568 });
    await mPage.goto(`${BASE_URL}/thien-thu?demo=1&e2e=1`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await mPage.waitForSelector('[data-testid="thien-thu-scroll-intro"]', { timeout: 10000 });
    report.overflowChecks.push({
      label: 'public-route-320',
      ...(await assertNoHorizontalOverflow(mPage, 'public-route-320')),
    });

    await mPage.setViewportSize({ width: 390, height: 844 });
    await mPage.goto(`${BASE_URL}/bao-tang-thien-thu?demo=1&e2e=1`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await mPage.waitForSelector('[data-testid="thien-thu-museum-canvas"]', { timeout: 10000 });
    report.overflowChecks.push({
      label: 'mobile-museum-390',
      ...(await assertNoHorizontalOverflow(mPage, 'mobile-museum-390')),
    });

    await mobileCtx.close();

    // Xác minh tiêu chuẩn chất lượng bắt buộc
    for (const cs of report.canvasSamples) {
      if (!cs.found || cs.uniqueColors <= 25) {
        throw new Error(`[BLANK_CANVAS] ${cs.label}: uniqueColors=${cs.uniqueColors}`);
      }
    }
    for (const [realm, st] of Object.entries(report.mobileStats)) {
      if (st.drawCalls >= 150) {
        throw new Error(`[DRAW_CALL_BUDGET] mobile ${realm} drawCalls=${st.drawCalls} (>= 150)`);
      }
    }
    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      throw new Error(
        `[CONSOLE_ERRORS] console=${JSON.stringify(consoleErrors)} page=${JSON.stringify(pageErrors)}`
      );
    }

    fs.writeFileSync(path.join(OUTPUT_DIR, 'audit-report.json'), JSON.stringify(report, null, 2));
    console.log('[THIEN_THU_AUDIT_PASS]', JSON.stringify(report));
  } finally {
    await browser.close();
  }
}

async function dPageSafeState(page) {
  return page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__.getState());
}

runAudit().catch((err) => {
  console.error('[THIEN_THU_AUDIT_FAIL]', err);
  process.exit(1);
});
