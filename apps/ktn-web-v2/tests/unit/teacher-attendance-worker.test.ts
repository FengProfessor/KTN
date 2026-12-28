// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import {
  getVnDateTimeParts,
  vnDateTimeToEpochMs,
  toVnYmd,
  normalizeYmd,
  normalizeMonthYyyyMm,
  isNearMonthEndInVn,
  enumerateClassOccurrencesInMonth,
  mergeClassSessionRecords,
  buildTeacherIndexes,
  computeTeacherOwnedClassesMap,
  computeTeacherPendingCompletions,
  computeMonthlyTeacherAttendanceSummary,
  computeTeacherTeachingStats,
  resolveScheduledSessionNumbersForClass,
  runTeacherCompletionReminderCron,
// @ts-ignore Root ESM module
} from '../../../../teacher-attendance-worker.mjs';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const TEST_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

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

async function callWorker(
  harness: any,
  method: string,
  urlPath: string,
  token?: string,
  body?: unknown,
  extraHeaders?: Record<string, string>
) {
  const headers: Record<string, string> = { ...(extraHeaders || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await harness.workerModule.fetch(
    new Request(`http://localhost${urlPath}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
    harness.env
  );
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
}

describe('KTN Teacher Attendance, Pending Reminders & Monthly Payroll Engine (M1)', () => {
  describe('1. Pure VN Timezone & Schedule Expansion', () => {
    it('handles Asia/Ho_Chi_Minh boundaries, normalization, and month-end detection accurately', () => {
      // 2026-11-29 17:00 UTC === 2026-11-30 00:00 VN
      const utcBoundary = Date.UTC(2026, 10, 29, 17, 0, 0);
      const vn = getVnDateTimeParts(utcBoundary);
      expect(vn.dateStr).toBe('2026-11-30');
      expect(vn.timeStr).toBe('00:00');
      expect(toVnYmd('2026-11-29T17:00:00Z')).toBe('2026-11-30');
      expect(normalizeYmd('2026-02-29')).toBe(''); // 2026 is not leap year
      expect(normalizeYmd('2026-11-15T12:00:00Z')).toBe('2026-11-15');
      expect(normalizeMonthYyyyMm('invalid', utcBoundary)).toBe('2026-11');
      expect(normalizeMonthYyyyMm('2026-12', utcBoundary)).toBe('2026-12');

      const epoch = vnDateTimeToEpochMs('2026-11-24', '19:30');
      expect(epoch).toBe(Date.UTC(2026, 10, 24, 12, 30, 0));

      expect(isNearMonthEndInVn(vnDateTimeToEpochMs('2026-11-27', '10:00'), 3).isNearMonthEnd).toBe(false);
      expect(isNearMonthEndInVn(vnDateTimeToEpochMs('2026-11-28', '10:00'), 3).isNearMonthEnd).toBe(true);
      expect(isNearMonthEndInVn(vnDateTimeToEpochMs('2026-11-30', '23:00'), 3).isNearMonthEnd).toBe(true);
    });

    it('expands weekly (Array & Object scheduleSlots), custom_sessions, effectiveFrom/Until, and cross-month makeup exceptions', () => {
      // Weekly with Array scheduleSlots + effective window + cross-month makeup from Nov 30 -> Dec 02
      const weeklyCfg = {
        classCode: 'YCT2-04',
        status: 'confirmed',
        daysOfWeek: [1, 4], // Mon, Thu
        scheduleSlots: [
          { dayOfWeek: 1, startTime: '19:00', endTime: '20:15' },
          { dayOfWeek: 4, startTime: '19:30', endTime: '20:45' },
        ],
        effectiveFrom: '2026-11-16',
        effectiveUntil: '2026-12-10',
        exceptions: [
          {
            date: '2026-11-19',
            status: 'holiday',
            note: 'Nghỉ lễ',
          },
          {
            date: '2026-11-30',
            status: 'postponed',
            makeupDate: '2026-12-02',
            makeupTime: '18:30',
            note: 'Bù sang tháng 12',
          },
        ],
      };

      const novOccs = enumerateClassOccurrencesInMonth(weeklyCfg, '2026-11');
      // Effective from Nov 16 (Mon): Nov 16 (Mon), Nov 19 (Thu holiday), Nov 23 (Mon), Nov 26 (Thu), Nov 30 (Mon postponed)
      expect(novOccs.map((o: any) => `${o.date}:${o.startTime}:${o.scheduleStatus}`)).toEqual([
        '2026-11-16:19:00:scheduled',
        '2026-11-19:19:30:holiday',
        '2026-11-23:19:00:scheduled',
        '2026-11-26:19:30:scheduled',
        '2026-11-30:19:30:postponed', // note: wait - postponed uses weekdaySlot 19:00
      ].map((s) => (s.startsWith('2026-11-30:') ? '2026-11-30:19:00:postponed' : s)));

      const decOccs = enumerateClassOccurrencesInMonth(weeklyCfg, '2026-12');
      // Dec 02 (makeup from Nov 30 at 18:30), Dec 03 (Thu), Dec 07 (Mon), Dec 10 (Thu)
      expect(decOccs.map((o: any) => `${o.date}:${o.startTime}:${o.isMakeup ? 'MK' : 'REG'}`)).toEqual([
        '2026-12-02:18:30:MK',
        '2026-12-03:19:30:REG',
        '2026-12-07:19:00:REG',
        '2026-12-10:19:30:REG',
      ]);

      // Legacy Object scheduleSlots + custom_sessions + paused/unconfirmed skip
      const customCfg = {
        classCode: 'VIP-01',
        status: 'confirmed',
        scheduleMode: 'custom_sessions',
        customSessions: [
          { date: '2026-11-05', startTime: '09:00', endTime: '10:30', title: 'Buổi 1' },
          { date: '2026-11-20', startTime: '09:00', endTime: '10:30', title: 'Buổi 2' },
        ],
      };
      expect(enumerateClassOccurrencesInMonth(customCfg, '2026-11')).toHaveLength(2);
      expect(enumerateClassOccurrencesInMonth({ ...customCfg, status: 'unconfirmed' }, '2026-11')).toEqual([]);
      expect(enumerateClassOccurrencesInMonth({ ...customCfg, status: 'paused' }, '2026-11')).toEqual([]);

      const objSlotsCfg = {
        classCode: 'OBJ-01',
        status: 'confirmed',
        scheduleSlots: { '2': { startTime: '18:00', endTime: '19:15' } },
      };
      const objNov = enumerateClassOccurrencesInMonth(objSlotsCfg, '2026-11');
      expect(objNov.length).toBe(4);
      expect(objNov[0].startTime).toBe('18:00');

      // Direct check on mergeClassSessionRecords & computeTeacherTeachingStats pure helpers
      const merged = mergeClassSessionRecords(
        [{ class_code: 'YCT2-04', session_num: 5, status: 'taught', session_date: '2026-11-10', taught_by_email: '' }],
        [{ room_id: 'CLASS_SESSION_META', blocked_content: JSON.stringify({ classCode: 'YCT2-04', sessionNum: 5, taught_by_email: 'linh.lam@khongtunhi.com', teacher_code: 'GV-KTN-08' }) }]
      );
      expect(merged).toHaveLength(1);
      expect(merged[0].taughtByEmail).toBe('linh.lam@khongtunhi.com');
      const pureStats = computeTeacherTeachingStats({
        teacherRow: { email: 'linh.lam@khongtunhi.com', aliases: [] },
        teacherEmail: 'linh.lam@khongtunhi.com',
        assignedClasses: ['YCT2-04'],
        classRows: [{ id: 'YCT2-04', schedule: '19:30 Thứ 3 & Thứ 6' }],
        mergedSessions: merged,
      });
      expect(pureStats.confirmedTaughtSessionsCount).toBe(1);
    });
  });

  describe('2. Strict Payroll Invariant, Attribution & Ownership Protection', () => {
    it('enforces isCountedForPayroll === (status === "taught"), excludes uncompleted past & postponed, includes extra taught, and ignores stale synthetic assigned_classes', () => {
      const teachers = [
        { code: 'GV-08', email: 'linh.lam@khongtunhi.com', name: 'Cô Lâm Mỹ Linh', active: true, assigned_classes: ['YCT2-04'] },
        { code: 'GV-E2E-0001', email: 'e2e.gv.0001@khongtunhi.com', name: 'Synthetic GV', active: true, assigned_classes: ['YCT2-04'] },
      ];
      const classes = [
        { id: 'YCT2-04', name: 'YCT 2 - Lớp 04', teacher_email: 'linh.lam@khongtunhi.com', teacher_code: 'GV-08', active: true },
      ];
      // Synthetic e2e.gv.0001 must NOT own YCT2-04
      const owned = computeTeacherOwnedClassesMap(teachers, classes);
      expect(owned.get('linh.lam@khongtunhi.com')).toEqual(['YCT2-04']);
      expect(owned.get('e2e.gv.0001@khongtunhi.com')).toEqual([]);

      const scheduleConfigsMap = new Map([
        [
          'YCT2-04',
          {
            classCode: 'YCT2-04',
            status: 'confirmed',
            daysOfWeek: [2, 5], // Tue, Fri
            startTime: '19:30',
            endTime: '20:45',
            effectiveFrom: '2026-11-01',
            effectiveUntil: '2026-11-17',
            exceptions: [
              { date: '2026-11-10', status: 'postponed', note: 'Nghỉ đột xuất' },
            ],
          },
        ],
      ]);
      // Occurrences in Nov 1..17 (Tue/Fri):
      // Nov 03 (Tue), Nov 06 (Fri), Nov 10 (Tue postponed), Nov 13 (Fri), Nov 17 (Tue)
      // Simulate nowMs = 2026-11-15 10:00 VN -> Nov 03, 06, 10, 13 are past; Nov 17 is upcoming!
      const nowMs = vnDateTimeToEpochMs('2026-11-15', '10:00');
      const classSessions = [
        // Nov 03: Admin marked taught -> taught_by_email attributes to Cô Linh
        {
          class_code: 'YCT2-04',
          session_num: 1,
          session_date: '2026-11-03',
          status: 'taught',
          taught_at: '2026-11-03T13:50:00Z',
          taught_by_email: 'linh.lam@khongtunhi.com',
          teacher_code: 'GV-08',
          updated_by: 'admin@khongtunhi.com',
        },
        // Nov 06: NOT marked taught -> must become uncompleted_excluded (0 pay)
        // Nov 13: Legacy row without session_date -> effectiveDate derived from taught_at VN date ('2026-11-12T17:30:00Z' === '2026-11-13' VN!)
        {
          class_code: 'YCT2-04',
          session_num: 2,
          session_date: '',
          status: 'taught',
          taught_at: '2026-11-12T17:30:00Z',
          updated_by: 'admin@khongtunhi.com',
        },
        // Extra unscheduled taught session on Nov 08
        {
          class_code: 'YCT2-04',
          session_num: 3,
          session_date: '2026-11-08',
          status: 'taught',
          taught_at: '2026-11-08T12:00:00Z',
          taught_by_email: 'linh.lam@khongtunhi.com',
        },
      ];

      const summary = computeMonthlyTeacherAttendanceSummary({
        month: '2026-11',
        nowMs,
        classes,
        teachers,
        scheduleConfigsMap,
        classSessions,
      });

      expect(summary.ok).toBe(true);
      expect(summary.kpi.totalCountedSessions).toBe(3); // Nov 03, Nov 08 extra, Nov 13
      expect(summary.kpi.totalUncompletedExcluded).toBe(1); // Nov 06
      expect(summary.kpi.totalPostponedExcluded).toBe(1); // Nov 10

      const linhRow = summary.items.find((r: any) => r.teacherEmail === 'linh.lam@khongtunhi.com');
      expect(linhRow.completedCountedCount).toBe(3);
      expect(linhRow.uncompletedExcludedCount).toBe(1);
      expect(linhRow.postponedExcludedCount).toBe(1);
      expect(linhRow.upcomingScheduledCount).toBe(1); // Nov 17
      expect(linhRow.extraTaughtCount).toBe(1);
      expect(linhRow.reconciliationStatus).toBe('incomplete');

      const synthRow = summary.items.find((r: any) => r.teacherEmail === 'e2e.gv.0001@khongtunhi.com');
      expect(synthRow.completedCountedCount).toBe(0);
      expect(synthRow.uncompletedExcludedCount).toBe(0);

      // Strict invariant on every single detail row
      for (const det of summary.sessionDetails) {
        expect(det.isCountedForPayroll).toBe(det.sessionStatus === 'taught');
        expect(det.countedValue).toBe(det.sessionStatus === 'taught' ? 1 : 0);
      }
      const nov06 = summary.sessionDetails.find((d: any) => d.sessionDate === '2026-11-06');
      expect(nov06.sessionStatus).toBe('uncompleted_excluded');
      expect(nov06.exclusionReason).toBe('Chưa chấm công');
    });
  });

  describe('3. SQL Migration Idempotency & Backfill (PGlite)', () => {
    it('executes 20261201_ktn_teacher_attendance_payroll.sql twice idempotently and backfills taught_by_email & teacher_code', async () => {
      const db = new PGlite();
      await db.exec(`
        CREATE TABLE public.ktn_teachers (
          code TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL
        );
        CREATE TABLE public.ktn_classes (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          teacher_code TEXT,
          teacher_email TEXT
        );
        CREATE TABLE public.ktn_class_sessions (
          id TEXT PRIMARY KEY,
          class_code TEXT NOT NULL,
          session_num INTEGER NOT NULL DEFAULT 1,
          session_title TEXT NOT NULL DEFAULT '',
          exercises JSONB NOT NULL DEFAULT '[]'::jsonb,
          session_date TEXT DEFAULT '',
          status TEXT DEFAULT 'scheduled',
          postpone_reason TEXT DEFAULT '',
          makeup_date TEXT DEFAULT '',
          makeup_time TEXT DEFAULT '',
          taught_at TIMESTAMPTZ,
          recording_url TEXT DEFAULT '',
          summary TEXT DEFAULT '',
          updated_by TEXT,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (class_code, session_num)
        );
        INSERT INTO public.ktn_teachers (code, email, name) VALUES
          ('GV-KTN-08', 'linh.lam@khongtunhi.com', 'Cô Lâm Mỹ Linh');
        INSERT INTO public.ktn_classes (id, name, teacher_code, teacher_email) VALUES
          ('YCT2-04', 'Lớp YCT2-04', 'GV-KTN-08', 'linh.lam@khongtunhi.com');
        INSERT INTO public.ktn_class_sessions (id, class_code, session_num, status, session_date, taught_at, updated_by) VALUES
          ('YCT2-04-B10', 'YCT2-04', 10, 'taught', '2026-11-10', NOW(), 'linh.lam@khongtunhi.com'),
          ('YCT2-04-B11', 'YCT2-04', 11, 'taught', '2026-11-13', NOW(), 'admin@khongtunhi.com');
      `);

      const migrationSql = fs.readFileSync(
        path.join(TEST_REPO_ROOT, 'supabase/migrations/20261201_ktn_teacher_attendance_payroll.sql'),
        'utf8'
      );

      // Run twice to prove full idempotency
      await db.exec(migrationSql);
      await db.exec(migrationSql);

      const rowsRes = await db.query<{
        id: string;
        taught_by_email: string;
        teacher_code: string;
      }>('SELECT id, taught_by_email, teacher_code FROM public.ktn_class_sessions ORDER BY session_num ASC');

      expect(rowsRes.rows).toEqual([
        { id: 'YCT2-04-B10', taught_by_email: 'linh.lam@khongtunhi.com', teacher_code: 'GV-KTN-08' },
        { id: 'YCT2-04-B11', taught_by_email: 'linh.lam@khongtunhi.com', teacher_code: 'GV-KTN-08' },
      ]);

      const idxRes = await db.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'ktn_class_sessions'`
      );
      const idxNames = idxRes.rows.map((r) => r.indexname);
      expect(idxNames).toContain('idx_ktn_class_sessions_status_date');
      expect(idxNames).toContain('idx_ktn_class_sessions_taught_at');
      expect(idxNames).toContain('idx_ktn_class_sessions_taught_by_email');
    });
  });

  describe('4. Full Worker VM Integration (RBAC, session-action guard & fallback, Teacher stats, Summary, Cron)', () => {
    let harness: any;
    let adminToken: string;
    let linhToken: string;
    let studentToken: string;
    let advisorToken: string;

    beforeEach(() => {
      harness = createLocalWorkerHarness();
      adminToken = signTestSessionToken({
        id: 'ADMIN-1',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'senior',
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý KTN',
      });
      linhToken = signTestSessionToken({
        id: 'GV-KTN-08',
        role: 'teacher',
        roles: ['teacher'],
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
      });
      studentToken = signTestSessionToken({
        id: 'HS-1',
        role: 'student',
        roles: ['student'],
        email: 'hoangngan@khongtunhi.com',
        name: 'Bé Hoàng Ngân',
      });
      advisorToken = signTestSessionToken({
        id: 'ADV-1',
        role: 'advisor',
        roles: ['advisor'],
        email: 'tuvan@khongtunhi.com',
        name: 'Tư vấn viên',
      });
    });

    it('enforces RBAC on pending-completions and admin teacher-attendance-summary', async () => {
      // Unauthenticated -> 401
      expect((await callWorker(harness, 'GET', '/api/ktn/teacher/pending-completions')).status).toBe(401);
      expect((await callWorker(harness, 'GET', '/api/ktn/admin/teacher-attendance-summary?month=2026-11')).status).toBe(401);

      // Student & Advisor -> 403
      expect((await callWorker(harness, 'GET', '/api/ktn/teacher/pending-completions', studentToken)).status).toBe(403);
      expect((await callWorker(harness, 'GET', '/api/ktn/teacher/pending-completions', advisorToken)).status).toBe(403);
      expect((await callWorker(harness, 'GET', '/api/ktn/admin/teacher-attendance-summary?month=2026-11', studentToken)).status).toBe(403);
      expect((await callWorker(harness, 'GET', '/api/ktn/admin/teacher-attendance-summary?month=2026-11', linhToken)).status).toBe(403);

      // Teacher requesting another teacherEmail stays scoped to own email
      const tRes = await callWorker(
        harness,
        'GET',
        '/api/ktn/teacher/pending-completions?teacherEmail=thu.ha@khongtunhi.com',
        linhToken
      );
      expect(tRes.status).toBe(200);
      expect(tRes.data.teacherEmail).toBe('linh.lam@khongtunhi.com');

      // Create real active Ops Manager so revalidateStaffSession recognizes opsToken
      const createOpsRes = await callWorker(harness, 'PUT', '/api/ktn/admin/ops-managers', adminToken, {
        email: 'vanhanh@khongtunhi.com',
        name: 'Vận hành KTN',
        active: true,
        password: 'OpsTestPassword#2026',
      });
      expect(createOpsRes.status).toBe(200);
      const opsLoginRes = await callWorker(harness, 'POST', '/api/ktn/auth/login', undefined, {
        identifier: 'vanhanh@khongtunhi.com',
        password: 'OpsTestPassword#2026',
      });
      expect(opsLoginRes.status).toBe(200);
      const realOpsToken = opsLoginRes.data.token;

      // Both Senior & Ops Admin can view monthly accounting summary
      expect((await callWorker(harness, 'GET', '/api/ktn/admin/teacher-attendance-summary?month=2026-11', adminToken)).status).toBe(200);
      expect((await callWorker(harness, 'GET', '/api/ktn/admin/teacher-attendance-summary?month=2026-11', realOpsToken)).status).toBe(200);
    });

    it('prevents date overwrites in session-action, cleans stale postponed exceptions, and handles 2-tier PGRST204 fallback', async () => {
      // 1. Mark session 18 on 2026-11-10 as taught with notes
      const novSimHeaders = { 'X-KTN-QA-Simulated-Now': '2026-11-28T03:00:00Z' };
      const res1 = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 18,
          sessionDate: '2026-11-10',
          action: 'taught',
          notes: 'Ôn tập bài 18',
        },
        novSimHeaders
      );
      expect(res1.status).toBe(200);
      expect(res1.data.sessionNum).toBe(18);
      expect(res1.data.sessionItem.taughtByEmail).toBe('linh.lam@khongtunhi.com');
      expect(res1.data.sessionItem.teacherCode).toBe('GV-KTN-08');
      expect(res1.data.sessionItem.summary).toBe('Ôn tập bài 18');

      // 2. Call again with SAME sessionNum=18 but DIFFERENT sessionDate='2026-11-13' -> must NOT overwrite 2026-11-10!
      const res2 = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 18,
          sessionDate: '2026-11-13',
          action: 'taught',
        },
        novSimHeaders
      );
      expect(res2.status).toBe(200);
      expect(res2.data.sessionNum).toBe(19);
      const yct2Sessions = harness.state.tables.ktn_class_sessions.filter(
        (s: any) => s.class_code === 'YCT2-04' && s.status === 'taught'
      );
      expect(yct2Sessions.map((s: any) => s.session_date).sort()).toEqual(['2026-11-10', '2026-11-13']);

      // 3. Seed confirmed schedule for YCT2-04, postpone 2026-11-17 (adds postponed exception), then mark SAME date 'taught' -> updates in place & clears postponed exception
      harness.state.tables.ktn_dlp_alerts.push({
        id: 'SCHED_CFG_YCT2-04',
        room_id: 'CLASS_SCHEDULE_CONFIG',
        sender_email: 'quanly@khongtunhi.com',
        sender_name: 'YCT2-04',
        sender_role: 'admin',
        reason: 'OFFICIAL_CLASS_SCHEDULE',
        blocked_content: JSON.stringify({
          classCode: 'YCT2-04',
          status: 'confirmed',
          daysOfWeek: [2, 5],
          startTime: '19:30',
          endTime: '20:45',
          effectiveFrom: '2026-11-01',
          timezone: 'Asia/Ho_Chi_Minh',
          exceptions: [],
          customSessions: [],
        }),
        created_at: '2026-10-01T00:00:00Z',
      });
      const postp = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 20,
          sessionDate: '2026-11-17',
          action: 'postponed',
          postponeReason: 'Bận đột xuất',
        },
        novSimHeaders
      );
      expect(postp.status).toBe(200);
      const taughtSame = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 20,
          sessionDate: '2026-11-17',
          action: 'taught',
        },
        novSimHeaders
      );
      expect(taughtSame.status).toBe(200);
      expect(taughtSame.data.sessionNum).toBe(20);
      const schedRow = harness.state.tables.ktn_dlp_alerts.find(
        (r: any) => r.id === 'SCHED_CFG_YCT2-04' && r.room_id === 'CLASS_SCHEDULE_CONFIG'
      );
      const parsedSched = JSON.parse(schedRow.blocked_content);
      expect(parsedSched.exceptions.some((ex: any) => ex.date === '2026-11-17' && ex.status === 'postponed')).toBe(false);

      // 4. Enable strictPreAttendanceSessionSchema fault -> Tier-1 fallback keeps V3 columns in DB & preserves attribution in CLASS_SESSION_META
      harness.state.faults.strictPreAttendanceSessionSchema = true;
      const fallbackRes = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', adminToken, {
        classCode: 'YCT2-04',
        sessionNum: 21,
        sessionDate: '2026-11-20',
        action: 'taught',
      });
      expect(fallbackRes.status).toBe(200);
      expect(fallbackRes.data.sessionItem.taughtByEmail).toBe('linh.lam@khongtunhi.com');
      expect(fallbackRes.data.sessionItem.teacherCode).toBe('GV-KTN-08');
      const metaRow = harness.state.tables.ktn_dlp_alerts.find(
        (r: any) => r.room_id === 'CLASS_SESSION_META' && r.id === 'SESSION_META_YCT2-04_S21'
      );
      expect(metaRow).toBeTruthy();
      expect(JSON.parse(metaRow.blocked_content).taught_by_email).toBe('linh.lam@khongtunhi.com');
    });

    it('fixes GET /api/ktn/teachers and enriches /api/ktn/admin/teachers/search without homework fallback', async () => {
      // Ensure thu.ha has graded homework on YCT1-01 but 0 taught sessions and 0 attendance
      harness.state.tables.ktn_homeworks.push({
        id: 'HW-THU-1',
        class_code: 'YCT1-01',
        student_email: 'minhkhang@khongtunhi.com',
        status: 'graded',
        score: 9,
        updated_at: new Date().toISOString(),
      });

      const beforeList = await callWorker(harness, 'GET', '/api/ktn/teachers?teacherEmail=thu.ha@khongtunhi.com', adminToken);
      expect(beforeList.status).toBe(200);
      expect(beforeList.data.teacher.gradedHomeworksCount).toBeGreaterThanOrEqual(1);
      expect(beforeList.data.teacher.activitySessionsCount).toBe(0); // NEVER falls back to gradedHomeworksCount!
      expect(beforeList.data.teacher.confirmedSessionsCount).toBe(0);
      expect(beforeList.data.teacher.teachingVerificationStatus).toBe('unverified');

      // Mark 1 taught session for linh.lam (YCT2-04) and verify both endpoints reflect it immediately
      await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 18,
          sessionDate: '2026-11-10',
          action: 'taught',
        },
        { 'X-KTN-QA-Simulated-Now': '2026-11-28T03:00:00Z' }
      );

      const afterList = await callWorker(harness, 'GET', '/api/ktn/teachers?teacherEmail=linh.lam@khongtunhi.com', adminToken);
      expect(afterList.data.teacher.confirmedSessionsCount).toBe(1);
      expect(afterList.data.teacher.confirmedTaughtSessionsCount).toBe(1);
      expect(afterList.data.teacher.teachingVerificationStatus).toBe('verified');

      const searchRes = await callWorker(harness, 'GET', '/api/ktn/admin/teachers/search?q=linh.lam@khongtunhi.com', adminToken);
      expect(searchRes.status).toBe(200);
      expect(searchRes.data.items[0].confirmedSessionsCount).toBe(1);
      expect(searchRes.data.items[0].confirmedTaughtSessionsCount).toBe(1);
      expect(searchRes.data.items[0].teachingVerificationStatus).toBe('verified');
    });

    it('returns accurate pending-completions near month-end, monthly summary KPI parity, and idempotent cron reminders', async () => {
      // Seed clean confirmed schedule for YCT2-04 in 2026-11 (Tue [2] & Fri [5], effectiveFrom 2026-11-20)
      harness.state.tables.ktn_dlp_alerts = harness.state.tables.ktn_dlp_alerts.filter(
        (r: any) => r.id !== 'SCHED_CFG_YCT2-04'
      );
      harness.state.tables.ktn_dlp_alerts.push({
        id: 'SCHED_CFG_YCT2-04',
        room_id: 'CLASS_SCHEDULE_CONFIG',
        sender_email: 'quanly@khongtunhi.com',
        sender_name: 'YCT2-04',
        sender_role: 'admin',
        reason: 'OFFICIAL_CLASS_SCHEDULE',
        blocked_content: JSON.stringify({
          classCode: 'YCT2-04',
          status: 'confirmed',
          daysOfWeek: [2, 5], // Nov 20 (Fri), Nov 24 (Tue), Nov 27 (Fri)
          startTime: '19:30',
          endTime: '20:45',
          effectiveFrom: '2026-11-20',
          timezone: 'Asia/Ho_Chi_Minh',
          exceptions: [],
        }),
        created_at: '2026-11-01T00:00:00Z',
      });

      // Mark Nov 20 as taught; leave Nov 24 & Nov 27 unconfirmed
      const simNowIso = '2026-11-29T03:00:00Z';
      await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 18,
          sessionDate: '2026-11-20',
          action: 'taught',
        },
        { 'X-KTN-QA-Simulated-Now': simNowIso }
      );

      // Check pending-completions at 2026-11-29 10:00 VN (near month-end: 2 days left)
      const pendingRes = await callWorker(
        harness,
        'GET',
        '/api/ktn/teacher/pending-completions?teacherEmail=linh.lam@khongtunhi.com',
        adminToken,
        undefined,
        { 'X-KTN-QA-Simulated-Now': simNowIso }
      );
      expect(pendingRes.status).toBe(200);
      expect(pendingRes.data.isNearMonthEnd).toBe(true);
      expect(pendingRes.data.cutoffNotice).toContain('chốt công cuối tháng');
      expect(pendingRes.data.pendingCount).toBe(2);
      expect(pendingRes.data.items.map((x: any) => x.sessionDate)).toEqual(['2026-11-24', '2026-11-27']);
      // Unique non-colliding sessionNums
      expect(new Set(pendingRes.data.items.map((x: any) => x.sessionNum)).size).toBe(2);

      // Check monthly summary KPI parity & filters
      const sumAll = await callWorker(
        harness,
        'GET',
        '/api/ktn/admin/teacher-attendance-summary?month=2026-11',
        adminToken,
        undefined,
        { 'X-KTN-QA-Simulated-Now': simNowIso }
      );
      expect(sumAll.status).toBe(200);
      const sumCompletedItems = sumAll.data.items.reduce((acc: number, r: any) => acc + r.completedCountedCount, 0);
      const sumDetailCounted = sumAll.data.sessionDetails.filter((d: any) => d.isCountedForPayroll === true).length;
      expect(sumAll.data.kpi.totalCountedSessions).toBe(1);
      expect(sumAll.data.kpi.totalCountedSessions).toBe(sumCompletedItems);
      expect(sumAll.data.kpi.totalCountedSessions).toBe(sumDetailCounted);
      expect(sumAll.data.kpi.totalUncompletedExcluded).toBe(2);

      const sumIncomplete = await callWorker(
        harness,
        'GET',
        '/api/ktn/admin/teacher-attendance-summary?month=2026-11&reconciliationStatus=incomplete',
        adminToken,
        undefined,
        { 'X-KTN-QA-Simulated-Now': simNowIso }
      );
      expect(sumIncomplete.data.items).toHaveLength(1);
      expect(sumIncomplete.data.items[0].teacherEmail).toBe('linh.lam@khongtunhi.com');

      // Run scheduled() twice -> emits teaching_completion_reminder ONCE per overdue session (idempotent)
      const cronTime = vnDateTimeToEpochMs('2026-11-28', '03:00'); // Nov 20 taught, Nov 24 & Nov 27 overdue
      const runScheduled = async () => {
        const waitPromises: Promise<unknown>[] = [];
        await harness.workerModule.scheduled(
          { cron: '0 3 * * *', scheduledTime: cronTime },
          harness.env,
          { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) }
        );
        await Promise.allSettled(waitPromises);
      };

      await runScheduled();
      const firstNotifs = harness.state.tables.ktn_notifications.filter(
        (n: any) => n.type === 'teaching_completion_reminder'
      );
      expect(firstNotifs).toHaveLength(2);
      expect(firstNotifs.every((n: any) => n.recipient_role === 'teacher')).toBe(true);
      // Plain Vietnamese: 0% technical jargon
      expect(firstNotifs[0].body).not.toMatch(/API|DB|SQL|cron|status/i);

      await runScheduled();
      const secondNotifs = harness.state.tables.ktn_notifications.filter(
        (n: any) => n.type === 'teaching_completion_reminder'
      );
      expect(secondNotifs).toHaveLength(2); // No duplicates!

      // Ensure student notifications do NOT receive teacher's CLASS_REMINDER_LOG completion marker
      const stuNotifRes = await callWorker(harness, 'GET', '/api/ktn/notifications', studentToken);
      expect(stuNotifRes.status).toBe(200);
      expect(
        (stuNotifRes.data.notifications || []).some(
          (n: any) => String(n.id || '').startsWith('TEACHER_COMPLETION_REMIND_')
        )
      ).toBe(false);

      // Direct cron check after marking Nov 24 taught -> only Nov 27 remains unreminded on a clean log
      await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 19,
          sessionDate: '2026-11-24',
          action: 'taught',
        },
        { 'X-KTN-QA-Simulated-Now': simNowIso }
      );
      const pendingAfter = await callWorker(
        harness,
        'GET',
        '/api/ktn/teacher/pending-completions?teacherEmail=linh.lam@khongtunhi.com',
        adminToken,
        undefined,
        { 'X-KTN-QA-Simulated-Now': simNowIso }
      );
      expect(pendingAfter.data.pendingCount).toBe(1);
      expect(pendingAfter.data.items[0].sessionDate).toBe('2026-11-27');

      // Direct exported cron call stops reminding once taught
      await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 20,
          sessionDate: '2026-11-27',
          action: 'taught',
        },
        { 'X-KTN-QA-Simulated-Now': simNowIso }
      );
      const cleanDeps = {
        supabaseRequest: async (_env: any, p: string) => {
          if (p.startsWith('ktn_classes')) return { ok: true, data: harness.state.tables.ktn_classes };
          if (p.startsWith('ktn_teachers')) return { ok: true, data: harness.state.tables.ktn_teachers };
          if (p.startsWith('ktn_class_sessions')) return { ok: true, data: harness.state.tables.ktn_class_sessions };
          if (p.startsWith('ktn_dlp_alerts?room_id=eq.CLASS_SESSION_META')) return { ok: true, data: [] };
          if (p.startsWith('ktn_dlp_alerts?room_id=eq.CLASS_REMINDER_LOG')) return { ok: true, data: [] };
          return { ok: true, data: [] };
        },
        loadAllClassScheduleConfigs: async () =>
          new Map([
            [
              'YCT2-04',
              JSON.parse(
                harness.state.tables.ktn_dlp_alerts.find((r: any) => r.id === 'SCHED_CFG_YCT2-04').blocked_content
              ),
            ],
          ]),
        emitTargetedLifecycleNotification: vi.fn(),
      };
      const cronZero = await runTeacherCompletionReminderCron(harness.env, cleanDeps, { nowMs: cronTime });
      expect(cronZero.remindedCount).toBe(0);
      expect(cleanDeps.emitTargetedLifecycleNotification).not.toHaveBeenCalled();
    });
  });

  describe('5. Iteration 2 Regression Tests (Bugs 1-4 & Reviewer Minors)', () => {
    let harness: any;
    let adminToken: string;
    let linhToken: string;
    let studentToken: string;

    beforeEach(() => {
      harness = createLocalWorkerHarness();
      adminToken = signTestSessionToken({
        id: 'ADMIN-1',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'senior',
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý KTN',
      });
      linhToken = signTestSessionToken({
        id: 'GV-KTN-08',
        role: 'teacher',
        roles: ['teacher'],
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
      });
      studentToken = signTestSessionToken({
        id: 'HS-1',
        role: 'student',
        roles: ['student'],
        email: 'hoangngan@khongtunhi.com',
        name: 'Bé Hoàng Ngân',
      });
    });

    it('Bug 1: scheduled() delivers teaching_completion_reminder in GET /api/ktn/notifications for teacher and 0 for student', async () => {
      harness.state.tables.ktn_dlp_alerts = harness.state.tables.ktn_dlp_alerts.filter(
        (r: any) => r.id !== 'SCHED_CFG_YCT2-04'
      );
      harness.state.tables.ktn_dlp_alerts.push({
        id: 'SCHED_CFG_YCT2-04',
        room_id: 'CLASS_SCHEDULE_CONFIG',
        sender_email: 'quanly@khongtunhi.com',
        sender_name: 'YCT2-04',
        sender_role: 'admin',
        reason: 'OFFICIAL_CLASS_SCHEDULE',
        blocked_content: JSON.stringify({
          classCode: 'YCT2-04',
          status: 'confirmed',
          daysOfWeek: [2, 5], // Nov 24 (Tue), Nov 27 (Fri)
          startTime: '19:30',
          endTime: '20:45',
          effectiveFrom: '2026-11-24',
          timezone: 'Asia/Ho_Chi_Minh',
          exceptions: [],
        }),
        created_at: '2026-11-01T00:00:00Z',
      });

      const cronTime = vnDateTimeToEpochMs('2026-11-28', '03:00');
      const waitPromises: Promise<unknown>[] = [];
      await harness.workerModule.scheduled(
        { cron: '0 3 * * *', scheduledTime: cronTime },
        harness.env,
        { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) }
      );
      await Promise.allSettled(waitPromises);

      const teacherNotifsRes = await callWorker(harness, 'GET', '/api/ktn/notifications', linhToken);
      expect(teacherNotifsRes.status).toBe(200);
      const teacherReminders = (teacherNotifsRes.data.notifications || []).filter(
        (n: any) => n.type === 'teaching_completion_reminder'
      );
      expect(teacherReminders).toHaveLength(2);
      expect(teacherReminders.every((n: any) => n.classCode === 'YCT2-04')).toBe(true);

      const studentNotifsRes = await callWorker(harness, 'GET', '/api/ktn/notifications', studentToken);
      expect(studentNotifsRes.status).toBe(200);
      const studentReminders = (studentNotifsRes.data.notifications || []).filter(
        (n: any) =>
          n.type === 'teaching_completion_reminder' ||
          String(n.id || '').startsWith('TEACHER_COMPLETION_REMIND_') ||
          String(n.id || '').startsWith('NOTIF_TEACHER_COMPLETION_REMIND_')
      );
      expect(studentReminders).toHaveLength(0);
    });

    it('Bug 2: session-action allocates maxNum + 1 instead of overwriting a legacy taught_at-only row with empty session_date', async () => {
      harness.state.tables.ktn_class_sessions.push({
        id: 'YCT2-04-B1',
        class_code: 'YCT2-04',
        session_num: 1,
        session_title: 'Buổi 1',
        exercises: [],
        session_date: '',
        status: 'taught',
        taught_at: '2026-11-03T12:30:00Z',
        taught_by_email: 'linh.lam@khongtunhi.com',
        teacher_code: 'GV-KTN-08',
        updated_by: 'linh.lam@khongtunhi.com',
        updated_at: '2026-11-03T12:30:00Z',
      });

      const res = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 1,
          sessionDate: '2026-11-10',
          action: 'taught',
        },
        { 'X-KTN-QA-Simulated-Now': '2026-11-28T03:00:00Z' }
      );
      expect(res.status).toBe(200);
      expect(res.data.sessionNum).toBe(2);

      const taughtRows = harness.state.tables.ktn_class_sessions.filter(
        (s: any) => s.class_code === 'YCT2-04' && s.status === 'taught'
      );
      expect(taughtRows).toHaveLength(2);
      const row1 = taughtRows.find((s: any) => Number(s.session_num) === 1);
      const row2 = taughtRows.find((s: any) => Number(s.session_num) === 2);
      expect(row1.taught_at).toBe('2026-11-03T12:30:00Z');
      expect(row2.session_date).toBe('2026-11-10');
    });

    it('Bug 3: admin session-action resolves teacher_code via ktn_teachers when ktn_classes.teacher_email is empty and never attributes to admin email (including monthly summary)', async () => {
      const yct2 = harness.state.tables.ktn_classes.find((c: any) => c.id === 'YCT2-04');
      yct2.teacher_email = '';
      yct2.teacher_code = 'GV-KTN-08';

      const res = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', adminToken, {
        classCode: 'YCT2-04',
        sessionNum: 25,
        sessionDate: '2026-11-14',
        action: 'taught',
      });
      expect(res.status).toBe(200);
      expect(res.data.sessionItem.taughtByEmail).toBe('linh.lam@khongtunhi.com');
      expect(res.data.sessionItem.teacherCode).toBe('GV-KTN-08');

      // When class has neither teacher_email nor teacher_code, admin email must NOT hijack taught_by_email
      yct2.teacher_code = '';
      const resUnassigned = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', adminToken, {
        classCode: 'YCT2-04',
        sessionNum: 26,
        sessionDate: '2026-11-15',
        action: 'taught',
      });
      expect(resUnassigned.status).toBe(200);
      expect(resUnassigned.data.sessionItem.taughtByEmail).toBeNull();

      // When class has an unmapped teacher_code (not in ktn_teachers), admin email must NOT hijack attribution either
      harness.state.tables.ktn_classes.push({
        id: 'UNMAPPED-01',
        name: 'Lớp mã chưa gán GV',
        teacher_email: '',
        teacher_code: 'GV-UNKNOWN-99',
        active: true,
      });
      const resUnmapped = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', adminToken, {
        classCode: 'UNMAPPED-01',
        sessionNum: 1,
        sessionDate: '2026-11-16',
        action: 'taught',
      });
      expect(resUnmapped.status).toBe(200);
      expect(resUnmapped.data.sessionItem.taughtByEmail).toBeNull();

      // Bug 3B regression: monthly summary must NEVER credit quanly@khongtunhi.com for unassigned/unmapped sessions
      const summaryRes = await callWorker(
        harness,
        'GET',
        '/api/ktn/admin/teacher-attendance-summary?month=2026-11',
        adminToken,
        undefined,
        { 'X-KTN-QA-Simulated-Now': '2026-11-20T03:00:00Z' }
      );
      expect(summaryRes.status).toBe(200);
      expect(summaryRes.data.ok).toBe(true);
      const summary = summaryRes.data;
      expect(summary.items.some((r: any) => r.teacherEmail === 'quanly@khongtunhi.com')).toBe(false);
      expect(summary.sessionDetails.some((d: any) => d.teacherEmail === 'quanly@khongtunhi.com')).toBe(false);

      const unassignedRow = summary.items.find(
        (r: any) => r.teacherEmail === '' && r.teacherCode === ''
      );
      expect(unassignedRow).toBeTruthy();
      expect(unassignedRow.teacherName).toBe('Chưa phân công');
      expect(unassignedRow.completedCountedCount).toBeGreaterThanOrEqual(1);

      const unassignedDetail = summary.sessionDetails.find(
        (d: any) => d.classCode === 'YCT2-04' && d.sessionDate === '2026-11-15'
      );
      expect(unassignedDetail).toBeTruthy();
      expect(unassignedDetail.teacherEmail).toBe('');
      expect(unassignedDetail.teacherName).toBe('Chưa phân công');
      expect(unassignedDetail.isCountedForPayroll).toBe(true);

      const unmappedRow = summary.items.find(
        (r: any) => r.teacherEmail === '' && r.teacherCode === 'GV-UNKNOWN-99'
      );
      expect(unmappedRow).toBeTruthy();
      expect(unmappedRow.completedCountedCount).toBeGreaterThanOrEqual(1);

      const unmappedDetail = summary.sessionDetails.find(
        (d: any) => d.classCode === 'UNMAPPED-01' && d.sessionDate === '2026-11-16'
      );
      expect(unmappedDetail).toBeTruthy();
      expect(unmappedDetail.teacherEmail).toBe('');
      expect(unmappedDetail.teacherCode).toBe('GV-UNKNOWN-99');
      expect(unmappedDetail.isCountedForPayroll).toBe(true);
    });

    it('Bug 4: runTeacherCompletionReminderCron emits separate reminders for 2 overdue customSessions on the same date', async () => {
      const classes = [
        {
          id: 'VIP-01',
          name: 'Lớp VIP 01',
          teacher_email: 'linh.lam@khongtunhi.com',
          teacher_code: 'GV-KTN-08',
          active: true,
        },
      ];
      const teachers = [
        {
          code: 'GV-KTN-08',
          email: 'linh.lam@khongtunhi.com',
          name: 'Cô Lâm Mỹ Linh',
          active: true,
          status: 'active',
          assigned_classes: ['VIP-01'],
        },
      ];
      const scheduleMap = new Map([
        [
          'VIP-01',
          {
            classCode: 'VIP-01',
            status: 'confirmed',
            scheduleMode: 'custom_sessions',
            customSessions: [
              { date: '2026-11-24', startTime: '09:00', endTime: '10:30', title: 'Ca sáng' },
              { date: '2026-11-24', startTime: '19:00', endTime: '20:30', title: 'Ca tối' },
            ],
          },
        ],
      ]);
      const reminderLogRows: any[] = [];
      const emittedCalls: any[] = [];
      const deps = {
        supabaseRequest: async (_env: any, p: string, opts?: any) => {
          if (p.startsWith('ktn_classes')) return { ok: true, data: classes };
          if (p.startsWith('ktn_teachers')) return { ok: true, data: teachers };
          if (p.startsWith('ktn_class_sessions')) return { ok: true, data: [] };
          if (p.startsWith('ktn_dlp_alerts?room_id=eq.CLASS_SESSION_META')) return { ok: true, data: [] };
          if (p.startsWith('ktn_dlp_alerts?room_id=eq.CLASS_REMINDER_LOG')) return { ok: true, data: reminderLogRows };
          if (p.startsWith('ktn_dlp_alerts?on_conflict=id') && opts?.body?.room_id === 'CLASS_REMINDER_LOG') {
            reminderLogRows.push({ id: opts.body.id });
            return { ok: true, data: [opts.body] };
          }
          return { ok: true, data: [] };
        },
        loadAllClassScheduleConfigs: async () => scheduleMap,
        emitTargetedLifecycleNotification: async (_env: any, payload: any) => {
          emittedCalls.push(payload);
          return { ok: true, idempotentReplay: false, eventId: payload.eventId };
        },
      };

      const nowMs = vnDateTimeToEpochMs('2026-11-25', '09:00');
      const run1 = await runTeacherCompletionReminderCron(harness.env, deps, { nowMs });
      expect(run1.remindedCount).toBe(2);
      expect(run1.notifications).toHaveLength(2);
      expect(emittedCalls).toHaveLength(2);
      expect(new Set(emittedCalls.map((c) => c.eventId)).size).toBe(2);

      // Second run is idempotent for both
      const run2 = await runTeacherCompletionReminderCron(harness.env, deps, { nowMs });
      expect(run2.remindedCount).toBe(0);
      expect(run2.skippedAlreadyReminded).toBe(2);
    });

    it('Reviewer Minors 2 & 3: unassigned composite key filters sessionDetails accurately and inactive status teachers are skipped', async () => {
      // Minor 2: two unassigned classes (teacher_email: '') with distinct teacher_code ('GV-U1' complete, 'GV-U2' incomplete)
      const classes = [
        { id: 'U-1', name: 'Lớp U1', teacher_email: '', teacher_code: 'GV-U1', active: true },
        { id: 'U-2', name: 'Lớp U2', teacher_email: '', teacher_code: 'GV-U2', active: true },
      ];
      const scheduleConfigsMap = new Map([
        [
          'U-1',
          {
            classCode: 'U-1',
            status: 'confirmed',
            scheduleMode: 'custom_sessions',
            customSessions: [{ date: '2026-11-05', startTime: '09:00', endTime: '10:30' }],
          },
        ],
        [
          'U-2',
          {
            classCode: 'U-2',
            status: 'confirmed',
            scheduleMode: 'custom_sessions',
            customSessions: [{ date: '2026-11-06', startTime: '09:00', endTime: '10:30' }],
          },
        ],
      ]);
      const classSessions = [
        {
          class_code: 'U-1',
          session_num: 1,
          session_date: '2026-11-05',
          status: 'taught',
          taught_at: '2026-11-05T04:00:00Z',
          teacher_code: 'GV-U1',
        },
      ];
      const incSummary = computeMonthlyTeacherAttendanceSummary({
        month: '2026-11',
        nowMs: vnDateTimeToEpochMs('2026-11-10', '10:00'),
        classes,
        teachers: [],
        scheduleConfigsMap,
        classSessions,
        reconciliationStatusFilter: 'incomplete',
      });
      expect(incSummary.items).toHaveLength(1);
      expect(incSummary.items[0].teacherCode).toBe('GV-U2');
      expect(incSummary.sessionDetails).toHaveLength(1);
      expect(incSummary.sessionDetails[0].classCode).toBe('U-2');

      // Minor 3: teacher with active: true but status: 'inactive' must be excluded from cron & pending-completions
      const linh = harness.state.tables.ktn_teachers.find((t: any) => t.email === 'linh.lam@khongtunhi.com');
      linh.status = 'inactive';
      harness.state.tables.ktn_dlp_alerts.push({
        id: 'SCHED_CFG_YCT2-04',
        room_id: 'CLASS_SCHEDULE_CONFIG',
        sender_email: 'quanly@khongtunhi.com',
        sender_name: 'YCT2-04',
        sender_role: 'admin',
        reason: 'OFFICIAL_CLASS_SCHEDULE',
        blocked_content: JSON.stringify({
          classCode: 'YCT2-04',
          status: 'confirmed',
          daysOfWeek: [2],
          startTime: '19:30',
          endTime: '20:45',
          effectiveFrom: '2026-11-01',
        }),
        created_at: '2026-11-01T00:00:00Z',
      });
      const pendingInactive = await callWorker(
        harness,
        'GET',
        '/api/ktn/teacher/pending-completions?teacherEmail=linh.lam@khongtunhi.com',
        adminToken,
        undefined,
        { 'X-KTN-QA-Simulated-Now': '2026-11-29T03:00:00Z' }
      );
      expect(pendingInactive.status).toBe(200);
      expect(pendingInactive.data.pendingCount).toBe(0);
    });

    it('preserves makeup duration inheritance, chronological sorting, uncompleted sessionNum, classBreakdown, studentAttendanceCount, and archived class attribution', () => {
      const teachers = [
        { code: 'GV-08', email: 'linh.lam@khongtunhi.com', name: 'Cô Lâm Mỹ Linh', active: true },
        { code: 'GV-OLD', email: 'old.gv@khongtunhi.com', name: 'Cô Đã Nghỉ', active: false, status: 'deleted' },
      ];
      const classes = [
        { id: 'YCT2-04', name: 'YCT 2 - 04', teacher_email: 'linh.lam@khongtunhi.com', teacher_code: 'GV-08', current_lesson: 3, active: true },
        { id: 'YCT3-02', name: 'YCT 3 - 02', teacher_email: 'linh.lam@khongtunhi.com', teacher_code: 'GV-08', current_lesson: 12, active: true },
        { id: 'HSK1-OLD', name: 'HSK 1 Khóa Cũ', teacher_email: 'old.gv@khongtunhi.com', teacher_code: 'GV-OLD', current_lesson: 10, active: false },
      ];
      const scheduleConfigsMap = new Map([
        [
          'YCT2-04',
          {
            classCode: 'YCT2-04',
            status: 'confirmed',
            scheduleMode: 'custom_sessions',
            startTime: '09:30',
            endTime: '10:45',
            customSessions: [
              { date: '2026-12-01', startTime: '10:45', endTime: '12:00' },
              { date: '2026-12-02', startTime: '09:30', endTime: '10:45' },
            ],
            exceptions: [
              { date: '2026-12-01', status: 'postponed', makeupDate: '2026-12-05', makeupTime: '12:15', note: 'Nghỉ phép' },
            ],
          },
        ],
        [
          'YCT3-02',
          {
            classCode: 'YCT3-02',
            status: 'confirmed',
            scheduleMode: 'custom_sessions',
            startTime: '08:00',
            endTime: '09:15',
            customSessions: [
              { date: '2026-12-01', startTime: '09:00', endTime: '10:15' },
              { date: '2026-12-02', startTime: '08:00', endTime: '09:15' },
            ],
            exceptions: [],
          },
        ],
        [
          'HSK1-OLD',
          {
            classCode: 'HSK1-OLD',
            status: 'confirmed',
            scheduleMode: 'custom_sessions',
            startTime: '19:00',
            endTime: '20:30',
            customSessions: [
              { date: '2026-12-01', startTime: '19:00', endTime: '20:30' },
              { date: '2026-12-02', startTime: '19:00', endTime: '20:30' },
            ],
            exceptions: [],
          },
        ],
      ]);
      const classSessions = [
        { class_code: 'YCT3-02', session_num: 11, session_date: '2026-12-01', status: 'taught', taught_at: '2026-12-01T04:00:00Z', taught_by_email: 'linh.lam@khongtunhi.com' },
        { class_code: 'YCT2-04', session_num: 2, session_date: '2026-12-01', status: 'postponed', postpone_reason: 'Nghỉ phép', taught_by_email: 'linh.lam@khongtunhi.com' },
        { class_code: 'HSK1-OLD', session_num: 9, session_date: '2026-12-01', status: 'taught', taught_at: '2026-12-01T14:00:00Z', taught_by_email: 'old.gv@khongtunhi.com' },
      ];
      const attendanceRows = [
        { class_code: 'YCT3-02', session_num: 11, student_code: 'HV-01', date: '2026-12-01', status: 'present' },
        { class_code: 'YCT3-02', session_num: 11, student_code: 'HV-02', date: '2026-12-01', status: 'present' },
      ];

      const res = computeMonthlyTeacherAttendanceSummary({
        month: '2026-12',
        nowMs: vnDateTimeToEpochMs('2026-12-03', '10:00'),
        classes,
        teachers,
        scheduleConfigsMap,
        classSessions,
        attendanceRows,
      });

      // 1. Makeup session inherits 75-min duration (12:15 -> 13:30) instead of hardcoded +1h (13:15)
      const makeupDet = res.sessionDetails.find((d: any) => d.sessionType === 'makeup');
      expect(makeupDet).toBeTruthy();
      expect(makeupDet.startTime).toBe('12:15');
      expect(makeupDet.endTime).toBe('13:30');

      // 2. Chronological order on 2026-12-02: 08:00 (YCT3-02) MUST come BEFORE 09:30 (YCT2-04)
      const dec02 = res.sessionDetails.filter((d: any) => d.sessionDate === '2026-12-02');
      expect(dec02.map((d: any) => `${d.startTime}:${d.classCode}`)).toEqual([
        '08:00:YCT3-02',
        '09:30:YCT2-04',
      ]);

      // 3. Uncompleted sessions carry interpolated sessionNum & studentAttendanceCount attached on taught session
      expect(dec02.every((d: any) => typeof d.sessionNum === 'number' && d.sessionNum >= 1)).toBe(true);
      const yct3Dec01 = res.sessionDetails.find((d: any) => d.classCode === 'YCT3-02' && d.sessionDate === '2026-12-01');
      expect(yct3Dec01.studentAttendanceCount).toBe(2);

      // 4. Archived class preserves recorded taught session as 'scheduled' with real time & deleted teacher name, without generating bogus uncompleted row for 12-02
      const archivedRows = res.sessionDetails.filter((d: any) => d.classCode === 'HSK1-OLD');
      expect(archivedRows).toHaveLength(1);
      expect(archivedRows[0].sessionType).toBe('scheduled');
      expect(archivedRows[0].startTime).toBe('19:00');
      expect(archivedRows[0].teacherName).toBe('Cô Đã Nghỉ');

      // 5. classBreakdown & scheduledTaughtCount populated accurately
      const linhRow = res.items.find((r: any) => r.teacherEmail === 'linh.lam@khongtunhi.com');
      expect(linhRow.scheduledTaughtCount).toBe(1);
      expect(linhRow.completedCountedCount).toBe(1);
      expect(linhRow.classBreakdown).toEqual([
        { classCode: 'YCT2-04', className: 'YCT 2 - 04', taughtCount: 0, uncompletedCount: 1, postponedCount: 1 },
        { classCode: 'YCT3-02', className: 'YCT 3 - 02', taughtCount: 1, uncompletedCount: 1, postponedCount: 0 },
      ]);
    });
  });

  describe('7. Date-range payroll (11 -> 10), Proof metadata, Substitute & Trial Separation', () => {
    it('supports custom cross-month date range (2026-10-11 -> 2026-11-10), substitute handoff (0 pay for original, +1 sub for substitute), trial count, and proof/recording fields', () => {
      const teachers = [
        { code: 'GV-01', email: 'lan@khongtunhi.com', name: 'Cô Lan', active: true },
        { code: 'GV-02', email: 'mai@khongtunhi.com', name: 'Cô Mai', active: true },
      ];
      const classes = [
        { id: 'YCT1-01', name: 'YCT 1 - 01', active: true, teacher_code: 'GV-01', teacher_email: 'lan@khongtunhi.com' },
      ];
      const scheduleConfigsMap = new Map([
        [
          'YCT1-01',
          {
            classCode: 'YCT1-01',
            status: 'confirmed',
            scheduleMode: 'custom_sessions',
            startTime: '19:00',
            endTime: '20:30',
            customSessions: [
              { date: '2026-10-20', startTime: '19:00', endTime: '20:30' },
              { date: '2026-11-05', startTime: '19:00', endTime: '20:30' },
            ],
            exceptions: [],
          },
        ],
      ]);
      const classSessions = [
        {
          class_code: 'YCT1-01',
          session_num: 1,
          session_date: '2026-10-20',
          status: 'taught',
          taught_at: '2026-10-20T14:00:00Z',
          taught_by_email: 'lan@khongtunhi.com',
          proof_image_url: '/api/ktn/local-media?key=proof-oct20.png',
          recording_url: 'https://drive.google.com/file/d/oct20',
        },
      ];
      const teachingAssignments = [
        // 2026-11-05 handed off from Cô Lan -> Cô Mai and completed
        {
          id: 'sub-1',
          assignmentType: 'substitute',
          status: 'completed',
          classCode: 'YCT1-01',
          className: 'YCT 1 - 01',
          sessionNum: 2,
          sessionDate: '2026-11-05',
          startTime: '19:00',
          endTime: '20:30',
          originalTeacherEmail: 'lan@khongtunhi.com',
          originalTeacherName: 'Cô Lan',
          assignedTeacherEmail: 'mai@khongtunhi.com',
          assignedTeacherName: 'Cô Mai',
          requestReason: 'Bận việc gia đình',
          proofImageUrl: '/api/ktn/local-media?key=proof-sub1.png',
          recordingUrl: 'https://zoom.us/rec/sub1',
          completedAt: '2026-11-05T14:15:00Z',
        },
        // Trial assigned & completed for Cô Mai inside range
        {
          id: 'trial-1',
          assignmentType: 'trial',
          status: 'completed',
          classCode: 'TRIAL',
          className: 'Dạy thử · Bé An',
          sessionNum: 1,
          sessionDate: '2026-11-08',
          startTime: '17:30',
          endTime: '18:15',
          assignedTeacherEmail: 'mai@khongtunhi.com',
          assignedTeacherName: 'Cô Mai',
          trialStudentName: 'Bé An',
          proofImageUrl: '/api/ktn/local-media?key=proof-trial1.png',
          completedAt: '2026-11-08T11:30:00Z',
        },
        // Pending trial overdue for Cô Mai
        {
          id: 'trial-2',
          assignmentType: 'trial',
          status: 'assigned',
          classCode: 'TRIAL',
          className: 'Dạy thử · Bé Bình',
          sessionNum: 1,
          sessionDate: '2026-11-09',
          startTime: '18:00',
          endTime: '18:45',
          assignedTeacherEmail: 'mai@khongtunhi.com',
          assignedTeacherName: 'Cô Mai',
          trialStudentName: 'Bé Bình',
        },
      ];

      const nowMs = vnDateTimeToEpochMs('2026-11-10', '20:00');
      const res = computeMonthlyTeacherAttendanceSummary({
        month: '2026-11',
        fromDate: '2026-10-11',
        toDate: '2026-11-10',
        nowMs,
        classes,
        teachers,
        scheduleConfigsMap,
        classSessions,
        teachingAssignments,
      });

      expect(res.fromDate).toBe('2026-10-11');
      expect(res.toDate).toBe('2026-11-10');

      const lanRow = res.items.find((r: any) => r.teacherEmail === 'lan@khongtunhi.com');
      const maiRow = res.items.find((r: any) => r.teacherEmail === 'mai@khongtunhi.com');

      // Cô Lan gets only 1 credit (Oct 20), 0 credit & 0 uncompleted penalty for Nov 05 handed off
      expect(lanRow.scheduledTaughtCount).toBe(1);
      expect(lanRow.completedCountedCount).toBe(1);
      expect(lanRow.uncompletedExcludedCount).toBe(0);

      // Cô Mai gets +1 substitute +1 trial = 2 counted, and 1 pending trial
      expect(maiRow.substituteTaughtCount).toBe(1);
      expect(maiRow.trialTaughtCount).toBe(1);
      expect(maiRow.completedCountedCount).toBe(2);
      expect(maiRow.uncompletedExcludedCount).toBe(1);

      // Proof + Recording fields attached to details
      const oct20Det = res.sessionDetails.find((d: any) => d.sessionDate === '2026-10-20');
      expect(oct20Det.proofImageUrl).toBe('/api/ktn/local-media?key=proof-oct20.png');
      expect(oct20Det.recordingUrl).toBe('https://drive.google.com/file/d/oct20');

      const subDet = res.sessionDetails.find((d: any) => d.assignmentId === 'sub-1');
      expect(subDet.sessionType).toBe('substitute');
      expect(subDet.originalTeacherName).toBe('Cô Lan');
      expect(subDet.proofImageUrl).toBe('/api/ktn/local-media?key=proof-sub1.png');

      // Pending completions exclude Nov 05 for Cô Lan and include trial-2 for Cô Mai
      const lanPending = computeTeacherPendingCompletions({
        teacherEmail: 'lan@khongtunhi.com',
        nowMs,
        classes,
        teachers,
        scheduleConfigsMap,
        classSessions,
        teachingAssignments,
      });
      expect(lanPending.pendingCount).toBe(0);

      const maiPending = computeTeacherPendingCompletions({
        teacherEmail: 'mai@khongtunhi.com',
        nowMs,
        classes,
        teachers,
        scheduleConfigsMap,
        classSessions,
        teachingAssignments,
      });
      expect(maiPending.pendingCount).toBe(1);
      expect(maiPending.items[0].assignmentId).toBe('trial-2');
      expect(maiPending.items[0].trialStudentName).toBe('Bé Bình');
    });
  });

  describe('8. Web-Start Anchor, Cô Linh Chronological Numbering Regression, Edit/Unconfirm/Delete & Past-Month Lock', () => {
    it('excludes unconfirmed pre-anchor sessions from pending & payroll while preserving pre-anchor taught sessions, and prevents Cô Linh future-number jump on past dates', () => {
      const teachers = [
        { code: 'GV-KL', email: 'khanhlinh@khongtunhi.com', name: 'Cô Vũ Khánh Linh', active: true },
      ];
      const classes = [
        {
          id: 'HSK-N27',
          name: 'CT HSK4 T5-T7',
          teacher_email: 'khanhlinh@khongtunhi.com',
          teacher_code: 'GV-KL',
          current_lesson: 32,
          active: true,
        },
      ];
      // T5 (Thu=4) & T7 (Sat=6) at 20:00-21:30
      const baseCfg = {
        classCode: 'HSK-N27',
        status: 'confirmed',
        daysOfWeek: [4, 6],
        startTime: '20:00',
        endTime: '21:30',
        effectiveFrom: '2026-10-01',
        exceptions: [],
      };
      // Cô Linh's exact screenshot state BEFORE webStartDate: B30..B33 taught, 2026-12-03 (Thu) unconfirmed, 2026-12-10 (Thu) is B32
      const classSessions = [
        { class_code: 'HSK-N27', session_num: 30, session_date: '2026-12-01', status: 'taught', taught_at: '2026-12-01T14:30:00Z', taught_by_email: 'khanhlinh@khongtunhi.com' },
        { class_code: 'HSK-N27', session_num: 31, session_date: '2026-12-05', status: 'taught', taught_at: '2026-12-05T14:30:00Z', taught_by_email: 'khanhlinh@khongtunhi.com' },
        { class_code: 'HSK-N27', session_num: 32, session_date: '2026-12-10', status: 'taught', taught_at: '2026-12-10T14:30:00Z', taught_by_email: 'khanhlinh@khongtunhi.com' },
        { class_code: 'HSK-N27', session_num: 33, session_date: '2026-12-08', status: 'taught', taught_at: '2026-12-08T14:30:00Z', taught_by_email: 'khanhlinh@khongtunhi.com' },
      ];
      const nowMs = vnDateTimeToEpochMs('2026-12-10', '23:44');

      // Without webStartDate, 2026-12-03 is strictly before latest taught (2026-12-10 = B32) -> MUST NOT get 34 or 35!
      const pendingNoAnchor = computeTeacherPendingCompletions({
        teacherEmail: 'khanhlinh@khongtunhi.com',
        nowMs,
        classes,
        teachers,
        scheduleConfigsMap: new Map([['HSK-N27', baseCfg]]),
        classSessions,
      });
      const dec03Item = pendingNoAnchor.items.find((x: any) => x.sessionDate === '2026-12-03');
      expect(dec03Item).toBeTruthy();
      expect(dec03Item.hasWebStartAnchor).toBe(false);
      expect(dec03Item.sessionNum === null || dec03Item.sessionNum < 30).toBe(true);

      // Now set webStartDate = 2026-12-10, webStartSessionNum = 32
      const anchoredCfg = {
        ...baseCfg,
        webStartDate: '2026-12-10',
        webStartSessionNum: 32,
      };
      const pendingWithAnchor = computeTeacherPendingCompletions({
        teacherEmail: 'khanhlinh@khongtunhi.com',
        nowMs: vnDateTimeToEpochMs('2026-12-13', '10:00'),
        classes,
        teachers,
        scheduleConfigsMap: new Map([['HSK-N27', anchoredCfg]]),
        classSessions,
      });
      // 2026-12-03 is skipped cleanly; only 2026-12-12 (Sat, after 2026-12-10) is pending as B33 (or next available)
      expect(pendingWithAnchor.items.some((x: any) => x.sessionDate === '2026-12-03')).toBe(false);
      expect(pendingWithAnchor.items.map((x: any) => x.sessionDate)).toEqual(['2026-12-12']);
      expect(pendingWithAnchor.items[0].hasWebStartAnchor).toBe(true);

      // Monthly summary keeps all 4 pre-anchor TAUGHT sessions for payroll while skipping unconfirmed 2026-12-03!
      const summary = computeMonthlyTeacherAttendanceSummary({
        month: '2026-12',
        nowMs: vnDateTimeToEpochMs('2026-12-13', '10:00'),
        classes,
        teachers,
        scheduleConfigsMap: new Map([['HSK-N27', anchoredCfg]]),
        classSessions,
      });
      const klRow = summary.items.find((r: any) => r.teacherEmail === 'khanhlinh@khongtunhi.com');
      expect(klRow.completedCountedCount).toBe(4);
      expect(klRow.uncompletedExcludedCount).toBe(1); // Only 2026-12-12, NOT 2026-12-03
      expect(summary.sessionDetails.some((d: any) => d.sessionDate === '2026-12-03')).toBe(false);
    });

    it('supports set_web_start_anchor, teacher monthly-attendance-summary parity, update_session, unconfirm, delete_session guard & past-month lock in Worker VM', async () => {
      const harness = createLocalWorkerHarness();
      const adminToken = signTestSessionToken({
        id: 'ADMIN-1',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'senior',
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý KTN',
      });
      const linhToken = signTestSessionToken({
        id: 'GV-KTN-08',
        role: 'teacher',
        roles: ['teacher'],
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
      });
      const studentToken = signTestSessionToken({
        id: 'HS-1',
        role: 'student',
        roles: ['student'],
        email: 'hoangngan@khongtunhi.com',
        name: 'Bé Hoàng Ngân',
      });

      const simNow = '2026-12-11T08:00:00Z'; // 15:00 VN on 2026-12-11
      const simHeaders = { 'X-KTN-QA-Simulated-Now': simNow };

      // Seed confirmed schedule for YCT2-04 starting 2026-11-01
      harness.state.tables.ktn_dlp_alerts.push({
        id: 'SCHED_CFG_YCT2-04',
        room_id: 'CLASS_SCHEDULE_CONFIG',
        sender_email: 'quanly@khongtunhi.com',
        sender_name: 'YCT2-04',
        sender_role: 'admin',
        reason: 'OFFICIAL_CLASS_SCHEDULE',
        blocked_content: JSON.stringify({
          classCode: 'YCT2-04',
          status: 'confirmed',
          daysOfWeek: [2, 5],
          startTime: '19:30',
          endTime: '20:45',
          effectiveFrom: '2026-11-01',
          timezone: 'Asia/Ho_Chi_Minh',
          exceptions: [],
        }),
        created_at: '2026-11-01T00:00:00Z',
      });

      // 1. set_web_start_anchor by teacher updates scheduleConfig + current_lesson + hides prior unconfirmed sessions
      const anchorRes = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 23,
          action: 'set_web_start_anchor',
          webStartDate: '2026-12-11',
        },
        simHeaders
      );
      expect(anchorRes.status).toBe(200);
      expect(anchorRes.data.webStartDate).toBe('2026-12-11');
      expect(anchorRes.data.webStartSessionNum).toBe(23);
      expect(anchorRes.data.currentLesson).toBe(23);

      const pendingAfterAnchor = await callWorker(
        harness,
        'GET',
        '/api/ktn/teacher/pending-completions?teacherEmail=linh.lam@khongtunhi.com',
        adminToken,
        undefined,
        simHeaders
      );
      expect(pendingAfterAnchor.status).toBe(200);
      expect(pendingAfterAnchor.data.pendingCount).toBe(0);

      // 2. Teacher marks Dec 11 as taught (B23) and also marks an empty ghost column B24 (same month)
      const taught23 = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 23,
          sessionDate: '2026-12-11',
          action: 'taught',
          allowOverwriteDate: true,
        },
        simHeaders
      );
      expect(taught23.status).toBe(200);
      expect(taught23.data.sessionNum).toBe(23);

      // Add student attendance & homework to B23 so we can verify unconfirm preserves them & delete_session rejects
      harness.state.tables.ktn_attendance.push({
        id: 'ATT-23',
        class_code: 'YCT2-04',
        student_email: 'hoangngan@khongtunhi.com',
        student_code: '20260001',
        lesson_num: 23,
        session_num: 23,
        date: '2026-12-11',
        status: 'present',
      });
      harness.state.tables.ktn_homeworks.push({
        id: 'HW-23',
        class_code: 'YCT2-04',
        course_id: 'CLASS_YCT2-04',
        lesson_num: 2301,
        student_email: 'hoangngan@khongtunhi.com',
        status: 'submitted',
      });

      // 3. Teacher self-check monthly summary matches admin and blocks student (403)
      expect(
        (await callWorker(harness, 'GET', '/api/ktn/teacher/monthly-attendance-summary?month=2026-12', studentToken, undefined, simHeaders)).status
      ).toBe(403);
      const teaSummary = await callWorker(
        harness,
        'GET',
        '/api/ktn/teacher/monthly-attendance-summary?month=2026-12',
        linhToken,
        undefined,
        simHeaders
      );
      expect(teaSummary.status).toBe(200);
      expect(teaSummary.data.kpi.totalCountedSessions).toBe(1);
      expect(teaSummary.data.auditLogs.length).toBeGreaterThanOrEqual(1);

      // 4. update_session edits date in current month; delete_session rejects B23 (409 SESSION_HAS_DATA)
      const edit23 = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 23,
          sessionDate: '2026-12-10',
          action: 'update_session',
        },
        simHeaders
      );
      expect(edit23.status).toBe(200);
      expect(edit23.data.sessionDate).toBe('2026-12-10');

      const summaryAfterMove = await callWorker(
        harness,
        'GET',
        '/api/ktn/teacher/monthly-attendance-summary?month=2026-12',
        linhToken,
        undefined,
        simHeaders
      );
      expect(summaryAfterMove.status).toBe(200);
      expect(summaryAfterMove.data.kpi.totalUncompletedExcluded).toBe(0);
      expect(summaryAfterMove.data.kpi.totalCountedSessions).toBe(1);

      const del23Blocked = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 23,
          action: 'delete_session',
        },
        simHeaders
      );
      expect(del23Blocked.status).toBe(409);
      expect(del23Blocked.data.error).toBe('SESSION_HAS_DATA');

      // 5. unconfirm reverts B23 -> scheduled while preserving attendance & homework
      const unconfirm23 = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 23,
          action: 'unconfirm',
        },
        simHeaders
      );
      expect(unconfirm23.status).toBe(200);
      expect(unconfirm23.data.sessionItem.status).toBe('scheduled');
      expect(harness.state.tables.ktn_attendance.some((a: any) => a.id === 'ATT-23')).toBe(true);
      expect(harness.state.tables.ktn_homeworks.some((h: any) => h.id === 'HW-23')).toBe(true);

      // 6. Empty ghost column B24 CAN be deleted cleanly
      await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 24,
          sessionDate: '2026-12-11',
          action: 'taught',
        },
        simHeaders
      );
      const del24 = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 24,
          action: 'delete_session',
        },
        simHeaders
      );
      expect(del24.status).toBe(200);
      expect(del24.data.deleted).toBe(true);
      expect(del24.data.currentLesson).toBe(23);
      expect(harness.state.tables.ktn_class_sessions.some((s: any) => s.class_code === 'YCT2-04' && Number(s.session_num) === 24)).toBe(false);

      // 7a. Practice month (Nov 2026, pre-web Excel payroll): in Dec 2026, Teacher CAN edit/renumber/unconfirm/delete Nov practice session,
      // while Teacher STILL cannot confirm a brand-new taught session in Nov (403 PAST_MONTH_LOCKED) or move taught date to future (400).
      await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        adminToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 15,
          sessionDate: '2026-11-20',
          action: 'taught',
        },
        simHeaders
      );
      const teacherNovEdit = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 15,
          sessionDate: '2026-11-21',
          action: 'update_session',
        },
        simHeaders
      );
      expect(teacherNovEdit.status).toBe(200);
      expect(teacherNovEdit.data.sessionDate).toBe('2026-11-21');

      const teacherNovFutureBlocked = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 15,
          sessionDate: '2026-12-25',
          action: 'update_session',
        },
        simHeaders
      );
      expect(teacherNovFutureBlocked.status).toBe(400);
      expect(teacherNovFutureBlocked.data.error).toBe('FUTURE_SESSION_DATE_FORBIDDEN');

      const teacherNovNewTaughtBlocked = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 16,
          sessionDate: '2026-11-28',
          action: 'taught',
        },
        simHeaders
      );
      expect(teacherNovNewTaughtBlocked.status).toBe(403);
      expect(teacherNovNewTaughtBlocked.data.error).toBe('PAST_MONTH_LOCKED');

      const teacherNovDelete = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 15,
          action: 'delete_session',
        },
        simHeaders
      );
      expect(teacherNovDelete.status).toBe(200);
      expect(teacherNovDelete.data.deleted).toBe(true);

      // 7b. Official locked month (Dec 2026 viewed in Jan 2027): Teacher is STRICTLY locked (403 PAST_MONTH_LOCKED),
      // while BOTH Ops Manager (adminTier: 'ops') AND Senior Admin CAN edit/unconfirm/delete/confirm with audit trail.
      const createOpsRes = await callWorker(harness, 'PUT', '/api/ktn/admin/ops-managers', adminToken, {
        email: 'vanhanh@khongtunhi.com',
        name: 'Quản lý vận hành',
        active: true,
        password: 'OpsTestPassword#2026',
      });
      expect(createOpsRes.status).toBe(200);
      const opsLoginRes = await callWorker(harness, 'POST', '/api/ktn/auth/login', undefined, {
        identifier: 'vanhanh@khongtunhi.com',
        password: 'OpsTestPassword#2026',
      });
      expect(opsLoginRes.status).toBe(200);
      const opsToken = opsLoginRes.data.token;
      const janSimHeaders = { 'X-KTN-QA-Simulated-Now': '2027-01-05T03:00:00Z' };
      await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        adminToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 30,
          sessionDate: '2026-12-10',
          action: 'taught',
        },
        janSimHeaders
      );

      for (const payload of [
        { classCode: 'YCT2-04', sessionNum: 30, sessionDate: '2026-12-11', action: 'update_session' },
        { classCode: 'YCT2-04', sessionNum: 30, action: 'unconfirm' },
        { classCode: 'YCT2-04', sessionNum: 30, action: 'delete_session' },
        { classCode: 'YCT2-04', sessionNum: 31, sessionDate: '2026-12-12', action: 'taught' },
      ]) {
        const blocked = await callWorker(
          harness,
          'POST',
          '/api/ktn/teacher/session-action',
          linhToken,
          payload,
          janSimHeaders
        );
        expect(blocked.status).toBe(403);
        expect(blocked.data.error).toBe('PAST_MONTH_LOCKED');
      }

      const opsPastEdit = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        opsToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 30,
          sessionDate: '2026-12-11',
          action: 'update_session',
        },
        janSimHeaders
      );
      expect(opsPastEdit.status).toBe(200);
      expect(opsPastEdit.data.sessionDate).toBe('2026-12-11');

      const opsPastUnconfirm = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        opsToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 30,
          action: 'unconfirm',
        },
        janSimHeaders
      );
      expect(opsPastUnconfirm.status).toBe(200);

      const opsPastConfirm = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        opsToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 30,
          sessionDate: '2026-12-11',
          action: 'taught',
        },
        janSimHeaders
      );
      expect(opsPastConfirm.status).toBe(200);

      const seniorPastDelete = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        adminToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 30,
          action: 'delete_session',
        },
        janSimHeaders
      );
      expect(seniorPastDelete.status).toBe(200);
      expect(seniorPastDelete.data.deleted).toBe(true);

      const opsAuditEntries = harness.state.tables.ktn_dlp_alerts.filter(
        (r: any) => r.room_id === 'CLASS_SESSION_AUDIT' && r.sender_email === 'vanhanh@khongtunhi.com'
      );
      expect(opsAuditEntries.length).toBeGreaterThanOrEqual(3);
      const parsedOpsAudit = opsAuditEntries.map((r: any) => JSON.parse(r.blocked_content || '{}'));
      expect(parsedOpsAudit.some((e: any) => e.action === 'SESSION_ADMIN_PAST_MONTH_CONFIRMED' && e.actorAdminTier === 'ops')).toBe(true);
    });

    it('supports direct co-teaching native_teacher + assistant assignment flow (no manager approval), 3-role payroll separation, legacy pending_approval review & unranked teacher Arena games', async () => {
      const harness = createLocalWorkerHarness();
      harness.state.tables.ktn_teachers.push(
        {
          code: 'GV-NATIVE-01',
          email: 'native@khongtunhi.com',
          name: 'Thầy Alex (Bản ngữ)',
          active: true,
          status: 'active',
        },
        {
          code: 'GV-TA-01',
          email: 'trogiang@khongtunhi.com',
          name: 'Cô Hà (Trợ giảng)',
          active: true,
          status: 'active',
        }
      );

      const adminToken = signTestSessionToken({
        id: 'ADMIN-1',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'senior',
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý KTN',
      });
      const linhToken = signTestSessionToken({
        id: 'GV-KTN-08',
        role: 'teacher',
        roles: ['teacher'],
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
      });

      const curVnDate = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
      const curVnMonth = curVnDate.slice(0, 7);

      // 1. Teacher colleagues endpoint returns active teachers without exposing private salary/phone fields
      const colRes = await callWorker(harness, 'GET', '/api/ktn/teacher/colleagues', linhToken);
      expect(colRes.status).toBe(200);
      expect(colRes.data.colleagues.some((c: any) => c.email === 'native@khongtunhi.com')).toBe(true);
      expect(colRes.data.colleagues.some((c: any) => c.email === 'trogiang@khongtunhi.com')).toBe(true);

      // 2. Primary teacher adds Native Teacher + TA -> created immediately in 'assigned' (NO pending_approval)
      const addCoRes = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-co-teachers',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 10,
          sessionDate: curVnDate,
          replacesPrimaryCredit: true,
          proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/co-teach-proof.png',
          participants: [
            { teacherEmail: 'native@khongtunhi.com', role: 'native_teacher' },
            { teacherEmail: 'trogiang@khongtunhi.com', role: 'assistant' },
          ],
        }
      );
      expect(addCoRes.status).toBe(200);
      expect(addCoRes.data.assignments).toHaveLength(2);
      expect(addCoRes.data.assignments.every((a: any) => a.status === 'assigned')).toBe(true);
      const nativeAssign = addCoRes.data.assignments.find((a: any) => a.type === 'native_teacher');
      const taAssign = addCoRes.data.assignments.find((a: any) => a.type === 'assistant');
      expect(nativeAssign).toBeTruthy();
      expect(taAssign).toBeTruthy();

      // Ensure no co_teacher_approval_request admin notification was emitted
      const hasAdminApprovalReq = (harness.state.tables.ktn_notifications || []).some(
        (n: any) =>
          n?.type === 'co_teacher_approval_request' ||
          String(n?.event_id || '').startsWith('COTEACH-REQ-')
      );
      const hasAdminApprovalAlert = (harness.state.tables.ktn_dlp_alerts || []).some((a: any) =>
        String(a?.blocked_content || '').includes('co_teacher_approval_request')
      );
      expect(hasAdminApprovalReq).toBe(false);
      expect(hasAdminApprovalAlert).toBe(false);

      // Before teaching completion: pendingApprovals is 0, payroll counted stays 0 for both native & TA
      const preSummary = await callWorker(
        harness,
        'GET',
        `/api/ktn/admin/teacher-attendance-summary?month=${curVnMonth}`,
        adminToken
      );
      expect(preSummary.status).toBe(200);
      expect(preSummary.data.pendingApprovals).toHaveLength(0);
      const preNative = preSummary.data.items.find((r: any) => r.teacherEmail === 'native@khongtunhi.com');
      const preTa = preSummary.data.items.find((r: any) => r.teacherEmail === 'trogiang@khongtunhi.com');
      expect(preNative.nativeTaughtCount).toBe(0);
      expect(preNative.pendingApprovalCount).toBe(0);
      expect(preTa.assistantTaughtCount).toBe(0);

      // 3. Teacher completes with proof photo -> BOTH native_teacher and sibling assistant become 'completed' immediately
      const completeRes = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/teaching-assignments/complete',
        linhToken,
        {
          assignmentId: nativeAssign.id,
          proofImageUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/co-teach-proof.png',
        }
      );
      expect(completeRes.status).toBe(200);
      expect(completeRes.data.assignment.status).toBe('completed');

      const postSummary = await callWorker(
        harness,
        'GET',
        `/api/ktn/admin/teacher-attendance-summary?month=${curVnMonth}`,
        adminToken
      );
      expect(postSummary.data.pendingApprovals).toHaveLength(0);
      const postNative = postSummary.data.items.find((r: any) => r.teacherEmail === 'native@khongtunhi.com');
      const postTa = postSummary.data.items.find((r: any) => r.teacherEmail === 'trogiang@khongtunhi.com');
      expect(postNative.nativeTaughtCount).toBe(1);
      expect(postNative.completedCountedCount).toBe(1);
      expect(postTa.assistantTaughtCount).toBe(1);
      expect(postTa.completedCountedCount).toBe(1);

      // 3b. Legacy pending_approval rows can still be approved/rejected via admin review endpoint
      const legacyId = 'COTEACH_LEGACY_APPROVAL_01';
      harness.state.tables.ktn_dlp_alerts.push({
        id: legacyId,
        room_id: 'CLASS_TEACHING_ASSIGNMENT',
        sender_email: 'trogiang@khongtunhi.com',
        sender_name: 'YCT2-04',
        sender_role: 'admin',
        reason: 'SUBSTITUTE_TEACHING_ASSIGNMENT',
        resolved: false,
        blocked_content: JSON.stringify({
          id: legacyId,
          type: 'assistant',
          status: 'pending_approval',
          sessionDate: curVnDate,
          startTime: '18:00',
          endTime: '19:00',
          classCode: 'YCT2-04',
          assignedTeacherEmail: 'trogiang@khongtunhi.com',
          assignedTeacherCode: 'GV-TA-01',
          assignedTeacherName: 'Cô Hà (Trợ giảng)',
          originalTeacherEmail: 'linh.lam@khongtunhi.com',
        }),
        created_at: new Date().toISOString(),
      });
      const legacyRejectRes = await callWorker(
        harness,
        'POST',
        '/api/ktn/admin/teaching-assignments/review',
        adminToken,
        { assignmentId: legacyId, decision: 'reject', rejectionReason: 'Bản ghi cũ trùng lịch' }
      );
      expect(legacyRejectRes.status).toBe(200);
      expect(legacyRejectRes.data.assignment.status).toBe('rejected');

      // 4. Arena unranked mode for teacher: zero DB writes to sessions/events/profiles
      // @ts-expect-error untyped mjs worker module
      const { handleArenaRequest } = await import('../../../../arena-worker.mjs');
      const supabaseCalls: any[] = [];
      const mockDeps = {
        extractSessionFromRequest: async () => ({ role: 'teacher', email: 'linh.lam@khongtunhi.com', name: 'Cô Linh' }),
        normalizeEmail: (e: string) => String(e || '').trim().toLowerCase(),
        jsonResponse: (data: any, status = 200) =>
          new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }),
        supabaseRequest: async (_env: any, path: string, opts: any) => {
          supabaseCalls.push({ path, method: opts?.method || 'GET' });
          return { ok: true, data: [] };
        },
        handleTuitionProtectedEndpoints: async () => null,
      };
      const startRes = await handleArenaRequest(
        new Request('https://khongtunhi.com/api/ktn/arena/session/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'speed-blitz', difficulty: 2, levelId: 'hsk1' }),
        }),
        {},
        null,
        mockDeps
      );
      const startJson = await startRes.json();
      expect(startRes.status).toBe(200);
      expect(startJson.unranked).toBe(true);
      expect(supabaseCalls).toHaveLength(0);

      const finishRes = await handleArenaRequest(
        new Request('https://khongtunhi.com/api/ktn/arena/session/finish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: startJson.sessionId,
            mode: 'speed-blitz',
            difficulty: 2,
            rawScore: 120,
            accuracy: 95,
            bestCombo: 8,
            durationMs: 45000,
          }),
        }),
        {},
        null,
        mockDeps
      );
      const finishJson = await finishRes.json();
      expect(finishRes.status).toBe(200);
      expect(finishJson.unranked).toBe(true);
      expect(supabaseCalls).toHaveLength(0);
    });

    it('enforces default 2026-12-10 cutover without pre-10/12 false missing alerts and labels sequentially ignoring pre-anchor rows', () => {
      const teachers = [{ code: 'GV-KL', name: 'Cô Khánh Linh', email: 'khanhlinh@khongtunhi.com' }];
      const classes = [
        {
          id: 'HSK-N27',
          name: 'HSK4 T5-T7',
          teacher_email: 'khanhlinh@khongtunhi.com',
          current_lesson: 32,
          active: true,
        },
      ];
      const baseCfg = {
        classCode: 'HSK-N27',
        status: 'confirmed',
        daysOfWeek: [4, 6],
        startTime: '20:00',
        endTime: '21:30',
        effectiveFrom: '2026-10-01',
        exceptions: [],
      };
      // Old pre-anchor taught B32 on 28/11 must NOT collide with anchor 10/12 = B32
      const classSessions = [
        {
          class_code: 'HSK-N27',
          session_num: 32,
          session_date: '2026-11-28',
          status: 'taught',
          taught_at: '2026-11-28T14:30:00Z',
          taught_by_email: 'khanhlinh@khongtunhi.com',
        },
      ];

      // With defaultWebStartDate = '2026-12-10' and NO explicit anchor yet: 2026-12-03 & 2026-12-05 are skipped; only 2026-12-10 & 2026-12-12 are pending!
      const pendingDefault = computeTeacherPendingCompletions({
        teacherEmail: 'khanhlinh@khongtunhi.com',
        nowMs: vnDateTimeToEpochMs('2026-12-13', '10:00'),
        classes,
        teachers,
        scheduleConfigsMap: new Map([['HSK-N27', baseCfg]]),
        classSessions,
        defaultWebStartDate: '2026-12-10',
      });
      expect(pendingDefault.items.map((x: any) => x.sessionDate)).toEqual(['2026-12-10', '2026-12-12']);

      // With explicit anchor (10/12 = Buổi 32), 2026-12-10 MUST be 32 and 2026-12-12 MUST be 33 (NOT skipped because 28/11 had B32)
      const anchoredCfg = { ...baseCfg, webStartDate: '2026-12-10', webStartSessionNum: 32 };
      const pendingAnchored = computeTeacherPendingCompletions({
        teacherEmail: 'khanhlinh@khongtunhi.com',
        nowMs: vnDateTimeToEpochMs('2026-12-13', '10:00'),
        classes,
        teachers,
        scheduleConfigsMap: new Map([['HSK-N27', anchoredCfg]]),
        classSessions,
        defaultWebStartDate: '2026-12-10',
      });
      expect(pendingAnchored.items.map((x: any) => `${x.sessionDate}:${x.sessionNum}`)).toEqual([
        '2026-12-10:32',
        '2026-12-12:33',
      ]);

      // Monthly summary skips unconfirmed pre-10/12 occurrences while keeping pre-10/12 taught records
      const monthly = computeMonthlyTeacherAttendanceSummary({
        month: '2026-12',
        nowMs: vnDateTimeToEpochMs('2026-12-13', '10:00'),
        classes,
        teachers,
        scheduleConfigsMap: new Map([['HSK-N27', anchoredCfg]]),
        classSessions,
        defaultWebStartDate: '2026-12-10',
      });
      const uncompletedDates = monthly.sessionDetails
        .filter((d: any) => d.sessionStatus === 'uncompleted_excluded')
        .map((d: any) => `${d.sessionDate}:${d.sessionNum}`);
      expect(uncompletedDates).toEqual(['2026-12-10:32', '2026-12-12:33']);
    });

    it('narrows CLASS_REMINDER_LOG query, stops cleanly within fromCron budget, and prebuilt indexes match uncached output', async () => {
      const teachers = [
        { code: 'GV-1', email: 'gv1@khongtunhi.com', name: 'Cô 1', active: true, assigned_classes: ['B-01'] },
        { code: 'GV-2', email: 'gv2@khongtunhi.com', name: 'Cô 2', active: true, assigned_classes: ['B-02'] },
        { code: 'GV-3', email: 'gv3@khongtunhi.com', name: 'Cô 3', active: true, assigned_classes: ['B-03'] },
      ];
      const classes = [
        { id: 'B-01', name: 'Lớp 1', teacher_email: 'gv1@khongtunhi.com', teacher_code: 'GV-1', active: true },
        { id: 'B-02', name: 'Lớp 2', teacher_email: 'gv2@khongtunhi.com', teacher_code: 'GV-2', active: true },
        { id: 'B-03', name: 'Lớp 3', teacher_email: 'gv3@khongtunhi.com', teacher_code: 'GV-3', active: true },
      ];
      const scheduleMap = new Map(
        ['B-01', 'B-02', 'B-03'].map((cc) => [
          cc,
          {
            classCode: cc,
            status: 'confirmed',
            scheduleMode: 'custom_sessions',
            customSessions: [{ date: '2026-12-16', startTime: '19:00', endTime: '20:00' }],
          },
        ])
      );

      // Verify prebuilt indexes match default computation identically
      const directPending = computeTeacherPendingCompletions({
        teacherEmail: 'gv1@khongtunhi.com',
        nowMs: vnDateTimeToEpochMs('2026-12-17', '10:00'),
        classes,
        teachers,
        scheduleConfigsMap: scheduleMap,
        classSessions: [],
      });
      const preIdx = buildTeacherIndexes(teachers, classes);
      const preOwned = computeTeacherOwnedClassesMap(teachers, classes, preIdx);
      const prebuiltPending = computeTeacherPendingCompletions({
        teacherEmail: 'gv1@khongtunhi.com',
        nowMs: vnDateTimeToEpochMs('2026-12-17', '10:00'),
        classes,
        teachers,
        scheduleConfigsMap: scheduleMap,
        classSessions: [],
        prebuiltTeacherIdx: preIdx,
        prebuiltOwnedByEmail: preOwned,
        prebuiltSessionsByClass: new Map(),
        prebuiltNormalizedAssignments: [],
      });
      expect(prebuiltPending.items).toEqual(directPending.items);

      const queriedPaths: string[] = [];
      const emittedClasses: string[] = [];
      const cronDeps = {
        supabaseRequest: async (_env: any, p: string) => {
          queriedPaths.push(String(p || ''));
          if (p.startsWith('ktn_classes')) return { ok: true, data: classes };
          if (p.startsWith('ktn_teachers')) return { ok: true, data: teachers };
          return { ok: true, data: [] };
        },
        loadAllClassScheduleConfigs: async () => scheduleMap,
        emitTargetedLifecycleNotification: async (_env: any, payload: any) => {
          emittedClasses.push(payload.classCode);
          return { ok: true, idempotentReplay: false, pushResult: { subscriptionCount: 1, total: 1 } };
        },
      };

      const budgetedRes = await runTeacherCompletionReminderCron(
        {},
        cronDeps,
        {
          nowMs: vnDateTimeToEpochMs('2026-12-17', '10:00'),
          fromCron: true,
          maxNotificationsPerRun: 2,
        }
      );
      expect(
        queriedPaths.some(
          (p) =>
            p.startsWith('ktn_dlp_alerts?room_id=eq.CLASS_REMINDER_LOG') &&
            p.includes('reason=eq.TEACHER_COMPLETION_REMINDER') &&
            p.includes('created_at=gte.')
        )
      ).toBe(true);
      expect(budgetedRes.ok).toBe(true);
      expect(budgetedRes.remindedCount).toBe(2);
      expect(budgetedRes.stoppedByBudget).toBe(true);
      expect(emittedClasses).toEqual(['B-01', 'B-02']);
    });

    it('shards 30+ eligible teachers across 15-min runs covering 100% cleanly and keeps canonical sessionNum', async () => {
      const teachers = Array.from({ length: 30 }, (_, i) => {
        const n = String(i + 1).padStart(2, '0');
        return { code: `GV-${n}`, email: `gv${n}@khongtunhi.com`, name: `Cô ${n}`, active: true, assigned_classes: [`S-${n}`] };
      });
      const classes = Array.from({ length: 30 }, (_, i) => {
        const n = String(i + 1).padStart(2, '0');
        return { id: `S-${n}`, name: `Lớp ${n}`, teacher_email: `gv${n}@khongtunhi.com`, teacher_code: `GV-${n}`, active: true };
      });
      const scheduleMap = new Map(
        classes.map((c) => [
          c.id,
          {
            classCode: c.id,
            status: 'confirmed',
            daysOfWeek: [3],
            startTime: '19:00',
            endTime: '20:00',
            effectiveFrom: '2026-12-01',
            webStartDate: '2026-12-09',
            webStartSessionNum: 10,
          },
        ])
      );
      const sentNums: Array<{ email: string; sessionNum: number | null }> = [];
      const shardDeps = {
        supabaseRequest: async (_env: any, p: string) => {
          if (p.startsWith('ktn_classes')) return { ok: true, data: classes };
          if (p.startsWith('ktn_teachers')) return { ok: true, data: teachers };
          return { ok: true, data: [] };
        },
        loadAllClassScheduleConfigs: async () => scheduleMap,
        emitTargetedLifecycleNotification: async (_env: any, payload: any) => {
          sentNums.push({ email: payload.recipientEmail, sessionNum: payload.sessionNum });
          return { ok: true, idempotentReplay: false, pushResult: { subscriptionCount: 1 } };
        },
      };

      const unionEmails: string[] = [];
      const shardCountsSeen = new Set<number>();
      for (const hhmm of ['2026-12-17T00:00:00Z', '2026-12-17T00:15:00Z', '2026-12-17T00:30:00Z', '2026-12-17T00:45:00Z']) {
        const res = await runTeacherCompletionReminderCron({}, shardDeps, {
          nowMs: Date.parse(hhmm),
          fromCron: true,
          teacherShardCount: 4,
          maxNotificationsPerRun: 50,
          maxEmitSubrequests: 500,
        });
        shardCountsSeen.add(res.shardCount);
        for (const n of res.notifications) unionEmails.push(n.teacherEmail);
      }
      expect(Array.from(shardCountsSeen)).toEqual([4]);
      expect(unionEmails).toHaveLength(30);
      expect(new Set(unionEmails).size).toBe(30);
      // Verify canonical sessionNum (2026-12-09 = Wed B10, 2026-12-16 = Wed B11) was computed via full pass
      expect(sentNums.every((x) => x.sessionNum === 11)).toBe(true);
    });

    it('expands 2 weekly shifts on the same weekday, respects originalStartTime exception for 1 shift only, and numbers both sequentially', () => {
      const multiShiftCfg = {
        classCode: 'LO7-MULTI',
        status: 'confirmed',
        daysOfWeek: [6], // Saturday
        startTime: '08:00',
        endTime: '09:30',
        scheduleSlots: [
          { dayOfWeek: 6, startTime: '08:00', endTime: '09:30' },
          { dayOfWeek: 6, startTime: '18:00', endTime: '20:00' },
        ],
        effectiveFrom: '2026-12-01',
        effectiveUntil: '2026-12-31',
        webStartDate: '2026-12-05',
        webStartSessionNum: 10,
        exceptions: [
          {
            date: '2026-12-12',
            originalStartTime: '08:00',
            type: 'postponed',
            status: 'postponed',
            note: 'Hoãn riêng ca sáng',
          },
        ],
      };

      const occs = enumerateClassOccurrencesInMonth(multiShiftCfg, '2026-12');
      // Dec 05 (2 shifts), Dec 12 (08:00 postponed + 18:00 scheduled), Dec 19 (2), Dec 26 (2)
      expect(occs.map((o: any) => `${o.date}:${o.startTime}:${o.scheduleStatus}`)).toEqual([
        '2026-12-05:08:00:scheduled',
        '2026-12-05:18:00:scheduled',
        '2026-12-12:08:00:postponed',
        '2026-12-12:18:00:scheduled',
        '2026-12-19:08:00:scheduled',
        '2026-12-19:18:00:scheduled',
        '2026-12-26:08:00:scheduled',
        '2026-12-26:18:00:scheduled',
      ]);

      const numMap = resolveScheduledSessionNumbersForClass({
        cfg: multiShiftCfg,
        clsRow: { id: 'LO7-MULTI', current_lesson: 10 },
        classSessList: [
          { classCode: 'LO7-MULTI', sessionNum: 10, status: 'taught', effectiveDate: '2026-12-05' },
        ],
        occurrences: occs,
        asOfDate: '2026-12-26',
      });
      expect(numMap.get('2026-12-05::08:00::REG')).toBe(10);
      expect(numMap.get('2026-12-05::18:00::REG')).toBe(11);
      expect(numMap.get('2026-12-12::18:00::REG')).toBe(12);
    });
  });

  describe('9. Postpone Session Auto-Renumbering & Compaction (v3.14.16)', () => {
    it('does not consume lesson number when Buổi 14 is postponed (anchored, unanchored Case B, consecutive postpones & multi-shift)', () => {
      const monFriCfgAnchored = {
        classCode: 'HSK-N18',
        status: 'confirmed',
        daysOfWeek: [1, 5], // Mon, Fri
        startTime: '20:00',
        endTime: '21:30',
        scheduleSlots: [
          { dayOfWeek: 1, startTime: '20:00', endTime: '21:30' },
          { dayOfWeek: 5, startTime: '20:00', endTime: '21:30' },
        ],
        effectiveFrom: '2026-12-01',
        webStartDate: '2026-12-07',
        webStartSessionNum: 13,
        exceptions: [
          { date: '2026-12-11', type: 'postponed', status: 'postponed', note: 'Cô xin hoãn' },
        ],
      };

      const sessList = [
        { classCode: 'HSK-N18', sessionNum: 13, status: 'taught', effectiveDate: '2026-12-07', sessionDate: '2026-12-07', taughtByEmail: 'vietlinh@khongtunhi.com' },
        { classCode: 'HSK-N18', sessionNum: 14, status: 'postponed', effectiveDate: '2026-12-11', sessionDate: '2026-12-11', postponeReason: 'Cô xin hoãn' },
      ];

      const decOccs = enumerateClassOccurrencesInMonth(monFriCfgAnchored, '2026-12');
      // Anchored class: 07/12 = B13 (taught), 11/12 = postponed, 14/12 MUST be B14 (not 15!), 18/12 MUST be B15
      const anchoredMap = resolveScheduledSessionNumbersForClass({
        cfg: monFriCfgAnchored,
        clsRow: { id: 'HSK-N18', current_lesson: 14 },
        classSessList: sessList,
        occurrences: decOccs,
        asOfDate: '2026-12-20',
      });
      expect(anchoredMap.get('2026-12-07::20:00::REG')).toBe(13);
      expect(anchoredMap.get('2026-12-14::20:00::REG')).toBe(14);
      expect(anchoredMap.get('2026-12-18::20:00::REG')).toBe(15);

      // Unanchored Case B (like HSK-N18 before webStartAnchor was explicitly saved)
      const monFriCfgUnanchored = {
        ...monFriCfgAnchored,
        webStartDate: null,
        webStartSessionNum: null,
      };
      const unanchoredMap = resolveScheduledSessionNumbersForClass({
        cfg: monFriCfgUnanchored,
        clsRow: { id: 'HSK-N18', current_lesson: 14 },
        classSessList: sessList,
        occurrences: enumerateClassOccurrencesInMonth(monFriCfgUnanchored, '2026-12'),
        asOfDate: '2026-12-20',
      });
      expect(unanchoredMap.get('2026-12-07::20:00::REG')).toBe(13);
      expect(unanchoredMap.get('2026-12-14::20:00::REG')).toBe(14);
      expect(unanchoredMap.get('2026-12-18::20:00::REG')).toBe(15);

      // Pending completions & Monthly payroll summary both surface 14/12 as Buổi 14 (and keep 11/12 postponed without consuming #14)
      const teachers = [
        { code: 'GV-VL', email: 'vietlinh@khongtunhi.com', name: 'Cô Việt Linh', active: true, assigned_classes: ['HSK-N18'] },
      ];
      const classes = [
        { id: 'HSK-N18', name: 'CTKTN HSK2 T2-T6', teacher_code: 'GV-VL', teacher_email: 'vietlinh@khongtunhi.com', current_lesson: 14, total_lessons: 25, active: true },
      ];
      const pending = computeTeacherPendingCompletions({
        teacherEmail: 'vietlinh@khongtunhi.com',
        nowMs: vnDateTimeToEpochMs('2026-12-15', '10:00'),
        classes,
        teachers,
        scheduleConfigsMap: new Map([['HSK-N18', monFriCfgUnanchored]]),
        classSessions: sessList,
        defaultWebStartDate: '2026-12-10',
      });
      expect(pending.items.map((x: any) => `${x.sessionDate}:${x.sessionNum}`)).toEqual(['2026-12-14:14']);

      const monthly = computeMonthlyTeacherAttendanceSummary({
        month: '2026-12',
        nowMs: vnDateTimeToEpochMs('2026-12-15', '10:00'),
        classes,
        teachers,
        scheduleConfigsMap: new Map([['HSK-N18', monFriCfgUnanchored]]),
        classSessions: sessList,
        defaultWebStartDate: '2026-12-10',
      });
      const postponedDetail = monthly.sessionDetails.find((d: any) => d.sessionDate === '2026-12-11');
      expect(postponedDetail?.sessionStatus).toBe('postponed_cancelled');
      expect(postponedDetail?.sessionNum).toBeNull();
      const pendingDetail = monthly.sessionDetails.find((d: any) => d.sessionDate === '2026-12-14');
      expect(pendingDetail?.sessionStatus).toBe('uncompleted_excluded');
      expect(pendingDetail?.sessionNum).toBe(14);

      // Boundary: 2 consecutive postponements on Buổi 14 (11/12 & 14/12) -> 18/12 STILL gets Buổi 14!
      const doublePostponeCfg = {
        ...monFriCfgUnanchored,
        exceptions: [
          { date: '2026-12-11', type: 'postponed', status: 'postponed', note: 'Hoãn lần 1' },
          { date: '2026-12-14', type: 'postponed', status: 'postponed', note: 'Hoãn lần 2' },
        ],
      };
      const doubleSessList = [
        sessList[0],
        { classCode: 'HSK-N18', sessionNum: 14, status: 'postponed', effectiveDate: '2026-12-14', sessionDate: '2026-12-14', postponeReason: 'Hoãn lần 2' },
      ];
      const pendingAfterDouble = computeTeacherPendingCompletions({
        teacherEmail: 'vietlinh@khongtunhi.com',
        nowMs: vnDateTimeToEpochMs('2026-12-19', '10:00'),
        classes,
        teachers,
        scheduleConfigsMap: new Map([['HSK-N18', doublePostponeCfg]]),
        classSessions: doubleSessList,
        defaultWebStartDate: '2026-12-10',
      });
      expect(pendingAfterDouble.items.map((x: any) => `${x.sessionDate}:${x.sessionNum}`)).toEqual(['2026-12-18:14']);
      const monthlyDouble = computeMonthlyTeacherAttendanceSummary({
        month: '2026-12',
        nowMs: vnDateTimeToEpochMs('2026-12-19', '10:00'),
        classes,
        teachers,
        scheduleConfigsMap: new Map([['HSK-N18', doublePostponeCfg]]),
        classSessions: doubleSessList,
        defaultWebStartDate: '2026-12-10',
      });
      const teacherSummary = monthlyDouble.items.find((t: any) => t.teacherEmail === 'vietlinh@khongtunhi.com');
      expect(teacherSummary?.postponedExcludedCount).toBe(2);

      // Multi-shift Saturday boundary: postponing 08:00 shift leaves 18:00 shift active as Buổi 14
      const multiShiftSatCfg = {
        classCode: 'SAT-2CA',
        status: 'confirmed',
        daysOfWeek: [6],
        startTime: '08:00',
        endTime: '09:30',
        scheduleSlots: [
          { dayOfWeek: 6, startTime: '08:00', endTime: '09:30' },
          { dayOfWeek: 6, startTime: '18:00', endTime: '19:30' },
        ],
        effectiveFrom: '2026-12-01',
        exceptions: [
          { date: '2026-12-12', originalStartTime: '08:00', type: 'postponed', status: 'postponed', note: 'Hoãn ca sáng' },
        ],
      };
      const satOccs = enumerateClassOccurrencesInMonth(multiShiftSatCfg, '2026-12');
      const satNumMap = resolveScheduledSessionNumbersForClass({
        cfg: multiShiftSatCfg,
        clsRow: { id: 'SAT-2CA', current_lesson: 14 },
        classSessList: [
          { classCode: 'SAT-2CA', sessionNum: 12, status: 'taught', effectiveDate: '2026-12-05' },
          { classCode: 'SAT-2CA', sessionNum: 13, status: 'taught', effectiveDate: '2026-12-05' },
          { classCode: 'SAT-2CA', sessionNum: 14, status: 'postponed', effectiveDate: '2026-12-12' },
        ],
        occurrences: satOccs,
        asOfDate: '2026-12-13',
      });
      expect(satNumMap.get('2026-12-12::18:00::REG')).toBe(14);
    });

    it('reuses postponed sessionNum on next taught date, auto-compacts later sessions on retroactive postpone, and heals legacy HSK-N18 gaps via compact_postponed', async () => {
      const harness = createLocalWorkerHarness();
      const adminToken = signTestSessionToken({
        id: 'ADMIN-1',
        role: 'admin',
        roles: ['admin'],
        adminTier: 'senior',
        email: 'quanly@khongtunhi.com',
        name: 'Quản lý KTN',
      });
      const linhToken = signTestSessionToken({
        id: 'GV-KTN-08',
        role: 'teacher',
        roles: ['teacher'],
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
      });

      // Configure YCT2-04 as Mon/Fri 20:00-21:30 starting 2026-12-01, current_lesson = 13
      const yctRow = harness.state.tables.ktn_classes.find((c: any) => c.id === 'YCT2-04');
      yctRow.current_lesson = 13;
      const cfgSave = await callWorker(harness, 'PUT', '/api/ktn/classes/schedule', adminToken, {
        classCode: 'YCT2-04',
        daysOfWeek: [1, 5],
        startTime: '20:00',
        endTime: '21:30',
        scheduleSlots: [
          { dayOfWeek: 1, startTime: '20:00', endTime: '21:30' },
          { dayOfWeek: 5, startTime: '20:00', endTime: '21:30' },
        ],
        effectiveFrom: '2026-12-01',
        status: 'confirmed',
      });
      expect(cfgSave.status).toBe(200);

      const decSimHeaders = { 'X-KTN-QA-Simulated-Now': '2026-12-15T03:00:00Z' };

      // 1) Buổi 13 (07/12) -> taught
      const r13 = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        { classCode: 'YCT2-04', sessionNum: 13, sessionDate: '2026-12-07', action: 'taught' },
        decSimHeaders
      );
      expect(r13.status).toBe(200);
      expect(r13.data.currentLesson).toBe(14);

      // 2) Buổi 14 (11/12) -> postponed
      const r14Post = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 14,
          sessionDate: '2026-12-11',
          startTime: '20:00',
          action: 'postponed',
          postponeReason: 'Cô xin nghỉ ốm',
        },
        decSimHeaders
      );
      expect(r14Post.status).toBe(200);
      expect(r14Post.data.sessionNum).toBe(14);
      expect(r14Post.data.currentLesson).toBe(14);

      // Pending completions on 15/12 MUST show 14/12 as Buổi 14 (NOT 15)
      const pendRes = await callWorker(
        harness,
        'GET',
        '/api/ktn/teacher/pending-completions',
        linhToken,
        undefined,
        decSimHeaders
      );
      expect(pendRes.status).toBe(200);
      const yctPending = pendRes.data.items.filter((i: any) => i.classCode === 'YCT2-04');
      expect(yctPending.map((i: any) => `${i.sessionDate}:${i.sessionNum}`)).toEqual(['2026-12-14:14']);

      // 3) Teaching on 14/12 reuses sessionNum 14 instead of jumping to 15, while keeping 11/12 in exceptions
      const r14Teach = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        { classCode: 'YCT2-04', sessionNum: 14, sessionDate: '2026-12-14', action: 'taught', notes: 'Dạy bài 14' },
        decSimHeaders
      );
      expect(r14Teach.status).toBe(200);
      expect(r14Teach.data.sessionNum).toBe(14);
      expect(r14Teach.data.currentLesson).toBe(15);

      const schedAfterTeach = await callWorker(harness, 'GET', '/api/ktn/classes/schedule?classCode=YCT2-04', linhToken);
      expect(schedAfterTeach.status).toBe(200);
      expect(
        (schedAfterTeach.data.scheduleConfig || schedAfterTeach.data.config).exceptions.some(
          (e: any) => e.date === '2026-12-11' && (e.status === 'postponed' || e.type === 'postponed')
        )
      ).toBe(true);

      // 4) Retroactive postpone: Buổi 16 (21/12) was already marked taught with attendance & homework, then earlier Buổi 15 (18/12) is marked postponed -> 21/12 auto-compacts from 16 -> 15!
      const dec22Headers = { 'X-KTN-QA-Simulated-Now': '2026-12-22T03:00:00Z' };
      const r16Early = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        { classCode: 'YCT2-04', sessionNum: 16, sessionDate: '2026-12-21', action: 'taught' },
        dec22Headers
      );
      expect(r16Early.status).toBe(200);
      harness.state.tables.ktn_attendance.push({
        id: 'ATT-YCT2-04-S16-KTN-2026-089',
        class_code: 'YCT2-04',
        student_code: 'KTN-2026-089',
        student_email: 'hoangngan@khongtunhi.com',
        lesson_num: 16,
        session_num: 16,
        status: 'present',
        note: 'Đi học đầy đủ',
      });
      harness.state.tables.ktn_homeworks.push({
        id: 'HW-YCT2-04-1601',
        student_email: 'hoangngan@khongtunhi.com',
        course_id: 'CLASS_YCT2-04',
        lesson_num: 1601,
        score: 95,
        status: 'graded',
      });

      const r15RetroPost = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'YCT2-04',
          sessionNum: 15,
          sessionDate: '2026-12-18',
          action: 'postponed',
          postponeReason: 'Hoãn bù lịch thi ở trường',
        },
        dec22Headers
      );
      expect(r15RetroPost.status).toBe(200);
      expect(r15RetroPost.data.compactedCount).toBe(1);
      expect(r15RetroPost.data.currentLesson).toBe(16);

      const sheetAfterRetro = await callWorker(harness, 'GET', '/api/ktn/teacher/class-sheet?classCode=YCT2-04', linhToken, undefined, dec22Headers);
      expect(sheetAfterRetro.status).toBe(200);
      const b15Row = sheetAfterRetro.data.sessions.find((s: any) => Number(s.sessionNum ?? s.session_num) === 15);
      expect(b15Row?.status).toBe('taught');
      expect(b15Row?.session_date || b15Row?.sessionDate).toBe('2026-12-21');
      expect(
        sheetAfterRetro.data.sessions.some((s: any) => Number(s.sessionNum ?? s.session_num) === 16)
      ).toBe(false);
      expect(
        harness.state.tables.ktn_attendance.some(
          (a: any) => a.class_code === 'YCT2-04' && Number(a.lesson_num) === 15 && a.status === 'present'
        )
      ).toBe(true);
      expect(
        harness.state.tables.ktn_homeworks.some(
          (h: any) => h.course_id === 'CLASS_YCT2-04' && Number(h.lesson_num) === 1501
        )
      ).toBe(true);

      // 5) Legacy HSK-N18 gap healing via action: 'compact_postponed' (B18 taught 07/12, B19 postponed 11/12, gap B20, B21 taught 14/12 -> B21 compacts to B19!)
      const yct3Row = harness.state.tables.ktn_classes.find((c: any) => c.id === 'YCT3-02');
      yct3Row.current_lesson = 22;
      await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        { classCode: 'YCT3-02', sessionNum: 18, sessionDate: '2026-12-07', action: 'taught' },
        decSimHeaders
      );
      await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        { classCode: 'YCT3-02', sessionNum: 19, sessionDate: '2026-12-11', action: 'postponed', postponeReason: 'Hoãn lịch cũ' },
        decSimHeaders
      );
      await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        { classCode: 'YCT3-02', sessionNum: 21, sessionDate: '2026-12-14', action: 'taught' },
        decSimHeaders
      );

      const compactRes = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        { classCode: 'YCT3-02', sessionNum: 19, action: 'compact_postponed' },
        decSimHeaders
      );
      expect(compactRes.status).toBe(200);
      expect(compactRes.data.compactedCount).toBe(1);
      expect(compactRes.data.currentLesson).toBe(20);

      const yct3Sheet = await callWorker(harness, 'GET', '/api/ktn/teacher/class-sheet?classCode=YCT3-02', linhToken, undefined, decSimHeaders);
      const yct3Nums = yct3Sheet.data.sessions
        .map((s: any) => ({ n: Number(s.sessionNum ?? s.session_num), st: s.status, d: s.session_date || s.sessionDate }))
        .sort((a: any, b: any) => a.n - b.n);
      expect(yct3Nums).toEqual([
        { n: 18, st: 'taught', d: '2026-12-07' },
        { n: 19, st: 'taught', d: '2026-12-14' },
      ]);
    });
  });

  describe('Per-Shift Consecutive Sessions (LO7-N04), Transfer, Unpostpone, Switch to Postponed & Flexible Weekly Policy', () => {
    it('supports postponing shift 1 and teaching shift 2 independently on the same Saturday with exact payroll, 0 pending, transfer_shift, switch_to_postponed, unpostpone & PAST_MONTH_LOCKED', async () => {
      const harness = createLocalWorkerHarness();
      const linhToken = signTestSessionToken({
        id: 'GV-KTN-08',
        role: 'teacher',
        roles: ['teacher'],
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Việt Linh',
        code: 'GV-KTN-08',
      });
      const decHeaders = { 'X-KTN-QA-Simulated-Now': '2026-12-21T03:00:00Z' };

      harness.state.tables.ktn_classes.push({
        id: 'LO7-N04',
        name: 'LỘ 7 · Nhóm 4',
        teacher_code: 'GV-KTN-08',
        teacher_name: 'Cô Việt Linh',
        teacher_email: 'linh.lam@khongtunhi.com',
        schedule: 'Thứ 7 (18:00–19:00, 19:00–20:00)',
        current_lesson: 15,
        total_lessons: 25,
        active: true,
      });
      harness.state.tables.ktn_dlp_alerts.push({
        id: 'SCHED_CFG_LO7-N04',
        room_id: 'CLASS_SCHEDULE_CONFIG',
        sender_email: 'quanly@khongtunhi.com',
        blocked_content: JSON.stringify({
          classCode: 'LO7-N04',
          daysOfWeek: [6],
          startTime: '18:00',
          endTime: '19:00',
          scheduleSlots: [
            { dayOfWeek: 6, startTime: '18:00', endTime: '19:00' },
            { dayOfWeek: 6, startTime: '19:00', endTime: '20:00' },
          ],
          timezone: 'Asia/Ho_Chi_Minh',
          effectiveFrom: '2026-12-19',
          effectiveUntil: null,
          mode: 'weekly',
          scheduleMode: 'weekly',
          customSessions: [],
          exceptions: [],
          webStartDate: '2026-12-19',
          webStartSessionNum: 15,
          status: 'confirmed',
        }),
      });

      // Order 1: Postpone Ca 1 (18:00–19:00), then mark Ca 2 (19:00–20:00) taught
      const p1 = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'LO7-N04',
          sessionNum: 15,
          sessionDate: '2026-12-19',
          startTime: '18:00',
          action: 'postponed',
          postponeReason: 'nghỉ ca 1',
        },
        decHeaders
      );
      expect(p1.status).toBe(200);

      // Verify class chat message clearly mentions ca 18:00–19:00 and sibling shifts staying unchanged
      const chatPost = (harness.state.tables.ktn_messages || []).find((m: any) =>
        String(m.content || m.message_content || '').includes('18:00')
      );
      expect(chatPost).toBeTruthy();
      expect(String(chatPost.content || chatPost.message_content || '')).toContain(
        'Các ca khác trong ngày vẫn học bình thường'
      );

      const t2 = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'LO7-N04',
          sessionNum: 15,
          sessionDate: '2026-12-19',
          startTime: '19:00',
          action: 'taught',
          proofImageUrl: 'https://cdn.example.com/lo7-proof15.webp',
        },
        decHeaders
      );
      expect(t2.status).toBe(200);

      const pendingAfter = await callWorker(
        harness,
        'GET',
        '/api/ktn/teacher/pending-completions',
        linhToken,
        undefined,
        decHeaders
      );
      expect(
        (pendingAfter.data.items || []).filter(
          (i: any) => i.classCode === 'LO7-N04' && i.sessionDate === '2026-12-19'
        )
      ).toHaveLength(0);

      const summaryAfter = await callWorker(
        harness,
        'GET',
        '/api/ktn/teacher/monthly-attendance-summary?month=2026-12',
        linhToken,
        undefined,
        decHeaders
      );
      expect(summaryAfter.status).toBe(200);
      const lo7Rows = (summaryAfter.data.sessionDetails || []).filter(
        (s: any) => s.classCode === 'LO7-N04' && s.sessionDate === '2026-12-19'
      );
      expect(lo7Rows.find((s: any) => s.startTime === '18:00')?.sessionStatus).toBe('postponed_cancelled');
      expect(lo7Rows.find((s: any) => s.startTime === '19:00')?.sessionStatus).toBe('taught');

      // Test transfer_shift: move taught Buổi 15 from 19:00 -> 18:00 preserving proof photo
      const transferRes = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'LO7-N04',
          sessionNum: 15,
          sessionDate: '2026-12-19',
          startTime: '19:00',
          fromStartTime: '19:00',
          targetStartTime: '18:00',
          action: 'transfer_shift',
        },
        decHeaders
      );
      expect(transferRes.status).toBe(200);
      const transferredSheet = await callWorker(
        harness,
        'GET',
        '/api/ktn/teacher/class-sheet?classCode=LO7-N04',
        linhToken,
        undefined,
        decHeaders
      );
      const b15After = transferredSheet.data.sessions.find((s: any) => Number(s.sessionNum ?? s.session_num) === 15);
      expect(b15After?.slotStartTime || b15After?.slot_start_time).toBe('18:00');
      expect(b15After?.proofImageUrl || b15After?.proof_image_url).toBe('https://cdn.example.com/lo7-proof15.webp');

      // Test switch_to_postponed (Option 4) on taught Buổi 15 ca 18:00
      const switchRes = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'LO7-N04',
          sessionNum: 15,
          sessionDate: '2026-12-19',
          startTime: '18:00',
          action: 'switch_to_postponed',
          postponeReason: 'Đổi sang hoãn ca 1',
        },
        decHeaders
      );
      expect(switchRes.status).toBe(200);
      expect(switchRes.data.ok).toBe(true);
      expect(switchRes.data.action).toBe('switch_to_postponed');
      expect(switchRes.data.startTime).toBe('18:00');

      // Test unpostpone splits/clears only ca 18:00
      const unpRes = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'LO7-N04',
          sessionNum: 15,
          sessionDate: '2026-12-19',
          startTime: '18:00',
          action: 'unpostpone',
        },
        decHeaders
      );
      expect(unpRes.status).toBe(200);

      // Verify PAST_MONTH_LOCKED remains strictly enforced for teachers on switch_to_postponed
      harness.state.tables.ktn_class_sessions.push({
        id: 'LO7-N04-B14',
        class_code: 'LO7-N04',
        session_num: 14,
        session_title: 'Buổi 14',
        session_date: '2026-11-28',
        slot_start_time: '18:00',
        status: 'taught',
        taught_by_email: 'linh.lam@khongtunhi.com',
        teacher_code: 'GV-KTN-08',
        taught_at: '2026-11-28T12:00:00Z',
        proof_image_url: 'https://cdn.example.com/lo7-proof14.webp',
        exercises: [],
      });
      const pastSwitch = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        linhToken,
        {
          classCode: 'LO7-N04',
          sessionNum: 14,
          sessionDate: '2026-11-28',
          startTime: '18:00',
          action: 'switch_to_postponed',
          postponeReason: 'Thử sửa tháng trước',
        },
        decHeaders
      );
      expect(pastSwitch.status).toBe(403);
      expect(pastSwitch.data.error).toBe('PAST_MONTH_LOCKED');
    });
  });
});
