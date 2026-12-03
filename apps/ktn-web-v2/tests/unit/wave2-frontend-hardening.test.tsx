import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useUiStore } from '@/stores/useUiStore';
import { DEMO_USERS, useAuthStore } from '@/stores/useAuthStore';
import {
  clearStoredSession,
  getStoredSession,
  saveStoredSession,
  ktnApi,
} from '@/services/api/ktnApiClient';
import {
  resolveNotificationLink,
  sanitizePostLoginRedirect,
} from '@/lib/utils';
import { translateRoleLabel } from '@/i18n';
import { TeacherForumCompetitionPanel } from '@/features/admin/components/TeacherForumCompetitionPanel';
import { AppRouter } from '@/app/router/AppRouter';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

describe('Wave 2 Hardening — State Scoping, Writer/Ops Guards & Live Demo Leak Prevention', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearStoredSession();
    useUiStore.getState().resetSessionUiState();
    useAuthStore.setState({
      user: null,
      authUser: null,
      isLoading: false,
      isRestoring: false,
      error: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Scopes completedLessons strictly per user without leaking prior user progress or preserving stale lightbox state', () => {
    const store = useUiStore.getState();

    store.setProgressUserEmail('studentA@ktn.vn');
    useUiStore.getState().toggleLessonCompleted('HSK1', 3, true);
    expect(useUiStore.getState().completedLessons['HSK1:3']).toBe(true);

    // Switching to studentB must NOT carry over studentA's progress
    useUiStore.getState().setProgressUserEmail('studentB@ktn.vn');
    expect(useUiStore.getState().progressUserEmail).toBe('studentb@ktn.vn');
    expect(useUiStore.getState().completedLessons).toEqual({});

    // Switching back restores only studentA's saved map
    useUiStore.getState().setProgressUserEmail('studentA@ktn.vn');
    expect(useUiStore.getState().completedLessons['HSK1:3']).toBe(true);

    // resetSessionUiState clears completedLessons, storage key, and activeLightboxAttachment
    useUiStore.getState().setActiveLightboxAttachment({
      url: 'https://cdn.khongtunhi.com/a.png',
      name: 'a.png',
      kind: 'image',
    });
    useUiStore.getState().setDemoMode(true);
    useUiStore.getState().resetSessionUiState({ preserveDemoMode: true });
    expect(useUiStore.getState().isDemoMode).toBe(true);
    expect(useUiStore.getState().completedLessons).toEqual({});
    expect(useUiStore.getState().activeLightboxAttachment).toBeNull();
    expect(localStorage.getItem('ktn_v2_completed_lessons')).toBeNull();

    useUiStore.getState().resetSessionUiState();
    expect(useUiStore.getState().isDemoMode).toBe(false);
  });

  it('2. Preserves writer role in getStoredSession, role redirects, notification routing, and role labels', () => {
    localStorage.setItem(
      'ktn_sll_persistent_auth_v2',
      JSON.stringify({
        id: 'WRI-1',
        email: 'vietbai@khongtunhi.com',
        name: 'Biên tập viên',
        token: 'tok-writer-1',
        roles: ['writer'],
      })
    );
    const loaded = getStoredSession();
    expect(loaded?.role).toBe('writer');

    expect(sanitizePostLoginRedirect('/admin/orders', 'writer')).toBe('/writer');
    expect(sanitizePostLoginRedirect('/writer/new', 'writer')).toBe('/writer/new');
    expect(sanitizePostLoginRedirect('/dang-bai/edit/123', 'writer')).toBe('/dang-bai/edit/123');
    expect(resolveNotificationLink({ actionUrl: '/admin/students' }, 'writer')).toBe('/writer');
    expect(resolveNotificationLink({ actionUrl: '/writer/edit/abc' }, 'writer')).toBe('/writer/edit/abc');

    expect(translateRoleLabel('writer', 'vi')).toBe('Người viết bài');
    expect(translateRoleLabel('writer', 'en')).toBe('Writer');
  });

  it('3. TeacherForumCompetitionPanel in Live mode never renders fake demo teachers while loading or on API error and disables export', async () => {
    useUiStore.getState().setDemoMode(false);
    useAuthStore.setState({
      user: { ...DEMO_USERS.admin, adminTier: 'senior' },
      authUser: { ...DEMO_USERS.admin, adminTier: 'senior' },
      isLoading: false,
      isRestoring: false,
      error: null,
    });

    vi.spyOn(ktnApi, 'getForumLeaderboard').mockRejectedValue(new Error('Network error'));

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <MemoryRouter>
          <TeacherForumCompetitionPanel isDemoMode={false} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const errBanner = await screen.findByTestId('admin-competition-error');
    expect(errBanner).toBeInTheDocument();
    expect(screen.queryByText('Cô Lâm Linh')).toBeNull();
    expect(screen.queryByText('Cô Thùy Anh')).toBeNull();
    const exportBtn = screen.getByTestId('admin-competition-export-excel-btn') as HTMLButtonElement;
    expect(exportBtn.disabled).toBe(true);
  });

  it('4. Blocks ops_manager from /admin/orders and /admin/more at AppRouter level with user-friendly message', async () => {
    const opsUser = {
      ...DEMO_USERS.admin,
      email: 'ops@khongtunhi.com',
      adminTier: 'ops' as const,
    };

    for (const restrictedPath of ['/admin/orders', '/admin/more']) {
      useUiStore.getState().setDemoMode(false);
      saveStoredSession(opsUser, 'ops-test-token');
      vi.spyOn(ktnApi, 'verifySession').mockResolvedValue(opsUser);
      useAuthStore.setState({
        user: opsUser,
        authUser: opsUser,
        isLoading: false,
        isRestoring: false,
        error: null,
      });

      const qc = makeQueryClient();
      const { unmount } = render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={[restrictedPath]}>
            <AppRouter />
          </MemoryRouter>
        </QueryClientProvider>
      );

      const guard = await screen.findByTestId('role-forbidden-guard');
      expect(guard).toHaveTextContent('Khu vực này chỉ dành cho Quản lý cấp cao.');
      expect(guard.textContent).not.toContain('(admin');
      unmount();
    }
  });
});
