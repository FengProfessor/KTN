import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { HlsVideoPlayer } from '../../src/features/learning/components/HlsVideoPlayer';
import { LearningPage } from '../../src/features/learning/components/LearningPage';
import { NotificationCenter } from '../../src/features/notifications/components/NotificationCenter';
import { AppShell } from '../../src/app/layouts/AppShell';
import { useAuthStore, DEMO_USERS } from '../../src/stores/useAuthStore';
import { useUiStore } from '../../src/stores/useUiStore';

describe('UI Simplification & In-Video Settings Controls', () => {
  beforeEach(() => {
    localStorage.clear();
    useUiStore.setState({ lang: 'vi', isDemoMode: true, videoDemoScenario: 'live_real' });
    useAuthStore.setState({ user: DEMO_USERS.student, isRestoring: false });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps speed & view settings tucked inside the in-video settings menu, updates playbackRate, toggles theater & fit mode, and closes on Escape/outside click', () => {
    const onToggleTheater = vi.fn();
    const onMarkCompleted = vi.fn();

    render(
      <HlsVideoPlayer
        lessonTitle="Bài 1: Xin chào"
        courseName="HSK 1"
        streamUrl="https://cdn.example.com/lesson1.mp4"
        isCompleted={false}
        onMarkCompleted={onMarkCompleted}
        onRetryStream={vi.fn()}
        isTheaterMode={false}
        onToggleTheaterMode={onToggleTheater}
      />
    );

    const menu = screen.getByTestId('video-settings-menu');
    const gearBtn = screen.getByTestId('video-settings-btn');
    const videoEl = screen.getByTestId('hls-video-element') as HTMLVideoElement;

    // Hidden by default inside the video
    expect(menu.className).toContain('hidden');
    expect(gearBtn.getAttribute('aria-expanded')).toBe('false');
    expect(videoEl.className).toContain('object-contain');

    // Open in-video settings popover
    fireEvent.click(gearBtn);
    expect(menu.className).not.toContain('hidden');
    expect(gearBtn.getAttribute('aria-expanded')).toBe('true');

    // Change playback speed to 1.25x
    fireEvent.click(screen.getByTestId('video-speed-btn-1.25'));
    expect(videoEl.playbackRate).toBe(1.25);
    expect(gearBtn.textContent).toContain('1.25x');

    // Toggle Fit/Fill view mode inside settings -> switches object-contain to object-cover and closes menu
    fireEvent.click(screen.getByTestId('video-fit-mode-btn'));
    expect(videoEl.className).toContain('object-cover');
    expect(menu.className).toContain('hidden');

    // Re-open and toggle Theater view mode inside settings -> calls handler and closes menu
    fireEvent.click(gearBtn);
    fireEvent.click(screen.getByTestId('video-theater-mode-btn'));
    expect(onToggleTheater).toHaveBeenCalledTimes(1);
    expect(menu.className).toContain('hidden');

    // Re-open and close with Escape
    fireEvent.click(gearBtn);
    expect(menu.className).not.toContain('hidden');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(menu.className).toContain('hidden');

    // Re-open and close on outside mousedown
    fireEvent.click(gearBtn);
    expect(menu.className).not.toContain('hidden');
    fireEvent.mouseDown(document.body);
    expect(menu.className).toContain('hidden');
  });

  it('disables pointer events on faded-out overlay controls during playback and reveals controls on first touch without pausing', () => {
    vi.useFakeTimers();
    render(
      <HlsVideoPlayer
        lessonTitle="Bài 1: Xin chào"
        courseName="HSK 1"
        streamUrl="https://cdn.example.com/lesson1.mp4"
        statusOverride="playing"
        isCompleted={false}
        onMarkCompleted={vi.fn()}
        onRetryStream={vi.fn()}
      />
    );

    const videoEl = screen.getByTestId('hls-video-element') as HTMLVideoElement;
    const overlay = screen.getByTestId('video-overlay-controls');
    const pauseSpy = vi.spyOn(videoEl, 'pause').mockImplementation(() => {});
    Object.defineProperty(videoEl, 'paused', { value: false, configurable: true });

    // Trigger playback start -> idle hide after 3.2s
    fireEvent.play(videoEl);
    expect(overlay.className).toContain('pointer-events-auto');

    act(() => {
      vi.advanceTimersByTime(3500);
    });
    expect(overlay.className).toContain('pointer-events-none');
    expect(overlay.className).toContain('opacity-0');

    // First touch while controls are hidden reveals controls and suppresses synthetic click pause
    fireEvent.touchStart(videoEl);
    fireEvent.click(videoEl);
    expect(overlay.className).toContain('pointer-events-auto');
    expect(pauseSpy).not.toHaveBeenCalled();

    // Subsequent tap while controls are visible pauses video normally
    fireEvent.click(videoEl);
    expect(pauseSpy).toHaveBeenCalledTimes(1);
  });

  it('preserves E2E Test O2 contract ("Học liệu của bài này") on LearningPage Materials tab', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/learning?tab=materials']}>
          <LearningPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const heading = await screen.findByTestId('lesson-materials-heading');
    expect(heading.textContent).toContain('Học liệu của bài này');
  });

  it('hides floating WebChatbotWidget on /learning so video theater/fullscreen controls stay unobstructed', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/learning']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/learning" element={<div data-testid="dummy-learning" />} />
              <Route path="/notifications" element={<div data-testid="dummy-notifs" />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByTestId('dummy-learning')).toBeInTheDocument();
    expect(screen.queryByTestId('web-chatbot-launcher-btn')).toBeNull();
    unmount();

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/learning" element={<div data-testid="dummy-learning" />} />
              <Route path="/notifications" element={<div data-testid="dummy-notifs" />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByTestId('web-chatbot-launcher-btn')).toBeInTheDocument();
  });

  it('hides bottom overlay controls when video is locked (unentitled/error) so guards stay unobstructed', () => {
    const { rerender } = render(
      <HlsVideoPlayer
        lessonTitle="Bài 1"
        courseName="HSK 1"
        streamUrl={null}
        statusOverride="unentitled"
        isCompleted={false}
        onMarkCompleted={vi.fn()}
        onRetryStream={vi.fn()}
      />
    );
    expect(screen.getByTestId('video-unentitled-guard')).toBeInTheDocument();
    expect(screen.queryByTestId('video-overlay-controls')).toBeNull();

    rerender(
      <HlsVideoPlayer
        lessonTitle="Bài 1"
        courseName="HSK 1"
        streamUrl={null}
        statusOverride="error"
        isCompleted={false}
        onMarkCompleted={vi.fn()}
        onRetryStream={vi.fn()}
      />
    );
    expect(screen.getByTestId('video-error-state')).toBeInTheDocument();
    expect(screen.queryByTestId('video-overlay-controls')).toBeNull();

    rerender(
      <HlsVideoPlayer
        lessonTitle="Bài 5"
        courseName="HSK 3"
        streamUrl={null}
        statusOverride="unavailable"
        unavailableMessage="Video bài giảng của bài này đang được Học viện cập nhật."
        isCompleted={false}
        onMarkCompleted={vi.fn()}
        onRetryStream={vi.fn()}
      />
    );
    expect(screen.getByTestId('video-unavailable-state')).toBeInTheDocument();
    expect(screen.getByTestId('video-unavailable-state').textContent).toContain(
      'Video bài giảng của bài này đang được Học viện cập nhật.'
    );
    expect(screen.queryByTestId('video-loading-state')).toBeNull();
    expect(screen.queryByTestId('video-overlay-controls')).toBeNull();
  });

  it('renders NotificationCenter with concise labels and working collapsible settings panel', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <NotificationCenter />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const toggleBtn = await screen.findByTestId('toggle-notif-prefs-btn');
    expect(toggleBtn.textContent).toBe('Cài đặt');
    expect(screen.getByTestId('mark-all-notifications-read-btn').textContent).toBe('Đã đọc hết');
    expect(screen.getByTestId('notification-preferences-card')).toBeInTheDocument();
    expect(screen.getByTestId('enable-web-push-btn').textContent).toContain('Bật thông báo');

    // Collapse settings panel to inspect notifications unobstructed
    fireEvent.click(toggleBtn);
    expect(screen.queryByTestId('notification-preferences-card')).toBeNull();

    // Expand again
    fireEvent.click(toggleBtn);
    expect(screen.getByTestId('notification-preferences-card')).toBeInTheDocument();
  });
});
