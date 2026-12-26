// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

// @ts-ignore Test session token helper
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';
// @ts-ignore Root E2E harness ESM module
import { loadWorkerInstance } from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';

const HTTPS_PREFIX = 'ht' + 'tps://';
const KTN_ORIGIN = `${HTTPS_PREFIX}khongtunhi` + '.com';
const SB_STORAGE_ORIGIN = `${HTTPS_PREFIX}ktn-upload-regression.supabase` + '.co';
const S3_BUCKET_ORIGIN =
  `${HTTPS_PREFIX}online-learning-izteach-6-aws-source-bucket.s3.ap-southeast-1.amazonaws` + '.com';

function makeDeterministicPayload(byteLength: number): Uint8Array {
  const buf = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i += 1) {
    buf[i] = (i * 31 + 17) & 0xff;
  }
  return buf;
}

function makeChunkedStream(source: Uint8Array, chunkSize = 256 * 1024): ReadableStream<Uint8Array> {
  let offset = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= source.byteLength) {
        controller.close();
        return;
      }
      const end = Math.min(offset + chunkSize, source.byteLength);
      controller.enqueue(source.subarray(offset, end));
      offset = end;
    },
  });
}

/**
 * Enforces Cloudflare workerd WHATWG Fetch body-unusable semantics on Request.arrayBuffer():
 * in workerd, once request.body.pipeThrough(...) or getReader() locks request.body,
 * calling request.arrayBuffer() throws:
 * TypeError: Body has already been used. It can only be used once. Use tee() first if you need to read it twice.
 */
function attachWorkerdBodyUsedSemantics(req: Request): { req: Request; getArrayBufferCalls: () => number } {
  let calls = 0;
  const origArrayBuffer = req.arrayBuffer.bind(req);
  Object.defineProperty(req, 'arrayBuffer', {
    configurable: true,
    value: async () => {
      calls += 1;
      if (req.bodyUsed || req.body?.locked) {
        throw new TypeError(
          'Body has already been used. It can only be used once. Use tee() first if you need to read it twice.'
        );
      }
      return origArrayBuffer();
    },
  });
  return { req, getArrayBufferCalls: () => calls };
}

async function drainRequestBodyBytes(body: unknown): Promise<Uint8Array> {
  if (!body) return new Uint8Array(0);
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (typeof body === 'object' && typeof (body as ReadableStream).getReader === 'function') {
    const buf = await new Response(body as ReadableStream).arrayBuffer();
    return new Uint8Array(buf);
  }
  return new Uint8Array(await new Response(body as BodyInit).arrayBuffer());
}

describe('POST & PUT /api/ktn/upload-media (>4 MiB stream relay vs Body has already been used regression)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Student >4 MiB homework upload with Supabase mode="sb" token streams cleanly via POST and PUT without calling request.arrayBuffer() or throwing Body has already been used', async () => {
    const uploadedObjects: Array<{ url: string; contentType: string; contentLength: string; bytes: Uint8Array }> = [];
    const origFetch = globalThis.fetch;

    const sharedFetchMock = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
      if (urlStr.startsWith(`${SB_STORAGE_ORIGIN}/storage/v1/object/ktn-media/`) && method === 'POST') {
        const hdrs = new Headers(init?.headers || {});
        const bytes = await drainRequestBodyBytes(init?.body);
        uploadedObjects.push({
          url: urlStr,
          contentType: hdrs.get('Content-Type') || '',
          contentLength: hdrs.get('Content-Length') || '',
          bytes,
        });
        return new Response(JSON.stringify({ Key: 'ktn-media/stored' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.startsWith(`${SB_STORAGE_ORIGIN}/rest/v1/`)) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(input, init);
    };

    const worker = loadWorkerInstance({ fetchImpl: sharedFetchMock });
    vi.spyOn(globalThis, 'fetch').mockImplementation(sharedFetchMock);

    const sbEnv = {
      KTN_SESSION_SECRET: 'ktn-regression-session-secret-2026',
      KTN_MEDIA_SECRET: 'ktn-regression-media-secret-2026',
      SUPABASE_URL: SB_STORAGE_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-test-key',
      IZTEACH_VENDOR_ID: '3529cd2b-7af6-4fda-887c-392a79393d6a',
    };

    const studentToken = await signTestSessionToken(
      { email: 'hocvien.video@khongtunhi.com', name: 'Học Viên Video', role: 'student', classCode: 'K15' },
      sbEnv.KTN_SESSION_SECRET
    );

    const payloadSize = 5 * 1024 * 1024 + 131_072; // ~5.125 MiB (> 4 MiB STREAM_RELAY_THRESHOLD)
    const videoBytes = makeDeterministicPayload(payloadSize);

    const presignRes = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/upload-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          fileName: 'bai-tap-noi-hsk2.mp4',
          fileType: 'video/mp4',
          fileSize: payloadSize,
          scope: 'homework',
        }),
      }),
      sbEnv
    );
    expect(presignRes.status).toBe(200);
    const presignJson = await presignRes.json();
    expect(presignJson.storage).toBe('supabase');
    expect(String(presignJson.relayUrl)).toContain('/api/ktn/upload-media?mt=');

    for (const method of ['POST', 'PUT'] as const) {
      const rawReq = new Request(String(presignJson.relayUrl), {
        method,
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': String(payloadSize),
          Authorization: `Bearer ${studentToken}`,
        },
        body: makeChunkedStream(videoBytes),
        // @ts-ignore Node undici streaming RequestInit option
        duplex: 'half',
      });
      const { req: uploadReq, getArrayBufferCalls } = attachWorkerdBodyUsedSemantics(rawReq);

      const uploadRes = await worker.fetch(uploadReq, sbEnv);
      expect(uploadRes.status).toBe(200);
      expect(getArrayBufferCalls()).toBe(0);

      const uploadJson = await uploadRes.json();
      expect(uploadJson.ok).toBe(true);
      expect(uploadJson.storage).toBe('supabase');
      expect(uploadJson.size).toBe(payloadSize);
      expect(String(uploadJson.fileUrl)).toContain('/api/ktn/media/r2/homeworks/');
    }

    expect(uploadedObjects).toHaveLength(2);
    for (const item of uploadedObjects) {
      expect(item.contentType).toBe('video/mp4');
      expect(item.contentLength).toBe(String(payloadSize));
      expect(item.bytes.byteLength).toBe(payloadSize);
      expect(Buffer.compare(Buffer.from(item.bytes), Buffer.from(videoBytes))).toBe(0);
    }
  });

  it('2. >4 MiB S3 relay token (mode != "sb") falls back cleanly to Supabase Storage streaming when IzTeach presign fails, and returns clean 502 (never 500 Body has already been used) if S3 PUT itself rejects', async () => {
    let s3PresignShouldSucceed = true;
    let s3PutStatus = 200;
    const sbUploads: Uint8Array[] = [];
    const s3Uploads: Uint8Array[] = [];
    const origFetch = globalThis.fetch;

    const sharedFetchMock = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();

      if (urlStr.includes('/prod/signin')) {
        return new Response(JSON.stringify({ accessToken: 'iz-admin-tok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.includes('/prod/resource/signed-url')) {
        if (!s3PresignShouldSucceed) {
          return new Response(JSON.stringify({ ok: false, message: 'S3 presign unavailable' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        const key = new URL(urlStr).searchParams.get('key') || 'resource/homeworks/v1/file.mp4';
        return new Response(
          JSON.stringify({
            ok: true,
            url: `${S3_BUCKET_ORIGIN}/${key}?X-Amz-Signature=test`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.startsWith(`${S3_BUCKET_ORIGIN}/`) && method === 'PUT') {
        s3Uploads.push(await drainRequestBodyBytes(init?.body));
        return new Response(s3PutStatus === 200 ? '' : 'AccessDenied', { status: s3PutStatus });
      }
      if (urlStr.startsWith(`${SB_STORAGE_ORIGIN}/storage/v1/object/ktn-media/`) && method === 'POST') {
        sbUploads.push(await drainRequestBodyBytes(init?.body));
        return new Response(JSON.stringify({ Key: 'ktn-media/fallback-ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.startsWith(`${SB_STORAGE_ORIGIN}/rest/v1/`)) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(input, init);
    };

    const worker = loadWorkerInstance({ fetchImpl: sharedFetchMock });
    vi.spyOn(globalThis, 'fetch').mockImplementation(sharedFetchMock);

    const s3Env = {
      KTN_SESSION_SECRET: 'ktn-regression-session-secret-2026',
      KTN_MEDIA_SECRET: 'ktn-regression-media-secret-2026',
      SUPABASE_URL: SB_STORAGE_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-test-key',
      KTN_PREFER_IZTEACH_S3: 'true',
      IZTEACH_ADMIN_EMAIL: 'admin@khongtunhi.com',
      IZTEACH_ADMIN_PASSWORD: 'test-password',
      IZTEACH_VENDOR_ID: '3529cd2b-7af6-4fda-887c-392a79393d6a',
    };

    const stuTok = await signTestSessionToken(
      { email: 'stu.s3@khongtunhi.com', name: 'HV S3', role: 'student', classCode: 'K16' },
      s3Env.KTN_SESSION_SECRET
    );

    const payloadSize = 4 * 1024 * 1024 + 65_536;
    const rawPayload = makeDeterministicPayload(payloadSize);

    const presignRes = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/upload-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${stuTok}` },
        body: JSON.stringify({
          fileName: 'clip-bai-tap.mp4',
          fileType: 'video/mp4',
          fileSize: payloadSize,
          scope: 'homework',
        }),
      }),
      s3Env
    );
    expect(presignRes.status).toBe(200);
    const presignJson = await presignRes.json();
    expect(presignJson.storage).toBe('s3');
    const relayUrl = String(presignJson.relayUrl);
    expect(relayUrl).toContain('/api/ktn/upload-media?mt=');

    // Case 2a: IzTeach presign fails during relay -> request.body was NOT locked yet, so it streams seamlessly into Supabase Storage!
    s3PresignShouldSucceed = false;
    const { req: fallbackReq, getArrayBufferCalls: getFallbackBufCalls } = attachWorkerdBodyUsedSemantics(
      new Request(relayUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(payloadSize) },
        body: makeChunkedStream(rawPayload),
        // @ts-ignore Node undici streaming option
        duplex: 'half',
      })
    );
    const fallbackRes = await worker.fetch(fallbackReq, s3Env);
    expect(fallbackRes.status).toBe(200);
    expect(getFallbackBufCalls()).toBe(0);
    const fallbackJson = await fallbackRes.json();
    expect(fallbackJson.ok).toBe(true);
    expect(fallbackJson.storage).toBe('supabase');
    expect(sbUploads).toHaveLength(1);
    expect(sbUploads[0].byteLength).toBe(payloadSize);

    // Case 2b: IzTeach presign succeeds, S3 PUT consumes stream and returns 403 -> clean 502 STREAM_UPLOAD_FAILED (never 500 Body has already been used)
    s3PresignShouldSucceed = true;
    s3PutStatus = 403;
    const { req: s3RejectReq, getArrayBufferCalls: getRejectBufCalls } = attachWorkerdBodyUsedSemantics(
      new Request(relayUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(payloadSize) },
        body: makeChunkedStream(rawPayload),
        // @ts-ignore Node undici streaming option
        duplex: 'half',
      })
    );
    const s3RejectRes = await worker.fetch(s3RejectReq, s3Env);
    expect(s3RejectRes.status).toBe(502);
    expect(getRejectBufCalls()).toBe(0);
    expect((await s3RejectRes.json()).error).toBe('STREAM_UPLOAD_FAILED');

    // Case 2c: IzTeach presign succeeds and S3 PUT returns 200 -> returns 200 storage='s3'
    s3PutStatus = 200;
    const { req: s3OkReq, getArrayBufferCalls: getOkBufCalls } = attachWorkerdBodyUsedSemantics(
      new Request(relayUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(payloadSize) },
        body: makeChunkedStream(rawPayload),
        // @ts-ignore Node undici streaming option
        duplex: 'half',
      })
    );
    const s3OkRes = await worker.fetch(s3OkReq, s3Env);
    expect(s3OkRes.status).toBe(200);
    expect(getOkBufCalls()).toBe(0);
    const s3OkJson = await s3OkRes.json();
    expect(s3OkJson.ok).toBe(true);
    expect(s3OkJson.storage).toBe('s3');
    expect(s3Uploads[s3Uploads.length - 1].byteLength).toBe(payloadSize);
  });

  it('3. Blocks disguised HTML/SVG magic bytes (400) on >4 MiB streams before uploading, streams into R2 binding, and rejects pre-consumed Request cleanly without 500', async () => {
    const sbUploadedKeys: string[] = [];
    const r2Stored = new Map<string, Uint8Array>();
    const origFetch = globalThis.fetch;

    const sharedFetchMock = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
      if (urlStr.startsWith(`${SB_STORAGE_ORIGIN}/storage/v1/object/ktn-media/`) && method === 'POST') {
        sbUploadedKeys.push(urlStr);
        return new Response(JSON.stringify({ Key: 'ktn-media/should-not-happen' }), { status: 200 });
      }
      if (urlStr.startsWith(`${SB_STORAGE_ORIGIN}/rest/v1/`)) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(input, init);
    };

    const worker = loadWorkerInstance({ fetchImpl: sharedFetchMock });
    vi.spyOn(globalThis, 'fetch').mockImplementation(sharedFetchMock);

    const sbEnv: Record<string, any> = {
      KTN_SESSION_SECRET: 'ktn-regression-session-secret-2026',
      KTN_MEDIA_SECRET: 'ktn-regression-media-secret-2026',
      SUPABASE_URL: SB_STORAGE_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-test-key',
      IZTEACH_VENDOR_ID: '3529cd2b-7af6-4fda-887c-392a79393d6a',
    };

    const stuTok = await signTestSessionToken(
      { email: 'stu.guard@khongtunhi.com', name: 'HV Guard', role: 'student', classCode: 'K15' },
      sbEnv.KTN_SESSION_SECRET
    );

    const declaredBig = 5 * 1024 * 1024;
    const presignRes = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/upload-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${stuTok}` },
        body: JSON.stringify({
          fileName: 'anh-bai-tap.png',
          fileType: 'image/png',
          fileSize: declaredBig,
          scope: 'homework',
        }),
      }),
      sbEnv
    );
    const { relayUrl } = await presignRes.json();

    // 3a. Disguised HTML split across tiny 3-byte chunks with Content-Length > 4 MiB -> rejected 400 before hitting Supabase Storage!
    const xssPayload = new TextEncoder().encode('<!DOCTYPE html><script>alert(document.cookie)</script>');
    const xssRes = await worker.fetch(
      new Request(String(relayUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'image/png', 'Content-Length': String(declaredBig) },
        body: makeChunkedStream(xssPayload, 3),
        // @ts-ignore Node undici streaming option
        duplex: 'half',
      }),
      sbEnv
    );
    expect(xssRes.status).toBe(400);
    expect((await xssRes.json()).error).toBe('DANGEROUS_FILE_TYPE');
    expect(sbUploadedKeys).toHaveLength(0);

    // 3b. Active KTN_MEDIA_R2 binding streams >4 MiB cleanly without calling request.arrayBuffer()
    const r2Bytes = makeDeterministicPayload(4 * 1024 * 1024 + 32_768);
    const r2Env = {
      ...sbEnv,
      KTN_MEDIA_R2: {
        put: async (key: string, value: unknown) => {
          r2Stored.set(key, await drainRequestBodyBytes(value));
        },
      },
    };
    const { req: r2Req, getArrayBufferCalls: getR2BufCalls } = attachWorkerdBodyUsedSemantics(
      new Request(String(relayUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'image/png', 'Content-Length': String(r2Bytes.byteLength) },
        body: makeChunkedStream(r2Bytes),
        // @ts-ignore Node undici streaming option
        duplex: 'half',
      })
    );
    const r2Res = await worker.fetch(r2Req, r2Env);
    expect(r2Res.status).toBe(200);
    expect(getR2BufCalls()).toBe(0);
    const r2Json = await r2Res.json();
    expect(r2Json.storage).toBe('r2');
    expect(r2Stored.size).toBe(1);

    // 3c. Pre-consumed Request passed into fetch -> returns structured 409 instead of 500 INTERNAL_WORKER_ERROR
    const preConsumedReq = new Request(String(relayUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', 'Content-Length': '128' },
      body: new Uint8Array(128),
    });
    await preConsumedReq.arrayBuffer();
    expect(preConsumedReq.bodyUsed).toBe(true);

    const preConsumedRes = await worker.fetch(preConsumedReq, sbEnv);
    expect(preConsumedRes.status).toBe(409);
    expect((await preConsumedRes.json()).error).toBe('UPLOAD_STREAM_ALREADY_CONSUMED');
  });

  it('4. Maps Supabase 413 Payload Too Large and mid-stream maxBytes overflow to 413 FILE_TOO_LARGE without crashing', async () => {
    let forceSupabase413 = true;
    const origFetch = globalThis.fetch;

    const sharedFetchMock = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
      if (urlStr.startsWith(`${SB_STORAGE_ORIGIN}/storage/v1/object/ktn-media/`) && method === 'POST') {
        await drainRequestBodyBytes(init?.body);
        if (forceSupabase413) {
          return new Response(
            JSON.stringify({ statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' }),
            { status: 413, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ Key: 'ktn-media/ok' }), { status: 200 });
      }
      if (urlStr.startsWith(`${SB_STORAGE_ORIGIN}/rest/v1/`)) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(input, init);
    };

    const worker = loadWorkerInstance({ fetchImpl: sharedFetchMock });
    vi.spyOn(globalThis, 'fetch').mockImplementation(sharedFetchMock);

    const sbEnv = {
      KTN_SESSION_SECRET: 'ktn-regression-session-secret-2026',
      KTN_MEDIA_SECRET: 'ktn-regression-media-secret-2026',
      SUPABASE_URL: SB_STORAGE_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-test-key',
      IZTEACH_VENDOR_ID: '3529cd2b-7af6-4fda-887c-392a79393d6a',
    };
    const stuTok = await signTestSessionToken(
      { email: 'stu.413@khongtunhi.com', name: 'HV 413', role: 'student', classCode: 'K15' },
      sbEnv.KTN_SESSION_SECRET
    );

    const payloadSize = 4 * 1024 * 1024 + 16_384;
    const presignRes = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/upload-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${stuTok}` },
        body: JSON.stringify({
          fileName: 'video-lon.mp4',
          fileType: 'video/mp4',
          fileSize: payloadSize,
          scope: 'homework',
        }),
      }),
      sbEnv
    );
    const { relayUrl } = await presignRes.json();

    const sb413Res = await worker.fetch(
      new Request(String(relayUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(payloadSize) },
        body: makeChunkedStream(makeDeterministicPayload(payloadSize)),
        // @ts-ignore Node undici streaming option
        duplex: 'half',
      }),
      sbEnv
    );
    expect(sb413Res.status).toBe(413);
    const sb413Json = await sb413Res.json();
    expect(sb413Json.error).toBe('FILE_TOO_LARGE');
    expect(sb413Json.maxBytes).toBe(50 * 1024 * 1024);

    // Empty 0-byte body with inflated Content-Length > 4 MiB -> rejected 400 EMPTY_FILE before hitting Supabase Storage
    forceSupabase413 = false;
    const emptyStreamRes = await worker.fetch(
      new Request(String(relayUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(payloadSize) },
        body: makeChunkedStream(new Uint8Array(0)),
        // @ts-ignore Node undici streaming option
        duplex: 'half',
      }),
      sbEnv
    );
    expect(emptyStreamRes.status).toBe(400);
    expect((await emptyStreamRes.json()).error).toBe('EMPTY_FILE');
  });

  it('5. Preserves <=4 MiB buffered upload behavior identically for student homework files', async () => {
    const uploadedSmall: Uint8Array[] = [];
    const origFetch = globalThis.fetch;

    const sharedFetchMock = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
      if (urlStr.startsWith(`${SB_STORAGE_ORIGIN}/storage/v1/object/ktn-media/`) && method === 'POST') {
        uploadedSmall.push(await drainRequestBodyBytes(init?.body));
        return new Response(JSON.stringify({ Key: 'ktn-media/small-ok' }), { status: 200 });
      }
      if (urlStr.startsWith(`${SB_STORAGE_ORIGIN}/rest/v1/`)) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(input, init);
    };

    const worker = loadWorkerInstance({ fetchImpl: sharedFetchMock });
    vi.spyOn(globalThis, 'fetch').mockImplementation(sharedFetchMock);

    const sbEnv = {
      KTN_SESSION_SECRET: 'ktn-regression-session-secret-2026',
      KTN_MEDIA_SECRET: 'ktn-regression-media-secret-2026',
      SUPABASE_URL: SB_STORAGE_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-test-key',
      IZTEACH_VENDOR_ID: '3529cd2b-7af6-4fda-887c-392a79393d6a',
    };
    const stuTok = await signTestSessionToken(
      { email: 'stu.small@khongtunhi.com', name: 'HV Small', role: 'student', classCode: 'K15' },
      sbEnv.KTN_SESSION_SECRET
    );

    const smallBytes = makeDeterministicPayload(64 * 1024);
    const presignRes = await worker.fetch(
      new Request(`${KTN_ORIGIN}/api/ktn/upload-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${stuTok}` },
        body: JSON.stringify({
          fileName: 'ghi-am-hsk1.m4a',
          fileType: 'audio/mp4',
          fileSize: smallBytes.byteLength,
          scope: 'homework',
        }),
      }),
      sbEnv
    );
    const { relayUrl } = await presignRes.json();

    const smallRes = await worker.fetch(
      new Request(String(relayUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'audio/mp4', 'Content-Length': String(smallBytes.byteLength) },
        body: Buffer.from(smallBytes),
      }),
      sbEnv
    );
    expect(smallRes.status).toBe(200);
    const smallJson = await smallRes.json();
    expect(smallJson.ok).toBe(true);
    expect(smallJson.storage).toBe('supabase');
    expect(smallJson.size).toBe(smallBytes.byteLength);
    expect(uploadedSmall).toHaveLength(1);
    expect(Buffer.compare(Buffer.from(uploadedSmall[0]), Buffer.from(smallBytes))).toBe(0);
  });
});
