import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

describe('Cloudflare R2 storage cutover and Web V2 deploy fallback', () => {
  it('enables KTN_MEDIA_R2 binding (ktn-media) in wrangler.toml', () => {
    const wrangler = readRepoFile('wrangler.toml');
    expect(wrangler).toMatch(/^\[\[r2_buckets\]\]/m);
    expect(wrangler).toMatch(/^\s*binding\s*=\s*"KTN_MEDIA_R2"/m);
    expect(wrangler).toMatch(/^\s*bucket_name\s*=\s*"ktn-media"/m);
  });

  it('allows session-proofs on R2 PUT while keeping releases read-only for end users', () => {
    const r2Worker = readRepoFile('r2-media-worker.mjs');
    const safeRegexMatch = r2Worker.match(/SAFE_R2_KEY_REGEX\s*=\s*([^\n;]+)/);
    expect(safeRegexMatch).toBeTruthy();
    expect(safeRegexMatch?.[1]).toContain('session-proofs');
    expect(safeRegexMatch?.[1]).not.toContain('releases');

    const proxyWorker = readRepoFile('cloudflare-worker-sw-proxy.js');
    expect(proxyWorker).toMatch(/\(homeworks\|forum\|chat\|blog\|session-proofs\|releases\)/);
    expect(proxyWorker).toContain("'session-proofs'");
  });

  it('provisions ktn-media via Cloudflare REST API with 4 retention lifecycle rules', () => {
    const setupScript = readRepoFile('scripts/setup-ktn-r2-bucket.mjs');
    expect(setupScript).toContain('/r2/buckets');
    expect(setupScript).toContain("prefix: 'chat/'");
    expect(setupScript).toContain("prefix: 'session-proofs/'");
    expect(setupScript).toContain("prefix: 'forum/'");
    expect(setupScript).toContain("prefix: 'homeworks/'");
    expect(setupScript).toContain('maxAge: 7 * 86400');
    expect(setupScript).toContain('maxAge: 45 * 86400');
  });

  it('supports automatic Cloudflare R2 fallback in deploy_ktn_react_v2_izteach.cjs and deploys Worker first in Watchdog', () => {
    const deployScript = readRepoFile('deploy_ktn_react_v2_izteach.cjs');
    expect(deployScript).toContain('uploadBufferToR2');
    expect(deployScript).toContain('encodeR2ObjectKeyPreservingSlashes');
    expect(deployScript).toContain('switchAssetsToR2');
    expect(deployScript).toContain('/api/ktn/media/r2');
    expect(deployScript).toContain('--storage');

    const watchdogScript = readRepoFile('scripts/run-watchdog-autofix.mjs');
    const r2Idx = watchdogScript.indexOf('setup-ktn-r2-bucket.mjs');
    const workerIdx = watchdogScript.indexOf("['--yes', 'wrangler', 'deploy']");
    const webV2Idx = watchdogScript.indexOf('deploy_ktn_react_v2_izteach.cjs');
    expect(r2Idx).toBeGreaterThan(-1);
    expect(workerIdx).toBeGreaterThan(r2Idx);
    expect(webV2Idx).toBeGreaterThan(workerIdx);
  });
});
