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

  it('eliminates Teacher (/teacher) GET /api/ktn/messages/rooms Error 1102 CPU/subrequest blowup across 420+ classes, 2500+ teaching assignments, and 520+ other-class unread private threads', async () => {
    const baseTimeMs = Date.parse('2026-12-26T15:59:33.000Z');
    const todayYmd = new Date().toISOString().slice(0, 10);

    // Register dedicated live-class teacher (no assigned video courses) teaching T-MAIN-01 + 3-day substitute T-SUB-02
    harness.state.tables.ktn_teachers.push({
      code: 'GV-SCALE-TEA',
      email: 'gv.scale@khongtunhi.com',
      name: 'Cô Thu Hà',
      active: true,
      assigned_classes: ['T-MAIN-01'],
      assigned_courses: [],
      aliases: ['__class:T-MAIN-01'],
    });
    const teacherToken = signTestSessionToken({
      id: 'GV-SCALE-TEA',
      code: 'GV-SCALE-TEA',
      email: 'gv.scale@khongtunhi.com',
      name: 'Cô Thu Hà',
      role: 'teacher',
      roles: ['teacher'],
      assignedClasses: ['T-MAIN-01'],
    });

    harness.state.tables.ktn_classes.push(
      {
        id: 'T-MAIN-01',
        name: 'Lớp Chính Cô Hà',
        teacher_email: 'gv.scale@khongtunhi.com',
        teacher_code: 'GV-SCALE-TEA',
        active: true,
      },
      {
        id: 'T-SUB-02',
        name: 'Lớp Dạy Thay 3 Ngày',
        teacher_email: 'linh.lam@khongtunhi.com',
        teacher_code: 'GV-KTN-08',
        active: true,
      }
    );

    // Seed 420 other active classes with heavy schedule_config payloads
    for (let i = 1; i <= 420; i++) {
      harness.state.tables.ktn_classes.push({
        id: `OTHER-CLS-${String(i).padStart(3, '0')}`,
        name: `Lớp Khác ${i}`,
        teacher_email: 'linh.lam@khongtunhi.com',
        teacher_code: 'GV-KTN-08',
        active: true,
        schedule_config: {
          customSessions: Array.from({ length: 25 }, (_, idx) => ({
            sessionNum: idx + 1,
            topic: 'Bài giảng mở rộng '.repeat(8),
          })),
        },
      });
    }

    // Seed 2,500 historical CLASS_TEACHING_ASSIGNMENT records for other teachers + 1 active 3-day substitute assignment for gv.scale
    for (let i = 1; i <= 2500; i++) {
      harness.state.tables.ktn_dlp_alerts.push({
        id: `SUB-HIST-${i}`,
        room_id: 'CLASS_TEACHING_ASSIGNMENT',
        sender_email: 'other.gv@khongtunhi.com',
        blocked_content: JSON.stringify({
          id: `SUB-HIST-${i}`,
          type: 'substitute',
          status: 'completed',
          classCode: 'OTHER-CLS-001',
          sessionDate: '2026-10-15',
          assignedTeacherEmail: 'other.gv@khongtunhi.com',
        }),
        created_at: '2026-10-15T08:00:00.000Z',
      });
    }
    harness.state.tables.ktn_dlp_alerts.push({
      id: 'SUB-ACTIVE-TEA',
      room_id: 'CLASS_TEACHING_ASSIGNMENT',
      sender_email: 'gv.scale@khongtunhi.com',
      blocked_content: JSON.stringify({
        id: 'SUB-ACTIVE-TEA',
        type: 'substitute',
        status: 'assigned',
        classCode: 'T-SUB-02',
        sessionDate: todayYmd,
        assignedTeacherEmail: 'gv.scale@khongtunhi.com',
      }),
      created_at: new Date(baseTimeMs).toISOString(),
    });

    // Seed 520 unread 1:1 threads belonging to OTHER teachers' students + 2 belonging to Cô Hà (primary & secondary enrolled_classes)
    for (let i = 1; i <= 520; i++) {
      const em = `other.stu.${String(i).padStart(3, '0')}@khongtunhi.com`;
      harness.state.tables.ktn_students.push({
        code: `HV-OTH-${i}`,
        email: em,
        name: `HV Lớp Khác ${i}`,
        class_code: 'OTHER-CLS-001',
        account_status: 'active',
      });
      harness.state.tables.ktn_messages.push({
        id: `MSG-OTH-${i}`,
        room_id: `student:${em}`,
        sender_email: em,
        sender_name: `HV Lớp Khác ${i}`,
        sender_role: 'student',
        content: `Tin nhắn lớp khác ${i}`,
        created_at: new Date(baseTimeMs + i * 1000).toISOString(),
      });
    }

    harness.state.tables.ktn_students.push(
      {
        code: 'HV-TEA-01',
        email: 'my.stu.1@khongtunhi.com',
        name: 'Bé Minh Khôi',
        class_code: 'T-MAIN-01',
        account_status: 'active',
      },
      {
        code: 'HV-TEA-02',
        email: 'my.stu.2@khongtunhi.com',
        name: 'Bé Bảo Ngọc',
        class_code: 'OTHER-CLS-002',
        enrolled_classes: ['OTHER-CLS-002', 'T-SUB-02'],
        account_status: 'active',
      }
    );
    harness.state.tables.ktn_messages.push(
      {
        id: 'MSG-MY-1A',
        room_id: 'student:my.stu.1@khongtunhi.com',
        sender_email: 'my.stu.1@khongtunhi.com',
        sender_name: 'Bé Minh Khôi',
        sender_role: 'student',
        content: 'Cô ơi cho em hỏi bài 1',
        created_at: new Date(baseTimeMs - 50_000).toISOString(),
      },
      {
        id: 'MSG-MY-1B',
        room_id: 'student:my.stu.1@khongtunhi.com',
        sender_email: 'my.stu.1@khongtunhi.com',
        sender_name: 'Bé Minh Khôi',
        sender_role: 'student',
        content: 'Em nộp thêm ảnh vở ạ',
        created_at: new Date(baseTimeMs - 40_000).toISOString(),
      },
      {
        id: 'MSG-MY-2A',
        room_id: 'student:my.stu.2@khongtunhi.com',
        sender_email: 'my.stu.2@khongtunhi.com',
        sender_name: 'Bé Bảo Ngọc',
        sender_role: 'student',
        content: 'Cô dạy thay ơi hôm nay học trang mấy ạ?',
        created_at: new Date(baseTimeMs - 30_000).toISOString(),
      }
    );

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
          headers: { Authorization: `Bearer ${teacherToken}` },
        }),
        harness.env,
        { waitUntil: () => {} }
      );
    } finally {
      harness.state.fetchInterceptor = null;
    }

    expect(roomsRes.status).toBe(200);
    const body = await roomsRes.json();
    expect(body.ok).toBe(true);
    expect(body.role).toBe('teacher');

    // Teacher cold request stays far below Cloudflare's 50-subrequest & CPU ceilings (<= 16 subrequests)
    expect(supabaseUrls.length).toBeLessThanOrEqual(16);

    // Verify lean projections are enforced for teacher on ktn_classes, ktn_teachers, ktn_courses, and ktn_students
    expect(
      supabaseUrls.some((u) =>
        u.includes('ktn_classes?active=eq.true&select=id,name,teacher_email,teacher_code,active')
      )
    ).toBe(true);
    expect(
      supabaseUrls.some((u) =>
        u.includes('ktn_teachers?active=eq.true&select=email,code,name,active')
      )
    ).toBe(true);
    expect(
      supabaseUrls.some((u) =>
        u.includes('ktn_courses?teacher_email=ilike.gv.scale@khongtunhi.com&active=eq.true&select=course_id,teacher_email,active')
      )
    ).toBe(true);
    expect(supabaseUrls.some((u) => u.includes('ktn_courses?select=*'))).toBe(false);
    expect(
      supabaseUrls.some((u) => u.includes('other.stu.520@khongtunhi.com'))
    ).toBe(false);

    // Includes both primary class T-MAIN-01 and 3-day substitute class T-SUB-02, and zero other classes
    const groupIds = (body.groupRooms || []).map((r: any) => r.roomId);
    expect(groupIds).toContain('class:T-MAIN-01');
    expect(groupIds).toContain('class:T-SUB-02');
    expect(groupIds).not.toContain('class:OTHER-CLS-001');

    // Includes ONLY Cô Hà's 2 allowed 1:1 student threads (never starved even though timestamps are older than 520 other students!)
    const privIds = (body.privateThreads || []).map((r: any) => r.roomId);
    expect(privIds).toEqual([
      'student:my.stu.2@khongtunhi.com',
      'student:my.stu.1@khongtunhi.com',
    ]);
    const stu1Thread = (body.privateThreads || []).find(
      (r: any) => r.roomId === 'student:my.stu.1@khongtunhi.com'
    );
    expect(stu1Thread.unreadCount).toBe(2);
    expect(stu1Thread.studentName).toBe('Bé Minh Khôi');
  });

  it('filters unread 1:1 history by teacher scope for course-assigned teachers and serves 35s hot-read cache on repeat /teacher polls', async () => {
    const linhToken = signTestSessionToken({
      id: 'GV-KTN-08',
      code: 'GV-KTN-08',
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Lâm Mỹ Linh',
      role: 'teacher',
      roles: ['teacher'],
      assignedClasses: ['YCT2-04', 'YCT3-02'],
    });

    // Seed 120 unread 1:1 threads for students of another teacher's class + 1 video-only student on Cô Linh's course
    for (let i = 1; i <= 120; i++) {
      const em = `unrelated.vid.${i}@khongtunhi.com`;
      harness.state.tables.ktn_students.push({
        code: `HV-UNREL-${i}`,
        email: em,
        name: `HV Khác ${i}`,
        class_code: 'HSK1-OTHER',
        account_status: 'active',
      });
      harness.state.tables.ktn_messages.push({
        id: `MSG-UNREL-${i}`,
        room_id: `student:${em}`,
        sender_email: em,
        sender_name: `HV Khác ${i}`,
        sender_role: 'student',
        content: `Tin nhắn không thuộc phạm vi Cô Linh ${i}`,
        created_at: new Date(Date.parse('2026-12-26T10:00:00Z') + i * 1000).toISOString(),
      });
    }
    harness.state.tables.ktn_students.push({
      code: 'HV-VID-LINH',
      email: 'video.linh@khongtunhi.com',
      name: 'Học Viên Video HSK1',
      class_code: '',
      online_courses: [{ id: '6adadba969897b0002482ca5', title: 'HSK 1' }],
      account_status: 'active',
    });
    harness.state.tables.ktn_messages.push({
      id: 'MSG-VID-LINH-1',
      room_id: 'student:video.linh@khongtunhi.com',
      sender_email: 'video.linh@khongtunhi.com',
      sender_name: 'Học Viên Video HSK1',
      sender_role: 'student',
      content: 'Cô Linh ơi bài video số 3 đọc thế nào ạ?',
      created_at: '2026-12-26T11:00:00.000Z',
    });

    const queriedUrls: string[] = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      queriedUrls.push(decodeURIComponent(url));
      return fallbackFetch(input, init);
    };

    try {
      const res1 = await harness.workerModule.fetch(
        new Request('https://khongtunhi.com/api/ktn/messages/rooms', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${linhToken}`,
            'X-KTN-Enable-Summary-Cache': '1',
          },
        }),
        harness.env,
        { waitUntil: () => {} }
      );
      expect(res1.status).toBe(200);
      expect(res1.headers.get('X-KTN-Hot-Cache')).toBe('MISS');
      const d1 = await res1.json();
      expect((d1.privateThreads || []).some((r: any) => r.roomId === 'student:video.linh@khongtunhi.com')).toBe(true);
      expect((d1.privateThreads || []).some((r: any) => r.roomId.includes('unrelated.vid.'))).toBe(false);

      // Unread ktn_messages history query must NOT pull unrelated teachers' student rooms
      const msgHistQueries = queriedUrls.filter((u) => u.includes('ktn_messages?room_id=in.('));
      expect(msgHistQueries.some((u) => u.includes('unrelated.vid.'))).toBe(false);

      // Second /teacher 30s poll hits MEM hot-read cache with zero extra message/student DB queries
      const beforeSecondPoll = queriedUrls.length;
      const res2 = await harness.workerModule.fetch(
        new Request('https://khongtunhi.com/api/ktn/messages/rooms', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${linhToken}`,
            'X-KTN-Enable-Summary-Cache': '1',
          },
        }),
        harness.env,
        { waitUntil: () => {} }
      );
      expect(res2.status).toBe(200);
      expect(res2.headers.get('X-KTN-Hot-Cache')).toBe('MEM');
      const afterQueries = queriedUrls.slice(beforeSecondPoll);
      expect(afterQueries.some((u) => u.includes('ktn_messages') || u.includes('ktn_students'))).toBe(false);
    } finally {
      harness.state.fetchInterceptor = null;
    }
  });
});
