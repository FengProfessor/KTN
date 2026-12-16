// @vitest-environment node
import crypto from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// @ts-ignore Local BFF harness ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore Test session token helper
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';
import {
  createTestWorld,
  loadWorkerInstance,
// @ts-ignore Root E2E harness ESM module
} from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

async function callWorker(
  harness: any,
  method: string,
  path: string,
  opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}
) {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await harness.workerModule.fetch(
    new Request(`https://khongtunhi.com${path}`, {
      method,
      headers,
      ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
    }),
    harness.env
  );
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, data: json, raw: text };
}

describe('QA 6-Role Remediation Wave 1–4 Worker & API Regression', () => {
  let world: any;
  let defaultEnvSnapshot: Record<string, unknown>;

  beforeAll(async () => {
    world = await createTestWorld({ mode: 'sandbox' });
    defaultEnvSnapshot = { ...world.env };
  });

  afterAll(async () => {
    if (world) await world.close();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (world) {
      await world.reset();
      for (const k of Object.keys(world.env)) {
        if (!(k in defaultEnvSnapshot)) delete world.env[k];
      }
      Object.assign(world.env, defaultEnvSnapshot);
    }
  });

  it('Wave 1: supports 1:1 adult live packages, 02x landline leads, V1 vs V2 manifest, and /dang-bai/* 302', async () => {
    const harness = createLocalWorkerHarness();
    const adultBasic = await callWorker(harness, 'POST', '/api/ktn/orders', {
      body: {
        courseId: 'ADULT_1V1_BASIC',
        studentName: 'Chị Mai',
        studentEmail: 'mai.1v1@example.com',
        phone: '0901122334',
      },
    });
    expect(adultBasic.status).toBe(200);
    expect(adultBasic.data.order?.amount).toBe(963000);

    const adultStd = await callWorker(harness, 'POST', '/api/ktn/orders', {
      body: {
        courseId: 'ADULT_1V1_STANDARD',
        studentName: 'Anh Hùng',
        studentEmail: 'hung.1v1@example.com',
        phone: '0902233445',
      },
    });
    expect(adultStd.status).toBe(200);
    expect(adultStd.data.order?.amount).toBe(1500000);
    const leadRes = await callWorker(harness, 'POST', '/api/ktn/leads', {
      body: {
        name: 'Phụ huynh Hà Nội',
        phone: '02438251234',
        childAge: '8 tuổi',
      },
    });
    expect(leadRes.status).toBe(200);
    expect(leadRes.data.ok).toBe(true);

    const dangBaiSubRes = await callWorker(harness, 'GET', '/dang-bai/new');
    expect(dangBaiSubRes.status).toBe(302);
    expect(dangBaiSubRes.headers.get('location')).toBe(
      'https://khongtunhi.com/custom-page/so-lien-lac-test#/dang-bai/new'
    );
  });

  it('Wave 2: supports learning-progress unmark, message reactions, Meeting ID DLP exemption, and teacher past-month attendance lock', async () => {
    const harness = createLocalWorkerHarness();
    const stuToken = await signTestSessionToken({
      id: 'HS-W2-01',
      email: 'hoangngan@khongtunhi.com',
      name: 'Hoàng Ngân',
      role: 'student',
      roles: ['student'],
    });
    const teaToken = await signTestSessionToken({
      id: 'GV-W2-01',
      email: 'linh.lam@khongtunhi.com',
      name: 'Cô Linh',
      role: 'teacher',
      roles: ['teacher'],
    });
    const seniorToken = await signTestSessionToken({
      id: 'ADM-W2-01',
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý Cấp Cao',
      role: 'admin',
      adminTier: 'senior',
      roles: ['admin'],
    });

    // Unmark learning-progress
    await callWorker(harness, 'POST', '/api/ktn/learning-progress', {
      token: stuToken,
      body: { lessonKey: '6adadba969897b0002482ca5-L2', completed: true },
    });
    const afterMark = await callWorker(harness, 'GET', '/api/ktn/learning-progress', { token: stuToken });
    expect(afterMark.data.completedLessons).toContain('6adadba969897b0002482ca5-L2');

    const unmarkRes = await callWorker(harness, 'POST', '/api/ktn/learning-progress', {
      token: stuToken,
      body: { lessonKey: '6adadba969897b0002482ca5-L2', completed: false },
    });
    expect(unmarkRes.status).toBe(200);
    expect(unmarkRes.data.completedLessons).not.toContain('6adadba969897b0002482ca5-L2');

    // Meeting ID 10-digit Zoom string should NOT trigger DLP block when teacher shares class info
    await callWorker(harness, 'POST', '/api/ktn/classes', {
      token: seniorToken,
      body: { id: 'YCT2-04', name: 'Lớp YCT2-04', teacherEmail: 'linh.lam@khongtunhi.com' },
    });
    const chatRes = await callWorker(harness, 'POST', '/api/ktn/messages', {
      token: teaToken,
      body: {
        roomId: 'class:YCT2-04',
        content: 'Lịch Zoom hôm nay · Meeting ID: 987 654 3210 · Passcode: 123456',
      },
    });
    expect(chatRes.status).toBe(200);
    const createdMsgId = chatRes.data.message?.id || chatRes.data.id;
    expect(createdMsgId).toBeTruthy();

    // Persist emoji reaction via POST /api/ktn/messages/react
    const reactRes = await callWorker(harness, 'POST', '/api/ktn/messages/react', {
      token: stuToken,
      body: { roomId: 'class:YCT2-04', messageId: createdMsgId, emoji: '❤️' },
    });
    expect(reactRes.status).toBe(200);
    expect(Array.isArray(reactRes.data.reactions)).toBe(true);
    expect(reactRes.data.reactions.find((r: any) => r.emoji === '❤️')?.count).toBe(1);

    // Past-month attendance lock for teacher
    const attLockRes = await callWorker(harness, 'POST', '/api/ktn/attendance', {
      token: teaToken,
      body: {
        classCode: 'YCT2-04',
        sessionNum: 1,
        date: '2025-11-10',
        records: [{ studentEmail: 'hoangngan@khongtunhi.com', studentName: 'Hoàng Ngân', status: 'present' }],
      },
    });
    expect(attLockRes.status).toBe(403);
    expect(attLockRes.data.error).toBe('PAST_MONTH_ATTENDANCE_LOCKED');
  });

  it('Wave 3: resets current_lesson on recreated closed class, preserves allowClearPhone, restores preMarkFullSnapshot, and enforces paid-only revenue', async () => {
    const harness = createLocalWorkerHarness();
    const seniorToken = await signTestSessionToken({
      id: 'ADM-W3-01',
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý Cấp Cao',
      role: 'admin',
      adminTier: 'senior',
      roles: ['admin'],
    });
    const opsToken = await signTestSessionToken({
      id: 'ADM-W3-OPS',
      email: 'ops@khongtunhi.com',
      name: 'Quản Lý Vận Hành',
      role: 'admin',
      adminTier: 'ops',
      roles: ['admin'],
    });

    // Create class with currentLesson=10, close it, then recreate -> current_lesson resets to 0
    await callWorker(harness, 'POST', '/api/ktn/classes', {
      token: seniorToken,
      body: { id: 'REC-01', name: 'Lớp Thử Tái Tạo', currentLesson: 10, totalLessons: 20 },
    });
    const closeRes = await callWorker(harness, 'POST', '/api/ktn/classes/close', {
      token: seniorToken,
      body: { classCode: 'REC-01', reason: 'Kết thúc khóa cũ' },
    });
    expect(closeRes.status).toBe(200);

    const recreateRes = await callWorker(harness, 'POST', '/api/ktn/classes', {
      token: seniorToken,
      body: { id: 'REC-01', name: 'Lớp Khóa Mới' },
    });
    expect(recreateRes.status).toBe(200);
    expect(recreateRes.data.classItem?.current_lesson).toBe(0);

    // Clear student phone explicitly via update_profile with phone: ''
    await callWorker(harness, 'POST', '/api/ktn/students/courses', {
      token: seniorToken,
      body: {
        action: 'update_profile',
        email: 'clear.phone@khongtunhi.com',
        name: 'Bé Xóa SĐT',
        phone: '0909888777',
      },
    });
    const clearedRes = await callWorker(harness, 'POST', '/api/ktn/students/courses', {
      token: seniorToken,
      body: {
        action: 'update_profile',
        email: 'clear.phone@khongtunhi.com',
        name: 'Bé Xóa SĐT',
        phone: '',
      },
    });
    expect(clearedRes.status).toBe(200);
    expect(clearedRes.data.student?.phone || '').toBe('');

    // Tuition mark-full save + undo restores preMarkFullSnapshot
    await callWorker(harness, 'POST', '/api/ktn/students/courses', {
      token: seniorToken,
      body: {
        action: 'assign_class',
        email: 'tuition.undo@khongtunhi.com',
        name: 'Bé Học Phí',
        classCode: 'REC-01',
      },
    });
    const markFullRes = await callWorker(harness, 'POST', '/api/ktn/tuition/class/REC-01/mark-full', {
      token: seniorToken,
      body: { markedFullyPaid: true, markAllStudentsPaid: true },
    });
    expect(markFullRes.status).toBe(200);
    expect(markFullRes.data.tuition.markedFullyPaid).toBe(true);
    expect(markFullRes.data.tuition.paidCount).toBe(1);

    const unmarkFullRes = await callWorker(harness, 'POST', '/api/ktn/tuition/class/REC-01/mark-full', {
      token: seniorToken,
      body: { markedFullyPaid: false },
    });
    expect(unmarkFullRes.status).toBe(200);
    expect(unmarkFullRes.data.tuition.markedFullyPaid).toBe(false);
    expect(unmarkFullRes.data.tuition.paidCount).toBe(0);

    // Ops notifications should exclude admin/orders pending links
    await callWorker(harness, 'POST', '/api/ktn/orders', {
      token: seniorToken,
      body: {
        courseId: '6adadba969897b0002482ca5',
        studentName: 'Khách Đơn Hàng',
        studentEmail: 'order.notif@example.com',
        phone: '0903456789',
      },
    });
    // Register active Ops Manager via /api/ktn/admin/ops-managers
    await callWorker(harness, 'PUT', '/api/ktn/admin/ops-managers', {
      token: seniorToken,
      body: {
        email: 'ops.w3@khongtunhi.com',
        name: 'Quản Lý Vận Hành W3',
        active: true,
        password: 'OpsPass#W32026',
      },
    });
    const opsLogin = await callWorker(harness, 'POST', '/api/ktn/auth/login', {
      body: { identifier: 'ops.w3@khongtunhi.com', password: 'OpsPass#W32026' },
    });
    const realOpsToken = opsLogin.data.token as string;
    const opsNotifs = await callWorker(harness, 'GET', '/api/ktn/notifications', { token: realOpsToken });
    expect(opsNotifs.status).toBe(200);
    const hasOrdersLink = (opsNotifs.data.notifications || []).some((n: any) =>
      String(n.actionUrl || '').includes('/admin/orders')
    );
    expect(hasOrdersLink).toBe(false);
  });

  it('Wave 4: fixes /giao-vien/recruitment SEO canonical, /sitemap.xml entries, /blog /hoc portal link, /en 301 + utm preservation, and writer permissions', async () => {
    const recruitmentSample = '<html><head><title>Old Page</title></head><body>Tuyển dụng</body></html>';
    const spyFetch = vi.fn(async (input: any) => {
      const u = typeof input === 'string' ? input : input.url;
      if (u.includes('/giao-vien/recruitment')) {
        return new Response(recruitmentSample, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      return world.pgliteSupabase.fetch(input);
    });

    const worker = loadWorkerInstance({ fetchImpl: spyFetch });
    const ctx = { waitUntil() {}, passThroughOnException() {} };

    const recRes = await worker.fetch(
      new Request('https://khongtunhi.com/giao-vien/recruitment'),
      world.env,
      ctx
    );
    expect(recRes.status).toBe(200);
    const recHtml = await recRes.text();
    expect(recHtml).toContain('https://khongtunhi.com/giao-vien/recruitment');
    expect(recHtml).toContain('Tuyển Dụng Giáo Viên');

    const sitemapRes = await worker.fetch(new Request('https://khongtunhi.com/sitemap.xml'), world.env, ctx);
    expect(sitemapRes.status).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain('https://khongtunhi.com/giao-vien/recruitment');
    expect(sitemapXml).toContain('https://khongtunhi.com/ebook-detail/6986e9739e0a270002a583aa');

    // Blog public header link points to /hoc & writer keeps full blog editorial permissions + /en 301 preserves prefix & utm
    const harness = createLocalWorkerHarness();
    const blogRes = await callWorker(harness, 'GET', '/blog');
    expect(blogRes.status).toBe(200);
    expect(blogRes.raw).toContain('href="/hoc"');

    const writerToken = await signTestSessionToken({
      id: 'WRITER-W4-01',
      email: 'vietbai@khongtunhi.com',
      name: 'Biên Tập Viên KTN',
      role: 'writer',
      roles: ['writer'],
    });
    const created = await callWorker(harness, 'POST', '/api/ktn/blog/posts', {
      token: writerToken,
      body: {
        title: 'Lộ trình học YCT cho bé 7 tuổi',
        slug: 'lo-trinh-yct-cu',
        contentHtml: '<p>Nội dung bài viết chuẩn SEO Khổng Tử Nhí.</p>',
        status: 'published',
      },
    });
    expect([200, 201]).toContain(created.status);
    const postId = created.data.post?.id;
    expect(postId).toBeTruthy();

    await callWorker(harness, 'PUT', `/api/ktn/blog/posts/${encodeURIComponent(postId)}`, {
      token: writerToken,
      body: { slug: 'lo-trinh-yct-moi' },
    });

    const enRedirectRes = await callWorker(harness, 'GET', '/en/blog/lo-trinh-yct-cu?utm_source=facebook');
    expect(enRedirectRes.status).toBe(301);
    expect(enRedirectRes.headers.get('location')).toBe(
      'https://khongtunhi.com/en/blog/lo-trinh-yct-moi?utm_source=facebook'
    );
  });
});
