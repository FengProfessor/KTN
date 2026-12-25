// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { describe, it, expect, vi } from 'vitest';

const nodeRequire = createRequire(import.meta.url);
const pgTrgmCjsPath = path.join(
  path.dirname(nodeRequire.resolve('@electric-sql/pglite')),
  'contrib',
  'pg_trgm.cjs'
);
const { pg_trgm } = nodeRequire(pgTrgmCjsPath);

import {
  classifyParentMeetingTrack,
  mapTrackIdToRuleKey,
  parseMilestonesList,
  buildDefaultParentMeetingSettings,
  expandMilestonesUpTo,
  isMilestoneSession,
  computeNextSendEpochMs,
  renderParentMeetingTemplate,
  computeVnWeekBounds,
  computeClassParentMeetingSummary,
  onClassSessionMarkedTaught,
  runParentMeetingReminderCron,
// @ts-ignore Root ESM module
} from '../../../../parent-meeting-worker.mjs';
import { classifyAdminClassTrack } from '../../src/features/admin/components/classTrackFilter';
import {
  buildParentMeetingsWorkbookSheets,
  buildParentMeetingsCsv,
  type ParentMeetingClassSummary,
} from '../../src/features/parent-meetings/parentMeetingUtils';
import { buildXlsxUint8Array } from '../../src/features/admin/utils/simpleXlsxBuilder';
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

function vnTimeMs(ymd: string, hhmm: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return Date.UTC(y, m - 1, d, hh - 7, mm, 0, 0);
}

describe('KTN Parent Meeting Reminder & Proof System', () => {
  describe('1. Pure Track Classification, Rules, Milestones & Quiet Hours', () => {
    it('matches classifyAdminClassTrack 100% across all 16 tracks and upgraded names', () => {
      const samples = [
        { id: '1BT-01', name: 'Lớp 1 buổi/tuần' },
        { id: '1V1-02', name: 'Kèm 1-1' },
        { id: 'PHONTHE-01', name: 'Phồn thể' },
        { id: 'THPT-TOAN-12', name: 'Toán 12' },
        { id: 'CT11-TOAN', name: 'Toán 11' },
        { id: 'TH-VAN-4', name: 'Tiểu học' },
        { id: 'NGUVAN-9', name: 'Ngữ văn 9' },
        { id: 'TOAN-8', name: 'Toán 8' },
        { id: 'LOMINI23-01', name: 'Lộ Mini' },
        { id: 'LO1', name: 'Lộ 1' },
        { id: 'LO1-02', name: 'Lộ 1B' },
        { id: 'LO2-01', name: 'Lộ 2' },
        { id: 'LO2-02', name: 'Lộ 3 nâng cấp' },
        { id: 'LO3-01', name: 'Lộ 3' },
        { id: 'LO4-01', name: 'Lộ 4' },
        { id: 'LO4-02', name: 'Lộ 5 nâng cấp' },
        { id: 'LO5-01', name: 'Lộ 5' },
        { id: 'LO5-02', name: 'Lộ 6 nâng cấp' },
        { id: 'LO6-01', name: 'Lộ 6' },
        { id: 'LO7-01', name: 'Lộ 7' },
        { id: 'LO7-02', name: 'Lộ 7 HSK' },
        { id: 'HSKMINI-01', name: 'HSK Mini' },
        { id: 'HSK-4-MINI', name: 'HSK 4 Mini' },
        { id: 'HSK-N22', name: 'HSK N22' },
        { id: 'HSK1', name: 'HSK 1' },
        { id: 'HSK2-03', name: 'HSK 2 Mini' },
        { id: 'HSK3-01', name: 'HSK 3' },
        { id: 'CTKTN_ HSK2', name: 'HSK 2' },
        { id: 'YCT2-04', name: 'Lớp YCT 2' },
      ];

      for (const cls of samples) {
        expect(classifyParentMeetingTrack(cls)).toBe(classifyAdminClassTrack(cls));
      }
      expect(mapTrackIdToRuleKey('LO_3')).toBe('LO');
      expect(mapTrackIdToRuleKey('VAN_HOA_THPT')).toBe('VAN_HOA');
      expect(mapTrackIdToRuleKey('VAN_HOA_TH_THCS')).toBe('VAN_HOA');
    });

    it('parses milestones, builds default rules, and expands recurring cycles', () => {
      expect(parseMilestonesList('23, 13, 13, abc, 0, -5, 501, 7')).toEqual([7, 13, 23]);

      const def = buildDefaultParentMeetingSettings();
      expect(def.rules.LO.enabled).toBe(true);
      expect(def.rules.LO.milestones).toEqual([13, 23]);
      expect(def.rules.HSK.enabled).toBe(true);
      expect(def.rules.HSK.milestones).toEqual([10, 19]);
      expect(def.rules.VAN_HOA.enabled).toBe(true);
      expect(def.rules.VAN_HOA.milestones).toEqual([7, 15, 23]);
      expect(def.rules.VAN_HOA.repeatEvery).toBe(8);
      expect(def.rules.VAN_HOA.repeatOffset).toBe(7);

      expect(def.rules.HSK_MINI.enabled).toBe(false);
      expect(def.rules.PHON_THE.enabled).toBe(false);
      expect(def.rules.ONE_PER_WEEK.enabled).toBe(false);
      expect(def.rules.ONE_ON_ONE.enabled).toBe(false);
      expect(def.rules.OTHER.enabled).toBe(false);

      expect(
        expandMilestonesUpTo({ milestones: [7, 15, 23], repeatEvery: 8, repeatOffset: 7 }, 40)
      ).toEqual([7, 15, 23, 31, 39]);
      expect(isMilestoneSession({ milestones: [7, 15, 23], repeatEvery: 8, repeatOffset: 7 }, 31)).toBe(true);
      expect(isMilestoneSession({ milestones: [7, 15, 23], repeatEvery: 8, repeatOffset: 7 }, 32)).toBe(false);
    });

    it('computes quiet-hours next send epoch and renders message templates cleanly', () => {
      const def = buildDefaultParentMeetingSettings();
      // 14:00 VN -> allowed immediately
      expect(computeNextSendEpochMs(vnTimeMs('2026-12-18', '14:00'), def)).toBeNull();
      // 08:00 VN -> allowed immediately
      expect(computeNextSendEpochMs(vnTimeMs('2026-12-18', '08:00'), def)).toBeNull();
      // 21:30 VN -> queued to 08:00 tomorrow
      expect(computeNextSendEpochMs(vnTimeMs('2026-12-18', '21:30'), def)).toBe(
        vnTimeMs('2026-12-19', '08:00')
      );
      // 06:30 VN -> queued to 08:00 today
      expect(computeNextSendEpochMs(vnTimeMs('2026-12-18', '06:30'), def)).toBe(
        vnTimeMs('2026-12-18', '08:00')
      );

      const rendered = renderParentMeetingTemplate(
        'Lớp {ten_lop} ({ma_lop}) - Buổi {buoi}/{tong_buoi} - {giao_vien}',
        {
          classCode: 'LO2-01',
          className: 'Lộ 2 Tối',
          sessionNum: 13,
          totalLessons: null,
          teacherName: 'Cô Linh',
        }
      );
      expect(rendered).toBe('Lớp Lộ 2 Tối (LO2-01) - Buổi 13 - Cô Linh');
    });
  });

  describe('2. SQL Migration Idempotency (PGlite)', () => {
    it('applies 20261218_ktn_parent_meetings.sql twice cleanly with RLS & constraints', async () => {
      const db = new PGlite({ extensions: { pg_trgm } });
      await db.exec(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
        END $$;
      `);
      const baseSchema = fs.readFileSync(path.join(TEST_REPO_ROOT, 'supabase_schema.sql'), 'utf8');
      await db.exec(baseSchema);

      const migSql = fs.readFileSync(
        path.join(TEST_REPO_ROOT, 'supabase', 'migrations', '20261218_ktn_parent_meetings.sql'),
        'utf8'
      );
      await db.exec(migSql);
      await db.exec(migSql);

      const tablesRes = await db.query<{ tablename: string; rowsecurity: boolean }>(`
        SELECT tablename, rowsecurity FROM pg_tables
        WHERE schemaname = 'public'
          AND tablename IN (
            'ktn_parent_meeting_settings',
            'ktn_parent_meeting_class_configs',
            'ktn_parent_meeting_events'
          )
        ORDER BY tablename ASC
      `);
      expect(tablesRes.rows).toHaveLength(3);
      for (const r of tablesRes.rows) {
        expect(r.rowsecurity).toBe(true);
      }

      const uqRes = await db.query<{ conname: string }>(`
        SELECT conname FROM pg_constraint
        WHERE conname = 'uq_ktn_parent_meeting_events_class_milestone'
      `);
      expect(uqRes.rows).toHaveLength(1);

      const migMinutesSql = fs.readFileSync(
        path.join(TEST_REPO_ROOT, 'supabase', 'migrations', '20261224_ktn_parent_meeting_minutes.sql'),
        'utf8'
      );
      await db.exec(migMinutesSql);
      await db.exec(migMinutesSql);

      const colRes = await db.query<{ column_name: string }>(`
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'ktn_parent_meeting_events'
          AND column_name IN ('scheduled_date', 'scheduled_by_email', 'scheduled_at', 'evening_nudge_sent_at', 'minutes_data')
      `);
      expect(colRes.rows).toHaveLength(5);
      await db.close();
    });
  });

  describe('3. RBAC, Safe Approval Backfill, Triggers, Cron & Proof Endpoints', () => {
    it('enforces strict RBAC across all 6 role/tier combinations', async () => {
      const harness = createLocalWorkerHarness();
      const adminSeniorTok = signTestSessionToken({
        role: 'admin',
        adminTier: 'senior',
        email: 'admin@khongtunhi.com',
        name: 'Quản lý cấp cao',
      });
      const createOps = await callWorker(harness, 'PUT', '/api/ktn/admin/ops-managers', adminSeniorTok, {
        email: 'vanhanh.pm@khongtunhi.com',
        name: 'Quản lý vận hành',
        active: true,
        password: 'OpsPassword#2026',
      });
      expect(createOps.status).toBe(200);
      const opsLogin = await callWorker(harness, 'POST', '/api/ktn/auth/login', undefined, {
        identifier: 'vanhanh.pm@khongtunhi.com',
        password: 'OpsPassword#2026',
      });
      expect(opsLogin.status).toBe(200);
      const adminOpsTok = opsLogin.data.token as string;
      const teacherAssignedTok = signTestSessionToken({
        role: 'teacher',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
      });
      const teacherOtherTok = signTestSessionToken({
        role: 'teacher',
        email: 'thu.ha@khongtunhi.com',
        name: 'Cô Trần Thu Hà',
      });
      const studentTok = signTestSessionToken({
        role: 'student',
        email: 'hoangngan@khongtunhi.com',
        name: 'Bé Nguyễn Hoàng Ngân',
      });
      const advisorTok = signTestSessionToken({
        role: 'advisor',
        email: 'advisor1@khongtunhi.com',
        name: 'Tư vấn viên',
      });
      const writerTok = signTestSessionToken({
        role: 'writer',
        email: 'vietbai@khongtunhi.com',
        name: 'Biên tập viên',
      });

      expect((await callWorker(harness, 'GET', '/api/ktn/parent-meetings/overview', adminSeniorTok)).status).toBe(200);
      expect((await callWorker(harness, 'GET', '/api/ktn/parent-meetings/overview', adminOpsTok)).status).toBe(200);
      expect((await callWorker(harness, 'GET', '/api/ktn/parent-meetings/overview', teacherAssignedTok)).status).toBe(403);
      expect((await callWorker(harness, 'GET', '/api/ktn/parent-meetings/overview', studentTok)).status).toBe(403);
      expect((await callWorker(harness, 'GET', '/api/ktn/parent-meetings/overview', advisorTok)).status).toBe(403);
      expect((await callWorker(harness, 'GET', '/api/ktn/parent-meetings/overview', writerTok)).status).toBe(403);

      // Teacher assigned vs non-assigned scope
      expect((await callWorker(harness, 'GET', '/api/ktn/parent-meetings/my-classes', teacherAssignedTok)).status).toBe(200);
      expect((await callWorker(harness, 'GET', '/api/ktn/parent-meetings/classes/YCT3-02', teacherAssignedTok)).status).toBe(200);
      expect((await callWorker(harness, 'GET', '/api/ktn/parent-meetings/classes/YCT3-02', teacherOtherTok)).status).toBe(403);
      expect((await callWorker(harness, 'PUT', '/api/ktn/parent-meetings/classes/YCT3-02', teacherAssignedTok, { enabled: true })).status).toBe(403);
      expect((await callWorker(harness, 'POST', '/api/ktn/parent-meetings/classes/YCT3-02/nudge-teacher', teacherAssignedTok, { milestoneSession: 13 })).status).toBe(403);
    });

    it('prevents auto-firing on pending classes, safely backfills past/exact milestones on approval, and skips set_current_lesson/anchor', async () => {
      const harness = createLocalWorkerHarness();
      harness.state.tables.ktn_classes.push({
        id: 'LO2-01',
        name: 'Lớp Lộ 2 — Tối T3 & T6',
        teacher_code: 'GV-KTN-08',
        teacher_email: 'linh.lam@khongtunhi.com',
        teacher_name: 'Cô Lâm Mỹ Linh',
        schedule: '19:30 Thứ 3 & Thứ 6',
        total_lessons: 25,
        current_lesson: 13,
        active: true,
      });

      const adminTok = signTestSessionToken({
        role: 'admin',
        email: 'admin@khongtunhi.com',
        name: 'Admin',
      });
      const teacherTok = signTestSessionToken({
        role: 'teacher',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
      });

      // 1. Class is pending review -> teaching session 12 does NOT trigger notification
      const beforeMsgCount = harness.state.tables.ktn_messages.length;
      const taughtPending = await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        teacherTok,
        {
          classCode: 'LO2-01',
          sessionNum: 12,
          action: 'taught',
          sessionDate: '2026-12-15',
          proofImageUrl: '/api/ktn/local-media?key=teaching-proofs/p12.png',
        }
      );
      expect(taughtPending.status).toBe(200);
      expect(harness.state.tables.ktn_messages.length).toBe(beforeMsgCount);

      // 2. Manual set_current_lesson / set_web_start_anchor NEVER triggers even on approved class
      await callWorker(harness, 'POST', '/api/ktn/parent-meetings/approve-bulk', adminTok, {
        items: [
          {
            classCode: 'LO2-01',
            enabled: true,
            milestones: [13, 23],
            sendNowForCurrentMilestone: false, // default unchecked -> skips current milestone 13 safely!
          },
        ],
      });
      const lo2Detail = await callWorker(harness, 'GET', '/api/ktn/parent-meetings/classes/LO2-01', adminTok);
      expect(lo2Detail.status).toBe(200);
      expect(lo2Detail.data.summary.isPendingReview).toBe(false);
      const evt13 = lo2Detail.data.summary.events.find((e: any) => e.milestoneSession === 13);
      expect(evt13?.status).toBe('skipped');
      expect(evt13?.triggeredBy).toBe('approved_skip_current');

      await callWorker(
        harness,
        'POST',
        '/api/ktn/teacher/session-action',
        adminTok,
        { classCode: 'LO2-01', action: 'set_current_lesson', sessionNum: 23 }
      );
      const afterAnchorDetail = await callWorker(harness, 'GET', '/api/ktn/parent-meetings/classes/LO2-01', adminTok);
      expect(afterAnchorDetail.data.summary.events.find((e: any) => e.milestoneSession === 23)).toBeUndefined();
    });

    it('supports sendNowForCurrentMilestone when ticked during bulk approval, quiet-hours queuing, cron flush, Phase 2 morning reminder, proof submission & nudge-teacher', async () => {
      const harness = createLocalWorkerHarness();
      harness.state.tables.ktn_classes.push(
        {
          id: 'LO3-01',
          name: 'Lớp Lộ 3 — Đứng đúng mốc 13',
          teacher_code: 'GV-KTN-08',
          teacher_email: 'linh.lam@khongtunhi.com',
          teacher_name: 'Cô Lâm Mỹ Linh',
          schedule: '19:30 Thứ 3 & Thứ 6',
          total_lessons: 25,
          current_lesson: 13,
          active: true,
        },
        {
          id: 'HSK2-01',
          name: 'Lớp HSK 2 — Ca tối',
          teacher_code: 'GV-KTN-08',
          teacher_email: 'linh.lam@khongtunhi.com',
          teacher_name: 'Cô Lâm Mỹ Linh',
          schedule: '19:30 Thứ 4 & Thứ 7',
          total_lessons: 20,
          current_lesson: 9,
          active: true,
        }
      );
      harness.state.tables.ktn_students.push({
        code: 'STU-LO3-1',
        email: 'ph.lo3@khongtunhi.com',
        name: 'Bé Gia Bảo',
        class_code: 'LO3-01',
        enrolled_classes: ['LO3-01', 'HSK2-01'],
        has_live_class: true,
        aliases: ['__CLASS:LO3-01', '__CLASS:HSK2-01'],
      });

      const adminTok = signTestSessionToken({
        role: 'admin',
        email: 'admin@khongtunhi.com',
        name: 'Admin',
      });
      const teacherTok = signTestSessionToken({
        role: 'teacher',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
      });

      // Approve LO3-01 with sendNowForCurrentMilestone = true, and HSK2-01 normally
      await callWorker(harness, 'POST', '/api/ktn/parent-meetings/approve-bulk', adminTok, {
        items: [
          {
            classCode: 'LO3-01',
            enabled: true,
            milestones: [13, 23],
            sendNowForCurrentMilestone: true,
          },
          {
            classCode: 'HSK2-01',
            enabled: true,
            milestones: [10, 19],
            sendNowForCurrentMilestone: false,
          },
        ],
      });

      // Quiet hours trigger at 21:30 VN for HSK2-01 session 9 -> nextSessionNum = 10 -> queued for 08:00 next day!
      const mockTables: Record<string, any[]> = harness.state.tables;
      const ensureTable = (name: string) => {
        if (!Array.isArray(mockTables[name])) mockTables[name] = [];
        return mockTables[name];
      };
      const matchesFilter = (row: Record<string, any>, col: string, expr: string) => {
        if (expr.startsWith('eq.')) {
          const v = expr.slice(3);
          const actual = row[col];
          if (v === 'true' || v === 'false') return String(actual) === v;
          if (/^\d+$/.test(v) && typeof actual === 'number') return actual === Number(v);
          return String(actual ?? '') === v;
        }
        if (expr.startsWith('in.(') && expr.endsWith(')')) {
          const vals = expr
            .slice(4, -1)
            .split(',')
            .map((s) => s.replace(/^"|"$/g, '').trim());
          return vals.includes(String(row[col] ?? ''));
        }
        if (expr.startsWith('lte.')) {
          const v = expr.slice(4);
          return String(row[col] ?? '') <= v;
        }
        if (expr.startsWith('like.')) {
          const pat = expr.slice(5).replace(/%/g, '.*');
          return new RegExp(`^${pat}$`).test(String(row[col] ?? ''));
        }
        return true;
      };
      const deps = {
        supabaseRequest: async (_env: any, pathAndQ: string, init: any = {}) => {
          const [rawTable, rawQ = ''] = pathAndQ.split('?');
          const table = ensureTable(rawTable);
          const params = new URLSearchParams(rawQ);
          const method = String(init.method || 'GET').toUpperCase();
          const filterEntries: Array<[string, string]> = [];
          params.forEach((v, k) => {
            if (!['select', 'order', 'limit', 'on_conflict'].includes(k)) {
              filterEntries.push([k, v]);
            }
          });
          if (method === 'GET') {
            let rows = table.filter((r) => filterEntries.every(([k, v]) => matchesFilter(r, k, v)));
            const order = params.get('order');
            if (order) {
              const [col, dir] = order.split('.');
              rows = [...rows].sort((a, b) => {
                const cmp = String(a?.[col] ?? '').localeCompare(String(b?.[col] ?? ''));
                return dir === 'desc' ? -cmp : cmp;
              });
            }
            const limit = Number(params.get('limit') || 0);
            if (limit > 0) rows = rows.slice(0, limit);
            return { ok: true, status: 200, data: rows.map((r) => ({ ...r })), errorText: '' };
          }
          if (method === 'POST') {
            const payloadRaw =
              typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
            const items = Array.isArray(payloadRaw) ? payloadRaw : [payloadRaw];
            const conflictCols = (params.get('on_conflict') || '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
            const saved: any[] = [];
            for (const item of items) {
              const idx =
                conflictCols.length > 0
                  ? table.findIndex((r) =>
                      conflictCols.every((c) => String(r?.[c] ?? '') === String(item?.[c] ?? ''))
                    )
                  : table.findIndex((r) => r?.id && item?.id && r.id === item.id);
              if (idx >= 0) {
                table[idx] = { ...table[idx], ...item };
                saved.push({ ...table[idx] });
              } else {
                const next = { id: item.id || crypto.randomUUID(), ...item };
                table.push(next);
                saved.push({ ...next });
              }
            }
            return { ok: true, status: 200, data: saved, errorText: '' };
          }
          if (method === 'PATCH') {
            const patchRaw =
              typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
            const updated: any[] = [];
            for (let i = 0; i < table.length; i++) {
              if (filterEntries.every(([k, v]) => matchesFilter(table[i], k, v))) {
                table[i] = { ...table[i], ...patchRaw };
                updated.push({ ...table[i] });
              }
            }
            return { ok: true, status: 200, data: updated, errorText: '' };
          }
          return { ok: false, status: 400, data: null, errorText: 'UNSUPPORTED_METHOD' };
        },
        normalizeEmail: (e: string) => String(e || '').trim().toLowerCase(),
        fetchAllKtnStudents: async () => ({ ok: true, data: harness.state.tables.ktn_students }),
        extractStudentEnrolledClasses: (s: any) => s.enrolled_classes || [s.class_code].filter(Boolean),
        extractTeacherMetaFromRow: (t: any) => ({ assignedClasses: t.assigned_classes || [] }),
        loadAllStudentLifecycleStates: async () => new Map(),
        loadAllClassScheduleConfigs: async () =>
          new Map([
            [
              'HSK2-01',
              {
                classCode: 'HSK2-01',
                status: 'confirmed',
                daysOfWeek: [3, 6],
                startTime: '19:30',
                endTime: '20:30',
              },
            ],
          ]),
        computeUpcomingClassSessions: (cfg: any, nowMs: number) => {
          const vn = new Date(nowMs + 7 * 3600 * 1000).toISOString().slice(0, 10);
          return [
            {
              date: vn,
              startTime: '19:30',
              endTime: '20:30',
              isCancelled: false,
              startEpochMs: vnTimeMs(vn, '19:30'),
            },
          ];
        },
        getAcademicSupportAdminEmails: () => ['admin@khongtunhi.com'],
        emitTargetedLifecycleNotification: async (_env: any, opts: any) => {
          harness.state.tables.ktn_notifications.push({ id: opts.eventId, ...opts });
          return { ok: true };
        },
        emitBatchTargetedLifecycleNotifications: async (_env: any, opts: any) => {
          for (const em of opts.recipientEmails || []) {
            harness.state.tables.ktn_notifications.push({
              id: opts.buildEventId ? opts.buildEventId(em) : `${opts.type}_${em}`,
              recipientEmail: em,
              ...opts,
            });
          }
          return { ok: true };
        },
        postSystemMessageToClassChat: async (_env: any, opts: any) => {
          const dup = harness.state.tables.ktn_messages.find(
            (m: any) => m.id === opts.clientMessageId
          );
          if (!dup) {
            harness.state.tables.ktn_messages.push({
              id: opts.clientMessageId,
              room_id: opts.classCode,
              ...opts,
            });
          }
          return { ok: true };
        },
      };

      const nightRes = await onClassSessionMarkedTaught(harness.env, deps, {
        classCode: 'HSK2-01',
        taughtSessionNum: 9,
        nextSessionNum: 10,
        nowMs: vnTimeMs('2026-12-18', '21:30'),
      });
      expect(nightRes.queued).toBe(true);
      expect(nightRes.milestoneSession).toBe(10);

      // Update HSK2-01 current_lesson to 10 (simulating taught completed)
      const hskRow = harness.state.tables.ktn_classes.find((c: any) => c.id === 'HSK2-01');
      hskRow.current_lesson = 10;

      // Calling again for same milestone is idempotent
      const dupRes = await onClassSessionMarkedTaught(harness.env, deps, {
        classCode: 'HSK2-01',
        taughtSessionNum: 9,
        nextSessionNum: 10,
        nowMs: vnTimeMs('2026-12-19', '09:00'),
      });
      expect(dupRes.skipped).toBe(true);
      expect(dupRes.reason).toBe('EVENT_ALREADY_EXISTS');

      // Cron at 2026-12-19 08:05 VN: flushes queued Phase 1 for HSK2-01, and SKIPS Phase 2 same day!
      const cronMorning1 = await runParentMeetingReminderCron(harness.env, deps, {
        nowMs: vnTimeMs('2026-12-19', '08:05'),
        fromCron: true,
      });
      expect(cronMorning1.queuedDispatched).toBe(1);
      expect(cronMorning1.phase2Dispatched).toBe(0);
      expect(
        harness.state.tables.ktn_messages.some((m: any) => m.id === 'AUTO-PM-P1-HSK2-01-B10')
      ).toBe(true);

      // Flexible-week mode (scheduledDate === null) on regular class day 2026-12-22 08:05 VN -> does NOT fire false-alarm Phase 2!
      const cronFlexNoFalseAlarm = await runParentMeetingReminderCron(harness.env, deps, {
        nowMs: vnTimeMs('2026-12-22', '08:05'),
        fromCron: true,
      });
      expect(cronFlexNoFalseAlarm.phase2Dispatched).toBe(0);
      expect(
        harness.state.tables.ktn_messages.some((m: any) => m.id === 'AUTO-PM-P2-HSK2-01-B10')
      ).toBe(false);

      // Once teacher explicitly pins 2026-12-23 as the meeting day -> morning cron at 2026-12-23 08:05 VN dispatches Phase 2!
      const hskEvRow = harness.state.tables.ktn_parent_meeting_events.find(
        (e: any) => e.class_code === 'HSK2-01' && Number(e.milestone_session) === 10
      );
      if (hskEvRow) hskEvRow.scheduled_date = '2026-12-23';
      const cronMorning2 = await runParentMeetingReminderCron(harness.env, deps, {
        nowMs: vnTimeMs('2026-12-23', '08:05'),
        fromCron: true,
      });
      expect(cronMorning2.phase2Dispatched).toBe(1);
      expect(
        harness.state.tables.ktn_messages.some((m: any) => m.id === 'AUTO-PM-P2-HSK2-01-B10')
      ).toBe(true);

      // Teacher proof validation: missing photo -> 400; future date -> 400; valid -> 200; edit -> 403
      const noPhoto = await callWorker(
        harness,
        'POST',
        '/api/ktn/parent-meetings/classes/HSK2-01/complete',
        teacherTok,
        { milestoneSession: 10, heldDate: '2026-12-18' }
      );
      expect(noPhoto.status).toBe(400);
      expect(noPhoto.data.error).toBe('MEETING_PROOF_IMAGE_REQUIRED');

      const futureDate = await callWorker(
        harness,
        'POST',
        '/api/ktn/parent-meetings/classes/HSK2-01/complete',
        teacherTok,
        {
          milestoneSession: 10,
          heldDate: '2099-01-01',
          proofImageUrl: '/api/ktn/local-media?key=teaching-proofs/m10.png',
        }
      );
      expect(futureDate.status).toBe(400);

      const okTeacherComplete = await callWorker(
        harness,
        'POST',
        '/api/ktn/parent-meetings/classes/HSK2-01/complete',
        teacherTok,
        {
          milestoneSession: 10,
          heldDate: '2026-12-18',
          proofImageUrl: '/api/ktn/local-media?key=teaching-proofs/m10.png',
          recordingUrl: 'https://drive.google.com/file/d/abc',
          note: 'Đã trao đổi 100% phụ huynh',
        }
      );
      expect(okTeacherComplete.status).toBe(200);
      expect(okTeacherComplete.data.event.status).toBe('completed');

      const teacherEditForbidden = await callWorker(
        harness,
        'POST',
        '/api/ktn/parent-meetings/classes/HSK2-01/complete',
        teacherTok,
        { milestoneSession: 10, heldDate: '2026-12-18', mode: 'edit' }
      );
      expect(teacherEditForbidden.status).toBe(403);

      // Admin can mark completed WITHOUT photo and can nudge teacher without posting to chat
      const msgCountBeforeNudge = harness.state.tables.ktn_messages.length;
      const nudgeRes = await callWorker(
        harness,
        'POST',
        '/api/ktn/parent-meetings/classes/LO3-01/nudge-teacher',
        adminTok,
        { milestoneSession: 13 }
      );
      expect(nudgeRes.status).toBe(200);
      expect(nudgeRes.data.sentCount).toBe(1);
      expect(harness.state.tables.ktn_messages.length).toBe(msgCountBeforeNudge);

      const adminCompleteNoPhoto = await callWorker(
        harness,
        'POST',
        '/api/ktn/parent-meetings/classes/LO3-01/complete',
        adminTok,
        { milestoneSession: 13, heldDate: '2026-12-18', note: 'Admin xác nhận hộ' }
      );
      expect(adminCompleteNoPhoto.status).toBe(200);
      expect(adminCompleteNoPhoto.data.event.status).toBe('completed');
    });

    it('supports teacher scheduling meeting day, student-active banner feed, 20:00 evening teacher nudge, next-day overdue, and structured minutes with parent attendance', async () => {
      const harness = createLocalWorkerHarness();
      const nowVnYmd = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
      harness.state.tables.ktn_classes.push({
        id: 'LO5-09',
        name: 'Lớp Lộ 5 — Ca Tối',
        teacher_code: 'GV-KTN-08',
        teacher_email: 'linh.lam@khongtunhi.com',
        teacher_name: 'Cô Lâm Mỹ Linh',
        schedule: '19:30 Thứ 2 & Thứ 5',
        total_lessons: 25,
        current_lesson: 13,
        active: true,
      });
      harness.state.tables.ktn_students.push(
        {
          code: 'STU-LO5-1',
          email: 'ph1.lo5@khongtunhi.com',
          name: 'Bé Minh Khôi',
          class_code: 'LO5-09',
          enrolled_classes: ['LO5-09'],
          has_live_class: true,
          aliases: ['__CLASS:LO5-09'],
        },
        {
          code: 'STU-LO5-2',
          email: 'ph2.lo5@khongtunhi.com',
          name: 'Bé Bảo Ngọc',
          class_code: 'LO5-09',
          enrolled_classes: ['LO5-09'],
          has_live_class: true,
          aliases: ['__CLASS:LO5-09'],
        }
      );

      const adminTok = signTestSessionToken({
        role: 'admin',
        email: 'admin@khongtunhi.com',
        name: 'Admin',
      });
      const teacherTok = signTestSessionToken({
        role: 'teacher',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
      });
      const otherTeacherTok = signTestSessionToken({
        role: 'teacher',
        email: 'thu.ha@khongtunhi.com',
        name: 'Cô Thu Hà',
      });
      const studentTok = signTestSessionToken({
        role: 'student',
        email: 'ph1.lo5@khongtunhi.com',
        name: 'Bé Minh Khôi',
      });

      await callWorker(harness, 'POST', '/api/ktn/parent-meetings/approve-bulk', adminTok, {
        items: [{ classCode: 'LO5-09', enabled: true, milestones: [13, 23], sendNowForCurrentMilestone: true }],
      });

      // Reject past date & non-assigned teacher on /schedule
      expect(
        (
          await callWorker(harness, 'POST', '/api/ktn/parent-meetings/classes/LO5-09/schedule', teacherTok, {
            milestoneSession: 13,
            scheduledDate: '2020-01-01',
          })
        ).status
      ).toBe(400);
      expect(
        (
          await callWorker(harness, 'POST', '/api/ktn/parent-meetings/classes/LO5-09/schedule', otherTeacherTok, {
            milestoneSession: 13,
            scheduledDate: nowVnYmd,
          })
        ).status
      ).toBe(403);

      // Teacher schedules today as meeting day -> posts to class chat & notifies parents
      const schedOk = await callWorker(
        harness,
        'POST',
        '/api/ktn/parent-meetings/classes/LO5-09/schedule',
        teacherTok,
        { milestoneSession: 13, scheduledDate: nowVnYmd, notifyClassChat: true }
      );
      expect(schedOk.status).toBe(200);
      expect(schedOk.data.event.scheduledDate).toBe(nowVnYmd);
      expect(schedOk.data.summary.isMeetingToday).toBe(true);

      // Student sees active parent meeting banner without any internal minutes leaked
      const stuFeed = await callWorker(harness, 'GET', '/api/ktn/parent-meetings/student-active', studentTok);
      expect(stuFeed.status).toBe(200);
      expect(stuFeed.data.meetings).toHaveLength(1);
      expect(stuFeed.data.meetings[0].classCode).toBe('LO5-09');
      expect(stuFeed.data.meetings[0].scheduledDate).toBe(nowVnYmd);
      expect(stuFeed.data.meetings[0].isToday).toBe(true);
      expect(stuFeed.data.meetings[0].minutesData).toBeUndefined();

      // Evening 20:15 VN cron reminds ONLY teacher (not class chat) when minutes are still missing
      const msgBeforeEve = harness.state.tables.ktn_messages.length;
      const eveRes = await callWorker(
        harness,
        'POST',
        '/api/ktn/parent-meetings/cron-remind',
        adminTok,
        { nowMs: vnTimeMs(nowVnYmd, '20:15'), forceEvening: true }
      );
      expect(eveRes.status).toBe(200);
      expect(eveRes.data.eveningDispatched).toBeGreaterThanOrEqual(1);
      expect(harness.state.tables.ktn_messages.length).toBe(msgBeforeEve);

      // Next day without minutes -> computeClassParentMeetingSummary immediately marks statusKey = 'overdue'
      const nextDaySummary = computeClassParentMeetingSummary(
        { id: 'LO5-09', name: 'Lớp Lộ 5', total_lessons: 25, current_lesson: 13 },
        { class_code: 'LO5-09', enabled: true, review_status: 'approved', milestones: [13, 23] },
        [schedOk.data.event],
        buildDefaultParentMeetingSettings(),
        '2099-12-31'
      );
      expect(nextDaySummary.statusKey).toBe('overdue');

      // Flexible-in-week mode: teacher can switch back to flexible week anytime; stays 'due' through Sunday and turns 'overdue' on Monday next week
      expect(computeVnWeekBounds('2026-12-23')).toEqual({
        weekStartYmd: '2026-12-21',
        weekEndYmd: '2026-12-27',
      });
      const flexReset = await callWorker(
        harness,
        'POST',
        '/api/ktn/parent-meetings/classes/LO5-09/schedule',
        teacherTok,
        { milestoneSession: 13, flexibleWeek: true }
      );
      expect(flexReset.status).toBe(200);
      expect(flexReset.data.event.scheduledDate).toBeNull();
      expect(flexReset.data.summary.isFlexibleWeek).toBe(true);

      const stuFeedFlex = await callWorker(harness, 'GET', '/api/ktn/parent-meetings/student-active', studentTok);
      expect(stuFeedFlex.status).toBe(200);
      expect(stuFeedFlex.data.meetings[0].scheduledDate).toBeNull();
      expect(stuFeedFlex.data.meetings[0].isFlexibleWeek).toBe(true);
      expect(stuFeedFlex.data.meetings[0].weekStartYmd).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(stuFeedFlex.data.meetings[0].weekEndYmd).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      const flexEv = {
        ...flexReset.data.event,
        phase1SentAt: '2026-12-22T02:00:00.000Z',
        createdAt: '2026-12-22T02:00:00.000Z',
      };
      const sunSummary = computeClassParentMeetingSummary(
        { id: 'LO5-09', name: 'Lớp Lộ 5', total_lessons: 25, current_lesson: 13 },
        { class_code: 'LO5-09', enabled: true, review_status: 'approved', milestones: [13, 23] },
        [flexEv],
        buildDefaultParentMeetingSettings(),
        '2026-12-27',
        { suggestedMeetingDate: '2026-12-24' }
      );
      expect(sunSummary.statusKey).toBe('due');
      expect(sunSummary.isFlexibleWeek).toBe(true);
      expect(sunSummary.flexibleWeekStart).toBe('2026-12-21');
      expect(sunSummary.flexibleWeekEnd).toBe('2026-12-27');

      const monOverdueSummary = computeClassParentMeetingSummary(
        { id: 'LO5-09', name: 'Lớp Lộ 5', total_lessons: 25, current_lesson: 13 },
        { class_code: 'LO5-09', enabled: true, review_status: 'approved', milestones: [13, 23] },
        [flexEv],
        buildDefaultParentMeetingSettings(),
        '2026-12-28',
        { suggestedMeetingDate: '2026-12-24' }
      );
      expect(monOverdueSummary.statusKey).toBe('overdue');

      // Structured minutes validation: missing summary -> 400; missing feedback -> 400
      const missingSummary = await callWorker(
        harness,
        'POST',
        '/api/ktn/parent-meetings/classes/LO5-09/complete',
        teacherTok,
        {
          milestoneSession: 13,
          heldDate: nowVnYmd,
          proofImageUrl: '/api/ktn/local-media?key=teaching-proofs/lo5.png',
          requireStructuredMinutes: true,
          minutesData: { classSummary: '', parentFeedback: 'Cần tư vấn khóa tiếp' },
        }
      );
      expect(missingSummary.status).toBe(400);
      expect(missingSummary.data.error).toBe('MEETING_SUMMARY_REQUIRED');

      // Valid structured minutes submission with 1/2 parents attending + follow-up request
      const classDetail = await callWorker(harness, 'GET', '/api/ktn/parent-meetings/classes/LO5-09', teacherTok);
      expect(classDetail.status).toBe(200);
      expect(classDetail.data.students).toHaveLength(2);

      const completeOk = await callWorker(
        harness,
        'POST',
        '/api/ktn/parent-meetings/classes/LO5-09/complete',
        teacherTok,
        {
          milestoneSession: 13,
          heldDate: nowVnYmd,
          proofImageUrl: '/api/ktn/local-media?key=teaching-proofs/lo5.png',
          requireStructuredMinutes: true,
          minutesData: {
            attendedStudentEmails: ['ph1.lo5@khongtunhi.com'],
            classSummary: 'Các con phản xạ phát âm tốt, bé Bảo Ngọc cần rèn thêm chữ Hán.',
            parentFeedback: 'Phụ huynh bé Minh Khôi muốn đăng ký lộ trình Lộ 6 sớm.',
            minutesFileUrl: '/api/ktn/local-media?key=homework-assignments/bien-ban-lo5.pdf',
            minutesFileName: 'bien-ban-lo5.pdf',
          },
        }
      );
      expect(completeOk.status).toBe(200);
      expect(completeOk.data.event.minutesData.attendedCount).toBe(1);
      expect(completeOk.data.event.minutesData.totalStudents).toBe(2);
      expect(completeOk.data.event.minutesData.absentStudentNames).toEqual(['Bé Bảo Ngọc']);
      expect(completeOk.data.event.minutesData.hasFollowUpNeed).toBe(true);
      expect(completeOk.data.summary.hasFollowUpNeed).toBe(true);

      // Once minutes are submitted, student active banner automatically clears!
      const stuFeedAfter = await callWorker(harness, 'GET', '/api/ktn/parent-meetings/student-active', studentTok);
      expect(stuFeedAfter.status).toBe(200);
      expect(stuFeedAfter.data.meetings).toHaveLength(0);
    });
  });

  describe('4. Excel (.xlsx) & CSV Report Export', () => {
    it('builds valid 2-sheet XLSX and formula-safe UTF-8 CSV including proof URLs', () => {
      const sampleClasses: ParentMeetingClassSummary[] = [
        {
          classCode: 'LO2-01',
          className: 'Lớp Lộ 2, Tối T3-T6',
          trackId: 'LO_2',
          ruleKey: 'LO',
          currentLesson: 14,
          totalLessons: 25,
          expectedTotalLessons: 25,
          totalLessonsMismatch: false,
          config: {
            classCode: 'LO2-01',
            enabled: true,
            reviewStatus: 'approved',
            milestones: [13, 23],
            repeatEvery: null,
            repeatOffset: null,
            ruleKey: 'LO',
          },
          isPendingReview: false,
          statusKey: 'completed_all',
          exactMilestoneSession: null,
          isExactMilestoneNow: false,
          activeDueEvent: null,
          dueCount: 0,
          completedCount: 1,
          totalPlannedMilestones: 2,
          nextMilestone: 23,
          pastMilestones: [13],
          upcomingMilestones: [23],
          plannedMilestones: [13, 23],
          lastHeldDate: '2026-12-18',
          lastProofImageUrl: 'https://cdn.khongtunhi.com/proof-lo2.png',
          lastRemindedAt: '2026-12-17T01:00:00Z',
          teacherName: 'Cô Mỹ Linh',
          studentCount: 8,
          events: [
            {
              id: 'PM_LO2-01_B13',
              classCode: 'LO2-01',
              milestoneSession: 13,
              status: 'completed',
              phase1Status: 'sent',
              phase1ScheduledFor: null,
              phase1SentAt: '2026-12-17T01:00:00Z',
              phase2SentAt: null,
              lastRemindedAt: '2026-12-17T01:00:00Z',
              teacherNudgeCount: 1,
              lastTeacherNudgeAt: null,
              heldDate: '2026-12-18',
              proofImageUrl: 'https://cdn.khongtunhi.com/proof-lo2.png',
              recordingUrl: 'https://drive.google.com/file/d/xyz',
              note: '=SUM(1,2) ghi chú\ndòng 2',
              completedByEmail: 'linh.lam@khongtunhi.com',
              completedByName: 'Cô Mỹ Linh',
              completedByRole: 'teacher',
              completedAt: '2026-12-18T12:00:00Z',
              triggeredBy: 'taught_immediate',
              createdAt: '2026-12-17T01:00:00Z',
              updatedAt: '2026-12-18T12:00:00Z',
            },
          ],
        },
      ];

      const sheets = buildParentMeetingsWorkbookSheets(sampleClasses);
      expect(sheets).toHaveLength(2);
      expect(sheets[0].name).toBe('Tong_hop_lop');
      expect(sheets[1].name).toBe('Chi_tiet_moc_hop');
      expect(sheets[0].rows[0]).toContain('https://cdn.khongtunhi.com/proof-lo2.png');
      expect(sheets[1].rows[0]).toContain('https://drive.google.com/file/d/xyz');

      const xlsxBytes = buildXlsxUint8Array(sheets);
      expect(xlsxBytes.byteLength).toBeGreaterThan(500);
      // PK zip header
      expect(xlsxBytes[0]).toBe(0x50);
      expect(xlsxBytes[1]).toBe(0x4b);

      const csv = buildParentMeetingsCsv(sampleClasses);
      expect(csv.startsWith('\uFEFF')).toBe(true);
      expect(csv).toContain('"Lớp Lộ 2, Tối T3-T6"');
      expect(csv).toContain('https://cdn.khongtunhi.com/proof-lo2.png');
    });
  });
});
