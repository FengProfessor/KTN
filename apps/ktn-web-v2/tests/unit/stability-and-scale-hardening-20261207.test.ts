// @vitest-environment node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it, vi } from 'vitest';

// @ts-expect-error Worker ESM module without .d.ts
import { orchestrateAiReply } from '../../../../consultation-ai.mjs';

vi.setConfig({ testTimeout: 35_000, hookTimeout: 35_000 });

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const nodeRequire = createRequire(import.meta.url);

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
      }
    }
  };
}

function loadWorkerWithFetch(fetchImpl: typeof fetch) {
  let source = fs.readFileSync(path.join(REPO_ROOT, 'cloudflare-worker-sw-proxy.js'), 'utf8');
  source = source.replace(/export\s+default\s+\{/, 'module.exports = {');
  source = source.replace(
    /\bimport\s*\(\s*(['"]\.\/[^'"]+\.m?js['"])\s*\)/g,
    '__ktnDynamicImport($1)'
  );
  const mockCaches = createMockEdgeCaches();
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

function signSession(payload: Record<string, unknown>, secret = 'ktn-stability-secret-2026') {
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
    SUPABASE_SERVICE_ROLE_KEY: 'srv-key-2026',
    KTN_SESSION_SECRET: 'ktn-stability-secret-2026',
    IZTEACH_VENDOR_ID: '3529cd2b-7af6-4fda-887c-392a79393d6a',
    KTN_CONSULTATIONS_ENABLED: 'false',
    KTN_CONSULTATION_MODE: 'web',
    ...overrides
  };
}

describe('KTN Stability, Failover & Scale Hardening Suite (2026-12-07)', () => {
  it('T1. Blocks scanner paths (/.env, /.git/config, /wp-login.php, /index.php, /%2eenv) with 404 scanner-block and 0 upstream fetches', async () => {
    const upstreamFetches: string[] = [];
    const worker = loadWorkerWithFetch(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      upstreamFetches.push(url);
      return new Response('<html><body>Origin OK</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    });

    const env = makeBaseEnv();
    const ctx = { waitUntil: () => {} };
    const scannerPaths = ['/.env', '/.git/config', '/wp-login.php', '/index.php', '/%2eenv'];

    for (const p of scannerPaths) {
      const res = await worker.fetch(new Request(`https://khongtunhi.com${p}`), env, ctx);
      expect(res.status).toBe(404);
      expect(res.headers.get('X-KTN-Edge-Mode')).toBe('scanner-block');
      expect(res.headers.get('Cache-Control')).toBe('public, max-age=3600');
    }

    expect(upstreamFetches).toHaveLength(0);
  });

  it('T2. Origin 403 does NOT trip failover breaker — next GET / still serves from vercel-origin', async () => {
    const originUrls: string[] = [];
    const worker = loadWorkerWithFetch(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://khongtunhi.com')) {
        originUrls.push(url);
      }
      if (url.includes('/rest/v1/')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      const u = new URL(url);
      if (u.pathname === '/restricted-resource') {
        return new Response('Forbidden', { status: 403, headers: { 'Content-Type': 'text/plain' } });
      }
      return new Response('<!doctype html><html><head><title>KTN</title></head><body>OK</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    });

    const env = makeBaseEnv();
    const ctx = { waitUntil: () => {} };

    const res403 = await worker.fetch(new Request('https://khongtunhi.com/restricted-resource'), env, ctx);
    expect(res403.status).toBe(403);
    expect(res403.headers.get('X-KTN-Edge-Mode')).toBe('vercel-origin');

    const resHome = await worker.fetch(new Request('https://khongtunhi.com/'), env, ctx);
    expect(resHome.status).toBe(200);
    expect(resHome.headers.get('X-KTN-Edge-Mode')).toBe('vercel-origin');
    expect(originUrls).toHaveLength(2);
  });

  it('T3. Requires 2 consecutive origin 500s to trip breaker and returns 503 origin-asset-unavailable for /_next/static assets without calling izTeach', async () => {
    let originShouldFail = true;
    const calledUrls: string[] = [];

    const worker = loadWorkerWithFetch(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calledUrls.push(url);
      if (url.includes('khongtunhi.izteach.vn')) {
        return new Response('<html>Netlify SPA Fallback</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' }
        });
      }
      if (url.includes('execute-api.ap-southeast-1.amazonaws.com')) {
        return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (originShouldFail) {
        return new Response('Origin Error', { status: 500, headers: { 'Content-Type': 'text/plain' } });
      }
      return new Response('<!doctype html><html><head><title>KTN</title></head><body>Recovered</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    });

    const env = makeBaseEnv();
    const ctx = { waitUntil: () => {} };

    // 1st origin 500 -> single failure falls back cleanly for page request, MUST NOT trip breaker yet
    const firstFail = await worker.fetch(new Request('https://khongtunhi.com/some-page'), env, ctx);
    expect(firstFail.status).toBe(200);

    // Origin recovers -> 2nd request still probes Vercel origin directly
    originShouldFail = false;
    const recoveredRes = await worker.fetch(new Request('https://khongtunhi.com/'), env, ctx);
    expect(recoveredRes.status).toBe(200);
    expect(recoveredRes.headers.get('X-KTN-Edge-Mode')).toBe('vercel-origin');

    // Now fail twice consecutively within 20s -> breaker MUST trip
    originShouldFail = true;
    await worker.fetch(new Request('https://khongtunhi.com/page-a'), env, ctx);
    await worker.fetch(new Request('https://khongtunhi.com/page-b'), env, ctx);

    const callsBeforeAsset = calledUrls.length;
    const assetRes = await worker.fetch(
      new Request('https://khongtunhi.com/_next/static/chunks/app-123.js'),
      env,
      ctx
    );
    expect(assetRes.status).toBe(503);
    expect(assetRes.headers.get('X-KTN-Edge-Mode')).toBe('origin-asset-unavailable');
    expect(assetRes.headers.get('Cache-Control')).toBe('no-store');
    expect(assetRes.headers.get('Retry-After')).toBe('5');

    // Verify 0 external fetches were made for the static asset while breaker was open
    const assetFetchDelta = calledUrls.slice(callsBeforeAsset);
    expect(assetFetchDelta).toHaveLength(0);
    expect(calledUrls.slice(callsBeforeAsset).some((u) => u.includes('izteach.vn'))).toBe(false);
  });

  it('T4. Redirects /so-lien-lac and /so-lien-lac?tab=chat via 302 to /custom-page/so-lien-lac-test preserving query params', async () => {
    const worker = loadWorkerWithFetch(async () => new Response('OK', { status: 200 }));
    const env = makeBaseEnv();
    const ctx = { waitUntil: () => {} };

    const r1 = await worker.fetch(new Request('https://khongtunhi.com/so-lien-lac'), env, ctx);
    expect(r1.status).toBe(302);
    expect(r1.headers.get('Location')).toBe('https://khongtunhi.com/custom-page/so-lien-lac-test');

    const r2 = await worker.fetch(new Request('https://khongtunhi.com/so-lien-lac?tab=chat'), env, ctx);
    expect(r2.status).toBe(302);
    expect(r2.headers.get('Location')).toBe('https://khongtunhi.com/custom-page/so-lien-lac-test?tab=chat');
  });

  it('T5. Groq provider always includes "JSON" in system prompt alongside response_format json_object even when task lacks "json"', async () => {
    const groqPayloads: any[] = [];
    const mockFetch = async (_url: string | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body || '{}'));
      groqPayloads.push(parsed);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                reply: 'Đã đối chiếu xong hội thoại KTN.',
                flags: []
              })
              }
            }
          ],
          usage: { prompt_tokens: 12, completion_tokens: 5 }
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const result = await orchestrateAiReply(
      {
        KTN_CONSULTATION_MODE: 'full',
        GROQ_API_KEY: 'gsk_test_mock_key'
      },
      {
        task: 'Đối chiếu hội thoại với bảng giá và chính sách KTN. Không đủ bằng chứng thì trả mảng rỗng.',
        data: { history: [] },
        schema: {
          type: 'object',
          properties: {
            flags: { type: 'array', items: { type: 'object' } }
          },
          required: ['flags']
        },
        forceProvider: 'groq',
        validateOutput: (o: any) => ({ ok: Array.isArray(o?.flags) }),
        fetchImpl: mockFetch
      }
    );

    expect(result.ok).toBe(true);
    expect(result.provider).toBe('groq');
    expect(groqPayloads).toHaveLength(1);
    expect(groqPayloads[0].response_format).toEqual({ type: 'json_object' });
    expect(String(groqPayloads[0].messages?.[0]?.content || '')).toMatch(/\bjson\b/i);
  });

  it('T6. Caches room pin on GET /api/ktn/messages, invalidates immediately on pin/unpin, and cools down broken RPC in POST /api/ktn/messages/read', async () => {
    let pinText = 'Ghim ban đầu: Nộp bài trước 20h';
    let pinQueryCount = 0;
    let rpcReadCallCount = 0;
    let tableUpsertCallCount = 0;
    let legacyReadStateJson = '{}';

    const worker = loadWorkerWithFetch(async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const reqMethod = (init?.method || (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET')).toUpperCase();
      const rawBody =
        typeof init?.body === 'string'
          ? init.body
          : typeof input !== 'string' && !(input instanceof URL)
          ? await input.clone().text().catch(() => '')
          : '';

      if (urlStr.includes('/rest/v1/rpc/ktn_upsert_chat_read_state')) {
        rpcReadCallCount += 1;
        return new Response(
          JSON.stringify({ code: '42702', message: 'column reference "user_email" is ambiguous' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (urlStr.includes('/rest/v1/ktn_chat_read_states')) {
        tableUpsertCallCount += 1;
        const parsed = JSON.parse(rawBody || '{}');
        return new Response(JSON.stringify([parsed]), {
          status: 201,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (urlStr.includes('/rest/v1/ktn_classes')) {
        return new Response(
          JSON.stringify([{ id: 'LO1-N01', name: 'Lớp LO1-N01', active: true, teacher_email: 'gv@khongtunhi.com' }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (urlStr.includes('/rest/v1/ktn_messages')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (urlStr.includes('/rest/v1/ktn_dlp_alerts')) {
        if (urlStr.includes('AUTH_REVOKED')) {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        if (urlStr.includes('room_id=eq.PIN%3Aclass%3ALO1-N01')) {
          pinQueryCount += 1;
          return new Response(
            JSON.stringify(
              pinText
                ? [
                    {
                      id: 'PIN-class_LO1-N01-1',
                      room_id: 'PIN:class:LO1-N01',
                      sender_email: 'admin@khongtunhi.com',
                      sender_name: 'Admin KTN',
                      sender_role: 'admin',
                      blocked_content: JSON.stringify({
                        roomId: 'class:LO1-N01',
                        content: pinText,
                        pinnedBy: 'Admin KTN',
                        pinnedByEmail: 'admin@khongtunhi.com',
                        isDefault: false,
                        updatedAt: '2026-12-07T03:00:00.000Z'
                      }),
                      created_at: '2026-12-07T03:00:00.000Z'
                    }
                  ]
                : []
            ),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (urlStr.includes('ktn_dlp_alerts?id=eq.PIN-') && reqMethod === 'PATCH') {
          const patchObj = JSON.parse(rawBody || '{}');
          const contentObj = JSON.parse(patchObj.blocked_content || '{}');
          pinText = String(contentObj.content || '');
          return new Response(JSON.stringify([{ id: 'PIN-class_LO1-N01-1', ...patchObj }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        if (urlStr.includes('room_id=eq.CHAT_READ_STATE')) {
          return new Response(
            JSON.stringify([
              {
                id: 'CREAD-1',
                room_id: 'CHAT_READ_STATE',
                sender_email: 'admin@khongtunhi.com',
                blocked_content: legacyReadStateJson
              }
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (urlStr.includes('ktn_dlp_alerts?id=eq.CREAD-1') && reqMethod === 'PATCH') {
          const patchObj = JSON.parse(rawBody || '{}');
          legacyReadStateJson = patchObj.blocked_content || legacyReadStateJson;
          return new Response(JSON.stringify([{ id: 'CREAD-1', ...patchObj }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });

    const env = makeBaseEnv();
    const ctx = { waitUntil: () => {} };
    const adminToken = signSession(
      { email: 'admin@khongtunhi.com', name: 'Admin KTN', role: 'admin' },
      String(env.KTN_SESSION_SECRET)
    );
    const authHeaders = {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json'
    };

    // 1st GET -> DB query #1 for PIN
    const msgRes1 = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/messages?roomId=class:LO1-N01', { headers: authHeaders }),
      env,
      ctx
    );
    expect(msgRes1.status).toBe(200);
    const msgJson1 = (await msgRes1.json()) as any;
    expect(msgJson1.pinnedMessage?.content).toBe('Ghim ban đầu: Nộp bài trước 20h');
    expect(pinQueryCount).toBe(1);

    // 2nd GET -> HIT cache (0 extra PIN queries)
    const msgRes2 = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/messages?roomId=class:LO1-N01', { headers: authHeaders }),
      env,
      ctx
    );
    expect(msgRes2.status).toBe(200);
    const msgJson2 = (await msgRes2.json()) as any;
    expect(msgJson2.pinnedMessage?.content).toBe('Ghim ban đầu: Nộp bài trước 20h');
    expect(pinQueryCount).toBe(1);

    // POST pin -> updates & invalidates cache immediately
    const pinSaveRes = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/messages/pin', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ roomId: 'class:LO1-N01', content: 'Ghim mới: Ôn tập chương 3', sendPush: false })
      }),
      env,
      ctx
    );
    expect(pinSaveRes.status).toBe(200);
    const queriesAfterSave = pinQueryCount;

    const msgRes3 = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/messages?roomId=class:LO1-N01', { headers: authHeaders }),
      env,
      ctx
    );
    expect(msgRes3.status).toBe(200);
    const msgJson3 = (await msgRes3.json()) as any;
    expect(msgJson3.pinnedMessage?.content).toBe('Ghim mới: Ôn tập chương 3');
    expect(pinQueryCount).toBe(queriesAfterSave + 1);

    // DELETE pin -> clears & invalidates cache immediately
    const unpinRes = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/messages/pin?roomId=class:LO1-N01', {
        method: 'DELETE',
        headers: authHeaders
      }),
      env,
      ctx
    );
    expect(unpinRes.status).toBe(200);
    const queriesAfterUnpin = pinQueryCount;

    const msgRes4 = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/messages?roomId=class:LO1-N01', { headers: authHeaders }),
      env,
      ctx
    );
    expect(msgRes4.status).toBe(200);
    const msgJson4 = (await msgRes4.json()) as any;
    expect(msgJson4.pinnedMessage).toBeNull();
    expect(pinQueryCount).toBe(queriesAfterUnpin + 1);

    // Broken RPC cooldown in POST /api/ktn/messages/read
    const read1 = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/messages/read', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ roomId: 'class:LO1-N01', lastReadMessageId: 'MSG-1' })
      }),
      env,
      ctx
    );
    expect(read1.status).toBe(200);
    expect(rpcReadCallCount).toBe(1);
    expect(tableUpsertCallCount).toBe(1);

    const read2 = await worker.fetch(
      new Request('https://khongtunhi.com/api/ktn/messages/read', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ roomId: 'class:LO1-N01', lastReadMessageId: 'MSG-2' })
      }),
      env,
      ctx
    );
    expect(read2.status).toBe(200);
    expect(rpcReadCallCount).toBe(1); // Skipped RPC during 30m cooldown!
    expect(tableUpsertCallCount).toBe(2);
  });

  it('T7. Runs 20261207 SQL migration twice idempotently on empty DB and with ktn_chat_read_states, creates index, and executes RPC without 42702', async () => {
    const db = new PGlite();
    const sqlPath = path.join(REPO_ROOT, 'supabase/migrations/20261207_ktn_stability_and_perf_hardening.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');

    try {
      // 1. Safe on completely empty DB twice
      await db.exec(sql);
      await db.exec(sql);

      // 2. Provision roles + ktn_chat_read_states table and run twice more
      await db.exec(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
        END $$;

        CREATE TABLE IF NOT EXISTS public.ktn_chat_read_states (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_email TEXT NOT NULL,
          room_id TEXT NOT NULL,
          last_read_message_id TEXT,
          last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (user_email, room_id)
        );
      `);
      await db.exec(sql);
      await db.exec(sql);

      // Verify index exists
      const idxRes = await db.query<any>(
        `SELECT indexname FROM pg_indexes
         WHERE schemaname = 'public' AND tablename = 'ktn_chat_read_states' AND indexname = 'idx_ktn_chat_read_states_room_id'`
      );
      expect(idxRes.rows).toHaveLength(1);

      // Verify privilege hardening
      const fnPriv = await db.query<any>(
        `SELECT
           has_function_privilege('anon', 'public.ktn_upsert_chat_read_state(text, text, text, timestamptz)', 'EXECUTE') AS anon_exec,
           has_function_privilege('authenticated', 'public.ktn_upsert_chat_read_state(text, text, text, timestamptz)', 'EXECUTE') AS auth_exec,
           has_function_privilege('service_role', 'public.ktn_upsert_chat_read_state(text, text, text, timestamptz)', 'EXECUTE') AS srv_exec`
      );
      expect(fnPriv.rows[0].anon_exec).toBe(false);
      expect(fnPriv.rows[0].auth_exec).toBe(false);
      expect(fnPriv.rows[0].srv_exec).toBe(true);

      // Execute RPC twice (insert + upsert conflict update) -> NO 42702 error!
      const rpcInsert = await db.query<any>(
        `SELECT * FROM public.ktn_upsert_chat_read_state('HS@KhongTuNhi.com', 'class:LO1-N01', 'MSG-1', '2026-12-07T03:00:00Z'::timestamptz)`
      );
      expect(rpcInsert.rows).toHaveLength(1);
      expect(rpcInsert.rows[0].user_email).toBe('hs@khongtunhi.com');
      expect(rpcInsert.rows[0].room_id).toBe('class:LO1-N01');
      expect(rpcInsert.rows[0].last_read_message_id).toBe('MSG-1');

      const rpcUpdate = await db.query<any>(
        `SELECT * FROM public.ktn_upsert_chat_read_state('hs@khongtunhi.com', 'class:LO1-N01', 'MSG-2', '2026-12-07T03:05:00Z'::timestamptz)`
      );
      expect(rpcUpdate.rows).toHaveLength(1);
      expect(rpcUpdate.rows[0].last_read_message_id).toBe('MSG-2');
    } finally {
      await db.close();
    }
  });
});
