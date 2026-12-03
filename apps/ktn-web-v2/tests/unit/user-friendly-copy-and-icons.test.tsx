import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AppShell } from '../../src/app/layouts/AppShell';
import { RouteErrorBoundary } from '../../src/components/shared/ErrorBoundary';
import {
  buildUnsupportedDrmError,
  classifyDrmError,
  type DrmCapabilityReport,
} from '../../src/features/learning/utils/drmCapability';
import { ProtectedPdfModal } from '../../src/features/learning/components/ProtectedPdfModal';
import { ConversationHeader } from '../../src/features/chat/components/ConversationHeader';
import { inspectDlpClient } from '../../src/lib/utils';
import { GlobalPendingGradingPillAndDrawer } from '../../src/features/teacher/components/GlobalPendingGradingDrawer';
import { ConsultationInboxList } from '../../src/features/consultations/components/ConsultationInboxList';
import { ConsultationThreadPane } from '../../src/features/consultations/components/ConsultationThreadPane';
import { ConsultationAnalyticsPanel } from '../../src/features/consultations/components/ConsultationAnalyticsPanel';
import { ConsultationFlagsSection } from '../../src/features/consultations/components/ConsultationFlagsSection';
import { SepayReconciliationPanel } from '../../src/features/admin/components/SepayReconciliationPanel';
import { AssignedClassStudentsModal } from '../../src/features/admin/components/AssignedClassStudentsModal';
import { ConsultationCrmWorkspace } from '../../src/features/consultations/ConsultationCrmWorkspace';
import { WebChatbotWidget } from '../../src/features/consultations/WebChatbotWidget';
import { useAuthStore, DEMO_USERS } from '../../src/stores/useAuthStore';
import { useUiStore } from '../../src/stores/useUiStore';
// @ts-expect-error ESM module without .d.ts
import { consultationPage } from '../../../../consultation-page.mjs';

function wrapWithProviders(ui: React.ReactElement, initialEntries: string[] = ['/']) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

const BASE_CAPABILITIES: DrmCapabilityReport = {
  isSecureContext: true,
  hasEme: false,
  hasMediaSource: false,
  supportsNativeHls: false,
  isEmbeddedWebView: false,
  embeddedWebViewName: null,
  fairplay: { supported: false, keySystem: null, hardwareBackedLikely: false },
  widevine: { supported: false, keySystem: null, maxRobustness: null, hardwareBacked: false },
  playready: { supported: false, keySystem: null, maxRobustness: null, hardwareBacked: false },
  preferredDrm: null,
  securityTier: 'none',
  captureProtectionGuaranteed: false,
  checkedAt: '2026-11-25T00:00:00Z',
};

describe('User-Friendly Plain Language & Icon-Only UI Simplification (All 4 Roles)', () => {
  beforeEach(() => {
    localStorage.clear();
    useUiStore.setState({ lang: 'vi', isDemoMode: true });
    useAuthStore.setState({ user: DEMO_USERS.student, isRestoring: false });
  });

  it('1. Shared Shell & ErrorBoundary: icon-only install & mark-all-read buttons with accessible names, concise error fallback', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<AppShell />}>
              <Route index element={<div data-testid="dummy-page">Home</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const installBtn = screen.getByTestId('header-pwa-install-btn');
    expect(installBtn.getAttribute('aria-label')).toBeTruthy();
    expect(installBtn.getAttribute('title')).toBeTruthy();
    // Visually icon-only: no visible 'Cài app' text span outside sr-only
    const visibleSpans = Array.from(installBtn.querySelectorAll('span')).filter(
      (s) => !s.className.includes('sr-only')
    );
    expect(visibleSpans).toHaveLength(0);

    // Open notification bell dropdown and check icon-only mark-all-read button
    fireEvent.click(screen.getByTestId('header-notification-bell'));
    const markAllBtn = screen.getByTestId('header-notif-mark-all-read-btn');
    expect(markAllBtn.getAttribute('aria-label')).toBeTruthy();
    expect(markAllBtn.getAttribute('title')).toBeTruthy();
    const markAllVisibleSpans = Array.from(markAllBtn.querySelectorAll('span')).filter(
      (s) => !s.className.includes('sr-only')
    );
    expect(markAllVisibleSpans).toHaveLength(0);

    // ErrorBoundary renders plain human text without 'đồng bộ giao diện'
    const Thrower: React.FC = () => {
      throw new Error('ChunkLoadError: Loading chunk 123 failed');
    };
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(
        <RouteErrorBoundary>
          <Thrower />
        </RouteErrorBoundary>
      );
      const fallback = screen.getByTestId('ktn-route-error-fallback');
      expect(fallback.textContent).toContain('Có bản cập nhật mới');
      expect(fallback.textContent).not.toMatch(/đồng bộ giao diện|Hệ thống/i);
    } finally {
      errSpy.mockRestore();
    }
  });

  it('2. Student role: DRM errors, PDF viewer, Chat header & DLP warning remove technical jargon and use icon-only controls', () => {
    const drmErrors = [
      buildUnsupportedDrmError('DRM_INSECURE_CONTEXT', BASE_CAPABILITIES, 'vi'),
      buildUnsupportedDrmError('DRM_EMBEDDED_WEBVIEW', { ...BASE_CAPABILITIES, isEmbeddedWebView: true, embeddedWebViewName: 'Zalo' }, 'vi'),
      buildUnsupportedDrmError('DRM_LICENSE_UNCONFIGURED', BASE_CAPABILITIES, 'vi'),
      buildUnsupportedDrmError('DRM_CONTENT_NOT_PACKAGED', BASE_CAPABILITIES, 'vi'),
      buildUnsupportedDrmError('DRM_BROWSER_UNSUPPORTED', BASE_CAPABILITIES, 'vi'),
      classifyDrmError({ code: 6000 }, 'widevine', 'vi'),
      classifyDrmError({ code: 6014 }, 'fairplay', 'vi'),
      classifyDrmError({ code: 6018 }, 'playready', 'vi'),
      classifyDrmError({ code: 6007 }, 'widevine', 'vi'),
      classifyDrmError({ code: 6003 }, 'widevine', 'vi'),
      classifyDrmError({ code: 4001 }, 'widevine', 'vi'),
      classifyDrmError({ code: 3001 }, 'widevine', 'vi'),
    ];
    for (const err of drmErrors) {
      const combined = `${err.title} ${err.description}`;
      expect(combined).not.toMatch(/Multi-DRM|DASH|FairPlay|Widevine|PlayReady|CDN|Hardware Acceleration|API giải mã|chứng chỉ\/license|HDCP/i);
    }

    // DLP warning removes '(DLP)'
    const dlpPhone = inspectDlpClient('Gọi cho mình 0912345678 nhé');
    expect(dlpPhone.blocked).toBe(true);
    expect(dlpPhone.reason).not.toContain('DLP');
    const dlpLink = inspectDlpClient('Nhắn qua zalo.me/abc');
    expect(dlpLink.blocked).toBe(true);
    expect(dlpLink.reason).not.toContain('DLP');

    // ProtectedPdfModal: icon-only prev/next page buttons with aria-label/title
    render(
      <ProtectedPdfModal
        material={{
          id: 'mat-1',
          title: 'Giáo trình Bài 1',
          type: 'pdf',
          url: 'https://cdn.example.com/book.pdf',
          canDownload: false,
        }}
        onClose={vi.fn()}
      />
    );
    const prevBtn = screen.getByTestId('pdf-prev-page-btn');
    const nextBtn = screen.getByTestId('pdf-next-page-btn');
    expect(prevBtn.textContent?.trim()).toBe('');
    expect(nextBtn.textContent?.trim()).toBe('');
    expect(prevBtn.getAttribute('aria-label')).toBeTruthy();
    expect(nextBtn.getAttribute('aria-label')).toBeTruthy();
    expect(screen.getByText('Tài liệu bản quyền')).toBeInTheDocument();

    // ConversationHeader: 'Đang kết nối...' (no 'Đang đồng bộ...') & icon-only members/storage button
    const onOpenMembers = vi.fn();
    render(
      <ConversationHeader
        room={{
          roomId: 'YCT2-04',
          classCode: 'YCT2-04',
          label: 'Lớp YCT2-04',
          type: 'class',
          unreadCount: 0,
        }}
        memberCount={8}
        connectionState="reconnecting"
        searchOpen={false}
        searchQuery=""
        onToggleSearch={vi.fn()}
        onSearchChange={vi.fn()}
        onMobileBack={vi.fn()}
        onRefresh={vi.fn()}
        onOpenMembers={onOpenMembers}
        viewerRole="student"
      />
    );
    expect(screen.getByTestId('chat-connection-reconnecting').textContent).toContain('Đang kết nối...');
    expect(screen.getByTestId('chat-connection-reconnecting').textContent).not.toContain('đồng bộ');
    const membersBtn = screen.getByTestId('chat-members-btn');
    expect(membersBtn.textContent).not.toContain('Kho & TV');
    expect(membersBtn.textContent).not.toContain('Kho tệp');
    expect(membersBtn.getAttribute('aria-label')).toBeTruthy();
    fireEvent.click(membersBtn);
    expect(onOpenMembers).toHaveBeenCalledTimes(1);
  });

  it('3. Teacher role: GlobalPendingGradingDrawer omits redundant instructional subtitle', () => {
    useAuthStore.setState({ user: DEMO_USERS.teacher, isRestoring: false });
    render(
      <GlobalPendingGradingPillAndDrawer
        pendingHomeworks={[
          {
            id: 'hw-1',
            classCode: 'YCT2-04',
            sessionNum: 2,
            studentEmail: 'hs1@khongtunhi.com',
            studentName: 'Bé An',
            lessonTitle: 'Bài 2',
            status: 'pending',
          } as never,
        ]}
        onSelectHomework={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('global-pending-grading-pill'));
    const drawer = screen.getByTestId('global-pending-grading-drawer');
    expect(drawer.textContent).toContain('Bài tập chờ chấm (1)');
    expect(drawer.textContent).not.toContain('Bấm vào một bài nộp để mở khung chấm tập trung');
  });

  it('4. Advisor & Admin roles: Consultation Inbox, Thread Pane, Analytics, Flags & Bank Transfers remove raw enums/jargon and use icon-only buttons', () => {
    useAuthStore.setState({ user: DEMO_USERS.admin, isRestoring: false });
    const onSelect = vi.fn();
    const onPageChange = vi.fn();

    // 4a. ConsultationInboxList
    const { unmount: unmountInbox } = wrapWithProviders(
      <ConsultationInboxList
        items={[
          {
            id: 'c-1',
            channel: 'web',
            status: 'bot',
            customer_name: 'Phụ huynh Minh',
            last_message_sender: 'bot',
            last_message_preview: 'Chào anh/chị ạ',
            updated_at: '2026-11-25T10:00:00Z',
          } as never,
        ]}
        hasMore={true}
        isLoading={false}
        selectedId={null}
        channelFilter=""
        statusFilter=""
        categoryFilter=""
        ownerFilter=""
        searchQuery=""
        offset={50}
        isManager={true}
        currentEmail="admin@khongtunhi.com"
        advisors={[]}
        onChannelChange={vi.fn()}
        onStatusChange={vi.fn()}
        onCategoryChange={vi.fn()}
        onOwnerChange={vi.fn()}
        onSearchChange={vi.fn()}
        onPageChange={onPageChange}
        onSelect={onSelect}
        onClaim={vi.fn()}
        claimingId={null}
      />
    );
    const filterBtn = screen.getByTestId('crm-toggle-filters-btn');
    expect(filterBtn.textContent?.trim()).toBe('');
    expect(filterBtn.getAttribute('aria-label')).toBeTruthy();
    expect(screen.getByTestId('crm-quick-status-bot').textContent).toBe('Tự động');
    expect(screen.getByText(/Trợ lý:/)).toBeInTheDocument();
    expect(screen.queryByText(/^Bot$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Quá hạn SLA/)).not.toBeInTheDocument();

    const prevPageBtn = screen.getByRole('button', { name: 'Trang trước' });
    const nextPageBtn = screen.getByRole('button', { name: 'Trang sau' });
    expect(prevPageBtn.textContent?.trim()).toBe('');
    expect(nextPageBtn.textContent?.trim()).toBe('');
    fireEvent.click(nextPageBtn);
    expect(onPageChange).toHaveBeenCalledWith(100);
    unmountInbox();

    // 4b. ConsultationThreadPane
    const onCloseThread = vi.fn().mockResolvedValue(undefined);
    const { unmount: unmountThread } = wrapWithProviders(
      <ConsultationThreadPane
        thread={{
          id: 'c-2',
          channel: 'web',
          status: 'bot',
          customer_name: 'Phụ huynh Lan',
          sla_due_at: '2026-11-26T10:00:00Z',
          is_overdue: false,
        } as never}
        verifiedCustomer={{
          name: 'Bé Lan',
          studentCode: '20260009',
          recentOrders: [{ orderId: 'ORD-01', paymentStatus: 'pending_verification' }],
        } as never}
        messages={[
          {
            id: 'm-1',
            sender: 'bot',
            body: 'Xin chào phụ huynh',
            created_at: '2026-11-25T10:00:00Z',
            delivery: 'failed',
          } as never,
        ]}
        events={[]}
        flags={[
          {
            consultation_id: 'c-2',
            message_id: 'm-1',
            category: 'price',
            status: 'pending',
            reason: 'Cần kiểm tra học phí',
            excerpt: 'Học phí ưu đãi',
            created_at: '2026-11-25T10:01:00Z',
          } as never,
        ]}
        orders={[]}
        hasEarlier={false}
        isLoading={false}
        isManager={true}
        advisors={[]}
        draftText=""
        composerMode="reply"
        onDraftChange={vi.fn()}
        onComposerModeChange={vi.fn()}
        onComposerFocusChange={vi.fn()}
        onLoadEarlier={vi.fn()}
        onSendMessage={vi.fn()}
        onAssign={vi.fn()}
        onFollowUp={vi.fn()}
        onCloseThread={onCloseThread}
        onReopenThread={vi.fn()}
        onCreateCheckoutLink={vi.fn()}
        onOpenCreateOrder={vi.fn()}
        onOpenLinkStudent={vi.fn()}
        onRetryPayment={vi.fn()}
        onSaveTimeslotNote={vi.fn()}
        isMutating={false}
      />
    );
    const threadPane = screen.getByTestId('crm-thread-pane');
    expect(threadPane.textContent).toContain('Trợ lý KTN');
    expect(threadPane.textContent).not.toContain('KTN AI');
    expect(threadPane.textContent).toContain('Gửi lỗi');
    expect(threadPane.textContent).toContain('Hạn phản hồi');
    expect(threadPane.textContent).not.toMatch(/\bSLA\b/);
    expect(threadPane.textContent).toContain('Chờ xác nhận');
    expect(threadPane.textContent).not.toContain('pending_verification');
    expect(threadPane.textContent).toContain('[Học phí]');
    expect(threadPane.textContent).toContain('Chờ duyệt');
    const doneBtn = screen.getByTestId('crm-header-done-btn');
    const sidebarBtn = screen.getByTestId('crm-toggle-sidebar-btn');
    expect(doneBtn.textContent?.trim()).toBe('');
    expect(doneBtn.getAttribute('aria-label')).toBeTruthy();
    expect(sidebarBtn.textContent?.trim()).toBe('');
    expect(sidebarBtn.getAttribute('aria-label')).toBeTruthy();
    fireEvent.click(doneBtn);
    expect(onCloseThread).toHaveBeenCalledTimes(1);
    unmountThread();

    // 4c. ConsultationAnalyticsPanel
    const { unmount: unmountAnalytics } = wrapWithProviders(
      <ConsultationAnalyticsPanel isDemoMode={true} advisors={[]} onOpenThread={vi.fn()} />
    );
    const analytics = screen.getByTestId('crm-analytics-panel');
    expect(screen.getByTestId('crm-export-csv-btn').textContent).toContain('Xuất Excel');
    expect(analytics.textContent).not.toContain('CSV (An toàn Excel)');
    expect(analytics.textContent).toContain('Danh sách hội thoại');
    expect(analytics.textContent).not.toMatch(/Chi tiết nhóm:\s*conversations/i);
    expect(analytics.textContent).not.toContain('zalo_oa');
    expect(analytics.textContent).not.toContain('unassigned');
    unmountAnalytics();

    // 4d. ConsultationFlagsSection
    const { unmount: unmountFlags } = render(
      <ConsultationFlagsSection
        flags={[
          {
            consultation_id: 'c-2',
            message_id: 'm-9',
            category: 'promotion',
            status: 'confirmed',
            reason: 'Sai mức ưu đãi',
            excerpt: 'Giảm 50%',
            created_at: '2026-11-25T10:00:00Z',
          } as never,
        ]}
        hasSelectedThread={true}
        onReviewFlag={vi.fn()}
        onOpenThread={vi.fn()}
      />
    );
    const flagCard = screen.getByTestId('crm-flag-card-m-9');
    expect(flagCard.textContent).toContain('Ưu đãi');
    expect(flagCard.textContent).toContain('Đã xác nhận');
    expect(flagCard.textContent).not.toContain('promotion');
    expect(flagCard.textContent).not.toContain('confirmed');
    unmountFlags();

    // 4e. SepayReconciliationPanel
    wrapWithProviders(<SepayReconciliationPanel isDemoMode={true} ordersList={[]} />);
    const reconPanel = screen.getByTestId('sepay-reconciliation-panel');
    expect(reconPanel.textContent).toContain('Kiểm tra chuyển khoản');
    expect(reconPanel.textContent).not.toMatch(/Sandbox|SePay/i);
  });

  it('5. Public WebChatbotWidget & consultation-page.mjs avoid Bot/Supabase jargon and use icon-only New Chat button', async () => {
    wrapWithProviders(<WebChatbotWidget mode="page" />);
    const panel = screen.getByTestId('web-chatbot-panel');
    expect(panel.textContent).toContain('Trợ lý KTN');
    expect(panel.textContent).not.toContain('KTN Bot');

    const newChatBtn = screen.getByTestId('web-chatbot-new-chat-btn');
    expect(newChatBtn.getAttribute('aria-label')).toBeTruthy();
    const visibleNewChatSpans = Array.from(newChatBtn.querySelectorAll('span')).filter(
      (s) => !s.className.includes('sr-only')
    );
    expect(visibleNewChatSpans).toHaveLength(0);

    // Public standalone consultation page HTML
    const staffRes = consultationPage(true, true);
    const staffHtml = await staffRes.text();
    expect(staffHtml).toContain('Trợ lý đang hỗ trợ');
    expect(staffHtml).toContain('Cài đặt tư vấn');
    expect(staffHtml).toContain('Xuất Excel');
    expect(staffHtml).not.toContain('Bot đang hỗ trợ');
    expect(staffHtml).not.toContain('Dữ liệu chatbot');
    expect(staffHtml).not.toContain('Email Supabase Auth');
    expect(staffHtml).not.toContain('Xuất CSV');
    expect(staffHtml).not.toContain('dạng JSON');
    expect(staffHtml).not.toContain('JSON hợp lệ');
    expect(staffHtml).not.toContain('cần đối soát');
  });

  it('6. English mode (lang=en) also removes technical jargon cleanly across DRM, DLP, Analytics, Floating Launcher & Flags', () => {
    useUiStore.setState({ lang: 'en', isDemoMode: true });
    useAuthStore.setState({ user: DEMO_USERS.admin, isRestoring: false });

    const drmErr = buildUnsupportedDrmError('DRM_CONTENT_NOT_PACKAGED', BASE_CAPABILITIES, 'en');
    expect(`${drmErr.title} ${drmErr.description}`).not.toMatch(/DRM|DASH|FairPlay|CDN/i);

    const dlpEn = inspectDlpClient('Call me at 0912345678');
    expect(dlpEn.blocked).toBe(true);
    expect(dlpEn.reason).not.toContain('DLP');

    const { unmount } = wrapWithProviders(
      <ConsultationAnalyticsPanel isDemoMode={true} advisors={[]} onOpenThread={vi.fn()} />
    );
    expect(screen.getByTestId('crm-export-csv-btn').textContent).toContain('Export Excel');
    expect(screen.getByTestId('crm-analytics-panel').textContent).not.toMatch(/Drilldown:/i);
    unmount();

    const { unmount: unmountWidget } = wrapWithProviders(<WebChatbotWidget mode="floating" />);
    const launcher = screen.getByTestId('web-chatbot-launcher-btn');
    expect(launcher.textContent).toContain('KTN Support');
    expect(launcher.textContent).not.toContain('KTN Chatbot');
    unmountWidget();
  });

  it('7. Review fixes: CRM device-alert icon uses bell iconography (not bare Check) and roster copy button is icon-only without Copy TK', async () => {
    useAuthStore.setState({ user: DEMO_USERS.admin, isRestoring: false });
    const { unmount: unmountCrm } = wrapWithProviders(<ConsultationCrmWorkspace />);
    const pushBtn = screen.getByTestId('crm-push-toggle-btn');
    expect(pushBtn.querySelector('svg.lucide-check')).toBeNull();
    expect(
      pushBtn.querySelector('svg.lucide-bell-off, svg.lucide-bell-ring')
    ).not.toBeNull();
    unmountCrm();

    render(
      <AssignedClassStudentsModal
        open={true}
        classInfo={{ id: 'YCT2-04', name: 'Lớp YCT2-04', studentCount: 1 }}
        onLoadClassStudents={vi.fn().mockResolvedValue([
          {
            id: 'stu-1',
            name: 'Bé Minh',
            email: 'minh@khongtunhi.com',
            code: '20260010',
          },
        ])}
        onClose={vi.fn()}
      />
    );
    const copyBtn = await screen.findByTestId('class-roster-copy-email-minh@khongtunhi.com');
    expect(copyBtn.textContent?.trim()).toBe('');
    expect(copyBtn.getAttribute('aria-label')).toBeTruthy();
    expect(copyBtn.getAttribute('title')).toBeTruthy();
  });
});
