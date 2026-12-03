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
  console.error('[Cleanup] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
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
    throw new Error(`UPSERT ${table} failed (${res.status}): ${await res.text()}`);
  }
}

const TEST_CLASS_IDS = new Set(['QA-DEL-CLS-01', 'TEST', 'CTKTN_ HSK 4']);
const ENDED_CLASS_IDS = new Set(['LO6-N01', '1V1-N07']);
const REPLACEMENT_URLS = new Map([
  ['1V1', 'https://voovmeeting.com/p/9280029959?tk=1LdnJ'],
]);
const PRESERVE_HOSTS = ['daymai.vn'];

function isZaloHost(urlStr) {
  try {
    const h = new URL(urlStr).hostname.toLowerCase();
    return h === 'zalo.me' || h.endsWith('.zalo.me') || h === 'zaloapp.com' || h.endsWith('.zaloapp.com') || h === 'zalo.vn' || h.endsWith('.zalo.vn');
  } catch {
    return /zalo\.me|zaloapp\.com|zalo\.vn/i.test(urlStr);
  }
}

function isBrokenVooVDetail(urlStr) {
  return /voovmeeting\.com\/df\/|pmi-detail\.html/i.test(urlStr);
}

function isValidHttpsNonPreservedCheck(urlStr) {
  if (!urlStr) return true;
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'https:') return false;
    if (urlStr.includes('...') || /\s/.test(urlStr)) return false;
    if (isZaloHost(urlStr) || isBrokenVooVDetail(urlStr)) return false;
    return true;
  } catch {
    return false;
  }
}

async function main() {
  console.log(`[Cleanup] Mode: ${applyMode ? 'APPLY (LIVE WRITE)' : 'DRY-RUN (READ ONLY)'}`);
  const nowIso = new Date().toISOString();

  const [classes, schedRows, students, enrollments] = await Promise.all([
    sbFetchAll('ktn_classes', '*'),
    sbFetchAll('ktn_dlp_alerts', '*', 'room_id=eq.CLASS_SCHEDULE_CONFIG'),
    sbFetchAll('ktn_students', 'code,email,name,class_code,enrolled_classes,account_status,deleted_at'),
    sbFetchAll('ktn_class_enrollments', '*'),
  ]);

  const classIdSet = new Set(classes.map((c) => c.id));
  const scheduleUpdates = [];
  const classDeactivations = [];

  for (const cls of classes) {
    if (TEST_CLASS_IDS.has(cls.id) && cls.active !== false) {
      classDeactivations.push({ id: cls.id, name: cls.name, prevActive: cls.active });
    }
  }

  for (const row of schedRows) {
    let cfg;
    try {
      cfg = JSON.parse(row.blocked_content || '{}');
    } catch {
      continue;
    }
    const cc = String(cfg.classCode || cfg.class_code || '').trim();
    if (!cc) continue;

    let changed = false;
    const reasons = [];
    const nextCfg = JSON.parse(JSON.stringify(cfg));
    const curMeet = String(nextCfg.meetingUrl || nextCfg.meeting_url || '').trim();

    if (REPLACEMENT_URLS.has(cc) && curMeet !== REPLACEMENT_URLS.get(cc)) {
      nextCfg.meetingUrl = REPLACEMENT_URLS.get(cc);
      nextCfg.lastMeetingUrl = REPLACEMENT_URLS.get(cc);
      nextCfg.lastMeetingUrlAt = nowIso;
      changed = true;
      reasons.push(`replace_meetingUrl:${curMeet}->${nextCfg.meetingUrl}`);
    } else if (curMeet) {
      const preserved = PRESERVE_HOSTS.some((h) => curMeet.toLowerCase().includes(h));
      if (!preserved && !isValidHttpsNonPreservedCheck(curMeet)) {
        nextCfg.meetingUrl = '';
        if ('meeting_url' in nextCfg) nextCfg.meeting_url = '';
        if (nextCfg.lastMeetingUrl && !isValidHttpsNonPreservedCheck(String(nextCfg.lastMeetingUrl))) {
          nextCfg.lastMeetingUrl = '';
        }
        changed = true;
        reasons.push(`clear_invalid_meetingUrl:${curMeet}`);
      }
    }

    if (cc === 'HSK2-1' && Array.isArray(nextCfg.scheduleSlots)) {
      let slotFixed = false;
      nextCfg.scheduleSlots = nextCfg.scheduleSlots.map((sl) => {
        if (sl && sl.startTime === '08:00' && sl.endTime === '21:30') {
          slotFixed = true;
          return { ...sl, startTime: '20:00' };
        }
        return sl;
      });
      if (slotFixed) {
        changed = true;
        reasons.push('fix_HSK2-1_startTime_08:00->20:00');
      }
    }

    if ((TEST_CLASS_IDS.has(cc) || ENDED_CLASS_IDS.has(cc)) && nextCfg.status !== 'paused') {
      nextCfg.status = 'paused';
      changed = true;
      reasons.push(`pause_schedule:${cc}`);
    }

    if (changed) {
      const prevHist = Array.isArray(nextCfg.history) ? nextCfg.history : [];
      nextCfg.updatedBy = 'script:cleanup_20261202';
      nextCfg.updated_by = 'script:cleanup_20261202';
      nextCfg.updatedAt = nowIso;
      nextCfg.updated_at = nowIso;
      nextCfg.history = [
        {
          updatedBy: 'script:cleanup_20261202',
          updatedByName: 'Hệ thống bảo trì lịch học',
          updatedByRole: 'admin',
          updatedAt: nowIso,
          note: reasons.join('; '),
        },
        ...prevHist.slice(0, 14),
      ];
      scheduleUpdates.push({
        rowId: row.id,
        classCode: cc,
        reasons,
        beforeRow: row,
        nextBlockedContent: JSON.stringify(nextCfg),
      });
    }
  }

  // Backfill missing ktn_class_enrollments
  const activeEnrollKeySet = new Set(
    enrollments
      .filter((e) => e.status === 'active')
      .map((e) => `${String(e.student_email || '').trim().toLowerCase()}|${String(e.class_code || '').trim()}`)
  );
  const existingPkMap = new Map(
    enrollments.map((e) => [`${e.class_code}|${e.student_code}`, e])
  );
  const enrollmentBackfills = [];
  const skippedEnrollments = [];

  for (const s of students) {
    if (s.deleted_at || String(s.account_status || '').toLowerCase() === 'deleted') continue;
    const stuEmail = String(s.email || '').trim().toLowerCase();
    const stuCode = String(s.code || '').trim();
    if (!stuEmail || !stuCode) continue;

    const primaryClass = String(s.class_code || '').trim();
    const allClasses = new Set();
    if (primaryClass) allClasses.add(primaryClass);
    if (Array.isArray(s.enrolled_classes)) {
      for (const ec of s.enrolled_classes) {
        const cleanEc = String(ec || '').trim();
        if (cleanEc) allClasses.add(cleanEc);
      }
    }

    for (const cc of allClasses) {
      if (activeEnrollKeySet.has(`${stuEmail}|${cc}`)) continue;
      if (!classIdSet.has(cc)) {
        skippedEnrollments.push({ stuEmail, stuCode, cc, reason: 'missing_ktn_classes' });
        continue;
      }
      const existingByPk = existingPkMap.get(`${cc}|${stuCode}`);
      if (existingByPk && existingByPk.status !== 'active') {
        skippedEnrollments.push({ stuEmail, stuCode, cc, reason: `existing_status_${existingByPk.status}` });
        continue;
      }
      enrollmentBackfills.push({
        class_code: cc,
        student_code: stuCode,
        student_email: stuEmail,
        role_in_class: 'student',
        is_primary: cc === primaryClass,
        status: 'active',
        updated_by: 'script:cleanup_20261202',
        updated_at: nowIso,
      });
      activeEnrollKeySet.add(`${stuEmail}|${cc}`);
    }
  }

  console.log('[Cleanup] Summary:');
  console.log(`  - Test classes to deactivate (active=false): ${classDeactivations.length}`, classDeactivations.map((c) => c.id));
  console.log(`  - Schedule configs to update: ${scheduleUpdates.length}`);
  for (const su of scheduleUpdates.slice(0, 15)) {
    console.log(`      * ${su.classCode}: ${su.reasons.join(', ')}`);
  }
  if (scheduleUpdates.length > 15) {
    console.log(`      ... (+${scheduleUpdates.length - 15} more)`);
  }
  console.log(`  - Enrollment backfills to upsert: ${enrollmentBackfills.length} (skipped: ${skippedEnrollments.length})`);
  if (skippedEnrollments.length > 0) {
    console.log('      Skipped sample:', skippedEnrollments.slice(0, 10));
  }

  if (!applyMode) {
    console.log('[Cleanup] Dry-run finished. Pass --apply to write changes.');
    return;
  }

  const backupDir = path.join(ROOT_DIR, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = nowIso.replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `cleanup_20261202_${stamp}.json`);
  fs.writeFileSync(
    backupPath,
    JSON.stringify(
      {
        createdAt: nowIso,
        classDeactivations,
        scheduleUpdates: scheduleUpdates.map((u) => ({
          rowId: u.rowId,
          classCode: u.classCode,
          reasons: u.reasons,
          beforeRow: u.beforeRow,
        })),
        enrollmentBackfills,
      },
      null,
      2
    )
  );
  console.log(`[Cleanup] Backup written to ${backupPath}`);

  for (const cls of classDeactivations) {
    await sbPatch('ktn_classes', `id=eq.${encodeURIComponent(cls.id)}`, {
      active: false,
      updated_at: nowIso,
    });
  }

  for (const su of scheduleUpdates) {
    await sbPatch('ktn_dlp_alerts', `id=eq.${encodeURIComponent(su.rowId)}`, {
      blocked_content: su.nextBlockedContent,
    });
  }

  for (let i = 0; i < enrollmentBackfills.length; i += 50) {
    const chunk = enrollmentBackfills.slice(i, i + 50);
    await sbUpsert('ktn_class_enrollments', 'class_code,student_code', chunk);
  }

  // Read-after-write verification
  const [postClasses, postScheds, postStudents, postEnrollments] = await Promise.all([
    sbFetchAll('ktn_classes', 'id,active'),
    sbFetchAll('ktn_dlp_alerts', 'id,blocked_content', 'room_id=eq.CLASS_SCHEDULE_CONFIG'),
    sbFetchAll('ktn_students', 'code,email,class_code,enrolled_classes,account_status,deleted_at'),
    sbFetchAll('ktn_class_enrollments', 'class_code,student_email,status'),
  ]);

  let badUrlsLeft = 0;
  let hsk21Fixed = false;
  let pausedCheck = { testPaused: 0, endedPaused: 0 };
  let daymaiPreserved = 0;
  for (const r of postScheds) {
    const o = JSON.parse(r.blocked_content || '{}');
    const u = String(o.meetingUrl || '').trim();
    if (u.includes('daymai.vn')) daymaiPreserved++;
    if (u && !isValidHttpsNonPreservedCheck(u)) badUrlsLeft++;
    if (o.classCode === 'HSK2-1') {
      hsk21Fixed = Array.isArray(o.scheduleSlots) && o.scheduleSlots.every((sl) => sl.startTime === '20:00');
    }
    if (TEST_CLASS_IDS.has(o.classCode) && o.status === 'paused') pausedCheck.testPaused++;
    if (ENDED_CLASS_IDS.has(o.classCode) && o.status === 'paused') pausedCheck.endedPaused++;
  }

  const postEnrollSet = new Set(
    postEnrollments
      .filter((e) => e.status === 'active')
      .map((e) => `${String(e.student_email || '').trim().toLowerCase()}|${String(e.class_code || '').trim()}`)
  );
  let missingEnrollAfter = 0;
  for (const s of postStudents) {
    if (s.deleted_at || String(s.account_status || '').toLowerCase() === 'deleted') continue;
    const em = String(s.email || '').trim().toLowerCase();
    const ccs = new Set();
    if (s.class_code) ccs.add(String(s.class_code).trim());
    if (Array.isArray(s.enrolled_classes)) s.enrolled_classes.forEach((c) => c && ccs.add(String(c).trim()));
    for (const cc of ccs) {
      if (!postEnrollSet.has(`${em}|${cc}`)) missingEnrollAfter++;
    }
  }
  const activeTestClassesLeft = postClasses.filter((c) => TEST_CLASS_IDS.has(c.id) && c.active !== false).length;
  const activeEndedClassesPreserved = postClasses.filter((c) => ENDED_CLASS_IDS.has(c.id) && c.active === true).length;

  console.log('[Cleanup] Read-after-write verification:');
  console.log(
    JSON.stringify(
      {
        badUrlsLeft,
        daymaiPreserved,
        hsk21Fixed,
        activeTestClassesLeft,
        activeEndedClassesPreserved,
        pausedCheck,
        missingEnrollAfter,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('[Cleanup] Fatal error:', err);
  process.exit(1);
});
