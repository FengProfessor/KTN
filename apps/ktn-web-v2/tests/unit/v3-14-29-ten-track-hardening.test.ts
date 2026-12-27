// @ts-nocheck
import { describe, it, test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { handleAttendanceRequest } from '../../../../attendance-worker.mjs';
import {
  computeQuestionSlaMeta,
  computeBusinessElapsedMinutesVn
} from '../../../../forum-competition-worker.mjs';
import { handleTuitionRequest } from '../../../../tuition-worker.mjs';
import { handleParentMeetingRequest } from '../../../../parent-meeting-worker.mjs';

const SHARED_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');


describe('KTN v3.14.29 — Track 1 (v3-14-29-track1-r2-acl-onboarding.test.mjs)', () => {
const ROOT = SHARED_REPO_ROOT;
const workerSrc = fs.readFileSync(path.join(ROOT, 'cloudflare-worker-sw-proxy.js'), 'utf8').replace(/\r\n/g, '\n');
const modalSrc = fs.readFileSync(
  path.join(ROOT, 'apps/ktn-web-v2/src/features/onboarding/StudentIntroVideoModal.tsx'),
  'utf8'
);
const storageSrc = fs.readFileSync(
  path.join(ROOT, 'apps/ktn-web-v2/src/features/onboarding/studentIntroStorage.ts'),
  'utf8'
);
const apiClientSrc = fs.readFileSync(
  path.join(ROOT, 'apps/ktn-web-v2/src/services/api/ktnApiClient.ts'),
  'utf8'
);
const authStoreSrc = fs.readFileSync(
  path.join(ROOT, 'apps/ktn-web-v2/src/stores/useAuthStore.ts'),
  'utf8'
);

test('Fix 1: Private R2 media ACL isolates students and teachers while preserving public prefixes & ?mt=', () => {
  assert.match(workerSrc, /isPublicForumOrBlog\s*=\s*safeKeyLower\.startsWith\('blog\/'\)\s*\|\|\s*safeKeyLower\.startsWith\('forum\/'\)/);
  assert.match(workerSrc, /mediaViewer\.role === 'student'[\s\S]{0,400}safeKeyLower\.startsWith\('session-proofs\/'\)[\s\S]{0,200}MEDIA_FORBIDDEN/);
  assert.match(workerSrc, /safeKeyLower\.startsWith\('homeworks\/'\)\s*&&\s*r2Parts\.length\s*>=\s*4[\s\S]{0,450}folderSeg\s*!==\s*viewerFolder[\s\S]{0,350}isStaffMediaOwnerFolder[\s\S]{0,250}MEDIA_FORBIDDEN/);
  assert.match(workerSrc, /mediaViewer\.role === 'teacher'\s*&&\s*safeKeyLower\.startsWith\('session-proofs\/'\)[\s\S]{0,900}hasTeacherClassOrActiveAssignmentAccess[\s\S]{0,3500}MEDIA_FORBIDDEN/);
  assert.match(workerSrc, /mediaViewer\.role === 'writer' \|\| mediaViewer\.role === 'advisor'/);
  assert.match(workerSrc, /hasValidSignedRead = true/);
});

test('Fix 2: HLS 2h token checks student course entitlement (cached) on /hls-key & .m3u8 and retries .ts on 502/503/504', () => {
  assert.match(workerSrc, /const checkHlsStudentEntitlement = async \(courseId, userEmail, tokenRole = ''\)/);
  assert.match(workerSrc, /__ktnHlsEntitlementCache/);
  assert.match(workerSrc, /verifyStudentCourseAccessServerSide\(/);
  assert.match(workerSrc, /path === '\/api\/ktn\/media\/hls-key'[\s\S]{0,650}checkHlsStudentEntitlement\(guard\.payload\.c, guard\.payload\.u, guard\.payload\.r\)/);
  assert.match(workerSrc, /if \(isManifest\) \{\s*const entCheck = await checkHlsStudentEntitlement\(guard\.payload\.c, guard\.payload\.u, guard\.payload\.r\);/);
  // Segment .ts retry 1x after 150ms on 502/503/504
  const segBlockStart = workerSrc.indexOf('const edgeSegCacheKey =');
  assert.ok(segBlockStart > 0);
  const segBlock = workerSrc.slice(segBlockStart, segBlockStart + 1800);
  assert.match(segBlock, /for \(let attempt = 0; attempt < 2; attempt\+\+\)/);
  assert.match(segBlock, /upRes\.status !== 502 && upRes\.status !== 503 && upRes\.status !== 504/);
  assert.match(segBlock, /setTimeout\(r, 150\)/);
});

test('Fix 3: GET /api/ktn/students/me enforces account lifecycle status gate before izTeach sync', () => {
  const start = workerSrc.indexOf("if (path === '/api/ktn/students/me' && request.method === 'GET')");
  assert.ok(start > 0);
  const block = workerSrc.slice(start, start + 2200);
  assert.match(block, /getStudentLifecycleState\(env, session\.email\)/);
  assert.match(block, /lifeStatus === 'deleted' \|\| lifeStatus === 'suspended' \|\| lifeStatus === 'archived'/);
  assert.match(block, /ACCOUNT_SUSPENDED/);
  assert.match(block, /ktn_webapp_token=; Path=\/; Max-Age=0/);
  assert.ok(block.indexOf('ACCOUNT_SUSPENDED') < block.indexOf('reconcileStudentCourseEntitlementsForSession'));
});

test('Fix 4a: POST /api/ktn/teacher/students/create redacts cross-class PII on 409 STUDENT_ALREADY_EXISTS', () => {
  const start = workerSrc.indexOf('if (existingStu) {');
  assert.ok(start > 0);
  const block = workerSrc.slice(start, start + 2200);
  assert.match(block, /canViewExistingPii = existingClasses\.some\(\(c\) => teacherClassSet\.has\(c\)\)/);
  assert.match(block, /\.\.\.\(canViewExistingPii \? \{[\s\S]{0,400}parentPhone:/);
});

test('Fix 4b: POST /api/ktn/course-requests blocks teacher body.classCode spoofing and missing stuRow', () => {
  const start = workerSrc.indexOf("if (path === '/api/ktn/course-requests' && request.method === 'POST')");
  assert.ok(start > 0);
  const block = workerSrc.slice(start, start + 5000);
  assert.match(block, /if \(!stuRow\) \{\s*return jsonResponse\(\{\s*ok: false,\s*error: 'TEACHER_CLASS_SCOPE_FORBIDDEN'/);
  assert.match(block, /const stuClasses = Array\.from\(new Set\(\[[\s\S]{0,250}\]\.filter\(Boolean\)\)\);/);
  const stuClassesMatch = block.match(/const stuClasses = Array\.from\([\s\S]{0,260}\.filter\(Boolean\)\)\);/);
  assert.ok(stuClassesMatch, 'stuClasses definition not found');
  assert.doesNotMatch(stuClassesMatch[0], /body\.classCode/, 'stuClasses must NOT include untrusted body.classCode');
  assert.match(block, /const isReqClassValid = !reqClassCode \|\| \(assignedClasses\.includes\(reqClassCode\) && stuClasses\.includes\(reqClassCode\)\);/);
});

test('Fix 5: POST /api/ktn/learning-progress prunes unmarked lessons from LPROG_<email> fallback record', () => {
  const start = workerSrc.indexOf('if (persistedToTable && isUnmark && incoming.length > 0)');
  assert.ok(start > 0);
  const block = workerSrc.slice(start, start + 1800);
  assert.match(block, /ktn_dlp_alerts\?id=eq\.\$\{encodeURIComponent\(alertId\)\}&room_id=eq\.LESSON_PROGRESS/);
  assert.match(block, /const nextArr = prevArr\.filter\(\(k\) => !unmarkKeySet\.has/);
  assert.match(block, /delete prevStats\[k\]/);
  assert.match(block, /upsertStructuredAlertRecord\(env,/);
});

test('Fix 6a: StudentIntroVideoModal unlocks after 12s buffering/load stall with skip CTA', () => {
  assert.match(modalSrc, /12000/);
  assert.match(modalSrc, /setVideoStalled\(true\)/);
  assert.match(modalSrc, /onStalled=/);
  assert.match(modalSrc, /onWaiting=/);
  assert.match(modalSrc, /Bỏ qua & Vào học ngay/);
});

test('Fix 6b: studentIntroStorage falls back to sessionStorage and in-memory Map when localStorage throws', () => {
  assert.match(storageSrc, /const inMemoryIntroStatus = new Map/);
  assert.match(storageSrc, /window\.sessionStorage\.getItem\(key\)/);
  assert.match(storageSrc, /window\.sessionStorage\.setItem\(key, serialized\)/);
});

test('Fix 6c: ktnApiClient & useAuthStore support HttpOnly cookie fallback and avoid double proof compression', () => {
  assert.match(apiClientSrc, /explicitLogoutInTab/);
  assert.match(apiClientSrc, /export function markExplicitLogoutInTab/);
  assert.match(apiClientSrc, /if \(!stored\?\.token\) \{[\s\S]{0,400}credentials: 'include'/);
  assert.match(apiClientSrc, /__ktnCompressed/);
  assert.match(apiClientSrc, /alreadyCompressed/);
  assert.match(authStoreSrc, /markExplicitLogoutInTab\(\)/);
  assert.doesNotMatch(authStoreSrc, /if \(!existing\) \{\s*set\(\{ user: null, authUser: null, isRestoring: false \}\);\s*return null;\s*\}/);
});

});


describe('KTN v3.14.29 — Track 2 (v3-14-29-track2-chat-dlp-push.test.mjs)', () => {
const ROOT = SHARED_REPO_ROOT;
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const workerSrc = read('cloudflare-worker-sw-proxy.js');
const swRootSrc = read('sw.js');
const swPubSrc = read('apps/ktn-web-v2/public/sw.js');
const utilsSrc = read('apps/ktn-web-v2/src/lib/utils.ts');
const notifSrc = read('apps/ktn-web-v2/src/features/notifications/components/NotificationCenter.tsx');
const composerSrc = read('apps/ktn-web-v2/src/features/chat/components/MessageComposer.tsx');
const membersSrc = read('apps/ktn-web-v2/src/features/chat/components/ClassMembersModal.tsx');


// Extract inspectDlpContent from worker
function loadServerDlp() {
  const m = workerSrc.match(/function inspectDlpContent\(text\)\s*\{[\s\S]*?\n\}/);
  assert.ok(m, 'inspectDlpContent not found in worker');
  const ctx = {};
  vm.runInNewContext(`${m[0]}; this.fn = inspectDlpContent;`, ctx);
  return ctx.fn;
}

// Extract inspectDlpClient from utils.ts (strip TS annotations)
function loadClientDlp() {
  const m = utilsSrc.match(/export function inspectDlpClient\(text: string\): DlpCheckResult\s*\{[\s\S]*?\n\}/);
  assert.ok(m, 'inspectDlpClient not found in utils.ts');
  const jsBody = m[0]
    .replace('export function inspectDlpClient(text: string): DlpCheckResult', 'function inspectDlpClient(text)')
    .replace('const reasons: string[] = [];', 'const reasons = [];');
  const ctx = { trStatic: (vi) => vi };
  vm.runInNewContext(`${jsBody}; this.fn = inspectDlpClient;`, ctx);
  return ctx.fn;
}

// Extract resolveSwColdOpenUrl from sw.js
function loadSwResolver() {
  const m = swRootSrc.match(/function resolveSwColdOpenUrl\(data\)\s*\{[\s\S]*?\n\}/);
  assert.ok(m, 'resolveSwColdOpenUrl not found in sw.js');
  const ctx = { URL, URLSearchParams };
  vm.runInNewContext(`${m[0]}; this.fn = resolveSwColdOpenUrl;`, ctx);
  return ctx.fn;
}

const serverDlp = loadServerDlp();
const clientDlp = loadClientDlp();
const swResolve = loadSwResolver();

// 1. SW parity & iOS regex safety
test('sw.js and apps/ktn-web-v2/public/sw.js are byte-for-byte identical', () => {
  assert.equal(swRootSrc, swPubSrc);
});

test('inspectDlpClient uses NO JS lookbehind regexes (iOS <16.4 safe)', () => {
  const m = utilsSrc.match(/export function inspectDlpClient[\s\S]*?\n\}/);
  assert.ok(m);
  assert.ok(!m[0].includes('(?<!'), 'Found negative lookbehind in inspectDlpClient');
  assert.ok(!m[0].includes('(?<='), 'Found positive lookbehind in inspectDlpClient');
});

// 2. DLP bypass hardening (both server & client)
const blockedSamples = [
  'Liên hệ 0912345678 nhé',
  'Gọi cô +84 912 345 678',
  'https://example.com/0912345678',
  'https://example.com/?phone=0912345678',
  'passcode: 0912345678',
  'mã phòng: 0987654321',
  'meeting id: 0912 345 678',
  'https://zalo.me/g/abc123',
  'Kết bạn fb.com/example'
];

const allowedSamples = [
  'https://zoom.us/j/89123456789?pwd=abc',
  'https://voovmeeting.com/crm/1234567890',
  'https://khongtunhi.com/custom-page/so-lien-lac-test#/chat',
  'https://drive.google.com/file/d/1AbCDefG/view',
  'https://youtu.be/dQw4w9WgXcQ',
  'passcode: abc123',
  'passcode: 123456',
  'meeting id: 891 2345 6789',
  'mã phòng: 987 654 321'
];

for (const sample of blockedSamples) {
  test(`DLP BLOCKS (server+client): ${sample}`, () => {
    assert.equal(serverDlp(sample).blocked, true, `server did not block: ${sample}`);
    assert.equal(clientDlp(sample).blocked, true, `client did not block: ${sample}`);
  });
}

for (const sample of allowedSamples) {
  test(`DLP ALLOWS (server+client): ${sample}`, () => {
    assert.equal(serverDlp(sample).blocked, false, `server falsely blocked: ${sample}`);
    assert.equal(clientDlp(sample).blocked, false, `client falsely blocked: ${sample}`);
  });
}

// 3. Push cold-open deep-link routing in sw.js
test('sw.js routes teacher_trial_assigned to /teacher without ?class=DẠY%20THỬ', () => {
  assert.equal(
    swResolve({ eventType: 'teacher_trial_assigned', classCode: 'DẠY THỬ' }),
    '/custom-page/so-lien-lac-test#/teacher'
  );
  assert.equal(
    swResolve({ eventType: 'teacher_trial_assigned', classCode: 'HSK1-01' }),
    '/custom-page/so-lien-lac-test#/teacher'
  );
});

test('sw.js routes co_teacher_* and class_close_* to /teacher with real class code only', () => {
  for (const t of [
    'co_teacher_added',
    'co_teacher_reviewed',
    'class_close_requested',
    'class_close_request',
    'class_close_approved',
    'class_close_rejected'
  ]) {
    assert.equal(
      swResolve({ eventType: t, classCode: 'HSK2-03' }),
      '/custom-page/so-lien-lac-test#/teacher?class=HSK2-03',
      `Failed for ${t} with real classCode`
    );
    assert.equal(
      swResolve({ eventType: t, classCode: 'DẠY THỬ' }),
      '/custom-page/so-lien-lac-test#/teacher',
      `Failed for ${t} with trial classCode`
    );
  }
});

test('sw.js routes schedule_changed with recipientRole=teacher to /teacher instead of /classrooms', () => {
  assert.equal(
    swResolve({ eventType: 'schedule_changed', classCode: 'YCT1-02', recipientRole: 'teacher' }),
    '/custom-page/so-lien-lac-test#/teacher?class=YCT1-02'
  );
  assert.equal(
    swResolve({ eventType: 'schedule_changed', classCode: 'YCT1-02', recipientRole: 'student' }),
    '/custom-page/so-lien-lac-test#/classrooms?class=YCT1-02'
  );
});

// 4. Static verification of server ACL, revalidation, pin DLP, recall guards
test('revalidateStaffSession checks ktn_teachers and returns TEACHER_INACTIVE on active === false', () => {
  const m = workerSrc.match(/async function revalidateStaffSession\(verified, env\)\s*\{[\s\S]*?\n\}/);
  assert.ok(m);
  assert.ok(m[0].includes("verified.role === 'teacher'"));
  assert.ok(m[0].includes('TEACHER_INACTIVE'));
  assert.ok(m[0].includes('tRow.active === false'));
});

test('canAccessChatRoom supports archived read-only and 3-day substitute access', () => {
  const m = workerSrc.match(/async function canAccessChatRoom\(env, session, rawRoomId, options = \{\}\)\s*\{[\s\S]*?\n\}/);
  assert.ok(m);
  assert.ok(m[0].includes('allowArchivedReadOnly'));
  assert.ok(m[0].includes('canSend: false'));
  assert.ok(m[0].includes("CLASS_ARCHIVED_OR_INACTIVE"));
  assert.ok(m[0].includes("hasTeacherClassOrActiveAssignmentAccess(env, session.email, classCode, { action: 'chat' })"));
  assert.ok(m[0].includes("hasTeacherClassOrActiveAssignmentAccess(env, session.email, stuCls, { action: 'chat' })"));
});

test('GET /api/ktn/messages/rooms includes 3-day substitute classes for teachers', () => {
  assert.ok(workerSrc.includes("ktn_dlp_alerts?room_id=eq.CLASS_TEACHING_ASSIGNMENT&select=blocked_content"));
  assert.ok(workerSrc.includes("if (assignType === 'trial') continue;"));
  assert.ok(workerSrc.includes('cutoffDt.setUTCDate(cutoffDt.getUTCDate() - 3);'));
});

test('POST /api/ktn/messages/pin enforces DLP for non-admin roles', () => {
  const idx = workerSrc.indexOf("path === '/api/ktn/messages/pin' && request.method === 'POST'");
  assert.ok(idx > 0);
  const slice = workerSrc.slice(idx, idx + 2500);
  assert.ok(slice.includes("session.role !== 'admin'"));
  assert.ok(slice.includes('inspectDlpContent(content)'));
  assert.ok(slice.includes("error: 'DLP_BLOCKED'"));
});

test('POST /api/ktn/messages/recall blocks teacher recalling admin messages and clears pin', () => {
  const idx = workerSrc.indexOf("path === '/api/ktn/messages/recall' && request.method === 'POST'");
  assert.ok(idx > 0);
  const slice = workerSrc.slice(idx, idx + 4500);
  assert.ok(slice.includes("error: 'CANNOT_RECALL_ADMIN_MESSAGE'"));
  assert.ok(slice.includes('clearRoomPinnedAnnouncement(env, session, access)'));
});

// 5. NotificationCenter & retention copy checks
test('NotificationCenter invalidates both close request queries and ktn-student-my-tuition', () => {
  assert.ok(notifSrc.includes("queryKey: ['ktn-class-close-requests']"));
  assert.ok(notifSrc.includes("queryKey: ['ktn-teacher-close-requests']"));
  assert.ok(notifSrc.includes("queryKey: ['ktn-student-my-tuition']"));
  assert.ok(notifSrc.includes("nType.startsWith('tuition_')"));
  assert.ok(notifSrc.includes("nType.startsWith('parent_meeting_')"));
  assert.ok(notifSrc.includes("nType.startsWith('arena_')"));
  assert.ok(notifSrc.includes("nType.startsWith('pvp_')"));
});

test('MessageComposer and ClassMembersModal show 7-day video retention (no 60 ngày/60d)', () => {
  assert.ok(composerSrc.includes('7 ngày'));
  assert.ok(composerSrc.includes('7 days'));
  assert.ok(composerSrc.includes('7-day retention'));
  assert.ok(!composerSrc.includes('60 ngày'));
  assert.ok(!composerSrc.includes('60 days'));
  assert.ok(!composerSrc.includes('60-day retention'));
  assert.ok(membersSrc.includes('Hết hạn 7 ngày'));
  assert.ok(!membersSrc.includes('Hết hạn 60d'));
});

// 6. Behavioral check for revalidateStaffSession (mocked supabaseRequest)
test('revalidateStaffSession blocks inactive teacher and fails open on network error', async () => {
  const m = workerSrc.match(/async function revalidateStaffSession\(verified, env\)\s*\{[\s\S]*?\n\}/);
  assert.ok(m);
  let mode = 'inactive';
  const ctx = {
    normalizeEmail: (e) => String(e || '').trim().toLowerCase(),
    revalidateWriterSession: async (v) => ({ ok: true, session: v }),
    revalidateAdvisorSession: async (v) => ({ ok: true, session: v }),
    getOpsManagerRecord: async () => null,
    supabaseRequest: async () => {
      if (mode === 'inactive') return { ok: true, data: [{ email: 't@ktn.vn', name: 'Cô A', active: false }] };
      if (mode === 'active') return { ok: true, data: [{ email: 't@ktn.vn', name: 'Cô A', active: true }] };
      throw new Error('ECONNRESET');
    }
  };
  vm.runInNewContext(`${m[0]}; this.fn = revalidateStaffSession;`, ctx);

  mode = 'inactive';
  const r1 = await ctx.fn({ role: 'teacher', email: 't@ktn.vn' }, {});
  assert.equal(r1.ok, false);
  assert.equal(r1.status, 403);
  assert.equal(r1.error, 'TEACHER_INACTIVE');

  mode = 'active';
  const r2 = await ctx.fn({ role: 'teacher', email: 't@ktn.vn' }, {});
  assert.equal(r2.ok, true);
  assert.equal(r2.session.name, 'Cô A');

  mode = 'error';
  const r3 = await ctx.fn({ role: 'teacher', email: 't@ktn.vn' }, {});
  assert.equal(r3.ok, true);
});


});


describe('KTN v3.14.29 — Track 3 (v3-14-29-track3-attendance-multishift.test.mjs)', () => {
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = SHARED_REPO_ROOT;

function makeJsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('attendance-worker: allows pre-2026-12 practice month dates for teachers', async () => {
  const queries = [];
  const deps = {
    jsonResponse: makeJsonResponse,
    extractSessionFromRequest: async () => ({ role: 'teacher', email: 'gv@ktn.vn' }),
    normalizeEmail: (v) => String(v || '').trim().toLowerCase(),
    checkStudentLifecycleAccess: async () => ({ blockedResponse: null }),
    getTeacherAssignedClassCodes: async () => ['K1'],
    hasTeacherClassOrActiveAssignmentAccess: async () => true,
    hasTeacherClassAccess: async () => true,
    getVnDateTimeParts: () => ({ dateStr: '2026-12-26' }),
    emitTargetedLifecycleNotification: async () => {},
    shouldAwaitPushSynchronously: () => false,
    supabaseRequest: async (_env, query, opts) => {
      queries.push({ query, method: opts?.method || 'GET', body: opts?.body });
      if (query.startsWith('ktn_class_sessions?')) {
        return { ok: true, data: [{ session_date: '2026-11-15' }] };
      }
      if (query.startsWith('ktn_attendance?class_code=eq.K1&session_num=eq.5')) {
        return { ok: true, data: [] };
      }
      if (opts?.method === 'POST' && query === 'ktn_attendance') {
        const rows = Array.isArray(opts.body) ? opts.body : [opts.body];
        return { ok: true, data: rows };
      }
      return { ok: true, data: [] };
    },
  };

  const req = new Request('https://example.com/api/ktn/attendance', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      classCode: 'K1',
      sessionNum: 5,
      date: '2026-11-15',
      records: [{ studentEmail: 'hs1@ktn.vn', status: 'present' }],
    }),
  });
  const res = await handleAttendanceRequest(req, new URL(req.url), {}, {}, deps);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
});

test('attendance-worker: locks past VN months >= 2026-12 for teachers', async () => {
  const deps = {
    jsonResponse: makeJsonResponse,
    extractSessionFromRequest: async () => ({ role: 'teacher', email: 'gv@ktn.vn' }),
    normalizeEmail: (v) => String(v || '').trim().toLowerCase(),
    checkStudentLifecycleAccess: async () => ({ blockedResponse: null }),
    getTeacherAssignedClassCodes: async () => ['K1'],
    hasTeacherClassOrActiveAssignmentAccess: async () => true,
    hasTeacherClassAccess: async () => true,
    getVnDateTimeParts: () => ({ dateStr: '2027-01-10' }),
    emitTargetedLifecycleNotification: async () => {},
    shouldAwaitPushSynchronously: () => false,
    supabaseRequest: async (_env, query) => {
      if (query.startsWith('ktn_class_sessions?')) {
        return { ok: true, data: [{ session_date: '2026-12-20' }] };
      }
      return { ok: true, data: [] };
    },
  };

  const req = new Request('https://example.com/api/ktn/attendance', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      classCode: 'K1',
      sessionNum: 12,
      date: '2026-12-20',
      records: [{ studentEmail: 'hs1@ktn.vn', status: 'present' }],
    }),
  });
  const res = await handleAttendanceRequest(req, new URL(req.url), {}, {}, deps);
  assert.equal(res.status, 403);
  const json = await res.json();
  assert.equal(json.error, 'PAST_MONTH_ATTENDANCE_LOCKED');
});

test('attendance-worker: filters prevAttRes by session_num to preserve existing notes in >500-row classes', async () => {
  const capturedUrls = [];
  let savedNote = null;
  const deps = {
    jsonResponse: makeJsonResponse,
    extractSessionFromRequest: async () => ({ role: 'admin', email: 'admin@ktn.vn' }),
    normalizeEmail: (v) => String(v || '').trim().toLowerCase(),
    checkStudentLifecycleAccess: async () => ({ blockedResponse: null }),
    getTeacherAssignedClassCodes: async () => [],
    hasTeacherClassOrActiveAssignmentAccess: async () => true,
    hasTeacherClassAccess: async () => true,
    getVnDateTimeParts: () => ({ dateStr: '2026-12-26' }),
    emitTargetedLifecycleNotification: async () => {},
    shouldAwaitPushSynchronously: () => false,
    supabaseRequest: async (_env, query, opts) => {
      capturedUrls.push(query);
      if (query.startsWith('ktn_class_sessions?')) {
        return { ok: true, data: [{ session_date: '2026-12-26' }] };
      }
      if (query.includes('session_num=eq.20')) {
        return {
          ok: true,
          data: [
            {
              student_email: 'hs20@ktn.vn',
              session_num: 20,
              note: 'Ghi chú cần giữ nguyên',
            },
          ],
        };
      }
      if (opts?.method === 'POST' && query === 'ktn_attendance') {
        const rows = Array.isArray(opts.body) ? opts.body : [opts.body];
        savedNote = rows[0]?.note;
        return { ok: true, data: rows };
      }
      return { ok: true, data: [] };
    },
  };

  const req = new Request('https://example.com/api/ktn/attendance', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      classCode: 'K2',
      sessionNum: 20,
      date: '2026-12-26',
      records: [{ studentEmail: 'hs20@ktn.vn', status: 'late' }],
    }),
  });
  const res = await handleAttendanceRequest(req, new URL(req.url), {}, {}, deps);
  assert.equal(res.status, 200);
  assert.ok(
    capturedUrls.some((u) => u.includes('ktn_attendance?class_code=eq.K2&session_num=eq.20')),
    'Expected prevAttRes query to filter by session_num=eq.20'
  );
  assert.equal(savedNote, 'Ghi chú cần giữ nguyên');
});

test('block D surgical fixes in cloudflare-worker-sw-proxy.js', () => {
  const src = fs.readFileSync(path.join(rootDir, 'cloudflare-worker-sw-proxy.js'), 'utf8');

  // 1. Homework resubmit lock key & audio feedback reset
  assert.ok(src.includes('const submitLockKey = `SUBMIT|${hwId}`;'));
  assert.ok(src.includes('teacher_audio_url: null,'));

  // 2. set_web_start_anchor enforces past-month lock
  const anchorIdx = src.indexOf("if (action === 'set_web_start_anchor'");
  assert.ok(anchorIdx > 0);
  assert.ok(src.slice(anchorIdx, anchorIdx + 900).includes('isDateInLockedPastVnMonth(webStartDate, reqNowMs)'));

  // 3. compactLaterSessionsAfterPostpone uses fetchAllSupabaseRows & defers upsert until lock passes
  const compactFnIdx = src.indexOf('const compactLaterSessionsAfterPostpone = async');
  assert.ok(compactFnIdx > 0);
  const compactFnSlice = src.slice(compactFnIdx, compactFnIdx + 5000);
  assert.ok(compactFnSlice.includes('fetchAllSupabaseRows('));
  assert.ok(!compactFnSlice.includes('limit=2000'));
  assert.ok(compactFnSlice.includes('postponedExceptionsToUpsert'));
  const lockIdxInFn = compactFnSlice.indexOf('isDateInLockedPastVnMonth(sDate, reqNowMs)');
  const upsertIdxInFn = compactFnSlice.indexOf('for (const item of postponedExceptionsToUpsert)');
  assert.ok(lockIdxInFn > 0 && upsertIdxInFn > 0 && lockIdxInFn < upsertIdxInFn);

  // 4. compact_postponed checks lock BEFORE upsertPostponedScheduleException
  const compactActionIdx = src.indexOf("if (action === 'compact_postponed')");
  assert.ok(compactActionIdx > 0);
  const compactActionSlice = src.slice(compactActionIdx, compactActionIdx + 1600);
  assert.ok(
    compactActionSlice.indexOf('isDateInLockedPastVnMonth(existingReqDate, reqNowMs)') <
      compactActionSlice.indexOf('upsertPostponedScheduleException(existingReqDate')
  );

  // 5. 2-way sync on taught action runs for both teacher & admin
  const taughtSyncIdx = src.indexOf('// action === \'taught\' or \'scheduled\'');
  assert.ok(taughtSyncIdx > 0);
  const taughtSyncSlice = src.slice(taughtSyncIdx, taughtSyncIdx + 2600);
  assert.ok(taughtSyncSlice.includes("if (action === 'taught' && sessionDate)"));
  assert.ok(taughtSyncSlice.includes('const targetSubEmail = session.role === \'admin\''));

  // 6. Multi-shift substitute class-sheet isolates session_num
  assert.ok(src.includes('if (hasExplicitNum && rNum !== effSessionNum) continue;'));
  assert.ok(src.includes('if (!hasExplicitNum && rDate !== subDate) continue;'));

  // 7. Monthly attendance real last calendar day
  assert.ok(src.includes('const lastDayOfMonth = String(new Date(effYear, effMonthNum, 0).getDate()).padStart(2, \'0\');'));
  assert.ok(src.includes('`${effectiveMonth}-${lastDayOfMonth}`'));
  assert.ok(!src.includes('`${effectiveMonth}-31`'));

  // 8. Co-teacher ID includes slotStartTime HHMM
  assert.ok(
    src.includes("const recId = `COTEACH_${classCode}_${sessionDate}${slotToken ? `_${slotToken}` : ''}_${role}_${tCode || safeEmailSlug}`;")
  );

  // 9. Co-teacher cancel sends notification
  const cancelIdx = src.indexOf("reason: 'CO_TEACHER_CANCELLED'");
  assert.ok(cancelIdx > 0);
  const cancelSlice = src.slice(cancelIdx, cancelIdx + 1800);
  assert.ok(cancelSlice.includes("eventId: `COTEACH-CANCEL-${existing.id}-"));
  assert.ok(cancelSlice.includes("type: 'co_teacher_reviewed'"));

  // 10. Substitute meeting-link clear deletes slotKey & does not coerce status to confirmed
  const meetRouteIdx = src.indexOf('/api/ktn/teacher/teaching-assignments/meeting-link');
  assert.ok(meetRouteIdx > 0);
  const meetClearIdx = src.indexOf("if (mode === 'clear') {", meetRouteIdx);
  assert.ok(meetClearIdx > 0);
  const meetClearSlice = src.slice(meetClearIdx, meetClearIdx + 450);
  assert.ok(meetClearSlice.includes('delete nextSessionMap[slotKey];'));
  assert.ok(!meetClearSlice.includes('MEETING_URL_NONE_SENTINEL'));
  assert.ok(!meetClearSlice.includes("status: prevCfg.status || 'confirmed'"));

  // 11. Substitute complete matches by start_time & passes env to resolveEffectiveRequestNowMs
  const subCompIdx = src.indexOf('// Mirror taught attribution onto ktn_class_sessions when completing a substitute session');
  assert.ok(subCompIdx > 0);
  const subCompSlice = src.slice(subCompIdx, subCompIdx + 5500);
  assert.ok(subCompSlice.includes('const existingStartNorm = normalizeTimeHHMM'));
  assert.ok(subCompSlice.includes('nowMs: resolveEffectiveRequestNowMs(request, session, env)'));
});

test('frontend proof and co-teacher modal polish', () => {
  const proofModal = fs.readFileSync(
    path.join(rootDir, 'apps/ktn-web-v2/src/features/teacher/components/TeacherCompletionProofModal.tsx'),
    'utf8'
  );
  assert.ok(
    proofModal.indexOf('target.allowEditDate && !/^\\d{4}-\\d{2}-\\d{2}$/.test(sessionDateInput)') <
      proofModal.indexOf('ktnApi.uploadSessionProofImage(')
  );
  assert.ok(
    proofModal.indexOf('target.allowEditSessionNum && (!parsedNum || parsedNum < 1)') <
      proofModal.indexOf('ktnApi.uploadSessionProofImage(')
  );
  assert.ok(!proofModal.includes('compressImageIfNeeded('));
  assert.ok(proofModal.includes('{target.hasCoTeacher !== false && ('));

  const coModal = fs.readFileSync(
    path.join(rootDir, 'apps/ktn-web-v2/src/features/teacher/components/SessionCoTeacherModal.tsx'),
    'utf8'
  );
  const cancelFnIdx = coModal.indexOf('const handleCancelExisting = async');
  assert.ok(cancelFnIdx > 0);
  assert.ok(
    coModal.slice(cancelFnIdx, cancelFnIdx + 700).includes("queryKey: ['ktn-teacher-pending-completions']")
  );
  // Merged notice box: single amber container holds both checkbox (when hasNativeSelected) and photo reminder
  const reminderIdx = coModal.indexOf('data-testid="co-teacher-photo-reminder"');
  assert.ok(reminderIdx > 0);
  assert.ok(
    coModal.slice(reminderIdx, reminderIdx + 900).includes('co-teacher-replaces-primary-checkbox')
  );
});

});


describe('KTN v3.14.29 — Track 4 (v3-14-29-track4-teacher-ui-cache.test.mjs)', () => {
const ROOT = SHARED_REPO_ROOT;
const teacherDir = path.join(ROOT, 'apps/ktn-web-v2/src/features/teacher/components');

const teacherHome = fs.readFileSync(path.join(teacherDir, 'TeacherHome.tsx'), 'utf8');
const teacherWorkspace = fs.readFileSync(path.join(teacherDir, 'TeacherWorkspace.tsx'), 'utf8');
const teacherClassSheet = fs.readFileSync(path.join(teacherDir, 'TeacherClassSheet.tsx'), 'utf8');
const banner = fs.readFileSync(path.join(teacherDir, 'TeacherCompletionAlertBanner.tsx'), 'utf8');

test('Track 4.1: TeacherHome matches pending homeworks merge & adds staleTime to boot queries', () => {
  assert.match(teacherHome, /ktnApi\.getHomeworks\(\{\s*status:\s*'pending',\s*limit:\s*200\s*\}\)/);
  assert.match(teacherHome, /queryKey:\s*\['ktn-classes',\s*user\?\.email,\s*isDemoMode\][\s\S]*?staleTime:\s*30_000/);
  assert.match(teacherHome, /queryKey:\s*\['ktn-homeworks',\s*'teacher-all',\s*user\?\.email,\s*isDemoMode\][\s\S]*?staleTime:\s*30_000/);
  assert.match(teacherHome, /queryKey:\s*\['ktn-teacher-calendar-sessions'[\s\S]*?staleTime:\s*30_000/);
});

test('Track 4.2: TeacherHome invalidates ktn-teacher-class-sheet on all 3 single-session mutations', () => {
  const matches = teacherHome.match(/invalidateQueries\(\{\s*queryKey:\s*\['ktn-teacher-class-sheet'\]\s*\}\)/g) || [];
  assert.ok(matches.length >= 4, `Expected >= 4 invalidations of ktn-teacher-class-sheet, got ${matches.length}`);
});

test('Track 4.3: TeacherHome and TeacherWorkspace await clipboard.writeText before copied state', () => {
  assert.match(teacherHome, /await\s+navigator\.clipboard\.writeText\(currentUrl\)/);
  assert.match(teacherWorkspace, /await\s+navigator\.clipboard\.writeText\(text\)/);
});

test('Track 4.4: Heavy modals are lazy-loaded with Suspense in TeacherHome and TeacherWorkspace', () => {
  assert.match(teacherHome, /const\s+GlobalPendingGradingPillAndDrawer\s*=\s*lazy\(/);
  assert.match(teacherHome, /const\s+TeacherMonthlyPayrollDrawer\s*=\s*lazy\(/);
  assert.match(teacherHome, /const\s+TeacherParentMeetingsModal\s*=\s*lazy\(/);
  assert.match(teacherHome, /<Suspense\s+fallback=\{null\}>/);

  assert.match(teacherWorkspace, /const\s+TeacherForumInbox\s*=\s*lazy\(/);
  assert.match(teacherWorkspace, /const\s+GlobalPendingGradingPillAndDrawer\s*=\s*lazy\(/);
  assert.match(teacherWorkspace, /<Suspense\s+fallback=\{null\}>/);
});

test('Track 4.5: Mobile compaction applied on TeacherHome and TeacherWorkspace without losing testids', () => {
  assert.match(teacherHome, /<TeacherCompletionAlertBanner\s+variant="strip"\s*\/>/);
  assert.match(teacherHome, /data-testid="teacher-home-forum-strip"[\s\S]*?flex-row\s+items-center\s+justify-between/);
  assert.match(teacherHome, /flex\s+w-full\s+flex-nowrap\s+items-center\s+gap-2\s+overflow-x-auto\s+no-scrollbar\s+sm:w-auto\s+sm:flex-wrap/);
  assert.match(teacherHome, /data-testid="teacher-calendar-class-legend"[\s\S]*?flex-nowrap\s+items-center\s+gap-1\.5\s+overflow-x-auto\s+no-scrollbar/);
  assert.match(teacherHome, /data-testid="teacher-home-quick-add-session-btn"/);
  assert.match(teacherHome, /data-testid="teacher-home-edit-schedule-btn"/);

  assert.match(teacherWorkspace, /overflow-x-auto\s+no-scrollbar[\s\S]*?sm:flex-wrap/);
  assert.match(teacherWorkspace, /setInterval\(tick,\s*60_000\)/);
});

test('Track 4.6: 6-element ktn-teacher-class-sheet parity, note preservation, sticky thead, co-teacher times & rejected close notice', () => {
  // No stale 4-element ktn-teacher-class-sheet keys left in TeacherClassSheet or TeacherWorkspace
  assert.doesNotMatch(
    teacherClassSheet,
    /\['ktn-teacher-class-sheet',\s*classCode,\s*user\?\.email,\s*isDemoMode\]/
  );
  assert.doesNotMatch(
    teacherWorkspace,
    /\['ktn-teacher-class-sheet',\s*(?:effectiveClassId|resolvedClassCode),\s*user\?\.email,\s*isDemoMode\]/
  );

  // Prefix cache lookup / update in TeacherWorkspace
  assert.match(teacherWorkspace, /getQueriesData[\s\S]*?\['ktn-teacher-class-sheet',\s*effectiveClassId\]/);
  assert.match(teacherWorkspace, /setQueriesData[\s\S]*?\['ktn-teacher-class-sheet',\s*resolvedClassCode\]/);

  // Note preservation inside saveSingleAttMutation onMutate
  assert.match(teacherClassSheet, /existingRec\?\.note\s*!==\s*undefined/);
  assert.match(teacherClassSheet, /\.\.\.\(existingNote\s*!==\s*undefined\s*\?\s*\{\s*note:\s*existingNote\s*\}\s*:\s*\{\}\)/);

  // Sticky thead
  assert.match(teacherClassSheet, /<thead\s+className="sticky top-0 z-20">/);

  // Co-teacher modal receives startTime and endTime
  assert.match(teacherClassSheet, /<SessionCoTeacherModal[\s\S]*?startTime=/);
  assert.match(teacherClassSheet, /<SessionCoTeacherModal[\s\S]*?endTime=/);

  // Close requests fetch status: 'all' and render dismissible rejected notice
  assert.match(teacherClassSheet, /getClassCloseRequests\(\{\s*classCode,\s*status:\s*'all'\s*\}\)/);
  assert.match(teacherClassSheet, /data-testid="sheet-close-request-rejected-notice"/);
  assert.match(teacherClassSheet, /data-testid="sheet-dismiss-rejected-close-btn"/);
});

test('Track 4.7: TeacherCompletionAlertBanner shows error toast instead of silent catch', () => {
  assert.match(banner, /catch\s*\(err\)\s*\{[\s\S]*?addToast\(/);
  assert.doesNotMatch(banner, /getTeacherPendingCompletions\(\);[\s\S]*?\}\s*catch\s*\{[\s\S]*?return\s+null;/);
});

});


describe('KTN v3.14.29 — Track 5 (v3-14-29-track5-forum-sla-dlp.test.mjs)', () => {
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = SHARED_REPO_ROOT;

test('computeQuestionSlaMeta: student follow-up does NOT mark question answered', () => {
  // Asked at 08:00 VN, checked at 11:00 VN (180 business mins)
  const createdAt = '2026-12-20T08:00:00+07:00';
  const nowMs = Date.parse('2026-12-20T11:00:00+07:00');
  const sla = computeQuestionSlaMeta(
    { id: 'FQ-1', status: 'open', answer_count: 1, created_at: createdAt },
    nowMs,
    [{ id: 'FA-1', author_role: 'student', status: 'visible', content: 'Em bổ sung thêm câu hỏi ạ' }]
  );
  assert.equal(sla.businessWaitMinutes, 180);
  assert.equal(sla.slaStatus, 'warn_2h');
});

test('computeQuestionSlaMeta: hidden teacher answer does NOT mark question answered', () => {
  const createdAt = '2026-12-20T08:00:00+07:00';
  const nowMs = Date.parse('2026-12-20T11:00:00+07:00');
  const sla = computeQuestionSlaMeta(
    { id: 'FQ-2', status: 'open', answer_count: 1, created_at: createdAt },
    nowMs,
    [{ id: 'FA-2', author_role: 'teacher', status: 'hidden', content: 'Hidden reply' }]
  );
  assert.equal(sla.slaStatus, 'warn_2h');
});

test('computeQuestionSlaMeta: visible teacher answer or first_answered_at clears SLA', () => {
  const createdAt = '2026-12-20T08:00:00+07:00';
  const nowMs = Date.parse('2026-12-21T20:00:00+07:00');

  const withVisibleTeacher = computeQuestionSlaMeta(
    { id: 'FQ-3', status: 'open', answer_count: 1, created_at: createdAt },
    nowMs,
    [{ id: 'FA-3', author_role: 'teacher', status: 'visible', content: 'Cô giải đáp cho em nhé' }]
  );
  assert.equal(withVisibleTeacher.slaStatus, 'normal');

  const withFirstAnsweredAt = computeQuestionSlaMeta(
    { id: 'FQ-4', status: 'open', first_answered_at: '2026-12-20T09:00:00+07:00', created_at: createdAt },
    nowMs,
    []
  );
  assert.equal(withFirstAnsweredAt.slaStatus, 'normal');

  const withLegacyStatus = computeQuestionSlaMeta(
    { id: 'FQ-5', status: 'answered', created_at: createdAt },
    nowMs,
    []
  );
  assert.equal(withLegacyStatus.slaStatus, 'normal');
});

test('computeQuestionSlaMeta: 22:00 VN overnight question is warn_2h (NOT overdue_12h) at 10:00 VN', () => {
  const createdAt = '2026-12-20T22:00:00+07:00';
  const nowMs = Date.parse('2026-12-21T10:00:00+07:00');
  const bizMins = computeBusinessElapsedMinutesVn(createdAt, nowMs);
  assert.equal(bizMins, 120);
  const sla = computeQuestionSlaMeta(
    { id: 'FQ-6', status: 'open', created_at: createdAt },
    nowMs,
    []
  );
  assert.equal(sla.businessWaitMinutes, 120);
  assert.equal(sla.slaStatus, 'warn_2h');
});

test('computeQuestionSlaMeta: 720 business minutes triggers overdue_12h', () => {
  const createdAt = '2026-12-20T08:00:00+07:00';
  const nowMs = Date.parse('2026-12-20T20:00:00+07:00');
  const sla = computeQuestionSlaMeta(
    { id: 'FQ-7', status: 'open', created_at: createdAt },
    nowMs,
    []
  );
  assert.equal(sla.businessWaitMinutes, 720);
  assert.equal(sla.slaStatus, 'overdue_12h');
});

test('cloudflare-worker-sw-proxy.js: saveForumQuestion, claim CAS, DLP & claim lock guards', () => {
  const worker = fs.readFileSync(path.join(repoRoot, 'cloudflare-worker-sw-proxy.js'), 'utf8');

  // No silent downgrade of status: 'claimed' -> 'open' inside saveForumQuestion
  const saveStart = worker.indexOf('async function saveForumQuestion(');
  const saveEnd = worker.indexOf('function mergeForumAnswersRows(');
  const saveBody = worker.slice(saveStart, saveEnd);
  assert.ok(saveStart > 0 && saveEnd > saveStart, 'saveForumQuestion should exist');
  assert.equal(saveBody.includes("status: 'open'"), false, 'saveForumQuestion must not silently reset claimed status to open');
  assert.equal(saveBody.includes('CLAIM_PERSIST_FAILED'), true, 'saveForumQuestion must surface CLAIM_PERSIST_FAILED');

  // Atomic conditional PATCH in claim handler
  const claimStart = worker.indexOf("if (path === '/api/ktn/forum/questions/claim'");
  const claimEnd = worker.indexOf("if (path === '/api/ktn/forum/answers'");
  const claimBody = worker.slice(claimStart, claimEnd);
  assert.ok(claimStart > 0 && claimEnd > claimStart, 'claim handler should exist');
  assert.equal(claimBody.includes("method: 'PATCH'"), true, 'claim handler should use conditional PATCH');
  assert.equal(claimBody.includes('QUESTION_ALREADY_CLAIMED'), true, 'claim handler should return QUESTION_ALREADY_CLAIMED');

  // DLP guard + unexpired claim lock in forum answers handler
  const ansEnd = worker.indexOf("if (path === '/api/ktn/forum/answers/helpful'");
  const ansBody = worker.slice(claimEnd, ansEnd);
  assert.equal(ansBody.includes('inspectDlpContent(content)'), true, 'forum answers must run inspectDlpContent');
  assert.equal(ansBody.includes('DLP_BLOCKED'), true, 'forum answers must return DLP_BLOCKED');
  assert.equal(ansBody.includes('QUESTION_CLAIMED_BY_OTHER'), true, 'forum answers must return QUESTION_CLAIMED_BY_OTHER');

  // sanitizeForumQuestionForViewer uses !hasTeacherReply & 720 business minutes
  const sanitizeStart = worker.indexOf('function sanitizeForumQuestionForViewer(');
  const sanitizeSlice = worker.slice(sanitizeStart, sanitizeStart + 7000);
  assert.equal(sanitizeSlice.includes('!hasTeacherReply && visibleAnswers.length === 0'), false);
  assert.equal(sanitizeSlice.includes('businessWaitMinutes >= 720'), true);
});

test('frontend: TeacherForumInbox & LessonForumPanel guards and size copy', () => {
  const inbox = fs.readFileSync(
    path.join(repoRoot, 'apps/ktn-web-v2/src/features/teacher/components/TeacherForumInbox.tsx'),
    'utf8'
  );
  assert.equal(inbox.includes('Video vượt quá 500 MB'), true);
  assert.equal(inbox.includes('Ảnh/âm thanh đính kèm tối đa 50 MB.'), true);
  assert.equal(inbox.includes('hasTeacherAns'), true);

  const panel = fs.readFileSync(
    path.join(repoRoot, 'apps/ktn-web-v2/src/features/learning/components/LessonForumPanel.tsx'),
    'utf8'
  );
  assert.equal(panel.includes('ans.author_email?.toLowerCase() === user.email.toLowerCase()'), true);
  assert.equal(panel.includes('q.claimed_by_email?.toLowerCase() === user.email.toLowerCase()'), true);
});

});


describe('KTN v3.14.29 — Track 6 (v3-14-29-track6-tuition-renewal.test.mjs)', () => {
const REPO_ROOT = SHARED_REPO_ROOT;

function makeDeps({
  session,
  planStudents = {},
  classRow = { id: 'K1', name: 'Lớp K1', active: true, teacher_email: 'gv1@ktn.vn', teacher_code: 'GV01' },
  studentRows = [
    {
      code: 'HS01',
      email: 'hs01@ktn.vn',
      name: 'Bé An',
      class_code: 'K1',
      enrolled_classes: ['K1'],
      parent_phone: '0912345678',
      phone: '0912345678'
    }
  ],
  teacherRows = [
    { code: 'GV01', email: 'gv1@ktn.vn', name: 'Cô Lan', active: true, assigned_classes: ['K1'] }
  ],
  savedPlanSink = [],
  notifications = [],
  supabaseCalls = [],
  failEnrolledClasses400 = false
} = {}) {
  const planStore = new Map([
    [
      'K1',
      {
        classCode: 'K1',
        cycleLabel: 'Tháng 12/2026',
        defaultAmount: 1500000,
        dueDate: '2026-12-20',
        remindDaysBefore: 5,
        overlayMode: 'soft',
        markedFullyPaid: false,
        students: structuredClone(planStudents)
      }
    ]
  ]);

  return {
    jsonResponse(body, status = 200) {
      return new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' }
      });
    },
    normalizeEmail(e) {
      return String(e || '').trim().toLowerCase();
    },
    getVietnamTodayYmd() {
      return '2026-12-26';
    },
    async extractSessionFromRequest() {
      return session;
    },
    extractStudentEnrolledClasses(row) {
      if (Array.isArray(row?.enrolled_classes) && row.enrolled_classes.length) return row.enrolled_classes;
      return row?.class_code ? [row.class_code] : [];
    },
    extractTeacherMetaFromRow(row) {
      return { assignedClasses: Array.isArray(row?.assigned_classes) ? row.assigned_classes : [] };
    },
    async getTeacherAssignedClassCodes() {
      return ['K1'];
    },
    getAcademicSupportAdminEmails() {
      return ['admin@ktn.vn'];
    },
    async emitTargetedLifecycleNotification(_env, payload) {
      notifications.push(payload);
      return { ok: true };
    },
    async recordAdminAuditLog() {
      return { ok: true };
    },
    async fetchAllKtnStudents(_env, selectCols) {
      supabaseCalls.push(`fetchAllKtnStudents:${selectCols}`);
      if (failEnrolledClasses400 && String(selectCols).includes('enrolled_classes')) {
        return { ok: false, status: 400, data: [] };
      }
      return { ok: true, status: 200, data: studentRows };
    },
    async loadAllStudentLifecycleStates() {
      return new Map();
    },
    async loadAllClassScheduleConfigs() {
      return new Map();
    },
    async supabaseRequest(_env, endpoint, init = {}) {
      supabaseCalls.push(`${init.method || 'GET'} ${endpoint}`);
      if (endpoint.startsWith('ktn_classes')) {
        return { ok: true, status: 200, data: [classRow] };
      }
      if (endpoint.startsWith('ktn_students')) {
        if (failEnrolledClasses400 && endpoint.includes('enrolled_classes')) {
          return { ok: false, status: 400, data: [] };
        }
        return { ok: true, status: 200, data: studentRows };
      }
      if (endpoint.startsWith('ktn_teachers')) {
        return { ok: true, status: 200, data: teacherRows };
      }
      if (endpoint.startsWith('ktn_class_tuition_plans')) {
        const plan = planStore.get('K1');
        if ((init.method || 'GET') === 'GET') {
          return {
            ok: true,
            status: 200,
            data: [
              {
                class_code: plan.classCode,
                cycle_label: plan.cycleLabel,
                default_amount: plan.defaultAmount,
                due_date: plan.dueDate,
                remind_days_before: plan.remindDaysBefore,
                overlay_mode: plan.overlayMode,
                marked_fully_paid: plan.markedFullyPaid
              }
            ]
          };
        }
        return { ok: true, status: 200, data: [] };
      }
      if (endpoint.startsWith('ktn_student_tuition_ledger')) {
        const plan = planStore.get('K1');
        if ((init.method || 'GET') === 'GET') {
          return {
            ok: true,
            status: 200,
            data: Object.values(plan.students || {}).map((s) => ({
              class_code: 'K1',
              student_email: s.email,
              status: s.status,
              amount_due: s.amountDue ?? plan.defaultAmount,
              amount_paid: s.amountPaid ?? 0,
              due_date: s.dueDate || plan.dueDate,
              transfer_claimed_at: s.transferClaimedAt || null,
              transfer_note: s.transferNote || ''
            }))
          };
        }
        const parsed = init.body ? JSON.parse(init.body) : {};
        savedPlanSink.push(parsed);
        return { ok: true, status: 200, data: [parsed] };
      }
      if (endpoint.includes('ktn_settings') && (init.method || 'GET') === 'GET') {
        const keyMatch = endpoint.match(/key=eq\.([^&]+)/);
        const key = keyMatch ? decodeURIComponent(keyMatch[1]) : '';
        if (key === 'ktn_tuition_plan_K1') {
          return { ok: true, status: 200, data: [{ key, value: JSON.stringify(planStore.get('K1')) }] };
        }
        return { ok: true, status: 200, data: [] };
      }
      if (endpoint.includes('ktn_settings') && (init.method === 'POST' || init.method === 'PATCH')) {
        const parsed = init.body ? JSON.parse(init.body) : {};
        savedPlanSink.push(parsed);
        return { ok: true, status: 200, data: [parsed] };
      }
      return { ok: true, status: 200, data: [] };
    }
  };
}

test('tuition-worker redacts financials and phone for teacher role on overview and class detail', async () => {
  const deps = makeDeps({
    session: { role: 'teacher', email: 'gv1@ktn.vn', name: 'Cô Lan' },
    planStudents: {
      'hs01@ktn.vn': {
        email: 'hs01@ktn.vn',
        status: 'partial',
        amountDue: 1500000,
        amountPaid: 500000,
        dueDate: '2026-12-20',
        transferClaimedAt: '2026-12-25T10:00:00.000Z',
        transferNote: 'Mẹ chuyển 500k'
      }
    }
  });

  const ovRes = await handleTuitionRequest(
    new Request('https://example.com/api/ktn/tuition/overview'),
    {},
    null,
    deps
  );
  assert.equal(ovRes.status, 200);
  const ovData = await ovRes.json();
  assert.equal(ovData.summary.totalCollectedVnd, null);
  assert.equal(ovData.summary.totalRemainingVnd, null);
  assert.equal(ovData.classes[0].totalCollectedVnd, null);
  assert.equal(ovData.classes[0].totalExpectedVnd, null);
  assert.equal(ovData.classes[0].students[0].amountPaid, null);
  assert.equal(ovData.classes[0].students[0].parentPhone, '');
  assert.equal(ovData.classes[0].students[0].phone, '');
  assert.equal(ovData.classes[0].students[0].transferClaimedAt, '2026-12-25T10:00:00.000Z');
  assert.equal(ovData.classes[0].students[0].transferNote, 'Mẹ chuyển 500k');

  const clsRes = await handleTuitionRequest(
    new Request('https://example.com/api/ktn/tuition/class/K1'),
    {},
    null,
    deps
  );
  assert.equal(clsRes.status, 200);
  const clsData = await clsRes.json();
  assert.equal(clsData.tuition.totalCollectedVnd, null);
  assert.equal(clsData.tuition.totalExpectedVnd, null);
  assert.equal(clsData.tuition.students[0].amountPaid, null);
  assert.equal(clsData.tuition.students[0].parentPhone, '');
  assert.equal(clsData.tuition.students[0].phone, '');
  assert.equal(clsData.tuition.students[0].effectiveStatus, 'overdue');
});

test('tuition-worker confirm-transfer returns idempotent response within 3 minutes without duplicate notifications', async () => {
  const notifications = [];
  const recentIso = new Date(Date.now() - 60_000).toISOString();
  const deps = makeDeps({
    session: { role: 'student', email: 'hs01@ktn.vn', name: 'Bé An', enrolledClasses: ['K1'] },
    planStudents: {
      'hs01@ktn.vn': {
        email: 'hs01@ktn.vn',
        status: 'unpaid',
        amountDue: 1500000,
        transferClaimedAt: recentIso,
        transferNote: 'CK K1 HS01'
      }
    },
    notifications
  });

  const res = await handleTuitionRequest(
    new Request('https://example.com/api/ktn/tuition/me/confirm-transfer', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ classCode: 'K1', note: 'CK K1 HS01' })
    }),
    {},
    null,
    deps
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.idempotent, true);
  assert.equal(data.transferClaimedAt, recentIso);
  assert.equal(notifications.length, 0);
});

test('tuition-worker emits student notification when admin rejects transfer claim', async () => {
  const notifications = [];
  const deps = makeDeps({
    session: { role: 'admin', adminTier: 'senior', email: 'admin@ktn.vn', name: 'Admin' },
    planStudents: {
      'hs01@ktn.vn': {
        email: 'hs01@ktn.vn',
        status: 'unpaid',
        amountDue: 1500000,
        dueDate: '2026-12-20',
        transferClaimedAt: '2026-12-25T10:00:00.000Z',
        transferNote: 'Mẹ đã chuyển'
      }
    },
    notifications
  });

  const res = await handleTuitionRequest(
    new Request('https://example.com/api/ktn/tuition/class/K1/student', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        studentEmail: 'hs01@ktn.vn',
        status: 'unpaid',
        clearTransferClaim: true,
        note: 'Chưa thấy giao dịch 1.500.000đ'
      })
    }),
    {},
    null,
    deps
  );
  assert.equal(res.status, 200);
  const rejectNotif = notifications.find((n) => n.recipientEmail === 'hs01@ktn.vn');
  assert.ok(rejectNotif, 'expected rejection notification for student');
  assert.equal(rejectNotif.title, 'Chưa nhận được khoản chuyển học phí');
  assert.ok(rejectNotif.type === 'tuition_overdue' || rejectNotif.type === 'tuition_due_soon');
  assert.match(rejectNotif.body, /Chưa thấy giao dịch 1\.500\.000đ/);
});

test('parent-meeting-worker /student-active omits enrolled_classes on HTTP 400 fallback', async () => {
  const supabaseCalls = [];
  const deps = makeDeps({
    session: { role: 'student', email: 'hs01@ktn.vn', name: 'Bé An' },
    supabaseCalls,
    failEnrolledClasses400: true
  });

  const res = await handleParentMeetingRequest(
    new Request('https://example.com/api/ktn/parent-meetings/student-active'),
    {},
    null,
    deps
  );
  assert.equal(res.status, 200);
  const fallbackCall = supabaseCalls.find(
    (c) => c.startsWith('GET ktn_students?email=eq.') && !c.includes('enrolled_classes')
  );
  assert.ok(fallbackCall, `expected fallback without enrolled_classes, got: ${JSON.stringify(supabaseCalls)}`);
});

test('frontend components contain Track 6 fixes', () => {
  const teacherModal = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/tuition/TeacherTuitionModal.tsx'),
    'utf8'
  );
  assert.match(teacherModal, /PH đã báo CK/);
  assert.match(teacherModal, /text-base sm:text-xs/);
  assert.match(teacherModal, /min-h-\[36px\] sm:min-h-\[30px\]/);
  assert.match(teacherModal, /actionableCount === 0/);

  const studentOverlay = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/tuition/StudentTuitionReminderOverlay.tsx'),
    'utf8'
  );
  assert.match(studentOverlay, /unlockedClasses\.length === 0/);
  assert.match(studentOverlay, /Vào lớp đã đóng học phí:/);
  assert.match(studentOverlay, /student-tuition-strict-chat-select/);

  const chatbotWidget = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/ktn-web-v2/src/features/consultations/WebChatbotWidget.tsx'),
    'utf8'
  );
  assert.match(chatbotWidget, /refreshPermissions\(\)/);
  assert.match(chatbotWidget, /maxPolls = 30/);
  assert.match(chatbotWidget, /8000/);
});

});


describe('KTN v3.14.29 — Track 7 (v3-14-29-track7-grading-learning-home.test.mjs)', () => {
const ROOT = SHARED_REPO_ROOT;
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('KTN v3.14.29 Track 7 — Grading, Assignment, Learning Preview, Hybrid Home & Watermark Performance', () => {
  it('TeacherGradingPopup disables save buttons while uploading voice, parses nested workbook answers, and uses preload="none" with onError fallback', () => {
    const src = read('apps/ktn-web-v2/src/features/teacher/components/TeacherGradingPopup.tsx');
    assert.match(src, /disabled=\{isSaving \|\| isUploadingVoice\}/);
    assert.match(src, /Đang tải ghi âm\.\.\./);
    assert.match(src, /const flattenValueToItems = \(/);
    assert.match(src, /Array\.isArray\(val\)/);
    assert.ok(!src.includes('preload="metadata"'), 'audio/video attachments must use preload="none"');
    assert.match(src, /preload="none"/);
    assert.match(src, /failedMediaKeys\[att\.key\]/);
  });

  it('TeacherAssignHomeworkPopup preserves primaryEx.num, trailing exercises, and explicitly clears deadline', () => {
    const src = read('apps/ktn-web-v2/src/features/teacher/components/TeacherAssignHomeworkPopup.tsx');
    assert.match(src, /num:\s*primaryEx\?\.num \?\? 1/);
    assert.match(src, /const trailingExercises = existingExercises\.slice\(1\)/);
    assert.match(src, /dueDate:\s*cleanDeadline \|\| \(null as unknown as string\)/);
    assert.match(src, /deadline:\s*cleanDeadline/);
  });

  it('GlobalPendingGradingDrawer includes submitted status, guards Date.parse NaN, and closes on Escape', () => {
    const src = read('apps/ktn-web-v2/src/features/teacher/components/GlobalPendingGradingDrawer.tsx');
    assert.match(src, /h\.status === 'pending' \|\| \(h\.status as string\) === 'submitted'/);
    assert.match(src, /\(Date\.parse\(a\.submitted_at \|\| ''\) \|\| 0\)/);
    assert.match(src, /if \(e\.key === 'Escape'\) setOpen\(false\)/);
  });

  it('LearningPage disables myOrdersQuery for teachers, canonicalizes teacher assignedCourses, syncs renewed expiry, and guards teacher/admin submission', () => {
    const src = read('apps/ktn-web-v2/src/features/learning/components/LearningPage.tsx');
    assert.match(src, /enabled:\s*Boolean\(user && !isDemoMode && user\.role !== 'teacher'\)/);
    assert.match(src, /sessionExpiryByCanonicalId/);
    assert.match(src, /extendedExpiryKeys/);
    assert.match(src, /canonicalizeCourseKey\(String\(cid \|\| ''\)\)\.toLowerCase\(\) === targetKey/);
    assert.match(src, /canonicalizeCourseKey\(activeCourse\.id\)\.toLowerCase\(\)/);
    assert.match(src, /Chế độ Giáo viên xem thử — không ghi nhận nộp BTVN học viên/);
  });

  it('HomeworkPanel scopes draft key by user email, fixes 50MB/95MB/100MB validation, blocks staff preview submit, and confirms resubmit on graded work', () => {
    const src = read('apps/ktn-web-v2/src/features/learning/components/HomeworkPanel.tsx');
    assert.match(src, /function getHomeworkDraftKey\(courseId: string, lessonNum: number, userEmail\?: string \| null\)/);
    assert.match(src, /ktn_hw_draft_\$\{normEmail\}_\$\{courseId\}_L\$\{lessonNum\}/);
    assert.match(src, /const maxSizeMb = isVidCheck \? 95 : 100/);
    assert.match(src, /Audio "\$\{rawFile\.name\}" exceeds the 50MB limit\./);
    assert.match(src, /Video "\$\{rawFile\.name\}" exceeds the 95MB limit\./);
    assert.match(src, /File "\$\{rawFile\.name\}" exceeds the 100MB limit\./);
    assert.match(src, /data-testid="homework-staff-preview-notice"/);
    assert.match(src, /isGradedOrScored && typeof window !== 'undefined' && typeof window\.confirm === 'function'/);
  });

  it('StudentHome enables catalog & units for hybrid students and isolates 1s expiring countdown ticker', () => {
    const src = read('apps/ktn-web-v2/src/features/dashboard/components/StudentHome.tsx');
    assert.match(src, /enabled:\s*hasAnyCourseEntitlement && \(Boolean\(user\) \|\| isDemoMode\)/);
    assert.match(src, /const ExpiringCourseCountdownBadge/);
    assert.ok(!src.includes('!hasLiveClassEnrolled && hasAnyCourseEntitlement'), 'hybrid students must fetch courses catalog');
    assert.ok(!src.includes('!hasLiveClassEnrolled &&\n      Boolean(primaryCourse?.id)'), 'hybrid students must fetch units');
  });

  it('StudentScheduleCalendar requires activeItems.length > 0 for allTaught badge on mobile', () => {
    const src = read('apps/ktn-web-v2/src/features/dashboard/components/StudentScheduleCalendar.tsx');
    assert.match(src, /activeItems\.length > 0 && activeItems\.every\(\(b\) => b\.status === 'taught'\)/);
  });

  it('ProtectedPdfModal excludes watermark from canvas render deps, keeps canvas-baked watermark via ref, and resolves download href via resolveMediaUrl', () => {
    const src = read('apps/ktn-web-v2/src/features/learning/components/ProtectedPdfModal.tsx');
    assert.match(src, /\}, \[pageNumber, zoom, numPages, isLoadingDoc\]\);/);
    assert.match(src, /href=\{resolveMediaUrl\(material\.fileUrl \|\| cleanPdfUrl\)\}/);
    assert.match(src, /watermarkLinesRef/);
    assert.match(src, /paintCanvasWatermarks\(/);
  });

  it('HlsVideoPlayer updates watermark position via DOM ref without recreating MutationObserver every 9s', () => {
    const src = read('apps/ktn-web-v2/src/features/learning/components/HlsVideoPlayer.tsx');
    assert.match(src, /const wmPosRef = useRef/);
    assert.match(src, /el\.style\.top = `\$\{nextTop\}%`/);
    assert.match(src, /el\.style\.left = `\$\{nextLeft\}%`/);
    assert.match(src, /\}, \[showWatermark, primaryWmLine, secondaryWmLine\]\);/);
  });
});

});


describe('KTN v3.14.29 — Track 8 (v3-14-29-track8-workbook-audio-canvas.test.mjs)', () => {
const REPO_ROOT = SHARED_REPO_ROOT;
const OVERLAY_PATH = path.join(
  REPO_ROOT,
  'apps/ktn-web-v2/src/features/learning/components/InteractivePdfOverlayWorkbook.tsx'
);
const SBT_WS_PATH = path.join(
  REPO_ROOT,
  'apps/ktn-web-v2/src/features/learning/components/InteractiveSbtWorksheet.tsx'
);

const overlaySrc = fs.readFileSync(OVERLAY_PATH, 'utf8');
const sbtSrc = fs.readFileSync(SBT_WS_PATH, 'utf8');

function extractOverlayPageCard(source) {
  const start = source.indexOf('const OverlayPdfPageCard');
  const end = source.indexOf('export const InteractivePdfOverlayWorkbook');
  assert.ok(start !== -1 && end > start, 'Could not locate OverlayPdfPageCard block');
  return source.slice(start, end);
}

test('Track 8.1: Mock Exam draftKey parity and zero collision with Lesson 15 / 18 SBT', () => {
  // Both components must map mock exams to ktn_mock_ws_v1_${courseId}
  assert.match(overlaySrc, /ktn_mock_ws_v1_\$\{courseId\}/);
  assert.match(sbtSrc, /ktn_mock_ws_v1_\$\{courseId\}/);
  assert.match(overlaySrc, /ktn_sbt_ws_v1_\$\{courseId\}_L\$\{lessonNum\}/);
  assert.match(sbtSrc, /ktn_sbt_ws_v1_\$\{courseId\}_L\$\{lessonNum\}/);

  // Unified mock detection checks mock: prefix + titleVi/titleZh keywords
  for (const [name, src] of [
    ['InteractivePdfOverlayWorkbook', overlaySrc],
    ['InteractiveSbtWorksheet', sbtSrc],
  ]) {
    assert.match(src, /startsWith\('mock:'\)/, `${name} must detect mock: key prefix`);
    assert.match(src, /đề thi thử/, `${name} must detect Vietnamese mock exam title`);
    assert.match(src, /模拟/, `${name} must detect Chinese mock exam title`);
    assert.match(src, /title\.includes\('mock'\)/, `${name} must detect English mock title`);
  }

  // Simulate key parity across HSK 1/2 (L15) and HSK 3 (L18)
  const isMock = (key, titleVi = '', titleZh = '') =>
    key.startsWith('mock:') || `${titleVi} ${titleZh}`.toLowerCase().includes('mock') || `${titleVi} ${titleZh}`.toLowerCase().includes('đề thi thử') || `${titleVi} ${titleZh}`.includes('模拟');
  const baseKey = (courseId, lessonNum, mock) =>
    mock ? `ktn_mock_ws_v1_${courseId}` : `ktn_sbt_ws_v1_${courseId}_L${lessonNum}`;

  const hsk1MockKey = baseKey('6adadba969897b0002482ca5', 15, isMock('mock:6adadba969897b0002482ca5:15'));
  const hsk1L15Key = baseKey('6adadba969897b0002482ca5', 15, isMock('6adadba969897b0002482ca5:15', 'Bài 15'));
  assert.equal(hsk1MockKey, 'ktn_mock_ws_v1_6adadba969897b0002482ca5');
  assert.notEqual(hsk1MockKey, hsk1L15Key);

  const hsk3MockKey = baseKey('6b1817bc5c4bbe2a8257d2ef', 18, isMock('mock:6b1817bc5c4bbe2a8257d2ef:18'));
  const hsk3L18Key = baseKey('6b1817bc5c4bbe2a8257d2ef', 18, isMock('6b1817bc5c4bbe2a8257d2ef:18', 'Bài 18'));
  assert.equal(hsk3MockKey, 'ktn_mock_ws_v1_6b1817bc5c4bbe2a8257d2ef');
  assert.notEqual(hsk3MockKey, hsk3L18Key);
});

test('Track 8.2: Per-student email draft scoping with legacy read-fallback and key-change guard', () => {
  for (const [name, src] of [
    ['InteractivePdfOverlayWorkbook', overlaySrc],
    ['InteractiveSbtWorksheet', sbtSrc],
  ]) {
    assert.match(src, /import\s+\{\s*useAuthStore\s*\}\s+from\s+'@\/stores\/useAuthStore'/, `${name} must import useAuthStore`);
    assert.match(src, /String\(email \|\| ''\)\.trim\(\)\.toLowerCase\(\)/, `${name} must normalize email`);
    assert.match(src, /\$\{baseKey\}:\$\{cleanEmail\}/, `${name} must append normalized email to base draft key`);
    assert.match(src, /scopedSaved !== null/, `${name} must only fall back when user-scoped key is absent`);
    assert.match(src, /localStorage\.getItem\(baseDraftKey\)/, `${name} must preserve legacy read-fallback`);
    assert.match(src, /hydratedDraftKeyRef/, `${name} must guard against cross-user bleed on draftKey switch`);
  }

  // Behavioral simulation of sibling isolation vs legacy migration
  const storage = new Map([
    ['ktn_mock_ws_v1_c1', JSON.stringify({ q1: 'A' })],
    ['ktn_mock_ws_v1_c1:bob@ktn.vn', JSON.stringify({ q1: 'B' })],
  ]);
  const readDraft = (base, email) => {
    const clean = String(email || '').trim().toLowerCase();
    const scoped = clean ? `${base}:${clean}` : base;
    const scopedVal = storage.get(scoped);
    if (scopedVal !== undefined) return JSON.parse(scopedVal);
    if (scoped !== base) {
      const legacyVal = storage.get(base);
      if (legacyVal !== undefined) return JSON.parse(legacyVal);
    }
    return {};
  };

  assert.deepEqual(readDraft('ktn_mock_ws_v1_c1', 'Bob@KTN.vn '), { q1: 'B' });
  assert.deepEqual(readDraft('ktn_mock_ws_v1_c1', 'alice@ktn.vn'), { q1: 'A' });
  storage.set('ktn_mock_ws_v1_c1:alice@ktn.vn', JSON.stringify({}));
  assert.deepEqual(readDraft('ktn_mock_ws_v1_c1', 'alice@ktn.vn'), {});
});

test('Track 8.3: Rapid-tap audio slice sequence guard and background tab slice stop', () => {
  assert.match(overlaySrc, /const playReqSeqRef = useRef<number>\(0\)/);
  assert.match(overlaySrc, /const seekTimerRef = useRef<number \| null>\(null\)/);
  assert.match(overlaySrc, /const seekCancelRef = useRef<\(\(\) => void\) \| null>\(null\)/);
  assert.match(overlaySrc, /const clearPendingSeek = useCallback/);
  assert.match(overlaySrc, /const seq = \+\+playReqSeqRef\.current;/);
  assert.match(overlaySrc, /if \(seq !== playReqSeqRef\.current\) return;/);
  assert.match(overlaySrc, /document\.addEventListener\('visibilitychange', handleVisibilityChange\)/);
  assert.match(overlaySrc, /enforceAudioSliceEnd\(audioRef\.current\)/);
  assert.match(overlaySrc, /onTimeUpdate=\{\(e\) => \{\s*if \(enforceAudioSliceEnd\(e\.currentTarget\)\) return;/);
  assert.match(overlaySrc, /onEnded=\{\(\) => \{[\s\S]*?activeAudioSliceRef\.current = null;/);
});

test('Track 8.4: Offscreen PDF canvas GPU memory eviction and zero-copy crop', () => {
  const cardSrc = extractOverlayPageCard(overlaySrc);

  // Dual-margin active IntersectionObserver (render ahead + evict further away)
  assert.match(cardSrc, /rootMargin:\s*'1400px 0px'/);
  assert.match(cardSrc, /rootMargin:\s*'2800px 0px'/);
  assert.match(cardSrc, /setShouldRender\(false\)/);

  // Eviction/unmount cancels renderTask and zeroes canvas dimensions
  assert.match(cardSrc, /renderTaskRef\.current\?\.cancel\?\.\(\)/);
  assert.match(cardSrc, /canvas\.width = 0;\s*canvas\.height = 0;/);

  // Placeholder aspectRatio preserved when evicted so scroll position does not jump
  assert.match(cardSrc, /canvasAspectRatio/);
  assert.match(cardSrc, /aspectRatio:\s*canvasAspectRatio/);

  // Zero-copy translated viewport crop (no temporary offscreen scratch canvas)
  assert.doesNotMatch(cardSrc, /document\.createElement\('canvas'\)/);
  assert.match(cardSrc, /transform:\s*\[1,\s*0,\s*0,\s*1,\s*0,\s*-sy\]/);
});

});


describe('KTN v3.14.29 — Track 9 (v3-14-29-track9-flashcards-radicals.test.mjs)', () => {
const ROOT = SHARED_REPO_ROOT;

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Track 9.1: flashcardsAudio guards stale AbortError TTS race & reuses shared HTMLAudioElement', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/flashcards/services/flashcardsAudio.ts');

  assert.match(src, /let sharedAudio:\s*HTMLAudioElement \| null = null;/);
  assert.match(src, /let audioPlaySeq = 0;/);
  assert.match(src, /function getSharedAudio\(\)/);
  assert.match(src, /audioPlaySeq\s*\+=\s*1;/, 'stopFlashcardAudio must increment audioPlaySeq');
  assert.match(src, /const mySeq\s*=\s*\+\+audioPlaySeq;/, 'playNativeChineseWord must capture generation seq');
  assert.doesNotMatch(src, /new Audio\(audioUrl\)/, 'must reuse sharedAudio instead of allocating new Audio() per URL');
  assert.match(src, /\.name === 'AbortError'/, 'AbortError must be swallowed instead of falling back to TTS');
  assert.match(src, /mySeq !== audioPlaySeq/, 'stale sequence numbers must bail out before TTS fallback');
});

test('Track 9.1: FlashcardsPage always calls stopFlashcardAudio before advancing/rating cards', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/flashcards/components/FlashcardsPage.tsx');

  for (const fn of ['handlePrev', 'handleNext', 'handleRemember', 'handleForgot']) {
    const idx = src.indexOf(`const ${fn} =`);
    assert.ok(idx !== -1, `Expected ${fn} in FlashcardsPage.tsx`);
    const slice = src.slice(idx, idx + 250);
    assert.match(slice, /stopFlashcardAudio\(\)/, `${fn} must call stopFlashcardAudio() before changing cards`);
  }
});

test('Track 9.2: Web V2 flashcards data has full 605-card parity across lo1..lo7', () => {
  const indexSrc = readRepoFile('apps/ktn-web-v2/src/features/flashcards/data/index.ts');
  assert.match(indexSrc, /export const TOTAL_FLASHCARDS_COUNT = 605;/);

  const expectedCounts = {
    lo1: 90,
    lo2: 109,
    lo3: 96,
    lo4: 100,
    lo5: 92,
    lo6: 88,
    lo7: 30,
  };

  let total = 0;
  for (const [lvl, expected] of Object.entries(expectedCounts)) {
    const countMatch = indexSrc.match(new RegExp(`"id":\\s*"${lvl}"[\\s\\S]*?"count":\\s*(\\d+)`));
    assert.ok(countMatch, `Expected metadata count for ${lvl}`);
    assert.equal(Number(countMatch[1]), expected, `Metadata count mismatch for ${lvl}`);

    const dataSrc = readRepoFile(`apps/ktn-web-v2/src/features/flashcards/data/${lvl}.ts`);
    const keys = [...dataSrc.matchAll(/"key":\s*"([^"]+)"/g)].map((m) => m[1]);
    assert.equal(keys.length, expected, `Card count mismatch inside ${lvl}.ts`);
    assert.equal(new Set(keys).size, expected, `Duplicate card keys found inside ${lvl}.ts`);
    total += keys.length;
  }

  assert.equal(total, 605);
});

test('Track 9.3: flashcardsSrs aligns multi-day dueAt to VN midnight (UTC+7)', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/flashcards/services/flashcardsSrs.ts');
  assert.match(src, /const VN_OFFSET_MS = 7 \* 3_600_000;/);
  assert.match(src, /Math\.floor\(\(now \+ VN_OFFSET_MS\) \/ DAY_MS \+ intervalDays\) \* DAY_MS - VN_OFFSET_MS/);

  // Verify the exact VN midnight rollover math
  const DAY_MS = 86_400_000;
  const VN_OFFSET_MS = 7 * 3_600_000;
  const alignVnDueAt = (now, intervalDays) =>
    intervalDays >= 1
      ? Math.floor((now + VN_OFFSET_MS) / DAY_MS + intervalDays) * DAY_MS - VN_OFFSET_MS
      : now + intervalDays * DAY_MS;

  // 2026-12-25T23:30:00+07:00 => 2026-12-25T16:30:00Z
  const lateVnNight = Date.parse('2026-12-25T16:30:00Z');
  const nextDayDue = alignVnDueAt(lateVnNight, 1);
  // Expect 2026-12-26T00:00:00+07:00 => 2026-12-25T17:00:00Z
  assert.equal(new Date(nextDayDue).toISOString(), '2026-12-25T17:00:00.000Z');

  // Sub-day retry stays exact
  const retryMs = 10 / (24 * 60);
  assert.equal(alignVnDueAt(lateVnNight, retryMs), lateVnNight + retryMs * DAY_MS);
});

test('Track 9.4: RadicalFlashcardsXRay resets cache promise on rejection', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/radicals/components/RadicalFlashcardsXRay.tsx');
  assert.match(
    src,
    /\.catch\(\(err\)\s*=>\s*\{\s*allFlashcardsCachePromise = null;\s*throw err;\s*\}\)/
  );
});

test('Track 9.4: RadicalMorphStage cancels rAF and pauses on manual slider drag', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/radicals/components/RadicalMorphStage.tsx');
  assert.match(src, /cancelAnimationFrame\(rafRef\.current\)/);
  assert.match(src, /setIsAnimatingMorph\(false\)/);
});

test('Track 9.4: RadicalAlchemyLab clears celebration timeout & validates all 3 onDrop handlers', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/radicals/components/RadicalAlchemyLab.tsx');
  assert.match(src, /unlockBurstTimerRef/);
  assert.match(src, /window\.clearTimeout\(unlockBurstTimerRef\.current\)/);
  assert.match(src, /const canDropIntoSlot =/);
  assert.match(src, /if \(canDropIntoSlot\(id, 'a'\)\)/);
  assert.match(src, /if \(canDropIntoSlot\(id, 'b'\)\)/);
  assert.match(src, /if \(canDropIntoSlot\(id, 'c'\)\)/);
});

test('Track 9.4: RadicalDetectiveGame uses Fisher-Yates shuffle & roundSeed', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/radicals/components/RadicalDetectiveGame.tsx');
  assert.match(src, /function shufflePool<T>/);
  assert.match(src, /roundSeed/);
  assert.match(src, /shufflePool\(MEANING_QUESTIONS\)\.slice\(0,\s*TOTAL_ROUNDS\)/);
});

test('Track 9.4: MultiColorHanzi is wrapped in React.memo', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/radicals/components/MultiColorHanzi.tsx');
  assert.match(src, /export const MultiColorHanzi(?::[^=]+)?\s*=\s*React\.memo\(/);
});

test('Track 9.4: radicals214.ts has zero duplicate sortHint entries in EXTENDED_141_TUPLES', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/radicals/data/radicals214.ts');
  const start = src.indexOf('const EXTENDED_141_TUPLES');
  assert.ok(start !== -1, 'Expected EXTENDED_141_TUPLES');
  const end = src.indexOf('];', start);
  const block = src.slice(start, end);
  // Each tuple's first numeric field after `[` is sortHint (Kangxi index)
  const hints = [...block.matchAll(/^\s*\[(\d+),\s*'/gm)].map((m) => Number(m[1]));
  assert.equal(hints.length, 141, `Expected 141 extended radical tuples, got ${hints.length}`);
  assert.equal(new Set(hints).size, hints.length, 'Duplicate sortHint values found in EXTENDED_141_TUPLES');
});

});


describe('KTN v3.14.29 — Track 10 (v3-14-29-track10-games-arena.test.mjs)', () => {
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = SHARED_REPO_ROOT;

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

async function loadArenaMatchDO() {
  const src = readRepoFile('arena-match-do.mjs').replace(
    "import { DurableObject } from 'cloudflare:workers';",
    'class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }'
  );
  const dataUrl = `data:text/javascript;base64,${Buffer.from(src, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

test('Track 10: difficultyEngine.ts deduplicates distractors across normalized vi/en meanings and hanzi', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/games/arena/difficultyEngine.ts');
  assert.match(src, /function normalizeMeaningKey\s*\(/);
  assert.match(src, /collapse|replace\(\/\\s\+\/g/);
  assert.match(src, /meaningEn/);
  assert.match(src, /selectTieredDistractors/);
});

test('Track 10: vocabularyService.ts scopes ktn_games_high_scores by authenticated user email with legacy fallback', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/games/services/vocabularyService.ts');
  assert.match(src, /useAuthStore/);
  assert.match(src, /getHighScoresStorageKey/);
  assert.match(src, /ktn_games_high_scores/);
  assert.match(src, /toLowerCase\(\)/);
});

test('Track 10: audioService.ts pauses sharedWordAudioEl and cancels speechSynthesis when document is hidden', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/lib/audioService.ts');
  assert.match(src, /visibilitychange/);
  assert.match(src, /document\.hidden/);
  assert.match(src, /sharedWordAudioEl/);
  assert.match(src, /speechSynthesis\.cancel/);
});

test('Track 10: BalloonPopGame & ZombieDefenderGame pause RAF progression while document.hidden and clamp dt <= 50ms', () => {
  const balloon = readRepoFile('apps/ktn-web-v2/src/features/games/components/games/BalloonPopGame.tsx');
  assert.match(balloon, /document\.hidden/);
  assert.match(balloon, /0\.05/);

  const zombie = readRepoFile('apps/ktn-web-v2/src/features/games/components/games/ZombieDefenderGame.tsx');
  assert.match(zombie, /document\.hidden/);
  assert.match(zombie, /0\.05/);
});

test('Track 10: wordCrushWorkerClient.ts resets sharedWorker on error and exposes disposeWordCrushWorker', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/games/arena/wordCrushWorkerClient.ts');
  assert.match(src, /onerror/);
  assert.match(src, /disposeWordCrushWorker/);
  assert.match(src, /sharedWorker\s*=\s*null/);
});

test('Track 10: arenaClient.ts forwards match_state WebSocket messages to onMatchSync', () => {
  const src = readRepoFile('apps/ktn-web-v2/src/features/games/arena/arenaClient.ts');
  assert.match(src, /msg\.type === 'match_state'/);
  assert.match(src, /onMatchSync/);
});

test('Track 10: arena-worker.mjs clamps sanitizeVerifiedScore by elapsed time and propagates unranked on join', () => {
  const src = readRepoFile('arena-worker.mjs');
  assert.match(src, /startedAt/);
  assert.match(src, /safeDurationMs/);
  // joinPvPRoom unranked parity
  assert.match(src, /joinerIsStaff\s*=\s*session\.role\s*!==\s*'student'/);
  assert.match(src, /isExhibitionRoom\s*=\s*Boolean\(/);
  assert.match(src, /unranked:\s*isExhibitionRoom/);
});

test('Track 10: arena-match-do.mjs enforces monotonic progress + >=3500ms sabotage cooldown', async () => {
  const { KtnArenaMatchDO } = await loadArenaMatchDO();

  const store = new Map();
  let alarmTime = null;
  const mockState = {
    storage: {
      get: async (k) => store.get(k),
      put: async (k, v) => { store.set(k, v); },
      deleteAll: async () => { store.clear(); },
      setAlarm: async (t) => { alarmTime = t; },
    },
    getWebSockets: () => [],
  };

  const doInst = new KtnArenaMatchDO(mockState, {});
  const room = {
    matchId: 'm-test-1',
    roomCode: 'AB12',
    status: 'active',
    startedAt: new Date(Date.now() - 5000).toISOString(),
    durationSec: 90,
    player1: { email: 'p1@test.com', name: 'P1', score: 100, wordsCrushed: 2, bestCombo: 4, accuracy: 100, done: false },
    player2: { email: 'p2@test.com', name: 'P2', score: 0, wordsCrushed: 0, bestCombo: 0, accuracy: 100, done: false },
    timeline: [],
    lastSabotageAt: {},
  };
  await doInst.saveRoom(room, 60_000);
  assert.ok(alarmTime !== null);

  const broadcasts = [];
  doInst.broadcastJson = (payload) => { broadcasts.push(payload); };

  const ws = {
    deserializeAttachment: () => ({ side: 'p1', email: 'p1@test.com', name: 'P1' }),
  };

  // Spoofed message with combo=6 but NO score/word increment -> must NOT emit sabotage
  await doInst.webSocketMessage(ws, JSON.stringify({
    type: 'word_crushed',
    score: 100,
    wordsCrushed: 2,
    combo: 6,
    bestCombo: 6,
    accuracy: 100,
  }));
  assert.equal(broadcasts.filter((b) => b.type === 'sabotage').length, 0);

  // Legitimate increment with combo=6 -> emits freeze sabotage
  await doInst.webSocketMessage(ws, JSON.stringify({
    type: 'word_crushed',
    score: 160,
    wordsCrushed: 3,
    combo: 6,
    bestCombo: 6,
    accuracy: 100,
  }));
  const sabEvents1 = broadcasts.filter((b) => b.type === 'sabotage');
  assert.equal(sabEvents1.length, 1);
  assert.equal(sabEvents1[0].kind, 'freeze');

  // Immediate follow-up increment within cooldown -> must NOT emit a second sabotage
  await doInst.webSocketMessage(ws, JSON.stringify({
    type: 'word_crushed',
    score: 220,
    wordsCrushed: 4,
    combo: 7,
    bestCombo: 7,
    accuracy: 100,
  }));
  assert.equal(broadcasts.filter((b) => b.type === 'sabotage').length, 1);
});

test('Track 10: arena-match-do.mjs alarm() cancels abandoned active match before storage.deleteAll()', async () => {
  const { KtnArenaMatchDO } = await loadArenaMatchDO();

  const store = new Map();
  let deleted = false;
  const mockState = {
    storage: {
      get: async (k) => store.get(k),
      put: async (k, v) => { store.set(k, v); },
      deleteAll: async () => { deleted = true; store.clear(); },
      setAlarm: async () => {},
    },
    getWebSockets: () => [],
  };

  const fetchCalls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    fetchCalls.push({ url: String(url), method: init?.method, body: init?.body });
    return new Response(null, { status: 204 });
  };

  try {
    const doInst = new KtnArenaMatchDO(mockState, {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'test-key',
    });
    store.set('room', {
      matchId: 'm-abandoned-99',
      status: 'active',
      player1: { email: 'a@t.com', done: false },
      player2: { email: 'b@t.com', done: false },
    });

    await doInst.alarm();
    assert.equal(deleted, true);
    assert.equal(fetchCalls.length, 1);
    assert.match(fetchCalls[0].url, /ktn_arena_matches\?id=eq\.m-abandoned-99&status=eq\.active/);
    assert.equal(fetchCalls[0].method, 'PATCH');
    assert.match(String(fetchCalls[0].body), /"status":"cancelled"/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Track 10: Mobile HUD compaction & fast WS-drop settlement fallback preserve data-testids', () => {
  const hud = readRepoFile('apps/ktn-web-v2/src/features/games/components/common/GameHeaderHud.tsx');
  assert.match(hud, /min-w-0 flex-1 items-center gap-1\.5/);

  const pvp = readRepoFile('apps/ktn-web-v2/src/features/games/components/arena/WordCrushPvPArena.tsx');
  assert.match(pvp, /localDoneRef/);
  assert.match(pvp, /300/);
  assert.match(pvp, /flex-nowrap/);
  for (const id of [
    'pvp-live-arena',
    'pvp-opp-avatar-ghost',
    'pvp-opp-avatar-human',
    'pvp-opp-avatar-bot',
    'pvp-forfeit-cancel-btn',
  ]) {
    assert.ok(pvp.includes(`data-testid="${id}"`), `Missing data-testid=${id}`);
  }
});

});
