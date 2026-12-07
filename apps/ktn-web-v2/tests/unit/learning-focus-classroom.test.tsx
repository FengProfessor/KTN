import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AppShell } from '../../src/app/layouts/AppShell';
import { LearningPage } from '../../src/features/learning/components/LearningPage';
import { useAuthStore, DEMO_USERS } from '../../src/stores/useAuthStore';
import { useUiStore } from '../../src/stores/useUiStore';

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
