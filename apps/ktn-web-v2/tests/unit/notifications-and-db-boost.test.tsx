import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
import { AppShell } from '../../src/app/layouts/AppShell';
import { NotificationCenter } from '../../src/features/notifications/components/NotificationCenter';
import { ConsultationCrmWorkspace } from '../../src/features/consultations/ConsultationCrmWorkspace';
import { getActiveBrowserPushEndpoint } from '../../src/lib/webPushHelpers';
import { useAuthStore, DEMO_USERS } from '../../src/stores/useAuthStore';
import { useUiStore } from '../../src/stores/useUiStore';
import { ktnApi } from '../../src/services/api/ktnApiClient';
import { chatApi } from '../../src/features/chat/services/chatApi';
import type { KtnNotification } from '../../src/types/ktn.types';

function signTestSessionToken(
  payload: Record<string, unknown>,
  secret = 'ktn-v2-local-hmac-secret-2026',
  ttlMs = 30 * 86400 * 1000
): string {
  const jti =
    String(payload.jti || '') || 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  const data = {
    ...payload,
    jti,
    iat: Date.now(),
    exp: Date.now() + ttlMs,
  };
  const bodyB64 = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(bodyB64).digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

describe('KTN Notifications, Push, Retention & UX Boost Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useUiStore.setState({ isDemoMode: false, toasts: [] });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('1. SW parity: root sw.js, public/sw.js, and Worker /sw.js preserve ktn-flashcards-* cache and route consultation/forum/graded cold-open URLs', async () => {
    const repoRoot = path.resolve(__dirname, '../../../..');
    const rootSw = fs.readFileSync(path.join(repoRoot, 'sw.js'), 'utf8');
    const publicSw = fs.readFileSync(path.join(repoRoot, 'apps/ktn-web-v2/public/sw.js'), 'utf8');
    expect(rootSw).toBe(publicSw);

    const harness = createLocalWorkerHarness();
    const swResp = await harness.workerModule.fetch(
      new Request('http://localhost/sw.js', { method: 'GET' }),
      harness.env
    );
    expect(swResp.status).toBe(200);
    const workerSw = await swResp.text();

    // Production /sw.js MUST preserve offline flashcard cache
    expect(workerSw).toContain('!/^ktn-flashcards-/i.test(k)');
    expect(publicSw).toContain('!/^ktn-flashcards-/i.test(k)');

    for (const [label, source] of [
      ['public/sw.js', publicSw],
      ['worker /sw.js', workerSw],
    ] as const) {
      const fnStart = source.indexOf('function resolveSwColdOpenUrl(data)');
      const fnEnd = source.indexOf("self.addEventListener('notificationclick'", fnStart);
      expect(fnStart, `resolveSwColdOpenUrl start in ${label}`).toBeGreaterThan(-1);
      expect(fnEnd, `resolveSwColdOpenUrl end in ${label}`).toBeGreaterThan(fnStart);
      const resolveSwColdOpenUrl = new Function(
        'data',
        `${source.slice(fnStart, fnEnd)}\nreturn resolveSwColdOpenUrl(data);`
      ) as (data: Record<string, unknown>) => string;

      expect(
        resolveSwColdOpenUrl({
          eventType: 'consultation_handoff',
          consultationId: 'conv-42',
          channel: 'zalo_oa',
          url: '/custom-page/so-lien-lac-test#/notifications',
        })
      ).toBe('/custom-page/so-lien-lac-test#/admin/consultations?thread=conv-42&channel=zalo_oa');

      expect(
        resolveSwColdOpenUrl({
          eventType: 'forum_question',
          questionId: 'FQ-99',
          url: '/notifications',
        })
      ).toBe('/custom-page/so-lien-lac-test#/teacher/forum?questionId=FQ-99');

      expect(
        resolveSwColdOpenUrl({
          eventType: 'forum_answer',
          courseId: '6adadba969897b0002482ca5',
          lessonNum: 3,
          questionId: 'FQ-99',
          url: '/notifications',
        })
      ).toBe(
        '/custom-page/so-lien-lac-test#/learning?courseId=6adadba969897b0002482ca5&lesson=3&tab=forum&questionId=FQ-99'
      );

      expect(
        resolveSwColdOpenUrl({
          eventType: 'homework_graded',
          classCode: 'YCT2-04',
          sessionNum: 4,
          url: '/notifications',
        })
      ).toBe('/custom-page/so-lien-lac-test#/classrooms?class=YCT2-04&session=4');

      expect(
        resolveSwColdOpenUrl({
          url: '/messages?room=direct:student:hs@khongtunhi.com',
        })
      ).toBe('/custom-page/so-lien-lac-test#/chat?room=student%3Ahs%40khongtunhi.com');

      // Direct 1-hop resolution for real backend legacy #/khoa/... and #/lop/... push action_urls
      expect(
        resolveSwColdOpenUrl({
          eventType: 'forum_answer',
          url: '/custom-page/so-lien-lac-test#/khoa/6adadba969897b0002482ca5/bai/3?tab=forum&questionId=FQ-99',
        })
      ).toBe(
        '/custom-page/so-lien-lac-test#/learning?courseId=6adadba969897b0002482ca5&lesson=3&tab=forum&questionId=FQ-99'
      );

      expect(
        resolveSwColdOpenUrl({
          eventType: 'homework_graded',
          url: '/custom-page/so-lien-lac-test#/lop/yct2-04/buoi/4',
        })
      ).toBe('/custom-page/so-lien-lac-test#/classrooms?class=YCT2-04&session=4');
    }
  });

  it('2. Backend: deterministic NREAD_<email> mark-read prevents duplicate rows & syncs ktn_notifications.read, and /push/ack matches QUEUED logs when endpointHash is empty', async () => {
    const harness = createLocalWorkerHarness();
    const stuToken = signTestSessionToken({
      id: 'KTN-2026-101',
      role: 'student',
      roles: ['student'],
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Nguyễn Hoàng Ngân',
      classCode: 'YCT2-04',
    });

    // Seed a ktn_notifications row for this student
    harness.state.tables.ktn_notifications = [
      {
        id: 'NOTIF-TEST-READ-1',
        recipient_email: 'hoangngan@khongtunhi.com',
        type: 'class_joined',
        read: false,
      },
    ];

    // Fire two concurrent mark-read requests -> must NOT create duplicate NOTIF_READ_STATE rows!
    const [r1, r2] = await Promise.all([
      harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/notifications/read', {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: ['NOTIF-TEST-READ-1'] }),
        }),
        harness.env
      ),
      harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/notifications/read', {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: ['NOTIF-TEST-READ-2'] }),
        }),
        harness.env
      ),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);

    const readRows = (harness.state.tables.ktn_dlp_alerts || []).filter(
      (r: any) => r.room_id === 'NOTIF_READ_STATE' && r.sender_email === 'hoangngan@khongtunhi.com'
    );
    expect(readRows.length).toBe(1);
    expect(readRows[0].id).toBe('NREAD_hoangngan@khongtunhi.com');
    expect(readRows[0].created_at).toBeTruthy();
    // Critical: BOTH concurrent mark-read IDs must survive (no lost-update race!)
    const persistedReadIds = JSON.parse(readRows[0].blocked_content || '[]');
    expect(persistedReadIds).toContain('NOTIF-TEST-READ-1');
    expect(persistedReadIds).toContain('NOTIF-TEST-READ-2');
    expect(harness.state.tables.ktn_notifications[0].read).toBe(true);

    // Seed a QUEUED delivery log and send /api/ktn/push/ack WITHOUT endpointHash -> must transition QUEUED -> DELIVERED_ACK
    harness.state.tables.ktn_push_delivery_logs = [
      {
        id: 'evt-queued-ack::hash-xyz',
        event_id: 'evt-queued-ack',
        event_type: 'self_test_push',
        user_email: 'hoangngan@khongtunhi.com',
        endpoint_hash: 'hash-xyz',
        status: 'QUEUED',
        queued_at: new Date().toISOString(),
        acked_at: null,
      },
    ];

    const ackRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/push/ack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: 'evt-queued-ack' }),
      }),
      harness.env
    );
    expect(ackRes.status).toBe(200);
    const ackData = await ackRes.json();
    expect(ackData.persistedAck).toBe(true);
    expect(harness.state.tables.ktn_push_delivery_logs[0].status).toBe('DELIVERED_ACK');
  });

  it('3. Backend batch notify: /api/ktn/homeworks/remind & session-action postpone batch-persist lifecycle notifications idempotently without N+1 queries', async () => {
    const harness = createLocalWorkerHarness();
    const teacherToken = signTestSessionToken({
      id: 'GV-KTN-08',
      role: 'teacher',
      roles: ['teacher'],
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      code: 'GV-KTN-08',
      assignedClasses: ['YCT2-04'],
    });

    const remindReq = () =>
      harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/homeworks/remind', {
          method: 'POST',
          headers: { Authorization: `Bearer ${teacherToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            classCode: 'YCT2-04',
            sessionNum: 3,
            studentEmails: ['hoangngan@khongtunhi.com', 'minhkhang@khongtunhi.com'],
            homeworkTitle: 'BTVN Buổi 3',
          }),
        }),
        harness.env
      );

    const res1 = await remindReq();
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.ok).toBe(true);
    expect(body1.remindedCount).toBe(2);
    expect(body1.notifications.every((n: any) => !n.idempotentReplay)).toBe(true);

    // Replay same day -> idempotent!
    const res2 = await remindReq();
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.notifications.every((n: any) => n.idempotentReplay)).toBe(true);

    const lifecycleRows = (harness.state.tables.ktn_dlp_alerts || []).filter(
      (r: any) => r.room_id === 'KTN_LIFECYCLE_NOTIFICATION' && r.reason === 'homework_reminder'
    );
    expect(lifecycleRows.length).toBe(2);

    // Seed a 2nd active student in YCT2-04 so postpone batch-notifies multiple recipients
    harness.state.tables.ktn_students.push({
      code: 'KTN-2026-299',
      email: 'giabao@khongtunhi.com',
      name: 'Bé Gia Bảo',
      class_code: 'YCT2-04',
      has_live_class: true,
      has_online_courses: false,
      online_courses: [],
      updated_at: new Date().toISOString(),
    });

    // Postpone session -> batch-notifies active students in YCT2-04
    const postponeRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/teacher/session-action', {
        method: 'POST',
        headers: { Authorization: `Bearer ${teacherToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          action: 'postponed',
          sessionNum: 5,
          sessionDate: '2026-12-05',
          postponeReason: 'Cô đi công tác đột xuất',
          makeupDate: '2026-12-07',
          makeupTime: '19:30',
        }),
      }),
      harness.env
    );
    expect(postponeRes.status).toBe(200);
    const postponeBody = await postponeRes.json();
    expect(postponeBody.ok).toBe(true);
    expect(postponeBody.notifiedCount).toBe(2);
  });

  it('4. Backend scheduled retention: cleans expired chat videos past >200 text messages & prunes >30d ktn_push_delivery_logs', async () => {
    const harness = createLocalWorkerHarness();
    const nowMs = Date.parse('2026-11-26T10:00:00Z');
    const old80dIso = new Date(nowMs - 80 * 86400 * 1000).toISOString();
    const old45dIso = new Date(nowMs - 45 * 86400 * 1000).toISOString();
    const fresh5dIso = new Date(nowMs - 5 * 86400 * 1000).toISOString();

    // Seed 250 old plain-text messages BEFORE 2 old video messages -> DB filter skips text rows cleanly!
    const textMsgs = Array.from({ length: 250 }, (_, i) => ({
      id: `TXT-OLD-${i}`,
      room_id: 'class:YCT2-04',
      class_code: 'YCT2-04',
      sender_email: 'hoangngan@khongtunhi.com',
      sender_name: 'Bé Ngân',
      sender_role: 'student',
      content: `Tin nhắn cũ ${i}`,
      attachment_url: '',
      created_at: new Date(Date.parse(old80dIso) + i * 1000).toISOString(),
    }));
    const videoMsgs = [
      {
        id: 'VID-OLD-1',
        room_id: 'class:YCT2-04',
        class_code: 'YCT2-04',
        sender_email: 'hoangngan@khongtunhi.com',
        sender_name: 'Bé Ngân',
        sender_role: 'student',
        content: '[Đã gửi video: bai1.mp4]',
        attachment_url: 'https://d21acfi38wn3iy.cloudfront.net/chat/bai1.mp4#kind=video&name=bai1.mp4',
        created_at: new Date(Date.parse(old80dIso) + 500_000).toISOString(),
      },
      {
        id: 'VID-FRESH-1',
        room_id: 'class:YCT2-04',
        class_code: 'YCT2-04',
        sender_email: 'hoangngan@khongtunhi.com',
        sender_name: 'Bé Ngân',
        sender_role: 'student',
        content: '[Đã gửi video: bai2.mp4]',
        attachment_url: 'https://d21acfi38wn3iy.cloudfront.net/chat/bai2.mp4#kind=video&name=bai2.mp4',
        created_at: fresh5dIso,
      },
    ];
    harness.state.tables.ktn_messages.push(...textMsgs, ...videoMsgs);

    harness.state.tables.ktn_push_delivery_logs = [
      {
        id: 'old-log::ep1',
        event_id: 'old-log',
        event_type: 'chat_group_message',
        user_email: 'hoangngan@khongtunhi.com',
        endpoint_hash: 'ep1',
        status: 'SENT',
        queued_at: old45dIso,
      },
      {
        id: 'fresh-log::ep1',
        event_id: 'fresh-log',
        event_type: 'chat_group_message',
        user_email: 'hoangngan@khongtunhi.com',
        endpoint_hash: 'ep1',
        status: 'DELIVERED_ACK',
        queued_at: fresh5dIso,
      },
    ];

    const waitPromises: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) };
    await harness.workerModule.scheduled(
      { cron: '0 3 * * *', scheduledTime: nowMs },
      harness.env,
      ctx
    );
    await Promise.allSettled(waitPromises);

    const cleanedVid = harness.state.tables.ktn_messages.find((m: any) => m.id === 'VID-OLD-1');
    const freshVid = harness.state.tables.ktn_messages.find((m: any) => m.id === 'VID-FRESH-1');
    expect(cleanedVid?.attachment_url).toContain('expired=1');
    expect(cleanedVid?.attachment_url?.startsWith('#')).toBe(true);
    expect(freshVid?.attachment_url).toContain('cloudfront.net');

    // Old >30d push delivery log pruned; fresh 5d log preserved
    const remainingLogs = harness.state.tables.ktn_push_delivery_logs;
    expect(remainingLogs.map((l: any) => l.id)).toEqual(['fresh-log::ep1']);
  });

  it('5. Frontend NotificationCenter: filters homework_reminder/class_schedule_reminder/forum_answer, rolls back failed mark-read & shows error toast', async () => {
    useAuthStore.setState({
      user: {
        ...DEMO_USERS.student,
        email: 'hs@khongtunhi.com',
        name: 'Học Sinh Boost',
        role: 'student',
      },
      isRestoring: false,
    });

    const sampleNotifs: KtnNotification[] = [
      {
        id: 'n-hw-rem',
        type: 'homework_reminder',
        title: 'Nhắc nộp BTVN · YCT2-04',
        body: 'Con nhớ nộp bài Buổi 3 nhé!',
        actionUrl: '/classrooms?class=YCT2-04&session=3',
        read: false,
        createdAt: new Date().toISOString(),
        classCode: 'YCT2-04',
      },
      {
        id: 'n-sched-rem',
        type: 'class_schedule_reminder',
        title: 'Nhắc lịch học · YCT2-04',
        body: 'Bắt đầu lúc 19:30',
        actionUrl: '/classrooms?class=YCT2-04',
        read: false,
        createdAt: new Date().toISOString(),
        classCode: 'YCT2-04',
      },
      {
        id: 'n-forum-ans',
        type: 'forum_answer',
        title: 'Cô Linh đã giải đáp',
        body: 'Bài 2: Đọc thanh 3 nhẹ nhàng nhé',
        actionUrl: '/learning?courseId=6adadba969897b0002482ca5&lesson=2&tab=forum',
        read: false,
        createdAt: new Date().toISOString(),
        courseId: '6adadba969897b0002482ca5',
      },
    ];

    vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({
      notifications: sampleNotifs,
      readIds: [],
    });
    vi.spyOn(ktnApi, 'getNotificationSettings').mockResolvedValue({
      chat: true,
      homework: true,
      grades: true,
      schedule: true,
      important: true,
      reminder10Min: false,
    });
    vi.spyOn(ktnApi, 'markNotificationsRead').mockRejectedValue(new Error('Network down'));
    vi.spyOn(ktnApi, 'updateNotificationSettings').mockRejectedValue(new Error('Save failed'));

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <NotificationCenter />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByTestId('notification-item-n-hw-rem')).toBeTruthy();

    // Verify filter tabs now include homework_reminder, class_schedule_reminder, forum_answer
    fireEvent.click(screen.getByTestId('notif-filter-homework'));
    expect(screen.getByTestId('notification-item-n-hw-rem')).toBeTruthy();
    expect(screen.queryByTestId('notification-item-n-sched-rem')).toBeNull();

    fireEvent.click(screen.getByTestId('notif-filter-schedule'));
    expect(screen.getByTestId('notification-item-n-sched-rem')).toBeTruthy();

    fireEvent.click(screen.getByTestId('notif-filter-important'));
    expect(screen.getByTestId('notification-item-n-forum-ans')).toBeTruthy();

    fireEvent.click(screen.getByTestId('notif-filter-all'));

    // Failing mark-read MUST rollback optimistic read state back to data-read="false" and toast error
    fireEvent.click(screen.getByTestId('mark-single-notif-read-n-hw-rem'));
    await waitFor(() => {
      expect(screen.getByTestId('notification-item-n-hw-rem').getAttribute('data-read')).toBe('false');
      expect(useUiStore.getState().toasts.some((t) => t.variant === 'error')).toBe(true);
    });

    // Failing settings update MUST show error toast instead of failing silently
    useUiStore.setState({ toasts: [] });
    fireEvent.click(screen.getByTestId('notif-pref-chat'));
    await waitFor(() => {
      expect(useUiStore.getState().toasts.some((t) => t.variant === 'error')).toBe(true);
    });
  });

  it('6. Frontend AppShell: suppresses foreground toast for open chat_private_message (direct:student: normalized) while still toasting messages from other rooms', async () => {
    useAuthStore.setState({
      user: {
        ...DEMO_USERS.teacher,
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
        role: 'teacher',
      },
      isRestoring: false,
    });
    sessionStorage.setItem('ktn_v2_unread_welcomed_linh.lam@khongtunhi.com', '1');

    const getNotifsSpy = vi
      .spyOn(ktnApi, 'getNotifications')
      .mockResolvedValueOnce({
        notifications: [
          {
            id: 'init-1',
            type: 'chat_group_message',
            title: 'Init',
            body: 'Initial',
            actionUrl: '/chat?room=class:YCT2-04',
            read: true,
            createdAt: new Date(Date.now() - 60000).toISOString(),
            roomId: 'class:YCT2-04',
          },
        ],
        readIds: ['init-1'],
      })
      .mockResolvedValueOnce({
        notifications: [
          {
            id: 'priv-new-open-room',
            type: 'chat_private_message',
            title: 'Bé Hoàng Ngân',
            body: 'Cô ơi giúp con bài 2',
            actionUrl: '/chat?room=student:hoangngan@khongtunhi.com',
            read: false,
            createdAt: new Date().toISOString(),
            roomId: 'direct:student:hoangngan@khongtunhi.com',
          },
          {
            id: 'init-1',
            type: 'chat_group_message',
            title: 'Init',
            body: 'Initial',
            actionUrl: '/chat?room=class:YCT2-04',
            read: true,
            createdAt: new Date(Date.now() - 60000).toISOString(),
            roomId: 'class:YCT2-04',
          },
        ],
        readIds: ['init-1'],
      })
      .mockResolvedValueOnce({
        notifications: [
          {
            id: 'priv-new-other-room',
            type: 'chat_private_message',
            title: 'Bé Minh Khang',
            body: 'Cô ơi xem giúp con bài 3',
            actionUrl: '/chat?room=student:minhkhang@khongtunhi.com',
            read: false,
            createdAt: new Date().toISOString(),
            roomId: 'direct:student:minhkhang@khongtunhi.com',
          },
          {
            id: 'priv-new-open-room',
            type: 'chat_private_message',
            title: 'Bé Hoàng Ngân',
            body: 'Cô ơi giúp con bài 2',
            actionUrl: '/chat?room=student:hoangngan@khongtunhi.com',
            read: false,
            createdAt: new Date().toISOString(),
            roomId: 'direct:student:hoangngan@khongtunhi.com',
          },
        ],
        readIds: ['init-1'],
      });

    vi.spyOn(ktnApi, 'getNotificationsSummary').mockResolvedValue({
      unreadCount: 0,
      totalCount: 1,
      latestAt: null,
    });
    vi.spyOn(ktnApi, 'getLearningProgress').mockResolvedValue({ completedLessons: [] } as never);
    vi.spyOn(ktnApi, 'getHomeworks').mockResolvedValue([]);
    vi.spyOn(ktnApi, 'getForumQuestions').mockResolvedValue({ questions: [], summary: { openCount: 0 } } as never);
    vi.spyOn(chatApi, 'getRooms').mockResolvedValue({
      role: 'teacher',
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

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chat?room=student:hoangngan@khongtunhi.com']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<div>Chat Active</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Open dropdown after mount so route-change effect doesn't close it
    act(() => {
      useUiStore.getState().setNotifDropdownOpen(true);
    });
    await waitFor(() => expect(getNotifsSpy).toHaveBeenCalledTimes(1));

    // Refetch #2: new private message for the CURRENTLY OPEN room -> MUST be suppressed
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ['ktn-notifications'] });
    });
    await waitFor(() => expect(getNotifsSpy).toHaveBeenCalledTimes(2));
    expect(useUiStore.getState().toasts.length).toBe(0);

    // Refetch #3: new private message for a DIFFERENT room -> MUST pop a foreground toast
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ['ktn-notifications'] });
    });
    await waitFor(() => expect(getNotifsSpy).toHaveBeenCalledTimes(3));
    await waitFor(() => {
      expect(useUiStore.getState().toasts.some((t) => t.title.includes('Bé Minh Khang'))).toBe(true);
    });
  });

  it('7. Backend summary cache invalidation & legacy notify_settings prefs compatibility', async () => {
    const harness = createLocalWorkerHarness();
    const stuToken = signTestSessionToken({
      id: 'KTN-2026-101',
      role: 'student',
      roles: ['student'],
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Nguyễn Hoàng Ngân',
      classCode: 'YCT2-04',
    });
    const teacherToken = signTestSessionToken({
      id: 'GV-KTN-08',
      role: 'teacher',
      roles: ['teacher'],
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      code: 'GV-KTN-08',
      assignedClasses: ['YCT2-04'],
    });

    // Warm teacher summary cache
    const sum1Res = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications?summary=1', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${teacherToken}`,
          'X-KTN-Enable-Summary-Cache': '1',
        },
      }),
      harness.env
    );
    expect(sum1Res.status).toBe(200);
    const sum1 = await sum1Res.json();
    expect(sum1.cached).toBeFalsy();

    // Second call hits cache
    const sum2Res = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications?summary=1', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${teacherToken}`,
          'X-KTN-Enable-Summary-Cache': '1',
        },
      }),
      harness.env
    );
    const sum2 = await sum2Res.json();
    expect(sum2.cached).toBe(true);

    // Student submits homework -> MUST invalidate teacher summary cache immediately!
    const submitRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/homeworks', {
        method: 'POST',
        headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classCode: 'YCT2-04',
          courseId: 'CLASS_YCT2-04',
          lessonNum: 101,
          lessonTitle: 'BTVN Buổi 1',
          submissionMode: 'text',
          fileType: 'text',
          textAnswer: 'Con nộp bài tập buổi 1 đã hoàn thành đầy đủ.',
        }),
      }),
      harness.env
    );
    expect(submitRes.status).toBe(200);

    const sum3Res = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications?summary=1', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${teacherToken}`,
          'X-KTN-Enable-Summary-Cache': '1',
        },
      }),
      harness.env
    );
    const sum3 = await sum3Res.json();
    expect(sum3.cached).toBeFalsy();

    // Legacy notify_settings key (remindClass: false) MUST sanitize to schedule: false
    const saveLegacyPrefs = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications/settings', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          remindClass: false,
          onGraded: false,
          onSubmitted: false,
          onAssignedOrChat: false,
        }),
      }),
      harness.env
    );
    expect(saveLegacyPrefs.status).toBe(200);
    const legacySaved = await saveLegacyPrefs.json();
    expect(legacySaved.settings.schedule).toBe(false);
    expect(legacySaved.settings.grades).toBe(false);
    expect(legacySaved.settings.homework).toBe(false);
    expect(legacySaved.settings.chat).toBe(false);
  });

  it('8. Frontend Self-Test Push poll timeout stops infinite spinner and getActiveBrowserPushEndpoint resolves active registration fallback', async () => {
    // Part A: getActiveBrowserPushEndpoint falls back from getRegistration('/') to getRegistration() & rejects synthetic endpoints
    Object.defineProperty(window, 'PushManager', {
      value: function MockPushManager() {},
      configurable: true,
    });
    const getRegMock = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        pushManager: {
          getSubscription: vi.fn().mockResolvedValue({
            endpoint: 'https://fcm.example/ep-subpath',
            toJSON: () => ({
              endpoint: 'https://fcm.example/ep-subpath',
              keys: { p256dh: 'valid-p256dh-key', auth: 'valid-auth-key' },
            }),
          }),
        },
      })
      .mockResolvedValueOnce({
        pushManager: {
          getSubscription: vi.fn().mockResolvedValue({
            endpoint: 'https://push.khongtunhi.com/v2/synthetic',
            toJSON: () => ({
              endpoint: 'https://push.khongtunhi.com/v2/synthetic',
              keys: { p256dh: 'ktn-mobile-web-p256dh', auth: 'fake' },
            }),
          }),
        },
      });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        getRegistration: getRegMock,
        register: vi.fn().mockResolvedValue({}),
        ready: Promise.resolve({ pushManager: { getSubscription: vi.fn().mockResolvedValue(null) } }),
      },
      configurable: true,
    });
    const ep = await getActiveBrowserPushEndpoint();
    expect(ep).toBe('https://fcm.example/ep-subpath');
    const syntheticEp = await getActiveBrowserPushEndpoint();
    expect(syntheticEp).toBeUndefined();

    // Part B: Self-Test Push poll timeout clears spinner and shows actionable warning
    vi.useFakeTimers();
    useAuthStore.setState({
      user: {
        ...DEMO_USERS.student,
        email: 'hs@khongtunhi.com',
        name: 'Học Sinh Boost',
        role: 'student',
      },
      isRestoring: false,
    });
    localStorage.setItem('ktn_push_enabled_v2', '1');
    Object.defineProperty(window, 'Notification', {
      value: { permission: 'granted', requestPermission: vi.fn().mockResolvedValue('granted') },
      configurable: true,
    });
    const activeMockSub = {
      endpoint: 'https://fcm.example/ep-active',
      toJSON: () => ({
        endpoint: 'https://fcm.example/ep-active',
        keys: { p256dh: 'real-p256-key', auth: 'real-auth-key' },
      }),
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        getRegistration: vi.fn().mockResolvedValue({
          pushManager: {
            getSubscription: vi.fn().mockResolvedValue(activeMockSub),
          },
        }),
        ready: Promise.resolve({
          pushManager: {
            getSubscription: vi.fn().mockResolvedValue(activeMockSub),
          },
        }),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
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
    vi.spyOn(ktnApi, 'subscribePush').mockResolvedValue({ ok: true, endpoint: activeMockSub.endpoint });
    vi.spyOn(ktnApi, 'sendSelfTestPush').mockResolvedValue({
      ok: true,
      eventId: 'evt-timeout-test',
      delivered: 1,
      expiredRemoved: 0,
      pushFailed: 0,
    });
    vi.spyOn(ktnApi, 'getSelfPushDeliveryStatus').mockResolvedValue({
      ok: true,
      eventId: 'evt-timeout-test',
      deviceDisplayConfirmed: false,
      deliveryLogs: [{ id: 'evt-timeout-test::h1', eventId: 'evt-timeout-test', status: 'SENT' } as any],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <NotificationCenter />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Flush mount effects & queries
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });

    const testBtn = screen.getByTestId('test-web-push-btn');
    await act(async () => {
      fireEvent.click(testBtn);
      await Promise.resolve();
    });

    // Advance past 6 poll intervals (900ms + 5 * 1000ms = 5900ms -> advance 8000ms)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });

    const statusBanner = screen.getByTestId('self-test-push-status');
    expect(statusBanner.textContent).toContain('chưa phản hồi');
    expect(statusBanner.querySelector('.animate-spin')).toBeNull();
  });

  it('9. Backend fallback no-eviction (>200 alerts), newest-prefs-wins, HSK_MINI notifications/teacher-courses/course-requests, and authenticated order cache invalidation', async () => {
    const harness = createLocalWorkerHarness();
    const stuToken = signTestSessionToken({
      id: 'KTN-2026-HSKMINI',
      role: 'student',
      roles: ['student'],
      email: 'hskmini.stu@khongtunhi.com',
      name: 'Bé HSK Mini',
      classCode: 'YCT2-04',
      onlineCourses: [{ id: 'HSK_MINI' }],
    });
    const teaToken = signTestSessionToken({
      id: 'GV-HSKMINI',
      role: 'teacher',
      roles: ['teacher'],
      email: 'hskmini.tea@khongtunhi.com',
      name: 'Cô HSK Mini',
      code: 'GV-HSKMINI',
      assignedClasses: ['YCT2-04'],
    });
    const adminToken = signTestSessionToken({
      id: 'ADMIN-1',
      role: 'admin',
      roles: ['admin'],
      email: 'quanly@khongtunhi.com',
      name: 'Quản lý KTN',
    });

    harness.state.tables.ktn_students.push({
      code: 'KTN-2026-HSKMINI',
      email: 'hskmini.stu@khongtunhi.com',
      name: 'Bé HSK Mini',
      class_code: 'YCT2-04',
      has_live_class: true,
      has_online_courses: true,
      online_courses: [{ id: 'HSK_MINI' }],
      aliases: [],
      updated_at: new Date().toISOString(),
    });
    harness.state.tables.ktn_teachers.push({
      code: 'GV-HSKMINI',
      email: 'hskmini.tea@khongtunhi.com',
      name: 'Cô HSK Mini',
      active: true,
      aliases: ['__course:HSK_MINI'],
      assigned_courses: ['HSK_MINI'],
    });
    // Also assign teacher_email directly on HSK_MINI course row
    const hskMiniCourse = (harness.state.tables.ktn_courses || []).find((c: any) => c.course_id === 'HSK_MINI');
    if (hskMiniCourse) hskMiniCourse.teacher_email = 'hskmini.tea@khongtunhi.com';

    // Seed old NOTIF_PREFS (chat=true, older) + newer NOTIF_PREFS (chat=true, schedule=false) + old NOTIF_READ_STATE + 210 newer lifecycle rows
    harness.state.tables.ktn_dlp_alerts.push(
      {
        id: 'LEGACY_PREF_OLD',
        room_id: 'NOTIF_PREFS',
        sender_email: 'hskmini.stu@khongtunhi.com',
        sender_name: 'Bé HSK Mini',
        sender_role: 'student',
        blocked_content: JSON.stringify({ chat: false, schedule: true }),
        reason: 'USER_NOTIFICATION_PREFERENCES',
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'NPREF_hskmini.stu@khongtunhi.com',
        room_id: 'NOTIF_PREFS',
        sender_email: 'hskmini.stu@khongtunhi.com',
        sender_name: 'Bé HSK Mini',
        sender_role: 'student',
        blocked_content: JSON.stringify({ chat: true, schedule: false }),
        reason: 'USER_NOTIFICATION_PREFERENCES',
        created_at: '2026-02-01T00:00:00Z',
      },
      {
        id: 'NREAD_hskmini.stu@khongtunhi.com',
        room_id: 'NOTIF_READ_STATE',
        sender_email: 'hskmini.stu@khongtunhi.com',
        sender_name: 'Bé HSK Mini',
        sender_role: 'student',
        blocked_content: JSON.stringify(['LIFE-OLD-READ']),
        reason: 'NOTIFICATION_READ_STATE',
        created_at: '2026-02-01T00:00:00Z',
      }
    );
    for (let i = 0; i < 210; i++) {
      harness.state.tables.ktn_dlp_alerts.push({
        id: `LIFE-FLOOD-${i}`,
        room_id: 'KTN_LIFECYCLE_NOTIFICATION',
        sender_email: 'hskmini.stu@khongtunhi.com',
        sender_name: 'YCT2-04',
        sender_role: 'system',
        blocked_content: JSON.stringify({
          id: `LIFE-FLOOD-${i}`,
          type: 'homework_reminder',
          classCode: 'YCT2-04',
          title: `Flood ${i}`,
          body: 'Nhắc bài',
        }),
        reason: 'homework_reminder',
        created_at: new Date(Date.parse('2026-06-01T00:00:00Z') + i * 60_000).toISOString(),
      });
    }

    // Seed a private message from the HSK_MINI teacher to the HSK_MINI student + a course:HSK_MINI message from student
    harness.state.tables.ktn_messages.push(
      {
        id: 'MSG-HSKMINI-PRIV',
        room_id: 'student:hskmini.stu@khongtunhi.com',
        sender_email: 'hskmini.tea@khongtunhi.com',
        sender_name: 'Cô HSK Mini',
        sender_role: 'teacher',
        content: 'Cô nhắc bài HSK Mini nhé!',
        created_at: '2026-11-26T05:00:00Z',
      },
      {
        id: 'MSG-HSKMINI-CRS',
        room_id: 'course:HSK_MINI',
        sender_email: 'hskmini.stu@khongtunhi.com',
        sender_name: 'Bé HSK Mini',
        sender_role: 'student',
        content: 'Em hỏi bài 1 HSK Mini ạ!',
        created_at: '2026-11-26T05:05:00Z',
      }
    );

    const stuNotifRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications', {
        method: 'GET',
        headers: { Authorization: `Bearer ${stuToken}` },
      }),
      harness.env
    );
    expect(stuNotifRes.status).toBe(200);
    const stuNotifData = await stuNotifRes.json();
    // Newest NOTIF_PREFS wins (chat=true, schedule=false) and was NOT evicted by 210 lifecycle rows
    expect(stuNotifData.settings.chat).toBe(true);
    expect(stuNotifData.settings.schedule).toBe(false);
    expect(stuNotifData.readIds).toContain('LIFE-OLD-READ');
    // Private message from HSK_MINI teacher MUST appear (not dropped by .toLowerCase() mismatch)
    expect(
      (stuNotifData.notifications || []).some((n: any) => n.messageId === 'MSG-HSKMINI-PRIV')
    ).toBe(true);

    // Teacher assigned HSK_MINI via ktn_courses MUST see course:HSK_MINI chat notification
    const teaNotifRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications', {
        method: 'GET',
        headers: { Authorization: `Bearer ${teaToken}` },
      }),
      harness.env
    );
    expect(teaNotifRes.status).toBe(200);
    const teaNotifData = await teaNotifRes.json();
    expect(
      (teaNotifData.notifications || []).some((n: any) => n.messageId === 'MSG-HSKMINI-CRS')
    ).toBe(true);

    // Warm admin summary cache -> course-request create + authenticated student order MUST invalidate it
    const admWarm1 = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications?summary=1', {
        headers: { Authorization: `Bearer ${adminToken}`, 'X-KTN-Enable-Summary-Cache': '1' },
      }),
      harness.env
    );
    expect((await admWarm1.json()).cached).toBeFalsy();
    const admWarm2 = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications?summary=1', {
        headers: { Authorization: `Bearer ${adminToken}`, 'X-KTN-Enable-Summary-Cache': '1' },
      }),
      harness.env
    );
    expect((await admWarm2.json()).cached).toBe(true);

    // Duplicate POST /api/ktn/course-requests for HSK_MINI MUST dedupe (idempotentReplay: true) & bust admin cache
    const linhTeaToken = signTestSessionToken({
      id: 'GV-KTN-08',
      role: 'teacher',
      roles: ['teacher'],
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      code: 'GV-KTN-08',
      assignedClasses: ['YCT2-04'],
    });
    const creq1 = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/course-requests', {
        method: 'POST',
        headers: { Authorization: `Bearer ${linhTeaToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentEmail: 'hoangngan@khongtunhi.com',
          courseId: 'hsk-mini',
          reason: 'Mở khóa HSK Mini ôn tập',
        }),
      }),
      harness.env
    );
    expect(creq1.status).toBe(200);
    const creq1Json = await creq1.json();
    expect(creq1Json.idempotentReplay).toBeFalsy();

    // Admin summary cache must be invalidated by course-request creation
    const admAfterCreq = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications?summary=1', {
        headers: { Authorization: `Bearer ${adminToken}`, 'X-KTN-Enable-Summary-Cache': '1' },
      }),
      harness.env
    );
    expect((await admAfterCreq.json()).cached).toBeFalsy();

    const creq2 = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/course-requests', {
        method: 'POST',
        headers: { Authorization: `Bearer ${linhTeaToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentEmail: 'hoangngan@khongtunhi.com',
          courseId: 'HSK_MINI',
          reason: 'Gửi lại cùng yêu cầu HSK Mini',
        }),
      }),
      harness.env
    );
    expect(creq2.status).toBe(200);
    expect((await creq2.json()).idempotentReplay).toBe(true);

    // Re-warm admin cache, then authenticated student creates an order -> MUST invalidate admin cache
    await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications?summary=1', {
        headers: { Authorization: `Bearer ${adminToken}`, 'X-KTN-Enable-Summary-Cache': '1' },
      }),
      harness.env
    );
    const ordRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: '6adadba969897b0002482ca5',
          phone: '0912345678',
          studentName: 'Bé HSK Mini',
        }),
      }),
      harness.env
    );
    expect(ordRes.status).toBe(200);
    const admAfterOrd = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications?summary=1', {
        headers: { Authorization: `Bearer ${adminToken}`, 'X-KTN-Enable-Summary-Cache': '1' },
      }),
      harness.env
    );
    expect((await admAfterOrd.json()).cached).toBeFalsy();
  });

  it('10. Backend retention keyset cursor cleans expired videos past >2,100 old images & >205 videos even with transient PATCH failure, and handles fetch abort timeout cleanly', async () => {
    const harness = createLocalWorkerHarness();
    const nowMs = Date.parse('2026-11-26T10:00:00Z');
    const baseOldMs = nowMs - 85 * 86400 * 1000;

    // Seed 2,100 old IMAGE messages BEFORE 205 old VIDEO messages!
    // Prior attempt stopped after 2,000 rows and NEVER cleaned ANY of the 205 videos.
    const oldImages = Array.from({ length: 2100 }, (_, i) => ({
      id: `IMG-OLD-${String(i).padStart(4, '0')}`,
      room_id: 'class:YCT2-04',
      class_code: 'YCT2-04',
      sender_email: 'hoangngan@khongtunhi.com',
      sender_name: 'Bé Ngân',
      sender_role: 'student',
      content: '[Ảnh đính kèm]',
      attachment_url: `https://d21acfi38wn3iy.cloudfront.net/chat/img-${i}.jpg#kind=image&name=img-${i}.jpg`,
      created_at: new Date(baseOldMs + i * 1000).toISOString(),
    }));
    const oldVideos = Array.from({ length: 205 }, (_, i) => ({
      id: `VID-KS-${String(i).padStart(4, '0')}`,
      room_id: 'class:YCT2-04',
      class_code: 'YCT2-04',
      sender_email: 'hoangngan@khongtunhi.com',
      sender_name: 'Bé Ngân',
      sender_role: 'student',
      content: `[Đã gửi video: v${i}.mp4]`,
      attachment_url: `https://d21acfi38wn3iy.cloudfront.net/chat/v${i}.mp4#kind=video&name=v${i}.mp4`,
      created_at: new Date(baseOldMs + 3_000_000 + i * 1000).toISOString(),
    }));
    harness.state.tables.ktn_messages.push(...oldImages, ...oldVideos);

    // Simulate 1 transient PATCH failure on VID-KS-0050 -> must NOT skip VID-KS-0200..0204 or infinite loop!
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (init?.method === 'PATCH' && url.includes('id=eq.VID-KS-0050')) {
        return new Response(JSON.stringify({ message: 'Transient error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return fallbackFetch(input, init);
    };

    try {
      const waitPromises: Promise<unknown>[] = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) };
      await harness.workerModule.scheduled(
        { cron: '0 3 * * *', scheduledTime: nowMs },
        harness.env,
        ctx
      );
      await Promise.allSettled(waitPromises);
    } finally {
      harness.state.fetchInterceptor = null;
    }

    const cleanedVideos = harness.state.tables.ktn_messages.filter(
      (m: any) => String(m.id || '').startsWith('VID-KS-') && String(m.attachment_url || '').includes('expired=1')
    );
    // 204 out of 205 cleaned (only VID-KS-0050 failed transiently, ALL 5 videos on page 2 were cleaned!)
    expect(cleanedVideos.length).toBe(204);
    expect(
      harness.state.tables.ktn_messages.find((m: any) => m.id === 'VID-KS-0204')?.attachment_url
    ).toContain('expired=1');
    // None of the 2,100 old images were touched!
    expect(
      harness.state.tables.ktn_messages.find((m: any) => m.id === 'IMG-OLD-0000')?.attachment_url
    ).toContain('cloudfront.net');

    // Also verify AbortController timeout handling in supabaseRequest degrades gracefully without throwing
    let sawAbortSignal = false;
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('room_id=eq.NOTIF_PREFS')) {
        if (init?.signal) sawAbortSignal = true;
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        throw err;
      }
      return fallbackFetch(input, init);
    };
    try {
      const stuToken = signTestSessionToken({
        id: 'KTN-2026-101',
        role: 'student',
        roles: ['student'],
        email: 'hoangngan@khongtunhi.com',
        name: 'Bé Ngân',
        classCode: 'YCT2-04',
      });
      const res = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/notifications/settings', {
          method: 'GET',
          headers: { Authorization: `Bearer ${stuToken}` },
        }),
        harness.env
      );
      // Graceful degradation to defaults even when Supabase aborts
      expect(sawAbortSignal).toBe(true);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.ok).toBe(true);
    } finally {
      harness.state.fetchInterceptor = null;
    }
  }, 20_000);

  it('11. Backend fast-ACK race during /api/ktn/push/send preserves DELIVERED_ACK in deliveryItems, deviceDisplayConfirmed & DB log, and quotes corrupt endpoint deletes', async () => {
    const harness = createLocalWorkerHarness();
    // Generate real ephemeral ECDSA P-256 VAPID + client p256dh keys so Web Push encryption runs cleanly
    const vapidPair = await crypto.webcrypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    );
    const vapidPubRaw = new Uint8Array(await crypto.webcrypto.subtle.exportKey('raw', vapidPair.publicKey));
    const vapidPrivJwk = await crypto.webcrypto.subtle.exportKey('jwk', vapidPair.privateKey);
    const clientPair = await crypto.webcrypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits']
    );
    const clientPubRaw = new Uint8Array(await crypto.webcrypto.subtle.exportKey('raw', clientPair.publicKey));
    const clientAuth = crypto.randomBytes(16);

    const b64u = (buf: Uint8Array | Buffer) =>
      Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

    const realEndpoint = 'https://fcm.googleapis.com/fcm/send/fast-ack-ep-1';
    const corruptEndpoint = 'https://push.khongtunhi.com/v2/synthetic,bad(ep)';
    harness.state.tables.ktn_push_subscriptions = [
      {
        user_email: 'hoangngan@khongtunhi.com',
        user_role: 'student',
        class_code: 'YCT2-04',
        endpoint: realEndpoint,
        p256dh: b64u(clientPubRaw),
        auth: b64u(clientAuth),
        updated_at: new Date().toISOString(),
      },
      {
        user_email: 'hoangngan@khongtunhi.com',
        user_role: 'student',
        class_code: 'YCT2-04',
        endpoint: corruptEndpoint,
        p256dh: 'ktn-mobile-web-p256dh',
        auth: 'ktn-mobile-web-auth',
        updated_at: new Date().toISOString(),
      },
    ];

    const stuToken = signTestSessionToken({
      id: 'KTN-2026-101',
      role: 'student',
      roles: ['student'],
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Ngân',
      classCode: 'YCT2-04',
    });

    const eventId = 'evt-fast-ack-race-99';
    const expectedHash = crypto.createHash('sha256').update(realEndpoint).digest('hex').slice(0, 20);
    const deletedUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (init?.method === 'DELETE' && url.includes('ktn_push_subscriptions')) {
        deletedUrls.push(url);
      }
      if (url === realEndpoint) {
        // Simulate ultra-fast device SW receiving the push and calling /api/ktn/push/ack BEFORE dispatchWebPushForQuery finishes!
        await harness.workerModule.fetch(
          new Request('http://localhost/api/ktn/push/ack', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ eventId, endpointHash: expectedHash }),
          }),
          harness.env
        );
        return new Response('', { status: 201 });
      }
      return fallbackFetch(input, init);
    };

    let pushResBody: any;
    try {
      const pushEnv = {
        ...harness.env,
        VAPID_PUBLIC_KEY: b64u(vapidPubRaw),
        VAPID_PRIVATE_KEY: String(vapidPrivJwk.d || ''),
      };
      const pushRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/push/send', {
          method: 'POST',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId,
            eventType: 'self_test_push',
            title: 'Test Fast ACK',
            body: 'Body',
          }),
        }),
        pushEnv
      );
      expect(pushRes.status).toBe(200);
      pushResBody = await pushRes.json();
    } finally {
      harness.state.fetchInterceptor = null;
    }

    expect(pushResBody.ok).toBe(true);
    expect(pushResBody.deviceDisplayConfirmed).toBe(true);
    expect(pushResBody.deliveryItems[0].status).toBe('DELIVERED_ACK');
    const dbLog = (harness.state.tables.ktn_push_delivery_logs || []).find(
      (l: any) => l.id === `${eventId}::${expectedHash}`
    );
    expect(dbLog?.status).toBe('DELIVERED_ACK');
    expect(dbLog?.acked_at).toBeTruthy();
    // Corrupt endpoint with comma/parens was removed using PostgREST double-quoted in.("...") syntax
    expect(deletedUrls.some((u) => decodeURIComponent(u).includes(`"${corruptEndpoint}"`))).toBe(true);
    expect(
      (harness.state.tables.ktn_push_subscriptions || []).some((s: any) => s.endpoint === corruptEndpoint)
    ).toBe(false);
  });

  it('12. Frontend resilience: NotificationCenter handles sendSelfTestPush rejection + non-blocking failed mark-read navigation + summary invalidation, and ConsultationCrmWorkspace verifies push & recovers EXPIRED_410', async () => {
    // Part A: NotificationCenter
    useAuthStore.setState({
      user: {
        ...DEMO_USERS.student,
        email: 'hs@khongtunhi.com',
        name: 'Học Sinh Boost',
        role: 'student',
      },
      isRestoring: false,
    });
    const activeMockSub = {
      endpoint: 'https://fcm.example/ep-nc-1',
      toJSON: () => ({
        endpoint: 'https://fcm.example/ep-nc-1',
        keys: { p256dh: 'real-p256-key', auth: 'real-auth-key' },
      }),
    };
    Object.defineProperty(window, 'Notification', {
      value: { permission: 'granted', requestPermission: vi.fn().mockResolvedValue('granted') },
      configurable: true,
    });
    Object.defineProperty(window, 'PushManager', {
      value: function MockPushManager() {},
      configurable: true,
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        getRegistration: vi.fn().mockResolvedValue({
          pushManager: { getSubscription: vi.fn().mockResolvedValue(activeMockSub) },
        }),
        ready: Promise.resolve({
          pushManager: { getSubscription: vi.fn().mockResolvedValue(activeMockSub) },
        }),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      configurable: true,
    });

    vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({
      notifications: [
        {
          id: 'n-removed',
          type: 'class_removed',
          title: 'Rời lớp YCT2-04',
          body: 'Bạn đã chuyển lớp.',
          actionUrl: '/classrooms',
          read: false,
          createdAt: new Date().toISOString(),
          classCode: 'YCT2-04',
        },
      ],
      readIds: [],
    });
    vi.spyOn(ktnApi, 'getNotificationSettings').mockResolvedValue({
      chat: true,
      homework: true,
      grades: true,
      schedule: true,
      important: true,
      reminder10Min: false,
    });
    vi.spyOn(ktnApi, 'updateNotificationSettings').mockResolvedValue({
      chat: false,
      homework: true,
      grades: true,
      schedule: true,
      important: true,
      reminder10Min: false,
    });
    vi.spyOn(ktnApi, 'getVapidPublicKey').mockResolvedValue({
      publicKey: 'BG4yPEa0evkPFiDAtau85Mg90U2WimsmOCRZgvIqeXQzUDzts5yR75wQub8YJCSXk0sK5jN3Jc3Hbp9jIVRECPM',
    });
    vi.spyOn(ktnApi, 'subscribePush').mockResolvedValue({ ok: true, endpoint: activeMockSub.endpoint });
    vi.spyOn(ktnApi, 'markNotificationsRead').mockRejectedValue(new Error('Offline'));
    vi.spyOn(ktnApi, 'sendSelfTestPush').mockRejectedValue(new Error('502 Gateway Error'));

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <Routes>
            <Route path="/notifications" element={<NotificationCenter />} />
            <Route path="/classrooms" element={<div data-testid="navigated-classrooms">Classrooms OK</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByTestId('notification-item-n-removed')).toBeTruthy();

    // class_removed appears in Important tab
    fireEvent.click(screen.getByTestId('notif-filter-important'));
    expect(screen.getByTestId('notification-item-n-removed')).toBeTruthy();

    // Toggling preference invalidates ktn-notifications-summary so bell badge refreshes
    fireEvent.click(screen.getByTestId('notif-pref-chat'));
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['ktn-notifications-summary'] });
    });

    // Rejected sendSelfTestPush transitions cleanly to FAILED (no infinite spinner / no unhandled rejection)
    const testBtn = await screen.findByTestId('test-web-push-btn');
    fireEvent.click(testBtn);
    await waitFor(() => {
      const banner = screen.getByTestId('self-test-push-status');
      expect(banner.textContent).toContain('FAILED');
      expect(banner.querySelector('.animate-spin')).toBeNull();
    });

    // Clicking unread notification STILL navigates even when markNotificationsRead rejects!
    fireEvent.click(screen.getByText('Rời lớp YCT2-04'));
    expect(await screen.findByTestId('navigated-classrooms')).toBeTruthy();
    unmount();

    // Part B: ConsultationCrmWorkspace mount verification & EXPIRED_410 recovery
    vi.restoreAllMocks();
    useUiStore.setState({ isDemoMode: false, toasts: [] });
    useAuthStore.setState({
      user: {
        ...DEMO_USERS.admin,
        email: 'advisor.an@khongtunhi.com',
        name: 'Tư vấn An',
        role: 'advisor',
      },
      isRestoring: false,
    });
    localStorage.setItem('ktn_push_enabled_v2', '1');

    // First render: stale localStorage '1' when browser has NO active PushSubscription -> must reset toggle & clear localStorage
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        getRegistration: vi.fn().mockResolvedValue({
          pushManager: { getSubscription: vi.fn().mockResolvedValue(null) },
        }),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      configurable: true,
    });
    vi.spyOn(ktnApi, 'getConsultationInbox').mockResolvedValue({
      ok: true,
      conversations: [],
      alerts: [],
      advisors: [],
      flags: {},
      summary: {},
    } as any);
    vi.spyOn(ktnApi, 'getConsultationAlerts').mockResolvedValue({ ok: true, alerts: [] } as any);
    vi.spyOn(ktnApi, 'getCourses').mockResolvedValue([] as any);

    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const crm1 = render(
      <QueryClientProvider client={qc2}>
        <MemoryRouter initialEntries={['/admin/consultations']}>
          <ConsultationCrmWorkspace />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(localStorage.getItem('ktn_push_enabled_v2')).toBeNull();
      expect(screen.queryByTestId('crm-push-test-btn')).toBeNull();
    });
    crm1.unmount();

    // Second render: active subscription -> test push returns EXPIRED_410 -> resets toggle & clears localStorage
    localStorage.setItem('ktn_push_enabled_v2', '1');
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        getRegistration: vi.fn().mockResolvedValue({
          pushManager: { getSubscription: vi.fn().mockResolvedValue(activeMockSub) },
        }),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      configurable: true,
    });
    const sendTestSpy = vi.spyOn(ktnApi, 'sendSelfTestPush').mockResolvedValueOnce({
      ok: false,
      eventId: 'evt-crm-410',
      delivered: 0,
      expiredRemoved: 1,
      deliveryItems: [{ status: 'EXPIRED_410', httpStatus: 410 }],
    });

    const qc3 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc3}>
        <MemoryRouter initialEntries={['/admin/consultations']}>
          <ConsultationCrmWorkspace />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const crmTestBtn = await screen.findByTestId('crm-push-test-btn');
    fireEvent.click(crmTestBtn);
    await waitFor(() => {
      expect(sendTestSpy).toHaveBeenCalledWith(activeMockSub.endpoint, expect.any(Object));
      expect(localStorage.getItem('ktn_push_enabled_v2')).toBeNull();
      expect(screen.queryByTestId('crm-push-test-btn')).toBeNull();
    });
  });

  it('13. Backend settings persistence error propagation, legacy NOTIF_PREFS lookup parity, and pushEnabled:false gating across non-critical event types', async () => {
    const harness = createLocalWorkerHarness();
    const stuEmail = 'legacy.prefs@khongtunhi.com';
    const stuToken = signTestSessionToken({
      id: 'KTN-LEG-PREF',
      role: 'student',
      roles: ['student'],
      email: stuEmail,
      name: 'Bé Legacy Prefs',
      classCode: 'YCT2-04',
    });
    harness.state.tables.ktn_students.push({
      code: 'KTN-LEG-PREF',
      email: stuEmail,
      name: 'Bé Legacy Prefs',
      class_code: 'YCT2-04',
      has_live_class: true,
      has_online_courses: false,
      online_courses: [],
      aliases: [],
      updated_at: new Date().toISOString(),
    });

    // Seed ONLY a legacy NOTIF_PREFS row (non-NPREF id) -> GET settings & push prefs MUST read it!
    harness.state.tables.ktn_dlp_alerts.push({
      id: 'LEGACY_PREF_RANDOM_99',
      room_id: 'NOTIF_PREFS',
      sender_email: stuEmail,
      sender_name: 'Bé Legacy Prefs',
      sender_role: 'student',
      blocked_content: JSON.stringify({ chat: false, schedule: true, pushEnabled: false }),
      reason: 'USER_NOTIFICATION_PREFERENCES',
      created_at: '2026-03-01T00:00:00Z',
    });

    const getRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications/settings', {
        method: 'GET',
        headers: { Authorization: `Bearer ${stuToken}` },
      }),
      harness.env
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.settings.chat).toBe(false);
    expect(getBody.settings.schedule).toBe(true);
    expect(getBody.settings.pushEnabled).toBe(false);

    // Verify pushEnabled:false blocks non-critical push events while still allowing self_test_push!
    const vapidPair = await crypto.webcrypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    );
    const vapidPubRaw = new Uint8Array(await crypto.webcrypto.subtle.exportKey('raw', vapidPair.publicKey));
    const vapidPrivJwk = await crypto.webcrypto.subtle.exportKey('jwk', vapidPair.privateKey);
    const clientPair = await crypto.webcrypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits']
    );
    const clientPubRaw = new Uint8Array(await crypto.webcrypto.subtle.exportKey('raw', clientPair.publicKey));
    const clientAuth = crypto.randomBytes(16);
    const b64u = (buf: Uint8Array | Buffer) =>
      Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const mockEp = 'https://fcm.googleapis.com/fcm/send/ep-legacy-pref-muted';
    harness.state.tables.ktn_push_subscriptions = [
      {
        user_email: stuEmail,
        user_role: 'student',
        class_code: 'YCT2-04',
        endpoint: mockEp,
        p256dh: b64u(clientPubRaw),
        auth: b64u(clientAuth),
        updated_at: new Date().toISOString(),
      },
    ];
    const pushEnv = {
      ...harness.env,
      VAPID_PUBLIC_KEY: b64u(vapidPubRaw),
      VAPID_PRIVATE_KEY: String(vapidPrivJwk.d || ''),
    };
    const adminToken = signTestSessionToken({
      id: 'ADMIN-1',
      role: 'admin',
      roles: ['admin'],
      email: 'quanly@khongtunhi.com',
      name: 'Quản lý',
    });
    let pushGatewayCalls = 0;
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url === mockEp) {
        pushGatewayCalls += 1;
        return new Response('', { status: 201 });
      }
      return fallbackFetch(input, init);
    };
    try {
      for (const nonCritType of ['homework_assigned', 'class_reminder', 'forum_answer', 'chat_group_message']) {
        const res = await harness.workerModule.fetch(
          new Request('http://localhost/api/ktn/push/send', {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              eventId: `EVT-MUTED-${nonCritType}`,
              eventType: nonCritType,
              targetEmail: stuEmail,
              title: 'Test muted',
              body: 'Body',
            }),
          }),
          pushEnv
        );
        const body = await res.json();
        expect(body.delivered, `Expected ${nonCritType} push to be blocked when pushEnabled=false`).toBe(0);
      }
      expect(pushGatewayCalls).toBe(0);

      // Critical / self-test push MUST still be delivered when pushEnabled=false
      const selfRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/push/send', {
          method: 'POST',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId: 'EVT-CRITICAL-SELF',
            eventType: 'self_test_push',
            title: 'Self test',
            body: 'Body',
          }),
        }),
        pushEnv
      );
      const selfBody = await selfRes.json();
      expect(selfBody.delivered).toBe(1);
      expect(pushGatewayCalls).toBe(1);
    } finally {
      harness.state.fetchInterceptor = null;
    }

    // PUT /api/ktn/notifications/settings: when BOTH POST and PATCH fail, MUST NOT return 200 ok:true!
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('ktn_dlp_alerts') && (init?.method === 'POST' || init?.method === 'PATCH')) {
        return new Response(JSON.stringify({ message: 'DB write failed' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return fallbackFetch(input, init);
    };
    try {
      const failSaveRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/notifications/settings', {
          method: 'PUT',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ homework: false }),
        }),
        harness.env
      );
      expect(failSaveRes.status).toBe(503);
      const failSaveBody = await failSaveRes.json();
      expect(failSaveBody.ok).toBe(false);
      expect(failSaveBody.error).toBe('SETTINGS_SAVE_FAILED');
    } finally {
      harness.state.fetchInterceptor = null;
    }

    // PUT /api/ktn/notifications/settings: when POST fails AND fallback PATCH matches 0 rows (200 []), MUST fail too!
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('ktn_dlp_alerts') && init?.method === 'POST') {
        return new Response(JSON.stringify({ message: 'Upsert failed' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('ktn_dlp_alerts') && init?.method === 'PATCH') {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return fallbackFetch(input, init);
    };
    try {
      const emptyPatchRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/notifications/settings', {
          method: 'PUT',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ homework: false }),
        }),
        harness.env
      );
      expect(emptyPatchRes.status).toBe(502);
      const emptyPatchBody = await emptyPatchRes.json();
      expect(emptyPatchBody.ok).toBe(false);
    } finally {
      harness.state.fetchInterceptor = null;
    }

    // Normal PUT preserves legacy chat:false, writes NPREF_<email>, and compacts LEGACY_PREF_RANDOM_99!
    const okPutRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications/settings', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ homework: false }),
      }),
      harness.env
    );
    expect(okPutRes.status).toBe(200);
    const okPutBody = await okPutRes.json();
    expect(okPutBody.settings.chat).toBe(false);
    expect(okPutBody.settings.homework).toBe(false);
    const prefRowsLeft = harness.state.tables.ktn_dlp_alerts.filter(
      (r: any) => r.room_id === 'NOTIF_PREFS' && r.sender_email === stuEmail
    );
    expect(prefRowsLeft.map((r: any) => r.id)).toEqual([`NPREF_${stuEmail}`]);
  });

  it('14. Backend GET /api/ktn/notifications preserves class_removed & course_granted for students and loads advisor alerts without wasted CLASS_SCHEDULE_EVENT scan', async () => {
    const harness = createLocalWorkerHarness();
    const stuEmail = 'removed.stu@khongtunhi.com';
    const stuToken = signTestSessionToken({
      id: 'KTN-REM-1',
      role: 'student',
      roles: ['student'],
      email: stuEmail,
      name: 'Bé Chuyển Lớp',
      classCode: '',
    });
    harness.state.tables.ktn_students.push({
      code: 'KTN-REM-1',
      email: stuEmail,
      name: 'Bé Chuyển Lớp',
      class_code: null,
      has_live_class: false,
      has_online_courses: true,
      online_courses: [{ id: 'HSK_MINI' }],
      aliases: [],
      updated_at: new Date().toISOString(),
    });
    harness.state.tables.ktn_classes.push({
      id: 'ARC-OLD-01',
      name: 'Lớp đã lưu trữ',
      active: false,
      teacher_email: 'linh.lam@khongtunhi.com',
      teacher_code: 'GV-KTN-08',
    });

    harness.state.tables.ktn_dlp_alerts.push(
      {
        id: 'LIFE-REM-ACTIVE-CLS',
        room_id: 'KTN_LIFECYCLE_NOTIFICATION',
        sender_email: stuEmail,
        sender_name: 'YCT2-04',
        sender_role: 'system',
        reason: 'class_removed',
        blocked_content: JSON.stringify({
          id: 'LIFE-REM-ACTIVE-CLS',
          type: 'class_removed',
          classCode: 'YCT2-04',
          title: 'Đã rời lớp YCT2-04',
          body: 'Học vụ đã chuyển lớp cho con.',
          createdAt: '2026-11-26T06:00:00Z',
        }),
        created_at: '2026-11-26T06:00:00Z',
      },
      {
        id: 'LIFE-REM-ARCHIVED-CLS',
        room_id: 'KTN_LIFECYCLE_NOTIFICATION',
        sender_email: stuEmail,
        sender_name: 'ARC-OLD-01',
        sender_role: 'system',
        reason: 'class_removed',
        blocked_content: JSON.stringify({
          id: 'LIFE-REM-ARCHIVED-CLS',
          type: 'class_removed',
          classCode: 'ARC-OLD-01',
          title: 'Lớp ARC-OLD-01 kết thúc',
          body: 'Bạn đã hoàn tất lớp.',
          createdAt: '2026-11-26T05:50:00Z',
        }),
        created_at: '2026-11-26T05:50:00Z',
      },
      {
        id: 'LIFE-STALE-OLD-HW',
        room_id: 'KTN_LIFECYCLE_NOTIFICATION',
        sender_email: stuEmail,
        sender_name: 'YCT2-04',
        sender_role: 'system',
        reason: 'homework_assigned',
        blocked_content: JSON.stringify({
          id: 'LIFE-STALE-OLD-HW',
          type: 'homework_assigned',
          classCode: 'YCT2-04',
          title: 'BTVN cũ lớp YCT2-04',
          body: 'Không nên hiện sau khi rời lớp.',
          createdAt: '2026-11-26T05:40:00Z',
        }),
        created_at: '2026-11-26T05:40:00Z',
      },
      {
        id: 'LIFE-COURSE-GRANTED-1',
        room_id: 'KTN_LIFECYCLE_NOTIFICATION',
        sender_email: stuEmail,
        sender_name: 'course_granted',
        sender_role: 'system',
        reason: 'course_granted',
        blocked_content: JSON.stringify({
          id: 'LIFE-COURSE-GRANTED-1',
          type: 'course_granted',
          courseId: 'HSK_MINI',
          title: 'Đã mở · HSK Mini',
          body: 'Chạm để bắt đầu học ngay.',
          createdAt: '2026-11-26T06:05:00Z',
        }),
        created_at: '2026-11-26T06:05:00Z',
      }
    );

    const stuRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications', {
        method: 'GET',
        headers: { Authorization: `Bearer ${stuToken}` },
      }),
      harness.env
    );
    expect(stuRes.status).toBe(200);
    const stuData = await stuRes.json();
    const stuIds = (stuData.notifications || []).map((n: any) => n.id);
    expect(stuIds).toContain('LIFE-REM-ACTIVE-CLS');
    expect(stuIds).toContain('LIFE-REM-ARCHIVED-CLS');
    expect(stuIds).toContain('LIFE-COURSE-GRANTED-1');
    expect(stuIds).not.toContain('LIFE-STALE-OLD-HW');

    // Advisor role remains strictly blocked by ADVISOR_SCOPE_FORBIDDEN on /api/ktn/notifications
    const advToken = signTestSessionToken({
      id: 'ADV-9',
      role: 'advisor',
      roles: ['advisor'],
      email: 'advisor.an@khongtunhi.com',
      name: 'Tư vấn An',
    });
    const advBlockedRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/notifications', {
        method: 'GET',
        headers: { Authorization: `Bearer ${advToken}` },
      }),
      harness.env
    );
    expect(advBlockedRes.status).toBe(403);

    // Other non-student/teacher/admin roles (e.g. staff/support) MUST invoke fetchUserCombinedAlertsFallback()
    // and MUST NOT waste a CLASS_SCHEDULE_EVENT DB query!
    const staffEmail = 'staff.notifs@khongtunhi.com';
    const staffToken = signTestSessionToken({
      id: 'STAFF-9',
      role: 'staff',
      roles: ['staff'],
      email: staffEmail,
      name: 'Hỗ trợ 9',
    });
    harness.state.tables.ktn_dlp_alerts.push(
      {
        id: `NPREF_${staffEmail}`,
        room_id: 'NOTIF_PREFS',
        sender_email: staffEmail,
        sender_name: 'Hỗ trợ 9',
        sender_role: 'staff',
        blocked_content: JSON.stringify({ chat: false, schedule: false }),
        reason: 'USER_NOTIFICATION_PREFERENCES',
        created_at: '2026-11-25T00:00:00Z',
      },
      {
        id: `NREAD_${staffEmail}`,
        room_id: 'NOTIF_READ_STATE',
        sender_email: staffEmail,
        sender_name: 'Hỗ trợ 9',
        sender_role: 'staff',
        blocked_content: JSON.stringify(['STAFF-HANDOFF-READ']),
        reason: 'NOTIFICATION_READ_STATE',
        created_at: '2026-11-25T00:00:00Z',
      },
      {
        id: 'STAFF-HANDOFF-UNREAD',
        room_id: 'KTN_LIFECYCLE_NOTIFICATION',
        sender_email: staffEmail,
        sender_name: 'consultation_handoff',
        sender_role: 'system',
        reason: 'consultation_handoff',
        blocked_content: JSON.stringify({
          id: 'STAFF-HANDOFF-UNREAD',
          type: 'consultation_handoff',
          title: 'Phụ huynh cần tư vấn',
          body: 'Hội thoại mới cần hỗ trợ.',
          createdAt: '2026-11-26T07:00:00Z',
        }),
        created_at: '2026-11-26T07:00:00Z',
      }
    );

    const queriedUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      queriedUrls.push(url);
      return fallbackFetch(input, init);
    };
    let staffData: any;
    try {
      const staffRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/notifications', {
          method: 'GET',
          headers: { Authorization: `Bearer ${staffToken}` },
        }),
        harness.env
      );
      expect(staffRes.status).toBe(200);
      staffData = await staffRes.json();
    } finally {
      harness.state.fetchInterceptor = null;
    }

    expect(staffData.settings.chat).toBe(false);
    expect(staffData.settings.schedule).toBe(false);
    expect(staffData.readIds).toContain('STAFF-HANDOFF-READ');
    expect((staffData.notifications || []).some((n: any) => n.id === 'STAFF-HANDOFF-UNREAD')).toBe(true);
    expect(queriedUrls.some((u) => u.includes('CLASS_SCHEDULE_EVENT'))).toBe(false);
  });

  it('15. Backend HSK_MINI forum & private-message routing parity + zero wasted full-table scans on forum endpoints', async () => {
    const harness = createLocalWorkerHarness();
    const stuEmail = 'hskmini.forum@khongtunhi.com';
    const teaEmail = 'hskmini.teacher@khongtunhi.com';
    const stuToken = signTestSessionToken({
      id: 'KTN-HSKM-FORUM',
      role: 'student',
      roles: ['student'],
      email: stuEmail,
      name: 'Bé HSK Mini Forum',
      onlineCourses: [{ id: 'hsk-mini' }],
    });
    const teaToken = signTestSessionToken({
      id: 'GV-HSKM-FORUM',
      role: 'teacher',
      roles: ['teacher'],
      email: teaEmail,
      name: 'Cô HSK Mini Forum',
      code: 'GV-HSKM-FORUM',
    });

    harness.state.tables.ktn_students.push({
      code: 'KTN-HSKM-FORUM',
      email: stuEmail,
      name: 'Bé HSK Mini Forum',
      class_code: null,
      has_live_class: false,
      has_online_courses: true,
      online_courses: [{ id: 'hsk-mini' }],
      aliases: [],
      updated_at: new Date().toISOString(),
    });
    harness.state.tables.ktn_teachers.push({
      code: 'GV-HSKM-FORUM',
      email: teaEmail,
      name: 'Cô HSK Mini Forum',
      active: true,
      aliases: ['__course:HSK_MINI'],
      assigned_courses: ['HSK_MINI'],
    });

    // A. POST /api/ktn/forum/questions WITHOUT clientRequestId MUST NOT do full-table pre-scans!
    const createUrlsNoIdem: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (!init?.method || init.method === 'GET') createUrlsNoIdem.push(url);
      return fallbackFetch(input, init);
    };
    let createdQId = '';
    try {
      const qRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/questions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            courseId: 'hsk-mini',
            unitId: 'unit-l2',
            lessonNum: 2,
            title: 'Hỏi về cấu trúc câu HSK Mini',
            content: 'Cô ơi câu chữ 把 trong bài 2 dùng như thế nào ạ?',
          }),
        }),
        harness.env
      );
      expect(qRes.status).toBe(200);
      const qBody = await qRes.json();
      expect(qBody.ok).toBe(true);
      createdQId = qBody.question.id;
    } finally {
      harness.state.fetchInterceptor = null;
    }
    // Scoped 24h dedup check queries only student_email + lesson_num + limit=20 on SQL primary table; zero shadow alert scans
    expect(
      createUrlsNoIdem
        .filter((u) => u.includes('ktn_forum_questions'))
        .every((u) => u.includes('student_email=eq.') && u.includes('limit=20'))
    ).toBe(true);
    expect(createUrlsNoIdem.some((u) => u.includes('ktn_forum_answers'))).toBe(false);
    expect(createUrlsNoIdem.some((u) => u.includes('ktn_forum_follows'))).toBe(false);
    expect(createUrlsNoIdem.some((u) => u.includes('FORUM_QUESTION'))).toBe(false);
    expect(createUrlsNoIdem.some((u) => u.includes('FORUM_ANSWER'))).toBe(false);
    expect(createUrlsNoIdem.some((u) => u.includes('FORUM_FOLLOW'))).toBe(false);

    // B. POST /api/ktn/forum/questions WITH clientRequestId uses point lookup (no full scan) and replays idempotently
    const idemUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (!init?.method || init.method === 'GET') idemUrls.push(url);
      return fallbackFetch(input, init);
    };
    try {
      const mkReq = () =>
        harness.workerModule.fetch(
          new Request('http://localhost/api/ktn/forum/questions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              courseId: 'HSK_MINI',
              unitId: 'unit-l2',
              lessonNum: 2,
              clientRequestId: 'client-req-hskmini-1',
              title: 'Câu hỏi có clientRequestId',
              content: 'Kiểm tra chống trùng không quét toàn bảng.',
            }),
          }),
          harness.env
        );
      const r1 = await mkReq();
      expect(r1.status).toBe(200);
      expect((await r1.json()).idempotentReplay).toBeFalsy();
      const r2 = await mkReq();
      expect(r2.status).toBe(200);
      expect((await r2.json()).idempotentReplay).toBe(true);
    } finally {
      harness.state.fetchInterceptor = null;
    }
    expect(idemUrls.some((u) => u.includes('ktn_forum_questions?id=eq.FQ-IDEM-'))).toBe(true);
    expect(idemUrls.some((u) => u.includes('ktn_forum_questions?order=created_at.desc'))).toBe(false);

    // C. GET /api/ktn/forum/questions?courseId=hsk-mini AND ?courseId=HSK_MINI MUST return HSK_MINI questions!
    // Also verify empty scoped result skips answer/follow queries completely, and non-empty scopes them!
    const getEmptyUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (!init?.method || init.method === 'GET') getEmptyUrls.push(url);
      return fallbackFetch(input, init);
    };
    try {
      const emptyRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/questions?courseId=hsk-mini&lessonNum=99', {
          method: 'GET',
          headers: { Authorization: `Bearer ${stuToken}` },
        }),
        harness.env
      );
      expect(emptyRes.status).toBe(200);
      expect((await emptyRes.json()).questions).toEqual([]);
    } finally {
      harness.state.fetchInterceptor = null;
    }
    expect(getEmptyUrls.some((u) => u.includes('ktn_forum_answers') || u.includes('FORUM_ANSWER'))).toBe(false);
    expect(getEmptyUrls.some((u) => u.includes('ktn_forum_follows') || u.includes('FORUM_FOLLOW'))).toBe(false);

    const getHitUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (!init?.method || init.method === 'GET') getHitUrls.push(url);
      return fallbackFetch(input, init);
    };
    try {
      const hitRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/questions?courseId=hsk-mini&lessonNum=2', {
          method: 'GET',
          headers: { Authorization: `Bearer ${stuToken}` },
        }),
        harness.env
      );
      expect(hitRes.status).toBe(200);
      const hitBody = await hitRes.json();
      expect(hitBody.questions.some((q: any) => q.id === createdQId)).toBe(true);
    } finally {
      harness.state.fetchInterceptor = null;
    }
    expect(getHitUrls.some((u) => u.includes('ktn_forum_answers?question_id=in.'))).toBe(true);
    expect(getHitUrls.some((u) => u.includes('ktn_forum_follows?question_id=in.'))).toBe(true);

    // D. POST /api/ktn/forum/answers scopes question, answer, and follow queries strictly to questionId!
    const ansUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (!init?.method || init.method === 'GET') ansUrls.push(url);
      return fallbackFetch(input, init);
    };
    try {
      const ansRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/answers', {
          method: 'POST',
          headers: { Authorization: `Bearer ${teaToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questionId: createdQId,
            content: 'Câu chữ 把 nhấn mạnh tác động lên tân ngữ, cô hướng dẫn chi tiết nhé!',
          }),
        }),
        harness.env
      );
      expect(ansRes.status).toBe(200);
      expect((await ansRes.json()).ok).toBe(true);
    } finally {
      harness.state.fetchInterceptor = null;
    }
    expect(ansUrls.some((u) => u.includes(`ktn_forum_questions?id=eq.${encodeURIComponent(createdQId)}`))).toBe(true);
    expect(ansUrls.some((u) => u.includes(`ktn_forum_answers?question_id=in.(${encodeURIComponent(createdQId)})`))).toBe(true);
    expect(ansUrls.some((u) => u.includes(`ktn_forum_follows?question_id=eq.${encodeURIComponent(createdQId)}`))).toBe(true);
    expect(ansUrls.some((u) => decodeURIComponent(u).includes('room_id=eq.FORUM_FOLLOW'))).toBe(false);
    expect(ansUrls.some((u) => decodeURIComponent(u).includes('room_id=eq.FORUM_ANSWER'))).toBe(false);
    expect(ansUrls.some((u) => u.includes('ktn_forum_questions?order=created_at.desc'))).toBe(false);
    expect(ansUrls.some((u) => u.includes('ktn_forum_answers?order=created_at.desc'))).toBe(false);

    // E. Private message from HSK_MINI student (stored as 'hsk-mini') routes push to HSK_MINI teacher, NOT admin!
    const msgRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/messages', {
        method: 'POST',
        headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: `student:${stuEmail}`,
          content: 'Cô ơi em hỏi riêng về khóa HSK Mini ạ!',
        }),
      }),
      harness.env
    );
    expect(msgRes.status).toBe(200);
    // Warm teacher cache first or check push dispatch via VAPID/recipient log: verify directly via push subscription lookup!
    const routedSubUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('ktn_push_subscriptions')) routedSubUrls.push(decodeURIComponent(url));
      return fallbackFetch(input, init);
    };
    try {
      const pushMsgEnv = { ...harness.env, VAPID_PRIVATE_KEY: 'dummy-for-query-check' };
      const msgRes2 = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/messages', {
          method: 'POST',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomId: `student:${stuEmail}`,
            content: 'Em nhắn thêm để kiểm tra định tuyến giáo viên HSK Mini.',
          }),
        }),
        pushMsgEnv
      );
      expect(msgRes2.status).toBe(200);
    } finally {
      harness.state.fetchInterceptor = null;
    }
    expect(routedSubUrls.some((u) => u.includes(teaEmail))).toBe(true);
    expect(routedSubUrls.some((u) => u.includes('quanly@khongtunhi.com'))).toBe(false);
  });

  it('16. Backend resolveClassRecipientEmails lowercase __class: alias parity + narrow ktn_teachers select + account_status filtering in class & schedule reminders', async () => {
    const harness = createLocalWorkerHarness();
    const teaToken = signTestSessionToken({
      id: 'GV-KTN-08',
      role: 'teacher',
      roles: ['teacher'],
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      code: 'GV-KTN-08',
      assignedClasses: ['YCT2-04'],
    });

    // Seed: (1) active multi-class student using lowercase alias '__class:yct2-04'
    //       (2) suspended student in YCT2-04 via account_status='suspended'
    harness.state.tables.ktn_students.push(
      {
        code: 'KTN-LOW-ALIAS',
        email: 'lowalias@khongtunhi.com',
        name: 'Bé Alias Thường',
        class_code: 'YCT3-02',
        aliases: ['__class:yct2-04'],
        account_status: 'active',
        updated_at: new Date().toISOString(),
      },
      {
        code: 'KTN-SUSP-CLS',
        email: 'suspended.cls@khongtunhi.com',
        name: 'Bé Tạm Khóa',
        class_code: 'YCT2-04',
        aliases: [],
        account_status: 'suspended',
        updated_at: new Date().toISOString(),
      }
    );

    const capturedUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (!init?.method || init.method === 'GET') capturedUrls.push(decodeURIComponent(url));
      return fallbackFetch(input, init);
    };
    let postponeBody: any;
    try {
      const postponeRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/teacher/session-action', {
          method: 'POST',
          headers: { Authorization: `Bearer ${teaToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            classCode: 'YCT2-04',
            action: 'postponed',
            sessionNum: 8,
            sessionDate: '2026-12-12',
            postponeReason: 'Kiểm tra alias viết thường',
          }),
        }),
        harness.env
      );
      expect(postponeRes.status).toBe(200);
      postponeBody = await postponeRes.json();
    } finally {
      harness.state.fetchInterceptor = null;
    }

    const notifiedEmails = (harness.state.tables.ktn_dlp_alerts || [])
      .filter((r: any) => r.room_id === 'KTN_LIFECYCLE_NOTIFICATION' && r.reason === 'session_cancelled')
      .map((r: any) => r.sender_email);
    expect(notifiedEmails).toContain('lowalias@khongtunhi.com');
    expect(notifiedEmails).not.toContain('suspended.cls@khongtunhi.com');
    expect(postponeBody.ok).toBe(true);
    // Verify lowercase alias query + account_status in student select + no select=* on ktn_teachers
    expect(capturedUrls.some((u) => u.includes('__class:yct2-04'))).toBe(true);
    expect(capturedUrls.some((u) => u.includes('ktn_students?') && u.includes('account_status'))).toBe(true);
    expect(capturedUrls.some((u) => u.includes('ktn_teachers?select=*'))).toBe(false);

    // Also verify runClassScheduleReminders selects account_status on ktn_students and narrow columns on ktn_teachers
    const reminderUrls: string[] = [];
    harness.state.tables.ktn_dlp_alerts.push({
      id: 'SCHCFG_YCT2-04',
      room_id: 'CLASS_SCHEDULE_CONFIG',
      sender_email: 'quanly@khongtunhi.com',
      sender_name: 'YCT2-04',
      sender_role: 'admin',
      reason: 'CLASS_SCHEDULE_CONFIG',
      blocked_content: JSON.stringify({
        classCode: 'YCT2-04',
        status: 'confirmed',
        daysOfWeek: [4],
        startTime: '19:30',
        endTime: '20:30',
        timezone: 'Asia/Ho_Chi_Minh',
      }),
      created_at: '2026-11-01T00:00:00Z',
    });
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (!init?.method || init.method === 'GET') reminderUrls.push(decodeURIComponent(url));
      return fallbackFetch(input, init);
    };
    try {
      // 2026-11-26 is Thursday (day 4), 19:05 VN = 12:05 UTC (25 mins before 19:30 VN -> 30-min reminder window)
      const cronTime = Date.parse('2026-11-26T12:05:00Z');
      const waitPromises: Promise<unknown>[] = [];
      await harness.workerModule.scheduled(
        { cron: '*/5 * * * *', scheduledTime: cronTime },
        harness.env,
        { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) }
      );
      await Promise.allSettled(waitPromises);
    } finally {
      harness.state.fetchInterceptor = null;
    }
    expect(reminderUrls.some((u) => u.includes('ktn_students?select=') && u.includes('account_status'))).toBe(true);
    expect(reminderUrls.some((u) => u.includes('ktn_teachers?select=code,email,active,aliases,assigned_classes'))).toBe(true);
    expect(reminderUrls.some((u) => u.includes('ktn_teachers?select=*'))).toBe(false);
    const reminderRecipients = (harness.state.tables.ktn_dlp_alerts || [])
      .filter((r: any) => r.room_id === 'CLASS_REMINDER_LOG')
      .map((r: any) => r.sender_email);
    expect(reminderRecipients).toContain('lowalias@khongtunhi.com');
    expect(reminderRecipients).not.toContain('suspended.cls@khongtunhi.com');
  });

  it('17. Backend summary-cache invalidation for /api/ktn/orders/approve, /api/ktn/course-requests/review (reject & approve), and /api/ktn/forum/questions/claim', async () => {
    const harness = createLocalWorkerHarness();
    const adminToken = signTestSessionToken({
      id: 'ADMIN-1',
      role: 'admin',
      roles: ['admin'],
      email: 'quanly@khongtunhi.com',
      name: 'Quản lý KTN',
    });
    const teaToken = signTestSessionToken({
      id: 'GV-KTN-08',
      role: 'teacher',
      roles: ['teacher'],
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      code: 'GV-KTN-08',
      assignedClasses: ['YCT2-04'],
    });
    const stuToken = signTestSessionToken({
      id: 'KTN-2026-089',
      role: 'student',
      roles: ['student'],
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Nguyễn Hoàng Ngân',
      classCode: 'YCT2-04',
    });

    const fetchSummary = async (token: string) => {
      const r = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/notifications?summary=1', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}`, 'X-KTN-Enable-Summary-Cache': '1' },
        }),
        harness.env
      );
      expect(r.status).toBe(200);
      return r.json();
    };
    const warmAndVerifyCached = async (token: string) => {
      await fetchSummary(token);
      const second = await fetchSummary(token);
      expect(second.cached).toBe(true);
    };

    // 1. /api/ktn/orders/approve -> busts admin & student summary caches
    const ordCreate = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/orders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: '6af2d9719a8b000002ad4bc0',
          phone: '0912345678',
          studentName: 'Bé Nguyễn Hoàng Ngân',
        }),
      }),
      harness.env
    );
    expect(ordCreate.status).toBe(200);
    const ordId = (await ordCreate.json()).orderId;
    const ordRow = harness.state.tables.ktn_orders.find((o: any) => o.order_id === ordId);
    if (ordRow) ordRow.payment_status = 'paid';

    await warmAndVerifyCached(adminToken);
    await warmAndVerifyCached(stuToken);

    const approveRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/orders/approve', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: ordId, confirmActivation: true }),
      }),
      harness.env
    );
    expect(approveRes.status).toBe(200);
    expect((await fetchSummary(adminToken)).cached).toBeFalsy();
    expect((await fetchSummary(stuToken)).cached).toBeFalsy();

    // 2. /api/ktn/course-requests/review (reject) -> busts admin & teacher summary caches
    const creqRejectCreate = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/course-requests', {
        method: 'POST',
        headers: { Authorization: `Bearer ${teaToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentEmail: 'hoangngan@khongtunhi.com',
          courseId: '65e7704a9ea90c00080d5195',
          reason: 'Test reject invalidation',
        }),
      }),
      harness.env
    );
    expect(creqRejectCreate.status).toBe(200);
    const rejectReqId = (await creqRejectCreate.json()).request.id;

    await warmAndVerifyCached(adminToken);
    await warmAndVerifyCached(teaToken);

    const rejRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/course-requests/review', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: rejectReqId, decision: 'reject', reviewNote: 'Chưa đủ điều kiện' }),
      }),
      harness.env
    );
    expect(rejRes.status).toBe(200);
    expect((await fetchSummary(adminToken)).cached).toBeFalsy();
    expect((await fetchSummary(teaToken)).cached).toBeFalsy();

    // 3. /api/ktn/course-requests/review (approve) -> busts admin, teacher & student summary caches
    const creqApproveCreate = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/course-requests', {
        method: 'POST',
        headers: { Authorization: `Bearer ${teaToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentEmail: 'hoangngan@khongtunhi.com',
          courseId: 'HSK_MINI',
          reason: 'Test approve invalidation',
        }),
      }),
      harness.env
    );
    expect(creqApproveCreate.status).toBe(200);
    const approveReqId = (await creqApproveCreate.json()).request.id;

    await warmAndVerifyCached(adminToken);
    await warmAndVerifyCached(teaToken);
    await warmAndVerifyCached(stuToken);

    const apprCreqRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/course-requests/review', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: approveReqId, decision: 'approve' }),
      }),
      harness.env
    );
    expect(apprCreqRes.status).toBe(200);
    expect((await fetchSummary(adminToken)).cached).toBeFalsy();
    expect((await fetchSummary(teaToken)).cached).toBeFalsy();
    expect((await fetchSummary(stuToken)).cached).toBeFalsy();

    // 4. /api/ktn/forum/questions/claim -> busts teacher & admin summary caches
    const qCreateRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/forum/questions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: '6adadba969897b0002482ca5',
          unitId: 'unit-l1',
          lessonNum: 1,
          title: 'Câu hỏi kiểm tra claim cache',
          content: 'Cô giải đáp giúp con bài 1 ạ.',
        }),
      }),
      harness.env
    );
    expect(qCreateRes.status).toBe(200);
    const qId = (await qCreateRes.json()).question.id;

    await warmAndVerifyCached(adminToken);
    await warmAndVerifyCached(teaToken);

    const claimRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/forum/questions/claim', {
        method: 'POST',
        headers: { Authorization: `Bearer ${teaToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId: qId, action: 'claim' }),
      }),
      harness.env
    );
    expect(claimRes.status).toBe(200);
    expect((await fetchSummary(adminToken)).cached).toBeFalsy();
    expect((await fetchSummary(teaToken)).cached).toBeFalsy();
  });

  it('18. Frontend AppShell & NotificationCenter: push invalidations (admin consultations, teacher forum, admin orders), access-change click invalidations, and stale localStorage clearing', async () => {
    // Part A: AppShell KTN_PUSH_RECEIVED for admin invalidates consultations, orders, and forum queries,
    // and syncPushSubscriptionForSession clears stale ktn_push_enabled_v2 when permission is denied!
    localStorage.setItem('ktn_push_enabled_v2', '1');
    Object.defineProperty(window, 'PushManager', {
      value: function MockPushManager() {},
      configurable: true,
    });
    Object.defineProperty(window, 'Notification', {
      value: { permission: 'denied', requestPermission: vi.fn().mockResolvedValue('denied') },
      configurable: true,
    });
    let swMessageHandler: ((ev: MessageEvent) => void) | null = null;
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: vi.fn().mockResolvedValue({}),
        ready: Promise.resolve({ pushManager: { getSubscription: vi.fn().mockResolvedValue(null) } }),
        addEventListener: vi.fn((type: string, cb: any) => {
          if (type === 'message') swMessageHandler = cb;
        }),
        removeEventListener: vi.fn(),
      },
      configurable: true,
    });

    useAuthStore.setState({
      user: {
        ...DEMO_USERS.admin,
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý KTN',
        role: 'admin',
      },
      isRestoring: false,
    });
    sessionStorage.setItem('ktn_v2_unread_welcomed_quanly@khongtunhi.com', '1');
    vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({ notifications: [], readIds: [] });
    vi.spyOn(ktnApi, 'getNotificationsSummary').mockResolvedValue({
      unreadCount: 0,
      totalCount: 0,
      latestAt: null,
    });
    vi.spyOn(ktnApi, 'getLearningProgress').mockResolvedValue({ completedLessons: [] } as never);
    vi.spyOn(ktnApi, 'getOrders').mockResolvedValue([]);
    vi.spyOn(chatApi, 'getRooms').mockResolvedValue({
      role: 'admin',
      groupRooms: [],
      privateThreads: [],
    });

    const qcAdmin = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateAdminSpy = vi.spyOn(qcAdmin, 'invalidateQueries');

    const adminRender = render(
      <QueryClientProvider client={qcAdmin}>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<div>Admin Active</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Stale localStorage ktn_push_enabled_v2 cleared automatically when Notification.permission === 'denied'
    await waitFor(() => {
      expect(localStorage.getItem('ktn_push_enabled_v2')).toBeNull();
    });
    expect(swMessageHandler).toBeTruthy();

    // KTN_PUSH_RECEIVED for admin with order_pending -> invalidates consultations + ktn-admin-orders
    act(() => {
      swMessageHandler!({
        data: {
          type: 'KTN_PUSH_RECEIVED',
          eventId: 'evt-adm-ord-1',
          data: { type: 'order_pending' },
        },
      } as MessageEvent);
    });
    expect(invalidateAdminSpy).toHaveBeenCalledWith({ queryKey: ['ktn-consultation-inbox'] });
    expect(invalidateAdminSpy).toHaveBeenCalledWith({ queryKey: ['ktn-consultation-alerts'] });
    expect(invalidateAdminSpy).toHaveBeenCalledWith({ queryKey: ['ktn-consultation-thread'] });
    expect(invalidateAdminSpy).toHaveBeenCalledWith({ queryKey: ['ktn-admin-orders'] });

    // KTN_PUSH_RECEIVED with forum_question -> invalidates ktn-teacher-forum-summary
    act(() => {
      swMessageHandler!({
        data: {
          type: 'KTN_PUSH_RECEIVED',
          eventId: 'evt-forum-q-1',
          data: { type: 'forum_question' },
        },
      } as MessageEvent);
    });
    expect(invalidateAdminSpy).toHaveBeenCalledWith({ queryKey: ['ktn-teacher-forum-summary'] });
    adminRender.unmount();

    // Part B: AppShell dropdown click on course_revoked / class_removed + missing PushSubscription clears stale flag
    vi.restoreAllMocks();
    localStorage.setItem('ktn_push_enabled_v2', '1');
    Object.defineProperty(window, 'Notification', {
      value: { permission: 'granted', requestPermission: vi.fn().mockResolvedValue('granted') },
      configurable: true,
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: vi.fn().mockResolvedValue({}),
        ready: Promise.resolve({
          pushManager: {
            getSubscription: vi.fn().mockResolvedValue(null),
            subscribe: vi.fn().mockResolvedValue(null),
          },
        }),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      configurable: true,
    });

    const refreshPermsSpy = vi.fn().mockResolvedValue(undefined);
    useAuthStore.setState({
      user: {
        ...DEMO_USERS.student,
        email: 'hs.sync@khongtunhi.com',
        name: 'Bé Sync',
        role: 'student',
      },
      isRestoring: false,
      refreshPermissions: refreshPermsSpy,
    });
    sessionStorage.setItem('ktn_v2_unread_welcomed_hs.sync@khongtunhi.com', '1');
    vi.spyOn(ktnApi, 'getVapidPublicKey').mockResolvedValue({
      publicKey: 'BG4yPEa0evkPFiDAtau85Mg90U2WimsmOCRZgvIqeXQzUDzts5yR75wQub8YJCSXk0sK5jN3Jc3Hbp9jIVRECPM',
    });
    vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({
      notifications: [
        {
          id: 'n-revoked-dd',
          type: 'course_revoked',
          title: 'Đã thu hồi khóa HSK Mini',
          body: 'Khóa học hết hạn.',
          actionUrl: '/learning',
          read: false,
          createdAt: new Date().toISOString(),
        },
      ],
      readIds: [],
    });
    vi.spyOn(ktnApi, 'getNotificationsSummary').mockResolvedValue({
      unreadCount: 1,
      totalCount: 1,
      latestAt: new Date().toISOString(),
    });
    vi.spyOn(ktnApi, 'markNotificationsRead').mockResolvedValue({ markedCount: 1 });
    vi.spyOn(ktnApi, 'getLearningProgress').mockResolvedValue({ completedLessons: [] } as never);
    vi.spyOn(chatApi, 'getRooms').mockResolvedValue({
      role: 'student',
      groupRooms: [],
      privateThreads: [],
    });

    const qcStu = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateStuSpy = vi.spyOn(qcStu, 'invalidateQueries');

    const stuShellRender = render(
      <QueryClientProvider client={qcStu}>
        <MemoryRouter initialEntries={['/dashboard']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<div>Student Active</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    // No active PushSubscription -> stale ktn_push_enabled_v2 cleared!
    await waitFor(() => {
      expect(localStorage.getItem('ktn_push_enabled_v2')).toBeNull();
    });

    act(() => {
      useUiStore.getState().setNotifDropdownOpen(true);
    });
    const ddItem = await screen.findByTestId('header-notif-item-n-revoked-dd');
    fireEvent.click(ddItem);

    await waitFor(() => {
      expect(invalidateStuSpy).toHaveBeenCalledWith({ queryKey: ['ktn-student-me'] });
      expect(invalidateStuSpy).toHaveBeenCalledWith({ queryKey: ['ktn-classes'] });
      expect(invalidateStuSpy).toHaveBeenCalledWith({ queryKey: ['chat-rooms'] });
      expect(invalidateStuSpy).toHaveBeenCalledWith({ queryKey: ['ktn-courses-catalog'] });
      expect(refreshPermsSpy).toHaveBeenCalled();
    });
    stuShellRender.unmount();

    // Part C: NotificationCenter click on order_approved also invalidates all 4 access/catalog caches
    invalidateStuSpy.mockClear();
    refreshPermsSpy.mockClear();
    vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({
      notifications: [
        {
          id: 'n-ord-appr-nc',
          type: 'order_approved',
          title: 'Đơn hàng đã duyệt',
          body: 'Khóa HSK Mini đã được mở.',
          actionUrl: '/learning',
          read: false,
          createdAt: new Date().toISOString(),
        },
      ],
      readIds: [],
    });
    vi.spyOn(ktnApi, 'getNotificationSettings').mockResolvedValue({
      chat: true,
      homework: true,
      grades: true,
      schedule: true,
      important: true,
      reminder10Min: false,
    });

    render(
      <QueryClientProvider client={qcStu}>
        <MemoryRouter initialEntries={['/notifications']}>
          <Routes>
            <Route path="/notifications" element={<NotificationCenter />} />
            <Route path="/learning" element={<div data-testid="nav-learning-ok">Learning OK</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const ncItem = await screen.findByText('Đơn hàng đã duyệt');
    fireEvent.click(ncItem);
    expect(await screen.findByTestId('nav-learning-ok')).toBeTruthy();
    expect(invalidateStuSpy).toHaveBeenCalledWith({ queryKey: ['ktn-student-me'] });
    expect(invalidateStuSpy).toHaveBeenCalledWith({ queryKey: ['ktn-classes'] });
    expect(invalidateStuSpy).toHaveBeenCalledWith({ queryKey: ['chat-rooms'] });
    expect(invalidateStuSpy).toHaveBeenCalledWith({ queryKey: ['ktn-courses-catalog'] });
    expect(refreshPermsSpy).toHaveBeenCalled();
  });

  it('19. Backend multi-step schema fallback preserves account_status when enrolled_classes is absent, multi-class private messages reach teacher without global student:* scan, and class_removed push bypasses reverify', async () => {
    const harness = createLocalWorkerHarness();
    const teaToken = signTestSessionToken({
      id: 'GV-KTN-08',
      role: 'teacher',
      roles: ['teacher'],
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      code: 'GV-KTN-08',
      assignedClasses: ['YCT2-04'],
    });
    const adminToken = signTestSessionToken({
      id: 'ADMIN-1',
      role: 'admin',
      roles: ['admin'],
      email: 'quanly@khongtunhi.com',
      name: 'Quản lý KTN',
    });

    // Seed:
    // 1. Suspended student in YCT2-04 (via account_status ONLY)
    // 2. Multi-class student via aliases ['__class:yct2-04'] (primary class_code = YCT3-02)
    // 3. Multi-class student via enrolled_classes ['YCT3-02', 'YCT2-04'] (primary class_code = YCT3-02, aliases = [])
    harness.state.tables.ktn_students.push(
      {
        code: 'KTN-FALLBACK-SUSP',
        email: 'fallback.susp@khongtunhi.com',
        name: 'Bé Bị Khóa',
        class_code: 'YCT2-04',
        aliases: [],
        account_status: 'suspended',
        updated_at: new Date().toISOString(),
      },
      {
        code: 'KTN-MULTI-ALIAS',
        email: 'multi.alias@khongtunhi.com',
        name: 'Bé Đa Lớp Alias',
        class_code: 'YCT3-02',
        aliases: ['__class:yct2-04'],
        account_status: 'active',
        updated_at: new Date().toISOString(),
      },
      {
        code: 'KTN-MULTI-ENRC',
        email: 'multi.enrc@khongtunhi.com',
        name: 'Bé Đa Lớp Enrolled',
        class_code: 'YCT3-02',
        aliases: [],
        enrolled_classes: ['YCT3-02', 'YCT2-04'],
        account_status: 'active',
        updated_at: new Date().toISOString(),
      }
    );

    // Part A: Simulate pre-20261118 DB where enrolled_classes column returns HTTP 400 (while account_status EXISTS!).
    // Must step down to select=email,code,class_code,aliases,account_status and STILL exclude fallback.susp@khongtunhi.com!
    const fallbackSelectUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      const decoded = decodeURIComponent(url);
      if (decoded.includes('ktn_students?')) {
        fallbackSelectUrls.push(decoded);
        if (decoded.includes('enrolled_classes')) {
          return new Response(JSON.stringify({ code: '42703', message: 'column ktn_students.enrolled_classes does not exist' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }
      return fallbackFetch(input, init);
    };
    try {
      const postponeRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/teacher/session-action', {
          method: 'POST',
          headers: { Authorization: `Bearer ${teaToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            classCode: 'YCT2-04',
            action: 'postponed',
            sessionNum: 9,
            sessionDate: '2026-12-19',
            postponeReason: 'Kiểm tra fallback giữ account_status',
          }),
        }),
        harness.env
      );
      expect(postponeRes.status).toBe(200);
    } finally {
      harness.state.fetchInterceptor = null;
    }
    expect(
      fallbackSelectUrls.some((u) => u.includes('select=email,code,class_code,aliases,account_status&'))
    ).toBe(true);
    const postponedRecipients = (harness.state.tables.ktn_dlp_alerts || [])
      .filter((r: any) => r.room_id === 'KTN_LIFECYCLE_NOTIFICATION' && r.reason === 'session_cancelled')
      .map((r: any) => r.sender_email);
    expect(postponedRecipients).toContain('multi.alias@khongtunhi.com');
    expect(postponedRecipients).not.toContain('fallback.susp@khongtunhi.com');

    // Part B: Multi-class students (via aliases AND enrolled_classes) send private messages ->
    // Class-only teacher of YCT2-04 MUST see BOTH in GET /api/ktn/notifications WITHOUT scanning global student:*!
    const classOnlyTeacherEmail = 'classonly.multi@khongtunhi.com';
    const classOnlyTeaToken = signTestSessionToken({
      id: 'GV-CLSONLY-M',
      role: 'teacher',
      roles: ['teacher'],
      email: classOnlyTeacherEmail,
      name: 'Cô Đa Lớp',
      code: 'GV-CLSONLY-M',
      assignedClasses: ['YCT2-04'],
    });
    harness.state.tables.ktn_teachers.push({
      code: 'GV-CLSONLY-M',
      email: classOnlyTeacherEmail,
      name: 'Cô Đa Lớp',
      active: true,
      aliases: ['__CLASS:YCT2-04'],
      assigned_classes: ['YCT2-04'],
      assigned_courses: [],
    });
    const yctClass = harness.state.tables.ktn_classes.find((c: any) => c.id === 'YCT2-04');
    if (yctClass) {
      yctClass.teacher_email = classOnlyTeacherEmail;
      yctClass.teacher_code = 'GV-CLSONLY-M';
    }
    harness.state.tables.ktn_messages.push(
      {
        id: 'MSG-MULTI-ALIAS-1',
        room_id: 'student:multi.alias@khongtunhi.com',
        sender_email: 'multi.alias@khongtunhi.com',
        sender_name: 'Bé Đa Lớp Alias',
        sender_role: 'student',
        content: 'Cô ơi con học lớp YCT2-04 qua alias ạ!',
        created_at: '2026-11-26T08:10:00Z',
      },
      {
        id: 'MSG-MULTI-ENRC-1',
        room_id: 'student:multi.enrc@khongtunhi.com',
        sender_email: 'multi.enrc@khongtunhi.com',
        sender_name: 'Bé Đa Lớp Enrolled',
        sender_role: 'student',
        content: 'Cô ơi con học lớp YCT2-04 qua enrolled_classes ạ!',
        created_at: '2026-11-26T08:12:00Z',
      }
    );

    const teaQueryUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (!init?.method || init.method === 'GET') teaQueryUrls.push(decodeURIComponent(url));
      return fallbackFetch(input, init);
    };
    let teaNotifData: any;
    try {
      const teaRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/notifications', {
          method: 'GET',
          headers: { Authorization: `Bearer ${classOnlyTeaToken}` },
        }),
        harness.env
      );
      expect(teaRes.status).toBe(200);
      teaNotifData = await teaRes.json();
    } finally {
      harness.state.fetchInterceptor = null;
    }
    const msgIds = (teaNotifData.notifications || []).map((n: any) => n.messageId);
    expect(msgIds).toContain('MSG-MULTI-ALIAS-1');
    expect(msgIds).toContain('MSG-MULTI-ENRC-1');
    // Class-only teacher must NOT scan global ktn_messages?room_id=like.student:*
    expect(teaQueryUrls.some((u) => u.includes('room_id=like.student:*'))).toBe(false);

    // Part C: class_removed Web Push to a student already removed from archived class MUST NOT be dropped!
    const vapidPair = await crypto.webcrypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    );
    const vapidPubRaw = new Uint8Array(await crypto.webcrypto.subtle.exportKey('raw', vapidPair.publicKey));
    const vapidPrivJwk = await crypto.webcrypto.subtle.exportKey('jwk', vapidPair.privateKey);
    const clientPair = await crypto.webcrypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits']
    );
    const clientPubRaw = new Uint8Array(await crypto.webcrypto.subtle.exportKey('raw', clientPair.publicKey));
    const clientAuth = crypto.randomBytes(16);
    const b64u = (buf: Uint8Array | Buffer) =>
      Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const removedStuEp = 'https://fcm.googleapis.com/fcm/send/ep-class-removed-stu';
    harness.state.tables.ktn_push_subscriptions = [
      {
        user_email: 'removed.push@khongtunhi.com',
        user_role: 'student',
        class_code: null,
        endpoint: removedStuEp,
        p256dh: b64u(clientPubRaw),
        auth: b64u(clientAuth),
        updated_at: new Date().toISOString(),
      },
    ];
    let removedPushHits = 0;
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url === removedStuEp) {
        removedPushHits += 1;
        return new Response('', { status: 201 });
      }
      return fallbackFetch(input, init);
    };
    try {
      const pushEnv = {
        ...harness.env,
        VAPID_PUBLIC_KEY: b64u(vapidPubRaw),
        VAPID_PRIVATE_KEY: String(vapidPrivJwk.d || ''),
      };
      const remPushRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/push/send', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId: 'EVT-CLASS-REMOVED-PUSH-1',
            eventType: 'class_removed',
            classCode: 'YCT2-04',
            targetEmail: 'removed.push@khongtunhi.com',
            title: 'Đã chuyển khỏi lớp YCT2-04',
            body: 'Học vụ đã cập nhật lớp mới cho con.',
          }),
        }),
        pushEnv
      );
      expect(remPushRes.status).toBe(200);
      const remPushBody = await remPushRes.json();
      expect(remPushBody.delivered).toBe(1);
      expect(removedPushHits).toBe(1);

      // Control assertion: non-exempt class_reminder with classCode=YCT2-04 for the same removed student MUST STILL be blocked by membership reverify!
      const ctrlBlockedRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/push/send', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId: 'EVT-CTRL-BLOCKED-REMOVED-1',
            eventType: 'class_reminder',
            classCode: 'YCT2-04',
            targetEmail: 'removed.push@khongtunhi.com',
            title: 'Nhắc lịch lớp cũ',
            body: 'Không được gửi cho học viên đã rời lớp.',
          }),
        }),
        pushEnv
      );
      const ctrlBlockedBody = await ctrlBlockedRes.json();
      expect(ctrlBlockedBody.delivered).toBe(0);
      expect(ctrlBlockedBody.reason).toBe('NO_ELIGIBLE_RECIPIENTS_AFTER_REVERIFY');
      expect(removedPushHits).toBe(1);
    } finally {
      harness.state.fetchInterceptor = null;
    }
  });

  it('20. Backend quoted PostgREST prefs + equal-timestamp NPREF tie-break + no eviction by >60 NOTIF_READ_STATE rows + 0-row PATCH rejection on /read & /push/subscribe + canonical course:HSK_MINI roomId', async () => {
    const harness = createLocalWorkerHarness();
    const plusEmail = 'parent+vip@khongtunhi.com';
    const stuToken = signTestSessionToken({
      id: 'KTN-PLUS-1',
      role: 'student',
      roles: ['student'],
      email: plusEmail,
      name: 'Bé Plus Email',
      onlineCourses: [{ id: 'HSK_MINI' }],
    });
    harness.state.tables.ktn_students.push({
      code: 'KTN-PLUS-1',
      email: plusEmail,
      name: 'Bé Plus Email',
      class_code: null,
      has_live_class: false,
      has_online_courses: true,
      online_courses: [{ id: 'HSK_MINI' }],
      aliases: [],
      updated_at: new Date().toISOString(),
    });

    // Seed equal-timestamp legacy NOTIF_PREFS (chat=false) BEFORE deterministic NPREF_ (chat=true, homework=false)
    // PLUS 65 newer NOTIF_READ_STATE rows that previously evicted NOTIF_PREFS from shared limit=60!
    harness.state.tables.ktn_dlp_alerts.push(
      {
        id: 'LEGACY_PLUS_TIE',
        room_id: 'NOTIF_PREFS',
        sender_email: plusEmail,
        sender_name: 'Bé Plus Email',
        sender_role: 'student',
        blocked_content: JSON.stringify({ chat: false, homework: true }),
        reason: 'USER_NOTIFICATION_PREFERENCES',
        created_at: '2026-03-01T00:00:00Z',
      },
      {
        id: `NPREF_${plusEmail}`,
        room_id: 'NOTIF_PREFS',
        sender_email: plusEmail,
        sender_name: 'Bé Plus Email',
        sender_role: 'student',
        blocked_content: JSON.stringify({ chat: true, homework: false }),
        reason: 'USER_NOTIFICATION_PREFERENCES',
        created_at: '2026-03-01T00:00:00Z',
      }
    );
    for (let i = 0; i < 65; i++) {
      harness.state.tables.ktn_dlp_alerts.push({
        id: `LEG-READ-FLOOD-${i}`,
        room_id: 'NOTIF_READ_STATE',
        sender_email: plusEmail,
        sender_name: 'Bé Plus Email',
        sender_role: 'student',
        blocked_content: JSON.stringify([`OLD-R-${i}`]),
        reason: 'NOTIFICATION_READ_STATE',
        created_at: new Date(Date.parse('2026-05-01T00:00:00Z') + i * 60_000).toISOString(),
      });
    }
    harness.state.tables.ktn_messages.push({
      id: 'MSG-HSKMINI-STU-GRP',
      room_id: 'course:HSK_MINI',
      sender_email: 'linh.lam@khongtunhi.com',
      sender_name: 'Cô Linh',
      sender_role: 'teacher',
      content: 'Chào cả lớp HSK Mini!',
      created_at: '2026-11-26T09:00:00Z',
    });

    const prefsUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('NOTIF_PREFS')) prefsUrls.push(decodeURIComponent(url));
      return fallbackFetch(input, init);
    };
    let settingsBody: any;
    let notifBody: any;
    try {
      const sRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/notifications/settings', {
          method: 'GET',
          headers: { Authorization: `Bearer ${stuToken}` },
        }),
        harness.env
      );
      expect(sRes.status).toBe(200);
      settingsBody = await sRes.json();

      const nRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/notifications', {
          method: 'GET',
          headers: { Authorization: `Bearer ${stuToken}` },
        }),
        harness.env
      );
      expect(nRes.status).toBe(200);
      notifBody = await nRes.json();
    } finally {
      harness.state.fetchInterceptor = null;
    }

    // Quoted PostgREST in.("parent+vip@khongtunhi.com") used!
    expect(prefsUrls.some((u) => u.includes(`"${plusEmail}"`))).toBe(true);
    // Deterministic NPREF_ wins tie-break in BOTH settings & inbox, and survived 65 newer NOTIF_READ_STATE rows!
    expect(settingsBody.settings.chat).toBe(true);
    expect(settingsBody.settings.homework).toBe(false);
    expect(notifBody.settings.chat).toBe(true);
    expect(notifBody.settings.homework).toBe(false);

    // Student course:HSK_MINI notification preserves canonical uppercase HSK_MINI roomId & actionUrl
    const hskMiniMsgNotif = (notifBody.notifications || []).find((n: any) => n.messageId === 'MSG-HSKMINI-STU-GRP');
    expect(hskMiniMsgNotif).toBeTruthy();
    expect(hskMiniMsgNotif.roomId).toBe('course:HSK_MINI');
    expect(hskMiniMsgNotif.actionUrl).toContain('course%3AHSK_MINI');

    // PATCH /api/ktn/notifications/read: POST fails + fallback PATCH returns 200 [] -> MUST reject (502)!
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('ktn_dlp_alerts') && init?.method === 'POST') {
        return new Response(JSON.stringify({ message: 'Upsert failed' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('ktn_dlp_alerts') && init?.method === 'PATCH') {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return fallbackFetch(input, init);
    };
    try {
      const readFailRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/notifications/read', {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: ['N-EMPTY-PATCH-1'] }),
        }),
        harness.env
      );
      expect(readFailRes.status).toBe(502);
      expect((await readFailRes.json()).ok).toBe(false);
    } finally {
      harness.state.fetchInterceptor = null;
    }

    // POST /api/ktn/push/subscribe: POST returns 409 + fallback PATCH returns 200 [] -> MUST reject (502)!
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('ktn_push_subscriptions') && init?.method === 'POST') {
        return new Response(JSON.stringify({ message: 'Conflict' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('ktn_push_subscriptions') && init?.method === 'PATCH') {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return fallbackFetch(input, init);
    };
    try {
      const subFailRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/push/subscribe', {
          method: 'POST',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription: {
              endpoint: 'https://fcm.googleapis.com/fcm/send/ep-empty-patch',
              keys: { p256dh: 'real-p256-val', auth: 'real-auth-val' },
            },
          }),
        }),
        harness.env
      );
      expect(subFailRes.status).toBe(502);
      expect((await subFailRes.json()).ok).toBe(false);
    } finally {
      harness.state.fetchInterceptor = null;
    }
  });

  it('21. Backend forum >25 questions chunks FORUM_FOLLOW alerts (zero full scans), secondary forum endpoints (follows/helpful/moderate) use PK/scoped lookups, and answer/moderate bust teacher & admin summary caches', async () => {
    const harness = createLocalWorkerHarness();
    const adminToken = signTestSessionToken({
      id: 'ADMIN-1',
      role: 'admin',
      roles: ['admin'],
      email: 'quanly@khongtunhi.com',
      name: 'Quản lý KTN',
    });
    const teaToken = signTestSessionToken({
      id: 'GV-KTN-08',
      role: 'teacher',
      roles: ['teacher'],
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      code: 'GV-KTN-08',
      assignedClasses: ['YCT2-04'],
    });
    const stuToken = signTestSessionToken({
      id: 'KTN-2026-089',
      role: 'student',
      roles: ['student'],
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Nguyễn Hoàng Ngân',
      classCode: 'YCT2-04',
      onlineCourses: [{ id: 'HSK_MINI' }],
    });
    const stuRow = harness.state.tables.ktn_students.find((s: any) => s.email === 'hoangngan@khongtunhi.com');
    if (stuRow) {
      stuRow.has_online_courses = true;
      stuRow.online_courses = [{ id: 'HSK_MINI' }];
    }

    // Seed 28 HSK_MINI forum questions so scopedQIds.length === 28 (>25 chunk boundary!)
    harness.state.tables.ktn_forum_questions = harness.state.tables.ktn_forum_questions || [];
    for (let i = 1; i <= 28; i++) {
      const qid = `FQ-CHUNK-${String(i).padStart(2, '0')}`;
      harness.state.tables.ktn_forum_questions.push({
        id: qid,
        course_id: 'HSK_MINI',
        unit_id: 'unit-l1',
        lesson_num: 1,
        student_id: 'KTN-2026-089',
        student_email: 'hoangngan@khongtunhi.com',
        student_name: 'Bé Nguyễn Hoàng Ngân',
        title: `Câu hỏi chunk ${i}`,
        content: `Nội dung chi tiết câu hỏi ${i}`,
        status: 'open',
        created_at: new Date(Date.parse('2026-11-26T01:00:00Z') + i * 1000).toISOString(),
        updated_at: new Date(Date.parse('2026-11-26T01:00:00Z') + i * 1000).toISOString(),
      });
    }

    const chunkGetUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (!init?.method || init.method === 'GET') chunkGetUrls.push(decodeURIComponent(url));
      return fallbackFetch(input, init);
    };
    try {
      const listRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/questions?courseId=HSK_MINI', {
          method: 'GET',
          headers: { Authorization: `Bearer ${stuToken}` },
        }),
        harness.env
      );
      expect(listRes.status).toBe(200);
      expect((await listRes.json()).questions.length).toBe(28);
    } finally {
      harness.state.fetchInterceptor = null;
    }
    // SQL-primary table ktn_forum_follows succeeds cleanly -> ZERO shadow FORUM_FOLLOW alert queries!
    const followAlertUrls = chunkGetUrls.filter((u) => u.includes('room_id=eq.FORUM_FOLLOW'));
    expect(followAlertUrls.length).toBe(0);
    expect(chunkGetUrls.some((u) => u.includes('ktn_forum_follows?question_id=in.'))).toBe(true);

    // Warm teacher & admin summary caches before teacher answers FQ-CHUNK-01
    const fetchSum = async (tok: string) => {
      const r = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/notifications?summary=1', {
          method: 'GET',
          headers: { Authorization: `Bearer ${tok}`, 'X-KTN-Enable-Summary-Cache': '1' },
        }),
        harness.env
      );
      return r.json();
    };
    await fetchSum(teaToken);
    expect((await fetchSum(teaToken)).cached).toBe(true);
    await fetchSum(adminToken);
    expect((await fetchSum(adminToken)).cached).toBe(true);

    const ansRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/forum/answers', {
        method: 'POST',
        headers: { Authorization: `Bearer ${teaToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionId: 'FQ-CHUNK-01',
          content: 'Cô đã giải đáp câu hỏi chunk 1 rồi nhé!',
        }),
      }),
      harness.env
    );
    expect(ansRes.status).toBe(200);
    const createdAnsId = (await ansRes.json()).answer.id;
    // Teacher & admin summary caches MUST be busted immediately after answering!
    expect((await fetchSum(teaToken)).cached).toBeFalsy();
    expect((await fetchSum(adminToken)).cached).toBeFalsy();

    // Secondary endpoints: follows, answers/helpful, moderate -> ZERO full-table scans!
    const secUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (!init?.method || init.method === 'GET') secUrls.push(decodeURIComponent(url));
      return fallbackFetch(input, init);
    };
    try {
      const folRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/follows', {
          method: 'POST',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ questionId: 'FQ-CHUNK-01', following: true }),
        }),
        harness.env
      );
      expect(folRes.status).toBe(200);

      const helpRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/answers/helpful', {
          method: 'POST',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ answerId: createdAnsId, helpful: true, accept: true }),
        }),
        harness.env
      );
      expect(helpRes.status).toBe(200);

      // Re-warm teacher & admin summary caches, then moderate FQ-CHUNK-02 -> busts caches & uses PK lookup!
      await fetchSum(teaToken);
      expect((await fetchSum(teaToken)).cached).toBe(true);
      await fetchSum(adminToken);
      expect((await fetchSum(adminToken)).cached).toBe(true);

      const modRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/moderate', {
          method: 'POST',
          headers: { Authorization: `Bearer ${teaToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetType: 'question', targetId: 'FQ-CHUNK-02', action: 'hide' }),
        }),
        harness.env
      );
      expect(modRes.status).toBe(200);
    } finally {
      harness.state.fetchInterceptor = null;
    }

    expect((await fetchSum(teaToken)).cached).toBeFalsy();
    expect((await fetchSum(adminToken)).cached).toBeFalsy();
    // Strictly ZERO unscoped full-table scans on forum tables during follows / helpful / moderate!
    expect(secUrls.some((u) => u.includes('ktn_forum_questions?order=created_at.desc'))).toBe(false);
    expect(secUrls.some((u) => u.includes('ktn_forum_answers?order=created_at.desc'))).toBe(false);
    expect(secUrls.some((u) => u.includes('ktn_forum_follows?order=created_at.desc'))).toBe(false);
  });

  it('22. Frontend push permission revocation mid-session: NotificationCenter clears stale flag even with cached subscription, AppShell bypasses 15s throttle on revocation & invalidates course-grant requests', async () => {
    // Part A: NotificationCenter with Notification.permission === 'denied' + cached PushSubscription
    localStorage.setItem('ktn_push_enabled_v2', '1');
    const cachedSub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/ep-stale-after-deny',
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/ep-stale-after-deny',
        keys: { p256dh: 'real-p256-key', auth: 'real-auth-key' },
      }),
    };
    Object.defineProperty(window, 'PushManager', {
      value: function MockPushManager() {},
      configurable: true,
    });
    Object.defineProperty(window, 'Notification', {
      value: { permission: 'denied', requestPermission: vi.fn().mockResolvedValue('denied') },
      configurable: true,
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        getRegistration: vi.fn().mockResolvedValue({
          pushManager: { getSubscription: vi.fn().mockResolvedValue(cachedSub) },
        }),
        ready: Promise.resolve({
          pushManager: { getSubscription: vi.fn().mockResolvedValue(cachedSub) },
        }),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      configurable: true,
    });
    useAuthStore.setState({
      user: {
        ...DEMO_USERS.student,
        email: 'hs.denied@khongtunhi.com',
        name: 'Bé Denied',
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
    const subPushSpy = vi.spyOn(ktnApi, 'subscribePush').mockResolvedValue({ ok: true, endpoint: cachedSub.endpoint });

    const qcNc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ncRender = render(
      <QueryClientProvider client={qcNc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <NotificationCenter />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(localStorage.getItem('ktn_push_enabled_v2')).toBeNull();
    });
    expect(subPushSpy).not.toHaveBeenCalled();
    ncRender.unmount();

    // Part B: AppShell starts granted (setting lastSyncTs), permission revoked within 1s + visibilitychange fires ->
    // MUST clear ktn_push_enabled_v2 immediately (bypassing 15s throttle!), AND course_request_pending push invalidates course-grant queries!
    vi.restoreAllMocks();
    localStorage.setItem('ktn_push_enabled_v2', '1');
    let livePermission: NotificationPermission = 'granted';
    Object.defineProperty(window, 'Notification', {
      value: {
        get permission() {
          return livePermission;
        },
        requestPermission: vi.fn().mockResolvedValue('granted'),
      },
      configurable: true,
    });
    let swHandler: ((ev: MessageEvent) => void) | null = null;
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: vi.fn().mockResolvedValue({}),
        ready: Promise.resolve({
          pushManager: { getSubscription: vi.fn().mockResolvedValue(cachedSub) },
        }),
        addEventListener: vi.fn((type: string, cb: any) => {
          if (type === 'message') swHandler = cb;
        }),
        removeEventListener: vi.fn(),
      },
      configurable: true,
    });

    useAuthStore.setState({
      user: {
        ...DEMO_USERS.admin,
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý KTN',
        role: 'admin',
      },
      isRestoring: false,
    });
    sessionStorage.setItem('ktn_v2_unread_welcomed_quanly@khongtunhi.com', '1');
    vi.spyOn(ktnApi, 'getVapidPublicKey').mockResolvedValue({
      publicKey: 'BG4yPEa0evkPFiDAtau85Mg90U2WimsmOCRZgvIqeXQzUDzts5yR75wQub8YJCSXk0sK5jN3Jc3Hbp9jIVRECPM',
    });
    vi.spyOn(ktnApi, 'subscribePush').mockResolvedValue({ ok: true, endpoint: cachedSub.endpoint });
    vi.spyOn(ktnApi, 'getNotifications').mockResolvedValue({ notifications: [], readIds: [] });
    vi.spyOn(ktnApi, 'getNotificationsSummary').mockResolvedValue({
      unreadCount: 0,
      totalCount: 0,
      latestAt: null,
    });
    vi.spyOn(ktnApi, 'getLearningProgress').mockResolvedValue({ completedLessons: [] } as never);
    vi.spyOn(ktnApi, 'getOrders').mockResolvedValue([]);
    vi.spyOn(chatApi, 'getRooms').mockResolvedValue({
      role: 'admin',
      groupRooms: [],
      privateThreads: [],
    });

    const qcApp = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invAppSpy = vi.spyOn(qcApp, 'invalidateQueries');

    render(
      <QueryClientProvider client={qcApp}>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<div>Admin Shell</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(localStorage.getItem('ktn_push_enabled_v2')).toBe('1');
    });

    // Immediately revoke permission (within <1s of initial sync) and trigger visibilitychange
    livePermission = 'denied';
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(localStorage.getItem('ktn_push_enabled_v2')).toBeNull();
    });

    // KTN_PUSH_RECEIVED with course_request_pending invalidates both admin & teacher course-grant request caches
    expect(swHandler).toBeTruthy();
    act(() => {
      swHandler!({
        data: {
          type: 'KTN_PUSH_RECEIVED',
          eventId: 'evt-creq-1',
          eventType: 'course_request_pending',
          data: {},
        },
      } as MessageEvent);
    });
    expect(invAppSpy).toHaveBeenCalledWith({ queryKey: ['ktn-admin-orders'] });
    expect(invAppSpy).toHaveBeenCalledWith({ queryKey: ['ktn-admin-course-grant-requests'] });
    expect(invAppSpy).toHaveBeenCalledWith({ queryKey: ['ktn-course-grant-requests'] });
  });
});
