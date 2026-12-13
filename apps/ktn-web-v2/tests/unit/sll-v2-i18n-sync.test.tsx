import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  APP_LANGUAGE_COOKIE_KEY,
  APP_LANGUAGE_STORAGE_KEY,
  persistLanguage,
  readInitialLanguage,
  syncDocumentTitle,
} from '@/i18n/langStorage';
import { useUiStore } from '@/stores/useUiStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { LoginPage } from '@/features/auth/components/LoginPage';
import { ArenaLeaderboardPanel } from '@/features/games/components/arena/ArenaLeaderboardPanel';
import { WordCrushPvPArena } from '@/features/games/components/arena/WordCrushPvPArena';
import { TeacherCompletionProofModal } from '@/features/teacher/components/TeacherCompletionProofModal';
import { TeacherAssignmentsPanel } from '@/features/admin/components/TeacherAssignmentsPanel';
import { WebChatbotWidget } from '@/features/consultations/WebChatbotWidget';
import { ktnApi } from '@/services/api/ktnApiClient';

function clearLangPersistence() {
  localStorage.removeItem(APP_LANGUAGE_STORAGE_KEY);
  document.cookie = `${APP_LANGUAGE_COOKIE_KEY}=; path=/; max-age=0`;
  window.history.replaceState({}, '', '/');
}

describe('SLL V2 i18n Cross-Site Sync & Bilingual Components', () => {
  beforeEach(() => {
    clearLangPersistence();
    useUiStore.getState().setLang('vi');
    useAuthStore.setState({ user: null, isRestoring: false, error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearLangPersistence();
    useUiStore.getState().setLang('vi');
  });

  it('readInitialLanguage resolves ?lang= in search/hash, persists to localStorage & cookie, and syncs title', () => {
    window.history.replaceState({}, '', '/?lang=en');
    expect(readInitialLanguage()).toBe('en');
    expect(localStorage.getItem(APP_LANGUAGE_STORAGE_KEY)).toBe('en');
    expect(document.cookie).toContain(`${APP_LANGUAGE_COOKIE_KEY}=en`);

    clearLangPersistence();
    window.history.replaceState({}, '', '/#/login?lang=en');
    expect(readInitialLanguage()).toBe('en');
    expect(localStorage.getItem(APP_LANGUAGE_STORAGE_KEY)).toBe('en');
    expect(document.cookie).toContain(`${APP_LANGUAGE_COOKIE_KEY}=en`);

    clearLangPersistence();
    document.cookie = `${APP_LANGUAGE_COOKIE_KEY}=en; path=/`;
    expect(readInitialLanguage()).toBe('en');

    clearLangPersistence();
    expect(readInitialLanguage()).toBe('vi');

    syncDocumentTitle('en');
    expect(document.title).toBe('Little Kongzi Academy — Student Portal & Study Hub');
    syncDocumentTitle('vi');
    expect(document.title).toBe('Học Viện Khổng Tử Nhí — Cổng Học Tập & Sổ Liên Lạc');

    persistLanguage('en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe('Little Kongzi Academy — Student Portal & Study Hub');
    expect(document.cookie).toContain(`${APP_LANGUAGE_COOKIE_KEY}=en`);
  });

  it('LoginPage renders login-lang-toggle, switches to English, and shows English labels & validation', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const toggleBtn = screen.getByTestId('login-lang-toggle');
    expect(toggleBtn).toBeInTheDocument();
    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(useUiStore.getState().lang).toBe('en');
    });
    expect(screen.getByText('Little Kongzi Academy')).toBeInTheDocument();
    expect(screen.getByText('Study Hub, Classes & Student Portal')).toBeInTheDocument();
    expect(screen.getByTestId('enter-demo-mode-btn')).toHaveTextContent('Explore Demo Mode');

    fireEvent.click(screen.getByTestId('login-submit-btn'));
    await waitFor(() => {
      expect(screen.getByText('Please enter your email or student ID')).toBeInTheDocument();
      expect(screen.getByText('Please enter your password')).toBeInTheDocument();
    });
  });

  it('ArenaLeaderboardPanel & WordCrushPvPArena render in English without Vietnamese leaks', async () => {
    useUiStore.getState().setLang('en');

    render(
      <>
        <ArenaLeaderboardPanel profile={null} onChallengePvP={() => {}} />
        <WordCrushPvPArena profile={null} />
      </>
    );

    expect(screen.getByText('LITTLE KONGZI HALL OF FAME')).toBeInTheDocument();
    expect(screen.getByText('Periodic Leaderboard')).toBeInTheDocument();
    expect(screen.getByText('Fair Scoring Rules')).toBeInTheDocument();
    expect(screen.getByText('Class Cup')).toBeInTheDocument();
    expect(screen.getByText('1V1 ARENA · WORDCRUSH PINYIN')).toBeInTheDocument();
    expect(screen.getByTestId('pvp-find-match-btn')).toHaveTextContent('Find Classmate Match');
  });

  it('TeacherCompletionProofModal & TeacherAssignmentsPanel render cleanly in English', () => {
    useUiStore.getState().setLang('en');
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <>
          <TeacherCompletionProofModal
            open
            target={{ title: 'HSK 1 · Session 3', classCode: 'HSK1-01', sessionNum: 3 }}
            onClose={() => {}}
            onSubmit={async () => {}}
          />
          <TeacherAssignmentsPanel isDemoMode />
        </>
      </QueryClientProvider>
    );

    expect(screen.getByText('Lesson Completion Proof')).toBeInTheDocument();
    expect(screen.getByText('Confirm Taught')).toBeInTheDocument();
    expect(screen.getByText('Pending Substitute Requests')).toBeInTheDocument();
    expect(screen.getByText('Schedule a Trial Class')).toBeInTheDocument();
    expect(screen.getByText('Assign Trial Class')).toBeInTheDocument();
  });

  it('WebChatbotWidget passes current lang in sendWebConsultationMessage payload', async () => {
    useUiStore.setState({ isDemoMode: false });
    useUiStore.getState().setLang('en');
    const startSpy = vi
      .spyOn(ktnApi, 'startWebConsultation')
      .mockResolvedValue({ token: 'web-tok-123', verifiedCustomer: null });
    const getThreadSpy = vi
      .spyOn(ktnApi, 'getWebConsultationThread')
      .mockResolvedValue({ status: 'bot', messages: [], menu: [] });
    const sendSpy = vi
      .spyOn(ktnApi, 'sendWebConsultationMessage')
      .mockResolvedValue({
        accepted: true,
        status: 'bot',
        reply: {
          id: 'm1',
          sender: 'bot',
          body: 'Hello!',
          created_at: new Date().toISOString(),
        },
      });

    render(
      <MemoryRouter>
        <WebChatbotWidget mode="page" />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(startSpy).toHaveBeenCalled();
    });

    const input = screen.getByTestId('web-chatbot-input');
    fireEvent.change(input, { target: { value: 'Hello, what courses for kids?' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledWith(
        'web-tok-123',
        expect.objectContaining({
          body: 'Hello, what courses for kids?',
          lang: 'en',
        })
      );
    });
    expect(getThreadSpy).toHaveBeenCalled();
  });
});
