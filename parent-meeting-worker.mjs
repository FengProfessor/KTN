import {
  getVnDateParts,
  normalizeClassCode,
  normalizeEmail
} from './worker-shared-utils.mjs';

export const PARENT_MEETING_SETTINGS_ID = 'default';
export const PARENT_MEETING_DLP_ROOM_ID = 'PARENT_MEETING_STATE';
export const PARENT_MEETING_CRON_MARKER_ROOM_ID = 'CLASS_REMINDER_LOG';

export const DEFAULT_GROUP_TEMPLATE =
  '📢 Thông báo kỳ họp phụ huynh — Lớp {ten_lop}\nLớp mình sắp đến mốc Buổi {buoi}/{tong_buoi}, chuẩn bị có buổi họp phụ huynh trao đổi tình hình học tập của các con. Cô giáo sẽ sớm nhắn thời gian và link phòng họp cụ thể ngay trong nhóm. Mong quý phụ huynh sắp xếp thời gian tham gia ạ!';

export const DEFAULT_GROUP_MORNING_TEMPLATE =
  '⏰ Nhắc nhẹ hôm nay — Lớp {ten_lop} đang ở mốc Buổi {buoi}/{tong_buoi} (kỳ họp phụ huynh). Quý phụ huynh và cô giáo lưu ý sắp xếp thời gian theo lịch hẹn trong nhóm ạ!';

export const DEFAULT_TEACHER_TEMPLATE =
  "Lớp {ten_lop} sắp đến kỳ họp phụ huynh (Buổi {buoi}/{tong_buoi}). Cô chủ động chốt giờ họp, gửi link vào nhóm lớp và bấm 'Đã họp' sau khi xong nhé.";

export const PARENT_MEETING_RULE_KEYS = [
  'LO',
  'HSK',
  'VAN_HOA',
  'HSK_MINI',
  'PHON_THE',
  'ONE_PER_WEEK',
  'ONE_ON_ONE',
  'OTHER'
];

export function normalizeVietnameseText(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Phải khớp 100% logic classifyAdminClassTrack trong
 * apps/ktn-web-v2/src/features/admin/components/classTrackFilter.ts
 */
export function classifyParentMeetingTrack(cls = {}) {
  const idUpper = String(cls?.id || cls?.class_code || '').trim().toUpperCase();
  const normName = normalizeVietnameseText(cls?.name || '');

  if (idUpper.startsWith('1BT-')) return 'ONE_PER_WEEK';
  if (idUpper.startsWith('1V1-')) return 'ONE_ON_ONE';
  if (idUpper.startsWith('PHONTHE')) return 'PHON_THE';
  if (idUpper.startsWith('THPT-')) return 'VAN_HOA_THPT';
  if (
    idUpper.startsWith('CT11-') ||
    idUpper.startsWith('TH-') ||
    idUpper.startsWith('NGUVAN') ||
    idUpper.startsWith('TOAN')
  ) {
    return 'VAN_HOA_TH_THCS';
  }
  if (idUpper.startsWith('LOMINI23-')) return 'LO_MINI';
  if (idUpper === 'LO1' || idUpper.startsWith('LO1-')) return 'LO_1';
  if (idUpper.startsWith('LO2-')) {
    return normName.startsWith('lo 3') ? 'LO_3' : 'LO_2';
  }
  if (idUpper.startsWith('LO3-')) return 'LO_3';
  if (idUpper.startsWith('LO4-')) {
    return normName.startsWith('lo 5') ? 'LO_5' : 'LO_4';
  }
  if (idUpper.startsWith('LO5-')) {
    return normName.startsWith('lo 6') ? 'LO_6' : 'LO_5';
  }
  if (idUpper.startsWith('LO6-')) return 'LO_6';
  if (idUpper.startsWith('LO7-')) {
    return normName.includes('hsk') ? 'HSK' : 'LO_7';
  }
  if (
    idUpper.startsWith('HSKMINI-') ||
    idUpper === 'HSK-4-MINI' ||
    idUpper === 'HSK-N22' ||
    idUpper === 'HSK1' ||
    (idUpper.startsWith('HSK') && normName.includes('mini'))
  ) {
    return 'HSK_MINI';
  }
  if (
    idUpper.startsWith('HSK') ||
    idUpper.startsWith('CTKTN_ HSK') ||
    idUpper.startsWith('CTKTN HSK')
  ) {
    return 'HSK';
  }
  return 'OTHER';
}

export function mapTrackIdToRuleKey(trackId) {
  const t = String(trackId || '').trim().toUpperCase();
  if (
    t === 'LO_MINI' ||
    t === 'LO_1' ||
    t === 'LO_2' ||
    t === 'LO_3' ||
    t === 'LO_4' ||
    t === 'LO_5' ||
    t === 'LO_6' ||
    t === 'LO_7' ||
    t === 'LO'
  ) {
    return 'LO';
  }
  if (t === 'HSK') return 'HSK';
  if (t === 'VAN_HOA_TH_THCS' || t === 'VAN_HOA_THPT' || t === 'VAN_HOA') {
    return 'VAN_HOA';
  }
  if (t === 'HSK_MINI') return 'HSK_MINI';
  if (t === 'PHON_THE') return 'PHON_THE';
  if (t === 'ONE_PER_WEEK') return 'ONE_PER_WEEK';
  if (t === 'ONE_ON_ONE') return 'ONE_ON_ONE';
  return 'OTHER';
}

export function parseMilestonesList(raw) {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\s,;]+/)
      : [];
  const nums = new Set();
  for (const item of arr) {
    if (item === '' || item === null || item === undefined) continue;
    const n = Math.floor(Number(item));
    if (Number.isInteger(n) && n >= 1 && n <= 500) {
      nums.add(n);
    }
  }
  return Array.from(nums).sort((a, b) => a - b);
}

export function normalizeHHMM(raw, fallback = '08:00') {
  const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return fallback;
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function parseHHMMToMinutes(hhmm) {
  const clean = normalizeHHMM(hhmm, '08:00');
  const [h, m] = clean.split(':').map(Number);
  return h * 60 + m;
}

export function normalizeYmd(raw) {
  const s = String(raw || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    return '';
  }
  return s;
}

export function diffCalendarDays(fromYmd, toYmd) {
  const a = normalizeYmd(fromYmd);
  const b = normalizeYmd(toYmd);
  if (!a || !b) return null;
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

export function buildDefaultParentMeetingSettings() {
  return {
    rules: {
      LO: {
        ruleKey: 'LO',
        label: 'Các Lộ (Lộ Mini, Lộ 1–7)',
        enabled: true,
        milestones: [13, 23],
        expectedTotalLessons: 25,
        repeatEvery: null,
        repeatOffset: null
      },
      HSK: {
        ruleKey: 'HSK',
        label: 'HSK',
        enabled: true,
        milestones: [10, 19],
        expectedTotalLessons: 20,
        repeatEvery: null,
        repeatOffset: null
      },
      VAN_HOA: {
        ruleKey: 'VAN_HOA',
        label: 'Văn hóa (TH / THCS / THPT)',
        enabled: true,
        milestones: [7, 15, 23],
        expectedTotalLessons: 24,
        repeatEvery: 8,
        repeatOffset: 7
      },
      HSK_MINI: {
        ruleKey: 'HSK_MINI',
        label: 'HSK Mini',
        enabled: false,
        milestones: [],
        expectedTotalLessons: null,
        repeatEvery: null,
        repeatOffset: null
      },
      PHON_THE: {
        ruleKey: 'PHON_THE',
        label: 'Phồn Thể',
        enabled: false,
        milestones: [],
        expectedTotalLessons: null,
        repeatEvery: null,
        repeatOffset: null
      },
      ONE_PER_WEEK: {
        ruleKey: 'ONE_PER_WEEK',
        label: '1 Buổi/Tuần',
        enabled: false,
        milestones: [],
        expectedTotalLessons: null,
        repeatEvery: null,
        repeatOffset: null
      },
      ONE_ON_ONE: {
        ruleKey: 'ONE_ON_ONE',
        label: 'Kèm 1-1',
        enabled: false,
        milestones: [],
        expectedTotalLessons: null,
        repeatEvery: null,
        repeatOffset: null
      },
      OTHER: {
        ruleKey: 'OTHER',
        label: 'Nhóm lớp khác',
        enabled: false,
        milestones: [],
        expectedTotalLessons: null,
        repeatEvery: null,
        repeatOffset: null
      }
    },
    sendTime: '08:00',
    quietStart: '21:00',
    quietEnd: '08:00',
    morningReminderEnabled: true,
    overdueDays: 3,
    groupTemplate: DEFAULT_GROUP_TEMPLATE,
    groupMorningTemplate: DEFAULT_GROUP_MORNING_TEMPLATE,
    teacherTemplate: DEFAULT_TEACHER_TEMPLATE,
    updatedBy: '',
    updatedAt: null
  };
}

function sanitizeRepeatPair(rawEvery, rawOffset) {
  if (rawEvery === null || rawEvery === undefined || rawEvery === '') {
    return { repeatEvery: null, repeatOffset: null };
  }
  const every = Math.floor(Number(rawEvery));
  if (!Number.isInteger(every) || every < 1 || every > 100) {
    return { repeatEvery: null, repeatOffset: null };
  }
  const offsetRaw =
    rawOffset !== null && rawOffset !== undefined && rawOffset !== ''
      ? Math.floor(Number(rawOffset))
      : every;
  const offset = Number.isInteger(offsetRaw) && offsetRaw >= 1 && offsetRaw <= 100 ? offsetRaw : every;
  return { repeatEvery: every, repeatOffset: offset };
}

export function sanitizeParentMeetingSettings(raw = {}) {
  const defaults = buildDefaultParentMeetingSettings();
  const rawRules = raw?.rules && typeof raw.rules === 'object' ? raw.rules : {};
  const rules = {};
  for (const key of PARENT_MEETING_RULE_KEYS) {
    const defRule = defaults.rules[key];
    const inRule = rawRules[key] && typeof rawRules[key] === 'object' ? rawRules[key] : {};
    const { repeatEvery, repeatOffset } = sanitizeRepeatPair(
      inRule.repeatEvery !== undefined ? inRule.repeatEvery : defRule.repeatEvery,
      inRule.repeatOffset !== undefined ? inRule.repeatOffset : defRule.repeatOffset
    );
    const rawExpected =
      inRule.expectedTotalLessons !== undefined
        ? inRule.expectedTotalLessons
        : defRule.expectedTotalLessons;
    const expNum =
      rawExpected !== null && rawExpected !== undefined && rawExpected !== ''
        ? Math.floor(Number(rawExpected))
        : null;
    rules[key] = {
      ruleKey: key,
      label: String(inRule.label || defRule.label).trim() || defRule.label,
      enabled: inRule.enabled !== undefined ? Boolean(inRule.enabled) : defRule.enabled,
      milestones:
        inRule.milestones !== undefined
          ? parseMilestonesList(inRule.milestones)
          : [...defRule.milestones],
      expectedTotalLessons:
        expNum !== null && Number.isInteger(expNum) && expNum >= 1 && expNum <= 500
          ? expNum
          : null,
      repeatEvery,
      repeatOffset
    };
  }
  const rawOverdue = Number(raw?.overdueDays);
  const overdueDays =
    Number.isFinite(rawOverdue) && rawOverdue >= 1 && rawOverdue <= 30
      ? Math.floor(rawOverdue)
      : defaults.overdueDays;

  return {
    rules,
    sendTime: normalizeHHMM(raw?.sendTime, defaults.sendTime),
    quietStart: normalizeHHMM(raw?.quietStart, defaults.quietStart),
    quietEnd: normalizeHHMM(raw?.quietEnd, defaults.quietEnd),
    morningReminderEnabled:
      raw?.morningReminderEnabled !== undefined
        ? Boolean(raw.morningReminderEnabled)
        : defaults.morningReminderEnabled,
    overdueDays,
    groupTemplate:
      typeof raw?.groupTemplate === 'string' && raw.groupTemplate.trim()
        ? raw.groupTemplate.trim()
        : defaults.groupTemplate,
    groupMorningTemplate:
      typeof raw?.groupMorningTemplate === 'string' && raw.groupMorningTemplate.trim()
        ? raw.groupMorningTemplate.trim()
        : defaults.groupMorningTemplate,
    teacherTemplate:
      typeof raw?.teacherTemplate === 'string' && raw.teacherTemplate.trim()
        ? raw.teacherTemplate.trim()
        : defaults.teacherTemplate,
    updatedBy: String(raw?.updatedBy || '').trim(),
    updatedAt: raw?.updatedAt || null
  };
}

export function buildSuggestedClassConfig(cls = {}, settings = buildDefaultParentMeetingSettings()) {
  const classCode = normalizeClassCode(cls?.id || cls?.class_code || '');
  const trackId = classifyParentMeetingTrack(cls);
  const ruleKey = mapTrackIdToRuleKey(trackId);
  const rule = settings?.rules?.[ruleKey] || settings?.rules?.OTHER || buildDefaultParentMeetingSettings().rules.OTHER;
  return {
    classCode,
    enabled: Boolean(rule.enabled),
    reviewStatus: 'pending',
    milestones: parseMilestonesList(rule.milestones),
    repeatEvery: rule.repeatEvery ?? null,
    repeatOffset: rule.repeatOffset ?? null,
    ruleKey,
    trackId,
    approvedBy: '',
    approvedAt: null,
    updatedBy: '',
    updatedAt: null
  };
}

export function sanitizeClassConfigRow(raw = {}, cls = {}, settings = buildDefaultParentMeetingSettings()) {
  const fallback = buildSuggestedClassConfig(cls, settings);
  const classCode = normalizeClassCode(raw?.class_code || raw?.classCode || fallback.classCode);
  const { repeatEvery, repeatOffset } = sanitizeRepeatPair(
    raw?.repeat_every !== undefined ? raw.repeat_every : raw?.repeatEvery,
    raw?.repeat_offset !== undefined ? raw.repeat_offset : raw?.repeatOffset
  );
  const reviewStatus =
    String(raw?.review_status || raw?.reviewStatus || 'pending').trim().toLowerCase() === 'approved'
      ? 'approved'
      : 'pending';
  return {
    classCode,
    enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : fallback.enabled,
    reviewStatus,
    milestones:
      raw?.milestones !== undefined ? parseMilestonesList(raw.milestones) : fallback.milestones,
    repeatEvery,
    repeatOffset,
    ruleKey: String(raw?.rule_key || raw?.ruleKey || fallback.ruleKey).trim() || fallback.ruleKey,
    trackId: fallback.trackId,
    approvedBy: String(raw?.approved_by || raw?.approvedBy || '').trim(),
    approvedAt: raw?.approved_at || raw?.approvedAt || null,
    updatedBy: String(raw?.updated_by || raw?.updatedBy || '').trim(),
    updatedAt: raw?.updated_at || raw?.updatedAt || null
  };
}

export function expandMilestonesUpTo(cfg = {}, maxSession = 30) {
  const limit = Math.max(1, Math.min(500, Math.floor(Number(maxSession) || 30)));
  const base = parseMilestonesList(cfg?.milestones);
  const set = new Set(base);
  const every = cfg?.repeatEvery ? Math.floor(Number(cfg.repeatEvery)) : 0;
  const offset = cfg?.repeatOffset ? Math.floor(Number(cfg.repeatOffset)) : every;
  if (every >= 1 && offset >= 1) {
    const startAfter = base.length > 0 ? base[base.length - 1] : 0;
    for (let m = offset; m <= limit; m += every) {
      if (m >= 1 && m > startAfter) {
        set.add(m);
      }
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function isMilestoneSession(cfg = {}, sessionNum) {
  const s = Math.floor(Number(sessionNum));
  if (!Number.isInteger(s) || s < 1 || s > 500) return false;
  const base = parseMilestonesList(cfg?.milestones);
  if (base.includes(s)) return true;
  const every = cfg?.repeatEvery ? Math.floor(Number(cfg.repeatEvery)) : 0;
  const offset = cfg?.repeatOffset ? Math.floor(Number(cfg.repeatOffset)) : every;
  if (every >= 1 && offset >= 1 && s >= offset) {
    const maxFixed = base.length > 0 ? base[base.length - 1] : 0;
    if (s > maxFixed && (s - offset) % every === 0) {
      return true;
    }
  }
  return false;
}

/**
 * Trả về `null` nếu đang ở khung giờ được phép gửi (gửi ngay).
 * Ngược lại trả về epochMs (UTC) ứng với thời điểm `sendTime` (giờ VN) kế tiếp.
 */
export function computeNextSendEpochMs(nowMs = Date.now(), settings = buildDefaultParentMeetingSettings()) {
  const vn = getVnDateParts(nowMs);
  const curMin = vn.hours * 60 + vn.minutes;
  const qStartMin = parseHHMMToMinutes(settings?.quietStart || '21:00');
  const qEndMin = parseHHMMToMinutes(settings?.quietEnd || '08:00');
  const sendTime = normalizeHHMM(settings?.sendTime || '08:00', '08:00');
  const sendMin = parseHHMMToMinutes(sendTime);

  let inQuiet = false;
  if (qStartMin > qEndMin) {
    inQuiet = curMin >= qStartMin || curMin < qEndMin;
  } else if (qStartMin < qEndMin) {
    inQuiet = curMin >= qStartMin && curMin < qEndMin;
  }
  if (!inQuiet) return null;

  const [sendHour, sendMinute] = sendTime.split(':').map(Number);
  const needsTomorrow = sendMin <= curMin;
  const baseVnDateUtc = Date.UTC(vn.year, vn.month - 1, vn.day + (needsTomorrow ? 1 : 0), sendHour - 7, sendMinute, 0, 0);
  return baseVnDateUtc;
}

export function renderParentMeetingTemplate(template, vars = {}) {
  const totalStr =
    vars.totalLessons !== null && vars.totalLessons !== undefined && Number(vars.totalLessons) > 0
      ? String(Number(vars.totalLessons))
      : '';
  let text = String(template || '');
  if (!totalStr) {
    text = text.replace(/\{buoi\}\s*\/\s*\{tong_buoi\}/gi, '{buoi}');
  }
  const replacements = {
    '{ten_lop}': String(vars.className || vars.classCode || '').trim(),
    '{ma_lop}': String(vars.classCode || '').trim(),
    '{buoi}': String(vars.sessionNum ?? '').trim(),
    '{tong_buoi}': totalStr || '—',
    '{giao_vien}': String(vars.teacherName || 'Giáo viên').trim()
  };
  for (const [token, val] of Object.entries(replacements)) {
    text = text.split(token).join(val);
  }
  return text.trim();
}

function sanitizeEventRow(raw = {}) {
  const classCode = normalizeClassCode(raw?.class_code || raw?.classCode || '');
  const milestoneSession = Math.max(1, Math.floor(Number(raw?.milestone_session ?? raw?.milestoneSession ?? 1)));
  return {
    id: String(raw?.id || `PM_${classCode}_B${milestoneSession}`),
    classCode,
    milestoneSession,
    status: ['due', 'completed', 'skipped'].includes(String(raw?.status || '').toLowerCase())
      ? String(raw.status).toLowerCase()
      : 'due',
    phase1Status: ['pending', 'queued', 'sent', 'skipped'].includes(
      String(raw?.phase1_status ?? raw?.phase1Status ?? '').toLowerCase()
    )
      ? String(raw.phase1_status ?? raw.phase1Status).toLowerCase()
      : 'pending',
    phase1ScheduledFor: raw?.phase1_scheduled_for ?? raw?.phase1ScheduledFor ?? null,
    phase1SentAt: raw?.phase1_sent_at ?? raw?.phase1SentAt ?? null,
    phase2SentAt: raw?.phase2_sent_at ?? raw?.phase2SentAt ?? null,
    lastRemindedAt: raw?.last_reminded_at ?? raw?.lastRemindedAt ?? null,
    teacherNudgeCount: Math.max(0, Number(raw?.teacher_nudge_count ?? raw?.teacherNudgeCount ?? 0) || 0),
    lastTeacherNudgeAt: raw?.last_teacher_nudge_at ?? raw?.lastTeacherNudgeAt ?? null,
    heldDate: raw?.held_date ?? raw?.heldDate ?? null,
    proofImageUrl: String(raw?.proof_image_url ?? raw?.proofImageUrl ?? ''),
    recordingUrl: String(raw?.recording_url ?? raw?.recordingUrl ?? ''),
    note: String(raw?.note ?? ''),
    completedByEmail: String(raw?.completed_by_email ?? raw?.completedByEmail ?? ''),
    completedByName: String(raw?.completed_by_name ?? raw?.completedByName ?? ''),
    completedByRole: String(raw?.completed_by_role ?? raw?.completedByRole ?? ''),
    completedAt: raw?.completed_at ?? raw?.completedAt ?? null,
    triggeredBy: String(raw?.triggered_by ?? raw?.triggeredBy ?? ''),
    createdAt: raw?.created_at ?? raw?.createdAt ?? null,
    updatedAt: raw?.updated_at ?? raw?.updatedAt ?? null
  };
}

export function computeClassParentMeetingSummary(
  cls = {},
  savedConfig = null,
  events = [],
  settings = buildDefaultParentMeetingSettings(),
  todayYmd = getVnDateParts(Date.now()).dateStr
) {
  const classCode = normalizeClassCode(cls?.id || cls?.class_code || '');
  const currentLesson = Math.max(0, Math.floor(Number(cls?.current_lesson ?? cls?.currentLesson ?? 0) || 0));
  const rawTotal = cls?.total_lessons ?? cls?.totalLessons;
  const totalLessons =
    rawTotal !== null && rawTotal !== undefined && Number(rawTotal) > 0
      ? Math.floor(Number(rawTotal))
      : null;

  const trackId = classifyParentMeetingTrack(cls);
  const ruleKey = mapTrackIdToRuleKey(trackId);
  const rule = settings?.rules?.[ruleKey] || settings?.rules?.OTHER;

  const config = savedConfig
    ? sanitizeClassConfigRow(savedConfig, cls, settings)
    : buildSuggestedClassConfig(cls, settings);

  const horizon = Math.max(totalLessons || 0, currentLesson + 12, 32);
  const expandedMilestones = expandMilestonesUpTo(config, horizon);
  const maxShown =
    totalLessons && !config.repeatEvery
      ? expandedMilestones.filter((m) => m <= totalLessons)
      : totalLessons && config.repeatEvery
        ? expandedMilestones.filter((m) => m <= Math.max(totalLessons, currentLesson + 8))
        : expandedMilestones;

  const cleanEvents = (Array.isArray(events) ? events : [])
    .map(sanitizeEventRow)
    .filter((e) => e.classCode === classCode)
    .sort((a, b) => a.milestoneSession - b.milestoneSession);

  const eventByMilestone = new Map();
  for (const ev of cleanEvents) {
    eventByMilestone.set(ev.milestoneSession, ev);
  }

  const overdueDays = Math.max(1, Number(settings?.overdueDays || 3));
  const dueEvents = cleanEvents.filter((e) => e.status === 'due');
  const completedEvents = cleanEvents.filter((e) => e.status === 'completed');

  let activeDueEvent = null;
  let isOverdue = false;
  for (const ev of dueEvents) {
    const refIso = ev.lastRemindedAt || ev.phase1SentAt || ev.createdAt;
    const refYmd = refIso ? getVnDateParts(refIso).dateStr : '';
    const daysElapsed = refYmd ? diffCalendarDays(refYmd, todayYmd) : null;
    const pastCurrent = currentLesson > ev.milestoneSession;
    const evOverdue = (daysElapsed !== null && daysElapsed >= overdueDays) || pastCurrent;
    if (evOverdue) isOverdue = true;
    if (!activeDueEvent || ev.milestoneSession > activeDueEvent.milestoneSession) {
      activeDueEvent = ev;
    }
  }

  const exactMilestoneSession =
    config.enabled && isMilestoneSession(config, currentLesson) ? currentLesson : null;
  const upcomingMilestones = maxShown.filter((m) => m > currentLesson);
  const nextMilestone = upcomingMilestones.length > 0 ? upcomingMilestones[0] : null;
  const pastMilestones = maxShown.filter((m) => m < currentLesson);

  const expectedTotal = rule?.expectedTotalLessons ?? null;
  const totalLessonsMismatch = Boolean(
    config.enabled &&
      expectedTotal &&
      totalLessons &&
      totalLessons !== expectedTotal &&
      !config.repeatEvery
  );

  let statusKey = 'upcoming';
  if (config.reviewStatus !== 'approved') {
    statusKey = 'pending_review';
  } else if (!config.enabled) {
    statusKey = 'disabled';
  } else if (dueEvents.length > 0) {
    statusKey = isOverdue ? 'overdue' : 'due';
  } else if (maxShown.length === 0) {
    statusKey = 'no_milestones';
  } else if (upcomingMilestones.length === 0 && completedEvents.length > 0) {
    statusKey = 'completed_all';
  } else {
    statusKey = 'upcoming';
  }

  const lastCompleted = completedEvents.length > 0 ? completedEvents[completedEvents.length - 1] : null;
  const latestReminded = cleanEvents
    .map((e) => e.lastRemindedAt || e.phase1SentAt)
    .filter(Boolean)
    .sort()
    .pop() || null;

  return {
    classCode,
    className: String(cls?.name || classCode),
    trackId,
    ruleKey,
    currentLesson,
    totalLessons,
    expectedTotalLessons: expectedTotal,
    totalLessonsMismatch,
    config,
    isPendingReview: config.reviewStatus !== 'approved',
    statusKey,
    exactMilestoneSession,
    isExactMilestoneNow: Boolean(exactMilestoneSession && !eventByMilestone.has(exactMilestoneSession)),
    activeDueEvent,
    dueCount: dueEvents.length,
    completedCount: completedEvents.length,
    totalPlannedMilestones: maxShown.length,
    nextMilestone,
    pastMilestones,
    upcomingMilestones,
    plannedMilestones: maxShown,
    lastHeldDate: lastCompleted?.heldDate || null,
    lastProofImageUrl: lastCompleted?.proofImageUrl || '',
    lastRemindedAt: latestReminded,
    events: cleanEvents
  };
}

// ============================================================================
// Tầng lưu trữ zero-downtime (3 bảng Supabase mới + fallback ktn_dlp_alerts)
// ============================================================================

function isMissingTableRes(res) {
  if (!res || res.ok) return false;
  if (res.status === 404) return true;
  const txt = String(res.errorText || '').toLowerCase();
  return (
    txt.includes('pgrst205') ||
    txt.includes('42p01') ||
    txt.includes('does not exist') ||
    txt.includes('could not find the table')
  );
}

function isTableDown(env, deps, tableName) {
  return typeof deps?.isSupabaseTableUnavailable === 'function'
    ? deps.isSupabaseTableUnavailable(env, tableName)
    : false;
}

function markTableDown(env, deps, tableName) {
  if (typeof deps?.markSupabaseTableUnavailable === 'function') {
    deps.markSupabaseTableUnavailable(env, tableName);
  }
}

async function fetchAllDlpFallbackRows(env, deps, prefix) {
  const query = `ktn_dlp_alerts?room_id=eq.${PARENT_MEETING_DLP_ROOM_ID}&id=like.${encodeURIComponent(prefix + '*')}&select=id,blocked_content,created_at&limit=2000`;
  const res = await deps.supabaseRequest(env, query).catch(() => ({ ok: false, data: [] }));
  const out = [];
  if (res?.ok && Array.isArray(res.data)) {
    for (const row of res.data) {
      try {
        const parsed = JSON.parse(row.blocked_content || '{}');
        if (parsed && typeof parsed === 'object') {
          out.push(parsed);
        }
      } catch {
        // ignore corrupt row
      }
    }
  }
  return out;
}

async function upsertDlpFallbackRow(env, deps, id, senderEmail, classCode, reason, payloadObj, nowIso) {
  return deps.supabaseRequest(env, 'ktn_dlp_alerts?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: {
      id,
      room_id: PARENT_MEETING_DLP_ROOM_ID,
      sender_email: normalizeEmail(senderEmail || 'system@khongtunhi.com') || 'system@khongtunhi.com',
      sender_name: String(classCode || 'PARENT_MEETING').slice(0, 120),
      sender_role: 'system',
      blocked_content: JSON.stringify(payloadObj),
      reason,
      resolved: true,
      created_at: nowIso
    }
  });
}

async function loadParentMeetingSettings(env, deps) {
  if (!isTableDown(env, deps, 'ktn_parent_meeting_settings')) {
    const res = await deps.supabaseRequest(
      env,
      `ktn_parent_meeting_settings?id=eq.${PARENT_MEETING_SETTINGS_ID}&select=id,config,updated_by,updated_at&limit=1`
    ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));

    if (res?.ok) {
      const row = Array.isArray(res.data) ? res.data[0] : null;
      if (row && row.config) {
        return sanitizeParentMeetingSettings({
          ...row.config,
          updatedBy: row.updated_by || row.config.updatedBy || '',
          updatedAt: row.updated_at || row.config.updatedAt || null
        });
      }
      return buildDefaultParentMeetingSettings();
    }
    if (isMissingTableRes(res)) {
      markTableDown(env, deps, 'ktn_parent_meeting_settings');
    }
  }

  const fbRes = await deps.supabaseRequest(
    env,
    `ktn_dlp_alerts?room_id=eq.${PARENT_MEETING_DLP_ROOM_ID}&id=eq.${encodeURIComponent(`PM_SETTINGS_${PARENT_MEETING_SETTINGS_ID}`)}&select=blocked_content&limit=1`
  ).catch(() => ({ ok: false, data: [] }));
  const row = fbRes?.ok && Array.isArray(fbRes.data) ? fbRes.data[0] : null;
  if (row?.blocked_content) {
    try {
      return sanitizeParentMeetingSettings(JSON.parse(row.blocked_content));
    } catch {
      // ignore
    }
  }
  return buildDefaultParentMeetingSettings();
}

async function saveParentMeetingSettings(env, deps, input, actor) {
  const nowIso = new Date().toISOString();
  const nextSettings = sanitizeParentMeetingSettings({
    ...input,
    updatedBy: actor?.email || 'admin@khongtunhi.com',
    updatedAt: nowIso
  });

  if (!isTableDown(env, deps, 'ktn_parent_meeting_settings')) {
    const res = await deps.supabaseRequest(env, 'ktn_parent_meeting_settings?on_conflict=id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        id: PARENT_MEETING_SETTINGS_ID,
        config: nextSettings,
        updated_by: nextSettings.updatedBy,
        updated_at: nowIso
      }
    }).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
    if (res?.ok) return { ok: true, settings: nextSettings };
    if (isMissingTableRes(res)) {
      markTableDown(env, deps, 'ktn_parent_meeting_settings');
    } else {
      return { ok: false, error: res?.errorText || 'SETTINGS_SAVE_FAILED' };
    }
  }

  const fbRes = await upsertDlpFallbackRow(
    env,
    deps,
    `PM_SETTINGS_${PARENT_MEETING_SETTINGS_ID}`,
    nextSettings.updatedBy,
    'SETTINGS',
    'PARENT_MEETING_SETTINGS',
    nextSettings,
    nowIso
  ).catch(() => ({ ok: false }));
  return fbRes?.ok
    ? { ok: true, settings: nextSettings }
    : { ok: false, error: 'SETTINGS_SAVE_FAILED' };
}

async function loadClassConfigsMap(env, deps, classCodes = null) {
  const map = new Map();
  if (!isTableDown(env, deps, 'ktn_parent_meeting_class_configs')) {
    let res;
    if (Array.isArray(classCodes)) {
      const clean = Array.from(new Set(classCodes.map(normalizeClassCode).filter(Boolean)));
      if (clean.length === 0) return map;
      if (clean.length === 1) {
        res = await deps.supabaseRequest(
          env,
          `ktn_parent_meeting_class_configs?class_code=eq.${encodeURIComponent(clean[0])}&limit=1`
        ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
      } else {
        res = await deps.supabaseRequest(
          env,
          `ktn_parent_meeting_class_configs?class_code=in.(${clean.map((c) => encodeURIComponent(c)).join(',')})&limit=${clean.length}`
        ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
      }
    } else {
      res = await deps.supabaseRequest(
        env,
        'ktn_parent_meeting_class_configs?limit=2000'
      ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
    }

    if (res?.ok && Array.isArray(res.data)) {
      for (const row of res.data) {
        const cc = normalizeClassCode(row?.class_code || row?.classCode);
        if (cc) map.set(cc, row);
      }
      return map;
    }
    if (isMissingTableRes(res)) {
      markTableDown(env, deps, 'ktn_parent_meeting_class_configs');
    }
  }

  const fbRows = await fetchAllDlpFallbackRows(env, deps, 'PM_CFG_');
  const filterSet = Array.isArray(classCodes) ? new Set(classCodes.map(normalizeClassCode)) : null;
  for (const row of fbRows) {
    const cc = normalizeClassCode(row?.class_code || row?.classCode);
    if (!cc) continue;
    if (filterSet && !filterSet.has(cc)) continue;
    map.set(cc, row);
  }
  return map;
}

async function saveClassConfigRecord(env, deps, configRow) {
  const nowIso = new Date().toISOString();
  const cc = normalizeClassCode(configRow.classCode);
  const dbRow = {
    class_code: cc,
    enabled: Boolean(configRow.enabled),
    review_status: configRow.reviewStatus === 'approved' ? 'approved' : 'pending',
    milestones: parseMilestonesList(configRow.milestones),
    repeat_every: configRow.repeatEvery ?? null,
    repeat_offset: configRow.repeatOffset ?? null,
    rule_key: String(configRow.ruleKey || ''),
    approved_by: String(configRow.approvedBy || ''),
    approved_at: configRow.approvedAt || null,
    updated_by: String(configRow.updatedBy || ''),
    updated_at: nowIso
  };

  if (!isTableDown(env, deps, 'ktn_parent_meeting_class_configs')) {
    const res = await deps.supabaseRequest(
      env,
      'ktn_parent_meeting_class_configs?on_conflict=class_code',
      {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: dbRow
      }
    ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
    if (res?.ok) return { ok: true, row: dbRow };
    if (isMissingTableRes(res)) {
      markTableDown(env, deps, 'ktn_parent_meeting_class_configs');
    } else {
      return { ok: false, error: res?.errorText || 'CLASS_CONFIG_SAVE_FAILED' };
    }
  }

  const fbRes = await upsertDlpFallbackRow(
    env,
    deps,
    `PM_CFG_${cc}`,
    dbRow.updated_by,
    cc,
    'PARENT_MEETING_CLASS_CONFIG',
    dbRow,
    nowIso
  ).catch(() => ({ ok: false }));
  return fbRes?.ok ? { ok: true, row: dbRow } : { ok: false, error: 'CLASS_CONFIG_SAVE_FAILED' };
}

async function loadParentMeetingEventsMap(env, deps, classCodes = null) {
  const byClass = new Map();
  const pushRow = (raw) => {
    const ev = sanitizeEventRow(raw);
    if (!ev.classCode) return;
    if (!byClass.has(ev.classCode)) byClass.set(ev.classCode, []);
    byClass.get(ev.classCode).push(ev);
  };

  if (!isTableDown(env, deps, 'ktn_parent_meeting_events')) {
    let res;
    if (Array.isArray(classCodes)) {
      const clean = Array.from(new Set(classCodes.map(normalizeClassCode).filter(Boolean)));
      if (clean.length === 0) return byClass;
      if (clean.length === 1) {
        res = await deps.supabaseRequest(
          env,
          `ktn_parent_meeting_events?class_code=eq.${encodeURIComponent(clean[0])}&order=milestone_session.asc&limit=500`
        ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
      } else {
        res = await deps.supabaseRequest(
          env,
          `ktn_parent_meeting_events?class_code=in.(${clean.map((c) => encodeURIComponent(c)).join(',')})&order=milestone_session.asc&limit=5000`
        ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
      }
    } else {
      res = await deps.supabaseRequest(
        env,
        'ktn_parent_meeting_events?order=milestone_session.asc&limit=5000'
      ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
    }

    if (res?.ok && Array.isArray(res.data)) {
      for (const row of res.data) pushRow(row);
      return byClass;
    }
    if (isMissingTableRes(res)) {
      markTableDown(env, deps, 'ktn_parent_meeting_events');
    }
  }

  const fbRows = await fetchAllDlpFallbackRows(env, deps, 'PM_EVT_');
  const filterSet = Array.isArray(classCodes) ? new Set(classCodes.map(normalizeClassCode)) : null;
  for (const row of fbRows) {
    const cc = normalizeClassCode(row?.class_code || row?.classCode);
    if (!cc) continue;
    if (filterSet && !filterSet.has(cc)) continue;
    pushRow(row);
  }
  return byClass;
}

async function loadQueuedPhase1Events(env, deps, nowIso) {
  if (!isTableDown(env, deps, 'ktn_parent_meeting_events')) {
    const res = await deps.supabaseRequest(
      env,
      `ktn_parent_meeting_events?phase1_status=eq.queued&status=eq.due&phase1_scheduled_for=lte.${encodeURIComponent(nowIso)}&order=phase1_scheduled_for.asc&limit=30`
    ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
    if (res?.ok && Array.isArray(res.data)) {
      return res.data.map(sanitizeEventRow);
    }
    if (isMissingTableRes(res)) {
      markTableDown(env, deps, 'ktn_parent_meeting_events');
    }
  }

  const fbRows = await fetchAllDlpFallbackRows(env, deps, 'PM_EVT_');
  const nowMs = Date.parse(nowIso);
  return fbRows
    .map(sanitizeEventRow)
    .filter(
      (ev) =>
        ev.phase1Status === 'queued' &&
        ev.status === 'due' &&
        ev.phase1ScheduledFor &&
        Date.parse(ev.phase1ScheduledFor) <= nowMs
    );
}

async function upsertParentMeetingEvent(env, deps, evInput) {
  const nowIso = new Date().toISOString();
  const classCode = normalizeClassCode(evInput.classCode || evInput.class_code);
  const milestoneSession = Math.max(1, Math.floor(Number(evInput.milestoneSession ?? evInput.milestone_session)));
  const id = String(evInput.id || `PM_${classCode}_B${milestoneSession}`);
  const dbRow = {
    id,
    class_code: classCode,
    milestone_session: milestoneSession,
    status: evInput.status || 'due',
    phase1_status: evInput.phase1Status ?? evInput.phase1_status ?? 'pending',
    phase1_scheduled_for: evInput.phase1ScheduledFor ?? evInput.phase1_scheduled_for ?? null,
    phase1_sent_at: evInput.phase1SentAt ?? evInput.phase1_sent_at ?? null,
    phase2_sent_at: evInput.phase2SentAt ?? evInput.phase2_sent_at ?? null,
    last_reminded_at: evInput.lastRemindedAt ?? evInput.last_reminded_at ?? null,
    teacher_nudge_count: Number(evInput.teacherNudgeCount ?? evInput.teacher_nudge_count ?? 0) || 0,
    last_teacher_nudge_at: evInput.lastTeacherNudgeAt ?? evInput.last_teacher_nudge_at ?? null,
    held_date: evInput.heldDate ?? evInput.held_date ?? null,
    proof_image_url: String(evInput.proofImageUrl ?? evInput.proof_image_url ?? ''),
    recording_url: String(evInput.recordingUrl ?? evInput.recording_url ?? ''),
    note: String(evInput.note ?? ''),
    completed_by_email: String(evInput.completedByEmail ?? evInput.completed_by_email ?? ''),
    completed_by_name: String(evInput.completedByName ?? evInput.completed_by_name ?? ''),
    completed_by_role: String(evInput.completedByRole ?? evInput.completed_by_role ?? ''),
    completed_at: evInput.completedAt ?? evInput.completed_at ?? null,
    triggered_by: String(evInput.triggeredBy ?? evInput.triggered_by ?? ''),
    created_at: evInput.createdAt ?? evInput.created_at ?? nowIso,
    updated_at: nowIso
  };

  if (!isTableDown(env, deps, 'ktn_parent_meeting_events')) {
    const res = await deps.supabaseRequest(env, 'ktn_parent_meeting_events?on_conflict=id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: dbRow
    }).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
    if (res?.ok) return { ok: true, event: sanitizeEventRow(dbRow) };
    if (isMissingTableRes(res)) {
      markTableDown(env, deps, 'ktn_parent_meeting_events');
    } else {
      return { ok: false, error: res?.errorText || 'EVENT_SAVE_FAILED' };
    }
  }

  const fbRes = await upsertDlpFallbackRow(
    env,
    deps,
    `PM_EVT_${classCode}_B${milestoneSession}`,
    dbRow.completed_by_email || 'system@khongtunhi.com',
    classCode,
    'PARENT_MEETING_EVENT',
    dbRow,
    nowIso
  ).catch(() => ({ ok: false }));
  return fbRes?.ok
    ? { ok: true, event: sanitizeEventRow(dbRow) }
    : { ok: false, error: 'EVENT_SAVE_FAILED' };
}

// ============================================================================
// Tải danh sách lớp, học viên và giáo viên (tái sử dụng bộ lọc chuẩn KTN)
// ============================================================================

async function loadRosterContext(env, deps, scopedClassCodes = null) {
  const normEm = typeof deps?.normalizeEmail === 'function' ? deps.normalizeEmail : normalizeEmail;
  const chunkFn = typeof deps?.chunkArray === 'function' ? deps.chunkArray : (arr, sz) => {
    const out = [];
    for (let i = 0; i < arr.length; i += sz) out.push(arr.slice(i, i + sz));
    return out;
  };

  let clsPromise;
  if (Array.isArray(scopedClassCodes)) {
    const clean = Array.from(new Set(scopedClassCodes.map(normalizeClassCode).filter(Boolean)));
    if (clean.length === 0) {
      return { classes: [], studentsByClass: new Map(), teachersByClass: new Map(), teacherByEmail: new Map(), teacherByCode: new Map() };
    }
    const batches = chunkFn(clean, 50);
    clsPromise = Promise.all(
      batches.map((b) =>
        deps.supabaseRequest(
          env,
          `ktn_classes?active=eq.true&id=in.(${b.map((c) => encodeURIComponent(c)).join(',')})&select=id,name,teacher_code,teacher_email,schedule,total_lessons,current_lesson,active&order=created_at.asc,id.asc`
        ).catch(() => ({ ok: false, data: [] }))
      )
    ).then((resList) => {
      const merged = [];
      for (const r of resList) {
        if (r?.ok && Array.isArray(r.data)) merged.push(...r.data);
      }
      return { ok: true, data: merged };
    });
  } else {
    clsPromise = deps.supabaseRequest(
      env,
      'ktn_classes?active=eq.true&select=id,name,teacher_code,teacher_email,schedule,total_lessons,current_lesson,active&order=created_at.asc,id.asc&limit=2000'
    ).catch(() => ({ ok: false, data: [] }));
  }

  const fetchStudents = async () => {
    if (typeof deps?.fetchAllKtnStudents !== 'function') return { ok: false, data: [] };
    const r1 = await deps.fetchAllKtnStudents(env, 'email,code,class_code,aliases,account_status,enrolled_classes').catch(() => ({ ok: false, status: 500, data: [] }));
    if (r1 && !r1.ok && r1.status === 400) {
      return deps.fetchAllKtnStudents(env, 'email,code,class_code,aliases').catch(() => ({ ok: false, data: [] }));
    }
    return r1;
  };

  const fetchTeachers = async () => {
    const r1 = await deps.supabaseRequest(env, 'ktn_teachers?select=code,email,name,active,aliases,assigned_classes&limit=1000').catch(() => ({ ok: false, status: 500, data: [] }));
    if (r1 && !r1.ok && r1.status === 400) {
      return deps.supabaseRequest(env, 'ktn_teachers?select=code,email,name,active,aliases&limit=1000').catch(() => ({ ok: false, data: [] }));
    }
    return r1;
  };

  const [clsRes, stuRes, teaRes, lifeMap] = await Promise.all([
    clsPromise,
    fetchStudents(),
    fetchTeachers(),
    typeof deps?.loadAllStudentLifecycleStates === 'function'
      ? deps.loadAllStudentLifecycleStates(env).catch(() => new Map())
      : Promise.resolve(new Map())
  ]);

  const classes = clsRes?.ok && Array.isArray(clsRes.data) ? clsRes.data : [];
  const allStudents = stuRes?.ok && Array.isArray(stuRes.data) ? stuRes.data : [];
  const allTeachers = teaRes?.ok && Array.isArray(teaRes.data) ? teaRes.data : [];

  const studentsByClass = new Map();
  for (const s of allStudents) {
    const em = normEm(s?.email || '');
    if (!em) continue;
    const lifeStatus = String(lifeMap.get(em)?.status || s?.account_status || s?.status || 'active').toLowerCase();
    if (['deleted', 'suspended', 'archived', 'dropped', 'locked'].includes(lifeStatus)) continue;
    const enrolled = typeof deps?.extractStudentEnrolledClasses === 'function'
      ? deps.extractStudentEnrolledClasses(s)
      : [normalizeClassCode(s?.class_code || '')].filter(Boolean);
    for (const cCode of enrolled) {
      if (!studentsByClass.has(cCode)) studentsByClass.set(cCode, new Set());
      studentsByClass.get(cCode).add(em);
    }
  }

  const inactiveTeacherEmails = new Set();
  const teacherByEmail = new Map();
  const teacherByCode = new Map();
  const teachersByClass = new Map();
  for (const t of allTeachers) {
    const tEm = normEm(t?.email || '');
    const tCode = String(t?.code || '').trim().toUpperCase();
    if (t?.active === false) {
      if (tEm) inactiveTeacherEmails.add(tEm);
      continue;
    }
    if (tEm) teacherByEmail.set(tEm, t);
    if (tCode) teacherByCode.set(tCode, t);
    if (tEm && typeof deps?.extractTeacherMetaFromRow === 'function') {
      const meta = deps.extractTeacherMetaFromRow(t);
      for (const ac of meta.assignedClasses || []) {
        const cleanAc = normalizeClassCode(ac);
        if (!cleanAc) continue;
        if (!teachersByClass.has(cleanAc)) teachersByClass.set(cleanAc, new Set());
        teachersByClass.get(cleanAc).add(tEm);
      }
    }
  }

  return {
    classes,
    studentsByClass,
    teachersByClass,
    teacherByEmail,
    teacherByCode,
    inactiveTeacherEmails
  };
}

function resolveClassRecipients(cls, roster) {
  const classCode = normalizeClassCode(cls?.id || '');
  const studentEmails = Array.from(roster.studentsByClass.get(classCode) || []);
  const teacherEmailsSet = new Set();
  const clsOwnerEmail = normalizeEmail(cls?.teacher_email || '');
  const clsOwnerCode = String(cls?.teacher_code || '').trim().toUpperCase();

  if (clsOwnerEmail && !roster.inactiveTeacherEmails.has(clsOwnerEmail)) {
    if (roster.teacherByEmail.size === 0 || roster.teacherByEmail.has(clsOwnerEmail)) {
      teacherEmailsSet.add(clsOwnerEmail);
    }
  } else if (!clsOwnerEmail && clsOwnerCode && roster.teacherByCode.has(clsOwnerCode)) {
    const matchedEm = normalizeEmail(roster.teacherByCode.get(clsOwnerCode)?.email || '');
    if (matchedEm && !roster.inactiveTeacherEmails.has(matchedEm)) {
      teacherEmailsSet.add(matchedEm);
    }
  }

  for (const tEm of roster.teachersByClass.get(classCode) || []) {
    if (clsOwnerEmail && clsOwnerEmail !== tEm) continue;
    if (!clsOwnerEmail && clsOwnerCode) {
      const tCode = String(roster.teacherByEmail.get(tEm)?.code || '').trim().toUpperCase();
      if (clsOwnerCode !== tCode) continue;
    }
    if (!roster.inactiveTeacherEmails.has(tEm)) {
      teacherEmailsSet.add(tEm);
    }
  }

  const teacherEmails = Array.from(teacherEmailsSet);
  let teacherName = '';
  if (clsOwnerEmail && roster.teacherByEmail.has(clsOwnerEmail)) {
    teacherName = String(roster.teacherByEmail.get(clsOwnerEmail)?.name || '').trim();
  } else if (clsOwnerCode && roster.teacherByCode.has(clsOwnerCode)) {
    teacherName = String(roster.teacherByCode.get(clsOwnerCode)?.name || '').trim();
  } else if (teacherEmails.length > 0 && roster.teacherByEmail.has(teacherEmails[0])) {
    teacherName = String(roster.teacherByEmail.get(teacherEmails[0])?.name || '').trim();
  }

  return { studentEmails, teacherEmails, teacherName };
}

// ============================================================================
// Phát thông báo Nhịp 1 & Nhịp 2
// ============================================================================

async function dispatchReminderPhase({
  env,
  deps,
  cls,
  milestoneSession,
  phase, // 1 | 2
  settings,
  roster,
  nowMs = Date.now(),
  ctx = null
}) {
  const classCode = normalizeClassCode(cls?.id || cls?.class_code || '');
  const { studentEmails, teacherEmails, teacherName } = resolveClassRecipients(cls, roster);
  const vars = {
    classCode,
    className: cls?.name || classCode,
    sessionNum: milestoneSession,
    totalLessons: cls?.total_lessons ?? null,
    teacherName: teacherName || 'Cô giáo'
  };

  const groupRawTemplate =
    phase === 2
      ? settings.groupMorningTemplate || DEFAULT_GROUP_MORNING_TEMPLATE
      : settings.groupTemplate || DEFAULT_GROUP_TEMPLATE;
  const groupText = renderParentMeetingTemplate(groupRawTemplate, vars);
  const teacherText = renderParentMeetingTemplate(
    settings.teacherTemplate || DEFAULT_TEACHER_TEMPLATE,
    vars
  );

  // 1. Nhắn vào nhóm chat lớp KTN (idempotent qua clientMessageId)
  let chatResult = { ok: false, skipped: true };
  if (typeof deps?.postSystemMessageToClassChat === 'function') {
    chatResult = await deps.postSystemMessageToClassChat(env, {
      classCode,
      senderEmail: 'system@khongtunhi.com',
      senderName: 'Nhắc họp phụ huynh KTN',
      senderRole: 'teacher',
      clientMessageId: `AUTO-PM-P${phase}-${classCode}-B${milestoneSession}`,
      content: groupText
    }).catch(() => ({ ok: false }));
  }

  // 2. Chuông + Web Push cho học viên/phụ huynh (dùng chung tài khoản student)
  let studentPushRes = { ok: true, count: 0 };
  if (studentEmails.length > 0 && typeof deps?.emitBatchTargetedLifecycleNotifications === 'function') {
    const title =
      phase === 2
        ? `Nhắc hôm nay họp phụ huynh · ${classCode}`
        : `Thông báo kỳ họp phụ huynh · ${classCode}`;
    const body =
      phase === 2
        ? `Lớp đang ở mốc Buổi ${milestoneSession}. Phụ huynh xem tin nhắn nhóm lớp để nắm giờ họp nhé.`
        : `Lớp sắp đến mốc Buổi ${milestoneSession}. Cô giáo sẽ sớm nhắn giờ & link họp trong nhóm lớp.`;
    studentPushRes = await deps.emitBatchTargetedLifecycleNotifications(env, {
      recipientEmails: studentEmails,
      recipientRole: 'student',
      senderEmail: 'system@khongtunhi.com',
      type: 'parent_meeting_reminder',
      eventType: 'parent_meeting_reminder',
      classCode,
      roomId: `class:${classCode}`,
      title,
      body,
      actionUrl: `/custom-page/so-lien-lac-test#/chat?room=${encodeURIComponent(`class:${classCode}`)}`,
      actionLabel: 'Mở nhóm lớp',
      buildEventId: (em) => `PM_STU_P${phase}_${classCode}_B${milestoneSession}_${em}`,
      meta: { milestoneSession, phase },
      ctx
    }).catch(() => ({ ok: false }));
  }

  // 3. Nhắc riêng cho giáo viên phụ trách
  let teacherPushCount = 0;
  if (teacherEmails.length > 0 && typeof deps?.emitTargetedLifecycleNotification === 'function') {
    for (const tEm of teacherEmails) {
      const tRes = await deps.emitTargetedLifecycleNotification(env, {
        eventId: `PM_TEA_P${phase}_${classCode}_B${milestoneSession}_${tEm}`,
        type: 'parent_meeting_teacher_reminder',
        eventType: 'parent_meeting_teacher_reminder',
        recipientEmail: tEm,
        recipientRole: 'teacher',
        senderEmail: 'system@khongtunhi.com',
        classCode,
        title:
          phase === 2
            ? `Nhắc hôm nay họp phụ huynh · ${classCode} (Buổi ${milestoneSession})`
            : `Đến kỳ họp phụ huynh · ${classCode} (Buổi ${milestoneSession})`,
        body: teacherText,
        actionUrl: `/custom-page/so-lien-lac-test#/teacher/classes?class=${encodeURIComponent(classCode)}&meetings=1`,
        actionLabel: 'Mở họp phụ huynh',
        allowSelfPush: true,
        meta: { milestoneSession, phase },
        ctx
      }).catch(() => null);
      if (tRes?.ok) teacherPushCount += 1;
    }
  }

  const nowIso = new Date(nowMs).toISOString();
  return {
    ok: true,
    classCode,
    milestoneSession,
    phase,
    nowIso,
    chatPosted: Boolean(chatResult?.ok),
    studentCount: studentEmails.length,
    teacherCount: teacherPushCount,
    studentPushRes
  };
}

// ============================================================================
// Hook khi giáo viên / Admin bấm Hoàn thành buổi học (action === 'taught')
// ============================================================================

export async function onClassSessionMarkedTaught(env, deps, payload = {}) {
  try {
    const classCode = normalizeClassCode(payload?.classCode || '');
    const taughtSessionNum = Math.floor(Number(payload?.taughtSessionNum || 0));
    const nextSessionNum = Math.floor(Number(payload?.nextSessionNum || taughtSessionNum + 1));
    const nowMs = Number.isFinite(Number(payload?.nowMs)) ? Number(payload.nowMs) : Date.now();

    if (!classCode || !Number.isInteger(nextSessionNum) || nextSessionNum < 1) {
      return { ok: true, skipped: true, reason: 'INVALID_PARAMS' };
    }

    const [settings, configMap, eventsMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadClassConfigsMap(env, deps, [classCode]),
      loadParentMeetingEventsMap(env, deps, [classCode])
    ]);

    const rawCfg = configMap.get(classCode);
    if (!rawCfg) {
      // Lớp chưa được Admin duyệt tay -> tuyệt đối KHÔNG tự bắn
      return { ok: true, skipped: true, reason: 'CLASS_PENDING_REVIEW' };
    }

    const clsRow = payload?.clsRow || { id: classCode, current_lesson: nextSessionNum };
    const cfg = sanitizeClassConfigRow(rawCfg, clsRow, settings);
    if (cfg.reviewStatus !== 'approved') {
      return { ok: true, skipped: true, reason: 'CLASS_PENDING_REVIEW' };
    }
    if (!cfg.enabled) {
      return { ok: true, skipped: true, reason: 'CLASS_MEETING_DISABLED' };
    }
    if (!isMilestoneSession(cfg, nextSessionNum)) {
      return { ok: true, skipped: true, reason: 'NOT_A_MILESTONE' };
    }

    const existingEvents = eventsMap.get(classCode) || [];
    const existing = existingEvents.find((e) => e.milestoneSession === nextSessionNum);
    if (existing) {
      return { ok: true, skipped: true, reason: 'EVENT_ALREADY_EXISTS', event: existing };
    }

    const nextSendMs = computeNextSendEpochMs(nowMs, settings);
    const nowIso = new Date(nowMs).toISOString();

    if (nextSendMs !== null) {
      // Đang trong giờ yên tĩnh -> xếp hàng gửi vào sendTime sáng hôm sau
      const queuedRes = await upsertParentMeetingEvent(env, deps, {
        classCode,
        milestoneSession: nextSessionNum,
        status: 'due',
        phase1Status: 'queued',
        phase1ScheduledFor: new Date(nextSendMs).toISOString(),
        triggeredBy: 'taught_queued_quiet_hours',
        createdAt: nowIso
      });
      return {
        ok: Boolean(queuedRes.ok),
        queued: true,
        milestoneSession: nextSessionNum,
        scheduledFor: new Date(nextSendMs).toISOString(),
        event: queuedRes.event || null
      };
    }

    const roster = await loadRosterContext(env, deps, [classCode]);
    const fullCls = roster.classes.find((c) => normalizeClassCode(c.id) === classCode) || clsRow;
    const sent = await dispatchReminderPhase({
      env,
      deps,
      cls: fullCls,
      milestoneSession: nextSessionNum,
      phase: 1,
      settings,
      roster,
      nowMs,
      ctx: payload?.ctx || null
    });

    const saved = await upsertParentMeetingEvent(env, deps, {
      classCode,
      milestoneSession: nextSessionNum,
      status: 'due',
      phase1Status: 'sent',
      phase1SentAt: nowIso,
      lastRemindedAt: nowIso,
      triggeredBy: 'taught_immediate',
      createdAt: nowIso
    });

    return {
      ok: true,
      dispatched: true,
      milestoneSession: nextSessionNum,
      sent,
      event: saved.event || null
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'PARENT_MEETING_TRIGGER_ERROR' };
  }
}

// ============================================================================
// Cron xả hàng chờ (sau giờ yên tĩnh) & Nhịp 2 (08:00 sáng ngày học buổi mốc)
// ============================================================================

export async function runParentMeetingReminderCron(env, deps, options = {}) {
  const nowMs = Number.isFinite(Number(options?.nowMs)) ? Number(options.nowMs) : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const vn = getVnDateParts(nowMs);
  const todayYmd = vn.dateStr;
  const maxDispatchesPerTick = 8;

  const settings = await loadParentMeetingSettings(env, deps);
  let queuedDispatched = 0;
  let phase2Dispatched = 0;

  // 1. Xả các event đã xếp hàng qua giờ yên tĩnh
  const queuedEvents = await loadQueuedPhase1Events(env, deps, nowIso);
  let sharedRoster = null;
  const ensureRoster = async () => {
    if (!sharedRoster) {
      sharedRoster = await loadRosterContext(env, deps);
    }
    return sharedRoster;
  };

  if (queuedEvents.length > 0) {
    const roster = await ensureRoster();
    const classByCode = new Map(roster.classes.map((c) => [normalizeClassCode(c.id), c]));
    const configMap = await loadClassConfigsMap(
      env,
      deps,
      queuedEvents.map((e) => e.classCode)
    );

    for (const ev of queuedEvents) {
      if (queuedDispatched >= maxDispatchesPerTick) break;
      const cls = classByCode.get(ev.classCode);
      if (!cls) continue;
      const rawCfg = configMap.get(ev.classCode);
      if (!rawCfg) continue;
      const cfg = sanitizeClassConfigRow(rawCfg, cls, settings);
      if (!cfg.enabled || cfg.reviewStatus !== 'approved') continue;

      await dispatchReminderPhase({
        env,
        deps,
        cls,
        milestoneSession: ev.milestoneSession,
        phase: 1,
        settings,
        roster,
        nowMs,
        ctx: options?.ctx || null
      });
      await upsertParentMeetingEvent(env, deps, {
        ...ev,
        phase1Status: 'sent',
        phase1SentAt: nowIso,
        lastRemindedAt: nowIso
      });
      queuedDispatched += 1;
    }
  }

  // 2. Nhịp 2: nhắc nhẹ buổi sáng ngày học buổi mốc (chỉ khi lớp đã confirmed lịch, chưa họp, cách giờ học > 35p, và chưa gửi Nhịp 1 trong cùng ngày)
  let morningSkippedReason = null;
  if (!settings.morningReminderEnabled) {
    morningSkippedReason = 'morning_disabled';
  } else {
    const curMin = vn.hours * 60 + vn.minutes;
    const sendMin = parseHHMMToMinutes(settings.sendTime || '08:00');
    const inMorningWindow = options.forceMorning === true || (curMin >= sendMin && curMin < sendMin + 30);

    if (!inMorningWindow) {
      morningSkippedReason = 'outside_morning_window';
    } else {
      const markerId = `PM_MORNING_RUN_${todayYmd}`;
      let alreadyRanToday = false;
      if (options.forceMorning !== true) {
        const mRes = await deps.supabaseRequest(
          env,
          `ktn_dlp_alerts?room_id=eq.${PARENT_MEETING_CRON_MARKER_ROOM_ID}&id=eq.${encodeURIComponent(markerId)}&select=id&limit=1`
        ).catch(() => ({ ok: false, data: [] }));
        alreadyRanToday = Boolean(mRes?.ok && Array.isArray(mRes.data) && mRes.data.length > 0);
      }

      if (alreadyRanToday) {
        morningSkippedReason = 'already_ran_today';
      } else {
        const roster = await ensureRoster();
        const [configMap, eventsMap, scheduleMap, taughtRes] = await Promise.all([
          loadClassConfigsMap(env, deps),
          loadParentMeetingEventsMap(env, deps),
          typeof deps?.loadAllClassScheduleConfigs === 'function'
            ? deps.loadAllClassScheduleConfigs(env).catch(() => new Map())
            : Promise.resolve(new Map()),
          deps.supabaseRequest(
            env,
            `ktn_class_sessions?status=eq.taught&session_date=eq.${encodeURIComponent(todayYmd)}&select=class_code,session_date`
          ).catch(() => ({ ok: false, data: [] }))
        ]);

        const taughtTodaySet = new Set(
          (taughtRes?.ok && Array.isArray(taughtRes.data) ? taughtRes.data : [])
            .map((r) => normalizeClassCode(r?.class_code))
            .filter(Boolean)
        );

        let deferredAny = false;
        for (const cls of roster.classes) {
          const cc = normalizeClassCode(cls?.id);
          if (!cc) continue;
          const rawCfg = configMap.get(cc);
          if (!rawCfg) continue;
          const cfg = sanitizeClassConfigRow(rawCfg, cls, settings);
          if (!cfg.enabled || cfg.reviewStatus !== 'approved') continue;

          const curLesson = Math.floor(Number(cls?.current_lesson || 0));
          if (!isMilestoneSession(cfg, curLesson)) continue;

          const sched = scheduleMap.get(cc);
          if (!sched || sched.status !== 'confirmed') continue;
          if (taughtTodaySet.has(cc)) continue;

          const upcoming =
            typeof deps?.computeUpcomingClassSessions === 'function'
              ? deps.computeUpcomingClassSessions(sched, nowMs, 3)
              : [];
          const todaySess = upcoming.find(
            (s) => s && !s.isCancelled && String(s.date || '') === todayYmd
          );
          if (!todaySess) continue;

          // Tránh đè khung nhắc giờ học (trước 30–35p) hoặc buổi đã bắt đầu
          const minsUntilStart = (Number(todaySess.startEpochMs) - nowMs) / 60000;
          if (minsUntilStart <= 35) continue;

          const clsEvents = eventsMap.get(cc) || [];
          const ev = clsEvents.find((e) => e.milestoneSession === curLesson);
          if (!ev) continue;
          if (ev.phase1Status !== 'sent') continue;
          if (ev.status === 'completed' || ev.status === 'skipped') continue;
          if (ev.phase2SentAt) continue;

          // Không gửi Nhịp 2 nếu Nhịp 1 vừa phát cùng ngày VN hôm nay
          if (ev.phase1SentAt && getVnDateParts(ev.phase1SentAt).dateStr === todayYmd) {
            continue;
          }

          if (queuedDispatched + phase2Dispatched >= maxDispatchesPerTick) {
            deferredAny = true;
            break;
          }

          await dispatchReminderPhase({
            env,
            deps,
            cls,
            milestoneSession: curLesson,
            phase: 2,
            settings,
            roster,
            nowMs,
            ctx: options?.ctx || null
          });
          await upsertParentMeetingEvent(env, deps, {
            ...ev,
            phase2SentAt: nowIso,
            lastRemindedAt: nowIso
          });
          phase2Dispatched += 1;
        }

        if (!deferredAny) {
          await deps.supabaseRequest(env, 'ktn_dlp_alerts?on_conflict=id', {
            method: 'POST',
            prefer: 'resolution=merge-duplicates,return=minimal',
            body: {
              id: markerId,
              room_id: PARENT_MEETING_CRON_MARKER_ROOM_ID,
              sender_email: 'cron@khongtunhi.com',
              sender_name: 'PARENT_MEETING_MORNING',
              sender_role: 'system',
              blocked_content: JSON.stringify({ todayYmd, phase2Dispatched, createdAt: nowIso }),
              reason: 'PARENT_MEETING_MORNING_RUN',
              resolved: true,
              created_at: nowIso
            }
          }).catch(() => null);
        }
      }
    }
  }

  return {
    ok: true,
    todayYmd,
    queuedDispatched,
    phase2Dispatched,
    morningSkippedReason
  };
}

// ============================================================================
// Số liệu cho báo cáo tổng hợp 8h sáng của Admin
// ============================================================================

export async function loadParentMeetingDigestCounts(env, deps, nowMs = Date.now()) {
  try {
    const todayYmd = getVnDateParts(nowMs).dateStr;
    const [settings, clsRes, configMap, eventsMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      deps.supabaseRequest(
        env,
        'ktn_classes?active=eq.true&select=id,name,total_lessons,current_lesson&limit=2000'
      ).catch(() => ({ ok: false, data: [] })),
      loadClassConfigsMap(env, deps),
      loadParentMeetingEventsMap(env, deps)
    ]);

    const classes = clsRes?.ok && Array.isArray(clsRes.data) ? clsRes.data : [];
    let dueOrOverdueCount = 0;
    let overdueCount = 0;
    let pendingReviewCount = 0;

    for (const cls of classes) {
      const cc = normalizeClassCode(cls?.id);
      if (!cc) continue;
      const summary = computeClassParentMeetingSummary(
        cls,
        configMap.get(cc) || null,
        eventsMap.get(cc) || [],
        settings,
        todayYmd
      );
      if (summary.statusKey === 'pending_review') pendingReviewCount += 1;
      if (summary.statusKey === 'due') dueOrOverdueCount += 1;
      if (summary.statusKey === 'overdue') {
        dueOrOverdueCount += 1;
        overdueCount += 1;
      }
    }
    return { dueOrOverdueCount, overdueCount, pendingReviewCount };
  } catch {
    return { dueOrOverdueCount: 0, overdueCount: 0, pendingReviewCount: 0 };
  }
}

// ============================================================================
// Xử lý duyệt & bỏ qua mốc an toàn (chống bắn nhầm lớp đang chạy dở)
// ============================================================================

async function applySafeApproveBackfill({
  env,
  deps,
  cls,
  savedConfig,
  existingEvents,
  settings,
  sendNowForCurrentMilestone = false,
  roster,
  nowMs,
  ctx
}) {
  const classCode = normalizeClassCode(cls?.id || savedConfig.classCode);
  const currentLesson = Math.max(0, Math.floor(Number(cls?.current_lesson || 0)));
  const nowIso = new Date(nowMs).toISOString();
  const existingMap = new Map(
    (Array.isArray(existingEvents) ? existingEvents : []).map((e) => [e.milestoneSession, e])
  );

  const horizon = Math.max(Number(cls?.total_lessons || 0), currentLesson, 40);
  const candidates = expandMilestonesUpTo(savedConfig, horizon);

  let skippedPastCount = 0;
  let skippedCurrent = false;
  let triggeredCurrent = false;

  for (const m of candidates) {
    if (m < currentLesson) {
      if (!existingMap.has(m)) {
        await upsertParentMeetingEvent(env, deps, {
          classCode,
          milestoneSession: m,
          status: 'skipped',
          phase1Status: 'skipped',
          triggeredBy: 'approved_skip_past',
          createdAt: nowIso
        });
        skippedPastCount += 1;
      }
    } else if (m === currentLesson) {
      if (!existingMap.has(m)) {
        if (sendNowForCurrentMilestone && savedConfig.enabled) {
          const nextSendMs = computeNextSendEpochMs(nowMs, settings);
          if (nextSendMs !== null) {
            await upsertParentMeetingEvent(env, deps, {
              classCode,
              milestoneSession: m,
              status: 'due',
              phase1Status: 'queued',
              phase1ScheduledFor: new Date(nextSendMs).toISOString(),
              triggeredBy: 'approved_current_queued',
              createdAt: nowIso
            });
          } else {
            await dispatchReminderPhase({
              env,
              deps,
              cls,
              milestoneSession: m,
              phase: 1,
              settings,
              roster,
              nowMs,
              ctx
            });
            await upsertParentMeetingEvent(env, deps, {
              classCode,
              milestoneSession: m,
              status: 'due',
              phase1Status: 'sent',
              phase1SentAt: nowIso,
              lastRemindedAt: nowIso,
              triggeredBy: 'approved_current_send_now',
              createdAt: nowIso
            });
          }
          triggeredCurrent = true;
        } else {
          await upsertParentMeetingEvent(env, deps, {
            classCode,
            milestoneSession: m,
            status: 'skipped',
            phase1Status: 'skipped',
            triggeredBy: 'approved_skip_current',
            createdAt: nowIso
          });
          skippedCurrent = true;
        }
      }
    }
  }

  return { skippedPastCount, skippedCurrent, triggeredCurrent };
}

// ============================================================================
// Kiểm tra URL minh chứng & video
// ============================================================================

function isRealProductionHostLocal(request) {
  try {
    const host = new URL(request.url).hostname.toLowerCase();
    return (
      host === 'khongtunhi.com' ||
      host.endsWith('.khongtunhi.com') ||
      host.endsWith('.workers.dev')
    );
  } catch {
    return false;
  }
}

function isBlockedExternalHost(host) {
  const h = String(host || '').toLowerCase();
  return (
    h === 'zalo.me' ||
    h.endsWith('.zalo.me') ||
    h === 'zaloapp.com' ||
    h.endsWith('.zaloapp.com') ||
    h === 'zalo.vn' ||
    h.endsWith('.zalo.vn')
  );
}

function sanitizeSafeHttpsUrl(raw, allowHttp = false) {
  const str = String(raw || '').trim();
  if (!str || /\s/.test(str) || str.includes('...')) return '';
  if (allowHttp ? !/^https?:\/\//i.test(str) : !/^https:\/\//i.test(str)) return '';
  try {
    const u = new URL(str);
    if (allowHttp ? u.protocol !== 'https:' && u.protocol !== 'http:' : u.protocol !== 'https:') {
      return '';
    }
    const host = String(u.hostname || '').toLowerCase();
    if (!host || !host.includes('.')) return '';
    if (isBlockedExternalHost(host)) return '';
    return u.href;
  } catch {
    return '';
  }
}

function sanitizeProofImageUrlLocal(raw, request, env) {
  const str = String(raw || '').trim();
  if (!str || /\s/.test(str) || str.includes('..')) return '';
  const allowLocalMedia = !isRealProductionHostLocal(request);
  if (allowLocalMedia && /^\/api\/ktn\/local-media\?key=[^#\s]+$/i.test(str)) {
    return str;
  }
  if (/^\/api\/ktn\/media\/r2\/[^#\s]+$/i.test(str)) {
    return str;
  }
  const externalUrl = sanitizeSafeHttpsUrl(str, false);
  if (!externalUrl) return '';
  if (!allowLocalMedia) {
    const cleanR2Base = String(env?.KTN_MEDIA_R2_PUBLIC_BASE || '').trim().replace(/\/+$/, '');
    const trustedPrefixes = [
      'https://d21acfi38wn3iy.cloudfront.net/',
      'https://online-learning-izteach-6-aws-source-bucket.s3-ap-southeast-1.amazonaws.com/',
      'https://khongtunhi.com/api/ktn/media/r2/',
      ...(cleanR2Base ? [`${cleanR2Base}/`] : [])
    ];
    if (!trustedPrefixes.some((p) => externalUrl.startsWith(p))) {
      return '';
    }
  }
  return externalUrl;
}

// ============================================================================
// HTTP Router: /api/ktn/parent-meetings/*
// ============================================================================

export async function handleParentMeetingRequest(request, env, ctx, deps) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method.toUpperCase();

  const isCronRoute = path === '/api/ktn/parent-meetings/cron-remind' && method === 'POST';
  const cronSecret = String(request.headers.get('X-KTN-Cron-Secret') || '').trim();
  const isCronAuthorized = Boolean(
    isCronRoute && cronSecret && env?.KTN_SESSION_SECRET && cronSecret === env.KTN_SESSION_SECRET
  );

  const session = isCronAuthorized
    ? { role: 'admin', email: 'cron@khongtunhi.com', name: 'Cron System' }
    : await deps.extractSessionFromRequest(request, env);

  if (!session) {
    return deps.jsonResponse({ ok: false, error: 'UNAUTHORIZED', message: 'Vui lòng đăng nhập lại.' }, 401);
  }
  if (!['admin', 'teacher'].includes(session.role)) {
    return deps.jsonResponse({
      ok: false,
      error: 'FORBIDDEN',
      message: 'Bạn không có quyền truy cập khu vực họp phụ huynh.'
    }, 403);
  }

  const nowMs = Date.now();
  const todayYmd = getVnDateParts(nowMs).dateStr;
  const normEm = typeof deps?.normalizeEmail === 'function' ? deps.normalizeEmail : normalizeEmail;

  // 1. POST /api/ktn/parent-meetings/cron-remind
  if (isCronRoute) {
    if (session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý có quyền kích hoạt nhắc tự động.' }, 403);
    }
    const body = await request.json().catch(() => ({}));
    const result = await runParentMeetingReminderCron(env, deps, {
      nowMs: Number.isFinite(Number(body?.nowMs)) ? Number(body.nowMs) : nowMs,
      forceMorning: body?.forceMorning === true,
      ctx
    });
    return deps.jsonResponse(result);
  }

  // 2. GET /api/ktn/parent-meetings/overview (Admin only)
  if (path === '/api/ktn/parent-meetings/overview' && method === 'GET') {
    if (session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý được xem tổng quan họp phụ huynh.' }, 403);
    }
    const [settings, roster, configMap, eventsMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps),
      loadClassConfigsMap(env, deps),
      loadParentMeetingEventsMap(env, deps)
    ]);

    const counts = {
      totalClasses: 0,
      pendingReview: 0,
      due: 0,
      overdue: 0,
      completedAll: 0,
      upcoming: 0,
      disabled: 0,
      noMilestones: 0
    };

    const classSummaries = roster.classes.map((cls) => {
      const cc = normalizeClassCode(cls?.id);
      const summary = computeClassParentMeetingSummary(
        cls,
        configMap.get(cc) || null,
        eventsMap.get(cc) || [],
        settings,
        todayYmd
      );
      const { studentEmails, teacherEmails, teacherName } = resolveClassRecipients(cls, roster);
      counts.totalClasses += 1;
      if (summary.statusKey === 'pending_review') counts.pendingReview += 1;
      else if (summary.statusKey === 'overdue') counts.overdue += 1;
      else if (summary.statusKey === 'due') counts.due += 1;
      else if (summary.statusKey === 'completed_all') counts.completedAll += 1;
      else if (summary.statusKey === 'disabled') counts.disabled += 1;
      else if (summary.statusKey === 'no_milestones') counts.noMilestones += 1;
      else counts.upcoming += 1;

      return {
        ...summary,
        teacherEmail: teacherEmails[0] || normalizeEmail(cls?.teacher_email || ''),
        teacherCode: String(cls?.teacher_code || '').trim(),
        teacherName: teacherName || 'Chưa phân công',
        studentCount: studentEmails.length
      };
    });

    return deps.jsonResponse({
      ok: true,
      todayYmd,
      settings,
      counts,
      classes: classSummaries
    });
  }

  // 3. PUT /api/ktn/parent-meetings/settings (Admin only)
  if (path === '/api/ktn/parent-meetings/settings' && method === 'PUT') {
    if (session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý được sửa cài đặt mặc định.' }, 403);
    }
    const body = await request.json().catch(() => ({}));
    const saved = await saveParentMeetingSettings(env, deps, body, session);
    if (!saved.ok) {
      return deps.jsonResponse({ ok: false, error: saved.error || 'SAVE_FAILED', message: 'Không thể lưu cài đặt họp phụ huynh.' }, 502);
    }
    if (typeof deps?.recordAdminAuditLog === 'function') {
      await deps.recordAdminAuditLog(env, {
        actorEmail: session.email,
        actorName: session.name || session.email,
        actorRole: session.role,
        actorTier: session.adminTier || 'senior',
        action: 'PARENT_MEETING_SETTINGS_UPDATED',
        targetType: 'parent_meeting_settings',
        targetId: PARENT_MEETING_SETTINGS_ID,
        reason: 'Cập nhật quy tắc mặc định & mẫu tin nhắn họp phụ huynh'
      }).catch(() => null);
    }
    return deps.jsonResponse({ ok: true, settings: saved.settings });
  }

  // 4. POST /api/ktn/parent-meetings/approve-bulk (Admin only)
  if (path === '/api/ktn/parent-meetings/approve-bulk' && method === 'POST') {
    if (session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý được duyệt danh sách lớp.' }, 403);
    }
    const body = await request.json().catch(() => ({}));
    let items = Array.isArray(body?.items) ? body.items : [];
    if (items.length === 0 && Array.isArray(body?.classCodes)) {
      items = body.classCodes.map((c) => ({ classCode: c }));
    }
    const normalizedItems = items
      .map((it) => ({
        ...it,
        classCode: normalizeClassCode(it?.classCode || it?.class_code || '')
      }))
      .filter((it) => it.classCode);

    if (normalizedItems.length === 0) {
      return deps.jsonResponse({ ok: false, error: 'EMPTY_APPROVE_LIST', message: 'Vui lòng chọn ít nhất 1 lớp để duyệt.' }, 400);
    }

    const scopedCodes = normalizedItems.map((it) => it.classCode);
    const [settings, roster, configMap, eventsMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps, scopedCodes),
      loadClassConfigsMap(env, deps, scopedCodes),
      loadParentMeetingEventsMap(env, deps, scopedCodes)
    ]);

    const classByCode = new Map(roster.classes.map((c) => [normalizeClassCode(c.id), c]));
    const nowIso = new Date(nowMs).toISOString();
    const results = [];

    for (const item of normalizedItems) {
      const cls = classByCode.get(item.classCode);
      if (!cls) continue;
      const baseCfg = sanitizeClassConfigRow(configMap.get(item.classCode) || {}, cls, settings);
      const mergedCfg = sanitizeClassConfigRow(
        {
          ...baseCfg,
          enabled: item.enabled !== undefined ? Boolean(item.enabled) : baseCfg.enabled,
          milestones: item.milestones !== undefined ? item.milestones : baseCfg.milestones,
          repeatEvery: item.repeatEvery !== undefined ? item.repeatEvery : baseCfg.repeatEvery,
          repeatOffset: item.repeatOffset !== undefined ? item.repeatOffset : baseCfg.repeatOffset,
          reviewStatus: 'approved',
          approvedBy: session.email,
          approvedAt: nowIso,
          updatedBy: session.email
        },
        cls,
        settings
      );

      await saveClassConfigRecord(env, deps, mergedCfg);
      const backfill = await applySafeApproveBackfill({
        env,
        deps,
        cls,
        savedConfig: mergedCfg,
        existingEvents: eventsMap.get(item.classCode) || [],
        settings,
        sendNowForCurrentMilestone: Boolean(item.sendNowForCurrentMilestone),
        roster,
        nowMs,
        ctx
      });
      results.push({ classCode: item.classCode, ...backfill });
    }

    if (typeof deps?.recordAdminAuditLog === 'function') {
      await deps.recordAdminAuditLog(env, {
        actorEmail: session.email,
        actorName: session.name || session.email,
        actorRole: session.role,
        actorTier: session.adminTier || 'senior',
        action: 'PARENT_MEETING_BULK_APPROVED',
        targetType: 'parent_meeting_class_config',
        targetId: scopedCodes.slice(0, 10).join(','),
        reason: `Duyệt cấu hình họp phụ huynh cho ${results.length} lớp`,
        metadata: { count: results.length, classCodes: scopedCodes }
      }).catch(() => null);
    }

    return deps.jsonResponse({ ok: true, approvedCount: results.length, results });
  }

  // 5. GET /api/ktn/parent-meetings/my-classes (Teacher / Admin)
  if (path === '/api/ktn/parent-meetings/my-classes' && method === 'GET') {
    let assignedCodes = null;
    if (session.role === 'teacher') {
      assignedCodes =
        typeof deps?.getTeacherAssignedClassCodes === 'function'
          ? await deps.getTeacherAssignedClassCodes(env, normEm(session.email))
          : [];
      if (!Array.isArray(assignedCodes) || assignedCodes.length === 0) {
        return deps.jsonResponse({ ok: true, todayYmd, classes: [] });
      }
    }

    const [settings, roster, configMap, eventsMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps, assignedCodes),
      loadClassConfigsMap(env, deps, assignedCodes),
      loadParentMeetingEventsMap(env, deps, assignedCodes)
    ]);

    const classes = roster.classes.map((cls) => {
      const cc = normalizeClassCode(cls?.id);
      return computeClassParentMeetingSummary(
        cls,
        configMap.get(cc) || null,
        eventsMap.get(cc) || [],
        settings,
        todayYmd
      );
    });

    return deps.jsonResponse({ ok: true, todayYmd, classes });
  }

  // Routes scoped to /api/ktn/parent-meetings/classes/:classCode...
  const clsMatch = path.match(/^\/api\/ktn\/parent-meetings\/classes\/([^/]+)(?:\/(complete|nudge-teacher|send-now))?$/i);
  if (!clsMatch) {
    return deps.jsonResponse({ ok: false, error: 'NOT_FOUND', message: 'Không tìm thấy API họp phụ huynh.' }, 404);
  }

  const classCode = normalizeClassCode(decodeURIComponent(clsMatch[1]));
  const subAction = clsMatch[2] ? clsMatch[2].toLowerCase() : '';

  if (session.role === 'teacher') {
    const assigned =
      typeof deps?.getTeacherAssignedClassCodes === 'function'
        ? await deps.getTeacherAssignedClassCodes(env, normEm(session.email))
        : [];
    if (!assigned.includes(classCode)) {
      return deps.jsonResponse({
        ok: false,
        error: 'CLASS_FORBIDDEN',
        message: 'Bạn chỉ được xem hoặc xác nhận họp phụ huynh cho lớp mình phụ trách.'
      }, 403);
    }
  }

  // 6. GET /api/ktn/parent-meetings/classes/:classCode (Admin or assigned Teacher)
  if (!subAction && method === 'GET') {
    const [settings, roster, configMap, eventsMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps, [classCode]),
      loadClassConfigsMap(env, deps, [classCode]),
      loadParentMeetingEventsMap(env, deps, [classCode])
    ]);
    const cls = roster.classes.find((c) => normalizeClassCode(c.id) === classCode);
    if (!cls) {
      return deps.jsonResponse({ ok: false, error: 'CLASS_NOT_FOUND', message: `Không tìm thấy lớp ${classCode}.` }, 404);
    }
    const summary = computeClassParentMeetingSummary(
      cls,
      configMap.get(classCode) || null,
      eventsMap.get(classCode) || [],
      settings,
      todayYmd
    );
    const { studentEmails, teacherEmails, teacherName } = resolveClassRecipients(cls, roster);
    return deps.jsonResponse({
      ok: true,
      todayYmd,
      classItem: {
        ...cls,
        teacherName: teacherName || 'Chưa phân công',
        teacherEmail: teacherEmails[0] || normalizeEmail(cls?.teacher_email || ''),
        studentCount: studentEmails.length
      },
      summary,
      settings
    });
  }

  // 7. PUT /api/ktn/parent-meetings/classes/:classCode (Admin only)
  if (!subAction && method === 'PUT') {
    if (session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý được cấu hình mốc họp phụ huynh.' }, 403);
    }
    const body = await request.json().catch(() => ({}));
    const [settings, roster, configMap, eventsMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps, [classCode]),
      loadClassConfigsMap(env, deps, [classCode]),
      loadParentMeetingEventsMap(env, deps, [classCode])
    ]);
    const cls = roster.classes.find((c) => normalizeClassCode(c.id) === classCode) || {
      id: classCode,
      name: body?.className || classCode,
      total_lessons: body?.totalLessons ?? 25,
      current_lesson: body?.currentLesson ?? 0
    };

    const existingRaw = configMap.get(classCode) || {};
    const prevCfg = sanitizeClassConfigRow(existingRaw, cls, settings);
    const nextReviewStatus =
      body?.reviewStatus === 'pending'
        ? 'pending'
        : body?.reviewStatus === 'approved' || prevCfg.reviewStatus === 'approved'
          ? 'approved'
          : 'approved';

    const nowIso = new Date(nowMs).toISOString();
    const nextCfg = sanitizeClassConfigRow(
      {
        ...prevCfg,
        enabled: body?.enabled !== undefined ? Boolean(body.enabled) : prevCfg.enabled,
        milestones: body?.milestones !== undefined ? body.milestones : prevCfg.milestones,
        repeatEvery: body?.repeatEvery !== undefined ? body.repeatEvery : prevCfg.repeatEvery,
        repeatOffset: body?.repeatOffset !== undefined ? body.repeatOffset : prevCfg.repeatOffset,
        reviewStatus: nextReviewStatus,
        approvedBy: nextReviewStatus === 'approved' ? (prevCfg.approvedBy || session.email) : '',
        approvedAt: nextReviewStatus === 'approved' ? (prevCfg.approvedAt || nowIso) : null,
        updatedBy: session.email
      },
      cls,
      settings
    );

    const saveRes = await saveClassConfigRecord(env, deps, nextCfg);
    if (!saveRes.ok) {
      return deps.jsonResponse({ ok: false, error: saveRes.error || 'SAVE_FAILED', message: 'Không thể lưu cấu hình lớp.' }, 502);
    }

    let backfill = { skippedPastCount: 0, skippedCurrent: false, triggeredCurrent: false };
    if (nextReviewStatus === 'approved') {
      backfill = await applySafeApproveBackfill({
        env,
        deps,
        cls,
        savedConfig: nextCfg,
        existingEvents: eventsMap.get(classCode) || [],
        settings,
        sendNowForCurrentMilestone: Boolean(body?.sendNowForCurrentMilestone),
        roster,
        nowMs,
        ctx
      });
    }

    if (typeof deps?.recordAdminAuditLog === 'function') {
      await deps.recordAdminAuditLog(env, {
        actorEmail: session.email,
        actorName: session.name || session.email,
        actorRole: session.role,
        actorTier: session.adminTier || 'senior',
        action: 'PARENT_MEETING_CLASS_CONFIG_UPDATED',
        targetType: 'parent_meeting_class_config',
        targetId: classCode,
        reason: `Cập nhật mốc họp phụ huynh lớp ${classCode}`,
        metadata: {
          enabled: nextCfg.enabled,
          milestones: nextCfg.milestones,
          repeatEvery: nextCfg.repeatEvery,
          reviewStatus: nextCfg.reviewStatus
        }
      }).catch(() => null);
    }

    const updatedEventsMap = await loadParentMeetingEventsMap(env, deps, [classCode]);
    const summary = computeClassParentMeetingSummary(
      cls,
      saveRes.row,
      updatedEventsMap.get(classCode) || [],
      settings,
      todayYmd
    );
    return deps.jsonResponse({ ok: true, summary, backfill });
  }

  // 8. POST /api/ktn/parent-meetings/classes/:classCode/complete (Admin or assigned Teacher)
  if (subAction === 'complete' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const milestoneSession = Math.floor(Number(body?.milestoneSession || body?.milestone_session || 0));
    if (!Number.isInteger(milestoneSession) || milestoneSession < 1 || milestoneSession > 500) {
      return deps.jsonResponse({ ok: false, error: 'INVALID_MILESTONE', message: 'Số buổi mốc họp phụ huynh chưa hợp lệ.' }, 400);
    }

    const mode = body?.mode === 'edit' ? 'edit' : 'complete';
    if (mode === 'edit' && session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý được chỉnh sửa minh chứng đã xác nhận.' }, 403);
    }

    const rawHeldDate = String(body?.heldDate ?? body?.held_date ?? todayYmd).trim();
    const heldDate = normalizeYmd(rawHeldDate);
    if (!heldDate) {
      return deps.jsonResponse({ ok: false, error: 'INVALID_HELD_DATE', message: 'Ngày họp không hợp lệ (YYYY-MM-DD).' }, 400);
    }
    if (session.role === 'teacher' && heldDate > todayYmd) {
      return deps.jsonResponse({
        ok: false,
        error: 'INVALID_HELD_DATE',
        message: 'Không thể chọn ngày họp ở tương lai.'
      }, 400);
    }

    const rawProof = String(body?.proofImageUrl ?? body?.proof_image_url ?? '').trim();
    let proofImageUrl = '';
    if (rawProof) {
      proofImageUrl = sanitizeProofImageUrlLocal(rawProof, request, env);
      if (!proofImageUrl) {
        return deps.jsonResponse({
          ok: false,
          error: 'INVALID_PROOF_IMAGE_URL',
          message: 'Đường dẫn ảnh minh chứng chưa hợp lệ.'
        }, 400);
      }
    }

    const rawRecording = String(body?.recordingUrl ?? body?.recording_url ?? '').trim();
    let recordingUrl = '';
    if (rawRecording) {
      recordingUrl = sanitizeSafeHttpsUrl(rawRecording, true);
      if (!recordingUrl) {
        return deps.jsonResponse({
          ok: false,
          error: 'INVALID_RECORDING_URL',
          message: 'Link video ghi lại buổi họp cần bắt đầu bằng https:// hoặc http://.'
        }, 400);
      }
    }

    const note = String(body?.note || '').trim().slice(0, 600);

    const [settings, roster, configMap, eventsMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps, [classCode]),
      loadClassConfigsMap(env, deps, [classCode]),
      loadParentMeetingEventsMap(env, deps, [classCode])
    ]);

    const cls = roster.classes.find((c) => normalizeClassCode(c.id) === classCode);
    if (!cls) {
      return deps.jsonResponse({ ok: false, error: 'CLASS_NOT_FOUND', message: `Không tìm thấy lớp ${classCode}.` }, 404);
    }

    const existingEvents = eventsMap.get(classCode) || [];
    const existing = existingEvents.find((e) => e.milestoneSession === milestoneSession) || null;
    const finalProofUrl = proofImageUrl || (existing?.proofImageUrl || '');

    if (session.role === 'teacher' && mode !== 'edit' && !finalProofUrl) {
      return deps.jsonResponse({
        ok: false,
        error: 'MEETING_PROOF_IMAGE_REQUIRED',
        message: 'Vui lòng đính kèm ảnh minh chứng buổi họp phụ huynh trước khi xác nhận Đã họp.'
      }, 400);
    }

    const nowIso = new Date(nowMs).toISOString();
    const saveEvtRes = await upsertParentMeetingEvent(env, deps, {
      ...(existing || {}),
      classCode,
      milestoneSession,
      status: 'completed',
      phase1Status: existing?.phase1Status || 'skipped',
      heldDate,
      proofImageUrl: finalProofUrl,
      recordingUrl: recordingUrl || (mode === 'edit' ? '' : existing?.recordingUrl || ''),
      note,
      completedByEmail: session.email,
      completedByName: session.name || session.email,
      completedByRole: session.role,
      completedAt: existing?.completedAt || nowIso,
      triggeredBy: existing?.triggeredBy || 'manual_complete',
      createdAt: existing?.createdAt || nowIso
    });

    if (!saveEvtRes.ok) {
      return deps.jsonResponse({ ok: false, error: 'SAVE_EVENT_FAILED', message: 'Không thể lưu xác nhận họp phụ huynh.' }, 502);
    }

    // Báo cho Admin khi giáo viên hoàn tất họp phụ huynh lần đầu
    if (session.role === 'teacher' && mode !== 'edit' && typeof deps?.emitTargetedLifecycleNotification === 'function') {
      const adminEmails =
        typeof deps?.getAcademicSupportAdminEmails === 'function'
          ? deps.getAcademicSupportAdminEmails(env)
          : [];
      const [y, m, d] = heldDate.split('-');
      const vnHeld = `${d}/${m}/${y}`;
      for (const admEmail of adminEmails) {
        await deps.emitTargetedLifecycleNotification(env, {
          eventId: `PM_DONE_${classCode}_B${milestoneSession}_${admEmail}`,
          type: 'parent_meeting_completed',
          eventType: 'parent_meeting_completed',
          recipientEmail: admEmail,
          recipientRole: 'admin',
          senderEmail: session.email,
          classCode,
          title: `Đã họp phụ huynh · ${classCode} (Buổi ${milestoneSession})`,
          body: `${session.name || session.email} đã nộp minh chứng họp ngày ${vnHeld}${note ? ` — ${note}` : ''}.`,
          actionUrl: `/custom-page/so-lien-lac-test#/admin/classes?view=parent-meetings&class=${encodeURIComponent(classCode)}`,
          actionLabel: 'Xem minh chứng',
          allowSelfPush: false,
          meta: { milestoneSession, heldDate, proofImageUrl: finalProofUrl },
          ctx
        }).catch(() => null);
      }
    } else if (session.role === 'admin' && typeof deps?.recordAdminAuditLog === 'function') {
      await deps.recordAdminAuditLog(env, {
        actorEmail: session.email,
        actorName: session.name || session.email,
        actorRole: session.role,
        actorTier: session.adminTier || 'senior',
        action: mode === 'edit' ? 'PARENT_MEETING_PROOF_EDITED' : 'PARENT_MEETING_ADMIN_COMPLETED',
        targetType: 'parent_meeting_event',
        targetId: `${classCode}-B${milestoneSession}`,
        reason: `Xác nhận họp phụ huynh ${classCode} (Buổi ${milestoneSession}) ngày ${heldDate}`
      }).catch(() => null);
    }

    const updatedEvents = [
      ...existingEvents.filter((e) => e.milestoneSession !== milestoneSession),
      saveEvtRes.event
    ];
    const summary = computeClassParentMeetingSummary(
      cls,
      configMap.get(classCode) || null,
      updatedEvents,
      settings,
      todayYmd
    );

    return deps.jsonResponse({ ok: true, event: saveEvtRes.event, summary });
  }

  // 9. POST /api/ktn/parent-meetings/classes/:classCode/nudge-teacher (Admin only)
  if (subAction === 'nudge-teacher' && method === 'POST') {
    if (session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý được nhắc giáo viên.' }, 403);
    }
    const body = await request.json().catch(() => ({}));
    const milestoneSession = Math.floor(Number(body?.milestoneSession || body?.milestone_session || 0));
    if (!Number.isInteger(milestoneSession) || milestoneSession < 1) {
      return deps.jsonResponse({ ok: false, error: 'INVALID_MILESTONE', message: 'Số buổi mốc họp không hợp lệ.' }, 400);
    }

    const [settings, roster, eventsMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps, [classCode]),
      loadParentMeetingEventsMap(env, deps, [classCode])
    ]);
    const cls = roster.classes.find((c) => normalizeClassCode(c.id) === classCode);
    if (!cls) {
      return deps.jsonResponse({ ok: false, error: 'CLASS_NOT_FOUND', message: `Không tìm thấy lớp ${classCode}.` }, 404);
    }

    const { teacherEmails, teacherName } = resolveClassRecipients(cls, roster);
    if (teacherEmails.length === 0) {
      return deps.jsonResponse({
        ok: false,
        error: 'NO_ASSIGNED_TEACHER',
        message: `Lớp ${classCode} chưa phân công giáo viên đang hoạt động.`
      }, 400);
    }

    const customMsg = String(body?.message || '').trim();
    const fallbackBody = renderParentMeetingTemplate(settings.teacherTemplate, {
      classCode,
      className: cls?.name || classCode,
      sessionNum: milestoneSession,
      totalLessons: cls?.total_lessons ?? null,
      teacherName: teacherName || 'Cô giáo'
    });
    const nudgeBody = customMsg || fallbackBody;
    const nowIso = new Date(nowMs).toISOString();

    let sentCount = 0;
    if (typeof deps?.emitTargetedLifecycleNotification === 'function') {
      for (const tEm of teacherEmails) {
        const res = await deps.emitTargetedLifecycleNotification(env, {
          eventId: `PM_NUDGE_${classCode}_B${milestoneSession}_${tEm}_${nowMs}`,
          type: 'parent_meeting_teacher_reminder',
          eventType: 'parent_meeting_teacher_reminder',
          recipientEmail: tEm,
          recipientRole: 'teacher',
          senderEmail: session.email,
          classCode,
          title: `Quản lý nhắc họp phụ huynh · ${classCode} (Buổi ${milestoneSession})`,
          body: nudgeBody,
          actionUrl: `/custom-page/so-lien-lac-test#/teacher/classes?class=${encodeURIComponent(classCode)}&meetings=1`,
          actionLabel: 'Mở họp phụ huynh',
          allowSelfPush: true,
          meta: { milestoneSession, manualNudge: true },
          ctx
        }).catch(() => null);
        if (res?.ok) sentCount += 1;
      }
    }

    const existing = (eventsMap.get(classCode) || []).find((e) => e.milestoneSession === milestoneSession) || null;
    const saved = await upsertParentMeetingEvent(env, deps, {
      ...(existing || {}),
      classCode,
      milestoneSession,
      status: existing?.status || 'due',
      phase1Status: existing?.phase1Status || 'pending',
      teacherNudgeCount: (existing?.teacherNudgeCount || 0) + 1,
      lastTeacherNudgeAt: nowIso,
      triggeredBy: existing?.triggeredBy || 'admin_nudge',
      createdAt: existing?.createdAt || nowIso
    });

    return deps.jsonResponse({
      ok: true,
      sentCount,
      teacherEmails,
      event: saved.event || null
    });
  }

  // 10. POST /api/ktn/parent-meetings/classes/:classCode/send-now (Admin only)
  if (subAction === 'send-now' && method === 'POST') {
    if (session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý được gửi thông báo họp phụ huynh.' }, 403);
    }
    const body = await request.json().catch(() => ({}));
    const milestoneSession = Math.floor(Number(body?.milestoneSession || body?.milestone_session || 0));
    if (!Number.isInteger(milestoneSession) || milestoneSession < 1) {
      return deps.jsonResponse({ ok: false, error: 'INVALID_MILESTONE', message: 'Số buổi mốc họp không hợp lệ.' }, 400);
    }

    const [settings, roster, eventsMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps, [classCode]),
      loadParentMeetingEventsMap(env, deps, [classCode])
    ]);
    const cls = roster.classes.find((c) => normalizeClassCode(c.id) === classCode);
    if (!cls) {
      return deps.jsonResponse({ ok: false, error: 'CLASS_NOT_FOUND', message: `Không tìm thấy lớp ${classCode}.` }, 404);
    }

    const existing = (eventsMap.get(classCode) || []).find((e) => e.milestoneSession === milestoneSession) || null;
    if (existing?.status === 'completed') {
      return deps.jsonResponse({
        ok: false,
        error: 'MEETING_ALREADY_COMPLETED',
        message: 'Kỳ họp của mốc này đã được đánh dấu Đã họp.'
      }, 400);
    }

    const phase = existing?.phase1Status === 'sent' ? 2 : 1;
    const sent = await dispatchReminderPhase({
      env,
      deps,
      cls,
      milestoneSession,
      phase,
      settings,
      roster,
      nowMs,
      ctx
    });

    const nowIso = new Date(nowMs).toISOString();
    const saved = await upsertParentMeetingEvent(env, deps, {
      ...(existing || {}),
      classCode,
      milestoneSession,
      status: 'due',
      phase1Status: 'sent',
      phase1SentAt: existing?.phase1SentAt || nowIso,
      phase2SentAt: phase === 2 ? nowIso : existing?.phase2SentAt || null,
      lastRemindedAt: nowIso,
      triggeredBy: existing?.triggeredBy || 'admin_send_now',
      createdAt: existing?.createdAt || nowIso
    });

    return deps.jsonResponse({ ok: true, sent, event: saved.event || null });
  }

  return deps.jsonResponse({ ok: false, error: 'METHOD_NOT_ALLOWED', message: 'Phương thức không được hỗ trợ.' }, 405);
}
