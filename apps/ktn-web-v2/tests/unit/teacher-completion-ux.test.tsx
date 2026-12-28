import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { TeacherCompletionAlertBanner } from '@/features/teacher/components/TeacherCompletionAlertBanner';
import { TeacherHome } from '@/features/teacher/components/TeacherHome';
import { TeacherClassSheet } from '@/features/teacher/components/TeacherClassSheet';
import { ClassScheduleModal } from '@/features/classrooms/components/ClassScheduleModal';
import { SessionCoTeacherModal } from '@/features/teacher/components/SessionCoTeacherModal';
import { TeacherCompletionProofModal } from '@/features/teacher/components/TeacherCompletionProofModal';
import { WebStartAnchorModal } from '@/features/teacher/components/WebStartAnchorModal';
import { TeacherMonthlyAttendancePanel } from '@/features/admin/components/TeacherMonthlyAttendancePanel';
import { GameHub } from '@/features/games/components/GameHub';
import { NotificationCenter } from '@/features/notifications/components/NotificationCenter';
import {
  classifyCalendarBlockState,
  computeClassSheetSessionDates,
  computeWeekCalendarBlocks,
  getVnWeekDays,
  mergeTeachingAssignmentsIntoBlocks,
} from '@/features/teacher/utils/scheduleCalendarUtils';
import { translateNotificationItem } from '@/i18n';
import { getHoChiMinhCalendarDateString } from '@/lib/utils';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';

function createQc() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

const LocationProbe: React.FC = () => {
  const loc = useLocation();
  return <div data-testid="test-location-probe">{loc.pathname + loc.search}</div>;
};

function renderWithApp(ui: React.ReactElement, initialEntries: string[] = ['/'], qc = createQc()) {
  return {
    qc,
    ...render(
      <MemoryRouter initialEntries={initialEntries}>
        <QueryClientProvider client={qc}>
          {ui}
          <LocationProbe />
        </QueryClientProvider>
      </MemoryRouter>
    ),
  };
}

describe('M2 Teacher Completion Warnings & 1-Click Completion UX', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    delete (window as unknown as { __KTN_QA_SIMULATED_NOW__?: string }).__KTN_QA_SIMULATED_NOW__;
    useUiStore.setState({ isDemoMode: false, lang: 'vi', toasts: [] });
    useAuthStore.setState({
      user: {
        id: 'GV-01',
        code: 'GV-01',
        name: 'Cô Lâm Mỹ Linh',
        email: 'linh.lam@khongtunhi.com',
        role: 'teacher',
        roles: ['teacher'],
        classCode: 'YCT2-04',
        assignedClasses: ['YCT2-04'],
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      } as any,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (window as unknown as { __KTN_QA_SIMULATED_NOW__?: string }).__KTN_QA_SIMULATED_NOW__;
    vi.restoreAllMocks();
  });

  it('1. TeacherCompletionAlertBanner shows plain-VN warning + month-end cutoff without jargon, and hides when empty', async () => {
    const spy = vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValueOnce({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: '2026-11-29',
      month: '2026-11',
      isNearMonthEnd: true,
      cutoffNotice: 'Sắp chốt công cuối tháng 11, cô vui lòng xác nhận trước 23:59 ngày 30/11.',
      pendingCount: 2,
      items: [
        {
          classCode: 'YCT2-04',
          className: 'Lớp YCT 2',
          sessionNum: 7,
          sessionDate: '2026-11-26',
          startTime: '19:00',
          endTime: '20:30',
          endEpochMs: Date.parse('2026-11-26T13:30:00Z'),
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          status: 'uncompleted_excluded',
          hoursOverdue: 60,
        },
        {
          classCode: 'YCT2-04',
          className: 'Lớp YCT 2',
          sessionNum: 8,
          sessionDate: '2026-11-28',
          startTime: '19:00',
          endTime: '20:30',
          endEpochMs: Date.parse('2026-11-28T13:30:00Z'),
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          status: 'uncompleted_excluded',
          hoursOverdue: 12,
        },
      ],
    });

    const { unmount } = renderWithApp(<TeacherCompletionAlertBanner />);
    const banner = await screen.findByTestId('teacher-completion-alert-banner');
    expect(banner).toHaveTextContent('2 buổi chưa chấm công');
    expect(banner).toHaveTextContent('Chỉ buổi bấm Đã dạy mới tính công.');
    expect(screen.getByTestId('teacher-completion-cutoff-notice')).toHaveTextContent('Sắp chốt công cuối tháng 11');
    // 0% technical jargon
    expect(banner.textContent || '').not.toMatch(/\b(API|CSV|DB|cron|KPI|webhook|JSON)\b/);
    unmount();

    spy.mockResolvedValueOnce({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: '2026-11-10',
      month: '2026-11',
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 0,
      items: [],
    });
    renderWithApp(<TeacherCompletionAlertBanner />);
    await waitFor(() => {
      expect(spy).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByTestId('teacher-completion-alert-banner')).not.toBeInTheDocument();

    // Class-scoped strip must not leak global pending cutoffNotice into emerald OK notice
    spy.mockResolvedValueOnce({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: '2026-11-29',
      month: '2026-11',
      isNearMonthEnd: true,
      cutoffNotice:
        'Sắp chốt công cuối tháng 11: cô còn 2 buổi học đã qua chưa tích "Hoàn thành buổi học". Cô vui lòng xác nhận sớm để kịp tổng hợp công tháng nhé.',
      pendingCount: 2,
      items: [
        {
          classCode: 'HSK1-01',
          className: 'Lớp HSK 1',
          sessionNum: 4,
          sessionDate: '2026-11-26',
          startTime: '19:00',
          endTime: '20:30',
          endEpochMs: Date.parse('2026-11-26T13:30:00Z'),
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          status: 'uncompleted_excluded',
          hoursOverdue: 60,
        },
        {
          classCode: 'HSK1-01',
          className: 'Lớp HSK 1',
          sessionNum: 5,
          sessionDate: '2026-11-28',
          startTime: '19:00',
          endTime: '20:30',
          endEpochMs: Date.parse('2026-11-28T13:30:00Z'),
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          status: 'uncompleted_excluded',
          hoursOverdue: 12,
        },
      ],
    });
    renderWithApp(<TeacherCompletionAlertBanner classCodeFilter="YCT2-04" variant="strip" />);
    const okNotice = await screen.findByTestId('teacher-completion-cutoff-ok-notice');
    expect(okNotice).toHaveTextContent('Lớp YCT2-04 đã chấm công đủ.');
    expect(okNotice.textContent || '').not.toContain('cô còn 2 buổi');
  });

  it('2. Banner Đã dạy opens 2-field proof modal (photo required + record optional), passes sessionDate, validates postpone reason, and invalidates caches', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-29T08:00:00Z'));
    vi.spyOn(ktnApi, 'uploadSessionProofImage').mockResolvedValue({
      proofImageUrl: '/api/ktn/local-media?key=proof-nov26.png',
      fileName: 'proof-nov26.png',
      mimeType: 'image/png',
      sizeBytes: 256,
    });
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: '2026-11-29',
      month: '2026-11',
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 2,
      items: [
        {
          classCode: 'YCT2-04',
          className: 'Lớp YCT 2',
          sessionNum: 7,
          sessionDate: '2026-11-26',
          startTime: '19:00',
          endTime: '20:30',
          endEpochMs: Date.parse('2026-11-26T13:30:00Z'),
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          status: 'uncompleted_excluded',
          hoursOverdue: 60,
        },
        {
          classCode: 'YCT2-04',
          className: 'Lớp YCT 2',
          sessionNum: 8,
          sessionDate: '2026-11-28',
          startTime: '19:00',
          endTime: '20:30',
          endEpochMs: Date.parse('2026-11-28T13:30:00Z'),
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          status: 'uncompleted_excluded',
          hoursOverdue: 12,
        },
      ],
    });
    const actionSpy = vi.spyOn(ktnApi, 'recordTeacherSessionAction').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      action: 'taught',
      sessionNum: 7,
      currentLesson: 8,
    });

    const qc = createQc();
    const invSpy = vi.spyOn(qc, 'invalidateQueries');
    renderWithApp(<TeacherCompletionAlertBanner />, ['/'], qc);

    const taughtBtn = await screen.findByTestId('pending-confirm-taught-YCT2-04-2026-11-26');
    fireEvent.click(taughtBtn);

    // Proof modal opens and blocks submit without photo
    expect(await screen.findByTestId('completion-proof-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('completion-proof-submit-btn'));
    expect(await screen.findByTestId('completion-proof-error')).toBeInTheDocument();
    expect(actionSpy).not.toHaveBeenCalled();

    const fileInput = screen.getByTestId('completion-proof-file-input');
    const mockFile = new File(['img-bytes'], 'proof-nov26.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });
    fireEvent.change(screen.getByTestId('completion-proof-recording-input'), {
      target: { value: 'https://zoom.us/rec/nov26' },
    });
    fireEvent.click(screen.getByTestId('completion-proof-submit-btn'));

    await waitFor(() => {
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT2-04',
          sessionNum: 7,
          action: 'taught',
          sessionDate: '2026-11-26',
          proofImageUrl: '/api/ktn/local-media?key=proof-nov26.png',
          recordingUrl: 'https://zoom.us/rec/nov26',
        })
      );
    });

    const invalidatedKeys = invSpy.mock.calls.map((c) => JSON.stringify(c[0]));
    expect(invalidatedKeys.some((k) => k.includes('ktn-teacher-pending-completions'))).toBe(true);
    expect(invalidatedKeys.some((k) => k.includes('ktn-classes'))).toBe(true);
    expect(invalidatedKeys.some((k) => k.includes('ktn-teacher-calendar-sessions'))).toBe(true);
    expect(invalidatedKeys.some((k) => k.includes('ktn-teacher-class-sheet'))).toBe(true);
    expect(invalidatedKeys.some((k) => k.includes('ktn-class-sessions'))).toBe(true);

    // Postpone flow validates required reason
    fireEvent.click(screen.getByTestId('pending-postpone-toggle-YCT2-04-2026-11-28'));
    fireEvent.click(screen.getByTestId('pending-confirm-postpone-YCT2-04-2026-11-28'));
    expect(await screen.findByTestId('pending-postpone-error-YCT2-04-2026-11-28')).toBeInTheDocument();
    expect(actionSpy).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByTestId('pending-postpone-reason-YCT2-04-2026-11-28'), {
      target: { value: 'Nghỉ ốm' },
    });
    fireEvent.click(screen.getByTestId('pending-confirm-postpone-YCT2-04-2026-11-28'));
    await waitFor(() => {
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT2-04',
          sessionNum: 8,
          action: 'postponed',
          sessionDate: '2026-11-28',
          postponeReason: 'Nghỉ ốm',
        })
      );
    });
  });

  it('3. TeacherHome renders 4 completion states in VN timezone and keeps current_lesson=0 guard with 1-tap quick-fill', async () => {
    // Fix QA clock to Wednesday 2026-11-25 21:00 VN (14:00Z) so Mon/Tue/Wed(19:00-20:30) are past, Thu is future
    (window as unknown as { __KTN_QA_SIMULATED_NOW__?: string }).__KTN_QA_SIMULATED_NOW__ =
      '2026-11-25T14:00:00.000Z';
    const fixedNow = Date.parse('2026-11-25T14:00:00.000Z');
    const weekDays = getVnWeekDays(0, fixedNow);
    const mon = weekDays[0].dateStr; // 2026-11-23 (taught)
    const tue = weekDays[1].dateStr; // 2026-11-24 (postponed)
    const wed = weekDays[2].dateStr; // 2026-11-25 (unconfirmed_overdue)
    const thu = weekDays[3].dateStr; // 2026-11-26 (upcoming)

    expect(classifyCalendarBlockState({ dateStr: mon, endMinutes: 1230, status: 'taught' }, fixedNow)).toBe('taught');
    expect(classifyCalendarBlockState({ dateStr: tue, endMinutes: 1230, status: 'postponed' }, fixedNow)).toBe('postponed');
    expect(classifyCalendarBlockState({ dateStr: wed, endMinutes: 1230, status: 'scheduled' }, fixedNow)).toBe('unconfirmed_overdue');
    expect(classifyCalendarBlockState({ dateStr: thu, endMinutes: 1230, status: 'scheduled' }, fixedNow)).toBe('upcoming');

    // Regression: postponed regular slot (17:00) must NOT steal 'taught' DB row from same-date makeup slot (20:00)
    const sameDateBlocks = computeWeekCalendarBlocks(
      [
        {
          id: 'HSK1-01',
          name: 'Lớp HSK 1',
          current_lesson: 5,
          active: true,
          scheduleConfig: {
            classCode: 'HSK1-01',
            daysOfWeek: [3],
            startTime: '17:00',
            endTime: '18:30',
            timezone: 'Asia/Ho_Chi_Minh',
            effectiveFrom: '2026-01-01',
            effectiveUntil: null,
            mode: 'weekly',
            customSessions: [],
            exceptions: [
              { date: wed, status: 'postponed', note: 'Bận đột xuất' },
              { date: mon, status: 'postponed', makeupDate: wed, makeupTime: '20:00', note: 'Dời sang thứ 4' },
            ],
            status: 'confirmed',
          },
        } as any,
      ],
      weekDays,
      {
        'HSK1-01': [{ id: 'mk-taught', classCode: 'HSK1-01', session_num: 5, session_date: wed, status: 'taught' } as any],
      },
      fixedNow
    );
    const wedRegBlock = sameDateBlocks.find((b) => b.dateStr === wed && !b.isMakeup);
    const wedMkBlock = sameDateBlocks.find((b) => b.dateStr === wed && b.isMakeup);
    expect(wedRegBlock?.status).toBe('postponed');
    expect(wedMkBlock?.status).toBe('taught');

    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'Lớp YCT 2',
        teacher_code: 'GV-01',
        teacher_email: 'linh.lam@khongtunhi.com',
        teacher_name: 'Cô Lâm Mỹ Linh',
        schedule: '19:00',
        total_lessons: 25,
        current_lesson: 0,
        active: true,
        scheduleStatus: 'confirmed',
        scheduleConfig: {
          classCode: 'YCT2-04',
          daysOfWeek: [1, 2, 3, 4],
          startTime: '19:00',
          endTime: '20:30',
          timezone: 'Asia/Ho_Chi_Minh',
          effectiveFrom: '2026-01-01',
          effectiveUntil: null,
          mode: 'weekly',
          customSessions: [],
          exceptions: [],
          status: 'confirmed',
        },
      } as any,
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([
      { id: 's1', classCode: 'YCT2-04', session_num: 1, session_date: mon, status: 'taught' },
      { id: 's2', classCode: 'YCT2-04', session_num: 2, session_date: tue, status: 'postponed' },
    ] as any);
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: wed,
      month: '2026-11',
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 1,
      items: [
        {
          classCode: 'YCT2-04',
          className: 'Lớp YCT 2',
          sessionNum: 3,
          sessionDate: wed,
          startTime: '19:00',
          endTime: '20:30',
          endEpochMs: fixedNow - 1800_000,
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          status: 'uncompleted_excluded',
          hoursOverdue: 0.5,
        },
      ],
    });
    const actionSpy = vi.spyOn(ktnApi, 'recordTeacherSessionAction').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      action: 'taught',
      sessionNum: 3,
      currentLesson: 4,
    });

    renderWithApp(<TeacherHome />);

    await waitFor(() => {
      expect(screen.getByTestId(`calendar-block-YCT2-04-${mon}`)).toHaveAttribute('data-completion-state', 'taught');
      expect(screen.getByTestId(`calendar-block-YCT2-04-${tue}`)).toHaveAttribute('data-completion-state', 'postponed');
    });
    const overdueBlock = screen.getByTestId(`calendar-block-YCT2-04-${wed}`);
    expect(overdueBlock).toHaveAttribute('data-completion-state', 'unconfirmed_overdue');
    expect(overdueBlock).toHaveTextContent('Chưa chấm');
    expect(screen.getByTestId(`calendar-block-YCT2-04-${thu}`)).toHaveAttribute('data-completion-state', 'upcoming');
    expect(screen.queryByTestId('teacher-calendar-status-legend')).not.toBeInTheDocument();

    // Test #9 preservation: current_lesson === 0 -> clicking Đã dạy without picking sessionNum shows error
    fireEvent.click(overdueBlock);
    expect(await screen.findByTestId('calendar-session-popover')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-popover-completion-badge')).toHaveTextContent('Chưa chấm công');

    fireEvent.click(screen.getByTestId('calendar-action-taught-btn'));
    expect(await screen.findByTestId('calendar-popover-error')).toBeInTheDocument();
    expect(actionSpy).not.toHaveBeenCalled();

    // 1-tap quick suggestion fills sessionNum=3 -> click Đã dạy -> upload proof -> submits with sessionDate
    vi.spyOn(ktnApi, 'uploadSessionProofImage').mockResolvedValue({
      proofImageUrl: '/api/ktn/local-media?key=proof-wed.png',
      fileName: 'proof-wed.png',
      mimeType: 'image/png',
      sizeBytes: 128,
    });
    fireEvent.click(screen.getByTestId('calendar-quick-session-btn'));
    fireEvent.click(screen.getByTestId('calendar-action-taught-btn'));
    const calProofInput = await screen.findByTestId('completion-proof-file-input');
    fireEvent.change(calProofInput, {
      target: { files: [new File(['img'], 'proof-wed.png', { type: 'image/png' })] },
    });
    fireEvent.click(screen.getByTestId('completion-proof-submit-btn'));
    await waitFor(() => {
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT2-04',
          sessionNum: 3,
          action: 'taught',
          sessionDate: wed,
          proofImageUrl: '/api/ktn/local-media?key=proof-wed.png',
        })
      );
    });
    expect(
      await screen.findByTestId('calendar-popover-taught-countdown')
    ).toHaveTextContent('Tự tắt sau 3s');
  });

  it('4. TeacherClassSheet shows compact reminder strip + 1-click Xác nhận đã dạy & Hoãn with sessionDate', async () => {
    const vnMonth = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 7);
    const curSessionDate = `${vnMonth}-05`;
    const curDisplayDate = `05/${vnMonth.slice(5, 7)}/${vnMonth.slice(0, 4)}`;
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: `${vnMonth}-10`,
      month: vnMonth,
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 1,
      items: [
        {
          classCode: 'YCT2-04',
          className: 'Lớp YCT 2',
          sessionNum: 6,
          sessionDate: curSessionDate,
          startTime: '19:00',
          endTime: '20:30',
          endEpochMs: Date.parse(`${curSessionDate}T13:30:00Z`),
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          status: 'uncompleted_excluded',
          hoursOverdue: 36,
        },
      ],
    });
    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      classInfo: {
        id: 'YCT2-04',
        name: 'Lớp YCT 2',
        current_lesson: 6,
        total_lessons: 25,
      } as any,
      students: [],
      sessions: [
        {
          id: 'sess-6',
          classCode: 'YCT2-04',
          session_num: 6,
          sessionNum: 6,
          session_title: 'Buổi 6',
          title: 'Buổi 6',
          session_date: curSessionDate,
          status: 'scheduled',
          exercises: [],
        },
      ],
      attendance: [],
      homeworks: [],
    });
    const actionSpy = vi.spyOn(ktnApi, 'recordTeacherSessionAction').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      action: 'taught',
      sessionNum: 6,
      currentLesson: 7,
    });

    renderWithApp(
      <TeacherClassSheet
        classCode="YCT2-04"
        onOpenAssignPopup={vi.fn()}
        onOpenGradingPopup={vi.fn()}
        onRequestCourse={vi.fn()}
      />
    );

    // Yellow bar is completely removed by default; clicking Buổi 6 opens the on-demand session action modal
    await screen.findByTestId('sheet-select-session-btn-6');
    expect(screen.queryByTestId('sheet-session-completion-bar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sheet-recording-bar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sheet-select-session-btn-6'));

    const bar = await screen.findByTestId('sheet-session-action-modal');
    expect(screen.queryByTestId('teacher-completion-alert-banner')).not.toBeInTheDocument();
    expect(bar).toHaveTextContent('Buổi 6');
    expect(bar).toHaveTextContent(curDisplayDate);
    expect(bar).toHaveTextContent('Chưa chấm công');

    vi.spyOn(ktnApi, 'uploadSessionProofImage').mockResolvedValue({
      proofImageUrl: '/api/ktn/local-media?key=proof-sheet.png',
      fileName: 'proof-sheet.png',
      mimeType: 'image/png',
      sizeBytes: 128,
    });
    fireEvent.click(screen.getByTestId('sheet-confirm-taught-btn'));
    const sheetProofInput = await screen.findByTestId('completion-proof-file-input');
    fireEvent.change(sheetProofInput, {
      target: { files: [new File(['img'], 'proof-sheet.png', { type: 'image/png' })] },
    });
    fireEvent.click(screen.getByTestId('completion-proof-submit-btn'));
    await waitFor(() => {
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT2-04',
          sessionNum: 6,
          action: 'taught',
          sessionDate: curSessionDate,
          proofImageUrl: '/api/ktn/local-media?key=proof-sheet.png',
        })
      );
    });
  });

  it('5. NotificationCenter & i18n render teaching_completion_reminder cleanly in VI and EN with CTA navigation', async () => {
    const sampleNotif = {
      id: 'notif-rem-1',
      type: 'teaching_completion_reminder' as const,
      title: 'Chưa chấm công · YCT2-04',
      body: 'Buổi 27/11/2026 (19:00–20:30) đã xong. Bấm Đã dạy để tính công tháng này.',
      classCode: 'YCT2-04',
      actionLabel: 'Chấm công ngay',
      read: false,
      createdAt: new Date().toISOString(),
    };

    const enItem = translateNotificationItem(sampleNotif, 'en');
    expect(enItem.title).toContain('Unconfirmed · YCT2-04');
    expect(enItem.body).toContain('Session 27/11/2026 (19:00–20:30) ended');
    expect(enItem.actionLabel).toBe('Confirm now');

    const legacyMonthEndItem = translateNotificationItem(
      {
        ...sampleNotif,
        title: 'Sắp chốt công tháng: Xác nhận buổi dạy lớp YCT2-04',
        body: 'Buổi học ngày 27/11/2026 (19:00–20:30) lớp YCT2-04 đã kết thúc nhưng chưa được tích "Hoàn thành buổi học". Cô vui lòng xác nhận để buổi dạy được tính vào bảng chấm công tháng. Sắp hết tháng, cô xác nhận sớm giúp trung tâm nhé.',
        actionLabel: 'Xác nhận buổi dạy',
      },
      'en'
    );
    expect(legacyMonthEndItem.title).toContain('Month-end cutoff soon: Confirm session for class YCT2-04');
    expect(legacyMonthEndItem.body).toContain(
      'Month-end is approaching, please confirm early to help the center.'
    );
    expect(legacyMonthEndItem.body).not.toMatch(
      /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i
    );

    vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({
      notifications: [sampleNotif as any],
      readIds: [],
      settings: {
        soundEnabled: true,
        browserPushEnabled: false,
        emailDigestEnabled: false,
      } as any,
    });
    vi.spyOn(ktnApi, 'getNotificationsSummary').mockResolvedValue({
      unreadCount: 1,
      totalCount: 1,
    });
    vi.spyOn(ktnApi, 'markNotificationsRead').mockResolvedValue({ ok: true, readIds: ['notif-rem-1'] } as any);

    renderWithApp(<NotificationCenter />);

    const ctaBtn = await screen.findByTestId('open-notif-target-notif-rem-1');
    expect(ctaBtn).toHaveTextContent('Chấm công ngay');
    fireEvent.click(ctaBtn);

    await waitFor(() => {
      expect(screen.getByTestId('test-location-probe').textContent).toContain('/teacher?class=YCT2-04');
    });
  });

  it('6. Clicking Đã dạy starts a 3s countdown and auto-dismisses the alert banner when finished', async () => {
    const getPendingSpy = vi
      .spyOn(ktnApi, 'getTeacherPendingCompletions')
      .mockResolvedValueOnce({
        ok: true,
        teacherEmail: 'linh.lam@khongtunhi.com',
        asOfDate: '2026-12-02',
        month: '2026-12',
        isNearMonthEnd: false,
        cutoffNotice: null,
        pendingCount: 1,
        items: [
          {
            classCode: 'YCT2-04',
            className: 'Lớp YCT 2',
            sessionNum: 3,
            sessionDate: '2026-12-02',
            startTime: '09:30',
            endTime: '10:45',
            endEpochMs: Date.parse('2026-12-02T03:45:00Z'),
            teacherEmail: 'linh.lam@khongtunhi.com',
            teacherName: 'Cô Lâm Mỹ Linh',
            status: 'uncompleted_excluded',
            hoursOverdue: 1,
          },
        ],
      })
      .mockResolvedValue({
        ok: true,
        teacherEmail: 'linh.lam@khongtunhi.com',
        asOfDate: '2026-12-02',
        month: '2026-12',
        isNearMonthEnd: false,
        cutoffNotice: null,
        pendingCount: 0,
        items: [],
      });

    vi.spyOn(ktnApi, 'uploadSessionProofImage').mockResolvedValue({
      proofImageUrl: '/api/ktn/local-media?key=proof-countdown.png',
      fileName: 'proof-countdown.png',
      mimeType: 'image/png',
      sizeBytes: 128,
    });
    vi.spyOn(ktnApi, 'recordTeacherSessionAction').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      action: 'taught',
      sessionNum: 3,
      currentLesson: 4,
    });

    renderWithApp(<TeacherCompletionAlertBanner />);

    const taughtBtn = await screen.findByTestId('pending-confirm-taught-YCT2-04-2026-12-02');
    fireEvent.click(taughtBtn);
    const cdProofInput = await screen.findByTestId('completion-proof-file-input');
    fireEvent.change(cdProofInput, {
      target: { files: [new File(['img'], 'proof-countdown.png', { type: 'image/png' })] },
    });

    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(screen.getByTestId('completion-proof-submit-btn'));

      const countdownRow = await screen.findByTestId('pending-completion-countdown-YCT2-04-2026-12-02');
      expect(countdownRow).toHaveTextContent('Đã chấm công · YCT2-04 · B3');
      const banner = screen.getByTestId('teacher-completion-alert-banner');
      expect(banner).toHaveTextContent('Đã chấm công xong');
      expect(banner).toHaveTextContent('Tự tắt sau 3s');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(screen.getByTestId('teacher-completion-alert-banner')).toHaveTextContent('Tự tắt sau 2s');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(screen.queryByTestId('teacher-completion-alert-banner')).not.toBeInTheDocument();
      expect(getPendingSpy).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('7. TeacherHome supports Need Substitute request with required reason & displays incoming Substitute/Trial blocks cleanly', async () => {
    (window as unknown as { __KTN_QA_SIMULATED_NOW__?: string }).__KTN_QA_SIMULATED_NOW__ =
      '2026-11-25T10:00:00.000Z';
    const fixedNow = Date.parse('2026-11-25T10:00:00.000Z');
    const weekDays = getVnWeekDays(0, fixedNow);
    const thu = weekDays[3].dateStr;
    const fri = weekDays[4].dateStr;

    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'Lớp YCT 2 - 04',
        active: true,
        teacher_code: 'GV-08',
        teacher_name: 'Cô Lâm Mỹ Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: '19:00-20:30 T5',
        current_lesson: 5,
        total_lessons: 25,
        student_count: 6,
        scheduleConfig: {
          classCode: 'YCT2-04',
          daysOfWeek: [4],
          startTime: '19:00',
          endTime: '20:30',
          timezone: 'Asia/Ho_Chi_Minh',
          effectiveFrom: '2026-10-01',
          effectiveUntil: null,
          mode: 'weekly',
          customSessions: [],
          exceptions: [],
          status: 'confirmed',
        },
      },
    ]);
    vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: '2026-11-25',
      month: '2026-11',
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 0,
      items: [],
    });
    vi.spyOn(ktnApi, 'getTeacherTeachingAssignments').mockResolvedValue({
      ok: true,
      outgoing: [],
      incoming: [
        {
          id: 'trial-incoming-1',
          assignmentType: 'trial',
          status: 'assigned',
          classCode: 'TRIAL',
          className: 'Dạy thử · Bé Sóc',
          sessionNum: 1,
          sessionDate: fri,
          startTime: '18:00',
          endTime: '18:45',
          originalTeacherEmail: '',
          originalTeacherName: '',
          assignedTeacherEmail: 'linh.lam@khongtunhi.com',
          assignedTeacherName: 'Cô Lâm Mỹ Linh',
          requestReason: '',
          requestedByEmail: 'admin@khongtunhi.com',
          requestedAt: null,
          assignedByEmail: 'admin@khongtunhi.com',
          assignedAt: null,
          meetingUrl: '',
          proofImageUrl: '',
          recordingUrl: '',
          completedAt: null,
          trialStudentName: 'Bé Sóc',
          trialLevelNote: 'Chưa biết chữ',
          notes: '',
          updatedAt: null,
        },
      ],
    });
    const subReqSpy = vi.spyOn(ktnApi, 'requestSubstituteSession').mockResolvedValue({
      ok: true,
      assignment: {
        id: 'sub-req-1',
        assignmentType: 'substitute',
        status: 'pending_assign',
        classCode: 'YCT2-04',
        className: 'Lớp YCT 2 - 04',
        sessionNum: 5,
        sessionDate: thu,
        startTime: '19:00',
        endTime: '20:30',
        originalTeacherEmail: 'linh.lam@khongtunhi.com',
        originalTeacherName: 'Cô Lâm Mỹ Linh',
        assignedTeacherEmail: '',
        assignedTeacherName: '',
        requestReason: 'Bận đi khám bệnh',
        requestedByEmail: 'linh.lam@khongtunhi.com',
        requestedAt: null,
        assignedByEmail: '',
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
    });

    renderWithApp(<TeacherHome />);

    // Incoming trial block renders on calendar
    const trialBlock = await screen.findByTestId(`calendar-block-TRIAL-${fri}`);
    expect(trialBlock).toHaveTextContent('Bé Sóc');
    expect(trialBlock).toHaveTextContent('Dạy thử');

    // Open regular upcoming block -> click Cần dạy thay -> submit reason
    const thuBlock = await screen.findByTestId(`calendar-block-YCT2-04-${thu}`);
    fireEvent.click(thuBlock);
    fireEvent.click(await screen.findByTestId('calendar-action-substitute-btn'));
    fireEvent.change(screen.getByTestId('calendar-substitute-reason-input'), {
      target: { value: 'Bận đi khám bệnh' },
    });
    fireEvent.click(screen.getByTestId('calendar-substitute-submit-btn'));

    await waitFor(() => {
      expect(subReqSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT2-04',
          sessionDate: thu,
          reason: 'Bận đi khám bệnh',
        })
      );
    });
  });

  it('8. TeacherCompletionProofModal allows pasting screenshot image directly via Ctrl+V without picking a file', async () => {
    const uploadSpy = vi.spyOn(ktnApi, 'uploadSessionProofImage').mockResolvedValue({
      proofImageUrl: '/api/ktn/local-media?key=pasted-screenshot.png',
      fileName: 'pasted-screenshot.png',
      mimeType: 'image/png',
      sizeBytes: 256,
    });
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: '2026-12-03',
      month: '2026-12',
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 1,
      items: [
        {
          classCode: 'YCT2-04',
          className: 'Lớp YCT 2',
          sessionNum: 9,
          sessionDate: '2026-12-02',
          startTime: '19:00',
          endTime: '20:30',
          endEpochMs: Date.parse('2026-12-02T13:30:00Z'),
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          status: 'uncompleted_excluded',
          hoursOverdue: 5,
        },
      ],
    });
    const actionSpy = vi.spyOn(ktnApi, 'recordTeacherSessionAction').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      action: 'taught',
      sessionNum: 9,
      currentLesson: 10,
    });

    renderWithApp(<TeacherCompletionAlertBanner />);
    fireEvent.click(await screen.findByTestId('pending-confirm-taught-YCT2-04-2026-12-02'));
    expect(await screen.findByTestId('completion-proof-modal')).toBeInTheDocument();

    // Text-only paste does not attach image or show error
    const textPasteEv = new Event('paste', { bubbles: true, cancelable: true }) as Event & {
      clipboardData: { items: unknown[]; files: unknown[] };
    };
    textPasteEv.clipboardData = {
      items: [{ kind: 'string', type: 'text/plain', getAsFile: () => null }],
      files: [],
    };
    window.dispatchEvent(textPasteEv);
    expect(screen.queryByTestId('completion-proof-attached-label')).not.toBeInTheDocument();

    // Image paste attaches copied screenshot directly
    const pastedPng = new File(['png-bytes'], 'image.png', { type: 'image/png' });
    const imgPasteEv = new Event('paste', { bubbles: true, cancelable: true }) as Event & {
      clipboardData: { items: unknown[]; files: unknown[] };
    };
    imgPasteEv.clipboardData = {
      items: [{ kind: 'file', type: 'image/png', getAsFile: () => pastedPng }],
      files: [pastedPng],
    };
    window.dispatchEvent(imgPasteEv);

    expect(await screen.findByTestId('completion-proof-attached-label')).toHaveTextContent(
      'Đã dán ảnh chụp màn hình'
    );

    fireEvent.click(screen.getByTestId('completion-proof-submit-btn'));
    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1);
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT2-04',
          sessionNum: 9,
          action: 'taught',
          proofImageUrl: '/api/ktn/local-media?key=pasted-screenshot.png',
        })
      );
    });
  });

  it('9. TeacherCompletionAlertBanner supports collapse toggle and 1-tap Đặt mốc nhận web modal', async () => {
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: '2026-12-11',
      month: '2026-12',
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 1,
      items: [
        {
          classCode: 'LO2-N14',
          className: 'Lớp LO2-N14',
          sessionNum: 23,
          sessionDate: '2026-11-30',
          startTime: '20:00',
          endTime: '21:30',
          endEpochMs: Date.parse('2026-11-30T14:30:00Z'),
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          status: 'uncompleted_excluded',
          hoursOverdue: 48,
          hasWebStartAnchor: false,
          webStartDate: null,
        },
        {
          classCode: 'LO2-N14',
          className: 'Lớp LO2-N14',
          sessionNum: 24,
          sessionDate: '2026-12-03',
          startTime: '20:00',
          endTime: '21:30',
          endEpochMs: Date.parse('2026-12-03T14:30:00Z'),
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          status: 'uncompleted_excluded',
          hoursOverdue: 24,
          hasWebStartAnchor: false,
          webStartDate: null,
        },
      ],
    });
    const anchorSpy = vi.spyOn(ktnApi, 'recordTeacherSessionAction').mockResolvedValue({
      ok: true,
      classCode: 'LO2-N14',
      action: 'set_web_start_anchor',
      sessionNum: 23,
      currentLesson: 23,
      webStartDate: '2026-12-11',
      webStartSessionNum: 23,
    });

    renderWithApp(<TeacherCompletionAlertBanner />);

    const itemRow = await screen.findByTestId('pending-completion-item-LO2-N14-2026-11-30');
    expect(itemRow).toBeInTheDocument();
    // Deduplicated anchor button: 2 rows of LO2-N14 -> only 1 pending-set-web-anchor-LO2-N14 button
    expect(screen.getAllByTestId('pending-set-web-anchor-LO2-N14')).toHaveLength(1);

    // Collapse & expand
    fireEvent.click(screen.getByTestId('pending-banner-collapse-btn'));
    expect(screen.queryByTestId('pending-completion-item-LO2-N14-2026-11-30')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pending-banner-collapse-btn'));
    expect(await screen.findByTestId('pending-completion-item-LO2-N14-2026-11-30')).toBeInTheDocument();

    // 1-tap Đặt mốc nhận web
    fireEvent.click(screen.getByTestId('pending-set-web-anchor-LO2-N14'));
    expect(await screen.findByTestId('web-start-anchor-modal')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('web-start-session-input'), { target: { value: '23' } });
    fireEvent.change(screen.getByTestId('web-start-date-input'), { target: { value: '2026-12-11' } });
    fireEvent.click(screen.getByTestId('web-start-anchor-submit-btn'));

    await waitFor(() => {
      expect(anchorSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'LO2-N14',
          sessionNum: 23,
          action: 'set_web_start_anchor',
          webStartDate: '2026-12-11',
        })
      );
    });
  });

  it('10. TeacherClassSheet shows session dates on column headers and supports Sửa ngày / buổi, Hủy chấm công & Xóa cột thừa', async () => {
    const todayStr = getHoChiMinhCalendarDateString();
    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'HSK-N27',
      classInfo: {
        id: 'HSK-N27',
        name: 'CT HSK4 T5-T7',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Linh',
        schedule: 'Thứ 5 & Thứ 7 — 20:00–21:30',
        total_lessons: 40,
        current_lesson: 32,
        active: true,
      },
      students: [
        {
          code: 'HV-1',
          email: 'vy@example.com',
          name: 'Bùi Thị Phương Vy',
          class_code: 'HSK-N27',
          has_live_class: true,
          has_online_courses: false,
          online_courses: [],
          studentCase: 'sll_only',
        },
      ],
      sessions: [
        {
          id: 'HSK-N27-B32',
          classCode: 'HSK-N27',
          session_num: 32,
          sessionNum: 32,
          title: 'Buổi 32',
          session_title: 'Buổi 32',
          session_date: todayStr,
          status: 'taught',
          exercises: [],
        },
      ],
      attendance: [],
      homeworks: [],
    });
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: todayStr,
      month: todayStr.slice(0, 7),
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 0,
      items: [],
    });
    const actionSpy = vi.spyOn(ktnApi, 'recordTeacherSessionAction').mockResolvedValue({
      ok: true,
      classCode: 'HSK-N27',
      action: 'update_session',
      sessionNum: 32,
      currentLesson: 32,
    });

    renderWithApp(
      <TeacherClassSheet
        classCode="HSK-N27"
        focusSessionNum={32}
        onOpenAssignPopup={vi.fn()}
        onOpenGradingPopup={vi.fn()}
        onRequestCourse={vi.fn()}
      />
    );

    // Date displayed on Buổi 32 header
    expect(await screen.findByTestId('sheet-session-date-32')).toBeInTheDocument();
    expect(screen.getByTestId('sheet-edit-schedule-btn')).toBeInTheDocument();

    // Open column session modal on Buổi 32 -> Edit date/number inline
    fireEvent.click(screen.getByTestId('sheet-select-session-btn-32'));
    fireEvent.click(await screen.findByTestId('sheet-edit-session-toggle-btn'));
    expect(screen.getByTestId('sheet-edit-session-form')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sheet-edit-session-save-btn'));
    await waitFor(() => {
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'HSK-N27',
          sessionNum: 32,
          action: 'update_session',
        })
      );
    });

    // Unconfirm
    fireEvent.click(screen.getByTestId('sheet-unconfirm-session-btn'));
    fireEvent.click(await screen.findByTestId('sheet-confirm-unconfirm-btn'));
    await waitFor(() => {
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'HSK-N27',
          sessionNum: 32,
          action: 'unconfirm',
        })
      );
    });

    // Delete empty column
    fireEvent.click(screen.getByTestId('sheet-delete-session-btn'));
    fireEvent.click(await screen.findByTestId('sheet-confirm-delete-btn'));
    await waitFor(() => {
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'HSK-N27',
          sessionNum: 32,
          action: 'delete_session',
        })
      );
    });
  });

  it('11. TeacherHome renders Công tháng này pill & read-only drawer, Đổi ngày/giờ buổi này, and Thêm / Sửa lịch', async () => {
    const todayStr = getHoChiMinhCalendarDateString();
    const weekDays = getVnWeekDays(0);
    const thu = weekDays[3].dateStr;
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'Lớp YCT 2 - 04',
        teacher_code: 'GV-01',
        teacher_email: 'linh.lam@khongtunhi.com',
        teacher_name: 'Cô Lâm Mỹ Linh',
        schedule: 'Thứ 5 — 19:00–20:30',
        total_lessons: 30,
        current_lesson: 5,
        active: true,
        scheduleStatus: 'confirmed',
        scheduleConfig: {
          classCode: 'YCT2-04',
          status: 'confirmed',
          daysOfWeek: [4],
          startTime: '19:00',
          endTime: '20:30',
          timezone: 'Asia/Ho_Chi_Minh',
          effectiveFrom: '2026-01-01',
          effectiveUntil: null,
          mode: 'weekly',
          customSessions: [],
          exceptions: [],
        },
      },
    ]);
    vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: todayStr,
      month: todayStr.slice(0, 7),
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 0,
      items: [],
    });
    vi.spyOn(ktnApi, 'getTeacherMonthlyAttendanceSummary').mockResolvedValue({
      ok: true,
      month: todayStr.slice(0, 7),
      generatedAt: new Date().toISOString(),
      kpi: {
        totalTeachers: 1,
        totalScheduledPastSessions: 3,
        totalCountedSessions: 3,
        totalUncompletedExcluded: 0,
        totalPostponedExcluded: 0,
        teachersWithMissingConfirmations: 0,
      },
      items: [
        {
          teacherCode: 'GV-01',
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          assignedClasses: ['YCT2-04'],
          scheduledTotalCount: 8,
          scheduledPastCount: 3,
          upcomingScheduledCount: 5,
          completedCountedCount: 3,
          uncompletedExcludedCount: 0,
          postponedExcludedCount: 0,
          extraTaughtCount: 0,
          reconciliationStatus: 'complete',
          reconciliationLabel: 'Đã đủ',
          lastConfirmedAt: null,
        },
      ],
      sessionDetails: [
        {
          id: 'det-1',
          classCode: 'YCT2-04',
          className: 'Lớp YCT 2 - 04',
          teacherCode: 'GV-01',
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          sessionNum: 4,
          sessionDate: todayStr,
          startTime: '19:00',
          endTime: '20:30',
          sessionType: 'scheduled',
          sessionStatus: 'taught',
          isCountedForPayroll: true,
          countedValue: 1,
          exclusionReason: '',
          taughtAt: new Date().toISOString(),
          taughtByEmail: 'linh.lam@khongtunhi.com',
          updatedBy: 'linh.lam@khongtunhi.com',
          notes: '',
        },
      ],
    });
    const saveSchedSpy = vi.spyOn(ktnApi, 'saveClassSchedule').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      scheduleStatus: 'confirmed',
      officialScheduleText: 'Thứ 5 19:00–20:30',
      scheduleConfig: {
        classCode: 'YCT2-04',
        daysOfWeek: [4],
        startTime: '19:00',
        endTime: '20:30',
        timezone: 'Asia/Ho_Chi_Minh',
        effectiveFrom: '2026-01-01',
        effectiveUntil: null,
        mode: 'weekly',
        customSessions: [],
        exceptions: [],
        status: 'confirmed',
      },
      upcomingSessions: [],
      nextSession: null,
      message: 'OK',
    });

    renderWithApp(<TeacherHome />);

    // Công tháng này pill opens read-only drawer
    const payrollPill = await screen.findByTestId('teacher-monthly-payroll-pill');
    await waitFor(() => expect(payrollPill).toHaveTextContent('3'));
    fireEvent.click(payrollPill);
    expect(await screen.findByTestId('teacher-monthly-payroll-drawer')).toBeInTheDocument();
    expect(screen.getByTestId(`payroll-drawer-row-YCT2-04-${todayStr}`)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('teacher-monthly-payroll-backdrop'));

    // Thêm / Sửa lịch button present
    expect(screen.getByTestId('teacher-home-edit-schedule-btn')).toBeInTheDocument();

    // Open block popover -> Đổi ngày/giờ buổi này
    const thuBlock = await screen.findByTestId(`calendar-block-YCT2-04-${thu}`);
    fireEvent.click(thuBlock);
    fireEvent.click(await screen.findByTestId('calendar-reschedule-toggle-btn'));
    fireEvent.change(screen.getByTestId('calendar-reschedule-date-input'), {
      target: { value: todayStr },
    });
    fireEvent.click(screen.getByTestId('calendar-reschedule-save-btn'));

    await waitFor(() => {
      expect(saveSchedSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT2-04',
          notifyMembers: true,
        })
      );
    });
  });

  it('12. computeWeekCalendarBlocks respects webStartDate & webStartSessionNum sequentially', () => {
    const nowMs = Date.parse('2026-12-11T10:00:00+07:00');
    const weekDays = getVnWeekDays(0, nowMs);
    const cls: any = {
      id: 'QA-GV-01',
      name: 'Lop QA',
      current_lesson: 23,
      scheduleConfig: {
        classCode: 'QA-GV-01',
        daysOfWeek: [2, 4, 6],
        startTime: '20:00',
        endTime: '21:30',
        timezone: 'Asia/Ho_Chi_Minh',
        effectiveFrom: '2026-11-24',
        effectiveUntil: null,
        mode: 'weekly',
        customSessions: [],
        exceptions: [],
        status: 'confirmed',
        webStartDate: '2026-12-10',
        webStartSessionNum: 23,
      },
    };

    const blocksBeforeTeach = computeWeekCalendarBlocks([cls], weekDays, {}, nowMs);
    const tue = blocksBeforeTeach.find((b) => b.dateStr === '2026-12-08')!;
    const thu = blocksBeforeTeach.find((b) => b.dateStr === '2026-12-10')!;
    const sat = blocksBeforeTeach.find((b) => b.dateStr === '2026-12-12')!;

    expect(tue.isPreWebStart).toBe(true);
    expect(tue.sessionNum).toBe(0);
    expect(classifyCalendarBlockState(tue, nowMs)).toBe('upcoming');

    expect(thu.isPreWebStart).toBe(false);
    expect(thu.sessionNum).toBe(23);
    expect(classifyCalendarBlockState(thu, nowMs)).toBe('unconfirmed_overdue');

    expect(sat.isPreWebStart).toBe(false);
    expect(sat.sessionNum).toBe(24);
    expect(classifyCalendarBlockState(sat, nowMs)).toBe('upcoming');

    // Even when 2026-12-10 is marked taught at session 23 and current_lesson remains 23, 2026-12-12 advances to 24
    const blocksAfterTeach = computeWeekCalendarBlocks(
      [cls],
      weekDays,
      { 'QA-GV-01': [{ id: 1, session_num: 23, status: 'taught', session_date: '2026-12-10' } as any] },
      nowMs
    );
    const thuAfter = blocksAfterTeach.find((b) => b.dateStr === '2026-12-10')!;
    const satAfter = blocksAfterTeach.find((b) => b.dateStr === '2026-12-12')!;
    expect(classifyCalendarBlockState(thuAfter, nowMs)).toBe('taught');
    expect(satAfter.sessionNum).toBe(24);
  });

  it('13. TeacherClassSheet hides delete button on virtual current_lesson column lacking DB row', async () => {
    const todayStr = getHoChiMinhCalendarDateString();
    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'HSK-N27',
      classInfo: {
        id: 'HSK-N27',
        name: 'CT HSK4 T5-T7',
        teacher_code: 'GV-01',
        teacher_name: 'Cô Linh',
        schedule: 'Thứ 5 & Thứ 7 — 20:00–21:30',
        total_lessons: 40,
        current_lesson: 33,
        active: true,
      },
      students: [],
      sessions: [
        {
          id: 'HSK-N27-B32',
          classCode: 'HSK-N27',
          session_num: 32,
          sessionNum: 32,
          title: 'Buổi 32',
          session_title: 'Buổi 32',
          session_date: todayStr,
          status: 'taught',
          exercises: [],
        },
      ],
      attendance: [],
      homeworks: [],
    });
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: todayStr,
      month: todayStr.slice(0, 7),
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 0,
      items: [],
    });

    renderWithApp(
      <TeacherClassSheet
        classCode="HSK-N27"
        focusSessionNum={33}
        onOpenAssignPopup={vi.fn()}
        onOpenGradingPopup={vi.fn()}
        onRequestCourse={vi.fn()}
      />
    );

    await screen.findByTestId('sheet-select-session-btn-33');
    expect(screen.queryByTestId('sheet-session-completion-bar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sheet-select-session-btn-33'));
    expect(await screen.findByTestId('sheet-session-action-modal')).toBeInTheDocument();
    expect(screen.queryByTestId('sheet-delete-session-btn')).not.toBeInTheDocument();
  });

  it('14. SessionCoTeacherModal submits native_teacher/TA with replacesPrimaryCredit & proof URL', async () => {
    vi.spyOn(ktnApi, 'getTeacherColleagues').mockResolvedValue([
      { code: 'GV-NAT', name: 'Thầy Alex', email: 'alex@khongtunhi.com' },
      { code: 'GV-01', name: 'Cô Linh', email: 'linh.lam@khongtunhi.com' },
    ]);
    const addSpy = vi.spyOn(ktnApi, 'addSessionCoTeachers').mockResolvedValue({
      ok: true,
      assignments: [],
    });

    renderWithApp(
      <SessionCoTeacherModal
        open={true}
        classCode="YCT2-04"
        className="Lớp YCT 2"
        sessionNum={12}
        sessionDate="2026-12-11"
        existingProofUrl="https://cdn.example.com/proof.png"
        onClose={vi.fn()}
      />
    );

    await screen.findByTestId('co-teacher-modal');
    fireEvent.change(screen.getByTestId('co-teacher-role-select-0'), {
      target: { value: 'native_teacher' },
    });
    expect(await screen.findByTestId('co-teacher-replaces-primary-checkbox')).toBeChecked();
    await waitFor(() =>
      expect(screen.getByTestId('co-teacher-person-select-0').querySelectorAll('option').length).toBeGreaterThan(1)
    );
    fireEvent.change(screen.getByTestId('co-teacher-person-select-0'), {
      target: { value: 'alex@khongtunhi.com' },
    });
    expect(screen.getByTestId('co-teacher-submit-btn')).toHaveTextContent('Lưu phân công');
    fireEvent.click(screen.getByTestId('co-teacher-submit-btn'));

    await waitFor(() => {
      expect(addSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT2-04',
          sessionNum: 12,
          sessionDate: '2026-12-11',
          replacesPrimaryCredit: true,
          participants: [{ role: 'native_teacher', teacherEmail: 'alex@khongtunhi.com' }],
        })
      );
    });
  });

  it('14b. SessionCoTeacherModal renders direct-assigned & completed states and calendar hands off assigned native_teacher', async () => {
    vi.spyOn(ktnApi, 'getTeacherColleagues').mockResolvedValue([
      { code: 'GV-NAT', name: 'Thầy Alex', email: 'alex@khongtunhi.com' },
      { code: 'GV-TA', name: 'Cô Hà', email: 'ha@khongtunhi.com' },
    ]);

    const baseAssignment = {
      classCode: 'YCT2-04',
      className: 'Lớp YCT 2',
      sessionNum: 12,
      sessionDate: '2026-12-11',
      startTime: '19:30',
      endTime: '20:45',
      originalTeacherEmail: 'linh.lam@khongtunhi.com',
      originalTeacherName: 'Cô Linh',
      requestReason: '',
      requestedByEmail: 'linh.lam@khongtunhi.com',
      requestedAt: null,
      assignedByEmail: 'linh.lam@khongtunhi.com',
      assignedAt: null,
      meetingUrl: '',
      proofImageUrl: '',
      recordingUrl: '',
      completedAt: null,
      trialStudentName: '',
      trialLevelNote: '',
      notes: '',
      updatedAt: null,
    };

    const nativeAssignedItem = {
      ...baseAssignment,
      id: 'CT-ASSIGNED-1',
      assignmentType: 'native_teacher' as const,
      status: 'assigned' as const,
      assignedTeacherEmail: 'alex@khongtunhi.com',
      assignedTeacherName: 'Thầy Alex',
    };
    const taCompletedItem = {
      ...baseAssignment,
      id: 'CT-DONE-1',
      assignmentType: 'assistant' as const,
      status: 'completed' as const,
      assignedTeacherEmail: 'ha@khongtunhi.com',
      assignedTeacherName: 'Cô Hà',
    };

    renderWithApp(
      <SessionCoTeacherModal
        open={true}
        classCode="YCT2-04"
        className="Lớp YCT 2"
        sessionNum={12}
        sessionDate="2026-12-11"
        existingCoTeachers={[nativeAssignedItem, taCompletedItem]}
        onClose={vi.fn()}
      />
    );

    await screen.findByTestId('co-teacher-modal');
    const assignedRow = screen.getByTestId('existing-co-teacher-CT-ASSIGNED-1');
    expect(assignedRow).toHaveTextContent('Đã phân công');
    expect(screen.getByTestId('co-teacher-cancel-btn-CT-ASSIGNED-1')).toBeInTheDocument();

    const doneRow = screen.getByTestId('existing-co-teacher-CT-DONE-1');
    expect(doneRow).toHaveTextContent('✓ Đã dạy');
    expect(screen.queryByTestId('co-teacher-cancel-btn-CT-DONE-1')).not.toBeInTheDocument();

    // Homeroom calendar block is handed off immediately when outgoing native_teacher has status 'assigned'
    const baseBlocks: any[] = [
      {
        id: 'YCT2-04-2026-12-11-1930',
        classCode: 'YCT2-04',
        className: 'Lớp YCT 2',
        classItem: { id: 'YCT2-04', name: 'Lớp YCT 2' },
        dateStr: '2026-12-11',
        dayOfWeek: 5,
        startTime: '19:30',
        endTime: '20:45',
        startMinutes: 19 * 60 + 30,
        endMinutes: 20 * 60 + 45,
        sessionNum: 12,
        status: 'scheduled',
      },
    ];
    const merged = mergeTeachingAssignmentsIntoBlocks(
      baseBlocks,
      [
        {
          dateStr: '2026-12-11',
          dayOfWeek: 5,
          dayShortVi: 'T6',
          dayShortEn: 'Fri',
          dayNumLabel: '11/12',
          isToday: false,
        },
      ],
      [],
      [nativeAssignedItem]
    );
    expect(merged[0].isHandedOff).toBe(true);
    expect(merged[0].assignmentStatus).toBe('assigned');
  });

  it('15. GameHub displays Classroom Presentation Banner for teacher and hides student rank pill', () => {
    useAuthStore.setState({
      user: {
        id: 'GV-01',
        name: 'Cô Linh',
        email: 'linh.lam@khongtunhi.com',
        role: 'teacher',
      } as any,
    });
    renderWithApp(
      <GameHub
        onSelectGame={vi.fn()}
        selectedLevelId="hsk1"
        onSelectLevel={vi.fn()}
        arenaProfile={
          {
            mmr: 1000,
            totalArenaPoints: 0,
            rankTier: { id: 'bronze', nameVi: 'Đồng', emoji: '🥉' },
          } as any
        }
      />
    );
    expect(screen.getByTestId('teacher-games-presentation-banner')).toBeInTheDocument();
    expect(screen.getByTestId('teacher-games-open-radicals-btn')).toBeInTheDocument();
    expect(screen.getByTestId('teacher-games-open-flashcards-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('hub-arena-rank-pill')).not.toBeInTheDocument();
  });

  it('16. TeacherMonthlyAttendancePanel renders pending co-teaching approvals and 3 separated role columns', async () => {
    vi.spyOn(ktnApi, 'getAdminTeacherAttendanceSummary').mockResolvedValue({
      ok: true,
      month: '2026-12',
      generatedAt: '2026-12-11T10:00:00Z',
      kpi: {
        totalTeachers: 1,
        totalScheduledPastSessions: 1,
        totalCountedSessions: 3,
        totalMainTaught: 1,
        totalNativeTaught: 1,
        totalAssistantTaught: 1,
        totalPendingApprovals: 1,
        totalUncompletedExcluded: 0,
        totalPostponedExcluded: 0,
        teachersWithMissingConfirmations: 0,
      },
      items: [
        {
          teacherCode: 'GV-NAT',
          teacherEmail: 'alex@khongtunhi.com',
          teacherName: 'Thầy Alex',
          assignedClasses: ['YCT2-04'],
          scheduledTotalCount: 1,
          scheduledPastCount: 1,
          upcomingScheduledCount: 0,
          mainTaughtCount: 1,
          nativeTaughtCount: 1,
          assistantTaughtCount: 1,
          pendingApprovalCount: 1,
          completedCountedCount: 3,
          uncompletedExcludedCount: 0,
          postponedExcludedCount: 0,
          extraTaughtCount: 0,
          reconciliationStatus: 'complete',
          reconciliationLabel: 'Đã đủ',
          lastConfirmedAt: '2026-12-11T10:00:00Z',
        },
      ],
      sessionDetails: [],
      pendingApprovals: [
        {
          id: 'COTEACH-REQ-1',
          assignmentId: 'REQ-1',
          classCode: 'YCT2-04',
          className: 'YCT 2',
          teacherCode: 'GV-TA',
          teacherEmail: 'trogiang@khongtunhi.com',
          teacherName: 'Cô Hà',
          sessionNum: 12,
          sessionDate: '2026-12-11',
          startTime: '19:30',
          endTime: '20:45',
          sessionType: 'assistant',
          sessionStatus: 'pending_approval',
          isCountedForPayroll: false,
          countedValue: 0,
          exclusionReason: 'Chờ Quản lý duyệt',
          taughtAt: null,
          taughtByEmail: '',
          updatedBy: '',
          notes: 'Trợ giảng buổi bản ngữ',
          proofImageUrl: 'https://cdn.example.com/ta-proof.png',
        },
      ],
    });
    const reviewSpy = vi.spyOn(ktnApi, 'reviewTeachingAssignment').mockResolvedValue({
      ok: true,
      assignment: {} as any,
    });

    renderWithApp(<TeacherMonthlyAttendancePanel isDemoMode={false} />);

    expect(await screen.findByTestId('monthly-pending-approvals-card')).toBeInTheDocument();
    expect(screen.getByTestId('approve-co-teach-REQ-1')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('approve-co-teach-REQ-1'));

    await waitFor(() => {
      expect(reviewSpy).toHaveBeenCalledWith({
        assignmentId: 'REQ-1',
        decision: 'approve',
      });
    });
  });

  it('18. ClassScheduleModal (teacher role) edits independent weekly session rows and single-session exceptions/extra sessions', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const futureDate = getHoChiMinhCalendarDateString(Date.now() + 2 * 86400_000);
    const excDate = getHoChiMinhCalendarDateString(Date.now() + 5 * 86400_000);

    renderWithApp(
      <ClassScheduleModal
        open={true}
        mode="edit_schedule"
        role="teacher"
        classItem={{
          id: 'HSK-N07',
          name: 'HSK · Nhóm 7',
          teacher_code: 'GV-08',
          teacher_name: 'Cô Linh',
          teacher_email: 'linh.lam@khongtunhi.com',
          schedule: 'Thứ 3 & Thứ 5 — 20:00–21:00',
          total_lessons: 25,
          current_lesson: 5,
          active: true,
          scheduleConfig: {
            classCode: 'HSK-N07',
            daysOfWeek: [2, 4],
            startTime: '20:00',
            endTime: '21:00',
            timezone: 'Asia/Ho_Chi_Minh',
            effectiveFrom: '2026-11-14',
            effectiveUntil: null,
            mode: 'weekly',
            scheduleMode: 'weekly',
            customSessions: [],
            exceptions: [],
            meetingUrl: 'https://zoom.us/j/123456',
            status: 'confirmed',
          },
        }}
        onClose={vi.fn()}
        onSaveClassAndSchedule={onSave}
      />
    );

    // Opens on Weekly Schedule tab with flexible policy notice, Buổi 1 & Buổi 2; admin-only controls remain hidden
    expect(screen.getByTestId('teacher-schedule-tabs')).toBeInTheDocument();
    expect(screen.getByTestId('teacher-weekly-flexible-notice')).toBeInTheDocument();
    expect(screen.getByTestId('teacher-weekly-schedule-editor')).toBeInTheDocument();
    expect(screen.getByTestId('teacher-weekly-row-0')).toBeInTheDocument();
    expect(screen.getByTestId('teacher-weekly-row-1')).toBeInTheDocument();
    expect(screen.getByTestId('schedule-live-summary')).toHaveTextContent(
      'Lớp HSK-N07 — Thứ 3 & Thứ 5 — 20:00–21:00'
    );
    expect(screen.queryByTestId('schedule-day-btn-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('schedule-status-select')).not.toBeInTheDocument();
    expect(screen.queryByTestId('schedule-mode-select')).not.toBeInTheDocument();
    expect(screen.queryByTestId('schedule-start-time-input')).not.toBeInTheDocument();
    expect(screen.queryByTestId('schedule-meeting-url-input')).not.toBeInTheDocument();

    // Edit Buổi 1 to Thứ 2 (18:00–19:30) and Buổi 2 end time to 21:30
    fireEvent.change(screen.getByTestId('teacher-weekly-day-0'), { target: { value: '1' } });
    fireEvent.change(screen.getByTestId('teacher-weekly-start-0'), { target: { value: '18:00' } });
    expect((screen.getByTestId('teacher-weekly-end-0') as HTMLInputElement).value).toBe('19:00');
    fireEvent.change(screen.getByTestId('teacher-weekly-end-0'), { target: { value: '19:30' } });
    fireEvent.change(screen.getByTestId('teacher-weekly-end-1'), { target: { value: '21:30' } });

    expect(screen.getByTestId('schedule-live-summary')).toHaveTextContent(
      'Lớp HSK-N07 — T2 (18:00–19:30) · T5 (20:00–21:30)'
    );

    // Switch to Single Session tab
    fireEvent.click(screen.getByTestId('teacher-tab-single'));
    expect(screen.getByTestId('teacher-current-weekly-summary')).toHaveTextContent(
      'T2 (18:00–19:30) · T5 (20:00–21:30)'
    );

    // Add 1 rescheduled session exception
    fireEvent.change(screen.getByTestId('exception-date-input'), {
      target: { value: excDate },
    });
    fireEvent.change(screen.getByTestId('exception-type-select'), {
      target: { value: 'rescheduled' },
    });
    fireEvent.change(screen.getByTestId('exception-new-start-input'), {
      target: { value: '18:30' },
    });
    fireEvent.change(screen.getByTestId('exception-new-end-input'), {
      target: { value: '19:30' },
    });
    fireEvent.change(screen.getByTestId('exception-note-input'), {
      target: { value: 'Đẩy sớm 1 buổi' },
    });
    fireEvent.click(screen.getByTestId('add-exception-btn'));
    expect(screen.getByTestId('schedule-exceptions-list')).toHaveTextContent('Đẩy sớm 1 buổi');

    // Add 1 extra one-off session
    fireEvent.change(screen.getByTestId('extra-session-date-input'), {
      target: { value: futureDate },
    });
    fireEvent.change(screen.getByTestId('extra-session-start-input'), {
      target: { value: '09:00' },
    });
    fireEvent.change(screen.getByTestId('extra-session-end-input'), {
      target: { value: '10:30' },
    });
    fireEvent.change(screen.getByTestId('extra-session-title-input'), {
      target: { value: 'Phụ đạo cuối tuần' },
    });
    fireEvent.click(screen.getByTestId('add-extra-session-btn'));
    expect(screen.getByTestId('extra-sessions-list')).toHaveTextContent('Phụ đạo cuối tuần');
    expect(screen.getByTestId('schedule-upcoming-preview')).toHaveTextContent('Phụ đạo cuối tuần');

    // Click Save -> saves directly without 1-time lock confirmation box ("Lỏng lịch, chặt công")
    fireEvent.click(screen.getByTestId('save-class-schedule-btn'));
    expect(screen.queryByTestId('teacher-weekly-confirm-box')).not.toBeInTheDocument();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const submitted = onSave.mock.calls[0][0];
    expect(submitted.schedulePayload.teacherWeeklyUpdate).toBe(true);
    expect(submitted.schedulePayload.daysOfWeek).toEqual([1, 4]);
    expect(submitted.schedulePayload.scheduleSlots).toEqual([
      { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' },
      { dayOfWeek: 4, startTime: '20:00', endTime: '21:30' },
    ]);
    expect(submitted.schedulePayload.startTime).toBe('18:00');
    expect(submitted.schedulePayload.endTime).toBe('19:30');
    expect(submitted.schedulePayload.mode).toBe('weekly');
    expect(submitted.schedulePayload.meetingUrl).toBe('https://zoom.us/j/123456');
    expect(submitted.schedulePayload.exceptions).toHaveLength(1);
    expect(submitted.schedulePayload.customSessions).toEqual([
      {
        date: futureDate,
        startTime: '09:00',
        endTime: '10:30',
        title: 'Phụ đạo cuối tuần',
      },
    ]);
  });

  it('18b. ClassScheduleModal (teacher role) defaults unscheduled class to 1 row (Buổi 1), adds Buổi 2 with smart weekday pairing, and blocks invalid end <= start times', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderWithApp(
      <ClassScheduleModal
        open={true}
        mode="edit_schedule"
        role="teacher"
        classItem={{
          id: 'HSK-NEW',
          name: 'HSK · Lớp mới',
          teacher_code: 'GV-08',
          teacher_name: 'Cô Linh',
          teacher_email: 'linh.lam@khongtunhi.com',
          schedule: 'Chưa có lịch học chính thức',
          total_lessons: 24,
          current_lesson: 0,
          active: true,
          scheduleStatus: 'unconfirmed',
          scheduleConfig: null,
        }}
        onClose={vi.fn()}
        onSaveClassAndSchedule={onSave}
      />
    );

    // Defaults to 1 row (Buổi 1) with no delete button on single row
    expect(screen.getByTestId('teacher-weekly-row-0')).toBeInTheDocument();
    expect(screen.queryByTestId('teacher-weekly-row-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('teacher-weekly-remove-0')).not.toBeInTheDocument();
    expect(screen.getByTestId('teacher-weekly-add-row-btn')).toHaveTextContent('Thêm buổi 2');

    // Set Buổi 1 to Thứ 2, 18:00 (auto-shifts end to 19:00)
    fireEvent.change(screen.getByTestId('teacher-weekly-day-0'), { target: { value: '1' } });
    fireEvent.change(screen.getByTestId('teacher-weekly-start-0'), { target: { value: '18:00' } });
    expect((screen.getByTestId('teacher-weekly-end-0') as HTMLInputElement).value).toBe('19:00');

    // Click "+ Thêm buổi 2" -> smartly preselects Thứ 5 ('4') & copies 18:00–19:00
    fireEvent.click(screen.getByTestId('teacher-weekly-add-row-btn'));
    expect(screen.getByTestId('teacher-weekly-row-1')).toBeInTheDocument();
    expect((screen.getByTestId('teacher-weekly-day-1') as HTMLSelectElement).value).toBe('4');
    expect(screen.getByTestId('teacher-weekly-remove-1')).toBeInTheDocument();
    expect(screen.getByTestId('teacher-weekly-add-row-btn')).toHaveTextContent('Thêm buổi 3');

    // Invalid time range (endTime <= startTime) blocks submission with inline error
    fireEvent.change(screen.getByTestId('teacher-weekly-end-1'), { target: { value: '17:30' } });
    fireEvent.click(screen.getByTestId('save-class-schedule-btn'));
    expect(await screen.findByTestId('schedule-modal-error')).toHaveTextContent(
      'Giờ kết thúc phải sau giờ bắt đầu'
    );
    expect(onSave).not.toHaveBeenCalled();

    // Remove Buổi 2 -> returns to 1 row & hides delete button; Save succeeds cleanly
    fireEvent.click(screen.getByTestId('teacher-weekly-remove-1'));
    expect(screen.queryByTestId('teacher-weekly-row-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('teacher-weekly-remove-0')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('save-class-schedule-btn'));
    expect(screen.queryByTestId('teacher-weekly-confirm-box')).not.toBeInTheDocument();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].schedulePayload.teacherWeeklyUpdate).toBe(true);
    expect(onSave.mock.calls[0][0].schedulePayload.daysOfWeek).toEqual([1]);
    expect(onSave.mock.calls[0][0].schedulePayload.scheduleSlots).toEqual([
      { dayOfWeek: 1, startTime: '18:00', endTime: '19:00' },
    ]);
    expect(onSave.mock.calls[0][0].schedulePayload.status).toBe('confirmed');
  });

  it('18c. ClassScheduleModal (teacher role) keeps Tab 1 flexible even when legacy teacherWeeklyLocked=true, notifies admin, and saves single-session edits cleanly', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const futureDate = getHoChiMinhCalendarDateString(Date.now() + 3 * 86400_000);

    renderWithApp(
      <ClassScheduleModal
        open={true}
        mode="edit_schedule"
        role="teacher"
        classItem={{
          id: 'HSK-LOCKED',
          name: 'HSK · Đã chốt lịch',
          teacher_code: 'GV-08',
          teacher_name: 'Cô Linh',
          teacher_email: 'linh.lam@khongtunhi.com',
          schedule: 'T2 (18:00–19:30) · T5 (20:00–21:30)',
          total_lessons: 25,
          current_lesson: 5,
          active: true,
          scheduleConfig: {
            classCode: 'HSK-LOCKED',
            daysOfWeek: [1, 4],
            startTime: '18:00',
            endTime: '19:30',
            scheduleSlots: [
              { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' },
              { dayOfWeek: 4, startTime: '20:00', endTime: '21:30' },
            ],
            timezone: 'Asia/Ho_Chi_Minh',
            effectiveFrom: '2026-11-14',
            effectiveUntil: null,
            mode: 'weekly',
            scheduleMode: 'weekly',
            customSessions: [],
            exceptions: [],
            teacherWeeklyLocked: true,
            teacherWeeklyLockedAt: '2026-12-14T03:00:00.000Z',
            status: 'confirmed',
          },
        }}
        onClose={vi.fn()}
        onSaveClassAndSchedule={onSave}
      />
    );

    // Flexible policy ("Lỏng lịch, chặt công"): Tab 1 stays editable with clear notice
    expect(screen.queryByTestId('teacher-weekly-locked-view')).not.toBeInTheDocument();
    expect(screen.getByTestId('teacher-weekly-flexible-notice')).toBeInTheDocument();
    expect(screen.getByTestId('teacher-weekly-day-0')).toBeInTheDocument();

    // Switch to Tab 2 -> summary shows current weekly slots & adding extra session saves with teacherWeeklyUpdate=false
    fireEvent.click(screen.getByTestId('teacher-tab-single'));
    expect(screen.getByTestId('exception-date-input')).toBeInTheDocument();
    expect(screen.getByTestId('teacher-current-weekly-summary')).toHaveTextContent(
      'T2 (18:00–19:30) · T5 (20:00–21:30)'
    );

    fireEvent.change(screen.getByTestId('extra-session-date-input'), {
      target: { value: futureDate },
    });
    fireEvent.change(screen.getByTestId('extra-session-title-input'), {
      target: { value: 'Học bù thứ 7' },
    });
    fireEvent.click(screen.getByTestId('add-extra-session-btn'));

    fireEvent.click(screen.getByTestId('save-class-schedule-btn'));
    expect(screen.queryByTestId('teacher-weekly-confirm-box')).not.toBeInTheDocument();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].schedulePayload.teacherWeeklyUpdate).toBe(false);
    expect(onSave.mock.calls[0][0].schedulePayload.customSessions).toHaveLength(1);
  });

  it('18d. ClassScheduleModal (admin role) uses flexible per-session weekly rows, edits repeatedly in 1 click without lock/limit copy, and keeps editing when teacherWeeklyLocked=true', async () => {
    const onSaveNew = vi.fn().mockResolvedValue(undefined);
    const { unmount } = renderWithApp(
      <ClassScheduleModal
        open={true}
        mode="edit_schedule"
        role="admin"
        classItem={{
          id: 'HSK-ADM-1',
          name: 'HSK · Lớp Quản Lý Cài',
          teacher_code: 'GV-08',
          teacher_name: 'Cô Linh',
          teacher_email: 'linh.lam@khongtunhi.com',
          schedule: 'Chưa có lịch học chính thức',
          total_lessons: 25,
          current_lesson: 0,
          active: true,
          scheduleStatus: 'unconfirmed',
          scheduleConfig: null,
        }}
        teachers={[]}
        onClose={vi.fn()}
        onSaveClassAndSchedule={onSaveNew}
      />
    );

    // Starts on Tab 1 with 1 default row, no teacher 1-time lock notice, and no "không giới hạn" copy in weekly editor
    expect(screen.getByTestId('admin-schedule-tabs')).toBeInTheDocument();
    expect(screen.getByTestId('admin-weekly-row-0')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-weekly-row-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('admin-weekly-add-row-btn')).toHaveTextContent('Thêm buổi 2');
    expect(screen.queryByTestId('teacher-weekly-onetime-notice')).not.toBeInTheDocument();
    expect(screen.getByTestId('admin-weekly-schedule-editor').textContent?.toLowerCase()).not.toContain(
      'không giới hạn'
    );

    // Set Buổi 1 (Thứ 2: 18:00-19:30) -> auto-confirms status -> Add Buổi 2 (auto Thứ 5: 20:00-21:30)
    fireEvent.change(screen.getByTestId('admin-weekly-day-0'), { target: { value: '1' } });
    expect((screen.getByTestId('schedule-status-select') as HTMLSelectElement).value).toBe('confirmed');
    fireEvent.change(screen.getByTestId('admin-weekly-start-0'), { target: { value: '18:00' } });
    fireEvent.change(screen.getByTestId('admin-weekly-end-0'), { target: { value: '19:30' } });

    fireEvent.click(screen.getByTestId('admin-weekly-add-row-btn'));
    expect(screen.getByTestId('admin-weekly-row-1')).toBeInTheDocument();
    expect((screen.getByTestId('admin-weekly-day-1') as HTMLSelectElement).value).toBe('4');
    fireEvent.change(screen.getByTestId('admin-weekly-start-1'), { target: { value: '20:00' } });
    fireEvent.change(screen.getByTestId('admin-weekly-end-1'), { target: { value: '21:30' } });

    expect(screen.getByTestId('schedule-live-summary')).toHaveTextContent(
      'Lớp HSK-ADM-1 — T2 (18:00–19:30) · T5 (20:00–21:30)'
    );

    // Save submits immediately in 1 click without lock confirm box
    fireEvent.click(screen.getByTestId('save-class-schedule-btn'));
    expect(screen.queryByTestId('teacher-weekly-confirm-box')).not.toBeInTheDocument();
    await waitFor(() => expect(onSaveNew).toHaveBeenCalledTimes(1));
    expect(onSaveNew.mock.calls[0][0].schedulePayload.teacherWeeklyUpdate).toBeUndefined();
    expect(onSaveNew.mock.calls[0][0].schedulePayload.daysOfWeek).toEqual([1, 4]);
    expect(onSaveNew.mock.calls[0][0].schedulePayload.scheduleSlots).toEqual([
      { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' },
      { dayOfWeek: 4, startTime: '20:00', endTime: '21:30' },
    ]);

    // Tab 2 shows exception editor & summary bar
    fireEvent.click(screen.getByTestId('admin-tab-single'));
    expect(screen.getByTestId('exception-date-input')).toBeInTheDocument();
    expect(screen.getByTestId('admin-current-weekly-summary')).toHaveTextContent(
      'T2 (18:00–19:30) · T5 (20:00–21:30)'
    );
    unmount();

    // Even when teacherWeeklyLocked === true, Admin still opens Tab 1 editable + sees unlock strip + saves in 1 click
    const onSaveLocked = vi.fn().mockResolvedValue(undefined);
    renderWithApp(
      <ClassScheduleModal
        open={true}
        mode="edit_schedule"
        role="admin"
        classItem={{
          id: 'HSK-ADM-LOCKED',
          name: 'HSK · Lớp Đã Khóa GV',
          teacher_code: 'GV-08',
          teacher_name: 'Cô Linh',
          teacher_email: 'linh.lam@khongtunhi.com',
          schedule: 'T2 (18:00–19:30) · T5 (20:00–21:30)',
          total_lessons: 25,
          current_lesson: 5,
          active: true,
          scheduleConfig: {
            classCode: 'HSK-ADM-LOCKED',
            daysOfWeek: [1, 4],
            startTime: '18:00',
            endTime: '19:30',
            scheduleSlots: [
              { dayOfWeek: 1, startTime: '18:00', endTime: '19:30' },
              { dayOfWeek: 4, startTime: '20:00', endTime: '21:30' },
            ],
            timezone: 'Asia/Ho_Chi_Minh',
            effectiveFrom: '2026-11-14',
            effectiveUntil: null,
            mode: 'weekly',
            scheduleMode: 'weekly',
            customSessions: [],
            exceptions: [],
            teacherWeeklyLocked: true,
            status: 'confirmed',
          },
        }}
        teachers={[]}
        onClose={vi.fn()}
        onSaveClassAndSchedule={onSaveLocked}
      />
    );

    expect(screen.queryByTestId('teacher-weekly-locked-view')).not.toBeInTheDocument();
    expect(screen.getByTestId('admin-weekly-schedule-editor')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-teacher-weekly-lock-strip')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('admin-weekly-day-1'), { target: { value: '5' } });
    fireEvent.click(screen.getByTestId('save-class-schedule-btn'));
    expect(screen.queryByTestId('teacher-weekly-confirm-box')).not.toBeInTheDocument();
    await waitFor(() => expect(onSaveLocked).toHaveBeenCalledTimes(1));
    expect(onSaveLocked.mock.calls[0][0].schedulePayload.daysOfWeek).toEqual([1, 5]);
  });

  it('19. computeWeekCalendarBlocks renders weekly recurring blocks AND extra customSessions in the same week', () => {
    const nowMs = Date.parse('2026-12-09T10:00:00+07:00');
    const weekDays = getVnWeekDays(0, nowMs);
    const satDate = weekDays.find((d) => d.dayOfWeek === 6)!.dateStr;
    const tueDate = weekDays.find((d) => d.dayOfWeek === 2)!.dateStr;
    const thuDate = weekDays.find((d) => d.dayOfWeek === 4)!.dateStr;

    const cls: any = {
      id: 'HSK-N07',
      name: 'HSK · Nhóm 7',
      current_lesson: 10,
      scheduleConfig: {
        classCode: 'HSK-N07',
        daysOfWeek: [2, 4],
        startTime: '20:00',
        endTime: '21:00',
        timezone: 'Asia/Ho_Chi_Minh',
        effectiveFrom: '2026-11-01',
        effectiveUntil: null,
        mode: 'weekly',
        customSessions: [
          {
            date: satDate,
            startTime: '09:00',
            endTime: '10:30',
            title: 'Ôn tập cuối tuần',
          },
        ],
        exceptions: [],
        status: 'confirmed',
      },
    };

    const blocks = computeWeekCalendarBlocks([cls], weekDays, {}, nowMs);
    const dates = blocks.map((b) => b.dateStr);
    expect(dates).toContain(tueDate);
    expect(dates).toContain(thuDate);
    expect(dates).toContain(satDate);
    const satBlock = blocks.find((b) => b.dateStr === satDate);
    expect(satBlock?.startTime).toBe('09:00');
    expect(satBlock?.note).toBe('Ôn tập cuối tuần');
  });

  it('20. CalendarDatePicker (1-click DD/MM/YYYY) & ScrollTimePicker (24h auto-shift End Time) work smoothly inside ClassScheduleModal', () => {
    const todayYmd = getHoChiMinhCalendarDateString(Date.now());
    const targetDayYmd = `${todayYmd.slice(0, 8)}18`;
    const expectedDisplay = `18/${todayYmd.slice(5, 7)}/${todayYmd.slice(0, 4)}`;

    renderWithApp(
      <ClassScheduleModal
        open={true}
        mode="edit_schedule"
        role="teacher"
        classItem={{
          id: 'HSK-N07',
          name: 'HSK · Nhóm 7',
          teacher_code: 'GV-08',
          teacher_name: 'Cô Linh',
          teacher_email: 'linh.lam@khongtunhi.com',
          schedule: 'Thứ 3 & Thứ 5 — 20:00–21:00',
          total_lessons: 25,
          current_lesson: 5,
          active: true,
          scheduleConfig: {
            classCode: 'HSK-N07',
            daysOfWeek: [2, 4],
            startTime: '20:00',
            endTime: '21:00',
            timezone: 'Asia/Ho_Chi_Minh',
            effectiveFrom: '2026-11-14',
            effectiveUntil: null,
            mode: 'weekly',
            scheduleMode: 'weekly',
            customSessions: [],
            exceptions: [],
            status: 'confirmed',
          },
        }}
        onClose={vi.fn()}
        onSaveClassAndSchedule={vi.fn()}
      />
    );

    // Switch to Single Session tab, then test pickers
    fireEvent.click(screen.getByTestId('teacher-tab-single'));

    // 1. Click date picker button -> opens month grid -> 1-click day picks & closes with DD/MM/YYYY
    fireEvent.click(screen.getByTestId('extra-session-date-input-btn'));
    expect(screen.getByTestId('extra-session-date-input-popover')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId(`cal-day-${targetDayYmd}`));
    expect(screen.queryByTestId('extra-session-date-input-popover')).not.toBeInTheDocument();
    expect(screen.getByTestId('extra-session-date-input-btn')).toHaveTextContent(expectedDisplay);

    // 2. Click start time picker button -> pick hour 18 & min 30 -> auto-shifts end time to 19:30 (+60m class duration)
    fireEvent.click(screen.getByTestId('extra-session-start-input-btn'));
    expect(screen.getByTestId('extra-session-start-input-popover')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('time-hour-18'));
    fireEvent.click(screen.getByTestId('time-min-30'));
    fireEvent.click(screen.getByTestId('time-picker-done-btn'));

    expect(screen.queryByTestId('extra-session-start-input-popover')).not.toBeInTheDocument();
    expect(screen.getByTestId('extra-session-start-input-btn')).toHaveTextContent('18:30');
    expect(screen.getByTestId('extra-session-end-input-btn')).toHaveTextContent('19:30');
  });

  it('21. SessionCoTeacherModal supports typing search without diacritics, removes duplicate photo upload, shows 1-line reminder & submits without proof URL', async () => {
    vi.spyOn(ktnApi, 'getTeacherColleagues').mockResolvedValue([
      { code: 'GV-NAT', name: 'Thầy Alex', email: 'alex@khongtunhi.com' },
      { code: 'GV-01', name: 'Cô Lâm Mỹ Linh', email: 'linh.lam@khongtunhi.com' },
      { code: 'GV-02', name: 'Thầy Minh Bảo', email: 'bao.minh@khongtunhi.com' },
    ]);
    const addSpy = vi.spyOn(ktnApi, 'addSessionCoTeachers').mockResolvedValue({
      ok: true,
      assignments: [],
    });

    renderWithApp(
      <SessionCoTeacherModal
        open={true}
        classCode="HSK-N07"
        className="HSK Nhóm 7"
        sessionNum={8}
        sessionDate="2026-12-12"
        onClose={vi.fn()}
      />
    );

    await screen.findByTestId('co-teacher-modal');

    // Duplicate proof/video inputs must NOT exist inside SessionCoTeacherModal
    expect(screen.queryByTestId('co-teacher-proof-file-input')).not.toBeInTheDocument();
    expect(screen.queryByTestId('co-teacher-recording-input')).not.toBeInTheDocument();
    expect(screen.getByTestId('co-teacher-photo-reminder')).toHaveTextContent(
      'đầy đủ các thành viên (bạn, GV bản ngữ, trợ giảng, học sinh)'
    );

    // Role button toggle + accent-insensitive search typing
    fireEvent.click(screen.getByTestId('co-teacher-role-btn-0-native_teacher'));
    const searchInput = screen.getByTestId('co-teacher-search-input-0');
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: 'lam my' } });

    const dropdown = await screen.findByTestId('co-teacher-dropdown-0');
    expect(dropdown).toHaveTextContent('Cô Lâm Mỹ Linh');
    expect(dropdown).not.toHaveTextContent('Thầy Minh Bảo');

    fireEvent.mouseDown(screen.getByTestId('co-teacher-option-0-GV-01'));
    expect(screen.queryByTestId('co-teacher-dropdown-0')).not.toBeInTheDocument();
    expect((searchInput as HTMLInputElement).value).toBe('Cô Lâm Mỹ Linh (GV-01)');

    // Submits cleanly without any photo attached in this modal
    fireEvent.click(screen.getByTestId('co-teacher-submit-btn'));
    await waitFor(() => {
      expect(addSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'HSK-N07',
          sessionNum: 8,
          sessionDate: '2026-12-12',
          participants: [{ role: 'native_teacher', teacherEmail: 'linh.lam@khongtunhi.com' }],
        })
      );
    });
  });

  it('22. TeacherCompletionProofModal shows concise 1-line co-teacher full-member photo reminder', () => {
    renderWithApp(
      <TeacherCompletionProofModal
        open={true}
        target={{
          title: 'HSK-N07 · Buổi 8',
          classCode: 'HSK-N07',
          sessionNum: 8,
          initialSessionDate: '2026-12-12',
        }}
        onClose={vi.fn()}
        onSubmit={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(screen.getByTestId('completion-proof-coteacher-hint')).toHaveTextContent(
      'đầy đủ các thành viên (bạn, GV bản ngữ, trợ giảng, học sinh)'
    );
  });

  it('23. computeWeekCalendarBlocks advances sequentially across Week 1 and Week 2 from webStartDate anchor, and WebStartAnchorModal uses DD/MM/YYYY CalendarDatePicker + preview', () => {
    const week1NowMs = Date.parse('2026-12-10T10:00:00+07:00');
    const week2NowMs = Date.parse('2026-12-15T10:00:00+07:00');
    const week1Days = getVnWeekDays(0, week1NowMs);
    const week2Days = getVnWeekDays(0, week2NowMs);
    const cls: any = {
      id: 'HSK-N27',
      name: 'CT HSK4 T5-T7',
      current_lesson: 32,
      scheduleConfig: {
        classCode: 'HSK-N27',
        daysOfWeek: [4, 6], // T5 & T7
        startTime: '20:00',
        endTime: '21:30',
        timezone: 'Asia/Ho_Chi_Minh',
        effectiveFrom: '2026-10-01',
        effectiveUntil: null,
        mode: 'weekly',
        customSessions: [],
        exceptions: [],
        status: 'confirmed',
        webStartDate: '2026-12-10',
        webStartSessionNum: 32,
      },
    };

    const week1Blocks = computeWeekCalendarBlocks([cls], week1Days, {}, week1NowMs);
    expect(week1Blocks.find((b) => b.dateStr === '2026-12-10')?.sessionNum).toBe(32);
    expect(week1Blocks.find((b) => b.dateStr === '2026-12-12')?.sessionNum).toBe(33);

    // Week 2 continues seamlessly at 34 & 35 (instead of resetting back to 32!)
    const week2Blocks = computeWeekCalendarBlocks([cls], week2Days, {}, week2NowMs);
    expect(week2Blocks.find((b) => b.dateStr === '2026-12-17')?.sessionNum).toBe(34);
    expect(week2Blocks.find((b) => b.dateStr === '2026-12-19')?.sessionNum).toBe(35);

    // WebStartAnchorModal defaults to 10/12/2026 DD/MM/YYYY button and displays sequential preview
    renderWithApp(
      <WebStartAnchorModal
        open={true}
        classCode="HSK-N27"
        className="CT HSK4 T5-T7"
        scheduleConfig={cls.scheduleConfig}
        initialSessionNum={32}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId('web-start-date-input-btn')).toHaveTextContent('10/12/2026');
    expect(screen.getByTestId('web-start-anchor-preview')).toHaveTextContent(
      '10/12/2026 (Buổi 32) → 12/12/2026 (Buổi 33) → 17/12/2026 (Buổi 34)'
    );
  });

  it('24. Enforces future-date guard & same-day multi-shift checkbox in ProofModal, date-picker & conditional Me(TA) in CoTeacherModal, and non-backfilling ClassSheet dates', async () => {
    const todayIso = getHoChiMinhCalendarDateString(Date.now());
    const dateMap = computeClassSheetSessionDates({
      sessionNumbers: [7, 8, 9, 10],
      dbSessions: [
        { session_num: 7, session_date: '2026-12-10', status: 'taught' },
        { session_num: 8, session_date: '2026-12-15', status: 'taught' },
      ],
      scheduleConfig: {
        classCode: 'LO2-N04',
        daysOfWeek: [2, 4],
        startTime: '19:00',
        endTime: '20:00',
        timezone: 'Asia/Ho_Chi_Minh',
        effectiveFrom: '2026-12-01',
        effectiveUntil: null,
        mode: 'weekly',
        customSessions: [],
        exceptions: [],
        status: 'confirmed',
        webStartDate: '2026-12-10',
        webStartSessionNum: 7,
      },
      vnToday: '2026-12-16',
    });
    expect(dateMap.get(7)).toBe('2026-12-10');
    expect(dateMap.get(8)).toBe('2026-12-15');
    expect(dateMap.get(9)).toBe('2026-12-17');
    expect(dateMap.get(10)).toBe('2026-12-22');

    const submitSpy = vi.fn().mockResolvedValue(undefined);
    const { rerender } = renderWithApp(
      <TeacherCompletionProofModal
        open={true}
        target={{
          title: 'LO2-N04 — Buổi 9',
          classCode: 'LO2-N04',
          sessionNum: 9,
          initialSessionDate: '2099-12-25',
          allowEditDate: true,
        }}
        onClose={vi.fn()}
        onSubmit={submitSpy}
      />
    );
    expect(screen.getByTestId('completion-proof-future-date-warning')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('completion-proof-submit-btn'));
    expect(submitSpy).not.toHaveBeenCalled();

    rerender(
      <TeacherCompletionProofModal
        open={true}
        target={{
          title: 'LO2-N04 — Buổi 10',
          classCode: 'LO2-N04',
          sessionNum: 10,
          initialSessionDate: todayIso,
          allowEditDate: true,
          initialProofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/ok.jpg',
          existingSessions: [
            { session_num: 9, session_date: todayIso, status: 'taught' },
          ],
        }}
        onClose={vi.fn()}
        onSubmit={submitSpy}
      />
    );
    const multiBox = await screen.findByTestId('same-day-multi-shift-confirm-checkbox');
    fireEvent.click(screen.getByTestId('completion-proof-submit-btn'));
    expect(submitSpy).not.toHaveBeenCalled();
    fireEvent.click(multiBox);
    fireEvent.click(screen.getByTestId('completion-proof-submit-btn'));
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(1);
    });

    vi.spyOn(ktnApi, 'getTeacherColleagues').mockResolvedValue([
      { code: 'GV-01', name: 'Cô Lâm Mỹ Linh', email: 'linh.lam@khongtunhi.com' },
      { code: 'GV-NAT', name: 'Teacher Alex', email: 'native@khongtunhi.com' },
    ]);
    useAuthStore.setState({
      user: {
        role: 'teacher',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Linh',
        teacherCode: 'GV-01',
      } as any,
    });
    renderWithApp(
      <SessionCoTeacherModal
        open={true}
        classCode="LO2-N04"
        sessionNum={8}
        sessionDate="2026-12-15"
        sessionStatus="taught"
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId('co-teacher-date-input-btn')).toHaveTextContent('15/12/2026');
    expect(screen.getByTestId('co-teacher-taught-date-warning')).toBeInTheDocument();
    // Solo assistant cannot pick Me; add native teacher first -> Me (TA) appears
    expect(screen.queryByTestId('co-teacher-pick-self-0')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('co-teacher-add-row-btn'));
    fireEvent.click(screen.getByTestId('co-teacher-role-btn-1-native_teacher'));
    const search1 = await screen.findByTestId('co-teacher-search-input-1');
    fireEvent.focus(search1);
    fireEvent.mouseDown(await screen.findByTestId('co-teacher-option-1-GV-NAT'));
    expect(await screen.findByTestId('co-teacher-pick-self-0')).toBeInTheDocument();
  });

  it('25. Shows past-month warning inside TeacherCompletionProofModal and renders extra/2nd-shift taught DB sessions on week calendar', () => {
    const submitSpy = vi.fn().mockResolvedValue(undefined);
    renderWithApp(
      <TeacherCompletionProofModal
        open={true}
        target={{
          title: 'LO2-N04 — Buổi 7',
          classCode: 'LO2-N04',
          sessionNum: 7,
          initialSessionDate: '2025-11-26',
          allowEditDate: true,
          initialProofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/homeworks/demo/ok.jpg',
        }}
        onClose={vi.fn()}
        onSubmit={submitSpy}
      />
    );
    expect(screen.getByTestId('completion-proof-past-month-warning')).toBeInTheDocument();

    const nowMs = Date.parse('2026-12-10T10:00:00+07:00');
    const weekDays = getVnWeekDays(0, nowMs);
    const cls: any = {
      id: 'HSK-N27',
      name: 'CT HSK4',
      current_lesson: 34,
      scheduleConfig: {
        classCode: 'HSK-N27',
        daysOfWeek: [4, 6],
        startTime: '20:00',
        endTime: '21:30',
        timezone: 'Asia/Ho_Chi_Minh',
        effectiveFrom: '2026-10-01',
        effectiveUntil: null,
        mode: 'weekly',
        customSessions: [],
        exceptions: [],
        status: 'confirmed',
        webStartDate: '2026-12-10',
        webStartSessionNum: 32,
      },
    };
    const blocks = computeWeekCalendarBlocks(
      [cls],
      weekDays,
      {
        'HSK-N27': [
          { class_code: 'HSK-N27', session_num: 32, session_date: '2026-12-10', status: 'taught' } as any,
          { class_code: 'HSK-N27', session_num: 33, session_date: '2026-12-10', status: 'taught' } as any,
          { class_code: 'HSK-N27', session_num: 34, session_date: '2026-12-08', status: 'taught' } as any,
        ],
      },
      nowMs
    );
    const taughtBlocks = blocks.filter((b) => b.status === 'taught');
    expect(taughtBlocks.map((b) => b.sessionNum).sort((a, b) => a - b)).toEqual([32, 33, 34]);
  });

  it('26. Supports 2+ shifts on the same weekday (non-overlapping & back-to-back), blocks overlapping same-day shifts, hydrates both rows, and supports per-shift exceptions on Tab 2', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { unmount } = renderWithApp(
      <ClassScheduleModal
        open={true}
        mode="edit_schedule"
        role="teacher"
        classItem={{
          id: 'LO7-N04',
          name: 'Lớp LO7-N04',
          teacher_code: 'GV-075',
          teacher_name: 'Cô 075',
          teacher_email: 'gv075@khongtunhi.com',
          schedule: 'Thứ 7 — 18:00–20:00',
          total_lessons: 25,
          current_lesson: 13,
          active: true,
          scheduleConfig: {
            classCode: 'LO7-N04',
            daysOfWeek: [6],
            startTime: '18:00',
            endTime: '20:00',
            scheduleSlots: [{ dayOfWeek: 6, startTime: '18:00', endTime: '20:00' }],
            timezone: 'Asia/Ho_Chi_Minh',
            effectiveFrom: '2026-10-01',
            effectiveUntil: null,
            mode: 'weekly',
            scheduleMode: 'weekly',
            customSessions: [],
            exceptions: [],
            status: 'confirmed',
          },
        }}
        onClose={vi.fn()}
        onSaveClassAndSchedule={onSave}
      />
    );

    // Add 2nd shift -> smart pairing preselects Tuesday ('2'), then user selects Saturday ('6')
    fireEvent.click(screen.getByTestId('teacher-weekly-add-row-btn'));
    const day1Select = screen.getByTestId('teacher-weekly-day-1') as HTMLSelectElement;
    const satOpt = Array.from(day1Select.options).find((o) => o.value === '6');
    expect(satOpt?.disabled).toBe(false);
    expect(satOpt?.textContent).toContain('đã có 1 ca');

    // Selecting Saturday auto-nudges overlapping 18:00-20:00 -> back-to-back 20:00-22:00
    fireEvent.change(day1Select, { target: { value: '6' } });
    expect((screen.getByTestId('teacher-weekly-start-1') as HTMLInputElement).value).toBe('20:00');
    expect((screen.getByTestId('teacher-weekly-end-1') as HTMLInputElement).value).toBe('22:00');
    expect(screen.getByTestId('teacher-weekly-schedule-editor')).toHaveTextContent('2 buổi/tuần');
    expect(screen.getByTestId('schedule-live-summary')).toHaveTextContent(
      'Lớp LO7-N04 — Thứ 7 (18:00–20:00, 20:00–22:00)'
    );

    // Force an overlap (19:00-21:00 overlaps 18:00-20:00) -> inline warning + blocks submit
    fireEvent.change(screen.getByTestId('teacher-weekly-start-1'), { target: { value: '19:00' } });
    fireEvent.change(screen.getByTestId('teacher-weekly-end-1'), { target: { value: '21:00' } });
    expect(screen.getByTestId('teacher-weekly-overlap-1')).toHaveTextContent('Trùng giờ với Buổi 1');
    fireEvent.click(screen.getByTestId('save-class-schedule-btn'));
    expect(await screen.findByTestId('schedule-modal-error')).toHaveTextContent('trùng khung giờ');
    expect(onSave).not.toHaveBeenCalled();

    // Fix to morning shift 08:00-09:30 -> valid, saves both shifts cleanly
    fireEvent.change(screen.getByTestId('teacher-weekly-start-1'), { target: { value: '08:00' } });
    fireEvent.change(screen.getByTestId('teacher-weekly-end-1'), { target: { value: '09:30' } });
    expect(screen.queryByTestId('teacher-weekly-overlap-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('schedule-live-summary')).toHaveTextContent(
      'Lớp LO7-N04 — Thứ 7 (08:00–09:30, 18:00–20:00)'
    );

    fireEvent.click(screen.getByTestId('save-class-schedule-btn'));
    expect(screen.queryByTestId('teacher-weekly-confirm-box')).not.toBeInTheDocument();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].schedulePayload.daysOfWeek).toEqual([6]);
    expect(onSave.mock.calls[0][0].schedulePayload.scheduleSlots).toEqual([
      { dayOfWeek: 6, startTime: '08:00', endTime: '09:30' },
      { dayOfWeek: 6, startTime: '18:00', endTime: '20:00' },
    ]);
    unmount();

    // Re-opening modal hydrates BOTH shifts and Tab 2 allows per-shift exception on the same Saturday
    const nowMs = Date.parse('2026-12-14T10:00:00+07:00');
    const weekDays = getVnWeekDays(0, nowMs);
    const satDate = weekDays.find((d) => d.dayOfWeek === 6)!.dateStr; // 2026-12-19

    renderWithApp(
      <ClassScheduleModal
        open={true}
        mode="edit_schedule"
        role="admin"
        classItem={{
          id: 'LO7-N04',
          name: 'Lớp LO7-N04',
          teacher_code: 'GV-075',
          teacher_name: 'Cô 075',
          teacher_email: 'gv075@khongtunhi.com',
          schedule: 'Thứ 7 (08:00–09:30, 18:00–20:00)',
          total_lessons: 25,
          current_lesson: 13,
          active: true,
          scheduleConfig: {
            classCode: 'LO7-N04',
            daysOfWeek: [6],
            startTime: '08:00',
            endTime: '09:30',
            scheduleSlots: [
              { dayOfWeek: 6, startTime: '08:00', endTime: '09:30' },
              { dayOfWeek: 6, startTime: '18:00', endTime: '20:00' },
            ],
            timezone: 'Asia/Ho_Chi_Minh',
            effectiveFrom: '2026-10-01',
            effectiveUntil: null,
            mode: 'weekly',
            scheduleMode: 'weekly',
            customSessions: [],
            exceptions: [],
            status: 'confirmed',
          },
        }}
        onClose={vi.fn()}
        onSaveClassAndSchedule={vi.fn()}
      />
    );
    expect(screen.getByTestId('admin-weekly-row-0')).toBeInTheDocument();
    expect(screen.getByTestId('admin-weekly-row-1')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('admin-tab-single'));
    fireEvent.change(screen.getByTestId('exception-date-input'), { target: { value: satDate } });
    const shiftSel = await screen.findByTestId('exception-target-shift-select') as HTMLSelectElement;
    expect(shiftSel.options.length).toBe(2); // Shift 1, Shift 2 (100% independent, no All-Day option)
    fireEvent.change(shiftSel, { target: { value: '08:00' } });
    fireEvent.change(screen.getByTestId('exception-type-select'), { target: { value: 'postponed' } });
    fireEvent.change(screen.getByTestId('exception-note-input'), { target: { value: 'Hoãn ca sáng' } });
    fireEvent.click(screen.getByTestId('add-exception-btn'));

    fireEvent.change(shiftSel, { target: { value: '18:00' } });
    fireEvent.change(screen.getByTestId('exception-type-select'), { target: { value: 'rescheduled' } });
    fireEvent.change(screen.getByTestId('exception-new-start-input'), { target: { value: '19:00' } });
    fireEvent.change(screen.getByTestId('exception-new-end-input'), { target: { value: '20:30' } });
    fireEvent.change(screen.getByTestId('exception-note-input'), { target: { value: 'Lùi ca tối' } });
    fireEvent.click(screen.getByTestId('add-exception-btn'));

    const excList = screen.getByTestId('schedule-exceptions-list');
    expect(excList).toHaveTextContent('Ca 08:00');
    expect(excList).toHaveTextContent('Hoãn ca sáng');
    expect(excList).toHaveTextContent('Ca 18:00');
    expect(excList).toHaveTextContent('Lùi ca tối');

    // Calendar renders BOTH shifts on Saturday with per-shift exception respected
    const blocks = computeWeekCalendarBlocks(
      [
        {
          id: 'LO7-N04',
          name: 'Lớp LO7-N04',
          current_lesson: 13,
          active: true,
          scheduleConfig: {
            classCode: 'LO7-N04',
            daysOfWeek: [6],
            startTime: '08:00',
            endTime: '09:30',
            scheduleSlots: [
              { dayOfWeek: 6, startTime: '08:00', endTime: '09:30' },
              { dayOfWeek: 6, startTime: '18:00', endTime: '20:00' },
            ],
            timezone: 'Asia/Ho_Chi_Minh',
            effectiveFrom: '2026-10-01',
            effectiveUntil: null,
            mode: 'weekly',
            scheduleMode: 'weekly',
            customSessions: [],
            exceptions: [
              { date: satDate, originalStartTime: '08:00', type: 'postponed', note: 'Hoãn ca sáng' },
            ],
            status: 'confirmed',
          },
        } as any,
      ],
      weekDays,
      {},
      nowMs
    );
    const satBlocks = blocks.filter((b) => b.dateStr === satDate);
    expect(satBlocks).toHaveLength(2);
    expect(satBlocks[0].startTime).toBe('08:00');
    expect(satBlocks[0].status).toBe('postponed');
    expect(satBlocks[1].startTime).toBe('18:00');
    expect(satBlocks[1].status).toBe('scheduled');
    expect(satBlocks[1].id).not.toBe(satBlocks[0].id);
  });

  it('27. computeClassSheetSessionDates & computeWeekCalendarBlocks roll postponed Buổi 14 to next occurrence without jumping to 15', () => {
    const scheduleCfg = {
      classCode: 'HSK-N18',
      daysOfWeek: [1, 5], // Mon, Fri
      startTime: '20:00',
      endTime: '21:30',
      scheduleSlots: [
        { dayOfWeek: 1, startTime: '20:00', endTime: '21:30' },
        { dayOfWeek: 5, startTime: '20:00', endTime: '21:30' },
      ],
      timezone: 'Asia/Ho_Chi_Minh',
      effectiveFrom: '2026-11-01',
      effectiveUntil: null,
      mode: 'weekly' as const,
      scheduleMode: 'weekly' as const,
      customSessions: [],
      exceptions: [
        { date: '2026-12-11', type: 'postponed' as const, note: 'Cô xin hoãn' },
      ],
      status: 'confirmed' as const,
    };
    const dbSessions = [
      { id: 'HSK-N18-B13', classCode: 'HSK-N18', sessionNum: 13, session_num: 13, session_date: '2026-12-07', status: 'taught' as const },
      { id: 'HSK-N18-B14', classCode: 'HSK-N18', sessionNum: 14, session_num: 14, session_date: '2026-12-11', status: 'postponed' as const, postpone_reason: 'Cô xin hoãn' },
    ];

    const dateMap = computeClassSheetSessionDates({
      sessionNumbers: [13, 14, 15],
      dbSessions: dbSessions as any,
      scheduleConfig: scheduleCfg as any,
      pendingItems: [],
      vnToday: '2026-12-14',
    });
    expect(dateMap.get(13)).toBe('2026-12-07');
    // Buổi 14 rolls forward from postponed 11/12 to active 14/12, and Buổi 15 gets 18/12!
    expect(dateMap.get(14)).toBe('2026-12-14');
    expect(dateMap.get(15)).toBe('2026-12-18');

    const clsObj = {
      id: 'HSK-N18',
      name: 'CTKTN HSK2 T2-T6',
      current_lesson: 14,
      active: true,
      scheduleConfig: scheduleCfg,
    };
    const week1 = getVnWeekDays(0, Date.parse('2026-12-09T03:00:00Z')); // Mon 07/12 .. Sun 13/12
    const blocks1 = computeWeekCalendarBlocks([clsObj as any], week1, { 'HSK-N18': dbSessions as any }, Date.parse('2026-12-12T03:00:00Z'));
    const b07 = blocks1.find((b) => b.dateStr === '2026-12-07');
    const b11 = blocks1.find((b) => b.dateStr === '2026-12-11');
    expect(b07?.sessionNum).toBe(13);
    expect(b07?.status).toBe('taught');
    expect(b11?.status).toBe('postponed');

    const week2 = getVnWeekDays(0, Date.parse('2026-12-16T03:00:00Z')); // Mon 14/12 .. Sun 20/12
    const blocks2 = computeWeekCalendarBlocks([clsObj as any], week2, { 'HSK-N18': dbSessions as any }, Date.parse('2026-12-15T03:00:00Z'));
    const b14 = blocks2.find((b) => b.dateStr === '2026-12-14');
    const b18 = blocks2.find((b) => b.dateStr === '2026-12-18');
    expect(b14?.sessionNum).toBe(14);
    expect(b18?.sessionNum).toBe(15);
  });

  it('28. TeacherClassSheet displays rolled-forward date on postponed Buổi 14 and offers 1-click Cập nhật lại số buổi sau for legacy HSK-N18 gaps', async () => {
    const scheduleCfg = {
      classCode: 'HSK-N18',
      daysOfWeek: [1, 5],
      startTime: '20:00',
      endTime: '21:30',
      scheduleSlots: [
        { dayOfWeek: 1, startTime: '20:00', endTime: '21:30' },
        { dayOfWeek: 5, startTime: '20:00', endTime: '21:30' },
      ],
      timezone: 'Asia/Ho_Chi_Minh',
      effectiveFrom: '2026-11-01',
      effectiveUntil: null,
      mode: 'weekly' as const,
      scheduleMode: 'weekly' as const,
      customSessions: [],
      exceptions: [{ date: '2026-12-11', type: 'postponed' as const, note: 'Cô xin hoãn' }],
      status: 'confirmed' as const,
    };
    vi.spyOn(ktnApi, 'getClassSchedule').mockResolvedValue({
      ok: true,
      classCode: 'HSK-N18',
      className: 'CTKTN HSK2 T2-T6 20H-21H30 (Cô Việt Linh)',
      scheduleStatus: 'confirmed',
      officialScheduleText: 'Thứ 2 & Thứ 6 — 20:00–21:30',
      legacyScheduleText: 'Thứ 2 & Thứ 6 — 20:00–21:30',
      scheduleConfig: scheduleCfg as any,
      upcomingSessions: [],
      nextSession: null,
    });
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: '2026-12-15',
      month: '2026-12',
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 1,
      items: [
        {
          classCode: 'HSK-N18',
          className: 'CTKTN HSK2 T2-T6',
          sessionDate: '2026-12-14',
          startTime: '20:00',
          endTime: '21:30',
          sessionNum: 14,
          isMakeup: false,
        } as any,
      ],
    });
    const sheetSpy = vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'HSK-N18',
      classInfo: {
        id: 'HSK-N18',
        name: 'CTKTN HSK2 T2-T6 20H-21H30 (Cô Việt Linh)',
        teacher_code: 'GV-KTN-08',
        teacher_name: 'Cô Việt Linh',
        schedule: 'Thứ 2 & Thứ 6 — 20:00–21:30',
        total_lessons: 25,
        current_lesson: 14,
        active: true,
      },
      students: [],
      sessions: [
        { id: 'HSK-N18-B13', classCode: 'HSK-N18', session_num: 13, sessionNum: 13, title: 'Buổi 13', session_title: 'Buổi 13', session_date: '2026-12-07', status: 'taught', exercises: [] },
        { id: 'HSK-N18-B14', classCode: 'HSK-N18', session_num: 14, sessionNum: 14, title: 'Buổi 14', session_title: 'Buổi 14', session_date: '2026-12-11', status: 'postponed', postpone_reason: 'Cô xin hoãn', exercises: [] },
      ],
      attendance: [],
      homeworks: [],
    });
    const actionSpy = vi.spyOn(ktnApi, 'recordTeacherSessionAction').mockResolvedValue({
      ok: true,
      classCode: 'HSK-N18',
      action: 'compact_postponed',
      sessionNum: 19,
      currentLesson: 20,
      compactedCount: 1,
    });

    const { unmount } = renderWithApp(
      <TeacherClassSheet
        classCode="HSK-N18"
        focusSessionNum={14}
        onOpenAssignPopup={vi.fn()}
        onOpenGradingPopup={vi.fn()}
        onRequestCourse={vi.fn()}
      />
    );

    const dateEl14 = await screen.findByTestId('sheet-session-date-14');
    expect(dateEl14).toHaveTextContent('14/12');
    expect(dateEl14).toHaveTextContent('hoãn 11/12');
    unmount();

    // Part B: Legacy HSK-N18 gap state (B18 taught 07/12, B19 postponed 11/12, B21 taught 14/12) -> 1-click Cập nhật lại số buổi sau
    sheetSpy.mockResolvedValue({
      ok: true,
      classCode: 'HSK-N18',
      classInfo: {
        id: 'HSK-N18',
        name: 'CTKTN HSK2 T2-T6 20H-21H30 (Cô Việt Linh)',
        teacher_code: 'GV-KTN-08',
        teacher_name: 'Cô Việt Linh',
        schedule: 'Thứ 2 & Thứ 6 — 20:00–21:30',
        total_lessons: 25,
        current_lesson: 22,
        active: true,
      },
      students: [],
      sessions: [
        { id: 'HSK-N18-B18', classCode: 'HSK-N18', session_num: 18, sessionNum: 18, title: 'Buổi 18', session_title: 'Buổi 18', session_date: '2026-12-07', status: 'taught', exercises: [] },
        { id: 'HSK-N18-B19', classCode: 'HSK-N18', session_num: 19, sessionNum: 19, title: 'Buổi 19', session_title: 'Buổi 19', session_date: '2026-12-11', status: 'postponed', postpone_reason: 'Cô xin hoãn', exercises: [] },
        { id: 'HSK-N18-B21', classCode: 'HSK-N18', session_num: 21, sessionNum: 21, title: 'Buổi 21', session_title: 'Buổi 21', session_date: '2026-12-14', status: 'taught', exercises: [] },
      ],
      attendance: [],
      homeworks: [],
    });

    renderWithApp(
      <TeacherClassSheet
        classCode="HSK-N18"
        focusSessionNum={19}
        onOpenAssignPopup={vi.fn()}
        onOpenGradingPopup={vi.fn()}
        onRequestCourse={vi.fn()}
      />
    );

    const btn19 = await screen.findByTestId('sheet-select-session-btn-19');
    fireEvent.click(btn19);
    const compactBtn = await screen.findByTestId('sheet-compact-postponed-btn');
    fireEvent.click(compactBtn);
    await waitFor(() => {
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'HSK-N18',
          sessionNum: 19,
          action: 'compact_postponed',
        })
      );
    });
  });

  it('28. LO7-N04 Option 2: TeacherCompletionProofModal hides forced warning checkbox on scheduled 2-shift day and shows calm pill; unscheduled extra shift still requires checkbox', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { rerender } = renderWithApp(
      <TeacherCompletionProofModal
        open={true}
        target={{
          title: 'LO7-N04 — Buổi 15',
          subtitle: '19/12/2026 · 19:00–20:00',
          classCode: 'LO7-N04',
          sessionNum: 15,
          initialSessionDate: '2026-12-19',
          initialProofImageUrl: 'https://cdn.example.com/proof.webp',
          scheduledShiftIndex: 2,
          scheduledShiftTotal: 2,
          existingSessions: [
            { sessionNum: 14, sessionDate: '2026-12-19', status: 'taught' },
          ],
        }}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    );

    expect(screen.getByTestId('completion-proof-scheduled-shift-pill')).toHaveTextContent('Ca 2/2 theo lịch');
    expect(screen.queryByTestId('same-day-multi-shift-confirm-checkbox')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('completion-proof-submit-btn'));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].confirmAdditionalShift).toBe(true);

    // Unscheduled extra shift (no scheduledShiftTotal >= 2) still requires explicit warning checkbox
    onSubmit.mockClear();
    rerender(
      <TeacherCompletionProofModal
        open={true}
        target={{
          title: 'LO7-N04 — Buổi 16',
          subtitle: '19/12/2026 · 20:30–21:30',
          classCode: 'LO7-N04',
          sessionNum: 16,
          initialSessionDate: '2026-12-19',
          initialProofImageUrl: 'https://cdn.example.com/proof.webp',
          existingSessions: [
            { sessionNum: 15, sessionDate: '2026-12-19', status: 'taught' },
          ],
        }}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    );

    expect(screen.queryByTestId('completion-proof-scheduled-shift-pill')).not.toBeInTheDocument();
    expect(screen.getByTestId('same-day-multi-shift-confirm-checkbox')).toBeInTheDocument();
  });

  it('29. TeacherHome Option 1, 3 & 4: renders unpostpone, transfer_shift, switch_to_postponed and quick-add extra session modal', async () => {
    const nowMs = Date.parse('2026-12-21T10:00:00+07:00');
    vi.setSystemTime(nowMs);
    const saveScheduleSpy = vi.spyOn(ktnApi, 'saveClassSchedule').mockResolvedValue({ ok: true } as any);
    const actionSpy = vi.spyOn(ktnApi, 'recordTeacherSessionAction').mockResolvedValue({
      ok: true,
      classCode: 'LO7-N04',
      action: 'unpostpone',
      sessionNum: 15,
      currentLesson: 16,
    } as any);
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'LO7-N04',
        name: 'LỘ 7 · Nhóm 4',
        teacher_code: 'GV075',
        teacher_name: 'Cô Thùy Dương',
        teacher_email: 'gv075@khongtunhi.com',
        schedule: 'Thứ 7 (18:00–19:00, 19:00–20:00)',
        total_lessons: 25,
        current_lesson: 16,
        active: true,
        scheduleStatus: 'confirmed',
        scheduleConfig: {
          classCode: 'LO7-N04',
          daysOfWeek: [6],
          startTime: '18:00',
          endTime: '19:00',
          scheduleSlots: [
            { dayOfWeek: 6, startTime: '18:00', endTime: '19:00' },
            { dayOfWeek: 6, startTime: '19:00', endTime: '20:00' },
          ],
          timezone: 'Asia/Ho_Chi_Minh',
          effectiveFrom: '2026-11-14',
          effectiveUntil: null,
          mode: 'weekly',
          scheduleMode: 'weekly',
          customSessions: [],
          exceptions: [
            { date: '2026-12-26', originalStartTime: '18:00', type: 'postponed', status: 'postponed', note: 'nghỉ ca 1' },
          ],
          status: 'confirmed',
        },
      } as any,
    ]);
    vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([
      {
        id: 'LO7-N04-B15',
        classCode: 'LO7-N04',
        session_num: 15,
        sessionNum: 15,
        title: 'Buổi 15',
        session_title: 'Buổi 15',
        session_date: '2026-12-26',
        slot_start_time: '19:00',
        slotStartTime: '19:00',
        status: 'taught',
        proof_image_url: 'https://cdn.example.com/proof15.webp',
        exercises: [],
      } as any,
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({ ok: true, items: [], count: 0 } as any);
    vi.spyOn(ktnApi, 'getTeacherTeachingAssignments').mockResolvedValue({ ok: true, incoming: [], outgoing: [] });

    useAuthStore.setState({
      user: {
        id: 'gv075',
        email: 'gv075@khongtunhi.com',
        name: 'Cô Thùy Dương',
        role: 'teacher',
        code: 'GV075',
      } as any,
    });
    renderWithApp(<TeacherHome />);

    // Option 3: Quick Add Extra Session button & modal
    const quickAddBtn = await screen.findByTestId('teacher-home-quick-add-session-btn');
    fireEvent.click(quickAddBtn);
    expect(screen.getByTestId('quick-add-extra-session-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('quick-add-extra-session-submit-btn'));
    await waitFor(() => expect(saveScheduleSpy).toHaveBeenCalledTimes(1));
    expect(saveScheduleSpy.mock.calls[0][0].teacherWeeklyUpdate).toBe(false);
    expect(saveScheduleSpy.mock.calls[0][0].customSessions).toHaveLength(1);

    // Option 1: Ca 1 (18:00–19:00) postponed -> Bỏ hoãn (Khôi phục) + Đổi ngày/giờ vẫn mở
    const ca1Block = await screen.findByTestId('calendar-block-LO7-N04-2026-12-26');
    expect(ca1Block).toHaveAttribute('data-completion-state', 'postponed');
    fireEvent.click(ca1Block);
    expect(screen.getByTestId('calendar-action-unpostpone-btn')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-reschedule-toggle-btn')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('calendar-action-unpostpone-btn'));
    await waitFor(() =>
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'LO7-N04',
          action: 'unpostpone',
          sessionDate: '2026-12-26',
          startTime: '18:00',
        })
      )
    );

    // Option 1 + 4: Ca 2 (19:00–20:00) taught -> Chuyển sang ca 18:00–19:00 & Đổi sang Hoãn
    const ca2Block = await screen.findByTestId('calendar-block-LO7-N04-2026-12-26-B15');
    expect(ca2Block).toHaveAttribute('data-completion-state', 'taught');
    fireEvent.click(ca2Block);
    expect(screen.getByTestId('calendar-transfer-shift-btn')).toHaveTextContent('18:00–19:00');
    fireEvent.click(screen.getByTestId('calendar-switch-to-postponed-btn'));
    fireEvent.change(screen.getByTestId('calendar-switch-postpone-reason-input'), {
      target: { value: 'Cô đổi kế hoạch' },
    });
    fireEvent.click(screen.getByTestId('calendar-switch-postpone-confirm-btn'));
    await waitFor(() =>
      expect(actionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'LO7-N04',
          action: 'switch_to_postponed',
          sessionDate: '2026-12-26',
          startTime: '19:00',
          postponeReason: 'Cô đổi kế hoạch',
        })
      )
    );
    vi.useRealTimers();
  });
});
