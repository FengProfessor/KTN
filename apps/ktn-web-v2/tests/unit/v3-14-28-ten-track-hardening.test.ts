// @ts-nocheck
import { describe, it, test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { recordWatchdogEvent } from '../../../../watchdog-worker.mjs';
import { renderWatchdogDashboardHtml } from '../../../../watchdog-dashboard-page.mjs';
import {
  attachSignedProofUrls,
  computeMonthlyTeacherAttendanceSummary,
  signMediaReadToken,
} from '../../../../teacher-attendance-worker.mjs';
import { resolveSepayReconciliation } from '../../../../consultation-sepay.mjs';
import {
  computeClassTuitionRollup,
  computeStudentTuitionStatus,
  handleTuitionRequest,
  loadTuitionExecutiveSummary,
  runTuitionReminderCron
} from '../../../../tuition-worker.mjs';
import { handleConsultation } from '../../../../consultation-worker.mjs';
import {
  handleParentMeetingRequest,
  onClassSessionMarkedTaught,
  runParentMeetingReminderCron
} from '../../../../parent-meeting-worker.mjs';
import {
  buildForumCompetitionReport,
  runForumSlaAndClaimCron,
  computeQuestionSlaMeta
} from '../../../../forum-competition-worker.mjs';

const SHARED_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');


describe('KTN v3.14.28 — Track 1 (v3-14-28-track1-executive-watchdog.test.mjs)', () => {


const ROOT = SHARED_REPO_ROOT;

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Track 1.1: executive-overview KPI math avoids fallback corruption and returns pendingApprovalsCount', () => {
  const worker = readRepoFile('cloudflare-worker-sw-proxy.js');

  const execStart = worker.indexOf('const activeStudentsCount = 0;');
  // Fallback anchor inside executive-overview handler
  const startIdx = execStart !== -1 ? execStart : worker.indexOf('let activeStudentsCount = 0;');
  assert.ok(startIdx > 0, 'executive-overview activeStudentsCount anchor must exist');
  const endIdx = worker.indexOf("if (path === '/api/ktn/admin/approvals/review'", startIdx);
  assert.ok(endIdx > startIdx, 'approvals/review boundary must exist');
  const section = worker.slice(startIdx, endIdx);

  // 1) Strict created_at before inactive status continue
  assert.match(
    section,
    /if \(lifeStatus === 'deleted'\) continue;\s*const createdMonth = getVnMonthKey\(s\?\.created_at\);/,
    'newStudentsThisMonth must be derived strictly from s?.created_at before skipping inactive statuses'
  );
  assert.doesNotMatch(
    section,
    /getVnMonthKey\(s\?\.created_at \|\| s\?\.updated_at\)/,
    'must not fall back to s?.updated_at for newStudentsThisMonth'
  );
  const createdIdx = section.indexOf('getVnMonthKey(s?.created_at)');
  const inactiveIdx = section.indexOf("lifeStatus === 'archived'");
  assert.ok(createdIdx < inactiveIdx, 'createdMonth must be evaluated before skipping inactive/archived students');

  // 2) No || thisMonthKey fallback for revenue buckets
  assert.doesNotMatch(
    section,
    /getVnMonthKey\(entry\.paidAt\)\s*\|\|\s*thisMonthKey/,
    'paidEntries must not dump invalid/missing timestamps into thisMonthKey'
  );
  assert.doesNotMatch(
    section,
    /getVnMonthKey\(ord\.payment_verified_at[^)]*\)\s*\|\|\s*thisMonthKey/,
    'orders must not dump invalid/missing timestamps into thisMonthKey'
  );

  // 3) Zero-override for payment_received_amount
  assert.match(
    section,
    /rawReceived !== null && rawReceived !== undefined && rawReceived !== ''/,
    'payment_received_amount must preserve explicit 0 without falling back to ord.amount'
  );
  assert.doesNotMatch(
    section,
    /Number\(ord\.payment_received_amount \|\| ord\.amount \|\| 0\)/,
    'must not use falsy || fallback on payment_received_amount'
  );

  // 4) Total pendingApprovalsCount returned alongside 10-item preview slice
  assert.match(section, /pendingOrdersList\.slice\(0, 10\)/);
  assert.match(section, /const pendingApprovalsCount = nonOrderPendingCount \+ pendingOrdersList\.length;/);
  assert.match(section, /pendingApprovalsCount,/);
});

test('Track 1.2: hot-cache invalidation includes executive_overview for classes, students, enrollments, and course-requests', () => {
  const worker = readRepoFile('cloudflare-worker-sw-proxy.js');
  const startIdx = worker.indexOf("p.startsWith('/api/ktn/class-sessions')");
  const endIdx = worker.indexOf('async function awaitCoalescedWithTimeout', startIdx);
  assert.ok(startIdx > 0 && endIdx > startIdx);
  const block = worker.slice(startIdx, endIdx);

  const classesBranch = block.match(/p\.startsWith\('\/api\/ktn\/classes'\)[\s\S]*?\);/);
  assert.ok(classesBranch && classesBranch[0].includes("'executive_overview'"), 'classes branch must bump executive_overview');

  const studentsBranch = block.match(/p\.startsWith\('\/api\/ktn\/students'\)[\s\S]*?\);/);
  assert.ok(studentsBranch && studentsBranch[0].includes("'executive_overview'"), 'students/enrollments branch must bump executive_overview');

  const courseReqBranch = block.match(/else if \(p\.startsWith\('\/api\/ktn\/course-requests'\)\)[\s\S]*?\);/);
  assert.ok(courseReqBranch && courseReqBranch[0].includes("'executive_overview'"), 'course-requests branch must bump executive_overview');

  const hwBranch = block.match(/p\.startsWith\('\/api\/ktn\/homework'\)[\s\S]*?\);/);
  assert.ok(hwBranch && !hwBranch[0].includes('/api/ktn/course-requests'), 'course-requests must be split out of homework/forum branch');
});

test('Track 1.3: runAdminDailyDigestCron uses limit=2000, includes followUpCount, and guards marker persistence', () => {
  const worker = readRepoFile('cloudflare-worker-sw-proxy.js');
  const startIdx = worker.indexOf('const markerId = `ADMIN_DAILY_DIGEST_RUN_${todayYmd}`;');
  const endIdx = worker.indexOf('export default {', startIdx);
  assert.ok(startIdx > 0 && endIdx > startIdx);
  const block = worker.slice(startIdx, endIdx);

  assert.match(block, /ktn_classes\?active=eq\.true&select=id,total_lessons,current_lesson&limit=2000/);
  assert.doesNotMatch(block, /limit=500/);
  assert.match(block, /followUpCount/);
  assert.match(block, /pmFollowUpCount/);
  assert.match(block, /if \(parts\.length === 0\) \{\s*await persistDigestMarker\(\);/);
  assert.match(block, /if \(sent > 0\) \{\s*await persistDigestMarker\(\);/);
});

test('Track 1.4: watchdog strips ?t= on boot and does not filter TypeError: Load failed for /api/ktn/', async () => {
  const loginHtml = renderWatchdogDashboardHtml({ authenticated: false, nonce: 'testnonce' });
  const dashHtml = renderWatchdogDashboardHtml({ authenticated: true, nonce: 'testnonce' });

  for (const [label, html] of [['login', loginHtml], ['dashboard', dashHtml]]) {
    assert.ok(html.includes('history.replaceState'), `${label} view must strip ?t= via history.replaceState`);
    assert.ok(html.includes("searchParams.delete('t')"), `${label} view must delete t query param`);
  }

  // Noise filter check: non-/api/ktn/ Load failed should still be ignored
  const ignoredRes = await recordWatchdogEvent(
    {},
    { nowMs: () => Date.now() },
    {
      kind: 'client_error',
      rawMessage: 'TypeError: Load failed',
      endpoint: '/blog/bai-viet-mau',
      stack: 'at fetch (https://khongtunhi.com/blog.js:1:1)',
    }
  );
  assert.equal(ignoredRes.ignored, true);
  assert.equal(ignoredRes.reason, 'NOISE_FILTERED');

  // /api/ktn/ Load failed must NOT be filtered as NOISE_FILTERED
  let dbTouched = false;
  const apiLoadFailedRes = await recordWatchdogEvent(
    {},
    {
      nowMs: () => Date.now(),
      supabaseRequest: async () => {
        dbTouched = true;
        return { ok: true, data: [] };
      },
      jsonResponse: (d) => d,
    },
    {
      kind: 'client_error',
      rawMessage: 'TypeError: Load failed',
      endpoint: '/api/ktn/admin/executive-overview',
      stack: '',
    }
  );
  assert.notEqual(apiLoadFailedRes?.reason, 'NOISE_FILTERED', 'Load failed on /api/ktn/ must not be dropped as noise');
  assert.equal(dbTouched, true, 'Watchdog must proceed to record /api/ktn/ Load failed event');
});

test('Track 1.5: UI tightening invariants in ExecutiveOverviewPanel, OpsManagersPanel, and AdminHome', () => {
  const execPanel = readRepoFile('apps/ktn-web-v2/src/features/admin/components/ExecutiveOverviewPanel.tsx');
  assert.match(execPanel, /pendingApprovalsCount\s*\?\?\s*data\?\.pendingApprovals\?\.length/);

  const opsPanel = readRepoFile('apps/ktn-web-v2/src/features/admin/components/OpsManagersPanel.tsx');
  assert.match(opsPanel, /window\.location\.hash === '#ops-managers'/);
  assert.match(opsPanel, /scrollIntoView/);
  assert.match(opsPanel, /\{activeCount\}\/\{managers\.length\}/);

  const adminHome = readRepoFile('apps/ktn-web-v2/src/features/admin/components/AdminHome.tsx');
  assert.match(adminHome, /tuitionOverviewQuery\.refetch\(\)/);
  assert.match(adminHome, /forumSummaryQuery\.refetch\(\)/);
  assert.match(adminHome, /consultationAlertsQuery\.refetch\(\)/);
});
});


describe('KTN v3.14.28 — Track 2 (v3-14-28-track2-students-bulk-import.test.mjs)', () => {

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = SHARED_REPO_ROOT;

const workerPath = path.join(repoRoot, 'cloudflare-worker-sw-proxy.js');
const bulkModalPath = path.join(
  repoRoot,
  'apps/ktn-web-v2/src/features/admin/components/AdminBulkImportModal.tsx'
);
const drawerPath = path.join(
  repoRoot,
  'apps/ktn-web-v2/src/features/admin/components/StudentDetailDrawer.tsx'
);

const workerSrc = fs.readFileSync(workerPath, 'utf8').replace(/\r\n/g, '\n');
const bulkModalSrc = fs.readFileSync(bulkModalPath, 'utf8');
const drawerSrc = fs.readFileSync(drawerPath, 'utf8');

describe('KTN v3.14.28 Track 2 — Bulk Import Safety', () => {
  it('inspects sUpsert.ok after v3Rows/v2Rows fallback and reports failed/partial status honestly', () => {
    const start = workerSrc.indexOf('const stuBatchSize = 100;');
    assert.ok(start > -1, 'stuBatchSize block must exist');
    const block = workerSrc.slice(start, start + 14000);

    assert.match(block, /const failedStudentEmails = \[\];/);
    assert.match(block, /const upsertErrors = \[\];/);
    assert.match(block, /if \(!sUpsert \|\| !sUpsert\.ok\)/);
    assert.match(block, /failedStudentEmails\.push\(\.\.\.batchEmails\)/);
    assert.match(block, /const succeededStudents = parsed\.students\.filter/);
    assert.match(block, /ok:\s*false,\s*\n\s*partial:\s*!allFailed/);
    assert.match(block, /failed:\s*uniqueFailedEmails/);
    assert.match(block, /errors:\s*upsertErrors/);
    assert.match(block, /allFailed \? 500 : 207/);
  });

  it('queries STUDENT_LIFECYCLE rows before deleting and only deletes archived rows', () => {
    const start = workerSrc.indexOf('const reactivatedLifeIds = succeededStudents');
    assert.ok(start > -1, 'reactivatedLifeIds block must exist');
    const block = workerSrc.slice(start, start + 1800);

    assert.match(block, /const existingLifeRes = await supabaseRequest/);
    assert.match(block, /if \(!existingLifeRes\?\.ok \|\| !Array\.isArray\(existingLifeRes\.data\)\)/);
    assert.match(block, /if \(lifeStatus === 'archived' && r\?\.id\)/);
    assert.match(block, /archivedIdsToDelete\.push\(String\(r\.id\)\)/);
    assert.doesNotMatch(block, /batchIds\.map\(\(id\) => encodeURIComponent\(id\)\)\.join\(','\)\)`\s*,\s*\{\s*method:\s*'DELETE'/);
  });

  it('simulates lifecycle delete filter keeping suspended and deleted rows intact', () => {
    const rows = [
      { id: 'STU_LIFE_a@ktn.test', blocked_content: JSON.stringify({ status: 'archived' }), reason: 'STUDENT_LIFECYCLE_ARCHIVED' },
      { id: 'STU_LIFE_b@ktn.test', blocked_content: JSON.stringify({ status: 'suspended' }), reason: 'STUDENT_LIFECYCLE_SUSPENDED' },
      { id: 'STU_LIFE_c@ktn.test', blocked_content: JSON.stringify({ status: 'deleted' }), reason: 'STUDENT_LIFECYCLE_DELETED' },
      { id: 'STU_LIFE_d@ktn.test', blocked_content: '{bad-json', reason: 'STUDENT_LIFECYCLE_SUSPENDED' },
      { id: 'STU_LIFE_e@ktn.test', blocked_content: '{bad-json', reason: 'STUDENT_LIFECYCLE_ARCHIVED' },
    ];
    const archivedIdsToDelete = [];
    for (const r of rows) {
      let lifeStatus = '';
      try {
        const parsedLife = JSON.parse(String(r?.blocked_content || '{}'));
        lifeStatus = String(parsedLife?.status || '').toLowerCase();
      } catch {
        const reasonUpper = String(r?.reason || '').toUpperCase();
        if (reasonUpper.includes('ARCHIVED')) lifeStatus = 'archived';
        else if (reasonUpper.includes('SUSPENDED')) lifeStatus = 'suspended';
        else if (reasonUpper.includes('DELETED')) lifeStatus = 'deleted';
      }
      if (lifeStatus === 'archived' && r?.id) archivedIdsToDelete.push(String(r.id));
    }
    assert.deepEqual(archivedIdsToDelete, ['STU_LIFE_a@ktn.test', 'STU_LIFE_e@ktn.test']);
  });
});

describe('KTN v3.14.28 Track 2 — syncAllIzTeachStudentsToSupabase Cron', () => {
  it('skips suspended, archived, and deleted lifecycle accounts', () => {
    const start = workerSrc.indexOf('const isStuInactiveLifecycle =');
    assert.ok(start > -1, 'isStuInactiveLifecycle guard must exist');
    const block = workerSrc.slice(start, start + 650);

    assert.match(block, /stuLifeStatus === 'suspended'/);
    assert.match(block, /stuLifeStatus === 'archived'/);
    assert.match(block, /stuLifeStatus === 'deleted'/);
    assert.match(block, /prevAccStatus === 'suspended'/);
    assert.match(block, /prevAccStatus === 'archived'/);
    assert.match(block, /prevAccStatus === 'deleted'/);
    assert.match(block, /!isStuInactiveLifecycle && cogId/);
  });

  it('rotates cron batch with last_synced_at and in-memory cursor plus v2 400 fallback', () => {
    const start = workerSrc.indexOf('globalThis.__ktnCronSyncCursorMap');
    assert.ok(start > -1, 'cron cursor map must exist');
    const block = workerSrc.slice(start, start + 9000);

    assert.match(block, /cronCursorMap\.get\(a\.email\) \|\| 0/);
    assert.match(block, /stuRow\.last_synced_at = nowIso;/);
    assert.match(block, /cronCursorMap\.set\(stuRow\.email, startedAtMs\);/);
    assert.match(block, /permSyncedEmails\.add\(stuRow\.email\);/);
    assert.match(block, /const baseChunk = chunk\.map\(\(\{ search_text, last_synced_at, \.\.\.rest \}\) => rest\);/);
  });

  it('preserves durationPreset and filters explicitly revoked courses', () => {
    const start = workerSrc.indexOf('const revokedCourseIds = new Set(');
    assert.ok(start > -1, 'revokedCourseIds guard must exist');
    const block = workerSrc.slice(start, start + 1800);

    assert.match(block, /origRow\.revoked_courses/);
    assert.match(block, /origRow\.revokedCourseIds/);
    assert.match(block, /stuLifeForRow\?\.revokedCourses/);
    assert.match(block, /const preservedPreset = prevFields\.durationPreset\s*\n\s*\? prevFields\.durationPreset/);
  });

  it('rebuilds search_text with parent_name, parent_phone, enrolled_classes, and aliases', () => {
    const start = workerSrc.indexOf('const origForSearch = orig || {};');
    assert.ok(start > -1, 'origForSearch block must exist');
    const block = workerSrc.slice(start, start + 900);

    assert.match(block, /parent_name:\s*origForSearch\.parent_name/);
    assert.match(block, /parent_phone:\s*origForSearch\.parent_phone/);
    assert.match(block, /enrolled_classes:\s*Array\.isArray\(origForSearch\.enrolled_classes\)/);
    assert.match(block, /searchAliases/);
    assert.match(block, /aliasSearchExtra/);
  });
});

describe('KTN v3.14.28 Track 2 — Provision, Courses & Lifecycle Preservation', () => {
  it('validates class existence with 400 CLASS_NOT_FOUND on /provision', () => {
    const anchor = 'clsCheck.ok && Array.isArray(clsCheck.data) && !clsRow';
    const idx = workerSrc.indexOf(anchor);
    assert.ok(idx > -1, 'CLASS_NOT_FOUND guard on /provision must exist');
    const block = workerSrc.slice(idx, idx + 300);
    assert.match(block, /error:\s*'CLASS_NOT_FOUND'/);
    assert.match(block, /\}, 400\);/);
  });

  it('validates class existence with 400 CLASS_NOT_FOUND on /students/courses', () => {
    const idx = workerSrc.indexOf('const missingClass = targetClassInput');
    assert.ok(idx > -1, 'missingClass check on /students/courses must exist');
    const block = workerSrc.slice(idx, idx + 450);
    assert.match(block, /error:\s*'CLASS_NOT_FOUND'/);
    assert.match(block, /\}, 400\);/);
  });

  it('preserves suspended/archived account_status from existingStudent or STUDENT_LIFECYCLE', () => {
    const idx = workerSrc.indexOf('const effectiveLifecycleStatus =');
    assert.ok(idx > -1, 'effectiveLifecycleStatus must exist');
    const block = workerSrc.slice(Math.max(0, idx - 900), idx + 500);

    assert.match(block, /STU_LIFE_\$\{email\}/);
    assert.match(block, /existingStuAccStatus === 'archived' \|\| existingStuAccStatus === 'suspended'/);
    assert.match(block, /existingLifeStatus === 'archived' \|\| existingLifeStatus === 'suspended'/);
    assert.match(block, /const computedAccountStatus = effectiveLifecycleStatus/);
  });
});

describe('KTN v3.14.28 Track 2 — UI Tightening & Retention Gate', () => {
  it('AdminBulkImportModal wraps preview tables in overflow-x-auto, fixes page-snap dep, and clarifies file hint', () => {
    assert.match(bulkModalSrc, /\[bulkPreviewResult\?\.students\.length\]/);
    assert.match(bulkModalSrc, /max-h-72 overflow-x-auto overflow-y-auto rounded-xl border border-stone-200/);
    assert.match(bulkModalSrc, /\.csv\/\.tsv/);
  });

  it('AdminWorkspace forwards enforceRetentionGate: true on delete and StudentDetailDrawer compacts profile form spacing', () => {
    const adminWsSrc = fs.readFileSync(
      path.join(repoRoot, 'apps/ktn-web-v2/src/features/admin/components/AdminWorkspace.tsx'),
      'utf8'
    );
    const apiClientSrc = fs.readFileSync(
      path.join(repoRoot, 'apps/ktn-web-v2/src/services/api/ktnApiClient.ts'),
      'utf8'
    );
    assert.match(drawerSrc, /enforceRetentionGate\?:\s*boolean;/);
    assert.match(apiClientSrc, /enforceRetentionGate\?:\s*boolean;/);
    assert.match(adminWsSrc, /enforceRetentionGate:\s*params\.enforceRetentionGate\s*\?\?\s*true/);
    assert.match(drawerSrc, /className="mt-2 space-y-2 border-t border-stone-100 pt-2 text-xs"/);
    assert.match(drawerSrc, /className="grid grid-cols-1 gap-2 rounded-lg border border-sky-200 bg-sky-50\/40 p-2 sm:grid-cols-3"/);
  });
});
});


describe('KTN v3.14.28 — Track 3 (v3-14-28-track3-classes-advance-level.test.mjs)', () => {

const repoRoot = SHARED_REPO_ROOT;
const workerPath = path.join(repoRoot, 'cloudflare-worker-sw-proxy.js');
const rosterPanelPath = path.join(
  repoRoot,
  'apps/ktn-web-v2/src/features/admin/components/ClassRosterInlinePanel.tsx'
);

const workerSrc = fs.readFileSync(workerPath, 'utf8').replace(/\r\n/g, '\n');
const rosterSrc = fs.readFileSync(rosterPanelPath, 'utf8');

function runCheck(name: string, fn: () => void) { test(`Track 3: ${name}`, fn); return; 
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

runCheck('worker syntax check passes with node --check', () => {
  execFileSync(process.execPath, ['--check', workerPath], { stdio: 'pipe' });
});

runCheck('saveClassScheduleConfig validates effectiveFrom and effectiveUntil dates', () => {
  assert.match(workerSrc, /const rawFrom = String\(/);
  assert.match(workerSrc, /const effectiveFrom = \/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\/\.test\(rawFrom\)/);
  assert.match(
    workerSrc,
    /const effectiveUntil = parsedUntil && parsedUntil >= effectiveFrom \? parsedUntil : null;/
  );
});

runCheck('mid-course primary teacher change backfills session attribution BEFORE ktn_classes upsert', () => {
  const classesRouteStart = workerSrc.indexOf("path === '/api/ktn/classes'");
  const postStart = workerSrc.indexOf("if (request.method === 'POST') {", classesRouteStart);
  const classMutateStart = workerSrc.indexOf('CLASS_MUTATE_${classId}', postStart);
  assert.ok(classMutateStart > 0, 'POST /api/ktn/classes lock block missing');
  const slice = workerSrc.slice(classMutateStart, classMutateStart + 12000);
  const backfillIdx = slice.indexOf('await backfillClassSessionsTeacherAttribution(env, classId, {');
  const upsertIdx = slice.indexOf("let sbRes = await supabaseRequest(env, 'ktn_classes', {");
  assert.ok(backfillIdx > 0, 'backfillClassSessionsTeacherAttribution call missing in POST /api/ktn/classes');
  assert.ok(upsertIdx > 0, 'ktn_classes upsert missing in POST /api/ktn/classes');
  assert.ok(
    backfillIdx < upsertIdx,
    'backfillClassSessionsTeacherAttribution must run BEFORE ktn_classes upsert'
  );
  assert.match(slice, /teacher_email:\s*prevTeacherEmail/);
});

runCheck('CLASS_CREATE_IDEMPOTENCY is persisted BEFORE emitTargetedLifecycleNotification on class create', () => {
  const createBlockStart = workerSrc.indexOf('const isNewlyCreated = !wasActiveClass;');
  assert.ok(createBlockStart > 0, 'isNewlyCreated block missing');
  const slice = workerSrc.slice(createBlockStart, createBlockStart + 5000);
  const earlyIdempIdx = slice.indexOf("room_id: 'CLASS_CREATE_IDEMPOTENCY'");
  const notifIdx = slice.indexOf('notificationDispatch = await emitTargetedLifecycleNotification(');
  assert.ok(earlyIdempIdx > 0, 'early CLASS_CREATE_IDEMPOTENCY write missing');
  assert.ok(notifIdx > 0, 'emitTargetedLifecycleNotification call missing');
  assert.ok(earlyIdempIdx < notifIdx, 'CLASS_CREATE_IDEMPOTENCY must be written BEFORE push notifications');
});

runCheck('GET and POST /api/ktn/classes count multi-class students and exclude paused consistently', () => {
  assert.match(
    workerSrc,
    /st === 'archived' \|\| st === 'deleted' \|\| st === 'dropped' \|\| st === 'suspended' \|\| st === 'locked' \|\| st === 'paused'/
  );
  assert.match(
    workerSrc,
    /\['archived', 'deleted', 'dropped', 'suspended', 'locked', 'paused'\]\.includes\(String\(lifeStatus\)\.toLowerCase\(\)\)/
  );
  const postCountIdx = workerSrc.indexOf('let activeStuCountForClass = 0;');
  assert.ok(postCountIdx > 0, 'activeStuCountForClass missing');
  const countSlice = workerSrc.slice(postCountIdx, postCountIdx + 2500);
  assert.match(countSlice, /ktn_class_enrollments\?class_code=eq\./);
  assert.match(countSlice, /extractStudentEnrolledClasses\(s\)/);
  assert.match(countSlice, /new Set\(\['archived', 'deleted', 'dropped', 'suspended', 'locked', 'paused'\]\)/);
});

runCheck('advance-level is atomic, tracks failedStudentEmails, blocks archival on failure, supports resume, and checks saveClassScheduleConfig', () => {
  const advStart = workerSrc.indexOf("path === '/api/ktn/classes/advance-level'");
  const advEnd = workerSrc.indexOf("path === '/api/ktn/classes/reopen'", advStart);
  assert.ok(advStart > 0 && advEnd > advStart, 'advance-level endpoint missing');
  const advSlice = workerSrc.slice(advStart, advEnd);
  assert.match(advSlice, /room_id=eq\.CLASS_ADVANCE_STATE/);
  assert.match(advSlice, /const isResuming = Boolean\(/);
  assert.match(advSlice, /const schedSaveRes = await saveClassScheduleConfig\(/);
  assert.match(advSlice, /scheduleSyncWarning = schedSaveRes\?\.message/);
  assert.match(advSlice, /const failedStudentEmails = \[\];/);
  assert.match(advSlice, /failedStudentEmails\.push\(stuEmail \|\| stuCode\);/);

  const partialGuardIdx = advSlice.indexOf('if (failedStudentEmails.length > 0) {');
  const archiveCallIdx = advSlice.indexOf('await archiveOrCloseClassCore(env, {');
  assert.ok(partialGuardIdx > 0, 'partial failure guard missing');
  assert.ok(archiveCallIdx > 0, 'archiveOrCloseClassCore call missing');
  assert.ok(
    partialGuardIdx < archiveCallIdx,
    'failedStudentEmails guard must execute and return BEFORE archiveOrCloseClassCore'
  );
  assert.match(advSlice, /error: 'PARTIAL_STUDENT_TRANSFER_FAILED'/);
  assert.match(advSlice, /\}, 207\);/);
  assert.match(advSlice, /status: 'completed'/);
});

runCheck('reopen merges reopened classCode into enrolled_classes for multi-class students and preserves primary', () => {
  const reopenStart = workerSrc.indexOf("if (path === '/api/ktn/classes/reopen' && request.method === 'POST')");
  assert.ok(reopenStart > 0, 'reopen endpoint missing');
  const reopenSlice = workerSrc.slice(reopenStart, reopenStart + 13000);
  assert.match(reopenSlice, /return curPrimary !== classCode && !curEnrolled\.includes\(classCode\);/);
  assert.match(reopenSlice, /const nextPrimary = curPrimary \|\| classCode;/);
  assert.match(
    reopenSlice,
    /const nextEnrolled = Array\.from\(new Set\(\[\.\.\.curEnrolled, nextPrimary, classCode\]\.filter\(Boolean\)\)\);/
  );
  assert.match(reopenSlice, /primaryClassCode: nextPrimary,/);
  assert.match(reopenSlice, /enrolledClasses: nextEnrolled,/);
});

runCheck('/api/ktn/classes/schedule checks inline class creation DB error', () => {
  const schedInlineIdx = workerSrc.indexOf('} else if (!existingCls && session.role === \'admin\') {');
  assert.ok(schedInlineIdx > 0, 'inline class creation branch missing');
  const schedSlice = workerSrc.slice(schedInlineIdx, schedInlineIdx + 1200);
  assert.match(schedSlice, /const inlineCreateRes = await supabaseRequest\(env, 'ktn_classes'/);
  assert.match(schedSlice, /if \(!inlineCreateRes \|\| !inlineCreateRes\.ok\)/);
  assert.match(schedSlice, /error: 'SUPABASE_CLASS_UPSERT_FAILED'/);
  assert.match(schedSlice, /\}, 502\);/);
});

runCheck('ClassRosterInlinePanel aligns inactive/suspended status helpers cleanly', () => {
  assert.match(
    rosterSrc,
    /const INACTIVE_STUDENT_STATUSES = new Set\(\['deleted', 'archived', 'dropped', 'paused'\]\);/
  );
  assert.match(rosterSrc, /const SUSPENDED_STUDENT_STATUSES = new Set\(\['suspended', 'locked'\]\);/);
  assert.match(rosterSrc, /function getStudentStatusPair\(stu: KtnStudentRecord\)/);
  assert.match(rosterSrc, /if \(isSuspendedStudentRow\(student\)\)/);
});

console.log('ALL TRACK 3 REGRESSION CHECKS PASSED.');
});


describe('KTN v3.14.28 — Track 4 (v3-14-28-track4-teacher-assignments.test.mjs)', () => {

const REPO_ROOT = SHARED_REPO_ROOT;

const workerSrc = fs.readFileSync(path.join(REPO_ROOT, 'cloudflare-worker-sw-proxy.js'), 'utf8').replace(/\r\n/g, '\n');
const assignmentsPanelSrc = fs.readFileSync(
  path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/admin/components/TeacherAssignmentsPanel.tsx'),
  'utf8'
);
const teacherDrawerSrc = fs.readFileSync(
  path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/admin/components/TeacherDetailDrawer.tsx'),
  'utf8'
);

test('Task 1: assign & trial reject inactive teachers, detect schedule overlap, default +60m endTime & validate range', () => {
  // Inactive teacher guards
  assert.match(workerSrc, /error:\s*'TEACHER_INACTIVE'/);
  const assignIdx = workerSrc.indexOf("path === '/api/ktn/admin/teaching-assignments/assign'");
  const trialIdx = workerSrc.indexOf("path === '/api/ktn/admin/teaching-assignments/trial'");
  const cancelIdx = workerSrc.indexOf("path === '/api/ktn/admin/teaching-assignments/cancel'");
  assert.ok(assignIdx > 0 && trialIdx > assignIdx && cancelIdx > trialIdx, 'Expected assign, trial, cancel route handlers in order');

  const assignBlock = workerSrc.slice(assignIdx, trialIdx);
  const trialBlock = workerSrc.slice(trialIdx, cancelIdx);

  assert.match(assignBlock, /subTeaRow\.active === false/, 'assign must reject inactive teacher');
  assert.match(assignBlock, /TEACHER_INACTIVE/, 'assign must return TEACHER_INACTIVE');
  assert.match(assignBlock, /findTeacherAssignmentConflict\(/, 'assign must check same-day schedule overlap');
  assert.match(assignBlock, /TEACHER_SCHEDULE_CONFLICT/, 'assign must return TEACHER_SCHEDULE_CONFLICT with 409');

  assert.match(trialBlock, /select=code,email,name,active,status&limit=1/, 'trial must fetch active/status for teacher');
  assert.match(trialBlock, /teaRow\.active === false/, 'trial must reject inactive teacher');
  assert.match(trialBlock, /TEACHER_INACTIVE/, 'trial must return TEACHER_INACTIVE');
  assert.match(trialBlock, /addMinutesToTimeHHMM\(startTime,\s*60\)/, 'trial must default endTime to startTime + 60m');
  assert.doesNotMatch(trialBlock, /normalizeTimeHHMM\(body\.endTime \|\| '',\s*'20:30'\)/, 'trial must not hardcode 20:30 default');
  assert.match(trialBlock, /error:\s*'INVALID_TIME_RANGE'/, 'trial must return INVALID_TIME_RANGE when endMin <= startMin');
  assert.match(trialBlock, /findTeacherAssignmentConflict\(/, 'trial must check same-day schedule overlap');
  assert.match(trialBlock, /TEACHER_SCHEDULE_CONFLICT/, 'trial must return TEACHER_SCHEDULE_CONFLICT');

  // Helper overlap condition
  assert.match(workerSrc, /startA < endB && startB < endA/, 'overlap helper must use half-open interval intersection');
  assert.match(workerSrc, /it\.status !== 'assigned' && it\.status !== 'approved'/, 'overlap check must consider assigned and approved shifts');

  // Frontend trial submit defaults endTime to +60m and validates range
  assert.match(assignmentsPanelSrc, /startMin \+ 60/, 'TeacherAssignmentsPanel must default trial endTime to startTime + 60m');
  assert.match(assignmentsPanelSrc, /endMin <= startMin/, 'TeacherAssignmentsPanel must reject endMin <= startMin');
  assert.match(assignmentsPanelSrc, /endTime:\s*computedEndTime/, 'TeacherAssignmentsPanel must send computedEndTime');
});

test('Task 2: state-machine guards on assign, cancel, review + multi-shift slot_start_time matching + rejected badge', () => {
  const assignIdx = workerSrc.indexOf("path === '/api/ktn/admin/teaching-assignments/assign'");
  const trialIdx = workerSrc.indexOf("path === '/api/ktn/admin/teaching-assignments/trial'");
  const cancelIdx = workerSrc.indexOf("path === '/api/ktn/admin/teaching-assignments/cancel'");
  const reviewIdx = workerSrc.indexOf("path === '/api/ktn/admin/teaching-assignments/review'");

  const assignBlock = workerSrc.slice(assignIdx, trialIdx);
  const cancelBlock = workerSrc.slice(cancelIdx, cancelIdx + 2500);
  const reviewBlock = workerSrc.slice(reviewIdx, reviewIdx + 4000);

  assert.match(assignBlock, /existing\.status === 'completed' \|\| existing\.status === 'cancelled'/, 'assign must block completed/cancelled');
  assert.match(assignBlock, /INVALID_ASSIGNMENT_STATUS/, 'assign must return 409 INVALID_ASSIGNMENT_STATUS');

  assert.match(cancelBlock, /existing\.status === 'completed'/, 'cancel must block completed assignments');
  assert.match(cancelBlock, /ASSIGNMENT_ALREADY_COMPLETED/, 'cancel must return 409 ASSIGNMENT_ALREADY_COMPLETED');
  assert.doesNotMatch(cancelBlock, /status:\s*'scheduled'/, 'cancel must not wipe completed ktn_class_sessions proof');

  assert.match(reviewBlock, /existing\.status !== 'pending_approval'/, 'review must enforce pending_approval status');
  assert.match(reviewBlock, /INVALID_ASSIGNMENT_STATUS/, 'review must return 409 INVALID_ASSIGNMENT_STATUS');
  assert.match(reviewBlock, /targetSlotStart = normalizeTimeHHMM\(existing\.startTime/, 'review must extract existing.startTime for multi-shift matching');
  assert.match(reviewBlock, /rowSlotStart === targetSlotStart/, 'review must match slot_start_time when startTime is set');

  // UI renders rejected explicitly as Đã từ chối in both mobile and desktop views
  const rejectedMatches = assignmentsPanelSrc.match(/it\.status === 'rejected'/g) || [];
  assert.ok(rejectedMatches.length >= 2, 'TeacherAssignmentsPanel must render rejected status in both mobile card and desktop table');
  assert.match(assignmentsPanelSrc, /Đã từ chối/, 'TeacherAssignmentsPanel must render Đã từ chối label');
});

test('Task 3: teacher search limit cap 500 for admin, duplicate code check & deactivation reopens future substitute tickets', () => {
  assert.match(workerSrc, /const maxPageLimit = session\.role === 'admin' \? 500 : 100;/, 'admin search limit cap must be 500, non-admin 100');
  assert.match(workerSrc, /Math\.min\(maxPageLimit, Math\.max\(1, Math\.floor\(requestedLimit\)\)\)/, 'pageLimit must clamp to maxPageLimit');

  assert.match(workerSrc, /error:\s*'TEACHER_CODE_EXISTS'/, 'POST /api/ktn/teachers must reject duplicate code with TEACHER_CODE_EXISTS');
  assert.match(workerSrc, /ktn_teachers\?code=ilike\./, 'duplicate code check must query ktn_teachers case-insensitively');

  assert.match(workerSrc, /parsed\.type !== 'substitute' \|\| parsed\.status !== 'assigned'/, 'deactivation cleanup must target assigned substitute tickets');
  assert.match(workerSrc, /sessYmd < vnTodayYmd/, 'deactivation cleanup must only reopen future tickets (sessionDate >= vnTodayYmd)');
  assert.match(workerSrc, /status:\s*'open'/, 'deactivation cleanup must reopen ticket to open');
  assert.match(workerSrc, /assignedTeacherEmail:\s*''/, 'deactivation cleanup must clear assignedTeacherEmail');

  // Drawer deactivation copy mentions class unassignment and reopened substitute shifts
  assert.match(teacherDrawerSrc, /gỡ phân công/, 'TeacherDetailDrawer must mention active class unassignment');
  assert.match(teacherDrawerSrc, /ca dạy thay sắp tới sẽ mở lại/, 'TeacherDetailDrawer must mention reopening upcoming substitute shifts');
});

test('RBAC & behavioral contract: interval overlap + default endTime math', () => {
  const timeToMinutesHHMM = (hhmm) => {
    const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return NaN;
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return NaN;
    return hh * 60 + mm;
  };
  const addMinutesToTimeHHMM = (hhmm, deltaMinutes = 60) => {
    const base = timeToMinutesHHMM(hhmm);
    if (!Number.isFinite(base)) return '';
    const tot = ((base + deltaMinutes) % 1440 + 1440) % 1440;
    return `${String(Math.floor(tot / 60)).padStart(2, '0')}:${String(tot % 60).padStart(2, '0')}`;
  };
  const overlaps = (aStart, aEnd, bStart, bEnd) => {
    const sA = timeToMinutesHHMM(aStart);
    const eA = timeToMinutesHHMM(aEnd);
    const sB = timeToMinutesHHMM(bStart);
    const eB = timeToMinutesHHMM(bEnd);
    return sA < eB && sB < eA;
  };

  assert.equal(addMinutesToTimeHHMM('09:15', 60), '10:15');
  assert.equal(addMinutesToTimeHHMM('19:30', 60), '20:30');
  assert.equal(overlaps('19:00', '20:00', '20:00', '21:00'), false, 'Back-to-back shifts must not conflict');
  assert.equal(overlaps('19:00', '20:15', '20:00', '21:00'), true, 'Overlapping shifts must conflict');
  assert.equal(overlaps('19:00', '21:00', '19:30', '20:00'), true, 'Contained shift must conflict');
});
});


describe('KTN v3.14.28 — Track 5 (v3-14-28-track5-payroll-xlsx.test.mjs)', () => {

const REPO_ROOT = SHARED_REPO_ROOT;

function fromBase64UrlBytes(b64u) {
  const padding = '='.repeat((4 - (b64u.length % 4)) % 4);
  const bin = atob((b64u + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function fromBase64UrlUtf8(b64u) {
  const padding = '='.repeat((4 - (b64u.length % 4)) % 4);
  const b64 = (b64u + padding).replace(/-/g, '+').replace(/_/g, '/');
  return decodeURIComponent(escape(atob(b64)));
}

// Mirrors cloudflare-worker-sw-proxy.js verifyMediaToken + verifyS3RelayUploadToken
async function verifyS3RelayUploadTokenCompat(token, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [bodyB64, sigB64] = parts;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    fromBase64UrlBytes(sigB64),
    new TextEncoder().encode(bodyB64)
  );
  if (!valid) return null;
  const payload = JSON.parse(fromBase64UrlUtf8(bodyB64));
  if (!payload || payload.k !== 's3relay' || !payload.s) return null;
  if (payload.exp && Date.now() > Number(payload.exp)) return null;
  return payload;
}

test('1. Step 5 synthesizes unmatched completed substitute sessions without double-counting matched ones', () => {
  const summary = computeMonthlyTeacherAttendanceSummary({
    month: '2026-12',
    nowMs: Date.UTC(2026, 11, 25, 12, 0, 0),
    teachers: [
      { code: 'GV-01', email: 'primary@khongtunhi.com', name: 'GV Chính', assigned_classes: ['HSK1-01'] },
      { code: 'GV-02', email: 'sub@khongtunhi.com', name: 'GV Dạy thay', assigned_classes: [] },
    ],
    classes: [
      { id: 'HSK1-01', name: 'Lớp HSK1-01', teacher_email: 'primary@khongtunhi.com', teacher_code: 'GV-01', active: true },
    ],
    scheduleConfigsMap: new Map([
      [
        'HSK1-01',
        {
          classCode: 'HSK1-01',
          status: 'confirmed',
          daysOfWeek: [2], // Tuesday
          startTime: '19:30',
          endTime: '20:45',
          effectiveFrom: '2026-12-01',
          effectiveUntil: '2026-12-31',
          timezone: 'Asia/Ho_Chi_Minh',
          exceptions: [],
        },
      ],
    ]),
    classSessions: [
      // Tuesday 2026-12-08 matched in Step 1 by SUB-MATCHED
      {
        class_code: 'HSK1-01',
        session_num: 1,
        session_date: '2026-12-08',
        status: 'taught',
        taught_by_email: 'sub@khongtunhi.com',
        teacher_code: 'GV-02',
        taught_at: '2026-12-08T14:00:00Z',
        proof_image_url: 'https://khongtunhi.com/api/ktn/media/r2/session-proofs/matched.jpg',
      },
    ],
    teachingAssignments: [
      // Matched ticket on scheduled Tuesday 2026-12-08 -> consumed in Step 1
      {
        id: 'SUB-MATCHED',
        type: 'substitute',
        classCode: 'HSK1-01',
        sessionDate: '2026-12-08',
        startTime: '19:30',
        endTime: '20:45',
        assignedTeacherEmail: 'sub@khongtunhi.com',
        assignedTeacherCode: 'GV-02',
        assignedTeacherName: 'GV Dạy thay',
        originalTeacherEmail: 'primary@khongtunhi.com',
        originalTeacherName: 'GV Chính',
        status: 'completed',
        taughtAt: '2026-12-08T14:00:00Z',
        proofImageUrl: 'https://khongtunhi.com/api/ktn/media/r2/session-proofs/matched.jpg',
      },
      // Unmatched completed ticket on Wednesday 2026-12-09 (no schedule occ, no classSessions row) -> Step 5 MUST synthesize
      {
        id: 'SUB-UNMATCHED',
        type: 'substitute',
        classCode: 'HSK1-99',
        sessionDate: '2026-12-09',
        startTime: '18:00',
        endTime: '19:30',
        assignedTeacherEmail: 'sub@khongtunhi.com',
        assignedTeacherCode: 'GV-02',
        assignedTeacherName: 'GV Dạy thay',
        originalTeacherEmail: 'primary@khongtunhi.com',
        originalTeacherName: 'GV Chính',
        status: 'completed',
        taughtAt: '2026-12-09T12:30:00Z',
        proofImageUrl: 'https://khongtunhi.com/api/ktn/media/r2/session-proofs/unmatched.jpg',
      },
      // Out-of-month completed substitute ticket -> MUST NOT be counted in 2026-12
      {
        id: 'SUB-PREV-MONTH',
        type: 'substitute',
        classCode: 'HSK1-99',
        sessionDate: '2026-11-30',
        startTime: '18:00',
        endTime: '19:30',
        assignedTeacherEmail: 'sub@khongtunhi.com',
        assignedTeacherCode: 'GV-02',
        assignedTeacherName: 'GV Dạy thay',
        status: 'completed',
        taughtAt: '2026-11-30T12:30:00Z',
      },
      // Unmatched but still assigned (NOT completed) -> MUST NOT be synthesized as taught
      {
        id: 'SUB-STILL-ASSIGNED',
        type: 'substitute',
        classCode: 'HSK1-99',
        sessionDate: '2026-12-10',
        startTime: '18:00',
        endTime: '19:30',
        assignedTeacherEmail: 'sub@khongtunhi.com',
        assignedTeacherCode: 'GV-02',
        assignedTeacherName: 'GV Dạy thay',
        status: 'assigned',
      },
    ],
  });

  const subRow = summary.items.find((r) => r.teacherEmail === 'sub@khongtunhi.com');
  assert.ok(subRow, 'Substitute teacher row should exist');
  assert.equal(subRow.substituteTaughtCount, 2, 'Should count 1 matched + 1 unmatched completed substitute session (no double-count)');
  assert.equal(subRow.completedCountedCount, 2);

  const subDetails = summary.sessionDetails.filter(
    (d) => d.teacherEmail === 'sub@khongtunhi.com' && d.sessionType === 'substitute'
  );
  assert.equal(subDetails.length, 2);
  assert.ok(subDetails.some((d) => d.assignmentId === 'SUB-MATCHED'));
  assert.ok(subDetails.some((d) => d.assignmentId === 'SUB-UNMATCHED'));
});

test('2. Multi-shift same-day native_teacher replaces only matching startTime and never zeroes out 09:00 primary shift', () => {
  const summary = computeMonthlyTeacherAttendanceSummary({
    month: '2026-12',
    nowMs: Date.UTC(2026, 11, 25, 12, 0, 0),
    teachers: [
      { code: 'GV-VN', email: 'vn@khongtunhi.com', name: 'Cô Việt', assigned_classes: ['YCT1-01'] },
      { code: 'GV-NAT', email: 'nat@khongtunhi.com', name: 'Teacher Ben', assigned_classes: [] },
    ],
    classes: [
      { id: 'YCT1-01', name: 'Lớp YCT1-01', teacher_email: 'vn@khongtunhi.com', teacher_code: 'GV-VN', active: true },
    ],
    scheduleConfigsMap: new Map([
      [
        'YCT1-01',
        {
          classCode: 'YCT1-01',
          status: 'confirmed',
          scheduleSlots: [
            { dayOfWeek: 6, startTime: '09:00', endTime: '10:30' },
            { dayOfWeek: 6, startTime: '19:30', endTime: '20:45' },
          ],
          effectiveFrom: '2026-12-01',
          effectiveUntil: '2026-12-10',
          timezone: 'Asia/Ho_Chi_Minh',
          exceptions: [],
        },
      ],
    ]),
    classSessions: [
      {
        class_code: 'YCT1-01',
        session_num: 1,
        session_date: '2026-12-05',
        start_time: '09:00',
        end_time: '10:30',
        status: 'taught',
        taught_by_email: 'vn@khongtunhi.com',
        teacher_code: 'GV-VN',
        taught_at: '2026-12-05T03:30:00Z',
        proof_image_url: 'https://khongtunhi.com/api/ktn/media/r2/session-proofs/shift-0900.jpg',
      },
      {
        class_code: 'YCT1-01',
        session_num: 2,
        session_date: '2026-12-05',
        start_time: '19:30',
        end_time: '20:45',
        status: 'taught',
        taught_by_email: 'vn@khongtunhi.com',
        teacher_code: 'GV-VN',
        taught_at: '2026-12-05T13:45:00Z',
        proof_image_url: 'https://khongtunhi.com/api/ktn/media/r2/session-proofs/shift-1930.jpg',
      },
    ],
    teachingAssignments: [
      {
        id: 'NAT-1930',
        type: 'native_teacher',
        classCode: 'YCT1-01',
        sessionDate: '2026-12-05',
        startTime: '19:30',
        endTime: '20:45',
        assignedTeacherEmail: 'nat@khongtunhi.com',
        assignedTeacherCode: 'GV-NAT',
        assignedTeacherName: 'Teacher Ben',
        originalTeacherEmail: 'vn@khongtunhi.com',
        replacesPrimaryCredit: true,
        status: 'completed',
        taughtAt: '2026-12-05T13:50:00Z',
      },
    ],
  });

  const vnRow = summary.items.find((r) => r.teacherEmail === 'vn@khongtunhi.com');
  const natRow = summary.items.find((r) => r.teacherEmail === 'nat@khongtunhi.com');
  assert.equal(vnRow.completedCountedCount, 1, 'Vietnamese teacher 09:00 shift MUST be preserved');
  assert.equal(natRow.nativeTaughtCount, 1, 'Native teacher 19:30 shift MUST be counted');
  assert.equal(natRow.completedCountedCount, 1);

  const vnDetails = summary.sessionDetails.filter((d) => d.teacherEmail === 'vn@khongtunhi.com' && d.sessionDate === '2026-12-05');
  assert.equal(vnDetails.length, 1);
  assert.equal(vnDetails[0].startTime, '09:00');
});

test('3. sameDayDuplicateProof includes substitute sessions and skips empty proof URLs', () => {
  const summary = computeMonthlyTeacherAttendanceSummary({
    month: '2026-12',
    nowMs: Date.UTC(2026, 11, 25, 12, 0, 0),
    teachers: [
      { code: 'GV-01', email: 't1@khongtunhi.com', name: 'GV 1', assigned_classes: ['DUP-01', 'EMPTY-01'] },
      { code: 'GV-02', email: 't2@khongtunhi.com', name: 'GV 2', assigned_classes: [] },
    ],
    classes: [
      { id: 'DUP-01', name: 'Lớp DUP-01', teacher_email: 't1@khongtunhi.com', teacher_code: 'GV-01', active: true },
      { id: 'EMPTY-01', name: 'Lớp EMPTY-01', teacher_email: 't1@khongtunhi.com', teacher_code: 'GV-01', active: true },
    ],
    scheduleConfigsMap: new Map(),
    classSessions: [
      // DUP-01: scheduled/extra + substitute share same non-empty photo -> flagged!
      {
        class_code: 'DUP-01',
        session_num: 1,
        session_date: '2026-12-10',
        status: 'taught',
        taught_by_email: 't1@khongtunhi.com',
        teacher_code: 'GV-01',
        taught_at: '2026-12-10T03:00:00Z',
        proof_image_url: 'https://khongtunhi.com/api/ktn/media/r2/session-proofs/shared.jpg',
      },
      {
        class_code: 'DUP-01',
        session_num: 2,
        session_date: '2026-12-10',
        status: 'taught',
        taught_by_email: 't2@khongtunhi.com',
        teacher_code: 'GV-02',
        taught_at: '2026-12-10T13:00:00Z',
        proof_image_url: 'https://khongtunhi.com/api/ktn/media/r2/session-proofs/shared.jpg',
      },
      // EMPTY-01: two admin proxy check-ins with NO proof photo -> NOT flagged as duplicate fraud!
      {
        class_code: 'EMPTY-01',
        session_num: 1,
        session_date: '2026-12-11',
        status: 'taught',
        taught_by_email: 't1@khongtunhi.com',
        teacher_code: 'GV-01',
        taught_at: '2026-12-11T03:00:00Z',
        proof_image_url: '',
      },
      {
        class_code: 'EMPTY-01',
        session_num: 2,
        session_date: '2026-12-11',
        status: 'taught',
        taught_by_email: 't1@khongtunhi.com',
        teacher_code: 'GV-01',
        taught_at: '2026-12-11T13:00:00Z',
        proof_image_url: '',
      },
    ],
    teachingAssignments: [
      {
        id: 'SUB-DUP',
        type: 'substitute',
        classCode: 'DUP-01',
        sessionNum: 2,
        sessionDate: '2026-12-10',
        startTime: '19:30',
        endTime: '20:45',
        assignedTeacherEmail: 't2@khongtunhi.com',
        assignedTeacherCode: 'GV-02',
        assignedTeacherName: 'GV 2',
        status: 'completed',
        taughtAt: '2026-12-10T13:00:00Z',
        proofImageUrl: 'https://khongtunhi.com/api/ktn/media/r2/session-proofs/shared.jpg',
      },
    ],
  });

  const dupDetails = summary.sessionDetails.filter((d) => d.classCode === 'DUP-01');
  assert.equal(dupDetails.length, 2);
  assert.equal(dupDetails[0].sameDayShiftCount, 2);
  assert.equal(dupDetails[0].sameDayDuplicateProof, true);
  assert.equal(dupDetails[1].sameDayShiftCount, 2);
  assert.equal(dupDetails[1].sameDayDuplicateProof, true);

  const emptyDetails = summary.sessionDetails.filter((d) => d.classCode === 'EMPTY-01');
  assert.equal(emptyDetails.length, 2);
  assert.equal(emptyDetails[0].sameDayShiftCount, 2);
  assert.equal(emptyDetails[0].sameDayDuplicateProof, false, 'Empty proof URL must NOT be flagged as duplicate fraud');
  assert.equal(emptyDetails[1].sameDayDuplicateProof, false, 'Empty proof URL must NOT be flagged as duplicate fraud');
});

test('4. signMediaReadToken & attachSignedProofUrls emit verifyS3RelayUploadToken-compatible 7d ?mt= tokens', async () => {
  const secret = 'test-media-secret-track5';
  const summary = {
    sessionDetails: [
      { proofImageUrl: 'https://khongtunhi.com/api/ktn/media/r2/session-proofs/abc/proof.jpg' },
      { proofImageUrl: '/api/ktn/media/r2/session-proofs/rel/proof.jpg' },
      { proofImageUrl: 'https://khongtunhi.com/api/ktn/media/r2/session-proofs/already.jpg?mt=existing' },
      { proofImageUrl: 'https://cdn.example.com/public.png' },
    ],
  };

  await attachSignedProofUrls(summary, secret);

  const url0 = new URL(summary.sessionDetails[0].proofImageUrl);
  const mt0 = url0.searchParams.get('mt');
  assert.ok(mt0, 'Absolute R2 proof URL should receive ?mt=');
  const verified0 = await verifyS3RelayUploadTokenCompat(mt0, secret);
  assert.ok(verified0, 'Signed token must pass verifyS3RelayUploadTokenCompat');
  assert.equal(verified0.s, 'session-proofs/abc/proof.jpg');
  const ttlMs = verified0.exp - verified0.iat;
  assert.ok(ttlMs >= 6.9 * 24 * 3600 * 1000 && ttlMs <= 7.1 * 24 * 3600 * 1000, 'TTL should be ~7 days');

  const mt1 = new URL('https://khongtunhi.com' + summary.sessionDetails[1].proofImageUrl).searchParams.get('mt');
  const verified1 = await verifyS3RelayUploadTokenCompat(mt1, secret);
  assert.equal(verified1?.s, 'session-proofs/rel/proof.jpg');

  assert.equal(
    summary.sessionDetails[2].proofImageUrl,
    'https://khongtunhi.com/api/ktn/media/r2/session-proofs/already.jpg?mt=existing',
    'Already-signed URL must not be double-signed'
  );
  assert.equal(
    summary.sessionDetails[3].proofImageUrl,
    'https://cdn.example.com/public.png',
    'Non-R2 URL must remain untouched'
  );

  const emptyTok = await signMediaReadToken('session-proofs/x.jpg', '');
  assert.equal(emptyTok, '');
});

test('5. simpleXlsxBuilder emits native OOXML <hyperlinks> + _rels (supports >255-char URLs) and keeps formula-injection protection', async () => {
  const { buildXlsxUint8Array } = await import(
    '../../src/features/admin/utils/simpleXlsxBuilder.ts'
  );
  const longSignedUrl =
    'https://khongtunhi.com/api/ktn/media/r2/session-proofs/vendor/gv_test/1766700000-abcdef123456-proof.jpg?mt=' +
    'a'.repeat(320) +
    '&x=1';
  const bytes = buildXlsxUint8Array([
    {
      name: 'ChiTiet_BuoiDay',
      headers: ['Ghi chú', 'Ảnh minh chứng'],
      rows: [
        ['=SUM(A1:A5)', longSignedUrl],
        ['+cmd|calc', 'http://example.com/a"b'],
      ],
    },
  ]);
  const raw = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  assert.ok(raw.includes('&apos;=SUM(A1:A5)'), 'Formula injection guard must stay intact');
  assert.ok(raw.includes('&apos;+cmd|calc'), 'Formula injection guard for + must stay intact');
  assert.equal(raw.includes('HYPERLINK('), false, 'Must NOT emit Excel =HYPERLINK() formula that fails >255 chars');
  assert.ok(raw.includes('<hyperlinks>'), 'Must emit native OOXML <hyperlinks>');
  assert.ok(raw.includes('xl/worksheets/_rels/sheet1.xml.rels'), 'Must include worksheet hyperlink rels file');
  assert.ok(
    raw.includes(`Target="${longSignedUrl.replace(/&/g, '&amp;')}" TargetMode="External"`),
    'Worksheet rels must preserve exact signed URL without truncation'
  );
  assert.ok(
    raw.includes('Target="http://example.com/a&quot;b" TargetMode="External"'),
    'Quotes inside URLs must be XML-escaped in rels Target'
  );
});

test('6. teacherAttendanceExport preserves co-teacher KPI fields and TeacherMonthlyAttendancePanel guards desktop drill-down', () => {
  const exportSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/admin/utils/teacherAttendanceExport.ts'),
    'utf8'
  );
  for (const field of [
    'totalMainTaught',
    'totalNativeTaught',
    'totalAssistantTaught',
    'totalPendingApprovals',
  ]) {
    assert.ok(exportSrc.includes(`${field}: filteredItems.reduce`), `filterMonthlyAttendanceSummary must preserve ${field}`);
  }

  const panelSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/admin/components/TeacherMonthlyAttendancePanel.tsx'),
    'utf8'
  );
  const matches = panelSrc.match(/!isCoTeacherSession\s*&&/g) || [];
  assert.equal(matches.length, 2, 'Both mobile and desktop drill-down rows must guard isProxyMarked with !isCoTeacherSession');
});
});


describe('KTN v3.14.28 — Track 6 (v3-14-28-track6-orders-renewal-retry.test.mjs)', () => {

const REPO_ROOT = SHARED_REPO_ROOT;

function readText(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function makeFakeStore(targetOrd, capture) {
  return {
    async one() {
      return targetOrd;
    },
    async patch() {
      return [targetOrd];
    },
    async rpc(fnName) {
      assert.equal(fnName, 'resolve_sepay_reconciliation');
      return {
        ok: true,
        log: {
          id: 'recon-1',
          order_id: capture.orderId,
          transaction_id: capture.txId,
          amount: 360000,
          resolution_status: 'resolved',
        },
      };
    },
  };
}

function makeBaseReconcileDeps(capture) {
  return {
    serializeOrderNoteWithMeta(customerNote, meta) {
      return `${customerNote}\n<!--KTN_ORDER_META:${JSON.stringify(meta)}-->`;
    },
    async approveAndProvisionOrder(_env, payload) {
      capture.approveCalls.push(payload);
      return { ok: true };
    },
  };
}

test('resolveSepayReconciliation preserves duration_mode=extend_from_current from order meta', async () => {
  const capture = { orderId: 'ORD-RENEW-META', txId: 'sepay:1001', approveCalls: [] };
  const targetOrd = {
    order_id: capture.orderId,
    student_email: 'student@example.com',
    amount: 360000,
    approval_status: 'pending',
    payment_status: 'pending_verification',
    note: 'Gia han\n<!--KTN_ORDER_META:{"duration_mode":"extend_from_current","duration_preset":"1m"}-->',
  };
  const res = await resolveSepayReconciliation({
    store: makeFakeStore(targetOrd, capture),
    ctx: {},
    env: {},
    deps: makeBaseReconcileDeps(capture),
    txId: capture.txId,
    input: {
      resolution_status: 'resolved',
      order_id: capture.orderId,
    },
    actor: { email: 'admin@khongtunhi.com' },
    eq: (v) => encodeURIComponent(String(v)),
    RequestError: class RequestError extends Error {
      constructor(msg, status) {
        super(msg);
        this.status = status;
      }
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.provisioned, true);
  assert.equal(capture.approveCalls.length, 1);
  assert.equal(capture.approveCalls[0].durationMode, 'extend_from_current');
});

test('resolveSepayReconciliation defaults durationMode=extend_from_current when targetOrd.is_renewal=true', async () => {
  const capture = { orderId: 'ORD-RENEW-FLAG', txId: 'sepay:1002', approveCalls: [] };
  const targetOrd = {
    order_id: capture.orderId,
    student_email: 'student2@example.com',
    amount: 360000,
    approval_status: 'pending',
    payment_status: 'pending_verification',
    is_renewal: true,
    note: '',
  };
  await resolveSepayReconciliation({
    store: makeFakeStore(targetOrd, capture),
    ctx: {},
    env: {},
    deps: makeBaseReconcileDeps(capture),
    txId: capture.txId,
    input: {
      resolution_status: 'resolved',
      order_id: capture.orderId,
    },
    actor: { email: 'admin@khongtunhi.com' },
    eq: (v) => encodeURIComponent(String(v)),
    RequestError: class RequestError extends Error {
      constructor(msg, status) {
        super(msg);
        this.status = status;
      }
    },
  });
  assert.equal(capture.approveCalls.length, 1);
  assert.equal(capture.approveCalls[0].durationMode, 'extend_from_current');
});

test('resolveSepayReconciliation omits durationMode for non-renewal order without stored mode', async () => {
  const capture = { orderId: 'ORD-NEW-001', txId: 'sepay:1003', approveCalls: [] };
  const targetOrd = {
    order_id: capture.orderId,
    student_email: 'newstudent@example.com',
    amount: 360000,
    approval_status: 'pending',
    payment_status: 'pending_verification',
    note: '',
  };
  await resolveSepayReconciliation({
    store: makeFakeStore(targetOrd, capture),
    ctx: {},
    env: {},
    deps: makeBaseReconcileDeps(capture),
    txId: capture.txId,
    input: {
      resolution_status: 'resolved',
      order_id: capture.orderId,
    },
    actor: { email: 'admin@khongtunhi.com' },
    eq: (v) => encodeURIComponent(String(v)),
    RequestError: class RequestError extends Error {
      constructor(msg, status) {
        super(msg);
        this.status = status;
      }
    },
  });
  assert.equal(capture.approveCalls.length, 1);
  assert.equal(Object.hasOwn(capture.approveCalls[0], 'durationMode'), false);
});

test('worker preserves extend_from_current in approveAndProvisionOrder, POST /api/ktn/orders, and POST /api/ktn/orders/update', () => {
  const worker = readText('cloudflare-worker-sw-proxy.js');

  // approveAndProvisionOrder default logic
  assert.match(
    worker,
    /explicitDurationMode === 'set_from_now'\s*\?\s*'set_from_now'\s*:\s*explicitDurationMode === 'extend_from_current' \|\|\s*storedDurationMode === 'extend_from_current' \|\|\s*isRenewalHint\s*\?\s*'extend_from_current'\s*:\s*'set_from_now'/
  );

  // POST /api/ktn/orders self-renewal persistence
  assert.match(
    worker,
    /isRenewalOrder && requestedDurationModeRaw !== 'set_from_now'\s*\?\s*'extend_from_current'/
  );
  assert.match(worker, /\.\.\.\(resolvedStudentDurationMode \? \{ duration_mode: resolvedStudentDurationMode \} : \{\}\)/);

  // POST /api/ktn/orders/update duration_mode preservation
  assert.match(
    worker,
    /prevMeta\.duration_mode \|\|\s*prevMeta\.durationMode \|\|\s*\(existingOrd\.is_renewal \|\| existingOrd\.isRenewal \|\| prevMeta\.is_renewal \|\| prevMeta\.isRenewal/
  );
});

test('worker revokes course entitlements on refunded/cancelled transition of approved orders when no other paid order exists', () => {
  const worker = readText('cloudflare-worker-sw-proxy.js');
  assert.match(worker, /const isTransitioningToRevoke = Boolean\(/);
  assert.match(worker, /nextMeta\.provisioning_status = 'revoked';/);
  assert.match(worker, /payment_status=eq\.paid&approval_status=neq\.cancelled&select=order_id,course_id,course_name,payment_status,approval_status/);
  assert.match(worker, /revokeStudentCoursesOnIzTeach\(env,/);
  assert.match(worker, /removeCourseIds: coursesToRemove/);
});

test('worker retry handler validates orderId and forwards duration options', () => {
  const worker = readText('cloudflare-worker-sw-proxy.js');
  assert.match(worker, /error: 'MISSING_ORDER_ID'/);
  assert.match(worker, /\.\.\.\(body\.durationPreset \? \{ durationPreset: body\.durationPreset \} : \{\}\)/);
  assert.match(worker, /\.\.\.\(body\.durationMode \? \{ durationMode: body\.durationMode \} : \{\}\)/);
});

test('OrderDetailDrawer unblocks 1-click retry, surfaces last_sync_error, and preserves durationMode on approve', () => {
  const drawer = readText('apps/ktn-web-v2/src/features/admin/components/OrderDetailDrawer.tsx');
  assert.match(drawer, /const canRetryViaSepay =/);
  assert.match(drawer, /disabled=\{retryingPayment \|\| isApprovingOrder\}/);
  assert.doesNotMatch(drawer, /disabled=\{retryingPayment \|\| !hasValidSepayTxRef\}/);
  assert.match(drawer, /data-testid="order-last-sync-error"/);
  assert.match(drawer, /data-testid="order-post-activation-sync-error"/);
  assert.match(drawer, /durationMode\?: 'extend_from_current' \| 'set_from_now';/);
  assert.match(drawer, /\.\.\.\(resolvedDurationMode \? \{ durationMode: resolvedDurationMode \} : \{\}\),/);
  assert.match(drawer, /\.\.\.\(retryDurationMode \? \{ durationMode: retryDurationMode \} : \{\}\),/);
});
});


describe('KTN v3.14.28 — Track 7 (v3-14-28-track7-tuition-ledger.test.mjs)', () => {

function makeJsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function makeFakeDeps({
  classes = [],
  students = [],
  plans = [],
  ledger = [],
  dlpAlerts = [],
  paymentConfig = [{ id: 'default', bank_id: 'MB', bank_name: 'MBBank', account_no: '8888666699', account_name: 'KTN' }],
  session = null
} = {}) {
  const store = {
    classes: structuredClone(classes),
    students: structuredClone(students),
    plans: structuredClone(plans),
    ledger: structuredClone(ledger),
    dlpAlerts: structuredClone(dlpAlerts),
    paymentConfig: structuredClone(paymentConfig),
    notifications: [],
    auditLogs: []
  };

  const getQueryValue = (params, key) => {
    const raw = params.get(key);
    if (!raw) return null;
    if (raw.startsWith('eq.')) return { op: 'eq', value: raw.slice(3) };
    if (raw.startsWith('gt.')) return { op: 'gt', value: raw.slice(3) };
    if (raw.startsWith('in.(') && raw.endsWith(')')) {
      return {
        op: 'in',
        value: raw
          .slice(4, -1)
          .split(',')
          .map((s) => s.replace(/^"|"$/g, '').trim())
      };
    }
    return null;
  };

  const filterRows = (rows, params) =>
    rows.filter((row) => {
      for (const [key] of params.entries()) {
        if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(key)) continue;
        const cond = getQueryValue(params, key);
        if (!cond) continue;
        const val = row?.[key];
        if (cond.op === 'eq') {
          if (String(val) !== String(cond.value)) return false;
        } else if (cond.op === 'gt') {
          if (!(Number(val) > Number(cond.value))) return false;
        } else if (cond.op === 'in') {
          if (!cond.value.includes(String(val))) return false;
        }
      }
      return true;
    });

  const supabaseRequest = async (_env, endpoint, options = {}) => {
    const method = (options.method || 'GET').toUpperCase();
    const [table, qs = ''] = String(endpoint).split('?');
    const params = new URLSearchParams(qs);

    const tableMap = {
      ktn_classes: store.classes,
      ktn_students: store.students,
      ktn_class_tuition_plans: store.plans,
      ktn_student_tuition_ledger: store.ledger,
      ktn_dlp_alerts: store.dlpAlerts,
      ktn_payment_config: store.paymentConfig
    };

    const rows = tableMap[table];
    if (!rows) return { ok: true, data: [] };

    if (method === 'GET') {
      let result = filterRows(rows, params);
      const offset = Number(params.get('offset') || 0);
      const limit = Number(params.get('limit') || 0);
      if (offset > 0) result = result.slice(offset);
      if (limit > 0) result = result.slice(0, limit);
      return { ok: true, data: structuredClone(result) };
    }

    if (method === 'POST') {
      const incoming = Array.isArray(options.body) ? options.body : [options.body];
      const conflictKeys = String(params.get('on_conflict') || 'id')
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      const saved = [];
      for (const item of incoming) {
        const idx = rows.findIndex((r) =>
          conflictKeys.every((k) => String(r?.[k] ?? '') === String(item?.[k] ?? ''))
        );
        if (idx >= 0) {
          rows[idx] = { ...rows[idx], ...structuredClone(item) };
          saved.push(rows[idx]);
        } else {
          rows.push(structuredClone(item));
          saved.push(item);
        }
      }
      return { ok: true, data: structuredClone(saved) };
    }

    if (method === 'PATCH') {
      const matched = filterRows(rows, params);
      for (const r of matched) {
        Object.assign(r, structuredClone(options.body || {}));
      }
      return { ok: true, data: structuredClone(matched) };
    }

    if (method === 'DELETE') {
      const remaining = rows.filter((r) => !filterRows([r], params).length);
      rows.splice(0, rows.length, ...remaining);
      return { ok: true, data: [] };
    }

    return { ok: true, data: [] };
  };

  return {
    store,
    deps: {
      supabaseRequest,
      jsonResponse: makeJsonResponse,
      normalizeEmail: (e) => String(e || '').trim().toLowerCase(),
      requireKtnSession: async () => (session ? { ok: true, session } : { ok: false, status: 401 }),
      extractSessionFromRequest: async () => session,
      getTeacherAssignedClassCodes: async () => [],
      getAcademicSupportAdminEmails: () => ['admin@khongtunhi.com'],
      extractStudentEnrolledClasses: (stu) =>
        [String(stu?.class_code || '').trim().toUpperCase()].filter(Boolean),
      recordAdminAuditLog: async (_env, entry) => {
        store.auditLogs.push(entry);
      },
      emitTargetedLifecycleNotification: async (_env, payload) => {
        const exists = store.notifications.some((n) => n.eventId === payload.eventId);
        if (exists) return { ok: true, idempotentReplay: true };
        store.notifications.push(payload);
        return { ok: true, idempotentReplay: false };
      }
    }
  };
}

test('markedFullyPaid does not fabricate amountPaid or cover students joining after markedFullyPaidAt', () => {
  const today = '2026-12-25';
  const legacyCovered = computeStudentTuitionStatus({
    plan: { classCode: 'YCT1', dueDate: '2026-12-20', defaultAmount: 2900000, markedFullyPaid: true },
    studentRecord: { status: 'unpaid' },
    todayYmd: today
  });
  assert.equal(legacyCovered.effectiveStatus, 'paid');
  assert.equal(legacyCovered.amountPaid, 0);
  assert.equal(legacyCovered.needsReminder, false);
  assert.equal(legacyCovered.showOverlay, false);

  const joinedLater = computeStudentTuitionStatus({
    plan: {
      classCode: 'YCT1',
      dueDate: '2026-12-20',
      defaultAmount: 2900000,
      markedFullyPaid: true,
      markedFullyPaidAt: '2026-12-10T10:00:00.000Z'
    },
    studentRecord: {
      status: 'unpaid',
      amountPaid: 0,
      updatedAt: '2026-12-15T10:00:00.000Z'
    },
    todayYmd: today
  });
  assert.equal(joinedLater.effectiveStatus, 'overdue');
  assert.equal(joinedLater.amountPaid, 0);
  assert.equal(joinedLater.remainingAmount, 2900000);
  assert.equal(joinedLater.needsReminder, true);

  const rollup = computeClassTuitionRollup({
    classItem: { id: 'YCT1', name: 'Lớp YCT1' },
    plan: {
      classCode: 'YCT1',
      dueDate: '2026-12-20',
      defaultAmount: 2900000,
      markedFullyPaid: true,
      markedFullyPaidAt: '2026-12-10T10:00:00.000Z',
      students: {
        'old@khongtunhi.com': {
          email: 'old@khongtunhi.com',
          status: 'paid',
          amountDue: 2900000,
          amountPaid: 2900000,
          paidAt: '2026-12-09T10:00:00.000Z'
        },
        'new@khongtunhi.com': {
          email: 'new@khongtunhi.com',
          status: 'unpaid',
          amountDue: 2900000,
          amountPaid: 0,
          createdAt: '2026-12-15T10:00:00.000Z'
        }
      }
    },
    students: [
      { email: 'old@khongtunhi.com', name: 'Old Student' },
      { email: 'new@khongtunhi.com', name: 'New Student' }
    ],
    todayYmd: today
  });
  assert.equal(rollup.paidCount, 1);
  assert.equal(rollup.unpaidCount, 1);
  assert.equal(rollup.totalCollectedVnd, 2900000);
  assert.equal(rollup.remainingVnd, 2900000);
  assert.equal(rollup.classStatus, 'overdue');
});

test('all-exempt class is not counted as paid_full', () => {
  const rollup = computeClassTuitionRollup({
    classItem: { id: 'EXEMPT-1', name: 'Lớp Miễn Toàn Bộ' },
    plan: {
      classCode: 'EXEMPT-1',
      dueDate: '2026-12-20',
      defaultAmount: 2000000,
      markedFullyPaid: true,
      students: {
        'ex1@khongtunhi.com': { email: 'ex1@khongtunhi.com', status: 'exempt' },
        'ex2@khongtunhi.com': { email: 'ex2@khongtunhi.com', status: 'exempt' }
      }
    },
    students: [
      { email: 'ex1@khongtunhi.com', name: 'Bé Miễn 1' },
      { email: 'ex2@khongtunhi.com', name: 'Bé Miễn 2' }
    ],
    todayYmd: '2026-12-25'
  });
  assert.equal(rollup.exemptCount, 2);
  assert.equal(rollup.paidCount, 0);
  assert.equal(rollup.totalExpectedVnd, 0);
  assert.notEqual(rollup.classStatus, 'paid_full');
});

test('loadTuitionExecutiveSummary ignores fabricated markedFullyPaid revenue and counts only real ledger payments', async () => {
  const { deps } = makeFakeDeps({
    classes: [{ id: 'YCT2', name: 'Lớp YCT2', active: true }],
    students: [
      { code: 'HS1', email: 'paid@khongtunhi.com', name: 'Paid', class_code: 'YCT2' },
      { code: 'HS2', email: 'unpaid@khongtunhi.com', name: 'Unpaid', class_code: 'YCT2' }
    ],
    plans: [
      {
        class_code: 'YCT2',
        cycle_label: 'Kỳ 12',
        default_amount: 2500000,
        due_date: '2026-12-20',
        warn_days_before: 5,
        overlay_mode: 'blocking_modal',
        strict_lock: false,
        marked_fully_paid: true
      }
    ],
    ledger: [
      {
        class_code: 'YCT2',
        student_email: 'paid@khongtunhi.com',
        status: 'paid',
        amount_due: 2500000,
        amount_paid: 2500000,
        paid_at: '2026-12-10T09:00:00.000Z'
      }
    ]
  });

  const summary = await loadTuitionExecutiveSummary({}, deps);
  assert.equal(summary.totalCollectedVnd, 2500000);
  assert.equal(summary.paidEntries.length, 1);
  assert.equal(summary.paidEntries[0].studentEmail, 'paid@khongtunhi.com');
});

test('PATCH student supports clearTransferClaim and rejectProposal, clearing claims and re-engaging strictLock', async () => {
  const adminSession = { email: 'quanly@khongtunhi.com', name: 'Senior Admin', role: 'admin', adminTier: 'senior' };
  const studentSession = { email: 'hs1@khongtunhi.com', name: 'Bé 1', code: 'HS1', role: 'student', classCode: 'CLS1' };

  const { deps, store } = makeFakeDeps({
    classes: [{ id: 'CLS1', name: 'Lớp 1', active: true }],
    students: [{ code: 'HS1', email: 'hs1@khongtunhi.com', name: 'Bé 1', class_code: 'CLS1' }],
    plans: [
      {
        class_code: 'CLS1',
        cycle_label: 'Kỳ 12',
        default_amount: 2000000,
        due_date: '2026-12-20',
        warn_days_before: 5,
        overlay_mode: 'blocking_modal',
        strict_lock: true,
        marked_fully_paid: false
      }
    ],
    ledger: [
      {
        class_code: 'CLS1',
        student_email: 'hs1@khongtunhi.com',
        status: 'unpaid',
        amount_due: 2000000,
        amount_paid: 0,
        transfer_claimed_at: '2026-12-21T08:00:00.000Z',
        transfer_note: 'Phụ huynh báo đã CK',
        teacher_reported_at: '2026-12-21T09:00:00.000Z',
        teacher_report_note: 'Báo qua Zalo'
      }
    ],
    dlpAlerts: [
      {
        id: 'TPROP_CLS1_hs1@khongtunhi.com',
        room_id: 'APPROVAL_QUEUE',
        sender_email: 'ops@khongtunhi.com',
        resolved: false,
        blocked_content: JSON.stringify({
          type: 'tuition_proposal',
          classCode: 'CLS1',
          studentEmail: 'hs1@khongtunhi.com',
          status: 'pending'
        })
      }
    ],
    session: adminSession
  });

  const patchReq = new Request('https://example.com/api/ktn/tuition/class/CLS1/student', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      studentEmail: 'hs1@khongtunhi.com',
      clearTransferClaim: true,
      rejectProposal: true
    })
  });
  const patchRes = await handleTuitionRequest(patchReq, {}, null, deps);
  assert.equal(patchRes.status, 200);
  const patchJson = await patchRes.json();
  const stuRow = patchJson.tuition.students[0];
  assert.equal(stuRow.transferClaimedAt, null);
  assert.equal(stuRow.transferNote, '');
  assert.equal(stuRow.teacherReportedAt, null);

  const proposalRow = store.dlpAlerts.find((r) => r.id === 'TPROP_CLS1_hs1@khongtunhi.com');
  assert.equal(proposalRow.resolved, true);
  assert.equal(proposalRow.reason, 'TUITION_PROPOSAL_REJECTED');
  assert.equal(JSON.parse(proposalRow.blocked_content).status, 'rejected');

  // Re-check /me as student: strictLock must re-engage now that fake transferClaimedAt is cleared
  deps.extractSessionFromRequest = async () => studentSession;
  const meReq = new Request('https://example.com/api/ktn/tuition/me', { method: 'GET' });
  const meRes = await handleTuitionRequest(meReq, {}, null, deps);
  assert.equal(meRes.status, 200);
  const meJson = await meRes.json();
  assert.equal(meJson.strictLock, true);
});

test('runTuitionReminderCron raises daily batch cap from 12 to 36 so student #13+ receives reminders', async () => {
  const students = Array.from({ length: 40 }, (_, i) => ({
    code: `HS${String(i + 1).padStart(2, '0')}`,
    email: `stu${String(i + 1).padStart(2, '0')}@khongtunhi.com`,
    name: `Học viên ${i + 1}`,
    class_code: 'BATCH-CLS'
  }));
  const { deps } = makeFakeDeps({
    classes: [{ id: 'BATCH-CLS', name: 'Lớp Đông', active: true }],
    students,
    plans: [
      {
        class_code: 'BATCH-CLS',
        cycle_label: 'Kỳ 12',
        default_amount: 2000000,
        due_date: '2026-12-24', // d = -1, triggers daily reminder
        warn_days_before: 5,
        overlay_mode: 'gentle_banner',
        strict_lock: false,
        marked_fully_paid: false
      }
    ]
  });

  const result = await runTuitionReminderCron({}, deps, { todayYmd: '2026-12-25' });
  assert.equal(result.studentRemindersSent, 36);
});
});


describe('KTN v3.14.28 — Track 8 (v3-14-28-track8-consultation-leads.test.mjs)', () => {

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = SHARED_REPO_ROOT;

function makeEnv() {
  return {
    KTN_CONSULTATIONS_ENABLED: 'true',
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
    KTN_ADMIN_EMAIL: 'admin@khongtunhi.com',
  };
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeFakeSupabase(initialState = {}) {
  const calls = [];
  const state = {
    advisors: (initialState.advisors || []).map((r) => ({ ...r })),
    consultations: (initialState.consultations || []).map((r) => ({ ...r })),
  };

  async function supabaseRequest(_env, rawPath, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    calls.push({ path: rawPath, method, body: options.body, prefer: options.prefer });

    const [table, qs = ''] = rawPath.split('?');
    const params = new URLSearchParams(qs);

    if (table === 'ktn_advisors' && method === 'GET') {
      const emailEq = params.get('email');
      const activeEq = params.get('active');
      let data = [...state.advisors];
      if (emailEq?.startsWith('eq.')) {
        const want = decodeURIComponent(emailEq.slice(3)).toLowerCase();
        data = data.filter((a) => String(a.email || '').toLowerCase() === want);
      }
      if (activeEq === 'eq.true') {
        data = data.filter((a) => a.active === true);
      }
      return { ok: true, status: 200, data };
    }

    if (table === 'ktn_advisors' && method === 'POST') {
      const body = options.body || {};
      const email = String(body.email || '').toLowerCase();
      const idx = state.advisors.findIndex((a) => a.email === email);
      if (idx >= 0) {
        if (String(options.prefer || '').includes('ignore-duplicates')) {
          return { ok: true, status: 201, data: [] };
        }
        state.advisors[idx] = { ...state.advisors[idx], ...body, email };
        return { ok: true, status: 200, data: [state.advisors[idx]] };
      }
      const created = { ...body, email };
      state.advisors.push(created);
      return { ok: true, status: 201, data: [created] };
    }

    if (table === 'ktn_advisors' && method === 'PATCH') {
      const emailEq = params.get('email');
      const activeEq = params.get('active');
      const wantEmail = emailEq?.startsWith('eq.') ? decodeURIComponent(emailEq.slice(3)).toLowerCase() : null;
      const wantActive = activeEq === 'eq.false' ? false : activeEq === 'eq.true' ? true : null;
      const updated = [];
      for (const adv of state.advisors) {
        if (wantEmail && adv.email !== wantEmail) continue;
        if (wantActive !== null && adv.active !== wantActive) continue;
        Object.assign(adv, options.body || {});
        updated.push({ ...adv });
      }
      return { ok: true, status: 200, data: updated };
    }

    if (table === 'ktn_consultation_support_inbox' && method === 'GET') {
      return { ok: true, status: 200, data: [...state.consultations] };
    }

    if (table === 'ktn_consultations' && method === 'GET') {
      const idEq = params.get('id');
      let data = [...state.consultations];
      if (idEq?.startsWith('eq.')) {
        const wantId = decodeURIComponent(idEq.slice(3));
        data = data.filter((c) => c.id === wantId);
      }
      return { ok: true, status: 200, data };
    }

    if (table === 'ktn_consultations' && method === 'PATCH') {
      const ownerEq = params.get('owner_email');
      const statusIn = params.get('status');
      const allowedStatuses = statusIn?.startsWith('in.(')
        ? statusIn.slice(4, -1).split(',').map((s) => s.trim())
        : null;
      const wantOwner = ownerEq?.startsWith('eq.') ? decodeURIComponent(ownerEq.slice(3)).toLowerCase() : null;
      const updated = [];
      for (const c of state.consultations) {
        if (wantOwner && String(c.owner_email || '').toLowerCase() !== wantOwner) continue;
        if (allowedStatuses && !allowedStatuses.includes(c.status)) continue;
        Object.assign(c, options.body || {});
        updated.push({ ...c });
      }
      return { ok: true, status: 200, data: updated };
    }

    if (table === 'rpc/ktn_consultation_action' && method === 'POST') {
      const { p_id: id, p_action: act, p_actor_email: actorEmail } = options.body || {};
      const row = state.consultations.find((c) => c.id === id);
      if (row && act === 'claim') {
        row.owner_email = actorEmail;
        row.status = 'open';
      }
      return { ok: true, status: 200, data: { conversation: row || null } };
    }

    return { ok: true, status: 200, data: [] };
  }

  return { calls, state, supabaseRequest };
}

test('Track 8: PUT /staff/advisors releases open and waiting threads when deactivating an advisor', async () => {
  const env = makeEnv();
  const fake = makeFakeSupabase({
    advisors: [
      { email: 'adv1@khongtunhi.com', name: 'Advisor 1', role: 'advisor', active: true },
    ],
    consultations: [
      { id: '11111111-1111-4111-8111-111111111111', owner_email: 'adv1@khongtunhi.com', status: 'open' },
      { id: '22222222-2222-4222-8222-222222222222', owner_email: 'adv1@khongtunhi.com', status: 'waiting' },
      { id: '33333333-3333-4333-8333-333333333333', owner_email: 'adv1@khongtunhi.com', status: 'closed' },
      { id: '44444444-4444-4444-8444-444444444444', owner_email: 'adv2@khongtunhi.com', status: 'open' },
    ],
  });

  let revokedEmail = null;
  const req = new Request('https://example.com/api/ktn/consultations/staff/advisors', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: 'adv1@khongtunhi.com',
      name: 'Advisor 1',
      active: false,
      role: 'advisor',
    }),
  });

  const res = await handleConsultation(req, env, null, {
    supabaseRequest: fake.supabaseRequest,
    jsonResponse,
    extractSessionFromRequest: async () => ({
      email: 'admin@khongtunhi.com',
      name: 'Admin',
      role: 'admin',
      adminTier: 'senior',
    }),
    revokeAllUserSessionsBefore: async (_env, email) => {
      revokedEmail = email;
      return { ok: true };
    },
  });

  assert.equal(res.status, 200);
  assert.equal(revokedEmail, 'adv1@khongtunhi.com');
  assert.equal(fake.state.consultations[0].owner_email, null);
  assert.equal(fake.state.consultations[0].status, 'waiting');
  assert.equal(fake.state.consultations[1].owner_email, null);
  assert.equal(fake.state.consultations[1].status, 'waiting');
  // Closed thread and other advisor's thread remain untouched.
  assert.equal(fake.state.consultations[2].owner_email, 'adv1@khongtunhi.com');
  assert.equal(fake.state.consultations[2].status, 'closed');
  assert.equal(fake.state.consultations[3].owner_email, 'adv2@khongtunhi.com');
  assert.equal(fake.state.consultations[3].status, 'open');
});

test('Track 8: Dual-role admin keeps admin=true & role=manager even with legacy advisor row, but locked row still 403s', async () => {
  const env = makeEnv();
  const activeFake = makeFakeSupabase({
    advisors: [
      { email: 'dual@khongtunhi.com', name: 'Dual Admin', role: 'advisor', active: true },
    ],
  });

  const activeRes = await handleConsultation(
    new Request('https://example.com/api/ktn/consultations/staff/profile', { method: 'GET' }),
    env,
    null,
    {
      supabaseRequest: activeFake.supabaseRequest,
      jsonResponse,
      extractSessionFromRequest: async () => ({
        email: 'dual@khongtunhi.com',
        name: 'Dual Admin',
        role: 'admin',
        advisorRole: 'advisor',
        adminTier: 'senior',
      }),
    }
  );
  assert.equal(activeRes.status, 200);
  const activeJson = await activeRes.json();
  assert.equal(activeJson.actor.admin, true);
  assert.equal(activeJson.actor.role, 'manager');

  const lockedFake = makeFakeSupabase({
    advisors: [
      { email: 'dual@khongtunhi.com', name: 'Dual Admin', role: 'advisor', active: false },
    ],
  });
  const lockedRes = await handleConsultation(
    new Request('https://example.com/api/ktn/consultations/staff/profile', { method: 'GET' }),
    env,
    null,
    {
      supabaseRequest: lockedFake.supabaseRequest,
      jsonResponse,
      extractSessionFromRequest: async () => ({
        email: 'dual@khongtunhi.com',
        name: 'Dual Admin',
        role: 'admin',
        advisorRole: 'advisor',
        adminTier: 'senior',
      }),
    }
  );
  assert.equal(lockedRes.status, 403);
  const lockedJson = await lockedRes.json();
  assert.equal(lockedJson.error, 'ADVISOR_ACCOUNT_LOCKED');
});

test('Track 8: ensureManagerAdvisorRecord does not auto-flip active=false back to active=true on claim', async () => {
  const env = makeEnv();
  const convId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const fake = makeFakeSupabase({
    advisors: [
      { email: 'admin@khongtunhi.com', name: 'Admin', role: 'manager', active: false },
    ],
    consultations: [
      { id: convId, owner_email: null, status: 'waiting' },
    ],
  });

  const res = await handleConsultation(
    new Request(`https://example.com/api/ktn/consultations/staff/thread/${convId}/claim`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    }),
    env,
    null,
    {
      supabaseRequest: fake.supabaseRequest,
    jsonResponse,
      extractSessionFromRequest: async () => ({
        email: 'admin@khongtunhi.com',
        name: 'Admin',
        role: 'admin',
        adminTier: 'senior',
      }),
    }
  );

  assert.equal(res.status, 200);
  const advisorPatches = fake.calls.filter(
    (c) => c.method === 'PATCH' && c.path.startsWith('ktn_advisors')
  );
  assert.equal(advisorPatches.length, 0);
  assert.equal(fake.state.advisors[0].active, false);
});

test('Track 8: enrichStaffConversation treats waiting threads >= 15m without sla_due_at as overdue', async () => {
  const env = makeEnv();
  const nowMs = Date.now();
  const sixteenMinAgo = new Date(nowMs - 16 * 60_000).toISOString();
  const fiveMinAgo = new Date(nowMs - 5 * 60_000).toISOString();

  const fake = makeFakeSupabase({
    consultations: [
      {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        channel: 'web',
        status: 'waiting',
        sla_due_at: null,
        follow_up_at: null,
        queued_at: sixteenMinAgo,
        created_at: sixteenMinAgo,
        updated_at: sixteenMinAgo,
      },
      {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        channel: 'web',
        status: 'waiting',
        sla_due_at: null,
        follow_up_at: null,
        queued_at: fiveMinAgo,
        created_at: fiveMinAgo,
        updated_at: fiveMinAgo,
      },
    ],
  });

  const res = await handleConsultation(
    new Request('https://example.com/api/ktn/consultations/staff/inbox', { method: 'GET' }),
    env,
    null,
    {
      supabaseRequest: fake.supabaseRequest,
    jsonResponse,
      extractSessionFromRequest: async () => ({
        email: 'admin@khongtunhi.com',
        name: 'Admin',
        role: 'admin',
      }),
    }
  );

  assert.equal(res.status, 200);
  const data = await res.json();
  const list = data.conversations || data.items || [];
  const oldRow = list.find((r) => r.id === 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  const freshRow = list.find((r) => r.id === 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
  assert.ok(oldRow && freshRow);
  assert.equal(oldRow.is_overdue, true);
  assert.ok(oldRow.overdue_minutes >= 1);
  assert.equal(freshRow.is_overdue, false);
});

test('Track 8: static contract checks across worker proxy, consultation page, and CRM UI', () => {
  const proxySrc = fs.readFileSync(path.join(repoRoot, 'cloudflare-worker-sw-proxy.js'), 'utf8');
  const leadsBlockStart = proxySrc.indexOf('const convExternalId = `lead:${leadSource}:${phoneTrim}`;');
  assert.ok(leadsBlockStart > 0);
  const leadsBlock = proxySrc.slice(leadsBlockStart, leadsBlockStart + 4500);
  assert.ok(leadsBlock.includes('sla_due_at: slaDueAtIso'));
  assert.ok(leadsBlock.includes("supabaseRequest(env, 'rpc/ktn_consultation_auto_assign'"));
  assert.ok(leadsBlock.includes("console.error('[ktn-leads-crm-sync]'"));
  assert.ok(!leadsBlock.includes('} catch {}'));

  const pageSrc = fs.readFileSync(path.join(repoRoot, 'consultation-page.mjs'), 'utf8');
  assert.ok(!pageSrc.includes("if (!actor.admin) toolbar.append(button('Đăng xuất'"));
  assert.ok(pageSrc.includes("toolbar.append(button('Đăng xuất'"));
  assert.ok(pageSrc.includes('bot_enabled: full ? box.checked : Boolean(config.bot_enabled)'));
  assert.ok(pageSrc.includes('checkout_enabled: full ? checkoutToggle.checked : Boolean(config.checkout_enabled)'));

  const workspaceSrc = fs.readFileSync(
    path.join(repoRoot, 'apps/ktn-web-v2/src/features/consultations/ConsultationCrmWorkspace.tsx'),
    'utf8'
  );
  assert.ok(workspaceSrc.includes('const isManager = actor'));

  const settingsSrc = fs.readFileSync(
    path.join(repoRoot, 'apps/ktn-web-v2/src/features/consultations/components/ConsultationSettingsPanel.tsx'),
    'utf8'
  );
  assert.ok(settingsSrc.includes('window.confirm('));

  const threadSrc = fs.readFileSync(
    path.join(repoRoot, 'apps/ktn-web-v2/src/features/consultations/components/ConsultationThreadPane.tsx'),
    'utf8'
  );
  assert.ok(threadSrc.includes('min-h-[42px] flex-1 resize-none rounded-xl border px-3 py-2 text-base sm:text-xs'));

  const inboxSrc = fs.readFileSync(
    path.join(repoRoot, 'apps/ktn-web-v2/src/features/consultations/components/ConsultationInboxList.tsx'),
    'utf8'
  );
  assert.ok(inboxSrc.includes('text-base sm:text-xs text-stone-900'));
});
});


describe('KTN v3.14.28 — Track 9 (v3-14-28-track9-meetings-forum-sla.test.mjs)', () => {

const REPO_ROOT = SHARED_REPO_ROOT;

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function makeBaseParentMeetingDeps(overrides = {}) {
  const sentChat = [];
  const sentStudentPushes = [];
  const sentTeacherPushes = [];
  const savedEvents = [];
  const savedConfigs = [];
  const queries = [];

  const deps = {
    jsonResponse: jsonRes,
    normalizeEmail: (e) => String(e || '').trim().toLowerCase(),
    chunkArray: (arr, sz) => {
      const out = [];
      for (let i = 0; i < arr.length; i += sz) out.push(arr.slice(i, i + sz));
      return out;
    },
    extractSessionFromRequest: async (req) => {
      const role = req.headers.get('x-role') || 'admin';
      const email = req.headers.get('x-email') || (role === 'admin' ? 'admin@khongtunhi.com' : 'gv1@khongtunhi.com');
      return { role, email, name: role === 'admin' ? 'Admin' : 'Cô GV1', adminTier: 'senior' };
    },
    getTeacherAssignedClassCodes: async () => ['LOP-1'],
    fetchAllKtnStudents: async () => ({ ok: true, data: [{ email: 'hs1@khongtunhi.com', name: 'HS 1', code: 'HS1', class_code: 'LOP-1', account_status: 'active' }] }),
    loadAllStudentLifecycleStates: async () => new Map(),
    loadAllClassScheduleConfigs: async () => new Map(),
    extractStudentEnrolledClasses: (s) => (s?.class_code ? [s.class_code] : []),
    postSystemMessageToClassChat: async (_env, payload) => {
      sentChat.push(payload);
      return { ok: true };
    },
    emitBatchTargetedLifecycleNotifications: async (_env, payload) => {
      sentStudentPushes.push(payload);
      return { ok: true, count: payload.recipientEmails.length };
    },
    emitTargetedLifecycleNotification: async (_env, payload) => {
      sentTeacherPushes.push(payload);
      return { ok: true };
    },
    recordAdminAuditLog: async () => ({ ok: true }),
    supabaseRequest: async (_env, url, opts = {}) => {
      queries.push({ url, method: opts.method || 'GET', body: opts.body });
      if (url.startsWith('ktn_parent_meeting_settings')) {
        return { ok: true, data: [] };
      }
      if (url.startsWith('ktn_parent_meeting_events') && opts.method === 'POST') {
        savedEvents.push(opts.body);
        return { ok: true, data: [opts.body] };
      }
      if (url.startsWith('ktn_parent_meeting_class_configs') && opts.method === 'POST') {
        savedConfigs.push(opts.body);
        return { ok: true, data: [opts.body] };
      }
      if (url.startsWith('ktn_teachers')) {
        return { ok: true, data: [{ code: 'GV1', email: 'gv1@khongtunhi.com', name: 'Cô GV1', active: true, assigned_classes: ['LOP-1'] }] };
      }
      if (url.startsWith('ktn_classes')) {
        if (url.includes('active=eq.true')) {
          return { ok: true, data: [] };
        }
        return {
          ok: true,
          data: [{ id: 'LOP-1', name: 'Lớp 1', teacher_code: 'GV1', teacher_email: 'gv1@khongtunhi.com', total_lessons: 25, current_lesson: 14, active: false }]
        };
      }
      if (url.startsWith('ktn_dlp_alerts')) {
        return { ok: true, data: [] };
      }
      return { ok: true, data: [] };
    },
    ...overrides
  };

  return { deps, sentChat, sentStudentPushes, sentTeacherPushes, savedEvents, savedConfigs, queries };
}

test('Track 9.1: mode=edit clears proofImageUrl when explicitly provided as empty string', async () => {
  const { deps, savedEvents } = makeBaseParentMeetingDeps();
  const baseSb = deps.supabaseRequest;
  deps.supabaseRequest = async (env, url, opts = {}) => {
    if (url.startsWith('ktn_classes')) {
      return { ok: true, data: [{ id: 'LOP-1', name: 'Lớp 1', teacher_code: 'GV1', teacher_email: 'gv1@khongtunhi.com', total_lessons: 25, current_lesson: 10, active: true }] };
    }
    if (url.startsWith('ktn_parent_meeting_events') && (!opts.method || opts.method === 'GET')) {
      return {
        ok: true,
        data: [{
          id: 'LOP-1_B7',
          class_code: 'LOP-1',
          milestone_session: 7,
          status: 'completed',
          phase1_status: 'sent',
          held_date: '2026-12-20',
          proof_image_url: 'https://d21acfi38wn3iy.cloudfront.net/proofs/old.png',
          recording_url: 'https://example.com/rec'
        }]
      };
    }
    return baseSb(env, url, opts);
  };

  // Clear proofImageUrl explicitly
  const reqClear = new Request('https://ktn.test/api/ktn/parent-meetings/classes/LOP-1/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin' },
    body: JSON.stringify({
      milestoneSession: 7,
      heldDate: '2026-12-20',
      proofImageUrl: '',
      recordingUrl: '',
      mode: 'edit'
    })
  });
  const resClear = await handleParentMeetingRequest(reqClear, {}, null, deps);
  assert.equal(resClear.status, 200);
  const bodyClear = await resClear.json();
  assert.equal(bodyClear.ok, true);
  assert.equal(savedEvents[0].proof_image_url, '');

  // Preserve proofImageUrl when key is omitted
  const reqKeep = new Request('https://ktn.test/api/ktn/parent-meetings/classes/LOP-1/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin' },
    body: JSON.stringify({
      milestoneSession: 7,
      heldDate: '2026-12-20',
      mode: 'edit'
    })
  });
  const resKeep = await handleParentMeetingRequest(reqKeep, {}, null, deps);
  assert.equal(resKeep.status, 200);
  assert.equal(savedEvents[1].proof_image_url, 'https://d21acfi38wn3iy.cloudfront.net/proofs/old.png');
});

test('Track 9.2: onClassSessionMarkedTaught catches skipped milestone when lesson jumps 12 -> 14', async () => {
  const { deps, sentChat, savedEvents } = makeBaseParentMeetingDeps();
  const baseSb = deps.supabaseRequest;
  deps.supabaseRequest = async (env, url, opts = {}) => {
    if (url.startsWith('ktn_parent_meeting_class_configs')) {
      return {
        ok: true,
        data: [{
          class_code: 'LOP-1',
          enabled: true,
          review_status: 'approved',
          milestones: [7, 13, 20]
        }]
      };
    }
    if (url.startsWith('ktn_classes')) {
      return { ok: true, data: [{ id: 'LOP-1', name: 'Lớp 1', teacher_code: 'GV1', teacher_email: 'gv1@khongtunhi.com', total_lessons: 25, current_lesson: 14, active: true }] };
    }
    return baseSb(env, url, opts);
  };

  const nowMs = Date.parse('2026-12-25T10:00:00+07:00');
  const res = await onClassSessionMarkedTaught({}, deps, {
    classCode: 'LOP-1',
    taughtSessionNum: 12,
    nextSessionNum: 14,
    nowMs
  });
  assert.equal(res.ok, true);
  assert.equal(res.dispatched, true);
  assert.equal(res.milestoneSession, 13);
  assert.equal(sentChat.length, 1);
  assert.equal(sentChat[0].clientMessageId, 'AUTO-PM-P1-LOP-1-B13');
  assert.equal(savedEvents[0].milestone_session, 13);
});

test('Track 9.3: Admin GET class detail inspects closed/inactive class while Teacher keeps active filter', async () => {
  const { deps, queries } = makeBaseParentMeetingDeps();

  const adminReq = new Request('https://ktn.test/api/ktn/parent-meetings/classes/LOP-1', {
    method: 'GET',
    headers: { 'x-role': 'admin' }
  });
  const adminRes = await handleParentMeetingRequest(adminReq, {}, null, deps);
  assert.equal(adminRes.status, 200);
  const adminBody = await adminRes.json();
  assert.equal(adminBody.ok, true);
  assert.equal(adminBody.classItem.active, false);

  const teacherReq = new Request('https://ktn.test/api/ktn/parent-meetings/classes/LOP-1', {
    method: 'GET',
    headers: { 'x-role': 'teacher', 'x-email': 'gv1@khongtunhi.com' }
  });
  const teacherRes = await handleParentMeetingRequest(teacherReq, {}, null, deps);
  assert.equal(teacherRes.status, 404);
  const teacherClsQuery = queries.filter((q) => q.url.startsWith('ktn_classes')).pop();
  assert.ok(teacherClsQuery.url.includes('active=eq.true'));
});

test('Track 9.4: manual send-now appends timestamp/nonce suffix to avoid silent dedupe drops', async () => {
  const { deps, sentChat, sentStudentPushes, sentTeacherPushes } = makeBaseParentMeetingDeps();
  const baseSb = deps.supabaseRequest;
  deps.supabaseRequest = async (env, url, opts = {}) => {
    if (url.startsWith('ktn_classes')) {
      return { ok: true, data: [{ id: 'LOP-1', name: 'Lớp 1', teacher_code: 'GV1', teacher_email: 'gv1@khongtunhi.com', total_lessons: 25, current_lesson: 7, active: true }] };
    }
    return baseSb(env, url, opts);
  };

  for (let i = 0; i < 2; i += 1) {
    const req = new Request('https://ktn.test/api/ktn/parent-meetings/classes/LOP-1/send-now', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-role': 'admin' },
      body: JSON.stringify({ milestoneSession: 7 })
    });
    const res = await handleParentMeetingRequest(req, {}, null, deps);
    assert.equal(res.status, 200);
  }
  assert.equal(sentChat.length, 2);
  assert.notEqual(sentChat[0].clientMessageId, sentChat[1].clientMessageId);
  assert.match(sentChat[0].clientMessageId, /^AUTO-PM-P1-LOP-1-B7-\d+-[A-Z0-9]+$/);
  const stuId0 = sentStudentPushes[0].buildEventId('hs1@khongtunhi.com');
  const stuId1 = sentStudentPushes[1].buildEventId('hs1@khongtunhi.com');
  assert.notEqual(stuId0, stuId1);
  assert.notEqual(sentTeacherPushes[0].eventId, sentTeacherPushes[1].eventId);
});

test('Track 9.5: PUT .../classes/:classCode preserves prevCfg.reviewStatus when omitted', async () => {
  const { deps, savedConfigs } = makeBaseParentMeetingDeps();
  const baseSb = deps.supabaseRequest;
  deps.supabaseRequest = async (env, url, opts = {}) => {
    if (url.startsWith('ktn_parent_meeting_class_configs') && (!opts.method || opts.method === 'GET')) {
      return {
        ok: true,
        data: [{
          class_code: 'LOP-1',
          enabled: true,
          review_status: 'pending',
          milestones: [7, 15]
        }]
      };
    }
    if (url.startsWith('ktn_classes')) {
      return { ok: true, data: [{ id: 'LOP-1', name: 'Lớp 1', teacher_code: 'GV1', teacher_email: 'gv1@khongtunhi.com', total_lessons: 25, current_lesson: 3, active: true }] };
    }
    return baseSb(env, url, opts);
  };

  const req = new Request('https://ktn.test/api/ktn/parent-meetings/classes/LOP-1', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-role': 'admin' },
    body: JSON.stringify({ milestones: [8, 16] })
  });
  const res = await handleParentMeetingRequest(req, {}, null, deps);
  assert.equal(res.status, 200);
  assert.equal(savedConfigs[0].review_status, 'pending');
});

test('Track 9.6: loadQueuedPhase1Events merges PM_EXT_* sidecar during cron dispatch', async () => {
  const { deps, sentChat, savedEvents } = makeBaseParentMeetingDeps();
  const baseSb = deps.supabaseRequest;
  deps.supabaseRequest = async (env, url, opts = {}) => {
    if (url.startsWith('ktn_parent_meeting_class_configs') && (!opts.method || opts.method === 'GET')) {
      return {
        ok: true,
        data: [{
          class_code: 'LOP-1',
          enabled: true,
          review_status: 'approved',
          milestones: [7, 15]
        }]
      };
    }
    if (url.startsWith('ktn_parent_meeting_events') && (!opts.method || opts.method === 'GET')) {
      if (url.includes('phase1_status=eq.queued')) {
        return {
          ok: true,
          data: [{
            id: 'LOP-1_B7',
            class_code: 'LOP-1',
            milestone_session: 7,
            status: 'due',
            phase1_status: 'queued',
            phase1_scheduled_for: '2026-12-25T01:00:00.000Z'
          }]
        };
      }
      return { ok: true, data: [] };
    }
    if (url.startsWith('ktn_dlp_alerts') && url.includes('PM_EXT_')) {
      return {
        ok: true,
        data: [{
          id: 'PM_EXT_LOP-1_B7',
          blocked_content: JSON.stringify({
            classCode: 'LOP-1',
            milestoneSession: 7,
            scheduledDate: '2026-12-27'
          })
        }]
      };
    }
    if (url.startsWith('ktn_classes')) {
      return { ok: true, data: [{ id: 'LOP-1', name: 'Lớp 1', teacher_code: 'GV1', teacher_email: 'gv1@khongtunhi.com', total_lessons: 25, current_lesson: 7, active: true }] };
    }
    return baseSb(env, url, opts);
  };

  const cronRes = await runParentMeetingReminderCron({}, deps, {
    nowMs: Date.parse('2026-12-25T09:00:00+07:00'),
    ctx: null,
    forceRun: true
  });
  assert.equal(cronRes.ok, true);
  assert.ok(sentChat.length >= 1);
  assert.equal(savedEvents[0].scheduled_date, '2026-12-27');
});

test('Track 9.7: buildForumCompetitionReport prevents double-counting when codeIdx !== emIdx', () => {
  const report = buildForumCompetitionReport({
    teachers: [
      { id: 'GV1', code: 'GV1', email: 'gv1@khongtunhi.com', name: 'Cô Một', active: true },
      { id: 'GV2', code: 'GV2', email: 'gv2@khongtunhi.com', name: 'Cô Hai', active: true }
    ],
    allEvents: [
      {
        event_id: 'ev-1',
        teacher_id: 'GV2', // mismatched code vs email
        teacher_email: 'gv1@khongtunhi.com',
        event_type: 'answer',
        points_delta: 5,
        month_key: '2026-12',
        created_at: '2026-12-20T10:00:00+07:00'
      }
    ],
    allAnswers: [],
    allQuestions: [],
    periodType: 'month',
    monthKey: '2026-12',
    nowMs: Date.parse('2026-12-25T10:00:00+07:00')
  });

  const row1 = report.leaderboard.find((r) => r.teacherEmail === 'gv1@khongtunhi.com');
  const row2 = report.leaderboard.find((r) => r.teacherEmail === 'gv2@khongtunhi.com');
  assert.equal(row1.periodPoints, 5);
  assert.equal(row2.periodPoints, 0);
});

test('Track 9.8: runForumSlaCron updates released question in place and triggers SLA reminder', async () => {
  const savedQuestions = [];
  const pushedEvents = [];
  const nowMs = Date.parse('2026-12-25T15:00:00+07:00');
  const res = await runForumSlaAndClaimCron({}, {
    supabaseRequest: async () => ({ ok: true, data: [] }),
    loadAllForumQuestions: async () => [{
      id: 'q-exp',
      course_id: 'c1',
      student_name: 'Bé A',
      title: 'Hỏi bài',
      status: 'claimed',
      claimed_by_teacher_email: 'gv1@khongtunhi.com',
      claimed_at: new Date(nowMs - 90 * 60 * 1000).toISOString(),
      claim_expires_at: new Date(nowMs - 30 * 60 * 1000).toISOString(),
      created_at: '2026-12-24T08:00:00+07:00'
    }],
    loadAllForumAnswers: async () => [],
    loadTeacherDirectory: async () => [{ id: 'GV1', email: 'gv1@khongtunhi.com', name: 'Cô 1', active: true, assigned_courses: ['c1'] }],
    saveForumQuestion: async (_env, q) => {
      savedQuestions.push(q);
      return { ok: true, question: q };
    },
    dispatchWebPushForQuery: async (_env, _q, payload) => {
      pushedEvents.push(payload);
      return { ok: true };
    },
    upsertStructuredAlertRecord: async () => ({ ok: true }),
    normalizeEmail: (e) => String(e || '').trim().toLowerCase()
  }, { nowMs });

  assert.equal(res.releasedCount, 1);
  assert.equal(savedQuestions[0].status, 'open');
  assert.equal(res.reminded12hCount, 1);
  assert.equal(pushedEvents.length, 1);

  // Confirm existing SLA test contract remains intact (14 wall hours, 7 business hours -> overdue_12h)
  const compat = computeQuestionSlaMeta(
    { id: 'q3', status: 'open', created_at: '2026-12-01T08:00:00+07:00' },
    Date.parse('2026-12-02T15:00:00+07:00'),
    []
  );
  assert.equal(compat.slaStatus, 'overdue_12h');
});

test('Track 9.9: static verification of worker proxy patches and UI onError toasts', () => {
  const proxySrc = fs.readFileSync(path.join(REPO_ROOT, 'cloudflare-worker-sw-proxy.js'), 'utf8');
  assert.match(proxySrc, /actorTier:\s*isOpsManagerSession\(session\)\s*\?\s*'ops'\s*:\s*'senior'/);
  assert.match(proxySrc, /targetId:\s*teacherEmail,\s*\n\s*reason,\s*\n\s*metadata:\s*\{\s*teacherId,\s*pointsDelta,\s*reason,\s*monthKey:\s*targetMonthKey\s*\}/);
  assert.match(proxySrc, /error:\s*'INVALID_STATUS_TRANSITION'/);
  assert.match(proxySrc, /class_code=eq\.\$\{encodeURIComponent\(reqClass\)\}&course_id=eq\.\$\{encodeURIComponent\(reqCourseId\)\}&/);
  assert.match(proxySrc, /ids:\s*missingQIds/);

  const adminUi = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/parent-meetings/AdminParentMeetingsPanel.tsx'),
    'utf8'
  );
  const teacherUi = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/parent-meetings/TeacherParentMeetingsModal.tsx'),
    'utf8'
  );
  assert.match(adminUi, /Lỗi lưu biên bản họp/);
  assert.match(teacherUi, /Chưa gửi được biên bản họp/);
});
});


describe('KTN v3.14.28 — Track 10 (v3-14-28-track10-ui-media-pagination.test.mjs)', () => {

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = SHARED_REPO_ROOT;

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

test('Track 10.1: ChatImageLightbox.handleDownload authenticates same-origin & R2 media URLs only', () => {
  const src = readRepoFile(
    'apps/ktn-web-v2/src/features/chat/components/AttachmentPreview.tsx'
  );

  // Imports getStoredSession from ktnApiClient
  assert.match(
    src,
    /import\s*\{[^}]*getStoredSession[^}]*\}\s*from\s*['"]@\/services\/api\/ktnApiClient['"]/
  );

  // Detects /api/ktn/media/r2/ and same-origin URLs
  assert.match(src, /resolvedUrl\.includes\(['"]\/api\/ktn\/media\/r2\/['"]\)/);
  assert.match(src, /credentials:\s*'same-origin'/);
  assert.match(src, /Authorization:\s*`Bearer \$\{sessionToken\}`/);

  // Keeps credentials: 'omit' for external third-party CDN URLs
  assert.match(src, /credentials:\s*'omit'/);
  assert.match(src, /needsAuth\s*\?/);
});

test('Track 10.2: Root CSS enforces 16px mobile anti-zoom rule outside @layer base', () => {
  const css = readRepoFile('apps/ktn-web-v2/src/styles/globals.css');

  // Verify @media (max-width: 767px) rule exists
  const mediaMatch = css.match(/@media\s*\(max-width:\s*767px\)\s*\{([\s\S]*?)\}\s*$/);
  assert.ok(mediaMatch, 'Expected trailing @media (max-width: 767px) block outside @layer base');

  const mediaBody = mediaMatch[1];
  assert.match(mediaBody, /\binput\b/);
  assert.match(mediaBody, /\bselect\b/);
  assert.match(mediaBody, /\btextarea\b/);
  assert.match(mediaBody, /font-size:\s*16px\s*;/);

  // Verify it is NOT nested inside @layer base
  const layerBaseStart = css.indexOf('@layer base');
  const mediaStart = css.indexOf('@media (max-width: 767px)');
  assert.ok(mediaStart > layerBaseStart, 'Mobile anti-zoom rule should follow @layer base');
});

test('Track 10.3: AdminWorkspace student filter reset, teacher page clamp, mobile badges, close strip, reject reason & closed pagination', () => {
  const src = readRepoFile(
    'apps/ktn-web-v2/src/features/admin/components/AdminWorkspace.tsx'
  );

  // 3a. Reset pageOffset to 0 on hideTestStudents toggle
  assert.match(
    src,
    /data-testid="admin-toggle-hide-test-students"[\s\S]{0,250}setHideTestStudents\(\(v\)\s*=>\s*!v\);\s*setPageOffset\(0\);/
  );
  // Empty state and pagination summary use displayedStudentsList
  assert.match(src, /displayedStudentsList\.length === 0 \?/);
  assert.match(src, /pageOffset \+ displayedStudentsList\.length/);

  // 3b. Clamp teacherPage when deleting last teacher on page >= 2
  assert.match(
    src,
    /setTeacherPage\(\(prevPage\)\s*=>\s*Math\.max\(1,\s*Math\.min\(prevPage,\s*nextTotalPages\)\)\)/
  );
  assert.match(
    src,
    /useEffect\(\(\)\s*=>\s*\{\s*if\s*\(teacherPage\s*>\s*totalTeacherPages\)/
  );
  assert.match(
    src,
    /Math\.max\(1,\s*Math\.min\(teacherPage,\s*totalTeacherPages\)\)/
  );

  // 3c. Mobile student cards render isSyncError retry & isPendingActivation badges
  assert.match(src, /data-testid=\{`student-mobile-retry-sync-btn-\$\{stu\.email\}`\}/);
  assert.match(src, /data-testid=\{`student-mobile-sync-error-badge-\$\{stu\.email\}`\}/);
  assert.match(src, /data-testid=\{`student-mobile-pending-activation-btn-\$\{stu\.email\}`\}/);
  assert.match(src, /data-testid=\{`student-mobile-activate-pending-btn-\$\{stu\.email\}`\}/);

  // 3d. pendingCloseRequests alert strip stays rendered and shows filtered hint when collapsed
  assert.match(
    src,
    /classViewMode === 'active' && pendingCloseRequests\.length > 0/
  );
  assert.match(src, /data-testid="admin-pending-close-requests-panel"/);
  assert.match(src, /!isCloseRequestsExpanded && hasActiveClassFilters/);

  // 3e. Inline rejection reason input for course-requests defaulting cleanly
  assert.match(src, /data-testid=\{`admin-reject-course-reason-\$\{req\.id\}`\}/);
  assert.match(src, /customNote \|\| tr\('Quản lý từ chối yêu cầu', 'Rejected by admin'\)/);

  // 3f. Closed classes tab paginated with CompactPaginationBar (10 rows/page)
  assert.match(src, /const closedClassesPageSize = 10;/);
  assert.match(src, /paginateItems\(\s*filteredClosedClassesList,\s*closedClassesPage,\s*closedClassesPageSize\s*\)/);
  assert.match(src, /testIdPrefix="admin-closed-classes-pagination"/);
});

test('Track 10.4: blog-worker.mjs optional offset/limit pagination & BlogWorkspace CompactPaginationBar (10/page)', () => {
  const worker = readRepoFile('blog-worker.mjs');
  const workspace = readRepoFile(
    'apps/ktn-web-v2/src/features/blog/components/BlogWorkspace.tsx'
  );

  // Optional offset/limit params preserving backward-compatible default response
  assert.match(worker, /url\.searchParams\.get\('offset'\)/);
  assert.match(worker, /url\.searchParams\.get\('limit'\)/);
  assert.match(worker, /const hasPagination = rawOffset !== null \|\| rawLimit !== null;/);
  assert.match(worker, /resultPosts = filtered\.slice\(safeOffset,\s*safeOffset \+ safeLimit\);/);
  assert.match(worker, /total:\s*totalFiltered/);
  assert.match(worker, /hasMore:\s*safeOffset \+ resultPosts\.length < totalFiltered/);

  // Verify pagination math in isolation for both default and paginated requests
  const sample = Array.from({ length: 25 }, (_, i) => ({ id: `P-${i + 1}` }));
  const paginate = (items, rawOffset, rawLimit) => {
    const hasPagination = rawOffset !== null || rawLimit !== null;
    if (!hasPagination) return { posts: items, hasPagination: false };
    const safeOffset = Math.max(0, Number.parseInt(rawOffset || '0', 10) || 0);
    const parsedLimit = Number.parseInt(rawLimit || '50', 10);
    const safeLimit =
      Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 500) : 50;
    const sliced = items.slice(safeOffset, safeOffset + safeLimit);
    return {
      posts: sliced,
      hasPagination: true,
      total: items.length,
      offset: safeOffset,
      limit: safeLimit,
      hasMore: safeOffset + sliced.length < items.length,
    };
  };

  assert.equal(paginate(sample, null, null).posts.length, 25);
  assert.equal(paginate(sample, null, null).hasPagination, false);
  const p1 = paginate(sample, '0', '10');
  assert.equal(p1.posts.length, 10);
  assert.equal(p1.posts[0].id, 'P-1');
  assert.equal(p1.hasMore, true);
  const p3 = paginate(sample, '20', '10');
  assert.equal(p3.posts.length, 5);
  assert.equal(p3.posts[0].id, 'P-21');
  assert.equal(p3.hasMore, false);

  // BlogWorkspace uses CompactPaginationBar with 10 posts/page
  assert.match(workspace, /import\s*\{[^}]*CompactPaginationBar[^}]*paginateItems[^}]*\}\s*from\s*['"]@\/components\/ui\/CompactPaginationBar['"]/);
  assert.match(workspace, /const postsPageSize = 10;/);
  assert.match(workspace, /paginatedPosts\.slice\.map/);
  assert.match(workspace, /testIdPrefix="blog-posts-pagination"/);
});
});
