#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walkFiles(dir, predicate) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', '_local-archive'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, predicate));
    else if (entry.isFile() && predicate(full)) out.push(full);
  }
  return out;
}

// 1. Three-way SW parity: root sw.js <-> apps/ktn-web-v2/public/sw.js <-> Worker buildSwScript()
const swRoot = path.join(ROOT_DIR, 'sw.js');
const swPublic = path.join(ROOT_DIR, 'apps', 'ktn-web-v2', 'public', 'sw.js');
assert.ok(fs.existsSync(swRoot), 'Missing root sw.js');
assert.ok(fs.existsSync(swPublic), 'Missing apps/ktn-web-v2/public/sw.js');
const swRootBuf = fs.readFileSync(swRoot);
assert.equal(Buffer.compare(swRootBuf, fs.readFileSync(swPublic)), 0, 'sw.js parity mismatch');
const swRootNorm = swRootBuf.toString('utf8').replace(/\r\n/g, '\n').trim();
const workerSrcForSw = fs.readFileSync(path.join(ROOT_DIR, 'cloudflare-worker-sw-proxy.js'), 'utf8').replace(/\r\n/g, '\n');
const swFnStart = workerSrcForSw.indexOf('function buildSwScript(vapidPublicKey) {');
const swFnEnd = swFnStart >= 0 ? workerSrcForSw.indexOf('`.trim();\n}', swFnStart) : -1;
assert.ok(swFnStart >= 0 && swFnEnd > swFnStart, 'Missing buildSwScript() in cloudflare-worker-sw-proxy.js');
const swFnCode = workerSrcForSw.slice(swFnStart, swFnEnd + '`.trim();\n}'.length);
const swCdnMatch = swRootNorm.match(/const CDN_LOGO = '([^']+)';/);
const swVapidMatch = swRootNorm.match(/const VAPID_PUBLIC_KEY = '([^']+)';/);
assert.ok(swCdnMatch && swVapidMatch, 'Missing CDN_LOGO or VAPID_PUBLIC_KEY in sw.js');
const renderedSwNorm = new Function(
  `const CDN_LOGO = ${JSON.stringify(swCdnMatch[1])};\n` +
  `const DEFAULT_VAPID_PUBLIC_KEY = ${JSON.stringify(swVapidMatch[1])};\n` +
  swFnCode +
  `\nreturn buildSwScript(${JSON.stringify(swVapidMatch[1])});`
)().replace(/\r\n/g, '\n').trim();
assert.equal(
  renderedSwNorm,
  swRootNorm,
  'Worker buildSwScript() drift vs sw.js — keep sw.js, apps/ktn-web-v2/public/sw.js, and buildSwScript() strictly synced'
);
console.log('[OK] Three-way sw.js parity verified (root <-> apps/ktn-web-v2/public/sw.js <-> Worker buildSwScript)');

// 2. Ensure only .env.example is tracked under .env*
const trackedEnv = execFileSync('git', ['-C', ROOT_DIR, 'ls-files', '.env', '.env.*'], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
})
  .split(/\r?\n/)
  .map((s) => s.trim())
  .filter(Boolean);
assert.deepEqual(trackedEnv, ['.env.example'], `Unexpected tracked env files: ${trackedEnv.join(', ')}`);
console.log('[OK] Tracked env files = [.env.example]');

// 3. Scan apps/ktn-web-v2/src and root *.js / *.mjs for known real parent phone PII
const PII_PHONE_RE = /0983983320|0948000580|0965526556|0366753257/;
const scanTargets = [
  ...fs.readdirSync(ROOT_DIR)
    .filter((f) => /\.(?:js|mjs)$/.test(f))
    .map((f) => path.join(ROOT_DIR, f)),
  ...walkFiles(path.join(ROOT_DIR, 'apps', 'ktn-web-v2', 'src'), (f) => /\.(?:ts|tsx|js|mjs)$/.test(f)),
];
for (const filePath of scanTargets) {
  const txt = fs.readFileSync(filePath, 'utf8');
  assert.equal(PII_PHONE_RE.test(txt), false, `Real phone PII found in ${path.relative(ROOT_DIR, filePath)}`);
}
console.log(`[OK] Zero real parent phone PII across ${scanTargets.length} source files`);

// 4. Verify zero destructive DDL on core production tables across supabase/migrations/*.sql
const migFiles = walkFiles(path.join(ROOT_DIR, 'supabase', 'migrations'), (f) => f.endsWith('.sql'));
for (const migPath of migFiles) {
  const sql = fs.readFileSync(migPath, 'utf8');
  assert.equal(
    /\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?(?:ktn_orders|ktn_students|ktn_courses|ktn_consultations)\b/i.test(sql),
    false,
    `Unexpected DROP TABLE in ${path.relative(ROOT_DIR, migPath)}`
  );
  assert.equal(
    /\bTRUNCATE\s+(?:TABLE\s+)?(?:public\.)?(?:ktn_orders|ktn_students|ktn_courses|ktn_consultations)\b/i.test(sql),
    false,
    `Unexpected TRUNCATE in ${path.relative(ROOT_DIR, migPath)}`
  );
}
console.log(`[OK] Zero destructive DDL across ${migFiles.length} SQL migrations`);

// 5. Block RegExp lookbehind (?<= / (?<!) in browser client sources & compiled bundles (crashes iOS Safari < 16.4)
const BROWSER_LOOKBEHIND_RE = /\(\?<[=!]/;
const browserTargets = [
  ...walkFiles(path.join(ROOT_DIR, 'apps', 'ktn-web-v2', 'src'), (f) => /\.(?:ts|tsx|js|mjs)$/.test(f)),
  ...walkFiles(path.join(ROOT_DIR, 'flashcards'), (f) => f.endsWith('.js') && !f.includes(`${path.sep}tests${path.sep}`)),
  ...['index.html', 'giasu.html', 'consultation-page.mjs', 'blog-public-page.mjs', 'watchdog-dashboard-page.mjs']
    .map((f) => path.join(ROOT_DIR, f))
    .filter((f) => fs.existsSync(f)),
  ...walkFiles(path.join(ROOT_DIR, 'apps', 'ktn-web-v2', 'dist', 'assets'), (f) => f.endsWith('.js')),
];
for (const browserFile of browserTargets) {
  const src = fs.readFileSync(browserFile, 'utf8');
  assert.equal(
    BROWSER_LOOKBEHIND_RE.test(src),
    false,
    `iOS Safari < 16.4 incompatible RegExp lookbehind found in ${path.relative(ROOT_DIR, browserFile)}`
  );
}
console.log(`[OK] Zero RegExp lookbehinds across ${browserTargets.length} browser source/bundle files`);

// 6. Three-way version parity: package.json <-> X-KTN-Worker-Version <-> KTN_CLIENT_APP_VERSION
const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
const pkgVer = String(rootPkg.version || '').trim();
assert.ok(/^\d+\.\d+\.\d+$/.test(pkgVer), `Invalid root package.json version: ${pkgVer}`);
const workerEntrySrc = fs.readFileSync(path.join(ROOT_DIR, 'cloudflare-worker-sw-proxy.js'), 'utf8');
const workerVerMatch = workerEntrySrc.match(/'X-KTN-Worker-Version':\s*'ktn-prod-v([^']+)'/);
assert.ok(workerVerMatch, 'Missing X-KTN-Worker-Version in cloudflare-worker-sw-proxy.js');
assert.equal(
  workerVerMatch[1],
  pkgVer,
  `Version mismatch: package.json=${pkgVer} vs X-KTN-Worker-Version=${workerVerMatch[1]}`
);
const reporterSrc = fs.readFileSync(
  path.join(ROOT_DIR, 'apps', 'ktn-web-v2', 'src', 'lib', 'clientErrorReporter.ts'),
  'utf8'
);
const clientVerMatch = reporterSrc.match(/export const KTN_CLIENT_APP_VERSION = '([^']+)'/);
assert.ok(clientVerMatch, 'Missing KTN_CLIENT_APP_VERSION in clientErrorReporter.ts');
assert.equal(
  clientVerMatch[1],
  pkgVer,
  `Version mismatch: package.json=${pkgVer} vs KTN_CLIENT_APP_VERSION=${clientVerMatch[1]}`
);
console.log(`[OK] Three-way version parity verified (${pkgVer})`);

// 7. Supabase JSONB filter syntax & known nonexistent column guard
const rootServerFiles = fs
  .readdirSync(ROOT_DIR)
  .filter((f) => /\.(?:js|mjs)$/.test(f))
  .map((f) => path.join(ROOT_DIR, f));
const BAD_JSONB_CS_RE = /\b(?:enrolled_classes|assigned_classes|aliases)\.cs\.\{/;
const BAD_ORDER_COL_RE = /\blast_provisioning_error\b/;
for (const srvFile of rootServerFiles) {
  const txt = fs.readFileSync(srvFile, 'utf8');
  const rel = path.relative(ROOT_DIR, srvFile);
  assert.equal(
    BAD_JSONB_CS_RE.test(txt),
    false,
    `Invalid Postgres text[] .cs.{...} filter on JSONB column found in ${rel} — use .cs.\${encodeURIComponent(JSON.stringify([val]))}`
  );
  assert.equal(
    BAD_ORDER_COL_RE.test(txt),
    false,
    `Nonexistent column last_provisioning_error found in ${rel} — ktn_orders uses last_sync_error`
  );
}
console.log(`[OK] Zero invalid JSONB .cs.{...} filters or nonexistent ktn_orders columns across ${rootServerFiles.length} server files`);

// 8. CORS custom header parity for client headers sent by ktnApiClient.ts
const corsBlockMatch = workerEntrySrc.match(/const CORS_HEADERS = \{[\s\S]*?\};/);
assert.ok(corsBlockMatch, 'Missing CORS_HEADERS block in cloudflare-worker-sw-proxy.js');
const corsBlock = corsBlockMatch[0];
for (const reqHdr of [
  'X-KTN-Client-Screen',
  'X-KTN-DRM-Token',
  'X-KTN-Await-Push',
  'X-KTN-Test-Mode',
  'X-KTN-QA-Simulated-Now',
]) {
  assert.ok(
    corsBlock.includes(reqHdr),
    `CORS_HEADERS missing required Access-Control-Allow-Headers entry: ${reqHdr}`
  );
}
assert.ok(
  /Access-Control-Expose-Headers[\s\S]*X-KTN-Request-Id/.test(corsBlock),
  'CORS_HEADERS missing Access-Control-Expose-Headers: X-KTN-Request-Id'
);
console.log('[OK] CORS_HEADERS custom header & X-KTN-Request-Id expose parity verified');

// 9. Public i18n runtime parity: public-i18n-runtime.js <-> public-i18n-bundle.mjs
const i18nRuntimePath = path.join(ROOT_DIR, 'public-i18n-runtime.js');
const i18nBundlePath = path.join(ROOT_DIR, 'public-i18n-bundle.mjs');
assert.ok(fs.existsSync(i18nRuntimePath), 'Missing public-i18n-runtime.js');
assert.ok(fs.existsSync(i18nBundlePath), 'Missing public-i18n-bundle.mjs');
const i18nRuntimeNorm = fs.readFileSync(i18nRuntimePath, 'utf8').replace(/\r\n/g, '\n');
const i18nBundleSrc = fs.readFileSync(i18nBundlePath, 'utf8').replace(/\r\n/g, '\n');
const i18nBundleMatch = i18nBundleSrc.match(/export const PUBLIC_I18N_RUNTIME_JS = (".*");/s);
assert.ok(i18nBundleMatch, 'Invalid public-i18n-bundle.mjs export format');
const i18nBundleNorm = JSON.parse(i18nBundleMatch[1]).replace(/\r\n/g, '\n');
assert.equal(
  i18nBundleNorm,
  i18nRuntimeNorm,
  'public-i18n-bundle.mjs out of sync with public-i18n-runtime.js'
);
console.log('[OK] public-i18n-runtime.js <-> public-i18n-bundle.mjs parity verified');
