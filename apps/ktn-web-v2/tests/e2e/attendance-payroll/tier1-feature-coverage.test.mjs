/**
 * Tier 1: Feature Coverage (45 Tests — 5 per Feature F1–F9)
 * Covers R1–R4 baseline equivalence classes via opaque-box public HTTP API,
 * real Playwright Chromium UI, file downloads, and disk deliverables.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  REPO_ROOT,
  apiCall,
  assert,
  assertZeroHorizontalOverflow,
  assertZeroJargon,
  attachPageErrorCollector,
  captureFailureScreenshot,
  createDesktopContext,
  createMobileContext,
  createTestRegistry,
  executeRegisteredTests,
  extractAttendanceCsvSections,
  findSummaryCsvColumnIndices,
  getWebTableColumnIndices,
  navigateTeacherCalendarToDate,
  normalizeVietnameseText,
  parseBomCsv,
  parsePngHeader,
  triggerCompletionCron,
  uiLogin,
} from './harness.mjs';
import {
  addDaysYmd,
  computeExpectedOccurrences,
  createFixtureFactory,
  findDatesInRange,
  getCompletedPastMonth,
  getCurrentVnMonth,
  getMonthRange,
  toVnYmd,
  vnDateTimeToUtcMs,
} from './fixtures.mjs';

const { tests, test } = createTestRegistry('Tier 1');

// Helper: build common resilient locators for M2/M3 UI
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
          .filter({ hasText: new RegExp(ym.slice(0, 4)) })
          .first();
    await monthSelect.selectOption(ym);
  }
  await page.waitForTimeout(400);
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

async function getExportSpreadsheetButton(page) {
  const primary = page.locator('[data-testid="export-teacher-attendance-btn"]');
  if ((await primary.count()) > 0) {
    return primary.first();
  }
  return page
    .locator('[data-testid="teacher-monthly-attendance-panel"]')
    .getByRole('button', {
      name: /Tải bảng tính|Xuất bảng chấm công|Tải bảng chấm công|Xuất Excel/i,
    })
    .first();
}

// ============================================================================
// F1: Fix Broken Admin Teacher Stats & Audit (5 tests)
// ============================================================================

test('TC-T1-F1-01: GET /api/ktn/teachers computes confirmedSessionsCount from real taught sessions', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const occDates = findDatesInRange(start, end, [2, 5]);
  assert(occDates.length >= 2, 'Expected >=2 Tue/Fri dates in past month');

  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: { daysOfWeek: [2, 5], effectiveFrom: start, effectiveUntil: end },
  });
  const tAuth = await teacher.login();

  for (let i = 0; i < 2; i++) {
    const act = await factory.recordSessionAction(tAuth.token, {
      classCode,
      sessionNum: i + 1,
      sessionDate: occDates[i],
      action: 'taught',
    });
    assert(act.ok, `session-action taught failed: ${act.status} ${act.text}`);
  }

  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/teachers?q=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(res.status === 200 && res.json?.ok, `GET /api/ktn/teachers failed: ${res.status}`);
  const found = (res.json.teachers || []).find(
    (t) => String(t.email || '').toLowerCase() === teacher.email
  );
  assert(found, `Teacher ${teacher.email} not returned by GET /api/ktn/teachers`);
  assert(
    Number(found.confirmedSessionsCount) === 2,
    `Expected confirmedSessionsCount === 2, got ${found.confirmedSessionsCount}`
  );
  assert(
    Number(found.confirmedTaughtSessionsCount ?? found.confirmedSessionsCount) === 2,
    `Expected confirmedTaughtSessionsCount === 2, got ${found.confirmedTaughtSessionsCount}`
  );
  assert(
    found.teachingVerificationStatus === 'verified',
    `Expected teachingVerificationStatus === 'verified', got ${found.teachingVerificationStatus}`
  );
});

test('TC-T1-F1-02: GET /api/ktn/teachers does NOT fall back to gradedHomeworksCount', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: { daysOfWeek: [1, 4], effectiveFrom: start, effectiveUntil: end },
  });
  const tAuth = await teacher.login();
  await factory.seedAndGradeHomework({ teacherToken: tAuth.token, classCode });

  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/teachers?q=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(res.status === 200, `Expected HTTP 200, got ${res.status}`);
  const found = (res.json?.teachers || []).find(
    (t) => String(t.email || '').toLowerCase() === teacher.email
  );
  assert(found, 'Teacher not found in response');
  if (found.gradedHomeworksCount !== undefined) {
    assert(
      Number(found.gradedHomeworksCount) >= 1,
      `Expected gradedHomeworksCount >= 1 after grading, got ${found.gradedHomeworksCount}`
    );
  }
  assert(
    Number(found.confirmedSessionsCount) === 0,
    `Expected confirmedSessionsCount === 0, got ${found.confirmedSessionsCount}`
  );
  assert(
    Number(found.confirmedTaughtSessionsCount ?? 0) === 0,
    `Expected confirmedTaughtSessionsCount === 0, got ${found.confirmedTaughtSessionsCount}`
  );
  assert(
    found.teachingVerificationStatus !== 'verified',
    `Expected teachingVerificationStatus !== 'verified', got ${found.teachingVerificationStatus}`
  );
});

test('TC-T1-F1-03: GET /api/ktn/teachers computes scheduledSessionsCount from CLASS_SCHEDULE_CONFIG (not daysOfWeek * 4)', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const curMonth = getCurrentVnMonth();
  const effFrom = `${curMonth}-01`;
  const effUntil = `${curMonth}-10`;
  const expectedDates = findDatesInRange(effFrom, effUntil, [1, 3]);
  // In any 10-day span with 2 days/week (Mon/Wed), there are 2 or 3 occurrences, strictly != 8
  assert(
    expectedDates.length >= 2 && expectedDates.length <= 4 && expectedDates.length !== 8,
    `Expected 2..4 occurrences in 10-day range, got ${expectedDates.length}`
  );

  const { teacher } = await factory.createTeacherWithClass({
    schedule: { daysOfWeek: [1, 3], effectiveFrom: effFrom, effectiveUntil: effUntil },
  });

  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/teachers?q=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(res.status === 200, `GET /api/ktn/teachers failed: ${res.status}`);
  const found = (res.json?.teachers || []).find(
    (t) => String(t.email || '').toLowerCase() === teacher.email
  );
  assert(found, 'Teacher not found');
  assert(
    Number(found.scheduledSessionsCount) === expectedDates.length,
    `Expected scheduledSessionsCount === ${expectedDates.length} (not 8), got ${found.scheduledSessionsCount}`
  );
  assert(Number(found.scheduledSessionsCount) !== 8, 'Must not use legacy daysOfWeek * 4 heuristic');
});

test('TC-T1-F1-04: GET /api/ktn/admin/teachers/search returns enriched teaching stats', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const occDates = findDatesInRange(start, end, [2, 6]);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: { daysOfWeek: [2, 6], effectiveFrom: start, effectiveUntil: end },
  });
  const tAuth = await teacher.login();
  for (let i = 0; i < 2; i++) {
    const r = await factory.recordSessionAction(tAuth.token, {
      classCode,
      sessionNum: i + 1,
      sessionDate: occDates[i],
      action: 'taught',
    });
    assert(r.ok, `session-action failed: ${r.status}`);
  }

  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teachers/search?q=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(res.status === 200, `Expected HTTP 200, got ${res.status}`);
  const items = res.json?.items || res.json?.teachers || [];
  const found = items.find((t) => String(t.email || '').toLowerCase() === teacher.email);
  assert(found, `Teacher ${teacher.email} missing from search results`);
  assert(
    Number(found.confirmedTaughtSessionsCount ?? found.confirmedSessionsCount) === 2,
    `Expected confirmedTaughtSessionsCount === 2, got ${found.confirmedTaughtSessionsCount}`
  );
  assert(
    found.teachingVerificationStatus === 'verified',
    `Expected verified status, got ${found.teachingVerificationStatus}`
  );
});

test('TC-T1-F1-05: TeacherDetailDrawer Tab Dạy học renders live synced counts after Đã dạy', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const occDates = findDatesInRange(start, end, [1, 5]);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: { daysOfWeek: [1, 5], effectiveFrom: start, effectiveUntil: end },
  });
  const tAuth = await teacher.login();
  for (let i = 0; i < 3; i++) {
    const r = await factory.recordSessionAction(tAuth.token, {
      classCode,
      sessionNum: i + 1,
      sessionDate: occDates[i],
      action: 'taught',
    });
    assert(r.ok, `session-action ${i + 1} failed: ${r.status}`);
  }

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  const collector = attachPageErrorCollector(page);
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await page.goto(`${baseUrl}/admin/teachers`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="admin-teachers-section"]', { timeout: 15000 });

    const searchInput = page
      .locator('[data-testid="admin-teachers-section"] input[type="search"], [data-testid="admin-teachers-section"] input[placeholder*="Tìm" i]')
      .first();
    if (await searchInput.count()) {
      await searchInput.fill(teacher.email);
      await page.waitForTimeout(450);
    }

    const openBtn = page.locator(`[data-testid="admin-open-teacher-btn-${teacher.email}"]`).first();
    await openBtn.waitFor({ state: 'visible', timeout: 10000 });
    await openBtn.click();

    await page.waitForSelector('[data-testid="teacher-detail-drawer"]', { timeout: 10000 });
    await page.locator('[data-testid="teacher-drawer-tab-teaching"]').click();
    await page.waitForSelector('[data-testid="teacher-drawer-teaching-panel"]', { timeout: 10000 });

    const confirmedText = await page
      .locator('[data-testid="teacher-drawer-confirmed-sessions"]')
      .textContent();
    assert(
      /\b3\b/.test(confirmedText || ''),
      `Expected confirmed sessions '3 buổi', got: ${confirmedText}`
    );
    const badge = page.locator('[data-testid="teacher-verified-sessions-badge"]');
    await badge.waitFor({ state: 'visible', timeout: 5000 });
    const badgeText = await badge.textContent();
    assert(/\b3\b/.test(badgeText || ''), `Expected verified badge to include 3, got: ${badgeText}`);
    collector.assertClean('TC-T1-F1-05');
  } catch (err) {
    await captureFailureScreenshot(page, 'TC-T1-F1-05');
    throw err;
  } finally {
    await context.close();
  }
});

// ============================================================================
// F2: DB Migration & Pending Completion Engine + Cron (5 tests)
// ============================================================================

test('TC-T1-F2-01: POST /api/ktn/teacher/session-action persists taught_by_email & teacher_code', async ({
  baseUrl,
  apiContext,
  factory,
}) => {
  const pastDate = toVnYmd(Date.now() - 2 * 86400 * 1000);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    teacher: { code: 'GV-F2-01' },
    schedule: { daysOfWeek: [0, 1, 2, 3, 4, 5, 6], effectiveFrom: addDaysYmd(pastDate, -3) },
  });
  const tAuth = await teacher.login();

  const act = await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: pastDate,
    action: 'taught',
  });
  assert(act.status === 200 && act.json?.ok, `Expected 200 ok, got ${act.status} ${act.text}`);

  const sessRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/class-sessions?classCode=${encodeURIComponent(classCode)}`,
    { token: tAuth.token }
  );
  assert(sessRes.status === 200, `GET /api/ktn/class-sessions failed: ${sessRes.status}`);
  const row = (sessRes.json?.sessions || []).find((s) => Number(s.session_num) === 1);
  assert(row, 'Session 1 row not persisted');
  assert(row.status === 'taught', `Expected status === 'taught', got ${row.status}`);
  assert(Boolean(row.taught_at) && !Number.isNaN(Date.parse(row.taught_at)), `Invalid taught_at: ${row.taught_at}`);
  assert(
    String(row.taught_by_email || '').toLowerCase() === teacher.email,
    `Expected taught_by_email === ${teacher.email}, got ${row.taught_by_email}`
  );
  assert(
    String(row.teacher_code || '').toUpperCase() === teacher.code,
    `Expected teacher_code === ${teacher.code}, got ${row.teacher_code}`
  );
});

test('TC-T1-F2-02: GET /api/ktn/teacher/pending-completions detects past scheduled unconfirmed sessions', async ({
  baseUrl,
  apiContext,
  factory,
}) => {
  const pastDate1 = toVnYmd(Date.now() - 4 * 86400 * 1000);
  const pastDate2 = toVnYmd(Date.now() - 2 * 86400 * 1000);
  const futureDate = toVnYmd(Date.now() + 3 * 86400 * 1000);

  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: pastDate1,
      customSessions: [
        { date: pastDate1, startTime: '18:00', endTime: '19:15' },
        { date: pastDate2, startTime: '18:00', endTime: '19:15' },
        { date: futureDate, startTime: '18:00', endTime: '19:15' },
      ],
    },
  });
  const tAuth = await teacher.login();

  const mark1 = await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: pastDate1,
    action: 'taught',
  });
  assert(mark1.ok, `Marking pastDate1 taught failed: ${mark1.status}`);

  const pendRes = await apiCall(apiContext, baseUrl, '/api/ktn/teacher/pending-completions', {
    token: tAuth.token,
  });
  assert(pendRes.status === 200 && pendRes.json?.ok, `pending-completions failed: ${pendRes.status} ${pendRes.text}`);
  assert(
    String(pendRes.json.teacherEmail || '').toLowerCase() === teacher.email,
    `teacherEmail mismatch: ${pendRes.json.teacherEmail}`
  );
  assert(
    Number(pendRes.json.pendingCount) === 1 && Array.isArray(pendRes.json.items) && pendRes.json.items.length === 1,
    `Expected exactly 1 pending completion (${pastDate2}), got count=${pendRes.json.pendingCount}: ${JSON.stringify(pendRes.json.items)}`
  );
  const item = pendRes.json.items[0];
  assert(item.classCode === classCode, `Expected classCode ${classCode}, got ${item.classCode}`);
  assert(item.sessionDate === pastDate2, `Expected sessionDate ${pastDate2}, got ${item.sessionDate}`);
  assert(item.status === 'uncompleted_excluded', `Expected status uncompleted_excluded, got ${item.status}`);
  assert(Number(item.hoursOverdue) > 0, `Expected hoursOverdue > 0, got ${item.hoursOverdue}`);
});

test('TC-T1-F2-03: Pending completions resolves once teacher marks Đã dạy', async ({
  baseUrl,
  apiContext,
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
  const tAuth = await teacher.login();

  const before = await apiCall(apiContext, baseUrl, '/api/ktn/teacher/pending-completions', {
    token: tAuth.token,
  });
  assert(before.status === 200 && Number(before.json?.pendingCount) === 1, 'Expected 1 pending initially');

  const mark = await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: pastDate,
    action: 'taught',
  });
  assert(mark.ok, `session-action failed: ${mark.status}`);

  const after = await apiCall(apiContext, baseUrl, '/api/ktn/teacher/pending-completions', {
    token: tAuth.token,
  });
  assert(after.status === 200, `pending-completions failed: ${after.status}`);
  assert(
    Number(after.json?.pendingCount) === 0 && (after.json?.items || []).length === 0,
    `Expected 0 pending completions after taught, got ${after.json?.pendingCount}`
  );
});

test('TC-T1-F2-04: Reminder cron emits teaching_completion_reminder notification for overdue sessions', async ({
  baseUrl,
  apiContext,
  factory,
}) => {
  const pastDate = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: pastDate,
      customSessions: [{ date: pastDate, startTime: '18:00', endTime: '19:15' }],
    },
  });
  const tAuth = await teacher.login();
  const twoHoursAfterMs = vnDateTimeToUtcMs(pastDate, '21:15');

  const cronRes = await triggerCompletionCron(apiContext, baseUrl, {
    nowMs: twoHoursAfterMs,
    nowIso: new Date(twoHoursAfterMs).toISOString(),
    classCode,
  });
  assert(cronRes.effective.ok, `Cron trigger failed: ${cronRes.effective.status} ${cronRes.effective.text}`);

  const notifRes = await apiCall(apiContext, baseUrl, '/api/ktn/notifications?limit=50', {
    token: tAuth.token,
  });
  assert(notifRes.status === 200, `GET /api/ktn/notifications failed: ${notifRes.status}`);
  const reminders = (notifRes.json?.notifications || []).filter(
    (n) =>
      n.type === 'teaching_completion_reminder' &&
      (String(n.classCode || n.metadata?.classCode || '').toUpperCase() === classCode ||
        String(n.body || '').includes(classCode) ||
        String(n.title || '').includes(classCode))
  );
  assert(
    reminders.length >= 1,
    `Expected teaching_completion_reminder notification for ${classCode}, got ${JSON.stringify(notifRes.json?.notifications)}`
  );
  assert(
    Boolean(reminders[0].title) && Boolean(reminders[0].body),
    'Reminder notification must have non-empty title and body'
  );
  assert(reminders[0].read === false, 'New reminder notification should start unread');
});

test('TC-T1-F2-05: Reminder cron is idempotent across repeated ticks', async ({
  baseUrl,
  apiContext,
  factory,
}) => {
  const pastDate = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: pastDate,
      customSessions: [{ date: pastDate, startTime: '18:00', endTime: '19:15' }],
    },
  });
  const tAuth = await teacher.login();
  const nowMs = vnDateTimeToUtcMs(pastDate, '21:30');

  await triggerCompletionCron(apiContext, baseUrl, { nowMs, classCode });
  await triggerCompletionCron(apiContext, baseUrl, { nowMs: nowMs + 15 * 60 * 1000, classCode });

  const notifRes = await apiCall(apiContext, baseUrl, '/api/ktn/notifications?limit=50', {
    token: tAuth.token,
  });
  assert(notifRes.status === 200, `GET /api/ktn/notifications failed: ${notifRes.status}`);
  const matching = (notifRes.json?.notifications || []).filter(
    (n) =>
      n.type === 'teaching_completion_reminder' &&
      (String(n.classCode || n.metadata?.classCode || '').toUpperCase() === classCode ||
        String(n.body || '').includes(classCode))
  );
  assert(
    matching.length === 1,
    `Expected exactly 1 idempotent reminder notification, got ${matching.length}`
  );
});

// ============================================================================
// F3: Strict Completed-Only Payroll Rule (5 tests)
// ============================================================================

test('TC-T1-F3-01: Only status === taught sessions count toward payable total', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [1, 4]).slice(0, 5);
  assert(dates.length === 5, 'Expected 5 Mon/Thu dates in past month');

  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: dates.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  const tAuth = await teacher.login();

  // 2 taught, 2 unmarked (scheduled), 1 postponed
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
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 5,
    sessionDate: dates[4],
    action: 'postponed',
    postponeReason: 'Lịch nghỉ nội bộ',
  });

  const sumRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(sumRes.status === 200 && sumRes.json?.ok, `Summary API failed: ${sumRes.status} ${sumRes.text}`);
  const row = (sumRes.json.items || []).find((r) => r.teacherEmail.toLowerCase() === teacher.email);
  assert(row, 'Teacher row missing in summary');
  assert(row.completedCountedCount === 2, `Expected 2 counted, got ${row.completedCountedCount}`);
  assert(row.uncompletedExcludedCount === 2, `Expected 2 uncompletedExcluded, got ${row.uncompletedExcludedCount}`);
  assert(row.postponedExcludedCount === 1, `Expected 1 postponedExcluded, got ${row.postponedExcludedCount}`);

  const details = (sumRes.json.sessionDetails || []).filter(
    (s) => s.teacherEmail.toLowerCase() === teacher.email
  );
  const paid = details.filter((s) => s.isCountedForPayroll === true && s.countedValue === 1);
  const unpaid = details.filter((s) => s.isCountedForPayroll === false && s.countedValue === 0);
  assert(paid.length === 2 && unpaid.length === 3, `Expected 2 paid and 3 unpaid details, got ${paid.length}/${unpaid.length}`);
});

test('TC-T1-F3-02: Past session with student attendance marked but NO taught confirmation = 0 pay', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start } = getMonthRange(pastMonth);
  const sessionDate = addDaysYmd(start, 2);

  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: [{ date: sessionDate, startTime: '19:30', endTime: '20:45' }],
    },
  });
  const tAuth = await teacher.login();
  const student = await factory.seedStudentInClass({ classCode });

  // Mark student attendance ONLY — do NOT call session-action taught
  await factory.recordStudentAttendance(tAuth.token, {
    classCode,
    sessionNum: 1,
    date: sessionDate,
    records: [{ studentEmail: student.email, studentName: student.name, status: 'present' }],
  });

  const sumRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(sumRes.status === 200, `Summary failed: ${sumRes.status}`);
  const row = (sumRes.json?.items || [])[0];
  assert(row, 'Teacher row missing');
  assert(row.completedCountedCount === 0, `Student attendance alone must NOT pay: got ${row.completedCountedCount}`);
  assert(row.uncompletedExcludedCount === 1, `Expected 1 uncompletedExcluded, got ${row.uncompletedExcludedCount}`);
  const d = (sumRes.json.sessionDetails || [])[0];
  assert(
    d && d.isCountedForPayroll === false && d.countedValue === 0 && d.sessionStatus === 'uncompleted_excluded',
    `Unexpected detail row: ${JSON.stringify(d)}`
  );
});

test('TC-T1-F3-03: Postponed, cancelled, and holiday sessions excluded from payable AND uncompleted counts', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [3, 6]).slice(0, 2);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'weekly',
      daysOfWeek: [3, 6],
      effectiveFrom: dates[0],
      effectiveUntil: dates[1],
      exceptions: [{ date: dates[1], status: 'holiday', note: 'Nghỉ lễ' }],
    },
  });
  const tAuth = await teacher.login();

  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: dates[0],
    action: 'postponed',
    postponeReason: 'Bận đột xuất',
  });

  const sumRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(sumRes.status === 200, `Summary failed: ${sumRes.status}`);
  const row = (sumRes.json?.items || [])[0];
  assert(row, 'Teacher row missing');
  assert(row.completedCountedCount === 0, `Expected 0 counted, got ${row.completedCountedCount}`);
  assert(row.uncompletedExcludedCount === 0, `Expected 0 uncompletedExcluded, got ${row.uncompletedExcludedCount}`);
  assert(row.postponedExcludedCount === 2, `Expected 2 postponedExcluded, got ${row.postponedExcludedCount}`);
  for (const d of sumRes.json.sessionDetails || []) {
    assert(d.isCountedForPayroll === false && d.countedValue === 0, 'Excluded session must have 0 pay');
  }
});

test('TC-T1-F3-04: Future scheduled sessions in current month neither counted nor flagged overdue', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const tomorrow = toVnYmd(Date.now() + 2 * 86400 * 1000);
  const later = toVnYmd(Date.now() + 4 * 86400 * 1000);
  // Ensure we query the month containing `tomorrow`
  const targetMonth = tomorrow.slice(0, 7);
  const customDates = [tomorrow, ...(later.startsWith(`${targetMonth}-`) ? [later] : [])];

  const { teacher } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: tomorrow,
      customSessions: customDates.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });

  const sumRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${targetMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(sumRes.status === 200, `Summary failed: ${sumRes.status}`);
  const row = (sumRes.json?.items || [])[0];
  assert(row, 'Teacher row missing for future month');
  assert(row.completedCountedCount === 0, `Future session must not count: ${row.completedCountedCount}`);
  assert(row.uncompletedExcludedCount === 0, `Future session must not be flagged overdue: ${row.uncompletedExcludedCount}`);
  for (const d of sumRes.json.sessionDetails || []) {
    assert(
      d.isCountedForPayroll === false && d.countedValue === 0 && d.sessionStatus === 'upcoming_scheduled',
      `Expected upcoming_scheduled with 0 pay, got ${JSON.stringify(d)}`
    );
  }
});

test('TC-T1-F3-05: Marking Hoãn then rescheduling makeup & marking makeup Đã dạy counts only taught makeup', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const origDate = `${pastMonth}-05`;
  const makeupDate = `${pastMonth}-08`;

  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: origDate,
      customSessions: [{ date: origDate, startTime: '19:30', endTime: '20:45' }],
    },
  });
  const tAuth = await teacher.login();

  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: origDate,
    action: 'postponed',
    postponeReason: 'Nghỉ ốm',
    makeupDate,
    makeupTime: '19:30',
  });
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 2,
    sessionDate: makeupDate,
    action: 'taught',
  });

  const sumRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(sumRes.status === 200, `Summary failed: ${sumRes.status}`);
  const row = (sumRes.json?.items || [])[0];
  assert(row, 'Teacher row missing');
  assert(row.completedCountedCount === 1, `Expected 1 counted (makeup), got ${row.completedCountedCount}`);
  assert(row.postponedExcludedCount === 1, `Expected 1 postponedExcluded, got ${row.postponedExcludedCount}`);
  assert(row.uncompletedExcludedCount === 0, `Expected 0 uncompletedExcluded, got ${row.uncompletedExcludedCount}`);
});

// ============================================================================
// F4: Teacher Warning UX & 1-Click Completion (5 tests)
// ============================================================================

test('TC-T1-F4-01: TeacherCompletionAlertBanner renders on TeacherHome when pending sessions > 0', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const d1 = toVnYmd(Date.now() - 3 * 86400 * 1000);
  const d2 = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const { teacher } = await factory.createTeacherWithClass({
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

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  const collector = attachPageErrorCollector(page);
  try {
    await uiLogin(page, baseUrl, teacher.email);
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="teacher-home"]', { timeout: 15000 });

    const banner = await getCompletionAlertBanner(page);
    await banner.waitFor({ state: 'visible', timeout: 10000 });
    const text = (await banner.textContent()) || '';
    assert(/\b2\b/.test(text), `Expected pending count '2' in banner, got: ${text}`);
    assert(
      /chưa.*tính công|không.*tính công|chỉ buổi bấm đã dạy|chưa chấm công|chưa xác nhận|hoàn thành/i.test(text),
      `Expected plain-language payroll warning rule in banner, got: ${text}`
    );
    assertZeroJargon(text, 'TC-T1-F4-01 Banner');
    collector.assertClean('TC-T1-F4-01');
  } catch (err) {
    await captureFailureScreenshot(page, 'TC-T1-F4-01');
    throw err;
  } finally {
    await context.close();
  }
});

test('TC-T1-F4-02: 1-click Đã dạy inside warning banner persists and decrements banner count', async ({
  baseUrl,
  apiContext,
  browser,
  factory,
}) => {
  const d1 = toVnYmd(Date.now() - 3 * 86400 * 1000);
  const d2 = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const { teacher } = await factory.createTeacherWithClass({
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

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, teacher.email);
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="teacher-home"]', { timeout: 15000 });

    const banner = await getCompletionAlertBanner(page);
    await banner.waitFor({ state: 'visible', timeout: 10000 });
    const primaryTaughtBtn = banner.locator('[data-testid^="banner-action-taught-"]');
    const taughtBtn = (await primaryTaughtBtn.count()) > 0
      ? primaryTaughtBtn.first()
      : banner.getByRole('button', { name: /Đã dạy|Xác nhận đã dạy/i }).first();
    await taughtBtn.click();
    await page.waitForTimeout(700);

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="teacher-home"]', { timeout: 15000 });

    const pendRes = await apiCall(apiContext, baseUrl, '/api/ktn/teacher/pending-completions', {
      token: tAuth.token,
    });
    assert(
      pendRes.status === 200 && Number(pendRes.json?.pendingCount) === 1,
      `Expected pendingCount === 1 after 1-click Đã dạy, got ${pendRes.json?.pendingCount}`
    );
    const updatedBanner = await getCompletionAlertBanner(page);
    const updatedText = (await updatedBanner.textContent()) || '';
    assert(/\b1\b/.test(updatedText), `Expected banner count '1' after reload, got: ${updatedText}`);
  } catch (err) {
    await captureFailureScreenshot(page, 'TC-T1-F4-02');
    throw err;
  } finally {
    await context.close();
  }
});

test('TC-T1-F4-03: Overdue uncompleted blocks display distinct overdue warning badge on TeacherHome calendar', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const dTaught = toVnYmd(Date.now() - 2 * 86400 * 1000);
  const dOverdue = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: dTaught,
      customSessions: [
        { date: dTaught, startTime: '18:00', endTime: '19:15' },
        { date: dOverdue, startTime: '18:00', endTime: '19:15' },
      ],
    },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: dTaught,
    action: 'taught',
  });

  // Desktop 1440x900 check
  const desktopCtx = await createDesktopContext(browser);
  const dPage = await desktopCtx.newPage();
  try {
    await uiLogin(dPage, baseUrl, teacher.email);
    await dPage.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await navigateTeacherCalendarToDate(dPage, dOverdue);
    const overdueBlock = dPage.locator(`[data-testid="calendar-block-${classCode}-${dOverdue}"]`);
    await overdueBlock.waitFor({ state: 'visible', timeout: 10000 });
    const overdueText = (await overdueBlock.textContent()) || '';
    assert(
      /Chưa xác nhận|Chưa chấm công|Chưa hoàn thành|Chưa tích hoàn thành/i.test(overdueText),
      `Expected overdue badge on desktop block, got: ${overdueText}`
    );

    await navigateTeacherCalendarToDate(dPage, dTaught);
    const taughtBlock = dPage.locator(`[data-testid="calendar-block-${classCode}-${dTaught}"]`);
    await taughtBlock.waitFor({ state: 'visible', timeout: 10000 });
    const taughtText = (await taughtBlock.textContent()) || '';
    assert(/Đã dạy/i.test(taughtText), `Expected Đã dạy badge on taught block, got: ${taughtText}`);
  } finally {
    await desktopCtx.close();
  }

  // Mobile 390x844 check
  const mobileCtx = await createMobileContext(browser);
  const mPage = await mobileCtx.newPage();
  try {
    await uiLogin(mPage, baseUrl, teacher.email);
    await mPage.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await navigateTeacherCalendarToDate(mPage, dOverdue, { mobile: true });
    const mobileBlock = mPage.locator(
      `[data-testid="calendar-mobile-block-${classCode}-${dOverdue}"]`
    );
    await mobileBlock.waitFor({ state: 'visible', timeout: 10000 });
    const mText = (await mobileBlock.textContent()) || '';
    assert(
      /Chưa xác nhận|Chưa chấm công|Chưa hoàn thành|Chưa tích hoàn thành/i.test(mText),
      `Expected overdue badge on mobile block, got: ${mText}`
    );
  } finally {
    await mobileCtx.close();
  }
});

test('TC-T1-F4-04: 1-click Đã dạy inside TeacherClassSheet marks session taught without leaving sheet', async ({
  baseUrl,
  apiContext,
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
  const tAuth = await teacher.login();

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, teacher.email);
    await page.goto(`${baseUrl}/teacher?class=${encodeURIComponent(classCode)}&session=1`, {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForSelector('[data-testid="teacher-class-sheet"]', { timeout: 15000 });
    const header = page.locator('[data-testid="sheet-session-header-1"]');
    await header.waitFor({ state: 'visible', timeout: 10000 });
    const preClickHeaderText = (await header.textContent()) || '';
    assert(
      !/✓\s*Đã dạy/i.test(preClickHeaderText),
      `Header already showed ✓ Đã dạy before click: ${preClickHeaderText}`
    );

    const completionBar = page.locator('[data-testid="sheet-session-completion-bar"]');
    await completionBar.waitFor({ state: 'visible', timeout: 10000 });
    const barText = (await completionBar.textContent()) || '';
    assert(/Buổi\s*1/i.test(barText), `Expected sheet-session-completion-bar to display Buổi 1, got: ${barText}`);
    const btn = completionBar.locator('[data-testid="sheet-confirm-taught-btn"]');
    await btn.click();
    await page.waitForTimeout(700);

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="sheet-session-header-1"]', { timeout: 15000 });
    const headerText = (await page.locator('[data-testid="sheet-session-header-1"]').textContent()) || '';
    assert(
      /✓\s*Đã dạy/i.test(headerText) && headerText !== preClickHeaderText,
      `Expected ✓ Đã dạy badge in sheet header after click (pre="${preClickHeaderText}"), got: ${headerText}`
    );

    const pendRes = await apiCall(apiContext, baseUrl, '/api/ktn/teacher/pending-completions', {
      token: tAuth.token,
    });
    assert(Number(pendRes.json?.pendingCount) === 0, `Expected pendingCount === 0, got ${pendRes.json?.pendingCount}`);
  } catch (err) {
    await captureFailureScreenshot(page, 'TC-T1-F4-04');
    throw err;
  } finally {
    await context.close();
  }
});

test('TC-T1-F4-05: NotificationCenter displays teaching_completion_reminder and navigates cleanly', async ({
  baseUrl,
  apiContext,
  browser,
  factory,
}) => {
  const pastDate = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: pastDate,
      customSessions: [{ date: pastDate, startTime: '18:00', endTime: '19:15' }],
    },
  });
  const nowMs = vnDateTimeToUtcMs(pastDate, '21:30');
  await triggerCompletionCron(apiContext, baseUrl, { nowMs, classCode });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  const collector = attachPageErrorCollector(page);
  try {
    await uiLogin(page, baseUrl, teacher.email);
    await page.goto(`${baseUrl}/notifications`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="notification-center-page"]', { timeout: 15000 });

    const notifItem = page
      .locator('[data-testid^="notification-item-"]')
      .filter({ hasText: new RegExp(classCode, 'i') })
      .first();
    await notifItem.waitFor({ state: 'visible', timeout: 10000 });
    const itemText = (await notifItem.textContent()) || '';
    assert(
      !itemText.includes('teaching_completion_reminder'),
      'Raw enum teaching_completion_reminder must never leak to Vietnamese UI'
    );
    assertZeroJargon(itemText, 'TC-T1-F4-05 Notification');

    const openTarget = notifItem.locator('[data-testid^="open-notif-target-"]').first();
    if (await openTarget.count()) {
      await openTarget.click();
    } else {
      await notifItem.click();
    }
    await page.waitForURL((url) => url.pathname.includes('/teacher') || url.pathname === '/', {
      timeout: 10000,
    });
    assert(
      (await page.locator('[data-testid="role-forbidden-guard"]').count()) === 0,
      'Navigation from reminder must not hit role-forbidden-guard'
    );
    collector.assertClean('TC-T1-F4-05');
  } catch (err) {
    await captureFailureScreenshot(page, 'TC-T1-F4-05');
    throw err;
  } finally {
    await context.close();
  }
});

// ============================================================================
// F5: Monthly Accounting Summary API (5 tests)
// ============================================================================

test('TC-T1-F5-01: Returns complete KPI & teacher rows for selected month YYYY-MM', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dA = findDatesInRange(start, end, [1, 4]).slice(0, 4);
  const dB = findDatesInRange(start, end, [2, 5]).slice(0, 2);

  const fA = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: dA.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  const fB = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: dB.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  const authA = await fA.teacher.login();
  const authB = await fB.teacher.login();

  for (let i = 0; i < 3; i++) {
    await factory.recordSessionAction(authA.token, {
      classCode: fA.classCode,
      sessionNum: i + 1,
      sessionDate: dA[i],
      action: 'taught',
    });
  }
  await factory.recordSessionAction(authB.token, {
    classCode: fB.classCode,
    sessionNum: 1,
    sessionDate: dB[0],
    action: 'taught',
  });
  await factory.recordSessionAction(authB.token, {
    classCode: fB.classCode,
    sessionNum: 2,
    sessionDate: dB[1],
    action: 'postponed',
    postponeReason: 'Nghỉ phép',
  });

  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}`,
    { token: adminToken }
  );
  assert(res.status === 200 && res.json?.ok, `Summary failed: ${res.status}`);
  assert(res.json.month === pastMonth, `Month mismatch: ${res.json.month}`);
  assert(res.json.kpi.totalCountedSessions >= 4, 'Expected totalCountedSessions >= 4');
  assert(res.json.kpi.totalUncompletedExcluded >= 1, 'Expected totalUncompletedExcluded >= 1');
  assert(res.json.kpi.totalPostponedExcluded >= 1, 'Expected totalPostponedExcluded >= 1');
  assert(res.json.kpi.teachersWithMissingConfirmations >= 1, 'Expected teachersWithMissingConfirmations >= 1');

  const rowA = (res.json.items || []).find((r) => r.teacherEmail.toLowerCase() === fA.teacher.email);
  const rowB = (res.json.items || []).find((r) => r.teacherEmail.toLowerCase() === fB.teacher.email);
  assert(
    rowA &&
      rowA.completedCountedCount === 3 &&
      rowA.uncompletedExcludedCount === 1 &&
      rowA.postponedExcludedCount === 0,
    `Teacher A item mismatch: ${JSON.stringify(rowA)}`
  );
  assert(
    rowB &&
      rowB.completedCountedCount === 1 &&
      rowB.uncompletedExcludedCount === 0 &&
      rowB.postponedExcludedCount === 1,
    `Teacher B item mismatch: ${JSON.stringify(rowB)}`
  );
});

test('TC-T1-F5-02: teacherEmail filter scopes items, sessionDetails, and KPIs consistently', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dA = findDatesInRange(start, end, [1, 4]).slice(0, 4);
  const dB = findDatesInRange(start, end, [2, 5]).slice(0, 2);

  const fA = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: dA.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: dB.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  const authA = await fA.teacher.login();
  for (let i = 0; i < 3; i++) {
    await factory.recordSessionAction(authA.token, {
      classCode: fA.classCode,
      sessionNum: i + 1,
      sessionDate: dA[i],
      action: 'taught',
    });
  }

  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}&teacherEmail=${encodeURIComponent(fA.teacher.email)}`,
    { token: adminToken }
  );
  assert(res.status === 200, `Summary failed: ${res.status}`);
  assert(res.json.items.length === 1, `Expected 1 filtered item, got ${res.json.items.length}`);
  assert(res.json.items[0].teacherEmail.toLowerCase() === fA.teacher.email, 'Wrong teacherEmail');
  assert(
    res.json.sessionDetails.every((s) => s.teacherEmail.toLowerCase() === fA.teacher.email),
    'sessionDetails leaked another teacher'
  );
  assert(res.json.kpi.totalCountedSessions === 3, `Expected KPI counted=3, got ${res.json.kpi.totalCountedSessions}`);
  assert(res.json.kpi.totalUncompletedExcluded === 1, `Expected KPI uncompleted=1, got ${res.json.kpi.totalUncompletedExcluded}`);
});

test('TC-T1-F5-03: reconciliationStatus=incomplete vs complete filters accurately', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [1, 4]).slice(0, 2);

  const fInc = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: dates.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  const fComp = await factory.createTeacherWithClass({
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

  const incRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}&reconciliationStatus=incomplete`,
    { token: adminToken }
  );
  assert(incRes.status === 200, `incomplete filter failed: ${incRes.status}`);
  const incEmails = new Set((incRes.json.items || []).map((i) => i.teacherEmail.toLowerCase()));
  assert(incEmails.has(fInc.teacher.email), 'Incomplete teacher missing from incomplete filter');
  assert(!incEmails.has(fComp.teacher.email), 'Complete teacher must be excluded from incomplete filter');

  const compRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}&reconciliationStatus=complete`,
    { token: adminToken }
  );
  assert(compRes.status === 200, `complete filter failed: ${compRes.status}`);
  const compEmails = new Set((compRes.json.items || []).map((i) => i.teacherEmail.toLowerCase()));
  assert(compEmails.has(fComp.teacher.email), 'Complete teacher missing from complete filter');
  assert(!compEmails.has(fInc.teacher.email), 'Incomplete teacher must be excluded from complete filter');
});

test('TC-T1-F5-04: KPI totals equal exact sum of items and count of sessionDetails', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [2, 5]).slice(0, 2);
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

  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}`,
    { token: adminToken }
  );
  assert(res.status === 200, `Summary failed: ${res.status}`);
  const { kpi, items, sessionDetails } = res.json;
  assert(kpi.totalTeachers === items.length, 'totalTeachers !== items.length');
  const sumCounted = items.reduce((acc, r) => acc + r.completedCountedCount, 0);
  const detailCounted = sessionDetails.filter((d) => d.isCountedForPayroll === true).length;
  assert(kpi.totalCountedSessions === sumCounted && sumCounted === detailCounted, 'KPI counted sum mismatch');
  const sumUncomp = items.reduce((acc, r) => acc + r.uncompletedExcludedCount, 0);
  assert(kpi.totalUncompletedExcluded === sumUncomp, 'KPI uncompleted sum mismatch');
});

test('TC-T1-F5-05: sessionDetails includes full audit metadata for each session', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d0 = `${pastMonth}-10`;
  const { teacher, classCode } = await factory.createTeacherWithClass({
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
    action: 'taught',
  });

  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(res.status === 200, `Summary failed: ${res.status}`);
  const d = (res.json.sessionDetails || [])[0];
  assert(d, 'Expected 1 sessionDetail');
  assert(d.classCode === classCode, 'classCode mismatch');
  assert(d.sessionDate === d0, 'sessionDate mismatch');
  assert(Boolean(d.startTime) && Boolean(d.endTime), 'Missing startTime/endTime');
  assert(Number(d.sessionNum) === 1, 'sessionNum mismatch');
  assert(d.teacherEmail.toLowerCase() === teacher.email, 'teacherEmail mismatch');
  assert(d.sessionStatus === 'taught', 'sessionStatus mismatch');
  assert(d.isCountedForPayroll === true && d.countedValue === 1, 'Payroll flags mismatch');
  assert(Boolean(d.taughtAt), 'Missing taughtAt');
});

// ============================================================================
// F6: Admin Monthly Attendance Summary Web UI (5 tests)
// ============================================================================

test('TC-T1-F6-01: Admin navigates to /admin/teachers and switches to monthly attendance sub-tab', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const curMonth = getCurrentVnMonth();
  const pastDate = toVnYmd(Date.now() - 1 * 86400 * 1000);
  if (pastDate.startsWith(`${curMonth}-`)) {
    const f = await factory.createTeacherWithClass({
      schedule: {
        mode: 'custom_sessions',
        daysOfWeek: [],
        effectiveFrom: pastDate,
        customSessions: [{ date: pastDate, startTime: '18:00', endTime: '19:15' }],
      },
    });
    const tAuth = await f.teacher.login();
    await factory.recordSessionAction(tAuth.token, {
      classCode: f.classCode,
      sessionNum: 1,
      sessionDate: pastDate,
      action: 'taught',
    });
  }

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  const collector = attachPageErrorCollector(page);
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    const bodyText = (await page.locator('main, [data-testid="admin-workspace-page"]').first().textContent()) || '';
    assert(
      /chấm công|tính công|buổi/i.test(bodyText),
      'Monthly attendance panel failed to render expected Vietnamese headings'
    );
    collector.assertClean('TC-T1-F6-01');
  } catch (err) {
    await captureFailureScreenshot(page, 'TC-T1-F6-01');
    throw err;
  } finally {
    await context.close();
  }
});

test('TC-T1-F6-02: Changing month selector updates KPIs and teacher table for target month', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const m2 = getCompletedPastMonth(2);
  const m1 = getCompletedPastMonth(1);
  const dM2 = findDatesInRange(getMonthRange(m2).start, getMonthRange(m2).end, [1, 4]).slice(0, 3);
  const dM1 = findDatesInRange(getMonthRange(m1).start, getMonthRange(m1).end, [1, 4]).slice(0, 1);

  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: dM2[0],
      customSessions: [...dM2, ...dM1].map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  const tAuth = await teacher.login();
  for (let i = 0; i < dM2.length; i++) {
    await factory.recordSessionAction(tAuth.token, {
      classCode,
      sessionNum: i + 1,
      sessionDate: dM2[i],
      action: 'taught',
    });
  }
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 4,
    sessionDate: dM1[0],
    action: 'taught',
  });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);

    await selectAttendanceMonth(page, m2);
    const panel = page.locator('[data-testid="teacher-monthly-attendance-panel"]');
    const rowScope = (await panel.count()) > 0 ? panel.first() : page;
    const rowM2 = rowScope.locator('tbody tr').filter({ hasText: teacher.name }).first();
    await rowM2.waitFor({ state: 'visible', timeout: 10000 });
    const colsM2 = await getWebTableColumnIndices(page);
    assert(colsM2.countedIdx !== -1, 'Missing counted column in Web monthly attendance table');
    const cellsM2 = await rowM2.locator('td').allInnerTexts();
    assert(
      Number(String(cellsM2[colsM2.countedIdx] || '').trim()) === 3,
      `Expected counted cell === 3 in ${m2}, got "${cellsM2[colsM2.countedIdx]}" (row=${JSON.stringify(cellsM2)})`
    );

    await selectAttendanceMonth(page, m1);
    const rowM1 = rowScope.locator('tbody tr').filter({ hasText: teacher.name }).first();
    await rowM1.waitFor({ state: 'visible', timeout: 10000 });
    const cellsM1 = await rowM1.locator('td').allInnerTexts();
    assert(
      Number(String(cellsM1[colsM2.countedIdx] || '').trim()) === 1,
      `Expected counted cell === 1 in ${m1}, got "${cellsM1[colsM2.countedIdx]}" (row=${JSON.stringify(cellsM1)})`
    );
  } catch (err) {
    await captureFailureScreenshot(page, 'TC-T1-F6-02');
    throw err;
  } finally {
    await context.close();
  }
});

test('TC-T1-F6-03: Search & reconciliation status filter narrow Web rows accurately', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [2, 5]).slice(0, 2);

  const fInc = await factory.createTeacherWithClass({
    teacher: { name: 'Cô Thiếu Xác Nhận F6' },
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: dates.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  const fComp = await factory.createTeacherWithClass({
    teacher: { name: 'Cô Đủ Xác Nhận F6' },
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

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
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

    await panel.locator('tbody tr').filter({ hasText: fInc.teacher.name }).first().waitFor({
      state: 'visible',
      timeout: 8000,
    });
    assert(
      (await panel.locator('tbody tr').filter({ hasText: fComp.teacher.name }).count()) === 0,
      'Complete teacher should be hidden under incomplete + search filter'
    );
  } catch (err) {
    await captureFailureScreenshot(page, 'TC-T1-F6-03');
    throw err;
  } finally {
    await context.close();
  }
});

test('TC-T1-F6-04: Per-session drill-down displays counted vs uncompleted-excluded vs postponed sessions', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [1, 3, 5]).slice(0, 4);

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
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 4,
    sessionDate: dates[3],
    action: 'postponed',
    postponeReason: 'Nghỉ đột xuất',
  });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);

    const panel = page.locator('[data-testid="teacher-monthly-attendance-panel"]');
    await panel.waitFor({ state: 'visible', timeout: 10000 });
    const row = panel.locator('tbody tr').filter({ hasText: teacher.name }).first();
    await row.waitFor({ state: 'visible', timeout: 10000 });
    const primaryDrillBtn = row.locator('[data-testid^="drilldown-teacher-"]');
    const drillBtn = (await primaryDrillBtn.count()) > 0
      ? primaryDrillBtn.first()
      : row.getByRole('button', { name: /Chi tiết|Đối soát|Xem/i }).first();
    await drillBtn.click();
    await page.waitForTimeout(400);

    const primaryDrill = page.locator(
      '[data-testid="teacher-attendance-drilldown"], [data-testid="monthly-attendance-drilldown"], [data-testid="teacher-detail-drawer"], [role="dialog"]'
    );
    const drillContainer = (await primaryDrill.count()) > 0
      ? primaryDrill.first()
      : panel
          .locator('[data-testid*="drilldown"], section, [data-testid*="detail"]')
          .filter({ hasText: dates[0].slice(0, 4) })
          .last();
    await drillContainer.waitFor({ state: 'visible', timeout: 8000 });
    const drillText = (await drillContainer.innerText()) || '';
    for (const d of dates) {
      assert(
        drillText.includes(d) || drillText.includes(d.split('-').reverse().join('/')),
        `Drill-down missing date ${d}`
      );
    }
    assert(/Không tính công|Chưa xác nhận|Chưa chấm công/i.test(drillText), 'Missing uncompleted exclusion reason in drill-down');
    assert(/Hoãn/i.test(drillText), 'Missing postponed label in drill-down');
  } catch (err) {
    await captureFailureScreenshot(page, 'TC-T1-F6-04');
    throw err;
  } finally {
    await context.close();
  }
});

test('TC-T1-F6-05: Mobile 390x844 renders teacher attendance cards cleanly without overflow', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start } = getMonthRange(pastMonth);
  const d0 = addDaysYmd(start, 2);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: [{ date: d0, startTime: '19:30', endTime: '20:45' }],
    },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: d0,
    action: 'taught',
  });

  const context = await createMobileContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);

    const panel = page.locator('[data-testid="teacher-monthly-attendance-panel"]');
    await panel.waitFor({ state: 'visible', timeout: 10000 });
    const primaryCard = panel
      .locator('[data-testid^="monthly-attendance-mobile-card-"]')
      .filter({ hasText: teacher.name });
    const card = (await primaryCard.count()) > 0
      ? primaryCard.first()
      : panel.locator('article').filter({ hasText: teacher.name }).first();
    await card.waitFor({ state: 'visible', timeout: 10000 });
    await assertZeroHorizontalOverflow(page, 390, 844, 'TC-T1-F6-05');
  } catch (err) {
    await captureFailureScreenshot(page, 'TC-T1-F6-05');
    throw err;
  } finally {
    await context.close();
  }
});

// ============================================================================
// F7: Accountant Excel/CSV Export (100% Parity) (5 tests)
// ============================================================================

async function downloadMonthlyCsv(page) {
  const exportBtn = await getExportSpreadsheetButton(page);
  await exportBtn.waitFor({ state: 'visible', timeout: 10000 });
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), exportBtn.click()]);
  const filePath = await download.path();
  assert(filePath && fs.existsSync(filePath), 'Download file missing on disk');
  const buf = fs.readFileSync(filePath);
  const parsed = parseBomCsv(buf);
  assert(!parsed.hasParseError, `CSV parse error: ${parsed.parseErrors.join('; ')}`);
  return {
    suggestedFilename: download.suggestedFilename(),
    buf,
    parsed,
  };
}

test('TC-T1-F7-01: Download button triggers valid UTF-8 BOM CSV file with Excel-friendly filename', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d0 = `${pastMonth}-06`;
  const { teacher, classCode } = await factory.createTeacherWithClass({
    teacher: { name: 'Cô Nguyễn Thị Minh Châu' },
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
    action: 'taught',
  });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);

    const dl = await downloadMonthlyCsv(page);
    assert(
      dl.suggestedFilename.toLowerCase().endsWith('.csv') && dl.suggestedFilename.includes(pastMonth),
      `Unexpected filename: ${dl.suggestedFilename}`
    );
    assert(dl.parsed.hasBom, 'Missing UTF-8 BOM (0xEF 0xBB 0xBF)');
    assert(!dl.parsed.hasMojibake, 'Mojibake detected in CSV');
    assert(dl.parsed.rawText.includes('Cô Nguyễn Thị Minh Châu'), 'Vietnamese diacritics missing in CSV');
  } finally {
    await context.close();
  }
});

test('TC-T1-F7-02: Exported file contains both Summary section and Itemized Session Audit section', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d0 = `${pastMonth}-04`;
  const d1 = `${pastMonth}-07`;
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d0,
      customSessions: [
        { date: d0, startTime: '19:30', endTime: '20:45' },
        { date: d1, startTime: '19:30', endTime: '20:45' },
      ],
    },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: d0,
    action: 'taught',
  });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);

    const dl = await downloadMonthlyCsv(page);
    const sections = extractAttendanceCsvSections(dl.parsed);
    assert(sections.summaryHeaderIdx >= 0 && sections.summaryRows.length >= 1, 'Missing Summary section in CSV');
    assert(sections.detailHeaderIdx > sections.summaryHeaderIdx && sections.detailRows.length >= 2, 'Missing Itemized Detail section in CSV');
    const detailText = dl.parsed.rawText;
    assert(/Có|Không/i.test(detailText) && /Chưa xác nhận/i.test(detailText), 'Missing payroll flag/reason in Detail section');
  } finally {
    await context.close();
  }
});

test('TC-T1-F7-03: Exported teacher summary counts match Web table & Summary API 100%', async ({
  baseUrl,
  apiContext,
  adminToken,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [2, 5]).slice(0, 3);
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
    sessionNum: 3,
    sessionDate: dates[2],
    action: 'postponed',
    postponeReason: 'Nghỉ',
  });

  // Oracle: scheduledPast=2 (taught + uncompleted; postponed tracked in postponedExcludedCount=1), counted=1, uncompleted=1, postponed=1
  const apiRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}`,
    { token: adminToken }
  );
  assert(apiRes.status === 200, 'Summary API failed');
  const apiRow = (apiRes.json.items || []).find((r) => r.teacherEmail.toLowerCase() === teacher.email);
  assert(
    apiRow &&
      apiRow.scheduledPastCount === 2 &&
      apiRow.completedCountedCount === 1 &&
      apiRow.uncompletedExcludedCount === 1 &&
      apiRow.postponedExcludedCount === 1,
    `API mismatch vs oracle: ${JSON.stringify(apiRow)}`
  );

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);

    const panel = page.locator('[data-testid="teacher-monthly-attendance-panel"]');
    await panel.waitFor({ state: 'visible', timeout: 10000 });
    const webRow = panel.locator('tbody tr').filter({ hasText: teacher.name }).first();
    await webRow.waitFor({ state: 'visible', timeout: 10000 });
    const webCols = await getWebTableColumnIndices(page);
    const webCells = await webRow.locator('td').allInnerTexts();
    assert(webCols.countedIdx !== -1, 'Missing counted column in Web table');
    assert(
      Number(String(webCells[webCols.countedIdx] || '').trim()) === 1,
      `Web row counted mismatch (expected 1): ${JSON.stringify(webCells)}`
    );
    if (webCols.scheduledIdx !== -1) {
      assert(
        Number(String(webCells[webCols.scheduledIdx] || '').trim()) === 2,
        `Web row scheduled mismatch (expected 2): ${JSON.stringify(webCells)}`
      );
    }
    if (webCols.uncompletedIdx !== -1) {
      assert(
        Number(String(webCells[webCols.uncompletedIdx] || '').trim()) === 1,
        `Web row uncompleted mismatch (expected 1): ${JSON.stringify(webCells)}`
      );
    }
    if (webCols.postponedIdx !== -1) {
      assert(
        Number(String(webCells[webCols.postponedIdx] || '').trim()) === 1,
        `Web row postponed mismatch (expected 1): ${JSON.stringify(webCells)}`
      );
    }

    const dl = await downloadMonthlyCsv(page);
    const sections = extractAttendanceCsvSections(dl.parsed);
    const csvCols = findSummaryCsvColumnIndices(sections.summaryHeaders);
    assert(
      csvCols.scheduledIdx !== -1 &&
        csvCols.countedIdx !== -1 &&
        csvCols.uncompletedIdx !== -1 &&
        csvCols.postponedIdx !== -1,
      `Missing required summary CSV columns in headers: ${JSON.stringify(sections.summaryHeaders)}`
    );
    const csvRow = sections.summaryRows.find((r) =>
      r.__cells.some((c) => c.toLowerCase().includes(teacher.email) || c.includes(teacher.name))
    );
    assert(csvRow, `Teacher ${teacher.email} missing in CSV Summary rows`);
    assert(
      Number(String(csvRow.__cells[csvCols.scheduledIdx] || '').trim()) === 2 &&
        Number(String(csvRow.__cells[csvCols.countedIdx] || '').trim()) === 1 &&
        Number(String(csvRow.__cells[csvCols.uncompletedIdx] || '').trim()) === 1 &&
        Number(String(csvRow.__cells[csvCols.postponedIdx] || '').trim()) === 1,
      `CSV column-mapped counts mismatch vs oracle (scheduled=2, counted=1, uncompleted=1, postponed=1): ${JSON.stringify(csvRow)}`
    );
  } finally {
    await context.close();
  }
});

test('TC-T1-F7-04: Numeric count columns contain pure integers (Excel SUM() compatible)', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d0 = `${pastMonth}-09`;
  const { teacher, classCode } = await factory.createTeacherWithClass({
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
    action: 'taught',
  });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);

    const dl = await downloadMonthlyCsv(page);
    const sections = extractAttendanceCsvSections(dl.parsed);
    const countColIndices = sections.summaryHeaders
      .map((h, idx) => ({ norm: normalizeVietnameseText(h), idx }))
      .filter((h) => /buoi|tinh cong|chua hoan thanh|hoan|da qua/.test(h.norm))
      .map((h) => h.idx);
    assert(countColIndices.length >= 3, `Expected >=3 numeric summary columns, got ${sections.summaryHeaders.join(',')}`);
    for (const row of sections.summaryRows) {
      for (const idx of countColIndices) {
        const val = String(row.__cells[idx] ?? '').trim();
        assert(/^\d+$/.test(val), `Count cell at col ${idx} must be pure integer, got "${val}"`);
      }
    }
  } finally {
    await context.close();
  }
});

test('TC-T1-F7-05: Export button & panel copy contain 0% technical jargon', async ({
  baseUrl,
  browser,
}) => {
  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    const panel = page.locator('[data-testid="teacher-monthly-attendance-panel"]');
    await panel.waitFor({ state: 'visible', timeout: 10000 });
    const visibleText = (await panel.innerText()) || '';
    assertZeroJargon(visibleText, 'TC-T1-F7-05 Admin Monthly Attendance UI');
  } finally {
    await context.close();
  }
});

// ============================================================================
// F8: R3 Research Document (5 tests)
// ============================================================================

const R3_PATH = path.join(REPO_ROOT, 'docs', 'specs', 'NGHIEN_CUU_CHAM_CONG_KE_TOAN_KTN.md');
const R4_PATH = path.join(REPO_ROOT, 'docs', 'operations', 'KICH_BAN_HUONG_DAN_CHAM_CONG_GIAO_VIEN_KTN.md');
const R4_SCREENSHOT_DIR = path.join(REPO_ROOT, 'docs', 'screenshots', 'teacher-attendance-guide');

test('TC-T1-F8-01: R3 research file exists at canonical path and is substantial UTF-8 Vietnamese Markdown', async () => {
  assert(fs.existsSync(R3_PATH), `Missing R3 doc: ${R3_PATH}`);
  const content = fs.readFileSync(R3_PATH, 'utf8');
  assert(!content.includes('\uFFFD'), 'R3 doc contains UTF-8 Mojibake');
  assert(content.length >= 3000, `R3 doc too short (${content.length} < 3000 chars)`);
});

test('TC-T1-F8-02: R3 doc covers all required Vietnamese & global benchmark platforms', async () => {
  const content = fs.readFileSync(R3_PATH, 'utf8');
  for (const vn of ['MISA AMIS', 'Base', '1Office', 'Tanca']) {
    assert(new RegExp(vn, 'i').test(content), `R3 missing VN benchmark: ${vn}`);
  }
  for (const global of ['Rippling', 'Gusto', 'QuickBooks Time', 'Xero', 'BambooHR']) {
    assert(new RegExp(global, 'i').test(content), `R3 missing global benchmark: ${global}`);
  }
});

test('TC-T1-F8-03: R3 doc documents all 4 operational pillars (summary, warnings, reconciliation, export)', async () => {
  const content = fs.readFileSync(R3_PATH, 'utf8');
  assert(/tổng hợp/i.test(content), 'Missing monthly summary structure analysis');
  assert(/cảnh báo|nhắc/i.test(content) && /chốt công|cuối tháng|cutoff/i.test(content), 'Missing missed-confirmation warning & cutoff analysis');
  assert(/đối soát/i.test(content), 'Missing reconciliation analysis');
  assert(/BOM|UTF-8/i.test(content) && /xuất/i.test(content), 'Missing accounting spreadsheet export standards');
});

test('TC-T1-F8-04: R3 doc explicitly maps researched best practices to concrete KTN applied features', async () => {
  const content = fs.readFileSync(R3_PATH, 'utf8');
  assert(/áp dụng.*KTN|KTN.*áp dụng/i.test(content), 'Missing applied-in-KTN mapping section');
  assert(/Đã dạy|taught/i.test(content), 'Missing strict taught-only payroll rule mapping');
  assert(/1-?click|1 chạm|banner/i.test(content), 'Missing 1-click completion / warning banner mapping');
  assert(/100%|khớp/i.test(content), 'Missing 100% Web-to-Export parity mapping');
});

test('TC-T1-F8-05: R3 doc includes >= 9 traceable https:// reference links', async () => {
  const content = fs.readFileSync(R3_PATH, 'utf8');
  const links = content.match(/https:\/\/[^\s)>\]"']+/g) || [];
  const uniqueLinks = new Set(links);
  assert(uniqueLinks.size >= 9, `Expected >= 9 unique https:// reference URLs in R3, got ${uniqueLinks.size}`);
});

// ============================================================================
// F9: R4 Teacher Guide Script & Real UI Screenshots (5 tests)
// ============================================================================

test('TC-T1-F9-01: R4 script exists and covers complete end-to-end teacher workflow', async () => {
  assert(fs.existsSync(R4_PATH), `Missing R4 script: ${R4_PATH}`);
  const content = fs.readFileSync(R4_PATH, 'utf8');
  assert(!content.includes('\uFFFD'), 'R4 script contains UTF-8 Mojibake');
  assert(content.length >= 1500, `R4 script too short (${content.length} < 1500 chars)`);
  assert(/Đã dạy/.test(content), 'R4 missing Đã dạy step');
  assert(/Hoãn/.test(content), 'R4 missing Hoãn step');
  assert(/thông báo|nhắc/i.test(content), 'R4 missing reminder/notification check');
  assert(/cuối tháng|tính công/i.test(content), 'R4 missing month-end payroll rule explanation');
});

test('TC-T1-F9-02: R4 script labels match actual rendered UI button/badge labels', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const content = fs.readFileSync(R4_PATH, 'utf8');
  const pastDate = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: pastDate,
      customSessions: [{ date: pastDate, startTime: '18:00', endTime: '19:15' }],
    },
  });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, teacher.email);
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await navigateTeacherCalendarToDate(page, pastDate);
    const homeText = (await page.locator('[data-testid="teacher-home"]').innerText()) || '';
    const block = page.locator(`[data-testid="calendar-block-${classCode}-${pastDate}"]`);
    await block.waitFor({ state: 'visible', timeout: 10000 });
    await block.click();
    await page.waitForSelector('[data-testid="calendar-session-popover"]', { timeout: 8000 });
    const pageText = ((await page.locator('body').innerText()) || '') + ' ' + homeText;
    for (const label of ['Đã dạy', 'Hoãn']) {
      assert(content.includes(label) && pageText.includes(label), `Label "${label}" parity failed between R4 script and live UI`);
    }
  } finally {
    await context.close();
  }
});

test('TC-T1-F9-03: Real UI screenshot directory exists with sequential PNGs matching script steps', async () => {
  assert(fs.existsSync(R4_SCREENSHOT_DIR), `Missing R4 screenshot directory: ${R4_SCREENSHOT_DIR}`);
  const pngs = fs.readdirSync(R4_SCREENSHOT_DIR).filter((f) => f.toLowerCase().endsWith('.png')).sort();
  assert(pngs.length >= 4, `Expected >= 4 sequential PNGs in ${R4_SCREENSHOT_DIR}, got ${pngs.length}`);
  assert(/^01-/.test(pngs[0]), `Expected sequential 01-*.png naming, got ${pngs[0]}`);

  const script = fs.readFileSync(R4_PATH, 'utf8');
  const imgRefs = Array.from(script.matchAll(/!\[[^\]]*\]\(([^)]+\.png)\)/gi)).map((m) => m[1]);
  assert(imgRefs.length >= 4, `Expected >= 4 PNG references in R4 script, got ${imgRefs.length}`);
  for (const rel of imgRefs) {
    const resolved = path.resolve(path.dirname(R4_PATH), rel);
    assert(fs.existsSync(resolved), `Referenced R4 screenshot missing on disk: ${rel}`);
  }
});

test('TC-T1-F9-04: Every R4 screenshot is a valid, non-empty PNG at Desktop/Mobile dimensions', async () => {
  const pngs = fs.readdirSync(R4_SCREENSHOT_DIR).filter((f) => f.toLowerCase().endsWith('.png'));
  assert(pngs.length >= 4, 'Insufficient R4 PNG screenshots');
  for (const file of pngs) {
    const info = parsePngHeader(path.join(R4_SCREENSHOT_DIR, file));
    assert(info.valid, `Invalid PNG header: ${file}`);
    assert(info.sizeBytes > 15 * 1024, `Screenshot ${file} too small (${info.sizeBytes} bytes)`);
    assert(info.width >= 390 && info.height >= 500, `Unexpected PNG dimensions for ${file}: ${info.width}x${info.height}`);
  }
});

test('TC-T1-F9-05: Confirm NO MP4 video artifact was rendered in this run', async () => {
  const docsMp4 = fs.readdirSync(path.join(REPO_ROOT, 'docs')).filter((f) => f.toLowerCase().endsWith('.mp4'));
  const shotMp4 = fs.existsSync(R4_SCREENSHOT_DIR)
    ? fs.readdirSync(R4_SCREENSHOT_DIR).filter((f) => f.toLowerCase().endsWith('.mp4'))
    : [];
  assert(docsMp4.length === 0 && shotMp4.length === 0, `Forbidden .mp4 artifacts found: ${[...docsMp4, ...shotMp4].join(', ')}`);
});

export { tests };

export async function runTier1(ctx, results) {
  console.log(`\n━━━ TIER 1: FEATURE COVERAGE (${tests.length} tests) ━━━`);
  const factory = createFixtureFactory(ctx.apiContext, ctx.baseUrl, ctx.adminToken, 'T1');
  await executeRegisteredTests(tests, { ...ctx, factory }, results);
}
