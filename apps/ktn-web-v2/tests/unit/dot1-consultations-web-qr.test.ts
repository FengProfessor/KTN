// @vitest-environment node
import crypto from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// @ts-ignore Local BFF harness ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore Test session token helper
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';
import {
  createTestWorld,
  mintKtnSession,
// @ts-ignore Root E2E harness ESM module
} from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

async function callWorker(
  harness: any,
  method: string,
  path: string,
  opts: { token?: string; body?: unknown } = {}
) {
  const headers: Record<string, string> = {};
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await harness.workerModule.fetch(
    new Request(`http://localhost${path}`, {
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
  return { status: res.status, headers: res.headers, data: json };
}

describe('Dot 1: Web Bot + Manual VietQR + Student Renewal + /hoc Redirects', () => {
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
    if (world) {
      await world.reset();
      for (const k of Object.keys(world.env)) {
        if (!(k in defaultEnvSnapshot)) delete world.env[k];
      }
      Object.assign(world.env, defaultEnvSnapshot);
    }
  });

  it('1. Enables Web Bot, catalog, 1m/3m VietQR orders, and confirm-transfer in KTN_CONSULTATION_MODE="web" without SePay API key, while keeping social/sepay/pilot gated', async () => {
    Object.assign(world.env, {
      KTN_CONSULTATION_MODE: 'web',
      KTN_SEPAY_SANDBOX: 'false',
      KTN_ZALO_SANDBOX: 'false',
      KTN_SEPAY_API_KEY: '',
      KTN_CONSULTATION_MAIL_KEY: '',
      KTN_CONSULTATION_MAIL_FROM: '',
    });

    const startRes = await world.request('/api/ktn/consultations/web/start', { method: 'POST' });
    expect(startRes.status).toBe(200);
    const webToken = startRes.json.token;

    const threadRes = await world.request('/api/ktn/consultations/web/thread', { token: webToken });
    expect(threadRes.status).toBe(200);
    expect(threadRes.json.status).toBe('bot');

    const catalogRes = await world.request('/api/ktn/consultations/web/catalog');
    expect(catalogRes.status).toBe(200);
    expect(catalogRes.json.checkoutEnabled).toBe(true);
    expect(Array.isArray(catalogRes.json.courses)).toBe(true);
    expect(catalogRes.json.courses.length).toBeGreaterThan(0);

    // 1-month order with manual VietQR (no SePay key required in 'web' mode)
    const order1m = await world.request('/api/ktn/consultations/web/order', {
      method: 'POST',
      token: webToken,
      json: {
        requestId: crypto.randomUUID(),
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '1m',
        name: 'Bé Minh Anh',
        email: 'minhanh.web@example.com',
        phone: '0901234567',
      },
    });
    expect(order1m.status).toBe(200);
    expect(order1m.json.amount).toBe(360000);
    expect(order1m.json.payment.qrUrl).toContain('https://img.vietqr.io/image/');

    // 3-month order
    const order3m = await world.request('/api/ktn/consultations/web/order', {
      method: 'POST',
      token: webToken,
      json: {
        requestId: crypto.randomUUID(),
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '3m',
        name: 'Bé Minh Anh 3M',
        email: 'minhanh3m.web@example.com',
        phone: '0901234567',
      },
    });
    expect(order3m.status).toBe(200);
    expect(order3m.json.amount).toBe(1080000);

    // Customer reports transfer -> status reflects customer_reported across refreshes
    const confirmRes = await world.request('/api/ktn/consultations/web/confirm-transfer', {
      method: 'POST',
      token: webToken,
      json: { orderId: order1m.json.id },
    });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.json.paymentSubStatus).toBe('customer_reported');

    const statusRes = await world.request(`/api/ktn/consultations/web/status?id=${order1m.json.id}`, {
      token: webToken,
    });
    expect(statusRes.status).toBe(200);
    expect(statusRes.json.paymentSubStatus).toBe('customer_reported');

    // Social & automated SePay webhooks remain blocked in 'web' mode
    const zaloRes = await world.request('/api/ktn/consultations/zalo', { method: 'POST', json: {} });
    expect(zaloRes.status).toBe(404);
    const metaRes = await world.request('/api/ktn/consultations/meta', { method: 'GET' });
    expect(metaRes.status).toBe(404);
    const sepayRes = await world.request('/api/ktn/consultations/sepay', { method: 'POST', json: {} });
    expect(sepayRes.status).toBe(404);

    // Ops Manager (registered in OPS_MANAGER_DIRECTORY) can view the consultation inbox + thread in 'web' mode
    const seniorToken = mintKtnSession({
      email: 'quanly@khongtunhi.com',
      name: 'Quản Lý Cấp Cao',
      role: 'admin',
      adminTier: 'senior',
    });
    const opsEmail = 'ops.consult@khongtunhi.com';
    const createOpsRes = await world.request('/api/ktn/admin/ops-managers', {
      method: 'PUT',
      token: seniorToken,
      json: { email: opsEmail, name: 'Ops Tư Vấn', active: true, password: 'OpsPass#2026' },
    });
    expect(createOpsRes.status).toBe(200);

    const opsToken = mintKtnSession({
      email: opsEmail,
      name: 'Ops Tư Vấn',
      role: 'admin',
      adminTier: 'ops',
    });
    const staffInbox = await world.request('/api/ktn/consultations/staff/inbox', { token: opsToken });
    expect(staffInbox.status).toBe(200);
    expect(Array.isArray(staffInbox.json.conversations)).toBe(true);
    expect(staffInbox.json.conversations.length).toBeGreaterThan(0);

    // Ops Manager also gets 200 on alerts and thread detail
    const convId = staffInbox.json.conversations[0].id;
    const opsAlerts = await world.request('/api/ktn/consultations/staff/alerts', { token: opsToken });
    expect(opsAlerts.status).toBe(200);
    const opsThread = await world.request(`/api/ktn/consultations/staff/thread/${convId}`, { token: opsToken });
    expect(opsThread.status).toBe(200);
    expect(Array.isArray(opsThread.json.orders)).toBe(true);
    expect(opsThread.json.orders.length).toBeGreaterThan(0);

    // Ops Manager can manage advisor accounts (role='advisor'), but is blocked from creating/editing manager accounts
    const createAdvisorRes = await world.request('/api/ktn/consultations/staff/advisors', {
      method: 'PUT',
      token: opsToken,
      json: { email: 'tuvan.moi@khongtunhi.com', name: 'Tư vấn mới', role: 'advisor', active: true },
    });
    expect(createAdvisorRes.status).toBe(200);
    expect(createAdvisorRes.json.advisor.role).toBe('advisor');

    const blockedCreateManager = await world.request('/api/ktn/consultations/staff/advisors', {
      method: 'PUT',
      token: opsToken,
      json: { email: 'fake.mgr@khongtunhi.com', name: 'Leo quyền', role: 'manager', active: true },
    });
    expect(blockedCreateManager.status).toBe(403);
    expect(blockedCreateManager.json.error).toBe('SENIOR_ADMIN_ONLY');

    // Existing manager account seeded by Senior Admin cannot be modified or locked by Ops Manager
    const seedMgrRes = await world.request('/api/ktn/consultations/staff/advisors', {
      method: 'PUT',
      token: seniorToken,
      json: { email: 'senior.mgr@khongtunhi.com', name: 'Quản lý Tư vấn', role: 'manager', active: true },
    });
    expect(seedMgrRes.status).toBe(200);

    const blockedEditManager = await world.request('/api/ktn/consultations/staff/advisors', {
      method: 'PUT',
      token: opsToken,
      json: { email: 'senior.mgr@khongtunhi.com', name: 'Bị hạ quyền', role: 'advisor', active: false },
    });
    expect(blockedEditManager.status).toBe(403);
    expect(blockedEditManager.json.error).toBe('SENIOR_ADMIN_ONLY');

    // Consultation report masks revenue to null for Ops Manager while Senior Admin sees numeric revenue
    const opsReportRes = await world.request('/api/ktn/consultations/staff/report', { token: opsToken });
    expect(opsReportRes.status).toBe(200);
    expect(opsReportRes.json.revenue).toBeNull();

    const seniorReportRes = await world.request('/api/ktn/consultations/staff/report', { token: seniorToken });
    expect(seniorReportRes.status).toBe(200);
    expect(typeof seniorReportRes.json.revenue).toBe('number');

    // Pilot mode keeps /web/order blocked (404)
    Object.assign(world.env, { KTN_CONSULTATION_MODE: 'pilot', KTN_SEPAY_SANDBOX: 'false' });
    const pilotOrder = await world.request('/api/ktn/consultations/web/order', {
      method: 'POST',
      token: webToken,
      json: {
        requestId: crypto.randomUUID(),
        courseId: '6adadba969897b0002482ca5',
        name: 'Pilot Blocked',
        email: 'pilot@example.com',
        phone: '0901234567',
      },
    });
    expect(pilotOrder.status).toBe(404);
  });

  it('2. Allows expired course renewal via POST /api/ktn/orders (3m=1080k) while keeping 409 for active long-term courses, and redirects /hoc & /?login=1', async () => {
    const harness = createLocalWorkerHarness();
    const expiredEmail = 'hv.expired.renew@khongtunhi.com';
    const activeEmail = 'hv.active.owned@khongtunhi.com';

    harness.state.tables.ktn_students.push(
      {
        code: '20269901',
        email: expiredEmail,
        name: 'Bé Hết Hạn',
        phone: '0912345678',
        account_status: 'active',
        online_courses: [
          {
            id: '6adadba969897b0002482ca5',
            expiresAt: '2025-01-01T23:59:59.999Z',
            limitTime: '2025-01-01',
            isExpired: true,
          },
        ],
      },
      {
        code: '20269902',
        email: activeEmail,
        name: 'Bé Còn Hạn Dài',
        phone: '0912345679',
        account_status: 'active',
        online_courses: [
          {
            id: '6adadba969897b0002482ca5',
            expiresAt: '2028-12-31T23:59:59.999Z',
            limitTime: '2028-12-31',
            isExpired: false,
          },
        ],
      }
    );

    const expiredToken = await signTestSessionToken({
      id: '20269901',
      email: expiredEmail,
      name: 'Bé Hết Hạn',
      role: 'student',
      roles: ['student'],
    });
    const activeToken = await signTestSessionToken({
      id: '20269902',
      email: activeEmail,
      name: 'Bé Còn Hạn Dài',
      role: 'student',
      roles: ['student'],
    });

    const renewRes = await callWorker(harness, 'POST', '/api/ktn/orders', {
      token: expiredToken,
      body: {
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '3m',
        isRenewal: true,
        phone: '0912345678',
        source: 'authenticated_student',
      },
    });
    expect(renewRes.status).toBe(200);
    expect(renewRes.data.ok).toBe(true);
    expect(renewRes.data.order.amount).toBe(1080000);
    expect(renewRes.data.paymentInfo.qrUrl).toContain('https://img.vietqr.io/image/');

    const blockedActiveRes = await callWorker(harness, 'POST', '/api/ktn/orders', {
      token: activeToken,
      body: {
        courseId: '6adadba969897b0002482ca5',
        durationPreset: '1m',
        phone: '0912345679',
        source: 'authenticated_student',
      },
    });
    expect(blockedActiveRes.status).toBe(409);
    expect(blockedActiveRes.data.error).toBe('COURSE_ALREADY_OWNED');

    // Clean /hoc and /?login=1 redirects
    const hocRes = await callWorker(harness, 'GET', '/hoc');
    expect(hocRes.status).toBe(302);
    expect(hocRes.headers.get('Location')).toBe('http://localhost/custom-page/so-lien-lac-test#/login');

    const legacyLoginRes = await callWorker(harness, 'GET', '/?login=1&lang=en');
    expect(legacyLoginRes.status).toBe(302);
    expect(legacyLoginRes.headers.get('Location')).toBe('http://localhost/custom-page/so-lien-lac-test?lang=en#/login');
  });

  it('transitions waiting consultation to open on direct manager reply and preserves updated_at on empty 24h cron auto-close', async () => {
    const harness = createLocalWorkerHarness();
    const adminToken = await signTestSessionToken({
      id: 'ADMIN-1',
      email: 'quanly@khongtunhi.com',
      name: 'Quản lý KTN',
      role: 'admin',
      roles: ['admin'],
    });
    const waitingId = crypto.randomUUID();
    const staleEmptyId = crypto.randomUUID();
    const oldUpdatedAt = '2026-12-15T10:15:00.000Z';

    harness.state.tables.ktn_consultations.push(
      {
        id: waitingId,
        channel: 'web',
        external_id: 'lead-' + waitingId,
        status: 'waiting',
        owner_email: null,
        customer_name: 'Phụ huynh Chờ Nhận',
        created_at: '2026-11-27T11:20:32.000Z',
        updated_at: '2026-11-27T11:20:32.000Z',
        queued_at: '2026-11-27T11:20:32.000Z',
        last_customer_at: '2026-11-27T11:20:32.000Z',
        last_reply_at: null,
        first_reply_at: null,
        ticket_code: null,
      },
      {
        id: staleEmptyId,
        channel: 'web',
        external_id: 'blog-' + staleEmptyId,
        status: 'bot',
        owner_email: null,
        created_at: oldUpdatedAt,
        updated_at: oldUpdatedAt,
        last_customer_at: null,
        last_reply_at: null,
        ticket_code: null,
      }
    );

    const replyRes = await callWorker(
      harness,
      'POST',
      `/api/ktn/consultations/staff/thread/${waitingId}/reply`,
      {
        token: adminToken,
        body: {
          request_id: crypto.randomUUID(),
          body: 'Chào phụ huynh, trung tâm đã nhận thông tin ạ.',
        },
      }
    );
    expect(replyRes.status).toBe(200);
    expect(replyRes.data.conversation?.status).toBe('open');
    expect(replyRes.data.conversation?.owner_email).toBe('quanly@khongtunhi.com');

    const waitPromises: Promise<unknown>[] = [];
    await harness.workerModule.scheduled(
      { cron: '*/5 * * * *', scheduledTime: Date.now() },
      harness.env,
      { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) }
    );
    await Promise.allSettled(waitPromises);

    const closedEmpty = harness.state.tables.ktn_consultations.find((c: any) => c.id === staleEmptyId);
    expect(closedEmpty?.status).toBe('closed');
    expect(closedEmpty?.outcome).toBe('no_response');
    expect(closedEmpty?.updated_at).toBe(oldUpdatedAt);
    expect(closedEmpty?.resolved_at).toBeTruthy();

    // Hides silent 0-message auto-closed rows in default inbox, supports hasPhone=1, global /flags, and safe /cleanup-stale
    const staleAnonOpenId = crypto.randomUUID();
    const stalePhoneOpenId = crypto.randomUUID();
    const fourteenDaysAgo = new Date(Date.now() - 14 * 86400_000).toISOString();
    harness.state.tables.ktn_consultations.push(
      {
        id: staleAnonOpenId,
        channel: 'web',
        external_id: 'anon-' + staleAnonOpenId,
        status: 'open',
        owner_email: 'quanly@khongtunhi.com',
        customer_name: null,
        customer_phone: null,
        ticket_code: null,
        created_at: fourteenDaysAgo,
        updated_at: fourteenDaysAgo,
        last_customer_at: null,
        last_reply_at: null,
      },
      {
        id: stalePhoneOpenId,
        channel: 'web',
        external_id: 'phone-' + stalePhoneOpenId,
        status: 'open',
        owner_email: 'quanly@khongtunhi.com',
        customer_name: 'Phụ huynh Có SĐT',
        customer_phone: '0987654321',
        ticket_code: null,
        created_at: fourteenDaysAgo,
        updated_at: fourteenDaysAgo,
        last_customer_at: fourteenDaysAgo,
        last_reply_at: null,
      }
    );
    harness.state.tables.ktn_consultation_flags.push({
      message_id: crypto.randomUUID(),
      consultation_id: waitingId,
      category: 'price',
      excerpt: 'Học phí test',
      reason: 'Kiểm tra giá',
      status: 'pending',
      created_at: new Date().toISOString(),
    });

    const defaultInbox = await callWorker(harness, 'GET', '/api/ktn/consultations/staff/inbox', { token: adminToken });
    expect(defaultInbox.status).toBe(200);
    expect(defaultInbox.data.conversations.some((c: any) => c.id === staleEmptyId)).toBe(false);
    expect(defaultInbox.data.conversations.some((c: any) => c.id === waitingId)).toBe(true);

    const phoneInbox = await callWorker(harness, 'GET', '/api/ktn/consultations/staff/inbox?hasPhone=1', { token: adminToken });
    expect(phoneInbox.status).toBe(200);
    expect(phoneInbox.data.conversations.some((c: any) => c.id === stalePhoneOpenId)).toBe(true);
    expect(phoneInbox.data.conversations.some((c: any) => c.id === staleAnonOpenId)).toBe(false);

    const globalFlagsRes = await callWorker(harness, 'GET', '/api/ktn/consultations/staff/flags', { token: adminToken });
    expect(globalFlagsRes.status).toBe(200);
    expect(globalFlagsRes.data.flags.length).toBeGreaterThanOrEqual(1);

    const cleanupRes = await callWorker(harness, 'POST', '/api/ktn/consultations/staff/cleanup-stale', {
      token: adminToken,
      body: { minAgeDays: 7 },
    });
    expect(cleanupRes.status).toBe(200);
    expect(cleanupRes.data.archivedCount).toBe(1);
    const cleanedAnon = harness.state.tables.ktn_consultations.find((c: any) => c.id === staleAnonOpenId);
    const keptPhone = harness.state.tables.ktn_consultations.find((c: any) => c.id === stalePhoneOpenId);
    expect(cleanedAnon?.status).toBe('closed');
    expect(cleanedAnon?.updated_at).toBe(fourteenDaysAgo);
    expect(keptPhone?.status).toBe('open');
  });
});
