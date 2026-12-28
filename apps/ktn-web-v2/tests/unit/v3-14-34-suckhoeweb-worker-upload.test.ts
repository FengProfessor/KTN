// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
// @ts-ignore ESM root worker module
import { putObjectToSupabaseStorage } from '../../../../r2-media-worker.mjs';
// @ts-ignore Root E2E harness ESM module
import { loadWorkerInstance } from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';
// @ts-ignore Test session token helper
import { signTestSessionToken } from '../e2e/teacher-tiers/test-harness-utils.mjs';

const KTN_ORIGIN = 'https://khongtunhi.com';
const SB_ORIGIN = 'https://ktn-upload-retry.supabase.co';

describe('v3.14.34 /suc-khoe-web worker & storage upload regressions', () => {
  const origFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  it('1. Worker POST /api/ktn/upload-url accepts 150MB .mkv/.webm octet-stream and rejects 150MB .pdf', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.startsWith(`${SB_ORIGIN}/rest/v1/ktn_teachers`)) {
        return new Response(
          JSON.stringify([
            {
              email: 'gv026@khongtunhi.com',
              name: 'Cô Tào Quỳnh',
              code: 'GV026',
              status: 'active',
              is_active: true,
            },
          ]),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }
      if (urlStr.startsWith(`${SB_ORIGIN}/rest/v1/`)) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(input);
    };

    const worker = loadWorkerInstance({ fetchImpl: mockFetch });
    const env = {
      KTN_SESSION_SECRET: 'ktn-v31434-session-secret',
      KTN_MEDIA_SECRET: 'ktn-v31434-media-secret',
      SUPABASE_URL: SB_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-test',
      IZTEACH_VENDOR_ID: '3529cd2b-7af6-4fda-887c-392a79393d6a',
    };

    const teacherToken = await signTestSessionToken(
      { email: 'gv026@khongtunhi.com', name: 'Cô Tào Quỳnh', role: 'teacher' },
      env.KTN_SESSION_SECRET
    );

    const requestUploadUrl = (fileName: string, fileType: string, fileSize: number) =>
      worker.fetch(
        new Request(`${KTN_ORIGIN}/api/ktn/upload-url`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${teacherToken}`,
          },
          body: JSON.stringify({ fileName, fileType, fileSize, scope: 'chat' }),
        }),
        env
      );

    const size150Mb = 150 * 1024 * 1024;
    const mkvRes = await requestUploadUrl('bai-giang.mkv', 'application/octet-stream', size150Mb);
    expect(mkvRes.status).toBe(200);

    const webmRes = await requestUploadUrl('quay-man-hinh.webm', 'application/octet-stream', size150Mb);
    expect(webmRes.status).toBe(200);

    const pdfRes = await requestUploadUrl('sach-lon.pdf', 'application/pdf', size150Mb);
    expect(pdfRes.status).toBe(400);
    const pdfJson = await pdfRes.json();
    expect(pdfJson.error).toBe('FILE_SIZE_LIMIT_EXCEEDED');
  });

  it('2. putObjectToSupabaseStorage retries transient 502 -> 503 -> 200 on buffered bytes and stops at attempt 1 for 413', async () => {
    const env = {
      SUPABASE_URL: SB_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-test',
    };
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

    let transientAttempts = 0;
    globalThis.fetch = (async () => {
      transientAttempts += 1;
      if (transientAttempts === 1) return new Response('bad gateway', { status: 502 });
      if (transientAttempts === 2) return new Response('service unavailable', { status: 503 });
      return new Response(JSON.stringify({ Key: 'ktn-media/teaching-proofs/a.webp' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const okRes = await putObjectToSupabaseStorage(
      env,
      'teaching-proofs/a.webp',
      bytes,
      'image/webp',
      'ktn-media',
      { retryDelaysMs: [0, 0] }
    );
    expect(okRes.ok).toBe(true);
    expect(transientAttempts).toBe(3);

    let payloadTooLargeAttempts = 0;
    globalThis.fetch = (async () => {
      payloadTooLargeAttempts += 1;
      return new Response('Payload too large', { status: 413 });
    }) as typeof fetch;

    const tooLargeRes = await putObjectToSupabaseStorage(
      env,
      'teaching-proofs/big.webp',
      bytes,
      'image/webp',
      'ktn-media',
      { retryDelaysMs: [0, 0] }
    );
    expect(tooLargeRes.ok).toBe(false);
    expect(tooLargeRes.status).toBe(413);
    expect(tooLargeRes.error).toBe('FILE_TOO_LARGE');
    expect(payloadTooLargeAttempts).toBe(1);
  });
});
