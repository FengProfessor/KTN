// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { AppShell } from '@/app/layouts/AppShell';
import { ProfilePage } from '@/features/profile/components/ProfilePage';
import { StudentIntroVideoModal } from '@/features/onboarding/StudentIntroVideoModal';
import {
  computeIntroWatchProgress,
  getStudentIntroStorageKey,
  isIntroWatchComplete,
  loadStudentIntroStatus,
  mergeWatchSegment,
  saveStudentIntroAcknowledged,
  sumWatchedSeconds,
} from '@/features/onboarding/studentIntroStorage';
import { ktnApi } from '@/services/api/ktnApiClient';
import { chatApi } from '@/features/chat/services/chatApi';
import { DEMO_USERS, useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';

function mockViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query.includes('max-width: 767px') ? width <= 767 : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function mockHtmlMediaMethods() {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

describe('Student Intro Watch-Once Pop-up (Desktop 16:9 & Mobile 9:16)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useUiStore.getState().resetSessionUiState();
    useUiStore.setState({ isDemoMode: false, lang: 'vi' });
    mockHtmlMediaMethods();
    mockViewportWidth(1440);

    vi.spyOn(ktnApi, 'getNotificationsSummary').mockResolvedValue({
      unreadCount: 0,
      totalCount: 0,
      latestAt: null,
    });
    vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({
      notifications: [],
      readIds: [],
    });
    vi.spyOn(ktnApi, 'getLearningProgress').mockResolvedValue({ completedLessons: [] } as never);
    vi.spyOn(chatApi, 'getRooms').mockResolvedValue({
      role: 'student',
      groupRooms: [],
      privateThreads: [],
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('1. Storage & interval tracking prevent looping/scrubbing bypasses and isolate per student', () => {
    // Looping 0..4s stays 4s even if repeated multiple times
    let segs = mergeWatchSegment([], 0, 4);
    segs = mergeWatchSegment(segs, 0, 4);
    segs = mergeWatchSegment(segs, 1, 3);
    expect(sumWatchedSeconds(segs, 78)).toBe(4);
    expect(isIntroWatchComplete(segs, 78)).toBe(false);

    // Adjacent segments merge cleanly into continuous coverage
    segs = mergeWatchSegment(segs, 4.02, 71);
    expect(Math.round(sumWatchedSeconds(segs, 78))).toBe(71);
    expect(computeIntroWatchProgress(segs, 78)).toBe(1);
    expect(isIntroWatchComplete(segs, 78)).toBe(true);

    // Separate storage per user account
    saveStudentIntroAcknowledged(DEMO_USERS.student_both, 'desktop');
    expect(loadStudentIntroStatus(DEMO_USERS.student_both).acknowledged).toBe(true);
    expect(loadStudentIntroStatus(DEMO_USERS.student_online).acknowledged).toBe(false);
    expect(getStudentIntroStorageKey(DEMO_USERS.student_both)).toContain('hoangngan@khongtunhi.com');
  });

  it('2. Auto-opens mandatory modal for first-time Student, selects Desktop vs Mobile video by viewport, and never auto-opens for Teacher', async () => {
    // Teacher -> NO modal
    useAuthStore.setState({ user: DEMO_USERS.teacher, isRestoring: false });
    const teacherRender = render(
      <QueryClientProvider client={makeQueryClient()}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<div>Teacher Home</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.queryByTestId('student-intro-video-modal')).toBeNull();
    teacherRender.unmount();

    // First-time Student on Desktop (1440px) -> opens with Desktop 16:9 video
    useAuthStore.setState({ user: DEMO_USERS.student_both, isRestoring: false });
    mockViewportWidth(1440);
    const deskRender = render(
      <QueryClientProvider client={makeQueryClient()}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<div>Student Home</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    const deskModal = await screen.findByTestId('student-intro-video-modal');
    expect(deskModal).toBeInTheDocument();
    expect(screen.getByTestId('student-intro-video-element')).toHaveAttribute(
      'data-variant',
      'desktop'
    );
    expect(screen.getByTestId('student-intro-video-element').getAttribute('src')).toContain(
      '/videos/student-intro-desktop.mp4'
    );
    deskRender.unmount();

    // First-time Student on Mobile (390px) -> opens with Mobile 9:16 video
    mockViewportWidth(390);
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<div>Student Home</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    const mobVideo = await screen.findByTestId('student-intro-video-element');
    expect(mobVideo).toHaveAttribute('data-variant', 'mobile');
    expect(mobVideo.getAttribute('src')).toContain('/videos/student-intro-mobile.mp4');
  });

  it('3. Blocks Escape/backdrop/skip ahead before completion, unlocks after 90% real viewing, persists forever, and allows Profile rewatch', async () => {
    useAuthStore.setState({ user: DEMO_USERS.student_both, isRestoring: false });
    mockViewportWidth(1440);

    const qc = makeQueryClient();
    const firstRender = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<div>HomeView</div>} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="notifications" element={<div data-testid="notif-dest">Notifs</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const modal = await screen.findByTestId('student-intro-video-modal');
    expect(screen.queryByTestId('student-intro-close-btn')).toBeNull();

    const ackBtn = screen.getByTestId('student-intro-ack-btn') as HTMLButtonElement;
    expect(ackBtn).toBeDisabled();
    expect(ackBtn).toHaveTextContent(/Đã hiểu, không hiển thị lại nữa/);

    // Backdrop click and Escape must NOT close mandatory first watch
    fireEvent.click(modal);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByTestId('student-intro-video-modal')).toBeInTheDocument();
    expect(await screen.findByTestId('student-intro-lock-hint')).toBeInTheDocument();

    // Simulate video metadata + forward scrub cheat (0s -> 72s) -> blocked & clamped
    const videoEl = screen.getByTestId('student-intro-video-element') as HTMLVideoElement;
    let fakeTime = 0;
    Object.defineProperty(videoEl, 'duration', { value: 78, configurable: true });
    Object.defineProperty(videoEl, 'currentTime', {
      configurable: true,
      get: () => fakeTime,
      set: (v: number) => {
        fakeTime = v;
      },
    });
    fireEvent.loadedMetadata(videoEl);

    fakeTime = 72;
    fireEvent.timeUpdate(videoEl);
    expect(fakeTime).toBe(0);
    expect(ackBtn).toBeDisabled();

    // Legitimate progressive playback in 2s ticks across >= 90% (~72s) unlocks CTA
    for (let t = 2; t <= 72; t += 2) {
      fakeTime = t;
      fireEvent.timeUpdate(videoEl);
    }

    await waitFor(() => {
      expect(screen.getByTestId('student-intro-ack-btn')).not.toBeDisabled();
    });

    // Can also switch freely between Desktop & Mobile views
    fireEvent.click(screen.getByTestId('student-intro-variant-mobile'));
    expect(screen.getByTestId('student-intro-video-element')).toHaveAttribute('data-variant', 'mobile');

    // Confirm "Đã hiểu, không hiển thị lại nữa"
    fireEvent.click(screen.getByTestId('student-intro-ack-btn'));
    expect(screen.queryByTestId('student-intro-video-modal')).toBeNull();
    expect(loadStudentIntroStatus(DEMO_USERS.student_both).acknowledged).toBe(true);
    firstRender.unmount();

    // Re-mounting / returning to App NEVER auto-opens again
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <MemoryRouter initialEntries={['/profile']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="profile" element={<ProfilePage />} />
              <Route path="notifications" element={<div data-testid="notif-dest">Notifs</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    await screen.findByTestId('profile-page');
    expect(screen.queryByTestId('student-intro-video-modal')).toBeNull();

    // Student can rewatch anytime from ProfilePage, with X button & Notification shortcut unlocked immediately
    fireEvent.click(screen.getByTestId('profile-rewatch-intro-btn'));
    expect(await screen.findByTestId('student-intro-video-modal')).toBeInTheDocument();
    expect(screen.getByTestId('student-intro-close-btn')).toBeInTheDocument();
    expect(screen.getByTestId('student-intro-enable-notif-btn')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('student-intro-enable-notif-btn'));
    expect(screen.queryByTestId('student-intro-video-modal')).toBeNull();
    expect(await screen.findByTestId('notif-dest')).toBeInTheDocument();
  });

  it('4. Falls back gracefully to summary highlights & unlocks confirm if video fails all sources', () => {
    const onAck = vi.fn();
    render(
      <StudentIntroVideoModal
        open={true}
        mandatory={true}
        initialVariant="desktop"
        onAcknowledge={onAck}
      />
    );

    const videoEl = screen.getByTestId('student-intro-video-element');
    // Exhaust all resolved sources (local + CDN fallback)
    fireEvent.error(videoEl);
    fireEvent.error(videoEl);

    expect(screen.getByTestId('student-intro-fallback-card')).toBeInTheDocument();
    const ackBtn = screen.getByTestId('student-intro-ack-btn');
    expect(ackBtn).not.toBeDisabled();
    fireEvent.click(ackBtn);
    expect(onAck).toHaveBeenCalledWith('desktop');
  });

  it('5. Resolves English intro video URLs cleanly when app language is EN (and falls back on local vs CloudFront)', async () => {
    useAuthStore.setState({ user: DEMO_USERS.student_both, isRestoring: false });
    useUiStore.setState({ isDemoMode: false, lang: 'en' });
    mockViewportWidth(1440);

    const deskRender = render(
      <QueryClientProvider client={makeQueryClient()}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<div>Student Home</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const deskVideo = await screen.findByTestId('student-intro-video-element');
    expect(deskVideo).toHaveAttribute('data-variant', 'desktop');
    expect(deskVideo).toHaveAttribute('data-lang', 'en');
    expect(deskVideo.getAttribute('src')).toContain('student-intro-desktop-en.mp4');
    deskRender.unmount();

    mockViewportWidth(390);
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<div>Student Home</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const mobVideo = await screen.findByTestId('student-intro-video-element');
    expect(mobVideo).toHaveAttribute('data-variant', 'mobile');
    expect(mobVideo).toHaveAttribute('data-lang', 'en');
    expect(mobVideo.getAttribute('src')).toContain('student-intro-mobile-en.mp4');
  });
});
