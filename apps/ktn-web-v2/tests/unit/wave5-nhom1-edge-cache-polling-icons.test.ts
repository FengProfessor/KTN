// @vitest-environment node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

// @ts-expect-error Worker ESM module without .d.ts
import { handleBlogRequest } from '../../../../blog-worker.mjs';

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

function signSession(payload: Record<string, unknown>, secret = 'ktn-wave5-secret-2026') {
  const nowMs = Date.now();
  const data = {
    jti: `sess_${nowMs}_${crypto.randomUUID().slice(0, 8)}`,
    iat: nowMs,
    exp: nowMs + 3600_000,
    ...payload,
  };
  const bodyB64 = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const sigHex = crypto.createHmac('sha256', secret).update(bodyB64).digest('hex');
  return `${bodyB64}.${sigHex}`;
}

function makeBaseEnv() {
  return {
    SUPABASE_URL: 'https://edge-prod-verify.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-test',
    KTN_SESSION_SECRET: 'ktn-wave5-secret-2026',
    IZTEACH_VENDOR_ID: '3529cd2b-7af6-4fda-887c-392a79393d6a',
  };
}

describe('Wave 5 — Nhóm 1: Edge Cache (courses/arena/blog), CloudFront PWA Icons, Polling & 7d Retention', () => {
  it('1. Serves /icons/* and /ktn-icon-* from CloudFront + caches.default without inline Base64 blobs', async () => {
    const workerSrc = fs.readFileSync(path.join(REPO_ROOT, 'cloudflare-worker-sw-proxy.js'), 'utf8');
    expect(workerSrc).not.toContain('KTN_PWA_ICON_192_B64');
    expect(workerSrc).not.toContain('KTN_PWA_ICON_512_B64');
    expect(workerSrc).not.toContain('KTN_PWA_ICON_MASKABLE_512_B64');
    expect(workerSrc).not.toContain('KTN_PWA_ICON_APPLE_180_B64');
    expect(workerSrc).not.toContain('KTN_PWA_BADGE_96_B64');

    const mockCaches = createMockEdgeCaches();
    const cdnUrlsFetched: string[] = [];
    const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
    const worker = loadWorkerWithCustomCaches(async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      cdnUrlsFetched.push(u);
      return new Response(fakePng, {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    }, mockCaches);

    const env = makeBaseEnv();
    const waitPromises: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => waitPromises.push(p), passThroughOnException: () => {} };

    const resMiss = await worker.fetch(new Request('https://khongtunhi.com/icons/icon-192.png'), env, ctx);
    await Promise.all(waitPromises);
    expect(resMiss.status).toBe(200);
    expect(resMiss.headers.get('Content-Type')).toBe('image/png');
    expect(resMiss.headers.get('Cache-Control')).toContain('max-age=604800');
    expect(resMiss.headers.get('X-KTN-Icon-Cache')).toBe('MISS');
    expect(cdnUrlsFetched).toEqual([
      'https://d21acfi38wn3iy.cloudfront.net/resource/documents/3529cd2b-7af6-4fda-887c-392a79393d6a/ktn-pwa-icons/icon-192.png',
    ]);

    const resHit = await worker.fetch(new Request('https://khongtunhi.com/ktn-icon-192.png'), env, ctx);
    expect(resHit.status).toBe(200);
    expect(resHit.headers.get('X-KTN-Icon-Cache')).toBe('HIT');
    expect(new Uint8Array(await resHit.arrayBuffer())).toEqual(fakePng);
    expect(cdnUrlsFetched.length).toBe(1);
  });

  it('2. Edge-caches /api/ktn/courses across cold isolates, parses cfgPrices objects cleanly, and uses 360000 default fallback', async () => {
    const mockCaches = createMockEdgeCaches();
    let supabaseCalls = 0;
    const worker = loadWorkerWithCustomCaches(async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u.includes('ktn_courses')) {
        supabaseCalls += 1;
        return new Response(
          JSON.stringify([
            {
              course_id: '673c02b92ea2fa0002d06008',
              code: 'YCT1',
              title: 'YCT 1 Chuẩn',
              price: 360000,
              is_bundle: false,
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('ktn_payment_config')) {
        supabaseCalls += 1;
        return new Response(
          JSON.stringify([
            {
              id: 'default',
              bank_id: 'ACB',
              account_no: '123456',
              course_prices: {
                '673c02b92ea2fa0002d06008': { price: 360000, title: 'YCT 1 Object Price' },
              },
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }, mockCaches);

    const env = makeBaseEnv();
    const waitPromises: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => waitPromises.push(p), passThroughOnException: () => {} };

    const res1 = await worker.fetch(new Request('https://khongtunhi.com/api/ktn/courses'), env, ctx);
    await Promise.all(waitPromises);
    expect(res1.status).toBe(200);
    expect(res1.headers.get('X-KTN-Courses-Cache')).toBe('MISS');
    expect(res1.headers.get('Cache-Control')).toContain('s-maxage=180');
    const json1: any = await res1.json();
    expect(json1.ok).toBe(true);
    expect(json1.paymentInfo.amount).toBe(360000);
    const yct1 = json1.courses.find((c: any) => c.id === '673c02b92ea2fa0002d06008');
    expect(yct1?.price).toBe(360000);
    expect(supabaseCalls).toBe(2);

    // Clear isolate-local memory cache to simulate a cold Worker isolate hitting Edge cache
    worker.__sandbox.__ktnCoursesResponseCache = null;
    const res2 = await worker.fetch(new Request('https://khongtunhi.com/api/ktn/courses'), env, ctx);
    expect(res2.status).toBe(200);
    expect(res2.headers.get('X-KTN-Courses-Cache')).toBe('EDGE-HIT');
    expect(res2.headers.get('Cache-Control')).toContain('public, max-age=60');
    expect(supabaseCalls).toBe(2);
  });

  it('3. Edge-caches /api/ktn/arena/leaderboard baseRows across isolates while keeping authenticated responses private', async () => {
    const mockCaches = createMockEdgeCaches();
    const prevCaches = (globalThis as any).caches;
    (globalThis as any).caches = mockCaches;
    try {
      vi.resetModules();
      // @ts-expect-error Worker ESM module without .d.ts
      const { handleArenaRequest: arenaIsolate1 } = await import('../../../../arena-worker.mjs');

      let dbCalls = 0;
      const deps = {
        supabaseRequest: async (_env: any, q: string) => {
          dbCalls += 1;
          if (q.startsWith('ktn_arena_profiles')) {
            return {
              ok: true,
              data: [
                {
                  student_email: 'hoangngan@khongtunhi.com',
                  display_name: 'Bé Ngân',
                  class_code: 'YCT1',
                  mmr: 1250,
                  pvp_wins: 4,
                  pvp_losses: 1,
                },
              ],
            };
          }
          return {
            ok: true,
            data: [
              {
                student_email: 'hoangngan@khongtunhi.com',
                play_type: 'solo',
                points_delta: 420,
                difficulty: 2,
                accuracy: 96,
              },
            ],
          };
        },
        extractSessionFromRequest: async (req: Request) => {
          const auth = req.headers.get('Authorization') || '';
          if (auth.startsWith('Bearer ')) {
            const payloadB64 = auth.slice(7).split('.')[0];
            try {
              const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
              if (decoded?.email) return { email: decoded.email, role: 'student' };
            } catch {}
          }
          return null;
        },
        normalizeEmail: (e: string) => String(e || '').trim().toLowerCase(),
        jsonResponse: (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
          new Response(JSON.stringify(body), {
            status,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
              ...extraHeaders,
            },
          }),
      };

      const env = makeBaseEnv();
      const waitPromises: Promise<unknown>[] = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) };

      const anonRes1 = await arenaIsolate1(
        new Request('https://khongtunhi.com/api/ktn/arena/leaderboard?period=week'),
        env,
        ctx,
        deps
      );
      await Promise.all(waitPromises);
      expect(anonRes1.status).toBe(200);
      expect(anonRes1.headers.get('X-KTN-Arena-Cache')).toBe('MISS');
      expect(anonRes1.headers.get('Cache-Control')).toContain('public, max-age=30, s-maxage=60');
      const anonJson1: any = await anonRes1.json();
      expect(anonJson1.entries[0].studentEmail).toMatch(/^player_/);
      expect(anonJson1.me).toBeNull();
      expect(dbCalls).toBe(2);

      // Fresh isolate + authenticated request -> must hit EDGE-HIT (no extra DB call), keep Cache-Control private, reveal own me/email
      vi.resetModules();
      // @ts-expect-error Worker ESM module without .d.ts
      const { handleArenaRequest: arenaIsolate2 } = await import('../../../../arena-worker.mjs');
      const authRes2 = await arenaIsolate2(
        new Request('https://khongtunhi.com/api/ktn/arena/leaderboard?period=week', {
          headers: { Authorization: `Bearer ${signSession({ email: 'hoangngan@khongtunhi.com' })}` },
        }),
        env,
        ctx,
        deps
      );
      expect(authRes2.status).toBe(200);
      expect(authRes2.headers.get('X-KTN-Arena-Cache')).toBe('EDGE-HIT');
      expect(authRes2.headers.get('Cache-Control')).toBe('private, no-store');
      const authJson2: any = await authRes2.json();
      expect(authJson2.edgeCached).toBe(true);
      expect(authJson2.me?.isMe).toBe(true);
      expect(authJson2.entries[0].studentEmail).toBe('hoangngan@khongtunhi.com');
      expect(dbCalls).toBe(2);
    } finally {
      (globalThis as any).caches = prevCaches;
    }
  });

  it('4. Sets X-KTN-Edge-Cache MISS -> HIT on /blog', async () => {
    const mockCaches = createMockEdgeCaches();
    const prevCaches = (globalThis as any).caches;
    (globalThis as any).caches = mockCaches;
    try {
      let dbCalls = 0;
      const deps = {
        supabaseRequest: async (_env: any, pathQuery: string) => {
          dbCalls += 1;
          if (pathQuery.startsWith('ktn_blog_posts')) {
            return {
              ok: true,
              data: [
                {
                  id: 'post-1',
                  slug: 'huong-dan-hoc-yct',
                  title: 'Hướng dẫn học YCT cho bé',
                  excerpt: 'Tài liệu YCT',
                  category: 'tieng-trung',
                  status: 'published',
                  published_at: '2026-12-01T00:00:00.000Z',
                },
              ],
            };
          }
          return { ok: true, data: [] };
        },
        jsonResponse: (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
          new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...extraHeaders } }),
        extractSessionFromRequest: async () => null,
        normalizeEmail: (e: string) => String(e || '').trim().toLowerCase(),
      };
      const env = makeBaseEnv();
      const waitPromises: Promise<unknown>[] = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) };

      const res1 = await handleBlogRequest(new Request('https://khongtunhi.com/blog'), env, ctx, deps);
      await Promise.all(waitPromises);
      expect(res1.status).toBe(200);
      expect(res1.headers.get('X-KTN-Edge-Cache')).toBe('MISS');
      const callsAfterFirst = dbCalls;

      const res2 = await handleBlogRequest(new Request('https://khongtunhi.com/blog?fbclid=abc123'), env, ctx, deps);
      expect(res2.status).toBe(200);
      expect(res2.headers.get('X-KTN-Edge-Cache')).toBe('HIT');
      expect(dbCalls).toBe(callsAfterFirst);
    } finally {
      (globalThis as any).caches = prevCaches;
    }
  });

  it('5. Splits ktn_dlp_alerts retention: 7 days for PUSH_EVENT_DEDUP/CLASS_REMINDER_LOG and 30 days for AUTH_REVOKED/FORUM_SLA_REMINDER_LOG', async () => {
    const deleteUrls: string[] = [];
    const worker = loadWorkerWithCustomCaches(async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (init?.method === 'DELETE' && u.includes('ktn_dlp_alerts')) {
        deleteUrls.push(decodeURIComponent(u));
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }, undefined);

    const fixedNowMs = Date.UTC(2026, 11, 15, 3, 0, 0);
    const waitPromises: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) };
    await worker.scheduled({ cron: '0 3 * * *', scheduledTime: fixedNowMs }, makeBaseEnv(), ctx);
    await Promise.allSettled(waitPromises);

    const expected7d = new Date(fixedNowMs - 7 * 86400 * 1000).toISOString();
    const expected30d = new Date(fixedNowMs - 30 * 86400 * 1000).toISOString();

    const shortRetentionCall = deleteUrls.find((u) => u.includes('PUSH_EVENT_DEDUP,CLASS_REMINDER_LOG'));
    expect(shortRetentionCall).toBeTruthy();
    expect(shortRetentionCall).toContain(`created_at=lt.${expected7d}`);
    expect(shortRetentionCall).not.toContain('AUTH_REVOKED');

    const authRetentionCall = deleteUrls.find((u) => u.includes('AUTH_REVOKED,FORUM_SLA_REMINDER_LOG'));
    expect(authRetentionCall).toBeTruthy();
    expect(authRetentionCall).toContain(`created_at=lt.${expected30d}`);
  });

  it('6. Disables background polling on all 3 queries in ConsultationCrmWorkspace.tsx', () => {
    const crmSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/consultations/ConsultationCrmWorkspace.tsx'),
      'utf8'
    );
    const matches = crmSrc.match(/refetchIntervalInBackground:\s*false/g) || [];
    expect(matches.length).toBe(3);
  });
});
