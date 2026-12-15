// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

async function callApi(
  harness: any,
  method: string,
  path: string,
  token?: string,
  body?: unknown
) {
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await harness.workerModule.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
    harness.env
  );
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json };
}

describe('Class Close Request, Direct Close, Reopen & 100% Payroll Preservation', () => {
  let harness: any;
  let seniorToken: string;
  let opsToken: string;
  let linhToken: string;
  let haToken: string;
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    vi.restoreAllMocks();
    harness = createLocalWorkerHarness();
    seniorToken = await signTestSessionToken({
      id: 'ADMIN-SENIOR-01',
      email: 'quanly@khongtunhi.com',
      name: 'Quản lý cấp cao',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'senior',
    });
    opsToken = await signTestSessionToken({
      id: 'ADMIN-OPS-01',
      email: 'vanhanh@khongtunhi.com',
      name: 'Quản lý vận hành',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'ops',
    });
    linhToken = await signTestSessionToken({
      id: 'GV-KTN-08',
      code: 'GV-KTN-08',
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      role: 'teacher',
      roles: ['teacher'],
      assignedClasses: ['YCT2-04', 'YCT3-02'],
    });
    haToken = await signTestSessionToken({
      id: 'GV-KTN-12',
      code: 'GV-KTN-12',
      email: 'thu.ha@khongtunhi.com',
      name: 'Cô Trần Thu Hà',
      role: 'teacher',
      roles: ['teacher'],
      assignedClasses: ['YCT1-01'],
    });

    await callApi(harness, 'PUT', '/api/ktn/admin/ops-managers', seniorToken, {
      email: 'vanhanh@khongtunhi.com',
      name: 'Quản lý vận hành',
      active: true,
      password: 'OpsPass#2026',
    });
    const opsLogin = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: 'vanhanh@khongtunhi.com',
      password: 'OpsPass#2026',
    });
    opsToken = opsLogin.data.token;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('enforces teacher scope, prevents duplicates, notifies senior & ops admins, and lets teacher cancel or admin reject', async () => {
    // 1. Unassigned teacher cannot request close (403)
    const forbiddenRes = await callApi(harness, 'POST', '/api/ktn/classes/close-request', haToken, {
      classCode: 'YCT2-04',
      reason: 'Thử gửi trái quyền',
    });
    expect(forbiddenRes.status).toBe(403);

    // 2. Assigned teacher requests close on YCT2-04
    const reqRes = await callApi(harness, 'POST', '/api/ktn/classes/close-request', linhToken, {
      classCode: 'YCT2-04',
      reason: 'Đã dạy xong buổi 25/25',
    });
    expect(reqRes.status).toBe(200);
    expect(reqRes.data.ok).toBe(true);
    expect(reqRes.data.request.classCode).toBe('YCT2-04');
    expect(reqRes.data.request.status).toBe('pending');
    const requestId = reqRes.data.request.id;

    // 3. Duplicate request returns 409
    const dupRes = await callApi(harness, 'POST', '/api/ktn/classes/close-request', linhToken, {
      classCode: 'YCT2-04',
      reason: 'Gửi trùng',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.data.error).toBe('ALREADY_PENDING');

    // 4. Both senior and ops admins see notification + executive-overview shows class_close_request
    const [seniorNotifs, opsNotifs, execRes] = await Promise.all([
      callApi(harness, 'GET', '/api/ktn/notifications?limit=30', seniorToken),
      callApi(harness, 'GET', '/api/ktn/notifications?limit=30', opsToken),
      callApi(harness, 'GET', '/api/ktn/admin/executive-overview', seniorToken),
    ]);
    expect(seniorNotifs.status).toBe(200);
    expect(
      seniorNotifs.data.notifications.some(
        (n: any) => n.type === 'class_close_requested' && n.classCode === 'YCT2-04'
      )
    ).toBe(true);
    expect(opsNotifs.status).toBe(200);
    expect(
      opsNotifs.data.notifications.some(
        (n: any) => n.type === 'class_close_requested' && n.classCode === 'YCT2-04'
      )
    ).toBe(true);
    expect(execRes.status).toBe(200);
    expect(
      execRes.data.pendingApprovals.some(
        (p: any) => p.type === 'class_close_request' && p.classCode === 'YCT2-04'
      )
    ).toBe(true);

    // 5. Ops manager rejects the request with a note -> class stays active & teacher receives class_close_rejected
    const rejectRes = await callApi(
      harness,
      'POST',
      '/api/ktn/classes/close-requests/review',
      opsToken,
      {
        requestId,
        decision: 'reject',
        reviewNote: 'Chờ tổng kết thêm 1 buổi ôn tập',
      }
    );
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.data.decision).toBe('reject');

    const activeClassesAfterReject = await callApi(harness, 'GET', '/api/ktn/classes', seniorToken);
    expect(activeClassesAfterReject.data.classes.some((c: any) => c.id === 'YCT2-04')).toBe(true);

    const linhNotifsAfterReject = await callApi(
      harness,
      'GET',
      '/api/ktn/notifications?limit=30',
      linhToken
    );
    expect(
      linhNotifsAfterReject.data.notifications.some(
        (n: any) => n.type === 'class_close_rejected' && n.classCode === 'YCT2-04'
      )
    ).toBe(true);

    // 6. Teacher submits new close request and cancels it herself
    const req2 = await callApi(harness, 'POST', '/api/ktn/classes/close-request', linhToken, {
      classCode: 'YCT2-04',
      reason: 'Đề xuất lần 2',
    });
    expect(req2.status).toBe(200);

    const cancelRes = await callApi(
      harness,
      'POST',
      '/api/ktn/classes/close-request/cancel',
      linhToken,
      { requestId: req2.data.request.id }
    );
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.data.request.status).toBe('cancelled');
  });

  it('approves class close or closes directly, preserves 100% teacher payroll & attendance, and supports reopening', async () => {
    // Seed a scheduled class YCT2-04 with 2 taught sessions in 2026-12:
    // - Session 10 on 2026-12-11 (Tuesday-equivalent custom/weekly) with explicit taught_by_email
    // - Session 11 on 2026-12-15 with legacy missing taught_by_email (must be backfilled before clearing ktn_classes.teacher_email!)
    const schedSave = await callApi(harness, 'POST', '/api/ktn/classes/schedule', seniorToken, {
      classCode: 'YCT2-04',
      daysOfWeek: [2, 5],
      startTime: '19:30',
      endTime: '21:00',
      effectiveFrom: '2026-12-01',
      status: 'confirmed',
    });
    expect(schedSave.status).toBe(200);

    // Inject taught sessions and attendance directly into mock DB before closing
    const targetCls = harness.state.tables.ktn_classes.find((c: any) => c.id === 'YCT2-04');
    expect(targetCls).toBeTruthy();

    harness.state.tables.ktn_class_sessions.push(
      {
        id: 'YCT2-04-B10',
        class_code: 'YCT2-04',
        session_num: 10,
        session_title: 'Buổi 10',
        session_date: '2026-12-11',
        status: 'taught',
        taught_at: '2026-12-11T14:00:00.000Z',
        taught_by_email: 'linh.lam@khongtunhi.com',
        teacher_code: 'GV-KTN-08',
        updated_by: 'linh.lam@khongtunhi.com',
        updated_at: '2026-12-11T14:00:00.000Z',
      },
      {
        id: 'YCT2-04-B11',
        class_code: 'YCT2-04',
        session_num: 11,
        session_title: 'Buổi 11 (legacy thiếu taught_by_email)',
        session_date: '2026-12-15',
        status: 'taught',
        taught_at: '2026-12-15T14:00:00.000Z',
        taught_by_email: '',
        teacher_code: '',
        updated_by: 'quanly@khongtunhi.com',
        updated_at: '2026-12-15T14:00:00.000Z',
      }
    );

    harness.state.tables.ktn_attendance.push({
      id: 'ATT-YCT2-04-S11-hoangngan@khongtunhi.com',
      class_code: 'YCT2-04',
      student_email: 'hoangngan@khongtunhi.com',
      student_name: 'Bé Nguyễn Hoàng Ngân',
      session_num: 11,
      lesson_num: 11,
      date: '2026-12-15',
      status: 'present',
      recorded_by: 'linh.lam@khongtunhi.com',
    });

    // Baseline payroll before closing (with simulated date 2026-12-26 -> after closing date, so later Dec dates exist)
    const beforeAdminPayroll = await callApi(
      harness,
      'GET',
      '/api/ktn/admin/teacher-attendance-summary?month=2026-12&teacherEmail=linh.lam@khongtunhi.com',
      seniorToken
    );
    expect(beforeAdminPayroll.status).toBe(200);
    const linhBefore = beforeAdminPayroll.data.items.find(
      (r: any) => r.teacherEmail === 'linh.lam@khongtunhi.com'
    );
    expect(linhBefore).toBeTruthy();
    const yct2BeforeSessions = beforeAdminPayroll.data.sessionDetails.filter(
      (s: any) => s.classCode === 'YCT2-04' && s.isCountedForPayroll === true
    );
    expect(yct2BeforeSessions).toHaveLength(2);

    // Teacher requests close, Admin approves
    const reqRes = await callApi(harness, 'POST', '/api/ktn/classes/close-request', linhToken, {
      classCode: 'YCT2-04',
      reason: 'Hoàn thành đủ buổi khóa học',
    });
    expect(reqRes.status).toBe(200);

    const approveRes = await callApi(
      harness,
      'POST',
      '/api/ktn/classes/close-requests/review',
      seniorToken,
      {
        requestId: reqRes.data.request.id,
        decision: 'approve',
      }
    );
    expect(approveRes.status).toBe(200);
    expect(approveRes.data.payrollPreserved).toBe(true);

    // 1. Class disappears from active list & appears in closed list
    const activeRes = await callApi(harness, 'GET', '/api/ktn/classes', seniorToken);
    expect(activeRes.data.classes.some((c: any) => c.id === 'YCT2-04')).toBe(false);

    const closedRes = await callApi(harness, 'GET', '/api/ktn/classes?scope=closed', seniorToken);
    expect(closedRes.status).toBe(200);
    const closedYct2 = closedRes.data.classes.find((c: any) => c.id === 'YCT2-04');
    expect(closedYct2).toBeTruthy();
    expect(closedYct2.lifecycleStatus).toBe('closed');
    expect(closedYct2.previousTeacherName).toContain('Lâm Mỹ Linh');

    // 2. Teacher gets class_closed notification
    const linhNotifs = await callApi(harness, 'GET', '/api/ktn/notifications?limit=30', linhToken);
    expect(
      linhNotifs.data.notifications.some(
        (n: any) => n.type === 'class_closed' && n.classCode === 'YCT2-04'
      )
    ).toBe(true);

    // 3. Payroll & attendance remain 100% intact (including legacy session 11, with original 19:30 startTime and NO bogus uncompleted sessions!)
    const afterAdminPayroll = await callApi(
      harness,
      'GET',
      '/api/ktn/admin/teacher-attendance-summary?month=2026-12&teacherEmail=linh.lam@khongtunhi.com',
      seniorToken
    );
    expect(afterAdminPayroll.status).toBe(200);
    const yct2AfterTaught = afterAdminPayroll.data.sessionDetails.filter(
      (s: any) => s.classCode === 'YCT2-04' && s.isCountedForPayroll === true
    );
    expect(yct2AfterTaught).toHaveLength(2);
    expect(yct2AfterTaught.every((s: any) => s.teacherEmail === 'linh.lam@khongtunhi.com')).toBe(true);
    expect(yct2AfterTaught.every((s: any) => s.sessionType === 'scheduled')).toBe(true);
    expect(yct2AfterTaught.every((s: any) => s.startTime === '19:30')).toBe(true);

    const yct2UncompletedAfter = afterAdminPayroll.data.sessionDetails.filter(
      (s: any) => s.classCode === 'YCT2-04' && s.sessionStatus === 'uncompleted_excluded'
    );
    expect(yct2UncompletedAfter).toHaveLength(0);

    // Teacher's own payroll endpoint also sees the 2 sessions
    const afterTeacherPayroll = await callApi(
      harness,
      'GET',
      '/api/ktn/teacher/monthly-attendance-summary?month=2026-12',
      linhToken
    );
    expect(afterTeacherPayroll.status).toBe(200);
    const teacherYct2Taught = afterTeacherPayroll.data.sessionDetails.filter(
      (s: any) => s.classCode === 'YCT2-04' && s.isCountedForPayroll === true
    );
    expect(teacherYct2Taught).toHaveLength(2);

    // Student attendance records remain untouched
    const attRes = await callApi(harness, 'GET', '/api/ktn/attendance?classCode=YCT2-04', seniorToken);
    expect(attRes.status).toBe(200);
    expect(attRes.data.records.length).toBeGreaterThanOrEqual(1);

    // 4. Reopen class -> returns to active list with restored teacher & confirmed schedule
    const reopenRes = await callApi(harness, 'POST', '/api/ktn/classes/reopen', opsToken, {
      classCode: 'YCT2-04',
    });
    expect(reopenRes.status).toBe(200);
    expect(reopenRes.data.reopened).toBe(true);
    expect(reopenRes.data.teacherRestored).toBe(true);

    const activeAfterReopen = await callApi(harness, 'GET', '/api/ktn/classes', seniorToken);
    const reopenedYct2 = activeAfterReopen.data.classes.find((c: any) => c.id === 'YCT2-04');
    expect(reopenedYct2).toBeTruthy();
    expect(reopenedYct2.teacher_email).toBe('linh.lam@khongtunhi.com');
    expect(reopenedYct2.scheduleStatus).toBe('confirmed');

    // 5. Direct close by Ops Manager also works without a prior request
    const directClose = await callApi(harness, 'POST', '/api/ktn/classes/close', opsToken, {
      classCode: 'YCT1-01',
      reason: 'Đóng trực tiếp cuối khóa',
    });
    expect(directClose.status).toBe(200);
    expect(directClose.data.closed).toBe(true);
    expect(directClose.data.payrollPreserved).toBe(true);

    const closedAfterDirect = await callApi(
      harness,
      'GET',
      '/api/ktn/classes?scope=closed',
      seniorToken
    );
    expect(closedAfterDirect.data.classes.some((c: any) => c.id === 'YCT1-01')).toBe(true);
  });
});
