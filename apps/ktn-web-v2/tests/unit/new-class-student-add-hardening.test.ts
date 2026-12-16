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

describe('New Class Creation & Add-Student Hardening Suite (LOPTHUPHAP & Cache Race)', () => {
  let harness: any;
  let seniorToken: string;
  let linhToken: string;
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    vi.restoreAllMocks();
    harness = createLocalWorkerHarness();
    harness.env.KTN_ENABLE_CLASS_CACHE_TEST = '1';
    seniorToken = await signTestSessionToken({
      id: 'ADMIN-SENIOR-01',
      email: 'quanly@khongtunhi.com',
      name: 'Quản lý cấp cao',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'senior',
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
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('T1: Stale __ktnActiveClassesCache from another isolate never strips a newly assigned class from teacher scope (class-sheet & add student succeed)', async () => {
    // 1. Warm __ktnActiveClassesCache before the new class LOPTHUPHAP exists
    const warmRes = await callApi(harness, 'GET', '/api/ktn/classes', linhToken);
    expect(warmRes.status).toBe(200);
    expect((warmRes.data.classes || []).some((c: any) => c.id === 'LOPTHUPHAP')).toBe(false);

    // 2. Simulate another Cloudflare isolate creating LOPTHUPHAP + assigning GV-KTN-08 directly in DB
    //    WITHOUT invalidating this isolate's __ktnActiveClassesCache!
    harness.state.tables.ktn_classes.unshift({
      id: 'LOPTHUPHAP',
      name: 'LỚP THƯ PHÁP SÁNG CN 9H30-10H30',
      teacher_code: 'GV-KTN-08',
      teacher_email: 'linh.lam@khongtunhi.com',
      schedule: 'Chủ Nhật — 09:30–10:30',
      total_lessons: 10,
      current_lesson: 0,
      active: true,
      created_at: '2026-12-16T02:36:56.000Z',
      updated_at: '2026-12-16T02:36:56.000Z',
    });
    const linhRow = harness.state.tables.ktn_teachers.find(
      (t: any) => String(t.email || '').toLowerCase() === 'linh.lam@khongtunhi.com'
    );
    expect(linhRow).toBeTruthy();
    linhRow.assigned_classes = Array.from(new Set([...(linhRow.assigned_classes || []), 'LOPTHUPHAP']));
    linhRow.aliases = Array.from(new Set([...(linhRow.aliases || []), '__class:LOPTHUPHAP']));

    // 3. Read path (GET /api/ktn/classes) still had stale cache in memory, yet reconciles missing LOPTHUPHAP instead of deleting it!
    const teacherClassesRes = await callApi(harness, 'GET', '/api/ktn/classes', linhToken);
    expect(teacherClassesRes.status).toBe(200);
    expect((teacherClassesRes.data.classes || []).some((c: any) => c.id === 'LOPTHUPHAP')).toBe(true);

    // 4. Write path: teacher opens class-sheet and creates/assigns student to LOPTHUPHAP even when cache is warm again
    const sheetRes = await callApi(harness, 'GET', '/api/ktn/teacher/class-sheet?classCode=LOPTHUPHAP', linhToken);
    expect(sheetRes.status).toBe(200);
    expect(sheetRes.data.ok).toBe(true);

    const createStuRes = await callApi(harness, 'POST', '/api/ktn/teacher/students/create', linhToken, {
      name: 'Học viên Thư Pháp Mới',
      email: 'thuphap.moi@khongtunhi.com',
      phone: '0988776655',
      classCode: 'LOPTHUPHAP',
    });
    expect(createStuRes.status).toBe(200);
    expect(createStuRes.data.ok).toBe(true);
    expect(createStuRes.data.classCode).toBe('LOPTHUPHAP');
    expect(createStuRes.data.student.class_code).toBe('LOPTHUPHAP');

    // 5. Reassign student via /api/ktn/students/courses from YCT2-04 -> YCT2-04 + LOPTHUPHAP by teacher
    const existingRes = await callApi(harness, 'POST', '/api/ktn/students/courses', linhToken, {
      action: 'assign_class',
      email: 'hoangngan@khongtunhi.com',
      classCode: 'YCT2-04',
      enrolledClasses: ['YCT2-04', 'LOPTHUPHAP'],
    });
    expect(existingRes.status).toBe(200);
    expect(existingRes.data.ok).toBe(true);
    expect(existingRes.data.student.enrolledClasses).toEqual(
      expect.arrayContaining(['YCT2-04', 'LOPTHUPHAP'])
    );
  });

  it('T2: POST /api/ktn/classes completes class creation + idempotency + audit even if notification/push throws, and resets closed lifecycle state on recreate', async () => {
    // 1. Seed a closed lifecycle state for CLOSED-REOPEN
    harness.state.tables.ktn_classes.push({
      id: 'CLOSED-REOPEN',
      name: 'Lớp cũ đã đóng',
      teacher_code: null,
      teacher_email: null,
      schedule: '',
      total_lessons: 20,
      current_lesson: 20,
      active: false,
      created_at: '2026-11-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
    });
    harness.state.tables.ktn_dlp_alerts.push({
      id: 'CLASS_LIFECYCLE_CLOSED-REOPEN',
      room_id: 'CLASS_LIFECYCLE_STATE',
      sender_email: 'quanly@khongtunhi.com',
      sender_name: 'CLOSED-REOPEN',
      sender_role: 'admin',
      reason: 'CLASS_CLOSED',
      blocked_content: JSON.stringify({
        id: 'CLASS_LIFECYCLE_CLOSED-REOPEN',
        classCode: 'CLOSED-REOPEN',
        status: 'closed',
      }),
      created_at: '2026-12-01T00:00:00.000Z',
    });

    // Inject ktn_notifications failure during create so notification step throws/fails
    let forcedNotifFail = false;
    harness.state.fetchInterceptor = async (input: any, init: any, baseFetch: any) => {
      const urlStr = typeof input === 'string' ? input : input?.url || '';
      const method = String(init?.method || (typeof input === 'object' ? input?.method : '') || 'GET').toUpperCase();
      if (urlStr.includes('/rest/v1/ktn_notifications') && method === 'POST') {
        forcedNotifFail = true;
        return new Response(JSON.stringify({ message: 'Simulated notification failure' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return baseFetch(input, init);
    };

    const createRes = await callApi(harness, 'POST', '/api/ktn/classes', seniorToken, {
      id: 'CLOSED-REOPEN',
      name: 'Lớp Mở Lại An Toàn',
      teacher_code: 'GV-KTN-08',
      teacher_email: 'linh.lam@khongtunhi.com',
      total_lessons: 25,
      mode: 'create',
      isNew: true,
      clientRequestId: 'REQ-CLOSED-REOPEN-1',
    });
    harness.state.fetchInterceptor = null;
    expect(forcedNotifFail).toBe(true);
    expect(createRes.status).toBe(200);
    expect(createRes.data.ok).toBe(true);
    expect(createRes.data.classCode).toBe('CLOSED-REOPEN');

    // Lifecycle record should be reset to active
    const lifecycleAlert = harness.state.tables.ktn_dlp_alerts.find(
      (a: any) => a.id === 'CLASS_LIFECYCLE_CLOSED-REOPEN'
    );
    expect(JSON.parse(lifecycleAlert.blocked_content).status).toBe('active');

    // Idempotency record must exist so retrying same clientRequestId replays 200 instead of 409
    const idemAlert = harness.state.tables.ktn_dlp_alerts.find(
      (a: any) => a.id === 'CLS_CREATE_REQ_CLOSED-REOPEN'
    );
    expect(idemAlert).toBeTruthy();

    const replayRes = await callApi(harness, 'POST', '/api/ktn/classes', seniorToken, {
      id: 'CLOSED-REOPEN',
      name: 'Lớp Mở Lại An Toàn',
      teacher_code: 'GV-KTN-08',
      teacher_email: 'linh.lam@khongtunhi.com',
      mode: 'create',
      isNew: true,
      clientRequestId: 'REQ-CLOSED-REOPEN-1',
    });
    expect(replayRes.status).toBe(200);
    expect(replayRes.data.idempotentReplay).toBe(true);
  });

  it('T3: Multi-class student search finds newly added secondary class (LOPTHUPHAP) even when DB search_text lacks it, and emits class_joined for new secondary class', async () => {
    const createCls = await callApi(harness, 'POST', '/api/ktn/classes', seniorToken, {
      id: 'LOPTHUPHAP',
      name: 'LỚP THƯ PHÁP SÁNG CN 9H30-10H30',
      teacher_code: 'GV-KTN-08',
      teacher_email: 'linh.lam@khongtunhi.com',
      total_lessons: 10,
      mode: 'create',
      isNew: true,
      clientRequestId: 'REQ-LOPTHUPHAP-1',
    });
    expect(createCls.status).toBe(200);

    // Assign existing student (hoangngan@khongtunhi.com in YCT2-04) to multi-class [YCT2-04, LOPTHUPHAP]
    const assignRes = await callApi(harness, 'POST', '/api/ktn/students/courses', seniorToken, {
      action: 'assign_class',
      email: 'hoangngan@khongtunhi.com',
      classCode: 'YCT2-04',
      enrolledClasses: ['YCT2-04', 'LOPTHUPHAP'],
    });
    expect(assignRes.status).toBe(200);
    expect(assignRes.data.student.enrolledClasses).toEqual(
      expect.arrayContaining(['YCT2-04', 'LOPTHUPHAP'])
    );

    // Verify class_joined notification was emitted for secondary class LOPTHUPHAP
    const joinNotif = harness.state.tables.ktn_dlp_alerts.find(
      (a: any) =>
        a.room_id === 'KTN_LIFECYCLE_NOTIFICATION' &&
        a.sender_email === 'hoangngan@khongtunhi.com' &&
        a.sender_name === 'LOPTHUPHAP' &&
        a.reason === 'class_joined'
    );
    expect(joinNotif).toBeTruthy();

    // Simulate legacy DB trigger overwriting search_text with ONLY primary class_code (yct2-04)
    const stuRow = harness.state.tables.ktn_students.find(
      (s: any) => s.email === 'hoangngan@khongtunhi.com'
    );
    expect(stuRow).toBeTruthy();
    stuRow.search_text = 'ktn-2026-089 hoang ngan hoangngan@khongtunhi.com yct2-04';

    // Searching q=LOPTHUPHAP must STILL return the student!
    const searchRes = await callApi(
      harness,
      'GET',
      '/api/ktn/admin/students/search?q=LOPTHUPHAP&limit=25&offset=0',
      seniorToken
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.data.ok).toBe(true);
    const emails = (searchRes.data.items || []).map((s: any) => s.email);
    expect(emails).toContain('hoangngan@khongtunhi.com');
  });

  it('T4: 23505 email conflict fallback in mergeAndUpsertStudentCourses preserves enrolled_classes & logs rejected attempts cleanly', async () => {
    await callApi(harness, 'POST', '/api/ktn/classes', seniorToken, {
      id: 'LOPTHUPHAP',
      name: 'LỚP THƯ PHÁP SÁNG CN',
      teacher_code: 'GV-KTN-08',
      teacher_email: 'linh.lam@khongtunhi.com',
      mode: 'create',
      isNew: true,
    });
    harness.state.tables.ktn_classes.push({
      id: 'ARCHIVED-OLD',
      name: 'Lớp đã đóng',
      active: false,
      created_at: '2026-10-01T00:00:00.000Z',
    });

    // Attempt to assign to archived class returns 409 AND writes ktn_sync_events rejection log
    const rejRes = await callApi(harness, 'POST', '/api/ktn/students/courses', seniorToken, {
      action: 'assign_class',
      email: 'hoangngan@khongtunhi.com',
      classCode: 'ARCHIVED-OLD',
    });
    expect(rejRes.status).toBe(409);
    expect(rejRes.data.error).toBe('CLASS_ARCHIVED_OR_INACTIVE');
    const rejLog = (harness.state.tables.ktn_sync_events || []).find(
      (ev: any) =>
        ev.event_type === 'student_class_assign_rejected' &&
        ev.error_code === 'CLASS_ARCHIVED_OR_INACTIVE'
    );
    expect(rejLog).toBeTruthy();

    // Intercept ktn_students POST once with 409 code 23505 to force PATCH fallback path
    let triggered23505 = false;
    harness.state.fetchInterceptor = async (input: any, init: any, baseFetch: any) => {
      const urlStr = typeof input === 'string' ? input : input?.url || '';
      const method = String(init?.method || (typeof input === 'object' ? input?.method : '') || 'GET').toUpperCase();
      if (!triggered23505 && urlStr.includes('/rest/v1/ktn_students') && method === 'POST') {
        triggered23505 = true;
        return new Response(JSON.stringify({ code: '23505', message: 'duplicate email key' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return baseFetch(input, init);
    };

    const assignAfter23505 = await callApi(harness, 'POST', '/api/ktn/students/courses', seniorToken, {
      action: 'assign_class',
      email: 'hoangngan@khongtunhi.com',
      classCode: 'YCT2-04',
      enrolledClasses: ['YCT2-04', 'LOPTHUPHAP'],
    });
    harness.state.fetchInterceptor = null;
    expect(assignAfter23505.status).toBe(200);
    expect(triggered23505).toBe(true);
    expect(assignAfter23505.data.student.enrolledClasses).toEqual(
      expect.arrayContaining(['YCT2-04', 'LOPTHUPHAP'])
    );
  });
});
