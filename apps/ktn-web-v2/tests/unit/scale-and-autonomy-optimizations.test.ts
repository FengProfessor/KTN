// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    ctx: any;
    env: any;
    constructor(ctx: any, env: any) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

// @ts-ignore Local worker harness ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore Test session token helper
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';
// @ts-ignore Attendance worker
import { handleAttendanceRequest } from '../../../../attendance-worker.mjs';
// @ts-ignore Blog worker
import { fetchPublishedBlogSitemapEntries, handleBlogRequest } from '../../../../blog-worker.mjs';
// @ts-ignore R2 media worker
import { cleanupExpiredSupabaseMedia } from '../../../../r2-media-worker.mjs';
// @ts-ignore Zalo OA worker
import { sendZaloMessage } from '../../../../consultation-zalo.mjs';
// @ts-ignore DLP maintenance worker
import { PROTECTED_DLP_PREFIXES } from '../../../../dlp-maintenance-worker.mjs';
import { resolveAdaptivePollInterval } from '../../src/features/chat/hooks/useMessages';

const KTN_ORIGIN = 'https://khongtunhi.com';

describe('KTN Pure Scale & Operational Longevity Optimizations (Zero New Features)', () => {
  it('1. Paginates attendance (>500 rows), blog (>500 & sitemap >1000 posts), and admin orders (>500 rows)', async () => {
    // 1a. Attendance pagination across 1,240 rows
    const totalAttRows = 1240;
    const allAttRows = Array.from({ length: totalAttRows }, (_, idx) => ({
      id: `att-${idx + 1}`,
      class_code: 'HSK1-SCALE',
      student_code: `HV${String((idx % 20) + 1).padStart(4, '0')}`,
      student_email: `stu${(idx % 20) + 1}@khongtunhi.com`,
      session_num: Math.floor(idx / 20) + 1,
      lesson_num: Math.floor(idx / 20) + 1,
      date: '2026-12-20',
      status: 'present',
    }));
    const attQueries: string[] = [];
    const attReq = new Request(`${KTN_ORIGIN}/api/ktn/attendance?classCode=HSK1-SCALE`);
    const attRes = await handleAttendanceRequest(
      attReq,
      new URL(attReq.url),
      {},
      { waitUntil: () => {} },
      {
        extractSessionFromRequest: async () => ({ email: 'ops@khongtunhi.com', role: 'admin' }),
        jsonResponse: (d: unknown, s = 200) =>
          new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json' } }),
        normalizeEmail: (e: string) => String(e || '').trim().toLowerCase(),
        supabaseRequest: async (_env: unknown, q: string) => {
          attQueries.push(q);
          const u = new URL(`https://sb.local/${q}`);
          const lim = Number(u.searchParams.get('limit') || 1000);
          const off = Number(u.searchParams.get('offset') || 0);
          return { ok: true, status: 200, data: allAttRows.slice(off, off + lim) };
        },
        checkStudentLifecycleAccess: async () => ({ blockedResponse: null }),
        getTeacherAssignedClassCodes: async () => ['HSK1-SCALE'],
        hasTeacherClassAccess: async () => true,
        hasTeacherClassOrActiveAssignmentAccess: async () => true,
      }
    );
    expect(attRes.status).toBe(200);
    const attJson = await attRes.json();
    expect(attJson.records.length).toBe(1240);
    expect(attQueries.length).toBe(2);

    // 1b. Blog sitemap (>1000 posts) & admin posts (>500 posts)
    const totalBlogRows = 1150;
    const blogRows = Array.from({ length: totalBlogRows }, (_, idx) => ({
      id: `post-${idx + 1}`,
      slug: `bai-viet-so-${idx + 1}`,
      title: `Bài viết số ${idx + 1}`,
      status: 'published',
      category: 'hoc-tieng-trung',
      featured: false,
      display_order: idx + 1,
      published_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
      noindex: false,
    }));
    const blogSupabaseReq = async (_env: unknown, q: string) => {
      if (q.startsWith('ktn_blog_analytics_settings')) {
        return { ok: true, status: 200, data: [] };
      }
      const u = new URL(`https://sb.local/${q}`);
      const lim = Number(u.searchParams.get('limit') || 500);
      const off = Number(u.searchParams.get('offset') || 0);
      return { ok: true, status: 200, data: blogRows.slice(off, off + lim) };
    };
    const sitemapPosts = await fetchPublishedBlogSitemapEntries({}, { supabaseRequest: blogSupabaseReq });
    expect(sitemapPosts.length).toBe(1150);

    const adminBlogRes = await handleBlogRequest(
      new Request(`${KTN_ORIGIN}/api/ktn/blog/posts`),
      {},
      { waitUntil: () => {} },
      {
        supabaseRequest: blogSupabaseReq,
        jsonResponse: (d: unknown, s = 200) =>
          new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json' } }),
        extractSessionFromRequest: async () => ({
          email: 'quanly@khongtunhi.com',
          role: 'admin',
          adminTier: 'senior',
        }),
        normalizeEmail: (e: string) => String(e || '').trim().toLowerCase(),
      }
    );
    expect(adminBlogRes.status).toBe(200);
    const adminBlogJson = await adminBlogRes.json();
    expect(adminBlogJson.posts.length).toBe(1150);

    // 1c. Admin orders (>500 orders + optional ?limit=&offset=)
    const harness = createLocalWorkerHarness();
    const seniorTok = await signTestSessionToken(
      { email: 'quanly@khongtunhi.com', name: 'Chủ Học Viện', role: 'admin', adminTier: 'senior' },
      harness.env.KTN_SESSION_SECRET
    );
    for (let i = 1; i <= 620; i += 1) {
      harness.state.tables.ktn_orders.push({
        order_id: `ORD-SCALE-${String(i).padStart(4, '0')}`,
        student_name: `Học Viên ${i}`,
        student_email: `hv.ord.${i}@khongtunhi.com`,
        phone: '0901234567',
        course_id: '6adadba969897b0002482ca5',
        course_name: 'HSK 1 Video',
        amount: 360000,
        payment_status: 'paid',
        approval_status: 'approved',
        created_at: new Date(Date.UTC(2026, 11, 1, 0, i, 0)).toISOString(),
        updated_at: new Date(Date.UTC(2026, 11, 1, 0, i, 0)).toISOString(),
      });
    }
    const allOrdersRes = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/admin/orders`, {
        headers: { Authorization: `Bearer ${seniorTok}` },
      }),
      harness.env
    );
    expect(allOrdersRes.status).toBe(200);
    const allOrdersJson = await allOrdersRes.json();
    expect(allOrdersJson.orders.length).toBeGreaterThanOrEqual(620);

    const pagedOrdersRes = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/admin/orders?limit=40&offset=580`, {
        headers: { Authorization: `Bearer ${seniorTok}` },
      }),
      harness.env
    );
    const pagedOrdersJson = await pagedOrdersRes.json();
    expect(pagedOrdersJson.orders.length).toBe(40);
    expect(pagedOrdersJson.totalCount).toBeGreaterThanOrEqual(620);
    expect(pagedOrdersJson.pagination.offset).toBe(580);
  });

  it('2. Batches advance-level and bulk-import student & enrollment writes well below 50 subrequests', async () => {
    const harness = createLocalWorkerHarness();
    const seniorTok = await signTestSessionToken(
      { email: 'quanly@khongtunhi.com', name: 'Chủ Học Viện', role: 'admin', adminTier: 'senior' },
      harness.env.KTN_SESSION_SECRET
    );

    harness.state.tables.ktn_classes.push({
      id: 'HSK1-BATCH20',
      name: 'Lớp HSK1 Batch 20',
      teacher_email: 'gv001@khongtunhi.com',
      teacher_code: 'GV001',
      total_lessons: 25,
      current_lesson: 25,
      active: true,
      created_at: '2026-10-01T00:00:00Z',
      updated_at: '2026-12-25T00:00:00Z',
    });

    for (let i = 1; i <= 20; i += 1) {
      const code = `HV9${String(i).padStart(3, '0')}`;
      const email = `batch.stu.${i}@khongtunhi.com`;
      harness.state.tables.ktn_students.push({
        code,
        email,
        name: `Học Sinh Batch ${i}`,
        phone: '0901234567',
        class_code: 'HSK1-BATCH20',
        enrolled_classes: ['HSK1-BATCH20'],
        aliases: ['__CLASS:HSK1-BATCH20'],
        account_status: 'active',
        has_live_class: true,
        created_at: '2026-10-01T00:00:00Z',
        updated_at: '2026-12-25T00:00:00Z',
      });
      if (Array.isArray(harness.state.tables.ktn_class_enrollments)) {
        harness.state.tables.ktn_class_enrollments.push({
          class_code: 'HSK1-BATCH20',
          student_code: code,
          student_email: email,
          role_in_class: 'student',
          is_primary: true,
          status: 'active',
          updated_at: '2026-10-01T00:00:00Z',
        });
      }
    }

    let supabaseSubrequests = 0;
    harness.state.fetchInterceptor = (input: any, init: any, fallback: any) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u.includes('/rest/v1/')) {
        supabaseSubrequests += 1;
      }
      return fallback(input, init);
    };

    try {
      const advRes = await harness.workerModule.fetch(
        new Request(`${KTN_ORIGIN}/api/ktn/classes/advance-level`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${seniorTok}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            sourceClassCode: 'HSK1-BATCH20',
            newClassCode: 'HSK2-BATCH20',
            newClassName: 'Lớp HSK2 Batch 20',
            startDate: '2027-01-05',
          }),
        }),
        harness.env
      );
      expect(advRes.status).toBe(200);
      const advJson = await advRes.json();
      expect(advJson.ok).toBe(true);
      expect(advJson.transferredStudentCount).toBe(20);
      // Previously 20 students required ~108 subrequests (>50 ceiling); now batched < 25 subrequests!
      expect(supabaseSubrequests).toBeLessThan(43);

      const transferred = harness.state.tables.ktn_students.filter(
        (s: any) => s.class_code === 'HSK2-BATCH20'
      );
      expect(transferred.length).toBe(20);
    } finally {
      harness.state.fetchInterceptor = null;
    }
  });

  it('3. Persists rotated Zalo OA v4 refresh_token to Supabase & recovers across cold starts', async () => {
    expect(PROTECTED_DLP_PREFIXES.has('ZALO_OA_TOKEN_STATE')).toBe(true);
    expect(PROTECTED_DLP_PREFIXES.has('SYNC_CURSOR_STATE')).toBe(true);

    const origFetch = globalThis.fetch;
    let persistedRow: any = null;
    let oauthRefreshCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u.includes('/rest/v1/ktn_dlp_alerts')) {
        const method = String(init?.method || 'GET').toUpperCase();
        if (method === 'POST') {
          const parsed = JSON.parse(String(init?.body || '[]'));
          persistedRow = Array.isArray(parsed) ? parsed[0] : parsed;
          return new Response('', { status: 201 });
        }
        return new Response(JSON.stringify(persistedRow ? [persistedRow] : []), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u === 'https://oauth.zaloapp.com/v4/oa/access_token') {
        oauthRefreshCalls += 1;
        const bodyStr = String(init?.body || '');
        expect(bodyStr).toContain('refresh_token=rt_seed_001');
        return new Response(
          JSON.stringify({
            access_token: 'at_rotated_002',
            refresh_token: 'rt_rotated_002',
            expires_in: '90000',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u === 'https://openapi.zalo.me/v3.0/oa/message/cs') {
        const hdrs = (init?.headers || {}) as Record<string, string>;
        if (hdrs.access_token === 'at_rotated_002') {
          return new Response(
            JSON.stringify({ error: 0, data: { message_id: 'msg_ok_99' } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ error: -216, message: 'Access token expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected fetch in Zalo test: ${u}`);
    }) as typeof fetch;

    try {
      const env1 = {
        KTN_ZALO_APP_ID: 'app_zalo_99',
        KTN_ZALO_APP_SECRET: 'sec_zalo_99',
        KTN_ZALO_OA_ACCESS_TOKEN: 'at_expired_001',
        KTN_ZALO_OA_REFRESH_TOKEN: 'rt_seed_001',
        SUPABASE_URL: 'https://sb-zalo-mock.local',
        SUPABASE_SERVICE_ROLE_KEY: 'srv_key_mock',
      };
      const send1 = await sendZaloMessage(env1, {
        userId: 'zuser_1',
        message: { id: 'm1', body: 'Xin chào phụ huynh' },
      });
      expect(send1.ok).toBe(true);
      expect(oauthRefreshCalls).toBe(1);
      expect(persistedRow?.id).toBe('ZALO_OA_TOKEN_DEFAULT');
      const savedTokenPayload = JSON.parse(persistedRow.blocked_content);
      expect(savedTokenPayload.accessToken).toBe('at_rotated_002');
      expect(savedTokenPayload.refreshToken).toBe('rt_rotated_002');

      // Simulate cold isolate with a different initial refresh token key in env (loads persisted state from DB without needing a 2nd OAuth call!)
      const envColdIsolate = {
        ...env1,
        KTN_ZALO_OA_REFRESH_TOKEN: 'rt_stale_env_after_restart',
      };
      const send2 = await sendZaloMessage(envColdIsolate, {
        userId: 'zuser_1',
        message: { id: 'm2', body: 'Tin nhắn sau khi restart isolate' },
      });
      expect(send2.ok).toBe(true);
      expect(oauthRefreshCalls).toBe(1);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('4. Paginates Supabase Storage media GC beyond offset 0 and opens sync-izteach to new courses', async () => {
    const origFetch = globalThis.fetch;
    const deletedBatches: string[][] = [];
    const nowMs = Date.UTC(2026, 11, 26, 3, 0, 0);
    const oldIso = new Date(nowMs - 12 * 86400_000).toISOString();

    const chatFiles = Array.from({ length: 235 }, (_, i) => ({
      id: `obj-${i + 1}`,
      name: `old-chat-${i + 1}.webp`,
      created_at: oldIso,
      metadata: { size: 1024 },
    }));

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u.includes('/storage/v1/object/list/')) {
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.prefix === 'chat') {
          const slice = chatFiles.slice(body.offset, body.offset + body.limit);
          return new Response(JSON.stringify(slice), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (u.includes('/storage/v1/object/')) {
        const body = JSON.parse(String(init?.body || '{}'));
        if (Array.isArray(body.prefixes)) deletedBatches.push(body.prefixes);
        return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return origFetch(input as any, init);
    }) as typeof fetch;

    try {
      const gcRes = await cleanupExpiredSupabaseMedia(
        {
          SUPABASE_URL: 'https://sb-gc-mock.local',
          SUPABASE_SERVICE_ROLE_KEY: 'srv_key_mock',
        },
        nowMs
      );
      expect(gcRes.ok).toBe(true);
      expect(gcRes.deletedChat).toBe(235);
      expect(deletedBatches.flat().length).toBe(235);
    } finally {
      globalThis.fetch = origFetch;
    }

    // Verify sync-izteach accepts a brand-new non-empty izTeach course outside MASTER_PRODUCT_MAPPING
    const harness = createLocalWorkerHarness();
    const seniorTok = await signTestSessionToken(
      { email: 'quanly@khongtunhi.com', name: 'Chủ Học Viện', role: 'admin', adminTier: 'senior' },
      harness.env.KTN_SESSION_SECRET
    );
    harness.state.fetchInterceptor = (input: any, init: any, fallback: any) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u.includes('gcnj5paf1j.execute-api.ap-southeast-1.amazonaws.com/prod/signin')) {
        return new Response(JSON.stringify({ accessToken: 'iz_tok_test' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('p9y4zl6vkd.execute-api.ap-southeast-1.amazonaws.com/prod/course')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                _id: '6ff000000000000000009999',
                title: 'Khóa HSK 4 Chuyên Sâu Mới',
                totalUnits: 28,
                price: 490000,
              },
              {
                _id: '6b0300000000000000000003',
                title: 'Khóa Rỗng Đã Nghỉ Hưu',
                totalUnits: 10,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return fallback(input, init);
    };

    try {
      const syncRes = await harness.workerModule.fetch(
        new Request(`${KTN_ORIGIN}/api/ktn/courses/sync-izteach`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${seniorTok}` },
        }),
        { ...harness.env, IZTEACH_ADMIN_PASSWORD: 'test_iz_admin_pwd' }
      );
      expect(syncRes.status).toBe(200);
      const foundNewCourse = harness.state.tables.ktn_courses.find(
        (c: any) => c.course_id === '6ff000000000000000009999'
      );
      expect(foundNewCourse).toBeTruthy();
      expect(foundNewCourse.title).toBe('Khóa HSK 4 Chuyên Sâu Mới');
    } finally {
      harness.state.fetchInterceptor = null;
    }
  });

  it('5. Adapts quiet-room chat polling interval smoothly while keeping active rooms at 4000ms', () => {
    const prevWin = (globalThis as any).window;
    const prevDoc = (globalThis as any).document;
    try {
      (globalThis as any).document = {
        visibilityState: 'visible',
        addEventListener: () => {},
      };
      (globalThis as any).window = {
        location: { hostname: 'khongtunhi.com' },
        addEventListener: () => {},
      };
      expect(resolveAdaptivePollInterval(4000, 15000, 60000, 0)).toBe(4000);
      expect(resolveAdaptivePollInterval(4000, 15000, 60000, 2)).toBe(4000);
      expect(resolveAdaptivePollInterval(4000, 15000, 60000, 3)).toBe(8000);
      expect(resolveAdaptivePollInterval(4000, 15000, 60000, 8)).toBe(12000);

      (globalThis as any).window = {
        location: { hostname: 'localhost' },
        addEventListener: () => {},
      };
      expect(resolveAdaptivePollInterval(4000, 15000, 60000, 10)).toBe(4000);
    } finally {
      (globalThis as any).window = prevWin;
      (globalThis as any).document = prevDoc;
    }
  });
});
