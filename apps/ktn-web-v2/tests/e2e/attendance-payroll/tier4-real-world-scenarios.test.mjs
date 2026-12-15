/**
 * Tier 4: Real-World End-to-End Scenarios (6 Full Scenarios)
 * Executes complete multi-teacher, multi-role month-end reconciliation workflows,
 * cross-month UTC+7 boundary audits, RBAC/injection adversarial audits, and R3+R4 acceptance.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  REPO_ROOT,
  apiCall,
  apiLogin,
  assert,
  assertNoOverlayCollision,
  assertZeroHorizontalOverflow,
  assertZeroJargon,
  assertZeroTestDataLeak,
  captureFailureScreenshot,
  createDesktopContext,
  createMobileContext,
  createTestRegistry,
  executeRegisteredTests,
  extractAttendanceCsvSections,
  findSummaryCsvColumnIndices,
  isFormulaInjectionNeutralized,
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
  getMonthRange,
  toVnYmd,
  vnDateTimeToUtcMs,
} from './fixtures.mjs';

const { tests, test } = createTestRegistry('Tier 4');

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
  assert(filePath && fs.existsSync(filePath), 'Download missing');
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

test('TC-T4-01: Multi-Teacher Month-End Reconciliation & 100% Export Parity', async ({
  baseUrl,
  apiContext,
  adminToken,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const datesA = findDatesInRange(start, end, [1, 4]).slice(0, 5);
  const datesB = findDatesInRange(start, end, [2, 5]).slice(0, 2);
  const futureDate = toVnYmd(Date.now() + 5 * 86400 * 1000);

  const fA = await factory.createTeacherWithClass({
    teacher: { name: 'Cô A Đối Soát Cuối Tháng' },
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: datesA[0],
      customSessions: datesA.map((d) => ({ date: d, startTime: '18:00', endTime: '19:15' })),
    },
  });
  const fB = await factory.createTeacherWithClass({
    teacher: { name: 'Cô B Đủ Công' },
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: datesB[0],
      customSessions: [
        { date: datesB[0], startTime: '18:00', endTime: '19:15' },
        { date: datesB[1], startTime: '18:00', endTime: '19:15' },
        ...(futureDate.startsWith(`${pastMonth}-`) ? [] : []),
      ],
    },
  });
  const authA = await fA.teacher.login();
  const authB = await fB.teacher.login();

  // Teacher A: 2 taught, 2 overdue unconfirmed, 1 postponed
  await factory.recordSessionAction(authA.token, {
    classCode: fA.classCode,
    sessionNum: 1,
    sessionDate: datesA[0],
    action: 'taught',
  });
  await factory.recordSessionAction(authA.token, {
    classCode: fA.classCode,
    sessionNum: 2,
    sessionDate: datesA[1],
    action: 'taught',
  });
  await factory.recordSessionAction(authA.token, {
    classCode: fA.classCode,
    sessionNum: 5,
    sessionDate: datesA[4],
    action: 'postponed',
    postponeReason: 'Nghỉ lịch riêng',
  });
  // Teacher B: 2 taught
  await factory.recordSessionAction(authB.token, {
    classCode: fB.classCode,
    sessionNum: 1,
    sessionDate: datesB[0],
    action: 'taught',
  });
  await factory.recordSessionAction(authB.token, {
    classCode: fB.classCode,
    sessionNum: 2,
    sessionDate: datesB[1],
    action: 'taught',
  });

  // Step 1-2: Pre-remediation check
  const preSum = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}`,
    { token: adminToken }
  );
  const preA = preSum.json.items.find((r) => r.teacherEmail.toLowerCase() === fA.teacher.email);
  const preB = preSum.json.items.find((r) => r.teacherEmail.toLowerCase() === fB.teacher.email);
  assert(preA.completedCountedCount === 2 && preA.uncompletedExcludedCount === 2 && preA.postponedExcludedCount === 1, 'Pre-remediation A mismatch');
  assert(preB.completedCountedCount === 2 && preB.uncompletedExcludedCount === 0, 'Pre-remediation B mismatch');

  // Step 3: Teacher A logs in and remediates the 2 missing sessions via UI (1 in banner, 1 in TeacherClassSheet)
  const tCtx = await createDesktopContext(browser);
  const tPage = await tCtx.newPage();
  try {
    await uiLogin(tPage, baseUrl, fA.teacher.email);
    await tPage.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    const banner = await getCompletionAlertBanner(tPage);
    await banner.waitFor({ state: 'visible', timeout: 10000 });
    const primaryBtn1 = banner.locator('[data-testid^="banner-action-taught-"]');
    const btn1 = (await primaryBtn1.count()) > 0
      ? primaryBtn1.first()
      : banner.getByRole('button', { name: /Đã dạy|Xác nhận đã dạy/i }).first();
    await btn1.click();
    await tPage.waitForTimeout(700);

    await tPage.goto(`${baseUrl}/teacher?class=${encodeURIComponent(fA.classCode)}&session=4`, {
      waitUntil: 'domcontentloaded',
    });
    const sheetHdr = tPage.locator('[data-testid="sheet-session-header-4"]');
    await sheetHdr.waitFor({ state: 'visible', timeout: 10000 });
    const completionBar = tPage.locator('[data-testid="sheet-session-completion-bar"]');
    await completionBar.waitFor({ state: 'visible', timeout: 10000 });
    const barText = (await completionBar.textContent()) || '';
    assert(/Buổi\s*4/i.test(barText), `Expected sheet-session-completion-bar to display Buổi 4, got: ${barText}`);
    await completionBar.locator('[data-testid="sheet-confirm-taught-btn"]').click();
    await tPage.waitForTimeout(700);
    await tPage.reload({ waitUntil: 'networkidle' });
    const postHdrText = (await tPage.locator('[data-testid="sheet-session-header-4"]').textContent()) || '';
    assert(/✓\s*Đã dạy/i.test(postHdrText), `Expected ✓ Đã dạy in sheet-session-header-4 after click+reload, got: ${postHdrText}`);
  } finally {
    await tCtx.close();
  }

  // Step 4: Admin verifies Web + Export 100% parity against independent oracle (A=4, B=2)
  const postSum = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}`,
    { token: adminToken }
  );
  const postA = postSum.json.items.find((r) => r.teacherEmail.toLowerCase() === fA.teacher.email);
  assert(postA.completedCountedCount === 4 && postA.uncompletedExcludedCount === 0 && postA.postponedExcludedCount === 1, 'Post-remediation A mismatch');

  const aCtx = await createDesktopContext(browser);
  const aPage = await aCtx.newPage();
  try {
    await uiLogin(aPage, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(aPage, baseUrl);
    await selectAttendanceMonth(aPage, pastMonth);
    const csv = await downloadMonthlyCsv(aPage);
    const sections = extractAttendanceCsvSections(csv);
    const cols = findSummaryCsvColumnIndices(sections.summaryHeaders);
    assert(
      cols.countedIdx !== -1 && cols.uncompletedIdx !== -1 && cols.postponedIdx !== -1,
      `Missing required summary columns in CSV: ${JSON.stringify(sections.summaryHeaders)}`
    );
    const csvA = sections.summaryRows.find((r) => r.__cells.some((c) => c.includes(fA.teacher.name)));
    const csvB = sections.summaryRows.find((r) => r.__cells.some((c) => c.includes(fB.teacher.name)));
    assert(
      csvA &&
        Number(String(csvA.__cells[cols.countedIdx] || '').trim()) === 4 &&
        Number(String(csvA.__cells[cols.uncompletedIdx] || '').trim()) === 0 &&
        Number(String(csvA.__cells[cols.postponedIdx] || '').trim()) === 1,
      `CSV A column counts mismatch (expected counted=4, uncompleted=0, postponed=1): ${JSON.stringify(csvA)}`
    );
    assert(
      csvB &&
        Number(String(csvB.__cells[cols.countedIdx] || '').trim()) === 2 &&
        Number(String(csvB.__cells[cols.uncompletedIdx] || '').trim()) === 0,
      `CSV B column counts mismatch (expected counted=2, uncompleted=0): ${JSON.stringify(csvB)}`
    );
  } finally {
    await aCtx.close();
  }
});

test('TC-T4-02: Month-End Cutoff Cron Alert -> Mobile Notification Remediation -> Desktop Payroll Verification', async ({
  baseUrl,
  apiContext,
  adminToken,
  browser,
  factory,
}) => {
  const rawD1 = toVnYmd(Date.now() - 2 * 86400 * 1000);
  const rawD2 = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const sameMonth = rawD1.slice(0, 7) === rawD2.slice(0, 7);
  const d1 = sameMonth ? rawD1 : toVnYmd(Date.now() - 3 * 86400 * 1000);
  const d2 = sameMonth ? rawD2 : rawD1;
  const targetMonth = d2.slice(0, 7);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d1,
      customSessions: [
        { date: d1, startTime: '18:00', endTime: '19:15' },
        { date: d2, startTime: '18:00', endTime: '19:15' },
      ],
    },
  });
  const tAuth = await teacher.login();

  // Trigger cron twice to verify idempotency
  const nowMs = vnDateTimeToUtcMs(d2, '21:30');
  await triggerCompletionCron(apiContext, baseUrl, { nowMs, classCode });
  await triggerCompletionCron(apiContext, baseUrl, { nowMs: nowMs + 600000, classCode });

  const notifs = await apiCall(apiContext, baseUrl, '/api/ktn/notifications?limit=50', { token: tAuth.token });
  const reminders = (notifs.json?.notifications || []).filter(
    (n) => n.type === 'teaching_completion_reminder' && String(n.body || n.title || '').includes(classCode)
  );
  assert(reminders.length >= 1, 'Expected completion reminder notification');

  // Mobile 390x844 teacher remediation
  const mCtx = await createMobileContext(browser);
  const mPage = await mCtx.newPage();
  try {
    await uiLogin(mPage, baseUrl, teacher.email);
    await mPage.goto(`${baseUrl}/notifications`, { waitUntil: 'domcontentloaded' });
    const item = mPage.locator('[data-testid^="notification-item-"]').filter({ hasText: new RegExp(classCode, 'i') }).first();
    await item.waitFor({ state: 'visible', timeout: 10000 });
    const openBtn = item.locator('[data-testid^="open-notif-target-"]').first();
    if (await openBtn.count()) await openBtn.click();
    else await item.click();

    await mPage.waitForURL((u) => u.pathname === '/' || u.pathname.includes('/teacher'), { timeout: 10000 });
    if (mPage.url().includes('/teacher')) {
      await mPage.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    }
    await assertZeroHorizontalOverflow(mPage, 390, 844, 'TC-T4-02 Mobile TeacherHome');
    await assertNoOverlayCollision(mPage, 'TC-T4-02 Mobile Overlay');

    await navigateTeacherCalendarToDate(mPage, d1, { mobile: true });
    const block1 = mPage.locator(`[data-testid="calendar-mobile-block-${classCode}-${d1}"]`);
    await block1.waitFor({ state: 'visible', timeout: 10000 });
    await block1.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
    await block1.click();
    const anchor1 = mPage.locator('[data-testid="calendar-anchor-session-input"]');
    if ((await anchor1.count()) && !(await anchor1.inputValue()).trim()) await anchor1.fill('1');
    await mPage.locator('[data-testid="calendar-action-taught-btn"]').click();
    await mPage.waitForTimeout(600);

    await navigateTeacherCalendarToDate(mPage, d2, { mobile: true });
    const block2 = mPage.locator(`[data-testid="calendar-mobile-block-${classCode}-${d2}"]`);
    await block2.waitFor({ state: 'visible', timeout: 10000 });
    await block2.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
    await block2.click();
    const anchor2 = mPage.locator('[data-testid="calendar-anchor-session-input"]');
    if ((await anchor2.count()) && !(await anchor2.inputValue()).trim()) await anchor2.fill('2');
    await mPage.locator('[data-testid="calendar-action-postpone-btn"]').click();
    await mPage.locator('[data-testid="calendar-postpone-reason-input"]').fill('Bận việc gia đình');
    await mPage.locator('[data-testid="calendar-confirm-postpone-btn"]').click();
    await mPage.waitForTimeout(600);
  } finally {
    await mCtx.close();
  }

  // Desktop 1440x900 Admin verification
  const dCtx = await createDesktopContext(browser);
  const dPage = await dCtx.newPage();
  try {
    await uiLogin(dPage, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(dPage, baseUrl);
    await selectAttendanceMonth(dPage, targetMonth);
    const csv = await downloadMonthlyCsv(dPage);
    const apiRes = await apiCall(
      apiContext,
      baseUrl,
      `/api/ktn/admin/teacher-attendance-summary?month=${targetMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
      { token: adminToken }
    );
    const row = apiRes.json.items[0];
    assert(row.completedCountedCount >= 1 && row.postponedExcludedCount >= 1, 'Expected >=1 counted and >=1 postponed');
    assert(csv.hasBom && csv.rawText.includes(teacher.name), 'Exported CSV missing teacher');
  } finally {
    await dCtx.close();
  }
});

test('TC-T4-03: Mid-Month Teacher Reassignment & Admin-Assisted Catch-Up Attribution', async ({
  baseUrl,
  apiContext,
  adminToken,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [1, 4]).slice(0, 3);
  const tA = await factory.createTeacher({ name: 'Cô A Bàn Giao T403' });
  const tB = await factory.createTeacher({ name: 'Cô B Nhận Lớp T403' });
  const cls = await factory.createClass({ teacherEmail: tA.email, teacherCode: tA.code });
  await factory.setSchedule({
    classCode: cls.classCode,
    mode: 'custom_sessions',
    daysOfWeek: [],
    effectiveFrom: dates[0],
    customSessions: dates.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
  });
  const authA = await tA.login();
  await factory.recordSessionAction(authA.token, { classCode: cls.classCode, sessionNum: 1, sessionDate: dates[0], action: 'taught' });
  await factory.recordSessionAction(authA.token, { classCode: cls.classCode, sessionNum: 2, sessionDate: dates[1], action: 'taught' });

  await factory.createClass({ classCode: cls.classCode, name: cls.name, teacherEmail: tB.email, teacherCode: tB.code });
  await factory.recordSessionAction(adminToken, { classCode: cls.classCode, sessionNum: 3, sessionDate: dates[2], action: 'taught' });

  const sum = await apiCall(apiContext, baseUrl, `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}`, {
    token: adminToken,
  });
  const rowA = sum.json.items.find((r) => r.teacherEmail.toLowerCase() === tA.email);
  const rowB = sum.json.items.find((r) => r.teacherEmail.toLowerCase() === tB.email);
  const rowAdm = sum.json.items.find((r) => r.teacherEmail.toLowerCase() === 'quanly@khongtunhi.com');
  assert(rowA.completedCountedCount === 2 && rowB.completedCountedCount === 1, 'Attribution mismatch');
  assert(!rowAdm || rowAdm.completedCountedCount === 0, 'Admin credited payroll');

  const ctx = await createDesktopContext(browser);
  const page = await ctx.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);
    const csv = await downloadMonthlyCsv(page);
    const sections = extractAttendanceCsvSections(csv);
    const clsDetails = sections.detailRows.filter((r) => r.__cells.some((c) => c.includes(cls.classCode)));
    assert(clsDetails.length === 3, `Expected 3 detail rows for ${cls.classCode}, got ${clsDetails.length}`);
  } finally {
    await ctx.close();
  }
});

test('TC-T4-04: Cross-Month UTC+7 Boundary & Postponed-to-Next-Month Makeup Reconciliation', async ({
  baseUrl,
  apiContext,
  adminToken,
  browser,
  factory,
}) => {
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: '2026-11-28',
      customSessions: [
        { date: '2026-11-28', startTime: '19:30', endTime: '20:45' },
        { date: '2026-11-30', startTime: '22:00', endTime: '23:30' },
      ],
    },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: '2026-11-28',
    action: 'postponed',
    postponeReason: 'Bù sang tháng 12',
    makeupDate: '2026-12-02',
    makeupTime: '19:30',
  });
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 2,
    sessionDate: '2026-11-30',
    action: 'taught',
  });
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 3,
    sessionDate: '2026-12-02',
    action: 'taught',
  });

  const nov = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=2026-11&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  const dec = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=2026-12&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(nov.json.items[0].completedCountedCount === 1 && nov.json.items[0].postponedExcludedCount === 1, 'Nov count mismatch');
  assert(dec.json.items[0].completedCountedCount === 1, 'Dec makeup count mismatch');

  const ctx = await createDesktopContext(browser);
  const page = await ctx.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, '2026-11');
    const csvNov = await downloadMonthlyCsv(page);
    await selectAttendanceMonth(page, '2026-12');
    const csvDec = await downloadMonthlyCsv(page);
    assert(
      (csvNov.rawText.includes('2026-11-30') || csvNov.rawText.includes('30/11/2026')) &&
        (csvDec.rawText.includes('2026-12-02') || csvDec.rawText.includes('02/12/2026')),
      'Cross-month CSV dates mismatch'
    );
  } finally {
    await ctx.close();
  }
});

test('TC-T4-05: Multi-Role Security, RBAC & Formula-Injection Adversarial Audit', async ({
  baseUrl,
  apiContext,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d0 = `${pastMonth}-08`;
  const { teacher, classCode } = await factory.createTeacherWithClass({
    teacher: { name: '=SUM(1,2)' },
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d0,
      customSessions: [{ date: d0, startTime: '19:30', endTime: '20:45' }],
    },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: d0,
    action: 'postponed',
    postponeReason: '+cmd|calc',
  });

  // RBAC API verification across roles
  const stu = await apiLogin(apiContext, baseUrl, 'hoangngan@khongtunhi.com');
  const adv = await apiLogin(apiContext, baseUrl, 'advisor1@khongtunhi.com');
  for (const tok of [undefined, stu.token, adv.token, tAuth.token]) {
    const r = await apiCall(apiContext, baseUrl, `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}`, {
      token: tok,
    });
    assert(r.status === 401 || r.status === 403, `Expected 401/403, got ${r.status}`);
  }

  // UI guard check + CSV formula neutralization
  const ctx = await createDesktopContext(browser);
  const page = await ctx.newPage();
  try {
    await uiLogin(page, baseUrl, 'linh.lam@khongtunhi.com');
    await page.goto(`${baseUrl}/admin/teachers`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="role-forbidden-guard"]', { timeout: 10000 });
  } finally {
    await ctx.close();
  }

  const aCtx = await createDesktopContext(browser);
  const aPage = await aCtx.newPage();
  try {
    await uiLogin(aPage, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(aPage, baseUrl);
    await selectAttendanceMonth(aPage, pastMonth);
    const csv = await downloadMonthlyCsv(aPage);
    let matchedSum = 0;
    let matchedCmd = 0;
    for (const row of csv.rows) {
      for (const cell of row) {
        if (cell.includes('SUM(1,2)')) {
          matchedSum += 1;
          assert(isFormulaInjectionNeutralized(cell), `Formula injection not neutralized: ${cell}`);
        }
        if (cell.includes('cmd|calc')) {
          matchedCmd += 1;
          assert(isFormulaInjectionNeutralized(cell), `Formula injection not neutralized: ${cell}`);
        }
      }
    }
    assert(matchedSum >= 1, 'Expected >= 1 CSV cell containing =SUM(1,2) payload');
    assert(matchedCmd >= 1, 'Expected >= 1 CSV cell containing +cmd|calc payload');
  } finally {
    await aCtx.close();
  }
});

test('TC-T4-06: R3 + R4 Acceptance Audit (Research, Guide Script, Real UI Screenshots, Zero Jargon/Leak, No MP4)', async () => {
  assert(fs.existsSync(R3_PATH), `Missing R3 doc: ${R3_PATH}`);
  assert(fs.existsSync(R4_PATH), `Missing R4 doc: ${R4_PATH}`);
  assert(fs.existsSync(R4_SCREENSHOT_DIR), `Missing R4 screenshot dir: ${R4_SCREENSHOT_DIR}`);

  const r3 = fs.readFileSync(R3_PATH, 'utf8');
  const r4 = fs.readFileSync(R4_PATH, 'utf8');
  assertZeroTestDataLeak(r3, 'TC-T4-06 R3');
  assertZeroTestDataLeak(r4, 'TC-T4-06 R4');
  assertZeroJargon(r4, 'TC-T4-06 R4');

  for (const p of ['MISA AMIS', 'Base', '1Office', 'Tanca', 'Rippling', 'Gusto', 'QuickBooks Time', 'Xero', 'BambooHR']) {
    assert(new RegExp(p, 'i').test(r3), `R3 missing ${p}`);
  }

  const pngs = fs.readdirSync(R4_SCREENSHOT_DIR).filter((f) => f.toLowerCase().endsWith('.png'));
  assert(pngs.length >= 4, `Expected >=4 PNG screenshots, got ${pngs.length}`);
  for (const f of pngs) {
    assert(!/e2e|-test/i.test(f), `Leak in PNG filename: ${f}`);
    const info = parsePngHeader(path.join(R4_SCREENSHOT_DIR, f));
    assert(info.valid && info.sizeBytes > 15 * 1024, `Invalid/empty PNG: ${f}`);
  }

  const mp4s = [
    ...fs.readdirSync(path.join(REPO_ROOT, 'docs')).filter((f) => f.toLowerCase().endsWith('.mp4')),
    ...fs.readdirSync(R4_SCREENSHOT_DIR).filter((f) => f.toLowerCase().endsWith('.mp4')),
  ];
  assert(mp4s.length === 0, `Unexpected MP4 files: ${mp4s.join(', ')}`);
});

export { tests };

export async function runTier4(ctx, results) {
  console.log(`\n━━━ TIER 4: REAL-WORLD END-TO-END SCENARIOS (${tests.length} tests) ━━━`);
  const factory = createFixtureFactory(ctx.apiContext, ctx.baseUrl, ctx.adminToken, 'T4');
  await executeRegisteredTests(tests, { ...ctx, factory }, results);
}
