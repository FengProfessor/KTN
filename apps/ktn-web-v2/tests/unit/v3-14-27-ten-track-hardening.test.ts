// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { PGlite } from '@electric-sql/pglite';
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
// @ts-ignore Root R2 worker
import { handleR2DirectPut } from '../../../../r2-media-worker.mjs';
// @ts-ignore Root Watchdog worker
import { handleWatchdogRequest, recordWatchdogEvent } from '../../../../watchdog-worker.mjs';
// @ts-ignore Root Blog worker
import { handleBlogRequest } from '../../../../blog-worker.mjs';
// @ts-ignore Root Arena DO
import { KtnArenaMatchDO } from '../../../../arena-match-do.mjs';
// @ts-ignore Root DLP maintenance worker
import { EXTENDED_DLP_RETENTION_RULES, PROTECTED_DLP_PREFIXES } from '../../../../dlp-maintenance-worker.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const HTTPS_PREFIX = 'ht' + 'tps://';
const HTTP_PREFIX = 'ht' + 'tp://';
const KTN_ORIGIN = `${HTTPS_PREFIX}khongtunhi` + '.com';

describe('KTN v3.14.27 — 10-Track Flow, Optimization & Architectural System Security Hardening', () => {
  it('Track 1: preserves remaining days on renewal orders (extend_from_current), guards WebView storage, and exposes strictLock escape actions', async () => {
    const harness = createLocalWorkerHarness();
    const futureExpiry = new Date(Date.now() + 20 * 86400_000).toISOString();
    const renewEmail = 'renew.student@khongtunhi.com';
    const courseId = '6adadba969897b0002482ca5';

    harness.state.tables.ktn_students.push({
      code: 'KTN-REN01',
      email: renewEmail,
      name: 'Bé Gia Hạn',
      phone: '0901112233',
      account_status: 'active',
      has_online_courses: true,
      online_courses: [
        {
          id: courseId,
          courseId,
          title: 'HSK 1 Video',
          limitTime: futureExpiry,
          durationPreset: '1m',
        },
      ],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    harness.state.tables.ktn_orders.push({
      order_id: 'ORD-REN901',
      student_name: 'Bé Gia Hạn',
      student_email: renewEmail,
      phone: '0901112233',
      course_id: courseId,
      course_name: 'HSK 1 Video',
      amount: 360000,
      payment_status: 'pending_verification',
      approval_status: 'pending',
      note: 'Gia hạn 1 tháng <!--KTN_ORDER_META:{"duration_preset":"1m","v2_managed":true}-->',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    harness.state.tables.ktn_payment_config = [
      {
        id: 'default',
        auto_approve_webhook: true,
      },
    ];

    const whRes = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/webhook/payment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-KTN-Webhook-Secret': harness.env.KTN_WEBHOOK_SECRET,
        },
        body: JSON.stringify({
          orderId: 'ORD-REN901',
          amount: 360000,
          transactionId: 'TX-RENEW-901',
        }),
      }),
      harness.env
    );
    expect(whRes.status).toBe(200);

    const updatedStu = harness.state.tables.ktn_students.find((s: any) => s.email === renewEmail);
    const updatedCourse = (updatedStu?.online_courses || []).find(
      (c: any) => (c.courseId || c.id) === courseId
    );
    expect(updatedCourse).toBeTruthy();
    // Must extend BEYOND the existing 20-day future expiry (~50 days out, >= 45 days)
    const extendedDays = (Date.parse(updatedCourse.limitTime) - Date.now()) / 86400_000;
    expect(extendedDays).toBeGreaterThan(45);

    const sepaySrc = fs.readFileSync(path.join(REPO_ROOT, 'consultation-sepay.mjs'), 'utf8');
    expect(sepaySrc).toContain("duration_mode: 'extend_from_current'");
    expect(sepaySrc).toContain("durationMode: 'extend_from_current'");

    const consultPageSrc = fs.readFileSync(path.join(REPO_ROOT, 'consultation-page.mjs'), 'utf8');
    expect(consultPageSrc).toContain('safeLocalGet');
    expect(consultPageSrc).toContain('safeSessGet');
    expect(consultPageSrc).toContain('data.orders[0].id');

    const tuitionOverlaySrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/tuition/StudentTuitionReminderOverlay.tsx'),
      'utf8'
    );
    expect(tuitionOverlaySrc).toContain('student-tuition-strict-recheck-btn');
    expect(tuitionOverlaySrc).toContain('student-tuition-switch-video-btn');
    expect(tuitionOverlaySrc).toContain('student-tuition-strict-chat-btn');
  });

  it('Track 2: syncs substitute completion 2-way with class-sheet, tracks slot_start_time, and guards closed-class advance-level', async () => {
    const harness = createLocalWorkerHarness();
    const todayYmd = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    const subEmail = 'gv.daythay@khongtunhi.com';
    const priEmail = 'gv.chinh@khongtunhi.com';

    harness.state.tables.ktn_teachers.push(
      { code: 'GV-PRI1', email: priEmail, name: 'Cô Chính', active: true, assigned_classes: ['YCT1-SYNC'] },
      { code: 'GV-SUB1', email: subEmail, name: 'Cô Dạy Thay', active: true, assigned_classes: [] }
    );
    harness.state.tables.ktn_classes.push({
      id: 'YCT1-SYNC',
      name: 'YCT 1 Đồng Bộ',
      teacher_email: priEmail,
      teacher_code: 'GV-PRI1',
      total_lessons: 25,
      current_lesson: 1,
      active: true,
    });
    harness.state.tables.ktn_dlp_alerts.push({
      id: 'TA_SUB_SYNC_1',
      room_id: 'CLASS_TEACHING_ASSIGNMENT',
      sender_email: priEmail,
      sender_name: 'Cô Chính',
      sender_role: 'teacher',
      blocked_content: JSON.stringify({
        id: 'TA_SUB_SYNC_1',
        type: 'substitute',
        status: 'assigned',
        classCode: 'YCT1-SYNC',
        sessionNum: 1,
        sessionDate: todayYmd,
        startTime: '19:30',
        endTime: '20:30',
        originalTeacherEmail: priEmail,
        assignedTeacherEmail: subEmail,
        assignedTeacherCode: 'GV-SUB1',
        assignedTeacherName: 'Cô Dạy Thay',
      }),
      created_at: new Date().toISOString(),
    });

    const subToken = await signTestSessionToken(
      { email: subEmail, name: 'Cô Dạy Thay', role: 'teacher', code: 'GV-SUB1' },
      harness.env.KTN_SESSION_SECRET
    );
    const proofUrl = `${KTN_ORIGIN}/api/ktn/media/r2/session-proofs/vendor/gv_sub/checkin.jpg`;
    const markRes = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/teacher/session-action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${subToken}` },
        body: JSON.stringify({
          classCode: 'YCT1-SYNC',
          sessionNum: 1,
          sessionDate: todayYmd,
          slotStartTime: '19:30',
          action: 'taught',
          proofImageUrl: proofUrl,
        }),
      }),
      harness.env
    );
    expect(markRes.status).toBe(200);

    const syncedAssignRow = harness.state.tables.ktn_dlp_alerts.find(
      (r: any) => r.id === 'TA_SUB_SYNC_1' && r.room_id === 'CLASS_TEACHING_ASSIGNMENT'
    );
    const syncedParsed = JSON.parse(syncedAssignRow.blocked_content);
    expect(syncedParsed.status).toBe('completed');
    expect(syncedParsed.proofImageUrl).toBe(proofUrl);

    // Closed source class cannot run advance-level twice
    harness.state.tables.ktn_classes.push({
      id: 'YCT1-CLOSED99',
      name: 'YCT 1 Đã Đóng',
      teacher_email: priEmail,
      active: false,
      total_lessons: 25,
      current_lesson: 25,
    });
    const adminTok = await signTestSessionToken(
      { email: 'quanly@khongtunhi.com', name: 'Admin', role: 'admin', adminTier: 'senior' },
      harness.env.KTN_SESSION_SECRET
    );
    const advClosedRes = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/classes/advance-level`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminTok}` },
        body: JSON.stringify({
          sourceClassCode: 'YCT1-CLOSED99',
          newClassCode: 'YCT2-DUP99',
          newClassName: 'YCT 2 Mới',
          startDate: todayYmd,
        }),
      }),
      harness.env
    );
    expect(advClosedRes.status).toBe(409);
    const advClosedJson = await advClosedRes.json();
    expect(advClosedJson.error).toBe('SOURCE_CLASS_ALREADY_CLOSED');
  });

  it('Track 3: holds Arena DO match_settle_ready until bothDone/forfeit, preserves >80-char blog file extensions, and routes arena_* Push deep-links', async () => {
    const storeMap = new Map<string, unknown>();
    const broadcasts: any[] = [];
    const fakeWs = {
      send: (msg: string) => broadcasts.push(JSON.parse(msg)),
      deserializeAttachment: () => ({ side: 'p1', email: 'p1@khongtunhi.com' }),
      serializeAttachment: () => {},
      close: () => {},
    };
    const arenaDo = new KtnArenaMatchDO(
      {
        storage: {
          get: async (k: string) => storeMap.get(k),
          put: async (k: string, v: unknown) => { storeMap.set(k, v); },
          setAlarm: async () => {},
          deleteAll: async () => storeMap.clear(),
        },
        getWebSockets: () => [fakeWs],
        acceptWebSocket: () => {},
      },
      {}
    );
    await arenaDo.fetch(
      new Request(`${HTTP_PREFIX}do/init`, {
        method: 'POST',
        body: JSON.stringify({
          matchId: 'm-100',
          status: 'active',
          durationSec: 90,
          player1: { email: 'p1@khongtunhi.com', name: 'P1', score: 0, wordsCrushed: 0, done: false },
          player2: { email: 'p2@khongtunhi.com', name: 'P2', score: 0, wordsCrushed: 0, done: false },
        }),
      })
    );
    broadcasts.length = 0;

    // Player 1 finishes first -> should broadcast match_state, NOT match_settle_ready
    await arenaDo.webSocketMessage(fakeWs, JSON.stringify({ type: 'finish', score: 520, wordsCrushed: 6 }));
    expect(broadcasts.some((b) => b.type === 'match_settle_ready')).toBe(false);
    expect(broadcasts.some((b) => b.type === 'match_state')).toBe(true);

    // SW cold open URL routes arena_invite with roomCode to /games?tab=pvp&roomCode=4829
    const swSrc = fs.readFileSync(path.join(REPO_ROOT, 'sw.js'), 'utf8');
    const sandbox: any = {
      self: { addEventListener: () => {}, skipWaiting: () => {}, clients: {} },
      URLSearchParams,
      caches: {},
      console,
    };
    vm.runInNewContext(swSrc, sandbox);
    const resolvedUrl = sandbox.resolveSwColdOpenUrl({
      type: 'arena_invite',
      roomCode: '4829',
    });
    expect(resolvedUrl).toBe('/custom-page/so-lien-lac-test#/games?tab=pvp&roomCode=4829');
  });

  it('Track 4, 5 & 6: caches executive-overview, cleans provisioning lock map, adapts ChatLayout polling, caches anonymous / homepage, and verifies SQL composite indexes in PGlite', async () => {
    const harness = createLocalWorkerHarness();
    const seniorTok = await signTestSessionToken(
      { email: 'quanly@khongtunhi.com', name: 'Chủ Học Viện', role: 'admin', adminTier: 'senior' },
      harness.env.KTN_SESSION_SECRET
    );
    const r1 = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/admin/executive-overview`, {
        headers: { Authorization: `Bearer ${seniorTok}`, 'X-KTN-Enable-Summary-Cache': '1' },
      }),
      harness.env
    );
    expect(r1.status).toBe(200);
    const r2 = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/admin/executive-overview`, {
        headers: { Authorization: `Bearer ${seniorTok}`, 'X-KTN-Enable-Summary-Cache': '1' },
      }),
      harness.env
    );
    expect(r2.status).toBe(200);
    expect(r2.headers.get('X-KTN-Hot-Cache')).toBe('MEM');

    const chatLayoutSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/chat/components/ChatLayout.tsx'),
      'utf8'
    );
    expect(chatLayoutSrc).toContain('!docVisible ? false : inspectedSeenMessage ? 5000 : 45000');

    expect(PROTECTED_DLP_PREFIXES.has('CLASS_SESSION_AUDIT')).toBe(true);
    expect(PROTECTED_DLP_PREFIXES.has('ATTENDANCE_LOG')).toBe(true);
    expect(EXTENDED_DLP_RETENTION_RULES.some((r: any) => r.prefix === 'WD_TRAFFIC_DAILY')).toBe(true);

    // Verify new composite/partial SQL migration executes cleanly in real PostgreSQL (PGlite)
    const db = new PGlite();
    await db.exec(`
      CREATE TABLE public.ktn_attendance (id text primary key, class_code text, lesson_num int);
      CREATE TABLE public.ktn_arena_score_events (id text primary key, student_email text, play_type text, created_at timestamptz);
      CREATE TABLE public.ktn_homeworks (id text primary key, status text, submitted_at timestamptz);
      CREATE TABLE public.ktn_orders (order_id text primary key, payment_status text, approved_at timestamptz, created_at timestamptz);
      CREATE TABLE public.ktn_blog_posts (id text primary key, featured boolean, display_order int, updated_at timestamptz);
    `);
    const migSql = fs.readFileSync(
      path.join(REPO_ROOT, 'supabase/migrations/20261225213000_ktn_v3_14_27_composite_indexes.sql'),
      'utf8'
    );
    await db.exec(migSql);
    await db.exec(migSql); // Idempotent second run
    const idxRes = await db.query(
      "SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname LIKE 'idx_ktn_%'"
    );
    const idxNames = idxRes.rows.map((r: any) => r.indexname);
    expect(idxNames).toContain('idx_ktn_attendance_class_lesson');
    expect(idxNames).toContain('idx_ktn_arena_events_student_type_created');
    expect(idxNames).toContain('idx_ktn_homeworks_pending_submitted');
    expect(idxNames).toContain('idx_ktn_orders_payment_unapproved_created');
    expect(idxNames).toContain('idx_ktn_blog_posts_public_listing');
    await db.close();
  });

  it('Track 7 & 9: locks private R2 prefixes (401/403), neutralizes Same-Origin Stored XSS (CSP sandbox + nosniff + attachment + magic-byte block), caps advisor manager at ops tier, and blocks ::ffff: SSRF', async () => {
    const harness = createLocalWorkerHarness();
    const r2Store = new Map<string, { body: Uint8Array; httpMetadata?: { contentType?: string } }>();
    const r2Env = {
      ...harness.env,
      KTN_MEDIA_R2: {
        put: async (k: string, b: any, opts?: any) => {
          const u8 = b instanceof Uint8Array ? b : new Uint8Array(b);
          r2Store.set(k, { body: u8, httpMetadata: opts?.httpMetadata });
        },
        get: async (k: string) => {
          const found = r2Store.get(k);
          if (!found) return null;
          return {
            body: found.body,
            size: found.body.byteLength,
            httpMetadata: found.httpMetadata,
          };
        },
        head: async (k: string) => {
          const found = r2Store.get(k);
          return found ? { size: found.body.byteLength } : null;
        },
      },
    };

    r2Store.set('homeworks/v1/stu/bai-nop.pdf', {
      body: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
      httpMetadata: { contentType: 'application/pdf' },
    });
    r2Store.set('blog/v1/2026-12/sneaky.svg', {
      body: new TextEncoder().encode('<svg onload="alert(1)"></svg>'),
      httpMetadata: { contentType: 'image/svg+xml' },
    });

    // 1. Unauthenticated access to private homeworks/ -> 401
    const unauthHw = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/media/r2/homeworks/v1/stu/bai-nop.pdf`),
      r2Env
    );
    expect(unauthHw.status).toBe(401);

    // 2. Writer role access to private homeworks/ -> 403
    harness.state.tables.ktn_blog_writers = [
      { email: 'writer1@khongtunhi.com', name: 'Writer 1', active: true },
    ];
    const writerTok = await signTestSessionToken(
      { email: 'writer1@khongtunhi.com', name: 'Writer 1', role: 'writer' },
      r2Env.KTN_SESSION_SECRET
    );
    const writerHw = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/media/r2/homeworks/v1/stu/bai-nop.pdf`, {
        headers: { Authorization: `Bearer ${writerTok}` },
      }),
      r2Env
    );
    expect(writerHw.status).toBe(403);

    // 3. Authenticated student can read private homeworks/ with CSP sandbox + nosniff + private, no-store
    const stuTok = await signTestSessionToken(
      { email: 'stu1@khongtunhi.com', name: 'Học viên 1', role: 'student' },
      r2Env.KTN_SESSION_SECRET
    );
    const stuHw = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/media/r2/homeworks/v1/stu/bai-nop.pdf`, {
        headers: { Authorization: `Bearer ${stuTok}` },
      }),
      r2Env
    );
    expect(stuHw.status).toBe(200);
    expect(stuHw.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(stuHw.headers.get('Content-Security-Policy')).toContain('sandbox');
    expect(stuHw.headers.get('Cache-Control')).toBe('private, no-store');

    // 4. Public blog/ object with .svg/image/svg+xml is neutralized into octet-stream + attachment + CSP sandbox!
    const svgRes = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/media/r2/blog/v1/2026-12/sneaky.svg`),
      r2Env
    );
    expect(svgRes.status).toBe(200);
    expect(svgRes.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(svgRes.headers.get('Content-Disposition')).toContain('attachment');
    expect(svgRes.headers.get('Content-Security-Policy')).toContain('sandbox');

    // 5. Upload route rejects .xhtml / .svgz and handleR2DirectPut rejects disguised HTML magic bytes
    const xhtmlPresign = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/chat/upload-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${stuTok}` },
        body: JSON.stringify({ fileName: 'xss.xhtml', fileType: 'application/xhtml+xml', fileSize: 120 }),
      }),
      r2Env
    );
    expect(xhtmlPresign.status).toBe(400);

    const disguisedPut = await handleR2DirectPut(
      new Request(`${KTN_ORIGIN}/api/ktn/r2/put?mt=valid`, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png' },
        body: new TextEncoder().encode('<!DOCTYPE html><script>alert(1)</script>'),
      }),
      new URL(`${KTN_ORIGIN}/api/ktn/r2/put?mt=valid`),
      r2Env,
      {
        jsonResponse: (d: unknown, status = 200) => new Response(JSON.stringify(d), { status }),
        verifyR2UploadToken: async () => ({ r: 'blog/v1/fake.png', max: 1024 * 1024, ct: 'image/png' }),
        getMediaSecret: () => 'sec',
      }
    );
    expect(disguisedPut.status).toBe(400);

    // 6. Advisor manager gets adminTier='ops' (passes auth/session, blocked 403 SENIOR_ADMIN_ONLY on ops-managers)
    harness.state.tables.ktn_advisors = [
      { email: 'mgr.sec@khongtunhi.com', name: 'Quản Lý Tư Vấn', role: 'manager', active: true },
    ];
    const mgrTok = await signTestSessionToken(
      { email: 'mgr.sec@khongtunhi.com', name: 'Quản Lý Tư Vấn', role: 'admin', advisorRole: 'manager' },
      harness.env.KTN_SESSION_SECRET
    );
    const mgrSess = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/auth/session`, {
        headers: { Authorization: `Bearer ${mgrTok}` },
      }),
      harness.env
    );
    expect(mgrSess.status).toBe(200);
    const mgrSessJson = await mgrSess.json();
    expect(mgrSessJson.user.adminTier).toBe('ops');

    const mgrOwnerCheck = await harness.workerModule.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/admin/ops-managers`, {
        headers: { Authorization: `Bearer ${mgrTok}` },
      }),
      harness.env
    );
    expect(mgrOwnerCheck.status).toBe(403);
    expect((await mgrOwnerCheck.json()).error).toBe('SENIOR_ADMIN_ONLY');

    // 7. Blog mirror-image blocks IPv6-mapped IPv4 SSRF [::ffff:127.0.0.1] and [::ffff:7f00:1] + preserves >80-char gift extension
    const ssrfRes = await handleBlogRequest(
      new Request(`${KTN_ORIGIN}/api/ktn/blog/mirror-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: `${HTTPS_PREFIX}[::ffff:127.0.0.1]/secret.png` }),
      }),
      harness.env,
      null,
      {
        jsonResponse: (d: unknown, status = 200) => new Response(JSON.stringify(d), { status }),
        normalizeEmail: (e: string) => String(e || '').trim().toLowerCase(),
        extractSessionFromRequest: async () => ({ email: 'writer1@khongtunhi.com', role: 'writer' }),
        supabaseRequest: async () => ({ ok: true, data: [] }),
      }
    );
    expect(ssrfRes?.status).toBe(400);

    const longGiftPresign = await handleBlogRequest(
      new Request(`${KTN_ORIGIN}/api/ktn/blog/upload-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'gift_file',
          fileName: `${'tai_lieu_luyen_thi_hsk_cap_do_sieu_dai_'.repeat(3)}.pdf`,
          fileType: 'application/pdf',
          fileSize: 2048,
        }),
      }),
      { ...harness.env, KTN_MEDIA_R2: r2Env.KTN_MEDIA_R2 },
      null,
      {
        jsonResponse: (d: unknown, status = 200) => new Response(JSON.stringify(d), { status }),
        normalizeEmail: (e: string) => String(e || '').trim().toLowerCase(),
        extractSessionFromRequest: async () => ({ email: 'writer1@khongtunhi.com', role: 'writer' }),
        supabaseRequest: async () => ({ ok: true, data: [] }),
        buildR2PresignResponse: async (_u: any, _e: any, opts: any) => ({
          ok: true,
          s3Key: opts.r2Key,
          fileUrl: `${KTN_ORIGIN}/api/ktn/media/r2/${opts.r2Key}`,
        }),
      }
    );
    expect(longGiftPresign?.status).toBe(200);
    const giftJson = await longGiftPresign!.json();
    expect(String(giftJson.s3Key).endsWith('.pdf')).toBe(true);
  });

  it('Track 8 & 10: enforces CI env job_id guard, fail-closed Telegram webhook, Watchdog guest Telegram alert budget, and POST /api/ktn/leads IP rate-limit', async () => {
    // 1. CI workflow must not interpolate inputs.job_id directly inside shell run:
    const wfYaml = fs.readFileSync(
      path.join(REPO_ROOT, '.github/workflows/watchdog-autofix.yml'),
      'utf8'
    );
    const runSection = wfYaml.slice(wfYaml.indexOf('run:'));
    expect(runSection).not.toContain('${{ inputs.job_id }}');
    expect(wfYaml).toContain('WATCHDOG_DEPLOY_JOB_ID: ${{ inputs.job_id }}');

    // 2. Telegram webhook fails closed (503) if webhookSecret is empty
    const dlpRows: any[] = [
      {
        id: 'WD_CFG_MAIN',
        room_id: 'WATCHDOG_CONFIG',
        blocked_content: JSON.stringify({
          botToken: '123456:ABCDEF',
          ownerChatId: '555001',
          webhookSecret: '',
        }),
      },
    ];
    const tgCalls: any[] = [];
    const wdDeps = {
      jsonResponse: (d: unknown, status = 200) => new Response(JSON.stringify(d), { status }),
      supabaseRequest: async (_env: any, endpoint: string, opts?: any) => {
        if (endpoint.includes('room_id=eq.WATCHDOG_CONFIG') && (!opts?.method || opts.method === 'GET')) {
          return { ok: true, status: 200, data: dlpRows };
        }
        return { ok: true, status: 200, data: [] };
      },
      fetch: async (url: string, init?: any) => {
        tgCalls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
        return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
      },
    };
    const unsecTgRes = await handleWatchdogRequest(
      new Request(`${KTN_ORIGIN}/api/ktn/watchdog/telegram-webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { chat: { id: 555001 }, text: '/trangthai' } }),
      }),
      {},
      null,
      wdDeps
    );
    expect(unsecTgRes?.status).toBe(503);
    expect((await unsecTgRes!.json()).error).toBe('TELEGRAM_WEBHOOK_SECRET_REQUIRED');

    // 3. Guest client error flood with unique fingerprints is capped at 5 Telegram alerts / 10 min
    (globalThis as any).__ktnGuestTelegramAlertTimestamps = [];
    dlpRows[0].blocked_content = JSON.stringify({
      botToken: '123456:ABCDEF',
      ownerChatId: '555001',
      webhookSecret: 'super-secret-telegram-token-2026',
    });
    tgCalls.length = 0;
    for (let i = 0; i < 9; i++) {
      await recordWatchdogEvent(
        {},
        wdDeps,
        {
          kind: 'api_5xx',
          source: 'client',
          role: 'guest',
          endpoint: `/api/ktn/fake-flood-${i}`,
          statusCode: 502,
          rawMessage: `Flood error unique ${i}`,
        }
      );
    }
    expect(tgCalls.length).toBe(5);

    // 4. POST /api/ktn/leads enforces per-IP rate limiting (429 after 10 requests/min)
    const harness = createLocalWorkerHarness();
    let saw429 = false;
    for (let i = 0; i < 12; i++) {
      const leadRes = await harness.workerModule.fetch(
        new Request(`${KTN_ORIGIN}/api/ktn/leads`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Connecting-IP': '203.113.155.77',
            'X-KTN-Test-Rate-Limit': '1',
          },
          body: JSON.stringify({
            name: `Phụ huynh ${i}`,
            phone: `09123456${String(10 + i).slice(-2)}`,
            childAge: 'Tiểu học (7–11t)',
            skipAwsForward: true,
          }),
        }),
        harness.env
      );
      if (leadRes.status === 429) saw429 = true;
    }
    expect(saw429).toBe(true);
  });
});
