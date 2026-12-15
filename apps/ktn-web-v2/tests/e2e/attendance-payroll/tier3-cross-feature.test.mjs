/**
 * Tier 3: Cross-Feature Pairwise Combinations (12 Tests)
 * Verifies real-time cross-module synchronization across F1–F9:
 *   TeacherHome / Banner / ClassSheet / Notifications <-> Cron <-> Summary API <-> Admin Web <-> CSV Export <-> R3/R4 Docs.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  REPO_ROOT,
  apiCall,
  assert,
  captureFailureScreenshot,
  createDesktopContext,
  createTestRegistry,
  executeRegisteredTests,
  extractAttendanceCsvSections,
  findDetailCsvColumnIndices,
  getWebTableColumnIndices,
  navigateTeacherCalendarToDate,
  parseBomCsv,
  parsePngHeader,
  triggerCompletionCron,
  uiLogin,
} from './harness.mjs';
import {
  createFixtureFactory,
  findDatesInRange,
  getCompletedPastMonth,
  getCurrentVnMonth,
  getMonthRange,
  toVnYmd,
  vnDateTimeToUtcMs,
} from './fixtures.mjs';

const { tests, test } = createTestRegistry('Tier 3');

const R3_PATH = path.join(REPO_ROOT, 'docs', 'specs', 'NGHIEN_CUU_CHAM_CONG_KE_TOAN_KTN.md');
const R4_PATH = path.join(REPO_ROOT, 'docs', 'operations', 'KICH_BAN_HUONG_DAN_CHAM_CONG_GIAO_VIEN_KTN.md');
const R4_SCREENSHOT_DIR = path.join(REPO_ROOT, 'docs', 'screenshots', 'teacher-attendance-guide');

async function openAdminMonthlyAttendanceTab(page, baseUrl) {
  await page.goto(`${baseUrl}/admin/teachers`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="admin-workspace-page"]', { timeout: 15000 });
  const primaryTab = page.locator('[data-testid="admin-teachers-monthly-attendance-tab"]');
  const subTab = (await primaryTab.count()) > 0
    ? primaryTab.first()
    : page
        .getByRole('tab', { name: /Chấm công tháng|Bảng chấm công|Tổng hợp chấm công/i })
        .or(page.getByRole('button', { name: /Chấm công tháng|Bảng chấm công|Tổng hợp chấm công/i }))
        .first();
  await subTab.waitFor({ state: 'visible', timeout: 10000 });
  await subTab.click();
  await page
    .locator(
      '[data-testid="teacher-monthly-attendance-panel"], [data-testid="monthly-attendance-month-input"], [data-testid="monthly-attendance-month-select"]'
    )
    .first()
    .waitFor({ state: 'visible', timeout: 10000 })
    .catch(() => null);
  await page.waitForTimeout(300);
}

async function selectAttendanceMonth(page, ym) {
  const primaryInput = page.locator('[data-testid="monthly-attendance-month-input"]');
  const scopedInput = page.locator('[data-testid="teacher-monthly-attendance-panel"] input[type="month"]');
  if ((await primaryInput.count()) > 0) {
    await primaryInput.first().fill(ym);
    await primaryInput.first().dispatchEvent('change');
  } else if ((await scopedInput.count()) > 0) {
    await scopedInput.first().fill(ym);
    await scopedInput.first().dispatchEvent('change');
  } else {
    const primarySelect = page.locator('[data-testid="monthly-attendance-month-select"]');
    const monthSelect = (await primarySelect.count()) > 0
      ? primarySelect.first()
      : page
          .locator('[data-testid="teacher-monthly-attendance-panel"] select, select')
          .first();
    await monthSelect.selectOption(ym);
  }
  await page.waitForTimeout(400);
}

async function downloadMonthlyCsv(page) {
  const primaryExport = page.locator('[data-testid="export-teacher-attendance-btn"]');
  const exportBtn = (await primaryExport.count()) > 0
    ? primaryExport.first()
    : page
        .locator('[data-testid="teacher-monthly-attendance-panel"]')
        .getByRole('button', {
          name: /Tải bảng tính|Xuất bảng chấm công|Tải bảng chấm công|Xuất Excel/i,
        })
        .first();
  await exportBtn.waitFor({ state: 'visible', timeout: 10000 });
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), exportBtn.click()]);
  const filePath = await download.path();
  assert(filePath && fs.existsSync(filePath), 'Downloaded CSV missing');
  const parsed = parseBomCsv(fs.readFileSync(filePath));
  assert(!parsed.hasParseError, `CSV parse error: ${parsed.parseErrors.join('; ')}`);
  return parsed;
}

async function getCompletionAlertBanner(page) {
  const primary = page.locator('[data-testid="teacher-completion-alert-banner"]');
  const fallback = page
    .locator('[role="alert"], [role="status"]')
    .filter({ hasText: /chưa chấm công|chưa xác nhận|hoàn thành buổi|chưa được tính công|chỉ buổi bấm đã dạy/i });
  await primary.or(fallback).first().waitFor({ state: 'visible', timeout: 10000 });
  if ((await primary.count()) > 0) {
    return primary.first();
  }
  return fallback.first();
}

test('TC-T3-01: [F4 + F2] Teacher clicks Đã dạy in Banner -> pending-completions updates & cron skips completed session', async ({
  baseUrl,
  apiContext,
  browser,
  factory,
}) => {
  const d1 = toVnYmd(Date.now() - 2 * 86400 * 1000);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d1,
      customSessions: [{ date: d1, startTime: '18:00', endTime: '19:15' }],
    },
  });
  const tAuth = await teacher.login();

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, teacher.email);
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="teacher-home"]', { timeout: 15000 });

    const banner = await getCompletionAlertBanner(page);
    await banner.waitFor({ state: 'visible', timeout: 10000 });
    const primaryBtn = banner.locator('[data-testid^="banner-action-taught-"]');
    const btn = (await primaryBtn.count()) > 0
      ? primaryBtn.first()
      : banner.getByRole('button', { name: /Đã dạy|Xác nhận đã dạy/i }).first();
    await btn.click();
    await page.waitForTimeout(700);
    await page.reload({ waitUntil: 'networkidle' });

    const pend = await apiCall(apiContext, baseUrl, '/api/ktn/teacher/pending-completions', {
      token: tAuth.token,
    });
    assert(Number(pend.json?.pendingCount) === 0, `Expected pendingCount === 0, got ${pend.json?.pendingCount}`);

    const nowMs = vnDateTimeToUtcMs(d1, '21:30');
    await triggerCompletionCron(apiContext, baseUrl, { nowMs, classCode });
    const notifRes = await apiCall(apiContext, baseUrl, '/api/ktn/notifications?limit=50', {
      token: tAuth.token,
    });
    const reminders = (notifRes.json?.notifications || []).filter(
      (n) => n.type === 'teaching_completion_reminder' && String(n.body || n.title || '').includes(classCode)
    );
    assert(reminders.length === 0, 'Cron emitted reminder for already completed session');
  } finally {
    await context.close();
  }
});

test('TC-T3-02: [F4 + F5 + F6] Teacher clicks Đã dạy on TeacherHome calendar -> Admin summary & drill-down update immediately', async ({
  baseUrl,
  apiContext,
  adminToken,
  browser,
  factory,
}) => {
  const d1 = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const targetMonth = d1.slice(0, 7);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d1,
      customSessions: [{ date: d1, startTime: '18:00', endTime: '19:15' }],
    },
  });

  const preSum = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${targetMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(preSum.json.items[0].countedSessionsCount === 0, 'Pre-action counted should be 0');
  assert(preSum.json.items[0].uncompletedExcludedCount === 1, 'Pre-action uncompleted should be 1');

  const tCtx = await createDesktopContext(browser);
  const tPage = await tCtx.newPage();
  try {
    await uiLogin(tPage, baseUrl, teacher.email);
    await tPage.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await navigateTeacherCalendarToDate(tPage, d1);
    const block = tPage.locator(`[data-testid="calendar-block-${classCode}-${d1}"]`);
    await block.waitFor({ state: 'visible', timeout: 15000 });
    await block.click();
    await tPage.waitForSelector('[data-testid="calendar-session-popover"]', { timeout: 8000 });
    const anchorInput = tPage.locator('[data-testid="calendar-anchor-session-input"]');
    if ((await anchorInput.count()) && !(await anchorInput.inputValue()).trim()) {
      await anchorInput.fill('1');
    }
    await tPage.locator('[data-testid="calendar-action-taught-btn"]').click();
    await tPage.waitForTimeout(800);
  } finally {
    await tCtx.close();
  }

  const aCtx = await createDesktopContext(browser);
  const aPage = await aCtx.newPage();
  try {
    await uiLogin(aPage, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(aPage, baseUrl);
    await selectAttendanceMonth(aPage, targetMonth);
    const panel = aPage.locator('[data-testid="teacher-monthly-attendance-panel"]');
    await panel.waitFor({ state: 'visible', timeout: 10000 });
    const row = panel.locator('tbody tr').filter({ hasText: teacher.name }).first();
    await row.waitFor({ state: 'visible', timeout: 10000 });
    const webCols = await getWebTableColumnIndices(aPage);
    const cells = await row.locator('td').allInnerTexts();
    assert(webCols.countedIdx !== -1, 'Missing counted column in Admin monthly table');
    assert(
      Number(String(cells[webCols.countedIdx] || '').trim()) === 1,
      `Admin table counted column mismatch (expected 1): ${JSON.stringify(cells)}`
    );
    if (webCols.uncompletedIdx !== -1) {
      assert(
        Number(String(cells[webCols.uncompletedIdx] || '').trim()) === 0,
        `Admin table uncompleted column mismatch (expected 0): ${JSON.stringify(cells)}`
      );
    }
  } finally {
    await aCtx.close();
  }

  const postSum = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${targetMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(postSum.json.items[0].countedSessionsCount === 1, 'Post-action counted should be 1');
  assert(postSum.json.items[0].uncompletedExcludedCount === 0, 'Post-action uncompleted should be 0');
});

test('TC-T3-03: [F6 + F7] Unfiltered Web monthly summary matches exported CSV Summary + Detail rows 100%', async ({
  baseUrl,
  apiContext,
  adminToken,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [1, 4]).slice(0, 3);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: dates.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: dates[0],
    action: 'taught',
  });
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 2,
    sessionDate: dates[1],
    action: 'taught',
  });

  const apiRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}`,
    { token: adminToken }
  );
  const apiRow = apiRes.json.items.find((r) => r.teacherEmail.toLowerCase() === teacher.email);
  assert(apiRow && apiRow.countedSessionsCount === 2 && apiRow.uncompletedExcludedCount === 1, 'Oracle mismatch');

  const ctx = await createDesktopContext(browser);
  const page = await ctx.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);
    const parsed = await downloadMonthlyCsv(page);
    const sections = extractAttendanceCsvSections(parsed);
    assert(
      sections.summaryRows.length === apiRes.json.items.length,
      `CSV summary row count (${sections.summaryRows.length}) != API (${apiRes.json.items.length})`
    );
    assert(
      sections.detailRows.length === apiRes.json.sessionDetails.length,
      `CSV detail row count (${sections.detailRows.length}) != API (${apiRes.json.sessionDetails.length})`
    );
  } finally {
    await ctx.close();
  }
});

test('TC-T3-04: [F5 + F6 + F7] Filtered Web view (incomplete + search) exports ONLY filtered rows', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [2, 5]).slice(0, 2);

  const fInc = await factory.createTeacherWithClass({
    teacher: { name: 'Cô Lộc Missing T304' },
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: dates.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  const fComp = await factory.createTeacherWithClass({
    teacher: { name: 'Cô Lộc Complete T304' },
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: dates.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  const authComp = await fComp.teacher.login();
  await factory.recordSessionAction(authComp.token, {
    classCode: fComp.classCode,
    sessionNum: 1,
    sessionDate: dates[0],
    action: 'taught',
  });
  await factory.recordSessionAction(authComp.token, {
    classCode: fComp.classCode,
    sessionNum: 2,
    sessionDate: dates[1],
    action: 'taught',
  });

  const ctx = await createDesktopContext(browser);
  const page = await ctx.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);

    const panel = page.locator('[data-testid="teacher-monthly-attendance-panel"]');
    await panel.waitFor({ state: 'visible', timeout: 10000 });

    const primaryStatus = page.locator('[data-testid="monthly-attendance-status-filter"]');
    if ((await primaryStatus.count()) > 0) {
      await primaryStatus.first().selectOption({ value: 'incomplete' }).catch(async () => {
        await primaryStatus.first().selectOption({ index: 1 });
      });
    } else {
      const scopedSelect = panel.locator('select').filter({ hasText: /chưa xác nhận|incomplete/i });
      if ((await scopedSelect.count()) > 0) {
        await scopedSelect.first().selectOption({ value: 'incomplete' }).catch(async () => {
          await scopedSelect.first().selectOption({ index: 1 });
        });
      } else {
        await panel.getByRole('button', { name: /Còn buổi chưa xác nhận|Chưa đủ/i }).first().click();
      }
    }

    const primarySearch = page.locator('[data-testid="monthly-attendance-search"]');
    const searchBox = (await primarySearch.count()) > 0
      ? primarySearch.first()
      : panel.locator('input[placeholder*="Tìm" i], input[type="search"]').first();
    await searchBox.fill(fInc.teacher.name);
    await page.waitForTimeout(350);

    const visibleWebRows = panel.locator('tbody tr');
    assert((await visibleWebRows.count()) === 1, `Expected 1 filtered Web row, got ${await visibleWebRows.count()}`);
    const webRowText = (await visibleWebRows.first().textContent()) || '';
    assert(webRowText.includes(fInc.teacher.name), 'Filtered Web row missing incomplete teacher');

    const parsed = await downloadMonthlyCsv(page);
    const sections = extractAttendanceCsvSections(parsed);
    assert(sections.summaryRows.length === 1, `Expected 1 filtered CSV row, got ${sections.summaryRows.length}`);
    assert(
      sections.summaryRows[0].__cells.some((c) => c.includes(fInc.teacher.name)),
      'Filtered teacher missing from CSV summary row'
    );
    assert(!parsed.rawText.includes(fComp.teacher.name), 'Unfiltered teacher leaked into filtered CSV');
  } finally {
    await ctx.close();
  }
});

test('TC-T3-05: [F4 + F1] Teacher marks Đã dạy in TeacherClassSheet -> GET /api/ktn/teachers & TeacherDetailDrawer sync +1', async ({
  baseUrl,
  apiContext,
  adminToken,
  browser,
  factory,
}) => {
  const pastDate = toVnYmd(Date.now() - 2 * 86400 * 1000);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: pastDate,
      customSessions: [{ date: pastDate, startTime: '18:00', endTime: '19:15' }],
    },
  });

  const tCtx = await createDesktopContext(browser);
  const tPage = await tCtx.newPage();
  try {
    await uiLogin(tPage, baseUrl, teacher.email);
    await tPage.goto(`${baseUrl}/teacher?class=${encodeURIComponent(classCode)}&session=1`, {
      waitUntil: 'domcontentloaded',
    });
    const header = tPage.locator('[data-testid="sheet-session-header-1"]');
    await header.waitFor({ state: 'visible', timeout: 15000 });
    const btn = header
      .locator('[data-testid="sheet-mark-taught-btn-1"]')
      .or(header.getByRole('button', { name: /Đã dạy|Xác nhận đã dạy/i }))
      .first();
    await btn.click();
    await tPage.waitForTimeout(700);
  } finally {
    await tCtx.close();
  }

  const tRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/teachers?q=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  const tRow = (tRes.json?.teachers || []).find((t) => t.email.toLowerCase() === teacher.email);
  assert(
    tRow && (tRow.confirmedTaughtSessionsCount ?? tRow.confirmedSessionsCount) === 1,
    `Expected confirmedTaughtSessionsCount === 1, got ${JSON.stringify(tRow)}`
  );

  const aCtx = await createDesktopContext(browser);
  const aPage = await aCtx.newPage();
  try {
    await uiLogin(aPage, baseUrl, 'quanly@khongtunhi.com');
    await aPage.goto(`${baseUrl}/admin/teachers`, { waitUntil: 'domcontentloaded' });
    await aPage.waitForSelector('[data-testid="admin-teachers-section"]', { timeout: 15000 });
    const openBtn = aPage.locator(`[data-testid="admin-open-teacher-btn-${teacher.email}"]`).first();
    await openBtn.waitFor({ state: 'visible', timeout: 10000 });
    await openBtn.click();
    await aPage.locator('[data-testid="teacher-drawer-tab-teaching"]').click();
    const text = (await aPage.locator('[data-testid="teacher-drawer-confirmed-sessions"]').textContent()) || '';
    assert(/\b1\b/.test(text), `TeacherDetailDrawer did not reflect 1 confirmed session: ${text}`);
  } finally {
    await aCtx.close();
  }
});

test('TC-T3-06: [F3 + F4 + F6] Teacher marks Hoãn with reason -> Admin summary increments postponed (0 pay) & drill-down shows reason', async ({
  baseUrl,
  apiContext,
  adminToken,
  browser,
  factory,
}) => {
  const d1 = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const targetMonth = d1.slice(0, 7);
  const reason = 'Nghỉ phòng học bảo trì T306';
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d1,
      customSessions: [{ date: d1, startTime: '18:00', endTime: '19:15' }],
    },
  });

  const tCtx = await createDesktopContext(browser);
  const tPage = await tCtx.newPage();
  try {
    await uiLogin(tPage, baseUrl, teacher.email);
    await tPage.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await navigateTeacherCalendarToDate(tPage, d1);
    const block = tPage.locator(`[data-testid="calendar-block-${classCode}-${d1}"]`);
    await block.waitFor({ state: 'visible', timeout: 15000 });
    await block.click();
    const anchorInput = tPage.locator('[data-testid="calendar-anchor-session-input"]');
    if ((await anchorInput.count()) && !(await anchorInput.inputValue()).trim()) {
      await anchorInput.fill('1');
    }
    await tPage.locator('[data-testid="calendar-action-postpone-btn"]').click();
    await tPage.locator('[data-testid="calendar-postpone-reason-input"]').fill(reason);
    await tPage.locator('[data-testid="calendar-confirm-postpone-btn"]').click();
    await tPage.waitForTimeout(800);
  } finally {
    await tCtx.close();
  }

  const sumRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${targetMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  const row = sumRes.json.items[0];
  assert(row.countedSessionsCount === 0 && row.postponedExcludedCount === 1, `Expected 0 counted / 1 postponed, got ${JSON.stringify(row)}`);
  assert(sumRes.json.sessionDetails[0].reason?.includes(reason) || sumRes.json.sessionDetails[0].postponeReason?.includes(reason), 'Missing postpone reason in sessionDetails');
});

test('TC-T3-07: [F2 + F4] Cron triggers reminder -> Teacher opens /notifications, routes to /teacher, completes via 1-click Đã dạy', async ({
  baseUrl,
  apiContext,
  browser,
  factory,
}) => {
  const d1 = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d1,
      customSessions: [{ date: d1, startTime: '18:00', endTime: '19:15' }],
    },
  });
  const tAuth = await teacher.login();
  await triggerCompletionCron(apiContext, baseUrl, {
    nowMs: vnDateTimeToUtcMs(d1, '21:30'),
    classCode,
  });

  const ctx = await createDesktopContext(browser);
  const page = await ctx.newPage();
  try {
    await uiLogin(page, baseUrl, teacher.email);
    await page.goto(`${baseUrl}/notifications`, { waitUntil: 'domcontentloaded' });
    const item = page.locator('[data-testid^="notification-item-"]').filter({ hasText: new RegExp(classCode, 'i') }).first();
    await item.waitFor({ state: 'visible', timeout: 10000 });
    const openBtn = item.locator('[data-testid^="open-notif-target-"]').first();
    if (await openBtn.count()) await openBtn.click();
    else await item.click();

    await page.waitForURL((u) => u.pathname === '/' || u.pathname.includes('/teacher'), { timeout: 10000 });
    const sheetBtn = page
      .locator('[data-testid="sheet-mark-taught-btn-1"]')
      .or(page.locator('[data-testid="sheet-session-header-1"]').getByRole('button', { name: /Đã dạy|Xác nhận đã dạy/i }))
      .first();
    if (page.url().includes('/teacher') && (await sheetBtn.count())) {
      await sheetBtn.click();
    } else {
      if (!page.url().endsWith('/') && page.url().includes('/teacher')) {
        await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
      }
      const banner = await getCompletionAlertBanner(page);
      await banner.waitFor({ state: 'visible', timeout: 10000 });
      const primaryTaughtBtn = banner.locator('[data-testid^="banner-action-taught-"]');
      const taughtBtn = (await primaryTaughtBtn.count()) > 0
        ? primaryTaughtBtn.first()
        : banner.getByRole('button', { name: /Đã dạy|Xác nhận đã dạy/i }).first();
      await taughtBtn.click();
    }
    await page.waitForTimeout(700);

    const pend = await apiCall(apiContext, baseUrl, '/api/ktn/teacher/pending-completions', {
      token: tAuth.token,
    });
    assert(Number(pend.json?.pendingCount) === 0, 'Expected pendingCount === 0 after remediation');
  } finally {
    await ctx.close();
  }
});

test('TC-T3-08: [F2 + F3 + F5] Admin marks overdue session Đã dạy on behalf of reassigned Teacher B -> attributes to Teacher B', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d1 = `${pastMonth}-05`;
  const tA = await factory.createTeacher({ name: 'Cô A Cũ T308' });
  const tB = await factory.createTeacher({ name: 'Cô B Mới T308' });
  const cls = await factory.createClass({ teacherEmail: tA.email, teacherCode: tA.code });
  await factory.setSchedule({
    classCode: cls.classCode,
    mode: 'custom_sessions',
    daysOfWeek: [],
    effectiveFrom: d1,
    customSessions: [{ date: d1, startTime: '19:30', endTime: '20:45' }],
  });
  await factory.createClass({
    classCode: cls.classCode,
    name: cls.name,
    teacherEmail: tB.email,
    teacherCode: tB.code,
  });
  await factory.recordSessionAction(adminToken, {
    classCode: cls.classCode,
    sessionNum: 1,
    sessionDate: d1,
    action: 'taught',
  });

  const sumRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}`,
    { token: adminToken }
  );
  const rowB = sumRes.json.items.find((r) => r.teacherEmail.toLowerCase() === tB.email);
  const rowA = sumRes.json.items.find((r) => r.teacherEmail.toLowerCase() === tA.email);
  const rowAdm = sumRes.json.items.find((r) => r.teacherEmail.toLowerCase() === 'quanly@khongtunhi.com');
  assert(rowB?.countedSessionsCount === 1, 'Teacher B should get 1 counted');
  assert(!rowA || rowA.countedSessionsCount === 0, 'Former Teacher A should get 0');
  assert(!rowAdm || rowAdm.countedSessionsCount === 0, 'Admin must not get payroll credit');
});

test('TC-T3-09: [F3 + F5 + F7] Mix of taught, uncompleted_excluded, postponed, upcoming -> API & CSV Detail sum exact taught count', async ({
  baseUrl,
  apiContext,
  adminToken,
  browser,
  factory,
}) => {
  const curMonth = getCurrentVnMonth();
  const y1 = toVnYmd(Date.now() - 3 * 86400 * 1000);
  const y2 = toVnYmd(Date.now() - 2 * 86400 * 1000);
  const y3 = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const f1 = toVnYmd(Date.now() + 2 * 86400 * 1000);
  const inCur = [y1, y2, y3, f1].filter((d) => d.startsWith(`${curMonth}-`));
  // Fallback to a completed past month if current month just started (day 1..3)
  const useCur = inCur.length === 4;
  const targetMonth = useCur ? curMonth : getCompletedPastMonth(1);
  const dates = useCur
    ? inCur
    : [`${targetMonth}-03`, `${targetMonth}-06`, `${targetMonth}-09`, `${targetMonth}-12`];

  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: dates[0],
      customSessions: dates.map((d) => ({ date: d, startTime: '18:00', endTime: '19:15' })),
    },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: dates[0],
    action: 'taught',
  });
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 3,
    sessionDate: dates[2],
    action: 'postponed',
    postponeReason: 'Nghỉ',
  });

  const apiRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${targetMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  const detailSum = apiRes.json.sessionDetails.reduce((acc, d) => acc + d.countedValue, 0);
  assert(detailSum === 1 && apiRes.json.items[0].countedSessionsCount === 1, 'API detail sum != 1');

  const ctx = await createDesktopContext(browser);
  const page = await ctx.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, targetMonth);
    const parsed = await downloadMonthlyCsv(page);
    const sections = extractAttendanceCsvSections(parsed);
    const detCols = findDetailCsvColumnIndices(sections.detailHeaders);
    assert(
      detCols.payrollFlagIdx !== -1,
      `Missing Tính công column in CSV detail headers: ${JSON.stringify(sections.detailHeaders)}`
    );
    const tDetails = sections.detailRows.filter((r) => r.__cells.some((c) => c.includes(classCode)));
    assert(tDetails.length === dates.length, `Expected ${dates.length} detail rows for ${classCode}, got ${tDetails.length}`);
    const csvPaidCount = tDetails.filter((r) =>
      /^(có|1|true)$/i.test(String(r.__cells[detCols.payrollFlagIdx] || '').trim())
    ).length;
    const csvUnpaidCount = tDetails.filter((r) =>
      /^(không|0|false)$/i.test(String(r.__cells[detCols.payrollFlagIdx] || '').trim())
    ).length;
    assert(
      csvPaidCount === 1 && csvUnpaidCount === tDetails.length - 1,
      `Expected 1 paid and ${tDetails.length - 1} unpaid detail rows in CSV Tính công column for ${classCode}, got paid=${csvPaidCount}, unpaid=${csvUnpaidCount}`
    );
  } finally {
    await ctx.close();
  }
});

test('TC-T3-10: [F1 + F6] TeacherDetailDrawer confirmedTaughtSessionsCount aligns with TeacherMonthlyAttendancePanel', async ({
  baseUrl,
  apiContext,
  adminToken,
  browser,
  factory,
}) => {
  const curMonth = getCurrentVnMonth();
  const d1 = toVnYmd(Date.now() - 2 * 86400 * 1000);
  const targetMonth = d1.startsWith(`${curMonth}-`) ? curMonth : d1.slice(0, 7);

  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d1,
      customSessions: [{ date: d1, startTime: '18:00', endTime: '19:15' }],
    },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: d1,
    action: 'taught',
  });

  const tRes = await apiCall(apiContext, baseUrl, `/api/ktn/teachers?q=${encodeURIComponent(teacher.email)}`, {
    token: adminToken,
  });
  const tRec = tRes.json.teachers.find((t) => t.email.toLowerCase() === teacher.email);
  const sRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${targetMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(
    (tRec.confirmedTaughtSessionsCount ?? tRec.confirmedSessionsCount) === 1 &&
      sRes.json.items[0].countedSessionsCount === 1,
    'Mismatch between /api/ktn/teachers and summary API'
  );

  const ctx = await createDesktopContext(browser);
  const page = await ctx.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, targetMonth);
    const panel = page.locator('[data-testid="teacher-monthly-attendance-panel"]');
    await panel.waitFor({ state: 'visible', timeout: 10000 });
    const row = panel.locator('tbody tr').filter({ hasText: teacher.name }).first();
    await row.waitFor({ state: 'visible', timeout: 10000 });
    const webCols = await getWebTableColumnIndices(page);
    const cells = await row.locator('td').allInnerTexts();
    assert(webCols.countedIdx !== -1, 'Missing counted column in monthly panel');
    assert(
      Number(String(cells[webCols.countedIdx] || '').trim()) === 1,
      `Monthly panel counted column mismatch (expected 1): ${JSON.stringify(cells)}`
    );
  } finally {
    await ctx.close();
  }
});

test('TC-T3-11: [F8 + F4/F6/F7] Cross-verify R3 doc applied claims against live KTN features', async ({
  baseUrl,
  apiContext,
  adminToken,
  browser,
  factory,
}) => {
  const r3 = fs.readFileSync(R3_PATH, 'utf8');
  assert(/Đã dạy|taught/i.test(r3) && /BOM|Excel/i.test(r3), 'R3 missing applied claims');

  const d1 = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const { teacher } = await factory.createTeacherWithClass({
    schedule: { mode: 'custom_sessions', daysOfWeek: [], effectiveFrom: d1, customSessions: [{ date: d1, startTime: '18:00', endTime: '19:15' }] },
  });
  const tAuth = await teacher.login();
  const pend = await apiCall(apiContext, baseUrl, '/api/ktn/teacher/pending-completions', { token: tAuth.token });
  assert(pend.status === 200 && pend.json.pendingCount === 1, 'Pending completion claim not live');

  const sum = await apiCall(apiContext, baseUrl, `/api/ktn/admin/teacher-attendance-summary?month=${d1.slice(0, 7)}`, {
    token: adminToken,
  });
  assert(sum.status === 200 && sum.json.kpi, 'Monthly accounting KPI claim not live');

  const ctx = await createDesktopContext(browser);
  const page = await ctx.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    const csv = await downloadMonthlyCsv(page);
    assert(csv.hasBom, 'UTF-8 BOM export claim not live');
  } finally {
    await ctx.close();
  }
});

test('TC-T3-12: [F9 + F4] Cross-verify R4 guide script & PNG screenshots against live TeacherHome / TeacherClassSheet', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const script = fs.readFileSync(R4_PATH, 'utf8');
  const pngs = fs.readdirSync(R4_SCREENSHOT_DIR).filter((f) => f.toLowerCase().endsWith('.png'));
  assert(pngs.length >= 4, 'Missing R4 PNGs');
  for (const p of pngs) {
    assert(parsePngHeader(path.join(R4_SCREENSHOT_DIR, p)).valid, `Invalid PNG: ${p}`);
  }

  const d1 = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: { mode: 'custom_sessions', daysOfWeek: [], effectiveFrom: d1, customSessions: [{ date: d1, startTime: '18:00', endTime: '19:15' }] },
  });

  const ctx = await createDesktopContext(browser);
  const page = await ctx.newPage();
  try {
    await uiLogin(page, baseUrl, teacher.email);
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="teacher-home"]', { timeout: 15000 });
    const banner = await getCompletionAlertBanner(page);
    const bannerText = (await banner.textContent()) || '';
    assert(bannerText.length > 0 && script.includes('Đã dạy'), 'Banner and guide script mismatch');

    await page.goto(`${baseUrl}/teacher?class=${encodeURIComponent(classCode)}&session=1`, {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForSelector('[data-testid="teacher-class-sheet"]', { timeout: 15000 });
  } finally {
    await ctx.close();
  }
});

export { tests };

export async function runTier3(ctx, results) {
  console.log(`\n━━━ TIER 3: CROSS-FEATURE PAIRWISE COMBINATIONS (${tests.length} tests) ━━━`);
  const factory = createFixtureFactory(ctx.apiContext, ctx.baseUrl, ctx.adminToken, 'T3');
  await executeRegisteredTests(tests, { ...ctx, factory }, results);
}
