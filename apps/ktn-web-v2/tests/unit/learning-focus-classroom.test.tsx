import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AppShell } from '../../src/app/layouts/AppShell';
import { LearningPage } from '../../src/features/learning/components/LearningPage';
import { useAuthStore, DEMO_USERS } from '../../src/stores/useAuthStore';
import { useUiStore } from '../../src/stores/useUiStore';
import { ktnApi, saveStoredSession, clearStoredSession } from '../../src/services/api/ktnApiClient';
import { DEMO_COURSES, DEMO_LESSONS } from '../../src/lib/demoData';
import type { KtnCourse, KtnStudentRecord, KtnUserSession } from '../../src/types/ktn.types';

function renderWithQuery(ui: React.ReactElement, initialEntries: string[] = ['/learning']) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    qc,
    ...render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </QueryClientProvider>
    ),
  };
}

describe('KTN Focus Classroom (Phòng học Tập trung)', () => {
  beforeEach(() => {
    localStorage.clear();
    useUiStore.setState({
      lang: 'vi',
      isDemoMode: true,
      videoDemoScenario: 'live_real',
      toasts: [],
    });
    useAuthStore.setState({
      user: DEMO_USERS.student,
      isRestoring: false,
    });
  });

  it('hides left app navigation & global header inside AppShell on /learning and restores them on /notifications', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/learning']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/learning" element={<div data-testid="classroom-probe" />} />
              <Route path="/notifications" element={<div data-testid="notifs-probe" />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByTestId('classroom-probe')).toBeInTheDocument();
    expect(screen.queryByTestId('compact-top-header')).toBeNull();
    expect(screen.queryByTestId('desktop-side-nav')).toBeNull();
    unmount();

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/learning" element={<div data-testid="classroom-probe" />} />
              <Route path="/notifications" element={<div data-testid="notifs-probe" />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByTestId('notifs-probe')).toBeInTheDocument();
    expect(screen.getByTestId('compact-top-header')).toBeInTheDocument();
    qc.clear();
  });

  it('renders single-row header with Course Dropdown and tucks locked course cards away by default', async () => {
    const { qc } = renderWithQuery(<LearningPage />);

    const header = await screen.findByTestId('learning-course-switcher-header');
    expect(header).toBeInTheDocument();
    expect(screen.getByTestId('learning-back-home-btn')).toBeInTheDocument();
    expect(screen.getByTestId('learning-active-course-title')).toBeInTheDocument();

    // Dropdown closed initially -> no locked course clutter
    expect(screen.queryByTestId('learning-course-pills')).toBeNull();

    // Open dropdown -> shows course selector
    fireEvent.click(screen.getByTestId('learning-course-dropdown-btn'));
    expect(screen.getByTestId('learning-course-pills')).toBeInTheDocument();

    // Escape closes dropdown
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('learning-course-pills')).toBeNull();

    // Bottom course catalog tucked behind clean toggle when student has an active entitled course
    expect(screen.queryByTestId('student-course-catalog-sections')).toBeNull();
    fireEvent.click(screen.getByTestId('toggle-course-catalog-btn'));
    expect(screen.getByTestId('student-course-catalog-sections')).toBeInTheDocument();

    qc.clear();
  });

  it('toggles Góc tập trung via button and F shortcut (ignoring inputs)', async () => {
    const { qc } = renderWithQuery(<LearningPage />);

    const focusBtn = await screen.findByTestId('learning-focus-mode-toggle');
    expect(focusBtn.getAttribute('aria-pressed')).toBe('false');

    // Click button -> hides right syllabus panel
    fireEvent.click(focusBtn);
    expect(focusBtn.getAttribute('aria-pressed')).toBe('true');

    // Switch to notes tab check: first press F hotkey -> restores panel
    fireEvent.keyDown(window, { key: 'f' });
    expect(focusBtn.getAttribute('aria-pressed')).toBe('false');

    // Pressing F inside textarea MUST NOT toggle Focus Mode
    fireEvent.click(screen.getByTestId('sidebar-tab-notes'));
    const noteInput = screen.getByTestId('lesson-note-input');
    fireEvent.keyDown(noteInput, { key: 'f' });
    expect(focusBtn.getAttribute('aria-pressed')).toBe('false');

    qc.clear();
  });

  it('auto-collapses video into Mini Video Bar when opening Bài tập tab and restores cleanly', async () => {
    const { qc } = renderWithQuery(<LearningPage />);

    const hwTab = await screen.findByTestId('tab-lesson-homework');
    expect(screen.queryByTestId('homework-mini-video-bar')).toBeNull();

    fireEvent.click(hwTab);
    expect(screen.getByTestId('homework-mini-video-bar')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('homework-restore-video-btn'));
    expect(screen.queryByTestId('homework-mini-video-bar')).toBeNull();

    qc.clear();
  });

  it('saves timestamped notes into localStorage, persists across mount, and restores video on jump', async () => {
    const { qc, unmount } = renderWithQuery(<LearningPage />);

    fireEvent.click(await screen.findByTestId('sidebar-tab-notes'));
    const input = screen.getByTestId('lesson-note-input') as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'Chú ý thanh 3 biến điệu ở đầu câu' } });
    fireEvent.click(screen.getByTestId('lesson-note-save-btn'));

    expect(input.value).toBe('');
    expect(screen.getByTestId('sidebar-notes-panel').textContent).toContain(
      'Chú ý thanh 3 biến điệu ở đầu câu'
    );

    // Jump into Homework tab (collapses video), then click note timestamp -> restores video stage
    fireEvent.click(screen.getByTestId('tab-lesson-homework'));
    expect(screen.getByTestId('homework-mini-video-bar')).toBeInTheDocument();

    const jumpBtn = document.querySelector('[data-testid^="lesson-note-jump-"]') as HTMLButtonElement;
    expect(jumpBtn).toBeTruthy();
    fireEvent.click(jumpBtn);
    await waitFor(() => {
      expect(screen.queryByTestId('homework-mini-video-bar')).toBeNull();
    });

    unmount();
    qc.clear();

    // Re-render verifies persistence in localStorage
    const { qc: qc2 } = renderWithQuery(<LearningPage />);
    fireEvent.click(await screen.findByTestId('sidebar-tab-notes'));
    expect(screen.getByTestId('sidebar-notes-panel').textContent).toContain(
      'Chú ý thanh 3 biến điệu ở đầu câu'
    );
    qc2.clear();
  });

  it('navigates between lessons cleanly using bottom Prev/Next bar', async () => {
    const { qc } = renderWithQuery(<LearningPage />);

    const nextBtn = await screen.findByTestId('lesson-nav-next-btn');
    const initialTitle = screen.getByTestId('active-lesson-title').textContent;

    fireEvent.click(nextBtn);
    await waitFor(() => {
      expect(screen.getByTestId('active-lesson-title').textContent).not.toBe(initialTitle);
    });

    fireEvent.click(screen.getByTestId('lesson-nav-prev-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('active-lesson-title').textContent).toBe(initialTitle);
    });

    qc.clear();
  });
});

const HSK1_COURSE_ID = '6adadba969897b0002482ca5';
const HSK2_COURSE_ID = '6af2d9719a8b000002ad4bc0';
const BUNDLE_COURSE_ID = 'BUNDLE_YCT_ALL';

const RequireRoleMirror: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isRestoring = useAuthStore((s) => s.isRestoring);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  if (isRestoring && !isDemoMode) {
    return <div data-testid="route-loading-fallback" />;
  }
  return <>{children}</>;
};

describe('LearningPage live session refresh stability (no unmount loop)', () => {
  let activeQc: QueryClient | null = null;
  let unsubAuth: (() => void) | null = null;

  const makeLiveStudentSession = (
    overrides: Partial<KtnUserSession> = {}
  ): KtnUserSession => ({
    ...DEMO_USERS.student_both,
    id: 'STU-LIVE-01',
    code: 'STU-LIVE-01',
    email: 'student.live@khongtunhi.com',
    name: 'Học viên Live',
    role: 'student',
    roles: ['student'],
    token: 'test-jwt-token',
    hasOnlineCourses: true,
    onlineCourses: [
      {
        id: HSK1_COURSE_ID,
        code: 'HSK1-30',
        title: 'HSK1 3.0',
        expiresAt: null,
        isExpired: false,
      },
    ],
    ...overrides,
  });

  const makeCoursesCatalog = (): KtnCourse[] => [
    {
      ...(DEMO_COURSES[0] || { id: HSK1_COURSE_ID, code: 'HSK1-30', title: 'HSK1 3.0' }),
      id: HSK1_COURSE_ID,
      code: 'HSK1-30',
      title: 'HSK1 3.0',
      shortTitle: 'HSK1 3.0',
      isBundle: false,
    },
    {
      ...(DEMO_COURSES[0] || { id: HSK2_COURSE_ID, code: 'HSK2-30', title: 'HSK2 3.0' }),
      id: HSK2_COURSE_ID,
      code: 'HSK2-30',
      title: 'HSK2 3.0',
      shortTitle: 'HSK2 3.0',
      isBundle: false,
    },
    {
      ...(DEMO_COURSES[0] || { id: BUNDLE_COURSE_ID, code: 'COMBO-6', title: 'Combo 6' }),
      id: BUNDLE_COURSE_ID,
      code: 'COMBO-6',
      title: 'Combo YCT',
      shortTitle: 'Combo',
      isBundle: true,
      bundleCourseIds: [HSK1_COURSE_ID, HSK2_COURSE_ID],
    },
  ];

  const setupLiveSpies = (
    studentSession: KtnUserSession,
    opts: {
      studentMeCourses?: Array<string | { id: string; code?: string; title?: string; expiresAt?: string | null; isExpired?: boolean }>;
      orders?: Array<{
        order_id: string;
        course_id: string;
        course_name?: string;
        approval_status: 'approved' | 'pending' | 'rejected';
        provisioningStatus?: string;
      }>;
      courses?: KtnCourse[];
      verifySessionImpl?: () => Promise<KtnUserSession | null>;
    } = {}
  ) => {
    saveStoredSession(studentSession, 'test-jwt-token');
    useUiStore.setState({
      lang: 'vi',
      isDemoMode: false,
      videoDemoScenario: 'live_real',
      toasts: [],
    });
    useAuthStore.setState({
      user: studentSession,
      authUser: studentSession,
      isLoading: false,
      isRestoring: false,
      error: null,
    });

    const restoreSpy = vi.spyOn(useAuthStore.getState(), 'restoreSession');
    let restoringObservedTrue = false;
    unsubAuth = useAuthStore.subscribe((state) => {
      if (state.isRestoring) restoringObservedTrue = true;
    });

    const coursesSpy = vi
      .spyOn(ktnApi, 'getCourses')
      .mockResolvedValue(opts.courses || makeCoursesCatalog());

    const studentMeRecord = {
      id: studentSession.id,
      code: studentSession.code,
      email: studentSession.email,
      name: studentSession.name,
      role: 'student',
      online_courses:
        opts.studentMeCourses !== undefined
          ? opts.studentMeCourses
          : studentSession.onlineCourses,
    } as unknown as KtnStudentRecord;

    const studentMeSpy = vi
      .spyOn(ktnApi, 'getStudentMe')
      .mockResolvedValue(studentMeRecord);

    const ordersSpy = vi
      .spyOn(ktnApi, 'getMyOrders')
      .mockResolvedValue((opts.orders || []) as never);

    const unitsSpy = vi
      .spyOn(ktnApi, 'getCourseUnits')
      .mockResolvedValue(DEMO_LESSONS);

    const homeworksSpy = vi
      .spyOn(ktnApi, 'getHomeworks')
      .mockResolvedValue([]);

    const forumSpy = vi
      .spyOn(ktnApi, 'getForumQuestions')
      .mockResolvedValue({ ok: true, questions: [] } as never);

    const verifySpy = vi.spyOn(ktnApi, 'verifySession').mockImplementation(
      opts.verifySessionImpl ||
        (async () => ({
          ...studentSession,
          onlineCourses: [...(studentSession.onlineCourses || [])],
        }))
    );

    return {
      restoreSpy,
      verifySpy,
      coursesSpy,
      studentMeSpy,
      ordersSpy,
      unitsSpy,
      homeworksSpy,
      forumSpy,
      wasRestoringEverTrue: () => restoringObservedTrue,
    };
  };

  const renderLiveLearning = (route = `/learning?courseId=${HSK1_COURSE_ID}&lesson=1`) => {
    activeQc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={activeQc}>
        <MemoryRouter initialEntries={[route]}>
          <RequireRoleMirror>
            <LearningPage />
          </RequireRoleMirror>
        </MemoryRouter>
      </QueryClientProvider>
    );
  };

  beforeEach(() => {
    localStorage.clear();
    clearStoredSession();
  });

  afterEach(() => {
    unsubAuth?.();
    unsubAuth = null;
    activeQc?.clear();
    activeQc = null;
    vi.restoreAllMocks();
    clearStoredSession();
    localStorage.clear();
  });

  it('1. HSK1 3.0 student renders video player without verifySession/restoreSession loop or route fallback unmount', async () => {
    const session = makeLiveStudentSession();
    const spies = setupLiveSpies(session);

    renderLiveLearning();

    const player = await screen.findByTestId('video-player-container');
    expect(player).toBeInTheDocument();

    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    expect(screen.queryByTestId('route-loading-fallback')).toBeNull();
    expect(screen.getByTestId('video-player-container')).toBe(player);
    expect(spies.wasRestoringEverTrue()).toBe(false);
    expect(spies.restoreSpy).toHaveBeenCalledTimes(0);
    expect(spies.verifySpy).toHaveBeenCalledTimes(0);
  });

  it('2. HSK_MINI uppercase/alias & approved bundle order whose sub-courses are already owned trigger 0 verifySession calls', async () => {
    const session = makeLiveStudentSession({
      onlineCourses: [
        { id: HSK1_COURSE_ID, code: 'HSK1-30', title: 'HSK1 3.0', expiresAt: null, isExpired: false },
        { id: HSK2_COURSE_ID, code: 'HSK2-30', title: 'HSK2 3.0', expiresAt: null, isExpired: false },
      ],
    });
    const spies = setupLiveSpies(session, {
      studentMeCourses: ['HSK_MINI', { id: HSK2_COURSE_ID.toUpperCase(), isExpired: false }],
      orders: [
        {
          order_id: 'ORD-BUNDLE-01',
          course_id: BUNDLE_COURSE_ID,
          course_name: 'Combo YCT',
          approval_status: 'approved',
          provisioningStatus: 'synced',
        },
      ],
    });

    renderLiveLearning();

    const player = await screen.findByTestId('video-player-container');
    await waitFor(() => {
      expect(spies.ordersSpy).toHaveBeenCalled();
      expect(spies.coursesSpy).toHaveBeenCalled();
      expect(spies.studentMeSpy).toHaveBeenCalled();
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    expect(screen.queryByTestId('route-loading-fallback')).toBeNull();
    expect(screen.getByTestId('video-player-container')).toBe(player);
    expect(spies.wasRestoringEverTrue()).toBe(false);
    expect(spies.verifySpy).toHaveBeenCalledTimes(0);
  });

  it('3. Genuinely newly unlocked course calls verifySession at most once silently without unmounting player', async () => {
    const session = makeLiveStudentSession();
    const spies = setupLiveSpies(session, {
      studentMeCourses: [
        { id: HSK1_COURSE_ID, expiresAt: null, isExpired: false },
        { id: HSK2_COURSE_ID, expiresAt: null, isExpired: false },
      ],
      // Even if server still returns unchanged session without HSK2_COURSE_ID, signature guard must prevent a loop
      verifySessionImpl: async () => ({
        ...session,
        onlineCourses: [...(session.onlineCourses || [])],
      }),
    });

    renderLiveLearning();

    const player = await screen.findByTestId('video-player-container');
    await waitFor(() => {
      expect(spies.verifySpy).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    expect(spies.verifySpy).toHaveBeenCalledTimes(1);
    expect(spies.restoreSpy).toHaveBeenCalledTimes(0);
    expect(spies.wasRestoringEverTrue()).toBe(false);
    expect(screen.queryByTestId('route-loading-fallback')).toBeNull();
    expect(screen.getByTestId('video-player-container')).toBe(player);
  });

  it('4. Back-to-back visibilitychange + focus fires verifySession at most once in 5s and keeps player mounted', async () => {
    const session = makeLiveStudentSession();
    const spies = setupLiveSpies(session);

    renderLiveLearning();

    const player = await screen.findByTestId('video-player-container');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(spies.verifySpy).toHaveBeenCalledTimes(0);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });

    await act(async () => {
      fireEvent(document, new Event('visibilitychange'));
      fireEvent(window, new Event('focus'));
      await new Promise((r) => setTimeout(r, 40));
    });

    expect(spies.verifySpy).toHaveBeenCalledTimes(1);
    expect(spies.restoreSpy).toHaveBeenCalledTimes(0);
    expect(spies.wasRestoringEverTrue()).toBe(false);
    expect(screen.queryByTestId('route-loading-fallback')).toBeNull();
    expect(screen.getByTestId('video-player-container')).toBe(player);
  });

  it('5. Expired course calls verifySession once silently and keeps video-expired-guard mounted', async () => {
    const pastIso = '2020-01-01T00:00:00.000Z';
    const session = makeLiveStudentSession({
      onlineCourses: [
        {
          id: HSK1_COURSE_ID,
          code: 'HSK1-30',
          title: 'HSK1 3.0',
          expiresAt: pastIso,
          limitTime: pastIso,
          isExpired: true,
        },
      ],
    });
    const spies = setupLiveSpies(session, {
      studentMeCourses: [
        {
          id: HSK1_COURSE_ID,
          expiresAt: pastIso,
          isExpired: true,
        },
      ],
    });

    renderLiveLearning();

    const expiredGuard = await screen.findByTestId('video-expired-guard');
    expect(expiredGuard).toBeInTheDocument();

    await waitFor(() => {
      expect(spies.verifySpy).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    expect(spies.verifySpy).toHaveBeenCalledTimes(1);
    expect(spies.restoreSpy).toHaveBeenCalledTimes(0);
    expect(spies.wasRestoringEverTrue()).toBe(false);
    expect(screen.queryByTestId('route-loading-fallback')).toBeNull();
    expect(screen.getByTestId('video-expired-guard')).toBe(expiredGuard);
  });

  it('6. Unentitled student shows video-unentitled-guard without firing wasted 403 getCourseUnits request', async () => {
    const session = makeLiveStudentSession({
      hasOnlineCourses: false,
      onlineCourses: [],
    });
    const spies = setupLiveSpies(session, {
      studentMeCourses: [],
      orders: [],
    });

    renderLiveLearning();

    const guard = await screen.findByTestId('video-unentitled-guard');
    expect(guard).toBeInTheDocument();

    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    expect(spies.studentMeSpy).toHaveBeenCalled();
    expect(spies.ordersSpy).toHaveBeenCalled();
    expect(spies.unitsSpy).toHaveBeenCalledTimes(0);
    expect(spies.verifySpy).toHaveBeenCalledTimes(0);
  });
});
