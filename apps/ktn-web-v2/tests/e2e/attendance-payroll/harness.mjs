/**
 * Opaque-Box E2E Test Harness for KTN Attendance & Payroll Suite
 *
 * Strictly opaque-box:
 *   - Boots Vite in-process (port: 0, host: '127.0.0.1') with embedded local Worker middleware.
 *   - Interacts ONLY via public HTTP APIs, Playwright browser DOM, file downloads, and disk docs.
 *   - NEVER imports teacher-attendance-worker.mjs, teacherAttendanceExport.ts, scheduleCalendarUtils.ts,
 *     or local-worker-middleware.mjs internals.
 *   - NEVER stubs/mocks /api/ktn/* responses with page.route().
 */

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, request as playwrightRequest } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SUITE_DIR = __dirname;
export const APP_ROOT = path.resolve(__dirname, '../../..');
export const REPO_ROOT = path.resolve(APP_ROOT, '../..');
export const REPORT_PATH = path.join(SUITE_DIR, '.last-run-report.json');
export const FAILURE_SCREENSHOT_DIR = path.join(SUITE_DIR, '.failure-screenshots');

export const KTN_TEST_PASSWORD = 'Ktn@2026!';
export const KTN_CRON_SECRET = 'ktn-v2-local-hmac-secret-2026';
export const SESSION_STORAGE_KEY = 'ktn_sll_persistent_auth_v2';

export function assert(condition, message) {
  if (!condition) {
    throw new Error(message || 'Assertion failed');
  }
}

export function normalizeVietnameseText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9@._+\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveBrowserExecutable() {
  try {
    const pwPath = chromium.executablePath();
    if (pwPath && fs.existsSync(pwPath)) {
      return pwPath;
    }
  } catch {
    // fallback below
  }

  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

async function allocateEphemeralPort() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const port = await new Promise((resolve, reject) => {
      const srv = net.createServer();
      srv.unref();
      srv.on('error', reject);
      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address();
        const p = typeof addr === 'object' && addr ? addr.port : 0;
        srv.close(() => resolve(p));
      });
    });
    if (port && port !== 5173) return port;
  }
  throw new Error('Failed to allocate isolated ephemeral port != 5173');
}

export async function startIsolatedServer() {
  const ephemeralPort = await allocateEphemeralPort();
  const viteServer = await createServer({
    root: APP_ROOT,
    configFile: path.join(APP_ROOT, 'vite.config.ts'),
    server: { port: ephemeralPort, strictPort: true, host: '127.0.0.1' },
    logLevel: 'error',
  });
  await viteServer.listen();
  const address = viteServer.httpServer.address();
  const port = typeof address === 'object' && address ? address.port : ephemeralPort;
  assert(port > 0 && port !== 5173, `Vite isolated server bound invalid port: ${port}`);
  const baseUrl = `http://127.0.0.1:${port}`;
  return { viteServer, baseUrl, port };
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(resolve, ms)),
  ]);
}

export async function stopIsolatedServer(viteServer) {
  if (viteServer) {
    try {
      viteServer.httpServer?.closeAllConnections?.();
    } catch {
      // ignore
    }
    await withTimeout(viteServer.close().catch(() => null), 4000);
  }
}

export async function launchTestBrowser() {
  const executablePath = resolveBrowserExecutable();
  return await chromium.launch({
    headless: true,
    executablePath,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
    ],
  });
}

/**
 * Runs a callback with a freshly booted isolated Vite + LocalWorker server,
 * Playwright Chromium browser, and Playwright APIRequestContext.
 * Cleans up everything in `finally` AND on SIGINT/SIGTERM.
 */
export async function withIsolatedRuntime(fn) {
  let viteServer = null;
  let browser = null;
  let apiContext = null;
  let cleanedUp = false;

  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;
    await withTimeout(apiContext?.dispose().catch(() => null), 3000);
    await withTimeout(browser?.close().catch(() => null), 5000);
    await stopIsolatedServer(viteServer).catch(() => null);
  };

  const onSignal = async (signal) => {
    await cleanup();
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };

  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  try {
    const started = await startIsolatedServer();
    viteServer = started.viteServer;
    browser = await launchTestBrowser();
    apiContext = await playwrightRequest.newContext({
      baseURL: started.baseUrl,
    });
    return await fn({
      baseUrl: started.baseUrl,
      port: started.port,
      browser,
      apiContext,
      viteServer,
    });
  } finally {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    await cleanup();
  }
}

export async function createDesktopContext(browser, extra = {}) {
  return await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    userAgent: 'KTN-AttendancePayroll-E2E-Desktop/1.0',
    ...extra,
  });
}

export async function createMobileContext(browser, extra = {}) {
  return await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    acceptDownloads: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KTN-E2E-Mobile/1.0',
    ...extra,
  });
}

export async function createViewportContext(browser, width, height, extra = {}) {
  const isTouch = width <= 768;
  return await browser.newContext({
    viewport: { width, height },
    hasTouch: isTouch,
    isMobile: width <= 480,
    acceptDownloads: true,
    ...extra,
  });
}

export async function apiCall(apiContext, baseUrl, endpoint, options = {}) {
  const url = endpoint.startsWith('http') ? endpoint : `${baseUrl}${endpoint}`;
  const method = (options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  let data = options.body;
  if (data !== undefined && data !== null && typeof data === 'object' && !Buffer.isBuffer(data)) {
    if (!headers['Content-Type'] && !headers['content-type']) {
      headers['Content-Type'] = 'application/json';
    }
    data = JSON.stringify(data);
  }
  const res = await apiContext.fetch(url, {
    method,
    headers,
    data,
    timeout: options.timeoutMs || 20000,
    failOnStatusCode: false,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return {
    status: res.status(),
    ok: res.ok(),
    headers: res.headers(),
    json,
    text,
  };
}

export async function apiLogin(apiContext, baseUrl, email, password = KTN_TEST_PASSWORD) {
  const res = await apiCall(apiContext, baseUrl, '/api/ktn/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert(
    res.ok && res.json?.token,
    `apiLogin failed for ${email}: status=${res.status} body=${res.text}`
  );
  return {
    token: res.json.token,
    user: res.json.user || res.json.session || res.json,
    raw: res.json,
  };
}

/**
 * Only for negative RBAC tests (forged/expired/wrong-role tokens).
 */
export async function signTestSessionToken(payload, secret = KTN_CRON_SECRET) {
  const jti = payload.jti || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const data = {
    ...payload,
    jti,
    iat: payload.iat ?? Date.now(),
    exp: payload.exp ?? Date.now() + 30 * 86400 * 1000,
  };
  const bodyB64 = Buffer.from(JSON.stringify(data)).toString('base64url');
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(bodyB64));
  const sigB64 = Buffer.from(sigBuf).toString('base64url');
  return `${bodyB64}.${sigB64}`;
}

export async function uiLogin(page, baseUrl, email, password = KTN_TEST_PASSWORD) {
  await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' });
  const emailInput = page.locator('[data-testid="login-email-input"]');
  await emailInput.waitFor({ state: 'visible', timeout: 15000 });
  await emailInput.fill(email);
  await page.locator('[data-testid="login-password-input"]').fill(password);
  await page.locator('[data-testid="login-submit-btn"]').click();
  await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15000 });
  const stored = await page.evaluate((key) => window.localStorage.getItem(key), SESSION_STORAGE_KEY);
  assert(Boolean(stored), `Expected persisted auth in localStorage[${SESSION_STORAGE_KEY}] after login`);
  return page;
}

export async function triggerCompletionCron(apiContext, baseUrl, options = {}) {
  const body = {
    ...(options.nowMs !== undefined ? { nowMs: options.nowMs } : {}),
    ...(options.nowIso ? { nowIso: options.nowIso } : {}),
    ...(options.classCode ? { classCode: options.classCode } : {}),
    ...(options.dryRun !== undefined ? { dryRun: options.dryRun } : {}),
  };
  const headers = options.token
    ? { Authorization: `Bearer ${options.token}` }
    : { 'X-KTN-Cron-Secret': KTN_CRON_SECRET };

  const primary = await apiCall(apiContext, baseUrl, '/api/ktn/schedule/run-reminders', {
    method: 'POST',
    headers,
    body,
  });

  // If M1 exposes a separate completion reminder endpoint and /run-reminders did not report completionReminders, probe it.
  if (
    primary.json?.completionReminders === undefined &&
    primary.json?.completionRemindersDispatched === undefined
  ) {
    const dedicated = await apiCall(
      apiContext,
      baseUrl,
      '/api/ktn/teacher/run-completion-reminders',
      {
        method: 'POST',
        headers,
        body,
      }
    );
    if (dedicated.status !== 404) {
      return { primary, dedicated, effective: dedicated };
    }
  }
  return { primary, dedicated: null, effective: primary };
}

export function attachPageErrorCollector(page) {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err?.stack || err?.message || err));
  });
  return {
    consoleErrors,
    pageErrors,
    assertClean(contextLabel = 'page') {
      assert(
        pageErrors.length === 0,
        `[${contextLabel}] Unhandled pageerror(s): ${pageErrors.join(' | ')}`
      );
      const nonNetworkNoise = consoleErrors.filter(
        (e) => !/favicon\.ico|ResizeObserver loop/i.test(e)
      );
      assert(
        nonNetworkNoise.length === 0,
        `[${contextLabel}] Console error(s): ${nonNetworkNoise.join(' | ')}`
      );
    },
  };
}

export async function assertZeroHorizontalOverflow(page, width, height, label = 'viewport') {
  if (width && height) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
  }
  const metrics = await page.evaluate(() => {
    const docEl = document.documentElement;
    const body = document.body;
    const docStyle = window.getComputedStyle(docEl);
    const bodyStyle = body ? window.getComputedStyle(body) : null;
    return {
      clientWidth: docEl.clientWidth,
      docScrollWidth: docEl.scrollWidth,
      bodyScrollWidth: body ? body.scrollWidth : 0,
      docOverflowX: docStyle.overflowX,
      bodyOverflowX: bodyStyle ? bodyStyle.overflowX : 'visible',
    };
  });
  const maxScroll = Math.max(metrics.docScrollWidth, metrics.bodyScrollWidth);
  assert(
    maxScroll <= metrics.clientWidth + 1,
    `[${label} ${width}x${height}] Horizontal overflow detected: scrollWidth=${maxScroll} > clientWidth=${metrics.clientWidth}`
  );
  return metrics;
}

export async function assertNoOverlayCollision(page, label = 'mobile-390x844') {
  const rects = await page.evaluate(() => {
    const selectors = [
      { name: 'toast', sel: '[data-testid="toast-item"], [data-testid="toast-viewport"]' },
      { name: 'alertBanner', sel: '[data-testid="teacher-completion-alert-banner"]' },
      {
        name: 'installBanner',
        sel: '[data-testid="mobile-auto-install-banner"], [data-testid="install-app-banner"]',
      },
      {
        name: 'chatbotLauncher',
        sel: '[data-testid="web-chatbot-launcher-btn"], [data-testid="web-chatbot-launcher"], #ktn-chatbot-widget button',
      },
    ];
    const items = [];
    for (const s of selectors) {
      const nodes = Array.from(document.querySelectorAll(s.sel));
      for (const el of nodes) {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
          continue;
        }
        const r = el.getBoundingClientRect();
        if (r.width >= 4 && r.height >= 4) {
          items.push({
            name: s.name,
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
          });
        }
      }
    }
    return items;
  });

  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      if (a.name === b.name) continue;
      const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      assert(
        overlapX <= 2 || overlapY <= 2,
        `[${label}] Overlay collision between ${a.name} (${JSON.stringify(a)}) and ${b.name} (${JSON.stringify(b)})`
      );
    }
  }
  return rects;
}

export function assertZeroJargon(text, contextLabel = 'UI') {
  const src = String(text || '');
  const forbidden = [
    /\bAPI\b/i,
    /\bCSV\b/i,
    /\bC\s+S\s+V\b/i,
    /\bCRM\b/i,
    /\bLMS\b/i,
    /\bDB\b/i,
    /\bwebhook\b/i,
    /\bKPI\b/i,
    /\bSKU\b/i,
    /\bCTA\b/i,
    /\bpayload\b/i,
    /\bJSON\b/i,
    /\bSQL\b/i,
    /\[AI\]/i,
    /\[Kịch bản\]/i,
    /-test\b/i,
  ];
  for (const rx of forbidden) {
    const m = src.match(rx);
    assert(!m, `[${contextLabel}] Forbidden technical jargon detected: "${m?.[0]}"`);
  }
}

export function assertZeroTestDataLeak(text, contextLabel = 'Deliverable') {
  const src = String(text || '');
  const forbidden = [
    /\be2e\.[a-z0-9._-]+/i,
    /so-lien-lac-test/i,
    /-test\b/i,
    /Ktn@2026!/,
  ];
  for (const rx of forbidden) {
    const m = src.match(rx);
    assert(!m, `[${contextLabel}] Forbidden test-data leak detected: "${m?.[0]}"`);
  }
}

/**
 * Independent RFC-4180 UTF-8 BOM CSV parser.
 * Does NOT share any code with apps/ktn-web-v2/src/features/admin/utils/teacherAttendanceExport.ts.
 */
export function parseBomCsv(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  const contentBuf = hasBom ? buf.subarray(3) : buf;
  const rawText = contentBuf.toString('utf8');
  const hasMojibake = rawText.includes('\uFFFD');
  const hasCrlf = rawText.includes('\r\n');

  const rows = [];
  const parseErrors = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;
  let fieldJustClosedQuote = false;
  let bareLfOutsideQuotes = 0;

  for (let i = 0; i < rawText.length; i++) {
    const ch = rawText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (rawText[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
          fieldJustClosedQuote = true;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      if (currentField.length > 0 || fieldJustClosedQuote) {
        parseErrors.push(`Unexpected quote inside unquoted/closed field at index ${i}`);
      }
      inQuotes = true;
      fieldJustClosedQuote = false;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
      fieldJustClosedQuote = false;
    } else if (ch === '\r' && rawText[i + 1] === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      fieldJustClosedQuote = false;
      i++;
    } else if (ch === '\n') {
      bareLfOutsideQuotes++;
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      fieldJustClosedQuote = false;
    } else {
      if (fieldJustClosedQuote) {
        parseErrors.push(`Unexpected character "${ch}" after closing quote at index ${i}`);
        fieldJustClosedQuote = false;
      }
      currentField += ch;
    }
  }
  if (inQuotes) {
    parseErrors.push('Unclosed trailing quote at EOF');
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return {
    hasBom,
    hasMojibake,
    hasCrlf,
    hasOnlyCrlfLineBreaks: bareLfOutsideQuotes === 0 && hasCrlf,
    hasParseError: parseErrors.length > 0,
    parseErrors,
    rawText,
    rows,
  };
}

/**
 * Extracts Summary and Itemized Detail sections from a parsed KTN Monthly Attendance CSV.
 */
export function extractAttendanceCsvSections(parsedCsv) {
  const rows = parsedCsv.rows || [];
  let summaryHeaderIdx = -1;
  let detailHeaderIdx = -1;

  for (let i = 0; i < rows.length; i++) {
    const normCells = rows[i].map((c) => normalizeVietnameseText(c));
    const joined = normCells.join(' | ');
    const looksLikeSummaryHeader =
      (joined.includes('giao vien') || joined.includes('email')) &&
      (joined.includes('tinh cong') || joined.includes('da hoan thanh')) &&
      (joined.includes('chua hoan thanh') || joined.includes('khong tinh')) &&
      !joined.includes('ngay hoc') &&
      !joined.includes('ly do');
    const looksLikeDetailHeader =
      (joined.includes('lop') || joined.includes('ma lop')) &&
      (joined.includes('ngay') || joined.includes('buoi')) &&
      (joined.includes('tinh cong') || joined.includes('trang thai'));

    if (summaryHeaderIdx === -1 && looksLikeSummaryHeader) {
      summaryHeaderIdx = i;
    } else if (detailHeaderIdx === -1 && looksLikeDetailHeader) {
      detailHeaderIdx = i;
    }
    if (summaryHeaderIdx !== -1 && detailHeaderIdx !== -1) {
      break;
    }
  }

  const readTableFrom = (headerIdx, stopIdx) => {
    if (headerIdx === -1) return { headers: [], records: [] };
    const headers = rows[headerIdx].map((h) => h.trim());
    const records = [];
    for (let r = headerIdx + 1; r < stopIdx; r++) {
      const row = rows[r];
      if (!row || row.every((c) => String(c || '').trim() === '')) break;
      const firstNorm = normalizeVietnameseText(row[0]);
      if (firstNorm.startsWith('bang ') || firstNorm.startsWith('chi tiet')) break;
      const obj = {};
      for (let c = 0; c < headers.length; c++) {
        obj[headers[c]] = row[c] !== undefined ? row[c] : '';
      }
      obj.__cells = row;
      records.push(obj);
    }
    return { headers, records };
  };

  const summaryTable = readTableFrom(
    summaryHeaderIdx,
    detailHeaderIdx !== -1 ? detailHeaderIdx : rows.length
  );
  const detailTable = readTableFrom(detailHeaderIdx, rows.length);

  return {
    summaryHeaderIdx,
    detailHeaderIdx,
    summaryHeaders: summaryTable.headers,
    summaryRows: summaryTable.records,
    detailHeaders: detailTable.headers,
    detailRows: detailTable.records,
  };
}

export function isFormulaInjectionNeutralized(cellValue) {
  const s = String(cellValue ?? '');
  if (!s) return true;
  if (s.startsWith("'")) return true;
  return !/^[=+\-@\t\r]/.test(s);
}

export function findSummaryCsvColumnIndices(headers = []) {
  const norm = headers.map((h) => normalizeVietnameseText(h));
  const find = (pred) => norm.findIndex(pred);
  return {
    teacherCodeIdx: find((h) => h.includes('ma gv') || h.includes('ma giao vien') || h === 'ma'),
    phoneIdx: find((h) => h.includes('sdt') || h.includes('so dien thoai') || h.includes('dien thoai')),
    scheduledIdx: find((h) => h.includes('theo lich') || h.includes('da qua')),
    countedIdx: find(
      (h) =>
        (h.includes('da hoan thanh') || h.includes('tinh cong') || h.includes('da day')) &&
        !h.includes('chua') &&
        !h.includes('khong') &&
        !h.includes('huy') &&
        !h.includes('buoi hoan')
    ),
    uncompletedIdx: find((h) => h.includes('chua hoan thanh') || h.includes('chua xac nhan')),
    postponedIdx: find(
      (h) =>
        (h.includes('buoi hoan') || h.includes('huy') || h.includes('tam hoan')) &&
        !h.includes('hoan thanh')
    ),
  };
}

export function findDetailCsvColumnIndices(headers = []) {
  const norm = headers.map((h) => normalizeVietnameseText(h));
  const find = (pred) => norm.findIndex(pred);
  return {
    classCodeIdx: find((h) => h.includes('lop') || h.includes('ma lop')),
    dateIdx: find((h) => h.includes('ngay')),
    payrollFlagIdx: find(
      (h) => h.includes('tinh cong') && !h.includes('ly do') && !h.includes('khong tinh')
    ),
    countedValueIdx: find((h) => h.includes('gia tri') || h.includes('so cong')),
    statusIdx: find((h) => h.includes('trang thai')),
    reasonIdx: find((h) => h.includes('ly do') || h.includes('ghi chu')),
  };
}

export async function getWebTableColumnIndices(page, tableScopeSelector = '[data-testid="teacher-monthly-attendance-panel"] table') {
  const scoped = page.locator(tableScopeSelector);
  const table = (await scoped.count()) > 0 ? scoped.first() : page.locator('table').first();
  const headers = await table.locator('thead th').allInnerTexts();
  return findSummaryCsvColumnIndices(headers);
}

/**
 * Navigates TeacherHome calendar to the ISO week containing `targetDateStr` (YYYY-MM-DD in Asia/Ho_Chi_Minh),
 * clicking prev/next week buttons as needed, and on mobile (390x844) selects the matching day pill inside
 * `[data-testid="teacher-calendar-mobile-agenda"]`.
 */
export async function navigateTeacherCalendarToDate(page, targetDateStr, { mobile = false } = {}) {
  const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
  const nowVn = new Date(Date.now() + VN_OFFSET_MS);
  const curDow = nowVn.getUTCDay();
  const curDeltaToMon = curDow === 0 ? -6 : 1 - curDow;
  const curMondayMs =
    Date.UTC(nowVn.getUTCFullYear(), nowVn.getUTCMonth(), nowVn.getUTCDate()) +
    curDeltaToMon * 86400 * 1000;

  const [ty, tm, td] = String(targetDateStr).split('-').map(Number);
  const targetMidnightMs = Date.UTC(ty, tm - 1, td);
  const tDow = new Date(targetMidnightMs).getUTCDay();
  const tDeltaToMon = tDow === 0 ? -6 : 1 - tDow;
  const targetMondayMs = targetMidnightMs + tDeltaToMon * 86400 * 1000;
  const weeksBack = Math.round((curMondayMs - targetMondayMs) / (7 * 86400 * 1000));

  await page.waitForSelector('[data-testid="teacher-home"]', { timeout: 15000 });
  const containerSel = mobile
    ? '[data-testid="teacher-calendar-mobile-agenda"]'
    : '[data-testid="teacher-calendar-week-grid"]';
  await page.waitForSelector(containerSel, { timeout: 15000 });

  const todayBtn = page.locator('[data-testid="calendar-today-btn"]');
  if ((await todayBtn.count()) > 0) {
    await todayBtn.first().click();
    await page.waitForTimeout(150);
  }

  if (weeksBack > 0) {
    const prevBtn = page.locator('[data-testid="calendar-prev-week-btn"]');
    await prevBtn.waitFor({ state: 'visible', timeout: 10000 });
    for (let i = 0; i < weeksBack; i++) {
      await prevBtn.click();
      await page.waitForTimeout(150);
    }
  } else if (weeksBack < 0) {
    const nextBtn = page.locator('[data-testid="calendar-next-week-btn"]');
    await nextBtn.waitFor({ state: 'visible', timeout: 10000 });
    for (let i = 0; i < -weeksBack; i++) {
      await nextBtn.click();
      await page.waitForTimeout(150);
    }
  }

  if (mobile) {
    const agenda = page.locator('[data-testid="teacher-calendar-mobile-agenda"]');
    await agenda.waitFor({ state: 'visible', timeout: 10000 });
    const dd = String(targetDateStr).slice(8, 10);
    const dayGrid = agenda.locator('> div').first();
    const dayPill = dayGrid
      .locator('button')
      .filter({ has: page.locator('span').filter({ hasText: new RegExp(`^${dd}$`) }) })
      .first();
    assert(
      (await dayPill.count()) > 0,
      `Mobile day pill for ${targetDateStr} (day=${dd}) not found in teacher-calendar-mobile-agenda`
    );
    await dayPill.click();
    await page.waitForTimeout(200);
  }
}

export function parsePngHeader(filePath) {
  const buf = fs.readFileSync(filePath);
  const magicOk =
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;
  const ihdrOk = magicOk && buf.subarray(12, 16).toString('ascii') === 'IHDR';
  const width = ihdrOk ? buf.readUInt32BE(16) : 0;
  const height = ihdrOk ? buf.readUInt32BE(20) : 0;
  return {
    valid: magicOk && ihdrOk && width > 0 && height > 0,
    sizeBytes: buf.length,
    width,
    height,
  };
}

export async function captureFailureScreenshot(page, testId) {
  try {
    if (!page || page.isClosed()) return null;
    if (!fs.existsSync(FAILURE_SCREENSHOT_DIR)) {
      fs.mkdirSync(FAILURE_SCREENSHOT_DIR, { recursive: true });
    }
    const safeId = String(testId || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '_');
    const outPath = path.join(FAILURE_SCREENSHOT_DIR, `${safeId}-${Date.now()}.png`);
    await page.screenshot({ path: outPath, fullPage: true });
    return outPath;
  } catch {
    return null;
  }
}

export function createTestRegistry(tierName) {
  const tests = [];
  function test(idOrTitle, titleOrFn, maybeFn) {
    if (typeof titleOrFn === 'function') {
      const fullTitle = String(idOrTitle || '');
      const m = fullTitle.match(/^(TC-[A-Z0-9-]+)\s*:\s*(.+)$/);
      const id = m ? m[1] : `${tierName}-${tests.length + 1}`;
      const title = m ? m[2] : fullTitle;
      tests.push({ tier: tierName, id, title, fullTitle, fn: titleOrFn });
    } else {
      const id = String(idOrTitle || `${tierName}-${tests.length + 1}`);
      const title = String(titleOrFn || '');
      tests.push({ tier: tierName, id, title, fullTitle: `${id}: ${title}`, fn: maybeFn });
    }
  }
  return { tests, test };
}

export async function executeRegisteredTests(tests, ctx, results) {
  for (const tc of tests) {
    const startedAt = Date.now();
    try {
      await tc.fn(ctx);
      const durationMs = Date.now() - startedAt;
      results.push({
        tier: tc.tier,
        id: tc.id,
        title: tc.title,
        passed: true,
        durationMs,
        details: `${durationMs}ms`,
        timestamp: new Date().toISOString(),
      });
      console.log(`  ✅ PASS [${tc.id}] ${tc.title} (${durationMs}ms)`);
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      const message = String(err?.message || err);
      results.push({
        tier: tc.tier,
        id: tc.id,
        title: tc.title,
        passed: false,
        durationMs,
        details: message,
        error: String(err?.stack || message),
        timestamp: new Date().toISOString(),
      });
      console.error(`  ❌ FAIL [${tc.id}] ${tc.title} (${durationMs}ms)`);
      console.error(`      ${message}`);
    }
  }
}
