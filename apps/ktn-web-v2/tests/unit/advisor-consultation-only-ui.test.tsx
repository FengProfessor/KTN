// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { AppRouter } from '@/app/router/AppRouter';
import { getRoleNavigation } from '@/app/navigation/navigationConfig';
import { resolveHeaderTitle } from '@/app/navigation/roleRoutes';
import { ConsultationCrmWorkspace } from '@/features/consultations/ConsultationCrmWorkspace';
import { LinkStudentCodeModal } from '@/features/consultations/components/ConsultationActionModals';
import { ConsultationSettingsPanel } from '@/features/consultations/components/ConsultationSettingsPanel';
import { ConsultationThreadPane } from '@/features/consultations/components/ConsultationThreadPane';
import { detectAdultWorking11Context } from '@/features/consultations/utils/consultationHelpers';
import { resolveNotificationLink, sanitizePostLoginRedirect } from '@/lib/utils';
import { DEMO_USERS, useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import {
  clearConsultationStaffToken,
  clearStoredSession,
  ktnApi,
  saveStoredSession,
  setConsultationStaffToken,
} from '@/services/api/ktnApiClient';
import { chatApi } from '@/features/chat/services/chatApi';
import type {
  ConsultationInboxItem,
  ConsultationThreadOrderLink,
} from '@/types/ktn.types';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

const SAMPLE_THREAD: ConsultationInboxItem = {
  id: 'con-adv-1',
  channel: 'web',
  status: 'open',
  owner_email: 'advisor1@khongtunhi.com',
  customer_name: 'Phụ huynh Mai',
  customer_phone: '0909111222',
  student_code: 'KTN-2026-089',
  source_tag: 'web_chat',
  created_at: '2026-11-23T02:00:00Z',
  updated_at: '2026-11-23T02:10:00Z',
  reply_pending: false,
  has_paid_pending: false,
};

const SAMPLE_ORDER_LINK: ConsultationThreadOrderLink = {
  order_id: 'ORD-2026-999',
  ktn_orders: {
    course_name: 'Khóa học Lộ 1 Tiểu học',
    amount: 360000,
    payment_status: 'pending',
    approval_status: 'pending',
  },
};

describe('Advisor Consultation-Only Role (Frontend UI, Routing, Deep-Links & Zero LMS Leakage)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useUiStore.setState({ isDemoMode: false, notifDropdownOpen: false });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('restricts advisor navigation config (vi & en) strictly to Consultation Inbox with no Chat/Notifications/Profile', () => {
    const viNav = getRoleNavigation('advisor', 'vi');
    expect(viNav.desktop.map((i) => i.to)).toEqual(['/']);
    expect(viNav.mobile.map((i) => i.to)).toEqual(['/']);
    expect(viNav.desktop.some((i) => ['/chat', '/notifications', '/profile'].includes(i.to))).toBe(false);
    expect(viNav.mobile.some((i) => ['/chat', '/notifications', '/profile'].includes(i.to))).toBe(false);

    const enNav = getRoleNavigation('advisor', 'en');
    expect(enNav.desktop.map((i) => i.to)).toEqual(['/']);
    expect(enNav.mobile.map((i) => i.to)).toEqual(['/']);
  });

  it('locks down sanitizePostLoginRedirect and resolveNotificationLink so advisor can only land on Consultation routes', () => {
    const disallowedPaths = [
      '/chat',
      '/chat?room=class:YCT2-04',
      '/notifications',
      '/profile',
      '/learning',
      '/classrooms',
      '/flashcards',
      '/games',
      '/teacher',
      '/teacher/classes',
      '/admin',
      '/admin/orders',
      '/admin/students',
      '/consultations-evil',
      '/admin/consultations-other',
    ];
    for (const p of disallowedPaths) {
      expect(sanitizePostLoginRedirect(p, 'advisor'), `sanitizePostLoginRedirect(${p})`).toBe(
        '/admin/consultations'
      );
      expect(
        resolveNotificationLink({ actionUrl: p }, 'advisor'),
        `resolveNotificationLink(${p})`
      ).toBe('/admin/consultations');
    }

    // Valid consultation paths are preserved
    expect(sanitizePostLoginRedirect('/', 'advisor')).toBe('/');
    expect(sanitizePostLoginRedirect('/consultations?thread=t1', 'advisor')).toBe(
      '/consultations?thread=t1'
    );
    expect(sanitizePostLoginRedirect('/admin/consultations?thread=t1', 'advisor')).toBe(
      '/admin/consultations?thread=t1'
    );
    expect(resolveNotificationLink({ actionUrl: '/admin/consultations?thread=t1' }, 'advisor')).toBe(
      '/admin/consultations?thread=t1'
    );
  });

  it('shows ONLY Consultation workspace for advisor at /, hides LMS header/mobile chrome, and makes zero LMS background fetches', async () => {
    const advisorSession = { ...DEMO_USERS.advisor, token: 'adv-only-token' };
    saveStoredSession(advisorSession, 'adv-only-token');
    useAuthStore.setState({
      user: advisorSession,
      authUser: advisorSession,
      isLoading: false,
      isRestoring: false,
    });

    vi.spyOn(ktnApi, 'verifySession').mockResolvedValue(advisorSession);
    vi.spyOn(ktnApi, 'getConsultationStaffProfile').mockResolvedValue({
      actor: {
        email: advisorSession.email,
        name: advisorSession.name,
        admin: false,
        role: 'advisor',
      },
    });
    vi.spyOn(ktnApi, 'getConsultationInbox').mockResolvedValue({
      conversations: [SAMPLE_THREAD],
      hasMore: false,
    });
    vi.spyOn(ktnApi, 'getConsultationAlerts').mockResolvedValue({
      ok: true,
      unreadCount: 0,
      overdueCount: 0,
      waitingCount: 0,
      alerts: [],
    });
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([]);

    const roomsSpy = vi.spyOn(chatApi, 'getRooms').mockResolvedValue({ role: 'advisor', groupRooms: [] });
    const notifSpy = vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({
      notifications: [],
      readIds: [],
      unreadCount: 0,
      totalCount: 0,
    });
    const notifSummarySpy = vi.spyOn(ktnApi, 'getNotificationsSummary').mockResolvedValue({
      unreadCount: 0,
      totalCount: 0,
      latestAt: null,
    });
    const progressSpy = vi.spyOn(ktnApi, 'getLearningProgress').mockResolvedValue({
      ok: true,
      completedLessons: [],
    });

    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <AppRouter />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(
      () => {
        expect(screen.getByTestId('consultation-crm-workspace')).toBeInTheDocument();
      },
      { timeout: 4000 }
    );

    // Consultation-only chrome invariants
    expect(screen.queryByTestId('header-notification-bell')).not.toBeInTheDocument();
    expect(screen.queryByTestId('header-profile-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sidebar-profile-link')).not.toBeInTheDocument();
    expect(screen.queryByTestId('mobile-bottom-nav')).not.toBeInTheDocument();
    expect(screen.queryByTestId('crm-tab-flags')).not.toBeInTheDocument();
    expect(screen.queryByTestId('crm-tab-analytics')).not.toBeInTheDocument();
    expect(screen.queryByTestId('crm-tab-settings')).not.toBeInTheDocument();

    // Essential self-service controls remain available
    expect(screen.getByTestId('sidebar-advisor-badge')).toBeInTheDocument();
    expect(screen.getByTestId('open-change-password-modal-btn')).toBeInTheDocument();
    expect(screen.getByTestId('logout-btn')).toBeInTheDocument();

    // Zero LMS background API calls made for advisor
    expect(roomsSpy).not.toHaveBeenCalled();
    expect(notifSpy).not.toHaveBeenCalled();
    expect(notifSummarySpy).not.toHaveBeenCalled();
    expect(progressSpy).not.toHaveBeenCalled();
  });

  it('blocks advisor with role-forbidden-guard on /chat, /notifications, /profile, /learning, and /admin/orders', async () => {
    const advisorSession = { ...DEMO_USERS.advisor, token: 'adv-only-token' };
    saveStoredSession(advisorSession, 'adv-only-token');
    useAuthStore.setState({
      user: advisorSession,
      authUser: advisorSession,
      isLoading: false,
      isRestoring: false,
    });
    vi.spyOn(ktnApi, 'verifySession').mockResolvedValue(advisorSession);

    for (const blockedRoute of ['/chat', '/notifications', '/profile', '/learning', '/admin/orders']) {
      const qc = makeQueryClient();
      const { unmount } = render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={[blockedRoute]}>
            <AppRouter />
          </MemoryRouter>
        </QueryClientProvider>
      );

      await waitFor(
        () => {
          expect(screen.getByTestId('role-forbidden-guard')).toBeInTheDocument();
        },
        { timeout: 4000 }
      );
      expect(screen.getByText(/Về Hộp thư tư vấn/i)).toBeInTheDocument();
      unmount();
    }
  });

  it('prevents non-manager advisor from navigating out to /admin/students or /admin/orders inside ConsultationThreadPane', () => {
    const noopAsync = vi.fn().mockResolvedValue(undefined);
    const noop = vi.fn();

    const { rerender } = render(
      <MemoryRouter>
        <ConsultationThreadPane
          thread={SAMPLE_THREAD}
          messages={[]}
          events={[]}
          flags={[]}
          orders={[SAMPLE_ORDER_LINK]}
          hasEarlier={false}
          isLoading={false}
          isManager={false}
          advisors={[]}
          draftText=""
          composerMode="reply"
          onDraftChange={noop}
          onComposerModeChange={noop}
          onComposerFocusChange={noop}
          onLoadEarlier={noop}
          onSendMessage={noopAsync}
          onAssign={noopAsync}
          onFollowUp={noopAsync}
          onCloseThread={noopAsync}
          onReopenThread={noopAsync}
          onCreateCheckoutLink={noopAsync}
          onOpenCreateOrder={noop}
          onOpenLinkStudent={noop}
          onRetryPayment={noopAsync}
          onSaveTimeslotNote={noopAsync}
        />
      </MemoryRouter>
    );

    // Non-manager advisor sees static span for student chip and NO "Mở đơn" link to /admin/orders
    const studentChip = screen.getByTestId('crm-thread-student-chip');
    expect(studentChip.tagName).toBe('SPAN');
    expect(screen.queryByTestId('crm-open-order-btn-ORD-2026-999')).not.toBeInTheDocument();

    // Manager sees clickable button for student chip AND "Mở đơn" link
    rerender(
      <MemoryRouter>
        <ConsultationThreadPane
          thread={SAMPLE_THREAD}
          messages={[]}
          events={[]}
          flags={[]}
          orders={[SAMPLE_ORDER_LINK]}
          hasEarlier={false}
          isLoading={false}
          isManager={true}
          advisors={[]}
          draftText=""
          composerMode="reply"
          onDraftChange={noop}
          onComposerModeChange={noop}
          onComposerFocusChange={noop}
          onLoadEarlier={noop}
          onSendMessage={noopAsync}
          onAssign={noopAsync}
          onFollowUp={noopAsync}
          onCloseThread={noopAsync}
          onReopenThread={noopAsync}
          onCreateCheckoutLink={noopAsync}
          onOpenCreateOrder={noop}
          onOpenLinkStudent={noop}
          onRetryPayment={noopAsync}
          onSaveTimeslotNote={noopAsync}
        />
      </MemoryRouter>
    );

    expect(screen.getByTestId('crm-thread-student-chip').tagName).toBe('BUTTON');
    expect(screen.getByTestId('crm-open-order-btn-ORD-2026-999')).toBeInTheDocument();
  });

  it('keeps advisor header title scoped to Consultation Desk, prevents adult-script false positive on kids installments, allows claiming on thread error, and preserves session on wrong current password', async () => {
    // 1. resolveHeaderTitle NEVER leaks LMS section names for advisor even on blocked routes
    for (const path of ['/admin/orders', '/chat', '/learning', '/profile', '/teacher']) {
      const hdr = resolveHeaderTitle(path, 'advisor', DEMO_USERS.advisor, 'vi');
      expect(hdr.title).toContain('Tư vấn viên');
      expect(hdr.subtitle).toContain('Hộp thư tư vấn');
    }

    // 2. Kids Zoom 2-installment messages with 1.500.000đ do NOT falsely trigger Adult 1:1 script card
    const kidsZoomCtx = detectAdultWorking11Context(
      'Lớp Mầm non 2.500.000đ/3 tháng chia 2 đợt: đợt 1 là 1.500.000đ, đợt 2 là 1.000.000đ ạ.'
    );
    expect(kidsZoomCtx.matched).toBe(false);

    // 3. ConsultationThreadPane error state offers "Nhận ca ngay" button when onClaimCurrent is supplied
    const claimSpy = vi.fn().mockResolvedValue(undefined);
    const noopAsync = vi.fn().mockResolvedValue(undefined);
    const noop = vi.fn();
    render(
      <MemoryRouter>
        <ConsultationThreadPane
          thread={null}
          messages={[]}
          events={[]}
          flags={[]}
          orders={[]}
          hasEarlier={false}
          isLoading={false}
          threadError="Hãy nhận ca trước khi xem lịch sử."
          onClaimCurrent={claimSpy}
          onRetryThread={noop}
          isManager={false}
          advisors={[]}
          draftText=""
          composerMode="reply"
          onDraftChange={noop}
          onComposerModeChange={noop}
          onComposerFocusChange={noop}
          onLoadEarlier={noop}
          onSendMessage={noopAsync}
          onAssign={noopAsync}
          onFollowUp={noopAsync}
          onCloseThread={noopAsync}
          onReopenThread={noopAsync}
          onCreateCheckoutLink={noopAsync}
          onOpenCreateOrder={noop}
          onOpenLinkStudent={noop}
          onRetryPayment={noopAsync}
          onSaveTimeslotNote={noopAsync}
        />
      </MemoryRouter>
    );
    expect(screen.getByTestId('crm-thread-error-claim-btn')).toBeInTheDocument();

    // 4. ktnApi.changePassword returning 401 INVALID_CURRENT_PASSWORD MUST NOT fire ktn:session-expired
    const expiredEvents: CustomEvent[] = [];
    const onExpired = (e: Event) => expiredEvents.push(e as CustomEvent);
    window.addEventListener('ktn:session-expired', onExpired);
    try {
      const advisorSession = { ...DEMO_USERS.advisor, token: 'adv-pwd-token' };
      saveStoredSession(advisorSession, 'adv-pwd-token');
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: 'INVALID_CURRENT_PASSWORD',
            message: 'Mật khẩu hiện tại chưa chính xác.',
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await expect(
        ktnApi.changePassword({ currentPassword: 'wrong', newPassword: 'NewPass99' })
      ).rejects.toThrow(/chưa chính xác/i);
      expect(expiredEvents).toHaveLength(0);

      // Whereas 403 ADVISOR_ACCOUNT_LOCKED MUST dispatch ktn:session-expired
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: 'ADVISOR_ACCOUNT_LOCKED',
            message: 'Tài khoản tư vấn viên đang tạm khóa.',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await expect(ktnApi.getConsultationInbox()).rejects.toThrow(/tạm khóa/i);
      expect(expiredEvents).toHaveLength(1);
    } finally {
      window.removeEventListener('ktn:session-expired', onExpired);
    }
  });

  it('dispatches ktn:session-expired from consultationStaffRequest on 401 (standard KTN session) and 403 ADVISOR_ACCOUNT_LOCKED, but NOT on staff/login 401, standalone 401, generic 403, or 503', async () => {
    const expiredEvents: CustomEvent[] = [];
    const onExpired = (e: Event) => expiredEvents.push(e as CustomEvent);
    window.addEventListener('ktn:session-expired', onExpired);

    try {
      // 1. Standard KTN advisor session + 401 -> MUST dispatch ktn:session-expired
      const advisorSession = { ...DEMO_USERS.advisor, token: 'adv-ktn-session-tok' };
      saveStoredSession(advisorSession, 'adv-ktn-session-tok');
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: 'SESSION_EXPIRED',
            message: 'Phiên đăng nhập đã hết hạn.',
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await expect(ktnApi.getConsultationInbox()).rejects.toThrow(/hết hạn/i);
      expect(expiredEvents).toHaveLength(1);
      expect(expiredEvents[0].detail).toMatchObject({ code: 'SESSION_EXPIRED' });

      // 2. Standard KTN session + 401 on /staff/login (bad credentials) -> MUST NOT dispatch
      saveStoredSession(advisorSession, 'adv-ktn-session-tok');
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: false, message: 'Đăng nhập không thành công.' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await expect(
        ktnApi.staffConsultationLogin('advisor1@khongtunhi.com', 'bad-pass')
      ).rejects.toThrow(/không thành công/i);
      expect(expiredEvents).toHaveLength(1);

      // 3. Generic 403 (e.g. advisor tries manager-only endpoint) -> MUST NOT dispatch
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: false, message: 'Chỉ quản lý có quyền thực hiện.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await expect(ktnApi.getConsultationReport()).rejects.toThrow(/quản lý/i);
      expect(expiredEvents).toHaveLength(1);

      // 4. Transient 503 ADVISOR_LOOKUP_FAILED -> MUST NOT dispatch
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: 'ADVISOR_LOOKUP_FAILED',
            message: 'Không thể xác minh trạng thái tài khoản tư vấn viên lúc này.',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await expect(ktnApi.getConsultationInbox()).rejects.toThrow(/xác minh/i);
      expect(expiredEvents).toHaveLength(1);

      // 5. 403 ADVISOR_ACCOUNT_LOCKED -> MUST dispatch
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: 'ADVISOR_ACCOUNT_LOCKED',
            message: 'Tài khoản tư vấn viên đang tạm khóa.',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await expect(ktnApi.getConsultationStaffProfile()).rejects.toThrow(/tạm khóa/i);
      expect(expiredEvents).toHaveLength(2);
      expect(expiredEvents[1].detail).toMatchObject({ code: 'ADVISOR_ACCOUNT_LOCKED' });

      // 6. Standalone consultation staff token (NO standard KTN web session) + 401 (even with SESSION_EXPIRED) -> MUST NOT dispatch
      clearStoredSession();
      setConsultationStaffToken('standalone.supabase.jwt');
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: false, error: 'SESSION_EXPIRED', message: 'Phiên tư vấn viên đã hết hạn.' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await expect(ktnApi.getConsultationInbox()).rejects.toThrow(/hết hạn/i);
      expect(expiredEvents).toHaveLength(2);

      // 7. Cookie-only standard KTN session (getStoredSession() === null AND no standalone staff token) + 401 SESSION_EXPIRED -> MUST dispatch
      clearConsultationStaffToken();
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: false, error: 'SESSION_EXPIRED', message: 'Phiên đăng nhập đã hết hạn.' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await expect(ktnApi.getConsultationInbox()).rejects.toThrow(/hết hạn/i);
      expect(expiredEvents).toHaveLength(3);
      expect(expiredEvents[2].detail).toMatchObject({ code: 'SESSION_EXPIRED' });
    } finally {
      clearStoredSession();
      clearConsultationStaffToken();
      window.removeEventListener('ktn:session-expired', onExpired);
    }
  });

  it('shows updated 5-18 age range copy with MINI-01/KIDS-01 selected in ConsultationSettingsPanel, handles LinkStudentCodeModal edge cases, and redirects locked advisor to /login', async () => {
    // 1. ConsultationSettingsPanel displays updated 5-18 age range copy and selects MINI-01, KIDS-01, HSK1-30 by default
    const { container } = render(
      <ConsultationSettingsPanel
        isDemoMode={true}
        advisors={[]}
        courses={[
          {
            id: '6adadba969897b0002482ca5',
            code: 'HSK1-30',
            title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
            shortTitle: 'HSK1 3.0',
            badge: 'HSK1',
            lessonsCount: 15,
            price: 360000,
            oldPrice: 600000,
          },
          {
            id: '65e7636a0a1b61000825c2ef',
            code: 'MINI-01',
            title: 'Tiếng Trung Trẻ Em Mini 1 (Khóa học cho bé 5 – 6 tuổi)',
            shortTitle: 'Tiếng Trung Trẻ Em Mini 1',
            badge: 'MẦM NON MINI 1',
            lessonsCount: 20,
            price: 360000,
            oldPrice: 600000,
          },
          {
            id: '65e769bd637339000870618f',
            code: 'KIDS-01',
            title: 'Tiếng Trung Trẻ Em 1 (Lộ trình 6 – 11 tuổi)',
            shortTitle: 'Tiếng Trung Trẻ Em 1',
            badge: 'CẤP ĐỘ 01',
            lessonsCount: 25,
            price: 360000,
            oldPrice: 600000,
          },
          {
            id: 'HSK_MINI',
            code: 'HSK-MINI',
            title: 'Khóa học Tiếng Trung Cấp 2–3 HSK Mini',
            shortTitle: 'HSK Mini',
            badge: 'HSK MINI CẤP 2–3',
            lessonsCount: 20,
            price: 360000,
            oldPrice: 600000,
          },
        ]}
        onAdvisorsChanged={vi.fn()}
      />
    );
    expect(screen.getByText(/Nhánh Trẻ em \(5–18 tuổi\) & Khóa học gợi ý/i)).toBeInTheDocument();
    expect(screen.queryByText(/4–18 tuổi/)).not.toBeInTheDocument();
    const selectedCourseValues = Array.from(container.querySelectorAll('select')).map(
      (sel) => (sel as HTMLSelectElement).value
    );
    expect(selectedCourseValues).toContain('65e7636a0a1b61000825c2ef');
    expect(selectedCourseValues).toContain('65e769bd637339000870618f');
    expect(selectedCourseValues).toContain('HSK_MINI');
    cleanup();

    // 2. LinkStudentCodeModal enforces & explains >= 2 characters for advisor, clears stale results on error, and guards re-entrant Enter
    const sampleStudent = {
      code: 'KTN-2026-089',
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Nguyễn Hoàng Ngân',
      phone: '0901234567',
      class_code: 'YCT2-04',
      has_live_class: true,
      has_online_courses: true,
      online_courses: [],
      studentCase: 'both' as const,
    };
    const searchSpy = vi.spyOn(ktnApi, 'searchStudents').mockResolvedValue({
      ok: true,
      items: [sampleStudent],
      students: [sampleStudent],
      totalCount: 1,
      limit: 10,
      offset: 0,
      hasMore: false,
      nextCursor: null,
      query: 'ngan',
      queryMs: 1,
    });
    const threadWithoutPhone: ConsultationInboxItem = {
      ...SAMPLE_THREAD,
      customer_name: '',
      customer_phone: '',
      student_code: '',
    };

    const { rerender } = render(
      <LinkStudentCodeModal
        open={true}
        thread={threadWithoutPhone}
        isDemoMode={false}
        isAdvisor={true}
        onClose={vi.fn()}
        onLinked={vi.fn()}
      />
    );

    expect(screen.getByTestId('crm-link-student-min-chars-hint')).toHaveTextContent(/2 ký tự/i);

    // Empty search -> shows error guidance and skips API call
    fireEvent.click(screen.getByTestId('crm-link-student-search-btn'));
    expect(screen.getByTestId('crm-link-student-error')).toHaveTextContent(/ít nhất 2 ký tự/i);
    expect(searchSpy).not.toHaveBeenCalled();

    // 1-char search -> still shows guidance and skips API call
    fireEvent.change(screen.getByTestId('crm-link-student-search-input'), {
      target: { value: 'a' },
    });
    fireEvent.click(screen.getByTestId('crm-link-student-search-btn'));
    expect(screen.getByTestId('crm-link-student-error')).toHaveTextContent(/ít nhất 2 ký tự/i);
    expect(searchSpy).not.toHaveBeenCalled();

    // >= 2-char search -> calls searchStudents and renders result
    fireEvent.change(screen.getByTestId('crm-link-student-search-input'), {
      target: { value: 'ngan' },
    });
    fireEvent.click(screen.getByTestId('crm-link-student-search-btn'));
    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith({ q: 'ngan', limit: 10 });
      expect(screen.getByTestId('crm-link-student-pick-KTN-2026-089')).toBeInTheDocument();
    });

    // Subsequent failed search clears stale previous results and shows error
    searchSpy.mockRejectedValueOnce(new Error('Tài khoản tư vấn viên đang tạm khóa.'));
    fireEvent.change(screen.getByTestId('crm-link-student-search-input'), {
      target: { value: 'minh' },
    });
    fireEvent.click(screen.getByTestId('crm-link-student-search-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('crm-link-student-error')).toHaveTextContent(/tạm khóa/i);
      expect(screen.queryByTestId('crm-link-student-pick-KTN-2026-089')).not.toBeInTheDocument();
    });

    // Re-entrant Enter key while search is in-flight MUST NOT trigger duplicate overlapping calls
    let resolveInFlight!: (value: any) => void;
    searchSpy.mockClear();
    searchSpy.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInFlight = resolve;
        })
    );
    fireEvent.change(screen.getByTestId('crm-link-student-search-input'), {
      target: { value: 'ngan' },
    });
    fireEvent.keyDown(screen.getByTestId('crm-link-student-search-input'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByTestId('crm-link-student-search-input'), { key: 'Enter' });
    expect(searchSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveInFlight({
        ok: true,
        items: [],
        students: [],
        totalCount: 0,
        limit: 10,
        offset: 0,
        hasMore: false,
        nextCursor: null,
        query: 'ngan',
        queryMs: 1,
      });
    });
    expect(screen.getByTestId('crm-link-student-empty')).toBeInTheDocument();

    // Admin/Manager (isAdvisor=false) is still allowed to search with empty query
    searchSpy.mockClear();
    rerender(
      <LinkStudentCodeModal
        open={true}
        thread={threadWithoutPhone}
        isDemoMode={false}
        isAdvisor={false}
        onClose={vi.fn()}
        onLinked={vi.fn()}
      />
    );
    expect(screen.queryByTestId('crm-link-student-min-chars-hint')).not.toBeInTheDocument();
    fireEvent.change(screen.getByTestId('crm-link-student-search-input'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByTestId('crm-link-student-search-btn'));
    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith({ q: '', limit: 10 });
      expect(screen.getByTestId('crm-link-student-pick-KTN-2026-089')).toBeInTheDocument();
    });

    // Omitting isAdvisor falls back to useAuthStore user.role === 'advisor'
    searchSpy.mockClear();
    act(() => {
      useAuthStore.setState({ user: DEMO_USERS.advisor, authUser: DEMO_USERS.advisor });
    });
    rerender(
      <LinkStudentCodeModal
        open={true}
        thread={threadWithoutPhone}
        isDemoMode={false}
        onClose={vi.fn()}
        onLinked={vi.fn()}
      />
    );
    expect(screen.getByTestId('crm-link-student-min-chars-hint')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('crm-link-student-search-btn'));
    expect(screen.getByTestId('crm-link-student-error')).toHaveTextContent(/ít nhất 2 ký tự/i);
    expect(searchSpy).not.toHaveBeenCalled();
    cleanup();

    // 3. Full AppRouter + AppShell + useAuthStore flow: locked advisor receiving 403 ADVISOR_ACCOUNT_LOCKED on consultation API redirects to /login
    vi.restoreAllMocks();
    const lockedAdvisorSession = { ...DEMO_USERS.advisor, token: 'adv-live-lock-tok' };
    saveStoredSession(lockedAdvisorSession, 'adv-live-lock-tok');
    useAuthStore.setState({
      user: lockedAdvisorSession,
      authUser: lockedAdvisorSession,
      isLoading: false,
      isRestoring: false,
    });
    vi.spyOn(ktnApi, 'verifySession').mockResolvedValue(lockedAdvisorSession);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/ktn/consultations/staff/')) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: 'ADVISOR_ACCOUNT_LOCKED',
            message: 'Tài khoản tư vấn viên đang tạm khóa hoặc chưa được phân quyền.',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true, courses: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin/consultations']}>
          <AppRouter />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(
      () => {
        expect(useAuthStore.getState().user).toBeNull();
        expect(screen.getByTestId('login-email-input')).toBeInTheDocument();
      },
      { timeout: 4000 }
    );
  });

  it('lets advisors enable per-turn device push + self-test in ConsultationCrmWorkspace and shows handover credentials banner in ConsultationSettingsPanel', async () => {
    const origNotification = Object.getOwnPropertyDescriptor(window, 'Notification');
    const origServiceWorker = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    const origPushManager = Object.getOwnPropertyDescriptor(window, 'PushManager');

    const mockSubJson = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/mock-advisor-ep-1',
      expirationTime: null,
      keys: { p256dh: 'mock-p256dh-key', auth: 'mock-auth-key' },
    };
    const mockReg = {
      active: { state: 'activated' },
      pushManager: {
        getSubscription: vi.fn(async () => null),
        subscribe: vi.fn(async () => ({ toJSON: () => mockSubJson })),
      },
    };
    const requestPermSpy = vi.fn(async () => 'granted' as NotificationPermission);
    const MockNotification: any = function () {};
    MockNotification.permission = 'default';
    MockNotification.requestPermission = requestPermSpy;

    Object.defineProperty(window, 'Notification', {
      configurable: true,
      writable: true,
      value: MockNotification,
    });
    Object.defineProperty(window, 'PushManager', {
      configurable: true,
      writable: true,
      value: function () {},
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: vi.fn(async () => mockReg),
        ready: Promise.resolve(mockReg),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });

    try {
      localStorage.removeItem('ktn_push_enabled_v2');
      act(() => {
        useUiStore.setState({ isDemoMode: false });
        useAuthStore.setState({ user: DEMO_USERS.advisor, authUser: DEMO_USERS.advisor });
      });

      vi.spyOn(ktnApi, 'getConsultationStaffProfile').mockResolvedValue({
        actor: {
          email: 'advisor1@khongtunhi.com',
          name: 'Tư vấn viên Minh Anh',
          admin: false,
          role: 'advisor',
        },
      } as any);
      vi.spyOn(ktnApi, 'getConsultationInbox').mockResolvedValue({
        conversations: [SAMPLE_THREAD],
        hasMore: false,
      });
      vi.spyOn(ktnApi, 'getConsultationAlerts').mockResolvedValue({
        ok: true,
        unreadCount: 1,
        overdueCount: 0,
        waitingCount: 0,
        alerts: [],
      });
      vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([]);
      vi.spyOn(ktnApi, 'getConsultationThread').mockResolvedValue({
        conversation: SAMPLE_THREAD,
        messages: [],
        events: [],
        flags: [],
        orders: [],
        hasEarlier: false,
      });
      vi.spyOn(ktnApi, 'getVapidPublicKey').mockResolvedValue({
        publicKey:
          'BG4yPEa0evkPFiDAtau85Mg90U2WimsmOCRZgvIqeXQzUDzts5yR75wQub8YJCSXk0sK5jN3Jc3Hbp9jIVRECPM',
        serverDeliveryConfigured: true,
      });
      const subSpy = vi.spyOn(ktnApi, 'subscribePush').mockResolvedValue({
        ok: true,
        endpoint: mockSubJson.endpoint,
      });
      const selfTestSpy = vi.spyOn(ktnApi, 'sendSelfTestPush').mockResolvedValue({
        ok: true,
        pushAccepted: 1,
        delivered: 1,
      });

      const qc = makeQueryClient();
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/admin/consultations']}>
            <ConsultationCrmWorkspace />
          </MemoryRouter>
        </QueryClientProvider>
      );

      const pushToggleBtn = await screen.findByTestId('crm-push-toggle-btn');
      expect(pushToggleBtn).toHaveTextContent(/Bật TB máy/i);

      fireEvent.click(pushToggleBtn);
      await waitFor(() => {
        expect(requestPermSpy).toHaveBeenCalledTimes(1);
        expect(subSpy).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('crm-push-toggle-btn')).toHaveTextContent(/Đã bật TB máy/i);
      });

      const pushTestBtn = await screen.findByTestId('crm-push-test-btn');
      fireEvent.click(pushTestBtn);
      await waitFor(() => {
        expect(selfTestSpy).toHaveBeenCalledWith(
          undefined,
          expect.objectContaining({
            actionUrl: '/custom-page/so-lien-lac-test#/admin/consultations',
          })
        );
      });
      cleanup();

      // 2. ConsultationSettingsPanel highlights missing passwords and shows handover banner after creating advisor credentials
      render(
        <ConsultationSettingsPanel
          isDemoMode={true}
          advisors={[
            {
              email: 'nopwd@khongtunhi.com',
              name: 'Nhân sự Chưa Đặt MK',
              active: true,
              role: 'advisor',
              has_custom_password: false,
            },
          ]}
          courses={[]}
          onAdvisorsChanged={vi.fn()}
        />
      );
      expect(screen.getByText(/Chưa đặt MK riêng/i)).toBeInTheDocument();

      fireEvent.change(screen.getByTestId('crm-new-advisor-email'), {
        target: { value: 'linh.tuvan@khongtunhi.com' },
      });
      fireEvent.change(screen.getByTestId('crm-new-advisor-name'), {
        target: { value: 'Thùy Linh' },
      });
      fireEvent.change(screen.getByTestId('crm-new-advisor-password'), {
        target: { value: 'Sale123456' },
      });
      fireEvent.click(screen.getByTestId('crm-add-advisor-btn'));

      const banner = await screen.findByTestId('crm-advisor-credentials-banner');
      expect(banner).toHaveTextContent('linh.tuvan@khongtunhi.com');
      expect(banner).toHaveTextContent('Sale123456');
      expect(screen.getByTestId('crm-copy-advisor-credentials-btn')).toBeInTheDocument();
    } finally {
      if (origNotification) Object.defineProperty(window, 'Notification', origNotification);
      else delete (window as any).Notification;
      if (origServiceWorker) Object.defineProperty(navigator, 'serviceWorker', origServiceWorker);
      else delete (navigator as any).serviceWorker;
      if (origPushManager) Object.defineProperty(window, 'PushManager', origPushManager);
      else delete (window as any).PushManager;
      localStorage.removeItem('ktn_push_enabled_v2');
    }
  });
});
