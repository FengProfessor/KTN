import crypto from 'node:crypto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
// @ts-ignore Root ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
import { TeacherWorkspace } from '@/features/teacher/components/TeacherWorkspace';
import { TeacherMonthlyPayrollDrawer } from '@/features/teacher/components/TeacherMonthlyPayrollDrawer';
import { TeacherMonthlyAttendancePanel } from '@/features/admin/components/TeacherMonthlyAttendancePanel';
import {
  getVnNowParts,
  groupActiveSubstituteEntriesByClass,
  isSubstituteAssignmentActiveInWorkspace,
  selectActiveSubstituteEntriesByClass,
} from '@/features/teacher/utils/scheduleCalendarUtils';
import { buildTeacherAttendanceWorkbookSheets } from '@/features/admin/utils/teacherAttendanceExport';
// @ts-ignore Root ESM worker
import { computeMonthlyTeacherAttendanceSummary } from '../../../../teacher-attendance-worker.mjs';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';

function addDaysYmd(ymd: string, deltaDays: number): string {
  const dt = new Date(`${ymd}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function signTestToken(
  payload: Record<string, any>,
  secret = 'ktn-v2-local-hmac-secret-2026',
  ttlMs = 7 * 86400 * 1000
): string {
  const data = {
    ...payload,
    jti: payload.jti || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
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
  token?: string
) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const req = new Request(`http://localhost${urlPath}`, { method, headers });
  const res = await harness.workerModule.fetch(req, harness.env);
  const data = await res.json();
  return { status: res.status, data };
}

describe('Substitute Teacher Single-Session & 3-Day Auto-Expire Hardening', () => {
  const vnToday = getVnNowParts().dateStr;
  const dayPlus1 = addDaysYmd(vnToday, 1);
  const dayMinus2 = addDaysYmd(vnToday, -2);
  const dayMinus3 = addDaysYmd(vnToday, -3);
  const dayMinus4 = addDaysYmd(vnToday, -4);

  beforeEach(() => {
    vi.restoreAllMocks();
    useUiStore.setState({ isDemoMode: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Utility enforces 3-day cutoff and picks strictly 1 active substitute session per non-primary class', () => {
    expect(
      isSubstituteAssignmentActiveInWorkspace(
        { assignmentType: 'substitute', status: 'assigned', classCode: '2211', sessionDate: dayPlus1 },
        vnToday
      )
    ).toBe(true);
    expect(
      isSubstituteAssignmentActiveInWorkspace(
        { assignmentType: 'substitute', status: 'completed', classCode: '2211', sessionDate: dayMinus3 },
        vnToday
      )
    ).toBe(true);
    expect(
      isSubstituteAssignmentActiveInWorkspace(
        { assignmentType: 'substitute', status: 'completed', classCode: '2211', sessionDate: dayMinus4 },
        vnToday
      )
    ).toBe(false);

    const picked = selectActiveSubstituteEntriesByClass(
      [
        { id: 'old-expired', assignmentType: 'substitute', status: 'completed', classCode: '9999', sessionDate: dayMinus4 },
        { id: 'sub-recent', assignmentType: 'substitute', status: 'completed', classCode: '2211', sessionDate: dayMinus2 },
        { id: 'sub-upcoming', assignmentType: 'substitute', status: 'assigned', classCode: '2211', sessionDate: dayPlus1 },
        { id: 'own-primary', assignmentType: 'substitute', status: 'assigned', classCode: 'LOMINI23-N03', sessionDate: dayPlus1 },
      ],
      new Set(['LOMINI23-N03']),
      vnToday
    );

    expect(picked).toHaveLength(1);
    expect(picked[0].id).toBe('sub-upcoming');
    expect(picked[0].classCode).toBe('2211');
  });

  it('2. Worker /api/ktn/teacher/class-sheet returns ONLY the 1 substitute session (zero extra sessions/data) and blocks after 3 days', async () => {
    const harness = await createLocalWorkerHarness();
    harness.state.tables.ktn_teachers.push(
      {
        code: 'GV01',
        email: 'primary.2211@khongtunhi.com',
        name: 'Cô Lan Anh',
        active: true,
        assigned_classes: ['2211'],
      },
      {
        code: 'GV02',
        email: 'sub.teacher@khongtunhi.com',
        name: 'Thầy Minh',
        active: true,
        assigned_classes: ['LOMINI23-N03'],
      }
    );
    harness.state.tables.ktn_classes.push({
      id: '2211',
      name: 'CT LỘ 1 T4-CN 20H-21H KG 22/11',
      teacher_code: 'GV01',
      teacher_email: 'primary.2211@khongtunhi.com',
      schedule: 'Thứ 4 & Chủ Nhật — 20:00-21:00',
      total_lessons: 25,
      current_lesson: 6,
      active: true,
    });
    harness.state.tables.ktn_students.push({
      code: 'HS2211',
      email: 'maikhanh@khongtunhi.com',
      name: 'Nguyễn Lê Mai Khanh',
      class_code: '2211',
      account_status: 'active',
    });
    harness.state.tables.ktn_class_sessions.push(
      { id: '2211-B2', class_code: '2211', session_num: 2, session_date: '2026-11-25', status: 'taught', exercises: [] },
      { id: '2211-B3', class_code: '2211', session_num: 3, session_date: '2026-11-29', status: 'taught', exercises: [] },
      { id: '2211-B6', class_code: '2211', session_num: 6, session_date: dayMinus2, status: 'scheduled', exercises: [{ id: 'ex6', title: 'BTVN Buổi 6', status: 'published' }] },
      { id: '2211-B7', class_code: '2211', session_num: 7, session_date: dayPlus1, status: 'scheduled', exercises: [] }
    );
    harness.state.tables.ktn_attendance.push(
      { id: 'att-b2', class_code: '2211', student_email: 'maikhanh@khongtunhi.com', session_num: 2, lesson_num: 2, date: '2026-11-25', status: 'present' },
      { id: 'att-b6', class_code: '2211', student_email: 'maikhanh@khongtunhi.com', session_num: 6, lesson_num: 6, date: dayMinus2, status: 'present' }
    );
    harness.state.tables.ktn_homeworks.push(
      { id: 'hw-b3', class_code: '2211', course_id: 'CLASS_2211', student_email: 'maikhanh@khongtunhi.com', lesson_num: 301, status: 'graded' },
      { id: 'hw-b6', class_code: '2211', course_id: 'CLASS_2211', student_email: 'maikhanh@khongtunhi.com', lesson_num: 601, status: 'pending' }
    );

    const subAssignId = `SUB_2211_${dayMinus2}_TEST`;
    harness.state.tables.ktn_dlp_alerts.push({
      id: subAssignId,
      room_id: 'CLASS_TEACHING_ASSIGNMENT',
      sender_email: 'quanly@khongtunhi.com',
      sender_name: '2211',
      sender_role: 'admin',
      reason: 'SUBSTITUTE_TEACHING_ASSIGNMENT',
      blocked_content: JSON.stringify({
        id: subAssignId,
        type: 'substitute',
        status: 'assigned',
        classCode: '2211',
        className: 'CT LỘ 1 T4-CN 20H-21H KG 22/11',
        sessionNum: 6,
        sessionDate: dayMinus2,
        startTime: '20:00',
        endTime: '21:00',
        originalTeacherEmail: 'primary.2211@khongtunhi.com',
        originalTeacherName: 'Cô Lan Anh',
        assignedTeacherEmail: 'sub.teacher@khongtunhi.com',
        assignedTeacherCode: 'GV02',
        assignedTeacherName: 'Thầy Minh',
      }),
      created_at: new Date().toISOString(),
    });

    const subToken = signTestToken({
      role: 'teacher',
      email: 'sub.teacher@khongtunhi.com',
      name: 'Thầy Minh',
      teacherCode: 'GV02',
    });

    const activeRes = await callWorker(harness, 'GET', '/api/ktn/teacher/class-sheet?classCode=2211', subToken);
    expect(activeRes.status).toBe(200);
    expect(activeRes.data.isSubstituteOnly).toBe(true);
    expect(activeRes.data.substituteSession?.sessionNum).toBe(6);
    expect(activeRes.data.sessions).toHaveLength(1);
    expect(activeRes.data.sessions[0].session_num).toBe(6);
    expect(activeRes.data.attendance).toHaveLength(1);
    expect(activeRes.data.attendance[0].session_num).toBe(6);
    expect(activeRes.data.homeworks).toHaveLength(1);
    expect(activeRes.data.homeworks[0].id).toBe('hw-b6');
    expect(activeRes.data.scheduleConfig).toBeUndefined();
    expect(activeRes.data.upcomingSessions).toBeUndefined();
    expect(activeRes.data.classInfo?.total_lessons).toBeNull();

    // Expire past 3 days (4 days ago) -> must reject with 403
    harness.state.tables.ktn_dlp_alerts[0].blocked_content = JSON.stringify({
      ...JSON.parse(harness.state.tables.ktn_dlp_alerts[0].blocked_content),
      sessionDate: dayMinus4,
    });
    const expiredToken = signTestToken({
      role: 'teacher',
      email: 'sub.teacher@khongtunhi.com',
      name: 'Thầy Minh',
      teacherCode: 'GV02',
    });
    // Use fresh class check after cache clear via another expired class 2212
    harness.state.tables.ktn_classes.push({
      id: '2212',
      name: 'Lớp 2212',
      teacher_code: 'GV01',
      teacher_email: 'primary.2211@khongtunhi.com',
      active: true,
    });
    harness.state.tables.ktn_dlp_alerts.push({
      id: `SUB_2212_${dayMinus4}_EXP`,
      room_id: 'CLASS_TEACHING_ASSIGNMENT',
      sender_email: 'quanly@khongtunhi.com',
      sender_name: '2212',
      sender_role: 'admin',
      reason: 'SUBSTITUTE_TEACHING_ASSIGNMENT',
      blocked_content: JSON.stringify({
        id: `SUB_2212_${dayMinus4}_EXP`,
        type: 'substitute',
        status: 'completed',
        classCode: '2212',
        sessionNum: 4,
        sessionDate: dayMinus4,
        assignedTeacherEmail: 'sub.teacher@khongtunhi.com',
      }),
      created_at: new Date().toISOString(),
    });
    const expiredRes = await callWorker(harness, 'GET', '/api/ktn/teacher/class-sheet?classCode=2212', expiredToken);
    expect(expiredRes.status).toBe(403);
  });

  it('3. TeacherWorkspace separates substitute class, hides expired >3d, renders ONLY 1 session column and fires zero extra queries', async () => {
    useAuthStore.setState({
      user: {
        id: 't-sub',
        code: 'GV02',
        email: 'sub.teacher@khongtunhi.com',
        name: 'Thầy Minh',
        role: 'teacher',
        assignedClasses: ['LOMINI23-N03', 'HSK2-1', 'LO2-N21', 'HSKMINI-N04'],
      } as any,
    });

    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      { id: 'LOMINI23-N03', name: 'LỘ MINI 4', teacher_code: 'GV02', teacher_email: 'sub.teacher@khongtunhi.com', teacher_name: 'Thầy Minh', schedule: 'Thứ 3 & Thứ 5 — 20:00-21:00', total_lessons: 20, current_lesson: 6, active: true },
      { id: 'HSK2-1', name: 'HSK 2', teacher_code: 'GV02', teacher_email: 'sub.teacher@khongtunhi.com', teacher_name: 'Thầy Minh', schedule: 'Thứ 2 & CN', total_lessons: 25, current_lesson: 4, active: true },
      { id: 'LO2-N21', name: 'LỘ 2', teacher_code: 'GV02', teacher_email: 'sub.teacher@khongtunhi.com', teacher_name: 'Thầy Minh', schedule: '19:00-20:00', total_lessons: 25, current_lesson: 5, active: true },
      { id: 'HSKMINI-N04', name: 'HSK MINI', teacher_code: 'GV02', teacher_email: 'sub.teacher@khongtunhi.com', teacher_name: 'Thầy Minh', schedule: '20:00-21:30', total_lessons: 20, current_lesson: 3, active: true },
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getTeacherTeachingAssignments').mockResolvedValue({
      ok: true,
      outgoing: [],
      incoming: [
        {
          id: 'sub-2211-active',
          assignmentType: 'substitute',
          status: 'assigned',
          classCode: '2211',
          className: 'CT LỘ 1 T4-CN 20H-21H KG 22/11',
          sessionNum: 6,
          sessionDate: dayMinus2,
          startTime: '20:00',
          endTime: '21:00',
          originalTeacherEmail: 'lananh@khongtunhi.com',
          originalTeacherName: 'Cô Lan Anh',
          assignedTeacherEmail: 'sub.teacher@khongtunhi.com',
          assignedTeacherName: 'Thầy Minh',
          requestReason: 'Bận việc riêng',
          requestedByEmail: 'lananh@khongtunhi.com',
          requestedAt: null,
          assignedByEmail: 'quanly@khongtunhi.com',
          assignedAt: null,
          meetingUrl: '',
          proofImageUrl: '',
          recordingUrl: '',
          completedAt: null,
          trialStudentName: '',
          trialLevelNote: '',
          notes: '',
          updatedAt: null,
        },
        {
          id: 'sub-8888-expired',
          assignmentType: 'substitute',
          status: 'completed',
          classCode: '8888',
          className: 'Lớp Đã Quá 3 Ngày',
          sessionNum: 3,
          sessionDate: dayMinus4,
          startTime: '18:00',
          endTime: '19:00',
          originalTeacherEmail: 'other@khongtunhi.com',
          originalTeacherName: 'Cô Mai',
          assignedTeacherEmail: 'sub.teacher@khongtunhi.com',
          assignedTeacherName: 'Thầy Minh',
          requestReason: '',
          requestedByEmail: 'other@khongtunhi.com',
          requestedAt: null,
          assignedByEmail: 'quanly@khongtunhi.com',
          assignedAt: null,
          meetingUrl: '',
          proofImageUrl: '',
          recordingUrl: '',
          completedAt: null,
          trialStudentName: '',
          trialLevelNote: '',
          notes: '',
          updatedAt: null,
        },
      ],
    });

    const tuitionSpy = vi.spyOn(ktnApi, 'getClassTuition').mockResolvedValue(null as any);
    const closeReqSpy = vi.spyOn(ktnApi, 'getClassCloseRequests').mockResolvedValue({ ok: true, requests: [] } as any);
    const parentMeetSpy = vi.spyOn(ktnApi, 'getClassParentMeetings').mockResolvedValue(null as any);
    const pendingCompSpy = vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue(null as any);

    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockImplementation(async (cc: string) => {
      if (cc === '2211') {
        return {
          ok: true,
          classCode: '2211',
          isSubstituteOnly: true,
          substituteSession: {
            assignmentId: 'sub-2211-active',
            assignmentType: 'substitute',
            status: 'assigned',
            sessionNum: 6,
            sessionDate: dayMinus2,
            startTime: '20:00',
            endTime: '21:00',
            originalTeacherName: 'Cô Lan Anh',
          },
          classInfo: {
            id: '2211',
            name: 'CT LỘ 1 T4-CN 20H-21H KG 22/11',
            teacher_code: '',
            teacher_name: 'Cô Lan Anh',
            schedule: '',
            total_lessons: null,
            current_lesson: 6,
            active: true,
            isSubstituteOnly: true,
          },
          students: [
            {
              code: 'HS01',
              email: 'maikhanh@khongtunhi.com',
              name: 'Nguyễn Lê Mai Khanh',
              class_code: '2211',
              has_live_class: true,
              has_online_courses: false,
              online_courses: [],
              studentCase: 'sll_only',
            },
          ],
          sessions: [
            {
              id: '2211-B6',
              class_code: '2211',
              session_num: 6,
              session_title: 'Buổi 6',
              session_date: dayMinus2,
              status: 'scheduled',
              exercises: [],
            } as any,
          ],
          attendance: [],
          homeworks: [],
        };
      }
      return {
        ok: true,
        classCode: cc,
        classInfo: null,
        students: [],
        sessions: [],
        attendance: [],
        homeworks: [],
      };
    });

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });

    render(
      <MemoryRouter initialEntries={['/?class=2211']}>
        <QueryClientProvider client={qc}>
          <TeacherWorkspace />
        </QueryClientProvider>
      </MemoryRouter>
    );

    // 1. Primary class count stays strictly 4, with separate "1 dạy thay" pill
    await waitFor(() => {
      expect(screen.getByText('4 lớp phụ trách')).toBeInTheDocument();
      expect(screen.getByTestId('teacher-substitute-count-pill')).toHaveTextContent('1 dạy thay');
    });

    // 2. Active substitute 2211 is in separate Dạy thay group; expired 8888 (>3 days) is completely gone
    expect(screen.getByTestId('teacher-substitute-sidebar-group')).toBeInTheDocument();
    expect(screen.getByTestId('class-sidebar-item-2211')).toBeInTheDocument();
    expect(screen.queryByTestId('class-sidebar-item-8888')).toBeNull();
    expect(screen.queryByTestId('class-chip-8888')).toBeNull();

    // 3. Sheet renders ONLY Session 6 and hides all primary-teacher toolbar controls
    await waitFor(() => {
      expect(screen.getByTestId('sheet-substitute-mode-badge')).toHaveTextContent('Dạy thay · Buổi 6');
      expect(screen.getByTestId('sheet-session-header-6')).toBeInTheDocument();
    });
    expect(screen.queryAllByTestId(/^sheet-session-header-/)).toHaveLength(1);
    expect(screen.queryByTestId('sheet-current-session-pill')).toBeNull();
    expect(screen.queryByTestId('sheet-add-session-btn')).toBeNull();
    expect(screen.queryByTestId('sheet-edit-schedule-btn')).toBeNull();
    expect(screen.queryByTestId('sheet-tuition-btn')).toBeNull();
    expect(screen.queryByTestId('sheet-parent-meeting-btn')).toBeNull();
    expect(screen.queryByTestId('sheet-create-student-btn')).toBeNull();
    expect(screen.queryByTestId('sheet-request-close-class-btn')).toBeNull();
    expect(screen.queryByTestId('sheet-lesson-progress-pill')).toBeNull();

    // 4. Zero extra API calls fired for tuition, close requests, parent meetings, or pending completions
    expect(tuitionSpy).not.toHaveBeenCalled();
    expect(closeReqSpy).not.toHaveBeenCalled();
    expect(parentMeetSpy).not.toHaveBeenCalled();
    expect(pendingCompSpy).not.toHaveBeenCalled();

    // 5. "+ Thêm học viên" dropdown excludes substitute class 2211
    fireEvent.click(screen.getByTestId('teacher-create-student-btn'));
    const selectEl = screen.getByTestId('teacher-create-student-class-select');
    expect(selectEl.innerHTML).not.toContain('2211');
    expect(selectEl.innerHTML).toContain('LOMINI23-N03');
  });

  it('4. TeacherMonthlyPayrollDrawer & TeacherMonthlyAttendancePanel default to 10 visible items and expand on click', async () => {
    useAuthStore.setState({
      user: {
        id: 't-vu',
        code: 'TRUNG',
        email: 'vuvu1112322@gmail.com',
        name: 'Nguyen Truong Vu',
        role: 'teacher',
      } as any,
    });

    const mockSessions = Array.from({ length: 15 }, (_, idx) => {
      const day = String(idx + 1).padStart(2, '0');
      return {
        id: `sess-${idx + 1}`,
        classCode: 'LOMINI23-N03',
        className: 'LỘ MINI 4',
        teacherCode: 'TRUNG',
        teacherEmail: 'vuvu1112322@gmail.com',
        teacherName: 'Nguyen Truong Vu',
        sessionNum: idx + 1,
        sessionDate: `2026-12-${day}`,
        startTime: '20:00',
        endTime: '21:00',
        sessionType: 'scheduled' as const,
        sessionStatus: 'taught' as const,
        isCountedForPayroll: true,
        countedValue: 1,
      };
    });

    vi.spyOn(ktnApi, 'getTeacherMonthlyAttendanceSummary').mockResolvedValue({
      ok: true,
      month: '2026-12',
      generatedAt: new Date().toISOString(),
      kpi: {
        totalTeachers: 1,
        totalScheduledPastSessions: 15,
        totalCountedSessions: 15,
        totalUncompletedExcluded: 0,
        totalPostponedExcluded: 0,
        teachersWithMissingConfirmations: 0,
      },
      items: [
        {
          teacherCode: 'TRUNG',
          teacherEmail: 'vuvu1112322@gmail.com',
          teacherName: 'Nguyen Truong Vu',
          assignedClasses: ['LOMINI23-N03'],
          scheduledTotalCount: 15,
          scheduledPastCount: 15,
          upcomingScheduledCount: 0,
          completedCountedCount: 15,
          uncompletedExcludedCount: 0,
          postponedExcludedCount: 0,
          extraTaughtCount: 0,
          reconciliationStatus: 'complete',
          reconciliationLabel: 'Đã đủ',
          lastConfirmedAt: null,
        },
      ],
      sessionDetails: mockSessions as any,
    });

    const qc1 = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    const { unmount } = render(
      <MemoryRouter>
        <QueryClientProvider client={qc1}>
          <TeacherMonthlyPayrollDrawer />
        </QueryClientProvider>
      </MemoryRouter>
    );

    const pill = await screen.findByTestId('teacher-monthly-payroll-pill');
    fireEvent.click(pill);
    await waitFor(() => {
      expect(screen.getAllByTestId(/^payroll-drawer-row-/)).toHaveLength(10);
    });
    // Newest session (15/12) shown on page 1, oldest (01/12) on page 2
    expect(screen.getByTestId('payroll-drawer-row-LOMINI23-N03-2026-12-15')).toBeInTheDocument();
    expect(screen.queryByTestId('payroll-drawer-row-LOMINI23-N03-2026-12-01')).toBeNull();
    expect(screen.getByTestId('teacher-payroll-pagination-summary')).toHaveTextContent(
      '1–10 / 15 buổi'
    );

    fireEvent.click(screen.getByTestId('teacher-payroll-pagination-page-2'));
    expect(screen.getAllByTestId(/^payroll-drawer-row-/)).toHaveLength(5);
    expect(screen.getByTestId('payroll-drawer-row-LOMINI23-N03-2026-12-01')).toBeInTheDocument();
    expect(screen.getByTestId('teacher-payroll-pagination-summary')).toHaveTextContent(
      '11–15 / 15 buổi'
    );
    unmount();

    // Admin TeacherMonthlyAttendancePanel: 14 teachers -> page 1 shows 10, page 2 shows 4
    useAuthStore.setState({
      user: { id: 'adm', email: 'quanly@khongtunhi.com', name: 'Admin', role: 'admin' } as any,
    });
    const mockTeachers = Array.from({ length: 14 }, (_, idx) => ({
      teacherCode: `GV${String(idx + 1).padStart(2, '0')}`,
      teacherEmail: `gv${idx + 1}@khongtunhi.com`,
      teacherName: `Giáo viên ${idx + 1}`,
      assignedClasses: ['HSK1-01'],
      scheduledTotalCount: 4,
      scheduledPastCount: 4,
      upcomingScheduledCount: 0,
      completedCountedCount: 4,
      uncompletedExcludedCount: 0,
      postponedExcludedCount: 0,
      extraTaughtCount: 0,
      reconciliationStatus: 'complete' as const,
      reconciliationLabel: 'Đã đủ',
      lastConfirmedAt: null,
    }));
    vi.spyOn(ktnApi, 'getAdminTeacherAttendanceSummary').mockResolvedValue({
      ok: true,
      month: '2026-12',
      generatedAt: new Date().toISOString(),
      kpi: {
        totalTeachers: 14,
        totalScheduledPastSessions: 56,
        totalCountedSessions: 56,
        totalUncompletedExcluded: 0,
        totalPostponedExcluded: 0,
        teachersWithMissingConfirmations: 0,
      },
      items: mockTeachers,
      sessionDetails: [],
    });

    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc2}>
          <TeacherMonthlyAttendancePanel isDemoMode={false} />
        </QueryClientProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByTestId(/^monthly-attendance-row-/)).toHaveLength(10);
    });
    expect(screen.getByTestId('monthly-attendance-teachers-pagination-summary')).toHaveTextContent(
      '1–10 / 14 giáo viên'
    );
    fireEvent.click(screen.getByTestId('monthly-attendance-teachers-pagination-page-2'));
    expect(screen.getAllByTestId(/^monthly-attendance-row-/)).toHaveLength(4);
    expect(screen.getByTestId('monthly-attendance-teachers-pagination-summary')).toHaveTextContent(
      '11–14 / 14 giáo viên'
    );
  });

  it('5. Enforces strict completed-only substitute payroll credit, multi-session substitute grouping, Sheet 3 totalsRow, and blocks unconfirm in substitute scope', () => {
    // (a) Operations P0: 2 substitute sessions in the same class within 3 days both stay accessible, prioritizing uncompleted first
    const grouped = groupActiveSubstituteEntriesByClass(
      [
        {
          id: 'SUB-DONE-TODAY',
          assignmentType: 'substitute',
          status: 'completed',
          classCode: 'LO2-N21',
          sessionNum: 15,
          sessionDate: '2026-12-25',
          startTime: '20:00',
        },
        {
          id: 'SUB-UNCOMPLETED-RECENT',
          assignmentType: 'substitute',
          status: 'assigned',
          classCode: 'LO2-N21',
          sessionNum: 14,
          sessionDate: '2026-12-23',
          startTime: '19:00',
        },
      ],
      new Set<string>(),
      '2026-12-25'
    );
    const lo2Sessions = grouped.get('LO2-N21') || [];
    expect(lo2Sessions).toHaveLength(2);
    expect(lo2Sessions[0].id).toBe('SUB-UNCOMPLETED-RECENT');
    expect(lo2Sessions[1].id).toBe('SUB-DONE-TODAY');

    // (b) Accounting P0: assigned (uncompleted) substitute does NOT get +1 credit even if class_sessions row was marked taught
    const summary = computeMonthlyTeacherAttendanceSummary({
      month: '2026-12',
      nowMs: Date.parse('2026-12-25T10:00:00Z'),
      teachers: [
        { code: 'GV-MAIN', email: 'main@khongtunhi.com', name: 'Cô Chính', active: true },
        { code: 'GV-SUB', email: 'sub@khongtunhi.com', name: 'Cô Thay', active: true },
      ],
      classes: [
        {
          id: 'LO2-N21',
          name: 'Lộ 2 N21',
          teacher_email: 'main@khongtunhi.com',
          teacher_code: 'GV-MAIN',
          active: true,
        },
      ],
      scheduleConfigs: [],
      classSessions: [
        {
          id: 'LO2-N21-B14',
          class_code: 'LO2-N21',
          session_num: 14,
          session_date: '2026-12-20',
          status: 'taught',
          taught_at: '2026-12-20T13:00:00Z',
          proof_image_url: '/media/stale-main-proof.jpg',
        },
      ],
      attendanceRows: [],
      teachingAssignments: [
        {
          id: 'SUB-ASSIGNED-ONLY',
          type: 'substitute',
          status: 'assigned',
          classCode: 'LO2-N21',
          sessionNum: 14,
          sessionDate: '2026-12-20',
          startTime: '19:00',
          endTime: '20:00',
          originalTeacherEmail: 'main@khongtunhi.com',
          originalTeacherName: 'Cô Chính',
          assignedTeacherEmail: 'sub@khongtunhi.com',
          assignedTeacherCode: 'GV-SUB',
          assignedTeacherName: 'Cô Thay',
        },
      ],
    });

    const subRow = summary.items.find((r: any) => r.teacherEmail === 'sub@khongtunhi.com');
    expect(subRow?.completedCountedCount).toBe(0);
    expect(subRow?.uncompletedExcludedCount).toBe(1);
    const subDetail = summary.sessionDetails.find((d: any) => d.teacherEmail === 'sub@khongtunhi.com');
    expect(subDetail?.sessionStatus).toBe('uncompleted_excluded');
    expect(subDetail?.isCountedForPayroll).toBe(false);
    expect(subDetail?.proofImageUrl).toBe('');

    // (c) Accounting P1: Sheet 3 ChiTiet_BuoiDay includes totalsRow summing counted units
    const sheets = buildTeacherAttendanceWorkbookSheets(summary as any);
    const sheet3 = sheets.find((s) => s.name === 'ChiTiet_BuoiDay');
    expect(sheet3?.totalsRow?.[0]).toBe('TỔNG CỘNG');
    expect(sheet3?.totalsRow?.[11]).toBe(0);
  });
});
