// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { AdminWorkspace } from '@/features/admin/components/AdminWorkspace';
import { TeacherClassSheet } from '@/features/teacher/components/TeacherClassSheet';
import {
  buildClassesProgressExportRows,
  buildWeeklyClassesReportText,
  downloadClassesProgressXlsx,
} from '@/features/admin/utils/classProgressExport';
import { resolveNotificationLink } from '@/lib/utils';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import type { KtnClassCloseRequest, KtnClassItem } from '@/types/ktn.types';

function makeQc() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

const SAMPLE_CLASSES: KtnClassItem[] = [
  {
    id: 'HSK-10',
    name: 'HSK 1 · Nhóm 10',
    teacher_code: 'GV01',
    teacher_email: 'gv01@khongtunhi.com',
    teacher_name: 'Cô Mai',
    schedule: 'Thứ 2, Thứ 4 — 19:30',
    officialScheduleText: 'Thứ 2, Thứ 4 — 19:30',
    scheduleStatus: 'confirmed',
    total_lessons: 25,
    current_lesson: 10,
    active: true,
    studentCount: 4,
  },
  {
    id: 'YCT2-23',
    name: 'YCT 2 · Sắp xong 23/25',
    teacher_code: 'GV02',
    teacher_email: 'gv02@khongtunhi.com',
    teacher_name: 'Cô Linh',
    schedule: 'Thứ 3, Thứ 5 — 18:00',
    officialScheduleText: 'Thứ 3, Thứ 5 — 18:00',
    scheduleStatus: 'confirmed',
    total_lessons: 25,
    current_lesson: 23,
    active: true,
    studentCount: 5,
  },
  {
    id: '1BT-N03',
    name: '1 Buổi/Tuần · Đủ buổi 26/25',
    teacher_code: 'GV03',
    teacher_email: 'gv03@khongtunhi.com',
    teacher_name: 'Cô Quỳnh Chi',
    schedule: 'Thứ 6 — 20:00',
    officialScheduleText: 'Thứ 6 — 20:00',
    scheduleStatus: 'confirmed',
    total_lessons: 25,
    current_lesson: 26,
    active: true,
    studentCount: 4,
  },
];

describe('Class 80%+ Progress Filter, Weekly Export, Close/Reopen UI & Notification Routing', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useUiStore.setState({ isDemoMode: false, lang: 'vi', toasts: [] });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function mockAdminClassesEnvironment(opts: {
    activeClasses: KtnClassItem[];
    closedClasses?: KtnClassItem[];
    pendingRequests?: KtnClassCloseRequest[];
  }) {
    useAuthStore.setState({
      user: {
        id: 'ADM-01',
        email: 'quanly@khongtunhi.com',
        name: 'Quản Lý KTN',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'senior',
        classCode: null,
        hasLiveClass: true,
        hasOnlineCourses: true,
        onlineCourses: [],
      } as any,
    });
    const closed = opts.closedClasses ?? [];
    const pending = opts.pendingRequests ?? [];
    vi.spyOn(ktnApi, 'getOrders').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'searchStudents').mockResolvedValue({
      ok: true,
      students: [],
      items: [],
      totalCount: 0,
      hasMore: false,
      nextCursor: null,
      limit: 50,
      offset: 0,
      query: '',
      queryMs: 0,
    });
    vi.spyOn(ktnApi, 'getClasses').mockImplementation(async (q) => {
      if (q?.scope === 'closed') return [...closed];
      return [...opts.activeClasses];
    });
    vi.spyOn(ktnApi, 'getClassCloseRequests').mockResolvedValue({
      ok: true,
      requests: pending.filter((r) => r.status === 'pending'),
      pendingCount: pending.filter((r) => r.status === 'pending').length,
    });
    vi.spyOn(ktnApi, 'searchTeachers').mockResolvedValue({
      ok: true,
      items: [],
      totalCount: 0,
      hasMore: false,
      limit: 20,
      offset: 0,
    });
    vi.spyOn(ktnApi, 'getTuitionOverview').mockResolvedValue({
      ok: true,
      todayYmd: '2026-12-15',
      paymentConfig: {
        bankId: 'MB',
        bankName: 'MBBank',
        accountNo: '8888666699',
        accountName: 'HOC VIEN KHONG TU NHI',
        transferContent: 'KTN HP',
        qrUrl: '',
        hotline: '0988974685',
        hasBankAccount: true,
      },
      summary: {
        totalClasses: opts.activeClasses.length,
        paidFullClasses: 0,
        overdueClasses: 0,
        dueSoonClasses: 0,
        collectingClasses: 0,
        unconfiguredClasses: opts.activeClasses.length,
        totalUnpaidStudents: 0,
        totalCollectedVnd: 0,
        totalRemainingVnd: 0,
      },
      classes: [],
    });
    vi.spyOn(ktnApi, 'getSyncStatus').mockResolvedValue({
      ok: true,
      summary: { totalOrders: 0, syncedOrders: 0, needsResyncCount: 0, manualReviewCount: 0 },
      driftItems: [],
    } as any);
    vi.spyOn(ktnApi, 'getCourseGrantRequests').mockResolvedValue({
      ok: true,
      requests: [],
      pendingCount: 0,
    });
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getExecutiveOverview').mockResolvedValue({
      ok: true,
      generatedAt: '2026-12-15T10:00:00.000Z',
      metrics: {
        activeStudentsCount: 13,
        newStudentsThisMonth: 0,
        newStudentsPrevMonth: 0,
        inactiveOrArchivedCount: 0,
        tuitionDebt: {
          attentionClassesCount: 0,
          overdueClassesCount: 0,
          dueSoonClassesCount: 0,
          unpaidStudentsCount: 0,
          remainingVnd: 0,
        },
        revenue: {
          thisMonthVnd: 0,
          total6MonthsVnd: 0,
          monthlySeries: [],
          breakdown: { liveClassesVnd: 0, videoCoursesVnd: 0, oneOnOneVnd: 0 },
        },
      },
      pendingApprovals: [],
      recentAuditLogs: [],
      opsManagersCount: 0,
    });
  }

  function renderAdminClassesRoute() {
    const qc = makeQc();
    return render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin/classes']}>
          <Routes>
            <Route path="/admin" element={<AdminWorkspace />} />
            <Route path="/admin/:section" element={<AdminWorkspace />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
  }

  it('routes class close lifecycle notifications cleanly by role', () => {
    expect(
      resolveNotificationLink({ type: 'class_close_requested', classCode: 'YCT2-23' }, 'admin')
    ).toBe('/admin/classes?closeRequest=YCT2-23');
    expect(
      resolveNotificationLink({ type: 'class_closed', classCode: 'YCT2-23' }, 'teacher')
    ).toBe('/teacher/classes');
    expect(
      resolveNotificationLink({ type: 'class_close_rejected', classCode: 'YCT2-23' }, 'teacher')
    ).toBe('/teacher/classes?class=YCT2-23');
  });

  it('builds accurate weekly Excel rows and Zalo summary text sorted by highest progress', () => {
    const { sortedClasses, totalStudents, rows } = buildClassesProgressExportRows(SAMPLE_CLASSES, {
      studentCounts: { 'HSK-10': 4, 'YCT2-23': 5, '1BT-N03': 4 },
      nearCompletionOnly: true,
    });
    expect(sortedClasses.map((c) => c.id)).toEqual(['1BT-N03', 'YCT2-23', 'HSK-10']);
    expect(totalStudents).toBe(13);
    expect(rows[0][8]).toBe('104%');
    expect(rows[1][8]).toBe('92%');

    const reportText = buildWeeklyClassesReportText(SAMPLE_CLASSES.slice(1), {
      studentCounts: { 'YCT2-23': 5, '1BT-N03': 4 },
      reportDateYmd: '2026-12-15',
      nearCompletionOnly: true,
    });
    expect(reportText).toContain('BÁO CÁO LỚP SẮP HỌC XONG (≥80%) — Ngày 15/12/2026');
    expect(reportText).toContain('Tổng: 2 lớp · 9 học viên');
    expect(reportText).toContain('1BT-N03');
    expect(reportText).toContain('YCT2-23');
    expect(reportText).toContain('Buổi 23/25 (92%)');

    // Mock URL.createObjectURL & link.click to verify XLSX download executes cleanly
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock-xlsx');
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      const dl = downloadClassesProgressXlsx(SAMPLE_CLASSES.slice(1), {
        reportDateYmd: '2026-12-15',
        nearCompletionOnly: true,
      });
      expect(dl.filename).toBe('Bao_cao_lop_sap_xong_80pt_2026-12-15.xlsx');
      expect(dl.rowCount).toBe(2);
      expect(clickSpy).toHaveBeenCalledTimes(1);
    } finally {
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
    }
  });

  it('AdminWorkspace: prioritizes >=80% classes even without tuition setup, filters >=80%, exports, approves close requests, closes directly & reopens', async () => {
    useAuthStore.setState({
      user: {
        id: 'ADM-01',
        email: 'quanly@khongtunhi.com',
        name: 'Quản Lý KTN',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'senior',
        classCode: null,
        hasLiveClass: true,
        hasOnlineCourses: true,
        onlineCourses: [],
      } as any,
    });

    let activeClasses = [...SAMPLE_CLASSES];
    let closedClasses: KtnClassItem[] = [];
    let pendingRequests: KtnClassCloseRequest[] = [
      {
        id: 'CCLOSE_1BT-N03_1',
        classCode: '1BT-N03',
        className: '1 Buổi/Tuần · Đủ buổi 26/25',
        teacherEmail: 'gv03@khongtunhi.com',
        teacherName: 'Cô Quỳnh Chi',
        currentLesson: 26,
        totalLessons: 25,
        studentCount: 4,
        reason: 'Đã dạy xong khóa',
        status: 'pending',
        createdAt: '2026-12-15T10:00:00.000Z',
      },
    ];

    vi.spyOn(ktnApi, 'getOrders').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'searchStudents').mockResolvedValue({
      ok: true,
      students: [],
      items: [],
      totalCount: 0,
      hasMore: false,
      nextCursor: null,
      limit: 50,
      offset: 0,
      query: '',
      queryMs: 0,
    });
    vi.spyOn(ktnApi, 'getClasses').mockImplementation(async (opts) => {
      if (opts?.scope === 'closed') return [...closedClasses];
      return [...activeClasses];
    });
    vi.spyOn(ktnApi, 'getClassCloseRequests').mockImplementation(async () => ({
      ok: true,
      requests: pendingRequests.filter((r) => r.status === 'pending'),
      pendingCount: pendingRequests.filter((r) => r.status === 'pending').length,
    }));
    vi.spyOn(ktnApi, 'searchTeachers').mockResolvedValue({
      ok: true,
      items: [],
      totalCount: 0,
      hasMore: false,
      limit: 20,
      offset: 0,
    });
    vi.spyOn(ktnApi, 'getTuitionOverview').mockResolvedValue({
      ok: true,
      todayYmd: '2026-12-15',
      paymentConfig: {
        bankId: 'MB',
        bankName: 'MBBank',
        accountNo: '8888666699',
        accountName: 'HOC VIEN KHONG TU NHI',
        transferContent: 'KTN HP',
        qrUrl: '',
        hotline: '0988974685',
        hasBankAccount: true,
      },
      summary: {
        totalClasses: 3,
        paidFullClasses: 0,
        overdueClasses: 0,
        dueSoonClasses: 0,
        collectingClasses: 0,
        unconfiguredClasses: 3,
        totalUnpaidStudents: 0,
        totalCollectedVnd: 0,
        totalRemainingVnd: 0,
      },
      classes: [],
    });
    vi.spyOn(ktnApi, 'getSyncStatus').mockResolvedValue({
      ok: true,
      summary: { totalOrders: 0, syncedOrders: 0, needsResyncCount: 0, manualReviewCount: 0 },
      driftItems: [],
    } as any);
    vi.spyOn(ktnApi, 'getCourseGrantRequests').mockResolvedValue({
      ok: true,
      requests: [],
      pendingCount: 0,
    });
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getExecutiveOverview').mockResolvedValue({
      ok: true,
      generatedAt: '2026-12-15T10:00:00.000Z',
      metrics: {
        activeStudentsCount: 13,
        newStudentsThisMonth: 0,
        newStudentsPrevMonth: 0,
        inactiveOrArchivedCount: 0,
        tuitionDebt: {
          attentionClassesCount: 0,
          overdueClassesCount: 0,
          dueSoonClassesCount: 0,
          unpaidStudentsCount: 0,
          remainingVnd: 0,
        },
        revenue: {
          thisMonthVnd: 0,
          total6MonthsVnd: 0,
          monthlySeries: [],
          breakdown: { liveClassesVnd: 0, videoCoursesVnd: 0, oneOnOneVnd: 0 },
        },
      },
      pendingApprovals: [],
      recentAuditLogs: [],
      opsManagersCount: 0,
    });

    const reviewSpy = vi.spyOn(ktnApi, 'reviewClassCloseRequest').mockImplementation(async (p) => {
      const req = pendingRequests.find((r) => r.id === p.requestId)!;
      pendingRequests = pendingRequests.map((r) =>
        r.id === p.requestId ? { ...r, status: p.decision === 'approve' ? 'approved' : 'rejected' } : r
      );
      if (p.decision === 'approve') {
        const cls = activeClasses.find((c) => c.id === req.classCode);
        activeClasses = activeClasses.filter((c) => c.id !== req.classCode);
        if (cls) {
          closedClasses = [
            ...closedClasses,
            {
              ...cls,
              active: false,
              lifecycleStatus: 'closed',
              closedDate: '2026-12-15',
              previousTeacherName: cls.teacher_name,
              closeReason: req.reason,
            },
          ];
        }
      }
      return {
        ok: true,
        decision: p.decision,
        classCode: req.classCode,
        request: req,
      };
    });

    const closeSpy = vi.spyOn(ktnApi, 'closeClass').mockImplementation(async (p) => {
      const cls = activeClasses.find((c) => c.id === p.classCode);
      activeClasses = activeClasses.filter((c) => c.id !== p.classCode);
      if (cls) {
        closedClasses = [
          ...closedClasses,
          {
            ...cls,
            active: false,
            lifecycleStatus: 'closed',
            closedDate: '2026-12-15',
            previousTeacherName: cls.teacher_name,
            closeReason: p.reason,
          },
        ];
      }
      return { ok: true, closed: true, classCode: p.classCode, payrollPreserved: true };
    });

    const reopenSpy = vi.spyOn(ktnApi, 'reopenClass').mockImplementation(async (p) => {
      const cls = closedClasses.find((c) => c.id === p.classCode);
      closedClasses = closedClasses.filter((c) => c.id !== p.classCode);
      if (cls) {
        activeClasses = [...activeClasses, { ...cls, active: true, lifecycleStatus: 'active' }];
      }
      return { ok: true, reopened: true, classCode: p.classCode, teacherRestored: true };
    });

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const qc = makeQc();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin/classes']}>
          <Routes>
            <Route path="/admin" element={<AdminWorkspace />} />
            <Route path="/admin/:section" element={<AdminWorkspace />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Wait for classes & pending close request banner to load
    expect(await screen.findByTestId('admin-class-row-YCT2-23')).toBeInTheDocument();
    expect(screen.getByTestId('admin-pending-close-requests-panel')).toBeInTheDocument();

    // Priority sort works even when tuitionRollupByClass is empty: 1BT-N03 (104%) -> YCT2-23 (92%) -> HSK-10 (40%)
    const rows = document.querySelectorAll('[data-testid^="admin-class-row-"]');
    expect(Array.from(rows).map((el) => el.getAttribute('data-testid'))).toEqual([
      'admin-class-row-1BT-N03',
      'admin-class-row-YCT2-23',
      'admin-class-row-HSK-10',
    ]);

    // Progress badges shown
    expect(screen.getByTestId('class-progress-badge-YCT2-23').textContent).toContain('92%');
    expect(screen.getByTestId('class-progress-badge-1BT-N03').textContent).toContain('104%');

    // Click 1-tap "Sắp xong >= 80% (2)" button -> hides HSK-10 (10/25 = 40%)
    const near80Btn = screen.getByTestId('admin-class-near-completion-btn');
    expect(near80Btn.textContent).toContain('(2)');
    fireEvent.click(near80Btn);
    await waitFor(() => {
      expect(screen.queryByTestId('admin-class-row-HSK-10')).not.toBeInTheDocument();
    });
    expect(screen.getByTestId('admin-class-row-YCT2-23')).toBeInTheDocument();
    expect(screen.getByTestId('admin-class-row-1BT-N03')).toBeInTheDocument();

    // Copy weekly report copies formatted text
    fireEvent.click(screen.getByTestId('admin-classes-copy-report-btn'));
    expect(writeTextMock).toHaveBeenCalledTimes(1);
    expect(writeTextMock.mock.calls[0][0]).toContain('YCT2-23');
    expect(writeTextMock.mock.calls[0][0]).not.toContain('HSK-10');

    // Reset filter so all 3 are visible again
    fireEvent.click(screen.getByTestId('admin-class-reset-filters-btn'));
    expect(await screen.findByTestId('admin-class-row-HSK-10')).toBeInTheDocument();

    // Approve teacher's pending close request for 1BT-N03
    fireEvent.click(screen.getByTestId('approve-close-request-btn-CCLOSE_1BT-N03_1'));
    await waitFor(() => {
      expect(reviewSpy).toHaveBeenCalledWith({
        requestId: 'CCLOSE_1BT-N03_1',
        decision: 'approve',
        reviewNote: undefined,
      });
      expect(screen.queryByTestId('admin-class-row-1BT-N03')).not.toBeInTheDocument();
    });

    // Direct close YCT2-23 via modal
    fireEvent.click(screen.getByTestId('admin-class-more-btn-YCT2-23'));
    await screen.findByTestId('admin-class-more-menu-YCT2-23');
    fireEvent.click(screen.getByTestId('admin-close-class-btn-YCT2-23'));
    expect(await screen.findByTestId('admin-close-class-modal')).toBeInTheDocument();
    expect(screen.getByTestId('admin-close-class-modal').textContent).toContain('100%');
    fireEvent.click(screen.getByTestId('confirm-admin-close-class-btn'));
    await waitFor(() => {
      expect(closeSpy).toHaveBeenCalledWith({
        classCode: 'YCT2-23',
        reason: 'Đã hoàn thành khóa học',
        notifyTeacher: true,
      });
      expect(screen.queryByTestId('admin-class-row-YCT2-23')).not.toBeInTheDocument();
    });

    // Switch to "Đã đóng" tab -> both closed classes visible -> click "Mở lại lớp" on YCT2-23
    fireEvent.click(screen.getByTestId('admin-classes-view-closed'));
    expect(await screen.findByTestId('admin-closed-class-row-YCT2-23')).toBeInTheDocument();
    expect(screen.getByTestId('admin-closed-class-row-1BT-N03')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('admin-reopen-class-btn-YCT2-23'));
    await waitFor(() => {
      expect(reopenSpy).toHaveBeenCalledWith({ classCode: 'YCT2-23' });
      expect(screen.getByTestId('admin-class-row-YCT2-23')).toBeInTheDocument();
    });
  });

  it('TeacherClassSheet: lets teacher request closing finished class and cancel pending request', async () => {
    useAuthStore.setState({
      user: {
        id: 'GV02',
        code: 'GV02',
        email: 'gv02@khongtunhi.com',
        name: 'Cô Linh',
        role: 'teacher',
        roles: ['teacher'],
        classCode: 'YCT2-23',
        assignedClasses: ['YCT2-23'],
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      } as any,
    });

    let teacherPendingReq: KtnClassCloseRequest | null = null;
    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-23',
      classInfo: SAMPLE_CLASSES[1],
      students: [],
      sessions: [],
      attendance: [],
      homeworks: [],
    });
    vi.spyOn(ktnApi, 'getClassCloseRequests').mockImplementation(async () => ({
      ok: true,
      requests: teacherPendingReq ? [teacherPendingReq] : [],
      pendingCount: teacherPendingReq ? 1 : 0,
    }));
    const reqCloseSpy = vi.spyOn(ktnApi, 'requestCloseClass').mockImplementation(async (p) => {
      teacherPendingReq = {
        id: 'CCLOSE_YCT2-23_99',
        classCode: p.classCode,
        className: 'YCT 2 · Sắp xong 23/25',
        teacherEmail: 'gv02@khongtunhi.com',
        teacherName: 'Cô Linh',
        currentLesson: 23,
        totalLessons: 25,
        studentCount: 5,
        reason: p.reason || 'Đã dạy xong hết khóa',
        status: 'pending',
        createdAt: '2026-12-15T12:00:00.000Z',
      };
      return { ok: true, request: teacherPendingReq, notifiedAdminCount: 1 };
    });
    const cancelSpy = vi.spyOn(ktnApi, 'cancelClassCloseRequest').mockImplementation(async () => {
      const prev = teacherPendingReq!;
      teacherPendingReq = null;
      return { ok: true, request: { ...prev, status: 'cancelled' } };
    });

    const qc = makeQc();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/teacher/classes?class=YCT2-23']}>
          <TeacherClassSheet
            classCode="YCT2-23"
            classItem={SAMPLE_CLASSES[1]}
            onOpenAssignPopup={vi.fn()}
            onOpenGradingPopup={vi.fn()}
            onRequestCourse={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByTestId('sheet-lesson-progress-pill')).toHaveTextContent('Buổi 23/25');

    fireEvent.click(screen.getByTestId('sheet-request-close-class-btn'));
    expect(await screen.findByTestId('teacher-close-class-modal')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('teacher-close-class-reason-input'), {
      target: { value: 'Lớp đã kết thúc khóa' },
    });
    fireEvent.click(screen.getByTestId('confirm-teacher-close-class-btn'));

    await waitFor(() => {
      expect(reqCloseSpy).toHaveBeenCalledWith({
        classCode: 'YCT2-23',
        reason: 'Lớp đã kết thúc khóa',
      });
      expect(screen.getByTestId('sheet-close-request-pending-badge')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('sheet-cancel-close-request-btn'));
    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith({
        requestId: 'CCLOSE_YCT2-23_99',
        classCode: 'YCT2-23',
      });
      expect(screen.getByTestId('sheet-request-close-class-btn')).toBeInTheDocument();
    });
  });

  it('AdminWorkspace: opens ⋯ Thêm dropdown menu with 4 secondary actions and closes on Escape', async () => {
    mockAdminClassesEnvironment({ activeClasses: SAMPLE_CLASSES });
    renderAdminClassesRoute();

    expect(await screen.findByTestId('admin-class-row-HSK-10')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-class-more-menu-HSK-10')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('admin-class-more-btn-HSK-10'));
    const menu = await screen.findByTestId('admin-class-more-menu-HSK-10');

    expect(screen.getByTestId('admin-edit-schedule-btn-HSK-10')).toBeInTheDocument();
    expect(screen.getByTestId('admin-advance-class-btn-HSK-10')).toBeInTheDocument();
    expect(screen.getByTestId('admin-close-class-btn-HSK-10')).toBeInTheDocument();
    expect(screen.getByTestId('admin-delete-class-btn-HSK-10')).toBeInTheDocument();

    fireEvent.keyDown(menu, { key: 'Escape', code: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('admin-class-more-menu-HSK-10')).not.toBeInTheDocument();
    });
  });

  it('AdminWorkspace: orders pending-close buttons by requestType, shows <50% early warning, auto-collapses on filter, and toggles open', async () => {
    const pendingRequests: KtnClassCloseRequest[] = [
      {
        id: 'CCLOSE_EARLY_NORMAL',
        classCode: 'HSK-10',
        className: 'HSK 1 · Nhóm 10',
        teacherEmail: 'gv01@khongtunhi.com',
        teacherName: 'Cô Mai',
        currentLesson: 1,
        totalLessons: 24,
        studentCount: 4,
        requestType: 'close',
        reason: 'Xin đóng lớp sớm',
        status: 'pending',
        createdAt: '2026-12-15T10:00:00.000Z',
      },
      {
        id: 'CCLOSE_ADV_1',
        classCode: 'YCT2-23',
        className: 'YCT 2 · Sắp xong 23/25',
        teacherEmail: 'gv02@khongtunhi.com',
        teacherName: 'Cô Linh',
        currentLesson: 23,
        totalLessons: 25,
        studentCount: 5,
        requestType: 'advance_level',
        suggestedNextCode: 'YCT3-01',
        reason: 'Lớp sắp xong, xin lên lộ',
        status: 'pending',
        createdAt: '2026-12-15T11:00:00.000Z',
      },
    ];
    mockAdminClassesEnvironment({ activeClasses: SAMPLE_CLASSES, pendingRequests });
    renderAdminClassesRoute();

    expect(await screen.findByTestId('admin-pending-close-requests-panel')).toBeInTheDocument();
    expect(await screen.findByTestId('pending-close-request-card-CCLOSE_EARLY_NORMAL')).toBeInTheDocument();

    // Normal close request renders "Duyệt đóng" before "Duyệt & Lên lộ" and shows <50% warning
    const normalCloseBtn = screen.getByTestId('approve-close-request-btn-CCLOSE_EARLY_NORMAL');
    const normalAdvBtn = screen.getByTestId('approve-advance-close-request-btn-CCLOSE_EARLY_NORMAL');
    expect(
      normalCloseBtn.compareDocumentPosition(normalAdvBtn) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(screen.getByTestId('pending-close-early-warning-CCLOSE_EARLY_NORMAL')).toBeInTheDocument();

    // Advance-level request renders "Duyệt & Lên lộ" first and has no <50% warning
    const advCloseBtn = screen.getByTestId('approve-close-request-btn-CCLOSE_ADV_1');
    const advPrimaryBtn = screen.getByTestId('approve-advance-close-request-btn-CCLOSE_ADV_1');
    expect(
      advPrimaryBtn.compareDocumentPosition(advCloseBtn) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(screen.queryByTestId('pending-close-early-warning-CCLOSE_ADV_1')).not.toBeInTheDocument();

    // Activating near-completion filter auto-collapses the pending-close panel
    fireEvent.click(screen.getByTestId('admin-class-near-completion-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('pending-close-request-card-CCLOSE_EARLY_NORMAL')).not.toBeInTheDocument();
    });

    // Clicking toggle button expands the pending-close panel again
    fireEvent.click(screen.getByTestId('admin-pending-close-requests-toggle-btn'));
    expect(
      await screen.findByTestId('pending-close-request-card-CCLOSE_EARLY_NORMAL')
    ).toBeInTheDocument();
  });

  it('AdminWorkspace: paginates active classes to 30 rows initially and reveals all 35 on load-more click', async () => {
    const manyClasses: KtnClassItem[] = Array.from({ length: 35 }, (_, idx) => {
      const code = `CLS-${String(idx + 1).padStart(2, '0')}`;
      return {
        id: code,
        name: `Lớp ${code}`,
        teacher_code: 'GV01',
        teacher_email: 'gv01@khongtunhi.com',
        teacher_name: 'Cô Mai',
        schedule: 'Thứ 2, Thứ 4 — 19:30',
        officialScheduleText: 'Thứ 2, Thứ 4 — 19:30',
        scheduleStatus: 'confirmed',
        total_lessons: 25,
        current_lesson: 10,
        active: true,
        studentCount: 4,
      };
    });

    mockAdminClassesEnvironment({ activeClasses: manyClasses });
    renderAdminClassesRoute();

    const loadMoreBtn = await screen.findByTestId('admin-classes-load-more-btn');
    expect(loadMoreBtn).toBeInTheDocument();
    expect(document.querySelectorAll('[data-testid^="admin-class-row-"]').length).toBe(30);

    fireEvent.click(loadMoreBtn);
    await waitFor(() => {
      expect(document.querySelectorAll('[data-testid^="admin-class-row-"]').length).toBe(35);
    });
    expect(screen.queryByTestId('admin-classes-load-more-btn')).not.toBeInTheDocument();
  });
});
