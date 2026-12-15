/**
 * Tier 2: Boundary & Corner Cases (45 Tests — 5 per Feature F1–F9)
 * Tests timezone edges (Asia/Ho_Chi_Minh UTC+7), leap years, CSV BOM/CRLF/formula-injection,
 * responsive 1440/768/390/320 zero-overflow & overlay collision, RBAC denial, and R3/R4 gates.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  KTN_CRON_SECRET,
  KTN_TEST_PASSWORD,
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
  parseBomCsv,
  parsePngHeader,
  signTestSessionToken,
  triggerCompletionCron,
  uiLogin,
} from './harness.mjs';
import {
  addDaysYmd,
  createFixtureFactory,
  findDatesInRange,
  getCompletedPastMonth,
  getMonthRange,
  toVnYmd,
  vnDateTimeToUtcMs,
} from './fixtures.mjs';

const { tests, test } = createTestRegistry('Tier 2');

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
  assert(filePath && fs.existsSync(filePath), 'Download file missing');
  const parsed = parseBomCsv(fs.readFileSync(filePath));
  assert(!parsed.hasParseError, `CSV parse error: ${parsed.parseErrors.join('; ')}`);
  return parsed;
}

// ============================================================================
// F1 Boundaries (5 tests)
// ============================================================================

test('TC-T2-F1-01: Teacher with 0 classes & 0 sessions returns clean 0 stats without NaN/null', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const teacher = await factory.createTeacher({ assignedClasses: [] });
  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/teachers?q=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(res.status === 200, `Expected 200, got ${res.status}`);
  const found = (res.json?.teachers || []).find((t) => t.email.toLowerCase() === teacher.email);
  assert(found, 'Zero-class teacher missing');
  assert(found.scheduledSessionsCount === 0, `Expected 0 scheduled, got ${found.scheduledSessionsCount}`);
  assert(
    (found.confirmedTaughtSessionsCount ?? found.confirmedSessionsCount) === 0,
    'Expected 0 confirmed'
  );
  assert(
    found.teachingVerificationStatus === 'unverified' || found.teachingVerificationStatus === 'none',
    `Expected unverified status, got ${found.teachingVerificationStatus}`
  );
});

test('TC-T2-F1-02: Graded homeworks exist without taught sessions -> confirmedTaughtSessionsCount remains 0', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start } = getMonthRange(pastMonth);
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: { daysOfWeek: [2, 5], effectiveFrom: start },
  });
  const tAuth = await teacher.login();
  await factory.seedAndGradeHomework({ teacherToken: tAuth.token, classCode });

  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/teachers?q=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(res.status === 200, `GET /api/ktn/teachers failed: ${res.status}`);
  const found = (res.json?.teachers || []).find((t) => t.email.toLowerCase() === teacher.email);
  assert(found, 'Teacher missing');
  if (found.gradedHomeworksCount !== undefined) {
    assert(
      Number(found.gradedHomeworksCount) >= 1,
      `Expected gradedHomeworksCount >= 1 after grading, got ${found.gradedHomeworksCount}`
    );
  }
  assert(
    Number(found.confirmedTaughtSessionsCount ?? found.confirmedSessionsCount) === 0,
    `Homework grading leaked into confirmedTaughtSessionsCount: ${found.confirmedTaughtSessionsCount}`
  );
});

test('TC-T2-F1-03: Cross-month schedule spanning 2026-10-28..2026-11-04 counts exact occurrences in active range', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const effFrom = '2026-10-28';
  const effUntil = '2026-11-04';
  const expected = findDatesInRange(effFrom, effUntil, [2, 5]); // Thu/Fri? 2=Tue,5=Fri -> 2026-10-30 (Fri), 2026-11-03 (Tue) => 2 occurrences
  const { teacher } = await factory.createTeacherWithClass({
    schedule: { daysOfWeek: [2, 5], effectiveFrom: effFrom, effectiveUntil: effUntil },
  });

  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/teachers?q=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(res.status === 200, `GET /api/ktn/teachers failed: ${res.status}`);
  const found = (res.json?.teachers || []).find((t) => t.email.toLowerCase() === teacher.email);
  assert(found, 'Teacher missing');
  assert(
    Number(found.scheduledSessionsCount) === expected.length,
    `Expected ${expected.length} occurrences in [2026-10-28..2026-11-04], got ${found.scheduledSessionsCount}`
  );
});

test('TC-T2-F1-04: Accent-insensitive search returns teacher with populated teaching stats', async ({
  baseUrl,
  apiContext,
  adminToken,
}) => {
  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teachers/search?q=${encodeURIComponent('Lam My Linh')}`,
    { token: adminToken }
  );
  assert(res.status === 200, `Search failed: ${res.status}`);
  const items = res.json?.items || res.json?.teachers || [];
  const linh = items.find((t) => String(t.email || '').toLowerCase() === 'linh.lam@khongtunhi.com');
  assert(linh, 'Accent-insensitive search failed to find Cô Lâm Mỹ Linh');
  assert(
    typeof linh.scheduledSessionsCount === 'number' &&
      typeof (linh.confirmedTaughtSessionsCount ?? linh.confirmedSessionsCount) === 'number',
    'Missing numeric teaching stats on search item'
  );
});

test('TC-T2-F1-05: Unauthorized student/advisor calling GET /api/ktn/teachers or search returns 401/403', async ({
  baseUrl,
  apiContext,
}) => {
  const stuAuth = await apiLogin(apiContext, baseUrl, 'hoangngan@khongtunhi.com');
  const advAuth = await apiLogin(apiContext, baseUrl, 'advisor1@khongtunhi.com');

  for (const tok of [null, stuAuth.token, advAuth.token]) {
    const r1 = await apiCall(apiContext, baseUrl, '/api/ktn/teachers', { token: tok || undefined });
    assert(r1.status === 401 || r1.status === 403, `Expected 401/403 on /teachers, got ${r1.status}`);
    const r2 = await apiCall(apiContext, baseUrl, '/api/ktn/admin/teachers/search', {
      token: tok || undefined,
    });
    assert(r2.status === 401 || r2.status === 403, `Expected 401/403 on /teachers/search, got ${r2.status}`);
  }
});

// ============================================================================
// F2 Boundaries (5 tests)
// ============================================================================

test('TC-T2-F2-01: Exact session-end boundary excludes in-progress session and includes ended session', async ({
  baseUrl,
  apiContext,
  factory,
}) => {
  const nowMs = Date.now();
  const vnNow = new Date(nowMs + 7 * 3600 * 1000);
  const todayYmd = toVnYmd(nowMs);
  const yesterdayYmd = addDaysYmd(todayYmd, -1);
  const vnMinutes = vnNow.getUTCHours() * 60 + vnNow.getUTCMinutes();

  // Past session: always yesterday 19:30-20:45 (guaranteed > 3h ended)
  // In-progress/not-yet-ended session: today ending 25 minutes from now (or 23:59 if late night)
  const endMins = Math.min(23 * 60 + 59, vnMinutes + 25);
  const startMins = Math.max(0, endMins - 75);
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: yesterdayYmd,
      customSessions: [
        { date: yesterdayYmd, startTime: '19:30', endTime: '20:45' },
        { date: todayYmd, startTime: fmt(startMins), endTime: fmt(endMins) },
      ],
    },
  });
  const tAuth = await teacher.login();

  const res = await apiCall(apiContext, baseUrl, '/api/ktn/teacher/pending-completions', {
    token: tAuth.token,
  });
  assert(res.status === 200, `pending-completions failed: ${res.status}`);
  const dates = (res.json?.items || []).map((i) => i.sessionDate);
  assert(dates.includes(yesterdayYmd), `Ended session ${yesterdayYmd} should be pending`);
  if (endMins > vnMinutes) {
    assert(!dates.includes(todayYmd), `In-progress session ${todayYmd} (${fmt(endMins)}) must NOT be overdue yet`);
  }
});

test('TC-T2-F2-02: Duplicate (class_code, session_date) overwrite prevention preserves distinct sessions', async ({
  baseUrl,
  apiContext,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d1 = `${pastMonth}-03`;
  const d2 = `${pastMonth}-06`;
  const d3 = `${pastMonth}-10`;
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d1,
      customSessions: [
        { date: d1, startTime: '19:30', endTime: '20:45' },
        { date: d2, startTime: '19:30', endTime: '20:45' },
        { date: d3, startTime: '19:30', endTime: '20:45' },
      ],
    },
  });
  const tAuth = await teacher.login();

  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: d1,
    action: 'taught',
  });
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 2,
    sessionDate: d2,
    action: 'taught',
  });
  // Attempt to mark sessionNum 1 with a different date d3 — must NOT erase d1 taught record
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: d3,
    action: 'taught',
  });

  const sessRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/class-sessions?classCode=${encodeURIComponent(classCode)}`,
    { token: tAuth.token }
  );
  assert(sessRes.status === 200, 'class-sessions failed');
  const taughtDates = (sessRes.json?.sessions || [])
    .filter((s) => s.status === 'taught')
    .map((s) => s.session_date);
  assert(taughtDates.includes(d1), `Original sessionDate ${d1} was overwritten! Got: ${taughtDates.join(',')}`);
  assert(taughtDates.includes(d2), `Second sessionDate ${d2} missing!`);
});

test('TC-T2-F2-03: Idempotent repeat action taught on same (classCode, sessionNum, sessionDate) keeps 1 record', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d1 = `${pastMonth}-05`;
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d1,
      customSessions: [{ date: d1, startTime: '19:30', endTime: '20:45' }],
    },
  });
  const tAuth = await teacher.login();

  const r1 = await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: d1,
    action: 'taught',
  });
  const r2 = await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: d1,
    action: 'taught',
  });
  assert(r1.status === 200 && r2.status === 200, 'Both idempotent calls should return 200');

  const sumRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(sumRes.status === 200, 'Summary failed');
  assert(sumRes.json.items[0].countedSessionsCount === 1, 'Repeat taught must not double-count');
});

test('TC-T2-F2-04: Cross-teacher scope isolation returns 403 for unassigned class or other teacher pending-completions', async ({
  baseUrl,
  apiContext,
  factory,
}) => {
  const d1 = toVnYmd(Date.now() - 2 * 86400 * 1000);
  const f1 = await factory.createTeacherWithClass({
    schedule: { mode: 'custom_sessions', daysOfWeek: [], effectiveFrom: d1, customSessions: [{ date: d1, startTime: '18:00', endTime: '19:15' }] },
  });
  const f2 = await factory.createTeacherWithClass({
    schedule: { mode: 'custom_sessions', daysOfWeek: [], effectiveFrom: d1, customSessions: [{ date: d1, startTime: '18:00', endTime: '19:15' }] },
  });
  const auth1 = await f1.teacher.login();

  const mutOther = await factory.recordSessionAction(auth1.token, {
    classCode: f2.classCode,
    sessionNum: 1,
    sessionDate: d1,
    action: 'taught',
  });
  assert(mutOther.status === 403, `Expected 403 mutating another teacher class, got ${mutOther.status}`);

  const readOther = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/teacher/pending-completions?teacherEmail=${encodeURIComponent(f2.teacher.email)}`,
    { token: auth1.token }
  );
  assert(
    readOther.status === 403 ||
      (readOther.status === 200 &&
        String(readOther.json?.teacherEmail || '').toLowerCase() === f1.teacher.email &&
        !(readOther.json?.items || []).some((i) => i.classCode === f2.classCode)),
    `Cross-teacher pending leak! status=${readOther.status} body=${readOther.text}`
  );
});

test('TC-T2-F2-05: Cron skips postponed exception sessions and respects lookback window', async ({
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
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: pastDate,
    action: 'postponed',
    postponeReason: 'Nghỉ',
  });

  const nowMs = vnDateTimeToUtcMs(pastDate, '21:30');
  await triggerCompletionCron(apiContext, baseUrl, { nowMs, classCode });

  const notifRes = await apiCall(apiContext, baseUrl, '/api/ktn/notifications?limit=50', {
    token: tAuth.token,
  });
  const reminders = (notifRes.json?.notifications || []).filter(
    (n) => n.type === 'teaching_completion_reminder' && String(n.body || n.title || '').includes(classCode)
  );
  assert(reminders.length === 0, `Postponed session must NOT trigger completion reminder, got ${reminders.length}`);
});

// ============================================================================
// F3 Boundaries (5 tests)
// ============================================================================

test('TC-T2-F3-01: Month start Asia/Ho_Chi_Minh (2026-11-30T17:00:00Z = 2026-12-01 00:00 +07:00) counts in 2026-12 ONLY', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: '2026-12-01',
      customSessions: [{ date: '2026-12-01', startTime: '00:00', endTime: '01:15' }],
    },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: '2026-12-01',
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
  assert((nov.json?.items?.[0]?.countedSessionsCount ?? 0) === 0, '2026-12-01 leaked into 2026-11');
  assert(dec.json?.items?.[0]?.countedSessionsCount === 1, '2026-12-01 missing from 2026-12');
});

test('TC-T2-F3-02: Month end Asia/Ho_Chi_Minh (2026-11-30T16:59:59Z = 2026-11-30 23:59 +07:00) counts in 2026-11 ONLY', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: '2026-11-30',
      customSessions: [{ date: '2026-11-30', startTime: '22:00', endTime: '23:30' }],
    },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: '2026-11-30',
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
  assert(nov.json?.items?.[0]?.countedSessionsCount === 1, '2026-11-30 missing from 2026-11');
  assert((dec.json?.items?.[0]?.countedSessionsCount ?? 0) === 0, '2026-11-30 leaked into 2026-12');
});

test('TC-T2-F3-03: Empty month (0 sessions) yields all 0 KPIs and unconfirmedWarningFlag false', async ({
  baseUrl,
  apiContext,
  adminToken,
}) => {
  const res = await apiCall(
    apiContext,
    baseUrl,
    '/api/ktn/admin/teacher-attendance-summary?month=2020-01',
    { token: adminToken }
  );
  assert(res.status === 200 && res.json?.ok, `Empty month failed: ${res.status}`);
  assert(res.json.kpi.totalCountedSessions === 0, 'Expected 0 totalCountedSessions');
  assert(res.json.kpi.totalUncompletedExcluded === 0, 'Expected 0 totalUncompletedExcluded');
  for (const row of res.json.items || []) {
    assert(row.countedSessionsCount === 0 && row.unconfirmedWarningFlag === false, 'Non-zero in empty month');
  }
});

test('TC-T2-F3-04: All-uncompleted (0 pay, 4 uncompleted) vs All-postponed (0 pay, 0 uncompleted, 4 postponed)', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [1, 4]).slice(0, 4);

  const fUncomp = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: dates.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  const fPost = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: start,
      customSessions: dates.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
    },
  });
  const postAuth = await fPost.teacher.login();
  for (let i = 0; i < 4; i++) {
    await factory.recordSessionAction(postAuth.token, {
      classCode: fPost.classCode,
      sessionNum: i + 1,
      sessionDate: dates[i],
      action: 'postponed',
      postponeReason: 'Nghỉ lớp',
    });
  }

  const r1 = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}&teacherEmail=${encodeURIComponent(fUncomp.teacher.email)}`,
    { token: adminToken }
  );
  const r2 = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}&teacherEmail=${encodeURIComponent(fPost.teacher.email)}`,
    { token: adminToken }
  );
  const uRow = r1.json.items[0];
  const pRow = r2.json.items[0];
  assert(uRow.countedSessionsCount === 0 && uRow.uncompletedExcludedCount === 4, `All-uncompleted mismatch: ${JSON.stringify(uRow)}`);
  assert(
    pRow.countedSessionsCount === 0 && pRow.uncompletedExcludedCount === 0 && pRow.postponedExcludedCount === 4,
    `All-postponed mismatch: ${JSON.stringify(pRow)}`
  );
});

test('TC-T2-F3-05: Mid-month reassignment + Admin-marked Đã dạy attributes to Teacher B (never quanly)', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [2, 5]).slice(0, 3);

  const tA = await factory.createTeacher({ name: 'Cô A Tái Phân Công' });
  const tB = await factory.createTeacher({ name: 'Cô B Tiếp Nhận' });
  const cls = await factory.createClass({
    teacherEmail: tA.email,
    teacherCode: tA.code,
  });
  await factory.setSchedule({
    classCode: cls.classCode,
    mode: 'custom_sessions',
    daysOfWeek: [],
    effectiveFrom: start,
    customSessions: dates.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
  });
  const authA = await tA.login();
  await factory.recordSessionAction(authA.token, {
    classCode: cls.classCode,
    sessionNum: 1,
    sessionDate: dates[0],
    action: 'taught',
  });
  await factory.recordSessionAction(authA.token, {
    classCode: cls.classCode,
    sessionNum: 2,
    sessionDate: dates[1],
    action: 'taught',
  });

  // Reassign class to Teacher B, then Admin marks session 3 taught
  await factory.createClass({
    classCode: cls.classCode,
    name: cls.name,
    teacherEmail: tB.email,
    teacherCode: tB.code,
  });
  await factory.recordSessionAction(adminToken, {
    classCode: cls.classCode,
    sessionNum: 3,
    sessionDate: dates[2],
    action: 'taught',
  });

  const sumRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}`,
    { token: adminToken }
  );
  const rowA = (sumRes.json.items || []).find((r) => r.teacherEmail.toLowerCase() === tA.email);
  const rowB = (sumRes.json.items || []).find((r) => r.teacherEmail.toLowerCase() === tB.email);
  const rowAdmin = (sumRes.json.items || []).find((r) => r.teacherEmail.toLowerCase() === 'quanly@khongtunhi.com');
  assert(rowA && rowA.countedSessionsCount === 2, `Expected Teacher A=2, got ${JSON.stringify(rowA)}`);
  assert(rowB && rowB.countedSessionsCount === 1, `Expected Teacher B=1, got ${JSON.stringify(rowB)}`);
  assert(!rowAdmin || rowAdmin.countedSessionsCount === 0, 'Admin quanly@khongtunhi.com must never be credited teaching payroll');
});

// ============================================================================
// F4 Boundaries (5 tests)
// ============================================================================

test('TC-T2-F4-01: Zero pending sessions suppresses overdue warning banner cleanly', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const futureDate = toVnYmd(Date.now() + 3 * 86400 * 1000);
  const { teacher } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: futureDate,
      customSessions: [{ date: futureDate, startTime: '19:30', endTime: '20:45' }],
    },
  });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, teacher.email);
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="teacher-home"]', { timeout: 15000 });
    await page.waitForTimeout(500);
    const alertCount = await page.locator('[data-testid="teacher-completion-alert-banner"]').count();
    assert(alertCount === 0, 'Warning banner must not render when pendingCount === 0');
  } finally {
    await context.close();
  }
});

test('TC-T2-F4-02: Near-month-end cutoff boundary returns cutoffNotice with 0% jargon', async ({
  baseUrl,
  apiContext,
  factory,
}) => {
  const pastDate = '2026-11-26';
  const { teacher } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: pastDate,
      customSessions: [{ date: pastDate, startTime: '18:00', endTime: '19:15' }],
    },
  });
  const tAuth = await teacher.login();
  const nearMonthEndRes = await apiCall(
    apiContext,
    baseUrl,
    '/api/ktn/teacher/pending-completions?asOfDate=2026-11-28',
    { token: tAuth.token }
  );
  assert(nearMonthEndRes.status === 200, `pending-completions failed: ${nearMonthEndRes.status}`);
  assert(
    nearMonthEndRes.json?.isNearMonthEnd === true,
    `Expected isNearMonthEnd === true for asOfDate=2026-11-28, got ${JSON.stringify(nearMonthEndRes.json)}`
  );
  assert(
    typeof nearMonthEndRes.json?.cutoffNotice === 'string' &&
      nearMonthEndRes.json.cutoffNotice.trim().length > 0,
    `Expected non-empty cutoffNotice when isNearMonthEnd is true, got ${nearMonthEndRes.json?.cutoffNotice}`
  );
  assertZeroJargon(nearMonthEndRes.json.cutoffNotice, 'TC-T2-F4-02 cutoffNotice');
});

test('TC-T2-F4-03: Responsive scrollWidth <= clientWidth across 1440/768/390/320 with 5+ pending items', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const dates = [1, 2, 3, 4, 5].map((n) => toVnYmd(Date.now() - n * 86400 * 1000)).reverse();
  const { teacher } = await factory.createTeacherWithClass({
    className: 'Lớp Tiếng Trung Thiếu Nhi Ca Tối Siêu Dài 01',
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: dates[0],
      customSessions: dates.map((d) => ({ date: d, startTime: '18:00', endTime: '19:15' })),
    },
  });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, teacher.email);
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="teacher-home"]', { timeout: 15000 });
    for (const [w, h] of [
      [1440, 900],
      [768, 1024],
      [390, 844],
      [320, 568],
    ]) {
      await assertZeroHorizontalOverflow(page, w, h, 'TC-T2-F4-03 TeacherHome');
    }
  } finally {
    await context.close();
  }
});

test('TC-T2-F4-04: Mobile 390x844 zero overlay collision between Toast, Alert Banner, and Chatbot', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const d1 = toVnYmd(Date.now() - 2 * 86400 * 1000);
  const { teacher } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d1,
      customSessions: [{ date: d1, startTime: '18:00', endTime: '19:15' }],
    },
  });

  const context = await createMobileContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, teacher.email);
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="teacher-home"]', { timeout: 15000 });
    await assertNoOverlayCollision(page, 'TC-T2-F4-04 TeacherHome Mobile');
  } finally {
    await context.close();
  }
});

test('TC-T2-F4-05: Teacher UI visible text contains 0% technical jargon', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const d1 = toVnYmd(Date.now() - 1 * 86400 * 1000);
  const { teacher } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d1,
      customSessions: [{ date: d1, startTime: '18:00', endTime: '19:15' }],
    },
  });
  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, teacher.email);
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="teacher-home"]', { timeout: 15000 });
    const text = (await page.locator('[data-testid="teacher-home"]').innerText()) || '';
    assertZeroJargon(text, 'TC-T2-F4-05 TeacherHome');
  } finally {
    await context.close();
  }
});

// ============================================================================
// F5 Boundaries (5 tests)
// ============================================================================

test('TC-T2-F5-01: Malformed month query returns HTTP 400 cleanly', async ({
  baseUrl,
  apiContext,
  adminToken,
}) => {
  for (const bad of ['2026-13', 'abc', '2026-00', '202611']) {
    const res = await apiCall(
      apiContext,
      baseUrl,
      `/api/ktn/admin/teacher-attendance-summary?month=${encodeURIComponent(bad)}`,
      { token: adminToken }
    );
    assert(res.status === 400, `Expected 400 for month="${bad}", got ${res.status}`);
  }
});

test('TC-T2-F5-02: RBAC denial on summary API for unauth (401) and non-admin roles (403)', async ({
  baseUrl,
  apiContext,
}) => {
  const unauth = await apiCall(apiContext, baseUrl, '/api/ktn/admin/teacher-attendance-summary?month=2026-11');
  assert(unauth.status === 401 || unauth.status === 403, `Unauth expected 401/403, got ${unauth.status}`);

  const stu = await apiLogin(apiContext, baseUrl, 'hoangngan@khongtunhi.com');
  const tea = await apiLogin(apiContext, baseUrl, 'linh.lam@khongtunhi.com');
  const adv = await apiLogin(apiContext, baseUrl, 'advisor1@khongtunhi.com');
  const forgedExpired = await signTestSessionToken({
    email: 'quanly@khongtunhi.com',
    role: 'admin',
    exp: Date.now() - 60000,
  });

  for (const tok of [stu.token, tea.token, adv.token, forgedExpired]) {
    const r = await apiCall(
      apiContext,
      baseUrl,
      '/api/ktn/admin/teacher-attendance-summary?month=2026-11',
      { token: tok }
    );
    assert(r.status === 401 || r.status === 403, `Non-admin/expired expected 401/403, got ${r.status}`);
  }
});

test('TC-T2-F5-03: Ad-hoc taught session missing sessionDate falls back to toVnYmd(taught_at) in Asia/Ho_Chi_Minh', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const todayVn = toVnYmd(Date.now());
  const curMonth = todayVn.slice(0, 7);
  const { teacher, classCode } = await factory.createTeacherWithClass({});
  const tAuth = await teacher.login();

  const act = await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    action: 'taught',
  });
  assert(act.ok, `Ad-hoc taught failed: ${act.status}`);

  const sumRes = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${curMonth}&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  assert(sumRes.status === 200, `Summary failed: ${sumRes.status}`);
  assert(sumRes.json.items[0].countedSessionsCount === 1, 'Ad-hoc taught session should count in VN current month');
  assert(sumRes.json.sessionDetails[0].sessionDate === todayVn, `Expected fallback date ${todayVn}`);
});

test('TC-T2-F5-04: Leap Feb (2024-02, 29d) vs non-leap Feb (2026-02, 28d) vs 31-day (2026-12) expansion', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const { teacher } = await factory.createTeacherWithClass({
    schedule: {
      mode: 'weekly',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6], // daily
      effectiveFrom: '2024-02-01',
    },
  });

  const rLeap = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=2024-02&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  const rNonLeap = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=2026-02&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );
  const rDec31 = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=2026-12&teacherEmail=${encodeURIComponent(teacher.email)}`,
    { token: adminToken }
  );

  assert(rLeap.json.sessionDetails.length === 29, `Leap Feb 2024 expected 29 days, got ${rLeap.json.sessionDetails.length}`);
  assert(rNonLeap.json.sessionDetails.length === 28, `Non-leap Feb 2026 expected 28 days, got ${rNonLeap.json.sessionDetails.length}`);
  assert(rDec31.json.sessionDetails.length === 31, `Dec 2026 expected 31 days, got ${rDec31.json.sessionDetails.length}`);
});

test('TC-T2-F5-05: Scale boundary (25+ teachers / 100+ sessions) completes < 3000ms with exact KPI parity', async ({
  baseUrl,
  apiContext,
  adminToken,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(2);
  const { start, end } = getMonthRange(pastMonth);
  const dates = findDatesInRange(start, end, [1, 4]).slice(0, 4);
  for (let i = 0; i < 25; i++) {
    const f = await factory.createTeacherWithClass({
      schedule: {
        mode: 'custom_sessions',
        daysOfWeek: [],
        effectiveFrom: start,
        customSessions: dates.map((d) => ({ date: d, startTime: '19:30', endTime: '20:45' })),
      },
    });
    if (i % 2 === 0) {
      await factory.recordSessionAction(adminToken, {
        classCode: f.classCode,
        sessionNum: 1,
        sessionDate: dates[0],
        action: 'taught',
      });
    }
  }

  const t0 = Date.now();
  const res = await apiCall(
    apiContext,
    baseUrl,
    `/api/ktn/admin/teacher-attendance-summary?month=${pastMonth}`,
    { token: adminToken }
  );
  const elapsed = Date.now() - t0;
  assert(res.status === 200, `Scale query failed: ${res.status}`);
  assert(elapsed < 3000, `Summary API too slow under scale: ${elapsed}ms`);
  assert(res.json.items.length >= 25 && res.json.sessionDetails.length >= 100, 'Scale count insufficient');
  const sumCounted = res.json.items.reduce((acc, r) => acc + r.countedSessionsCount, 0);
  assert(res.json.kpi.totalCountedSessions === sumCounted, 'Scale KPI sum parity failed');
});

// ============================================================================
// F6 Boundaries (5 tests)
// ============================================================================

test('TC-T2-F6-01: Empty month (2020-01) renders clean Vietnamese empty state with zero NaN/undefined', async ({
  baseUrl,
  browser,
}) => {
  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, '2020-01');
    const panel = page.locator('[data-testid="teacher-monthly-attendance-panel"]');
    await panel.waitFor({ state: 'visible', timeout: 10000 });
    const text = (await panel.innerText()) || '';
    assert(!/\bNaN\b|\bundefined\b/.test(text), `Rendered NaN/undefined in empty month: ${text}`);
    assert(
      /chưa có|không có|trống|\b0\b/i.test(text),
      `Expected clean Vietnamese empty-state text or 0 KPI counts in empty month, got: ${text}`
    );
    const rowCount = await panel.locator('tbody tr').count();
    assert(rowCount === 0, `Expected 0 table rows for empty month 2020-01, got ${rowCount}`);
  } finally {
    await context.close();
  }
});

test('TC-T2-F6-02: Unauthorized roles navigating to /admin/teachers hit role-forbidden-guard', async ({
  baseUrl,
  browser,
}) => {
  for (const email of ['linh.lam@khongtunhi.com', 'hoangngan@khongtunhi.com', 'advisor1@khongtunhi.com']) {
    const context = await createDesktopContext(browser);
    const page = await context.newPage();
    try {
      await uiLogin(page, baseUrl, email);
      await page.goto(`${baseUrl}/admin/teachers`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector(
        '[data-testid="role-forbidden-guard"], [data-testid="teacher-home"], [data-testid="student-home"], [data-testid="advisor-workspace"], [data-testid="login-email-input"]',
        { timeout: 10000 }
      );
      const guardCount = await page.locator('[data-testid="role-forbidden-guard"]').count();
      const onAdminWorkspace = await page.locator('[data-testid="admin-workspace-page"]').count();
      assert(guardCount > 0 || onAdminWorkspace === 0, `Role ${email} bypassed /admin/teachers guard!`);
    } finally {
      await context.close();
    }
  }
});

test('TC-T2-F6-03: Responsive scrollWidth <= clientWidth across 1440/768/390/320 on TeacherMonthlyAttendancePanel + mobile zero overlay', async ({
  baseUrl,
  browser,
}) => {
  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    for (const [w, h] of [
      [1440, 900],
      [768, 1024],
      [390, 844],
      [320, 568],
    ]) {
      await assertZeroHorizontalOverflow(page, w, h, 'TC-T2-F6-03 Admin Monthly Attendance');
      if (w === 390) {
        await assertNoOverlayCollision(page, 'TC-T2-F6-03 Admin 390x844');
      }
    }
  } finally {
    await context.close();
  }
});

test('TC-T2-F6-04: Long Vietnamese name with parentheses renders without layout break', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d0 = `${pastMonth}-11`;
  const longName = 'Cô Nguyễn Thị Lan Anh (Ca Tối)';
  const { teacher, classCode } = await factory.createTeacherWithClass({
    teacher: { name: longName },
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
    const row = page.locator('tbody tr').filter({ hasText: longName }).first();
    await row.waitFor({ state: 'visible', timeout: 10000 });
    await assertZeroHorizontalOverflow(page, 1440, 900, 'TC-T2-F6-04');
  } finally {
    await context.close();
  }
});

test('TC-T2-F6-05: Admin monthly panel & drill-down contain 0% technical jargon', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d0 = `${pastMonth}-12`;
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
    const panel = page.locator('[data-testid="teacher-monthly-attendance-panel"]');
    await panel.waitFor({ state: 'visible', timeout: 10000 });
    const row = panel.locator('tbody tr').filter({ hasText: teacher.name }).first();
    await row.waitFor({ state: 'visible', timeout: 10000 });
    assert((await row.count()) > 0, `Teacher row for ${teacher.name} missing in monthly panel`);

    const primaryDrill = row.locator('[data-testid^="drilldown-teacher-"]');
    const drill = (await primaryDrill.count()) > 0
      ? primaryDrill.first()
      : row.getByRole('button', { name: /Chi tiết|Đối soát|Xem/i }).first();
    assert((await drill.count()) > 0, 'Drill-down button missing on teacher attendance row');
    await drill.click();
    await page.waitForTimeout(350);

    const primaryDrillContainer = page.locator(
      '[data-testid="teacher-attendance-drilldown"], [data-testid="monthly-attendance-drilldown"], [data-testid="teacher-detail-drawer"], [role="dialog"]'
    );
    const drillContainer = (await primaryDrillContainer.count()) > 0
      ? primaryDrillContainer.first()
      : panel
          .locator('[data-testid*="drilldown"], section, [data-testid*="detail"]')
          .filter({ hasText: classCode })
          .last();
    await drillContainer.waitFor({ state: 'visible', timeout: 8000 });

    const panelText = (await panel.innerText()) || '';
    const drillText = (await drillContainer.innerText()) || '';
    assert(drillText.trim().length > 0, 'Opened drill-down container was empty');
    assertZeroJargon(panelText, 'TC-T2-F6-05 Admin Monthly Panel');
    assertZeroJargon(drillText, 'TC-T2-F6-05 Admin Drill-down');
  } finally {
    await context.close();
  }
});

// ============================================================================
// F7 Boundaries (5 tests)
// ============================================================================

test('TC-T2-F7-01: Exact UTF-8 BOM (0xEF 0xBB 0xBF) + CRLF (\\r\\n) binary check', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d0 = `${pastMonth}-03`;
  const { teacher, classCode } = await factory.createTeacherWithClass({
    schedule: { mode: 'custom_sessions', daysOfWeek: [], effectiveFrom: d0, customSessions: [{ date: d0, startTime: '19:30', endTime: '20:45' }] },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, { classCode, sessionNum: 1, sessionDate: d0, action: 'taught' });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);
    const parsed = await downloadMonthlyCsv(page);
    assert(parsed.hasBom, 'Missing UTF-8 BOM');
    assert(parsed.hasOnlyCrlfLineBreaks, 'Expected strict CRLF line endings');
  } finally {
    await context.close();
  }
});

test('TC-T2-F7-02: CSV formula-injection payloads (=SUM, +cmd, -1+1, @IMPORTXML) safely neutralized', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d0 = `${pastMonth}-04`;
  const d1 = `${pastMonth}-05`;
  const d2 = `${pastMonth}-06`;
  const { teacher, classCode } = await factory.createTeacherWithClass({
    teacher: { name: '=SUM(A1)' },
    schedule: {
      mode: 'custom_sessions',
      daysOfWeek: [],
      effectiveFrom: d0,
      customSessions: [
        { date: d0, startTime: '19:30', endTime: '20:45' },
        { date: d1, startTime: '19:30', endTime: '20:45' },
        { date: d2, startTime: '19:30', endTime: '20:45' },
      ],
    },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: d0,
    action: 'postponed',
    postponeReason: '+cmd',
  });
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 2,
    sessionDate: d1,
    action: 'postponed',
    postponeReason: '-1+1',
  });
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 3,
    sessionDate: d2,
    action: 'postponed',
    postponeReason: '@IMPORTXML',
  });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);
    const parsed = await downloadMonthlyCsv(page);
    const matched = {
      '=SUM(A1)': 0,
      '+cmd': 0,
      '-1+1': 0,
      '@IMPORTXML': 0,
    };
    for (const row of parsed.rows) {
      for (const cell of row) {
        for (const payload of Object.keys(matched)) {
          if (cell.includes(payload)) {
            matched[payload] += 1;
            assert(
              isFormulaInjectionNeutralized(cell),
              `Unsafe unescaped formula injection cell for ${payload}: "${cell}"`
            );
          }
        }
      }
    }
    for (const [payload, count] of Object.entries(matched)) {
      assert(
        count >= 1,
        `Expected >= 1 CSV cell containing "${payload}" to verify formula neutralization (got 0)`
      );
    }
  } finally {
    await context.close();
  }
});

test('TC-T2-F7-03: Quoted commas, escaped quotes "", and embedded newlines round-trip cleanly', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d0 = `${pastMonth}-05`;
  const specialName = 'Cô "Lan, Anh"';
  const { teacher, classCode } = await factory.createTeacherWithClass({
    teacher: { name: specialName },
    schedule: { mode: 'custom_sessions', daysOfWeek: [], effectiveFrom: d0, customSessions: [{ date: d0, startTime: '19:30', endTime: '20:45' }] },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, {
    classCode,
    sessionNum: 1,
    sessionDate: d0,
    action: 'postponed',
    postponeReason: 'Nghỉ, lý do "đặc biệt"',
  });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);
    const parsed = await downloadMonthlyCsv(page);
    const sections = extractAttendanceCsvSections(parsed);
    const matched = sections.summaryRows.find((r) => r.__cells.some((c) => c.includes('Lan, Anh')));
    assert(matched, 'Failed to round-trip teacher name containing comma & quotes');
  } finally {
    await context.close();
  }
});

test('TC-T2-F7-04: Empty month export yields valid BOM+CRLF CSV with headers and 0 detail rows', async ({
  baseUrl,
  browser,
}) => {
  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, '2020-01');
    const parsed = await downloadMonthlyCsv(page);
    assert(parsed.hasBom && parsed.hasOnlyCrlfLineBreaks, 'Empty month CSV missing BOM or strict CRLF');
    assert(!/\bNaN\b|\bundefined\b/.test(parsed.rawText), 'Empty month CSV contains NaN/undefined');
    const sections = extractAttendanceCsvSections(parsed);
    assert(
      sections.summaryHeaderIdx >= 0 && sections.summaryHeaders.length >= 4,
      `Empty month CSV missing Summary headers: ${JSON.stringify(sections.summaryHeaders)}`
    );
    assert(
      sections.summaryRows.length === 0,
      `Expected 0 summary rows in empty month 2020-01, got ${sections.summaryRows.length}`
    );
    assert(
      sections.detailRows.length === 0,
      `Expected 0 detail rows in empty month 2020-01, got ${sections.detailRows.length}`
    );
  } finally {
    await context.close();
  }
});

test('TC-T2-F7-05: Leading-zero preservation on teacher codes/phones (008, 0901112233)', async ({
  baseUrl,
  browser,
  factory,
}) => {
  const pastMonth = getCompletedPastMonth(1);
  const d0 = `${pastMonth}-07`;
  const { teacher, classCode } = await factory.createTeacherWithClass({
    teacher: { code: '008', phone: '0901112233' },
    schedule: { mode: 'custom_sessions', daysOfWeek: [], effectiveFrom: d0, customSessions: [{ date: d0, startTime: '19:30', endTime: '20:45' }] },
  });
  const tAuth = await teacher.login();
  await factory.recordSessionAction(tAuth.token, { classCode, sessionNum: 1, sessionDate: d0, action: 'taught' });

  const context = await createDesktopContext(browser);
  const page = await context.newPage();
  try {
    await uiLogin(page, baseUrl, 'quanly@khongtunhi.com');
    await openAdminMonthlyAttendanceTab(page, baseUrl);
    await selectAttendanceMonth(page, pastMonth);
    const parsed = await downloadMonthlyCsv(page);
    const sections = extractAttendanceCsvSections(parsed);
    const cols = findSummaryCsvColumnIndices(sections.summaryHeaders);
    const csvRow = sections.summaryRows.find((r) =>
      r.__cells.some((c) => c.toLowerCase().includes(teacher.email) || c.includes(teacher.name))
    );
    assert(csvRow, `Teacher ${teacher.email} missing in CSV Summary rows`);
    if (cols.teacherCodeIdx !== -1) {
      assert(
        String(csvRow.__cells[cols.teacherCodeIdx] || '').trim() === '008',
        `Leading-zero teacher code '008' stripped in code column: "${csvRow.__cells[cols.teacherCodeIdx]}"`
      );
    } else {
      assert(
        csvRow.__cells.some((c) => c.trim() === '008'),
        `Leading-zero teacher code '008' missing in CSV row: ${JSON.stringify(csvRow.__cells)}`
      );
    }
    if (cols.phoneIdx !== -1) {
      assert(
        String(csvRow.__cells[cols.phoneIdx] || '').trim() === '0901112233',
        `Leading-zero phone '0901112233' stripped in phone column: "${csvRow.__cells[cols.phoneIdx]}"`
      );
    }
  } finally {
    await context.close();
  }
});

// ============================================================================
// F8 Boundaries (5 tests)
// ============================================================================

test('TC-T2-F8-01: Zero Mojibake or broken markdown links in R3 doc', async () => {
  const content = fs.readFileSync(R3_PATH, 'utf8');
  assert(!content.includes('\uFFFD'), 'Mojibake found in R3');
  assert(!/\[[^\]]+\]\(\s*\)/.test(content), 'Empty markdown link target in R3');
});

test('TC-T2-F8-02: Zero -test, e2e.*, or test passwords in R3 doc', async () => {
  const content = fs.readFileSync(R3_PATH, 'utf8');
  assertZeroTestDataLeak(content, 'TC-T2-F8-02 R3 Doc');
});

test('TC-T2-F8-03: R3 doc explicitly covers month-end cutoff, uncompleted exclusion, UTF-8 BOM & formula-injection defense', async () => {
  const content = fs.readFileSync(R3_PATH, 'utf8');
  assert(/cutoff|chốt công/i.test(content), 'Missing cutoff discussion in R3');
  assert(/chưa hoàn thành|không.*tính công/i.test(content), 'Missing uncompleted exclusion in R3');
  assert(/UTF-8 BOM|BOM/i.test(content), 'Missing UTF-8 BOM in R3');
  assert(/formula|công thức|tiêm/i.test(content), 'Missing formula-injection defense in R3');
});

test('TC-T2-F8-04: R3 doc separates VN vs International benchmark comparison tables', async () => {
  const content = fs.readFileSync(R3_PATH, 'utf8');
  const tables = content.match(/\|[^\n]+\|\r?\n\|[-:\s|]+\|/g) || [];
  assert(tables.length >= 2, `Expected >= 2 markdown comparison tables in R3, got ${tables.length}`);
});

test('TC-T2-F8-05: All R3 URLs are https:// with zero localhost/127.0.0.1', async () => {
  const content = fs.readFileSync(R3_PATH, 'utf8');
  assert(!/http:\/\/|localhost|127\.0\.0\.1/i.test(content), 'Insecure http:// or localhost found in R3');
});

// ============================================================================
// F9 Boundaries (5 tests)
// ============================================================================

test('TC-T2-F9-01: 0% technical jargon in R4 teacher guide script', async () => {
  const content = fs.readFileSync(R4_PATH, 'utf8');
  assertZeroJargon(content, 'TC-T2-F9-01 R4 Script');
  assert(!/\b(React|Worker|Supabase)\b/i.test(content), 'Implementation stack name leaked into R4 guide');
});

test('TC-T2-F9-02: 0% e2e.*, -test, localhost, or password leakage in R4 script', async () => {
  const content = fs.readFileSync(R4_PATH, 'utf8');
  assertZeroTestDataLeak(content, 'TC-T2-F9-02 R4 Script');
  assert(!/localhost|127\.0\.0\.1/i.test(content), 'localhost leaked in R4 script');
});

test('TC-T2-F9-03: R4 script covers both Desktop and Mobile workflows cleanly', async () => {
  const content = fs.readFileSync(R4_PATH, 'utf8');
  assert(/máy tính|desktop/i.test(content), 'R4 missing Desktop workflow');
  assert(/điện thoại|mobile/i.test(content), 'R4 missing Mobile workflow');
});

test('TC-T2-F9-04: R4 screenshots include valid Desktop (>=1200px) and Mobile (>=390px) PNGs matching script links', async () => {
  const pngs = fs.readdirSync(R4_SCREENSHOT_DIR).filter((f) => f.toLowerCase().endsWith('.png'));
  let hasDesktop = false;
  let hasMobile = false;
  for (const file of pngs) {
    const info = parsePngHeader(path.join(R4_SCREENSHOT_DIR, file));
    assert(info.valid, `Corrupt PNG: ${file}`);
    if (info.width >= 1200) hasDesktop = true;
    if (info.width >= 380 && info.width <= 450) hasMobile = true;
  }
  assert(hasDesktop && hasMobile, `Expected both Desktop (>=1200px) and Mobile (~390px) screenshots in ${R4_SCREENSHOT_DIR}`);
});

test('TC-T2-F9-05: Zero e2e.* or -test filenames/alt-texts in R4 screenshot directory & script', async () => {
  const files = fs.readdirSync(R4_SCREENSHOT_DIR);
  for (const f of files) {
    assert(!/e2e|-test/i.test(f), `Forbidden test token in screenshot filename: ${f}`);
  }
  const script = fs.readFileSync(R4_PATH, 'utf8');
  assertZeroTestDataLeak(script, 'TC-T2-F9-05');
});

export { tests };

export async function runTier2(ctx, results) {
  console.log(`\n━━━ TIER 2: BOUNDARY & CORNER CASES (${tests.length} tests) ━━━`);
  const factory = createFixtureFactory(ctx.apiContext, ctx.baseUrl, ctx.adminToken, 'T2');
  await executeRegisteredTests(tests, { ...ctx, factory }, results);
}
