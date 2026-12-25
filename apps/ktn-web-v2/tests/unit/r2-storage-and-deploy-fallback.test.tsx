import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
// @ts-ignore
import { deleteR2AttachmentByUrl } from '../../../../r2-media-worker.mjs';

const REPO_ROOT = path.resolve(__dirname, '../../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

describe('Zero-card Supabase Storage fallback and optional Cloudflare R2 cutover', () => {
  it('keeps [[r2_buckets]] commented in wrangler.toml so deploys succeed without R2 activation', () => {
    const wrangler = readRepoFile('wrangler.toml');
    expect(wrangler).not.toMatch(/^\s*\[\[r2_buckets\]\]/m);
    expect(wrangler).toContain('# [[r2_buckets]]');
    expect(wrangler).toContain('# binding = "KTN_MEDIA_R2"');
    expect(wrangler).toContain('# bucket_name = "ktn-media"');
  });

  it('provides Supabase Storage put/get/cleanup helpers and keeps releases read-only for end users', () => {
    const r2Worker = readRepoFile('r2-media-worker.mjs');
    const safeRegexMatch = r2Worker.match(/SAFE_R2_KEY_REGEX\s*=\s*([^\n;]+)/);
    expect(safeRegexMatch).toBeTruthy();
    expect(safeRegexMatch?.[1]).toContain('session-proofs');
    expect(safeRegexMatch?.[1]).not.toContain('releases');

    expect(r2Worker).toContain("export const SUPABASE_MEDIA_BUCKET = 'ktn-media'");
    expect(r2Worker).toContain('export async function putObjectToSupabaseStorage');
    expect(r2Worker).toContain('export async function getObjectFromSupabaseStorage');
    expect(r2Worker).toContain('export async function cleanupExpiredSupabaseMedia');
    expect(r2Worker).toContain('7 * 86400 * 1000');
    expect(r2Worker).toContain('365 * 86400 * 1000');
  });

  it('falls back to Supabase Storage on media upload, serves /api/ktn/media/r2/ with Edge Cache, and runs daily cleanup', () => {
    const proxyWorker = readRepoFile('cloudflare-worker-sw-proxy.js');
    expect(proxyWorker).toMatch(/\(homeworks\|forum\|chat\|blog\|session-proofs\|releases\)/);
    expect(proxyWorker).toContain("storage: 'supabase'");
    expect(proxyWorker).toContain('putObjectToSupabaseStorage(env, sbKey, bodyBuf, contentType)');
    expect(proxyWorker).toMatch(/getObjectFromSupabaseStorage\(\s*env,\s*safeKey/);
    expect(proxyWorker).toContain('cleanupExpiredSupabaseMedia(env, scheduledMs)');
  });

  it('exposes authenticated /api/ktn/watchdog/release-asset with gzip octet-stream WAF bypass and falls back automatically during Web V2 deploy', () => {
    const watchdogWorker = readRepoFile('watchdog-worker.mjs');
    expect(watchdogWorker).toContain("path === '/api/ktn/watchdog/release-asset'");
    expect(watchdogWorker).toContain('constantTimeEqual(incomingSecret, config.autofixSecret)');
    expect(watchdogWorker).toContain('gzipCompressBuffer(bodyBuf)');
    expect(watchdogWorker).toContain("putObjectToSupabaseStorage(env, rawKey, compressedBuf, 'application/octet-stream')");

    const proxyWorker = readRepoFile('cloudflare-worker-sw-proxy.js');
    expect(proxyWorker).toContain('maybeGunzipBuffer(rawBuf, safeKey)');

    const deployScript = readRepoFile('deploy_ktn_react_v2_izteach.cjs');
    expect(deployScript).toContain('uploadBufferToWorkerStorage');
    expect(deployScript).toContain('/api/ktn/watchdog/release-asset?key=');
    expect(deployScript).toContain('uploadBufferToR2');
    expect(deployScript).toContain('/api/ktn/media/r2');

    const watchdogScript = readRepoFile('scripts/run-watchdog-autofix.mjs');
    expect(watchdogScript).toContain('hasActiveR2Binding');
    const r2Idx = watchdogScript.indexOf('setup-ktn-r2-bucket.mjs');
    const workerIdx = watchdogScript.indexOf("['--yes', 'wrangler', 'deploy']");
    const webV2Idx = watchdogScript.indexOf('deploy_ktn_react_v2_izteach.cjs');
    expect(r2Idx).toBeGreaterThan(-1);
    expect(workerIdx).toBeGreaterThan(r2Idx);
    expect(webV2Idx).toBeGreaterThan(workerIdx);
  });

  it('deletes expired chat media from Supabase Storage when R2 is unbound and refuses to delete releases/', async () => {
    const deletedPayloads: Array<{ url: string; body: any }> = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      deletedPayloads.push({
        url: urlStr,
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      return new Response(JSON.stringify([{ name: 'ok' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    try {
      const sbEnv = {
        SUPABASE_URL: 'https://ktn-delete-test.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
      };
      const deletedChat = await deleteR2AttachmentByUrl(
        sbEnv,
        'https://khongtunhi.com/api/ktn/media/r2/chat/vendor/room/old-clip.mp4#kind=video',
        (raw: string) => ({ baseUrl: raw.split('#')[0] })
      );
      expect(deletedChat).toBe(true);
      expect(deletedPayloads.length).toBe(1);
      expect(deletedPayloads[0].url).toContain('/storage/v1/object/ktn-media');
      expect(deletedPayloads[0].body).toEqual({ prefixes: ['chat/vendor/room/old-clip.mp4'] });

      const refusedRelease = await deleteR2AttachmentByUrl(
        sbEnv,
        'https://khongtunhi.com/api/ktn/media/r2/releases/v3/assets/index.js',
        (raw: string) => ({ baseUrl: raw.split('#')[0] })
      );
      expect(refusedRelease).toBe(false);
      expect(deletedPayloads.length).toBe(1);

      const refusedExternal = await deleteR2AttachmentByUrl(
        sbEnv,
        'https://d21acfi38wn3iy.cloudfront.net/resource/chat/vendor/old.mp4',
        (raw: string) => ({ baseUrl: raw.split('#')[0] })
      );
      expect(refusedExternal).toBe(false);
      expect(deletedPayloads.length).toBe(1);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('wires R2 and Supabase Storage fallback into blog-worker upload-url and mirror-image', () => {
    const blogWorker = readRepoFile('blog-worker.mjs');
    expect(blogWorker).toContain('deps?.buildR2PresignResponse');
    expect(blogWorker).toContain('deps?.buildSupabaseUploadPresignResponse');
    expect(blogWorker).toContain('putObjectToSupabaseStorage(env, mediaKey, bytes, realMime)');

    const proxyWorker = readRepoFile('cloudflare-worker-sw-proxy.js');
    expect(proxyWorker).toContain('buildSupabaseUploadPresignResponse,');
  });
});
