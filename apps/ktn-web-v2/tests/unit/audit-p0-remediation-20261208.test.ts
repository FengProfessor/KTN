// @vitest-environment node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it, vi } from 'vitest';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
// @ts-ignore
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

vi.setConfig({ testTimeout: 35_000, hookTimeout: 35_000 });

async function callApi(
  harness: any,
  method: string,
  reqPath: string,
  token?: string,
  body?: unknown
) {
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await harness.workerModule.fetch(
    new Request(`http://localhost${reqPath}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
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
  return { status: res.status, data: json };
}

describe('KTN P0 Audit Remediation Verification (2026-12-08)', () => {
  it('1. Blocks ops privilege escalations on /provision and /course-duration while keeping finite ops grants intact', async () => {
    const harness = createLocalWorkerHarness();
    const seniorToken = await signTestSessionToken({
      id: 'ADM-SEN-1',
      email: 'quanly@khongtunhi.com',
      name: 'Quản lý cấp cao',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'senior',
    });

    await callApi(harness, 'PUT', '/api/ktn/admin/ops-managers', seniorToken, {
      email: 'ops.test@khongtunhi.com',
      name: 'Ops Test',
      active: true,
      password: 'OpsPassword#123',
    });

    const opsLogin = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: 'ops.test@khongtunhi.com',
      password: 'OpsPassword#123',
    });
    expect(opsLogin.status).toBe(200);
    const opsToken = opsLogin.data.token as string;

    // Seed student with course
    await callApi(harness, 'POST', '/api/ktn/admin/students/provision', seniorToken, {
      email: 'stu.escalation@khongtunhi.com',
      name: 'Học Viên Escalation',
      courseIds: ['6adadba969897b0002482ca5'],
      durationPreset: '1m',
    });

    // Ops MUST be blocked from replaceCourses / replaceClass / unlimited via /provision
    for (const badBody of [
      { email: 'stu.escalation@khongtunhi.com', name: 'X', replaceCourses: true, courseIds: [] },
      { email: 'stu.escalation@khongtunhi.com', name: 'X', replaceClass: true, classCode: null },
      { email: 'stu.escalation@khongtunhi.com', name: 'X', courseIds: ['6adadba969897b0002482ca5'], durationPreset: 'unlimited' },
    ]) {
      const res = await callApi(harness, 'POST', '/api/ktn/admin/students/provision', opsToken, badBody);
      expect(res.status).toBe(403);
      expect(res.data.error).toBe('SENIOR_ADMIN_ONLY');
    }

    // Ops MUST be blocked from mode=set_from_now or preset=unlimited on /course-duration
    for (const badDur of [
      { studentEmail: 'stu.escalation@khongtunhi.com', courseId: '6adadba969897b0002482ca5', preset: '1d', mode: 'set_from_now' },
      { studentEmail: 'stu.escalation@khongtunhi.com', courseId: '6adadba969897b0002482ca5', preset: 'unlimited', mode: 'extend_from_current' },
    ]) {
      const res = await callApi(harness, 'POST', '/api/ktn/admin/students/course-duration', opsToken, badDur);
      expect(res.status).toBe(403);
      expect(res.data.error).toBe('SENIOR_ADMIN_ONLY');
    }

    // Ops CAN still extend_from_current with finite preset
    const okExtend = await callApi(harness, 'POST', '/api/ktn/admin/students/course-duration', opsToken, {
      studentEmail: 'stu.escalation@khongtunhi.com',
      courseId: '6adadba969897b0002482ca5',
      preset: '1m',
      mode: 'extend_from_current',
    });
    expect(okExtend.status).toBe(200);
    expect(okExtend.data.ok).toBe(true);

    // Ops MUST NOT be falsely blocked when provisioning a student with NO video courses even if stale client sends durationPreset='unlimited'
    const okNoCourseOpsProvision = await callApi(harness, 'POST', '/api/ktn/admin/students/provision', opsToken, {
      email: 'stu.ops.nocourse@khongtunhi.com',
      name: 'Bé Lớp Trực Tiếp',
      classCode: 'YCT2-04',
      courseIds: [],
      durationPreset: 'unlimited',
    });
    expect(okNoCourseOpsProvision.status).toBe(200);
    expect(okNoCourseOpsProvision.data.ok).toBe(true);

    // Ops MUST be blocked from granting unlimited duration via POST /api/ktn/students/courses, while finite '1m' succeeds
    const blockedCourseGrant = await callApi(harness, 'POST', '/api/ktn/students/courses', opsToken, {
      email: 'stu.escalation@khongtunhi.com',
      action: 'grant',
      courseIds: ['6adadba969897b0002482ca5'],
      durationPreset: 'unlimited',
    });
    expect(blockedCourseGrant.status).toBe(403);
    expect(blockedCourseGrant.data.error).toBe('SENIOR_ADMIN_ONLY');

    const okFiniteCourseGrant = await callApi(harness, 'POST', '/api/ktn/students/courses', opsToken, {
      email: 'stu.escalation@khongtunhi.com',
      action: 'grant',
      courseIds: ['6adadba969897b0002482ca5'],
      durationPreset: '1m',
    });
    expect(okFiniteCourseGrant.status).toBe(200);
    expect(okFiniteCourseGrant.data.ok).toBe(true);

    // Ops MUST be blocked from omitting durationPreset when granting video courses via /provision or /students/courses
    const blockedProvisionMissingDuration = await callApi(harness, 'POST', '/api/ktn/admin/students/provision', opsToken, {
      email: 'stu.ops.missingdur@khongtunhi.com',
      name: 'Bé Thiếu Thời Hạn',
      courseIds: ['6adadba969897b0002482ca5'],
    });
    expect(blockedProvisionMissingDuration.status).toBe(403);
    expect(blockedProvisionMissingDuration.data.error).toBe('SENIOR_ADMIN_ONLY');

    const blockedCoursesMissingDuration = await callApi(harness, 'POST', '/api/ktn/students/courses', opsToken, {
      email: 'stu.escalation@khongtunhi.com',
      action: 'grant',
      courseIds: ['6adadba969897b0002482ca5'],
    });
    expect(blockedCoursesMissingDuration.status).toBe(403);
    expect(blockedCoursesMissingDuration.data.error).toBe('SENIOR_ADMIN_ONLY');

    // Senior grants an unlimited course -> Ops MUST be blocked from calling /course-duration on that unlimited course (preventing accidental downgrade)
    const seniorGrantUnlimited = await callApi(harness, 'POST', '/api/ktn/admin/students/provision', seniorToken, {
      email: 'stu.unlimited.protect@khongtunhi.com',
      name: 'Bé Khóa Vĩnh Viễn',
      courseIds: ['6adadba969897b0002482ca5'],
      durationPreset: 'unlimited',
    });
    expect(seniorGrantUnlimited.status).toBe(200);

    const blockedOpsDowngradeUnlimited = await callApi(harness, 'POST', '/api/ktn/admin/students/course-duration', opsToken, {
      studentEmail: 'stu.unlimited.protect@khongtunhi.com',
      courseId: '6adadba969897b0002482ca5',
      preset: '1m',
      mode: 'extend_from_current',
    });
    expect(blockedOpsDowngradeUnlimited.status).toBe(403);
    expect(blockedOpsDowngradeUnlimited.data.error).toBe('SENIOR_ADMIN_ONLY');
  });

  it('2. Fixes 3-arg recordAdminAuditLog in /students/courses and revokes active student sessions on suspend/delete', async () => {
    const harness = createLocalWorkerHarness();
    const seniorToken = await signTestSessionToken({
      id: 'ADM-SEN-1',
      email: 'quanly@khongtunhi.com',
      name: 'Quản lý cấp cao',
      role: 'admin',
      roles: ['admin'],
      adminTier: 'senior',
    });

    await callApi(harness, 'PUT', '/api/ktn/admin/ops-managers', seniorToken, {
      email: 'ops.audit@khongtunhi.com',
      name: 'Ops Audit',
      active: true,
      password: 'OpsPassword#123',
    });
    const opsLogin = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: 'ops.audit@khongtunhi.com',
      password: 'OpsPassword#123',
    });
    const opsToken = opsLogin.data.token as string;

    await callApi(harness, 'POST', '/api/ktn/classes', seniorToken, {
      id: 'AUDIT-CLS-1',
      name: 'Lớp Audit',
      mode: 'create',
    });
    await callApi(harness, 'POST', '/api/ktn/admin/students/provision', seniorToken, {
      email: 'stu.audit@khongtunhi.com',
      name: 'Học Viên Audit',
      classCode: 'YCT2-04',
    });

    const stuToken = await signTestSessionToken({
      id: 'STU-AUDIT',
      email: 'stu.audit@khongtunhi.com',
      name: 'Học Viên Audit',
      role: 'student',
      roles: ['student'],
      classCode: 'YCT2-04',
    });

    // Ops assigns class & grants course -> must write unique audit rows with actor_tier='ops' and target_id='stu.audit@khongtunhi.com'
    await callApi(harness, 'POST', '/api/ktn/students/courses', opsToken, {
      email: 'stu.audit@khongtunhi.com',
      action: 'assign_class',
      classCode: 'AUDIT-CLS-1',
      enrolledClasses: ['AUDIT-CLS-1'],
    });
    await callApi(harness, 'POST', '/api/ktn/students/courses', opsToken, {
      email: 'stu.audit@khongtunhi.com',
      action: 'grant',
      courseIds: ['6adadba969897b0002482ca5'],
      durationPreset: '1m',
    });

    const auditRes = await callApi(harness, 'GET', '/api/ktn/admin/audit-logs', seniorToken);
    expect(auditRes.status).toBe(200);
    const logs = auditRes.data.logs as any[];
    expect(logs.some((l) => l.action_type === 'student_class_assign' && l.actor_tier === 'ops' && l.target_id === 'stu.audit@khongtunhi.com')).toBe(true);
    expect(logs.some((l) => l.action_type === 'student_course_grant' && l.actor_tier === 'ops' && l.target_id === 'stu.audit@khongtunhi.com')).toBe(true);

    // Suspending student must immediately revoke active session token on /classes/schedule and /students/me
    const beforeSuspend = await callApi(harness, 'GET', '/api/ktn/classes/schedule?classCode=AUDIT-CLS-1', stuToken);
    expect(beforeSuspend.status).toBe(200);

    const suspendRes = await callApi(harness, 'POST', '/api/ktn/admin/students/lifecycle', seniorToken, {
      email: 'stu.audit@khongtunhi.com',
      action: 'suspend',
      reason: 'Kiểm thử khóa tài khoản',
    });
    expect(suspendRes.status).toBe(200);

    const afterSuspendSched = await callApi(harness, 'GET', '/api/ktn/classes/schedule?classCode=AUDIT-CLS-1', stuToken);
    expect([401, 403]).toContain(afterSuspendSched.status);
    const afterSuspendMe = await callApi(harness, 'GET', '/api/ktn/students/me', stuToken);
    expect([401, 403]).toContain(afterSuspendMe.status);
  });

  it('3. Rejects ambiguous shared parent phone login with 409 AMBIGUOUS_PHONE_IDENTIFIER', async () => {
    const harness = createLocalWorkerHarness();
    harness.state.tables.ktn_students.push(
      {
        code: '20269901',
        email: 'sibling1@khongtunhi.com',
        name: 'Bé Chị',
        phone: '0988777666',
        account_status: 'active',
        online_courses: [],
      },
      {
        code: '20269902',
        email: 'sibling2@khongtunhi.com',
        name: 'Bé Em',
        phone: '0988777666',
        account_status: 'active',
        online_courses: [],
      }
    );

    const res = await callApi(harness, 'POST', '/api/ktn/auth/login', undefined, {
      identifier: '+84 988-777-666',
      password: '12345678',
    });
    expect(res.status).toBe(409);
    expect(res.data.error).toBe('AMBIGUOUS_PHONE_IDENTIFIER');
  });

  it('4. Backfills session_meeting_urls from ktn_dlp_alerts idempotently in 20261206_ktn_class_schedules_v2.sql', async () => {
    const sql = fs.readFileSync(
      path.join(REPO_ROOT, 'supabase/migrations/20261206_ktn_class_schedules_v2.sql'),
      'utf8'
    );
    const db = new PGlite();
    try {
      await db.exec(`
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
        CREATE TABLE public.ktn_dlp_alerts (
          id TEXT PRIMARY KEY,
          room_id TEXT,
          sender_email TEXT,
          sender_name TEXT,
          sender_role TEXT,
          blocked_content TEXT,
          reason TEXT,
          resolved BOOLEAN DEFAULT TRUE,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
        INSERT INTO public.ktn_class_schedules (class_code, status) VALUES ('YCT2-04', 'confirmed');
        INSERT INTO public.ktn_dlp_alerts (id, room_id, blocked_content) VALUES (
          'SCHED_CFG_YCT2-04',
          'CLASS_SCHEDULE_CONFIG',
          '{"classCode":"YCT2-04","sessionMeetingUrls":{"2026-12-08|19:30":"https://zoom.us/j/555666"},"lastMeetingUrl":"https://zoom.us/j/555666","updatedByName":"Cô Linh","updatedByRole":"teacher","history":[{"at":"2026-12-01T00:00:00Z"}]}'
        );
      `);
      await db.exec(sql);
      await db.exec(sql);
      const res = await db.query<any>(
        `SELECT session_meeting_urls, last_meeting_url, updated_by_name, updated_by_role, history FROM public.ktn_class_schedules WHERE class_code = 'YCT2-04'`
      );
      expect(res.rows).toHaveLength(1);
      expect(res.rows[0].session_meeting_urls['2026-12-08|19:30']).toBe('https://zoom.us/j/555666');
      expect(res.rows[0].last_meeting_url).toBe('https://zoom.us/j/555666');
      expect(res.rows[0].updated_by_name).toBe('Cô Linh');
      expect(res.rows[0].history).toHaveLength(1);
    } finally {
      await db.close();
    }
  });

  it('5. Service Worker notificationclick opens external https:// Zoom URLs directly via clients.openWindow & preserves SW parity', async () => {
    const swRoot = fs.readFileSync(path.join(REPO_ROOT, 'sw.js'));
    const swPublic = fs.readFileSync(path.join(REPO_ROOT, 'apps/ktn-web-v2/public/sw.js'));
    expect(crypto.createHash('sha256').update(swRoot).digest('hex')).toBe(
      crypto.createHash('sha256').update(swPublic).digest('hex')
    );

    const listeners: Record<string, Function> = {};
    const openWindowCalls: string[] = [];
    const postMessages: any[] = [];
    const swSandbox: Record<string, any> = {
      self: {
        location: { origin: 'https://khongtunhi.com' },
        addEventListener: (ev: string, fn: Function) => {
          listeners[ev] = fn;
        },
        clients: {
          matchAll: async () => [
            {
              url: 'https://khongtunhi.com/custom-page/so-lien-lac-test#/',
              postMessage: (msg: any) => postMessages.push(msg),
              focus: async () => {},
            },
          ],
          openWindow: async (url: string) => {
            openWindowCalls.push(url);
            return null;
          },
        },
      },
      URL,
      URLSearchParams,
      decodeURIComponent,
      encodeURIComponent,
    };
    swSandbox.globalThis = swSandbox;
    vm.createContext(swSandbox);
    vm.runInContext(swRoot.toString('utf8'), swSandbox);

    let waitPromise: Promise<any> = Promise.resolve();
    listeners.notificationclick({
      notification: {
        close: () => {},
        data: { type: 'class_reminder', url: 'https://us05web.zoom.us/j/99887766' },
      },
      waitUntil: (p: Promise<any>) => {
        waitPromise = p;
      },
    });
    await waitPromise;
    expect(openWindowCalls).toEqual(['https://us05web.zoom.us/j/99887766']);
    expect(postMessages).toHaveLength(0);
  });
});
