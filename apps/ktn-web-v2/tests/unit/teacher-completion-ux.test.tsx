import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { TeacherCompletionAlertBanner } from '@/features/teacher/components/TeacherCompletionAlertBanner';
import { TeacherHome } from '@/features/teacher/components/TeacherHome';
import { TeacherClassSheet } from '@/features/teacher/components/TeacherClassSheet';
import { NotificationCenter } from '@/features/notifications/components/NotificationCenter';
import {
  classifyCalendarBlockState,
  computeWeekCalendarBlocks,
  getVnWeekDays,
} from '@/features/teacher/utils/scheduleCalendarUtils';
import { translateNotificationItem } from '@/i18n';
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
    vi.spyOn(ktnApi, 'getTeacherPendingCompletions').mockResolvedValue({
      ok: true,
      teacherEmail: 'linh.lam@khongtunhi.com',
      asOfDate: '2026-11-29',
      month: '2026-11',
      isNearMonthEnd: false,
      cutoffNotice: null,
      pendingCount: 1,
      items: [
        {
          classCode: 'YCT2-04',
          className: 'Lớp YCT 2',
          sessionNum: 6,
          sessionDate: '2026-11-27',
          startTime: '19:00',
          endTime: '20:30',
          endEpochMs: Date.parse('2026-11-27T13:30:00Z'),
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
          session_date: '2026-11-27',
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

    const bar = await screen.findByTestId('sheet-session-completion-bar');
    expect(screen.queryByTestId('teacher-completion-alert-banner')).not.toBeInTheDocument();
    expect(bar).toHaveTextContent('Buổi 6');
    expect(bar).toHaveTextContent('27/11/2026');
    expect(bar).toHaveTextContent('Chưa chấm công');
    expect(bar).toHaveTextContent('Chỉ buổi bấm Đã dạy mới tính công.');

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
          sessionDate: '2026-11-27',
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
});
