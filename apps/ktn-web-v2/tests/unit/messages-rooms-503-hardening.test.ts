import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
import { KtnApiError, ktnRequest, saveStoredSession, clearStoredSession } from '@/services/api/ktnApiClient';

function signTestSessionToken(
  payload: Record<string, any>,
  secret = 'ktn-v2-local-hmac-secret-2026',
  ttlMs = 30 * 86400 * 1000
): string {
  const jti =
    payload.jti || 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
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

describe('GET /api/ktn/messages/rooms 503 Hardening (Worker Subrequest Cap + Client GET Retry)', () => {
  let harness: any;
  let seniorAdminToken: string;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearStoredSession();
    vi.restoreAllMocks();
    harness = createLocalWorkerHarness();
    seniorAdminToken = signTestSessionToken({
      id: 'ADM-SENIOR-503',
      email: 'admin.senior@khongtunhi.com',
      name: 'Quản lý cấp cao',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'senior',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearStoredSession();
  });

  it('keeps Senior Admin GET /api/ktn/messages/rooms well below Cloudflare 50-subrequest limit with 420+ classes and 520+ unread private threads', async () => {
    const baseTimeMs = Date.parse('2026-12-17T08:00:00.000Z');

    // Seed 420 active classes with unread messages (would previously trigger unbounded group unread chunks)
    const extraClasses: any[] = [];
    const extraMessages: any[] = [];
    for (let i = 1; i <= 420; i++) {
      const code = `SCALE-${String(i).padStart(3, '0')}`;
      extraClasses.push({
        id: code,
        name: `Lớp Quy Mô ${i}`,
        teacher_email: 'linh.lam@khongtunhi.com',
        teacher_code: 'GV-KTN-08',
        active: true,
        schedule_config: { customSessions: Array.from({ length: 12 }, (_, idx) => ({ sessionNum: idx + 1 })) },
      });
      extraMessages.push({
        id: `MSG-CLS-${i}-1`,
        room_id: `class:${code}`,
        class_code: code,
        sender_email: 'linh.lam@khongtunhi.com',
        sender_name: 'Cô Lâm Mỹ Linh',
        sender_role: 'teacher',
        content: `Tin nhắn lớp ${code} #1`,
        created_at: new Date(baseTimeMs + i * 1000).toISOString(),
      });
      if (i === 420) {
        extraMessages.push({
          id: `MSG-CLS-${i}-2`,
          room_id: `class:${code}`,
          class_code: code,
          sender_email: 'linh.lam@khongtunhi.com',
          sender_name: 'Cô Lâm Mỹ Linh',
          sender_role: 'teacher',
          content: `Tin nhắn lớp ${code} #2 mới nhất`,
          created_at: new Date(baseTimeMs + i * 1000 + 500).toISOString(),
        });
      }
    }

    // Seed 520 unread 1:1 student threads (would previously run 11+ sequential unread batches + 7 select=* student chunks)
    const extraStudents: any[] = [];
    for (let i = 1; i <= 520; i++) {
      const stuEmail = `stu.scale.${String(i).padStart(3, '0')}@khongtunhi.com`;
      extraStudents.push({
        email: stuEmail,
        name: `Học Viên ${i}`,
        class_code: 'SCALE-420',
        account_status: 'active',
        online_courses: [{ id: '6adadba969897b0002482ca5', title: 'HSK Mini' }],
      });
      extraMessages.push({
        id: `MSG-PRIV-${i}-1`,
        room_id: `student:${stuEmail}`,
        class_code: null,
        sender_email: stuEmail,
        sender_name: `Học Viên ${i}`,
        sender_role: 'student',
        content: `Em hỏi bài ${i} (tin 1)`,
        created_at: new Date(baseTimeMs + 1000000 + i * 1000).toISOString(),
      });
      if (i === 520) {
        extraMessages.push({
          id: `MSG-PRIV-${i}-2`,
          room_id: `student:${stuEmail}`,
          class_code: null,
          sender_email: stuEmail,
          sender_name: `Học Viên ${i}`,
          sender_role: 'student',
          content: `Em hỏi bài ${i} (tin 2 mới nhất)`,
          created_at: new Date(baseTimeMs + 1000000 + i * 1000 + 500).toISOString(),
        });
      }
    }

    harness.state.tables.ktn_classes.push(...extraClasses);
    harness.state.tables.ktn_students.push(...extraStudents);
    harness.state.tables.ktn_messages.push(...extraMessages);

    const supabaseUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      supabaseUrls.push(decodeURIComponent(url));
      return fallbackFetch(input, init);
    };

    let roomsRes: Response;
    try {
      roomsRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/messages/rooms', {
          method: 'GET',
          headers: { Authorization: `Bearer ${seniorAdminToken}` },
        }),
        harness.env,
        { waitUntil: () => {} }
      );
    } finally {
      harness.state.fetchInterceptor = null;
    }

    expect(roomsRes.status).toBe(200);
    const data = await roomsRes.json();
    expect(data.ok).toBe(true);
    expect(data.role).toBe('admin');

    // Must stay safely under Cloudflare Workers' 50-subrequest limit (target <= 30)
    expect(supabaseUrls.length).toBeLessThanOrEqual(30);

    // Admin queries must use lean column projections instead of pulling wide schedule_config / online_courses blobs
    expect(
      supabaseUrls.some((u) => u.includes('ktn_classes?active=eq.true&select=id,name,teacher_email,teacher_code,active'))
    ).toBe(true);
    expect(
      supabaseUrls.some((u) => u.includes('ktn_teachers?active=eq.true&select=email,code,name,active'))
    ).toBe(true);
    expect(
      supabaseUrls.some((u) => u.includes('ktn_students?email=in.(') && u.includes('&select=email,name,class_code'))
    ).toBe(true);

    // Most recently active unread group room preserves exact multi-message unreadCount & preview
    const latestGroup = (data.groupRooms || []).find((r: any) => r.roomId === 'class:SCALE-420');
    expect(latestGroup).toBeDefined();
    expect(latestGroup.hasMessages).toBe(true);
    expect(latestGroup.unreadCount).toBe(2);
    expect(latestGroup.lastMessage).toContain('Tin nhắn lớp SCALE-420 #2 mới nhất');

    // Most recently active unread private thread preserves exact multi-message unreadCount & student name
    const latestPriv = (data.privateThreads || []).find(
      (r: any) => r.roomId === 'student:stu.scale.520@khongtunhi.com'
    );
    expect(latestPriv).toBeDefined();
    expect(latestPriv.hasMessages).toBe(true);
    expect(latestPriv.unreadCount).toBe(2);
    expect(latestPriv.studentName).toBe('Học Viên 520');

    // Older unread private threads beyond history batch cap STILL appear unread with preview from RPC
    const olderPriv = (data.privateThreads || []).find(
      (r: any) => r.roomId === 'student:stu.scale.001@khongtunhi.com'
    );
    expect(olderPriv).toBeDefined();
    expect(olderPriv.hasMessages).toBe(true);
    expect(olderPriv.unread).toBe(true);
    expect(olderPriv.unreadCount).toBeGreaterThanOrEqual(1);
  });

  it('stays under Cloudflare 50-subrequest limit and returns 200 even when ktn_get_rooms_latest_messages RPC fails (503 fallback)', async () => {
    for (let i = 1; i <= 350; i++) {
      const code = `FALLBACK-${String(i).padStart(3, '0')}`;
      harness.state.tables.ktn_classes.push({
        id: code,
        name: `Lớp Fallback ${i}`,
        teacher_email: 'linh.lam@khongtunhi.com',
        teacher_code: 'GV-KTN-08',
        active: true,
      });
    }

    let subrequestCount = 0;
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      subrequestCount += 1;
      if (url.includes('rpc/ktn_get_rooms_latest_messages')) {
        return new Response('Service Unavailable', { status: 503 });
      }
      return fallbackFetch(input, init);
    };

    let roomsRes: Response;
    try {
      roomsRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/messages/rooms', {
          method: 'GET',
          headers: { Authorization: `Bearer ${seniorAdminToken}` },
        }),
        harness.env,
        { waitUntil: () => {} }
      );
    } finally {
      harness.state.fetchInterceptor = null;
    }

    expect(roomsRes.status).toBe(200);
    const data = await roomsRes.json();
    expect(data.ok).toBe(true);
    expect(subrequestCount).toBeLessThanOrEqual(30);
  });

  it('retries GET /api/ktn/messages/rooms once on transient non-JSON 503 without firing watchdog error, while preserving immediate failure on JSON 503 and POST 503', async () => {
    saveStoredSession(
      {
        email: 'admin.senior@khongtunhi.com',
        name: 'Quản lý cấp cao',
        role: 'admin',
        adminTier: 'senior',
        token: seniorAdminToken,
      } as any,
      seniorAdminToken
    );

    const calls: string[] = [];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      calls.push(url);
      if (url.includes('/api/ktn/messages/rooms') && calls.filter((u) => u.includes('/api/ktn/messages/rooms')).length === 1) {
        return new Response('<html><body>503 Service Temporarily Unavailable</body></html>', {
          status: 503,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      if (url.includes('/api/ktn/messages/rooms')) {
        return new Response(JSON.stringify({ ok: true, role: 'admin', groupRooms: [], privateThreads: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const recovered = await ktnRequest<{ ok: boolean; role: string }>('/api/ktn/messages/rooms');
    expect(recovered.ok).toBe(true);
    expect(recovered.role).toBe('admin');
    expect(calls.filter((u) => u.includes('/api/ktn/messages/rooms')).length).toBe(2);
    expect(calls.some((u) => u.includes('/api/ktn/watchdog/client-error'))).toBe(false);

    // Structured JSON 503 MUST NOT retry (preserves explicit backend 503 error semantics)
    calls.length = 0;
    fetchMock.mockImplementation(async (input: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      calls.push(url);
      if (url.includes('/api/ktn/messages/rooms')) {
        return new Response(
          JSON.stringify({ ok: false, error: 'SERVER_SECRET_NOT_CONFIGURED', message: 'Thiếu cấu hình khóa.' }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    await expect(ktnRequest('/api/ktn/messages/rooms')).rejects.toMatchObject({
      status: 503,
      code: 'SERVER_SECRET_NOT_CONFIGURED',
    });
    expect(calls.filter((u) => u.includes('/api/ktn/messages/rooms')).length).toBe(1);

    // Non-idempotent POST non-JSON 503 MUST NOT retry
    calls.length = 0;
    fetchMock.mockImplementation(async (input: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      calls.push(url);
      if (url.includes('/api/ktn/messages')) {
        return new Response('503 Service Unavailable', { status: 503 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    await expect(
      ktnRequest('/api/ktn/messages', { method: 'POST', body: JSON.stringify({ roomId: 'class:YCT2-04', content: 'Hi' }) })
    ).rejects.toBeInstanceOf(KtnApiError);
    expect(calls.filter((u) => u.includes('/api/ktn/messages')).length).toBe(1);
  });
});
