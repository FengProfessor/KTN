import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { LearningPage } from '../../src/features/learning/components/LearningPage';
import { useChatRealtime } from '../../src/features/chat/hooks/useChatRealtime';
import { useRoomMessages } from '../../src/features/chat/hooks/useMessages';
import { useSendMessage } from '../../src/features/chat/hooks/useSendMessage';
import { ConversationHeader } from '../../src/features/chat/components/ConversationHeader';
import { clearStoredSession, saveStoredSession } from '../../src/services/api/ktnApiClient';
import { useAuthStore } from '../../src/stores/useAuthStore';
import { useUiStore } from '../../src/stores/useUiStore';
import { DEMO_COURSES, DEMO_LESSONS } from '../../src/lib/demoData';
import type { ChatRoom } from '../../src/features/chat/types/chat.types';
import type { KtnUserSession } from '../../src/types/ktn.types';
// @ts-ignore ESM root module
import { KTN_DEFAULT_ORIGIN, buildBlogSecurityHeaders } from '../../../../blog-public-page.mjs';
// @ts-ignore ESM root worker module
import { handleBlogRequest } from '../../../../blog-worker.mjs';

const HSK1_COURSE_ID = '6adadba969897b0002482ca5';
const GOOGLE_ADS_COLLECT_ORIGIN = 'https://www.google.com';

function parseCspDirectives(cspHeader: string): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const part of String(cspHeader || '').split(';')) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    if (tokens.length > 0) {
      map[tokens[0]] = tokens.slice(1);
    }
  }
  return map;
}

function makeJsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeLiveOnlyStudentSession(overrides: Partial<KtnUserSession> = {}): KtnUserSession {
  return {
    id: 'STU-LIVE-01',
    code: 'KTN-HS-901',
    email: 'liveonly.hs@khongtunhi.com',
    name: 'Bé Lê Minh Anh',
    role: 'student',
    roles: ['student'],
    token: 'jwt-live-only-student',
    classCode: 'YCT2-04',
    enrolledClasses: ['YCT2-04'],
    hasLiveClass: true,
    hasOnlineCourses: false,
    onlineCourses: [],
    ...overrides,
  };
}

const TEST_ROOM: ChatRoom = {
  roomId: 'class:YCT2-04',
  classCode: 'YCT2-04',
  type: 'class',
  label: 'Nhóm Lớp YCT2-04 — YCT 2 Sơ Cấp',
  shortLabel: 'Lớp YCT2-04',
  teacherName: 'Cô Lâm Mỹ Linh',
  unreadCount: 0,
  lastMessage: 'Chào cả lớp!',
  hasMessages: true,
};

const ChatRealtimeHarness: React.FC = () => {
  const { connectionState, broadcastChatEvent, refreshNow } = useChatRealtime(
    TEST_ROOM.roomId,
    false
  );
  const { messages } = useRoomMessages(TEST_ROOM.roomId);
  const { sendMessage } = useSendMessage(broadcastChatEvent);

  return (
    <div>
      <span data-testid="harness-connection-state">{connectionState}</span>
      <span data-testid="harness-messages-count">{messages.length}</span>
      <ConversationHeader
        room={TEST_ROOM}
        viewerRole="student"
        connectionState={connectionState}
        searchOpen={false}
        searchQuery=""
        searchMatchCount={0}
        activeSearchMatchIndex={0}
        onMobileBack={() => undefined}
        onRefresh={refreshNow}
        onToggleSearch={() => undefined}
        onSearchChange={() => undefined}
        onPrevSearchMatch={() => undefined}
        onNextSearchMatch={() => undefined}
        onOpenClassroom={() => undefined}
      />
      <button
        type="button"
        data-testid="harness-send-btn"
        onClick={() => {
          void sendMessage({
            roomId: TEST_ROOM.roomId,
            classCode: 'YCT2-04',
            content: 'Con nộp bài đọc từ mới ạ!',
          }).catch(() => null);
        }}
      >
        Send
      </button>
    </div>
  );
};

describe('v3.14.33 QA Live 3-Fix Behavioral Regression Suite', () => {
  let originalOnLineDescriptor: PropertyDescriptor | undefined;
  let activeQc: QueryClient | null = null;

  beforeEach(() => {
    originalOnLineDescriptor =
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window.navigator), 'onLine') ||
      Object.getOwnPropertyDescriptor(window.navigator, 'onLine');
    localStorage.clear();
    sessionStorage.clear();
    clearStoredSession();
    onlineManager.setOnline(true);
    useUiStore.setState({
      lang: 'vi',
      isDemoMode: false,
      isOfflineSimulated: false,
      videoDemoScenario: 'live_real',
      chatDemoScenario: 'live_real',
      sendingMessagesByRoom: {},
      failedMessagesByRoom: {},
      toasts: [],
    });
  });

  afterEach(() => {
    activeQc?.clear();
    activeQc = null;
    onlineManager.setOnline(true);
    if (originalOnLineDescriptor) {
      Object.defineProperty(window.navigator, 'onLine', originalOnLineDescriptor);
    } else {
      delete (window.navigator as { onLine?: boolean }).onLine;
    }
    vi.restoreAllMocks();
    clearStoredSession();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('1a. LearningPage never fires GET /api/ktn/courses/units (0 HTTP 403s) for live-class-only student across staggered students/me & orders/my responses', async () => {
    const session = makeLiveOnlyStudentSession();
    saveStoredSession(session, 'jwt-live-only-student');
    useAuthStore.setState({
      user: session,
      authUser: session,
      isLoading: false,
      isRestoring: false,
      error: null,
    });

    let coursesUnitsCalls = 0;
    let watchdogIngestCalls = 0;
    let resolveOrders!: (res: Response) => void;
    const delayedOrdersPromise = new Promise<Response>((res) => {
      resolveOrders = res;
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const rawUrl =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const url = new URL(rawUrl, KTN_DEFAULT_ORIGIN);

      if (url.pathname === '/api/ktn/courses/units') {
        coursesUnitsCalls += 1;
        return makeJsonResponse(
          { ok: false, code: 'COURSE_NOT_ENTITLED', message: 'Chưa mở khóa khóa học video.' },
          403
        );
      }
      if (url.pathname === '/api/ktn/watchdog/ingest') {
        watchdogIngestCalls += 1;
        return makeJsonResponse({ ok: true });
      }
      if (url.pathname === '/api/ktn/courses') {
        return makeJsonResponse({
          ok: true,
          courses: [
            {
              ...(DEMO_COURSES[0] || {}),
              id: HSK1_COURSE_ID,
              code: 'HSK1-30',
              title: 'HSK1 3.0',
              isBundle: false,
            },
          ],
        });
      }
      if (url.pathname === '/api/ktn/students/me') {
        return makeJsonResponse({
          ok: true,
          student: {
            id: session.id,
            code: session.code,
            email: session.email,
            name: session.name,
            class_code: 'YCT2-04',
            enrolled_classes: ['YCT2-04'],
            online_courses: [],
          },
        });
      }
      if (url.pathname === '/api/ktn/orders/my') {
        return delayedOrdersPromise;
      }
      if (url.pathname === '/api/ktn/homeworks') {
        return makeJsonResponse({ ok: true, homeworks: [] });
      }
      return makeJsonResponse({ ok: true });
    });

    activeQc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={activeQc}>
        <MemoryRouter initialEntries={[`/learning?courseId=${HSK1_COURSE_ID}&lesson=1`]}>
          <LearningPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Window where /api/ktn/students/me has already resolved while /api/ktn/orders/my is still pending
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(coursesUnitsCalls).toBe(0);

    await act(async () => {
      resolveOrders(makeJsonResponse({ ok: true, orders: [] }));
      await new Promise((r) => setTimeout(r, 60));
    });

    expect(await screen.findByTestId('video-unentitled-guard')).toBeInTheDocument();
    expect(coursesUnitsCalls).toBe(0);
    expect(watchdogIngestCalls).toBe(0);
  });

  it('1b. LearningPage blocks Retry button 403 for live-only student when catalog fails, and fetches GET /api/ktn/courses/units once an approved video order unlocks entitlement', async () => {
    const liveOnlySession = makeLiveOnlyStudentSession();
    saveStoredSession(liveOnlySession, 'jwt-live-only-student');
    useAuthStore.setState({
      user: liveOnlySession,
      authUser: liveOnlySession,
      isLoading: false,
      isRestoring: false,
      error: null,
    });

    let coursesShouldFail = true;
    let approvedOrders: Array<Record<string, unknown>> = [];
    let unitsCalls = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const rawUrl =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const url = new URL(rawUrl, KTN_DEFAULT_ORIGIN);

      if (url.pathname === '/api/ktn/courses') {
        if (coursesShouldFail) {
          return makeJsonResponse({ ok: false, message: 'Upstream timeout' }, 502);
        }
        return makeJsonResponse({
          ok: true,
          courses: [
            {
              ...(DEMO_COURSES[0] || {}),
              id: HSK1_COURSE_ID,
              code: 'HSK1-30',
              title: 'HSK1 3.0',
              isBundle: false,
            },
          ],
        });
      }
      if (url.pathname === '/api/ktn/courses/units') {
        unitsCalls += 1;
        return makeJsonResponse({ ok: true, units: DEMO_LESSONS });
      }
      if (url.pathname === '/api/ktn/students/me') {
        return makeJsonResponse({
          ok: true,
          student: {
            id: liveOnlySession.id,
            email: liveOnlySession.email,
            name: liveOnlySession.name,
            online_courses: [],
          },
        });
      }
      if (url.pathname === '/api/ktn/orders/my') {
        return makeJsonResponse({ ok: true, orders: approvedOrders });
      }
      if (url.pathname === '/api/ktn/auth/session') {
        return makeJsonResponse({ ok: true, session: liveOnlySession });
      }
      if (url.pathname === '/api/ktn/homeworks') {
        return makeJsonResponse({ ok: true, homeworks: [] });
      }
      return makeJsonResponse({ ok: true });
    });

    activeQc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const view = render(
      <QueryClientProvider client={activeQc}>
        <MemoryRouter initialEntries={[`/learning?courseId=${HSK1_COURSE_ID}&lesson=1`]}>
          <LearningPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(unitsCalls).toBe(0);

    coursesShouldFail = false;
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/i }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(unitsCalls).toBe(0);

    approvedOrders = [
      {
        order_id: 'ORD-VIDEO-UNLOCK-1',
        course_id: HSK1_COURSE_ID,
        course_name: 'HSK1 3.0',
        approval_status: 'approved',
        provisioningStatus: 'synced',
      },
    ];
    await act(async () => {
      await activeQc!.invalidateQueries({ queryKey: ['ktn-student-my-orders'] });
    });

    await waitFor(() => {
      expect(unitsCalls).toBe(1);
    });
    expect(await view.findByTestId('video-player-container')).toBeInTheDocument();
  });

  it('2. buildBlogSecurityHeaders and live SSR handleBlogRequest include https://www.google.com in connect-src for Google Ads pings with strict PostgREST validation', async () => {
    const withNonce = buildBlogSecurityHeaders('ktnNonce_2026');
    const withoutNonce = buildBlogSecurityHeaders('');

    const parsedNonceCsp = parseCspDirectives(withNonce['Content-Security-Policy']);
    const parsedFallbackCsp = parseCspDirectives(withoutNonce['Content-Security-Policy']);

    expect(parsedNonceCsp['connect-src']).toContain("'self'");
    expect(parsedNonceCsp['connect-src']).toContain(GOOGLE_ADS_COLLECT_ORIGIN);
    expect(parsedNonceCsp['connect-src']).toContain('https://www.googletagmanager.com');
    expect(parsedNonceCsp['connect-src']).toContain('https://www.googleadservices.com');
    expect(parsedNonceCsp['connect-src']).toContain('https://*.doubleclick.net');
    expect(parsedNonceCsp['connect-src']).not.toContain('*');
    expect(parsedNonceCsp['script-src']).toContain("'nonce-ktnNonce_2026'");
    expect(parsedFallbackCsp['connect-src']).toContain(GOOGLE_ADS_COLLECT_ORIGIN);

    const VALID_BLOG_POST_COLS = new Set([
      'id',
      'slug',
      'title',
      'excerpt',
      'tldr_summary',
      'content_html',
      'custom_css',
      'category',
      'tags',
      'cover_image_url',
      'cover_image_alt',
      'author_email',
      'author_display_name',
      'author_role_title',
      'seo_title',
      'seo_description',
      'canonical_url',
      'noindex',
      'cta_preset',
      'faq_json',
      'gift_file_json',
      'featured',
      'display_order',
      'status',
      'scheduled_at',
      'published_at',
      'preview_token',
      'reading_time_minutes',
      'word_count',
      'view_count',
      'created_at',
      'updated_at',
    ]);
    const VALID_SYS_CONFIG_COLS = new Set([
      'config_key',
      'config_value',
      'updated_at',
      'updated_by',
    ]);

    const strictSupabaseRequest = async (_env: Record<string, unknown>, queryPath: string) => {
      expect(queryPath).not.toMatch(/\.cs\.\{/);
      const [table, rawQs = ''] = queryPath.split('?');
      const params = new URLSearchParams(rawQs);
      const selectParam = params.get('select');
      if (selectParam && selectParam !== '*') {
        const allowed = table === 'ktn_blog_posts' ? VALID_BLOG_POST_COLS : VALID_SYS_CONFIG_COLS;
        for (const col of selectParam.split(',').map((c) => c.trim()).filter(Boolean)) {
          if (!allowed.has(col)) {
            return {
              ok: false,
              status: 400,
              data: { code: '42703', message: `Invalid column ${col}` },
            };
          }
        }
      }
      if (table === 'ktn_system_configs') {
        return {
          ok: true,
          status: 200,
          data: [
            {
              config_key: 'blog_analytics_settings',
              config_value: { googleAdsId: 'AW-18528467582' },
            },
          ],
        };
      }
      if (table === 'ktn_blog_posts') {
        return {
          ok: true,
          status: 200,
          data: [
            {
              id: 'POST-QA-1',
              slug: 'lo-trinh-yct-tre-em',
              title: 'Lộ trình tiếng Trung trẻ em chuẩn YCT',
              excerpt: 'Hướng dẫn lộ trình học YCT cho bé từ 4-15 tuổi.',
              content_html:
                '<h2>Bước 1: Làm quen Pinyin</h2><p>Học phát âm tự nhiên qua trò chơi.</p>',
              category: 'tieng-trung-tre-em',
              status: 'published',
              author_display_name: 'Ban biên tập Học Viện Khổng Tử Nhí',
              published_at: '2026-12-20T08:00:00.000Z',
              updated_at: '2026-12-20T08:00:00.000Z',
            },
          ],
        };
      }
      return { ok: true, status: 200, data: [] };
    };

    const ssrRes = await handleBlogRequest(
      new Request(`${KTN_DEFAULT_ORIGIN}/blog`),
      { KTN_GOOGLE_ADS_ID: 'AW-18528467582' },
      { waitUntil: () => undefined },
      {
        supabaseRequest: strictSupabaseRequest,
        jsonResponse: (body: unknown, status = 200) => makeJsonResponse(body, status),
        extractSessionFromRequest: async () => null,
        normalizeEmail: (e: string) => String(e || '').trim().toLowerCase(),
        isSeniorAdminSession: () => false,
        KTN_PUBLIC_CHAT_SCRIPT_TAG: '',
      }
    );

    expect(ssrRes).toBeTruthy();
    expect(ssrRes.status).toBe(200);
    const ssrCsp = ssrRes.headers.get('Content-Security-Policy') || '';
    const ssrDirectives = parseCspDirectives(ssrCsp);
    expect(ssrDirectives['connect-src']).toContain(GOOGLE_ADS_COLLECT_ORIGIN);
    const html = await ssrRes.text();
    expect(html).toContain('AW-18528467582');
  });

  it('3. useChatRealtime self-heals connectionState to connected on polling or sending /api/ktn/messages HTTP 200 despite false navigator.onLine, while honoring isOfflineSimulated', async () => {
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });

    const studentSession = makeLiveOnlyStudentSession();
    saveStoredSession(studentSession, 'jwt-live-only-student');
    useAuthStore.setState({
      user: studentSession,
      authUser: studentSession,
      isLoading: false,
      isRestoring: false,
      error: null,
    });

    let shouldFailNetwork = false;
    let postMessagesCalls = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const rawUrl =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const url = new URL(rawUrl, KTN_DEFAULT_ORIGIN);
      const method = String(init?.method || 'GET').toUpperCase();

      if (shouldFailNetwork) {
        throw new TypeError('Failed to fetch');
      }

      if (url.pathname === '/api/ktn/messages' && method === 'GET') {
        return makeJsonResponse({
          ok: true,
          roomId: TEST_ROOM.roomId,
          messages: [
            {
              id: 'MSG-POLL-1',
              room_id: TEST_ROOM.roomId,
              class_code: 'YCT2-04',
              sender_email: 'linh.lam@khongtunhi.com',
              sender_name: 'Cô Lâm Mỹ Linh',
              sender_role: 'teacher',
              content: 'Các con ôn bài nhé!',
              created_at: '2026-12-27T08:00:00.000Z',
            },
          ],
          pinnedMessage: null,
          pagination: {
            hasMore: false,
            nextCursor: null,
            oldestCreatedAt: '2026-12-27T08:00:00.000Z',
            limit: 60,
            totalAvailable: 1,
          },
        });
      }

      if (url.pathname === '/api/ktn/messages' && method === 'POST') {
        postMessagesCalls += 1;
        const body = JSON.parse(String(init?.body || '{}')) as {
          content?: string;
          clientMessageId?: string;
        };
        return makeJsonResponse({
          ok: true,
          persisted: true,
          clientMessageId: body.clientMessageId,
          serverMessageId: `SRV-POST-${postMessagesCalls}`,
          message: {
            id: `SRV-POST-${postMessagesCalls}`,
            client_message_id: body.clientMessageId,
            room_id: TEST_ROOM.roomId,
            class_code: 'YCT2-04',
            sender_email: studentSession.email,
            sender_name: studentSession.name,
            sender_role: 'student',
            content: body.content || '',
            created_at: '2026-12-27T08:05:00.000Z',
          },
        });
      }

      return makeJsonResponse({ ok: true });
    });

    activeQc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={activeQc}>
        <ChatRealtimeHarness />
      </QueryClientProvider>
    );

    // A) Polling GET /api/ktn/messages returns 200 -> self-heals from virtual navigator.onLine=false to connected (badge disappears)
    await waitFor(() => {
      expect(screen.getByTestId('harness-messages-count').textContent).toBe('1');
      expect(screen.getByTestId('harness-connection-state').textContent).toBe('connected');
    });
    expect(screen.queryByTestId('chat-connection-offline')).toBeNull();

    // B) Spurious browser 'offline' event flips badge to offline, then POST /api/ktn/messages 200 self-heals back to connected
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByTestId('harness-connection-state').textContent).toBe('offline');
    expect(screen.getByTestId('chat-connection-offline')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('harness-send-btn'));
    await waitFor(() => {
      expect(postMessagesCalls).toBe(1);
      expect(screen.getByTestId('harness-connection-state').textContent).toBe('connected');
    });
    expect(screen.queryByTestId('chat-connection-offline')).toBeNull();

    // C) Enabling simulated offline MUST stay offline and never falsely promote to connected
    act(() => {
      useUiStore.getState().setOfflineSimulated(true);
    });
    expect(screen.getByTestId('harness-connection-state').textContent).toBe('offline');
    expect(screen.getByTestId('chat-connection-offline')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('harness-send-btn'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 320));
    });
    expect(postMessagesCalls).toBe(1);
    expect(screen.getByTestId('harness-connection-state').textContent).toBe('offline');

    // D) Turning off simulated offline while navigator.onLine is still false re-polls GET /api/ktn/messages -> 200 -> connected
    act(() => {
      useUiStore.getState().setOfflineSimulated(false);
    });
    await waitFor(() => {
      expect(screen.getByTestId('harness-connection-state').textContent).toBe('connected');
    });

    // E) Genuine transport failure transitions back to offline
    shouldFailNetwork = true;
    await act(async () => {
      await activeQc!.invalidateQueries({ queryKey: ['chat-messages', TEST_ROOM.roomId] });
    });
    await waitFor(() => {
      expect(screen.getByTestId('harness-connection-state').textContent).toBe('offline');
    });
  });
});
