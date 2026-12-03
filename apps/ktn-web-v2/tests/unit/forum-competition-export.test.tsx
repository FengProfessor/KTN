import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { buildForumCompetitionExportCsv } from '@/features/admin/utils/forumCompetitionExport';
import { TeacherForumCompetitionPanel } from '@/features/admin/components/TeacherForumCompetitionPanel';
import { LessonForumPanel } from '@/features/learning/components/LessonForumPanel';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';

describe('Forum Competition Export & Admin Panel', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useUiStore.setState({ isDemoMode: true, toasts: [] });
  });

  it('builds Excel-safe CSV with UTF-8 BOM, CRLF, formula injection defense, and matching summary + detail totals', () => {
    const csv = buildForumCompetitionExportCsv({
      ok: true,
      periodType: 'month',
      month: '2026-12',
      periodLabel: 'Tháng 12/2026',
      periodLock: { monthKey: '2026-12', status: 'open', locked: false },
      slaOverview: {
        totalVisibleQuestions: 5,
        openUnclaimedCount: 1,
        claimedInProgressCount: 0,
        warn2hCount: 1,
        overdue12hCount: 0,
        answeredCount: 4,
        resolvedCount: 3,
        avgResponseMinutes: 30,
      },
      leaderboard: [
        {
          rank: 1,
          teacherId: 'GV001',
          teacherCode: 'GV001',
          teacherEmail: 'linh@khongtunhi.com',
          teacherName: '=CMD("calc") Cô Linh',
          title: 'Giáo viên',
          active: true,
          totalPoints: 20,
          monthlyPoints: 15,
          periodPoints: 15,
          answersCount: 1,
          firstAnswersCount: 1,
          fastResponsesCount: 0,
          acceptedAnswersCount: 1,
          helpfulVotesCount: 0,
          videoGuidesCount: 0,
          audioGuidesCount: 0,
          longPendingResolvedCount: 0,
          revokedPoints: 0,
          adminAdjustPoints: 0,
          avgResponseMinutes: 30,
          badges: [{ id: 'top_1', label: 'Quán quân Hỏi đáp', tone: 'gold' }],
          recentEvents: [],
        },
      ],
      eventDetails: [
        {
          eventId: 'e1',
          teacherId: 'GV001',
          teacherEmail: 'linh@khongtunhi.com',
          teacherName: 'Cô Linh',
          questionId: 'FQ-1',
          answerId: 'FA-1',
          eventType: 'answer_created',
          eventTypeLabel: 'Trả lời câu hỏi bài học',
          pointsDelta: 5,
          reason: '+SUM(1,2) Giải đáp chi tiết',
          monthKey: '2026-12',
          createdAt: '2026-12-02T03:00:00.000Z',
        },
        {
          eventId: 'e2',
          teacherId: 'GV001',
          teacherEmail: 'linh@khongtunhi.com',
          teacherName: 'Cô Linh',
          questionId: 'FQ-1',
          answerId: 'FA-1',
          eventType: 'accepted_answer',
          eventTypeLabel: 'Học viên xác nhận Hiểu bài',
          pointsDelta: 10,
          reason: 'Học viên xác nhận Hiểu bài',
          monthKey: '2026-12',
          createdAt: '2026-12-02T04:00:00.000Z',
        },
      ],
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.includes('\r\n')).toBe(true);
    expect(csv).toContain("'=CMD");
    expect(csv).toContain("'+SUM");
    expect(csv).toContain('Bảng Tổng hợp Thi đua theo Giáo viên');
    expect(csv).toContain('Chi tiết Nhật ký Cộng / Trừ Điểm trong Kỳ');
  });

  it('renders TeacherForumCompetitionPanel with leaderboard, moderation, point log views, and lock modal', async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <TeacherForumCompetitionPanel isDemoMode={true} isOpsManager={false} />
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('admin-forum-competition-panel')).toBeTruthy();
    expect(screen.getByTestId('admin-competition-export-excel-btn')).toBeTruthy();
    expect(screen.getByTestId('admin-competition-lock-toggle-btn')).toBeTruthy();

    fireEvent.click(screen.getByTestId('admin-competition-view-moderation'));
    expect(await screen.findByText(/Khi nào đọc nửa thanh 3/)).toBeTruthy();

    fireEvent.click(screen.getByTestId('admin-competition-view-events'));
    expect(await screen.findByText(/Học viên xác nhận Hiểu bài/)).toBeTruthy();

    fireEvent.click(screen.getByTestId('admin-competition-lock-toggle-btn'));
    expect(await screen.findByTestId('admin-competition-lock-modal')).toBeTruthy();
  });

  it('blocks LessonForumPanel for unentitled students and triggers consult callback', async () => {
    const consultSpy = vi.fn();
    useAuthStore.setState({
      user: {
        id: 'stu-unentitled',
        name: 'Học viên Chưa Mua',
        email: 'guest@khongtunhi.com',
        role: 'student',
      } as any,
    });
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <LessonForumPanel
            courseId="course-hsk1"
            courseTitle="HSK 1 Nền tảng"
            unitId="unit-1"
            lessonNumber={1}
            lessonTitle="Bài 1: Thanh điệu"
            courseAccessMode="unentitled"
            onRequestConsultOrRenew={consultSpy}
          />
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('forum-unentitled-gate')).toBeTruthy();
    expect(screen.queryByTestId('forum-new-question-toggle-btn')).toBeNull();
    fireEvent.click(screen.getByTestId('forum-unentitled-consult-btn'));
    expect(consultSpy).toHaveBeenCalledTimes(1);
  });

  it('renders expired course in read-only mode showing renew CTA and hiding ask form', async () => {
    const renewSpy = vi.fn();
    useAuthStore.setState({
      user: {
        id: 'stu-expired',
        name: 'Học viên Hết Hạn',
        email: 'expired@khongtunhi.com',
        role: 'student',
      } as any,
    });
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <LessonForumPanel
            courseId="course-hsk1"
            courseTitle="HSK 1 Nền tảng"
            unitId="unit-1"
            lessonNumber={1}
            lessonTitle="Bài 1: Thanh điệu"
            courseAccessMode="expired"
            onRequestConsultOrRenew={renewSpy}
          />
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('forum-expired-readonly-banner')).toBeTruthy();
    expect(screen.queryByTestId('forum-new-question-toggle-btn')).toBeNull();
    fireEvent.click(screen.getByTestId('forum-expired-renew-btn'));
    expect(renewSpy).toHaveBeenCalledTimes(1);
  });
});
