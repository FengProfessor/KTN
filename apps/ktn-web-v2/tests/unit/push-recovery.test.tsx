import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AppShell } from '../../src/app/layouts/AppShell';
import { NotificationCenter } from '../../src/features/notifications/components/NotificationCenter';
import { useAuthStore, DEMO_USERS } from '../../src/stores/useAuthStore';
import { useUiStore } from '../../src/stores/useUiStore';
import { ktnApi } from '../../src/services/api/ktnApiClient';
import { chatApi } from '../../src/features/chat/services/chatApi';

describe('KTN PWA Push Recovery — API & NotificationCenter Self-Test UI', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('sendSelfTestPush returns structured failure payload on HTTP 200 ok:false instead of throwing', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          eventId: 'evt-410',
          delivered: 0,
          expiredRemoved: 1,
          reason: 'SUBSCRIPTION_EXPIRED_410',
          deliveryItems: [{ status: 'EXPIRED_410', httpStatus: 410, reason: 'SUBSCRIPTION_EXPIRED_410' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await ktnApi.sendSelfTestPush('https://fcm.googleapis.com/fcm/send/ep1');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(false);
    expect(res.expiredRemoved).toBe(1);
    expect(res.deliveryItems?.[0]?.status).toBe('EXPIRED_410');
  });

  it('NotificationCenter displays Android PWA guide, runs Self-Test Push to DELIVERED_ACK, and handles EXPIRED_410', async () => {
    useUiStore.setState({ isDemoMode: false });
    useAuthStore.setState({
      user: {
        ...DEMO_USERS.student,
        email: 'hs@khongtunhi.com',
        name: 'Học Sinh Test',
        role: 'student',
      },
      isRestoring: false,
    });

    const endpoint = 'https://fcm.googleapis.com/fcm/send/DEVICE_ANDROID_TEST';
    const mockSub = {
      endpoint,
      toJSON: () => ({
        endpoint,
        expirationTime: null,
        keys: { p256dh: 'real-p256-key', auth: 'real-auth-key' },
      }),
    };

    Object.defineProperty(window, 'PushManager', { value: function PushManager() {}, configurable: true });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        getRegistration: vi.fn().mockResolvedValue({
          pushManager: {
            getSubscription: vi.fn().mockResolvedValue(mockSub),
          },
        }),
      },
      configurable: true,
    });

    vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({ notifications: [], readIds: [] });
    vi.spyOn(ktnApi, 'getNotificationSettings').mockResolvedValue({
      chat: true,
      homework: true,
      grades: true,
      schedule: true,
      important: true,
      reminder10Min: false,
    });
    vi.spyOn(ktnApi, 'getVapidPublicKey').mockResolvedValue({
      publicKey: 'BG4yPEa0evkPFiDAtau85Mg90U2WimsmOCRZgvIqeXQzUDzts5yR75wQub8YJCSXk0sK5jN3Jc3Hbp9jIVRECPM',
    });
    vi.spyOn(ktnApi, 'subscribePush').mockResolvedValue({ ok: true, endpoint });

    const selfTestSpy = vi
      .spyOn(ktnApi, 'sendSelfTestPush')
      .mockResolvedValueOnce({
        ok: true,
        eventId: 'evt-self-1',
        delivered: 1,
        deliveryItems: [{ status: 'SENT', httpStatus: 201 }],
      })
      .mockResolvedValueOnce({
        ok: false,
        eventId: 'evt-self-410',
        delivered: 0,
        expiredRemoved: 1,
        deliveryItems: [{ status: 'EXPIRED_410', httpStatus: 410 }],
      });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/notifications']}>
          <NotificationCenter />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByTestId('android-pwa-push-guide')).toBeTruthy();
    const testBtn = await screen.findByTestId('test-web-push-btn');
    fireEvent.click(testBtn);

    await waitFor(() => {
      expect(selfTestSpy).toHaveBeenCalledWith(endpoint);
      expect(screen.getByTestId('self-test-push-status').textContent).toContain('SENT');
    });

    act(() => {
      window.dispatchEvent(new CustomEvent('ktn:push-received', { detail: { eventId: 'evt-self-1' } }));
    });

    await waitFor(() => {
      expect(screen.getByTestId('self-test-push-status').textContent).toContain('DELIVERED_ACK');
    });

    fireEvent.click(screen.getByTestId('test-web-push-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('self-test-push-status').textContent).toContain('EXPIRED_410');
      expect(screen.queryByTestId('test-web-push-btn')).toBeNull();
    });
  });

  it('AppShell Install Modal defaults to Máy tính (.exe + SmartScreen guide) and switches cleanly across Android and iPhone tabs', async () => {
    useUiStore.setState({ isDemoMode: false });
    useAuthStore.setState({
      user: {
        ...DEMO_USERS.student,
        email: 'hs@khongtunhi.com',
        name: 'Học Sinh Test',
        role: 'student',
      },
      isRestoring: false,
    });
    vi.spyOn(ktnApi, 'getNotificationsSummary').mockResolvedValue({
      unreadCount: 0,
      totalCount: 0,
      latestAt: null,
    });
    vi.spyOn(ktnApi, 'getLearningProgress').mockResolvedValue({ completedLessons: [] } as never);
    vi.spyOn(chatApi, 'getRooms').mockResolvedValue({
      role: 'student',
      groupRooms: [],
      privateThreads: [],
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: vi.fn().mockResolvedValue({}),
        ready: Promise.resolve({ pushManager: { getSubscription: vi.fn().mockResolvedValue(null) } }),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      configurable: true,
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<div>Home</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const installBtn = await screen.findByTestId('header-pwa-install-btn');
    fireEvent.click(installBtn);

    await screen.findByTestId('pwa-install-guide-modal');
    expect(screen.getByTestId('install-tab-desktop').getAttribute('aria-selected')).toBe('true');
    const exeLink = screen.getByTestId('download-windows-exe-btn');
    expect(exeLink.getAttribute('href')).toBe('https://khongtunhi.com/tai-app-windows');
    expect(screen.getByTestId('install-panel-desktop').textContent).toContain('SmartScreen');

    fireEvent.click(screen.getByTestId('install-tab-android'));
    expect(screen.getByTestId('install-panel-android').textContent).toContain('Google Chrome');

    fireEvent.click(screen.getByTestId('install-tab-iphone'));
    expect(screen.getByTestId('install-panel-iphone').textContent).toContain('Safari');
  });

  it('AppShell Mobile Auto-Install Banner triggers 1-tap prompt on Android Chrome, dismisses for 3 days, and adapts to iPhone & Zalo', async () => {
    const origUa = navigator.userAgent;
    const restoreUa = () => {
      Object.defineProperty(navigator, 'userAgent', { value: origUa, configurable: true });
    };

    try {
      useUiStore.setState({ isDemoMode: false });
      useAuthStore.setState({
        user: {
          ...DEMO_USERS.student,
          email: 'hs@khongtunhi.com',
          name: 'Học Sinh Mobile',
          role: 'student',
        },
        isRestoring: false,
      });
      vi.spyOn(ktnApi, 'getNotificationsSummary').mockResolvedValue({
        unreadCount: 0,
        totalCount: 0,
        latestAt: null,
      });
      vi.spyOn(ktnApi, 'getLearningProgress').mockResolvedValue({ completedLessons: [] } as never);
      vi.spyOn(chatApi, 'getRooms').mockResolvedValue({
        role: 'student',
        groupRooms: [],
        privateThreads: [],
      });
      Object.defineProperty(navigator, 'serviceWorker', {
        value: {
          register: vi.fn().mockResolvedValue({}),
          ready: Promise.resolve({ pushManager: { getSubscription: vi.fn().mockResolvedValue(null) } }),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        },
        configurable: true,
      });

      // 1) Android Chrome: shows banner, 1-tap prompt() works, dismiss hides banner and persists 3-day key
      Object.defineProperty(navigator, 'userAgent', {
        value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
        configurable: true,
      });
      const qc1 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const view1 = render(
        <QueryClientProvider client={qc1}>
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="*" element={<div>Home</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      );

      const promptSpy = vi.fn().mockResolvedValue(undefined);
      const installEvt = new Event('beforeinstallprompt') as Event & {
        prompt?: () => Promise<void>;
        userChoice?: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
      };
      installEvt.prompt = promptSpy;
      installEvt.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'android' });
      act(() => {
        window.dispatchEvent(installEvt);
      });

      const banner1 = await screen.findByTestId('mobile-auto-install-banner');
      expect(banner1.textContent).toContain('Cài ngay');
      await act(async () => {
        fireEvent.click(screen.getByTestId('mobile-banner-install-btn'));
      });
      expect(promptSpy).toHaveBeenCalledTimes(1);

      // Re-open banner cleanly by closing modal opened on 'dismissed' and test dismiss persistence
      fireEvent.click(screen.getAllByRole('button', { name: /Đóng|Close/i })[0]);
      fireEvent.click(screen.getByTestId('mobile-banner-dismiss-btn'));
      expect(screen.queryByTestId('mobile-auto-install-banner')).toBeNull();
      expect(Number(localStorage.getItem('ktn_install_banner_dismissed_until') || 0)).toBeGreaterThan(Date.now());
      view1.unmount();

      // 2) iPhone Safari: shows Safari Chia sẻ guide
      localStorage.clear();
      Object.defineProperty(navigator, 'userAgent', {
        value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1',
        configurable: true,
      });
      const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const view2 = render(
        <QueryClientProvider client={qc2}>
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="*" element={<div>Home</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      );
      const banner2 = await screen.findByTestId('mobile-auto-install-banner');
      expect(banner2.textContent).toContain('Chia sẻ');
      expect(screen.getByTestId('mobile-banner-install-btn').textContent).toContain('Xem cách cài');
      view2.unmount();

      // 3) Android Zalo in-app browser: warns to open in Chrome/Safari
      Object.defineProperty(navigator, 'userAgent', {
        value: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 Zalo/24.09',
        configurable: true,
      });
      const qc3 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const view3 = render(
        <QueryClientProvider client={qc3}>
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="*" element={<div>Home</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      );
      const banner3 = await screen.findByTestId('mobile-auto-install-banner');
      expect(banner3.textContent).toContain('Zalo/Facebook');
      expect(screen.queryByTestId('mobile-banner-install-btn')).toBeNull();
      view3.unmount();
    } finally {
      restoreUa();
    }
  });

  it('NotificationCenter explains why system prompt did not appear (denied / Zalo) and invokes requestPermission when default', async () => {
    const origUa = navigator.userAgent;
    const origNotification = globalThis.Notification;

    const restore = () => {
      Object.defineProperty(navigator, 'userAgent', { value: origUa, configurable: true });
      Object.defineProperty(globalThis, 'Notification', { value: origNotification, configurable: true });
    };

    try {
      useUiStore.setState({ isDemoMode: false });
      useAuthStore.setState({
        user: {
          ...DEMO_USERS.student,
          email: 'hs@khongtunhi.com',
          name: 'Học Sinh Mobile',
          role: 'student',
        },
        isRestoring: false,
      });
      vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({ notifications: [], readIds: [] });
      vi.spyOn(ktnApi, 'getNotificationSettings').mockResolvedValue({
        chat: true,
        homework: true,
        grades: true,
        schedule: true,
        important: true,
        reminder10Min: false,
      });
      vi.spyOn(ktnApi, 'getVapidPublicKey').mockResolvedValue({
        publicKey: 'BG4yPEa0evkPFiDAtau85Mg90U2WimsmOCRZgvIqeXQzUDzts5yR75wQub8YJCSXk0sK5jN3Jc3Hbp9jIVRECPM',
      });
      vi.spyOn(ktnApi, 'subscribePush').mockResolvedValue({ ok: true, endpoint: 'https://fcm.googleapis.com/fcm/send/NEW_SUB' });
      Object.defineProperty(window, 'PushManager', { value: function PushManager() {}, configurable: true });
      const mockSub = {
        endpoint: 'https://fcm.googleapis.com/fcm/send/NEW_SUB',
        toJSON: () => ({
          endpoint: 'https://fcm.googleapis.com/fcm/send/NEW_SUB',
          expirationTime: null,
          keys: { p256dh: 'real-p256-key', auth: 'real-auth-key' },
        }),
      };
      const swRegMock = {
        active: {},
        pushManager: {
          getSubscription: vi.fn().mockResolvedValue(mockSub),
          subscribe: vi.fn().mockResolvedValue(mockSub),
        },
      };
      Object.defineProperty(navigator, 'serviceWorker', {
        value: {
          register: vi.fn().mockResolvedValue(swRegMock),
          ready: Promise.resolve(swRegMock),
          getRegistration: vi.fn().mockResolvedValue(null),
        },
        configurable: true,
      });

      // Case 1: Denied permission -> shows clear inline unblock instructions
      Object.defineProperty(navigator, 'userAgent', {
        value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
        configurable: true,
      });
      const reqPermDenied = vi.fn();
      Object.defineProperty(globalThis, 'Notification', {
        value: { permission: 'denied', requestPermission: reqPermDenied },
        configurable: true,
      });
      const qc1 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const v1 = render(
        <QueryClientProvider client={qc1}>
          <MemoryRouter initialEntries={['/notifications']}>
            <NotificationCenter />
          </MemoryRouter>
        </QueryClientProvider>
      );
      fireEvent.click(await screen.findByTestId('enable-web-push-btn'));
      const fb1 = await screen.findByTestId('push-action-feedback');
      expect(fb1.textContent).toContain('chặn');
      expect(reqPermDenied).not.toHaveBeenCalled();
      v1.unmount();

      // Case 2: Zalo in-app browser -> shows clear Chrome/Safari warning
      Object.defineProperty(navigator, 'userAgent', {
        value: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) Chrome/120.0 Mobile Safari/537.36 Zalo/24.09',
        configurable: true,
      });
      const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const v2 = render(
        <QueryClientProvider client={qc2}>
          <MemoryRouter initialEntries={['/notifications']}>
            <NotificationCenter />
          </MemoryRouter>
        </QueryClientProvider>
      );
      fireEvent.click(await screen.findByTestId('enable-web-push-btn'));
      const fb2 = await screen.findByTestId('push-action-feedback');
      expect(fb2.textContent).toContain('Zalo/Facebook');
      v2.unmount();

      // Case 3: Default permission on Android Chrome -> calls Notification.requestPermission() and completes subscribe
      Object.defineProperty(navigator, 'userAgent', {
        value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
        configurable: true,
      });
      const reqPermDefault = vi.fn().mockResolvedValue('granted');
      Object.defineProperty(globalThis, 'Notification', {
        value: { permission: 'default', requestPermission: reqPermDefault },
        configurable: true,
      });
      const qc3 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const v3 = render(
        <QueryClientProvider client={qc3}>
          <MemoryRouter initialEntries={['/notifications']}>
            <NotificationCenter />
          </MemoryRouter>
        </QueryClientProvider>
      );
      fireEvent.click(await screen.findByTestId('enable-web-push-btn'));
      await waitFor(() => {
        expect(reqPermDefault).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('push-action-feedback').textContent).toContain('kết nối thiết bị thành công');
      });
      v3.unmount();
    } finally {
      restore();
    }
  });
});
