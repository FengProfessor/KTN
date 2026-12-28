import React from 'react';
import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider, onlineManager, useMutation } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
// @ts-ignore Root ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore Root ESM module
import { computeMonthlyTeacherAttendanceSummary } from '../../../../teacher-attendance-worker.mjs';
import { useChatRealtime } from '@/features/chat/hooks/useChatRealtime';
import { ChatLayout } from '@/features/chat/components/ChatLayout';
import { MessageComposer } from '@/features/chat/components/MessageComposer';
import { chatApi } from '@/features/chat/services/chatApi';
import type { ChatRoom } from '@/features/chat/types/chat.types';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

function signTestSessionToken(
  payload: Record<string, any>,
  secret = 'ktn-v2-local-hmac-secret-2026',
  ttlMs = 30 * 86400 * 1000
): string {
  const jti =
    payload.jti || 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  const data = {
    ...payload,
    jti,
    iat: Date.now(),
    exp: Date.now() + ttlMs,
  };
  const bodyB64 = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(bodyB64).digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

async function callWorker(
  harness: any,
  method: string,
  urlPath: string,
  token?: string,
  body?: unknown,
  extraHeaders?: Record<string, string>
) {
  const headers: Record<string, string> = { ...(extraHeaders || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const req = new Request(`http://localhost${urlPath}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const res = await harness.workerModule.fetch(req, harness.env);
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
}

function getDlpAssignmentRows(harness: any) {
  return (harness.state.tables.ktn_dlp_alerts || []).filter(
    (r: any) => r && r.room_id === 'CLASS_TEACHING_ASSIGNMENT'
  );
}

function parseDlpAssignments(harness: any) {
  return getDlpAssignmentRows(harness)
    .map((r: any) => {
      try {
        return typeof r.blocked_content === 'string'
          ? JSON.parse(r.blocked_content)
          : r.blocked_content;
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

describe('v3.14.36 Co-Teaching Payroll Attribution, Multi-Shift Guards & Chat Hardening', () => {
  const originalOnLineDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    onlineManager.setOnline(true);
    useUiStore.setState({ isDemoMode: false, isOfflineSimulated: false });
  });

  afterEach(() => {
    if (originalOnLineDescriptor) {
      Object.defineProperty(window.navigator, 'onLine', originalOnLineDescriptor);
    } else {
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        get: () => true,
      });
    }
    onlineManager.setOnline(true);
    useUiStore.setState({ isOfflineSimulated: false });
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('1. [P0] Senior Admin cancelling a completed native_teacher reverts ktn_class_sessions attribution & monthly payroll back to primary teacher (with fail-closed rollback on DB write error)', async () => {
    const harness = createLocalWorkerHarness();
    const todayVn = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const curMonth = todayVn.slice(0, 7);

    harness.state.tables.ktn_teachers.push(
      {
        code: 'GV-PRI-36',
        email: 'primary36@khongtunhi.com',
        name: 'Cô Chính 36',
        active: true,
        status: 'active',
        assigned_classes: ['QA-CT-36'],
      },
      {
        code: 'GV-NAT-36',
        email: 'native36@khongtunhi.com',
        name: 'Thầy Bản Ngữ 36',
        active: true,
        status: 'active',
        assigned_classes: [],
      }
    );
    harness.state.tables.ktn_classes.push({
      id: 'QA-CT-36',
      name: 'Lớp QA Đồng Giảng 36',
      teacher_email: 'primary36@khongtunhi.com',
      teacher_code: 'GV-PRI-36',
      active: true,
      current_lesson: 1,
    });

    const scheduleCfg = {
      classCode: 'QA-CT-36',
      status: 'confirmed',
      daysOfWeek: [],
      scheduleSlots: [],
      customSessions: [{ date: todayVn, startTime: '19:30', endTime: '20:45' }],
      startTime: '19:30',
      endTime: '20:45',
      effectiveFrom: `${curMonth}-01`,
      webStartDate: `${curMonth}-01`,
    };
    const scheduleConfigsMap = new Map([['QA-CT-36', scheduleCfg]]);

    const primaryToken = signTestSessionToken({
      id: 'TEA-PRI-36',
      email: 'primary36@khongtunhi.com',
      name: 'Cô Chính 36',
      role: 'teacher',
      roles: ['teacher'],
      teacherCode: 'GV-PRI-36',
    });
    const seniorToken = signTestSessionToken({
      id: 'ADMIN-SENIOR-01',
      email: 'giamdoc@khongtunhi.com',
      name: 'Chị Chủ Học Viện',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'senior',
    });

    // Assign native_teacher -> complete via session-action taught
    const assignRes = await callWorker(
      harness,
      'POST',
      '/api/ktn/teacher/session-co-teachers',
      primaryToken,
      {
        classCode: 'QA-CT-36',
        sessionDate: todayVn,
        startTime: '19:30',
        endTime: '20:45',
        participants: [{ role: 'native_teacher', teacherEmail: 'native36@khongtunhi.com' }],
      }
    );
    expect(assignRes.status).toBe(200);
    const nativeAssignId = assignRes.data.assignments[0].id;

    const taughtRes = await callWorker(
      harness,
      'POST',
      '/api/ktn/teacher/session-action',
      primaryToken,
      {
        classCode: 'QA-CT-36',
        sessionNum: 1,
        sessionDate: todayVn,
        startTime: '19:30',
        action: 'taught',
        proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/ct36.jpg',
      }
    );
    expect(taughtRes.status).toBe(200);

    const sessBeforeCancel = harness.state.tables.ktn_class_sessions.find(
      (r: any) => r.class_code === 'QA-CT-36' && r.session_num === 1
    );
    expect(sessBeforeCancel?.taught_by_email).toBe('native36@khongtunhi.com');
    expect(sessBeforeCancel?.teacher_code).toBe('GV-NAT-36');

    const summaryBefore = computeMonthlyTeacherAttendanceSummary({
      month: curMonth,
      nowMs: Date.now() + 8 * 3600 * 1000,
      classes: harness.state.tables.ktn_classes,
      teachers: harness.state.tables.ktn_teachers,
      scheduleConfigsMap,
      classSessions: harness.state.tables.ktn_class_sessions,
      teachingAssignments: getDlpAssignmentRows(harness),
    });
    const priBefore = summaryBefore.items.find((t: any) => t.teacherEmail === 'primary36@khongtunhi.com');
    const natBefore = summaryBefore.items.find((t: any) => t.teacherEmail === 'native36@khongtunhi.com');
    expect(priBefore?.completedCountedCount ?? 0).toBe(0);
    expect(natBefore?.completedCountedCount ?? 0).toBe(1);
    expect(natBefore?.nativeTaughtCount ?? 0).toBe(1);

    // Inject transient 500 failure on ktn_class_sessions write AND SESSION_META fallback via harness.state.fetchInterceptor -> cancel MUST rollback COTEACH_* and return 502
    harness.state.fetchInterceptor = async (input: any, init: any, next: any) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || 'GET').toUpperCase();
      if (
        (urlStr.includes('/rest/v1/ktn_class_sessions') && (method === 'POST' || method === 'PATCH')) ||
        (urlStr.includes('/rest/v1/ktn_dlp_alerts') &&
          method === 'POST' &&
          String(init?.body || '').includes('SESSION_META_'))
      ) {
        return new Response(JSON.stringify({ message: 'Simulated DB outage' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return next(input, init);
    };

    const failedCancel = await callWorker(
      harness,
      'POST',
      '/api/ktn/teacher/session-co-teachers/cancel',
      seniorToken,
      { assignmentId: nativeAssignId }
    );
    expect(failedCancel.status).toBe(502);
    expect(failedCancel.data.error).toBe('CO_TEACHER_REVERT_FAILED');

    const assignAfterRollback = parseDlpAssignments(harness).find((a: any) => a.id === nativeAssignId);
    expect(assignAfterRollback?.status).toBe('completed');

    harness.state.fetchInterceptor = null;

    // Healthy Senior Admin cancel -> reverts ktn_class_sessions.taught_by_email to primary teacher & restores +1 primary payroll credit
    const okCancel = await callWorker(
      harness,
      'POST',
      '/api/ktn/teacher/session-co-teachers/cancel',
      seniorToken,
      { assignmentId: nativeAssignId }
    );
    expect(okCancel.status).toBe(200);
    expect(okCancel.data.assignment.status).toBe('cancelled');

    const sessAfterCancel = harness.state.tables.ktn_class_sessions.find(
      (r: any) => r.class_code === 'QA-CT-36' && r.session_num === 1
    );
    expect(sessAfterCancel?.taught_by_email).toBe('primary36@khongtunhi.com');
    expect(sessAfterCancel?.teacher_code).toBe('GV-PRI-36');

    const summaryAfter = computeMonthlyTeacherAttendanceSummary({
      month: curMonth,
      nowMs: Date.now() + 8 * 3600 * 1000,
      classes: harness.state.tables.ktn_classes,
      teachers: harness.state.tables.ktn_teachers,
      scheduleConfigsMap,
      classSessions: harness.state.tables.ktn_class_sessions,
      teachingAssignments: getDlpAssignmentRows(harness),
    });
    const priAfter = summaryAfter.items.find((t: any) => t.teacherEmail === 'primary36@khongtunhi.com');
    const natAfter = summaryAfter.items.find((t: any) => t.teacherEmail === 'native36@khongtunhi.com');
    expect(priAfter?.completedCountedCount).toBe(1);
    expect(priAfter?.mainTaughtCount).toBe(1);
    expect(natAfter?.completedCountedCount ?? 0).toBe(0);
  });

  it('2. [P1] Multi-shift co-teacher assignment rejects omitted startTime with 400 AMBIGUOUS_SHIFT_START_TIME and prevents double payroll credit when scoped to Shift 2', async () => {
    const harness = createLocalWorkerHarness();
    const todayVn = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const curMonth = todayVn.slice(0, 7);

    harness.state.tables.ktn_teachers.push(
      {
        code: 'GV-MS-PRI',
        email: 'ms.pri@khongtunhi.com',
        name: 'Cô Nhiều Ca',
        active: true,
        status: 'active',
        assigned_classes: ['QA-MS-36'],
      },
      {
        code: 'GV-MS-NAT',
        email: 'ms.nat@khongtunhi.com',
        name: 'Thầy Ngoại Quốc',
        active: true,
        status: 'active',
        assigned_classes: [],
      }
    );
    harness.state.tables.ktn_classes.push({
      id: 'QA-MS-36',
      name: 'Lớp 2 Ca Trong Ngày',
      teacher_email: 'ms.pri@khongtunhi.com',
      teacher_code: 'GV-MS-PRI',
      active: true,
      current_lesson: 1,
    });

    const multiShiftCfg = {
      classCode: 'QA-MS-36',
      status: 'confirmed',
      daysOfWeek: [],
      scheduleSlots: [],
      customSessions: [
        { date: todayVn, startTime: '09:00', endTime: '10:15' },
        { date: todayVn, startTime: '14:00', endTime: '15:15' },
      ],
      startTime: '09:00',
      endTime: '10:15',
      effectiveFrom: `${curMonth}-01`,
      webStartDate: `${curMonth}-01`,
    };
    harness.state.tables.ktn_dlp_alerts.push({
      id: 'SCHED_CFG_QA-MS-36',
      room_id: 'CLASS_SCHEDULE_CONFIG',
      sender_email: 'giamdoc@khongtunhi.com',
      sender_name: 'QA-MS-36',
      sender_role: 'admin',
      blocked_content: JSON.stringify(multiShiftCfg),
      reason: 'CLASS_SCHEDULE_CONFIG',
      resolved: true,
      created_at: new Date().toISOString(),
    });

    const priToken = signTestSessionToken({
      id: 'TEA-MS-PRI',
      email: 'ms.pri@khongtunhi.com',
      name: 'Cô Nhiều Ca',
      role: 'teacher',
      roles: ['teacher'],
      teacherCode: 'GV-MS-PRI',
    });

    // Omitting startTime on a 2-shift day MUST fail with 400 AMBIGUOUS_SHIFT_START_TIME instead of inventing 19:30
    const ambiguousRes = await callWorker(
      harness,
      'POST',
      '/api/ktn/teacher/session-co-teachers',
      priToken,
      {
        classCode: 'QA-MS-36',
        sessionDate: todayVn,
        participants: [{ role: 'native_teacher', teacherEmail: 'ms.nat@khongtunhi.com' }],
      }
    );
    expect(ambiguousRes.status).toBe(400);
    expect(ambiguousRes.data.error).toBe('AMBIGUOUS_SHIFT_START_TIME');

    // Explicit startTime: '14:00' resolves matching slot endTime '15:15' and mints _1400_ ID
    const shift2AssignRes = await callWorker(
      harness,
      'POST',
      '/api/ktn/teacher/session-co-teachers',
      priToken,
      {
        classCode: 'QA-MS-36',
        sessionDate: todayVn,
        startTime: '14:00',
        participants: [{ role: 'native_teacher', teacherEmail: 'ms.nat@khongtunhi.com' }],
      }
    );
    expect(shift2AssignRes.status).toBe(200);
    const shift2Assign = shift2AssignRes.data.assignments[0];
    expect(shift2Assign.startTime).toBe('14:00');
    expect(shift2Assign.endTime).toBe('15:15');
    expect(shift2Assign.id).toContain('_1400_');

    // Primary teacher teaches Shift 1 (09:00) solo, and marks Shift 2 (14:00) taught with native co-teacher
    const s1Res = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', priToken, {
      classCode: 'QA-MS-36',
      sessionNum: 1,
      sessionDate: todayVn,
      startTime: '09:00',
      action: 'taught',
      proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/ms1.jpg',
    });
    expect(s1Res.status).toBe(200);

    const s2Res = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', priToken, {
      classCode: 'QA-MS-36',
      sessionNum: 2,
      sessionDate: todayVn,
      startTime: '14:00',
      confirmAdditionalShift: true,
      action: 'taught',
      proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/ms2.jpg',
    });
    expect(s2Res.status).toBe(200);

    const scheduleConfigsMap = new Map([['QA-MS-36', multiShiftCfg]]);
    const summary = computeMonthlyTeacherAttendanceSummary({
      month: curMonth,
      nowMs: Date.now() + 8 * 3600 * 1000,
      classes: harness.state.tables.ktn_classes,
      teachers: harness.state.tables.ktn_teachers,
      scheduleConfigsMap,
      classSessions: harness.state.tables.ktn_class_sessions,
      teachingAssignments: getDlpAssignmentRows(harness),
    });
    const priSummary = summary.items.find((t: any) => t.teacherEmail === 'ms.pri@khongtunhi.com');
    const natSummary = summary.items.find((t: any) => t.teacherEmail === 'ms.nat@khongtunhi.com');
    expect(priSummary?.completedCountedCount).toBe(1);
    expect(priSummary?.mainTaughtCount).toBe(1);
    expect(natSummary?.completedCountedCount).toBe(1);
    expect(natSummary?.nativeTaughtCount).toBe(1);
  });

  it('3. [P1] session-action taught fails closed with 502 CO_TEACHER_SYNC_FAILED without mutating ktn_class_sessions if COTEACH_* sync fails', async () => {
    const harness = createLocalWorkerHarness();
    const todayVn = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

    harness.state.tables.ktn_teachers.push(
      {
        code: 'GV-FC-PRI',
        email: 'fc.pri@khongtunhi.com',
        name: 'Cô Fail Closed',
        active: true,
        status: 'active',
        assigned_classes: ['QA-FC-36'],
      },
      {
        code: 'GV-FC-NAT',
        email: 'fc.nat@khongtunhi.com',
        name: 'Thầy Bản Ngữ FC',
        active: true,
        status: 'active',
        assigned_classes: [],
      }
    );
    harness.state.tables.ktn_classes.push({
      id: 'QA-FC-36',
      name: 'Lớp Fail Closed',
      teacher_email: 'fc.pri@khongtunhi.com',
      teacher_code: 'GV-FC-PRI',
      active: true,
      current_lesson: 1,
    });

    const priToken = signTestSessionToken({
      id: 'TEA-FC-PRI',
      email: 'fc.pri@khongtunhi.com',
      name: 'Cô Fail Closed',
      role: 'teacher',
      roles: ['teacher'],
      teacherCode: 'GV-FC-PRI',
    });

    const assignRes = await callWorker(
      harness,
      'POST',
      '/api/ktn/teacher/session-co-teachers',
      priToken,
      {
        classCode: 'QA-FC-36',
        sessionDate: todayVn,
        participants: [{ role: 'native_teacher', teacherEmail: 'fc.nat@khongtunhi.com' }],
      }
    );
    expect(assignRes.status).toBe(200);

    harness.state.fetchInterceptor = async (input: any, init: any, next: any) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || 'GET').toUpperCase();
      if (
        urlStr.includes('/rest/v1/ktn_dlp_alerts?on_conflict=id') &&
        method === 'POST' &&
        String(init?.body || '').includes('CO_TEACHER_COMPLETED_VIA_CLASS_SHEET')
      ) {
        return new Response(JSON.stringify({ message: 'DLP upsert outage' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return next(input, init);
    };

    const failTaught = await callWorker(
      harness,
      'POST',
      '/api/ktn/teacher/session-action',
      priToken,
      {
        classCode: 'QA-FC-36',
        sessionNum: 1,
        sessionDate: todayVn,
        action: 'taught',
        proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/fc.jpg',
      }
    );
    expect(failTaught.status).toBe(502);
    expect(failTaught.data.error).toBe('CO_TEACHER_SYNC_FAILED');
    expect(
      harness.state.tables.ktn_class_sessions.find((r: any) => r.class_code === 'QA-FC-36')
    ).toBeUndefined();

    harness.state.fetchInterceptor = null;

    const okTaught = await callWorker(
      harness,
      'POST',
      '/api/ktn/teacher/session-action',
      priToken,
      {
        classCode: 'QA-FC-36',
        sessionNum: 1,
        sessionDate: todayVn,
        action: 'taught',
        proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/fc.jpg',
      }
    );
    expect(okTaught.status).toBe(200);
    const savedSess = harness.state.tables.ktn_class_sessions.find(
      (r: any) => r.class_code === 'QA-FC-36' && r.session_num === 1
    );
    expect(savedSess?.taught_by_email).toBe('fc.nat@khongtunhi.com');
    const syncedAssign = parseDlpAssignments(harness).find((a: any) => a.classCode === 'QA-FC-36');
    expect(syncedAssign?.status).toBe('completed');
  });

  it('4. [P1/P2] useChatRealtime sets networkMode=always on all 4 chat query keys, ignores unrelated non-chat roomId mutations, and clears onlineTimerRef on unmount', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const RealtimeProbe: React.FC = () => {
      const { connectionState } = useChatRealtime('class:QA-2WAY-01', false);
      const arenaMutation = useMutation({
        mutationFn: async (vars: { roomId: string; arenaMode: string }) => ({ ok: true, ...vars }),
      });
      return (
        <div>
          <span data-testid="probe-conn">{connectionState}</span>
          <button
            type="button"
            data-testid="run-arena-mutation"
            onClick={() => arenaMutation.mutate({ roomId: 'ARENA-ROOM-99', arenaMode: 'pvp' })}
          >
            Arena
          </button>
        </div>
      );
    };

    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <RealtimeProbe />
      </QueryClientProvider>
    );

    expect(qc.getQueryDefaults(['chat-messages'])?.networkMode).toBe('always');
    expect(qc.getQueryDefaults(['chat-rooms'])?.networkMode).toBe('always');
    expect(qc.getQueryDefaults(['chat-room-members'])?.networkMode).toBe('always');
    expect(qc.getQueryDefaults(['chat-read-receipts'])?.networkMode).toBe('always');

    // Flip to offline via browser offline event, then run an unrelated non-chat mutation that happens to carry { roomId }
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByTestId('probe-conn').textContent).toBe('offline');

    fireEvent.click(screen.getByTestId('run-arena-mutation'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(screen.getByTestId('probe-conn').textContent).toBe('offline');

    // Trigger online event (starts 400ms timer) and unmount immediately -> clearTimeout must run cleanly
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.getByTestId('probe-conn').textContent).toBe('reconnecting');

    unmount();
    expect(clearSpy).toHaveBeenCalled();
  });

  it('5. [P2] ChatLayout & MessageComposer show peer recipient name on 1-1 Direct Chat without leaking classCode or raw student:email', async () => {
    useAuthStore.setState({
      user: {
        id: 'GV-QA-2WAY',
        email: 'qa.gv.2way@khongtunhi.com',
        name: 'GV QA 2-Chiều',
        role: 'teacher',
        assignedClasses: ['QA-2WAY-01'],
      } as any,
    });

    const classRoom: ChatRoom = {
      roomId: 'class:QA-2WAY-01',
      type: 'class',
      classCode: 'QA-2WAY-01',
      label: 'Lớp QA-2WAY-01',
      shortLabel: 'Lớp QA-2WAY-01',
      hasMessages: true,
      lastMessage: 'Chào cả lớp',
      lastMessageAt: '2026-12-28T07:00:00.000Z',
      unreadCount: 0,
    };
    const directRoom: ChatRoom = {
      roomId: 'student:qa.hs.2way@khongtunhi.com',
      type: 'student',
      studentEmail: 'qa.hs.2way@khongtunhi.com',
      studentName: 'Học Viên QA 2-Chiều',
      classCode: 'QA-2WAY-01',
      label: '👩‍🏫 Học Viên QA 2-Chiều',
      shortLabel: 'Học Viên QA 2-Chiều',
      hasMessages: true,
      lastMessage: 'Thầy ơi em hỏi bài',
      lastMessageAt: '2026-12-28T08:00:00.000Z',
      unreadCount: 0,
    };

    vi.spyOn(chatApi, 'getRooms').mockResolvedValue({
      role: 'teacher',
      groupRooms: [classRoom],
      privateThreads: [directRoom],
    });
    vi.spyOn(chatApi, 'getMessages').mockImplementation(async (roomId) => ({
      roomId,
      messages: [],
      pinnedMessage: null,
      pagination: {
        hasMore: false,
        nextCursor: null,
        oldestCreatedAt: null,
        limit: 60,
        totalAvailable: 0,
      },
    }));
    vi.spyOn(chatApi, 'getRoomMembers').mockResolvedValue({
      roomId: 'class:QA-2WAY-01',
      roomType: 'class',
      teachers: [],
      students: [],
      memberCount: 2,
      viewerRole: 'teacher',
    });
    vi.spyOn(chatApi, 'getRoomReadReceipts').mockImplementation(async (roomId) => ({
      roomId,
      roomType: roomId.startsWith('student:') ? 'student' : 'class',
      members: [],
    }));
    vi.spyOn(chatApi, 'markRoomRead').mockResolvedValue(undefined);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ChatLayout />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('active-chat-room-title')).toHaveTextContent('Học Viên QA 2-Chiều');
    });

    const dmComposer = screen.getByTestId('chat-composer-input') as HTMLTextAreaElement;
    expect(dmComposer.placeholder).toContain('Nhắn tới Học Viên QA 2-Chiều...');
    expect(dmComposer.placeholder).not.toContain('QA-2WAY-01');
    expect(dmComposer.placeholder).not.toContain('student:qa.hs.2way@khongtunhi.com');

    fireEvent.click(screen.getByTestId('chat-room-item-class:QA-2WAY-01'));
    await waitFor(() => {
      expect(screen.getByTestId('active-chat-room-title')).toHaveTextContent('Lớp QA-2WAY-01');
    });
    const classComposer = screen.getByTestId('chat-composer-input') as HTMLTextAreaElement;
    expect(classComposer.placeholder).toContain('Nhắn tới QA-2WAY-01...');

    unmount();

    // Fallback check when MessageComposer is mounted directly on a student: room without recipientLabel
    render(
      <MessageComposer
        roomId="student:qa.hs.2way@khongtunhi.com"
        classCode="QA-2WAY-01"
        replyingTo={null}
        isSending={false}
        onClearReply={() => undefined}
        onSend={async () => undefined}
      />
    );
    const bareDmComposer = screen.getByTestId('chat-composer-input') as HTMLTextAreaElement;
    expect(bareDmComposer.placeholder).toContain('Nhắn tới trao đổi riêng 1-1...');
    expect(bareDmComposer.placeholder).not.toContain('QA-2WAY-01');
    expect(bareDmComposer.placeholder).not.toContain('student:qa.hs.2way@khongtunhi.com');
  });
});
