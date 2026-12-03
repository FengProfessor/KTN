// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore, DEMO_USERS } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi } from '@/services/api/ktnApiClient';
import { WebChatbotWidget } from '@/features/consultations/WebChatbotWidget';
import { CreateConsultationOrderModal } from '@/features/consultations/components/ConsultationActionModals';
import { OrderDetailDrawer } from '@/features/admin/components/OrderDetailDrawer';
import { ConsultationCrmWorkspace } from '@/features/consultations/ConsultationCrmWorkspace';
import { buildQuickReplyMenu } from '@/features/consultations/utils/consultationHelpers';
import type { ConsultationInboxItem, KtnOrder } from '@/types/ktn.types';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false }
    }
  });
}

describe('Tier 5 Adversarial Hardening — Domain 2 (Frontend UI & Security)', () => {
  beforeEach(() => {
    localStorage.clear();
    useUiStore.setState({ isDemoMode: false, toasts: [] });
    useAuthStore.setState({ user: null, authUser: null });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('D2-Gap 1: keeps optimistic MENU_PAYMENT quick-replies during waitUntil stale GET /web/thread race and clears on handoff', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const rootMenu = buildQuickReplyMenu('MENU_ROOT', 'vi');
    const paymentMenu = buildQuickReplyMenu('MENU_PAYMENT', 'vi');

    vi.spyOn(ktnApi, 'startWebConsultation').mockResolvedValue({ token: 'web-tok-1' });
    vi.spyOn(ktnApi, 'getWebConsultationCatalog').mockResolvedValue({
      courses: [{ id: 'c1', title: 'New HSK 1', price: 963000 }],
      checkoutEnabled: true
    });
    vi.spyOn(ktnApi, 'sendWebConsultationMessage').mockImplementation(async (_tok, payload) => {
      if (payload.menuAction === 'MENU_HANDOFF') {
        return { accepted: true, status: 'waiting' as const };
      }
      return { accepted: true };
    });

    let threadCalls = 0;
    const getThreadSpy = vi.spyOn(ktnApi, 'getWebConsultationThread').mockImplementation(async () => {
      threadCalls++;
      if (threadCalls <= 2) {
        // Initial load + immediate stale fetch after MENU_PAYMENT send
        return {
          status: 'bot' as const,
          messages: [],
          lead_meta: {},
          menu: rootMenu
        };
      }
      if (threadCalls === 3) {
        // Retry 350ms later returns caught-up MENU_PAYMENT state
        return {
          status: 'bot' as const,
          messages: [
            {
              id: 'bot-pay-1',
              sender: 'bot' as const,
              bot_mode: 'scripted' as const,
              body: 'Hướng dẫn thanh toán VietQR chính thức tại KTN:',
              created_at: '2026-11-18T03:00:00Z'
            }
          ],
          lead_meta: { menu_state: 'MENU_PAYMENT' },
          menu: paymentMenu
        };
      }
      // Subsequent call after MENU_HANDOFF
      return {
        status: 'waiting' as const,
        messages: [
          {
            id: 'bot-handoff-1',
            sender: 'bot' as const,
            bot_mode: 'handoff' as const,
            body: 'Đã chuyển tư vấn viên.',
            created_at: '2026-11-18T03:01:00Z'
          }
        ],
        lead_meta: {},
        menu: []
      };
    });

    render(<WebChatbotWidget mode="page" />);

    const payMenuBtn = await screen.findByTestId('web-chatbot-qr-root_payment');
    await act(async () => {
      fireEvent.click(payMenuBtn);
    });

    // Immediate stale GET /web/thread must NOT overwrite optimistic MENU_PAYMENT quick replies
    await waitFor(() => expect(getThreadSpy).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('web-chatbot-qr-pay_pre_checkout')).toBeInTheDocument();

    // Advance past 350ms retry -> caught-up bot message appears and pay_pre_checkout stays mounted
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    await waitFor(() => expect(getThreadSpy).toHaveBeenCalledTimes(3));
    expect(screen.getByText('Hướng dẫn thanh toán VietQR chính thức tại KTN:')).toBeInTheDocument();
    expect(screen.getByTestId('web-chatbot-qr-pay_pre_checkout')).toBeInTheDocument();

    // Clicking handoff clears all quick-reply chips
    const handoffBtn = screen.getByTestId('web-chatbot-qr-handoff');
    await act(async () => {
      fireEvent.click(handoffBtn);
    });
    await waitFor(() => {
      expect(screen.queryByTestId('web-chatbot-qr-pay_pre_checkout')).toBeNull();
      expect(screen.queryByTestId('web-chatbot-qr-root_payment')).toBeNull();
    });
  });

  it('D2-Gap 3: blocks unsafe javascript:/data:/vbscript: schemes in OrderDetailDrawer zalo_url href', () => {
    const baseOrder: KtnOrder = {
      order_id: 'ORD-888111',
      student_name: 'Bé An',
      parent_name: 'Chị Lan',
      student_email: 'lan@example.com',
      phone: '0909123456',
      course_id: 'c1',
      course_name: 'New HSK 1',
      amount: 963000,
      payment_method: 'VietQR',
      payment_status: 'paid',
      approval_status: 'pending',
      created_at: '2026-11-18T02:00:00Z',
      zalo_url: 'javascript:alert(1)'
    };

    const noopAsync = async () => ({});
    const { rerender } = render(
      <OrderDetailDrawer
        order={baseOrder}
        open={true}
        onClose={() => {}}
        classesList={[]}
        isUpdatingOrder={false}
        isApprovingOrder={false}
        actionError={null}
        onClearError={() => {}}
        onUpdateOrder={noopAsync}
        onApproveOrder={noopAsync}
        onOpenStudentProfile={() => {}}
      />
    );

    const link = screen.getByTestId('order-zalo-link');
    expect(link.getAttribute('href')).toBe('https://zalo.me/0909123456');

    rerender(
      <OrderDetailDrawer
        order={{ ...baseOrder, phone: '', parent_phone: '', zalo_url: 'data:text/html,<script>' }}
        open={true}
        onClose={() => {}}
        classesList={[]}
        isUpdatingOrder={false}
        isApprovingOrder={false}
        actionError={null}
        onClearError={() => {}}
        onUpdateOrder={noopAsync}
        onApproveOrder={noopAsync}
        onOpenStudentProfile={() => {}}
      />
    );
    expect(screen.queryByTestId('order-zalo-link')).toBeNull();

    rerender(
      <OrderDetailDrawer
        order={{ ...baseOrder, phone: '', parent_phone: '', zalo_url: 'vbscript:msgbox(1)' }}
        open={true}
        onClose={() => {}}
        classesList={[]}
        isUpdatingOrder={false}
        isApprovingOrder={false}
        actionError={null}
        onClearError={() => {}}
        onUpdateOrder={noopAsync}
        onApproveOrder={noopAsync}
        onOpenStudentProfile={() => {}}
      />
    );
    expect(screen.queryByTestId('order-zalo-link')).toBeNull();
  });

  it('D2-Gap 4: prevents double-submit duplicate order & need-phone submissions in WebChatbotWidget', async () => {
    vi.spyOn(ktnApi, 'startWebConsultation').mockResolvedValue({ token: 'web-tok-2' });
    vi.spyOn(ktnApi, 'getWebConsultationCatalog').mockResolvedValue({
      courses: [{ id: 'c1', title: 'New HSK 1', price: 963000 }],
      checkoutEnabled: true
    });
    vi.spyOn(ktnApi, 'getWebConsultationThread').mockResolvedValue({
      status: 'bot' as const,
      messages: [],
      lead_meta: {},
      menu: buildQuickReplyMenu('MENU_ROOT', 'vi')
    });

    let resolveOrder: (v: any) => void;
    const createOrderSpy = vi.spyOn(ktnApi, 'createWebConsultationOrder').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveOrder = resolve;
        })
    );

    let resolveMsg: (v: any) => void;
    const sendMsgSpy = vi.spyOn(ktnApi, 'sendWebConsultationMessage').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveMsg = resolve;
        })
    );

    render(<WebChatbotWidget mode="page" />);

    // Open Need & Phone form and verify double-submit prevention
    const needBtn = await screen.findByTestId('web-chatbot-qr-root_need_phone');
    fireEvent.click(needBtn);
    await waitFor(() => expect(sendMsgSpy).toHaveBeenCalledTimes(1));
    await act(async () => {
      resolveMsg!({ accepted: true, status: 'bot', menu: buildQuickReplyMenu('MENU_NEED_PHONE', 'vi') });
    });

    const phoneInput = await screen.findByTestId('web-chatbot-phone-input');
    fireEvent.change(phoneInput, { target: { value: '0901234567' } });
    const phoneSubmitBtn = screen.getByTestId('web-chatbot-phone-submit-btn') as HTMLButtonElement;
    fireEvent.click(phoneSubmitBtn);
    fireEvent.click(phoneSubmitBtn);
    await waitFor(() => expect(sendMsgSpy).toHaveBeenCalledTimes(2)); // only +1 new call
    expect(phoneSubmitBtn.disabled).toBe(true);
    await act(async () => {
      resolveMsg!({ accepted: true, status: 'bot', menu: buildQuickReplyMenu('MENU_ROOT', 'vi') });
    });

    // Open Order form via MENU_PAYMENT -> pay_pre_checkout -> OPEN_ORDER_FORM
    const payBtn = await screen.findByTestId('web-chatbot-qr-root_payment');
    fireEvent.click(payBtn);
    await waitFor(() => expect(sendMsgSpy).toHaveBeenCalledTimes(3));
    await act(async () => {
      resolveMsg!({ accepted: true, status: 'bot', menu: buildQuickReplyMenu('MENU_PAYMENT', 'vi') });
    });

    const preCheckoutBtn = await screen.findByTestId('web-chatbot-qr-pay_pre_checkout');
    fireEvent.click(preCheckoutBtn);
    await waitFor(() => expect(sendMsgSpy).toHaveBeenCalledTimes(4));
    await act(async () => {
      resolveMsg!({
        accepted: true,
        status: 'bot',
        reply: {
          id: 'bot-pre-gap4',
          sender: 'bot',
          bot_mode: 'scripted',
          body: 'Xác nhận trước khi tạo mã QR',
          created_at: '2026-11-18T02:00:00Z'
        },
        menu: [
          {
            id: 'OPEN_ORDER_FORM',
            label: 'Đã rõ · Gửi mã QR chuyển khoản',
            payload: 'OPEN_ORDER_FORM',
            action: 'OPEN_ORDER_FORM'
          }
        ]
      });
    });

    const openOrderBtn = await screen.findByTestId('web-chatbot-qr-OPEN_ORDER_FORM');
    fireEvent.click(openOrderBtn);

    fireEvent.change(await screen.findByTestId('web-chatbot-order-name-input'), {
      target: { value: 'Phụ huynh Bình' }
    });
    fireEvent.change(screen.getByTestId('web-chatbot-order-email-input'), {
      target: { value: 'binh@example.com' }
    });
    fireEvent.change(screen.getByTestId('web-chatbot-order-phone-input'), {
      target: { value: '0901234567' }
    });

    const orderSubmitBtn = screen.getByTestId('web-chatbot-order-submit-btn') as HTMLButtonElement;
    fireEvent.click(orderSubmitBtn);
    fireEvent.click(orderSubmitBtn);

    expect(orderSubmitBtn.disabled).toBe(true);
    expect(createOrderSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveOrder!({
        id: 'ORD-554433',
        amount: 963000,
        payment: {
          bankId: 'MB',
          bankName: 'MB',
          accountNo: '0987654321',
          accountName: 'KTN',
          amount: 963000,
          transferContent: 'KTN ORD-554433',
          qrUrl: 'https://img.vietqr.io/image/MB-0987654321-compact2.png'
        }
      });
    });
    expect(await screen.findByTestId('web-chatbot-order-card')).toBeInTheDocument();
  });

  it('D2-Gap 5: handles retryConsultationPayment rejection without unhandledRejection and disables retry button while in-flight', async () => {
    useAuthStore.setState({ user: DEMO_USERS.admin, authUser: DEMO_USERS.admin });

    const threadItem: ConsultationInboxItem = {
      id: 'thread-zalo-retry',
      channel: 'zalo_oa',
      owner_email: 'quanly@khongtunhi.com',
      status: 'open',
      created_at: '2026-11-18T01:00:00Z',
      updated_at: '2026-11-18T02:00:00Z',
      reply_pending: false,
      has_paid_pending: true,
      customer_name: 'Anh Minh',
      customer_phone: '0909123456',
      zalo_user_id: 'zu-retry',
      source_tag: 'zalo_oa',
      lead_meta: {}
    };

    vi.spyOn(ktnApi, 'getConsultationStaffProfile').mockResolvedValue({
      actor: { email: 'quanly@khongtunhi.com', name: 'Manager', admin: true, role: 'manager' }
    });
    vi.spyOn(ktnApi, 'getConsultationAdvisors').mockResolvedValue({ advisors: [] });
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getConsultationInbox').mockResolvedValue({
      conversations: [threadItem],
      hasMore: false
    });
    vi.spyOn(ktnApi, 'getConsultationThread').mockResolvedValue({
      conversation: threadItem,
      messages: [],
      hasEarlier: false,
      events: [],
      flags: [],
      orders: [
        {
          order_id: 'ORD-778899',
          ktn_orders: {
            course_name: 'New HSK 1',
            amount: 963000,
            payment_status: 'paid',
            approval_status: 'pending',
            ktn_consultation_payments: [
              {
                transaction_id: 'sepay:9911',
                amount: 963000,
                status: 'needs_review',
                error: 'Sync failed'
              }
            ]
          }
        }
      ]
    });

    let rejectRetry: (err: Error) => void;
    const retrySpy = vi.spyOn(ktnApi, 'retryConsultationPayment').mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectRetry = reject;
        })
    );

    const unhandled: unknown[] = [];
    const onUnhandled = (event: PromiseRejectionEvent) => unhandled.push(event.reason);
    window.addEventListener('unhandledrejection', onUnhandled);

    try {
      const qc = makeQueryClient();
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={[`/admin/consultations?thread=${threadItem.id}`]}>
            <ConsultationCrmWorkspace />
          </MemoryRouter>
        </QueryClientProvider>
      );

      const retryBtn = (await screen.findByRole('button', { name: /Thử cấp lại/i })) as HTMLButtonElement;
      fireEvent.click(retryBtn);
      fireEvent.click(retryBtn);

      expect(retryBtn.disabled).toBe(true);
      expect(retrySpy).toHaveBeenCalledTimes(1);

      await act(async () => {
        rejectRetry!(new Error('Đơn cần kế toán kiểm tra lại'));
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(retryBtn.disabled).toBe(false);
        const toasts = useUiStore.getState().toasts;
        expect(toasts.some((t) => t.variant === 'error')).toBe(true);
      });
      expect(unhandled.length).toBe(0);
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
    }
  });

  it('D2-Gap 1b: MENU_NEED_PHONE retains optimistic need_kids chips over stale ROOT_QUICK_REPLIES containing MENU_HANDOFF and clears guard on phone submit', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const serverRootMenu = [
      { id: 'MENU_FAQ', label: 'Khóa học & lộ trình', payload: 'Cho tôi xem các khóa học', action: 'MENU_FAQ' },
      { id: 'MENU_PAYMENT', label: 'Học phí & VietQR', payload: 'Hướng dẫn thanh toán', action: 'MENU_PAYMENT' },
      { id: 'MENU_NEED_PHONE', label: 'Để lại nhu cầu & SĐT', payload: 'Để lại nhu cầu & SĐT', action: 'MENU_NEED_PHONE' },
      { id: 'MENU_HANDOFF', label: 'Gặp tư vấn viên', payload: 'Tôi muốn gặp tư vấn viên', action: 'MENU_HANDOFF' },
    ];
    const serverNeedPhoneMenu = [
      { id: 'MENU_HANDOFF', label: 'Gặp tư vấn viên', payload: 'Tôi muốn gặp tư vấn viên', action: 'MENU_HANDOFF' },
      { id: 'MENU_ROOT', label: 'Menu chính', payload: 'MENU_ROOT', action: 'MENU_ROOT' },
    ];

    vi.spyOn(ktnApi, 'startWebConsultation').mockResolvedValue({ token: 'web-tok-need-1' });
    vi.spyOn(ktnApi, 'getWebConsultationCatalog').mockResolvedValue({
      courses: [{ id: 'c1', title: 'New HSK 1', price: 963000 }],
      checkoutEnabled: true,
    });
    vi.spyOn(ktnApi, 'sendWebConsultationMessage').mockResolvedValue({ accepted: true });

    let threadCalls = 0;
    const getThreadSpy = vi.spyOn(ktnApi, 'getWebConsultationThread').mockImplementation(async () => {
      threadCalls++;
      if (threadCalls <= 2) {
        // Initial load + immediate stale fetch after clicking MENU_NEED_PHONE
        return {
          status: 'bot' as const,
          messages: [],
          lead_meta: {},
          menu: serverRootMenu,
        };
      }
      if (threadCalls === 3) {
        // 350ms retry returns caught-up MENU_NEED_PHONE state
        return {
          status: 'bot' as const,
          messages: [
            {
              id: 'bot-need-1',
              sender: 'bot' as const,
              bot_mode: 'scripted' as const,
              body: 'Anh/chị vui lòng để lại nhu cầu & SĐT.',
              created_at: '2026-11-18T03:00:00Z',
            },
          ],
          lead_meta: { menu_state: 'MENU_NEED_PHONE' },
          menu: serverNeedPhoneMenu,
        };
      }
      // After submitting phone -> server returns ROOT menu
      return {
        status: 'bot' as const,
        messages: [
          {
            id: 'bot-need-done',
            sender: 'bot' as const,
            bot_mode: 'scripted' as const,
            body: 'Đã ghi nhận SĐT của anh/chị.',
            created_at: '2026-11-18T03:01:00Z',
          },
        ],
        lead_meta: {},
        menu: serverRootMenu,
      };
    });

    render(<WebChatbotWidget mode="page" />);

    const needMenuBtn = await screen.findByTestId('web-chatbot-qr-MENU_NEED_PHONE');
    await act(async () => {
      fireEvent.click(needMenuBtn);
    });

    // Immediate stale ROOT_QUICK_REPLIES (which includes MENU_HANDOFF + MENU_PAYMENT) must NOT overwrite need_kids
    await waitFor(() => expect(getThreadSpy).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('web-chatbot-qr-need_kids')).toBeInTheDocument();

    // 350ms retry fetches caught-up MENU_NEED_PHONE state
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    await waitFor(() => expect(getThreadSpy).toHaveBeenCalledTimes(3));
    expect(screen.getByText('Anh/chị vui lòng để lại nhu cầu & SĐT.')).toBeInTheDocument();
    expect(screen.getByTestId('web-chatbot-qr-MENU_ROOT')).toBeInTheDocument();

    // Submitting valid phone clears pendingMenuGuardRef so server ROOT menu applies immediately
    fireEvent.change(screen.getByTestId('web-chatbot-phone-input'), {
      target: { value: '0901234567' },
    });
    await act(async () => {
      fireEvent.submit(screen.getByTestId('web-chatbot-need-phone-form'));
    });

    await waitFor(() => expect(getThreadSpy).toHaveBeenCalledTimes(4));
    expect(screen.getByTestId('web-chatbot-qr-MENU_PAYMENT')).toBeInTheDocument();
  });

  it('D2-Gap 2b: prevents synchronous double-submit in CreateConsultationOrderModal', async () => {
    let resolveCreate: (v: any) => void;
    const createOrderSpy = vi.spyOn(ktnApi, 'createConsultationOrder').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        })
    );

    const onOrderCreated = vi.fn();
    render(
      <CreateConsultationOrderModal
        open={true}
        thread={{
          id: 'thread-order-double',
          channel: 'zalo_oa',
          owner_email: 'tvv@khongtunhi.com',
          status: 'open',
          created_at: '2026-11-18T01:00:00Z',
          updated_at: '2026-11-18T02:00:00Z',
          customer_name: 'Phụ huynh Hoa',
          customer_phone: '0909888777',
          lead_meta: {},
        }}
        courses={[{ id: 'c1', title: 'New HSK 1', price: 963000 }]}
        isDemoMode={false}
        onClose={vi.fn()}
        onOrderCreated={onOrderCreated}
      />
    );

    const submitBtn = screen.getByTestId('crm-create-order-submit-btn') as HTMLButtonElement;
    const form = submitBtn.closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(createOrderSpy).toHaveBeenCalledTimes(1);
    expect(submitBtn.disabled).toBe(true);

    await act(async () => {
      resolveCreate!({
        id: 'ORD-112233',
        amount: 963000,
        payment: null,
      });
      await Promise.resolve();
    });

    expect(await screen.findByTestId('crm-created-order-result')).toBeInTheDocument();
    expect(onOrderCreated).toHaveBeenCalledTimes(1);
  });

  it('D2-Gap 3b: shows error toast on onCreateCheckoutLink failure and emits zero unhandledRejections on send/action failures', async () => {
    useAuthStore.setState({ user: DEMO_USERS.admin, authUser: DEMO_USERS.admin });

    const threadItem: ConsultationInboxItem = {
      id: 'thread-gap3',
      channel: 'zalo_oa',
      owner_email: 'quanly@khongtunhi.com',
      status: 'open',
      created_at: '2026-11-18T01:00:00Z',
      updated_at: '2026-11-18T02:00:00Z',
      reply_pending: false,
      has_paid_pending: false,
      customer_name: 'Chị Mai',
      customer_phone: '0909333444',
      zalo_user_id: 'zu-gap3',
      source_tag: 'zalo_oa',
      lead_meta: {},
    };

    vi.spyOn(ktnApi, 'getConsultationStaffProfile').mockResolvedValue({
      actor: { email: 'quanly@khongtunhi.com', name: 'Manager', admin: true, role: 'manager' },
    });
    vi.spyOn(ktnApi, 'getConsultationAdvisors').mockResolvedValue({ advisors: [] });
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getConsultationInbox').mockResolvedValue({
      conversations: [threadItem],
      hasMore: false,
    });
    vi.spyOn(ktnApi, 'getConsultationThread').mockResolvedValue({
      conversation: threadItem,
      messages: [],
      hasEarlier: false,
      events: [],
      flags: [],
      orders: [],
    });

    const checkoutSpy = vi
      .spyOn(ktnApi, 'createConsultationCheckoutLink')
      .mockRejectedValue(new Error('Checkout link service down'));
    const operateSpy = vi
      .spyOn(ktnApi, 'operateConsultationThread')
      .mockRejectedValue(new Error('Network timeout'));

    const unhandled: unknown[] = [];
    const onUnhandled = (event: PromiseRejectionEvent) => unhandled.push(event.reason);
    window.addEventListener('unhandledrejection', onUnhandled);

    try {
      const qc = makeQueryClient();
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={[`/admin/consultations?thread=${threadItem.id}`]}>
            <ConsultationCrmWorkspace />
          </MemoryRouter>
        </QueryClientProvider>
      );

      const checkoutBtn = await screen.findByTestId('crm-checkout-link-btn');
      await act(async () => {
        fireEvent.click(checkoutBtn);
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(checkoutSpy).toHaveBeenCalledTimes(1);
        const toasts = useUiStore.getState().toasts;
        expect(
          toasts.some(
            (t) =>
              t.variant === 'error' &&
              t.title.includes('Không thể tạo link thanh toán')
          )
        ).toBe(true);
      });

      const textarea = screen.getByTestId('crm-composer-textarea') as HTMLTextAreaElement;
      fireEvent.change(textarea, { target: { value: 'Xin chào phụ huynh' } });
      await act(async () => {
        fireEvent.click(screen.getByTestId('crm-send-btn'));
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(operateSpy).toHaveBeenCalledTimes(1);
        const toasts = useUiStore.getState().toasts;
        expect(
          toasts.some((t) => t.variant === 'error' && t.title.includes('Thao tác thất bại'))
        ).toBe(true);
      });
      // Draft text must be preserved on send failure
      expect(textarea.value).toBe('Xin chào phụ huynh');

      // Fire-and-forget thread action (close) failure must not emit unhandledRejection
      await act(async () => {
        fireEvent.click(screen.getByTestId('crm-close-btn'));
        await Promise.resolve();
      });
      await waitFor(() => expect(operateSpy).toHaveBeenCalledTimes(2));

      expect(unhandled.length).toBe(0);
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
    }
  });
});
