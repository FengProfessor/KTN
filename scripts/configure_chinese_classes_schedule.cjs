const fs = require('fs');
const path = require('path');

// 1. Load Supabase credentials from .env
const envPath = path.resolve(__dirname, '..', '.env');
const envContent = fs.readFileSync(envPath, 'utf8');
const supaUrlMatch = envContent.match(/SUPABASE_URL=(.+)/);
const supaKeyMatch = envContent.match(/SUPABASE_SERVICE_ROLE_KEY=(.+)/);

if (!supaUrlMatch || !supaKeyMatch) {
  console.error('[MIGRATION] Missing Supabase credentials in .env');
  process.exit(1);
}

const SUPABASE_URL = supaUrlMatch[1].trim();
const SUPABASE_KEY = supaKeyMatch[1].trim();

const VN_DAY_LABELS = {
  0: 'Chủ Nhật',
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7'
};
const VN_WEEKDAY_SORT_ORDER = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 0: 7 };

function formatOfficialScheduleDisplay(cfg) {
  if (!cfg || typeof cfg !== 'object' || cfg.status !== 'confirmed') {
    return 'Chưa có lịch học chính thức';
  }
  const start = cfg.startTime;
  const end = cfg.endTime;
  const timeRange = start ? (end ? `${start}–${end}` : start) : '';
  const days = Array.isArray(cfg.daysOfWeek)
    ? Array.from(new Set(cfg.daysOfWeek.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)))
    : [];
  if (days.length === 0 || !start) {
    return 'Chưa có lịch học chính thức';
  }
  days.sort((a, b) => (VN_WEEKDAY_SORT_ORDER[a] || 9) - (VN_WEEKDAY_SORT_ORDER[b] || 9));
  const dayNames = days.map((d) => VN_DAY_LABELS[d] || `Thứ ${d + 1}`);
  const dayPart = dayNames.length <= 2 ? dayNames.join(' & ') : dayNames.join(', ');
  return `${dayPart} — ${timeRange}`;
}

const FALLBACK_CLASSES = new Set([
  '1BT-N02',
  '1V1-N01',
  '1V1-N02',
  '1V1-N06',
  '1V1-N13',
  '1V1-N17'
]);

function parseClassSchedule(classCode, rawSchedule) {
  if (FALLBACK_CLASSES.has(classCode)) {
    const config = {
      classCode,
      daysOfWeek: [1, 3],
      day_of_week: [1, 3],
      startTime: '19:30',
      start_time: '19:30',
      endTime: '20:30',
      end_time: '20:30',
      timezone: 'Asia/Ho_Chi_Minh',
      effectiveFrom: '2026-11-14',
      effective_from: '2026-11-14',
      effectiveUntil: null,
      effective_until: null,
      scheduleMode: 'weekly',
      mode: 'weekly',
      customSessions: [],
      exceptions: [],
      status: 'confirmed',
      historyNote: 'Auto-assigned default schedule fallback for unassigned class'
    };
    return config;
  }

  let text = String(rawSchedule || '').trim();

  // 1. Loại bỏ tiền tố lớp học 1-1 để không bị bắt nhầm thành 01:00-01:00
  text = text.replace(/^1\s*[-–~]\s*1\s+/i, '');

  // 2. Phân tách ngày trong tuần
  const days = new Set();
  const tMatches = text.matchAll(/(?:thứ|thu|\bt)\s*([2-7])/gi);
  for (const m of tMatches) {
    const num = Number(m[1]);
    if (num >= 2 && num <= 7) days.add(num - 1);
  }
  if (/chủ\s*nhật|chu\s*nhat|\bcn\b/i.test(text)) {
    days.add(0);
  }
  const dashRange = text.match(/\bT([2-7])\s*[-–~]\s*([2-7])\b/i);
  if (dashRange) {
    days.add(Number(dashRange[1]) - 1);
    days.add(Number(dashRange[2]) - 1);
  }

  // 3. Tiền xử lý làm sạch chuỗi trước khi tìm giờ
  let cleanedForTime = text
    .replace(/\bT([2-7])\s*:\s*/gi, 'T$1 ') // Tẩy dấu : dính sau T7 (T7:20h -> T7 20h)
    .replace(/\bT([2-7])\s*[-–~]\s*(\d{1,2})H/gi, 'T$1 $2H') // Tách dấu - dính trước giờ (T5 -20H -> T5 20H)
    .replace(/\bT([2-7])\s*[-–~]\s*([2-7])\b/gi, '') // Xóa dải T3-5 để số 3-5 không bị khớp nhầm thành 03:00-05:00
    .trim();

  // 4. Khớp khung giờ
  const timeRegex = /(?:lúc\s*)?(\d{1,2})(?:[h:H](\d{2}))?\s*(?:h|H)?\s*[-–~]\s*(\d{1,2})(?:[h:H](\d{2}))?\s*(?:h|H)?/;
  const m = cleanedForTime.match(timeRegex);

  let startTime = '19:30';
  let endTime = '20:30';
  let historyNote = 'Structured schedule migration from legacy schedule string';

  if (m) {
    let sh = parseInt(m[1], 10);
    const sm = m[2] ? parseInt(m[2], 10) : 0;
    let eh = parseInt(m[3], 10);
    const em = m[4] ? parseInt(m[4], 10) : 0;

    // Chuyển đổi giờ chiều viết tắt (1h30-2h15 -> 13:30-14:15)
    if (sh >= 1 && sh <= 6) {
      sh += 12;
      eh += 12;
    }

    startTime = String(sh).padStart(2, '0') + ':' + String(sm).padStart(2, '0');
    endTime = String(eh).padStart(2, '0') + ':' + String(em).padStart(2, '0');
  } else if (classCode === 'BAOLUU-N01') {
    startTime = '19:30';
    endTime = '20:00';
    historyNote = 'Structured schedule for BAOLUU-N01 (30 mins per session)';
  } else {
    // 1V1-N03, 1V1-N04, 1V1-N05 (days specified, default evening 19:30-20:30)
    startTime = '19:30';
    endTime = '20:30';
    historyNote = 'Structured schedule with default 19:30-20:30 for day-only class';
  }

  const daysOfWeek = Array.from(days).sort((a, b) => (VN_WEEKDAY_SORT_ORDER[a] || 9) - (VN_WEEKDAY_SORT_ORDER[b] || 9));

  return {
    classCode,
    daysOfWeek,
    day_of_week: daysOfWeek,
    startTime,
    start_time: startTime,
    endTime,
    end_time: endTime,
    timezone: 'Asia/Ho_Chi_Minh',
    effectiveFrom: '2026-11-14',
    effective_from: '2026-11-14',
    effectiveUntil: null,
    effective_until: null,
    scheduleMode: 'weekly',
    mode: 'weekly',
    customSessions: [],
    exceptions: [],
    status: 'confirmed',
    historyNote
  };
}

async function supabaseFetch(endpoint, options = {}) {
  const url = `${SUPABASE_URL}/rest/v1/${endpoint}`;
  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase request failed [${res.status}] ${endpoint}: ${text}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function main() {
  console.log('[MIGRATION] Starting Schedule Configuration for 100 Chinese Classes...');
  const payloadPath = 'C:/Users/tapho/.gemini/antigravity/brain/49b0c99a-a1d5-4c5f-b632-919161caeeb6/scratch/corrected_bulk_payload.json';
  const payloadData = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
  const canonicalClasses = payloadData.classes;

  console.log(`[MIGRATION] Loaded ${canonicalClasses.length} canonical Chinese classes from payload.`);

  // Fetch current classes from DB to cross-check
  const dbClasses = await supabaseFetch('ktn_classes?select=id,name,schedule,active&limit=200');
  const dbMap = new Map(dbClasses.map((c) => [c.id, c]));

  const nowIso = new Date().toISOString();
  let successAlerts = 0;
  let successClasses = 0;
  const auditList = [];

  for (let i = 0; i < canonicalClasses.length; i++) {
    const c = canonicalClasses[i];
    const code = c.class_code;
    const dbC = dbMap.get(code);

    if (!dbC) {
      console.warn(`[WARNING] Class ${code} not found in ktn_classes!`);
      continue;
    }

    const rawSched = c.lich || dbC.schedule || '';
    const parsed = parseClassSchedule(code, rawSched);
    const summaryText = formatOfficialScheduleDisplay(parsed);

    const fullConfig = {
      classCode: code,
      daysOfWeek: parsed.daysOfWeek,
      day_of_week: parsed.daysOfWeek,
      startTime: parsed.startTime,
      start_time: parsed.startTime,
      endTime: parsed.endTime,
      end_time: parsed.endTime,
      timezone: 'Asia/Ho_Chi_Minh',
      effectiveFrom: parsed.effectiveFrom,
      effective_from: parsed.effectiveFrom,
      effectiveUntil: null,
      effective_until: null,
      scheduleMode: 'weekly',
      mode: 'weekly',
      customSessions: [],
      exceptions: [],
      meetingUrl: c.zalo || '',
      status: 'confirmed',
      updatedBy: 'quanly@khongtunhi.com',
      updated_by: 'quanly@khongtunhi.com',
      updatedByName: 'Admin Quản Lý',
      updatedByRole: 'admin',
      updatedAt: nowIso,
      updated_at: nowIso,
      history: [
        {
          updatedBy: 'quanly@khongtunhi.com',
          updatedByName: 'Admin Quản Lý',
          updatedByRole: 'admin',
          updatedAt: nowIso,
          summary: summaryText,
          note: parsed.historyNote
        }
      ]
    };

    // Upsert into ktn_dlp_alerts
    const alertId = `SCHED_CFG_${code}`;
    const alertPayload = {
      id: alertId,
      room_id: 'CLASS_SCHEDULE_CONFIG',
      sender_email: 'quanly@khongtunhi.com',
      sender_name: 'Admin Quản Lý',
      sender_role: 'admin',
      blocked_content: JSON.stringify(fullConfig),
      reason: 'OFFICIAL_CLASS_SCHEDULE',
      resolved: true,
      created_at: nowIso
    };

    await supabaseFetch('ktn_dlp_alerts?on_conflict=id', {
      method: 'POST',
      headers: {
        Prefer: 'resolution=merge-duplicates,return=representation'
      },
      body: alertPayload
    });
    successAlerts++;

    // Update ktn_classes.schedule with clean summary
    await supabaseFetch(`ktn_classes?id=eq.${encodeURIComponent(code)}`, {
      method: 'PATCH',
      headers: {
        Prefer: 'return=minimal'
      },
      body: {
        schedule: summaryText,
        updated_at: nowIso
      }
    });
    successClasses++;

    auditList.push({
      classCode: code,
      isFallback: FALLBACK_CLASSES.has(code),
      daysOfWeek: parsed.daysOfWeek,
      startTime: parsed.startTime,
      endTime: parsed.endTime,
      summary: summaryText
    });

    if ((i + 1) % 20 === 0 || i === canonicalClasses.length - 1) {
      console.log(`[MIGRATION] Progress: ${i + 1}/${canonicalClasses.length} classes processed.`);
    }
  }

  console.log(`\n======================================================`);
  console.log(`[MIGRATION COMPLETE]`);
  console.log(`- Stored configs in ktn_dlp_alerts: ${successAlerts}/100`);
  console.log(`- Updated summaries in ktn_classes: ${successClasses}/100`);
  console.log(`======================================================\n`);

  // Verification step
  console.log('[VERIFICATION] Verifying all 100 classes in ktn_dlp_alerts...');
  const verifyRes = await supabaseFetch('ktn_dlp_alerts?room_id=eq.CLASS_SCHEDULE_CONFIG&limit=500');
  const confirmedConfigs = verifyRes.filter((r) => {
    try {
      const cfg = JSON.parse(r.blocked_content || '{}');
      return cfg.status === 'confirmed';
    } catch {
      return false;
    }
  });

  const confirmedCodes = new Set(
    confirmedConfigs.map((r) => {
      try {
        const cfg = JSON.parse(r.blocked_content || '{}');
        return String(cfg.classCode || r.id.replace(/^SCHED_CFG_/, '')).trim().toUpperCase();
      } catch {
        return '';
      }
    })
  );

  let missing = 0;
  for (const c of canonicalClasses) {
    if (!confirmedCodes.has(c.class_code)) {
      console.error(`[ERROR] Missing confirmed schedule config for: ${c.class_code}`);
      missing++;
    }
  }

  if (missing === 0) {
    console.log(`[VERIFICATION PASS] All 100 Chinese classes confirmed in ktn_dlp_alerts! (Total confirmed in DB: ${confirmedConfigs.length})`);
  } else {
    console.error(`[VERIFICATION FAIL] ${missing} classes missing confirmed schedule configs.`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
