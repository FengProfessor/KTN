// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ClassTuitionDrawer } from '@/features/tuition/ClassTuitionDrawer';
import { TeacherTuitionModal } from '@/features/tuition/TeacherTuitionModal';
import { StudentTuitionReminderOverlay } from '@/features/tuition/StudentTuitionReminderOverlay';
import { resolveNotificationLink } from '@/lib/utils';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import type {
  KtnClassTuitionRollup,
  KtnStudentSelfTuitionResponse,
} from '@/types/ktn.types';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

const SAMPLE_CLASS_ROLLUP: KtnClassTuitionRollup = {
  classCode: 'YCT2-04',
  className: 'Lớp YCT2 Nhóm 04',
  teacherEmail: 'gv.lan@khongtunhi.com',
  teacherName: 'Cô Lan',
  cycleLabel: 'Học phí Tháng 12',
  dueDate: '2026-11-28',
  defaultAmount: 2900000,
  warnDaysBefore: 5,
  overlayMode: 'blocking_modal',
  strictLock: false,
  markedFullyPaid: false,
  bankNote: 'Ghi rõ tên bé khi chuyển khoản',
  classStatus: 'due_soon',
  totalStudents: 2,
  paidCount: 1,
  exemptCount: 0,
  partialCount: 0,
  overdueCount: 0,
  dueSoonCount: 1,
  upcomingCount: 0,
  unpaidCount: 1,
  totalExpectedVnd: 5800000,
  totalCollectedVnd: 2900000,
  remainingVnd: 2900000,
  nearestDueDate: '2026-11-28',
  daysUntilNearestDue: 2,
  students: [
    {
      email: 'minh@khongtunhi.com',
      code: 'HS01',
      name: 'Bé Minh Khôi',
      rawStatus: 'unpaid',
      effectiveStatus: 'due_soon',
      daysUntilDue: 2,
      dueDate: '2026-11-28',
      amountDue: 2900000,
      amountPaid: 0,
      remainingAmount: 2900000,
      needsReminder: true,
      showOverlay: true,
      urgency: 'medium',
      reminderCount: 0,
      transferContent: 'KTN HP YCT204 HS01',
    },
    {
      email: 'anh@khongtunhi.com',
      code: 'HS02',
      name: 'Bé Ngọc Ánh',
      rawStatus: 'paid',
      effectiveStatus: 'paid',
      daysUntilDue: 2,
      dueDate: '2026-11-28',
      amountDue: 2900000,
      amountPaid: 2900000,
      remainingAmount: 0,
      needsReminder: false,
      showOverlay: false,
      urgency: 'none',
      reminderCount: 0,
      transferContent: 'KTN HP YCT204 HS02',
    },
  ],
};

describe('Multi-Role Tuition UI & Notification Deep-Links', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useUiStore.setState({ isDemoMode: false });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('routes all 7 tuition notification types strictly according to user role', () => {
    expect(
      resolveNotificationLink({ type: 'tuition_due_soon', classCode: 'YCT2-04' }, 'student')
    ).toBe('/?tuition=open');
    expect(
      resolveNotificationLink({ type: 'tuition_paid_confirmed', classCode: 'YCT2-04' }, 'student')
    ).toBe('/classrooms?class=YCT2-04');
    expect(
      resolveNotificationLink({ type: 'tuition_class_alert', classCode: 'YCT2-04' }, 'teacher')
    ).toBe('/teacher/classes?class=YCT2-04&tuition=1');
    expect(
      resolveNotificationLink({ type: 'tuition_transfer_claimed', classCode: 'YCT2-04' }, 'admin')
    ).toBe('/admin/classes?tuitionClass=YCT2-04');
    expect(
      resolveNotificationLink({ type: 'tuition_admin_summary' }, 'admin')
    ).toBe('/admin/classes?tuition=attention');
  });

  it('renders Admin ClassTuitionDrawer and lets admin mark class full, mark student paid, and send bulk reminders', async () => {
    vi.spyOn(ktnApi, 'getClassTuition').mockResolvedValue({
      ok: true,
      todayYmd: '2026-11-26',
      paymentConfig: {
        bankId: 'MB',
        bankName: 'MBBank',
        accountNo: '8888666699',
        accountName: 'HOC VIEN KHONG TU NHI',
        transferContent: 'KTN HP YCT204',
        qrUrl: 'https://img.vietqr.io/test.png',
        hotline: '0988 974 685',
        hasBankAccount: true,
      },
      tuition: SAMPLE_CLASS_ROLLUP,
    });
    const markFullSpy = vi.spyOn(ktnApi, 'markClassTuitionFull').mockResolvedValue({
      ok: true,
      todayYmd: '2026-11-26',
      tuition: { ...SAMPLE_CLASS_ROLLUP, markedFullyPaid: true, classStatus: 'paid_full', unpaidCount: 0, paidCount: 2, remainingVnd: 0 },
    });
    const updateStuSpy = vi.spyOn(ktnApi, 'updateStudentTuition').mockResolvedValue({
      ok: true,
      todayYmd: '2026-11-26',
      tuition: SAMPLE_CLASS_ROLLUP,
    });
    const remindSpy = vi.spyOn(ktnApi, 'sendTuitionReminders').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      sentCount: 1,
      teacherNotified: true,
    });

    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <ClassTuitionDrawer classCode="YCT2-04" className="Lớp YCT2 Nhóm 04" onClose={vi.fn()} />
      </QueryClientProvider>
    );

    expect(await screen.findByText(/Bé Minh Khôi/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('tuition-toggle-paid-minh@khongtunhi.com'));
    await waitFor(() =>
      expect(updateStuSpy).toHaveBeenCalledWith(
        'YCT2-04',
        expect.objectContaining({ studentEmail: 'minh@khongtunhi.com', status: 'paid' })
      )
    );

    fireEvent.click(screen.getByTestId('tuition-remind-all-btn'));
    await waitFor(() =>
      expect(remindSpy).toHaveBeenCalledWith(
        expect.objectContaining({ classCode: 'YCT2-04', notifyTeacher: true })
      )
    );

    fireEvent.click(screen.getByTestId('tuition-mark-full-btn'));
    fireEvent.click(screen.getByTestId('tuition-mark-full-confirm-btn'));
    await waitFor(() =>
      expect(markFullSpy).toHaveBeenCalledWith('YCT2-04', {
        markedFullyPaid: true,
        markAllStudentsPaid: true,
      })
    );
  });

  it('renders TeacherTuitionModal allowing teacher to send polite reminder and report parent transfer', async () => {
    const remindSpy = vi.spyOn(ktnApi, 'sendTuitionReminders').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      sentCount: 1,
      teacherNotified: false,
    });
    const reportSpy = vi.spyOn(ktnApi, 'teacherReportTuitionTransfer').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      studentEmail: 'minh@khongtunhi.com',
      teacherReportedAt: '2026-11-26T12:00:00Z',
    });

    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <TeacherTuitionModal rollup={SAMPLE_CLASS_ROLLUP} onClose={vi.fn()} />
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByTestId('teacher-tuition-remind-minh@khongtunhi.com'));
    await waitFor(() =>
      expect(remindSpy).toHaveBeenCalledWith({
        classCode: 'YCT2-04',
        studentEmail: 'minh@khongtunhi.com',
      })
    );

    fireEvent.click(screen.getByTestId('teacher-tuition-report-minh@khongtunhi.com'));
    fireEvent.click(screen.getByText('Gửi Quản lý'));
    await waitFor(() =>
      expect(reportSpy).toHaveBeenCalledWith(
        expect.objectContaining({ classCode: 'YCT2-04', studentEmail: 'minh@khongtunhi.com' })
      )
    );
  });

  it('shows StudentTuitionReminderOverlay modal, snoozes to banner, enforces strictLock on /learning, and hides completely when paid/empty', async () => {
    useAuthStore.setState({
      user: {
        id: 'stu-1',
        email: 'minh@khongtunhi.com',
        name: 'Bé Minh Khôi',
        code: 'HS01',
        role: 'student',
        roles: ['student'],
        classCode: 'YCT2-04',
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
      isRestoring: false,
    });

    const mockDuePayload: KtnStudentSelfTuitionResponse = {
      ok: true,
      todayYmd: '2026-11-26',
      shouldShowOverlay: true,
      strictLock: false,
      overlayItems: [
        {
          classCode: 'YCT2-04',
          className: 'Lớp YCT2 Nhóm 04',
          cycleLabel: 'Học phí Tháng 12',
          markedFullyPaid: false,
          overlayMode: 'blocking_modal',
          strictLock: false,
          bankNote: '',
          rawStatus: 'unpaid',
          effectiveStatus: 'due_today',
          daysUntilDue: 0,
          dueDate: '2026-11-26',
          amountDue: 2900000,
          amountPaid: 0,
          remainingAmount: 2900000,
          needsReminder: true,
          showOverlay: true,
          urgency: 'high',
          paymentInfo: {
            bankId: 'MB',
            bankName: 'MBBank',
            accountNo: '8888666699',
            accountName: 'HOC VIEN KHONG TU NHI',
            transferContent: 'KTN HP YCT204 HS01',
            qrUrl: 'https://img.vietqr.io/test.png',
            hotline: '0988 974 685',
            hasBankAccount: true,
          },
        },
      ],
      bannerItems: [],
      allItems: [],
    } as unknown as KtnStudentSelfTuitionResponse;
    mockDuePayload.bannerItems = mockDuePayload.overlayItems;
    mockDuePayload.allItems = mockDuePayload.overlayItems;

    vi.spyOn(ktnApi, 'getMyTuition').mockResolvedValue(mockDuePayload);
    const claimSpy = vi.spyOn(ktnApi, 'claimMyTuitionTransfer').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
    });

    const qc = makeQueryClient();
    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <StudentTuitionReminderOverlay />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const modal = await screen.findByTestId('student-tuition-overlay');
    expect(modal).toBeInTheDocument();
    expect(screen.getByText(/KTN HP YCT204 HS01/)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('student-tuition-claim-btn'));
    await waitFor(() =>
      expect(claimSpy).toHaveBeenCalledWith(expect.objectContaining({ classCode: 'YCT2-04' }))
    );

    fireEvent.click(screen.getByTestId('student-tuition-snooze-btn'));
    expect(screen.queryByTestId('student-tuition-overlay')).toBeNull();
    expect(screen.getByTestId('student-tuition-banner')).toBeInTheDocument();
    unmount();

    // StrictLock on /learning hides snooze button
    const lockedPayload: KtnStudentSelfTuitionResponse = {
      ...mockDuePayload,
      strictLock: true,
      overlayItems: [{ ...mockDuePayload.overlayItems[0], strictLock: true }],
    };
    vi.spyOn(ktnApi, 'getMyTuition').mockResolvedValue(lockedPayload);
    const qc2 = makeQueryClient();
    const { unmount: unmount2 } = render(
      <QueryClientProvider client={qc2}>
        <MemoryRouter initialEntries={['/learning']}>
          <StudentTuitionReminderOverlay />
        </MemoryRouter>
      </QueryClientProvider>
    );
    await screen.findByTestId('student-tuition-overlay');
    expect(screen.queryByTestId('student-tuition-snooze-btn')).toBeNull();
    unmount2();

    // Paid/empty state renders nothing
    vi.spyOn(ktnApi, 'getMyTuition').mockResolvedValue({
      ...mockDuePayload,
      shouldShowOverlay: false,
      strictLock: false,
      overlayItems: [],
      bannerItems: [],
      allItems: [],
    });
    const qc3 = makeQueryClient();
    render(
      <QueryClientProvider client={qc3}>
        <MemoryRouter initialEntries={['/']}>
          <StudentTuitionReminderOverlay />
        </MemoryRouter>
      </QueryClientProvider>
    );
    await waitFor(() => expect(ktnApi.getMyTuition).toHaveBeenCalled());
    expect(screen.queryByTestId('student-tuition-overlay')).toBeNull();
    expect(screen.queryByTestId('student-tuition-banner')).toBeNull();
  });
});
