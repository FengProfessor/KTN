import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { getRoleNavigation } from '@/app/navigation/navigationConfig';
import { TeacherHome } from '@/features/teacher/components/TeacherHome';
import { TeacherWorkspace } from '@/features/teacher/components/TeacherWorkspace';
import { TeacherForumInbox } from '@/features/teacher/components/TeacherForumInbox';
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

function renderApp(ui: React.ReactElement, initialEntries: string[] = ['/']) {
  const qc = createQc();
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <QueryClientProvider client={qc}>
        {ui}
        <LocationProbe />
      </QueryClientProvider>
    </MemoryRouter>
  );
}

describe('Teacher Portal Redesign UX & Logic Regression Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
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
    vi.restoreAllMocks();
  });

  it('1. Streamlines teacher desktop & mobile navigation with Games/classroom tools and Q&A last without duplicate Profile', () => {
    const viNav = getRoleNavigation('teacher', 'vi');
    expect(viNav.desktop.map((i) => i.label)).toEqual([
      'Lịch dạy',
      'Lớp học',
      'Trò chơi',
      '60 Bộ thủ',
      'Flashcards',
      'Tin nhắn',
      'Hỏi đáp',
    ]);
    expect(viNav.mobile.map((i) => i.label)).toEqual([
      'Lịch dạy',
      'Lớp học',
      'Trò chơi',
      'Tin nhắn',
      'Hỏi đáp',
    ]);
    expect(viNav.desktop.some((i) => i.to === '/profile')).toBe(false);
    expect(viNav.desktop[viNav.desktop.length - 1]?.to).toBe('/teacher?tab=forum');
    expect(viNav.desktop.find((i) => i.to === '/teacher?tab=forum')?.badgeKey).toBe('forum');
    expect(viNav.mobile.find((i) => i.to === '/teacher?tab=forum')?.badgeKey).toBe('forum');

    const enNav = getRoleNavigation('teacher', 'en');
    expect(enNav.desktop.map((i) => i.label)).toEqual([
      'Schedule',
      'Classes',
      'Games',
      '60 Radicals',
      'Flashcards',
      'Messages',
      'Q&A',
    ]);
    expect(enNav.mobile.map((i) => i.label)).toEqual([
      'Schedule',
      'Classes',
      'Games',
      'Messages',
      'Q&A',
    ]);
  });

  it('2. TeacherHome renders Google Calendar week grid, global Pending pill, Buổi N without /25, and 3-action popover', async () => {
    const todayDow = new Date(Date.now() + 7 * 3600 * 1000).getUTCDay();
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'Lớp YCT 2',
        teacher_code: 'GV-01',
        teacher_email: 'linh.lam@khongtunhi.com',
        teacher_name: 'Cô Lâm Mỹ Linh',
        schedule: '19:00',
        total_lessons: 25,
        current_lesson: 6,
        active: true,
        scheduleStatus: 'confirmed',
        scheduleConfig: {
          classCode: 'YCT2-04',
          daysOfWeek: [todayDow],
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
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([
      {
        id: 'HW-1',
        student_name: 'Bé Minh Anh',
        student_email: 'minhanh@khongtunhi.com',
        class_code: 'YCT2-04',
        course_id: 'c1',
        lesson_num: 5,
        lesson_title: 'Bài 5',
        file_url: 'https://cdn.example.com/a.mp3',
        file_type: 'audio/mpeg',
        attachments: [],
        status: 'pending',
        submitted_at: new Date().toISOString(),
      },
    ]);
    vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);

    renderApp(<TeacherHome />);

    await waitFor(() => {
      expect(screen.getByTestId('global-pending-grading-pill')).toHaveTextContent('Chờ chấm (1)');
    });
    expect(screen.getByTestId('teacher-calendar-week-grid')).toBeInTheDocument();
    expect(screen.queryByTestId('teacher-home-kpi-pending')).not.toBeInTheDocument();

    const todayStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const block = await screen.findByTestId(`calendar-block-YCT2-04-${todayStr}`);
    expect(block).toHaveTextContent('YCT2-04');
    expect(block).toHaveTextContent('Buổi 6');
    expect(block.textContent).not.toContain('/25');

    fireEvent.click(block);
    const popover = await screen.findByTestId('calendar-session-popover');
    expect(popover).toHaveTextContent('Đã dạy');
    expect(popover).toHaveTextContent('Hoãn');
    expect(popover).toHaveTextContent('Mở lớp');
  });

  it('3. TeacherWorkspace renders Google Sheet matrix with 4-button attendance mini-menu & 1-click All Present', async () => {
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'Lớp YCT 2',
        teacher_code: 'GV-01',
        teacher_email: 'linh.lam@khongtunhi.com',
        teacher_name: 'Cô Lâm Mỹ Linh',
        schedule: '19:00 T3 & T5',
        total_lessons: 25,
        current_lesson: 6,
        active: true,
      } as any,
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getStudents').mockResolvedValue([
      { code: 'HS-01', name: 'Nguyễn Hoàng Ngân', email: 'an@ktn.com', class_code: 'YCT2-04', has_live_class: true, has_online_courses: false, online_courses: [], studentCase: 'sll_only' },
      { code: 'HS-02', name: 'Trần Minh Khôi', email: 'binh@ktn.com', class_code: 'YCT2-04', has_live_class: true, has_online_courses: false, online_courses: [], studentCase: 'sll_only' },
    ]);
    vi.spyOn(ktnApi, 'getAttendance').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      sessionNum: 6,
      records: [
        { student_email: 'an@ktn.com', session_num: 6, status: 'absent_unexcused' },
        { student_email: 'binh@ktn.com', session_num: 6, status: 'late' },
      ],
    } as any);
    const saveAttSpy = vi.spyOn(ktnApi, 'saveAttendance').mockResolvedValue({ ok: true } as any);

    renderApp(<TeacherWorkspace />, ['/teacher?class=YCT2-04']);

    const anCell = await screen.findByTestId('sheet-att-cell-an@ktn.com-S6');
    expect(anCell).toHaveTextContent('Vắng');

    // Click cell opens 4-button attendance mini-menu & auto-saves single cell immediately
    fireEvent.click(anCell);
    expect(await screen.findByTestId('att-cell-menu')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('att-menu-btn-late'));

    await waitFor(() => {
      expect(saveAttSpy).toHaveBeenCalledTimes(1);
    });
    expect(saveAttSpy.mock.calls[0][0].records).toEqual([
      expect.objectContaining({ studentEmail: 'an@ktn.com', status: 'late' }),
    ]);

    // 1-click All Present saves all students
    fireEvent.click(screen.getByTestId('sheet-all-present-btn-6'));
    await waitFor(() => {
      expect(saveAttSpy).toHaveBeenCalledTimes(2);
    });
    expect(saveAttSpy.mock.calls[1][0].records).toHaveLength(2);
    expect(saveAttSpy.mock.calls[1][0].records.every((r) => r.status === 'present')).toBe(true);
  });

  it('4. Global Chờ chấm (N) drawer and deep-linked ?hwId= open focused Grading Popup with 1-tap score pills & feedback chips', async () => {
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'Lớp YCT 2',
        teacher_code: 'GV-01',
        teacher_email: 'linh.lam@khongtunhi.com',
        teacher_name: 'Cô Lâm Mỹ Linh',
        schedule: '19:00 T3',
        total_lessons: 25,
        current_lesson: 5,
        active: true,
      } as any,
    ]);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([
      {
        id: 'HW-P1',
        student_name: 'Nguyễn Hoàng Ngân',
        student_email: 'ngan@ktn.com',
        class_code: 'YCT2-04',
        course_id: 'c1',
        lesson_num: 501,
        lesson_title: 'Bài 1',
        file_url: 'https://cdn.example.com/vo.jpg',
        file_type: 'image/jpeg',
        attachments: [],
        status: 'pending',
        submitted_at: new Date().toISOString(),
      },
      {
        id: 'HW-G1',
        student_name: 'Đã Chấm',
        student_email: 'dacham@ktn.com',
        class_code: 'YCT2-04',
        course_id: 'c1',
        lesson_num: 501,
        lesson_title: 'Bài 1',
        file_url: '',
        file_type: 'text',
        attachments: [],
        status: 'graded',
        score: 9,
        submitted_at: new Date().toISOString(),
      },
    ]);
    vi.spyOn(ktnApi, 'getClassSessions').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getStudents').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getAttendance').mockResolvedValue({ records: [] } as any);

    renderApp(<TeacherWorkspace />, ['/teacher?class=YCT2-04']);

    await waitFor(() => {
      expect(screen.getByTestId('global-pending-grading-pill')).toHaveTextContent('Chờ chấm (1)');
    });
    const pill = screen.getByTestId('global-pending-grading-pill');
    fireEvent.click(pill);

    expect(await screen.findByTestId('pending-drawer-item-HW-P1')).toBeInTheDocument();
    expect(screen.queryByTestId('pending-drawer-item-HW-G1')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('pending-drawer-item-HW-P1'));
    expect(await screen.findByTestId('teacher-grading-form')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('teacher-score-pill-10'));
    expect((screen.getByTestId('teacher-score-input') as HTMLInputElement).value).toBe('10');

    fireEvent.click(screen.getByTestId('teacher-feedback-chip-0'));
    expect((screen.getByTestId('teacher-feedback-input') as HTMLTextAreaElement).value).toContain('Phát âm rõ');
  });

  it('5. TeacherForumInbox keeps slim leaderboard strip + modal, isolates per-question drafts, and routes video uploads to +5pt videoUrl', async () => {
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([
      { id: 'c1', code: 'HSK1', title: 'Khóa học HSK 1' } as any,
    ]);
    vi.spyOn(ktnApi, 'getForumLeaderboard').mockResolvedValue({
      ok: true,
      month: '2026-11',
      openQuestionsCount: 2,
      totalQuestionsCount: 2,
      leaderboard: [
        {
          teacherId: 'GV-01',
          teacherEmail: 'linh.lam@khongtunhi.com',
          teacherName: 'Cô Lâm Mỹ Linh',
          title: 'Giáo viên',
          active: true,
          totalPoints: 23,
          monthlyPoints: 23,
          answersCount: 2,
          acceptedAnswersCount: 1,
          helpfulVotesCount: 0,
          videoGuidesCount: 1,
          longPendingResolvedCount: 0,
          recentEvents: [],
        },
      ],
    });
    vi.spyOn(ktnApi, 'getForumQuestions').mockResolvedValue({
      ok: true,
      questions: [
        {
          id: 'fq-1',
          course_id: 'c1',
          unit_id: 'u1',
          lesson_num: 1,
          lesson_title_snapshot: 'Bài 1',
          student_id: 's1',
          student_name: 'Thảo Vy',
          title: 'Hỏi thanh 3',
          content: 'Tại sao 你好 đọc thành ní hǎo?',
          status: 'open',
          answer_count: 0,
          answers: [],
          created_at: new Date().toISOString(),
        },
        {
          id: 'fq-2',
          course_id: 'c1',
          unit_id: 'u2',
          lesson_num: 2,
          lesson_title_snapshot: 'Bài 2',
          student_id: 's2',
          student_name: 'Minh Khôi',
          title: 'Phân biệt 会 và 能',
          content: 'Khác nhau thế nào ạ?',
          status: 'open',
          answer_count: 0,
          answers: [],
          created_at: new Date().toISOString(),
        },
      ],
      summary: { total: 2, openCount: 2, claimedCount: 0, answeredCount: 0, resolvedCount: 0 },
    } as any);

    const uploadSpy = vi.spyOn(ktnApi, 'uploadFileWithProgress').mockResolvedValue({
      fileUrl: 'https://cdn.example.com/guide.mp4',
      fileType: 'video/mp4',
      size: 2048,
    } as any);
    const answerSpy = vi.spyOn(ktnApi, 'createForumAnswer').mockResolvedValue({
      ok: true,
      pointsAwarded: 10,
      answer: { id: 'ans-1' } as any,
    } as any);

    renderApp(<TeacherForumInbox />, ['/teacher/forum']);

    await waitFor(() => {
      expect(screen.getByTestId('teacher-forum-my-points')).toHaveTextContent('23 điểm');
      expect(screen.getByTestId('teacher-forum-leaderboard')).toHaveTextContent('Hạng #1');
    });

    // Open leaderboard modal
    fireEvent.click(screen.getByTestId('teacher-forum-open-leaderboard-btn'));
    expect(await screen.findByTestId('teacher-forum-leaderboard-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Đóng bảng xếp hạng'));

    // Draft isolation across fq-1 and fq-2
    fireEvent.click(screen.getByTestId('teacher-open-answer-btn-fq-1'));
    fireEvent.change(await screen.findByTestId('teacher-forum-answer-textarea'), {
      target: { value: 'Nháp câu 1' },
    });
    fireEvent.click(screen.getByTestId('teacher-open-answer-btn-fq-2'));
    expect((await screen.findByTestId('teacher-forum-answer-textarea') as HTMLTextAreaElement).value).toBe('');
    fireEvent.click(screen.getByTestId('teacher-open-answer-btn-fq-1'));
    expect((await screen.findByTestId('teacher-forum-answer-textarea') as HTMLTextAreaElement).value).toBe('Nháp câu 1');

    // Unified attachment rejects >100MB video, and routes valid video into videoUrl (+5đ)
    const unifiedInput = screen.getByTestId('teacher-forum-extra-attachment-input') as HTMLInputElement;
    const hugeVid = new File(['x'], 'too-big.mp4', { type: 'video/mp4' });
    Object.defineProperty(hugeVid, 'size', { value: 105 * 1024 * 1024 });
    fireEvent.change(unifiedInput, { target: { files: [hugeVid] } });
    expect(uploadSpy).not.toHaveBeenCalled();

    const validVid = new File(['v'], 'guide.mp4', { type: 'video/mp4' });
    Object.defineProperty(validVid, 'size', { value: 2048 });
    fireEvent.change(unifiedInput, { target: { files: [validVid] } });

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1);
    });
    await screen.findByText(/Đã đính kèm video hướng dẫn/i);

    fireEvent.click(screen.getByTestId('teacher-submit-forum-answer-btn'));
    await waitFor(() => {
      expect(answerSpy).toHaveBeenCalledTimes(1);
    });
    expect(answerSpy.mock.calls[0][0].videoUrl).toBe('https://cdn.example.com/guide.mp4');
  });
});
