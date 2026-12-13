import React from 'react';
import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
import { AppShell } from '@/app/layouts/AppShell';
import { getRoleNavigation } from '@/app/navigation/navigationConfig';
import { resolveHeaderTitle } from '@/app/navigation/roleRoutes';
import { AdminForumPage } from '@/features/admin/components/AdminForumPage';
import { clearStoredSession, ktnApi } from '@/services/api/ktnApiClient';
import { DEMO_COURSES } from '@/lib/demoData';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import type { KtnForumQuestion } from '@/types/ktn.types';

function signTestToken(
  payload: Record<string, any>,
  secret = 'ktn-v2-local-hmac-secret-2026'
): string {
  const data = {
    ...payload,
    jti: payload.jti || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
    iat: Date.now(),
    exp: Date.now() + 86400 * 1000,
  };
  const bodyB64 = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', secret)
    .update(bodyB64)
    .digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

async function callWorker(
  harness: any,
  method: string,
  path: string,
  token?: string,
  body?: unknown
) {
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await harness.workerModule.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
    harness.env
  );
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
}

function renderWithQuery(
  ui: React.ReactElement,
  initialEntries: string[] = ['/admin/forum']
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </MemoryRouter>
  );
}

function makeSampleQuestion(
  id: string,
  overrides: Partial<KtnForumQuestion> = {}
): KtnForumQuestion {
  const now = Date.now();
  return {
    id,
    course_id: '6adadba969897b0002482ca5',
    course_title: 'HSK 1 (3.0)',
    unit_id: 'unit-3',
    lesson_num: 3,
    lesson_number: 3,
    lesson_title_snapshot: 'Bài 3: Cảm ơn và xin lỗi',
    student_id: 'HS-01',
    student_email: 'minhanh@khongtunhi.com',
    student_name: 'Bé Nguyễn Minh Anh',
    title: `Câu hỏi ${id}`,
    content: `Nội dung chi tiết của ${id}`,
    attachments: [],
    status: 'open',
    slaStatus: 'normal',
    entry_type: 'qa',
    answer_count: 0,
    answers_count: 0,
    answersCount: 0,
    answers: [],
    created_at: new Date(now - 3 * 3600 * 1000).toISOString(),
    updated_at: new Date(now - 3 * 3600 * 1000).toISOString(),
    ...overrides,
  };
}

describe('Dedicated Admin Forum Management (/admin/forum)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    clearStoredSession();
    useUiStore.setState({
      lang: 'vi',
      isDemoMode: false,
      toasts: [],
      notifDropdownOpen: false,
    });
    useAuthStore.setState({
      user: {
        id: 'ADM-SENIOR-1',
        code: 'ADM-01',
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý cấp cao',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'senior',
        classCode: null,
        hasLiveClass: false,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
      isRestoring: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Worker filters overdue/hidden/entryType properly and scopes Ops Manager moderate rights to release_claim only', async () => {
    const harness = createLocalWorkerHarness();
    const seniorToken = signTestToken({
      id: 'ADM-1',
      email: 'giamdoc@khongtunhi.com',
      name: 'Quản lý cấp cao',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'senior',
    });
    const opsEmail = 'vanhanh@khongtunhi.com';
    const opsPass = 'OpsPass#2026';
    const createOps = await callWorker(
      harness,
      'PUT',
      '/api/ktn/admin/ops-managers',
      seniorToken,
      {
        email: opsEmail,
        name: 'Quản lý vận hành',
        active: true,
        password: opsPass,
      }
    );
    expect(createOps.status).toBe(200);
    const opsLogin = await callWorker(
      harness,
      'POST',
      '/api/ktn/auth/login',
      undefined,
      { identifier: opsEmail, password: opsPass }
    );
    expect(opsLogin.status).toBe(200);
    const opsToken = opsLogin.data.token as string;

    const nowMs = Date.now();
    harness.state.tables.ktn_forum_questions = [
      {
        id: 'FQ-OVERDUE-1',
        course_id: '6adadba969897b0002482ca5',
        unit_id: 'unit-1',
        lesson_num: 1,
        student_id: 'S1',
        student_email: 'sv1@khongtunhi.com',
        student_name: 'Bé An',
        title: 'Hỏi quá hạn >12h',
        content: 'Nội dung quá hạn',
        entry_type: 'qa',
        status: 'open',
        answer_count: 0,
        created_at: new Date(nowMs - 15 * 3600 * 1000).toISOString(),
        updated_at: new Date(nowMs - 15 * 3600 * 1000).toISOString(),
      },
      {
        id: 'FQ-CLAIMED-HW',
        course_id: '6af2d9719a8b000002ad4bc0',
        unit_id: 'unit-2',
        lesson_num: 2,
        student_id: 'S2',
        student_email: 'sv2@khongtunhi.com',
        student_name: 'Bé Bình',
        title: 'Bài tập đang giữ ca',
        content: 'Đã làm: 10/10 câu',
        entry_type: 'homework_submission',
        homework_id: 'HW-CLAIMED-2',
        homework_status: 'pending',
        status: 'claimed',
        claimed_by_teacher_id: 'GV-08',
        claimed_by_teacher_email: 'linh.lam@khongtunhi.com',
        claimed_by_teacher_name: 'Cô Lâm Mỹ Linh',
        claimed_at: new Date(nowMs - 20 * 60 * 1000).toISOString(),
        claim_expires_at: new Date(nowMs + 40 * 60 * 1000).toISOString(),
        answer_count: 0,
        created_at: new Date(nowMs - 2 * 3600 * 1000).toISOString(),
        updated_at: new Date(nowMs - 20 * 60 * 1000).toISOString(),
      },
      {
        id: 'FQ-HIDDEN-1',
        course_id: '6adadba969897b0002482ca5',
        unit_id: 'unit-1',
        lesson_num: 1,
        student_id: 'S3',
        student_email: 'sv3@khongtunhi.com',
        student_name: 'Bé Chi',
        title: 'Bài đã ẩn',
        content: 'Bài trùng',
        entry_type: 'qa',
        status: 'hidden',
        answer_count: 0,
        created_at: new Date(nowMs - 5 * 3600 * 1000).toISOString(),
        updated_at: new Date(nowMs - 5 * 3600 * 1000).toISOString(),
      },
    ];
    harness.state.tables.ktn_forum_answers = [
      {
        id: 'FA-VISIBLE-1',
        question_id: 'FQ-OVERDUE-1',
        author_id: 'GV-08',
        author_email: 'linh.lam@khongtunhi.com',
        author_name: 'Cô Lâm Mỹ Linh',
        author_role: 'teacher',
        content: 'Trả lời test ẩn',
        status: 'visible',
        created_at: new Date(nowMs - 60 * 1000).toISOString(),
        updated_at: new Date(nowMs - 60 * 1000).toISOString(),
      },
    ];

    // Reset FQ-OVERDUE-1 with no answer so overdue filter matches cleanly
    harness.state.tables.ktn_forum_answers = [
      {
        id: 'FA-OTHER',
        question_id: 'FQ-HIDDEN-1',
        author_id: 'GV-08',
        author_email: 'linh.lam@khongtunhi.com',
        author_name: 'Cô Lâm Mỹ Linh',
        author_role: 'teacher',
        content: 'Trả lời bài ẩn',
        status: 'visible',
        created_at: new Date(nowMs - 60 * 1000).toISOString(),
        updated_at: new Date(nowMs - 60 * 1000).toISOString(),
      },
    ];

    // Senior Admin summary excludes hidden from visible total & counts overdue + hidden accurately
    const seniorAll = await callWorker(
      harness,
      'GET',
      '/api/ktn/forum/questions?status=all',
      seniorToken
    );
    expect(seniorAll.status).toBe(200);
    expect(seniorAll.data.summary.total).toBe(2);
    expect(seniorAll.data.summary.overdueCount).toBe(1);
    expect(seniorAll.data.summary.hiddenCount).toBe(1);
    expect(seniorAll.data.questions.map((q: any) => q.id)).not.toContain('FQ-HIDDEN-1');

    const seniorOverdue = await callWorker(
      harness,
      'GET',
      '/api/ktn/forum/questions?status=overdue',
      seniorToken
    );
    expect(seniorOverdue.status).toBe(200);
    expect(seniorOverdue.data.questions.map((q: any) => q.id)).toEqual(['FQ-OVERDUE-1']);

    const seniorHidden = await callWorker(
      harness,
      'GET',
      '/api/ktn/forum/questions?status=hidden',
      seniorToken
    );
    expect(seniorHidden.status).toBe(200);
    expect(seniorHidden.data.questions.map((q: any) => q.id)).toEqual(['FQ-HIDDEN-1']);

    // Ops Manager NEVER sees hidden rows even if requesting status=hidden or includeHidden=1
    const opsHidden = await callWorker(
      harness,
      'GET',
      '/api/ktn/forum/questions?status=hidden&includeHidden=1',
      opsToken
    );
    expect(opsHidden.status).toBe(200);
    expect(opsHidden.data.questions).toEqual([]);
    expect(opsHidden.data.summary.hiddenCount).toBe(0);

    // Ops Manager CAN release_claim on a claimed question
    const opsRelease = await callWorker(
      harness,
      'POST',
      '/api/ktn/forum/moderate',
      opsToken,
      { targetType: 'question', targetId: 'FQ-CLAIMED-HW', action: 'release_claim' }
    );
    expect(opsRelease.status).toBe(200);
    expect(opsRelease.data.ok).toBe(true);
    expect(opsRelease.data.question.status).toBe('open');

    // Ops Manager CANNOT hide, resolve, or hide/unhide teacher answers
    for (const payload of [
      { targetType: 'question', targetId: 'FQ-OVERDUE-1', action: 'hide' },
      { targetType: 'question', targetId: 'FQ-OVERDUE-1', action: 'resolve' },
      { targetType: 'answer', targetId: 'FA-OTHER', action: 'hide' },
    ]) {
      const blocked = await callWorker(
        harness,
        'POST',
        '/api/ktn/forum/moderate',
        opsToken,
        payload
      );
      expect(blocked.status).toBe(403);
      expect(blocked.data.error).toBe('SENIOR_ADMIN_ONLY');
    }

    // Senior Admin CAN hide an answer
    const seniorHideAns = await callWorker(
      harness,
      'POST',
      '/api/ktn/forum/moderate',
      seniorToken,
      { targetType: 'answer', targetId: 'FA-OTHER', action: 'hide' }
    );
    expect(seniorHideAns.status).toBe(200);
    expect(seniorHideAns.data.answer.status).toBe('hidden');
  });

  it('2. AdminForumPage renders collapsed rows by default, expands in place with media & replies, supports Senior moderation & leaderboard shortcut', async () => {
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue(DEMO_COURSES);

    const q1 = makeSampleQuestion('q-1', {
      entry_type: 'homework_submission',
      homework_id: 'hw-1',
      homework_status: 'pending',
      title: 'Bài tập buổi 3',
      content:
        'Đã làm: 10/12 câu · Tự chấm trên sách: 9/10 câu đúng.\nGhi chú: Nhờ cô xem giúp câu viết lại.',
      attachments: [
        {
          id: 'att-img',
          name: 'bai-lam.jpg',
          url: 'https://cdn.khongtunhi.com/img-1.jpg',
          type: 'image',
          kind: 'image',
        },
        {
          id: 'att-vid',
          name: 'doc-bai.mp4',
          url: 'https://cdn.khongtunhi.com/vid-1.mp4',
          type: 'video',
          kind: 'video',
        },
      ],
      status: 'claimed',
      claimed_by_email: 'linh.lam@khongtunhi.com',
      claimed_by_teacher_name: 'Cô Lâm Mỹ Linh',
      answers: [
        {
          id: 'ans-1',
          question_id: 'q-1',
          teacher_id: 'GV-01',
          author_name: 'Cô Lâm Mỹ Linh',
          author_role: 'teacher',
          content: 'Cô đang nghe video đọc của em rồi nhé.',
          is_accepted: false,
          helpful_count: 1,
          status: 'visible',
          created_at: new Date().toISOString(),
        },
      ],
      answer_count: 1,
    });

    vi.spyOn(ktnApi, 'getForumQuestions').mockResolvedValue({
      ok: true,
      questions: [q1],
      totalCount: 1,
      openCount: 1,
      summary: {
        total: 1,
        openCount: 0,
        unansweredCount: 1,
        overdueCount: 0,
        claimedCount: 1,
        answeredCount: 0,
        resolvedCount: 0,
        homeworkTotalCount: 1,
        homeworkPendingCount: 1,
        qaTotalCount: 0,
        hiddenCount: 0,
      },
      pagination: { limit: 20, offset: 0, total: 1, hasMore: false },
    });
    const modSpy = vi.spyOn(ktnApi, 'moderateForumItem').mockResolvedValue({
      ok: true,
      revokedPoints: 5,
    });

    renderWithQuery(
      <Routes>
        <Route path="/admin/forum" element={<AdminForumPage />} />
        <Route
          path="/admin/teachers"
          element={<div data-testid="teachers-competition-dest">Teachers Competition</div>}
        />
      </Routes>,
      ['/admin/forum']
    );

    const row = await screen.findByTestId('admin-forum-row-q-1');
    // Compact row metadata visible before expand
    expect(row.textContent).toContain('Bài tập');
    expect(row.textContent).toContain('Minh Anh');
    expect(row.textContent).toContain('1 ảnh · 1 video');
    expect(row.textContent).toContain('1 bình luận');
    expect(screen.queryByTestId('admin-forum-detail-q-1')).toBeNull();
    // Senior Admin filter chip Đã ẩn is present
    expect(screen.getByTestId('admin-forum-filter-hidden')).toBeInTheDocument();

    // 1 tap expands thread in place showing student media, teacher comment, and Senior moderation buttons
    fireEvent.click(screen.getByTestId('admin-forum-toggle-q-1'));
    const detail = await screen.findByTestId('admin-forum-detail-q-1');
    expect(detail.textContent).toContain('Cô đang nghe video đọc của em rồi nhé.');
    const imgEl = detail.querySelector('img');
    const vidEl = detail.querySelector('video');
    expect(imgEl?.getAttribute('loading')).toBe('lazy');
    expect(vidEl?.getAttribute('preload')).toBe('none');

    // Senior Admin can hide individual teacher answer, hide question, resolve, release claim
    expect(screen.getByTestId('admin-forum-release-claim-q-1')).toBeInTheDocument();
    expect(screen.getByTestId('admin-forum-resolve-toggle-q-1')).toBeInTheDocument();
    expect(screen.getByTestId('admin-forum-hide-toggle-q-1')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('admin-forum-toggle-answer-ans-1'));
    await waitFor(() => {
      expect(modSpy).toHaveBeenCalledWith({
        targetType: 'answer',
        targetId: 'ans-1',
        action: 'hide',
      });
    });

    // Leaderboard shortcut navigates to /admin/teachers?subTab=competition
    fireEvent.click(screen.getByTestId('admin-forum-leaderboard-btn'));
    expect(await screen.findByTestId('teachers-competition-dest')).toBeInTheDocument();
  });

  it('3. Ops Manager UI hides Hidden filter, Close, Hide question, and Hide answer while keeping Release claim, Reply, and Load more', async () => {
    useAuthStore.setState({
      user: {
        id: 'OPS-01',
        code: 'OPS-01',
        email: 'ops@khongtunhi.com',
        name: 'Quản lý vận hành',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'ops',
        classCode: null,
        hasLiveClass: false,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
      isRestoring: false,
    });

    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue(DEMO_COURSES);
    const page1 = Array.from({ length: 20 }, (_, i) =>
      makeSampleQuestion(`ops-q-${i + 1}`, {
        status: i === 0 ? 'claimed' : 'open',
        claimed_by_teacher_name: i === 0 ? 'Cô Lâm Mỹ Linh' : null,
        claimed_by_email: i === 0 ? 'linh.lam@khongtunhi.com' : null,
        answers:
          i === 0
            ? [
                {
                  id: 'ans-ops-1',
                  question_id: 'ops-q-1',
                  teacher_id: 'GV-01',
                  author_name: 'Cô Lâm Mỹ Linh',
                  author_role: 'teacher',
                  content: 'Phản hồi giáo viên',
                  is_accepted: false,
                  helpful_count: 0,
                  status: 'visible',
                  created_at: new Date().toISOString(),
                },
              ]
            : [],
      })
    );
    const page2 = [makeSampleQuestion('ops-q-21', { title: 'Câu hỏi trang 2' })];

    const listSpy = vi
      .spyOn(ktnApi, 'getForumQuestions')
      .mockImplementation(async (params) => {
        if ((params?.offset || 0) >= 20) {
          return {
            ok: true,
            questions: page2,
            totalCount: 21,
            openCount: 21,
            summary: {
              total: 21,
              openCount: 20,
              unansweredCount: 20,
              overdueCount: 0,
              claimedCount: 1,
              answeredCount: 0,
              resolvedCount: 0,
            },
            pagination: { limit: 20, offset: 20, total: 21, hasMore: false },
          };
        }
        return {
          ok: true,
          questions: page1,
          totalCount: 21,
          openCount: 21,
          summary: {
            total: 21,
            openCount: 20,
            unansweredCount: 20,
            overdueCount: 0,
            claimedCount: 1,
            answeredCount: 0,
            resolvedCount: 0,
            homeworkTotalCount: 0,
            homeworkPendingCount: 0,
            qaTotalCount: 21,
          },
          pagination: { limit: 20, offset: 0, total: 21, hasMore: true },
        };
      });

    const answerSpy = vi.spyOn(ktnApi, 'createForumAnswer').mockResolvedValue({
      ok: true,
      answer: {
        id: 'ans-new',
        question_id: 'ops-q-1',
        author_name: 'Quản lý vận hành',
        author_role: 'admin',
        content: 'Vận hành hỗ trợ em nhé',
        is_accepted: false,
        helpful_count: 0,
        created_at: new Date().toISOString(),
      },
      question: page1[0],
      pointsAwarded: 0,
      awardedEvents: [],
    });

    renderWithQuery(<AdminForumPage />);

    await screen.findByTestId('admin-forum-row-ops-q-1');
    // Ops Manager does NOT see Đã ẩn filter
    expect(screen.queryByTestId('admin-forum-filter-hidden')).toBeNull();

    // Expand first claimed row -> Release claim & Reply present; Close / Hide / Answer hide absent
    fireEvent.click(screen.getByTestId('admin-forum-toggle-ops-q-1'));
    await screen.findByTestId('admin-forum-detail-ops-q-1');
    expect(screen.getByTestId('admin-forum-release-claim-ops-q-1')).toBeInTheDocument();
    expect(screen.getByTestId('admin-forum-open-reply-ops-q-1')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-forum-resolve-toggle-ops-q-1')).toBeNull();
    expect(screen.queryByTestId('admin-forum-hide-toggle-ops-q-1')).toBeNull();
    expect(screen.queryByTestId('admin-forum-toggle-answer-ans-ops-1')).toBeNull();

    // Ops Manager can send a reply
    fireEvent.click(screen.getByTestId('admin-forum-open-reply-ops-q-1'));
    fireEvent.change(screen.getByTestId('admin-forum-reply-input-ops-q-1'), {
      target: { value: 'Vận hành hỗ trợ em nhé' },
    });
    fireEvent.click(screen.getByTestId('admin-forum-reply-submit-ops-q-1'));
    await waitFor(() => {
      expect(answerSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          questionId: 'ops-q-1',
          content: 'Vận hành hỗ trợ em nhé',
        })
      );
    });

    // Pagination Load more fetches offset=20 and appends row 21
    fireEvent.click(screen.getByTestId('admin-forum-load-more'));
    expect(await screen.findByTestId('admin-forum-row-ops-q-21')).toBeInTheDocument();
    expect(listSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ offset: 20, limit: 20 })
    );
  });

  it('4. Navigation config, resolveHeaderTitle, and AppShell wire /admin/forum + live badge for both Senior Admin and Ops Manager', async () => {
    const seniorNav = getRoleNavigation('admin', 'vi', 'senior');
    const opsNav = getRoleNavigation('admin', 'vi', 'ops');
    expect(seniorNav.desktop.some((n) => n.to === '/admin/forum' && n.badgeKey === 'forum')).toBe(true);
    expect(opsNav.desktop.some((n) => n.to === '/admin/forum' && n.badgeKey === 'forum')).toBe(true);
    expect(resolveHeaderTitle('/admin/forum', 'admin').title).toBe('Diễn đàn');
    expect(resolveHeaderTitle('/admin/forum', 'admin', undefined, 'en').title).toBe('Forum');

    useUiStore.setState({ isDemoMode: true });
    renderWithQuery(
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/admin/forum" element={<div data-testid="forum-route-ok">OK</div>} />
        </Route>
      </Routes>,
      ['/admin/forum']
    );

    const sidebar = await screen.findByTestId('desktop-sidebar');
    const navForumLink = within(sidebar).getByTestId('nav-admin-forum');
    expect(navForumLink).toHaveAttribute('href', '/admin/forum');
    await waitFor(() => {
      expect(navForumLink.textContent).toContain('2');
    });
  });
});
