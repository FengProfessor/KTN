import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getRoleNavigation } from '@/app/navigation/navigationConfig';
import { AppRouter } from '@/app/router/AppRouter';
import { AdminHome } from '@/features/admin/components/AdminHome';
import { DEMO_USERS, useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi, saveStoredSession } from '@/services/api/ktnApiClient';

describe('Dot 1: Consultations #1 priority for both Senior Admin and Ops Manager', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useUiStore.getState().setDemoMode(true);
    useUiStore.getState().setLang('vi');
  });

  it('places Consultations (/admin/consultations) at index 0 in desktop & mobile nav for both senior and ops admins (VI & EN)', () => {
    for (const lang of ['vi', 'en'] as const) {
      for (const tier of ['senior', 'ops'] as const) {
        const nav = getRoleNavigation('admin', lang, tier);
        expect(nav.mobile[0].to, `${lang}-${tier}-mobile`).toBe('/admin/consultations');
        expect(nav.mobile[0].badgeKey, `${lang}-${tier}-mobile-badge`).toBe('consultations');
        expect(nav.desktop[0].to, `${lang}-${tier}-desktop`).toBe('/admin/consultations');
        expect(nav.desktop[0].badgeKey, `${lang}-${tier}-desktop-badge`).toBe('consultations');
      }
    }
  });

  it('renders Consultations top priority card and first quick action on AdminHome for both senior and ops admins', async () => {
    for (const tier of ['senior', 'ops'] as const) {
      useAuthStore.setState({
        user: { ...DEMO_USERS.admin, adminTier: tier },
        authUser: { ...DEMO_USERS.admin, adminTier: tier },
        isLoading: false,
        isRestoring: false,
        error: null,
      });
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const { unmount } = render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/']}>
            <AdminHome />
          </MemoryRouter>
        </QueryClientProvider>
      );

      const topConsultBtn = await screen.findByTestId('admin-home-consultations-top');
      expect(topConsultBtn).toHaveTextContent('Tư vấn khách hàng');
      const quickConsult = screen.getByTestId('admin-quick-consultations');
      expect(quickConsult).toBeInTheDocument();
      unmount();
    }
  });

  it('allows ops_manager into /admin/consultations in AppRouter without showing role-forbidden-guard', async () => {
    const opsUser = {
      ...DEMO_USERS.admin,
      email: 'ops@khongtunhi.com',
      adminTier: 'ops' as const,
    };
    useUiStore.getState().setDemoMode(false);
    saveStoredSession(opsUser, 'ops-test-token');
    vi.spyOn(ktnApi, 'verifySession').mockResolvedValue(opsUser);
    vi.spyOn(ktnApi, 'getConsultationAlerts').mockResolvedValue({
      ok: true,
      unreadCount: 1,
      overdueCount: 0,
      waitingCount: 1,
      alerts: [],
    });
    vi.spyOn(ktnApi, 'getConsultationInbox').mockResolvedValue({ conversations: [], hasMore: false });
    vi.spyOn(ktnApi, 'getConsultationStaffProfile').mockResolvedValue({
      actor: { email: opsUser.email, name: opsUser.name, admin: true, role: 'manager' },
    });
    useAuthStore.setState({
      user: opsUser,
      authUser: opsUser,
      isLoading: false,
      isRestoring: false,
      error: null,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin/consultations']}>
          <AppRouter />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const crmHeading = await screen.findByTestId('consultation-crm-workspace', {}, { timeout: 5000 });
    expect(crmHeading).toBeInTheDocument();
    expect(screen.queryByTestId('role-forbidden-guard')).toBeNull();
  });
});
