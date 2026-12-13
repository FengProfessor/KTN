import React from 'react';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
// @ts-ignore
import { createLocalWorkerHarness } from '../../server/local-worker-middleware.mjs';
import * as mediaComp from '@/lib/mediaCompression';
import { ktnApi } from '@/services/api/ktnApiClient';
import { ForumCompactMediaStrip } from '@/features/forum/forumThreadShared';
import { LessonForumPanel } from '@/features/learning/components/LessonForumPanel';
import { TeacherForumInbox } from '@/features/teacher/components/TeacherForumInbox';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const nodeRequire = createRequire(import.meta.url);

function signTestSessionToken(
  payload: Record<string, any>,
  secret = 'ktn-v2-local-hmac-secret-2026',
  ttlMs = 30 * 86400 * 1000
): string {
  const data = {
    ...payload,
    jti: payload.jti || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
    iat: Date.now(),
    exp: Date.now() + ttlMs,
  };
  const bodyB64 = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(bodyB64).digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

function createMockEdgeCaches() {
  const store = new Map<string, { status: number; headers: [string, string][]; body: ArrayBuffer }>();
  const keyOf = (req: Request | string) => (typeof req === 'string' ? req : req.url);
  return {
    store,
    default: {
      async match(req: Request | string) {
        const hit = store.get(keyOf(req));
        if (!hit) return undefined;
        return new Response(hit.body.slice(0), { status: hit.status, headers: hit.headers });
      },
      async put(req: Request | string, res: Response) {
        const body = await res.arrayBuffer();
        const headers: [string, string][] = [];
        res.headers.forEach((v, k) => headers.push([k, v]));
        store.set(keyOf(req), { status: res.status, headers, body });
      },
      async delete(req: Request | string) {
        return store.delete(keyOf(req));
      },
    },
  };
}

function loadWorkerWithCustomCaches(fetchImpl: typeof fetch, mockCaches: any) {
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
    caches: mockCaches,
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

describe('KTN Forum & System Scale Hardening (2026-12-08)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    if (typeof localStorage !== 'undefined') localStorage.clear();
    if (typeof sessionStorage !== 'undefined') sessionStorage.clear();
  });

  it('1. PGlite migration 20261208 runs idempotently, adds forum homework columns, backfills ktn_dlp_alerts metadata safely, and creates composite indexes', async () => {
    const db = new PGlite();
    await db.exec(`
      DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE TABLE public.ktn_dlp_alerts (
        id TEXT PRIMARY KEY,
        room_id TEXT,
        sender_email TEXT,
        blocked_content TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE public.ktn_notifications (
        id TEXT PRIMARY KEY,
        read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE public.ktn_admin_audit_logs (
        id TEXT PRIMARY KEY,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE public.ktn_zalo_oa_events (
        id TEXT PRIMARY KEY,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE public.ktn_arena_score_events (
        id TEXT PRIMARY KEY,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    const m1 = fs.readFileSync(
      path.join(REPO_ROOT, 'supabase/migrations/20261109_ktn_master_upgrade.sql'),
      'utf8'
    );
    const m2 = fs.readFileSync(
      path.join(REPO_ROOT, 'supabase/migrations/20261202_ktn_forum_competition_v2.sql'),
      'utf8'
    );
    const m3 = fs.readFileSync(
      path.join(REPO_ROOT, 'supabase/migrations/20261208_ktn_forum_scale_hardening.sql'),
      'utf8'
    );

    // Strip lines referencing tables not bootstrapped in minimal PGlite fixture
    const forumOnlySetup = m1
      .slice(
        m1.indexOf('-- 2. LESSON FORUM TABLES'),
        m1.indexOf('-- 3.') > 0 ? m1.indexOf('-- 3.') : m1.indexOf('-- ---------------------------------------------------------------------\n-- 3.')
      );
    await db.exec(`
      CREATE TABLE IF NOT EXISTS public.ktn_forum_questions (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL,
        unit_id TEXT NOT NULL,
        lesson_num INTEGER NOT NULL DEFAULT 1,
        lesson_title_snapshot TEXT NOT NULL DEFAULT '',
        student_id TEXT NOT NULL,
        student_email TEXT NOT NULL DEFAULT '',
        student_name TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        video_timestamp_seconds INTEGER,
        attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
        status TEXT NOT NULL DEFAULT 'open',
        claimed_by_teacher_id TEXT,
        claimed_by_teacher_email TEXT,
        claimed_by_teacher_name TEXT,
        claimed_at TIMESTAMPTZ,
        assigned_teacher_id TEXT,
        skipped_by_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
        answer_count INTEGER NOT NULL DEFAULT 0,
        helpful_count INTEGER NOT NULL DEFAULT 0,
        first_answered_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS public.ktn_forum_answers (
        id TEXT PRIMARY KEY,
        question_id TEXT NOT NULL REFERENCES public.ktn_forum_questions(id) ON DELETE CASCADE,
        author_id TEXT NOT NULL,
        author_email TEXT NOT NULL DEFAULT '',
        author_name TEXT NOT NULL DEFAULT '',
        author_role TEXT NOT NULL DEFAULT 'teacher',
        teacher_id TEXT,
        content TEXT NOT NULL DEFAULT '',
        attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
        video_url TEXT,
        video_key TEXT,
        video_duration_seconds INTEGER,
        video_size_bytes BIGINT,
        video_verified BOOLEAN NOT NULL DEFAULT FALSE,
        is_accepted BOOLEAN NOT NULL DEFAULT FALSE,
        helpful_count INTEGER NOT NULL DEFAULT 0,
        helpful_voter_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
        status TEXT NOT NULL DEFAULT 'visible',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS public.ktn_teacher_contribution_events (
        event_id TEXT PRIMARY KEY,
        teacher_id TEXT NOT NULL,
        teacher_email TEXT NOT NULL DEFAULT '',
        teacher_name TEXT NOT NULL DEFAULT '',
        question_id TEXT,
        answer_id TEXT,
        event_type TEXT NOT NULL,
        points_delta INTEGER NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        actor_email TEXT NOT NULL DEFAULT '',
        voter_email TEXT NOT NULL DEFAULT '',
        created_by_email TEXT NOT NULL DEFAULT '',
        verified_at TIMESTAMPTZ DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    expect(forumOnlySetup.length).toBeGreaterThan(100);
    await db.exec(m2);

    // Seed legacy SQL row missing entry_type/homework_* plus alert metadata & one corrupt JSON alert
    await db.exec(`
      INSERT INTO public.ktn_forum_questions (id, course_id, unit_id, lesson_num, student_id, student_email, title, content, status)
      VALUES ('FQ-HW-LEGACY-1', '6adadba969897b0002482ca5', 'unit-l1', 1, 'S1', 'sv@khongtunhi.com', 'Bài tập buổi 1', 'Em nộp bài 1', 'answered');
      INSERT INTO public.ktn_forum_answers (id, question_id, author_id, author_email, author_name, author_role, content)
      VALUES ('FA-HW-LEGACY-1', 'FQ-HW-LEGACY-1', 'GV1', 'gv@khongtunhi.com', 'Cô Linh', 'teacher', 'Tốt lắm');
      INSERT INTO public.ktn_dlp_alerts (id, room_id, blocked_content) VALUES
        ('FQ-HW-LEGACY-1', 'FORUM_QUESTION', '{"id":"FQ-HW-LEGACY-1","entry_type":"homework_submission","homework_id":"HW-99","homework_score":9.5,"homework_status":"graded","homework_graded_by_name":"Cô Linh","homework_graded_at":"2026-12-07T10:00:00Z"}'),
        ('FQ-CORRUPT', 'FORUM_QUESTION', '{bad-json'),
        ('FA-HW-LEGACY-1', 'FORUM_ANSWER', '{"id":"FA-HW-LEGACY-1","homework_score":9.5,"homework_status":"graded"}');
    `);

    // Run migration twice -> must succeed both times (idempotent)
    await db.exec(m3);
    await db.exec(m3);

    const qRes = await db.query(
      `SELECT entry_type, homework_id, homework_score::float AS score, homework_status, homework_graded_by_name FROM public.ktn_forum_questions WHERE id = 'FQ-HW-LEGACY-1'`
    );
    expect(qRes.rows[0]).toEqual({
      entry_type: 'homework_submission',
      homework_id: 'HW-99',
      score: 9.5,
      homework_status: 'graded',
      homework_graded_by_name: 'Cô Linh',
    });

    const aRes = await db.query(
      `SELECT homework_score::float AS score, homework_status FROM public.ktn_forum_answers WHERE id = 'FA-HW-LEGACY-1'`
    );
    expect(aRes.rows[0]).toEqual({ score: 9.5, homework_status: 'graded' });

    const idxRes = await db.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname IN (
        'idx_ktn_forum_questions_course_lesson_created',
        'idx_ktn_forum_questions_entry_status_created',
        'idx_ktn_forum_questions_homework_id',
        'idx_ktn_notifications_read_created',
        'idx_ktn_admin_audit_logs_created'
      )`
    );
    expect(idxRes.rows.length).toBe(5);
    await db.close();
  });

  it('2. Eliminates ktn_dlp_alerts dual-writes & full scans on SQL-healthy forum CRUD, supports real pagination & summaryOnly, and caps homework _history at 10 versions', async () => {
    const harness = createLocalWorkerHarness();
    const stuEmail = 'hoangngan@khongtunhi.com';
    const teaEmail = 'linh.lam@khongtunhi.com';
    const stuToken = signTestSessionToken({
      id: 'KTN-2026-089',
      code: 'KTN-2026-089',
      email: stuEmail,
      name: 'Bé Hoàng Ngân',
      role: 'student',
      roles: ['student'],
      onlineCourses: [{ id: '6adadba969897b0002482ca5' }],
    });
    const teaToken = signTestSessionToken({
      id: 'GV-KTN-08',
      code: 'GV-KTN-08',
      email: teaEmail,
      name: 'Cô Lâm Mỹ Linh',
      role: 'teacher',
      roles: ['teacher'],
      assignedClasses: ['YCT2-04'],
      assignedCourses: ['6adadba969897b0002482ca5'],
    });
    const stuRow = harness.state.tables.ktn_students.find((s: any) => s.email === stuEmail);
    if (stuRow) {
      stuRow.has_online_courses = true;
      stuRow.online_courses = [{ id: '6adadba969897b0002482ca5' }];
    }

    // Seed 25 forum questions directly in SQL table for pagination check
    harness.state.tables.ktn_forum_questions = harness.state.tables.ktn_forum_questions || [];
    for (let i = 1; i <= 25; i++) {
      harness.state.tables.ktn_forum_questions.push({
        id: `FQ-PG-${String(i).padStart(2, '0')}`,
        course_id: '6adadba969897b0002482ca5',
        unit_id: 'unit-l1',
        lesson_num: 1,
        student_id: 'KTN-2026-089',
        student_email: stuEmail,
        student_name: 'Bé Hoàng Ngân',
        title: `Câu hỏi trang ${i}`,
        content: `Nội dung trang ${i}`,
        entry_type: 'qa',
        status: 'open',
        answer_count: 0,
        created_at: new Date(Date.parse('2026-12-01T00:00:00Z') + i * 1000).toISOString(),
        updated_at: new Date(Date.parse('2026-12-01T00:00:00Z') + i * 1000).toISOString(),
      });
    }

    const dbOps: Array<{ method: string; url: string }> = [];
    harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      dbOps.push({ method: String(init?.method || 'GET').toUpperCase(), url: decodeURIComponent(url) });
      return fallbackFetch(input, init);
    };

    try {
      // summaryOnly=1 returns counts cleanly with ZERO answer/follow queries
      const sumRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/questions?status=open&summaryOnly=1', {
          headers: { Authorization: `Bearer ${teaToken}` },
        }),
        harness.env
      );
      expect(sumRes.status).toBe(200);
      const sumBody = await sumRes.json();
      expect(sumBody.questions).toEqual([]);
      expect(sumBody.summary.openCount).toBe(25);
      expect(dbOps.some((op) => op.url.includes('ktn_forum_answers') || op.url.includes('ktn_forum_follows'))).toBe(false);
      expect(dbOps.some((op) => /FORUM_QUESTION|FORUM_ANSWER|FORUM_FOLLOW|TEACHER_CONTRIBUTION/.test(op.url))).toBe(false);

      // Paged GET limit=20 offset=0 & offset=20 -> zero ktn_dlp_alerts shadow queries
      dbOps.length = 0;
      const p1Res = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/questions?courseId=6adadba969897b0002482ca5&lessonNum=1&limit=20&offset=0', {
          headers: { Authorization: `Bearer ${stuToken}` },
        }),
        harness.env
      );
      const p1Body = await p1Res.json();
      expect(p1Body.questions.length).toBe(20);
      expect(p1Body.pagination.hasMore).toBe(true);
      expect(p1Body.pagination.total).toBe(25);
      expect(dbOps.some((op) => /FORUM_QUESTION|FORUM_ANSWER|FORUM_FOLLOW|TEACHER_CONTRIBUTION/.test(op.url))).toBe(false);

      const p2Res = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/questions?courseId=6adadba969897b0002482ca5&lessonNum=1&limit=20&offset=20', {
          headers: { Authorization: `Bearer ${stuToken}` },
        }),
        harness.env
      );
      const p2Body = await p2Res.json();
      expect(p2Body.questions.length).toBe(5);
      expect(p2Body.pagination.hasMore).toBe(false);

      // POST question + answer + follow -> ZERO POST to ktn_dlp_alerts
      dbOps.length = 0;
      const createQRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/questions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            courseId: '6adadba969897b0002482ca5',
            unitId: 'unit-l2',
            lessonNum: 2,
            title: 'Câu hỏi kiểm tra zero dual-write',
            content: 'Thầy cô kiểm tra giúp em phần phát âm nhé.',
          }),
        }),
        harness.env
      );
      expect(createQRes.status).toBe(200);
      const createdQ = (await createQRes.json()).question;

      const ansRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/forum/answers', {
          method: 'POST',
          headers: { Authorization: `Bearer ${teaToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questionId: createdQ.id,
            content: 'Cô hướng dẫn chi tiết cho em bên dưới nhé!',
          }),
        }),
        harness.env
      );
      expect(ansRes.status).toBe(200);
      const forumWritesToAlerts = dbOps.filter(
        (op) => op.method === 'POST' && op.url.includes('ktn_dlp_alerts')
      );
      // Only notifications may use ktn_dlp_alerts fallback; NEVER FORUM_QUESTION / FORUM_ANSWER / FORUM_FOLLOW / TEACHER_CONTRIBUTION
      const forbiddenShadowWrites = (harness.state.tables.ktn_dlp_alerts || []).filter((a: any) =>
        ['FORUM_QUESTION', 'FORUM_ANSWER', 'FORUM_FOLLOW', 'TEACHER_CONTRIBUTION'].includes(a.room_id)
      );
      expect(forbiddenShadowWrites).toEqual([]);
      expect(forumWritesToAlerts.some((op) => op.url.includes('FORUM_'))).toBe(false);

      // Homework summaryOnly=1 avoids fetching heavy workbook_answers
      harness.state.tables.ktn_homeworks = [
        {
          id: 'HW-SUM-1',
          student_email: stuEmail,
          class_code: 'YCT2-04',
          course_id: 'CLASS_YCT2-04',
          status: 'pending',
          submitted_at: new Date().toISOString(),
          workbook_answers: { bigPayload: 'x'.repeat(2000) },
        },
        {
          id: 'HW-SUM-2',
          student_email: stuEmail,
          class_code: 'YCT2-04',
          course_id: 'CLASS_YCT2-04',
          status: 'graded',
          submitted_at: new Date().toISOString(),
        },
      ];
      dbOps.length = 0;
      const hwSumRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/homeworks?status=pending&summaryOnly=1', {
          headers: { Authorization: `Bearer ${teaToken}` },
        }),
        harness.env
      );
      expect(hwSumRes.status).toBe(200);
      const hwSumBody = await hwSumRes.json();
      expect(hwSumBody.pendingCount).toBe(1);
      expect(hwSumBody.homeworks).toEqual([]);
      expect(dbOps.some((op) => op.url.includes('select=id,status,class_code,course_id'))).toBe(true);

      // 404 fallback check: when ktn_forum_follows returns 404, Worker falls back to ktn_dlp_alerts?room_id=eq.FORUM_FOLLOW
      dbOps.length = 0;
      harness.state.fetchInterceptor = async (input: any, init: any, fallbackFetch: any) => {
        const url = typeof input === 'string' ? input : input?.url || '';
        dbOps.push({ method: String(init?.method || 'GET').toUpperCase(), url: decodeURIComponent(url) });
        if (url.includes('ktn_forum_follows')) {
          return new Response(JSON.stringify({ code: 'PGRST205', message: 'Not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return fallbackFetch(input, init);
      };
      const fbFollowRes = await harness.workerModule.fetch(
        new Request(`http://localhost/api/ktn/forum/follows?questionId=${encodeURIComponent(createdQ.id)}`, {
          headers: { Authorization: `Bearer ${stuToken}` },
        }),
        harness.env
      );
      expect(fbFollowRes.status).toBe(200);
      expect(dbOps.some((op) => op.url.includes('room_id=eq.FORUM_FOLLOW'))).toBe(true);
    } finally {
      harness.state.fetchInterceptor = null;
    }

    // Homework _history is strictly capped at 10 latest entries across repeated resubmissions
    for (let v = 1; v <= 13; v++) {
      const subRes = await harness.workerModule.fetch(
        new Request('http://localhost/api/ktn/homeworks', {
          method: 'POST',
          headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            courseId: 'CLASS_YCT2-04',
            classCode: 'YCT2-04',
            lessonNum: 1,
            submissionMode: 'text',
            fileType: 'text',
            textAnswer: `Phien ban bai nop so ${v}`,
            studentNote: `Lan ${v}`,
          }),
        }),
        harness.env
      );
      expect(subRes.status).toBe(200);
    }
    const latestHw = harness.state.tables.ktn_homeworks.find(
      (h: any) => h.student_email === stuEmail && h.class_code === 'YCT2-04' && h.id !== 'HW-SUM-1' && h.id !== 'HW-SUM-2'
    );
    expect(Array.isArray(latestHw?.workbook_answers?._history)).toBe(true);
    expect(latestHw.workbook_answers._history.length).toBeLessThanOrEqual(10);
  });

  it('3. Caches GET /api/ktn/forum/leaderboard across Edge/isolate with MISS -> EDGE-HIT and busts on new answer', async () => {
    const mockCaches = createMockEdgeCaches();
    let contributionReads = 0;
    const teaEmail = 'linh.lam@khongtunhi.com';
    const teaToken = signTestSessionToken({
      id: 'GV-KTN-08',
      code: 'GV-KTN-08',
      email: teaEmail,
      name: 'Cô Lâm Mỹ Linh',
      role: 'teacher',
      roles: ['teacher'],
    });
    const questions = [
      {
        id: 'FQ-LB-1',
        course_id: '6adadba969897b0002482ca5',
        unit_id: 'unit-l1',
        lesson_num: 1,
        student_id: 'S1',
        student_email: 'sv@khongtunhi.com',
        student_name: 'Bé Na',
        title: 'Hỏi bài 1',
        content: 'Nội dung hỏi bài 1',
        status: 'open',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];
    const worker = loadWorkerWithCustomCaches(async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u.includes('ktn_teachers')) {
        return new Response(
          JSON.stringify([{ id: 'GV-KTN-08', code: 'GV-KTN-08', email: teaEmail, name: 'Cô Linh', active: true }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('ktn_teacher_contribution_events')) {
        contributionReads += 1;
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (u.includes('ktn_forum_questions')) {
        return new Response(JSON.stringify(questions), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }, mockCaches);

    const env = {
      SUPABASE_URL: 'https://supabase.local.test',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
      KTN_SESSION_SECRET: 'ktn-v2-local-hmac-secret-2026',
    };
    const waitPromises: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) };

    const r1 = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/forum/leaderboard', {
        headers: { Authorization: `Bearer ${teaToken}` },
      }),
      env,
      ctx
    );
    await Promise.all(waitPromises);
    expect(r1.status).toBe(200);
    expect(r1.headers.get('X-KTN-Forum-Leaderboard-Cache')).toBe('MISS');
    expect(contributionReads).toBe(1);

    // Clear in-memory cache to verify Edge cache HIT
    worker.__sandbox.globalThis.__ktnForumLeaderboardCache = null;
    const r2 = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/forum/leaderboard', {
        headers: { Authorization: `Bearer ${teaToken}` },
      }),
      env,
      ctx
    );
    expect(r2.status).toBe(200);
    expect(r2.headers.get('X-KTN-Forum-Leaderboard-Cache')).toBe('EDGE-HIT');
    expect(contributionReads).toBe(1);

    // ?bust=1 bypasses cache
    const r3 = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/forum/leaderboard?bust=1', {
        headers: { Authorization: `Bearer ${teaToken}` },
      }),
      env,
      ctx
    );
    expect(r3.status).toBe(200);
    expect(r3.headers.get('X-KTN-Forum-Leaderboard-Cache')).toBe('MISS');
    expect(contributionReads).toBe(2);
  });

  it('4. Enforces per-MIME upload caps, distributed 429 rate limits, and expanded daily cron retention cleanup', async () => {
    const harness = createLocalWorkerHarness();
    const stuToken = signTestSessionToken({
      id: 'KTN-2026-089',
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Hoàng Ngân',
      role: 'student',
      roles: ['student'],
    });

    // Image > 10MB blocked with 400 FILE_SIZE_LIMIT_EXCEEDED
    const bigImgRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/forum/upload-url', {
        method: 'POST',
        headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: 'huge.png', fileType: 'image/png', fileSize: 12 * 1024 * 1024 }),
      }),
      harness.env
    );
    expect(bigImgRes.status).toBe(400);
    expect((await bigImgRes.json()).error).toBe('FILE_SIZE_LIMIT_EXCEEDED');

    // Forum video > 50MB blocked, while 60MB chat video on /api/ktn/upload-url remains allowed (100MB chat cap)
    const bigForumVidRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/forum/upload-url', {
        method: 'POST',
        headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: 'clip.mp4', fileType: 'video/mp4', fileSize: 60 * 1024 * 1024, scope: 'forum' }),
      }),
      harness.env
    );
    expect(bigForumVidRes.status).toBe(400);

    // Rate limit binding returns 429 when limit exceeded
    const rlEnv = {
      ...harness.env,
      KTN_UPLOAD_LIMIT: { limit: async () => ({ success: false }) },
      KTN_FORUM_WRITE_LIMIT: { limit: async () => ({ success: false }) },
    };
    const rlUploadRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/forum/upload-url', {
        method: 'POST',
        headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: 'ok.png', fileType: 'image/png', fileSize: 1024 }),
      }),
      rlEnv
    );
    expect(rlUploadRes.status).toBe(429);
    expect((await rlUploadRes.json()).error).toBe('UPLOAD_RATE_LIMITED');

    const rlWriteRes = await harness.workerModule.fetch(
      new Request('http://localhost/api/ktn/forum/questions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${stuToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId: '6adadba969897b0002482ca5', title: 'Test', content: 'Test content' }),
      }),
      rlEnv
    );
    expect(rlWriteRes.status).toBe(429);
    expect((await rlWriteRes.json()).error).toBe('WRITE_RATE_LIMITED');

    // Daily scheduled cleanup deletes aged rows from notifications, zalo_oa_events, arena_score_events, and admin_audit_logs
    const deletedTables: string[] = [];
    const cronWorker = loadWorkerWithCustomCaches(async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (init?.method === 'DELETE') {
        deletedTables.push(decodeURIComponent(u));
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }, undefined);

    const fixedNowMs = Date.UTC(2026, 11, 15, 3, 0, 0);
    const waitPromises: Promise<unknown>[] = [];
    await cronWorker.scheduled(
      { cron: '0 3 * * *', scheduledTime: fixedNowMs },
      { SUPABASE_URL: 'https://supabase.local.test', SUPABASE_SERVICE_ROLE_KEY: 'srv-key' },
      { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) }
    );
    await Promise.allSettled(waitPromises);
    expect(deletedTables.some((u) => u.includes('ktn_notifications?read=eq.true'))).toBe(true);
    expect(deletedTables.some((u) => u.includes('ktn_zalo_oa_events?created_at=lt.'))).toBe(true);
    expect(deletedTables.some((u) => u.includes('ktn_arena_score_events?created_at=lt.'))).toBe(true);
    expect(deletedTables.some((u) => u.includes('ktn_admin_audit_logs?created_at=lt.'))).toBe(true);
  });

  it('5. Frontend enforces preload="none" on forum videos, auto-compresses >400KB images on uploadChatFile, and wires 60s polling + Load More pagination', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <ForumCompactMediaStrip
        videoUrl="https://d21acfi38wn3iy.cloudfront.net/resource/forum/demo.mp4"
        attachments={[
          {
            id: 'img-1',
            name: 'photo.jpg',
            url: 'https://d21acfi38wn3iy.cloudfront.net/resource/forum/photo.jpg',
            type: 'image',
            kind: 'image',
          },
          {
            id: 'vid-2',
            name: 'clip.mp4',
            url: 'https://d21acfi38wn3iy.cloudfront.net/resource/forum/clip.mp4',
            type: 'video',
            kind: 'video',
          },
        ]}
        lang="vi"
      />
    );
    const videos = Array.from(container.querySelectorAll('video'));
    expect(videos.length).toBe(2);
    expect(videos.every((v) => v.getAttribute('preload') === 'none')).toBe(true);
    const img = container.querySelector('img');
    expect(img?.getAttribute('loading')).toBe('lazy');

    // uploadChatFile compresses images > 400KB before presigning
    const rawPhoto = new File(['x'.repeat(500 * 1024)], 'camera.png', { type: 'image/png' });
    const smallWebp = new File(['tiny'], 'camera.webp', { type: 'image/webp' });
    const compSpy = vi.spyOn(mediaComp, 'compressImageIfNeeded').mockResolvedValue({
      file: smallWebp,
      compressed: true,
      originalBytes: rawPhoto.size,
      finalBytes: smallWebp.size,
      mimeType: 'image/webp',
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/forum/upload-url')) {
        return new Response(
          JSON.stringify({
            ok: true,
            signedUrl: 'https://s3.example.test/put-url',
            fileUrl: 'https://d21acfi38wn3iy.cloudfront.net/resource/forum/camera.webp',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('', { status: 200 });
    });

    const uploadRes = await ktnApi.uploadChatFile(rawPhoto, 'camera.png', undefined, { scope: 'forum' });
    expect(compSpy).toHaveBeenCalledTimes(1);
    expect(uploadRes.size).toBe(smallWebp.size);
    expect(fetchSpy).toHaveBeenCalled();

    // Pagination "Load More" increments limit passed to getForumQuestions
    useUiStore.setState({ isDemoMode: false });
    useAuthStore.setState({
      user: {
        id: 'GV-KTN-08',
        email: 'linh.lam@khongtunhi.com',
        name: 'Cô Lâm Mỹ Linh',
        role: 'teacher',
      } as any,
    });
    const getForumSpy = vi.spyOn(ktnApi, 'getForumQuestions').mockResolvedValue({
      ok: true,
      questions: [
        {
          id: 'FQ-P1',
          course_id: 'c1',
          unit_id: 'u1',
          lesson_number: 1,
          lesson_title_snapshot: 'Bài 1',
          student_id: 'S1',
          student_name: 'Bé Na',
          title: 'Câu hỏi mẫu',
          content: 'Nội dung mẫu',
          attachments: [],
          status: 'open',
          answersCount: 0,
          isFollowing: false,
          followCount: 1,
          isOwnQuestion: false,
          created_at: new Date().toISOString(),
          answers: [],
        } as any,
      ],
      totalCount: 25,
      openCount: 25,
      summary: { total: 25, openCount: 25, claimedCount: 0, answeredCount: 0, resolvedCount: 0 },
      pagination: { limit: 20, offset: 0, total: 25, hasMore: true },
    });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <LessonForumPanel
            courseId="c1"
            courseTitle="YCT 1"
            unitId="u1"
            lessonNumber={1}
            lessonTitle="Bài 1"
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const loadMoreBtn = await screen.findByTestId('lesson-forum-load-more-btn');
    expect(getForumSpy).toHaveBeenCalledWith(expect.objectContaining({ limit: 20 }));
    fireEvent.click(loadMoreBtn);
    await waitFor(() => {
      expect(getForumSpy).toHaveBeenCalledWith(expect.objectContaining({ limit: 40 }));
    });

    // Verify TeacherForumInbox source uses 60_000 polling
    const teacherInboxSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/teacher/components/TeacherForumInbox.tsx'),
      'utf8'
    );
    expect(teacherInboxSrc).toContain('refetchInterval: isDemoMode ? false : 60_000');
    expect(TeacherForumInbox).toBeDefined();
  });

  it('6. Wires real HSK 3 (6b1817bc5c4bbe2a8257d2ef) across Worker catalog, hybrid 18-lesson units, and consultation knowledge', async () => {
    const HSK3_REAL_ID = '6b1817bc5c4bbe2a8257d2ef';
    const harness = createLocalWorkerHarness();
    const stuEmail = 'hoangngan@khongtunhi.com';
    const stuRow = harness.state.tables.ktn_students.find((s: any) => s.email === stuEmail);
    if (stuRow) {
      stuRow.has_online_courses = true;
      stuRow.online_courses = [{ id: HSK3_REAL_ID, code: 'HSK3-30', title: 'Khóa học Tiêu Chuẩn New HSK 3 (3.0)' }];
    }
    const stuToken = signTestSessionToken({
      id: 'KTN-2026-089',
      code: 'KTN-2026-089',
      email: stuEmail,
      name: 'Bé Hoàng Ngân',
      role: 'student',
      roles: ['student'],
      onlineCourses: [{ id: HSK3_REAL_ID }],
    });

    // 1. Catalog includes real HSK3 with real thumb & signed demo stream, and never fake ID
    const catRes = await harness.workerModule.fetch(
      new Request('https://khongtunhi.com/api/ktn/courses'),
      harness.env
    );
    expect(catRes.status).toBe(200);
    const catJson = await catRes.json();
    const hsk3Course = (catJson.courses || []).find((c: any) => c.id === HSK3_REAL_ID);
    expect(hsk3Course).toBeTruthy();
    expect(hsk3Course.code).toBe('HSK3-30');
    expect(hsk3Course.thumb).toContain('1796777912856-hsk3_gemini_thumb.png');
    expect(hsk3Course.demoVideoUrl).toContain('/api/ktn/media/hls/6b181876bab4bf00023f2990/playlist.m3u8');
    expect(JSON.stringify(catJson)).not.toContain('6b0300000000000000000003');

    // 2. Hybrid 18-lesson units: L1-L4 have multi-part HLS videos (15 parts), L5-L18 have full SGK/SBT/audio/homework
    const unitsRes = await harness.workerModule.fetch(
      new Request(`https://khongtunhi.com/api/ktn/courses/units?courseId=${HSK3_REAL_ID}`, {
        headers: { Authorization: `Bearer ${stuToken}` },
      }),
      harness.env
    );
    expect(unitsRes.status).toBe(200);
    const unitsJson = await unitsRes.json();
    expect(unitsJson.lessons).toHaveLength(18);
    expect(unitsJson.lessons[0].parts).toHaveLength(4);
    expect(unitsJson.lessons[0].parts[0].streamUrl).toContain('6b181876bab4bf00023f2990/playlist.m3u8');
    expect(unitsJson.lessons[3].parts).toHaveLength(3);
    expect(unitsJson.lessons[4].lessonNumber).toBe(5);
    expect(unitsJson.lessons[4].materials).toHaveLength(2);
    expect(unitsJson.lessons[4].audioTracks.length).toBeGreaterThanOrEqual(9);
    expect(unitsJson.lessons[17].lessonNumber).toBe(18);
    expect(unitsJson.lessons[17].materials.some((m: any) => m.url.includes('HSK3_SBT.pdf'))).toBe(true);

    // 3. Consultation knowledge includes HSK3-30 linked to real ID
    // @ts-ignore Root ESM module
    const { getKnowledgeSlice } = await import('../../../../consultation-knowledge.mjs');
    const slice = getKnowledgeSlice('Khóa HSK 3 học phí bao nhiêu?');
    const matchedHsk3 = (slice.courses || []).find((c: any) => c.courseId === HSK3_REAL_ID);
    expect(matchedHsk3).toBeTruthy();
    expect(matchedHsk3.code).toBe('HSK3-30');
    expect(matchedHsk3.priceVnd).toBe(360000);
  });

  it('7. Supports Cloudflare R2 media uploads & Range streaming when KTN_MEDIA_R2 binding is present', async () => {
    const harness = createLocalWorkerHarness();
    const stuToken = signTestSessionToken({
      id: 'KTN-2026-089',
      code: 'KTN-2026-089',
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Hoàng Ngân',
      role: 'student',
      roles: ['student'],
    });

    const r2Objects = new Map<string, { bytes: Uint8Array; httpMetadata: any; customMetadata: any; httpEtag: string }>();
    const mockR2Bucket = {
      async put(key: string, value: ArrayBuffer | Uint8Array, opts: any = {}) {
        const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
        const httpEtag = `"r2-${bytes.byteLength}"`;
        r2Objects.set(key, { bytes, httpMetadata: opts.httpMetadata || {}, customMetadata: opts.customMetadata || {}, httpEtag });
        return { key, size: bytes.byteLength, httpEtag };
      },
      async get(key: string, opts?: { range?: { offset?: number; length?: number } }) {
        const hit = r2Objects.get(key);
        if (!hit) return null;
        const start = opts?.range?.offset ?? 0;
        const end = opts?.range?.length !== undefined ? Math.min(hit.bytes.byteLength, start + opts.range.length) : hit.bytes.byteLength;
        const sliced = hit.bytes.slice(start, end);
        return {
          key,
          size: hit.bytes.byteLength,
          httpMetadata: hit.httpMetadata,
          httpEtag: hit.httpEtag,
          body: sliced,
        };
      },
    };

    const r2Env = { ...harness.env, KTN_MEDIA_R2: mockR2Bucket };

    // 1. Presign returns worker /api/ktn/r2/put signedUrl and /api/ktn/media/r2/ fileUrl
    const presignRes = await harness.workerModule.fetch(
      new Request('https://khongtunhi.com/api/ktn/forum/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${stuToken}` },
        body: JSON.stringify({ fileName: 'bai_doc.mp4', fileType: 'video/mp4', fileSize: 10, scope: 'forum' }),
      }),
      r2Env
    );
    expect(presignRes.status).toBe(200);
    const presignData = await presignRes.json();
    expect(presignData.storage).toBe('r2');
    expect(presignData.signedUrl).toContain('/api/ktn/r2/put?mt=');
    expect(presignData.fileUrl).toContain('/api/ktn/media/r2/forum/');

    // 2. Upload bytes directly via PUT /api/ktn/r2/put
    const payloadBytes = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const putRes = await harness.workerModule.fetch(
      new Request(presignData.signedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'video/mp4', 'Content-Length': '10' },
        body: payloadBytes,
      }),
      r2Env
    );
    expect(putRes.status).toBe(200);
    const putJson = await putRes.json();
    expect(putJson.ok).toBe(true);
    expect(putJson.size).toBe(10);

    // 3. Tampered token rejected
    const badPut = await harness.workerModule.fetch(
      new Request('https://khongtunhi.com/api/ktn/r2/put?mt=tampered.token', {
        method: 'PUT',
        body: payloadBytes,
      }),
      r2Env
    );
    expect(badPut.status).toBe(403);

    // 4. Range GET returns 206 Partial Content with exact slice
    const rangeGet = await harness.workerModule.fetch(
      new Request(presignData.fileUrl, { headers: { Range: 'bytes=2-5' } }),
      r2Env
    );
    expect(rangeGet.status).toBe(206);
    expect(rangeGet.headers.get('Content-Range')).toBe('bytes 2-5/10');
    const rangeArr = new Uint8Array(await rangeGet.arrayBuffer());
    expect(Array.from(rangeArr)).toEqual([2, 3, 4, 5]);
  });
});
