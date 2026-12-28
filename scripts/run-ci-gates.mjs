#!/usr/bin/env node
/**
 * Cross-platform zero-dep runner for KTN CI quality gates.
 *
 * Usage:
 *   node scripts/run-ci-gates.mjs           # Run all 7 gates
 *   node scripts/run-ci-gates.mjs --quick   # Run fast gates (check:worker, check:security, check:evolution)
 */

import { execFileSync } from 'node:child_process';

const QUICK_GATES = ['check:worker', 'check:security', 'check:evolution'];
const FULL_GATES = [
  'check:worker',
  'check:security',
  'check:evolution',
  'verify:flashcards',
  'typecheck',
  'test:unit:ci',
  'build',
];

const isQuick = process.argv.includes('--quick');
const gates = isQuick ? QUICK_GATES : FULL_GATES;
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const totalStart = Date.now();
const results = [];

console.log(
  `[KTN CI] Running ${gates.length} gate(s) (${isQuick ? 'quick' : 'full'})...`
);

for (const gate of gates) {
  const start = Date.now();
  console.log(`\n=== [${results.length + 1}/${gates.length}] npm run ${gate} ===`);
  try {
    execFileSync(npmCmd, ['run', gate], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    const sec = ((Date.now() - start) / 1000).toFixed(1);
    results.push({ gate, ok: true, sec });
  } catch (err) {
    const sec = ((Date.now() - start) / 1000).toFixed(1);
    results.push({ gate, ok: false, sec });
    console.error(`\n[KTN CI] FAILED at "${gate}" after ${sec}s (exit ${err?.status ?? 1}).`);
    process.exit(typeof err?.status === 'number' && err.status !== 0 ? err.status : 1);
  }
}

const totalSec = ((Date.now() - totalStart) / 1000).toFixed(1);
console.log('\n=== [KTN CI] SUMMARY ===');
for (const r of results) {
  console.log(`  [PASS] ${r.gate.padEnd(20)} ${r.sec}s`);
}
console.log(`[KTN CI] ALL ${results.length}/${gates.length} GATES PASSED in ${totalSec}s`);
