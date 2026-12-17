import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouter } from '@/app/router/AppRouter';
import { StudentDetailDrawer } from '@/features/admin/components/StudentDetailDrawer';
import { TeacherMonthlyAttendancePanel } from '@/features/admin/components/TeacherMonthlyAttendancePanel';
import { LessonForumPanel } from '@/features/learning/components/LessonForumPanel';
import { ClassTuitionDrawer } from '@/features/tuition/ClassTuitionDrawer';
import { StandaloneBlogDeskPage } from '@/features/blog/components/StandaloneBlogDeskPage';
import { buildForumCompetitionExportXlsx } from '@/features/admin/utils/forumCompetitionExport';
import { DEMO_USERS, useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi, saveStoredSession } from '@/services/api/ktnApiClient';

describe('QA 6-Role Remediation Wave 1–4 UI & Export Regression', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useUiStore.getState().setDemoMode(true);
    useUiStore.getState().setLang('vi');
  });

  it('re-enables consultation open & link actions in StudentDetailDrawer for ops_manager', () => {
    const onOpenConsultation = vi.fn();
    const onLinkConsultation = vi.fn().mockResolvedValue({});
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <StudentDetailDrawer
            student={{
              code: 'KTN-001',
              email: 'hs.ops@khongtunhi.com',
              name: 'Bé Test Tư Vấn',
              class_code: 'YCT1-01',
              consultation_id: 'con-ops-99',
              lead_source: 'web_chatbot',
              has_live_class: true,
              has_online_courses: false,
              online_courses: [],
              studentCase: 'live_only' as any,
            }}
            open={true}
            isOpsManager={true}
            onClose={() => {}}
            catalogCourses={[]}
            catalogError={false}
            catalogLoading={false}
            onRetryCatalog={() => {}}
            classesList={[]}
            actionError={null}
            onClearError={() => {}}
            isGrantingCourse={false}
            isRevokingCourse={false}
            isAssigningClass={false}
            isReplacingCourses={false}
            isUpdatingProfile={false}
            isResyncing={false}
            onGrantCourses={async () => {}}
            onRevokeCourse={async () => {}}
            onAssignClass={async () => {}}
            onReplaceAllCourses={async () => {}}
            onUpdateProfile={async () => {}}
            onResyncStudent={() => {}}
            onOpenConsultation={onOpenConsultation}
            onLinkConsultation={onLinkConsultation}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const openBtn = screen.getByTestId('drawer-open-consultation-btn');
    fireEvent.click(openBtn);
    expect(onOpenConsultation).toHaveBeenCalledWith('con-ops-99');

    fireEvent.click(screen.getByTestId('drawer-edit-profile-btn'));
    expect(screen.getByTestId('drawer-link-consultation-btn')).toBeInTheDocument();
  });

  it('hides Senior-only approve/reject buttons for pending co-teach assignments when ops_manager views TeacherMonthlyAttendancePanel', async () => {
    useUiStore.getState().setDemoMode(false);
    useAuthStore.setState({
      user: { ...DEMO_USERS.admin, email: 'ops@khongtunhi.com', adminTier: 'ops' },
      authUser: { ...DEMO_USERS.admin, email: 'ops@khongtunhi.com', adminTier: 'ops' },
      isLoading: false,
      isRestoring: false,
      error: null,
    });

    vi.spyOn(ktnApi, 'getAdminTeacherAttendanceSummary').mockResolvedValue({
      ok: true,
      month: '2026-12',
      kpi: {
        totalTeachers: 1,
        totalScheduledPastSessions: 1,
        totalCountedSessions: 0,
        totalUncompletedExcluded: 0,
        totalPostponedExcluded: 0,
        teachersWithMissingConfirmations: 0,
      },
      items: [],
      sessionDetails: [],
      pendingApprovals: [
        {
          id: 'COTEACH-CTA-1',
          assignmentId: 'CTA-1',
          classCode: 'YCT1-01',
          sessionDate: '2026-12-16',
          startTime: '19:30',
          endTime: '20:30',
          sessionType: 'native_teacher',
          status: 'pending_approval',
          teacherEmail: 'native@khongtunhi.com',
          teacherName: 'Lão sư Lý',
          teacherCode: 'GV-NAT-01',
          originalTeacherEmail: 'linh.lam@khongtunhi.com',
          originalTeacherName: 'Cô Linh',
        },
      ],
      auditLogs: [],
    } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <TeacherMonthlyAttendancePanel isDemoMode={false} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText('Chờ Quản lý cấp cao duyệt')).toBeInTheDocument();
    expect(screen.queryByTestId('approve-co-teach-CTA-1')).toBeNull();
    expect(screen.queryByTestId('reject-co-teach-CTA-1')).toBeNull();
  });

  it('hides answer hide moderation button in LessonForumPanel for ops_manager while keeping teacher/senior access', async () => {
    useUiStore.getState().setDemoMode(false);
    useAuthStore.setState({
      user: { ...DEMO_USERS.admin, email: 'ops@khongtunhi.com', adminTier: 'ops' },
      authUser: { ...DEMO_USERS.admin, email: 'ops@khongtunhi.com', adminTier: 'ops' },
      isLoading: false,
      isRestoring: false,
      error: null,
    });

    vi.spyOn(ktnApi, 'getForumQuestions').mockResolvedValue({
      ok: true,
      totalCount: 1,
      openCount: 0,
      summary: { total: 1, openCount: 0, unansweredCount: 0, overdueCount: 0, claimedCount: 0, answeredCount: 1, resolvedCount: 0 },
      questions: [
        {
          id: 'q-ops-hide-1',
          course_id: '6adadba969897b0002482ca5',
          lesson_num: 1,
          lesson_number: 1,
          student_name: 'Bé An',
          title: 'Cách đọc thanh 3?',
          content: 'Giúp em với ạ',
          status: 'answered',
          created_at: '2026-12-16T01:00:00Z',
          answers: [
            {
              id: 'ans-ops-1',
              author_name: 'Cô Hà',
              author_role: 'teacher',
              content: 'Đọc trầm rồi lên nhẹ nhé.',
              helpful_count: 1,
              created_at: '2026-12-16T01:05:00Z',
            },
          ],
        } as any,
      ],
      pagination: { limit: 20, offset: 0, total: 1, hasMore: false },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <LessonForumPanel
            courseId="6adadba969897b0002482ca5"
            courseTitle="HSK1 3.0"
            unitId="unit-1"
            lessonNumber={1}
            lessonTitle="Bài 1"
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText('Đọc trầm rồi lên nhẹ nhé.')).toBeInTheDocument();
    expect(screen.queryByTitle('Ẩn bình luận')).toBeNull();
  });

  it('supports installment proposal amount input and QL reported badge in ClassTuitionDrawer for ops_manager', async () => {
    useUiStore.getState().setDemoMode(false);
    const proposeSpy = vi.spyOn(ktnApi, 'proposeTuitionPaid').mockResolvedValue({
      ok: true,
      proposalId: 'TPROP-1',
    } as any);

    useAuthStore.setState({
      user: { ...DEMO_USERS.admin, email: 'ops@khongtunhi.com', adminTier: 'ops' },
      authUser: { ...DEMO_USERS.admin, email: 'ops@khongtunhi.com', adminTier: 'ops' },
      isLoading: false,
      isRestoring: false,
      error: null,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ClassTuitionDrawer
            classCode="YCT1-01"
            className="Lớp YCT1-01"
            initialRollup={{
              classCode: 'YCT1-01',
              className: 'Lớp YCT1-01',
              cycleLabel: 'Tháng 12/2026',
              defaultAmount: 1200000,
              dueDate: '2026-12-20',
              warnDaysBefore: 5,
              overlayMode: 'gentle_banner',
              strictLock: false,
              markedFullyPaid: false,
              classStatus: 'due_soon',
              totalStudents: 1,
              paidCount: 0,
              partialCount: 0,
              overdueCount: 0,
              dueSoonCount: 1,
              unpaidCount: 1,
              exemptCount: 0,
              totalExpectedVnd: 1200000,
              totalCollectedVnd: 0,
              totalRemainingVnd: 1200000,
              students: [
                {
                  email: 'be.linh@khongtunhi.com',
                  name: 'Bé Linh',
                  code: 'KTN-010',
                  rawStatus: 'unpaid',
                  effectiveStatus: 'due_soon',
                  amountDue: 1200000,
                  amountPaid: 0,
                  remainingVnd: 1200000,
                  teacherReportedAt: '2026-12-16T02:00:00Z',
                  teacherReportNote: 'Quản lý vận hành báo đã nhận CK đợt 1',
                  reminderCount: 0,
                } as any,
              ],
            } as any}
            onClose={() => {}}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText('Quản lý báo đã chuyển')).toBeInTheDocument();
    const amtInput = screen.getByTestId('tuition-propose-amount-be.linh@khongtunhi.com') as HTMLInputElement;
    fireEvent.change(amtInput, { target: { value: '600000' } });
    fireEvent.click(screen.getByTestId('tuition-propose-paid-be.linh@khongtunhi.com'));
    await waitFor(() => {
      expect(proposeSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          classCode: 'YCT1-01',
          studentEmail: 'be.linh@khongtunhi.com',
          amountPaid: 600000,
        })
      );
    });
  });

  it('builds a real OOXML .xlsx ZIP workbook for forum competition export', () => {
    const xlsxBytes = buildForumCompetitionExportXlsx({
      ok: true,
      periodType: 'month',
      month: '2026-12',
      periodLabel: '12/2026',
      periodLock: { monthKey: '2026-12', status: 'open', locked: false },
      openQuestionsCount: 1,
      totalQuestionsCount: 3,
      slaOverview: {
        totalVisibleQuestions: 3,
        openUnclaimedCount: 1,
        claimedInProgressCount: 0,
        warn2hCount: 0,
        overdue12hCount: 0,
        answeredCount: 2,
        resolvedCount: 1,
        avgResponseMinutes: 25,
      },
      leaderboard: [
        {
          rank: 1,
          teacherCode: 'GV001',
          teacherName: 'Cô Minh Thư',
          teacherEmail: 'minhthu@khongtunhi.com',
          periodPoints: 30,
          totalPoints: 120,
          answersCount: 4,
          firstAnswersCount: 2,
          fastResponsesCount: 3,
          videoGuidesCount: 1,
          audioGuidesCount: 0,
          acceptedAnswersCount: 2,
          helpfulVotesCount: 5,
          longPendingResolvedCount: 0,
          adminAdjustPoints: 0,
          revokedPoints: 0,
          avgResponseMinutes: 25,
          badges: [{ id: 'top1', label: 'Hạng 1' }],
        } as any,
      ],
      eventDetails: [],
    });

    expect(xlsxBytes instanceof Uint8Array).toBe(true);
    expect(xlsxBytes.length).toBeGreaterThan(200);
    // ZIP/OOXML magic signature "PK\x03\x04"
    expect(xlsxBytes[0]).toBe(0x50);
    expect(xlsxBytes[1]).toBe(0x4b);
  });

  it('allows writer role on /profile and renders Change Password shortcut in StandaloneBlogDeskPage', async () => {
    const writerUser = {
      ...DEMO_USERS.writer,
      email: 'vietbai@khongtunhi.com',
      name: 'Biên tập viên KTN',
      role: 'writer' as const,
    };
    saveStoredSession(writerUser, 'writer-test-token');
    vi.spyOn(ktnApi, 'verifySession').mockResolvedValue(writerUser);
    useUiStore.getState().setDemoMode(false);
    useAuthStore.setState({
      user: writerUser,
      authUser: writerUser,
      isLoading: false,
      isRestoring: false,
      error: null,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/profile']}>
          <AppRouter />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText('Biên tập viên KTN')).toBeInTheDocument();
    expect(screen.queryByTestId('role-forbidden-guard')).toBeNull();

    const qcDesk = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qcDesk}>
        <MemoryRouter initialEntries={['/dang-bai']}>
          <StandaloneBlogDeskPage view="list" />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByTestId('desk-profile-password-link')).toHaveAttribute('href', '/profile');
  });
});
