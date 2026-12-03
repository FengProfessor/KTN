import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';

const require = createRequire(import.meta.url);

const DEFAULT_OUTPUT_DIR =
  'C:\\Users\\tapho\\.gemini\\antigravity\\brain\\5e1ed402-59c7-4b91-8c84-ce6c7fc92aac\\scratch\\visual_evidence';
const DEFAULT_BASE_URL = 'http://localhost:5173';

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800, hasTouch: false, isMobile: false },
  { name: 'mobile', width: 390, height: 844, hasTouch: true, isMobile: true },
];

const MASCOT_NAME_MAP = {
  panda: 'Tiểu Hùng',
  dragon: 'Tiểu Long',
  rabbit: 'Thỏ Ngọc',
};

function parseCliArgs(argv) {
  const opts = {
    outputDir: DEFAULT_OUTPUT_DIR,
    mode: 'probe',
    baseUrl: DEFAULT_BASE_URL,
    auth: 'quick-login',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--output-dir=')) {
      opts.outputDir = arg.slice('--output-dir='.length);
    } else if (arg === '--output-dir' && argv[i + 1]) {
      opts.outputDir = argv[++i];
    } else if (arg.startsWith('--mode=')) {
      opts.mode = arg.slice('--mode='.length);
    } else if (arg === '--mode' && argv[i + 1]) {
      opts.mode = argv[++i];
    } else if (arg.startsWith('--base-url=')) {
      opts.baseUrl = arg.slice('--base-url='.length);
    } else if (arg === '--base-url' && argv[i + 1]) {
      opts.baseUrl = argv[++i];
    } else if (arg.startsWith('--auth=')) {
      opts.auth = arg.slice('--auth='.length);
    } else if (arg === '--auth' && argv[i + 1]) {
      opts.auth = argv[++i];
    }
  }

  if (opts.mode !== 'probe' && opts.mode !== 'strict') {
    throw new Error(`Invalid --mode "${opts.mode}". Expected "probe" or "strict".`);
  }
  if (opts.auth !== 'quick-login' && opts.auth !== 'demo') {
    throw new Error(`Invalid --auth "${opts.auth}". Expected "quick-login" or "demo".`);
  }
  opts.baseUrl = opts.baseUrl.replace(/\/+$/, '');
  opts.outputDir = path.resolve(opts.outputDir);
  return opts;
}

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
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

async function ensureServerReachable(baseUrl) {
  const target = `${baseUrl}/games`;
  try {
    const res = await fetch(target, { method: 'GET' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${target}`);
    }
  } catch (err) {
    throw new Error(`Target server unreachable at ${target}: ${err.message}`);
  }
}

async function authenticateContext(page, baseUrl, authMode) {
  if (authMode === 'quick-login') {
    try {
      await page.goto(`${baseUrl}/login?redirect=%2Fgames`, {
        waitUntil: 'domcontentloaded',
        timeout: 15000,
      });
      const quickBtn = page.locator('[data-testid="quick-login-hoangngan@khongtunhi.com"]');
      await quickBtn.waitFor({ state: 'visible', timeout: 8000 });
      await quickBtn.click();
      await page.waitForSelector('[data-testid="game-hub-view"]', { timeout: 12000 });
      return { usedAuth: 'quick-login', demoMode: false };
    } catch (err) {
      console.warn(`[AUDIT] quick-login failed (${err.message}); falling back to ?demo=1`);
    }
  }

  await page.goto(`${baseUrl}/games?demo=1`, {
    waitUntil: 'domcontentloaded',
    timeout: 15000,
  });
  await page.waitForSelector('[data-testid="game-hub-view"]', { timeout: 12000 });
  return { usedAuth: 'demo', demoMode: true };
}

async function waitForImagesSettled(page, timeoutMs = 4000) {
  await page.evaluate(async (timeout) => {
    const imgs = Array.from(document.querySelectorAll('img'));
    await Promise.race([
      Promise.all(
        imgs.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
          });
        })
      ),
      new Promise((resolve) => setTimeout(resolve, timeout)),
    ]);
  }, timeoutMs);
}

async function checkBrokenImages(page) {
  return page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img'));
    const broken = [];
    let checked = 0;
    for (const img of imgs) {
      const cs = window.getComputedStyle(img);
      const rect = img.getBoundingClientRect();
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (rect.width === 0 && rect.height === 0 && !img.closest('[data-testid^="wc-picture-card-"]')) {
        continue;
      }
      checked += 1;
      if (!img.complete || img.naturalWidth === 0) {
        broken.push({
          src: img.currentSrc || img.getAttribute('src') || '',
          alt: img.getAttribute('alt') || '',
          complete: img.complete,
          naturalWidth: img.naturalWidth,
        });
      }
    }
    return { checkedCount: checked, brokenCount: broken.length, broken };
  });
}

async function checkHorizontalOverflow(page, activeRootSelector) {
  return page.evaluate((rootSel) => {
    const innerWidth = window.innerWidth;
    const html = document.documentElement;
    const body = document.body;
    const nativeDocScrollWidth = html.scrollWidth;
    const nativeBodyScrollWidth = body.scrollWidth;
    const htmlOverflowX = window.getComputedStyle(html).overflowX;
    const bodyOverflowX = window.getComputedStyle(body).overflowX;

    const prevHtmlOverflowX = html.style.overflowX;
    const prevBodyOverflowX = body.style.overflowX;
    let unmaskedDocScrollWidth = nativeDocScrollWidth;
    let unmaskedBodyScrollWidth = nativeBodyScrollWidth;

    try {
      html.style.overflowX = 'visible';
      body.style.overflowX = 'visible';
      void html.offsetWidth;
      unmaskedDocScrollWidth = html.scrollWidth;
      unmaskedBodyScrollWidth = body.scrollWidth;
    } finally {
      html.style.overflowX = prevHtmlOverflowX;
      body.style.overflowX = prevBodyOverflowX;
      void html.offsetWidth;
    }

    const intentionalScrollSelector = '.overflow-x-auto, .overflow-x-scroll';
    const clippedStageSelectors = [
      '[data-testid="balloon-stage"]',
      '[data-testid="zombie-courtyard-battlefield"]',
      '[data-testid="memory-flip-grid"]',
    ];

    const isInsideIntentionalClipOrScroll = (el) => {
      let cur = el.parentElement;
      while (cur && cur !== body && cur !== html) {
        const cs = window.getComputedStyle(cur);
        if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') return true;
        if (
          clippedStageSelectors.some((sel) => cur.matches(sel)) &&
          (cs.overflow === 'hidden' || cs.overflowX === 'hidden')
        ) {
          return true;
        }
        cur = cur.parentElement;
      }
      return Boolean(el.closest(intentionalScrollSelector));
    };

    const protrudingElements = [];
    const scopeRoots = Array.from(
      document.querySelectorAll('header, main, [data-testid="mobile-bottom-nav"]')
    );
    const seen = new Set();
    for (const root of scopeRoots) {
      const nodes = [root, ...Array.from(root.querySelectorAll('*'))];
      for (const el of nodes) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (el.closest('[aria-hidden="true"]')) continue;
        const cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
        if (cs.pointerEvents === 'none' && el.closest('[data-testid^="cheering-mascot-"]')) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        if (isInsideIntentionalClipOrScroll(el)) continue;
        if (rect.right > innerWidth + 1 || rect.left < -1) {
          protrudingElements.push({
            tag: el.tagName.toLowerCase(),
            testId: el.getAttribute('data-testid') || null,
            className: String(el.className || '').slice(0, 80),
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            innerWidth,
          });
        }
      }
    }

    const clippedContainers = [];
    const containerSelectors = ['[data-testid="games-container"]', rootSel].filter(Boolean);
    for (const sel of containerSelectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      if (el.scrollWidth > el.clientWidth + 2) {
        clippedContainers.push({
          selector: sel,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
        });
      }
    }

    const overflowDetected =
      nativeDocScrollWidth > innerWidth ||
      unmaskedDocScrollWidth > innerWidth ||
      unmaskedBodyScrollWidth > innerWidth ||
      protrudingElements.length > 0 ||
      clippedContainers.length > 0;

    return {
      overflowDetected,
      innerWidth,
      htmlOverflowX,
      bodyOverflowX,
      nativeDocScrollWidth,
      unmaskedDocScrollWidth,
      unmaskedBodyScrollWidth,
      protrudingCount: protrudingElements.length,
      protrudingSample: protrudingElements.slice(0, 8),
      clippedContainers,
    };
  }, activeRootSelector);
}

async function checkChatbotOverlap(page) {
  const sampleAtScroll = async (scrollTargetY) =>
    page.evaluate(async (targetY) => {
      window.scrollTo(0, targetY);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const chatbotEl =
        document.querySelector('[data-testid="web-chatbot-launcher-btn"]') ||
        document.querySelector('[data-testid="web-chatbot-panel"]') ||
        document.querySelector(
          'button[aria-label*="Tư vấn KTN"], button[aria-label*="KTN Support"]'
        );

      if (!chatbotEl) {
        return { chatbotVisible: false, maxOverlapArea: 0, overlaps: [] };
      }
      const cStyle = window.getComputedStyle(chatbotEl);
      const cRect = chatbotEl.getBoundingClientRect();
      if (
        cStyle.display === 'none' ||
        cStyle.visibility === 'hidden' ||
        cStyle.opacity === '0' ||
        cRect.width <= 0 ||
        cRect.height <= 0
      ) {
        return { chatbotVisible: false, maxOverlapArea: 0, overlaps: [] };
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const targetSelectors = [
        '[data-testid="games-container"] button',
        '[data-testid="games-container"] a[href]',
        '[data-testid="games-container"] [role="button"]',
        '[data-testid="games-container"] input',
        '[data-testid="games-container"] select',
        '[data-testid^="game-mode-card-"]',
        '[data-testid^="high-score-"]',
        '[data-wc-cell="1"]:not([data-hidden="1"])',
        '[data-testid^="wc-picture-card-"]',
        '[data-testid^="cheering-mascot-"]',
        '[data-testid="mascot-cheer-duo"]',
        '[data-testid="arena-leaderboard-panel"] td',
        '[data-testid="arena-leaderboard-panel"] th',
        '[data-testid="arena-leaderboard-panel"] tr',
        '[data-testid="arena-leaderboard-panel"] > div.grid > div',
        '[data-testid="leaderboard-podium"] > div',
        '[data-testid="leaderboard-cohort-panel"] > div > div',
        '[data-testid="leaderboard-classcup-panel"] > div > div',
        '[data-testid="mobile-bottom-nav"]',
        '[data-testid="mobile-auto-install-banner"]',
      ];

      const seen = new Set();
      const overlaps = [];
      let maxOverlapArea = 0;

      for (const sel of targetSelectors) {
        for (const el of document.querySelectorAll(sel)) {
          if (seen.has(el)) continue;
          seen.add(el);
          if (el === chatbotEl || chatbotEl.contains(el) || el.contains(chatbotEl)) continue;
          if (el.closest('[data-testid="web-chatbot-panel"]')) continue;
          const es = window.getComputedStyle(el);
          if (es.display === 'none' || es.visibility === 'hidden' || es.opacity === '0') continue;
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;

          const ix = Math.max(0, Math.min(cRect.right, r.right) - Math.max(cRect.left, r.left));
          const iy = Math.max(0, Math.min(cRect.bottom, r.bottom) - Math.max(cRect.top, r.top));
          const area = Math.round(ix * iy);
          if (area > 1) {
            if (area > maxOverlapArea) maxOverlapArea = area;
            overlaps.push({
              scrollY: Math.round(window.scrollY),
              targetTag: el.tagName.toLowerCase(),
              targetTestId: el.getAttribute('data-testid') || null,
              targetText: (el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 48),
              overlapArea: area,
              chatbotRect: {
                left: Math.round(cRect.left),
                top: Math.round(cRect.top),
                right: Math.round(cRect.right),
                bottom: Math.round(cRect.bottom),
              },
              targetRect: {
                left: Math.round(r.left),
                top: Math.round(r.top),
                right: Math.round(r.right),
                bottom: Math.round(r.bottom),
              },
            });
          }
        }
      }

      return { chatbotVisible: true, maxOverlapArea, overlaps };
    }, scrollTargetY);

  const maxScroll = await page.evaluate(() =>
    Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
  );
  const scrollTargets = [0];
  if (maxScroll > 400) {
    scrollTargets.push(Math.round(maxScroll / 2));
  }
  if (maxScroll > 20) {
    scrollTargets.push(maxScroll);
  }

  const samples = [];
  for (const targetY of scrollTargets) {
    samples.push(await sampleAtScroll(targetY));
  }
  await page.evaluate(() => window.scrollTo(0, 0));

  const combined = samples.flatMap((s) => s.overlaps);
  const deduped = [];
  const seenKeys = new Set();
  for (const item of combined) {
    const key = `${item.targetTestId || item.targetTag}:${item.targetText}:${item.overlapArea}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    deduped.push(item);
  }

  return {
    chatbotVisible: samples.some((s) => s.chatbotVisible),
    maxOverlapArea: Math.max(0, ...samples.map((s) => s.maxOverlapArea)),
    overlapCount: deduped.length,
    overlaps: deduped.slice(0, 12),
  };
}

async function checkCheeringMascots(page, screenName) {
  const initial = await page.evaluate((nameMap) => {
    const duo = document.querySelector('[data-testid="mascot-cheer-duo"]');
    if (!duo) return { present: false };

    const mascots = Array.from(document.querySelectorAll('[data-testid^="cheering-mascot-"]'));
    const mascotReports = [];
    const renderedSides = {};

    for (const m of mascots) {
      const testId = m.getAttribute('data-testid') || '';
      const match = testId.match(/^cheering-mascot-(panda|dragon|rabbit)-(left|right)$/);
      const kind = match ? match[1] : null;
      const side = match ? match[2] : null;
      if (kind && side) renderedSides[side] = kind;

      const divEls = Array.from(m.querySelectorAll('div'));
      let articulatedDivCount = 0;
      for (const div of divEls) {
        const origin = div.style.transformOrigin || '';
        const willChange = window.getComputedStyle(div).willChange;
        if (/\d+(\.\d+)?%\s+\d+(\.\d+)?%/.test(origin) && willChange === 'transform') {
          articulatedDivCount += 1;
        }
      }

      const gEls = Array.from(m.querySelectorAll('svg g'));
      let legacyPxOriginGCount = 0;
      for (const g of gEls) {
        const origin = g.style.transformOrigin || '';
        if (origin.includes('px')) {
          legacyPxOriginGCount += 1;
        }
      }

      mascotReports.push({
        testId,
        kind,
        side,
        mood: m.getAttribute('data-mood') || null,
        articulatedDivCount,
        legacyPxOriginGCount,
      });
    }

    const captionEl = duo.querySelector('.flex-1 p') || duo.querySelector('p');
    const captionText = (captionEl?.textContent || '').trim().replace(/\s+/g, ' ');
    const hasGenericCompanion = captionText.includes('bạn đồng hành');

    const expectedNames = [];
    if (renderedSides.left && nameMap[renderedSides.left]) {
      expectedNames.push(nameMap[renderedSides.left]);
    }
    if (
      renderedSides.right &&
      nameMap[renderedSides.right] &&
      !expectedNames.includes(nameMap[renderedSides.right])
    ) {
      expectedNames.push(nameMap[renderedSides.right]);
    }

    return {
      present: true,
      mascotCount: mascotReports.length,
      mascots: mascotReports,
      renderedSides,
      expectedNames,
      captionText,
      hasGenericCompanion,
    };
  }, MASCOT_NAME_MAP);

  if (!initial.present) return initial;

  const sampleTransforms = () =>
    page.evaluate(() => {
      const duo = document.querySelector('[data-testid="mascot-cheer-duo"]');
      if (!duo) return [];
      const nodes = Array.from(
        duo.querySelectorAll('div.will-change-transform, div[style*="transform-origin"], svg g')
      );
      return nodes.map((el) => window.getComputedStyle(el).transform);
    });

  const t0 = await sampleTransforms();
  await page.waitForTimeout(240);
  const t1 = await sampleTransforms();
  const motionDetected = t0.some((val, idx) => val !== t1[idx]);

  const missingNamesOnGameScreen =
    screenName !== 'gamehub'
      ? initial.expectedNames.filter((name) => !initial.captionText.includes(name))
      : [];

  const rigViolations = [];
  if (initial.mascotCount === 0) {
    rigViolations.push('No cheering-mascot-* elements rendered');
  }
  for (const m of initial.mascots) {
    if (m.articulatedDivCount < 6) {
      rigViolations.push(
        `${m.testId} has ${m.articulatedDivCount} articulated <div> layers (<6 expected)`
      );
    }
    if (m.legacyPxOriginGCount > 0) {
      rigViolations.push(
        `${m.testId} uses ${m.legacyPxOriginGCount} legacy <g> pixel-origin pivots`
      );
    }
  }
  if (!motionDetected) {
    rigViolations.push('No rAF transform motion detected over 240ms');
  }
  if (initial.hasGenericCompanion) {
    rigViolations.push(`Hardcoded generic mascot caption detected: "${initial.captionText}"`);
  }
  if (missingNamesOnGameScreen.length > 0) {
    rigViolations.push(
      `Mascot caption "${initial.captionText}" missing rendered mascot name(s): ${missingNamesOnGameScreen.join(', ')}`
    );
  }

  return {
    ...initial,
    motionDetected,
    missingNamesOnGameScreen,
    rigViolations,
  };
}

async function analyzePngBufferSolidity(page, pngBuffer) {
  const dataUri = `data:image/png;base64,${pngBuffer.toString('base64')}`;
  return page.evaluate(
    (uri) =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          if (!w || !h) {
            resolve({ width: w, height: h, darkCount: 0, darkRatio: 0, solidity: 0, allFourCornersDark: false, isSolidBlackBox: true });
            return;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          const data = ctx.getImageData(0, 0, w, h).data;

          let darkCount = 0;
          let minX = w;
          let minY = h;
          let maxX = -1;
          let maxY = -1;

          const isDark = (x, y) => {
            if (x < 0 || y < 0 || x >= w || y >= h) return false;
            const i = (y * w + x) * 4;
            return data[i] < 75 && data[i + 1] < 75 && data[i + 2] < 75 && data[i + 3] > 128;
          };

          for (let y = 0; y < h; y += 1) {
            for (let x = 0; x < w; x += 1) {
              if (isDark(x, y)) {
                darkCount += 1;
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
              }
            }
          }

          const totalPixels = w * h;
          const darkRatio = darkCount / totalPixels;
          const bboxW = maxX >= minX ? maxX - minX + 1 : 0;
          const bboxH = maxY >= minY ? maxY - minY + 1 : 0;
          const solidity = bboxW > 0 && bboxH > 0 ? darkCount / (bboxW * bboxH) : 0;
          const allFourCornersDark =
            bboxW >= 6 &&
            bboxH >= 6 &&
            isDark(minX + 2, minY + 2) &&
            isDark(maxX - 2, minY + 2) &&
            isDark(minX + 2, maxY - 2) &&
            isDark(maxX - 2, maxY - 2);

          const isSolidBlackBox =
            darkCount === 0 ||
            darkRatio >= 0.82 ||
            (solidity >= 0.88 && allFourCornersDark && bboxH >= h * 0.7);

          resolve({
            width: w,
            height: h,
            darkCount,
            darkRatio: Number(darkRatio.toFixed(3)),
            bboxW,
            bboxH,
            solidity: Number(solidity.toFixed(3)),
            allFourCornersDark,
            isSolidBlackBox,
          });
        };
        img.onerror = () => reject(new Error('Failed to decode artwork PNG'));
        img.src = uri;
      }),
    dataUri
  );
}

async function inspectWordCrushCues(page, { checkTier5Silhouettes }) {
  const cardMeta = await page.evaluate(() => {
    const hanziRegex = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
    const cards = Array.from(document.querySelectorAll('[data-testid^="wc-picture-card-"]'));
    return cards.map((card, index) => {
      const testId = card.getAttribute('data-testid') || `card-${index}`;
      const found =
        Boolean(card.querySelector('svg.lucide-check, [data-wc-found="1"]')) ||
        /ring-emerald/.test(card.className);

      const truncatedLabels = [];
      for (const el of card.querySelectorAll('p, span')) {
        if (el.closest('button') || el.classList.contains('sr-only')) continue;
        const text = (el.textContent || '').trim();
        if (!text) continue;
        const cs = window.getComputedStyle(el);
        const hasEllipsisChars = text.includes('...') || text.includes('…');
        const clippedX =
          el.scrollWidth > el.clientWidth + 1 &&
          (cs.textOverflow === 'ellipsis' || cs.overflowX === 'hidden');
        const clippedY = el.scrollHeight > el.clientHeight + 1 && cs.overflowY === 'hidden';
        if (hasEllipsisChars || clippedX || clippedY) {
          truncatedLabels.push({
            text,
            hasEllipsisChars,
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            scrollHeight: el.scrollHeight,
            clientHeight: el.clientHeight,
          });
        }
      }

      const img = card.querySelector('img');
      const imgSrc = img ? img.currentSrc || img.getAttribute('src') || '' : '';
      const imgAlt = img ? img.getAttribute('alt') || '' : '';
      const rawCardText = (card.innerText || '').trim();
      const hanziLeakInText = !found && hanziRegex.test(rawCardText);
      const hanziLeakInAlt = !found && hanziRegex.test(imgAlt);
      const rawFlashcardCardImg = !found && imgSrc.includes('/flashcards/assets/images/cards/');

      return {
        testId,
        found,
        truncatedLabels,
        hanziLeakInText,
        hanziLeakInAlt,
        rawFlashcardCardImg,
        imgSrc,
      };
    });
  });

  const silhouetteAnalyses = [];
  if (checkTier5Silhouettes) {
    for (const c of cardMeta) {
      if (c.found) continue;
      const cardLoc = page.locator(`[data-testid="${c.testId}"]`);
      const artBox = cardLoc.locator('div.relative.flex').first();
      const artTarget = (await artBox.count()) > 0 ? artBox : cardLoc.locator('img, svg, canvas').first();
      if ((await artTarget.count()) === 0) {
        silhouetteAnalyses.push({ testId: c.testId, missingArtwork: true, isSolidBlackBox: true });
        continue;
      }
      const buf = await artTarget.screenshot({ type: 'png' });
      const stats = await analyzePngBufferSolidity(page, buf);
      silhouetteAnalyses.push({ testId: c.testId, ...stats });
    }
  }

  const truncatedCards = cardMeta.filter((c) => c.truncatedLabels.length > 0);
  const hanziLeaks = cardMeta.filter(
    (c) => c.hanziLeakInText || c.hanziLeakInAlt || c.rawFlashcardCardImg
  );
  const solidBlackSilhouettes = silhouetteAnalyses.filter((s) => s.isSolidBlackBox);

  return {
    cardCount: cardMeta.length,
    truncatedCount: truncatedCards.length,
    truncatedCards,
    hanziLeakCount: hanziLeaks.length,
    hanziLeaks,
    silhouetteAnalyses,
    solidBlackCount: solidBlackSilhouettes.length,
  };
}

async function attemptWordCrushHintDragSolve(page) {
  const hintBtn = page.locator('[data-testid="wordcrush-hint-btn"]');
  if ((await hintBtn.count()) === 0 || (await hintBtn.isDisabled())) {
    return { attempted: false, matched: false, reason: 'hint_button_unavailable' };
  }

  await hintBtn.click();
  await page.waitForTimeout(120);

  await page.evaluate(() => {
    const firstCell = document.querySelector('[data-wc-cell="1"]');
    const grid = firstCell?.parentElement;
    if (grid) {
      grid.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  });
  await page.waitForTimeout(100);

  const hintInfo = await page.evaluate(() => {
    const hinted = document.querySelector(
      '[data-wc-cell="1"].animate-pulse, [data-wc-cell="1"][data-hint="1"], [data-wc-cell="1"][data-hinted="1"]'
    );
    if (!hinted) return null;
    const allCells = Array.from(document.querySelectorAll('[data-wc-cell="1"]'));
    let maxRow = 0;
    let maxCol = 0;
    const coords = {};
    for (const cell of allCells) {
      const r = Number(cell.getAttribute('data-row'));
      const c = Number(cell.getAttribute('data-col'));
      if (r > maxRow) maxRow = r;
      if (c > maxCol) maxCol = c;
      const rect = cell.getBoundingClientRect();
      coords[`${r}:${c}`] = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        hidden: cell.getAttribute('data-hidden') === '1',
      };
    }
    return {
      r0: Number(hinted.getAttribute('data-row')),
      c0: Number(hinted.getAttribute('data-col')),
      size: Math.max(maxRow, maxCol) + 1,
      coords,
    };
  });

  if (!hintInfo) {
    return { attempted: false, matched: false, reason: 'hint_cell_not_found' };
  }

  const dirs = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
    [1, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
  ];

  const getLiveCellCenter = async (r, c) =>
    page.evaluate(
      ({ row, col }) => {
        const el = document.querySelector(
          `[data-wc-cell="1"][data-row="${row}"][data-col="${col}"]`
        );
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      },
      { row: r, col: c }
    );

  const clearActivePath = async () => {
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').includes('Bỏ chọn')
      );
      if (btn) btn.click();
    });
    await page.waitForTimeout(30);
  };

  let matched = false;
  let matchedWord = null;
  let solveMethod = null;

  for (const [dr, dc] of dirs) {
    const rayCoords = [];
    for (let k = 1; k < hintInfo.size; k += 1) {
      const r = hintInfo.r0 + dr * k;
      const c = hintInfo.c0 + dc * k;
      if (r < 0 || c < 0 || r >= hintInfo.size || c >= hintInfo.size) break;
      const cell = hintInfo.coords[`${r}:${c}`];
      if (!cell || cell.hidden) break;
      rayCoords.push({ r, c });
    }
    if (rayCoords.length === 0) continue;

    const liveOrigin = await getLiveCellCenter(hintInfo.r0, hintInfo.c0);
    if (!liveOrigin) break;
    await page.mouse.move(liveOrigin.x, liveOrigin.y);
    await page.mouse.down();

    let rayMatched = false;
    for (const rc of rayCoords) {
      const liveCell = await getLiveCellCenter(rc.r, rc.c);
      if (!liveCell) break;
      await page.mouse.move(liveCell.x, liveCell.y, { steps: 1 });
      await page.waitForTimeout(30);
      const ribbonMatch = await page.evaluate(() => {
        const formed = document.querySelector('[data-testid="wordcrush-formed-hanzi"]');
        const ribbonText = formed?.parentElement?.innerText || '';
        return ribbonText.includes('✓') ? ribbonText.trim() : null;
      });
      if (ribbonMatch) {
        rayMatched = true;
        matchedWord = ribbonMatch;
        await page.waitForTimeout(80);
        await page.mouse.up();
        break;
      }
    }

    if (rayMatched) {
      matched = true;
      solveMethod = 'pointer-drag';
      break;
    }

    // Return to origin before mouseup so length=1 does not trigger a wrong-word penalty
    const backOrigin = (await getLiveCellCenter(hintInfo.r0, hintInfo.c0)) || liveOrigin;
    await page.mouse.move(backOrigin.x, backOrigin.y, { steps: 1 });
    await page.waitForTimeout(40);
    await page.mouse.up();

    await clearActivePath();
  }

  // Deterministic tap-each-tile fallback if pointer-drag missed (e.g. mobile ribbon-wrap shift / onPointerLeave)
  if (!matched) {
    await page.mouse.up().catch(() => null);
    await clearActivePath();
    await page.evaluate(() => {
      const firstCell = document.querySelector('[data-wc-cell="1"]');
      const grid = firstCell?.parentElement;
      if (grid) {
        grid.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
    });
    await page.waitForTimeout(80);

    const useTouchTap = await page.evaluate(() => navigator.maxTouchPoints > 0).catch(() => false);
    const tapAt = async (x, y) => {
      if (useTouchTap) {
        await page.touchscreen.tap(x, y);
      } else {
        await page.mouse.click(x, y);
      }
    };

    const initialFoundCount = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-testid^="wc-picture-card-"]')).filter(
        (card) =>
          Boolean(card.querySelector('svg.lucide-check, [data-wc-found="1"]')) ||
          /ring-emerald/.test(card.className)
      ).length
    );

    for (const [dr, dc] of dirs) {
      const rayCoords = [];
      for (let k = 1; k < hintInfo.size; k += 1) {
        const r = hintInfo.r0 + dr * k;
        const c = hintInfo.c0 + dc * k;
        if (r < 0 || c < 0 || r >= hintInfo.size || c >= hintInfo.size) break;
        const cell = hintInfo.coords[`${r}:${c}`];
        if (!cell || cell.hidden) break;
        rayCoords.push({ r, c });
      }
      if (rayCoords.length === 0) continue;

      await clearActivePath();

      const liveOrigin = await getLiveCellCenter(hintInfo.r0, hintInfo.c0);
      if (!liveOrigin) break;
      await tapAt(liveOrigin.x, liveOrigin.y);
      await page.waitForTimeout(45);

      for (const rc of rayCoords) {
        const liveCell = await getLiveCellCenter(rc.r, rc.c);
        if (!liveCell) break;
        await tapAt(liveCell.x, liveCell.y);
        await page.waitForTimeout(45);

        const tapState = await page.evaluate((prevFound) => {
          const flashBanner = document.querySelector('[data-testid="wordcrush-toned-flash-banner"]');
          const foundNow = Array.from(
            document.querySelectorAll('[data-testid^="wc-picture-card-"]')
          ).filter(
            (card) =>
              Boolean(card.querySelector('svg.lucide-check, [data-wc-found="1"]')) ||
              /ring-emerald/.test(card.className)
          ).length;
          const formed = document.querySelector('[data-testid="wordcrush-formed-hanzi"]');
          const ribbonText = formed?.parentElement?.innerText || '';
          const hasRibbonCheck = ribbonText.includes('✓');
          const hasSubmitBtn = Boolean(
            document.querySelector('[data-testid="wordcrush-submit-path-btn"]')
          );
          return {
            autoSubmitted: Boolean(flashBanner) || foundNow > prevFound,
            flashText: flashBanner?.innerText?.trim() || null,
            hasRibbonCheck,
            hasSubmitBtn,
            ribbonText: ribbonText.trim(),
          };
        }, initialFoundCount);

        if (tapState.autoSubmitted) {
          matched = true;
          matchedWord = tapState.flashText || tapState.ribbonText || 'auto-submitted';
          solveMethod = 'tap-fallback';
          break;
        }
        if (tapState.hasRibbonCheck) {
          if (tapState.hasSubmitBtn) {
            await page
              .click('[data-testid="wordcrush-submit-path-btn"]', { timeout: 1000 })
              .catch(() => null);
            await page.waitForTimeout(80);
          }
          matched = true;
          matchedWord = tapState.ribbonText;
          solveMethod = 'tap-fallback';
          break;
        }
      }

      if (matched) break;

      await clearActivePath();
    }
  }

  if (!matched) {
    return { attempted: true, matched: false, reason: 'no_straight_ray_match' };
  }

  // Wait past the 920ms flashOverlay timeout to inspect persistent capsule state
  await page.waitForTimeout(1200);

  const postSolve = await page.evaluate(() => {
    const persistentPolylines = document.querySelectorAll(
      'svg[viewBox="0 0 100 100"] polyline, [data-wc-capsule="1"], [data-testid^="wc-capsule-"]'
    ).length;

    const tiles = Array.from(document.querySelectorAll('[data-wc-cell="1"]'));
    let blankHoleTiles = 0;
    for (const tile of tiles) {
      const hiddenAttr = tile.getAttribute('data-hidden') === '1';
      const opacityZero = window.getComputedStyle(tile).opacity === '0';
      if (hiddenAttr || opacityZero) {
        blankHoleTiles += 1;
      }
    }

    const foundCardCount = Array.from(
      document.querySelectorAll('[data-testid^="wc-picture-card-"]')
    ).filter(
      (card) =>
        Boolean(card.querySelector('svg.lucide-check, [data-wc-found="1"]')) ||
        /ring-emerald/.test(card.className)
    ).length;

    return { persistentPolylines, blankHoleTiles, foundCardCount };
  });

  return {
    attempted: true,
    matched: true,
    solveMethod,
    matchedWord,
    ...postSolve,
  };
}

async function checkLeaderboardState(page, expectedView) {
  return page.evaluate((view) => {
    const panel = document.querySelector('[data-testid="arena-leaderboard-panel"]');
    if (!panel) {
      return {
        present: false,
        violations: [`arena-leaderboard-panel not found at ${window.location.href}`],
      };
    }

    const cohortCount = panel.querySelectorAll('[data-testid="leaderboard-cohort-panel"]').length;
    const classcupCount = panel.querySelectorAll('[data-testid="leaderboard-classcup-panel"]').length;
    const tables = Array.from(panel.querySelectorAll('table')).filter((t) => !t.closest('[role="dialog"]'));
    const tableCount = tables.length;

    let podiumCount = panel.querySelectorAll('[data-testid="leaderboard-podium"]').length;
    if (podiumCount === 0) {
      for (const grid of panel.querySelectorAll('div.grid')) {
        if (grid.closest('[role="dialog"], table, [data-testid="leaderboard-cohort-panel"], [data-testid="leaderboard-classcup-panel"]')) {
          continue;
        }
        const txt = grid.innerText || '';
        if (txt.includes('#1') && txt.includes('#2') && txt.includes('AP')) {
          podiumCount += 1;
        }
      }
    }

    const rowCount = tables[0] ? tables[0].querySelectorAll('tbody tr').length : 0;
    const violations = [];

    if (view === 'full') {
      if (cohortCount !== 0) violations.push(`Expected 0 cohort panels in full view, found ${cohortCount}`);
      if (classcupCount !== 0) violations.push(`Expected 0 classcup panels in full view, found ${classcupCount}`);
      if (tableCount !== 1) violations.push(`Expected 1 rankings table in full view, found ${tableCount}`);
      if (rowCount >= 3 && podiumCount === 0) violations.push('Expected podium in full view with >=3 entries');
    } else if (view === 'cohort') {
      if (cohortCount !== 1) violations.push(`Expected 1 cohort panel in cohort view, found ${cohortCount}`);
      if (classcupCount !== 0) violations.push(`Expected 0 classcup panels in cohort view, found ${classcupCount}`);
      if (tableCount > 0) violations.push(`Duplicate full rankings table rendered inside cohort view (${tableCount})`);
      if (podiumCount > 0) violations.push(`Duplicate Top-3 podium rendered inside cohort view (${podiumCount})`);
    } else if (view === 'classcup') {
      if (classcupCount !== 1) violations.push(`Expected 1 classcup panel in classcup view, found ${classcupCount}`);
      if (cohortCount !== 0) violations.push(`Expected 0 cohort panels in classcup view, found ${cohortCount}`);
      if (tableCount > 0) violations.push(`Duplicate full rankings table rendered inside classcup view (${tableCount})`);
      if (podiumCount > 0) violations.push(`Duplicate Top-3 podium rendered inside classcup view (${podiumCount})`);
    }

    return {
      present: true,
      expectedView: view,
      cohortCount,
      classcupCount,
      tableCount,
      podiumCount,
      rowCount,
      violations,
    };
  }, expectedView);
}

async function runAudit() {
  const opts = parseCliArgs(process.argv.slice(2));
  fs.mkdirSync(opts.outputDir, { recursive: true });
  await ensureServerReachable(opts.baseUrl);

  const executablePath = resolveBrowserExecutable();
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const summary = {
    generatedAt: new Date().toISOString(),
    mode: opts.mode,
    baseUrl: opts.baseUrl,
    authRequested: opts.auth,
    outputDir: opts.outputDir,
    totals: {
      screensChecked: 0,
      consoleErrors: 0,
      pageErrors: 0,
      httpErrors: 0,
      brokenImages: 0,
      overflowScreens: 0,
      chatbotOverlapScreens: 0,
      totalViolations: 0,
    },
    screens: [],
  };

  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: vp.hasTouch,
        isMobile: vp.isMobile,
      });
      await context.addInitScript(() => {
        try {
          for (const id of [
            'hoangngan@khongtunhi.com',
            'taphong2002@gmail.com',
            'taphong2002vip@gmail.com',
            'guest',
          ]) {
            window.localStorage.setItem(
              `ktn_student_intro_v1:${id}`,
              JSON.stringify({ version: 1, acknowledged: true, acknowledgedAt: '2026-12-01T00:00:00.000Z' })
            );
          }
        } catch {}
      });
      const page = await context.newPage();

      let currentTag = `${vp.name}:init`;
      const screenBuckets = new Map();
      const ensureBucket = (tag) => {
        if (!screenBuckets.has(tag)) {
          screenBuckets.set(tag, { consoleErrors: [], pageErrors: [], httpErrors: [] });
        }
        return screenBuckets.get(tag);
      };

      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          ensureBucket(currentTag).consoleErrors.push(msg.text());
        }
      });
      page.on('pageerror', (err) => {
        ensureBucket(currentTag).pageErrors.push(String(err));
      });
      page.on('response', (res) => {
        if (res.status() >= 400) {
          ensureBucket(currentTag).httpErrors.push({
            status: res.status(),
            url: res.url(),
          });
        }
      });

      const authInfo = await authenticateContext(page, opts.baseUrl, opts.auth);
      const demoParam = authInfo.demoMode ? 'demo=1' : '';
      const qDemo = demoParam ? `?${demoParam}` : '';
      const ampDemo = demoParam ? `&${demoParam}` : '';

      const screens = [
        {
          name: 'gamehub',
          rootSelector: '[data-testid="game-hub-view"]',
          navigate: async () => {
            await page.goto(`${opts.baseUrl}/games${qDemo}`, { waitUntil: 'domcontentloaded' });
            await page.waitForSelector('[data-testid="game-hub-view"]', { timeout: 12000 });
            await page.waitForTimeout(350);
          },
        },
        {
          name: 'memory_flip',
          rootSelector: '[data-testid="memory-flip-game"]',
          navigate: async () => {
            await page.goto(`${opts.baseUrl}/games?game=memory-flip&level=hsk1&tier=2${ampDemo}`, {
              waitUntil: 'domcontentloaded',
            });
            await page.waitForSelector('[data-testid="memory-flip-game"]', { timeout: 12000 });
            await page.waitForTimeout(350);
          },
        },
        {
          name: 'speed_blitz',
          rootSelector: '[data-testid="speed-blitz-game"]',
          navigate: async () => {
            await page.goto(`${opts.baseUrl}/games?game=speed-blitz&level=hsk1&tier=2${ampDemo}`, {
              waitUntil: 'domcontentloaded',
            });
            await page.waitForSelector('[data-testid="speed-blitz-game"]', { timeout: 12000 });
            await page.waitForTimeout(350);
          },
        },
        {
          name: 'balloon_pop',
          rootSelector: '[data-testid="balloon-pop-game"]',
          navigate: async () => {
            await page.goto(`${opts.baseUrl}/games?game=balloon-pop&level=hsk1&tier=2${ampDemo}`, {
              waitUntil: 'domcontentloaded',
            });
            await page.waitForSelector('[data-testid="balloon-pop-game"]', { timeout: 12000 });
            await page.waitForTimeout(500);
          },
        },
        {
          name: 'zombie_defender',
          rootSelector: '[data-testid="zombie-defender-game"]',
          navigate: async () => {
            await page.goto(
              `${opts.baseUrl}/games?game=zombie-defender&level=hsk1&tier=2${ampDemo}`,
              { waitUntil: 'domcontentloaded' }
            );
            await page.waitForSelector('[data-testid="zombie-defender-game"]', { timeout: 12000 });
            await page.waitForTimeout(500);
          },
        },
        {
          name: 'wordcrush_solo_tier2',
          rootSelector: '[data-testid="games-container"]',
          navigate: async () => {
            await page.goto(
              `${opts.baseUrl}/games?game=wordcrush-solo&level=hsk1&tier=2${ampDemo}`,
              { waitUntil: 'domcontentloaded' }
            );
            await page.waitForSelector('[data-testid^="wc-picture-card-"]', { timeout: 12000 });
            const initialIds = await page.evaluate(() =>
              Array.from(document.querySelectorAll('[data-testid^="wc-picture-card-"]'))
                .map((el) => el.getAttribute('data-testid'))
                .join('|')
            );
            if (!/wc-picture-card-(lo|fc-)/.test(initialIds)) {
              await page
                .waitForFunction(
                  (prev) => {
                    const now = Array.from(
                      document.querySelectorAll('[data-testid^="wc-picture-card-"]')
                    )
                      .map((el) => el.getAttribute('data-testid'))
                      .join('|');
                    return now.length > 0 && now !== prev;
                  },
                  initialIds,
                  { timeout: 5000 }
                )
                .catch(() => null);
            }
            await page.waitForTimeout(350);
          },
          extraChecks: async () => {
            const cues = await inspectWordCrushCues(page, { checkTier5Silhouettes: false });
            const solve = await attemptWordCrushHintDragSolve(page);
            return { wordCrushCues: cues, wordCrushSolve: solve };
          },
        },
        {
          name: 'wordcrush_solo_tier5',
          rootSelector: '[data-testid="games-container"]',
          navigate: async () => {
            await page.goto(
              `${opts.baseUrl}/games?game=wordcrush-solo&level=hsk1&tier=5${ampDemo}`,
              { waitUntil: 'domcontentloaded' }
            );
            await page.waitForSelector('[data-testid^="wc-picture-card-"]', { timeout: 12000 });
            const initialIds = await page.evaluate(() =>
              Array.from(document.querySelectorAll('[data-testid^="wc-picture-card-"]'))
                .map((el) => el.getAttribute('data-testid'))
                .join('|')
            );
            if (!/wc-picture-card-(lo|fc-)/.test(initialIds)) {
              await page
                .waitForFunction(
                  (prev) => {
                    const now = Array.from(
                      document.querySelectorAll('[data-testid^="wc-picture-card-"]')
                    )
                      .map((el) => el.getAttribute('data-testid'))
                      .join('|');
                    return now.length > 0 && now !== prev;
                  },
                  initialIds,
                  { timeout: 5000 }
                )
                .catch(() => null);
            }
            await page.waitForTimeout(350);
          },
          extraChecks: async () => {
            const cues = await inspectWordCrushCues(page, { checkTier5Silhouettes: true });
            const solve = await attemptWordCrushHintDragSolve(page);
            return { wordCrushCues: cues, wordCrushSolve: solve };
          },
        },
        {
          name: 'wordcrush_pvp_lobby',
          rootSelector: '[data-testid="wordcrush-pvp-lobby"]',
          navigate: async () => {
            await page.goto(`${opts.baseUrl}/games?tab=pvp&level=hsk1&tier=2${ampDemo}`, {
              waitUntil: 'domcontentloaded',
            });
            await page.waitForSelector('[data-testid="wordcrush-pvp-lobby"]', { timeout: 12000 });
            await page.waitForTimeout(350);
          },
        },
        {
          name: 'wordcrush_pvp_match',
          rootSelector: '[data-testid="pvp-live-arena"]',
          navigate: async () => {
            const quickBotBtn = page.locator('[data-testid="pvp-quick-bot-btn"]');
            if ((await quickBotBtn.count()) === 0) {
              await page.goto(`${opts.baseUrl}/games?tab=pvp&level=hsk1&tier=2${ampDemo}`, {
                waitUntil: 'domcontentloaded',
              });
              await page.waitForSelector('[data-testid="pvp-quick-bot-btn"]', { timeout: 12000 });
            }
            await quickBotBtn.click();
            const liveOrSearch = await Promise.race([
              page
                .waitForSelector('[data-testid="pvp-live-arena"]', { timeout: 8000 })
                .then(() => 'live'),
              page
                .waitForSelector('[data-testid="pvp-searching-panel"]', { timeout: 8000 })
                .then(() => 'searching'),
            ]);
            if (liveOrSearch === 'searching') {
              await page.click('[data-testid="pvp-instant-bot-btn"]');
              await page.waitForSelector('[data-testid="pvp-live-arena"]', { timeout: 8000 });
            }
            await page.waitForTimeout(500);
          },
        },
        {
          name: 'leaderboard_full',
          rootSelector: '[data-testid="arena-leaderboard-panel"]',
          navigate: async () => {
            await page.goto(`${opts.baseUrl}/games?tab=leaderboard${ampDemo}`, {
              waitUntil: 'domcontentloaded',
            });
            await page.waitForSelector('[data-testid="arena-leaderboard-panel"]', {
              timeout: 12000,
            });
            await page.click('[data-testid="lb-view-full"]');
            await page
              .waitForFunction(
                () =>
                  document.querySelectorAll('[data-testid="arena-leaderboard-panel"] tbody tr')
                    .length > 0,
                null,
                { timeout: 6000 }
              )
              .catch(() => null);
            await page.waitForTimeout(350);
          },
          extraChecks: async () => ({
            leaderboard: await checkLeaderboardState(page, 'full'),
          }),
        },
        {
          name: 'leaderboard_cohort',
          rootSelector: '[data-testid="arena-leaderboard-panel"]',
          navigate: async () => {
            await page.click('[data-testid="lb-view-cohort"]');
            await page.waitForSelector('[data-testid="leaderboard-cohort-panel"]', {
              timeout: 8000,
            });
            await page.waitForTimeout(250);
          },
          extraChecks: async () => ({
            leaderboard: await checkLeaderboardState(page, 'cohort'),
          }),
        },
        {
          name: 'leaderboard_classcup',
          rootSelector: '[data-testid="arena-leaderboard-panel"]',
          navigate: async () => {
            await page.click('[data-testid="lb-view-classcup"]');
            await page.waitForSelector('[data-testid="leaderboard-classcup-panel"]', {
              timeout: 8000,
            });
            await page.waitForTimeout(250);
          },
          extraChecks: async () => ({
            leaderboard: await checkLeaderboardState(page, 'classcup'),
          }),
        },
      ];

      for (const scr of screens) {
        currentTag = `${vp.name}:${scr.name}`;
        ensureBucket(currentTag);
        await scr.navigate();
        await waitForImagesSettled(page);

        const brokenImages = await checkBrokenImages(page);
        const horizontalOverflow = await checkHorizontalOverflow(page, scr.rootSelector);
        const chatbotOverlap = await checkChatbotOverlap(page);
        const mascots = await checkCheeringMascots(page, scr.name);
        const extra = scr.extraChecks ? await scr.extraChecks() : {};

        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(100);
        const screenshotName = `${vp.name}_${scr.name}.png`;
        const screenshotPath = path.join(opts.outputDir, screenshotName);
        await page.screenshot({ path: screenshotPath, fullPage: true });

        const net = ensureBucket(currentTag);
        const violations = [];

        if (net.consoleErrors.length > 0) {
          violations.push(`consoleErrors=${net.consoleErrors.length}`);
        }
        if (net.pageErrors.length > 0) {
          violations.push(`pageErrors=${net.pageErrors.length}`);
        }
        if (net.httpErrors.length > 0) {
          violations.push(`httpErrors=${net.httpErrors.length}`);
        }
        if (brokenImages.brokenCount > 0) {
          violations.push(`brokenImgs=${brokenImages.brokenCount}`);
        }
        if (horizontalOverflow.overflowDetected) {
          violations.push(
            `horizontalOverflow(unmasked=${horizontalOverflow.unmaskedDocScrollWidth}>${horizontalOverflow.innerWidth}, protruding=${horizontalOverflow.protrudingCount}, clipped=${horizontalOverflow.clippedContainers.length})`
          );
        }
        if (chatbotOverlap.overlapCount > 0) {
          violations.push(
            `chatbotOverlap(count=${chatbotOverlap.overlapCount}, maxArea=${chatbotOverlap.maxOverlapArea}px2)`
          );
        }
        if (mascots.present && mascots.rigViolations.length > 0) {
          violations.push(...mascots.rigViolations.map((v) => `mascot: ${v}`));
        }
        if (extra.wordCrushCues) {
          const wc = extra.wordCrushCues;
          if (wc.truncatedCount > 0) {
            violations.push(`wordcrush: truncatedLabels=${wc.truncatedCount}`);
          }
          if (wc.hanziLeakCount > 0) {
            violations.push(`wordcrush: hanziLeaks=${wc.hanziLeakCount}`);
          }
          if (scr.name === 'wordcrush_solo_tier5' && wc.solidBlackCount > 0) {
            violations.push(`wordcrush_tier5: solidBlackSilhouettes=${wc.solidBlackCount}`);
          }
        }
        if (extra.wordCrushSolve) {
          const sv = extra.wordCrushSolve;
          if (scr.name === 'wordcrush_solo_tier2') {
            if (!sv.matched) {
              violations.push(`wordcrush_tier2: dragSolveFailed(${sv.reason})`);
            } else {
              if (sv.persistentPolylines < 1) {
                violations.push('wordcrush_tier2: persistentPolylines===0 after solve');
              }
              if (sv.blankHoleTiles > 0) {
                violations.push(`wordcrush_tier2: blankHoleTiles=${sv.blankHoleTiles}`);
              }
              if (sv.foundCardCount < 1) {
                violations.push('wordcrush_tier2: foundCardCount===0');
              }
            }
          } else if (scr.name === 'wordcrush_solo_tier5' && sv.matched) {
            if (sv.persistentPolylines < 1) {
              violations.push('wordcrush_tier5: persistentPolylines===0 after solve');
            }
            if (sv.blankHoleTiles > 0) {
              violations.push(`wordcrush_tier5: blankHoleTiles=${sv.blankHoleTiles}`);
            }
          }
        }
        if (
          extra.leaderboard &&
          Array.isArray(extra.leaderboard.violations) &&
          extra.leaderboard.violations.length > 0
        ) {
          violations.push(...extra.leaderboard.violations.map((v) => `leaderboard: ${v}`));
        }

        summary.totals.screensChecked += 1;
        summary.totals.consoleErrors += net.consoleErrors.length;
        summary.totals.pageErrors += net.pageErrors.length;
        summary.totals.httpErrors += net.httpErrors.length;
        summary.totals.brokenImages += brokenImages.brokenCount;
        if (horizontalOverflow.overflowDetected) summary.totals.overflowScreens += 1;
        if (chatbotOverlap.overlapCount > 0) summary.totals.chatbotOverlapScreens += 1;
        summary.totals.totalViolations += violations.length;

        const record = {
          viewport: vp.name,
          width: vp.width,
          height: vp.height,
          screen: scr.name,
          screenshot: screenshotPath,
          consoleErrors: net.consoleErrors,
          pageErrors: net.pageErrors,
          httpErrors: net.httpErrors,
          brokenImages,
          horizontalOverflow,
          chatbotOverlap,
          mascots,
          ...extra,
          violations,
          passed: violations.length === 0,
        };
        summary.screens.push(record);

        const badge = violations.length === 0 ? 'PASS' : 'FINDING';
        console.log(
          `[AUDIT][${vp.name}][${scr.name}] ${badge} — violations=${violations.length}${
            violations.length ? ` | ${violations.join('; ')}` : ''
          }`
        );
      }

      await context.close();
    }
  } finally {
    await browser.close();
  }

  const summaryPath = path.join(opts.outputDir, 'audit_summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2), 'utf8');
  console.log(`\n[AUDIT] Summary written to ${summaryPath}`);
  console.log(
    `[AUDIT] Totals: screens=${summary.totals.screensChecked}, violations=${summary.totals.totalViolations}, consoleErrors=${summary.totals.consoleErrors}, pageErrors=${summary.totals.pageErrors}, httpErrors=${summary.totals.httpErrors}, brokenImages=${summary.totals.brokenImages}, overflowScreens=${summary.totals.overflowScreens}, chatbotOverlapScreens=${summary.totals.chatbotOverlapScreens}`
  );

  if (opts.mode === 'strict' && summary.totals.totalViolations > 0) {
    console.error('[AUDIT] STRICT MODE FAILED: violations detected.');
    process.exitCode = 1;
  }
}

runAudit().catch((err) => {
  console.error('[AUDIT] FATAL ERROR:', err);
  process.exit(1);
});
