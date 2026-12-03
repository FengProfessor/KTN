#!/usr/bin/env node
/**
 * Master CLI Runner for KTN Teacher Attendance & Payroll 4-Tier Opaque-Box E2E Suite
 *
 * Usage:
 *   node tests/e2e/attendance-payroll/run-all.mjs            # Runs all 4 tiers (isolated server per tier)
 *   node tests/e2e/attendance-payroll/run-all.mjs --tier=1   # Runs Tier 1 (also supports --tier 1..4)
 *   node tests/e2e/attendance-payroll/run-all.mjs --list     # Lists all 108 tests & tier counts (no server/browser)
 *   node tests/e2e/attendance-payroll/run-all.mjs --smoke    # Verifies isolated Vite + LocalWorker + Chromium + auth + UI
 */

import fs from 'node:fs';
import {
  KTN_TEST_PASSWORD,
  REPORT_PATH,
  apiCall,
  apiLogin,
  assert,
  attachPageErrorCollector,
  createDesktopContext,
  uiLogin,
  withIsolatedRuntime,
} from './harness.mjs';
import { runTier1, tests as tier1Tests } from './tier1-feature-coverage.test.mjs';
import { runTier2, tests as tier2Tests } from './tier2-boundary-corner.test.mjs';
import { runTier3, tests as tier3Tests } from './tier3-cross-feature.test.mjs';
import { runTier4, tests as tier4Tests } from './tier4-real-world-scenarios.test.mjs';

const TIER_MAP = [
  { num: 1, name: 'Tier 1', label: 'Feature Coverage', tests: tier1Tests, run: runTier1 },
  { num: 2, name: 'Tier 2', label: 'Boundary & Corner Cases', tests: tier2Tests, run: runTier2 },
  { num: 3, name: 'Tier 3', label: 'Cross-Feature Pairwise', tests: tier3Tests, run: runTier3 },
  { num: 4, name: 'Tier 4', label: 'Real-World Scenarios', tests: tier4Tests, run: runTier4 },
];

function parseCliArgs(argv) {
  let selectedTier = null;
  let listMode = false;
  let smokeMode = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--list') {
      listMode = true;
    } else if (arg === '--smoke') {
      smokeMode = true;
    } else if (arg === '--tier') {
      const raw = argv[i + 1];
      if (!raw || !/^[1-4]$/.test(raw)) {
        return { error: `Invalid --tier value: "${raw ?? ''}". Expected 1, 2, 3, or 4.` };
      }
      selectedTier = Number(raw);
      i++;
    } else if (arg.startsWith('--tier=')) {
      const raw = arg.slice('--tier='.length);
      if (!/^[1-4]$/.test(raw)) {
        return { error: `Invalid --tier value: "${raw}". Expected 1, 2, 3, or 4.` };
      }
      selectedTier = Number(raw);
    } else {
      return { error: `Unknown argument: "${arg}"` };
    }
  }
  return { selectedTier, listMode, smokeMode, error: null };
}

function handleListMode() {
  let total = 0;
  console.log('KTN Attendance & Payroll Opaque-Box E2E Suite — Test Inventory');
  console.log('==============================================================');
  for (const t of TIER_MAP) {
    console.log(`\n${t.name}: ${t.label} (${t.tests.length} tests)`);
    for (const tc of t.tests) {
      console.log(`  - ${tc.fullTitle || `${tc.id}: ${tc.title}`}`);
    }
    total += t.tests.length;
  }
  console.log('\n==============================================================');
  console.log(
    `Counts: Tier 1=${tier1Tests.length}, Tier 2=${tier2Tests.length}, Tier 3=${tier3Tests.length}, Tier 4=${tier4Tests.length}, Total=${total}`
  );
  process.exit(0);
}

async function handleSmokeMode() {
  const startedAt = Date.now();
  console.log('[Smoke] Booting isolated Vite + LocalWorker + Playwright Chromium...');
  await withIsolatedRuntime(async ({ baseUrl, port, browser, apiContext }) => {
    console.log(`[Smoke] Server ready on ${baseUrl} (port ${port})`);

    const coursesRes = await apiCall(apiContext, baseUrl, '/api/ktn/courses');
    assert(coursesRes.status === 200, `Expected /api/ktn/courses 200, got ${coursesRes.status}`);
    console.log('[Smoke] GET /api/ktn/courses -> 200 OK');

    const adminAuth = await apiLogin(apiContext, baseUrl, 'quanly@khongtunhi.com', KTN_TEST_PASSWORD);
    assert(Boolean(adminAuth.token), 'Admin login missing token');
    console.log('[Smoke] POST /api/ktn/auth/login (Admin) -> 200 OK');

    const teacherAuth = await apiLogin(apiContext, baseUrl, 'linh.lam@khongtunhi.com', KTN_TEST_PASSWORD);
    assert(Boolean(teacherAuth.token), 'Teacher linh.lam login missing token');
    const thuHaAuth = await apiLogin(apiContext, baseUrl, 'thu.ha@khongtunhi.com', KTN_TEST_PASSWORD);
    assert(Boolean(thuHaAuth.token), 'Teacher thu.ha login missing token');
    console.log('[Smoke] POST /api/ktn/auth/login (Teachers linh.lam & thu.ha) -> 200 OK');

    const ctx = await createDesktopContext(browser);
    const page = await ctx.newPage();
    const collector = attachPageErrorCollector(page);
    try {
      await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="login-email-input"]', { timeout: 15000 });
      console.log('[Smoke] /login rendered cleanly');

      await uiLogin(page, baseUrl, 'thu.ha@khongtunhi.com', KTN_TEST_PASSWORD);
      await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="teacher-home"]', { timeout: 15000 });
      console.log('[Smoke] / [data-testid="teacher-home"] rendered cleanly');

      collector.assertClean('smoke');
    } finally {
      await ctx.close();
    }
  });
  const sec = ((Date.now() - startedAt) / 1000).toFixed(2);
  console.log(`[Smoke] PASSED cleanly in ${sec}s with zero dangling processes.`);
  process.exit(0);
}

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.error) {
    console.error(`[Runner] ${parsed.error}`);
    process.exit(2);
  }
  if (parsed.listMode) {
    handleListMode();
    return;
  }
  if (parsed.smokeMode) {
    await handleSmokeMode();
    return;
  }

  const startedAt = Date.now();
  const tiersToRun = parsed.selectedTier
    ? TIER_MAP.filter((t) => t.num === parsed.selectedTier)
    : TIER_MAP;

  console.log('╔════════════════════════════════════════════════════════════════════╗');
  console.log('║   KTN ATTENDANCE & PAYROLL — 4-TIER OPAQUE-BOX E2E TEST SUITE      ║');
  console.log('╚════════════════════════════════════════════════════════════════════╝');
  console.log(
    `Mode: ${parsed.selectedTier ? `Tier ${parsed.selectedTier} only` : 'All Tiers (1–4, isolated server per tier)'}`
  );

  const results = [];
  for (const tier of tiersToRun) {
    console.log(`\n[Runner] Booting fresh isolated Vite + LocalWorker server for ${tier.name}...`);
    await withIsolatedRuntime(async ({ baseUrl, port, browser, apiContext }) => {
      console.log(`[Runner] ${tier.name} listening on ${baseUrl} (port ${port})`);
      const adminAuth = await apiLogin(apiContext, baseUrl, 'quanly@khongtunhi.com', KTN_TEST_PASSWORD);
      await tier.run(
        {
          baseUrl,
          port,
          browser,
          apiContext,
          adminToken: adminAuth.token,
        },
        results
      );
    });
  }

  const durationSec = Number(((Date.now() - startedAt) / 1000).toFixed(2));
  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  const passRate = total > 0 ? ((passed / total) * 100).toFixed(1) : '0.0';

  console.log('\n════════════════════════════════════════════════════════════════════');
  console.log('                        E2E EXECUTION SUMMARY                       ');
  console.log('════════════════════════════════════════════════════════════════════');
  console.log(`  Total Tests : ${total}`);
  console.log(`  Passed      : ${passed}`);
  console.log(`  Failed      : ${failed}`);
  console.log(`  Pass Rate   : ${passRate}%`);
  console.log(`  Duration    : ${durationSec}s`);
  for (const tier of tiersToRun) {
    const tRows = results.filter((r) => r.tier === tier.name);
    const tPass = tRows.filter((r) => r.passed).length;
    console.log(`  ${tier.name} (${tier.label}): ${tPass}/${tRows.length}`);
  }
  console.log('════════════════════════════════════════════════════════════════════\n');

  const report = {
    suite: 'KTN Attendance & Payroll 4-Tier Opaque-Box E2E',
    timestamp: new Date().toISOString(),
    durationSeconds: durationSec,
    summary: { total, passed, failed, passRate: `${passRate}%` },
    results,
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
  console.log(`[Runner] Report written: ${REPORT_PATH}`);

  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('[Runner] Fatal error:', err);
  process.exit(1);
});
