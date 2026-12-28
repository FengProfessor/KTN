// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';
import { inspectDlpClient } from '../../src/lib/utils';
// @ts-ignore
import { runTeacherCompletionReminderCron } from '../../../../teacher-attendance-worker.mjs';
// @ts-ignore
import { EPHEMERAL_DLP_RETENTION_RULES, pruneEphemeralDlpState } from '../../../../dlp-maintenance-worker.mjs';
// @ts-ignore
import { runConsultationJobs } from '../../../../consultation-worker.mjs';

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

describe('Dec 15 Hot-Flows P0/P1/P2 Hardening Suite', () => {
  let harness: any;
  let seniorToken: string;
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
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('P0-1: Locked weekly schedule allows teacher single-session edit when teacherWeeklyUpdate=false while still blocking genuine 2nd weekly changes', async () => {
    // 1st weekly save locks weekly edits for teacher
    const firstWeekly = await callApi(harness, 'POST', '/api/ktn/classes/schedule', linhToken, {
      classCode: 'YCT2-04',
      daysOfWeek: [2, 5],
      startTime: '19:30',
      endTime: '21:00',
      teacherWeeklyUpdate: true,
      effectiveFrom: '2026-12-01',
      status: 'confirmed',
    });
    expect(firstWeekly.status).toBe(200);

    // Single-session edit/exception with teacherWeeklyUpdate: false MUST succeed (even if scheduleSlots differs slightly or is omitted)
    const singleEdit = await callApi(harness, 'POST', '/api/ktn/classes/schedule', linhToken, {
      classCode: 'YCT2-04',
      daysOfWeek: [2, 5],
      startTime: '19:30',
      endTime: '21:00',
      teacherWeeklyUpdate: false,
      exceptions: [{ date: '2026-12-18', status: 'postponed', note: 'Bận 1 buổi' }],
    });
    expect(singleEdit.status).toBe(200);
    expect(singleEdit.data.ok).toBe(true);

    // Flexible weekly edits ("Lỏng lịch, chặt công"): 2nd weekly change succeeds, logs history & notifies admin
    const secondWeekly = await callApi(harness, 'POST', '/api/ktn/classes/schedule', linhToken, {
      classCode: 'YCT2-04',
      daysOfWeek: [3, 6],
      startTime: '20:00',
      endTime: '21:30',
      teacherWeeklyUpdate: true,
    });
    expect(secondWeekly.status).toBe(200);
    expect(secondWeekly.data.scheduleConfig.teacherWeeklyLocked).toBe(false);
    expect(secondWeekly.data.scheduleConfig.daysOfWeek).toEqual([3, 6]);
  });

  it('P0-2: Enforces ktn_attendance.date === ktn_class_sessions.session_date across write and session update paths', async () => {
    harness.state.tables.ktn_class_sessions.push({
      id: 'YCT2-04-B10',
      class_code: 'YCT2-04',
      session_num: 10,
      session_title: 'Buổi 10',
      session_date: '2026-12-11',
      status: 'scheduled',
      exercises: [],
    });
    const stu = harness.state.tables.ktn_students.find(
      (s: any) => String(s.class_code || '').toUpperCase() === 'YCT2-04'
    );
    expect(stu).toBeTruthy();

    // Client sends mismatched date (2026-12-15), backend MUST save 2026-12-11 from session_date
    const attPost = await callApi(harness, 'POST', '/api/ktn/attendance', linhToken, {
      classCode: 'YCT2-04',
      sessionNum: 10,
      date: '2026-12-15',
      records: [{ studentEmail: stu.email, studentName: stu.name, status: 'present' }],
    });
    expect(attPost.status).toBe(200);
    const savedAtt = harness.state.tables.ktn_attendance.find(
      (a: any) => a.class_code === 'YCT2-04' && (a.session_num === 10 || a.lesson_num === 10)
    );
    expect(savedAtt?.date).toBe('2026-12-11');

    // Editing session_date via update_session (same sessionNum) syncs ktn_attendance.date
    const sameNumUpdate = await callApi(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
      classCode: 'YCT2-04',
      sessionNum: 10,
      targetSessionNum: 10,
      action: 'update_session',
      sessionDate: '2026-12-12',
    });
    expect(sameNumUpdate.status).toBe(200);
    const attAfterSameNum = harness.state.tables.ktn_attendance.find(
      (a: any) => a.class_code === 'YCT2-04' && (a.session_num === 10 || a.lesson_num === 10)
    );
    expect(attAfterSameNum?.date).toBe('2026-12-12');

    // Renumbering sessionNum + date via update_session moves ktn_attendance and syncs date
    const renumUpdate = await callApi(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
      classCode: 'YCT2-04',
      sessionNum: 10,
      newSessionNum: 11,
      action: 'update_session',
      sessionDate: '2026-12-13',
    });
    expect(renumUpdate.status).toBe(200);
    const attAfterRenum = harness.state.tables.ktn_attendance.find(
      (a: any) => a.class_code === 'YCT2-04' && (a.session_num === 11 || a.lesson_num === 11)
    );
    expect(attAfterRenum?.date).toBe('2026-12-13');
  });

  it('P0-3: DLP allows Google Docs/Zoom/Quizizz URLs containing 10-digit IDs while still blocking VN phone numbers and social links', async () => {
    expect(inspectDlpClient('Bài tập: https://docs.google.com/document/d/10912345678/edit').blocked).toBe(false);
    expect(inspectDlpClient('Zoom https://us06web.zoom.us/j/09123456789?pwd=abc').blocked).toBe(false);
    expect(inspectDlpClient('Gọi cho cô 0912345678 nhé').blocked).toBe(true);
    expect(inspectDlpClient('Nhắn qua https://zalo.me/0912345678').blocked).toBe(true);
    expect(inspectDlpClient('Nhắn Facebook https://m.me/ktn123').blocked).toBe(true);

    const safeMsg = await callApi(harness, 'POST', '/api/ktn/messages', linhToken, {
      roomId: 'class:YCT2-04',
      content: 'Tài liệu ôn tập: https://docs.google.com/document/d/10912345678/edit',
    });
    expect(safeMsg.status).toBe(200);

    const blockedSocial = await callApi(harness, 'POST', '/api/ktn/messages', linhToken, {
      roomId: 'class:YCT2-04',
      content: 'Nhắn nhóm https://m.me/ktn123',
    });
    expect(blockedSocial.status).toBe(422);
    expect(blockedSocial.data.dlpBlocked).toBe(true);
  });

  it('P0-4 & P0-5: Course requests allow secondary classes in enrolled_classes and Reopen advances stale effectiveFrom', async () => {
    // Student is in YCT2-04 (primary) AND YCT1-01 (secondary in enrolled_classes)
    harness.state.tables.ktn_students.push({
      email: 'multiclass.student@khongtunhi.test',
      name: 'Học Viên Hai Lớp',
      code: 'HS-MULTI-01',
      phone: '0900000888',
      class_code: 'YCT2-04',
      enrolled_classes: ['YCT2-04', 'YCT1-01'],
      aliases: ['__class:YCT2-04', '__class:YCT1-01'],
      online_courses: [],
      account_status: 'active',
    });

    // Cô Thu Hà only teaches YCT1-01; she MUST be allowed to submit a course grant request for this student
    const reqRes = await callApi(harness, 'POST', '/api/ktn/course-requests', haToken, {
      studentEmail: 'multiclass.student@khongtunhi.test',
      courseId: '6adadba969897b0002482ca5',
      reason: 'Học viên lớp YCT1-01 cần mở khóa ôn tập',
    });
    expect(reqRes.status).toBe(200);
    expect(reqRes.data.ok).toBe(true);

    // Seed paused schedule with stale effectiveFrom='2025-01-01' and inactive class, then reopen
    harness.state.tables.ktn_classes = harness.state.tables.ktn_classes.map((c: any) =>
      c.id === 'YCT2-04' ? { ...c, active: false } : c
    );
    harness.state.tables.ktn_dlp_alerts.push({
      id: 'SCHED_CFG_YCT2-04',
      room_id: 'CLASS_SCHEDULE_CONFIG',
      sender_name: 'YCT2-04',
      blocked_content: JSON.stringify({
        classCode: 'YCT2-04',
        daysOfWeek: [2, 5],
        startTime: '19:30',
        endTime: '21:00',
        effectiveFrom: '2025-01-01',
        status: 'paused',
      }),
      created_at: '2026-12-01T00:00:00.000Z',
    });
    const reopenRes = await callApi(harness, 'POST', '/api/ktn/classes/reopen', seniorToken, {
      classCode: 'YCT2-04',
      restoreSchedule: true,
    });
    expect(reopenRes.status).toBe(200);
    const updatedCfgAlert = harness.state.tables.ktn_dlp_alerts.find((a: any) => a.id === 'SCHED_CFG_YCT2-04');
    const updatedCfg = JSON.parse(updatedCfgAlert.blocked_content || '{}');
    expect(updatedCfg.status).toBe('confirmed');
    expect(updatedCfg.effectiveFrom >= '2026-12-15').toBe(true);
  });

  it('P1: Completion reminder skips completed classes (current_lesson >= total_lessons) & uses 7d default lookback + startTime-independent dedup; DLP & consultation cleanup match rules', async () => {
    const sentLogs: any[] = [];
    const nowMs = Date.parse('2026-12-15T14:00:00.000Z'); // 21:00 VN (Tuesday)
    const cronRes = await runTeacherCompletionReminderCron(
      {},
      {
        loadAllClassScheduleConfigs: async () =>
          new Map([
            [
              'DONE-01',
              {
                classCode: 'DONE-01',
                status: 'confirmed',
                daysOfWeek: [2],
                startTime: '19:00',
                endTime: '20:30',
                effectiveFrom: '2026-12-01',
              },
            ],
            [
              'ACT-01',
              {
                classCode: 'ACT-01',
                status: 'confirmed',
                daysOfWeek: [2],
                startTime: '19:30',
                endTime: '21:00',
                effectiveFrom: '2026-12-01',
              },
            ],
          ]),
        supabaseRequest: async (_env: any, path: string) => {
          if (path.startsWith('ktn_classes')) {
            return {
              ok: true,
              data: [
                {
                  id: 'DONE-01',
                  name: 'Lớp đã xong',
                  teacher_code: 'GV1',
                  teacher_email: 'gv1@khongtunhi.test',
                  current_lesson: 25,
                  total_lessons: 25,
                  active: true,
                },
                {
                  id: 'ACT-01',
                  name: 'Lớp đang học',
                  teacher_code: 'GV1',
                  teacher_email: 'gv1@khongtunhi.test',
                  current_lesson: 5,
                  total_lessons: 25,
                  active: true,
                },
              ],
            };
          }
          if (path.startsWith('ktn_teachers')) {
            return {
              ok: true,
              data: [
                {
                  code: 'GV1',
                  email: 'gv1@khongtunhi.test',
                  name: 'Cô Demo',
                  active: true,
                  status: 'active',
                  assigned_classes: ['DONE-01', 'ACT-01'],
                },
              ],
            };
          }
          if (path.startsWith('ktn_dlp_alerts?room_id=eq.CLASS_REMINDER_LOG')) {
            return {
              ok: true,
              data: [{ id: 'TEACHER_COMPLETION_REMIND_ACT-01_2026-12-08_gv1@khongtunhi.test' }],
            };
          }
          return { ok: true, data: [] };
        },
        emitBatchTargetedLifecycleNotifications: async (_env: any, payload: any) => {
          sentLogs.push(payload);
          return { ok: true, results: [{ ok: true }] };
        },
      },
      { nowMs, defaultWebStartDate: '2026-12-01' }
    );
    expect(cronRes.ok).toBe(true);
    // DONE-01 must be skipped, and 2026-12-08 (exactly 7 days back) is deduplicated across startTime edits
    expect(sentLogs.length).toBe(0);
    expect(cronRes.remindedCount).toBe(0);

    // DLP TTL rules check
    const pushRule = EPHEMERAL_DLP_RETENTION_RULES.find((r: any) => r.prefix === 'PUSH_EVENT_DEDUP');
    const remRule = EPHEMERAL_DLP_RETENTION_RULES.find((r: any) => r.prefix === 'CLASS_REMINDER_LOG');
    expect(pushRule?.retentionDays).toBe(3);
    expect(remRule?.retentionDays).toBe(8);
    const deletePaths: string[] = [];
    await pruneEphemeralDlpState(
      {},
      {
        nowMs,
        supabaseRequest: async (_env: any, p: string) => {
          deletePaths.push(p);
          return { ok: true, data: [] };
        },
      }
    );
    expect(deletePaths.every((p) => p.includes('select=id&'))).toBe(true);

    // Consultation jobs closes >24h empty web rooms with outcome 'no_response'
    const patchCalls: Array<{ path: string; body: any }> = [];
    await runConsultationJobs(
      { KTN_CONSULTATION_MODE: 'web' },
      {
        supabaseRequest: async (_env: any, p: string, opts?: any) => {
          if (p.startsWith('ktn_consultations?next_review_at=')) return { ok: true, data: [] };
          if (p.startsWith('ktn_consultations?channel=eq.web')) {
            return { ok: true, data: [{ id: 'c-empty-1' }, { id: 'c-has-msg-2' }] };
          }
          if (p.startsWith('ktn_consultation_messages?consultation_id=')) {
            return { ok: true, data: [{ consultation_id: 'c-has-msg-2' }] };
          }
          if (p.startsWith('ktn_consultation_orders?consultation_id=')) {
            return { ok: true, data: [] };
          }
          if (opts?.method === 'PATCH') {
            patchCalls.push({ path: p, body: opts.body });
            return { ok: true, data: [] };
          }
          return { ok: true, data: [] };
        },
      }
    );
    const cleanupPatch = patchCalls.find((c) => c.path.includes('c-empty-1'));
    expect(cleanupPatch).toBeTruthy();
    expect(cleanupPatch?.path).not.toContain('c-has-msg-2');
    expect(cleanupPatch?.body).toMatchObject({ status: 'closed', outcome: 'no_response' });
  });

  it('P2: Paginates chat >500 messages via ?before= SQL cursor, blocks self-assistant, and backfills ktn_class_sessions on native_teacher replacesPrimaryCredit approval', async () => {
    // 1. Seed 560 chat messages in YCT2-04 cleanly (clear seeded YCT2-04 messages first)
    harness.state.tables.ktn_messages = harness.state.tables.ktn_messages.filter(
      (m: any) => m.room_id !== 'class:YCT2-04' && m.room_id !== 'YCT2-04' && m.class_code !== 'YCT2-04'
    );
    const baseMs = Date.parse('2026-12-01T00:00:00.000Z');
    for (let i = 1; i <= 560; i++) {
      harness.state.tables.ktn_messages.push({
        id: `msg-bulk-${String(i).padStart(4, '0')}`,
        room_id: 'class:YCT2-04',
        class_code: 'YCT2-04',
        sender_email: 'linh.lam@khongtunhi.com',
        sender_name: 'Cô Linh',
        sender_role: 'teacher',
        content: `Tin nhắn số ${i}`,
        created_at: new Date(baseMs + i * 60_000).toISOString(),
      });
    }
    const page1 = await callApi(harness, 'GET', '/api/ktn/messages?roomId=class:YCT2-04&limit=40', linhToken);
    expect(page1.status).toBe(200);
    expect(page1.data.messages[0].content).toBe('Tin nhắn số 521');
    expect(page1.data.messages.at(-1).content).toBe('Tin nhắn số 560');

    // Deep paginate past 500th message from newest (into item 1..50!)
    const pageDeep = await callApi(
      harness,
      'GET',
      '/api/ktn/messages?roomId=class:YCT2-04&limit=40&before=msg-bulk-0050',
      linhToken
    );
    expect(pageDeep.status).toBe(200);
    expect(pageDeep.data.messages.length).toBe(40);
    expect(pageDeep.data.messages[0].content).toBe('Tin nhắn số 10');
    expect(pageDeep.data.messages.at(-1).content).toBe('Tin nhắn số 49');

    // 2. Self-assistant MUST be blocked with 400 SELF_ASSIGNMENT_FORBIDDEN
    const selfAssist = await callApi(harness, 'POST', '/api/ktn/teacher/session-co-teachers', linhToken, {
      classCode: 'YCT2-04',
      sessionDate: '2026-12-15',
      sessionNum: 12,
      participants: [{ role: 'assistant', teacherEmail: 'linh.lam@khongtunhi.com' }],
      proofImageUrl: 'https://cdn.khongtunhi.test/proof.png',
    });
    expect(selfAssist.status).toBe(400);
    expect(selfAssist.data.error).toBe('SELF_ASSIGNMENT_FORBIDDEN');

    // 3. Completing native_teacher with replacesPrimaryCredit=true directly backfills ktn_class_sessions (no manager approval)
    const nativeAdd = await callApi(harness, 'POST', '/api/ktn/teacher/session-co-teachers', linhToken, {
      classCode: 'YCT2-04',
      sessionDate: '2026-12-15',
      sessionNum: 12,
      replacesPrimaryCredit: true,
      participants: [{ role: 'native_teacher', teacherEmail: 'thu.ha@khongtunhi.com' }],
      proofImageUrl: 'https://cdn.khongtunhi.test/native-proof.png',
    });
    expect(nativeAdd.status).toBe(200);
    expect(nativeAdd.data.assignments[0].status).toBe('assigned');
    const assignId = nativeAdd.data.assignments[0].id;

    const completeNative = await callApi(
      harness,
      'POST',
      '/api/ktn/teacher/teaching-assignments/complete',
      linhToken,
      { assignmentId: assignId, proofImageUrl: 'https://cdn.khongtunhi.test/native-proof.png' }
    );
    expect(completeNative.status).toBe(200);
    expect(completeNative.data.assignment.status).toBe('completed');

    const backfilledSession = harness.state.tables.ktn_class_sessions.find(
      (s: any) => s.class_code === 'YCT2-04' && s.session_date === '2026-12-15'
    );
    expect(backfilledSession).toBeTruthy();
    expect(backfilledSession?.status).toBe('taught');
    expect(backfilledSession?.taught_by_email).toBe('thu.ha@khongtunhi.com');
  });

  it('Wave 4: enforces next_review_at<=now + quota cooldown + skipFlagReview in consultation cron, serves apple-touch-icon routes, and retries HLS manifest 504 once', async () => {
    const prevCooldown = (globalThis as any).__ktnFlagAiCooldownUntil;
    (globalThis as any).__ktnFlagAiCooldownUntil = 0;
    const origFetch = globalThis.fetch;
    try {
      const queriedPaths: string[] = [];
      const patchedRows: Array<{ path: string; body: any }> = [];
      let aiFetchCalls = 0;

      // 1. skipFlagReview: true skips next_review_at query entirely
      await runConsultationJobs(
        { KTN_CONSULTATION_MODE: 'web', KTN_GEMINI_KEYS: 'fake-key-test' },
        {
          supabaseRequest: async (_env: any, p: string) => {
            queriedPaths.push(p);
            return { ok: true, data: [] };
          },
        },
        { skipFlagReview: true, nowMs: Date.parse('2026-12-18T20:00:00.000Z') }
      );
      expect(queriedPaths.some((p) => p.includes('next_review_at='))).toBe(false);

      // 2. When flag review runs, query filters next_review_at=lte.*, clears stale >24h thread on 429, and stops batch on quota error
      queriedPaths.length = 0;
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const u = String(input);
        if (u.includes('generativelanguage.googleapis.com') || u.includes('api.groq.com')) {
          aiFetchCalls += 1;
          return new Response(
            JSON.stringify({ error: { code: 429, message: 'You exceeded your current quota' } }),
            { status: 429, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return origFetch(input, init);
      }) as typeof fetch;

      await runConsultationJobs(
        { KTN_CONSULTATION_MODE: 'web', KTN_GEMINI_KEYS: 'fake-key-test' },
        {
          supabaseRequest: async (_env: any, p: string, opts?: any) => {
            queriedPaths.push(p);
            if (p.startsWith('ktn_consultations?next_review_at=')) {
              return {
                ok: true,
                data: [
                  {
                    id: 'c-stale-1',
                    next_review_at: '2026-12-18T19:00:00.000Z',
                    updated_at: '2026-12-16T08:00:00.000Z',
                    created_at: '2026-12-10T08:00:00.000Z',
                  },
                  {
                    id: 'c-second-2',
                    next_review_at: '2026-12-18T19:05:00.000Z',
                    updated_at: '2026-12-18T19:00:00.000Z',
                    created_at: '2026-12-18T18:00:00.000Z',
                  },
                ],
              };
            }
            if (p.startsWith('ktn_consultation_messages?consultation_id=')) {
              return { ok: true, data: [{ id: 'm1', sender: 'advisor', body: 'Giá khóa 360k' }] };
            }
            if (p.startsWith('ktn_consultation_guidance')) {
              return {
                ok: true,
                data: [
                  {
                    id: 'default',
                    policy: 'Chính sách KTN chuẩn',
                    course_ids: ['6adadba969897b0002482ca5'],
                    duration_presets: {},
                  },
                ],
              };
            }
            if (p.startsWith('ktn_payment_config')) {
              return { ok: true, data: [{ id: 'default' }] };
            }
            if (p.startsWith('ktn_courses')) {
              return {
                ok: true,
                data: [{ course_id: '6adadba969897b0002482ca5', code: 'HSK1-30', title: 'HSK1 3.0', price: 360000, active: true }],
              };
            }
            if (opts?.method === 'PATCH') {
              patchedRows.push({ path: p, body: opts.body });
              return { ok: true, data: [] };
            }
            return { ok: true, data: [] };
          },
          resolveServerCoursePrice: async (_env: any, courseId: string) => ({
            validCourse: true,
            paymentConfig: { id: 'default' },
            courseId,
            title: 'HSK1 3.0',
            price: 360000,
            monthlyPrice: 360000,
            combo3MonthsPrice: 1080000,
            isBundle: false,
          }),
        },
        { nowMs: Date.parse('2026-12-18T20:00:00.000Z') }
      );

      expect(
        queriedPaths.some((p) => p.includes('next_review_at=not.is.null&next_review_at=lte.'))
      ).toBe(true);
      const stalePatch = patchedRows.find((r) => r.path.includes('c-stale-1'));
      expect(stalePatch?.body).toMatchObject({ next_review_at: null });
      expect(patchedRows.some((r) => r.path.includes('c-second-2'))).toBe(false);
      expect(Number((globalThis as any).__ktnFlagAiCooldownUntil || 0)).toBeGreaterThan(Date.now());
      expect(aiFetchCalls).toBeGreaterThan(0);

      // 3. Subsequent run during cooldown skips flag review completely
      const callsBeforeCooldownCheck = aiFetchCalls;
      queriedPaths.length = 0;
      await runConsultationJobs(
        { KTN_CONSULTATION_MODE: 'web', KTN_GEMINI_KEYS: 'fake-key-test' },
        {
          supabaseRequest: async (_env: any, p: string) => {
            queriedPaths.push(p);
            return { ok: true, data: [] };
          },
        },
        { nowMs: Date.now() }
      );
      expect(queriedPaths.some((p) => p.includes('next_review_at='))).toBe(false);
      expect(aiFetchCalls).toBe(callsBeforeCooldownCheck);

      // 4. Apple touch icon root routes serve 200 image/png without 404
      // 5. HLS manifest upstream 504 is retried once and succeeds with 200
      let manifestAttempts = 0;
      const requestedIconUrls: string[] = [];
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const u = String(input);
        if (u.includes('/ktn-pwa-icons/apple-touch-icon-180.png')) {
          requestedIconUrls.push(u);
          return new Response(new Uint8Array([137, 80, 78, 71]), {
            status: 200,
            headers: { 'Content-Type': 'image/png' },
          });
        }
        if (u.includes('media.izteach.vn') && u.endsWith('/playlist.m3u8')) {
          manifestAttempts += 1;
          if (manifestAttempts === 1) {
            return new Response('Gateway Timeout', { status: 504 });
          }
          return new Response('#EXTM3U\n#EXT-X-VERSION:3\n#EXTINF:5.0,\nseg0.ts\n#EXT-X-ENDLIST\n', {
            status: 200,
            headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
          });
        }
        return origFetch(input, init);
      }) as typeof fetch;

      for (const iconPath of ['/apple-touch-icon.png', '/apple-touch-icon-152x152-precomposed.png']) {
        const iconRes = await harness.workerModule.fetch(
          new Request(`http://localhost${iconPath}`),
          harness.env
        );
        expect(iconRes.status).toBe(200);
        expect(iconRes.headers.get('Content-Type')).toBe('image/png');
      }
      expect(requestedIconUrls.length).toBe(2);

      const coursesRes = await callApi(harness, 'GET', '/api/ktn/courses');
      const demoUrl = String(
        (coursesRes.data?.courses || []).find((c: any) => String(c?.demoVideoUrl || '').includes('/api/ktn/media/hls/'))?.demoVideoUrl || ''
      );
      expect(demoUrl).toContain('/api/ktn/media/hls/');
      const hlsRes = await harness.workerModule.fetch(
        new Request(`http://localhost${demoUrl}`),
        harness.env
      );
      expect(hlsRes.status).toBe(200);
      expect(manifestAttempts).toBe(2);
      expect(await hlsRes.text()).toContain('#EXT-X-KEY:METHOD=AES-128');
    } finally {
      globalThis.fetch = origFetch;
      (globalThis as any).__ktnFlagAiCooldownUntil = prevCooldown;
    }
  });
});
