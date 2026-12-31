import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastViewport } from '@/components/ui/ToastViewport';
import { useUiStore } from '@/stores/useUiStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { AppShell } from '@/app/layouts/AppShell';
import { WebChatbotWidget } from '@/features/consultations/WebChatbotWidget';
import { MessageBubble } from '@/features/chat/components/MessageBubble';
import { InteractiveSbtWorksheet } from '@/features/learning/components/InteractiveSbtWorksheet';

vi.mock('@/hooks/usePwaInstall', () => ({
  usePwaInstall: () => ({
    canNativeInstall: true,
    isInstalled: false,
    isInstalling: false,
    triggerInstall: vi.fn(),
  }),
}));

vi.mock('@/hooks/useChatRooms', () => ({
  useChatRooms: () => ({ data: [], totalUnread: 0 }),
}));

vi.mock('@/services/api/ktnApiClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api/ktnApiClient')>();
  return {
    ...actual,
    ktnApi: {
      ...actual.ktnApi,
      getNotifications: vi.fn(async () => []),
      getForumQuestions: vi.fn(async () => ({ ok: true, summary: { openCount: 0 } })),
      getOrders: vi.fn(async () => []),
      getPendingHomeworks: vi.fn(async () => []),
      getTeacherClasses: vi.fn(async () => []),
      getStudentMe: vi.fn(async () => ({ ok: true, user: null })),
      getPublicConsultationCatalog: vi.fn(async () => ({ courses: [] })),
      getConsultationWebThread: vi.fn(async () => null),
    },
  };
});

describe('v3.14.46 Web V2 overlay stacking, portals & sticky clearance', () => {
  beforeEach(() => {
    useUiStore.setState({ toasts: [], notifDropdownOpen: false, isDemoMode: true });
    useAuthStore.setState({
      user: {
        email: 'hs@khongtunhi.com',
        name: 'Bé Test',
        role: 'student',
        code: 'KTN-1',
      } as any,
      isRestoring: false,
    });
  });

  it('ToastViewport paints above all modals (z-[200]) and clears desktop header (sm:top-16)', () => {
    useUiStore.setState({
      toasts: [{ id: 't1', title: 'Lỗi thử nghiệm', variant: 'error' }],
    });
    const { container } = render(<ToastViewport />);
    const viewport = container.firstElementChild as HTMLElement;
    expect(viewport.className).toContain('z-[200]');
    expect(viewport.className).toContain('sm:top-16');
    expect(viewport.className).not.toContain('sm:top-4');
  });

  it('AppShell portals header-notification-dropdown outside <header> at z-[60] and hides PWA banner on /games', () => {
    const originalUa = navigator.userAgent;
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
      configurable: true,
    });
    try {
      useAuthStore.setState({
        user: {
          email: 'gv@khongtunhi.com',
          name: 'Cô Test',
          role: 'teacher',
          code: 'GV-1',
        } as any,
        isRestoring: false,
      });
      useUiStore.setState({ notifDropdownOpen: false });

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/games']}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="/games" element={<div>Games</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      );

      fireEvent.click(screen.getByTestId('header-notification-bell'));
      const dropdown = screen.getByTestId('header-notification-dropdown');
      expect(dropdown.parentElement).toBe(document.body);
      expect(dropdown.className).toContain('z-[60]');
      expect(screen.queryByTestId('mobile-auto-install-banner')).toBeNull();
    } finally {
      Object.defineProperty(navigator, 'userAgent', { value: originalUa, configurable: true });
    }
  });

  it('WebChatbotWidget raises launcher when banner visible and docks open panel cleanly at bottom-16 z-50', () => {
    render(<WebChatbotWidget mode="floating" mobileRaised />);
    const launcher = screen.getByTestId('web-chatbot-launcher-btn');
    const wrapper = launcher.parentElement as HTMLElement;
    expect(wrapper.className).toContain('bottom-[184px]');
    expect(wrapper.className).toContain('z-40');

    fireEvent.click(launcher);
    const panel = screen.getByTestId('web-chatbot-panel');
    expect(panel.parentElement!.className).toContain('z-50');
    expect(panel.parentElement!.className).toContain('bottom-16');
    expect(panel.className).toContain('calc(100dvh-128px)');
  });

  it('MessageBubble opens emoji picker leftward (right-0) for own messages and rightward (left-0) for incoming', () => {
    const baseMsg: any = {
      id: 'm1',
      room_id: 'r1',
      sender_email: 'me@khongtunhi.com',
      sender_name: 'Tôi',
      sender_role: 'student',
      content: 'Xin chào',
      created_at: new Date().toISOString(),
      reactions: {},
    };

    const { rerender } = render(
      <MessageBubble
        message={baseMsg}
        currentUserEmail="me@khongtunhi.com"
        canManagePin={false}
        onReply={() => {}}
        onReact={() => {}}
        onPinMessage={() => {}}
      />
    );
    fireEvent.click(screen.getAllByLabelText('Thả biểu tượng cảm xúc')[0]);
    expect(screen.getByTestId('msg-emoji-picker-popover').className).toContain('right-0');

    rerender(
      <MessageBubble
        message={{ ...baseMsg, id: 'm2', sender_email: 'other@khongtunhi.com' }}
        currentUserEmail="me@khongtunhi.com"
        canManagePin={false}
        onReply={() => {}}
        onReact={() => {}}
        onPinMessage={() => {}}
      />
    );
    expect(screen.getByTestId('msg-emoji-picker-popover').className).toContain('left-0');
  });

  it('InteractiveSbtWorksheet sticky header clears 48px LearningPage header with top-14', () => {
    const worksheet: any = {
      key: 'hsk1:l1',
      titleVi: 'Bài 1',
      sections: [],
    };
    render(
      <InteractiveSbtWorksheet
        worksheet={worksheet}
        audioTracks={[]}
        isSubmitting={false}
        onSubmitWorksheetResult={() => {}}
      />
    );
    const bar = screen.getByTestId('interactive-sbt-header');
    expect(bar.className).toContain('top-14');
    expect(bar.className).not.toContain('top-2');
  });
});
