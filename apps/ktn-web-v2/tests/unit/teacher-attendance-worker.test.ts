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
  computeTeacherOwnedClassesMap,
  computeTeacherPendingCompletions,
  computeMonthlyTeacherAttendanceSummary,
  computeTeacherTeachingStats,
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
      const res1 = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
        classCode: 'YCT2-04',
        sessionNum: 18,
        sessionDate: '2026-11-10',
        action: 'taught',
        notes: 'Ôn tập bài 18',
      });
      expect(res1.status).toBe(200);
      expect(res1.data.sessionNum).toBe(18);
      expect(res1.data.sessionItem.taughtByEmail).toBe('linh.lam@khongtunhi.com');
      expect(res1.data.sessionItem.teacherCode).toBe('GV-KTN-08');
      expect(res1.data.sessionItem.summary).toBe('Ôn tập bài 18');

      // 2. Call again with SAME sessionNum=18 but DIFFERENT sessionDate='2026-11-13' -> must NOT overwrite 2026-11-10!
      const res2 = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
        classCode: 'YCT2-04',
        sessionNum: 18,
        sessionDate: '2026-11-13',
        action: 'taught',
      });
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
      const postp = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
        classCode: 'YCT2-04',
        sessionNum: 20,
        sessionDate: '2026-11-17',
        action: 'postponed',
        postponeReason: 'Bận đột xuất',
      });
      expect(postp.status).toBe(200);
      const taughtSame = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
        classCode: 'YCT2-04',
        sessionNum: 20,
        sessionDate: '2026-11-17',
        action: 'taught',
      });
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
      await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
        classCode: 'YCT2-04',
        sessionNum: 18,
        sessionDate: '2026-11-10',
        action: 'taught',
      });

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
      await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
        classCode: 'YCT2-04',
        sessionNum: 18,
        sessionDate: '2026-11-20',
        action: 'taught',
      });

      // Check pending-completions at 2026-11-29 10:00 VN (near month-end: 2 days left)
      const simNowIso = '2026-11-29T03:00:00Z';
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
      await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
        classCode: 'YCT2-04',
        sessionNum: 19,
        sessionDate: '2026-11-24',
        action: 'taught',
      });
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
      await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
        classCode: 'YCT2-04',
        sessionNum: 20,
        sessionDate: '2026-11-27',
        action: 'taught',
      });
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

      const res = await callWorker(harness, 'POST', '/api/ktn/teacher/session-action', linhToken, {
        classCode: 'YCT2-04',
        sessionNum: 1,
        sessionDate: '2026-11-10',
        action: 'taught',
      });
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
});
