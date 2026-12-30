import crypto from 'node:crypto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HomeworkPanel } from '../../src/features/learning/components/HomeworkPanel';
import {
  clearStoredSession,
  ktnApi,
  saveStoredSession,
} from '../../src/services/api/ktnApiClient';
import { setLastClientActionForTest } from '../../src/lib/clientErrorReporter';
import { useUiStore } from '../../src/stores/useUiStore';
// @ts-ignore ESM root worker module
import { handleR2DirectPut, putObjectToSupabaseStorage } from "../../../../r2-media-worker.mjs";
// @ts-ignore Root E2E harness ESM module (node:vm + node:crypto, zero esbuild)
import { loadWorkerInstance } from '../../../../tests/e2e-zalo-crm/harness/worker-client.mjs';

const KTN_ORIGIN = 'https://khongtunhi.com';
const SB_ORIGIN = 'https://ktn-hw-upload-fix.supabase.co';
const SESSION_SECRET = 'ktn-hw-upload-session-secret-2026';
const MEDIA_SECRET = 'ktn-hw-upload-media-secret-2026';

function signHmacToken(
  payload: Record<string, unknown>,
  secret: string
): string {
  const bodyB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', secret)
    .update(bodyB64)
    .digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

function signJwtForJsdom(
  payload: Record<string, unknown>,
  secret = SESSION_SECRET
): string {
  const nowMs = Date.now();
  return signHmacToken(
    {
      ...payload,
      jti: `sess_${nowMs}_hwtest123456`,
      authTime: nowMs,
      iat: nowMs,
      exp: nowMs + 3600_000,
    },
    secret
  );
}

describe('Homework storage upload HTTP 400 (/classrooms student upload) regressions', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    clearStoredSession();
    setLastClientActionForTest('');
    useUiStore.setState({ toasts: [], isDemoMode: false });
    delete (globalThis as Record<string, unknown>).__ktnHwUploadCache;
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    delete (window as unknown as { __KTN_ENABLE_WATCHDOG_IN_TEST__?: boolean })
      .__KTN_ENABLE_WATCHDOG_IN_TEST__;
    clearStoredSession();
    vi.restoreAllMocks();
  });

  it('1. End-to-end Worker + uploadHomeworkFile handles double-dot/trailing-dot/overlong filenames and non-IANA MIME aliases without HTTP 400 while blocking real ../ traversal', async () => {
    const storedObjects = new Map<string, { bytes: Uint8Array; contentType: string }>();

    const mockFetch: typeof fetch = async (input, init) => {
      const urlStr =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const method = String(
        init?.method || (input instanceof Request ? input.method : 'GET')
      ).toUpperCase();

      if (urlStr.startsWith(`${SB_ORIGIN}/storage/v1/object/ktn-media/`)) {
        const encodedKey = urlStr.slice(
          `${SB_ORIGIN}/storage/v1/object/ktn-media/`.length
        );
        const decodedKey = encodedKey
          .split('/')
          .map((s) => decodeURIComponent(s))
          .join('/');
        if (method === 'POST' || method === 'PUT') {
          const hdrs = new Headers(init?.headers || {});
          const buf = new Uint8Array(
            await new Response(init?.body as BodyInit).arrayBuffer()
          );
          storedObjects.set(decodedKey, {
            bytes: buf,
            contentType: hdrs.get('Content-Type') || 'application/octet-stream',
          });
          return new Response(JSON.stringify({ Key: `ktn-media/${decodedKey}` }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (method === 'GET' || method === 'HEAD') {
          const hit = storedObjects.get(decodedKey);
          if (!hit) return new Response('Not found', { status: 404 });
          return new Response(method === 'HEAD' ? null : (hit.bytes as unknown as BodyInit), {
            status: 200,
            headers: {
              'Content-Type': hit.contentType,
              'Content-Length': String(hit.bytes.byteLength),
            },
          });
        }
      }

      if (urlStr.startsWith(`${SB_ORIGIN}/rest/v1/`)) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Unhandled upstream', { status: 502 });
    };

    const worker = loadWorkerInstance({ fetchImpl: mockFetch });
    const env = {
      KTN_SESSION_SECRET: SESSION_SECRET,
      KTN_MEDIA_SECRET: MEDIA_SECRET,
      SUPABASE_URL: SB_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-key',
      IZTEACH_VENDOR_ID: '3529cd2b-7af6-4fda-887c-392a79393d6a',
    };

    const studentToken = signJwtForJsdom({
      email: 'hocvien01@khongtunhi.com',
      name: 'Nguyễn Minh An',
      role: 'student',
      classCode: 'YCT1-02',
      enrolledClasses: ['YCT1-02'],
    });

    saveStoredSession(
      {
        id: 'HV-01',
        code: 'HV01',
        email: 'hocvien01@khongtunhi.com',
        name: 'Nguyễn Minh An',
        role: 'student',
        roles: ['student'],
        token: studentToken,
        classCode: 'YCT1-02',
        hasLiveClass: true,
        hasOnlineCourses: false,
        onlineCourses: [],
      },
      studentToken
    );

    // Bridge client fetch directly into real Cloudflare Worker instance
    globalThis.fetch = (async (input, init) => {
      const urlStr =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const fullUrl = urlStr.startsWith('http')
        ? urlStr
        : `${KTN_ORIGIN}${urlStr.startsWith('/') ? '' : '/'}${urlStr}`;
      if (fullUrl.startsWith(KTN_ORIGIN)) {
        const { signal: _jsdomSignal, ...nodeInit } = init || {};
        const req =
          input instanceof Request && urlStr.startsWith('http')
            ? input
            : new Request(fullUrl, nodeInit);
        return worker.fetch(req, env);
      }
      return mockFetch(input, init);
    }) as typeof fetch;

    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    const longMessyName = `Bai_tap_vo_viet_${'a'.repeat(110)}..jpg`;
    const photoFile = new File([jpegBytes], longMessyName, { type: 'image/jpg' });

    const uploaded = await ktnApi.uploadHomeworkFile(photoFile, longMessyName);
    expect(uploaded.fileType).toBe('image/jpeg');
    expect(uploaded.fileUrl).toContain('/api/ktn/media/r2/homeworks/');
    expect(uploaded.fileUrl).not.toContain('..');

    // Owning student can read back the uploaded homework photo with 200 OK
    const readRes = await worker.fetch(
      new Request(uploaded.fileUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${studentToken}` },
      }),
      env
    );
    expect(readRes.status).toBe(200);
    expect(readRes.headers.get('Content-Type')).toBe('image/jpeg');

    // Even an already-minted s3relay token with double-dot filename succeeds (200), while real ../ segment traversal is blocked (400)
    const doubleDotRelayTok = signHmacToken(
      {
        k: 's3relay',
        s: 'resource/homeworks/v/hocvien01_khongtunhi_com/1735-anh_cu..webp',
        ct: 'image/webp',
        max: 5_000_000,
        u: 'hocvien01@khongtunhi.com',
        sc: 'homeworks',
        m: 'sb',
        exp: Date.now() + 600_000,
      },
      MEDIA_SECRET
    );
    const legacyDoubleDotPut = await worker.fetch(
      new Request(
        `${KTN_ORIGIN}/api/ktn/upload-media?mt=${encodeURIComponent(doubleDotRelayTok)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'image/webp' },
          body: jpegBytes,
        }
      ),
      env
    );
    expect(legacyDoubleDotPut.status).toBe(200);

    const traversalRelayTok = signHmacToken(
      {
        k: 's3relay',
        s: 'resource/homeworks/v/../secret.webp',
        ct: 'image/webp',
        max: 5_000_000,
        u: 'hocvien01@khongtunhi.com',
        sc: 'homeworks',
        m: 'sb',
        exp: Date.now() + 600_000,
      },
      MEDIA_SECRET
    );
    const traversalPut = await worker.fetch(
      new Request(
        `${KTN_ORIGIN}/api/ktn/upload-media?mt=${encodeURIComponent(traversalRelayTok)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'image/webp' },
          body: jpegBytes,
        }
      ),
      env
    );
    expect(traversalPut.status).toBe(400);
    const traversalJson = await traversalPut.json();
    expect(traversalJson.error).toBe('INVALID_S3_RELAY_KEY');

    // handleR2DirectPut allows double-dot filename but blocks ../ segment traversal
    const r2Stored: string[] = [];
    const r2Env = {
      KTN_MEDIA_R2: {
        put: async (k: string) => {
          r2Stored.push(k);
        },
      },
    };
    const okR2Res = await handleR2DirectPut(
      new Request(`${KTN_ORIGIN}/api/ktn/r2/put?mt=ok`, {
        method: 'PUT',
        body: jpegBytes,
      }),
      new URL(`${KTN_ORIGIN}/api/ktn/r2/put?mt=ok`),
      r2Env,
      {
        jsonResponse: (d: unknown, s = 200) =>
          new Response(JSON.stringify(d), { status: s }),
        verifyR2UploadToken: async () => ({
          k: 'r2put',
          r: 'homeworks/v/stu/1735-anh..webp',
          ct: 'image/jpg',
          max: 5_000_000,
          u: 'hocvien01@khongtunhi.com',
          sc: 'homework',
        }),
        getMediaSecret: () => MEDIA_SECRET,
      }
    );
    expect(okR2Res.status).toBe(200);
    expect(r2Stored).toEqual(['homeworks/v/stu/1735-anh..webp']);

    const badR2Res = await handleR2DirectPut(
      new Request(`${KTN_ORIGIN}/api/ktn/r2/put?mt=bad`, {
        method: 'PUT',
        body: jpegBytes,
      }),
      new URL(`${KTN_ORIGIN}/api/ktn/r2/put?mt=bad`),
      r2Env,
      {
        jsonResponse: (d: unknown, s = 200) =>
          new Response(JSON.stringify(d), { status: s }),
        verifyR2UploadToken: async () => ({
          k: 'r2put',
          r: 'homeworks/v/../stu/secret.webp',
          ct: 'image/webp',
          max: 5_000_000,
        }),
        getMediaSecret: () => MEDIA_SECRET,
      }
    );
    expect(badR2Res.status).toBe(400);
  });

  it('2. putObjectToSupabaseStorage unwraps Supabase wire-HTTP-400 errors (415 invalid_mime_type -> relax bucket + octet-stream fallback, 503 transient -> retry, 413 -> FILE_TOO_LARGE)', async () => {
    const env = {
      SUPABASE_URL: SB_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-key',
    };
    const heicBytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);

    // 2a. Wire HTTP 400 with embedded statusCode 415 invalid_mime_type -> relaxes bucket & succeeds as application/octet-stream
    const seenCalls: Array<{ method: string; url: string; contentType: string }> = [];
    globalThis.fetch = (async (input, init) => {
      const urlStr =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const method = String(init?.method || 'GET').toUpperCase();
      const hdrs = new Headers(init?.headers || {});
      const ct = hdrs.get('Content-Type') || '';
      seenCalls.push({ method, url: urlStr, contentType: ct });

      if (urlStr.endsWith('/storage/v1/bucket/ktn-media') && method === 'PUT') {
        const bodyJson = JSON.parse(String(init?.body || '{}'));
        expect(bodyJson.allowed_mime_types).toBeNull();
        return new Response(JSON.stringify({ message: 'Successfully updated' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (ct === 'image/heic') {
        return new Response(
          JSON.stringify({
            statusCode: '415',
            error: 'invalid_mime_type',
            message: 'mime type image/heic is not supported',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ Key: 'ktn-media/homeworks/v/u/vo.heic' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const mimeHealed = await putObjectToSupabaseStorage(
      env,
      'homeworks/v/u/vo.heic',
      heicBytes,
      'image/heic',
      'ktn-media',
      { retryDelaysMs: [0, 0] }
    );
    expect(mimeHealed.ok).toBe(true);
    expect(seenCalls.map((c) => `${c.method}:${c.contentType}`)).toEqual([
      'POST:image/heic',
      'PUT:application/json',
      'POST:application/octet-stream',
    ]);

    // 2b. Wire HTTP 400 wrapping transient {"statusCode":"503","error":"ServiceUnavailable"} retries and recovers
    let transientCalls = 0;
    globalThis.fetch = (async () => {
      transientCalls += 1;
      if (transientCalls === 1) {
        return new Response(
          JSON.stringify({
            statusCode: '503',
            error: 'ServiceUnavailable',
            message: 'SlowDown from upstream storage',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ Key: 'ktn-media/homeworks/v/u/ok.mp3' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const transientRecovered = await putObjectToSupabaseStorage(
      env,
      'homeworks/v/u/ok.mp3',
      heicBytes,
      'audio/mp3',
      'ktn-media',
      { retryDelaysMs: [0, 0] }
    );
    expect(transientRecovered.ok).toBe(true);
    expect(transientCalls).toBe(2);

    // 2c. Wire HTTP 400 wrapping {"statusCode":"413","message":"Maximum size exceeded"} maps to 413 FILE_TOO_LARGE
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          statusCode: '413',
          error: 'Payload too large',
          message: 'Maximum size exceeded',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const sizeErr = await putObjectToSupabaseStorage(
      env,
      'homeworks/v/u/huge.mp4',
      heicBytes,
      'video/mp4',
      'ktn-media',
      { retryDelaysMs: [0, 0] }
    );
    expect(sizeErr.ok).toBe(false);
    expect(sizeErr.status).toBe(413);
    expect(sizeErr.error).toBe('FILE_TOO_LARGE');
  });

  it('3. uploadHomeworkFile with onProgress recovers via fetch POST when XHR PUT gets proxy-mangled HTTP 400, and surfaces diagnostic message on genuine DANGEROUS_FILE_TYPE 400', async () => {
    saveStoredSession({
      id: 'HV-02',
      code: 'HV02',
      email: 'hocvien02@khongtunhi.com',
      name: 'Trần Bảo Ngọc',
      role: 'student',
      roles: ['student'],
      token: 'jwt-hv02',
      classCode: 'HSK1-05',
      hasLiveClass: true,
      hasOnlineCourses: false,
      onlineCourses: [],
    });
    (window as unknown as { __KTN_ENABLE_WATCHDOG_IN_TEST__?: boolean })
      .__KTN_ENABLE_WATCHDOG_IN_TEST__ = true;

    const OrigXHR = globalThis.XMLHttpRequest;
    const watchdogEvents: Array<Record<string, unknown>> = [];
    let xhrPutCount = 0;
    let fetchPostCount = 0;

    // Mock XHR PUT returning HTTP 400 EMPTY_FILE (simulating WebView/carrier proxy stripping PUT body)
    class MockPutFailXHR {
      status = 0;
      responseText = '';
      withCredentials = false;
      timeout = 0;
      upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = {
        onprogress: null,
      };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      ontimeout: (() => void) | null = null;
      open() {}
      setRequestHeader() {}
      getResponseHeader(name: string) {
        return name.toLowerCase() === 'x-ktn-request-id' ? 'a718fb715e90de12' : null;
      }
      send() {
        xhrPutCount += 1;
        this.status = 400;
        this.responseText = JSON.stringify({
          ok: false,
          error: 'EMPTY_FILE',
          message: 'Tệp tải lên bị rỗng (0 byte).',
        });
        setTimeout(() => this.onload?.(), 0);
      }
    }

    globalThis.XMLHttpRequest = MockPutFailXHR as unknown as typeof XMLHttpRequest;
    try {
      globalThis.fetch = (async (input, init) => {
        const urlStr =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        const method = String(init?.method || 'GET').toUpperCase();
        if (urlStr.includes('/api/ktn/watchdog/ingest')) {
          watchdogEvents.push(JSON.parse(String(init?.body || '{}')));
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        if (urlStr.includes('/api/ktn/homeworks/upload-url')) {
          return new Response(
            JSON.stringify({
              ok: true,
              storage: 'supabase',
              signedUrl: `${KTN_ORIGIN}/api/ktn/upload-media?mt=tok-hw-1`,
              relayUrl: `${KTN_ORIGIN}/api/ktn/upload-media?mt=tok-hw-1`,
              fileUrl: `${KTN_ORIGIN}/api/ktn/media/r2/homeworks/v/stu/bai1.webp`,
              signedContentType: 'image/webp',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (urlStr.includes('/api/ktn/upload-media') && method === 'POST') {
          fetchPostCount += 1;
          return new Response(
            JSON.stringify({
              ok: true,
              fileUrl: `${KTN_ORIGIN}/api/ktn/media/r2/homeworks/v/stu/bai1.webp`,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as typeof fetch;

      const progressValues: number[] = [];
      const validFile = new File([new Uint8Array([1, 2, 3, 4, 5])], 'bai-1.webp', {
        type: 'image/webp',
      });
      const okRes = await ktnApi.uploadHomeworkFile(validFile, 'bai-1.webp', (pct) => {
        progressValues.push(pct);
      });

      expect(okRes.fileUrl).toContain('/api/ktn/media/r2/homeworks/v/stu/bai1.webp');
      expect(xhrPutCount).toBe(1);
      expect(fetchPostCount).toBe(1);
      expect(progressValues).toContain(100);
      expect(watchdogEvents).toHaveLength(0);

      // Permanent DANGEROUS_FILE_TYPE 400 must NOT retry POST and must surface exact Vietnamese reason
      class MockDangerousXHR extends MockPutFailXHR {
        send() {
          this.status = 400;
          this.responseText = JSON.stringify({
            ok: false,
            error: 'DANGEROUS_FILE_TYPE',
            message: 'Nội dung tệp chứa mã HTML/SVG không được phép tải lên.',
          });
          setTimeout(() => this.onload?.(), 0);
        }
      }
      globalThis.XMLHttpRequest = MockDangerousXHR as unknown as typeof XMLHttpRequest;
      fetchPostCount = 0;

      const disguisedFile = new File([new Uint8Array([60, 115, 118, 103])], 'fake.png', {
        type: 'image/png',
      });
      await expect(
        ktnApi.uploadHomeworkFile(disguisedFile, 'fake.png', () => {})
      ).rejects.toThrow('Nội dung tệp chứa mã HTML/SVG không được phép tải lên.');
      expect(fetchPostCount).toBe(0);

      await waitFor(() => {
        expect(watchdogEvents.length).toBe(1);
      });
      expect(watchdogEvents[0].errorCode).toBe('HOMEWORK_UPLOAD_FAILED');
      expect(String(watchdogEvents[0].rawMessage)).toContain('DANGEROUS_FILE_TYPE');
    } finally {
      globalThis.XMLHttpRequest = OrigXHR;
    }
  });

  it('4. HomeworkPanel (/classrooms) blocks unreadable cloud-placeholder File handles at pick time with plain Vietnamese notice and submits normalized double-dot files cleanly', async () => {
    const onSubmitHomework = vi.fn().mockResolvedValue(undefined);
    render(
      <HomeworkPanel
        courseId="CLASS_YCT1-02"
        lessonNum={3}
        lessonTitle="Lớp YCT1-02 · Buổi 3 · Luyện viết nét cơ bản"
        classCode="YCT1-02"
        homeworkAssignment={{
          assigned: true,
          mandatory: true,
          title: 'Bài tập viết chữ Hán Buổi 3',
          instructions: 'Chụp ảnh vở viết hoặc tệp PDF gửi cô chấm.',
          allowedTypes: ['image', 'pdf', 'audio', 'text'],
          maxFiles: 5,
        }}
        existingSubmission={null}
        isSubmitting={false}
        onSubmitHomework={onSubmitHomework}
      />
    );

    const fileInput = screen.getByTestId('homework-file-input');

    // Unreadable OS/cloud placeholder file whose arrayBuffer() rejects
    const unreadableCloudFile = new File([new Uint8Array([1, 2, 3])], 'icloud-photo.heic', {
      type: 'image/heic',
    });
    Object.defineProperty(unreadableCloudFile, 'arrayBuffer', {
      value: () => Promise.reject(new DOMException('File not readable', 'NotReadableError')),
    });

    fireEvent.change(fileInput, { target: { files: [unreadableCloudFile] } });

    await waitFor(() => {
      expect(screen.getByTestId('homework-submit-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('homework-submit-error').textContent).toContain(
      'icloud-photo.heic'
    );
    expect(screen.queryByTestId('homework-selected-file-card')).not.toBeInTheDocument();

    // Valid PDF with double-dot filename gets snapshotted & normalized cleanly
    const validPdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], 'Bai_tap_3..pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput, { target: { files: [validPdf] } });

    await waitFor(() => {
      expect(screen.getByTestId('homework-selected-file-card')).toBeInTheDocument();
    });
    expect(screen.getByTestId('homework-selected-file-card').textContent).toContain(
      'Bai_tap_3.pdf'
    );

    fireEvent.click(screen.getByTestId('homework-submit-btn'));
    await waitFor(() => {
      expect(onSubmitHomework).toHaveBeenCalledTimes(1);
    });
    const submittedArg = onSubmitHomework.mock.calls[0][0];
    expect(submittedArg.fileName).toBe('Bai_tap_3.pdf');
    expect(submittedArg.submissionMode).toBe('file');
  });

  it('5. Preserves 6-role RBAC boundaries on homework presign and private /api/ktn/media/r2/homeworks/* reads', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const urlStr =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (urlStr.startsWith(`${SB_ORIGIN}/storage/v1/object/ktn-media/homeworks/`)) {
        return new Response(new Uint8Array([1, 2, 3, 4]) as unknown as BodyInit, {
          status: 200,
          headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': '4' },
        });
      }
      if (urlStr.includes('OPS_MANAGER_DIRECTORY')) {
        return new Response(
          JSON.stringify([
            {
              id: 'OPS_MGR_ops01@khongtunhi.com',
              room_id: 'OPS_MANAGER_DIRECTORY',
              sender_email: 'ops01@khongtunhi.com',
              sender_name: 'Quản lý Vận hành 01',
              blocked_content: JSON.stringify({ name: 'Quản lý Vận hành 01', active: true }),
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (urlStr.startsWith(`${SB_ORIGIN}/rest/v1/ktn_advisors`)) {
        if (urlStr.includes('tvv01')) {
          return new Response(
            JSON.stringify([{ email: 'tvv01@khongtunhi.com', name: 'TVV 01', role: 'advisor', active: true }]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.startsWith(`${SB_ORIGIN}/rest/v1/ktn_blog_writers`)) {
        if (urlStr.includes('writer01')) {
          return new Response(
            JSON.stringify([{ email: 'writer01@khongtunhi.com', name: 'Writer 01', active: true }]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.startsWith(`${SB_ORIGIN}/rest/v1/ktn_teachers`)) {
        if (urlStr.includes('gv01')) {
          return new Response(
            JSON.stringify([{ email: 'gv01@khongtunhi.com', name: 'Cô Lan', code: 'GV01', active: true }]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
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
      return new Response('Unhandled', { status: 502 });
    };

    globalThis.fetch = mockFetch;
    const worker = loadWorkerInstance({ fetchImpl: mockFetch });
    const env = {
      KTN_SESSION_SECRET: SESSION_SECRET,
      KTN_MEDIA_SECRET: MEDIA_SECRET,
      SUPABASE_URL: SB_ORIGIN,
      SUPABASE_SERVICE_ROLE_KEY: 'sb-service-role-key',
    };

    const advisorTok = signJwtForJsdom({ email: 'tvv01@khongtunhi.com', role: 'advisor' });
    const writerTok = signJwtForJsdom({ email: 'writer01@khongtunhi.com', role: 'writer' });
    const otherStudentTok = signJwtForJsdom({ email: 'hv_khac@khongtunhi.com', role: 'student' });
    const ownerStudentTok = signJwtForJsdom({ email: 'hv_chu@khongtunhi.com', role: 'student' });
    const teacherTok = signJwtForJsdom({ email: 'gv01@khongtunhi.com', role: 'teacher' });
    const opsTok = signJwtForJsdom({ email: 'ops01@khongtunhi.com', role: 'admin', adminTier: 'ops' });
    const seniorTok = signJwtForJsdom({ email: 'legacyadmin@khongtunhi.com', role: 'admin', adminTier: 'senior' });

    // Advisor & Writer are blocked (403) from homework presign
    for (const tok of [advisorTok, writerTok]) {
      const res = await worker.fetch(
        new Request(`${KTN_ORIGIN}/api/ktn/homeworks/upload-url`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
          body: JSON.stringify({ fileName: 'bai.mp3', fileType: 'audio/mpeg', fileSize: 1024 }),
        }),
        env
      );
      expect(res.status).toBe(403);
    }

    const hwAudioUrl = `${KTN_ORIGIN}/api/ktn/media/r2/homeworks/v/hv_chu_khongtunhi_com/1735-ThuAm-Bai1.webm`;

    // Advisor, Writer & Other Student are blocked (403) from private homework media
    for (const tok of [advisorTok, writerTok, otherStudentTok]) {
      const res = await worker.fetch(
        new Request(hwAudioUrl, {
          method: 'GET',
          headers: { Authorization: `Bearer ${tok}` },
        }),
        env
      );
      expect(res.status).toBe(403);
    }

    // Owner Student, Teacher, Ops Admin & Senior Admin can read (200) and audio/webm is inferred from ThuAm-*.webm stored as octet-stream
    for (const tok of [ownerStudentTok, teacherTok, opsTok, seniorTok]) {
      const res = await worker.fetch(
        new Request(hwAudioUrl, {
          method: 'GET',
          headers: { Authorization: `Bearer ${tok}` },
        }),
        env
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('audio/webm');
    }
  });
});
