#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  const out = { ...process.env };
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !out[m[1]]) {
        out[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
      }
    }
  }
  return out;
}

const env = loadEnv();
const SUPABASE_URL = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_KEY = String(env.SUPABASE_SERVICE_ROLE_KEY || '');
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('[Sync] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const applyMode = process.argv.includes('--apply');
const headers = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
};

async function sbFetchAll(table, select = '*', filter = '') {
  const rows = [];
  let offset = 0;
  const pageSize = 1000;
  while (true) {
    const qs = `?select=${encodeURIComponent(select)}${filter ? `&${filter}` : ''}`;
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}${qs}`, {
      headers: { ...headers, Range: `${offset}-${offset + pageSize - 1}` },
    });
    if (!res.ok) {
      throw new Error(`GET ${table} failed (${res.status}): ${await res.text()}`);
    }
    const batch = await res.json();
    rows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return rows;
}

async function sbPatch(table, filterQs, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filterQs}`, {
    method: 'PATCH',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`PATCH ${table}?${filterQs} failed (${res.status}): ${await res.text()}`);
  }
}

async function sbUpsert(table, conflictCols, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?on_conflict=${encodeURIComponent(conflictCols)}`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text();
    const err = new Error(`UPSERT ${table} failed (${res.status}): ${errText}`);
    err.status = res.status;
    throw err;
  }
}

const INACTIVE_CLASS_ENROLL_STATUS = new Map([
  ['QA-DEL-CLS-01', 'dropped'],
  ['TEST', 'dropped'],
  ['LO3-N09', 'completed'],
  ['BAOLUU-N01', 'paused'],
]);

function mapScheduleConfigToDbRow(cfg, includeExtended) {
  const days = Array.isArray(cfg?.daysOfWeek)
    ? cfg.daysOfWeek.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    : Array.isArray(cfg?.day_of_week)
      ? cfg.day_of_week.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : [];
  const slots = Array.isArray(cfg?.scheduleSlots)
    ? cfg.scheduleSlots
    : Array.isArray(cfg?.schedule_slots)
      ? cfg.schedule_slots
      : [];
  const row = {
    class_code: String(cfg?.classCode || cfg?.class_code || '').trim().toUpperCase(),
    day_of_week: days.join(','),
    days_of_week: days,
    schedule_slots: slots,
    start_time: String(cfg?.startTime || cfg?.start_time || slots[0]?.startTime || '19:30').trim() || '19:30',
    end_time: String(cfg?.endTime || cfg?.end_time || slots[0]?.endTime || '20:30').trim() || '20:30',
    timezone: String(cfg?.timezone || 'Asia/Ho_Chi_Minh').trim() || 'Asia/Ho_Chi_Minh',
    effective_from: cfg?.effectiveFrom || cfg?.effective_from || null,
    effective_until: cfg?.effectiveUntil || cfg?.effective_until || null,
    mode: String(cfg?.scheduleMode || cfg?.mode || 'weekly').trim() || 'weekly',
    meeting_url: String(cfg?.meetingUrl || cfg?.meeting_url || '').trim(),
    custom_sessions: Array.isArray(cfg?.customSessions) ? cfg.customSessions : [],
    exceptions: Array.isArray(cfg?.exceptions) ? cfg.exceptions : [],
    status: String(cfg?.status || 'unconfirmed').trim() || 'unconfirmed',
    updated_by: String(cfg?.updatedBy || cfg?.updated_by || '').trim() || null,
    updated_at: String(cfg?.updatedAt || cfg?.updated_at || new Date().toISOString()),
  };
  if (includeExtended) {
    row.session_meeting_urls = cfg?.sessionMeetingUrls && typeof cfg.sessionMeetingUrls === 'object'
      ? cfg.sessionMeetingUrls
      : {};
    row.last_meeting_url = String(cfg?.lastMeetingUrl || '').trim();
    row.last_meeting_url_at = cfg?.lastMeetingUrlAt || null;
    row.updated_by_name = String(cfg?.updatedByName || '').trim();
    row.updated_by_role = String(cfg?.updatedByRole || '').trim();
    row.history = Array.isArray(cfg?.history) ? cfg.history : [];
  }
  return row;
}

async function main() {
  console.log(`[Sync] Mode: ${applyMode ? 'APPLY (LIVE WRITE)' : 'DRY-RUN (READ ONLY)'}`);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cutoff15mIso = new Date(nowMs - 15 * 60 * 1000).toISOString();

  const [classes, students, enrolls, schedAlerts, existingSchedRows, arenaMatches, queuedPushLogs, spec] =
    await Promise.all([
      sbFetchAll('ktn_classes', 'id,name,active'),
      sbFetchAll('ktn_students', 'code,email,name,class_code,enrolled_classes,account_status,deleted_at'),
      sbFetchAll('ktn_class_enrollments', '*'),
      sbFetchAll('ktn_dlp_alerts', 'id,created_at,blocked_content', 'room_id=eq.CLASS_SCHEDULE_CONFIG'),
      sbFetchAll('ktn_class_schedules', 'class_code,updated_at'),
      sbFetchAll('ktn_arena_matches', 'id,status,ends_at', 'status=in.(active,waiting_room)'),
      sbFetchAll('ktn_push_delivery_logs', 'id,status,queued_at', `status=eq.QUEUED&queued_at=lt.${encodeURIComponent(cutoff15mIso)}`),
      fetch(`${SUPABASE_URL}/rest/v1/`, { headers }).then((r) => r.json()),
    ]);

  const schedCols = Object.keys(spec?.definitions?.ktn_class_schedules?.properties || {});
  const hasExtendedScheduleCols = schedCols.includes('session_meeting_urls');

  const classMap = new Map(classes.map((c) => [String(c.id || '').trim().toUpperCase(), c]));
  const activeEnrollKeySet = new Set(
    enrolls
      .filter((e) => e.status === 'active')
      .map((e) => `${String(e.student_email || '').trim().toLowerCase()}|${String(e.class_code || '').trim().toUpperCase()}`)
  );
  const existingPkMap = new Map(
    enrolls.map((e) => [`${String(e.class_code || '').trim().toUpperCase()}|${String(e.student_code || '').trim()}`, e])
  );

  // 1. Backfill missing enrollments for active/ready_to_login students in active classes
  const enrollmentBackfills = [];
  const studentEnrolledClassesPatches = [];
  for (const s of students) {
    const stStatus = String(s.account_status || '').trim().toLowerCase();
    if (s.deleted_at || ['deleted', 'archived', 'suspended', 'locked'].includes(stStatus)) continue;
    const stuEmail = String(s.email || '').trim().toLowerCase();
    const stuCode = String(s.code || '').trim();
    if (!stuEmail || !stuCode) continue;

    const primaryClass = String(s.class_code || '').trim().toUpperCase();
    const curEnrolled = Array.isArray(s.enrolled_classes)
      ? s.enrolled_classes.map((x) => String(x || '').trim().toUpperCase()).filter(Boolean)
      : [];
    const desiredClasses = new Set();
    if (primaryClass) desiredClasses.add(primaryClass);
    for (const ec of curEnrolled) desiredClasses.add(ec);

    const activeValidClasses = [];
    for (const cc of desiredClasses) {
      const cls = classMap.get(cc);
      if (!cls || cls.active === false) continue;
      activeValidClasses.push(cc);
      if (activeEnrollKeySet.has(`${stuEmail}|${cc}`)) continue;
      const existingPk = existingPkMap.get(`${cc}|${stuCode}`);
      if (existingPk && existingPk.status !== 'active') continue;
      enrollmentBackfills.push({
        class_code: cc,
        student_code: stuCode,
        student_email: stuEmail,
        role_in_class: 'student',
        is_primary: cc === primaryClass,
        status: 'active',
        left_at: null,
        updated_by: 'script:sync_20261206',
        updated_at: nowIso,
      });
      activeEnrollKeySet.add(`${stuEmail}|${cc}`);
    }

    if (activeValidClasses.length > 0 && activeValidClasses.some((cc) => !curEnrolled.includes(cc))) {
      const merged = Array.from(new Set([...curEnrolled, ...activeValidClasses]));
      studentEnrolledClassesPatches.push({
        code: stuCode,
        email: stuEmail,
        enrolled_classes: merged,
      });
    }
  }

  // 2. Close active enrollments on classes that ALREADY have active === false
  const inactiveEnrollmentsToClose = [];
  for (const e of enrolls) {
    if (e.status !== 'active') continue;
    const cc = String(e.class_code || '').trim().toUpperCase();
    const cls = classMap.get(cc);
    if (cls && cls.active === false) {
      const targetStatus = INACTIVE_CLASS_ENROLL_STATUS.get(cc) || 'paused';
      inactiveEnrollmentsToClose.push({
        class_code: e.class_code,
        student_code: e.student_code,
        student_email: e.student_email,
        targetStatus,
      });
    }
  }

  // 3. Backfill CLASS_SCHEDULE_CONFIG -> ktn_class_schedules (keep ktn_dlp_alerts untouched)
  const scheduleConfigsByCode = new Map();
  for (const row of schedAlerts) {
    try {
      const cfg = JSON.parse(row.blocked_content || '{}');
      const cc = String(cfg.classCode || cfg.class_code || '').trim().toUpperCase();
      if (!cc) continue;
      scheduleConfigsByCode.set(cc, mapScheduleConfigToDbRow({ ...cfg, classCode: cc }, hasExtendedScheduleCols));
    } catch {}
  }
  const scheduleRowsToUpsert = Array.from(scheduleConfigsByCode.values());

  // 4. Stale Arena matches (active or waiting_room past ends_at)
  const staleArenaMatches = arenaMatches.filter((m) => m.ends_at && Date.parse(m.ends_at) < nowMs);

  console.log('[Sync] Dry-run summary:');
  console.log(`  1. Missing enrollments to upsert: ${enrollmentBackfills.length}`, enrollmentBackfills.map((e) => `${e.student_code}->${e.class_code}`));
  console.log(`     Students enrolled_classes array to patch: ${studentEnrolledClassesPatches.length}`);
  console.log(`  2. Active enrollments on inactive classes to close: ${inactiveEnrollmentsToClose.length}`);
  const byInactiveCls = {};
  for (const x of inactiveEnrollmentsToClose) {
    const k = `${x.class_code}->${x.targetStatus}`;
    byInactiveCls[k] = (byInactiveCls[k] || 0) + 1;
  }
  console.log('     Breakdown:', byInactiveCls);
  console.log(`  3. Schedules to upsert into ktn_class_schedules (extendedCols=${hasExtendedScheduleCols}, existingRows=${existingSchedRows.length}): ${scheduleRowsToUpsert.length}`);
  console.log(`  4. Stale Arena matches (active/waiting_room past ends_at) -> abandoned: ${staleArenaMatches.length}`);
  console.log(`  5. Stale Push QUEUED (>15m) -> FAILED (STALE_QUEUED_TIMEOUT): ${queuedPushLogs.length}`);

  if (!applyMode) {
    console.log('[Sync] Dry-run finished. Pass --apply to execute.');
    return;
  }

  const backupDir = path.join(ROOT_DIR, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = nowIso.replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `sync_20261206_${stamp}.json`);
  fs.writeFileSync(
    backupPath,
    JSON.stringify(
      {
        createdAt: nowIso,
        enrollmentBackfills,
        studentEnrolledClassesPatches,
        inactiveEnrollmentsToClose,
        scheduleUpsertCount: scheduleRowsToUpsert.length,
        staleArenaMatches,
        queuedPushLogs,
      },
      null,
      2
    )
  );
  console.log(`[Sync] Backup written to ${backupPath}`);

  if (enrollmentBackfills.length > 0) {
    await sbUpsert('ktn_class_enrollments', 'class_code,student_code', enrollmentBackfills);
  }
  for (let i = 0; i < studentEnrolledClassesPatches.length; i += 20) {
    await Promise.all(
      studentEnrolledClassesPatches.slice(i, i + 20).map((p) =>
        sbPatch('ktn_students', `code=eq.${encodeURIComponent(p.code)}`, {
          enrolled_classes: p.enrolled_classes,
          updated_at: nowIso,
        })
      )
    );
  }

  for (const item of inactiveEnrollmentsToClose) {
    await sbPatch(
      'ktn_class_enrollments',
      `class_code=eq.${encodeURIComponent(item.class_code)}&student_code=eq.${encodeURIComponent(item.student_code)}`,
      {
        status: item.targetStatus,
        is_primary: false,
        left_at: nowIso,
        updated_by: 'script:sync_20261206',
        updated_at: nowIso,
      }
    );
  }

  for (let i = 0; i < scheduleRowsToUpsert.length; i += 50) {
    await sbUpsert('ktn_class_schedules', 'class_code', scheduleRowsToUpsert.slice(i, i + 50));
  }

  for (let i = 0; i < staleArenaMatches.length; i += 50) {
    const ids = staleArenaMatches.slice(i, i + 50).map((m) => encodeURIComponent(m.id)).join(',');
    await sbPatch('ktn_arena_matches', `id=in.(${ids})`, { status: 'abandoned' });
  }

  if (queuedPushLogs.length > 0) {
    await sbPatch(
      'ktn_push_delivery_logs',
      `status=eq.QUEUED&queued_at=lt.${encodeURIComponent(cutoff15mIso)}`,
      {
        status: 'FAILED',
        gateway_error: 'STALE_QUEUED_TIMEOUT',
        updated_at: nowIso,
      }
    );
  }

  // Read-after-write verification
  const [postEnrolls, postScheds, postArena, postPush] = await Promise.all([
    sbFetchAll('ktn_class_enrollments', 'class_code,student_code,status'),
    sbFetchAll('ktn_class_schedules', 'class_code'),
    sbFetchAll('ktn_arena_matches', 'id,status,ends_at', 'status=in.(active,waiting_room)'),
    sbFetchAll('ktn_push_delivery_logs', 'id', `status=eq.QUEUED&queued_at=lt.${encodeURIComponent(cutoff15mIso)}`),
  ]);

  const postActiveEnrollKeys = new Set(
    postEnrolls.filter((e) => e.status === 'active').map((e) => `${e.class_code}|${e.student_code}`)
  );
  const missingAfter = enrollmentBackfills.filter(
    (b) => !postActiveEnrollKeys.has(`${b.class_code}|${b.student_code}`)
  ).length;
  const inactiveStillActive = postEnrolls.filter((e) => {
    const cls = classMap.get(String(e.class_code || '').trim().toUpperCase());
    return e.status === 'active' && cls && cls.active === false;
  }).length;
  const staleArenaAfter = postArena.filter((m) => m.ends_at && Date.parse(m.ends_at) < nowMs).length;

  console.log('[Sync] Read-after-write verification:');
  console.log(
    JSON.stringify(
      {
        missingEnrollmentsAfter: missingAfter,
        inactiveClassActiveEnrollmentsAfter: inactiveStillActive,
        ktnClassSchedulesCount: postScheds.length,
        staleArenaMatchesAfter: staleArenaAfter,
        staleQueuedPushAfter: postPush.length,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('[Sync] Fatal error:', err);
  process.exit(1);
});
