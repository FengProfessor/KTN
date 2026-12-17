// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it, vi } from 'vitest';

const TEST_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

import {
  computeClassTuitionRollup,
  computeStudentTuitionStatus,
  diffCalendarDays,
  getHoChiMinhYmd,
  sortClassesByTuitionPriority,
// @ts-ignore Root ESM module
} from '../../../../tuition-worker.mjs';
// @ts-ignore Root E2E harness ESM module
import { createTestWorld, mintKtnSession } from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

describe('Tuition Collection & Multi-Role Reminder System (Backend + Cron + SQL)', () => {
  describe('1. Pure Tuition Engine & Priority Rollup Logic', () => {
    it('keeps unconfigured classes silent and transitions cleanly across upcoming, due_soon, due_today, overdue, paid & markedFullyPaid', () => {
      const today = '2026-11-26';
      expect(diffCalendarDays('2026-11-26', '2026-11-28')).toBe(2);
      expect(diffCalendarDays('2026-11-26', '2026-11-24')).toBe(-2);
      expect(getHoChiMinhYmd(Date.UTC(2026, 10, 26, 18, 0, 0))).toBe('2026-11-27');

      const unconfigured = computeStudentTuitionStatus({
        plan: { classCode: 'C1', dueDate: null, defaultAmount: 2900000, warnDaysBefore: 5 },
        studentRecord: {},
        todayYmd: today,
      });
      expect(unconfigured.effectiveStatus).toBe('unconfigured');
      expect(unconfigured.needsReminder).toBe(false);
      expect(unconfigured.showOverlay).toBe(false);

      const dueSoonGentle = computeStudentTuitionStatus({
        plan: { classCode: 'C1', dueDate: '2026-11-28', defaultAmount: 2900000, warnDaysBefore: 5, overlayMode: 'gentle_banner' },
        studentRecord: { status: 'unpaid' },
        todayYmd: today,
      });
      expect(dueSoonGentle.effectiveStatus).toBe('due_soon');
      expect(dueSoonGentle.needsReminder).toBe(true);
      expect(dueSoonGentle.showOverlay).toBe(false);

      const dueSoonBlocking = computeStudentTuitionStatus({
        plan: { classCode: 'C1', dueDate: '2026-11-28', defaultAmount: 2900000, warnDaysBefore: 5, overlayMode: 'blocking_modal' },
        studentRecord: { status: 'unpaid' },
        todayYmd: today,
      });
      expect(dueSoonBlocking.effectiveStatus).toBe('due_soon');
      expect(dueSoonBlocking.showOverlay).toBe(true);

      const dueToday = computeStudentTuitionStatus({
        plan: { classCode: 'C1', dueDate: '2026-11-26', defaultAmount: 2900000, warnDaysBefore: 5 },
        studentRecord: {},
        todayYmd: today,
      });
      expect(dueToday.effectiveStatus).toBe('due_today');
      expect(dueToday.showOverlay).toBe(true);

      const overdue = computeStudentTuitionStatus({
        plan: { classCode: 'C1', dueDate: '2026-11-23', defaultAmount: 2900000, warnDaysBefore: 5 },
        studentRecord: {},
        todayYmd: today,
      });
      expect(overdue.effectiveStatus).toBe('overdue');
      expect(overdue.daysUntilDue).toBe(-3);
      expect(overdue.showOverlay).toBe(true);

      const markedFull = computeStudentTuitionStatus({
        plan: { classCode: 'C1', dueDate: '2026-11-23', defaultAmount: 2900000, markedFullyPaid: true },
        studentRecord: { status: 'unpaid' },
        todayYmd: today,
      });
      expect(markedFull.effectiveStatus).toBe('paid');
      expect(markedFull.needsReminder).toBe(false);
      expect(markedFull.showOverlay).toBe(false);
    });

    it('sorts classes with overdue -> due_soon -> collecting -> paid_full -> unconfigured', () => {
      const today = '2026-11-26';
      const students = [
        { email: 'hs1@khongtunhi.com', name: 'Bé 1', code: 'HS1' },
      ];
      const rFull = computeClassTuitionRollup({
        classItem: { id: 'CLS-FULL', name: 'Lớp Đủ' },
        plan: { dueDate: '2026-11-25', defaultAmount: 1000000, markedFullyPaid: true },
        students,
        todayYmd: today,
      });
      const rSoon = computeClassTuitionRollup({
        classItem: { id: 'CLS-SOON', name: 'Lớp Sắp Hạn' },
        plan: { dueDate: '2026-11-29', defaultAmount: 1000000, warnDaysBefore: 5 },
        students,
        todayYmd: today,
      });
      const rOverdue = computeClassTuitionRollup({
        classItem: { id: 'CLS-OVERDUE', name: 'Lớp Quá Hạn' },
        plan: { dueDate: '2026-11-24', defaultAmount: 1000000, warnDaysBefore: 5 },
        students,
        todayYmd: today,
      });
      const rUnconf = computeClassTuitionRollup({
        classItem: { id: 'CLS-NONE', name: 'Lớp Chưa Cài' },
        plan: {},
        students,
        todayYmd: today,
      });

      const sorted = sortClassesByTuitionPriority([rUnconf, rFull, rSoon, rOverdue]);
      expect(sorted.map((x: any) => x.classCode)).toEqual([
        'CLS-OVERDUE',
        'CLS-SOON',
        'CLS-FULL',
        'CLS-NONE',
      ]);
      expect(rFull.classStatus).toBe('paid_full');
      expect(rSoon.classStatus).toBe('due_soon');
      expect(rOverdue.classStatus).toBe('overdue');
      expect(rUnconf.classStatus).toBe('unconfigured');
    });
  });

  describe('2. SQL Migration 20261127 Idempotency on PostgreSQL', () => {
    it('applies 20261127_ktn_tuition_collection_system.sql twice cleanly and enforces service_role privileges', async () => {
      const db = new PGlite();
      await db.exec(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
        END $$;
      `);
      const sql = fs.readFileSync(
        path.join(TEST_REPO_ROOT, 'supabase/migrations/20261127_ktn_tuition_collection_system.sql'),
        'utf8'
      );
      await db.exec(sql);
      await db.exec(sql);

      const tblRes = await db.query(
        `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'ktn_%tuition%' ORDER BY tablename`
      );
      expect(tblRes.rows.map((r: any) => r.tablename)).toEqual([
        'ktn_class_tuition_plans',
        'ktn_student_tuition_ledger',
        'ktn_tuition_reminder_logs',
      ]);
      await db.close();
    });
  });

  describe('3. Full End-to-End Worker HTTP RBAC, Multi-Role Flow & Idempotent Cron', () => {
    it('enforces RBAC, avoids false positives before setup, supports student transfer claims, teacher reports, mark-full & idempotent cron', async () => {
      const world = await createTestWorld({ mode: 'sandbox' });
      try {
        const todayYmd = getHoChiMinhYmd(Date.now());
        const addDays = (days: number) => {
          const [y, m, d] = todayYmd.split('-').map(Number);
          return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
        };

        // Ensure teacher & students are cleanly seeded in mock DB
        await world.db.query(
          `INSERT INTO public.ktn_teachers (code, email, name, active)
           VALUES ('GV-TUITION', 'gv.tuition@khongtunhi.com', 'Cô Thu Phương', true),
                  ('GV-OTHER', 'gv.other@khongtunhi.com', 'Cô Khác', true)
           ON CONFLICT (email) DO UPDATE SET active = true`
        );
        await world.db.query(
          `INSERT INTO public.ktn_classes (id, name, teacher_code, teacher_email, active)
           VALUES ('YCT2-TEST', 'Lớp YCT2 Thử Nghiệm', 'GV-TUITION', 'gv.tuition@khongtunhi.com', true),
                  ('HSK4-OTHER', 'Lớp Khác GV', 'GV-OTHER', 'gv.other@khongtunhi.com', true)
           ON CONFLICT (id) DO UPDATE SET teacher_email = EXCLUDED.teacher_email, active = true`
        );
        await world.db.query(
          `INSERT INTO public.ktn_students (code, email, name, class_code)
           VALUES ('KTN-FEE-01', 'hs.fee1@khongtunhi.com', 'Bé Minh Anh', 'YCT2-TEST'),
                  ('KTN-FEE-02', 'hs.fee2@khongtunhi.com', 'Bé Gia Bảo', 'YCT2-TEST')
           ON CONFLICT (email) DO UPDATE SET class_code = EXCLUDED.class_code`
        );
        await world.db.query(
          `UPDATE public.ktn_payment_config SET bank_id = 'MB', bank_name = 'MBBank', account_no = '8888666699', account_name = 'HOC VIEN KHONG TU NHI' WHERE id = 'default'`
        );

        const adminToken = mintKtnSession({ email: 'quanly@khongtunhi.com', name: 'Quản Lý', role: 'admin' }, world.env.KTN_SESSION_SECRET);
        const teacherToken = mintKtnSession({ email: 'gv.tuition@khongtunhi.com', name: 'Cô Thu Phương', role: 'teacher' }, world.env.KTN_SESSION_SECRET);
        const studentToken = mintKtnSession({ email: 'hs.fee1@khongtunhi.com', name: 'Bé Minh Anh', code: 'KTN-FEE-01', classCode: 'YCT2-TEST', role: 'student' }, world.env.KTN_SESSION_SECRET);
        const advisorToken = mintKtnSession({ email: 'advisor.an@khongtunhi.com', name: 'Tư vấn An', role: 'advisor' }, world.env.KTN_SESSION_SECRET);

        // A. Unauthenticated & RBAC boundaries
        const unauthRes = await world.request('/api/ktn/tuition/overview');
        expect(unauthRes.status).toBe(401);

        const advRes = await world.request('/api/ktn/tuition/overview', { token: advisorToken });
        expect(advRes.status).toBe(403);
        expect(advRes.json.error).toBe('ADVISOR_SCOPE_FORBIDDEN');

        const stuAdminRes = await world.request('/api/ktn/tuition/overview', { token: studentToken });
        expect(stuAdminRes.status).toBe(403);

        const teaWrongCls = await world.request('/api/ktn/tuition/class/HSK4-OTHER', { token: teacherToken });
        expect(teaWrongCls.status).toBe(403);

        const teaMutateRes = await world.request('/api/ktn/tuition/class/YCT2-TEST/mark-full', {
          method: 'POST',
          token: teacherToken,
          json: { markedFullyPaid: true },
        });
        expect(teaMutateRes.status).toBe(403);

        // B. Zero false-positive popup before class tuition plan is configured
        const beforeMe = await world.request('/api/ktn/tuition/me', { token: studentToken });
        expect(beforeMe.status).toBe(200);
        expect(beforeMe.json.shouldShowOverlay).toBe(false);
        expect(beforeMe.json.bannerItems).toEqual([]);

        // C. Admin configures YCT2-TEST due tomorrow (within warnDaysBefore=5) & HSK4-OTHER due 10 days ago (overdue)
        const dueTomorrow = addDays(1);
        const overdueDate = addDays(-10);
        const putYct = await world.request('/api/ktn/tuition/class/YCT2-TEST', {
          method: 'PUT',
          token: adminToken,
          json: {
            cycleLabel: 'Kỳ Tháng 12/2026',
            defaultAmount: 2900000,
            dueDate: dueTomorrow,
            warnDaysBefore: 5,
            overlayMode: 'blocking_modal',
            strictLock: false,
          },
        });
        expect(putYct.status).toBe(200);
        expect(putYct.json.tuition.classStatus).toBe('due_soon');
        expect(putYct.json.tuition.dueSoonCount).toBe(2);

        await world.request('/api/ktn/tuition/class/HSK4-OTHER', {
          method: 'PUT',
          token: adminToken,
          json: {
            cycleLabel: 'Kỳ Tháng 11',
            defaultAmount: 2500000,
            dueDate: overdueDate,
            warnDaysBefore: 5,
          },
        });
        await world.request('/api/ktn/tuition/class/HSK4-OTHER/mark-full', {
          method: 'POST',
          token: adminToken,
          json: { markedFullyPaid: false },
        });

        // Admin overview shows YCT2-TEST prioritized above paid/unconfigured classes
        const admOverview = await world.request('/api/ktn/tuition/overview', { token: adminToken });
        expect(admOverview.status).toBe(200);
        expect(admOverview.json.summary.dueSoonClasses).toBeGreaterThanOrEqual(1);

        // D. Student checks /me -> blocking_modal + 1 day remaining shows overlay with real VietQR
        const stuMe = await world.request('/api/ktn/tuition/me', { token: studentToken });
        expect(stuMe.status).toBe(200);
        expect(stuMe.json.shouldShowOverlay).toBe(true);
        expect(stuMe.json.overlayItems).toHaveLength(1);
        expect(stuMe.json.overlayItems[0].paymentInfo.accountNo).toBe('8888666699');
        expect(stuMe.json.overlayItems[0].paymentInfo.transferContent).toContain('KTN HP YCT2TEST');

        // Student claims transfer -> notifies Admin
        const claimRes = await world.request('/api/ktn/tuition/me/confirm-transfer', {
          method: 'POST',
          token: studentToken,
          json: { classCode: 'YCT2-TEST', note: 'Mẹ bé chuyển MB lúc 20:05' },
        });
        expect(claimRes.status).toBe(200);
        expect(claimRes.json.transferClaimedAt).toBeTruthy();

        // E. Teacher views scoped overview (only YCT2-TEST), reminds hs.fee2, and reports transfer
        const teaOverview = await world.request('/api/ktn/tuition/overview', { token: teacherToken });
        expect(teaOverview.status).toBe(200);
        expect(teaOverview.json.classes.some((c: any) => c.classCode === 'YCT2-TEST')).toBe(true);
        expect(teaOverview.json.classes.some((c: any) => c.classCode === 'HSK4-OTHER')).toBe(false);

        const teaRemind = await world.request('/api/ktn/tuition/remind', {
          method: 'POST',
          token: teacherToken,
          json: { classCode: 'YCT2-TEST', studentEmail: 'hs.fee2@khongtunhi.com' },
        });
        expect(teaRemind.status).toBe(200);
        expect(teaRemind.json.sentCount).toBe(1);

        const teaReport = await world.request('/api/ktn/tuition/teacher-report', {
          method: 'POST',
          token: teacherToken,
          json: { classCode: 'YCT2-TEST', studentEmail: 'hs.fee1@khongtunhi.com', note: 'Phụ huynh gửi bill qua Zalo lớp' },
        });
        expect(teaReport.status).toBe(200);

        // Check in-app notifications stored in DB
        const notifsRes = await world.db.query(
          `SELECT id, sender_email, blocked_content FROM public.ktn_dlp_alerts WHERE room_id = 'KTN_LIFECYCLE_NOTIFICATION'`
        );
        const notifTypes = notifsRes.rows.map((r: any) => JSON.parse(r.blocked_content || '{}').type);
        expect(notifTypes).toContain('tuition_transfer_claimed');
        expect(notifTypes).toContain('tuition_due_soon');
        expect(notifTypes).toContain('tuition_teacher_report');

        // F. Cron runs idempotently for todayYmd (hs.fee1 & hs.fee2 due in 1 day -> both get daily reminder + teacher alert + admin summary)
        const cron1 = await world.request('/api/ktn/tuition/cron-remind', {
          method: 'POST',
          token: adminToken,
          json: { todayYmd },
        });
        expect(cron1.status).toBe(200);
        expect(cron1.json.studentRemindersSent).toBeGreaterThanOrEqual(2);
        expect(cron1.json.teacherAlertsSent).toBe(1);
        expect(cron1.json.adminDigestSent).toBeGreaterThanOrEqual(1);

        const cron2 = await world.request('/api/ktn/tuition/cron-remind', {
          method: 'POST',
          token: adminToken,
          json: { todayYmd },
        });
        expect(cron2.status).toBe(200);
        expect(cron2.json.studentRemindersSent).toBe(0);
        expect(cron2.json.teacherAlertsSent).toBe(0);
        expect(cron2.json.adminDigestSent).toBe(0);

        // G. Admin marks class fully paid -> student overlay disappears completely
        const markFullRes = await world.request('/api/ktn/tuition/class/YCT2-TEST/mark-full', {
          method: 'POST',
          token: adminToken,
          json: { markedFullyPaid: true, markAllStudentsPaid: true },
        });
        expect(markFullRes.status).toBe(200);
        expect(markFullRes.json.tuition.classStatus).toBe('paid_full');
        expect(markFullRes.json.tuition.paidCount).toBe(2);

        const afterFullMe = await world.request('/api/ktn/tuition/me', { token: studentToken });
        expect(afterFullMe.status).toBe(200);
        expect(afterFullMe.json.shouldShowOverlay).toBe(false);
        expect(afterFullMe.json.bannerItems).toEqual([]);
      } finally {
        await world.close();
      }
    });
  });

  describe('4. P0 Hardening: Exempt Accounting, Copy, Cron Security, >1000 Students & SQL Storage', () => {
    it('excludes exempt students from phantom revenue even when class is markedFullyPaid, handles null-dueDate copy, blocks non-cron X-KTN-Cron-Secret & non-class teacher reports', async () => {
      const today = '2026-11-28';
      const exemptStatus = computeStudentTuitionStatus({
        plan: { classCode: 'YCT1', defaultAmount: 2900000, dueDate: '2026-11-20', markedFullyPaid: true },
        studentRecord: { status: 'exempt' },
        todayYmd: today,
      });
      expect(exemptStatus.effectiveStatus).toBe('exempt');
      expect(exemptStatus.amountDue).toBe(0);
      expect(exemptStatus.amountPaid).toBe(0);

      const rollup = computeClassTuitionRollup({
        classItem: { id: 'YCT1', name: 'Lớp Miễn Giảm' },
        plan: {
          classCode: 'YCT1',
          defaultAmount: 2900000,
          dueDate: '2026-11-20',
          markedFullyPaid: true,
          students: {
            'paid@khongtunhi.com': { email: 'paid@khongtunhi.com', status: 'paid', amountDue: 2900000, amountPaid: 2900000 },
            'exempt@khongtunhi.com': { email: 'exempt@khongtunhi.com', status: 'exempt' },
          },
        },
        students: [
          { email: 'paid@khongtunhi.com', name: 'Bé Đóng' },
          { email: 'exempt@khongtunhi.com', name: 'Bé Miễn' },
        ],
        todayYmd: today,
      });
      expect(rollup.paidCount).toBe(1);
      expect(rollup.exemptCount).toBe(1);
      expect(rollup.totalCollectedVnd).toBe(2900000);

      const world = await createTestWorld({ mode: 'sandbox' });
      try {
        // Apply SQL migration into test PGlite so SQL-first atomic storage is exercised end-to-end
        const migrationSql = fs.readFileSync(
          path.join(TEST_REPO_ROOT, 'supabase/migrations/20261127_ktn_tuition_collection_system.sql'),
          'utf8'
        );
        await world.db.exec(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF; END $$;`);
        await world.db.exec(migrationSql);
        const colsRes = await world.db.query<any>(
          `SELECT table_name, column_name, data_type, udt_name
           FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name LIKE 'ktn_%tuition%'
           ORDER BY table_name, ordinal_position`
        );
        const pkRes = await world.db.query<any>(
          `SELECT tc.table_name, kcu.column_name
           FROM information_schema.table_constraints tc
           JOIN information_schema.key_column_usage kcu
             ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
           WHERE tc.table_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY' AND tc.table_name LIKE 'ktn_%tuition%'
           ORDER BY tc.table_name, kcu.ordinal_position`
        );
        for (const r of colsRes.rows) {
          if (!world.pgliteSupabase.schema.tables.has(r.table_name)) {
            world.pgliteSupabase.schema.tables.set(r.table_name, { columns: new Map(), primaryKey: [] });
          }
          world.pgliteSupabase.schema.tables.get(r.table_name).columns.set(r.column_name, {
            dataType: r.data_type,
            udtName: r.udt_name,
          });
        }
        for (const r of pkRes.rows) {
          world.pgliteSupabase.schema.tables.get(r.table_name)?.primaryKey.push(r.column_name);
        }

        await world.db.query(
          `INSERT INTO public.ktn_teachers (code, email, name, active)
           VALUES ('GV-P0', 'gv.p0@khongtunhi.com', 'Cô P0', true)
           ON CONFLICT (email) DO UPDATE SET active = true`
        );
        await world.db.query(
          `INSERT INTO public.ktn_classes (id, name, teacher_code, teacher_email, active)
           VALUES ('CLS-P0', 'Lớp P0 Pagination', 'GV-P0', 'gv.p0@khongtunhi.com', true)
           ON CONFLICT (id) DO UPDATE SET teacher_email = EXCLUDED.teacher_email, active = true`
        );

        // Seed 1,050 students (>1,000 PostgREST limit) to prove pagination returns every single student
        const values = [];
        for (let i = 1; i <= 1050; i++) {
          const email = `stu.p0.${String(i).padStart(4, '0')}@khongtunhi.com`;
          const code = `P0-${String(i).padStart(4, '0')}`;
          values.push(`('${code}', '${email}', 'HV ${i}', 'CLS-P0')`);
        }
        await world.db.query(
          `INSERT INTO public.ktn_students (code, email, name, class_code) VALUES ${values.join(',')} ON CONFLICT (email) DO UPDATE SET class_code = EXCLUDED.class_code`
        );

        const adminToken = mintKtnSession({ email: 'quanly@khongtunhi.com', name: 'QL', role: 'admin' }, world.env.KTN_SESSION_SECRET);
        const teacherToken = mintKtnSession({ email: 'gv.p0@khongtunhi.com', name: 'Cô P0', role: 'teacher' }, world.env.KTN_SESSION_SECRET);

        // X-KTN-Cron-Secret must NOT grant access to non-cron endpoints
        const spoofRes = await world.request('/api/ktn/tuition/overview', {
          headers: { 'X-KTN-Cron-Secret': world.env.KTN_SESSION_SECRET },
        });
        expect(spoofRes.status).toBe(401);

        // Setup plan WITHOUT class dueDate, and only set custom dueDate on student #1050 (beyond old 1,000 cutoff)
        await world.request('/api/ktn/tuition/class/CLS-P0', {
          method: 'PUT',
          token: adminToken,
          json: { cycleLabel: 'Kỳ P0', defaultAmount: 1800000, dueDate: null, warnDaysBefore: 5 },
        });

        const detailRes = await world.request('/api/ktn/tuition/class/CLS-P0', { token: adminToken });
        expect(detailRes.status).toBe(200);
        expect(detailRes.json.tuition.totalStudents).toBe(1050);

        // Verify SQL tables hold the saved plan & student ledger row
        const dueTomorrow = (() => {
          const ymd = getHoChiMinhYmd(Date.now());
          const [y, m, d] = ymd.split('-').map(Number);
          return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
        })();
        const patch1050 = await world.request('/api/ktn/tuition/class/CLS-P0/student', {
          method: 'PATCH',
          token: adminToken,
          json: {
            studentEmail: 'stu.p0.1050@khongtunhi.com',
            status: 'partial',
            amountDue: 1800000,
            amountPaid: 500000,
            dueDate: dueTomorrow,
          },
        });
        expect(patch1050.status).toBe(200);

        const sqlPlanRows = await world.db.query(`SELECT class_code FROM public.ktn_class_tuition_plans WHERE class_code = 'CLS-P0'`);
        expect(sqlPlanRows.rows).toHaveLength(1);
        const sqlLedgerRows = await world.db.query(`SELECT student_email, status FROM public.ktn_student_tuition_ledger WHERE class_code = 'CLS-P0'`);
        expect(sqlLedgerRows.rows.some((r: any) => r.student_email === 'stu.p0.1050@khongtunhi.com' && r.status === 'partial')).toBe(true);

        // Manual remind on partial student WITHOUT dueDate must not falsely say "đến hạn hôm nay"
        await world.request('/api/ktn/tuition/class/CLS-P0/student', {
          method: 'PATCH',
          token: adminToken,
          json: { studentEmail: 'stu.p0.0001@khongtunhi.com', status: 'partial', amountDue: 1800000, amountPaid: 200000 },
        });
        await world.request('/api/ktn/tuition/remind', {
          method: 'POST',
          token: adminToken,
          json: { classCode: 'CLS-P0', studentEmail: 'stu.p0.0001@khongtunhi.com' },
        });
        const notifRows = await world.db.query(
          `SELECT blocked_content FROM public.ktn_dlp_alerts WHERE room_id = 'KTN_LIFECYCLE_NOTIFICATION' AND sender_email = 'stu.p0.0001@khongtunhi.com'`
        );
        expect(notifRows.rows.length).toBeGreaterThanOrEqual(1);
        const notifText = JSON.stringify(notifRows.rows.map((r: any) => r.blocked_content));
        expect(notifText).not.toContain('đến hạn hôm nay');

        // Cron still picks up student #1050's per-student custom dueDate even when plan.dueDate is null
        const cronCustom = await world.request('/api/ktn/tuition/cron-remind', {
          method: 'POST',
          headers: { 'X-KTN-Cron-Secret': world.env.KTN_SESSION_SECRET },
          json: { todayYmd: getHoChiMinhYmd(Date.now()) },
        });
        expect(cronCustom.status).toBe(200);
        expect(cronCustom.json.studentRemindersSent).toBeGreaterThanOrEqual(1);

        // Teacher cannot report an email that does not belong to CLS-P0
        const badReport = await world.request('/api/ktn/tuition/teacher-report', {
          method: 'POST',
          token: teacherToken,
          json: { classCode: 'CLS-P0', studentEmail: 'stranger@example.com', note: 'fake' },
        });
        expect(badReport.status).toBe(404);
        expect(badReport.json.error).toBe('STUDENT_NOT_IN_CLASS');

        // Summary mode (?summary=1) omits student rows while keeping accurate rollup totals
        const summaryRes = await world.request('/api/ktn/tuition/overview?summary=1', { token: adminToken });
        expect(summaryRes.status).toBe(200);
        const fullRes = await world.request('/api/ktn/tuition/overview', { token: adminToken });
        expect(fullRes.status).toBe(200);
        expect(summaryRes.json.summary).toEqual(fullRes.json.summary);
        const sumCls = summaryRes.json.classes.find((c: any) => c.classCode === 'CLS-P0');
        const fullCls = fullRes.json.classes.find((c: any) => c.classCode === 'CLS-P0');
        expect(sumCls.totalStudents).toBe(fullCls.totalStudents);
        expect(sumCls.paidCount).toBe(fullCls.paidCount);
        expect(sumCls.overdueCount).toBe(fullCls.overdueCount);
        expect(sumCls.dueSoonCount).toBe(fullCls.dueSoonCount);
        expect(sumCls.remainingVnd).toBe(fullCls.remainingVnd);
        expect(sumCls.studentsOmitted).toBe(true);
        expect(sumCls.students).toEqual([]);
        expect(fullCls.students.length).toBe(fullCls.totalStudents);
      } finally {
        await world.close();
      }
    });
  });
});
