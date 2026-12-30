import crypto from 'node:crypto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { TeacherForumInbox } from '@/features/teacher/components/TeacherForumInbox';
import { TeacherGradingPopup } from '@/features/teacher/components/TeacherGradingPopup';
import { LearningPage } from '@/features/learning/components/LearningPage';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { clearStoredSession, ktnApi, saveStoredSession } from '@/services/api/ktnApiClient';

const SESSION_SECRET = 'ktn-v31440-ui-secret-2026';
const HSK1_COURSE_ID = '6adadba969897b0002482ca5';

function signJwt(payload: Record<string, unknown>, secret = SESSION_SECRET): string {
  const nowMs = Date.now();
  const bodyB64 = Buffer.from(
    JSON.stringify({
      ...payload,
      jti: `sess_${nowMs}_${Math.random().toString(36).slice(2, 10)}`,
      authTime: nowMs,
      iat: nowMs,
      exp: nowMs + 3600_000,
    }),
    'utf8'
  ).toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', secret)
    .update(bodyB64)
    .digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

const LocationProbe: React.FC = () => {
  const loc = useLocation();
  return <div data-testid="location-probe">{`${loc.pathname}${loc.search}`}</div>;
};

describe('v3.14.40 UI regressions (grading toast, forum delta counters & learning tab switch)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearStoredSession();
    useUiStore.setState({ toasts: [], isDemoMode: false });
    useAuthStore.setState({ user: null, isLoading: false, isRestoring: false, error: null });
  });

  afterEach(() => {
    clearStoredSession();
    vi.restoreAllMocks();
  });

  it('1. TeacherGradingPopup shows awarded contribution points in success toast', async () => {
    const teacherUser = {
      id: 'GV-V31440-01',
      code: 'GV-V31440-01',
      name: 'Cô Test Một',
      email: 'gv1.v31440@khongtunhi.com',
      role: 'teacher' as const,
      roles: ['teacher' as const],
      classCode: null,
      hasLiveClass: false,
      hasOnlineCourses: false,
      onlineCourses: [],
      assignedClasses: [],
      assignedCourses: [HSK1_COURSE_ID],
    };
    saveStoredSession(
      teacherUser,
      signJwt({ email: teacherUser.email, name: teacherUser.name, role: 'teacher' })
    );
    vi.spyOn(ktnApi, 'gradeHomework').mockResolvedValue({
      syncStatus: 'synced',
      pointsAwarded: 8,
      homework: {
        id: 'HW-POPUP-1',
        student_email: 'hs1.v31440@khongtunhi.com',
        student_name: 'Bé Test',
        course_id: HSK1_COURSE_ID,
        lesson_num: 3,
        lesson_title: 'Bài 3',
        file_url: '',
        file_type: 'text',
        attachments: [],
        status: 'graded',
        score: 9,
        teacher_feedback: 'Tốt lắm!',
        submitted_at: new Date().toISOString(),
      },
    });

    render(
      <TeacherGradingPopup
        open={true}
        onClose={vi.fn()}
        homework={{
          id: 'HW-POPUP-1',
          student_email: 'hs1.v31440@khongtunhi.com',
          student_name: 'Bé Test',
          course_id: HSK1_COURSE_ID,
          lesson_num: 3,
          lesson_title: 'Bài 3',
          file_url: '',
          file_type: 'text',
          attachments: [],
          status: 'pending',
          submitted_at: new Date().toISOString(),
        }}
      />
    );

    fireEvent.click(screen.getByTestId('teacher-score-pill-9'));
    fireEvent.click(screen.getByTestId('teacher-save-grade-btn'));

    await waitFor(() => {
      const toasts = useUiStore.getState().toasts;
      expect(toasts.some((t) => t.title.includes('+8 điểm đóng góp'))).toBe(true);
    });
  });

  it('2. TeacherForumInbox preserves "Đã trả lời (4)" when claiming on unanswered tab and applies exact deltas after grading', async () => {
    const teacherUser = {
      id: 'GV-V31440-01',
      code: 'GV-V31440-01',
      name: 'Cô Test Một',
      email: 'gv1.v31440@khongtunhi.com',
      role: 'teacher' as const,
      roles: ['teacher' as const],
      classCode: null,
      hasLiveClass: false,
      hasOnlineCourses: false,
      onlineCourses: [],
      assignedClasses: [],
      assignedCourses: [HSK1_COURSE_ID],
    };
    useAuthStore.setState({ user: teacherUser, isRestoring: false, isLoading: false });
    saveStoredSession(
      teacherUser,
      signJwt({ email: teacherUser.email, name: teacherUser.name, role: 'teacher' })
    );

    const pendingQ = {
      id: 'FQ-DELTA-1',
      course_id: HSK1_COURSE_ID,
      unit_id: 'unit-2',
      lesson_num: 2,
      lesson_title_snapshot: 'Bài 2',
      student_id: 'HS-DELTA-1',
      student_email: 'hs1.v31440@khongtunhi.com',
      student_name: 'Bé Test',
      title: '[Chấm bài tập] Bài 2',
      content: 'Nhờ cô chấm giúp bài 2',
      entry_type: 'homework_submission',
      homework_id: 'HW-DELTA-1',
      homework_status: 'pending',
      status: 'open' as const,
      answer_count: 0,
      answers: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const serverSummary = {
      total: 5,
      openCount: 1,
      unansweredCount: 1,
      claimedCount: 0,
      answeredCount: 4,
      resolvedCount: 1,
      homeworkPendingCount: 1,
    };

    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getForumLeaderboard').mockResolvedValue({
      ok: true,
      periodType: 'month',
      month: '2026-12',
      leaderboard: [],
    });
    vi.spyOn(ktnApi, 'getForumQuestions').mockResolvedValue({
      ok: true,
      questions: [pendingQ],
      totalCount: 5,
      openCount: 1,
      summary: serverSummary,
      pagination: { limit: 20, offset: 0, total: 1, hasMore: false },
    });
    vi.spyOn(ktnApi, 'claimForumQuestion').mockResolvedValue({
      ok: true,
      question: {
        ...pendingQ,
        status: 'claimed',
        claimed_by_teacher_id: teacherUser.code,
        claimed_by_teacher_name: teacherUser.name,
        claimed_by_email: teacherUser.email,
      },
    });
    vi.spyOn(ktnApi, 'createForumAnswer').mockResolvedValue({
      ok: true,
      pointsAwarded: 8,
      awardedEvents: [],
      answer: {
        id: 'FA-DELTA-1',
        question_id: pendingQ.id,
        author_email: teacherUser.email,
        author_name: teacherUser.name,
        author_role: 'teacher',
        content: 'Cô đã chấm bài tập số 2 của con rất cẩn thận nhé!',
        is_accepted: false,
        helpful_count: 0,
        created_at: new Date().toISOString(),
      },
      question: {
        ...pendingQ,
        status: 'answered',
        homework_status: 'graded',
        homework_score: 9.5,
        answer_count: 1,
        answers: [
          {
            id: 'FA-DELTA-1',
            question_id: pendingQ.id,
            author_email: teacherUser.email,
            author_name: teacherUser.name,
            author_role: 'teacher',
            content: 'Cô đã chấm bài tập số 2 của con rất cẩn thận nhé!',
            is_accepted: false,
            helpful_count: 0,
            created_at: new Date().toISOString(),
          },
        ],
      },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/teacher?tab=forum']}>
          <TeacherForumInbox />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('teacher-forum-filter-answered')).toHaveTextContent('Đã trả lời (4)');
      expect(screen.getByTestId('teacher-forum-filter-unanswered')).toHaveTextContent('Chưa trả lời (1)');
    });

    fireEvent.click(screen.getByTestId('teacher-claim-question-btn-FQ-DELTA-1'));
    await waitFor(() => {
      expect(screen.getByTestId('teacher-unclaim-question-btn-FQ-DELTA-1')).toBeInTheDocument();
    });
    expect(screen.getByTestId('teacher-forum-filter-answered')).toHaveTextContent('Đã trả lời (4)');
    expect(screen.getByTestId('teacher-forum-filter-unanswered')).toHaveTextContent('Chưa trả lời (1)');

    fireEvent.change(screen.getByTestId('teacher-forum-answer-textarea'), {
      target: { value: 'Cô đã chấm bài tập số 2 của con rất cẩn thận nhé!' },
    });
    fireEvent.click(screen.getByTestId('teacher-submit-forum-answer-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('teacher-forum-filter-unanswered')).toHaveTextContent('Chưa trả lời (0)');
      expect(screen.getByTestId('teacher-forum-filter-answered')).toHaveTextContent('Đã trả lời (5)');
    });
  });

  it('3. LearningPage switches to Homework tab and clears questionId when clicking "Làm bài tập →" from a forum deep link', async () => {
    const studentUser = {
      id: 'STU-V31440-1',
      code: 'KTN-V31440-HS1',
      name: 'Bé Test',
      email: 'hs1.v31440@khongtunhi.com',
      role: 'student' as const,
      roles: ['student' as const],
      classCode: null,
      hasLiveClass: false,
      hasOnlineCourses: true,
      onlineCourses: [
        {
          id: HSK1_COURSE_ID,
          code: 'HSK1-30',
          title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
          shortTitle: 'HSK1 3.0',
        },
      ],
    };
    useAuthStore.setState({ user: studentUser, isRestoring: false, isLoading: false });
    saveStoredSession(
      studentUser,
      signJwt({ email: studentUser.email, name: studentUser.name, role: 'student' })
    );

    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([
      {
        id: HSK1_COURSE_ID,
        code: 'HSK1-30',
        title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
        shortTitle: 'HSK1 3.0',
        lessonsCount: 15,
      } as never,
    ]);
    vi.spyOn(ktnApi, 'getCourseUnits').mockResolvedValue([
      {
        id: 'unit-2',
        courseId: HSK1_COURSE_ID,
        lessonNum: 2,
        lessonNumber: 2,
        title: 'Bài 2: Mình tên là Lý Văn',
        materials: [],
        audioTracks: [],
        homeworkAssignment: {
          assigned: true,
          mandatory: true,
          title: 'Bài tập Bài 2',
          instructions: 'Hoàn thành bài tập',
          allowedTypes: ['text'],
          maxFiles: 3,
        },
      } as never,
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getForumQuestions').mockResolvedValue({
      ok: true,
      questions: [],
      totalCount: 0,
      openCount: 0,
      summary: {
        total: 0,
        openCount: 0,
        unansweredCount: 0,
        claimedCount: 0,
        answeredCount: 0,
        resolvedCount: 0,
      },
    });
    vi.spyOn(ktnApi, 'getStudentMe').mockResolvedValue({
      ok: true,
      student: studentUser as never,
      onlineCourses: studentUser.onlineCourses as never,
    } as never);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter
          initialEntries={[
            `/learning?courseId=${HSK1_COURSE_ID}&lesson=2&tab=forum&questionId=FQ-HW-TEST`,
          ]}
        >
          <Routes>
            <Route
              path="/learning"
              element={
                <>
                  <LearningPage />
                  <LocationProbe />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('quick-go-homework-btn')).toBeInTheDocument();
    });
    expect(screen.getByTestId('location-probe').textContent).toContain('questionId=FQ-HW-TEST');

    fireEvent.click(screen.getByTestId('quick-go-homework-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('homework-submission-panel')).toBeInTheDocument();
      const locText = screen.getByTestId('location-probe').textContent || '';
      expect(locText).toContain('tab=homework');
      expect(locText).not.toContain('questionId=');
    });
  });
});
