// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
// @ts-ignore ESM root worker module
import { handleR2DirectPut, resolveR2Bucket } from '../../../../r2-media-worker.mjs';
// @ts-ignore Root E2E harness ESM module
import { loadWorkerInstance } from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';
// @ts-ignore Test session token helper
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';

const KTN_ORIGIN = 'https://khongtunhi.com';
const SB_ORIGIN = 'https://ktn-r2-put-regression.supabase.co';

describe('v3.14.38 PUT /api/ktn/r2/put guest 503 R2_NOT_ENABLED & Supabase fallback regression', () => {
  const origFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  it('1. Rejects unauthenticated guest or tampered PUT /api/ktn/r2/put?mt with 403 INVALID_R2_UPLOAD_TOKEN (never 503 R2_NOT_ENABLED) and zero Watchdog 5xx alerts', async () => {
    const watchdogWrites: Array<{ url: string; body: string }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes('/rest/v1/ktn_dlp_alerts')) {
        if (init?.method && init.method !== 'GET') {
          watchdogWrites.push({ url: urlStr, body: String(init?.body || '') });
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.startsWith(`${SB_ORIGIN}/rest/v1/`)) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('unexpected upstream fetch', { status: 500 });
    };

    const worker = loadWorkerInstance({ fetchImpl: mockFetch });
    const envWithoutR2 = {
      KTN_SESSION_SECRET: 'ktn-v31438-session-secret',
      KTN_MEDIA_SECRET: 'ktn-v31438-media-secret',
      SUPABASE_URL: SB_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-v31438',
    };

    const waitTasks: Promise<unknown>[] = [];
    const ctx = {
      waitUntil(p: Promise<unknown>) {
        waitTasks.push(p);
      },
    };

    const guestProbeRes = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/r2/put?mt=guest-forged-token`, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png' },
        body: new Uint8Array([137, 80, 78, 71]),
      }),
      envWithoutR2,
      ctx
    );
    await Promise.all(waitTasks);

    expect(guestProbeRes.status).toBe(403);
    const guestJson = await guestProbeRes.json();
    expect(guestJson.ok).toBe(false);
    expect(guestJson.error).toBe('INVALID_R2_UPLOAD_TOKEN');

    const emptyTokenRes = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/r2/put`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/pdf' },
        body: new Uint8Array([37, 80, 68, 70]),
      }),
      envWithoutR2,
      ctx
    );
    await Promise.all(waitTasks);

    expect(emptyTokenRes.status).toBe(403);
    expect((await emptyTokenRes.json()).error).toBe('INVALID_R2_UPLOAD_TOKEN');
    expect(watchdogWrites).toHaveLength(0);
  });

  it('2. Falls back seamlessly to Supabase Storage ktn-media on valid signed PUT /api/ktn/r2/put?mt (credentials omitted) when KTN_MEDIA_R2 is unbound after presign, serves file back, and maps missing Supabase objects to 404', async () => {
    const sbObjects = new Map<string, { bytes: Uint8Array; contentType: string }>();

    const mockFetch: typeof fetch = async (input, init) => {
      const reqObj = input instanceof Request ? input : null;
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || reqObj?.method || 'GET').toUpperCase();

      if (urlStr.startsWith(`${SB_ORIGIN}/rest/v1/ktn_students`)) {
        return new Response(
          JSON.stringify([
            {
              email: 'hv.r2fallback@khongtunhi.com',
              name: 'Học Viên R2 Fallback',
              code: 'HV31438',
              class_code: 'KTN-HSK1-A1',
              enrolled_classes: ['KTN-HSK1-A1'],
              status: 'active',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.startsWith(`${SB_ORIGIN}/rest/v1/`)) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr === `${SB_ORIGIN}/storage/v1/bucket` && method === 'POST') {
        return new Response(JSON.stringify({ name: 'ktn-media' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const sbObjPrefix = `${SB_ORIGIN}/storage/v1/object/ktn-media/`;
      if (urlStr.startsWith(sbObjPrefix)) {
        const key = urlStr
          .slice(sbObjPrefix.length)
          .split('/')
          .map((seg) => decodeURIComponent(seg))
          .join('/');

        if (method === 'POST' || method === 'PUT') {
          const rawBody = init?.body ?? (reqObj ? await reqObj.arrayBuffer() : new ArrayBuffer(0));
          let bytes: Uint8Array;
          if (rawBody instanceof Uint8Array) {
            bytes = rawBody;
          } else if (rawBody instanceof ArrayBuffer) {
            bytes = new Uint8Array(rawBody);
          } else if (rawBody && typeof (rawBody as ReadableStream).getReader === 'function') {
            const ab = await new Response(rawBody as ReadableStream).arrayBuffer();
            bytes = new Uint8Array(ab);
          } else {
            bytes = new Uint8Array(Buffer.from(rawBody as any));
          }
          const hdrs = new Headers(init?.headers || reqObj?.headers);
          sbObjects.set(key, {
            bytes,
            contentType: hdrs.get('content-type') || 'application/octet-stream',
          });
          return new Response(JSON.stringify({ Key: `ktn-media/${key}` }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        if (method === 'GET' || method === 'HEAD') {
          const found = sbObjects.get(key);
          if (!found) {
            return new Response(
              JSON.stringify({ statusCode: '404', error: 'not_found', message: 'Object not found' }),
              { status: 400, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response(method === 'HEAD' ? null : (found.bytes as unknown as BodyInit), {
            status: 200,
            headers: {
              'Content-Type': found.contentType,
              'Content-Length': String(found.bytes.byteLength),
            },
          });
        }
      }

      return new Response('not mocked', { status: 404 });
    };

    globalThis.fetch = mockFetch;
    const worker = loadWorkerInstance({ fetchImpl: mockFetch });

    const baseEnv = {
      KTN_SESSION_SECRET: 'ktn-v31438-session-secret',
      KTN_MEDIA_SECRET: 'ktn-v31438-media-secret',
      SUPABASE_URL: SB_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-v31438',
      IZTEACH_VENDOR_ID: '3529cd2b-7af6-4fda-887c-392a79393d6a',
    };
    const r2PresignEnv = {
      ...baseEnv,
      KTN_MEDIA_R2: {
        async put() {
          return {};
        },
        async get() {
          return null;
        },
      },
    };

    const studentToken = await signTestSessionToken(
      { email: 'hv.r2fallback@khongtunhi.com', name: 'Học Viên R2 Fallback', role: 'student' },
      baseEnv.KTN_SESSION_SECRET
    );

    // Presign while R2 binding was active (issues /api/ktn/r2/put?mt=...)
    const presignRes = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/forum/upload-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          fileName: 'anh-bai-tap.png',
          fileType: 'image/png',
          fileSize: 16,
          scope: 'forum',
        }),
      }),
      r2PresignEnv
    );
    expect(presignRes.status).toBe(200);
    const presignData = await presignRes.json();
    expect(presignData.signedUrl).toContain('/api/ktn/r2/put?mt=');

    // Client sends PUT /api/ktn/r2/put?mt=... with credentials: 'omit' (no Cookie/Authorization)
    // onto an isolate where KTN_MEDIA_R2 is unbound (wrangler.toml default).
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4, 5, 6, 7, 8]);
    const putRes = await worker.fetch(
      new Request(presignData.signedUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'image/png',
          'Content-Length': String(pngBytes.byteLength),
        },
        body: pngBytes,
      }),
      baseEnv
    );
    expect(putRes.status).toBe(200);
    const putJson = await putRes.json();
    expect(putJson.ok).toBe(true);
    expect(putJson.storage).toBe('supabase');
    expect(putJson.size).toBe(pngBytes.byteLength);
    expect(putJson.fileUrl).toBe(presignData.fileUrl);

    // Disguised HTML payload on the same signed token is still blocked with 400 DANGEROUS_FILE_TYPE
    const disguisedRes = await worker.fetch(
      new Request(presignData.signedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png' },
        body: new TextEncoder().encode('<!DOCTYPE html><script>alert(1)</script>'),
      }),
      baseEnv
    );
    expect(disguisedRes.status).toBe(400);
    expect((await disguisedRes.json()).error).toBe('DANGEROUS_FILE_TYPE');

    // Large >4 MiB streaming PUT also falls back cleanly to Supabase Storage without R2
    const streamLen = 4 * 1024 * 1024 + 512;
    const largeChunk = new Uint8Array(streamLen);
    largeChunk.set([0, 0, 0, 24, 102, 116, 121, 112], 0);
    const streamReq = new Request(`${KTN_ORIGIN}/api/ktn/r2/put?mt=valid`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': String(streamLen),
      },
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(largeChunk.subarray(0, 1024));
          controller.enqueue(largeChunk.subarray(1024));
          controller.close();
        },
      }),
      // @ts-ignore Node fetch duplex
      duplex: 'half',
    });
    const streamPutRes = await handleR2DirectPut(
      streamReq,
      new URL(streamReq.url),
      baseEnv,
      {
        jsonResponse: (d: unknown, status = 200) =>
          new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } }),
        verifyR2UploadToken: async () => ({
          r: 'forum/v1/stu/clip-large.mp4',
          max: 50 * 1024 * 1024,
          ct: 'video/mp4',
        }),
        getMediaSecret: () => baseEnv.KTN_MEDIA_SECRET,
      }
    );
    expect(streamPutRes.status).toBe(200);
    const streamPutJson = await streamPutRes.json();
    expect(streamPutJson.storage).toBe('supabase');
    expect(streamPutJson.size).toBe(streamLen);
    expect(sbObjects.get('forum/v1/stu/clip-large.mp4')?.bytes.byteLength).toBe(streamLen);

    // Reading the uploaded forum image via /api/ktn/media/r2/* succeeds as guest (200)
    const readRes = await worker.fetch(new Request(presignData.fileUrl), baseEnv);
    expect(readRes.status).toBe(200);
    expect(new Uint8Array(await readRes.arrayBuffer())).toEqual(pngBytes);

    // Reading a missing public key when Supabase returns HTTP 400 {"statusCode":"404","error":"not_found"} returns 404 (never 503 R2_NOT_ENABLED)
    const missingReadRes = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/media/r2/forum/v1/missing-image.png`),
      baseEnv
    );
    expect(missingReadRes.status).toBe(404);
  });

  it('3. Ignores non-bucket KTN_MEDIA_R2 string env values at presign while preserving 6-role RBAC and returning 503 R2_NOT_ENABLED only when both R2 and Supabase Storage are absent', async () => {
    expect(resolveR2Bucket({ KTN_MEDIA_R2: 'true' })).toBeNull();
    expect(resolveR2Bucket({ KTN_MEDIA_R2: '' })).toBeNull();

    const mockFetch: typeof fetch = async (input) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.startsWith(`${SB_ORIGIN}/rest/v1/ktn_teachers`)) {
        return new Response(
          JSON.stringify([
            {
              email: 'gv.r2check@khongtunhi.com',
              name: 'Cô Giáo Kiểm Tra',
              code: 'GV31438',
              status: 'active',
              active: true,
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.startsWith(`${SB_ORIGIN}/rest/v1/ktn_blog_writers`)) {
        return new Response(
          JSON.stringify([
            {
              email: 'writer.r2check@khongtunhi.com',
              name: 'Biên Tập Viên',
              active: true,
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.startsWith(`${SB_ORIGIN}/rest/v1/`)) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('not mocked', { status: 404 });
    };

    const worker = loadWorkerInstance({ fetchImpl: mockFetch });
    const misconfiguredEnv = {
      KTN_SESSION_SECRET: 'ktn-v31438-session-secret',
      KTN_MEDIA_SECRET: 'ktn-v31438-media-secret',
      SUPABASE_URL: SB_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-v31438',
      KTN_MEDIA_R2: 'true',
    };

    const teacherToken = await signTestSessionToken(
      { email: 'gv.r2check@khongtunhi.com', name: 'Cô Giáo Kiểm Tra', role: 'teacher' },
      misconfiguredEnv.KTN_SESSION_SECRET
    );
    const writerToken = await signTestSessionToken(
      { email: 'writer.r2check@khongtunhi.com', name: 'Biên Tập Viên', role: 'writer' },
      misconfiguredEnv.KTN_SESSION_SECRET
    );

    // Writer stays blocked on LMS homework upload presign (6-role RBAC intact)
    const writerHomeworkBlocked = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/homeworks/upload-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${writerToken}`,
        },
        body: JSON.stringify({ fileName: 'bt.pdf', fileType: 'application/pdf', fileSize: 1024 }),
      }),
      misconfiguredEnv
    );
    expect(writerHomeworkBlocked.status).toBe(403);
    expect((await writerHomeworkBlocked.json()).error).toBe('WRITER_SCOPE_FORBIDDEN');

    // Writer blog presign & Teacher homework presign ignore string KTN_MEDIA_R2="true" and issue working /api/ktn/upload-media Supabase URLs
    const writerBlogPresign = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/blog/upload-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${writerToken}`,
        },
        body: JSON.stringify({ fileName: 'cover.webp', fileType: 'image/webp', fileSize: 2048 }),
      }),
      misconfiguredEnv
    );
    expect(writerBlogPresign.status).toBe(200);
    const writerBlogJson = await writerBlogPresign.json();
    expect(writerBlogJson.storage).toBe('supabase');
    expect(writerBlogJson.signedUrl).toContain('/api/ktn/upload-media?mt=');

    const teacherHwPresign = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/homeworks/upload-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`,
        },
        body: JSON.stringify({ fileName: 'nhan-xet.mp3', fileType: 'audio/mpeg', fileSize: 4096 }),
      }),
      misconfiguredEnv
    );
    expect(teacherHwPresign.status).toBe(200);
    const teacherHwJson = await teacherHwPresign.json();
    expect(teacherHwJson.storage).toBe('supabase');
    expect(teacherHwJson.signedUrl).toContain('/api/ktn/upload-media?mt=');

    // When BOTH R2 and Supabase Storage are unconfigured, a VALID r2put token still returns 503 R2_NOT_ENABLED
    const noStorageRes = await handleR2DirectPut(
      new Request(`${KTN_ORIGIN}/api/ktn/r2/put?mt=valid`, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png' },
        body: new Uint8Array([137, 80, 78, 71]),
      }),
      new URL(`${KTN_ORIGIN}/api/ktn/r2/put?mt=valid`),
      {},
      {
        jsonResponse: (d: unknown, status = 200) =>
          new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } }),
        verifyR2UploadToken: async () => ({
          r: 'blog/v1/valid.png',
          max: 1024 * 1024,
          ct: 'image/png',
        }),
        getMediaSecret: () => 'sec',
      }
    );
    expect(noStorageRes.status).toBe(503);
    expect((await noStorageRes.json()).error).toBe('R2_NOT_ENABLED');
  });
});
