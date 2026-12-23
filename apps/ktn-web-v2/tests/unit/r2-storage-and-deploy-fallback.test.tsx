import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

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
    expect(r2Worker).toContain('45 * 86400 * 1000');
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
});
