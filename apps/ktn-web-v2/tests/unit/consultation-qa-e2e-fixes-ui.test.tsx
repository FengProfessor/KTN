import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConsultationCrmWorkspace } from '@/features/consultations/ConsultationCrmWorkspace';
import { ConsultationInboxList } from '@/features/consultations/components/ConsultationInboxList';
import { ConsultationThreadPane } from '@/features/consultations/components/ConsultationThreadPane';
import { DEMO_USERS, useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi } from '@/services/api/ktnApiClient';
import type { ConsultationInboxItem, ConsultationThread } from '@/types/ktn.types';

function makeBaseThread(overrides: Partial<ConsultationThread> = {}): ConsultationThread {
  return {
    id: 'conv-qa-1',
    channel: 'web',
    owner_email: 'quanly@khongtunhi.com',
    status: 'open',
    created_at: '2026-12-30T10:19:00Z',
    updated_at: '2026-12-30T10:19:30Z',
    customer_name: 'Phụ huynh Kiểm thử',
    customer_phone: '0999000103',
    category: 'nghi_hoc',
    priority: 'normal',
    ticket_code: 'KTN-001008',
    ticket_meta: {
      summary: 'Xin nghỉ học tối thứ 6 và nhờ xếp buổi học bù',
      details: 'Bé đi khám sức khỏe cùng gia đình',
      classCode: 'LO1-N05',
      preferredDate: '2027-01-03',
    },
    ...overrides,
  };
}

describe('Consultation QA E2E fixes — UI regressions', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useUiStore.getState().setDemoMode(false);
    useUiStore.getState().setLang('vi');
    useAuthStore.setState({
      user: { ...DEMO_USERS.admin, adminTier: 'senior', email: 'quanly@khongtunhi.com' },
      authUser: { ...DEMO_USERS.admin, adminTier: 'senior', email: 'quanly@khongtunhi.com' },
      isLoading: false,
      isRestoring: false,
      error: null,
    });
  });

  it('displays support ticket summary, details, class code, and preferred date inside CRM right sidebar', () => {
    const thread = makeBaseThread();
    render(
      <MemoryRouter>
        <ConsultationThreadPane
          thread={thread}
          messages={[]}
          events={[]}
          flags={[]}
          orders={[]}
          hasEarlier={false}
          isLoading={false}
          isManager
          advisors={[]}
          draftText=""
          composerMode="reply"
          onDraftChange={vi.fn()}
          onComposerModeChange={vi.fn()}
          onComposerFocusChange={vi.fn()}
          onLoadEarlier={vi.fn()}
          onSendMessage={vi.fn().mockResolvedValue(undefined)}
          onAssign={vi.fn().mockResolvedValue(undefined)}
          onFollowUp={vi.fn().mockResolvedValue(undefined)}
          onCloseThread={vi.fn().mockResolvedValue(undefined)}
          onReopenThread={vi.fn().mockResolvedValue(undefined)}
          onCreateCheckoutLink={vi.fn().mockResolvedValue(undefined)}
          onOpenCreateOrder={vi.fn()}
          onOpenLinkStudent={vi.fn()}
          onRetryPayment={vi.fn().mockResolvedValue(undefined)}
          onSaveTimeslotNote={vi.fn().mockResolvedValue(undefined)}
        />
      </MemoryRouter>
    );

    const card = screen.getByTestId('crm-ticket-summary-card');
    expect(card).toHaveTextContent('KTN-001008');
    expect(card).toHaveTextContent('Xin nghỉ học tối thứ 6 và nhờ xếp buổi học bù');
    expect(card).toHaveTextContent('Bé đi khám sức khỏe cùng gia đình');
    expect(card).toHaveTextContent('LO1-N05');
    expect(card).toHaveTextContent('2027-01-03');
  });

  it('closes the quick-reply templates popover when pressing Escape', () => {
    const thread = makeBaseThread({ ticket_meta: {} });
    render(
      <MemoryRouter>
        <ConsultationThreadPane
          thread={thread}
          messages={[]}
          events={[]}
          flags={[]}
          orders={[]}
          hasEarlier={false}
          isLoading={false}
          isManager
          advisors={[]}
          draftText=""
          composerMode="reply"
          onDraftChange={vi.fn()}
          onComposerModeChange={vi.fn()}
          onComposerFocusChange={vi.fn()}
          onLoadEarlier={vi.fn()}
          onSendMessage={vi.fn().mockResolvedValue(undefined)}
          onAssign={vi.fn().mockResolvedValue(undefined)}
          onFollowUp={vi.fn().mockResolvedValue(undefined)}
          onCloseThread={vi.fn().mockResolvedValue(undefined)}
          onReopenThread={vi.fn().mockResolvedValue(undefined)}
          onCreateCheckoutLink={vi.fn().mockResolvedValue(undefined)}
          onOpenCreateOrder={vi.fn()}
          onOpenLinkStudent={vi.fn()}
          onRetryPayment={vi.fn().mockResolvedValue(undefined)}
          onSaveTimeslotNote={vi.fn().mockResolvedValue(undefined)}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('crm-templates-toggle-btn'));
    expect(screen.getByTestId('crm-saved-replies-popover')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('crm-saved-replies-popover')).not.toBeInTheDocument();
  });

  it('adds title tooltips to inbox quick status pills and wraps phone/claim row cleanly', () => {
    const item: ConsultationInboxItem = {
      id: 'conv-k12-1',
      channel: 'web',
      owner_email: null,
      status: 'waiting',
      created_at: '2026-12-30T10:14:00Z',
      updated_at: '2026-12-30T10:14:00Z',
      reply_pending: true,
      has_paid_pending: false,
      customer_name: 'Gia Su K12',
      customer_phone: '0999000102',
      source_tag: 'k12-giasu',
      category: 'tuyen_sinh',
    };

    render(
      <ConsultationInboxList
        items={[item]}
        hasMore={false}
        isLoading={false}
        selectedId={null}
        channelFilter="web"
        statusFilter=""
        categoryFilter=""
        ownerFilter=""
        searchQuery=""
        offset={0}
        isManager
        currentEmail="quanly@khongtunhi.com"
        advisors={[]}
        onChannelChange={vi.fn()}
        onStatusChange={vi.fn()}
        onCategoryChange={vi.fn()}
        onOwnerChange={vi.fn()}
        onSearchChange={vi.fn()}
        onPageChange={vi.fn()}
        onSelect={vi.fn()}
        onClaim={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(screen.getByTestId('crm-quick-status-needs_attention')).toHaveAttribute('title', 'Cần xử lý');
    expect(screen.getByTestId('crm-quick-status-all')).toHaveAttribute('title', 'Tất cả');
    expect(screen.getByTestId('crm-quick-status-bot')).toHaveAttribute('title', 'Tự động');
    expect(screen.getByTestId('crm-quick-status-closed')).toHaveAttribute('title', 'Đã đóng');

    const claimBtn = screen.getByTestId('crm-claim-btn-conv-k12-1');
    expect(claimBtn).toHaveClass('ml-auto');
    expect(claimBtn.parentElement).toHaveClass('flex-wrap');
  });

  it('prevents duplicate replyConsultation submissions while a reply request is in flight', async () => {
    const thread = makeBaseThread({ id: 'conv-dedup-1', status: 'open' });
    let resolveReply!: (v: any) => void;
    const deferred = new Promise((resolve) => {
      resolveReply = resolve;
    });

    vi.spyOn(ktnApi, 'getConsultationStaffProfile').mockResolvedValue({
      actor: {
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý',
        admin: true,
        role: 'manager',
      },
    } as any);
    vi.spyOn(ktnApi, 'getConsultationAdvisors').mockResolvedValue({ advisors: [] } as any);
    vi.spyOn(ktnApi, 'getConsultationInbox').mockResolvedValue({
      conversations: [
        {
          ...thread,
          reply_pending: true,
          has_paid_pending: false,
        },
      ],
      hasMore: false,
    } as any);
    vi.spyOn(ktnApi, 'getConsultationThread').mockResolvedValue({
      conversation: thread,
      messages: [],
      events: [],
      flags: [],
      orders: [],
      hasEarlier: false,
      verifiedCustomer: null,
    } as any);
    vi.spyOn(ktnApi, 'getConsultationFlags').mockResolvedValue({ flags: [] } as any);
    vi.spyOn(ktnApi, 'getConsultationAlerts').mockResolvedValue({ items: [], total: 0 } as any);
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([] as any);
    const replySpy = vi
      .spyOn(ktnApi, 'operateConsultationThread')
      .mockReturnValue(deferred as Promise<any>);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin/consultations?thread=conv-dedup-1']}>
          <ConsultationCrmWorkspace />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const composer = await screen.findByPlaceholderText('Nhập tin nhắn...');
    fireEvent.change(composer, { target: { value: 'Tin nhắn chống gửi đúp' } });
    const sendBtn = screen.getByTestId('crm-send-btn');

    fireEvent.click(sendBtn);
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(replySpy).toHaveBeenCalledTimes(1);
    });
    expect(replySpy).toHaveBeenCalledWith(
      'conv-dedup-1',
      'reply',
      expect.objectContaining({
        body: 'Tin nhắn chống gửi đúp',
        request_id: expect.any(String),
      })
    );

    resolveReply({ conversation: thread, message: { id: 'm-1', sender: 'manager', body: 'Tin nhắn chống gửi đúp', created_at: new Date().toISOString() } });
    await waitFor(() => {
      expect(composer).toHaveValue('');
    });
  });
});
