import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TeacherClassSheet } from '@/features/teacher/components/TeacherClassSheet';
import { AdminClassRow } from '@/features/admin/components/AdminClassRow';
import {
  isPastMonthSessionLockedForRole,
  isPreWebPracticeMonth,
} from '@/features/teacher/utils/scheduleCalendarUtils';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Past-month practice cleanup, collision helper & 2-tier admin Sổ lớp', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useUiStore.setState({ isDemoMode: false, lang: 'vi' });
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'gv035@khongtunhi.com',
      asOfDate: '2026-12-19',
      month: '2026-12',
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 0,
      items: [],
    } as any);
    vi.spyOn(ktnApi, 'getTeacherTeachingAssignments').mockResolvedValue({
      ok: true,
      incoming: [],
      outgoing: [],
    } as any);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('evaluates isPreWebPracticeMonth and isPastMonthSessionLockedForRole matrix accurately', () => {
    expect(isPreWebPracticeMonth('2026-11-28')).toBe(true);
    expect(isPreWebPracticeMonth('2026-10-01')).toBe(true);
    expect(isPreWebPracticeMonth('2026-12-01')).toBe(false);
    expect(isPreWebPracticeMonth('2027-01-05')).toBe(false);

    // Nov 2026 viewed in Dec 2026: Teacher can cleanup/edit, NOT confirm new
    expect(
      isPastMonthSessionLockedForRole({
        sessionDate: '2026-11-28',
        vnTodayStr: '2026-12-19',
        role: 'teacher',
        action: 'cleanup_or_edit',
      })
    ).toBe(false);
    expect(
      isPastMonthSessionLockedForRole({
        sessionDate: '2026-11-28',
        vnTodayStr: '2026-12-19',
        role: 'teacher',
        action: 'confirm_new',
      })
    ).toBe(true);

    // Dec 2026 viewed in Jan 2027: Teacher locked for BOTH; Admin unlocked for BOTH
    expect(
      isPastMonthSessionLockedForRole({
        sessionDate: '2026-12-10',
        vnTodayStr: '2027-01-05',
        role: 'teacher',
        action: 'cleanup_or_edit',
      })
    ).toBe(true);
    expect(
      isPastMonthSessionLockedForRole({
        sessionDate: '2026-12-10',
        vnTodayStr: '2027-01-05',
        role: 'teacher',
        action: 'confirm_new',
      })
    ).toBe(true);
    expect(
      isPastMonthSessionLockedForRole({
        sessionDate: '2026-12-10',
        vnTodayStr: '2027-01-05',
        role: 'admin',
        action: 'cleanup_or_edit',
      })
    ).toBe(false);
    expect(
      isPastMonthSessionLockedForRole({
        sessionDate: '2026-12-10',
        vnTodayStr: '2027-01-05',
        role: 'admin',
        action: 'confirm_new',
      })
    ).toBe(false);
  });

  it('lets Teacher clean up Nov 2026 practice session and shows 1-click collision replacement on HSK-N27 B33 -> B32', async () => {
    vi.setSystemTime(new Date('2026-12-19T08:00:00Z'));
    useAuthStore.setState({
      user: {
        id: 'GV035',
        email: 'gv035@khongtunhi.com',
        name: 'Cô Vũ Khánh Linh',
        role: 'teacher',
        assignedClasses: ['HSK-N27'],
      } as any,
    });

    const actionCalls: any[] = [];
    vi.spyOn(ktnApi, 'recordTeacherSessionAction').mockImplementation(async (payload: any) => {
      actionCalls.push(payload);
      return { ok: true, classCode: payload.classCode, action: payload.action, sessionNum: payload.newSessionNum || payload.sessionNum } as any;
    });

    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'HSK-N27',
      classInfo: {
        id: 'HSK-N27',
        name: 'CT HSK4 T5-T7',
        teacher_code: 'GV035',
        teacher_email: 'gv035@khongtunhi.com',
        teacher_name: 'Cô Vũ Khánh Linh',
        schedule: 'Thứ 5 & Thứ 7 — 20:00–21:30',
        total_lessons: 25,
        current_lesson: 34,
        scheduleConfig: {
          classCode: 'HSK-N27',
          status: 'confirmed',
          daysOfWeek: [4, 6],
          startTime: '20:00',
          endTime: '21:30',
          webStartDate: '2026-12-10',
          webStartSessionNum: 32,
        },
      } as any,
      students: [],
      attendance: [],
      homeworks: [],
      sessions: [
        {
          id: 'HSK-N27-B32',
          class_code: 'HSK-N27',
          session_num: 32,
          session_date: '2026-11-28',
          status: 'taught',
          exercises: [],
        },
        {
          id: 'HSK-N27-B33',
          class_code: 'HSK-N27',
          session_num: 33,
          session_date: '2026-12-10',
          status: 'taught',
          exercises: [],
        },
      ] as any,
    });

    renderWithProviders(
      <TeacherClassSheet
        classCode="HSK-N27"
        focusSessionNum={32}
        onOpenAssignPopup={vi.fn()}
        onOpenGradingPopup={vi.fn()}
        onRequestCourse={vi.fn()}
      />
    );

    // Click B32 (28/11) -> amber practice badge + edit/unconfirm/delete visible, NO Đã dạy button
    fireEvent.click(await screen.findByTestId('sheet-select-session-btn-32'));
    expect(await screen.findByTestId('sheet-practice-month-badge')).toBeInTheDocument();
    expect(screen.queryByTestId('sheet-past-month-locked-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sheet-confirm-taught-btn')).not.toBeInTheDocument();
    expect(screen.getByTestId('sheet-edit-session-toggle-btn')).toBeInTheDocument();
    expect(screen.getByTestId('sheet-unconfirm-session-btn')).toBeInTheDocument();
    expect(screen.getByTestId('sheet-delete-session-btn')).toBeInTheDocument();

    // Close B32 modal and click B33 (10/12) -> Sửa ngày / số buổi -> type 32 -> 1-click helper!
    fireEvent.click(screen.getByTestId('sheet-session-action-close-btn'));
    fireEvent.click(await screen.findByTestId('sheet-select-session-btn-33'));
    fireEvent.click(await screen.findByTestId('sheet-edit-session-toggle-btn'));
    fireEvent.change(screen.getByTestId('sheet-edit-session-num-input'), {
      target: { value: '32' },
    });

    expect(await screen.findByTestId('sheet-edit-conflict-helper')).toBeInTheDocument();
    const replaceBtn = screen.getByTestId('sheet-edit-replace-practice-btn');
    expect(replaceBtn.textContent).toContain('28/11');
    expect(replaceBtn.textContent).toContain('32');

    fireEvent.click(replaceBtn);
    await waitFor(() => {
      expect(actionCalls).toEqual([
        { classCode: 'HSK-N27', sessionNum: 32, action: 'delete_session' },
        {
          classCode: 'HSK-N27',
          sessionNum: 33,
          action: 'update_session',
          sessionDate: '2026-12-10',
          newSessionNum: 32,
        },
      ]);
    });
  });

  it('locks Dec 2026 for Teacher in Jan 2027, unlocks Dec 2026 for Ops Manager with audited sky badge', async () => {
    vi.setSystemTime(new Date('2027-01-05T08:00:00Z'));
    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'HSK-N27',
      classInfo: {
        id: 'HSK-N27',
        name: 'CT HSK4 T5-T7',
        teacher_code: 'GV035',
        teacher_email: 'gv035@khongtunhi.com',
        teacher_name: 'Cô Vũ Khánh Linh',
        total_lessons: 25,
        current_lesson: 33,
      } as any,
      students: [],
      attendance: [],
      homeworks: [],
      sessions: [
        {
          id: 'HSK-N27-B32',
          class_code: 'HSK-N27',
          session_num: 32,
          session_date: '2026-12-10',
          status: 'taught',
          exercises: [],
        },
      ] as any,
    });

    // Teacher in Jan 2027 -> locked on Dec 2026
    useAuthStore.setState({
      user: {
        id: 'GV035',
        email: 'gv035@khongtunhi.com',
        name: 'Cô Linh',
        role: 'teacher',
        assignedClasses: ['HSK-N27'],
      } as any,
    });
    const first = renderWithProviders(
      <TeacherClassSheet
        classCode="HSK-N27"
        focusSessionNum={32}
        onOpenAssignPopup={vi.fn()}
        onOpenGradingPopup={vi.fn()}
        onRequestCourse={vi.fn()}
      />
    );
    fireEvent.click(await screen.findByTestId('sheet-select-session-btn-32'));
    expect(await screen.findByTestId('sheet-past-month-locked-badge')).toBeInTheDocument();
    expect(screen.queryByTestId('sheet-edit-session-toggle-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sheet-delete-session-btn')).not.toBeInTheDocument();
    first.unmount();

    // Ops Manager in Jan 2027 -> unlocked on Dec 2026 with sky badge
    useAuthStore.setState({
      user: {
        id: 'OPS-1',
        email: 'vanhanh@khongtunhi.com',
        name: 'Quản lý vận hành',
        role: 'admin',
        adminTier: 'ops',
      } as any,
    });
    renderWithProviders(
      <TeacherClassSheet
        classCode="HSK-N27"
        focusSessionNum={32}
        onOpenAssignPopup={vi.fn()}
        onOpenGradingPopup={vi.fn()}
        onRequestCourse={vi.fn()}
      />
    );
    fireEvent.click(await screen.findByTestId('sheet-select-session-btn-32'));
    expect(await screen.findByTestId('sheet-admin-past-month-badge')).toBeInTheDocument();
    expect(screen.queryByTestId('sheet-past-month-locked-badge')).not.toBeInTheDocument();
    expect(screen.getByTestId('sheet-edit-session-toggle-btn')).toBeInTheDocument();
    expect(screen.getByTestId('sheet-unconfirm-session-btn')).toBeInTheDocument();
    expect(screen.getByTestId('sheet-delete-session-btn')).toBeInTheDocument();
  });

  it('renders Sổ lớp button on AdminClassRow for both Ops and Senior Managers', () => {
    const onOpenClassSheet = vi.fn();
    const cls: any = {
      id: 'HSK-N27',
      name: 'CT HSK4 T5-T7',
      teacher_name: 'Cô Vũ Khánh Linh',
      schedule: 'Thứ 5 & Thứ 7 — 20:00–21:30',
      current_lesson: 32,
      total_lessons: 25,
      active: true,
    };
    const progress: any = { percent: 100, isNearCompletion: false, isCompletedLessons: true };
    const noop = vi.fn();

    renderWithProviders(
      <AdminClassRow
        cls={cls}
        allClasses={[cls]}
        trackId="HSK"
        activeStudentCount={2}
        lessonProgress={progress}
        hasPendingCloseReq={false}
        tuitionRollup={null}
        isRosterExpanded={false}
        isMoreMenuOpen={false}
        isDemoMode={false}
        isOpsManager={true}
        onToggleRoster={noop}
        onToggleMoreMenu={noop}
        onCloseMoreMenu={noop}
        onOpenChat={noop}
        onOpenClassSheet={onOpenClassSheet}
        onOpenTuition={noop}
        onEditSchedule={noop}
        onAdvanceClass={noop}
        onRequestCloseClass={noop}
        onRequestDeleteClass={noop}
        onLoadClassStudents={vi.fn().mockResolvedValue([])}
        onSearchAllStudents={vi.fn().mockResolvedValue([])}
        onAddOrUpdateStudentClasses={vi.fn().mockResolvedValue({ ok: true })}
        onCreateStudentInClass={vi.fn().mockResolvedValue({ ok: true })}
        onUpdateStudentProfile={vi.fn().mockResolvedValue({ ok: true })}
        onOpenStudentProfile={noop}
      />
    );

    const btn = screen.getByTestId('admin-open-class-sheet-btn-HSK-N27');
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onOpenClassSheet).toHaveBeenCalledWith('HSK-N27');
  });
});
