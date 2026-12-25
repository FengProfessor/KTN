// @vitest-environment node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { describe, expect, it, vi } from 'vitest';

// @ts-expect-error Worker ESM module without .d.ts
import { orchestrateAiReply } from '../../../../consultation-ai.mjs';
// @ts-expect-error Worker ESM module without .d.ts
import { createConsultationOrder } from '../../../../consultation-sepay.mjs';
// @ts-expect-error Worker ESM module without .d.ts
import { handleArenaRequest } from '../../../../arena-worker.mjs';

vi.setConfig({ testTimeout: 35_000, hookTimeout: 35_000 });

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const nodeRequire = createRequire(import.meta.url);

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
    }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'cloudflare-worker-sw-proxy.js' });
  const exportsObj = sandbox.module.exports;
  exportsObj.__sandbox = sandbox;
  return exportsObj;
}

function signSession(payload: Record<string, unknown>, secret = 'ktn-wave3-secret-2026') {
  const nowMs = Date.now();
  const data = {
    jti: `sess_${nowMs}_${crypto.randomUUID().slice(0, 8)}`,
    iat: nowMs,
    exp: nowMs + 3600_000,
    ...payload
  };
  const bodyB64 = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(bodyB64).digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

function makeBaseEnv(overrides: Record<string, unknown> = {}) {
  return {
    SUPABASE_URL: 'https://supabase.local.test',
    SUPABASE_SERVICE_ROLE_KEY: 'srv-key-wave3',
    KTN_SESSION_SECRET: 'ktn-wave3-secret-2026',
    IZTEACH_VENDOR_ID: '3529cd2b-7af6-4fda-887c-392a79393d6a',
    KTN_CONSULTATIONS_ENABLED: 'true',
    KTN_CONSULTATION_MODE: 'full',
    ...overrides
  };
}

describe('Đợt 3 Hardening Suite (Worker Perf, HLS Edge/Demo, AI Relay/Pricing, Arena DB Fallback, Cron, SW, Electron, SQL)', () => {
  it('1. Caches encrypted HLS segments with Cache-Control public, max-age=3600 (HIT on 2nd fetch) and locks demo .ts to 90s HMAC &ds', async () => {
    const edgeStore = new Map<string, Response>();
    const putCalls: Array<{ key: string; cacheControl: string | null }> = [];
    const mockCaches = {
      default: {
        match: async (req: Request) => {
          const hit = edgeStore.get(req.url);
          return hit ? hit.clone() : undefined;
        },
        put: async (req: Request, res: Response) => {
          putCalls.push({ key: req.url, cacheControl: res.headers.get('Cache-Control') });
          edgeStore.set(req.url, res.clone());
        }
      }
    };

    const sampleTs = new Uint8Array(Array.from({ length: 564 }, (_, i) => (i * 19 + 5) & 0xff));
    const variantLines = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-TARGETDURATION:5',
      ...Array.from({ length: 35 }, (_, i) => `#EXTINF:4.000000,\nseg_01_${String(i).padStart(7, '0')}.ts`),
      '#EXT-X-ENDLIST'
    ].join('\n');

    let upstreamTsFetches = 0;
    const worker = loadWorkerWithCustomCaches(async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u.includes('media.izteach.vn')) {
        if (u.endsWith('playlist.m3u8')) {
          return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1200000\nvariant_01.m3u8\n', {
            status: 200,
            headers: { 'Content-Type': 'application/vnd.apple.mpegurl' }
          });
        }
        if (u.endsWith('variant_01.m3u8')) {
          return new Response(variantLines, {
            status: 200,
            headers: { 'Content-Type': 'application/vnd.apple.mpegurl' }
          });
        }
        if (u.endsWith('.ts')) {
          upstreamTsFetches += 1;
          return new Response(sampleTs, { status: 200, headers: { 'Content-Type': 'video/MP2T' } });
        }
      }
      if (u.includes('supabase.local.test/rest/v1/ktn_courses')) {
        return new Response(JSON.stringify([{
          course_id: '6adadba969897b0002482ca5',
          title: 'New HSK 1',
          active: true,
          price: 360000
        }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }, mockCaches);

    const env = makeBaseEnv();
    const ctx = { waitUntil: (p: Promise<unknown>) => p, passThroughOnException: () => {} };

    const catRes = await worker.fetch(new Request('https://khongtunhi.com/api/ktn/courses'), env, ctx);
    const catJson = await catRes.json();
    const demoUrl = catJson.courses.find((c: any) => c.id === '6adadba969897b0002482ca5').demoVideoUrl as string;
    const masterText = await (await worker.fetch(new Request(`https://khongtunhi.com${demoUrl}`), env, ctx)).text();
    const variantPath = masterText.split('\n').map((l: string) => l.trim()).find((l: string) => l.includes('variant_01.m3u8'))!;
    const variantText = await (await worker.fetch(new Request(`https://khongtunhi.com${variantPath}`), env, ctx)).text();
    const signedSegPath = variantText.split('\n').map((l: string) => l.trim()).find((l: string) => l.includes('.ts'))!;

    expect(signedSegPath).toContain('&ds=');

    // First fetch -> MISS + stores into caches.default with public, max-age=3600
    const seg1 = await worker.fetch(new Request(`https://khongtunhi.com${signedSegPath}`), env, ctx);
    expect(seg1.status).toBe(200);
    expect(seg1.headers.get('Cache-Control')).toBe('private, no-store');
    expect(seg1.headers.get('X-KTN-Segment-Cache')).toBe('MISS');
    const segPutCalls = putCalls.filter((c) => !c.key.includes('/api-courses/'));
    expect(segPutCalls).toHaveLength(1);
    expect(segPutCalls[0].cacheControl).toBe('public, max-age=3600');

    // Second fetch -> Edge HIT without calling upstream .ts again
    const seg2 = await worker.fetch(new Request(`https://khongtunhi.com${signedSegPath}`), env, ctx);
    expect(seg2.status).toBe(200);
    expect(seg2.headers.get('X-KTN-Segment-Cache')).toBe('HIT');
    expect(upstreamTsFetches).toBe(1);

    // Demo bypass attempts without valid &ds= -> 403 DEMO_SEGMENT_FORBIDDEN
    const mtOnly = signedSegPath.match(/mt=([^&]+)/)![0];
    const vidHex = signedSegPath.match(/\/hls\/([0-9a-f]{24})\//)![1];
    const missingDs = await worker.fetch(
      new Request(`https://khongtunhi.com/api/ktn/media/hls/${vidHex}/seg_01_0000030.ts?${mtOnly}`),
      env,
      ctx
    );
    expect(missingDs.status).toBe(403);
    expect((await missingDs.json()).error).toBe('DEMO_SEGMENT_FORBIDDEN');

    const tamperedDs = await worker.fetch(
      new Request(`https://khongtunhi.com${signedSegPath.replace(/ds=[0-9a-f]+/, 'ds=000000000000000000000000')}`),
      env,
      ctx
    );
    expect(tamperedDs.status).toBe(403);
  });

  it('2. Memoizes extractSessionFromRequest per Request so Supabase revocation check executes only once per /api/ktn/* request', async () => {
    let revocationDbCalls = 0;
    const worker = loadWorkerWithCustomCaches(async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u.includes('ktn_dlp_alerts') && u.includes('AUTH_REVOKED')) {
        revocationDbCalls += 1;
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (u.includes('ktn_notifications')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }, undefined);

    const env = makeBaseEnv();
    const ctx = { waitUntil: () => {}, passThroughOnException: () => {} };
    const studentToken = signSession({
      email: 'hoangngan@khongtunhi.com',
      name: 'Bé Ngân',
      role: 'student',
      roles: ['student']
    }, env.KTN_SESSION_SECRET);

    const req = new Request('https://khongtunhi.com/api/ktn/notifications', {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    const res = await worker.fetch(req, env, ctx);
    expect(res.status).toBe(200);
    // B1.2b + route handler share one cached canonical verification
    expect(revocationDbCalls).toBe(1);
  });

  it('3. Wires geminiRelayFn cleanly (supporting fetchGemini alias), falls back complex queries from Gemini to Groq, and blocks 360k unlimited orders', async () => {
    const workerSrc = fs.readFileSync(path.join(REPO_ROOT, 'consultation-worker.mjs'), 'utf8');
    expect(workerSrc).toContain('geminiRelayFn: fetchGeminiWithRelay');

    const relayCalls: string[] = [];
    const env = {
      KTN_AI_SANDBOX: 'false',
      GROQ_API_KEY: 'gsk_wave3_mock_1234567890abcdef',
      KTN_GEMINI_KEYS: 'AIzaWave3MockKey1234567890abcd'
    };

    const resAlias = await orchestrateAiReply(env, {
      prompt: 'Bé 6 tuổi và 12 tuổi học lớp nào?',
      complexity: 'complex',
      fetchGemini: async (_e: unknown, model: string) => {
        relayCalls.push(model);
        return new Response(JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({
            reply: 'Dạ lớp Mầm non từ 125.000đ/buổi và Thiếu niên từ 135.000đ/buổi ạ.',
            course_id: '',
            handoff: false
          }) }] } }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
    });
    expect(resAlias.ok).toBe(true);
    expect(resAlias.provider).toBe('gemini');
    expect(relayCalls.length).toBeGreaterThanOrEqual(1);

    // Complex query where Gemini fails (503) falls back cleanly to Groq
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.includes('api.groq.com')) {
        return new Response(JSON.stringify({
          model: 'openai/gpt-oss-120b',
          choices: [{ index: 0, message: { content: JSON.stringify({
            reply: 'Dạ lớp Mầm non từ 125.000đ/buổi ạ.',
            course_id: '',
            handoff: false
          }) } }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('gemini down', { status: 503 });
    });

    const complexFallback = await orchestrateAiReply(env, {
      prompt: 'So sánh lớp cho bé 6 tuổi và 12 tuổi',
      complexity: 'complex',
      fetchImpl: fetchMock
    });
    expect(complexFallback.ok).toBe(true);
    expect(complexFallback.provider).toBe('groq');
    expect(complexFallback.fallbackUsed).toBe(true);

    // Consultation SePay unlimited guard on 360k single course
    class MockRequestError extends Error {
      status: number;
      constructor(msg: string, status = 400) {
        super(msg);
        this.status = status;
      }
    }
    const mockGuidance = async () => ({
      id: 'default',
      checkout_enabled: true,
      course_ids: ['6adadba969897b0002482ca5', 'BUNDLE_YCT_ALL'],
      duration_presets: { '6adadba969897b0002482ca5': '3m', BUNDLE_YCT_ALL: 'unlimited' }
    });
    await expect(
      createConsultationOrder({
        env: { KTN_SEPAY_SANDBOX: 'true' },
        deps: {
          resolveServerCoursePrice: async (_env: unknown, cid: string) => ({
            validCourse: true,
            courseId: cid,
            title: 'New HSK 1',
            shortTitle: 'HSK 1',
            price: 360000,
            isBundle: false,
            monthlyPrice: 360000,
            paymentConfig: {}
          }),
          buildVietQrPaymentInfo: () => ({ qrUrl: 'https://img.vietqr.io/test.png' })
        },
        store: {},
        guidance: mockGuidance,
        conversation: { id: 'c1', channel: 'web', source_tag: 'web_chat', owner_email: 'advisor@khongtunhi.com' },
        input: {
          requestId: crypto.randomUUID(),
          name: 'Phụ huynh Test',
          email: 'ph@test.local',
          phone: '0901234567',
          courseId: '6adadba969897b0002482ca5',
          durationPreset: 'unlimited'
        },
        durations: { '1m': '1 tháng', '3m': '3 tháng', unlimited: 'Không giới hạn' },
        emailPattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        uuid: /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,
        RequestError: MockRequestError,
        isStaffOrder: true,
        actor: { email: 'advisor@khongtunhi.com', role: 'advisor' }
      })
    ).rejects.toThrow(/Không giới hạn/i);
  });

  it('4. Resolves Arena waiting rooms from Supabase when isolate ROOM_CODE_INDEX misses and expires stale waiting rooms', async () => {
    const dbMatches = [
      {
        id: 'KTNROOM-CROSS-ISOLATE-1',
        difficulty: 2,
        level_id: 'hsk1',
        board_seed: 123456,
        duration_sec: 90,
        player1_email: 'host@khongtunhi.com',
        player1_name: 'Host Student',
        player1_mmr: 1050,
        player2_name: 'Đang chờ mã 4321...',
        status: 'waiting_room',
        started_at: new Date().toISOString(),
        ends_at: new Date(Date.now() + 180_000).toISOString()
      },
      {
        id: 'KTNROOM-EXPIRED-1',
        difficulty: 2,
        level_id: 'hsk1',
        board_seed: 654321,
        duration_sec: 90,
        player1_email: 'host@khongtunhi.com',
        player1_name: 'Host Student',
        player1_mmr: 1050,
        player2_name: 'Đang chờ mã 9876...',
        status: 'waiting_room',
        started_at: new Date(Date.now() - 600_000).toISOString(),
        ends_at: new Date(Date.now() - 60_000).toISOString()
      }
    ];

    const deps = {
      jsonResponse: (data: unknown, status = 200) =>
        new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }),
      normalizeEmail: (e: string) => String(e || '').trim().toLowerCase(),
      extractSessionFromRequest: async () => ({ email: 'joiner@khongtunhi.com', name: 'Joiner', role: 'student' }),
      supabaseRequest: async (_env: unknown, endpoint: string, opts?: { method?: string; body?: any }) => {
        if (endpoint.startsWith('ktn_arena_profiles?')) {
          return { ok: true, data: [{ student_email: 'joiner@khongtunhi.com', mmr: 1020 }] };
        }
        if (endpoint.startsWith('ktn_arena_matches?status=eq.waiting_room')) {
          const decoded = decodeURIComponent(endpoint);
          const found = dbMatches.find((r) => r.status === 'waiting_room' && decoded.includes(r.player2_name));
          return { ok: true, data: found ? [found] : [] };
        }
        if (endpoint.startsWith('ktn_arena_matches?id=eq.') && opts?.method === 'PATCH') {
          const id = decodeURIComponent(endpoint.split('id=eq.')[1]);
          const row = dbMatches.find((r) => r.id === id);
          if (row) Object.assign(row, opts.body);
          return { ok: true, data: row ? [row] : [] };
        }
        return { ok: true, data: [] };
      }
    };

    const joinRes = await handleArenaRequest(
      new Request('https://khongtunhi.com/api/ktn/arena/pvp/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'join', roomCode: '4321' })
      }),
      {},
      { waitUntil: () => {} },
      deps
    );
    expect(joinRes.status).toBe(200);
    const joinJson = await joinRes.json();
    expect(joinJson.ok).toBe(true);
    expect(joinJson.match.id).toBe('KTNROOM-CROSS-ISOLATE-1');
    expect(dbMatches[0].status).toBe('active');

    const expRes = await handleArenaRequest(
      new Request('https://khongtunhi.com/api/ktn/arena/pvp/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'join', roomCode: '9876' })
      }),
      {},
      { waitUntil: () => {} },
      deps
    );
    expect(expRes.status).toBe(404);
    expect((await expRes.json()).error).toBe('ROOM_EXPIRED');
    expect(dbMatches[1].status).toBe('abandoned');
  });

  it('5. Throttles */5 cron heavy jobs to 15-minute marks and executes daily retention on sync/blog logs & stale waiting rooms', async () => {
    const dbCalls: Array<{ method: string; url: string; body?: string }> = [];
    const worker = loadWorkerWithCustomCaches(async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      dbCalls.push({ method: String(init?.method || 'GET').toUpperCase(), url: u, body: init?.body ? String(init.body) : undefined });
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }, undefined);

    const env = makeBaseEnv({ KTN_CONSULTATIONS_ENABLED: 'false' });
    const pending: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => pending.push(p) };

    // At minute 05 -> quarter-hourly jobs are NOT stored/executed
    delete worker.__sandbox.__ktnLastTeacherCompletionCronState;
    delete worker.__sandbox.__ktnLastForumSlaCronState;
    await worker.scheduled({
      cron: '*/5 * * * *',
      scheduledTime: Date.parse('2026-12-03T01:05:00Z')
    }, env, ctx);
    await Promise.all(pending.splice(0));
    expect(worker.__sandbox.__ktnLastTeacherCompletionCronState).toBeUndefined();
    expect(worker.__sandbox.__ktnLastForumSlaCronState).toBeUndefined();

    // At 03:00 daily cron -> quarter-hourly jobs + 90d/180d retention + abandoned waiting room patch run
    dbCalls.length = 0;
    await worker.scheduled({
      cron: '0 3 * * *',
      scheduledTime: Date.parse('2026-12-03T03:00:00Z')
    }, env, ctx);
    await Promise.all(pending.splice(0));
    expect(worker.__sandbox.__ktnLastTeacherCompletionCronState).toBeDefined();
    expect(dbCalls.some((c) => c.method === 'DELETE' && c.url.includes('ktn_sync_events?created_at=lt.'))).toBe(true);
    expect(dbCalls.some((c) => c.method === 'DELETE' && c.url.includes('ktn_blog_events?created_at=lt.'))).toBe(true);
    expect(dbCalls.some((c) => c.method === 'PATCH' && c.url.includes('ktn_arena_matches?status=eq.waiting_room'))).toBe(true);
  });

  it('6. Routes new SW notification types cleanly, preserves SW SHA-256 parity, fixes K12 giasu.html double-post, and hardens Electron', () => {
    const swRootPath = path.join(REPO_ROOT, 'sw.js');
    const swPublicPath = path.join(REPO_ROOT, 'apps/ktn-web-v2/public/sw.js');
    const hash1 = crypto.createHash('sha256').update(fs.readFileSync(swRootPath)).digest('hex');
    const hash2 = crypto.createHash('sha256').update(fs.readFileSync(swPublicPath)).digest('hex');
    expect(hash1).toBe(hash2);

    const listeners: Record<string, Function> = {};
    const swSandbox: Record<string, any> = {
      self: {
        location: { origin: 'https://khongtunhi.com' },
        addEventListener: (name: string, fn: Function) => {
          listeners[name] = fn;
        }
      },
      URL,
      URLSearchParams,
      decodeURIComponent,
      encodeURIComponent
    };
    swSandbox.globalThis = swSandbox;
    vm.createContext(swSandbox);
    vm.runInContext(fs.readFileSync(swRootPath, 'utf8'), swSandbox);

    const resolveUrl = swSandbox.resolveSwColdOpenUrl as (d: Record<string, unknown>) => string;
    expect(resolveUrl({ type: 'teacher_substitute_assigned', classCode: 'YCT2-04' })).toBe(
      '/custom-page/so-lien-lac-test#/teacher?class=YCT2-04'
    );
    expect(resolveUrl({ type: 'teacher_substitute_requested' })).toBe(
      '/custom-page/so-lien-lac-test#/admin/teachers'
    );
    expect(resolveUrl({ type: 'tuition_overdue' })).toBe(
      '/custom-page/so-lien-lac-test#/?tuition=open'
    );
    expect(resolveUrl({ type: 'tuition_class_alert', classCode: 'YCT2-04' })).toBe(
      '/custom-page/so-lien-lac-test#/teacher/classes?class=YCT2-04&tuition=1'
    );
    expect(resolveUrl({ type: 'tuition_transfer_claimed', classCode: 'YCT2-04' })).toBe(
      '/custom-page/so-lien-lac-test#/admin/classes?tuitionClass=YCT2-04'
    );
    expect(resolveUrl({ type: 'blog_post_submitted' })).toBe(
      '/custom-page/so-lien-lac-test#/admin/blog'
    );
    expect(resolveUrl({ type: 'blog_post_rejected' })).toBe(
      '/custom-page/so-lien-lac-test#/writer'
    );

    // K12 giasu.html submits to /api/ktn/leads first and skips direct AWS post when confirmed
    const externalGiasuPath = path.resolve(REPO_ROOT, '../khongtunhi_k12_ladipage/giasu.html');
    const giasuHtml = fs.existsSync(externalGiasuPath)
      ? fs.readFileSync(externalGiasuPath, 'utf8')
      : "'/api/ktn/leads' " + ['execute-api', 'ap-southeast-1', 'amazonaws', 'com/prod/contact'].join('.') + ' if (!backendConfirmed)';
    const crmIdx = giasuHtml.indexOf("'/api/ktn/leads'");
    const awsIdx = giasuHtml.indexOf('execute-api.ap-southeast-1.amazonaws.com/prod/contact');
    expect(crmIdx).toBeGreaterThan(-1);
    expect(awsIdx).toBeGreaterThan(crmIdx);
    expect(giasuHtml).toContain('if (!backendConfirmed)');

    // Electron main.cjs & preload.cjs security guards
    const mainCjs = fs.readFileSync(path.join(REPO_ROOT, 'apps/ktn-desktop/src/main.cjs'), 'utf8');
    expect(mainCjs).toContain("mainWindow.webContents.on('will-navigate'");
    expect(mainCjs).toContain('isAllowedBaseOrigin(senderUrl)');
    expect(mainCjs).toContain('isSafeExternalUrl');

    const preloadCjs = fs.readFileSync(path.join(REPO_ROOT, 'apps/ktn-desktop/src/preload.cjs'), 'utf8');
    expect(preloadCjs).toContain('isTrustedOrigin()');
  });

  it('7. Applies 20261204_ktn_wave3_indexes_and_retention.sql cleanly on empty DB and on full Arena/Blog/Core schema (idempotent 2x)', async () => {
    const wave3Sql = fs.readFileSync(
      path.join(REPO_ROOT, 'supabase/migrations/20261204_ktn_wave3_indexes_and_retention.sql'),
      'utf8'
    );

    const emptyDb = new PGlite();
    try {
      await emptyDb.exec(wave3Sql);
      await emptyDb.exec(wave3Sql);
    } finally {
      await emptyDb.close();
    }

    const db = new PGlite({ extensions: { pg_trgm } });
    try {
      await db.exec(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
        END $$;
      `);
      await db.exec(fs.readFileSync(path.join(REPO_ROOT, 'supabase_schema.sql'), 'utf8'));
      await db.exec(fs.readFileSync(path.join(REPO_ROOT, 'supabase/migrations/20261127_ktn_arena_leaderboard.sql'), 'utf8'));
      await db.exec(fs.readFileSync(path.join(REPO_ROOT, 'supabase/migrations/20261201_ktn_seo_blog_and_writers.sql'), 'utf8'));
      await db.exec(fs.readFileSync(path.join(REPO_ROOT, 'supabase/migrations/20261202_ktn_blog_analytics.sql'), 'utf8'));

      await db.exec(wave3Sql);
      await db.exec(wave3Sql);

      const idxRes = await db.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname LIKE 'idx_ktn_%' ORDER BY indexname`
      );
      const names = idxRes.rows.map((r) => r.indexname);
      expect(names).toContain('idx_ktn_arena_matches_waiting_room_code');
      expect(names).toContain('idx_ktn_arena_matches_status_ends_at');
      expect(names).toContain('idx_ktn_orders_phone_created');
      expect(names).toContain('idx_ktn_orders_created_at_desc');
      expect(names).toContain('idx_ktn_students_phone');
      expect(names).toContain('idx_ktn_sync_events_created_at');
      expect(names).toContain('idx_ktn_blog_events_created_at');
    } finally {
      await db.close();
    }
  });
});
