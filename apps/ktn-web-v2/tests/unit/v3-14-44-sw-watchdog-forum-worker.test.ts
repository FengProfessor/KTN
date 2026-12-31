// @vitest-environment node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  handleWatchdogRequest,
  saveWatchdogConfig,
  // @ts-ignore Watchdog worker ESM module
} from '../../../../watchdog-worker.mjs';

const KTN_ORIGIN = 'https://khongtunhi.com';
const SB_ORIGIN = 'https://ktn-v31444-worker-test.supabase.co';
const SESSION_SECRET = 'ktn-v31444-session-secret-2026';
const HSK1_COURSE_ID = '6adadba969897b0002482ca5';

const JARGON_FORBIDDEN_RE = /\b(?:webhook|crm|lms|sku|json|http|web\s*push|api)\b|-test\b/i;

function stripHtmlTags(raw: string): string {
  return String(raw || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function signJwt(payload: Record<string, unknown>, secret = SESSION_SECRET): string {
  const nowMs = Date.now();
  const bodyB64 = Buffer.from(
    JSON.stringify({
      ...payload,
      jti: `sess_${nowMs}_${Math.random().toString(36).slice(2, 10)}`,
      authTime: nowMs,
      iat: nowMs,
      exp: nowMs + 3600_000,
    }),
    'utf8'
  ).toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', secret)
    .update(bodyB64)
    .digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

function loadWorkerWithCaches(fetchImpl: typeof fetch, cachesImpl: unknown) {
  const rootDir = path.resolve(__dirname, '../../../..');
  const workerPath = path.join(rootDir, 'cloudflare-worker-sw-proxy.js');
  let source = fs.readFileSync(workerPath, 'utf8');
  source = source.replace(/export\s+default\s+\{/, 'module.exports = {');
  source = source.replace(
    /\bimport\s*\(\s*(['"]\.\/[^'"]+\.m?js['"])\s*\)/g,
    '__ktnDynamicImport($1)'
  );
  const moduleObj = { exports: {} as Record<string, unknown> };
  const sandbox: Record<string, unknown> = {
    module: moduleObj,
    exports: moduleObj.exports,
    fetch: fetchImpl,
    caches: cachesImpl,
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
    __ktnDynamicImport: (specifier: string) =>
      import(pathToFileURL(path.resolve(rootDir, specifier)).href),
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'cloudflare-worker-sw-proxy.js' });
  return {
    worker: moduleObj.exports as { fetch: (req: Request, env: unknown, ctx: unknown) => Promise<Response> },
    sandbox,
  };
}

function createForumSupabaseWorld() {
  const tables: Record<string, Array<Record<string, unknown>>> = {
    ktn_students: [
      {
        code: 'KTN-V31444-HS1',
        email: 'hs1.v31444@khongtunhi.com',
        name: 'Bé Test v31444',
        account_status: 'active',
        has_online_courses: true,
        online_courses: [
          {
            id: HSK1_COURSE_ID,
            code: 'HSK1-30',
            title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
          },
        ],
      },
    ],
    ktn_teachers: [
      {
        code: 'GV-V31444-01',
        email: 'gv1.v31444@khongtunhi.com',
        name: 'Cô Test Một',
        active: true,
        status: 'active',
        assigned_classes: [],
        assigned_courses: [HSK1_COURSE_ID],
        aliases: [],
      },
    ],
    ktn_courses: [
      {
        course_id: HSK1_COURSE_ID,
        title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
        active: true,
      },
    ],
    ktn_homeworks: [],
    ktn_forum_questions: [],
    ktn_forum_answers: [],
    ktn_forum_follows: [],
    ktn_teacher_contribution_events: [],
    ktn_forum_competition_periods: [],
    ktn_dlp_alerts: [],
    ktn_notifications: [],
    ktn_push_subscriptions: [],
  };

  const matches = (row: Record<string, unknown>, params: URLSearchParams) => {
    for (const [k, raw] of params.entries()) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) continue;
      if (k === 'or') continue;
      if (raw.startsWith('eq.')) {
        if (String(row[k] ?? '') !== raw.slice(3)) return false;
      } else if (raw.startsWith('neq.')) {
        if (String(row[k] ?? '') === raw.slice(4)) return false;
      } else if (raw.startsWith('in.(') && raw.endsWith(')')) {
        const items = raw
          .slice(4, -1)
          .split(',')
          .map((s) => s.replace(/^"|"$/g, ''));
        if (!items.includes(String(row[k] ?? ''))) return false;
      } else if (raw.startsWith('gte.')) {
        if (String(row[k] ?? '') < raw.slice(4)) return false;
      } else if (raw.startsWith('is.')) {
        const target = raw.slice(3);
        if (target === 'null' && row[k] !== null && row[k] !== undefined) return false;
        if (target === 'true' && row[k] !== true) return false;
        if (target === 'false' && row[k] !== false) return false;
      }
    }
    return true;
  };

  const keyForTable = (table: string) => {
    if (table === 'ktn_teacher_contribution_events') return 'event_id';
    if (table === 'ktn_forum_competition_periods') return 'month_key';
    if (table === 'ktn_courses') return 'course_id';
    if (table === 'ktn_students' || table === 'ktn_teachers') return 'email';
    return 'id';
  };

  const fetchImpl: typeof fetch = async (input, init) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const u = new URL(urlStr);

    if (u.origin === SB_ORIGIN && u.pathname.startsWith('/rest/v1/')) {
      const table = u.pathname.slice('/rest/v1/'.length);
      const rows = tables[table] || (tables[table] = []);
      if (method === 'GET') {
        let out = rows.filter((r) => matches(r, u.searchParams));
        const limit = Number(u.searchParams.get('limit') || 0);
        if (limit > 0) out = out.slice(0, limit);
        return new Response(JSON.stringify(out), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'POST') {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const items = Array.isArray(body) ? body : [body];
        const pk = u.searchParams.get('on_conflict') || keyForTable(table);
        const saved: Array<Record<string, unknown>> = [];
        for (const item of items) {
          const idx = rows.findIndex(
            (r) => item[pk] !== undefined && String(r[pk]) === String(item[pk])
          );
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...item };
            saved.push(rows[idx]);
          } else {
            const copy = { ...item };
            rows.push(copy);
            saved.push(copy);
          }
        }
        return new Response(JSON.stringify(saved), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'PATCH') {
        const patch = init?.body ? JSON.parse(String(init.body)) : {};
        const updated: Array<Record<string, unknown>> = [];
        for (let i = 0; i < rows.length; i += 1) {
          if (matches(rows[i], u.searchParams)) {
            rows[i] = { ...rows[i], ...patch };
            updated.push(rows[i]);
          }
        }
        return new Response(JSON.stringify(updated), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'DELETE') {
        tables[table] = rows.filter((r) => !matches(r, u.searchParams));
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  return { tables, fetchImpl };
}

function createWatchdogTestHarness(options: {
  checkRuns?: Array<{ name: string; status: string; conclusion: string | null }>;
} = {}) {
  const rows = new Map<string, Record<string, unknown>>();
  const tgCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const githubDispatches: Array<{ url: string; body: Record<string, unknown> }> = [];
  let nowMs = Date.UTC(2026, 11, 31, 2, 0, 0);

  const env = {
    KTN_SESSION_SECRET: 'test-watchdog-secret-key-2026-abcdef123456',
    KTN_CONSULTATION_PUBLIC_URL: KTN_ORIGIN,
  };

  const jsonResponse = (data: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
    });

  const supabaseRequest = async (_env: unknown, path: string, opts: { method?: string; body?: Record<string, unknown> } = {}) => {
    const cleanPath = String(path || '');
    const method = String(opts?.method || 'GET').toUpperCase();

    if (cleanPath.startsWith('ktn_dlp_alerts')) {
      if (method === 'POST') {
        const row = opts.body || {};
        rows.set(String(row.id), { ...row });
        return { ok: true, status: 201, data: [row] };
      }
      if (method === 'PATCH') {
        const idMatch = cleanPath.match(/[?&]id=eq\.([^&]+)/);
        const targetId = idMatch ? decodeURIComponent(idMatch[1]) : '';
        const existing = rows.get(targetId);
        if (existing) {
          Object.assign(existing, opts.body || {});
          rows.set(targetId, existing);
        }
        return { ok: true, status: 200, data: [] };
      }
      if (method === 'GET') {
        const idMatch = cleanPath.match(/[?&]id=eq\.([^&]+)/);
        const roomMatch = cleanPath.match(/[?&]room_id=eq\.([^&]+)/);
        let list = Array.from(rows.values());
        if (idMatch) {
          const targetId = decodeURIComponent(idMatch[1]);
          list = list.filter((r) => r.id === targetId);
        }
        if (roomMatch) {
          const targetRoom = decodeURIComponent(roomMatch[1]);
          list = list.filter((r) => r.room_id === targetRoom);
        }
        list.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
        return { ok: true, status: 200, data: list };
      }
    }
    return { ok: true, status: 200, data: [] };
  };

  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const bodyObj = init?.body ? JSON.parse(String(init.body)) : {};

    if (urlStr.includes('api.telegram.org')) {
      tgCalls.push({ url: urlStr, body: bodyObj });
      return new Response(JSON.stringify({ ok: true, result: { message_id: tgCalls.length } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (urlStr.includes('/check-runs')) {
      const checkRuns = options.checkRuns ?? [
        { name: 'Worker Syntax, SW Parity & PII/Secret Gate', status: 'completed', conclusion: 'success' },
        { name: 'Web V2 Typecheck, Unit CI, Bundle Budget (<500 KiB) & Dry-Run', status: 'completed', conclusion: 'success' },
        { name: 'Flashcards & Offline PGlite Migration Gate', status: 'completed', conclusion: 'success' },
        { name: 'Watchdog 1-Tap & Auto-Release Trigger', status: 'in_progress', conclusion: null },
      ];
      return new Response(JSON.stringify({ total_count: checkRuns.length, check_runs: checkRuns }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (urlStr.includes('/actions/workflows/') && urlStr.endsWith('/dispatches')) {
      githubDispatches.push({ url: urlStr, body: bodyObj });
      return new Response(null, { status: 204 });
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const deps = {
    nowMs: () => nowMs,
    fetch: fetchImpl,
    jsonResponse,
    supabaseRequest,
    verifyOwnerInitialPasscode: async () => true,
  };

  const ctx = {
    waitUntil() {},
    passThroughOnException() {},
  };

  return {
    env,
    deps,
    ctx,
    tgCalls,
    githubDispatches,
    advanceClock(deltaMs: number) {
      nowMs += deltaMs;
    },
  };
}

describe('v3.14.44 Worker SW parity, Forum weekly cache (L-017) & Watchdog auto-deploy queue', () => {
  it('1. serves /sw.js from Worker with class_close_requested, role-aware closeRequest, and schedule_changed routing', async () => {
    const { worker } = loadWorkerWithCaches(async () => new Response('{}', { status: 200 }), undefined);
    const env = {
      KTN_SESSION_SECRET: SESSION_SECRET,
      SUPABASE_URL: SB_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-v31444',
    };
    const res = await worker.fetch(new Request(`${KTN_ORIGIN}/sw.js`), env, { waitUntil() {} });
    expect(res.status).toBe(200);
    const swText = await res.text();

    const listeners: Record<string, Array<(ev: unknown) => void>> = {};
    const openedUrls: string[] = [];
    const selfMock = {
      location: { origin: KTN_ORIGIN },
      addEventListener(type: string, fn: (ev: unknown) => void) {
        (listeners[type] || (listeners[type] = [])).push(fn);
      },
      skipWaiting() {},
      clients: {
        claim: async () => {},
        matchAll: async () => [],
        openWindow: async (url: string) => {
          openedUrls.push(url);
          return null;
        },
      },
      registration: {
        showNotification: async () => {},
        pushManager: null,
      },
    };

    new Function('self', 'caches', 'fetch', 'URL', 'atob', 'btoa', swText)(
      selfMock,
      undefined,
      async () => new Response('{}', { status: 200 }),
      URL,
      atob,
      btoa
    );

    const clickHandlers = listeners.notificationclick || [];
    expect(clickHandlers.length).toBeGreaterThan(0);

    const triggerClick = async (data: Record<string, unknown>) => {
      const waits: Promise<unknown>[] = [];
      clickHandlers[0]({
        notification: { data, close() {} },
        waitUntil(p: Promise<unknown>) {
          waits.push(Promise.resolve(p));
        },
      });
      await Promise.all(waits);
      return openedUrls[openedUrls.length - 1] || '';
    };

    const adminCloseUrl = await triggerClick({
      type: 'class_close_requested',
      classCode: 'HSK1-01',
      recipientRole: 'admin',
    });
    expect(adminCloseUrl).toContain('/admin/classes?closeRequest=HSK1-01');

    const teacherCloseUrl = await triggerClick({
      type: 'class_close_requested',
      classCode: 'HSK1-01',
      recipientRole: 'teacher',
    });
    expect(teacherCloseUrl).toContain('/teacher?class=HSK1-01');

    const teacherScheduleUrl = await triggerClick({
      type: 'schedule_changed',
      classCode: 'HSK1-02',
      recipientRole: 'teacher',
    });
    expect(teacherScheduleUrl).toContain('/teacher?class=HSK1-02');

    const approvedUrl = await triggerClick({
      type: 'class_close_approved',
      classCode: 'HSK1-03',
      recipientRole: 'teacher',
    });
    expect(approvedUrl).toContain('/teacher?class=HSK1-03');
  });

  it('2. invalidates weekly forum leaderboard edge-cache key (week/<month>-W<weekStart>) on homework grade (L-017)', async () => {
    const cacheStore = new Map<string, Response>();
    const deletedKeys: string[] = [];
    const originalCaches = (globalThis as { caches?: unknown }).caches;
    const mockCaches = {
      default: {
        async match(req: Request | string) {
          const k = typeof req === 'string' ? req : req.url;
          const found = cacheStore.get(k);
          return found ? found.clone() : undefined;
        },
        async put(req: Request | string, resp: Response) {
          const k = typeof req === 'string' ? req : req.url;
          cacheStore.set(k, resp.clone());
        },
        async delete(req: Request | string) {
          const k = typeof req === 'string' ? req : req.url;
          deletedKeys.push(k);
          return cacheStore.delete(k);
        },
      },
    };
    (globalThis as { caches?: unknown }).caches = mockCaches;

    try {
      const world = createForumSupabaseWorld();
      const nowIso = new Date().toISOString();
      const hwId = `HW-hs1.v31444@khongtunhi.com-${HSK1_COURSE_ID}-L1`;
      const fqId = 'FQ-HW-V31444-L1';

      world.tables.ktn_homeworks.push({
        id: hwId,
        student_code: 'KTN-V31444-HS1',
        student_email: 'hs1.v31444@khongtunhi.com',
        student_name: 'Bé Test v31444',
        course_id: HSK1_COURSE_ID,
        lesson_num: 1,
        lesson_title: 'Bài 1: Xin chào',
        file_url: '',
        file_type: 'text',
        status: 'pending',
        workbook_answers: { _forumQuestionId: fqId, textAnswer: 'Nộp bài 1' },
        submitted_at: nowIso,
      });
      world.tables.ktn_forum_questions.push({
        id: fqId,
        course_id: HSK1_COURSE_ID,
        lesson_num: 1,
        lesson_title_snapshot: 'Bài 1: Xin chào',
        student_email: 'hs1.v31444@khongtunhi.com',
        student_name: 'Bé Test v31444',
        title: '[Chấm bài tập] Bài 1',
        content: 'Nhờ cô chấm bài 1',
        status: 'open',
        entry_type: 'homework_submission',
        homework_id: hwId,
        homework_status: 'pending',
        answer_count: 0,
        created_at: nowIso,
        updated_at: nowIso,
      });

      const { worker, sandbox } = loadWorkerWithCaches(world.fetchImpl, mockCaches);
      const env = {
        KTN_SESSION_SECRET: SESSION_SECRET,
        SUPABASE_URL: SB_ORIGIN,
        SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-v31444',
      };
      const gv1Token = signJwt({
        email: 'gv1.v31444@khongtunhi.com',
        name: 'Cô Test Một',
        code: 'GV-V31444-01',
        role: 'teacher',
        assignedCourses: [HSK1_COURSE_ID],
      });
      const pendingWaitUntils: Promise<unknown>[] = [];
      const ctx = {
        waitUntil(p: Promise<unknown>) {
          pendingWaitUntils.push(Promise.resolve(p));
        },
      };

      const lbReq = () =>
        new Request(`${KTN_ORIGIN}/api/ktn/forum/leaderboard?period=week`, {
          headers: {
            Authorization: `Bearer ${gv1Token}`,
            'X-KTN-Enable-Leaderboard-Cache': '1',
          },
        });

      const lbRes1 = await worker.fetch(lbReq(), env, ctx);
      expect(lbRes1.status).toBe(200);
      expect(lbRes1.headers.get('X-KTN-Forum-Leaderboard-Cache')).toBe('MISS');
      const lb1 = await lbRes1.json();
      expect(lb1.leaderboard?.find((r: { teacherCode?: string; totalPoints?: number }) => r.teacherCode === 'GV-V31444-01')?.totalPoints ?? 0).toBe(0);

      await Promise.all(pendingWaitUntils.splice(0));
      const weekKeys = Array.from(cacheStore.keys()).filter((k) => k.includes('/forum-leaderboard/v1/week/'));
      expect(weekKeys.length).toBe(1);
      expect(weekKeys[0]).toMatch(/-W\d{4}-\d{2}-\d{2}$/);

      // Second read hits edge cache (clear in-memory isolate Map first to prove Edge Cache is hit)
      const lbMemCache = sandbox.__ktnForumLeaderboardCache;
      if (lbMemCache instanceof Map) {
        lbMemCache.clear();
      }
      const lbRes2 = await worker.fetch(lbReq(), env, ctx);
      expect(lbRes2.status).toBe(200);
      expect(lbRes2.headers.get('X-KTN-Forum-Leaderboard-Cache')).toBe('EDGE-HIT');

      // Grading homework triggers invalidateForumLeaderboardCache
      const gradeRes = await worker.fetch(
        new Request(`${KTN_ORIGIN}/api/ktn/homeworks/grade`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gv1Token}` },
          body: JSON.stringify({
            id: hwId,
            score: 10,
            status: 'graded',
            teacherFeedback: 'Rất tốt!',
            skipIzTeachSync: true,
          }),
        }),
        env,
        ctx
      );
      expect(gradeRes.status).toBe(200);
      await Promise.all(pendingWaitUntils.splice(0));

      expect(deletedKeys).toContain(weekKeys[0]);
      expect(cacheStore.has(weekKeys[0])).toBe(false);

      const lbRes3 = await worker.fetch(lbReq(), env, ctx);
      expect(lbRes3.status).toBe(200);
      expect(lbRes3.headers.get('X-KTN-Forum-Leaderboard-Cache')).toBe('MISS');
      const lb3 = await lbRes3.json();
      const gv1Row = lb3.leaderboard?.find((r: { teacherCode?: string; totalPoints?: number }) => r.teacherCode === 'GV-V31444-01');
      expect(gv1Row?.totalPoints).toBeGreaterThanOrEqual(5);
    } finally {
      (globalThis as { caches?: unknown }).caches = originalCaches;
    }
  });

  it('3. skips docs-only & accented manifest commits, queues concurrent main deploys, and auto-drains next non-SQL job on deployed callback', async () => {
    const h = createWatchdogTestHarness();
    await saveWatchdogConfig(h.env, h.deps, {
      autofixSecret: 'top-secret-autofix-2026',
      githubPat: 'ghp_mockPatToken123456',
      githubRepo: 'FengProfessor/KTN',
      githubWorkflow: 'watchdog-autofix.yml',
      botToken: '123456:MOCK_BOT',
      ownerChatId: '99887766',
      autoDeployOnMainCi: true,
      lastDeployedSha: '0000111122223333444455556666777788889999',
    });

    const postCi = (body: Record<string, unknown>) =>
      handleWatchdogRequest(
        new Request(`${KTN_ORIGIN}/api/ktn/watchdog/ci-release-ready`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Watchdog-Autofix-Secret': 'top-secret-autofix-2026',
          },
          body: JSON.stringify(body),
        }),
        h.env,
        h.ctx,
        h.deps
      );

    // a) Docs/skill-only commit is skipped cleanly
    const docsRes = await postCi({
      branch: 'main',
      sha: '1111aaaa2222bbbb3333cccc4444dddd5555eeee',
      commitTitle: 'chore(learn): cap nhat skill du-an-ktn va bai hoc L-018',
      changedFiles: ['.agents/skills/du-an-ktn/SKILL.md', 'docs/lessons.md'],
      ciPassed: true,
    });
    expect((await docsRes.json()).skipped).toBe('DOCS_OR_SKILL_ONLY');
    expect(h.githubDispatches.length).toBe(0);

    // b) Accented Vietnamese manifest chore is skipped cleanly
    const accentedManifestRes = await postCi({
      branch: 'main',
      sha: '2222aaaa3333bbbb4444cccc5555dddd6666eeee',
      commitTitle: 'chore(release): cập nhật manifest phát hành live v3.14.44',
      changedFiles: ['cloudflare-worker-sw-proxy.js'],
      ciPassed: true,
    });
    expect((await accentedManifestRes.json()).skipped).toBe('MANIFEST_OR_RELEASE_CHORE_ONLY');
    expect(h.githubDispatches.length).toBe(0);

    // c) Commit A starts auto-deploy
    const shaA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const resA = await postCi({
      branch: 'main',
      sha: shaA,
      commitTitle: 'fix(sw): dong bo service worker',
      changedFiles: ['cloudflare-worker-sw-proxy.js'],
      ciPassed: true,
    });
    const jsonA = await resA.json();
    expect(jsonA.mode).toBe('auto_deploy_dispatched');
    expect(h.githubDispatches.length).toBe(1);

    // d) Commit B arrives while A is in flight -> queued for auto-deploy
    h.advanceClock(1000);
    const shaB = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    const resB = await postCi({
      branch: 'main',
      sha: shaB,
      commitTitle: 'fix(i18n): dong bo bundle song ngu',
      changedFiles: ['public-i18n-bundle.mjs'],
      ciPassed: true,
    });
    const jsonB = await resB.json();
    expect(jsonB.mode).toBe('queued_behind_active_deploy');
    expect(jsonB.job?.queuedForAutoDeploy).toBe(true);
    expect(h.githubDispatches.length).toBe(1);

    // e) Commit C with SQL migration arrives while A is in flight -> paused (NOT queued)
    h.advanceClock(1000);
    const shaC = 'cccccccccccccccccccccccccccccccccccccccc';
    const resC = await postCi({
      branch: 'main',
      sha: shaC,
      commitTitle: 'feat(db): them cot moi',
      changedFiles: ['supabase/migrations/20261231_test.sql', 'cloudflare-worker-sw-proxy.js'],
      ciPassed: true,
    });
    const jsonC = await resC.json();
    expect(jsonC.mode).toBe('paused_for_sql_migration');
    expect(jsonC.job?.queuedForAutoDeploy).toBe(false);

    // f) Commit A completes -> Watchdog automatically drains and dispatches Commit B (not C)
    h.advanceClock(5000);
    const cbRes = await handleWatchdogRequest(
      new Request(`${KTN_ORIGIN}/api/ktn/watchdog/autofix-callback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Watchdog-Autofix-Secret': 'top-secret-autofix-2026',
        },
        body: JSON.stringify({
          jobId: jsonA.jobId,
          event: 'deployed',
          deployedCommit: shaA,
        }),
      }),
      h.env,
      h.ctx,
      h.deps
    );
    const cbJson = await cbRes.json();
    expect(cbRes.status).toBe(200);
    expect(cbJson.drainedNextJobId).toBe(jsonB.jobId);
    expect(h.githubDispatches.length).toBe(2);
    expect(h.githubDispatches[1].body).toEqual({
      ref: 'main',
      inputs: { mode: 'deploy', job_id: jsonB.jobId },
    });

    const drainTgText = stripHtmlTags(String(h.tgCalls[h.tgCalls.length - 1]?.body?.text || ''));
    expect(drainTgText).toContain('NỐI TIẾP');
    expect(drainTgText).not.toMatch(JARGON_FORBIDDEN_RE);
  });
});
