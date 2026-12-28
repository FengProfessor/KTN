#!/usr/bin/env node
/**
 * Syncs KTN SemVer (3.x.y) across the 3 code version files checked by Gate #6.
 *
 * Usage:
 *   node scripts/bump-version.mjs 3.14.35
 *   node scripts/bump-version.mjs --dry-run 3.14.35
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const targetVersion = args.find((a) => !a.startsWith('--'))?.trim() || '';

if (!/^\d+\.\d+\.\d+$/.test(targetVersion)) {
  console.error('Usage: node scripts/bump-version.mjs [--dry-run] <X.Y.Z>');
  process.exit(1);
}

const targets = [
  {
    rel: 'package.json',
    re: /("version"\s*:\s*")\d+\.\d+\.\d+(")/,
    repl: `$1${targetVersion}$2`,
  },
  {
    rel: 'cloudflare-worker-sw-proxy.js',
    re: /('X-KTN-Worker-Version'\s*:\s*'ktn-prod-v)\d+\.\d+\.\d+(')/,
    repl: `$1${targetVersion}$2`,
  },
  {
    rel: 'apps/ktn-web-v2/src/lib/clientErrorReporter.ts',
    re: /(export const KTN_CLIENT_APP_VERSION = ')\d+\.\d+\.\d+(';)/,
    repl: `$1${targetVersion}$2`,
  },
];

const planned = [];
for (const t of targets) {
  const full = path.join(ROOT_DIR, t.rel);
  if (!fs.existsSync(full)) {
    console.error(`[bump-version] Missing file: ${t.rel}`);
    process.exit(1);
  }
  const src = fs.readFileSync(full, 'utf8');
  if (!t.re.test(src)) {
    console.error(`[bump-version] Version pattern not found in: ${t.rel}`);
    process.exit(1);
  }
  const match = src.match(t.re);
  const next = src.replace(t.re, t.repl);
  planned.push({ rel: t.rel, full, changed: next !== src, before: match?.[0] || '', next });
}

for (const item of planned) {
  if (dryRun) {
    console.log(
      `[bump-version] [DRY-RUN] ${item.rel}: ${item.changed ? `would update (${item.before} -> ${targetVersion})` : `already ${targetVersion}`}`
    );
  } else if (item.changed) {
    fs.writeFileSync(item.full, item.next, 'utf8');
    console.log(`[bump-version] Updated ${item.rel} -> ${targetVersion}`);
  } else {
    console.log(`[bump-version] Unchanged ${item.rel} (already ${targetVersion})`);
  }
}

console.log(
  `[bump-version] Reminder: prepend "## [${targetVersion}] - YYYY-MM-DD" to CHANGELOG.md and run "npm run check:security".`
);
