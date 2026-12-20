// @vitest-environment node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error Local test harness ESM module
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-expect-error Test utils ESM module
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';
import {
  detectEmailTypoWarning,
  findSameClassDuplicateStudents,
  findScheduleOverlaps,
} from '../../src/features/admin/utils/opsInputGuards';
import type { KtnClassItem, KtnStudentRecord } from '../../src/types/ktn.types';

vi.setConfig({ testTimeout: 35_000, hookTimeout: 35_000 });

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const nodeRequire = createRequire(import.meta.url);

function loadWorkerWithCustomFetch(fetchImpl: typeof fetch) {
  let source = fs.readFileSync(path.join(REPO_ROOT, 'cloudflare-worker-sw-proxy.js'), 'utf8');
  source = source.replace(/export\s+default\s+\{/, 'module.exports = {');
  source = source.replace(
    /\bimport\s*\(\s*(['"]\.\/[^'"]+\.m?js['"])\s*\)/g,
    '__ktnDynamicImport($1)'
  );
  const moduleObj: { exports: any } = { exports: {} };
  const sandbox: Record<string, any> = {
    module: moduleObj,
    exports: moduleObj.exports,
    fetch: fetchImpl,
    caches: undefined,
    Request,
    Response,
    Headers,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    crypto: globalThis.crypto || crypto.webcrypto,
    AbortController,
    AbortSignal,
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Date,
    Math,
    JSON,
    Object,
    Array,
    ArrayBuffer,
    Uint8Array,
    Uint32Array,
    Int32Array,
    DataView,
    String,
    Number,
    Boolean,
    RegExp,
    Map,
    WeakMap,
    Set,
    Promise,
    Error,
    TypeError,
    encodeURIComponent,
    decodeURIComponent,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    __ktnDynamicImport: async (specifier: string) => {
      const target = path.resolve(REPO_ROOT, specifier);
      try {
        return await import(pathToFileURL(target).href);
      } catch {
        return nodeRequire(target);
      }
    },
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'cloudflare-worker-sw-proxy.js' });
  const exportsObj = sandbox.module.exports;
  exportsObj.__sandbox = sandbox;
  return exportsObj;
}

describe('KTN Ops Hardening, Schedule Table Migration & Input Guards', () => {
  it('1. Enforces auth on GET /api/ktn/classes, strips student teacher_email, and counts multi-class enrollments', async () => {
    const harness = createLocalWorkerHarness();
    const adminToken = await signTestSessionToken({
      id: 'ADM-01',
      email: 'quanly@khongtunhi.com',
      name: 'Quản lý',
      role: 'admin',
      roles: ['admin'],
    });
    const studentToken = await signTestSessionToken({
      id: 'STU-01',
      email: 'hoangngan@khongtunhi.com',
      name: 'Hoàng Ngân',
      role: 'student',
      roles: ['student'],
      classCode: 'YCT2-04',
    });
    const advisorToken = await signTestSessionToken({
      id: 'ADV-01',
      email: 'tuvan@khongtunhi.com',
      name: 'Tư vấn',
      role: 'advisor',
      roles: ['advisor'],
    });

    harness.state.tables.ktn_advisors.push({
      email: 'tuvan@khongtunhi.com',
      name: 'Tư vấn',
      active: true,
      role: 'advisor',
    });

    // Unauthenticated -> 401
    const unauthRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes'),
      harness.env
    );
    expect(unauthRes.status).toBe(401);

    // Advisor -> 403 ADVISOR_SCOPE_FORBIDDEN
    const advRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes', {
        headers: { Authorization: `Bearer ${advisorToken}` },
      }),
      harness.env
    );
    expect(advRes.status).toBe(403);
    const advJson = await advRes.json();
    expect(advJson.error).toBe('ADVISOR_SCOPE_FORBIDDEN');

    // Student -> 200 and teacher_email stripped
    const stuRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes', {
        headers: { Authorization: `Bearer ${studentToken}` },
      }),
      harness.env
    );
    expect(stuRes.status).toBe(200);
    const stuJson = await stuRes.json();
    expect(Array.isArray(stuJson.classes)).toBe(true);
    for (const cls of stuJson.classes) {
      expect(cls.teacher_email).toBeUndefined();
    }

    // Seed second class & multi-class enrollment for student
    harness.state.tables.ktn_classes.push({
      id: 'MULTI-B',
      name: 'Lớp Phụ B',
      teacher_code: 'GV-08',
      teacher_email: 'linh.lam@khongtunhi.com',
      active: true,
      total_lessons: 20,
      current_lesson: 1,
    });
    harness.state.tables.ktn_class_enrollments.push({
      class_code: 'MULTI-B',
      student_code: 'KTN-01',
      student_email: 'hoangngan@khongtunhi.com',
      role_in_class: 'student',
      is_primary: false,
      status: 'active',
    });

    const admRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes', {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      harness.env
    );
    expect(admRes.status).toBe(200);
    const admJson = await admRes.json();
    const multiCls = admJson.classes.find((c: any) => c.id === 'MULTI-B');
    expect(multiCls).toBeTruthy();
    expect(multiCls.studentCount).toBeGreaterThanOrEqual(1);
  });

  it('2. Syncs ktn_class_enrollments on student upsert/transfer and closes enrollments on DELETE /api/ktn/classes', async () => {
    const harness = createLocalWorkerHarness();
    const adminToken = await signTestSessionToken({
      id: 'ADM-01',
      email: 'quanly@khongtunhi.com',
      name: 'Quản lý',
      role: 'admin',
      roles: ['admin'],
    });

    harness.state.tables.ktn_classes.push(
      { id: 'CLS-A', name: 'Lớp A', active: true, total_lessons: 25, current_lesson: 0 },
      { id: 'CLS-B', name: 'Lớp B', active: true, total_lessons: 25, current_lesson: 0 }
    );

    // Provision student in CLS-A via real HTTP endpoint
    const provRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/admin/students/provision', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Học Viên Sync',
          email: 'hocvien.sync@khongtunhi.com',
          classCode: 'CLS-A',
        }),
      }),
      harness.env
    );
    expect([200, 201]).toContain(provRes.status);

    const enrolls1 = harness.state.tables.ktn_class_enrollments.filter(
      (e: any) => e.student_email === 'hocvien.sync@khongtunhi.com'
    );
    expect(enrolls1.some((e: any) => e.class_code === 'CLS-A' && e.status === 'active')).toBe(true);

    // Transfer to CLS-B via POST /api/ktn/students/courses (assign_class)
    const transferRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/students/courses', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'assign_class',
          email: 'hocvien.sync@khongtunhi.com',
          classCode: 'CLS-B',
          enrolledClasses: ['CLS-B'],
        }),
      }),
      harness.env
    );
    expect(transferRes.status).toBe(200);

    const enrolls2 = harness.state.tables.ktn_class_enrollments.filter(
      (e: any) => e.student_email === 'hocvien.sync@khongtunhi.com'
    );
    expect(enrolls2.find((e: any) => e.class_code === 'CLS-A')?.status).toBe('transferred');
    expect(enrolls2.find((e: any) => e.class_code === 'CLS-B')?.status).toBe('active');

    // Unassign class -> marks enrollment dropped
    const unassignRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/students/courses', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'assign_class',
          email: 'hocvien.sync@khongtunhi.com',
          classCode: null,
          enrolledClasses: [],
        }),
      }),
      harness.env
    );
    expect(unassignRes.status).toBe(200);
    expect(
      harness.state.tables.ktn_class_enrollments.find(
        (e: any) => e.student_email === 'hocvien.sync@khongtunhi.com' && e.class_code === 'CLS-B'
      )?.status
    ).toBe('dropped');

    // Re-seed an active enrollment row on empty archived candidate? Simulate stale active enrollment row on CLS-A when class has 0 active students in ktn_students
    harness.state.tables.ktn_class_enrollments.push({
      class_code: 'CLS-A',
      student_code: 'STALE-01',
      student_email: 'stale@khongtunhi.com',
      status: 'active',
    });

    const delRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/classes?id=CLS-A', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      harness.env
    );
    expect(delRes.status).toBe(200);
    expect(
      harness.state.tables.ktn_class_enrollments.find(
        (e: any) => e.class_code === 'CLS-A' && e.student_code === 'STALE-01'
      )?.status
    ).toBe('completed');
  });

  it('3. Reads/writes ktn_class_schedules with fallback and applies 20261206_ktn_class_schedules_v2.sql idempotently', async () => {
    const schedRows: any[] = [
      {
        class_code: 'LO1-NEW',
        day_of_week: '1,3',
        days_of_week: [1, 3],
        schedule_slots: [
          { dayOfWeek: 1, startTime: '19:30', endTime: '20:30' },
          { dayOfWeek: 3, startTime: '19:30', endTime: '20:30' },
        ],
        start_time: '19:30',
        end_time: '20:30',
        timezone: 'Asia/Ho_Chi_Minh',
        effective_from: '2026-12-01',
        effective_until: null,
        mode: 'weekly',
        meeting_url: 'https://meet.google.com/abc-defg-hij',
        custom_sessions: [],
        exceptions: [],
        status: 'confirmed',
        session_meeting_urls: { '2026-12-07|19:30': 'https://us05web.zoom.us/j/123456' },
        last_meeting_url: 'https://us05web.zoom.us/j/123456',
        last_meeting_url_at: '2026-12-06T01:00:00Z',
        updated_by: 'quanly@khongtunhi.com',
        updated_by_name: 'Quản lý',
        updated_by_role: 'admin',
        updated_at: '2026-12-06T01:00:00Z',
        history: [],
      },
    ];
    let dlpScheduleReads = 0;
    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/rest/v1/ktn_class_schedules')) {
        if ((init?.method || 'GET').toUpperCase() === 'POST') {
          const body = JSON.parse(String(init?.body || '{}'));
          schedRows.push(body);
          return new Response(JSON.stringify([body]), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify(schedRows), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/rest/v1/ktn_dlp_alerts') && url.includes('CLASS_SCHEDULE_CONFIG')) {
        dlpScheduleReads += 1;
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const worker = loadWorkerWithCustomFetch(mockFetch);
    const env = {
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
      KTN_SESSION_SECRET: 'test-secret',
    };
    const loaded: Map<string, any> = await worker.__sandbox.loadAllClassScheduleConfigs(env);
    expect(loaded.get('LO1-NEW')?.status).toBe('confirmed');
    expect(loaded.get('LO1-NEW')?.sessionMeetingUrls?.['2026-12-07|19:30']).toBe(
      'https://us05web.zoom.us/j/123456'
    );
    // Primary table had extended cols -> zero fallback queries to ktn_dlp_alerts
    expect(dlpScheduleReads).toBe(0);

    // PGlite idempotency test for 20261206_ktn_class_schedules_v2.sql (empty + existing table)
    const migSql = fs.readFileSync(
      path.join(REPO_ROOT, 'supabase/migrations/20261206_ktn_class_schedules_v2.sql'),
      'utf8'
    );
    const emptyDb = new PGlite();
    await emptyDb.exec(migSql);
    await emptyDb.exec(migSql);
    await emptyDb.close();

    const fullDb = new PGlite();
    await fullDb.exec(`
      CREATE TABLE public.ktn_class_schedules (
        class_code TEXT PRIMARY KEY,
        day_of_week TEXT DEFAULT '',
        days_of_week JSONB DEFAULT '[]'::jsonb,
        schedule_slots JSONB DEFAULT '[]'::jsonb,
        start_time TEXT NOT NULL DEFAULT '19:30',
        end_time TEXT NOT NULL DEFAULT '20:30',
        timezone TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
        effective_from TEXT,
        effective_until TEXT,
        mode TEXT NOT NULL DEFAULT 'weekly',
        meeting_url TEXT DEFAULT '',
        custom_sessions JSONB DEFAULT '[]'::jsonb,
        exceptions JSONB DEFAULT '[]'::jsonb,
        status TEXT NOT NULL DEFAULT 'unconfirmed',
        updated_by TEXT,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await fullDb.exec(migSql);
    await fullDb.exec(migSql);
    const colsRes = await fullDb.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'ktn_class_schedules'`
    );
    const colNames = colsRes.rows.map((r: any) => r.column_name);
    expect(colNames).toContain('session_meeting_urls');
    expect(colNames).toContain('history');
    await fullDb.close();
  });

  it('4. Redirects /so-lien-lac, sets 4–18 SEO meta, and cleans stale Arena active & Push QUEUED in cron', async () => {
    const dbCalls: Array<{ method: string; url: string; body: any }> = [];
    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();
      let parsedBody: any = null;
      if (init?.body) {
        try {
          parsedBody = JSON.parse(String(init.body));
        } catch {}
      }
      dbCalls.push({ method, url, body: parsedBody });
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const worker = loadWorkerWithCustomFetch(mockFetch);
    const env = {
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
      KTN_SESSION_SECRET: 'test-secret',
    };

    const redir = await worker.fetch(new Request('https://khongtunhi.com/so-lien-lac?tab=1'), env);
    expect(redir.status).toBe(302);
    expect(redir.headers.get('location')).toBe('https://khongtunhi.com/custom-page/so-lien-lac-test?tab=1');

    const seoMeta = worker.__sandbox.resolvePublicEdgeSeoMeta('/');
    expect(seoMeta.title).toContain('4–18');
    expect(seoMeta.description).toContain('4–18');

    const pending: Promise<any>[] = [];
    const ctx = { waitUntil: (p: Promise<any>) => pending.push(p) };
    await worker.scheduled(
      { cron: '0 3 * * *', scheduledTime: Date.parse('2026-12-06T03:00:00Z') },
      env,
      ctx
    );
    await Promise.all(pending);

    expect(
      dbCalls.some(
        (c) =>
          c.method === 'PATCH' &&
          c.url.includes('ktn_arena_matches?status=eq.active') &&
          c.body?.status === 'abandoned'
      )
    ).toBe(true);
    expect(
      dbCalls.some(
        (c) =>
          c.method === 'PATCH' &&
          c.url.includes('ktn_push_delivery_logs?status=eq.QUEUED') &&
          c.body?.gateway_error === 'STALE_QUEUED_TIMEOUT'
      )
    ).toBe(true);

    // Light cron phase (:05) runs stale QUEUED cleanup once while :00 quarter-hourly phase skips it
    dbCalls.length = 0;
    const pending05: Promise<any>[] = [];
    await worker.scheduled(
      { cron: '*/5 * * * *', scheduledTime: Date.parse('2026-12-06T03:05:00Z') },
      env,
      { waitUntil: (p: Promise<any>) => pending05.push(p) }
    );
    await Promise.all(pending05);
    expect(
      dbCalls.filter(
        (c) =>
          c.method === 'PATCH' &&
          c.url.includes('ktn_push_delivery_logs?status=eq.QUEUED') &&
          c.body?.gateway_error === 'STALE_QUEUED_TIMEOUT'
      )
    ).toHaveLength(1);

    dbCalls.length = 0;
    const pending00: Promise<any>[] = [];
    await worker.scheduled(
      { cron: '*/5 * * * *', scheduledTime: Date.parse('2026-12-06T03:00:00Z') },
      env,
      { waitUntil: (p: Promise<any>) => pending00.push(p) }
    );
    await Promise.all(pending00);
    expect(
      dbCalls.filter(
        (c) =>
          c.method === 'PATCH' &&
          c.url.includes('ktn_push_delivery_logs?status=eq.QUEUED') &&
          c.body?.gateway_error === 'STALE_QUEUED_TIMEOUT'
      )
    ).toHaveLength(0);
  });

  it('5. Runs Admin Daily Digest only at 08:00–08:14 VN, filters test orders, and deduplicates per day', async () => {
    const notificationsCreated: any[] = [];
    const markers = new Set<string>();
    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();
      if (url.includes('ktn_dlp_alerts') && url.includes('ADMIN_DAILY_DIGEST_RUN_')) {
        return new Response(
          JSON.stringify(markers.has('2026-12-06') ? [{ id: 'ADMIN_DAILY_DIGEST_RUN_2026-12-06' }] : []),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('ktn_dlp_alerts') && method === 'POST') {
        const b = JSON.parse(String(init?.body || '{}'));
        if (b?.reason === 'ADMIN_DAILY_DIGEST') markers.add('2026-12-06');
        return new Response(JSON.stringify([b]), { status: 201 });
      }
      if (url.includes('ktn_orders')) {
        return new Response(
          JSON.stringify([
            {
              order_id: 'ORD-REAL-1',
              student_email: 'phuhuynh@gmail.com',
              note: '\n<!--KTN_ORDER_META:{"payment_sub_status":"customer_reported"}-->',
            },
            {
              order_id: 'ORD-TEST-1',
              student_email: 'test123@gmail.com',
              note: '',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('ktn_consultations')) {
        return new Response(JSON.stringify([{ id: 'c1' }, { id: 'c2' }]), { status: 200 });
      }
      if (url.includes('ktn_classes')) {
        return new Response(
          JSON.stringify([{ id: 'HSK-FULL', total_lessons: 25, current_lesson: 26 }]),
          { status: 200 }
        );
      }
      if (url.includes('ktn_homeworks')) {
        return new Response(JSON.stringify([{ id: 'hw1' }]), { status: 200 });
      }
      if (url.includes('ktn_notifications') && method === 'POST') {
        const b = JSON.parse(String(init?.body || '{}'));
        notificationsCreated.push(b);
        return new Response(JSON.stringify(Array.isArray(b) ? b : [b]), { status: 201 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const worker = loadWorkerWithCustomFetch(mockFetch);
    const env = {
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
      KTN_SESSION_SECRET: 'test-secret',
    };

    // Outside 08:00-08:14 VN (09:00 VN = 02:00Z)
    const outsideRes = await worker.__sandbox.runAdminDailyDigestCron(env, {
      nowMs: Date.parse('2026-12-06T02:00:00Z'),
    });
    expect(outsideRes.skipped).toBe('outside_window');

    // Inside 08:00-08:14 VN (08:05 VN = 01:05Z)
    const runRes = await worker.__sandbox.runAdminDailyDigestCron(env, {
      nowMs: Date.parse('2026-12-06T01:05:00Z'),
    });
    expect(runRes.pendingOrders).toBe(1);
    expect(runRes.reportedPaidOrders).toBe(1);
    expect(runRes.waitingConsultsCount).toBe(2);
    expect(runRes.attentionClassesCount).toBe(1);
    expect(runRes.overdueHomeworkCount).toBe(1);
    expect(runRes.sent).toBeGreaterThanOrEqual(1);
    expect(notificationsCreated.length).toBeGreaterThanOrEqual(1);
    expect(notificationsCreated[0].type).toBe('admin_daily_digest');

    // Second run same day -> skipped
    const dupRes = await worker.__sandbox.runAdminDailyDigestCron(env, {
      nowMs: Date.parse('2026-12-06T01:10:00Z'),
    });
    expect(dupRes.skipped).toBe('already_sent_today');
  });

  it('6. Validates opsInputGuards (email typos, same-class duplicates, teacher & student schedule overlaps) and SW parity', () => {
    // Email typo warnings
    expect(detectEmailTypoWarning('mailan@gmai.com')?.suggestedEmail).toBe('mailan@gmail.com');
    expect(detectEmailTypoWarning('anphu123@gmail.con')?.suggestedEmail).toBe('anphu123@gmail.com');
    expect(detectEmailTypoWarning('catcat@gmailcom')?.suggestedEmail).toBe('catcat@gmail.com');
    expect(detectEmailTypoWarning('0124hv@khongtunhi.com3')?.suggestedEmail).toBe('0124hv@khongtunhi.com');
    expect(detectEmailTypoWarning('valid@gmail.com')).toBeNull();

    // Same-class duplicate students
    const students: KtnStudentRecord[] = [
      {
        code: 'KTN-01',
        email: 'a@gmail.com',
        name: 'Diệp Chi',
        class_code: 'CT11-TV4-02',
        enrolledClasses: ['CT11-TV4-02'],
        has_live_class: true,
        has_online_courses: false,
        online_courses: [],
        studentCase: 'sll_only',
        accountStatus: 'active',
      },
      {
        code: 'KTN-02',
        email: 'archived@gmail.com',
        name: 'Diệp Chi',
        class_code: 'CT11-TV4-02',
        has_live_class: true,
        has_online_courses: false,
        online_courses: [],
        studentCase: 'sll_only',
        accountStatus: 'archived',
      },
    ];
    const dupes = findSameClassDuplicateStudents('  diệp   chi ', 'CT11-TV4-02', students, 'new@gmail.com');
    expect(dupes).toHaveLength(1);
    expect(dupes[0].code).toBe('KTN-01');
    expect(findSameClassDuplicateStudents('Diệp Chi', 'CT11-TV4-02', students, 'a@gmail.com')).toHaveLength(0);

    // Schedule overlaps (teacher + student)
    const allClasses: KtnClassItem[] = [
      {
        id: 'L1',
        name: 'Lớp 1',
        teacher_code: 'GV1',
        teacher_email: 'gv1@khongtunhi.com',
        teacher_name: 'Cô A',
        schedule: '',
        total_lessons: 25,
        current_lesson: 1,
        active: true,
        scheduleConfig: {
          classCode: 'L1',
          daysOfWeek: [1, 3],
          startTime: '19:30',
          endTime: '20:30',
          timezone: 'Asia/Ho_Chi_Minh',
          effectiveFrom: '2026-11-01',
          effectiveUntil: null,
          mode: 'weekly',
          customSessions: [],
          exceptions: [],
          status: 'confirmed',
        },
      },
      {
        id: 'L2',
        name: 'Lớp 2',
        teacher_code: 'GV2',
        teacher_email: 'gv2@khongtunhi.com',
        teacher_name: 'Cô B',
        schedule: '',
        total_lessons: 25,
        current_lesson: 1,
        active: true,
        scheduleConfig: {
          classCode: 'L2',
          daysOfWeek: [1],
          startTime: '20:00',
          endTime: '21:00',
          timezone: 'Asia/Ho_Chi_Minh',
          effectiveFrom: '2026-11-01',
          effectiveUntil: null,
          mode: 'weekly',
          customSessions: [],
          exceptions: [],
          status: 'confirmed',
        },
      },
    ];
    const stuOverlapList: KtnStudentRecord[] = [
      {
        code: 'HS-OV',
        email: 'hs@khongtunhi.com',
        name: 'Bé Trùng Lịch',
        class_code: 'L-EDIT',
        enrolledClasses: ['L-EDIT', 'L2'],
        has_live_class: true,
        has_online_courses: false,
        online_courses: [],
        studentCase: 'sll_only',
        accountStatus: 'active',
      },
    ];
    const conflicts = findScheduleOverlaps({
      currentClassCode: 'L-EDIT',
      teacherEmail: 'gv1@khongtunhi.com',
      daysOfWeek: [1],
      startTime: '20:00',
      endTime: '21:00',
      allClasses,
      allStudents: stuOverlapList,
      status: 'confirmed',
    });
    expect(conflicts.teacherConflicts.some((c) => c.classId === 'L1')).toBe(true);
    expect(conflicts.studentConflicts.some((c) => c.classId === 'L2' && c.studentCode === 'HS-OV')).toBe(true);

    // SW parity + admin_daily_digest route
    const swRoot = fs.readFileSync(path.join(REPO_ROOT, 'sw.js'));
    const swPublic = fs.readFileSync(path.join(REPO_ROOT, 'apps/ktn-web-v2/public/sw.js'));
    const h1 = crypto.createHash('sha256').update(swRoot).digest('hex');
    const h2 = crypto.createHash('sha256').update(swPublic).digest('hex');
    expect(h1).toBe(h2);

    const swSandbox: Record<string, any> = {
      self: { location: { origin: 'https://khongtunhi.com' }, addEventListener: () => {} },
      URL,
      URLSearchParams,
      decodeURIComponent,
      encodeURIComponent,
    };
    swSandbox.globalThis = swSandbox;
    vm.createContext(swSandbox);
    vm.runInContext(swRoot.toString('utf8'), swSandbox);
    expect(swSandbox.resolveSwColdOpenUrl({ type: 'admin_daily_digest' })).toBe('/custom-page/so-lien-lac-test#/admin');
  });

  it('7. Multi-shift same-day schedule: worker saves/formats 2 shifts, rejects overlap with 400, computeUpcomingClassSessions respects taughtCount Map, and findScheduleOverlaps detects 2nd shift conflict', async () => {
    const worker = loadWorkerWithCustomFetch((async () => new Response('[]', { status: 200 })) as typeof fetch);
    const sb = worker.__sandbox;

    // 1. Format multi-shift display
    const formattedSingleDay = sb.formatOfficialScheduleDisplay({
      status: 'confirmed',
      daysOfWeek: [6],
      scheduleSlots: [
        { dayOfWeek: 6, startTime: '08:00', endTime: '09:30' },
        { dayOfWeek: 6, startTime: '18:00', endTime: '20:00' },
      ],
    });
    expect(formattedSingleDay).toBe('Thứ 7 (08:00–09:30, 18:00–20:00)');

    const formattedMultiDay = sb.formatOfficialScheduleDisplay({
      status: 'confirmed',
      daysOfWeek: [6, 0],
      scheduleSlots: [
        { dayOfWeek: 6, startTime: '08:00', endTime: '09:30' },
        { dayOfWeek: 6, startTime: '18:00', endTime: '20:00' },
        { dayOfWeek: 0, startTime: '19:00', endTime: '20:00' },
      ],
    });
    expect(formattedMultiDay).toBe('T7 (08:00–09:30, 18:00–20:00) · CN (19:00–20:00)');

    // 2. saveClassScheduleConfig rejects overlapping same-day shifts with 400 OVERLAPPING_WEEKLY_SCHEDULE_SLOTS
    const mockEnv = {
      SUPABASE_URL: 'https://mock.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
      KTN_SESSION_SECRET: 'test-secret',
    };
    const overlapRes = await sb.saveClassScheduleConfig(
      mockEnv,
      { email: 'quanly@khongtunhi.com', name: 'Quản lý', role: 'admin' },
      'LO7-N04',
      {
        status: 'confirmed',
        daysOfWeek: [6],
        scheduleSlots: [
          { dayOfWeek: 6, startTime: '18:00', endTime: '19:30' },
          { dayOfWeek: 6, startTime: '19:00', endTime: '20:30' },
        ],
      }
    );
    expect(overlapRes.ok).toBe(false);
    expect(overlapRes.status).toBe(400);
    expect(overlapRes.error).toBe('OVERLAPPING_WEEKLY_SCHEDULE_SLOTS');

    // 3. computeUpcomingClassSessions with taughtDates Map(date -> 1) still emits 2nd untaught shift on same Saturday
    const nowMs = Date.parse('2026-12-19T09:40:00+07:00'); // Saturday 09:40 VN
    const upcoming = sb.computeUpcomingClassSessions(
      {
        classCode: 'LO7-N04',
        status: 'confirmed',
        daysOfWeek: [6],
        scheduleSlots: [
          { dayOfWeek: 6, startTime: '08:00', endTime: '09:30' },
          { dayOfWeek: 6, startTime: '18:00', endTime: '20:00' },
        ],
        effectiveFrom: '2026-10-01',
      },
      nowMs,
      4,
      { taughtDates: new Map([['2026-12-19', 1]]) }
    );
    expect(upcoming.some((s: any) => s.date === '2026-12-19' && s.startTime === '18:00')).toBe(true);

    // 4. findScheduleOverlaps detects conflict on 2nd shift of same weekday
    const conflicts = findScheduleOverlaps({
      currentClassCode: 'LO7-EDIT',
      teacherEmail: 'gv1@khongtunhi.com',
      daysOfWeek: [6],
      startTime: '08:00',
      endTime: '09:30',
      scheduleSlots: [
        { dayOfWeek: 6, startTime: '08:00', endTime: '09:30' },
        { dayOfWeek: 6, startTime: '18:00', endTime: '19:30' },
      ],
      allClasses: [
        {
          id: 'LO7-OTHER',
          name: 'Lớp Khác',
          teacher_code: 'GV1',
          teacher_name: 'Cô Giáo 1',
          teacher_email: 'gv1@khongtunhi.com',
          schedule: '',
          total_lessons: 25,
          current_lesson: 1,
          active: true,
          scheduleConfig: {
            classCode: 'LO7-OTHER',
            daysOfWeek: [6],
            startTime: '18:30',
            endTime: '20:00',
            scheduleSlots: [{ dayOfWeek: 6, startTime: '18:30', endTime: '20:00' }],
            timezone: 'Asia/Ho_Chi_Minh',
            effectiveFrom: '2026-11-01',
            effectiveUntil: null,
            mode: 'weekly',
            customSessions: [],
            exceptions: [],
            status: 'confirmed',
          },
        },
      ],
      status: 'confirmed',
    });
    expect(conflicts.teacherConflicts.some((c) => c.classId === 'LO7-OTHER')).toBe(true);
  });
});
