// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { KTN_CENTER_SAMPLE_CSV } from '../../src/lib/bulkImportParser';
import { resolveStudentIntroVideoSources } from '../../src/features/onboarding/studentIntroStorage';
vi.mock('cloudflare:workers', () => ({
  DurableObject: class DurableObject {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

// @ts-ignore
import { KtnArenaMatchDO, ROOM_ACTIVE_TTL_MS, ROOM_FINISHED_TTL_MS } from '../../../../arena-match-do.mjs';
// @ts-ignore
import { pruneEphemeralDlpState, PROTECTED_DLP_PREFIXES } from '../../../../dlp-maintenance-worker.mjs';
// @ts-ignore
import { deleteR2AttachmentByUrl, handleR2DirectPut, resolveR2Bucket } from '../../../../r2-media-worker.mjs';

describe('Đợt 2 & Đợt 3: PII Purge, CDN Intro Videos, R2 Streaming, DO Alarm & DLP Maintenance', () => {
  it('KTN_CENTER_SAMPLE_CSV uses strictly synthetic 0900000xxx phone numbers', () => {
    const phones = KTN_CENTER_SAMPLE_CSV.match(/\b0\d{8,10}\b/g) || [];
    expect(phones.length).toBeGreaterThanOrEqual(8);
    expect(phones.every((p) => p.startsWith('0900000'))).toBe(true);
    expect(KTN_CENTER_SAMPLE_CSV).not.toContain('0983983320');
    expect(KTN_CENTER_SAMPLE_CSV).not.toContain('0948000580');
  });

  it('resolveStudentIntroVideoSources prefers CloudFront CDN on live host for both VI and EN', () => {
    const origWin = (globalThis as { window?: unknown }).window;
    try {
      (globalThis as { window: unknown }).window = { location: { hostname: 'khongtunhi.com' } };
      const viDesktop = resolveStudentIntroVideoSources('desktop', 'vi');
      const enMobile = resolveStudentIntroVideoSources('mobile', 'en');
      expect(viDesktop[0]).toContain('d21acfi38wn3iy.cloudfront.net');
      expect(viDesktop[0]).toContain('student-intro-desktop.mp4');
      expect(enMobile[0]).toContain('d21acfi38wn3iy.cloudfront.net');
      expect(enMobile[0]).toContain('student-intro-mobile-en.mp4');
    } finally {
      (globalThis as { window?: unknown }).window = origWin;
    }
  });

  it('r2-media-worker resolves KTN_MEDIA_R2, deletes keys safely, and streams large PUT bodies', async () => {
    const deletedKeys: string[] = [];
    const putCalls: Array<{ key: string; body: unknown }> = [];
    const env = {
      KTN_MEDIA_R2: {
        delete: async (k: string) => { deletedKeys.push(k); },
        put: async (k: string, body: unknown) => { putCalls.push({ key: k, body }); },
      },
    };
    expect(resolveR2Bucket(env)).toBe(env.KTN_MEDIA_R2);

    const okDel = await deleteR2AttachmentByUrl(
      env,
      'https://khongtunhi.com/api/ktn/media/r2/chat/v1/room/video.mp4?kind=video',
      (u: string) => ({ baseUrl: u.split('?')[0] })
    );
    expect(okDel).toBe(true);
    expect(deletedKeys).toEqual(['chat/v1/room/video.mp4']);

    const largeStream = new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array(1024));
        c.close();
      },
    });
    const putReq = new Request('http://localhost/api/ktn/r2/put?mt=tok', {
      method: 'PUT',
      headers: { 'content-length': String(5 * 1024 * 1024), 'content-type': 'video/mp4' },
      body: largeStream,
      // @ts-ignore node fetch duplex
      duplex: 'half',
    });
    const res = await handleR2DirectPut(putReq, new URL(putReq.url), env, {
      jsonResponse: (d: unknown, status = 200) => new Response(JSON.stringify(d), { status }),
      verifyR2UploadToken: async () => ({ r: 'chat/v1/room/clip.mp4', max: 50 * 1024 * 1024, ct: 'video/mp4' }),
      getMediaSecret: () => 'sec',
    });
    expect(res.status).toBe(200);
    expect(putCalls.length).toBe(1);
    expect(putCalls[0].key).toBe('chat/v1/room/clip.mp4');
    // Stream was passed directly instead of materialized ArrayBuffer
    expect(putCalls[0].body instanceof ArrayBuffer).toBe(false);
  });

  it('KtnArenaMatchDO schedules TTL alarms and cleans storage in alarm()', async () => {
    const storeMap = new Map<string, unknown>();
    const scheduledAlarms: number[] = [];
    let deleteAllCalled = false;
    const mockCtx = {
      storage: {
        get: async (k: string) => storeMap.get(k),
        put: async (k: string, v: unknown) => { storeMap.set(k, v); },
        setAlarm: async (ts: number) => { scheduledAlarms.push(ts); },
        deleteAll: async () => {
          deleteAllCalled = true;
          storeMap.clear();
        },
      },
      getWebSockets: () => [],
      acceptWebSocket: () => {},
    };

    const arenaDo = new KtnArenaMatchDO(mockCtx, {});
    const initReq = new Request('http://do/init', {
      method: 'POST',
      body: JSON.stringify({ matchId: 'M-1', status: 'active' }),
    });
    const initRes = await arenaDo.fetch(initReq);
    expect(initRes.status).toBe(200);
    expect(scheduledAlarms.length).toBeGreaterThanOrEqual(1);
    const alarmTs = scheduledAlarms[scheduledAlarms.length - 1];
    expect(alarmTs - Date.now()).toBeGreaterThan(ROOM_FINISHED_TTL_MS);
    expect(alarmTs - Date.now()).toBeLessThanOrEqual(ROOM_ACTIVE_TTL_MS + 1000);

    await arenaDo.alarm();
    expect(deleteAllCalled).toBe(true);
    expect(storeMap.size).toBe(0);
  });

  it('pruneEphemeralDlpState prunes only expired ephemeral prefixes and protects permanent config', async () => {
    const calledPaths: string[] = [];
    const mockSupabaseRequest = vi.fn(async (_env: unknown, path: string, opts?: { method?: string }) => {
      calledPaths.push(`${opts?.method || 'GET'} ${path}`);
      return { ok: true, data: [{ id: '1' }] };
    });

    const summary = await pruneEphemeralDlpState({}, mockSupabaseRequest, Date.parse('2026-12-13T15:00:00Z'));
    expect(summary.ok).toBe(true);
    expect(summary.errors).toEqual([]);
    expect(Object.keys(summary.prunedByPrefix)).toEqual([
      'PUSH_EVENT_DEDUP',
      'AUTH_REVOKED',
      'PROVISIONING_JOB',
      'CLASS_CREATE_IDEMPOTENCY',
      'CLASS_REMINDER_LOG',
    ]);
    const authReq = calledPaths.find((p) => p.includes('AUTH_REVOKED'));
    expect(authReq).toContain('id=not.like.REVOKED_BEFORE_*&id=not.like.REVOKED_EMAIL_*');
    for (const protectedPrefix of PROTECTED_DLP_PREFIXES) {
      expect(calledPaths.some((p) => p.includes(protectedPrefix))).toBe(false);
    }
  });
});
