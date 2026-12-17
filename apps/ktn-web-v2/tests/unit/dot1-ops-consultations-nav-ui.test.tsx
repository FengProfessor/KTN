import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getRoleNavigation } from '@/app/navigation/navigationConfig';
import { AppRouter } from '@/app/router/AppRouter';
import { AdminHome } from '@/features/admin/components/AdminHome';
import { ConsultationAnalyticsPanel } from '@/features/consultations/components/ConsultationAnalyticsPanel';
import { ConsultationInboxList } from '@/features/consultations/components/ConsultationInboxList';
import { ConsultationSettingsPanel } from '@/features/consultations/components/ConsultationSettingsPanel';
import { ConsultationThreadPane } from '@/features/consultations/components/ConsultationThreadPane';
import { sanitizePostLoginRedirect } from '@/lib/utils';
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

  it('preserves consultation deep-links in sanitizePostLoginRedirect for ops_manager while still blocking /admin/orders and /admin/more', () => {
    expect(
      sanitizePostLoginRedirect('/admin/consultations?thread=con-1', {
        role: 'admin',
        adminTier: 'ops',
      })
    ).toBe('/admin/consultations?thread=con-1');
    expect(
      sanitizePostLoginRedirect('/consultations?thread=con-2', {
        role: 'admin',
        adminTier: 'ops',
      })
    ).toBe('/consultations?thread=con-2');
    expect(
      sanitizePostLoginRedirect('/admin/orders', {
        role: 'admin',
        adminTier: 'ops',
      })
    ).toBe('/admin/students');
    expect(
      sanitizePostLoginRedirect('/admin/more', {
        role: 'admin',
        adminTier: 'ops',
      })
    ).toBe('/admin/students');
  });

  it('hides crm-open-order-btn and shows senior approval hint in ConsultationThreadPane when isOpsManager is true', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ConsultationThreadPane
            thread={{
              id: 'con-ops-1',
              channel: 'web',
              status: 'open',
              reply_pending: false,
              customer_name: 'Phụ huynh Minh',
              created_at: '2026-12-14T01:00:00Z',
              updated_at: '2026-12-14T01:05:00Z',
              has_paid_pending: false,
            }}
            messages={[]}
            events={[]}
            flags={[]}
            orders={[
              {
                order_id: 'ORD-123456',
                ktn_orders: {
                  course_name: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
                  amount: 360000,
                  payment_status: 'pending_verification',
                  approval_status: 'pending',
                },
              },
            ]}
            hasEarlier={false}
            isLoading={false}
            isManager={true}
            isOpsManager={true}
            advisors={[]}
            draftText=""
            composerMode="reply"
            onDraftChange={() => {}}
            onComposerModeChange={() => {}}
            onComposerFocusChange={() => {}}
            onLoadEarlier={() => {}}
            onSendMessage={async () => {}}
            onAssign={async () => {}}
            onFollowUp={async () => {}}
            onCloseThread={async () => {}}
            onReopenThread={async () => {}}
            onCreateCheckoutLink={async () => {}}
            onOpenCreateOrder={() => {}}
            onOpenLinkStudent={() => {}}
            onRetryPayment={async () => {}}
            onSaveTimeslotNote={async () => {}}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.queryByTestId('crm-open-order-btn-ORD-123456')).toBeNull();
    expect(screen.getByTestId('crm-order-senior-hint-ORD-123456')).toHaveTextContent(
      'Chờ Quản lý cấp cao duyệt đơn'
    );
  });

  it('hides total revenue in ConsultationAnalyticsPanel for ops_manager and renders paid order count', async () => {
    useUiStore.getState().setDemoMode(false);
    vi.spyOn(ktnApi, 'getConsultationReport').mockResolvedValue({
      start: '2026-12-08',
      end: '2026-12-14',
      responseMinutes: 3.2,
      conversations: [],
      assigned: [],
      overdue: [],
      flags: [],
      paid: [
        {
          order_id: 'ORD-888001',
          consultation_id: 'con-1',
          owner_email: 'advisor1@khongtunhi.com',
          channel: 'web',
          course_name: 'HSK 1',
          amount: 360000,
          approval_status: 'approved',
          paid_at: '2026-12-14T02:00:00Z',
        },
      ],
      revenue: null,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ConsultationAnalyticsPanel
            isDemoMode={false}
            isOpsManager={true}
            advisors={[]}
            onOpenThread={() => {}}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const paidCount = await screen.findByTestId('crm-analytics-paid-count');
    expect(paidCount).toHaveTextContent('1 đơn');
    expect(screen.queryByText('Doanh thu chốt')).toBeNull();
    expect(screen.queryByTestId('crm-analytics-revenue-value')).toBeNull();
  });

  it('restricts ConsultationSettingsPanel staff role controls to advisor-only for ops_manager and locks manager rows', () => {
    render(
      <MemoryRouter>
        <ConsultationSettingsPanel
          isDemoMode={true}
          isOpsManager={true}
          advisors={[
            {
              email: 'quanly@khongtunhi.com',
              name: 'Chủ Học Viện',
              active: true,
              role: 'manager',
            },
            {
              email: 'advisor1@khongtunhi.com',
              name: 'Tư vấn viên 1',
              active: true,
              role: 'advisor',
            },
          ]}
          courses={[]}
          onAdvisorsChanged={() => {}}
        />
      </MemoryRouter>
    );

    const newRoleSelect = screen.getByTestId('crm-new-advisor-role') as HTMLSelectElement;
    const newRoleOptions = Array.from(newRoleSelect.options).map((o) => o.value);
    expect(newRoleOptions).toEqual(['advisor']);

    expect(screen.getByTestId('crm-advisor-senior-locked-quanly@khongtunhi.com')).toHaveTextContent(
      'Chỉ Quản lý cấp cao chỉnh sửa'
    );
    expect(screen.queryByTestId('crm-advisor-role-select-quanly@khongtunhi.com')).toBeNull();

    const advisorRoleSelect = screen.getByTestId(
      'crm-advisor-role-select-advisor1@khongtunhi.com'
    ) as HTMLSelectElement;
    const advisorRowOptions = Array.from(advisorRoleSelect.options).map((o) => o.value);
    expect(advisorRowOptions).toEqual(['advisor']);
    expect(screen.getByTestId('crm-change-pwd-btn-advisor1@khongtunhi.com')).toBeInTheDocument();
  });

  it('renders calendar date dividers across multi-day messages and shows created_at in ConsultationThreadPane', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ConsultationThreadPane
            thread={{
              id: 'con-date-1',
              channel: 'web',
              status: 'open',
              reply_pending: false,
              customer_name: 'Phụ huynh Thương',
              created_at: '2026-11-27T11:20:32Z',
              updated_at: '2026-12-16T08:39:32Z',
              has_paid_pending: false,
            }}
            messages={[
              {
                id: 'm-old',
                sender: 'customer',
                body: 'Đăng ký học thử cho bé',
                created_at: '2026-11-27T11:20:32Z',
              },
              {
                id: 'm-new',
                sender: 'manager',
                actor_email: 'quanly@khongtunhi.com',
                body: 'Chào anh/chị ạ',
                created_at: '2026-12-16T08:39:32Z',
              },
            ]}
            events={[]}
            flags={[]}
            orders={[]}
            hasEarlier={false}
            isLoading={false}
            isManager={true}
            advisors={[]}
            draftText=""
            composerMode="reply"
            onDraftChange={() => {}}
            onComposerModeChange={() => {}}
            onComposerFocusChange={() => {}}
            onLoadEarlier={() => {}}
            onSendMessage={async () => {}}
            onAssign={async () => {}}
            onFollowUp={async () => {}}
            onCloseThread={async () => {}}
            onReopenThread={async () => {}}
            onCreateCheckoutLink={async () => {}}
            onOpenCreateOrder={() => {}}
            onOpenLinkStudent={() => {}}
            onRetryPayment={async () => {}}
            onSaveTimeslotNote={async () => {}}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByTestId('crm-msg-date-divider-2026-11-27')).toHaveTextContent('27/11/2026');
    expect(screen.getByTestId('crm-msg-date-divider-2026-12-16')).toBeInTheDocument();
    expect(screen.getByTestId('crm-thread-created-at')).toHaveTextContent('27/11/2026');
  });

  it('renders 1-tap Call/Zalo/Copy buttons, Vietnamese source/event labels, Has-Phone filter, and 2-step stale cleanup in CRM UI', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const hasPhoneSpy = vi.fn();
    const cleanupSpy = vi.fn().mockResolvedValue(undefined);

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <div>
            <ConsultationInboxList
              items={[
                {
                  id: 'con-ui-1',
                  channel: 'web',
                  status: 'open',
                  reply_pending: true,
                  customer_name: 'Chị Lan',
                  customer_phone: '+84 912 345 678',
                  source_tag: 'website_lead',
                  owner_email: 'lananh.vh@khongtunhi.com',
                  created_at: '2026-12-15T01:00:00Z',
                  updated_at: '2026-12-16T01:00:00Z',
                  has_paid_pending: false,
                },
              ]}
              hasMore={false}
              isLoading={false}
              selectedId="con-ui-1"
              channelFilter="web"
              statusFilter=""
              categoryFilter=""
              ownerFilter=""
              searchQuery=""
              hasPhoneOnly={false}
              staleAnonymousCount={9}
              offset={0}
              isManager={true}
              currentEmail="quanly@khongtunhi.com"
              advisors={[
                { email: 'lananh.vh@khongtunhi.com', name: 'Lan Anh', active: true, role: 'manager' },
              ]}
              onChannelChange={() => {}}
              onStatusChange={() => {}}
              onCategoryChange={() => {}}
              onOwnerChange={() => {}}
              onSearchChange={() => {}}
              onHasPhoneOnlyChange={hasPhoneSpy}
              onCleanupStaleAnonymous={cleanupSpy}
              onPageChange={() => {}}
              onSelect={() => {}}
              onClaim={async () => {}}
            />
            <ConsultationThreadPane
              thread={{
                id: 'con-ui-1',
                channel: 'web',
                status: 'open',
                reply_pending: true,
                customer_name: 'Chị Lan',
                customer_phone: '+84 912 345 678',
                source_tag: 'website_lead',
                created_at: '2026-12-15T01:00:00Z',
                updated_at: '2026-12-16T01:00:00Z',
                has_paid_pending: false,
              }}
              messages={[]}
              events={[
                {
                  id: 'ev-1',
                  consultation_id: 'con-ui-1',
                  kind: 'assigned',
                  actor_email: 'quanly@khongtunhi.com',
                  detail: {},
                  created_at: '2026-12-16T01:00:00Z',
                },
              ]}
              flags={[]}
              orders={[]}
              hasEarlier={false}
              isLoading={false}
              isManager={true}
              advisors={[]}
              draftText=""
              composerMode="reply"
              onDraftChange={() => {}}
              onComposerModeChange={() => {}}
              onComposerFocusChange={() => {}}
              onLoadEarlier={() => {}}
              onSendMessage={async () => {}}
              onAssign={async () => {}}
              onFollowUp={async () => {}}
              onCloseThread={async () => {}}
              onReopenThread={async () => {}}
              onCreateCheckoutLink={async () => {}}
              onOpenCreateOrder={() => {}}
              onOpenLinkStudent={() => {}}
              onRetryPayment={async () => {}}
              onSaveTimeslotNote={async () => {}}
            />
          </div>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByTestId('crm-call-phone-link')).toHaveAttribute('href', 'tel:0912345678');
    expect(screen.getByTestId('crm-zalo-phone-link')).toHaveAttribute('href', 'https://zalo.me/0912345678');
    expect(screen.getByTestId('crm-copy-phone-btn')).toBeInTheDocument();
    expect(screen.getByTestId('crm-thread-source-tag')).toHaveTextContent('Form đăng ký web');
    expect(screen.getByTestId('crm-inbox-item-con-ui-1')).toHaveTextContent('Lan Anh');

    fireEvent.click(screen.getByText('Lịch sử (1)'));
    expect(screen.getByText('Phân công')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('crm-has-phone-filter-btn'));
    expect(hasPhoneSpy).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByTestId('crm-cleanup-stale-btn'));
    fireEvent.click(screen.getByTestId('crm-cleanup-stale-confirm-btn'));
    await waitFor(() => {
      expect(cleanupSpy).toHaveBeenCalledTimes(1);
    });
  });
});
