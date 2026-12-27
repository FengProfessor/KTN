// @vitest-environment node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
// @ts-ignore ESM worker module
import { handleParentMeetingRequest } from '../../../../parent-meeting-worker.mjs';
// @ts-ignore ESM worker module
import { handleTuitionRequest, loadTuitionExecutiveSummary } from '../../../../tuition-worker.mjs';
// @ts-ignore ESM worker module
import { handleWatchdogRequest, signWatchdogOwnerToken } from '../../../../watchdog-worker.mjs';
import {
  cleanupExpiredSupabaseMedia,
  putObjectToSupabaseStorage,
// @ts-ignore ESM worker module
} from '../../../../r2-media-worker.mjs';
// @ts-ignore Root E2E harness
import { createTestWorld, loadWorkerInstance } from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';
// @ts-ignore Test session token helper
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';
import { buildXlsxUint8Array } from '../../src/features/admin/utils/simpleXlsxBuilder';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

function signHlsMediaToken(payload: Record<string, any>, secret: string): string {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Date.now() + 2 * 3600 * 1000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function makeFakeCtx() {
  const waits: Promise<unknown>[] = [];
  return {
    waitUntil(p: Promise<unknown>) {
      waits.push(Promise.resolve(p));
    },
    async flush() {
      await Promise.allSettled(waits);
    },
  };
}

function makeFakeR2Bucket(objects: Record<string, { body: string; contentType: string }>) {
  return {
    async get(key: string) {
      const hit = objects[key];
      if (!hit) return null;
      const bytes = new TextEncoder().encode(hit.body);
      return {
        body: bytes,
        size: bytes.byteLength,
        httpEtag: '"etag-test"',
        httpMetadata: { contentType: hit.contentType },
      };
    },
    async put() {
      return {};
    },
    async delete() {},
    async list() {
      return { objects: [], truncated: false };
    },
  };
}

function createStrictOrdersMockDeps() {
  const REAL_ORDER_COLS = new Set([
    'order_id',
    'student_email',
    'student_name',
    'phone',
    'course_id',
    'course_name',
    'amount',
    'payment_status',
    'approval_status',
    'provisioning_status',
    'approved_at',
    'approved_by',
    'note',
    'assigned_user_id',
    'last_sync_error',
    'created_at',
    'updated_at',
  ]);
  const validateSelect = (endpoint: string) => {
    const qIdx = endpoint.indexOf('?');
    if (qIdx < 0) return null;
    const params = new URLSearchParams(endpoint.slice(qIdx + 1));
    const sel = params.get('select');
    if (sel && sel !== '*') {
      for (const col of sel.split(',').map((s) => s.trim()).filter(Boolean)) {
        if (!REAL_ORDER_COLS.has(col)) {
          return { ok: false, status: 400, data: { code: '42703', message: `column ktn_orders.${col} does not exist` } };
        }
      }
    }
    return null;
  };
  return { validateSelect };
}

describe('KTN v3.14.31 — Real Behavioral Audit Remediation Suite', () => {
  it('1. OPTIONS /api/ktn/auth/session allows X-KTN-Client-Screen and exposes X-KTN-Request-Id', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    const worker = loadWorkerInstance({ fetchImpl: world.pgliteSupabase.fetch });
    const res = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/auth/session', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://www.khongtunhi.com',
          'Access-Control-Request-Method': 'GET',
          'Access-Control-Request-Headers': 'Authorization, X-KTN-Client-Screen',
        },
      }),
      world.env,
      makeFakeCtx()
    );
    expect(res.status).toBeLessThan(300);
    expect(String(res.headers.get('Access-Control-Allow-Headers') || '')).toContain('X-KTN-Client-Screen');
    expect(String(res.headers.get('Access-Control-Expose-Headers') || '')).toContain('X-KTN-Request-Id');
  });

  it('2. Private R2 homeworks/ allows students to read teacher files while blocking other students, and session-proofs/ supports co-teacher DB fallback', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    const teacherEmail = 'gv.lan@khongtunhi.com';
    const coTeacherEmail = 'gv.hoa@khongtunhi.com';
    const unrelatedTeacherEmail = 'gv.khac@khongtunhi.com';
    const stuA = 'hocvien.a@khongtunhi.com';
    const stuB = 'hocvien.b@khongtunhi.com';

    const vendor = world.env.IZTEACH_VENDOR_ID || '69896e4b7c25d30002d0d323';
    const tFolder = teacherEmail.replace(/[^a-z0-9]/g, '_');
    const bFolder = stuB.replace(/[^a-z0-9]/g, '_');
    const teacherHwKey = `homeworks/${vendor}/${tFolder}/1766700000-abc-feedback.mp3`;
    const stuBHwKey = `homeworks/${vendor}/${bFolder}/1766700000-def-bailam.pdf`;
    const proofKeyNoClass = `session-proofs/${vendor}/${tFolder}/1766700000-xyz-minhchung.jpg`;

    const r2Bucket = makeFakeR2Bucket({
      [teacherHwKey]: { body: 'fake-mp3', contentType: 'audio/mpeg' },
      [stuBHwKey]: { body: 'fake-pdf', contentType: 'application/pdf' },
      [proofKeyNoClass]: { body: 'fake-jpg', contentType: 'image/jpeg' },
    });

    const baseFetch = world.pgliteSupabase.fetch;
    const customFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes('/rest/v1/ktn_teachers')) {
        return new Response(
          JSON.stringify([
            { code: 'GV01', email: teacherEmail, name: 'Cô Lan', active: true, assigned_classes: ['HSK1-01'], aliases: [] },
            { code: 'GV02', email: coTeacherEmail, name: 'Cô Hoa', active: true, assigned_classes: ['HSK1-01'], aliases: [] },
            { code: 'GV03', email: unrelatedTeacherEmail, name: 'Cô Khác', active: true, assigned_classes: ['YCT2-99'], aliases: [] },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.includes('/rest/v1/ktn_class_sessions') && urlStr.includes('proof_image_url=ilike.')) {
        return new Response(JSON.stringify([{ class_code: 'HSK1-01' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.includes('/rest/v1/ktn_classes')) {
        return new Response(
          JSON.stringify([
            { id: 'HSK1-01', name: 'HSK 1', teacher_email: coTeacherEmail, active: true },
            { id: 'YCT2-99', name: 'YCT 2', teacher_email: unrelatedTeacherEmail, active: true },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return baseFetch(input, init);
    };

    const env = { ...world.env, KTN_MEDIA_R2: r2Bucket };
    const worker = loadWorkerInstance({ fetchImpl: customFetch });
    const stuAToken = await signTestSessionToken({ email: stuA, name: 'Bé A', role: 'student', enrolledClasses: ['HSK1-01'] }, env.KTN_SESSION_SECRET);
    const coTeacherToken = await signTestSessionToken({ email: coTeacherEmail, name: 'Cô Hoa', role: 'teacher' }, env.KTN_SESSION_SECRET);
    const unrelatedToken = await signTestSessionToken({ email: unrelatedTeacherEmail, name: 'Cô Khác', role: 'teacher' }, env.KTN_SESSION_SECRET);

    const r1 = await worker.fetch(
      new Request(`https://khongtunhi.com/api/ktn/media/r2/${teacherHwKey}`, {
        headers: { Authorization: `Bearer ${stuAToken}` },
      }),
      env,
      makeFakeCtx()
    );
    expect(r1.status).toBe(200);

    const r2 = await worker.fetch(
      new Request(`https://khongtunhi.com/api/ktn/media/r2/${stuBHwKey}`, {
        headers: { Authorization: `Bearer ${stuAToken}` },
      }),
      env,
      makeFakeCtx()
    );
    expect(r2.status).toBe(403);

    const r3 = await worker.fetch(
      new Request(`https://khongtunhi.com/api/ktn/media/r2/${proofKeyNoClass}`, {
        headers: { Authorization: `Bearer ${coTeacherToken}` },
      }),
      env,
      makeFakeCtx()
    );
    expect(r3.status).toBe(200);

    const r4 = await worker.fetch(
      new Request(`https://khongtunhi.com/api/ktn/media/r2/${proofKeyNoClass}`, {
        headers: { Authorization: `Bearer ${unrelatedToken}` },
      }),
      env,
      makeFakeCtx()
    );
    expect(r4.status).toBe(403);
  });

  it('3. parent-meeting-worker uses JSONB .cs.["CODE"] (never .cs.{CODE}) and preserves multi-class students & account_status', async () => {
    const requestedUrls: string[] = [];
    const deps = {
      jsonResponse: (data: any, status = 200) =>
        new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }),
      extractSessionFromRequest: async () => ({ email: 'admin@khongtunhi.com', role: 'admin', adminTier: 'senior' }),
      normalizeEmail: (e: string) => String(e || '').trim().toLowerCase(),
      extractStudentEnrolledClasses: (s: any) =>
        Array.from(new Set([s?.class_code, ...(Array.isArray(s?.enrolled_classes) ? s.enrolled_classes : [])].filter(Boolean))),
      extractTeacherAssignedClasses: (t: any) =>
        Array.isArray(t?.assigned_classes) ? t.assigned_classes : [],
      fetchAllKtnStudents: async () => ({
        ok: true,
        data: [
          { email: 'multi@ktn.test', code: '20260001', name: 'HS Đa Lớp', class_code: 'OTHER-01', enrolled_classes: ['OTHER-01', 'YCT2-01'], account_status: 'active', aliases: [] },
        ],
      }),
      supabaseRequest: async (_env: any, endpoint: string) => {
        requestedUrls.push(endpoint);
        if (/\.cs\.\{/.test(endpoint)) {
          return { ok: false, status: 400, data: { code: '22P02', message: 'invalid input syntax for type json' } };
        }
        if (endpoint.startsWith('ktn_classes')) {
          return { ok: true, data: [{ id: 'YCT2-01', name: 'YCT 2', teacher_email: 'gv@ktn.test', active: true }] };
        }
        if (endpoint.startsWith('ktn_students')) {
          return {
            ok: true,
            data: [
              { email: 'multi@ktn.test', code: '20260001', name: 'HS Đa Lớp', class_code: 'OTHER-01', enrolled_classes: ['OTHER-01', 'YCT2-01'], account_status: 'active', aliases: [] },
            ],
          };
        }
        if (endpoint.startsWith('ktn_teachers')) {
          return {
            ok: true,
            data: [{ code: 'GV01', email: 'gv@ktn.test', name: 'Cô GV', active: true, assigned_classes: ['YCT2-01'], aliases: [] }],
          };
        }
        return { ok: true, data: [] };
      },
      loadAllClassScheduleConfigs: async () => new Map(),
      loadAllStudentLifecycleStates: async () => new Map(),
      getNowMs: () => Date.parse('2026-12-27T02:00:00Z'),
    };

    const res = await handleParentMeetingRequest(
      new Request('https://khongtunhi.com/api/ktn/parent-meetings/classes/YCT2-01'),
      {},
      new URL('https://khongtunhi.com/api/ktn/parent-meetings/classes/YCT2-01'),
      deps
    );
    expect(res.status).toBe(200);
    expect(requestedUrls.some((u) => /\.cs\.\{/.test(u))).toBe(false);
    expect(requestedUrls.some((u) => u.includes(`enrolled_classes.cs.${encodeURIComponent('["YCT2-01"]')}`))).toBe(true);
    expect(requestedUrls.some((u) => u.includes(`assigned_classes.cs.${encodeURIComponent('["YCT2-01"]')}`))).toBe(true);
  });

  it('4. PATCH /api/ktn/orders/:id queries course_name, fails closed on DB error, and writes last_sync_error (rejects last_provisioning_error)', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    const { validateSelect } = createStrictOrdersMockDeps();
    const patchBodies: any[] = [];
    const selectedOrderUrls: string[] = [];
    const targetOrder = {
      order_id: 'ORD-REV-01',
      student_email: 'revoked.stu@khongtunhi.com',
      student_name: 'Học viên Hoàn',
      course_id: '6adadba969897b0002482ca5',
      course_name: 'HSK Mini',
      amount: 360000,
      payment_status: 'paid',
      approval_status: 'approved',
      provisioning_status: 'synced',
      assigned_user_id: 'cog-123',
    };

    const baseFetch = world.pgliteSupabase.fetch;
    const customFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || 'GET').toUpperCase();
      if (urlStr.includes('/rest/v1/ktn_orders')) {
        if (method === 'GET') {
          selectedOrderUrls.push(urlStr);
          const selErr = validateSelect(urlStr);
          if (selErr) return new Response(JSON.stringify(selErr.data), { status: 400, headers: { 'Content-Type': 'application/json' } });
          if (urlStr.includes('student_email=eq.')) {
            return new Response(JSON.stringify({ message: 'DB down' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
          }
          return new Response(JSON.stringify([targetOrder]), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (method === 'PATCH') {
          const parsed = init?.body ? JSON.parse(String(init.body)) : {};
          if ('last_provisioning_error' in parsed) {
            return new Response(JSON.stringify({ code: '42703', message: 'column last_provisioning_error does not exist' }), {
              status: 400,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          patchBodies.push(parsed);
          return new Response(JSON.stringify([{ ...targetOrder, ...parsed }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }
      return baseFetch(input, init);
    };

    const worker = loadWorkerInstance({ fetchImpl: customFetch });
    const adminToken = await signTestSessionToken(
      { email: 'quanly@khongtunhi.com', name: 'Quản lý', role: 'admin', adminTier: 'senior' },
      world.env.KTN_SESSION_SECRET
    );

    const res = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/orders/update', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ orderId: 'ORD-REV-01', cancelOrder: true }),
      }),
      world.env,
      makeFakeCtx()
    );
    expect(res.status).toBe(200);
    const json: any = await res.json();
    expect(json.revokedCourseIds || []).toEqual([]);
    const otherQuery = selectedOrderUrls.find((u) => u.includes('student_email=eq.')) || '';
    expect(otherQuery).toContain('course_name');
    const warnPatch = patchBodies.find((b) => b.provisioning_status === 'revoke_failed');
    expect(warnPatch).toBeTruthy();
    expect(typeof warnPatch.last_sync_error).toBe('string');
  });

  it('5. GET /api/ktn/admin/executive-overview uses only real ktn_orders columns (includes note & student_name)', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    const { validateSelect } = createStrictOrdersMockDeps();
    const orderSelects: string[] = [];
    const baseFetch = world.pgliteSupabase.fetch;
    const customFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes('/rest/v1/ktn_orders')) {
        orderSelects.push(urlStr);
        const selErr = validateSelect(urlStr);
        if (selErr) {
          return new Response(JSON.stringify(selErr.data), { status: 400, headers: { 'Content-Type': 'application/json' } });
        }
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return baseFetch(input, init);
    };

    const worker = loadWorkerInstance({ fetchImpl: customFetch });
    const adminToken = await signTestSessionToken(
      { email: 'quanly@khongtunhi.com', name: 'Quản lý', role: 'admin', adminTier: 'senior' },
      world.env.KTN_SESSION_SECRET
    );
    const res = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/admin/executive-overview', {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      world.env,
      makeFakeCtx()
    );
    expect(res.status).toBe(200);
    expect(orderSelects.length).toBeGreaterThan(0);
    expect(orderSelects[0]).toContain('student_name');
    expect(orderSelects[0]).toContain('note');
    expect(orderSelects[0]).not.toContain('amount_vnd');
    expect(orderSelects[0]).not.toContain('paid_at');
  });

  it('6. GET /api/ktn/media/hls-key?mt=... blocks revoked student even with NO Cookie or Authorization header (no fail-open)', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    const courseId = '6adadba969897b0002482ca5';
    const vid = '661111111111111111111111';
    const stuEmail = 'expired.student@khongtunhi.com';
    const mediaSecret = world.env.KTN_MEDIA_SECRET || world.env.KTN_SESSION_SECRET;
    const mt = signHlsMediaToken(
      { k: 'hls', u: stuEmail, j: 'sess_expired', r: 'student', c: courseId, v: vid },
      mediaSecret
    );

    const baseFetch = world.pgliteSupabase.fetch;
    const customFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes('/rest/v1/ktn_students')) {
        return new Response(
          JSON.stringify([{ email: stuEmail, code: '20269999', name: 'Expired', online_courses: [], account_status: 'active' }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return baseFetch(input, init);
    };

    const worker = loadWorkerInstance({ fetchImpl: customFetch });
    const res = await worker.fetch(
      new Request(`https://khongtunhi.com/api/ktn/media/hls-key?mt=${encodeURIComponent(mt)}&vid=${vid}`),
      world.env,
      makeFakeCtx()
    );
    expect(res.status).toBe(403);
    const json: any = await res.json();
    expect(json.error).toBe('COURSE_NOT_ENTITLED');
  });

  it('7. GET /api/ktn/students uses rpc/ktn_search_students for Vietnamese name queries and skips RPC only for class-code queries', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    let rpcHits = 0;
    const baseFetch = world.pgliteSupabase.fetch;
    const customFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes('/rest/v1/rpc/ktn_search_students')) {
        rpcHits += 1;
        return new Response(
          JSON.stringify([{ email: 'minh@ktn.test', name: 'Nguyễn Minh', code: '20260123', account_status: 'active', total_count: 1 }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return baseFetch(input, init);
    };
    const worker = loadWorkerInstance({ fetchImpl: customFetch });
    const adminToken = await signTestSessionToken(
      { email: 'quanly@khongtunhi.com', name: 'Quản lý', role: 'admin', adminTier: 'senior' },
      world.env.KTN_SESSION_SECRET
    );

    const nameRes = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/students?q=Nguy%E1%BB%85n%20Minh&includeArchived=1', {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      world.env,
      makeFakeCtx()
    );
    expect(nameRes.status).toBe(200);
    expect(rpcHits).toBe(1);

    const classRes = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/students?q=YCT2-01&includeArchived=1', {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      world.env,
      makeFakeCtx()
    );
    expect(classRes.status).toBe(200);
    expect(rpcHits).toBe(1);
  });

  it('8. POST /api/ktn/classes/advance-level fails closed (502) and does not close source class when student roster fails', async () => {
    const world = await createTestWorld({ mode: 'sandbox' });
    let classPatchedClosed = false;
    const baseFetch = world.pgliteSupabase.fetch;
    const customFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || 'GET').toUpperCase();
      if (urlStr.includes('/rest/v1/ktn_students')) {
        return new Response(JSON.stringify({ message: 'Transient DB failure' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.includes('/rest/v1/ktn_classes')) {
        if (method === 'GET') {
          return new Response(JSON.stringify([{ id: 'YCT1-01', name: 'YCT 1', active: true, teacher_email: 'gv@ktn.test' }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (method === 'PATCH' || method === 'POST') {
          classPatchedClosed = true;
        }
      }
      return baseFetch(input, init);
    };
    const worker = loadWorkerInstance({ fetchImpl: customFetch });
    const adminToken = await signTestSessionToken(
      { email: 'quanly@khongtunhi.com', name: 'Quản lý', role: 'admin', adminTier: 'senior' },
      world.env.KTN_SESSION_SECRET
    );
    const res = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/classes/advance-level', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sourceClassCode: 'YCT1-01',
          newClassCode: 'YCT2-01',
          newClassName: 'YCT 2 Mới',
          startDate: '2027-01-05',
        }),
      }),
      world.env,
      makeFakeCtx()
    );
    expect(res.status).toBe(502);
    const json: any = await res.json();
    expect(json.error).toBe('STUDENT_ROSTER_LOAD_FAILED');
    expect(classPatchedClosed).toBe(false);
  });

  it('9. watchdog-worker rejects unbound legacy tokens after passcode set and handles empty secret on /login without 500', async () => {
    const store = new Map<string, any>();
    const deps = {
      jsonResponse: (data: any, status = 200, hdrs: Record<string, string> = {}) =>
        new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...hdrs } }),
      supabaseRequest: async (_env: any, endpoint: string, opts: any = {}) => {
        if (endpoint.includes('id=eq.WD_CFG_DEFAULT')) {
          const row = store.get('WD_CFG_DEFAULT');
          return { ok: true, data: row ? [row] : [] };
        }
        if (endpoint.startsWith('ktn_dlp_alerts?on_conflict=id') && opts.method === 'POST') {
          store.set(opts.body.id, opts.body);
          return { ok: true, data: [opts.body] };
        }
        return { ok: true, data: [] };
      },
      getNowMs: () => Date.parse('2026-12-27T02:00:00Z'),
    };
    const env = { KTN_SESSION_SECRET: 'test-wd-secret-32-chars-xxxxxxxxxx', IZTEACH_ADMIN_PASSWORD: 'InitialStrongPass!' };

    const unboundToken = await signWatchdogOwnerToken(env, 86400 * 3, deps.getNowMs());
    const setPassRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/passcode', {
        method: 'POST',
        headers: { Authorization: `Bearer ${unboundToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPasscode: 'NewOwnerPass#2027' }),
      }),
      env,
      new URL('https://khongtunhi.com/api/ktn/watchdog/passcode'),
      deps
    );
    expect(setPassRes.status).toBe(200);
    const setPassJson: any = await setPassRes.json();
    expect(setPassJson.token).toBeTruthy();

    const blockedRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/overview', {
        headers: { Authorization: `Bearer ${unboundToken}` },
      }),
      env,
      new URL('https://khongtunhi.com/api/ktn/watchdog/overview'),
      deps
    );
    expect(blockedRes.status).toBe(401);

    const noSecretRes = await handleWatchdogRequest(
      new Request('https://khongtunhi.com/api/ktn/watchdog/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: 'anything' }),
      }),
      {},
      new URL('https://khongtunhi.com/api/ktn/watchdog/login'),
      deps
    );
    expect(noSecretRes.status).toBe(401);
  });

  it('10. simpleXlsxBuilder emits native OOXML <hyperlinks> + worksheet rels for >400-char signed URLs', () => {
    const url = `https://khongtunhi.com/api/ktn/media/r2/session-proofs/v/gv/proof.jpg?mt=${'x'.repeat(350)}&sig=y`;
    const bytes = buildXlsxUint8Array([
      { name: 'ChamCong', headers: ['Minh chứng'], rows: [[url]] },
    ]);
    const text = new TextDecoder().decode(bytes);
    expect(text).not.toContain('HYPERLINK(');
    expect(text).toContain('<hyperlinks>');
    expect(text).toContain('xl/worksheets/_rels/sheet1.xml.rels');
    expect(text).toContain(`Target="${url.replace(/&/g, '&amp;')}"`);
  });

  it('11. tuition-worker persists markedFullyPaidAt snapshot metadata for new joiners & includes legacy-DLP paid classes in executive summary', async () => {
    const snapStore = new Map<string, any>();
    const sqlPlan = {
      class_code: 'YCT1-SQL',
      cycle_label: 'T12/2026',
      default_amount: 500000,
      due_date: '2026-12-20',
      warn_days_before: 5,
      overlay_mode: 'gentle_banner',
      strict_lock: false,
      marked_fully_paid: false,
      bank_note: '',
      updated_by: 'admin@khongtunhi.com',
      updated_at: '2026-12-10T00:00:00Z',
    };
    const deps = {
      jsonResponse: (data: any, status = 200) =>
        new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }),
      extractSessionFromRequest: async () => ({ email: 'admin@khongtunhi.com', role: 'admin', adminTier: 'senior' }),
      normalizeEmail: (e: string) => String(e || '').trim().toLowerCase(),
      extractStudentEnrolledClasses: (s: any) => (s?.class_code ? [s.class_code] : []),
      fetchAllKtnStudents: async () => ({
        ok: true,
        data: [
          { email: 'old@ktn.test', name: 'Old Stu', class_code: 'YCT1-SQL', account_status: 'active' },
          { email: 'new@ktn.test', name: 'New Stu', class_code: 'YCT1-SQL', account_status: 'active', created_at: '2026-12-25T00:00:00Z' },
          { email: 'leg@ktn.test', name: 'Leg Stu', class_code: 'YCT2-LEGACY', account_status: 'active' },
        ],
      }),
      supabaseRequest: async (_env: any, endpoint: string, opts: any = {}) => {
        if (endpoint.startsWith('ktn_classes')) {
          return {
            ok: true,
            data: [
              { id: 'YCT1-SQL', name: 'SQL Class', active: true },
              { id: 'YCT2-LEGACY', name: 'Legacy Class', active: true },
            ],
          };
        }
        if (endpoint.startsWith('ktn_class_tuition_plans')) {
          if (opts.method === 'POST') {
            sqlPlan.marked_fully_paid = Boolean(opts.body?.marked_fully_paid);
            return { ok: true, data: [sqlPlan] };
          }
          return { ok: true, data: [sqlPlan] };
        }
        if (endpoint.startsWith('ktn_student_tuition_ledger')) {
          return { ok: true, data: [] };
        }
        if (endpoint.startsWith('ktn_dlp_alerts?on_conflict=id') && opts.method === 'POST') {
          snapStore.set(opts.body.id, opts.body);
          return { ok: true, data: [opts.body] };
        }
        if (endpoint.includes('room_id=eq.TUITION_CLASS_PLAN_SNAPSHOT')) {
          return { ok: true, data: Array.from(snapStore.values()) };
        }
        if (endpoint.includes('room_id=eq.CLASS_TUITION_CONFIG')) {
          return {
            ok: true,
            data: [
              {
                id: 'TUITION_CFG_YCT2-LEGACY',
                room_id: 'CLASS_TUITION_CONFIG',
                blocked_content: JSON.stringify({
                  classCode: 'YCT2-LEGACY',
                  defaultAmount: 600000,
                  markedFullyPaid: false,
                  students: {
                    'leg@ktn.test': {
                      email: 'leg@ktn.test',
                      status: 'paid',
                      amountDue: 600000,
                      amountPaid: 600000,
                      paidAt: '2026-12-15T00:00:00Z',
                    },
                  },
                }),
                created_at: '2026-12-15T00:00:00Z',
              },
            ],
          };
        }
        return { ok: true, data: [] };
      },
    };

    const markRes = await handleTuitionRequest(
      new Request('https://khongtunhi.com/api/ktn/tuition/class/YCT1-SQL/mark-full', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markedFullyPaid: true, markAllStudentsPaid: false }),
      }),
      {},
      new URL('https://khongtunhi.com/api/ktn/tuition/class/YCT1-SQL/mark-full'),
      deps
    );
    expect(markRes.status).toBe(200);
    const savedSnap = snapStore.get('TUITION_MARK_FULL_SNAP_YCT1-SQL');
    expect(savedSnap).toBeTruthy();
    expect(JSON.parse(savedSnap.blocked_content).__meta.markedFullyPaidAt).toBeTruthy();

    const summary = await loadTuitionExecutiveSummary({}, deps);
    expect(summary.totalCollectedVnd).toBeGreaterThanOrEqual(600000);
  });

  it('12. r2-media-worker surfaces uploadErr.cause FILE_TOO_LARGE as 413 and discovers subfolders past 100 newer files', async () => {
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () => {
        const cause = new Error('FILE_TOO_LARGE');
        const outer = new TypeError('fetch failed', { cause });
        throw outer;
      }) as any;
      const uploadRes = await putObjectToSupabaseStorage(
        { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc-key' },
        'homeworks/v/u/big.pdf',
        new ReadableStream({ start(c) { c.close(); } }),
        'application/pdf'
      );
      expect(uploadRes.ok).toBe(false);
      expect(uploadRes.status).toBe(413);
      expect(uploadRes.error).toBe('FILE_TOO_LARGE');

      const nowIso = new Date().toISOString();
      const oldIso = '2025-01-01T00:00:00.000Z';
      let listCalls = 0;
      globalThis.fetch = (async (_url: any, init: any) => {
        listCalls += 1;
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.prefix === 'chat' && body.offset === 0) {
          const page0 = Array.from({ length: 100 }, (_, i) => ({
            id: `f-${i}`,
            name: `new-${i}.mp4`,
            metadata: { size: 10 },
            created_at: nowIso,
          }));
          return new Response(JSON.stringify(page0), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (body.prefix === 'chat' && body.offset === 100) {
          return new Response(JSON.stringify([{ id: null, name: 'room-a', metadata: null, created_at: null }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (body.prefix === 'chat/room-a') {
          return new Response(JSON.stringify([{ id: 'old-1', name: 'old.mp4', metadata: { size: 10 }, created_at: oldIso }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }) as any;

      const cronRes = await cleanupExpiredSupabaseMedia(
        { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc-key' },
        Date.parse('2026-12-27T00:00:00Z')
      );
      expect(listCalls).toBeGreaterThanOrEqual(3);
      expect(cronRes.deletedChat).toBe(1);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('13. sw.js routes class_close_requested to /admin/classes for admin and /teacher for teacher', async () => {
    const swSrc = fs.readFileSync(path.join(REPO_ROOT, 'sw.js'), 'utf8');
    let handler: ((e: any) => void) | null = null;
    const openedUrls: string[] = [];
    const ctx = {
      self: {
        location: { origin: 'https://khongtunhi.com' },
        addEventListener: (ev: string, fn: any) => {
          if (ev === 'notificationclick') handler = fn;
        },
        clients: {
          matchAll: async () => [],
          openWindow: async (u: string) => {
            openedUrls.push(u);
          },
        },
      },
      URL,
      URLSearchParams,
      encodeURIComponent,
      caches: { open: async () => ({ put: async () => {}, match: async () => null }) },
      fetch: async () => new Response(''),
    };
    vm.runInNewContext(swSrc, ctx);
    expect(handler).toBeTruthy();

    const dispatchClick = async (data: Record<string, any>) => {
      let waitP: Promise<unknown> = Promise.resolve();
      handler!({
        notification: { data, close: () => {} },
        waitUntil: (p: Promise<unknown>) => {
          waitP = p;
        },
      });
      await waitP;
    };

    await dispatchClick({ eventType: 'class_close_requested', classCode: 'HSK2-03', recipientRole: 'admin' });
    await dispatchClick({ eventType: 'class_close_requested', classCode: 'HSK2-03', recipientRole: 'teacher' });
    expect(openedUrls[0]).toBe('/custom-page/so-lien-lac-test#/admin/classes?closeRequest=HSK2-03');
    expect(openedUrls[1]).toBe('/custom-page/so-lien-lac-test#/teacher?class=HSK2-03');
  });
});
