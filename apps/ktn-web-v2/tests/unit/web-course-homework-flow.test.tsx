import React from 'react';
import { Readable } from 'node:stream';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TeacherWorkspace } from '@/features/teacher/components/TeacherWorkspace';
import { HomeworkPanel } from '@/features/learning/components/HomeworkPanel';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
// @ts-ignore local dev harness module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

function renderWithQuery(ui: React.ReactElement, initialEntries: string[] = ['/']) {
  const queryClient = createTestQueryClient();
  return {
    queryClient,
    ...render(
      <MemoryRouter initialEntries={initialEntries}>
        <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
      </MemoryRouter>
    ),
  };
}

async function callHarness(
  harness: ReturnType<typeof createLocalWorkerHarness>,
  method: string,
  url: string,
  body?: unknown,
  cookie?: string
) {
  const buf = body !== undefined ? Buffer.from(JSON.stringify(body)) : null;
  const req = Readable.from(buf ? [buf] : []) as Readable & {
    method: string;
    url: string;
    headers: Record<string, string>;
  };
  req.method = method;
  req.url = url;
  req.headers = {
    host: 'localhost:5173',
    'content-type': 'application/json',
    ...(cookie ? { cookie } : {}),
  };
  return new Promise<{ status: number; cookie: string; data: any }>((resolve) => {
    const headers: Record<string, string | string[]> = {};
    const res = {
      statusCode: 200,
      setHeader(k: string, v: string | string[]) {
        headers[k.toLowerCase()] = v;
      },
      end(data?: Buffer | string) {
        const txt = data ? Buffer.from(data).toString('utf8') : '';
        let json: any = null;
        try {
          json = JSON.parse(txt);
        } catch {
          // ignore non-json
        }
        const sc = headers['set-cookie'];
        const firstCookie = Array.isArray(sc) ? sc[0] : sc || '';
        resolve({
          status: this.statusCode,
          cookie: String(firstCookie).split(';')[0],
          data: json,
        });
      },
    };
    harness.handleRequest(req, res, () => resolve({ status: 404, cookie: '', data: null }));
  });
}

describe('Web-Course Student Homework Submission & Teacher Grading Flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    useUiStore.setState({ isDemoMode: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allows web-course buyer (taphong2002) to submit HSK2 L12-15, persists textAnswer cleanly, and surfaces to assigned teacher & admin', async () => {
    const harness = createLocalWorkerHarness();

    const stuLogin = await callHarness(harness, 'POST', '/api/ktn/auth/login', {
      email: 'taphong2002@gmail.com',
      password: 'ktn-session-verify',
    });
    expect(stuLogin.status).toBe(200);
    expect(stuLogin.data?.user?.classCode).toBeNull();
    const stuCookie = stuLogin.cookie;

    const uRes = await callHarness(
      harness,
      'GET',
      '/api/ktn/courses/units?courseId=6af2d9719a8b000002ad4bc0',
      undefined,
      stuCookie
    );
    expect(uRes.status).toBe(200);
    const l12Unit = (uRes.data?.units || []).find(
      (u: any) => Number(u.lessonNumber || u.num) === 12
    );
    expect(l12Unit).toBeTruthy();

    // Submit HSK 2 Lesson 12 & Lesson 15
    for (const lNum of [12, 15]) {
      const targetUnit = (uRes.data?.units || []).find(
        (u: any) => Number(u.lessonNumber || u.num) === lNum
      );
      const summary = `[Bài tập trực tiếp trên sách · HSK 2 Bài ${lNum}]\nĐã làm: 30/33 câu · Tự chấm: 28/30 câu (93%).`;
      const subRes = await callHarness(
        harness,
        'POST',
        '/api/ktn/homeworks',
        {
          courseId: '6af2d9719a8b000002ad4bc0',
          classCode: '',
          lessonNum: lNum,
          lessonTitle: targetUnit?.title || `Bài ${lNum}`,
          unitId: targetUnit?.unitId || targetUnit?._id || targetUnit?.id,
          fileUrl: '',
          fileType: 'text/plain',
          studentNote: summary,
          textAnswer: summary,
          submissionMode: 'text',
          attachments: [],
        },
        stuCookie
      );
      expect(subRes.status).toBe(200);
      expect(subRes.data?.ok).toBe(true);
      expect(subRes.data?.syncStatus).toBe('synced');
      expect(subRes.data?.homework?.attachments).toEqual([]);
      expect(subRes.data?.homework?.workbook_answers?.textAnswer).toBe(summary);
    }

    // Also verify live_both student (hoangngan) web-course submission appears in teacher GET /api/ktn/homeworks even when class_code is empty
    const stuList = await callHarness(harness, 'GET', '/api/ktn/homeworks', undefined, stuCookie);
    expect(stuList.status).toBe(200);
    expect(stuList.data?.homeworks?.length).toBe(2);

    const tLogin = await callHarness(harness, 'POST', '/api/ktn/auth/login', {
      email: 'linh.lam@khongtunhi.com',
      password: 'ktn-session-verify',
    });
    expect(tLogin.status).toBe(200);
    const tCookie = tLogin.cookie;

    const tList = await callHarness(harness, 'GET', '/api/ktn/homeworks', undefined, tCookie);
    expect(tList.status).toBe(200);
    const taphongItems = (tList.data?.homeworks || []).filter(
      (h: any) => h.student_email === 'taphong2002@gmail.com'
    );
    expect(taphongItems).toHaveLength(2);

    const aLogin = await callHarness(harness, 'POST', '/api/ktn/auth/login', {
      email: 'quanly@khongtunhi.com',
      password: 'ktn-session-verify',
    });
    const aList = await callHarness(harness, 'GET', '/api/ktn/homeworks', undefined, aLogin.cookie);
    expect(
      (aList.data?.homeworks || []).filter((h: any) => h.student_email === 'taphong2002@gmail.com')
    ).toHaveLength(2);

    // Teacher grades L12 web-course submission
    const hwL12 = taphongItems.find((h: any) => Number(h.lesson_num) === 12);
    const gradeRes = await callHarness(
      harness,
      'POST',
      '/api/ktn/homeworks/grade',
      {
        id: hwL12.id,
        score: 9.5,
        status: 'graded',
        teacherFeedback: 'Làm tốt phần nghe hiểu HSK 2 Bài 12!',
      },
      tCookie
    );
    expect(gradeRes.status).toBe(200);
    expect(gradeRes.data?.ok).toBe(true);
    expect(gradeRes.data?.homework?.score).toBe(9.5);

    // Student sees graded result immediately
    const stuAfterGrade = await callHarness(harness, 'GET', '/api/ktn/homeworks', undefined, stuCookie);
    const gradedHw = (stuAfterGrade.data?.homeworks || []).find((h: any) => Number(h.lesson_num) === 12);
    expect(gradedHw?.status).toBe('graded');
    expect(gradedHw?.score).toBe(9.5);
    expect(gradedHw?.teacher_feedback).toBe('Làm tốt phần nghe hiểu HSK 2 Bài 12!');
  });

  it('renders TeacherWorkspace Web Course tab and opens TeacherGradingPopup without duplicating textAnswer', async () => {
    useAuthStore.setState({
      user: {
        id: 'GV-KTN-08',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
        role: 'teacher',
        roles: ['teacher'],
        classCode: 'YCT2-04',
        assignedClasses: ['YCT2-04'],
        assignedCourses: ['6af2d9719a8b000002ad4bc0'],
        hasLiveClass: true,
        hasOnlineCourses: true,
        onlineCourses: [],
      },
    });
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getCourseGrantRequests').mockResolvedValue({
      ok: true,
      requests: [],
      pendingCount: 0,
    });
    vi.spyOn(ktnApi, 'getClasses').mockResolvedValue([
      {
        id: 'YCT2-04',
        name: 'YCT 2',
        teacher_code: 'GV-KTN-08',
        teacher_email: 'linh.lam@khongtunhi.com',
        teacher_name: 'Cô Lâm Mỹ Linh',
        schedule: '19:30 T3/T6',
        total_lessons: 25,
        current_lesson: 18,
        active: true,
      },
    ]);
    vi.spyOn(ktnApi, 'getTeacherClassSheet').mockResolvedValue({
      ok: true,
      classCode: 'YCT2-04',
      students: [],
      sessions: [],
      homeworks: [],
      attendance: [],
      stats: { totalStudents: 0, totalSessions: 0, pendingHomeworks: 0 },
    } as any);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([
      {
        id: 'HW-taphong2002@gmail.com-6af2d9719a8b000002ad4bc0-L12',
        student_code: 'KTN-2026-TAPHON',
        student_email: 'taphong2002@gmail.com',
        student_name: 'Tạ Phong Võ',
        class_code: null,
        course_id: '6af2d9719a8b000002ad4bc0',
        lesson_num: 12,
        lesson_title: 'Bài 12: Ở đây lạnh hơn Bắc Kinh nhiều',
        file_url: '',
        file_type: 'text',
        attachments: [],
        workbook_answers: { textAnswer: 'Kết quả làm bài: 28/30 câu đúng.' },
        student_note: 'Kết quả làm bài: 28/30 câu đúng.',
        status: 'pending',
        score: null,
        teacher_feedback: null,
        submitted_at: new Date().toISOString(),
      },
    ]);

    renderWithQuery(<TeacherWorkspace />, ['/teacher']);

    const webTab = await screen.findByTestId('web-courses-sidebar-item');
    fireEvent.click(webTab);

    const panel = await screen.findByTestId('teacher-web-course-homeworks-panel');
    expect(panel.textContent).toContain('Tạ Phong Võ');
    expect(panel.textContent).toContain('HSK2 3.0 · Bài 12');

    const gradeBtn = await screen.findByTestId(
      'grade-web-hw-btn-HW-taphong2002@gmail.com-6af2d9719a8b000002ad4bc0-L12'
    );
    fireEvent.click(gradeBtn);

    const popup = await screen.findByTestId('teacher-grading-popup');
    expect(popup.textContent).toContain('HSK2 3.0 · Bài 12');
    // textAnswer and identical student_note must NOT render twice
    const matches = popup.textContent?.match(/Kết quả làm bài: 28\/30 câu đúng\./g) || [];
    expect(matches.length).toBe(1);
  });

  it('displays top submitted banner and graded info on HomeworkPanel immediately when existingSubmission is present', async () => {
    renderWithQuery(
      <HomeworkPanel
        courseId="6af2d9719a8b000002ad4bc0"
        lessonNum={12}
        lessonTitle="Bài 12"
        classCode=""
        homeworkAssignment={{
          assigned: true,
          mandatory: true,
          title: 'Bài tập Bài 12',
          instructions: 'Làm bài tập',
          allowedTypes: ['text', 'image', 'audio'],
          maxFiles: 3,
        }}
        sbtMaterial={{
          id: 'sbt-hsk2',
          title: 'SBT HSK 2',
          type: 'sbt_pdf',
          url: '/assets/pdf/HSK2_SBT.pdf#page=100',
        }}
        existingSubmission={{
          id: 'HW-taphong-12',
          student_email: 'taphong2002@gmail.com',
          student_name: 'Tạ Phong Võ',
          class_code: null,
          course_id: '6af2d9719a8b000002ad4bc0',
          lesson_num: 12,
          lesson_title: 'Bài 12',
          file_url: '',
          file_type: 'text',
          attachments: [],
          student_note: 'Đã làm 30/33 câu.',
          status: 'graded',
          score: 9.5,
          teacher_feedback: 'Rất tốt!',
          submitted_at: new Date().toISOString(),
        }}
        isSubmitting={false}
        onSubmitHomework={vi.fn(async () => {})}
      />
    );

    const topBanner = await screen.findByTestId('homework-top-submitted-banner');
    expect(topBanner.textContent).toContain('Đã chấm điểm: 9.5/10');
    expect(topBanner.textContent).toContain('Rất tốt!');

    const pill = await screen.findByTestId('overlay-submitted-pill');
    expect(pill.textContent).toContain('Đã nộp bài');

    const submitBtn = screen.getByTestId('overlay-check-submit-btn');
    expect(submitBtn.textContent).toContain('Cập nhật & Nộp lại');
  });
});
