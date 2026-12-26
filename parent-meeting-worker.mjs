import {
  getVnDateParts,
  normalizeClassCode,
  normalizeEmail
} from './worker-shared-utils.mjs';

export const PARENT_MEETING_SETTINGS_ID = 'default';
export const PARENT_MEETING_DLP_ROOM_ID = 'PARENT_MEETING_STATE';
export const PARENT_MEETING_CRON_MARKER_ROOM_ID = 'CLASS_REMINDER_LOG';

export const DEFAULT_GROUP_TEMPLATE =
  'Tuần này lớp {ten_lop} có buổi họp phụ huynh (Buổi {buoi}/{tong_buoi}). Cô giáo sẽ nhắn giờ và link họp trực tiếp trong nhóm lớp để quý phụ huynh tiện sắp xếp ạ.';

export const DEFAULT_GROUP_MORNING_TEMPLATE =
  'Hôm nay ({ngay_hop}) lớp {ten_lop} họp phụ huynh. Quý phụ huynh xem giờ và link họp cô giáo đã gửi trong nhóm lớp nhé.';

export const DEFAULT_TEACHER_TEMPLATE =
  'Tuần này lớp {ten_lop} có buổi họp phụ huynh (Buổi {buoi}/{tong_buoi}). Cô chủ động hẹn giờ với phụ huynh trong tuần và gửi biên bản sau khi họp xong nhé.';

export const DEFAULT_TEACHER_EVENING_TEMPLATE =
  'Hôm nay ({ngay_hop}) lớp {ma_lop} có lịch họp phụ huynh. Khi họp xong, cô gửi biên bản trên hệ thống nhé.';

export const DEFAULT_TEACHER_EVENING_FLEX_TEMPLATE =
  'Tuần này lớp {ma_lop} (Buổi {buoi}/{tong_buoi}) có lịch họp phụ huynh. Nếu đã họp xong, cô gửi biên bản trên hệ thống nhé.';

export const DEFAULT_NO_FOLLOWUP_FEEDBACK =
  'Phụ huynh đồng thuận, không có đề xuất thêm';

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

export function formatYmdToVnDisplay(ymd, fallback = 'hôm nay') {
  const clean = normalizeYmd(ymd);
  if (!clean) return fallback;
  const [y, m, d] = clean.split('-');
  return `${d}/${m}/${y}`;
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
  const ngayHopDisplay = formatYmdToVnDisplay(vars.meetingDate || vars.scheduledDate || '', 'hôm nay');
  const replacements = {
    '{ten_lop}': String(vars.className || vars.classCode || '').trim(),
    '{ma_lop}': String(vars.classCode || '').trim(),
    '{buoi}': String(vars.sessionNum ?? '').trim(),
    '{tong_buoi}': totalStr || '—',
    '{giao_vien}': String(vars.teacherName || 'Giáo viên').trim(),
    '{ngay_hop}': ngayHopDisplay
  };
  for (const [token, val] of Object.entries(replacements)) {
    text = text.split(token).join(val);
  }
  return text.trim();
}

export function detectParentFeedbackFollowUp(feedbackText) {
  const clean = normalizeVietnameseText(feedbackText).replace(/[.!?,;:]+$/g, '').trim();
  if (!clean) return false;
  const noIssueSet = new Set([
    'phu huynh dong thuan, khong co de xuat them',
    'phu huynh dong thuan khong co de xuat them',
    'khong co de xuat them',
    'khong co van de phat sinh',
    'khong co y kien them',
    'khong co de xuat',
    'binh thuong',
    'on dinh',
    'khong co'
  ]);
  return !noIssueSet.has(clean);
}

export function sanitizeMinutesData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const classSummary = String(raw.classSummary ?? raw.class_summary ?? '').trim().slice(0, 1500);
  const parentFeedback = String(raw.parentFeedback ?? raw.parent_feedback ?? '').trim().slice(0, 1500);
  const minutesFileUrl = String(raw.minutesFileUrl ?? raw.minutes_file_url ?? '').trim();
  const minutesFileName = String(raw.minutesFileName ?? raw.minutes_file_name ?? '').trim().slice(0, 180);
  const rawEmails = Array.isArray(raw.attendedStudentEmails ?? raw.attended_student_emails)
    ? (raw.attendedStudentEmails ?? raw.attended_student_emails)
    : [];
  const attendedStudentEmails = Array.from(
    new Set(rawEmails.map((e) => normalizeEmail(e)).filter(Boolean))
  );
  const rawAbsent = Array.isArray(raw.absentStudentNames ?? raw.absent_student_names)
    ? (raw.absentStudentNames ?? raw.absent_student_names)
    : [];
  const absentStudentNames = rawAbsent
    .map((n) => String(n || '').trim().slice(0, 100))
    .filter(Boolean);
  const rawTotal = Number(raw.totalStudents ?? raw.total_students);
  const rawAttended = Number(raw.attendedCount ?? raw.attended_count);
  const totalStudents = Number.isFinite(rawTotal) && rawTotal >= 0 ? Math.floor(rawTotal) : 0;
  const attendedCount =
    Number.isFinite(rawAttended) && rawAttended >= 0
      ? Math.floor(rawAttended)
      : attendedStudentEmails.length;

  const hasAnyContent =
    Boolean(classSummary) ||
    Boolean(parentFeedback) ||
    Boolean(minutesFileUrl) ||
    attendedStudentEmails.length > 0 ||
    totalStudents > 0 ||
    attendedCount > 0;
  if (!hasAnyContent) return null;

  const hasFollowUpNeed =
    typeof (raw.hasFollowUpNeed ?? raw.has_follow_up_need) === 'boolean'
      ? Boolean(raw.hasFollowUpNeed ?? raw.has_follow_up_need)
      : detectParentFeedbackFollowUp(parentFeedback);

  return {
    attendedStudentEmails,
    attendedCount: totalStudents > 0 ? Math.min(attendedCount, totalStudents) : attendedCount,
    totalStudents,
    absentStudentNames,
    classSummary,
    parentFeedback,
    hasFollowUpNeed,
    minutesFileUrl,
    minutesFileName
  };
}

function sanitizeEventRow(raw = {}, ext = null) {
  const classCode = normalizeClassCode(raw?.class_code || raw?.classCode || '');
  const milestoneSession = Math.max(1, Math.floor(Number(raw?.milestone_session ?? raw?.milestoneSession ?? 1)));
  let parsedRawMinutes = raw?.minutes_data ?? raw?.minutesData ?? null;
  if (typeof parsedRawMinutes === 'string' && parsedRawMinutes.trim()) {
    try {
      parsedRawMinutes = JSON.parse(parsedRawMinutes);
    } catch {
      parsedRawMinutes = null;
    }
  }
  const hasNativeExtendedCols =
    Boolean(raw && typeof raw === 'object' && !__pmExtendedEventColsUnavailable) &&
    ('scheduled_date' in raw || 'scheduledDate' in raw);
  const minutesData =
    sanitizeMinutesData(parsedRawMinutes) ||
    (hasNativeExtendedCols ? null : sanitizeMinutesData(ext?.minutesData ?? ext?.minutes_data ?? null));
  const rawSchedSource = hasNativeExtendedCols
    ? (raw?.scheduled_date ?? raw?.scheduledDate ?? '')
    : (raw?.scheduled_date ?? raw?.scheduledDate ?? ext?.scheduledDate ?? ext?.scheduled_date ?? '');
  const scheduledDate = normalizeYmd(rawSchedSource) || null;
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
    scheduledDate,
    scheduledByEmail: String(
      hasNativeExtendedCols
        ? (raw?.scheduled_by_email ?? raw?.scheduledByEmail ?? '')
        : (raw?.scheduled_by_email ?? raw?.scheduledByEmail ?? ext?.scheduledByEmail ?? ext?.scheduled_by_email ?? '')
    ),
    scheduledAt: hasNativeExtendedCols
      ? (raw?.scheduled_at ?? raw?.scheduledAt ?? null)
      : (raw?.scheduled_at ?? raw?.scheduledAt ?? ext?.scheduledAt ?? ext?.scheduled_at ?? null),
    eveningNudgeSentAt: hasNativeExtendedCols
      ? (raw?.evening_nudge_sent_at ?? raw?.eveningNudgeSentAt ?? null)
      : (raw?.evening_nudge_sent_at ?? raw?.eveningNudgeSentAt ?? ext?.eveningNudgeSentAt ?? ext?.evening_nudge_sent_at ?? null),
    heldDate: raw?.held_date ?? raw?.heldDate ?? null,
    proofImageUrl: String(raw?.proof_image_url ?? raw?.proofImageUrl ?? ''),
    recordingUrl: String(raw?.recording_url ?? raw?.recordingUrl ?? ''),
    note: String(raw?.note ?? ''),
    minutesData,
    completedByEmail: String(raw?.completed_by_email ?? raw?.completedByEmail ?? ''),
    completedByName: String(raw?.completed_by_name ?? raw?.completedByName ?? ''),
    completedByRole: String(raw?.completed_by_role ?? raw?.completedByRole ?? ''),
    completedAt: raw?.completed_at ?? raw?.completedAt ?? null,
    triggeredBy: String(raw?.triggered_by ?? raw?.triggeredBy ?? ''),
    createdAt: raw?.created_at ?? raw?.createdAt ?? null,
    updatedAt: raw?.updated_at ?? raw?.updatedAt ?? null
  };
}

export function computeVnWeekBounds(anchorYmd) {
  const clean = normalizeYmd(anchorYmd);
  if (!clean) return { weekStartYmd: null, weekEndYmd: null };
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const mon = new Date(Date.UTC(y, m - 1, d + diffToMon));
  const sun = new Date(Date.UTC(y, m - 1, d + diffToMon + 6));
  return {
    weekStartYmd: mon.toISOString().slice(0, 10),
    weekEndYmd: sun.toISOString().slice(0, 10)
  };
}

export function computeClassParentMeetingSummary(
  cls = {},
  savedConfig = null,
  events = [],
  settings = buildDefaultParentMeetingSettings(),
  todayYmd = getVnDateParts(Date.now()).dateStr,
  extra = {}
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
    .map((e) => sanitizeEventRow(e))
    .filter((e) => e.classCode === classCode)
    .sort((a, b) => a.milestoneSession - b.milestoneSession);

  const eventByMilestone = new Map();
  for (const ev of cleanEvents) {
    eventByMilestone.set(ev.milestoneSession, ev);
  }

  const overdueDays = Math.max(1, Number(settings?.overdueDays || 3));
  const dueEvents = cleanEvents.filter((e) => e.status === 'due');
  const completedEvents = cleanEvents.filter((e) => e.status === 'completed');

  const suggestedMeetingDate = normalizeYmd(extra?.suggestedMeetingDate || '') || null;
  let activeDueEvent = null;
  let isOverdue = false;
  for (const ev of dueEvents) {
    let evOverdue = false;
    if (ev.scheduledDate) {
      evOverdue = Boolean(todayYmd && todayYmd > ev.scheduledDate);
    } else {
      // Chế độ mặc định: Linh hoạt trong cả tuần lễ đó (Thứ 2 -> Chủ nhật); chỉ quá hạn khi sang tuần kế tiếp
      const refIso = ev.phase1SentAt || ev.createdAt || ev.lastRemindedAt;
      const refYmd = refIso ? getVnDateParts(refIso).dateStr : '';
      const anchorEv = refYmd || suggestedMeetingDate;
      const { weekEndYmd } = computeVnWeekBounds(anchorEv);
      if (weekEndYmd) {
        evOverdue = Boolean(todayYmd && todayYmd > weekEndYmd) || currentLesson > ev.milestoneSession + 1;
      } else {
        const daysElapsed = refYmd ? diffCalendarDays(refYmd, todayYmd) : null;
        evOverdue = (daysElapsed !== null && daysElapsed >= Math.max(7, overdueDays)) || currentLesson > ev.milestoneSession + 1;
      }
    }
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

  const activeScheduledDate = activeDueEvent?.scheduledDate || null;
  const isMeetingToday = Boolean(activeDueEvent && activeScheduledDate && activeScheduledDate === todayYmd);
  const isAwaitingSchedule = Boolean(activeDueEvent && !activeScheduledDate);
  const followUpCount = completedEvents.filter((e) => Boolean(e.minutesData?.hasFollowUpNeed)).length;
  const weekAnchor = activeDueEvent
    ? activeScheduledDate ||
      suggestedMeetingDate ||
      (activeDueEvent.phase1SentAt ? getVnDateParts(activeDueEvent.phase1SentAt).dateStr : '') ||
      (activeDueEvent.createdAt ? getVnDateParts(activeDueEvent.createdAt).dateStr : '') ||
      todayYmd
    : suggestedMeetingDate || '';
  const { weekStartYmd: flexibleWeekStart, weekEndYmd: flexibleWeekEnd } = computeVnWeekBounds(weekAnchor);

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
    scheduledDate: activeScheduledDate,
    suggestedMeetingDate,
    flexibleWeekStart,
    flexibleWeekEnd,
    isFlexibleWeek: Boolean(activeDueEvent && !activeScheduledDate),
    isMeetingToday,
    isAwaitingSchedule,
    dueCount: dueEvents.length,
    completedCount: completedEvents.length,
    totalPlannedMilestones: maxShown.length,
    nextMilestone,
    pastMilestones,
    upcomingMilestones,
    plannedMilestones: maxShown,
    lastHeldDate: lastCompleted?.heldDate || null,
    lastProofImageUrl: lastCompleted?.proofImageUrl || '',
    lastMinutesData: lastCompleted?.minutesData || null,
    hasFollowUpNeed: Boolean(lastCompleted?.minutesData?.hasFollowUpNeed),
    followUpCount,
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

let __pmExtendedEventColsUnavailable = false;

function isMissingExtendedEventColumnsRes(res) {
  if (!res || res.ok) return false;
  if (res.status !== 400 && res.status !== 404) return false;
  const txt = String(res.errorText || '').toLowerCase();
  return (
    txt.includes('pgrst204') ||
    txt.includes('scheduled_date') ||
    txt.includes('scheduled_by_email') ||
    txt.includes('scheduled_at') ||
    txt.includes('evening_nudge_sent_at') ||
    txt.includes('minutes_data')
  );
}

async function loadEventExtendedSidecarMap(env, deps, classCodes = null) {
  const extMap = new Map();
  let query = `ktn_dlp_alerts?room_id=eq.${PARENT_MEETING_DLP_ROOM_ID}&id=like.${encodeURIComponent('PM_EXT_*')}&select=id,blocked_content&limit=2000`;
  if (Array.isArray(classCodes)) {
    const clean = Array.from(new Set(classCodes.map(normalizeClassCode).filter(Boolean)));
    if (clean.length === 0) return extMap;
    if (clean.length === 1) {
      query = `ktn_dlp_alerts?room_id=eq.${PARENT_MEETING_DLP_ROOM_ID}&id=like.${encodeURIComponent(`PM_EXT_${clean[0]}_B*`)}&select=id,blocked_content&limit=500`;
    }
  }
  const res = await deps.supabaseRequest(env, query).catch(() => ({ ok: false, data: [] }));
  if (res?.ok && Array.isArray(res.data)) {
    for (const row of res.data) {
      try {
        const parsed = JSON.parse(row.blocked_content || '{}');
        const cc = normalizeClassCode(parsed?.classCode || parsed?.class_code || '');
        const ms = Math.floor(Number(parsed?.milestoneSession ?? parsed?.milestone_session ?? 0));
        if (cc && ms >= 1) {
          extMap.set(`${cc}_B${ms}`, parsed);
        }
      } catch {
        // ignore corrupt sidecar row
      }
    }
  }
  return extMap;
}

async function loadParentMeetingEventsMap(env, deps, classCodes = null) {
  const byClass = new Map();
  const extMapPromise = loadEventExtendedSidecarMap(env, deps, classCodes);

  const pushRow = (raw, extMap) => {
    const cc = normalizeClassCode(raw?.class_code || raw?.classCode || '');
    const ms = Math.max(1, Math.floor(Number(raw?.milestone_session ?? raw?.milestoneSession ?? 1)));
    const ext = extMap ? extMap.get(`${cc}_B${ms}`) || null : null;
    const ev = sanitizeEventRow(raw, ext);
    if (!ev.classCode) return;
    if (!byClass.has(ev.classCode)) byClass.set(ev.classCode, []);
    byClass.get(ev.classCode).push(ev);
  };

  if (!isTableDown(env, deps, 'ktn_parent_meeting_events')) {
    let resPromise;
    if (Array.isArray(classCodes)) {
      const clean = Array.from(new Set(classCodes.map(normalizeClassCode).filter(Boolean)));
      if (clean.length === 0) return byClass;
      if (clean.length === 1) {
        resPromise = deps.supabaseRequest(
          env,
          `ktn_parent_meeting_events?class_code=eq.${encodeURIComponent(clean[0])}&order=milestone_session.asc&limit=500`
        ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
      } else {
        resPromise = deps.supabaseRequest(
          env,
          `ktn_parent_meeting_events?class_code=in.(${clean.map((c) => encodeURIComponent(c)).join(',')})&order=milestone_session.asc&limit=5000`
        ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
      }
    } else {
      resPromise = deps.supabaseRequest(
        env,
        'ktn_parent_meeting_events?order=milestone_session.asc&limit=5000'
      ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
    }

    const [res, extMap] = await Promise.all([resPromise, extMapPromise]);
    if (res?.ok && Array.isArray(res.data)) {
      for (const row of res.data) pushRow(row, extMap);
      return byClass;
    }
    if (isMissingTableRes(res)) {
      markTableDown(env, deps, 'ktn_parent_meeting_events');
    }
  }

  const [fbRows, extMap] = await Promise.all([
    fetchAllDlpFallbackRows(env, deps, 'PM_EVT_'),
    extMapPromise
  ]);
  const filterSet = Array.isArray(classCodes) ? new Set(classCodes.map(normalizeClassCode)) : null;
  for (const row of fbRows) {
    const cc = normalizeClassCode(row?.class_code || row?.classCode);
    if (!cc) continue;
    if (filterSet && !filterSet.has(cc)) continue;
    pushRow(row, extMap);
  }
  return byClass;
}

async function loadQueuedPhase1Events(env, deps, nowIso) {
  const extMapPromise = loadEventExtendedSidecarMap(env, deps);
  const mapWithExt = (r, extMap) => {
    const cc = normalizeClassCode(r?.class_code || r?.classCode || '');
    const ms = Math.max(1, Math.floor(Number(r?.milestone_session ?? r?.milestoneSession ?? 1)));
    const ext = extMap ? extMap.get(`${cc}_B${ms}`) || null : null;
    return sanitizeEventRow(r, ext);
  };

  if (!isTableDown(env, deps, 'ktn_parent_meeting_events')) {
    const resPromise = deps.supabaseRequest(
      env,
      `ktn_parent_meeting_events?phase1_status=eq.queued&status=eq.due&phase1_scheduled_for=lte.${encodeURIComponent(nowIso)}&order=phase1_scheduled_for.asc&limit=30`
    ).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
    const [res, extMap] = await Promise.all([resPromise, extMapPromise]);
    if (res?.ok && Array.isArray(res.data)) {
      return res.data.map((r) => mapWithExt(r, extMap));
    }
    if (isMissingTableRes(res)) {
      markTableDown(env, deps, 'ktn_parent_meeting_events');
    }
  }

  const [fbRows, extMap] = await Promise.all([
    fetchAllDlpFallbackRows(env, deps, 'PM_EVT_'),
    extMapPromise
  ]);
  const nowMs = Date.parse(nowIso);
  return fbRows
    .map((r) => mapWithExt(r, extMap))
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
  const cleanMinutes = sanitizeMinutesData(evInput.minutesData ?? evInput.minutes_data ?? null);
  const cleanScheduledDate =
    normalizeYmd(evInput.scheduledDate ?? evInput.scheduled_date ?? '') || null;
  const cleanScheduledByEmail = String(
    evInput.scheduledByEmail ?? evInput.scheduled_by_email ?? ''
  );
  const cleanScheduledAt = evInput.scheduledAt ?? evInput.scheduled_at ?? null;
  const cleanEveningNudgeSentAt =
    evInput.eveningNudgeSentAt ?? evInput.evening_nudge_sent_at ?? null;

  const baseDbRow = {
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

  const fullDbRow = {
    ...baseDbRow,
    scheduled_date: cleanScheduledDate,
    scheduled_by_email: cleanScheduledByEmail,
    scheduled_at: cleanScheduledAt,
    evening_nudge_sent_at: cleanEveningNudgeSentAt,
    minutes_data: cleanMinutes || {}
  };

  const hasExtendedPayload =
    Boolean(cleanScheduledDate) ||
    Boolean(cleanScheduledByEmail) ||
    Boolean(cleanScheduledAt) ||
    Boolean(cleanEveningNudgeSentAt) ||
    Boolean(cleanMinutes) ||
    'scheduledDate' in evInput ||
    'scheduled_date' in evInput ||
    'eveningNudgeSentAt' in evInput ||
    'evening_nudge_sent_at' in evInput ||
    'minutesData' in evInput ||
    'minutes_data' in evInput;

  if (!isTableDown(env, deps, 'ktn_parent_meeting_events')) {
    if (!__pmExtendedEventColsUnavailable) {
      const res = await deps.supabaseRequest(env, 'ktn_parent_meeting_events?on_conflict=id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: fullDbRow
      }).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
      if (res?.ok) return { ok: true, event: sanitizeEventRow(fullDbRow) };
      if (isMissingExtendedEventColumnsRes(res)) {
        __pmExtendedEventColsUnavailable = true;
      } else if (isMissingTableRes(res)) {
        markTableDown(env, deps, 'ktn_parent_meeting_events');
      } else {
        return { ok: false, error: res?.errorText || 'EVENT_SAVE_FAILED' };
      }
    }

    if (__pmExtendedEventColsUnavailable && !isTableDown(env, deps, 'ktn_parent_meeting_events')) {
      const baseRes = await deps.supabaseRequest(env, 'ktn_parent_meeting_events?on_conflict=id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: baseDbRow
      }).catch((err) => ({ ok: false, status: 500, errorText: err?.message }));
      if (baseRes?.ok) {
        if (hasExtendedPayload) {
          await upsertDlpFallbackRow(
            env,
            deps,
            `PM_EXT_${classCode}_B${milestoneSession}`,
            baseDbRow.completed_by_email || cleanScheduledByEmail || 'system@khongtunhi.com',
            classCode,
            'PARENT_MEETING_EVENT_EXT',
            {
              classCode,
              milestoneSession,
              scheduledDate: cleanScheduledDate,
              scheduledByEmail: cleanScheduledByEmail,
              scheduledAt: cleanScheduledAt,
              eveningNudgeSentAt: cleanEveningNudgeSentAt,
              minutesData: cleanMinutes
            },
            nowIso
          ).catch(() => null);
        }
        return { ok: true, event: sanitizeEventRow(fullDbRow) };
      }
      if (isMissingTableRes(baseRes)) {
        markTableDown(env, deps, 'ktn_parent_meeting_events');
      } else {
        return { ok: false, error: baseRes?.errorText || 'EVENT_SAVE_FAILED' };
      }
    }
  }

  const fbRes = await upsertDlpFallbackRow(
    env,
    deps,
    `PM_EVT_${classCode}_B${milestoneSession}`,
    fullDbRow.completed_by_email || cleanScheduledByEmail || 'system@khongtunhi.com',
    classCode,
    'PARENT_MEETING_EVENT',
    fullDbRow,
    nowIso
  ).catch(() => ({ ok: false }));
  return fbRes?.ok
    ? { ok: true, event: sanitizeEventRow(fullDbRow) }
    : { ok: false, error: 'EVENT_SAVE_FAILED' };
}

// ============================================================================
// Tải danh sách lớp, học viên và giáo viên (tái sử dụng bộ lọc chuẩn KTN)
// ============================================================================

async function loadRosterContext(env, deps, scopedClassCodes = null, options = {}) {
  const normEm = typeof deps?.normalizeEmail === 'function' ? deps.normalizeEmail : normalizeEmail;
  const includeInactive = options?.includeInactive === true;
  const activeFilterQs = includeInactive ? '' : 'active=eq.true&';
  const chunkFn = typeof deps?.chunkArray === 'function' ? deps.chunkArray : (arr, sz) => {
    const out = [];
    for (let i = 0; i < arr.length; i += sz) out.push(arr.slice(i, i + sz));
    return out;
  };

  let clsPromise;
  if (Array.isArray(scopedClassCodes)) {
    const clean = Array.from(new Set(scopedClassCodes.map(normalizeClassCode).filter(Boolean)));
    if (clean.length === 0) {
      return {
        classes: [],
        studentsByClass: new Map(),
        studentRecordsByClass: new Map(),
        teachersByClass: new Map(),
        teacherByEmail: new Map(),
        teacherByCode: new Map(),
        inactiveTeacherEmails: new Set()
      };
    }
    const batches = chunkFn(clean, 50);
    clsPromise = Promise.all(
      batches.map((b) =>
        deps.supabaseRequest(
          env,
          `ktn_classes?${activeFilterQs}id=in.(${b.map((c) => encodeURIComponent(c)).join(',')})&select=id,name,teacher_code,teacher_email,schedule,total_lessons,current_lesson,active&order=created_at.asc,id.asc`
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
      `ktn_classes?${activeFilterQs}select=id,name,teacher_code,teacher_email,schedule,total_lessons,current_lesson,active&order=created_at.asc,id.asc&limit=2000`
    ).catch(() => ({ ok: false, data: [] }));
  }

  const singleClassCode =
    Array.isArray(scopedClassCodes) && scopedClassCodes.length === 1
      ? normalizeClassCode(scopedClassCodes[0])
      : '';

  const fetchStudents = async () => {
    if (singleClassCode) {
      const encCls = encodeURIComponent(singleClassCode);
      const sRes = await deps.supabaseRequest(
        env,
        `ktn_students?or=(class_code.eq.${encCls},enrolled_classes.cs.{${encCls}})&select=email,code,name,class_code,aliases,account_status,enrolled_classes&limit=1000`
      ).catch(() => ({ ok: false, status: 500, data: [] }));
      if (sRes?.ok && Array.isArray(sRes.data) && sRes.data.length > 0) return sRes;
      if (sRes && !sRes.ok && sRes.status === 400) {
        const sFallback = await deps.supabaseRequest(
          env,
          `ktn_students?class_code=eq.${encCls}&select=email,code,name,class_code,aliases&limit=1000`
        ).catch(() => ({ ok: false, status: 500, data: [] }));
        if (sFallback?.ok && Array.isArray(sFallback.data) && sFallback.data.length > 0) return sFallback;
      }
    }
    if (typeof deps?.fetchAllKtnStudents !== 'function') return { ok: false, data: [] };
    const r1 = await deps.fetchAllKtnStudents(env, 'email,code,name,class_code,aliases,account_status,enrolled_classes').catch(() => ({ ok: false, status: 500, data: [] }));
    if (r1 && !r1.ok && r1.status === 400) {
      return deps.fetchAllKtnStudents(env, 'email,code,name,class_code,aliases').catch(() => ({ ok: false, data: [] }));
    }
    return r1;
  };

  const fetchTeachers = async (resolvedClasses = null) => {
    if (singleClassCode && Array.isArray(resolvedClasses) && resolvedClasses.length > 0) {
      const encCls = encodeURIComponent(singleClassCode);
      const orParts = [`assigned_classes.cs.{${encCls}}`];
      for (const c of resolvedClasses) {
        const tEm = normEm(c?.teacher_email || '');
        const tCode = String(c?.teacher_code || '').trim();
        if (tEm) orParts.push(`email.eq.${encodeURIComponent(tEm)}`);
        if (tCode) orParts.push(`code.eq.${encodeURIComponent(tCode)}`);
      }
      const dedupOr = Array.from(new Set(orParts)).join(',');
      const tFiltered = await deps.supabaseRequest(
        env,
        `ktn_teachers?or=(${dedupOr})&select=code,email,name,active,aliases,assigned_classes&limit=200`
      ).catch(() => ({ ok: false, status: 500, data: [] }));
      if (tFiltered?.ok && Array.isArray(tFiltered.data) && tFiltered.data.length > 0) return tFiltered;
    }
    const r1 = await deps.supabaseRequest(env, 'ktn_teachers?select=code,email,name,active,aliases,assigned_classes&limit=1000').catch(() => ({ ok: false, status: 500, data: [] }));
    if (r1 && !r1.ok && r1.status === 400) {
      return deps.supabaseRequest(env, 'ktn_teachers?select=code,email,name,active,aliases&limit=1000').catch(() => ({ ok: false, data: [] }));
    }
    return r1;
  };

  let clsRes;
  let stuRes;
  let teaRes;
  let lifeMap;
  if (singleClassCode) {
    const [resolvedCls, resolvedStu, resolvedLife] = await Promise.all([
      clsPromise,
      fetchStudents(),
      typeof deps?.loadAllStudentLifecycleStates === 'function'
        ? deps.loadAllStudentLifecycleStates(env).catch(() => new Map())
        : Promise.resolve(new Map())
    ]);
    clsRes = resolvedCls;
    stuRes = resolvedStu;
    lifeMap = resolvedLife;
    teaRes = await fetchTeachers(clsRes?.ok && Array.isArray(clsRes.data) ? clsRes.data : []);
  } else {
    [clsRes, stuRes, teaRes, lifeMap] = await Promise.all([
      clsPromise,
      fetchStudents(),
      fetchTeachers(),
      typeof deps?.loadAllStudentLifecycleStates === 'function'
        ? deps.loadAllStudentLifecycleStates(env).catch(() => new Map())
        : Promise.resolve(new Map())
    ]);
  }

  const classes = clsRes?.ok && Array.isArray(clsRes.data) ? clsRes.data : [];
  const allStudents = stuRes?.ok && Array.isArray(stuRes.data) ? stuRes.data : [];
  const allTeachers = teaRes?.ok && Array.isArray(teaRes.data) ? teaRes.data : [];

  const studentsByClass = new Map();
  const studentRecordsByClassMap = new Map();
  for (const s of allStudents) {
    const em = normEm(s?.email || '');
    if (!em) continue;
    const lifeStatus = String(lifeMap.get(em)?.status || s?.account_status || s?.status || 'active').toLowerCase();
    if (['deleted', 'suspended', 'archived', 'dropped', 'locked'].includes(lifeStatus)) continue;
    const enrolled = typeof deps?.extractStudentEnrolledClasses === 'function'
      ? deps.extractStudentEnrolledClasses(s)
      : [normalizeClassCode(s?.class_code || '')].filter(Boolean);
    const stuName = String(s?.name || s?.code || em).trim();
    const stuCode = String(s?.code || '').trim();
    for (const rawCode of enrolled) {
      const cCode = normalizeClassCode(rawCode);
      if (!cCode) continue;
      if (!studentsByClass.has(cCode)) studentsByClass.set(cCode, new Set());
      studentsByClass.get(cCode).add(em);
      if (!studentRecordsByClassMap.has(cCode)) studentRecordsByClassMap.set(cCode, new Map());
      if (!studentRecordsByClassMap.get(cCode).has(em)) {
        studentRecordsByClassMap.get(cCode).set(em, {
          email: em,
          code: stuCode,
          name: stuName
        });
      }
    }
  }
  const studentRecordsByClass = new Map();
  for (const [cCode, recMap] of studentRecordsByClassMap.entries()) {
    const arr = Array.from(recMap.values()).sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''), 'vi')
    );
    studentRecordsByClass.set(cCode, arr);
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
    studentRecordsByClass,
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
  scheduledDate = null,
  settings,
  roster,
  nowMs = Date.now(),
  ctx = null,
  dedupeSuffix = ''
}) {
  const classCode = normalizeClassCode(cls?.id || cls?.class_code || '');
  const { studentEmails, teacherEmails, teacherName } = resolveClassRecipients(cls, roster);
  const vnToday = getVnDateParts(nowMs).dateStr;
  const effectiveMeetingDate = normalizeYmd(scheduledDate || '') || (phase === 2 ? vnToday : '');
  const safeSuffix = String(dedupeSuffix || '').trim();
  const vars = {
    classCode,
    className: cls?.name || classCode,
    sessionNum: milestoneSession,
    totalLessons: cls?.total_lessons ?? null,
    teacherName: teacherName || 'Cô giáo',
    scheduledDate: effectiveMeetingDate
  };

  const groupRawTemplate =
    phase === 2
      ? settings.groupMorningTemplate || DEFAULT_GROUP_MORNING_TEMPLATE
      : settings.groupTemplate || DEFAULT_GROUP_TEMPLATE;
  const groupText = renderParentMeetingTemplate(groupRawTemplate, vars);
  const teacherText = renderParentMeetingTemplate(
    phase === 2
      ? `Hôm nay (${formatYmdToVnDisplay(effectiveMeetingDate)}) lớp ${cls?.name || classCode} có buổi họp phụ huynh (Buổi ${milestoneSession}). Khi họp xong, cô gửi biên bản trên hệ thống nhé.`
      : settings.teacherTemplate || DEFAULT_TEACHER_TEMPLATE,
    vars
  );

  // 1. Nhắn vào nhóm chat lớp KTN (idempotent qua clientMessageId)
  let chatResult = { ok: false, skipped: true };
  if (typeof deps?.postSystemMessageToClassChat === 'function') {
    chatResult = await deps.postSystemMessageToClassChat(env, {
      classCode,
      senderEmail: 'system@khongtunhi.com',
      senderName: 'Học Viện Khổng Tử Nhí',
      senderRole: 'teacher',
      clientMessageId: `AUTO-PM-P${phase}-${classCode}-B${milestoneSession}${safeSuffix}`,
      content: groupText
    }).catch(() => ({ ok: false }));
  }

  // 2. Chuông + Web Push cho học viên/phụ huynh (dùng chung tài khoản student)
  let studentPushRes = { ok: true, count: 0 };
  if (studentEmails.length > 0 && typeof deps?.emitBatchTargetedLifecycleNotifications === 'function') {
    const title =
      phase === 2
        ? `Hôm nay họp phụ huynh · ${classCode}`
        : `Tuần họp phụ huynh · ${classCode}`;
    const body =
      phase === 2
        ? `Hôm nay (${formatYmdToVnDisplay(effectiveMeetingDate)}) lớp có buổi họp phụ huynh (Buổi ${milestoneSession}). Xem giờ và link họp trong nhóm lớp nhé.`
        : `Lớp bước vào tuần họp phụ huynh (Buổi ${milestoneSession}). Giờ và link họp cô giáo sẽ nhắn trong nhóm lớp.`;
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
      actionLabel: 'Xem nhóm lớp',
      buildEventId: (em) => `PM_STU_P${phase}_${classCode}_B${milestoneSession}${safeSuffix}_${em}`,
      meta: { milestoneSession, phase },
      ctx
    }).catch(() => ({ ok: false }));
  }

  // 3. Nhắc riêng cho giáo viên phụ trách
  let teacherPushCount = 0;
  if (teacherEmails.length > 0 && typeof deps?.emitTargetedLifecycleNotification === 'function') {
    for (const tEm of teacherEmails) {
      const tRes = await deps.emitTargetedLifecycleNotification(env, {
        eventId: `PM_TEA_P${phase}_${classCode}_B${milestoneSession}${safeSuffix}_${tEm}`,
        type: 'parent_meeting_teacher_reminder',
        eventType: 'parent_meeting_teacher_reminder',
        recipientEmail: tEm,
        recipientRole: 'teacher',
        senderEmail: 'system@khongtunhi.com',
        classCode,
        title:
          phase === 2
            ? `Hôm nay họp phụ huynh · ${classCode} (Buổi ${milestoneSession})`
            : `Tuần họp phụ huynh · ${classCode} (Buổi ${milestoneSession})`,
        body: teacherText,
        actionUrl: `/custom-page/so-lien-lac-test#/teacher/classes?class=${encodeURIComponent(classCode)}&meetings=1`,
        actionLabel: 'Xem lịch họp',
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
    const rawPrevSessionNum = payload?.prevSessionNum ?? payload?.previousSessionNum;
    const prevSessionNum =
      rawPrevSessionNum !== undefined && rawPrevSessionNum !== null
        ? Math.floor(Number(rawPrevSessionNum))
        : taughtSessionNum > 0 && nextSessionNum > taughtSessionNum + 1
          ? taughtSessionNum
          : 0;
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

    let targetMilestone = 0;
    if (Number.isInteger(prevSessionNum) && prevSessionNum > 0 && prevSessionNum < nextSessionNum) {
      const matched = expandMilestonesUpTo(cfg, nextSessionNum).filter(
        (m) => m > prevSessionNum && m <= nextSessionNum
      );
      if (matched.length === 0) {
        return { ok: true, skipped: true, reason: 'NOT_A_MILESTONE' };
      }
      targetMilestone = matched[matched.length - 1];
    } else if (isMilestoneSession(cfg, nextSessionNum)) {
      targetMilestone = nextSessionNum;
    } else {
      return { ok: true, skipped: true, reason: 'NOT_A_MILESTONE' };
    }

    const existingEvents = eventsMap.get(classCode) || [];
    const existing = existingEvents.find((e) => e.milestoneSession === targetMilestone);
    if (existing) {
      return { ok: true, skipped: true, reason: 'EVENT_ALREADY_EXISTS', event: existing };
    }

    const nextSendMs = computeNextSendEpochMs(nowMs, settings);
    const nowIso = new Date(nowMs).toISOString();

    if (nextSendMs !== null) {
      // Đang trong giờ yên tĩnh -> xếp hàng gửi vào sendTime sáng hôm sau
      const queuedRes = await upsertParentMeetingEvent(env, deps, {
        classCode,
        milestoneSession: targetMilestone,
        status: 'due',
        phase1Status: 'queued',
        phase1ScheduledFor: new Date(nextSendMs).toISOString(),
        triggeredBy: 'taught_queued_quiet_hours',
        createdAt: nowIso
      });
      return {
        ok: Boolean(queuedRes.ok),
        queued: true,
        milestoneSession: targetMilestone,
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
      milestoneSession: targetMilestone,
      phase: 1,
      settings,
      roster,
      nowMs,
      ctx: payload?.ctx || null
    });

    const saved = await upsertParentMeetingEvent(env, deps, {
      classCode,
      milestoneSession: targetMilestone,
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
      milestoneSession: targetMilestone,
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
  const curMin = vn.hours * 60 + vn.minutes;
  const maxDispatchesPerTick = 8;

  const settings = await loadParentMeetingSettings(env, deps);
  let queuedDispatched = 0;
  let phase2Dispatched = 0;
  let eveningDispatched = 0;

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
        scheduledDate: ev.scheduledDate || null,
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

  // 2. Nhịp 2 sáng (08:00): nhắc trong ngày họp (ưu tiên scheduledDate do GV chốt; nếu chưa chốt thì theo ngày có lịch học Buổi mốc)
  let morningSkippedReason = null;
  if (!settings.morningReminderEnabled) {
    morningSkippedReason = 'morning_disabled';
  } else {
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

          const clsEvents = eventsMap.get(cc) || [];
          const dueEvents = clsEvents.filter(
            (e) => e.status === 'due' && !e.phase2SentAt
          );
          if (dueEvents.length === 0) continue;

          // CHỈ gửi Nhịp 2 ("Hôm nay họp phụ huynh") cho phụ huynh khi giáo viên đã chọn ngày cố định trùng hôm nay.
          // Lớp đang để chế độ Linh hoạt trong tuần (scheduledDate === null) không báo nhầm ngày dạy thường thành ngày họp.
          const targetEv = dueEvents.find((e) => e.scheduledDate === todayYmd) || null;
          if (!targetEv) continue;

          const sched = scheduleMap.get(cc);
          if (sched && sched.status === 'confirmed' && !taughtTodaySet.has(cc) && typeof deps?.computeUpcomingClassSessions === 'function') {
            const upcoming = deps.computeUpcomingClassSessions(sched, nowMs, 3);
            const todaySess = Array.isArray(upcoming)
              ? upcoming.find((s) => s && !s.isCancelled && String(s.date || '') === todayYmd)
              : null;
            if (todaySess && (Number(todaySess.startEpochMs) - nowMs) / 60000 <= 35) {
              continue;
            }
          }

          if (queuedDispatched + phase2Dispatched >= maxDispatchesPerTick) {
            deferredAny = true;
            break;
          }

          await dispatchReminderPhase({
            env,
            deps,
            cls,
            milestoneSession: targetEv.milestoneSession,
            phase: 2,
            scheduledDate: targetEv.scheduledDate || todayYmd,
            settings,
            roster,
            nowMs,
            ctx: options?.ctx || null
          });
          await upsertParentMeetingEvent(env, deps, {
            ...targetEv,
            phase1Status: targetEv.phase1Status === 'sent' ? 'sent' : targetEv.phase1Status,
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

  // 3. Nhắc nhẹ riêng Giáo viên lúc 20:00 tối ngày họp nếu hết tối chưa gửi biên bản (không làm phiền phụ huynh)
  let eveningSkippedReason = null;
  const qStartMin = parseHHMMToMinutes(settings.quietStart || '21:00');
  const eveningStartMin = Math.max(18 * 60, qStartMin - 60); // mặc định 20:00–21:00 VN
  const inEveningWindow =
    options.forceEvening === true || (curMin >= eveningStartMin && curMin < qStartMin);
  if (!inEveningWindow) {
    eveningSkippedReason = 'outside_evening_window';
  } else {
    const eveMarkerId = `PM_EVENING_RUN_${todayYmd}`;
    let eveAlreadyRan = false;
    if (options.forceEvening !== true) {
      const mRes = await deps.supabaseRequest(
        env,
        `ktn_dlp_alerts?room_id=eq.${PARENT_MEETING_CRON_MARKER_ROOM_ID}&id=eq.${encodeURIComponent(eveMarkerId)}&select=id&limit=1`
      ).catch(() => ({ ok: false, data: [] }));
      eveAlreadyRan = Boolean(mRes?.ok && Array.isArray(mRes.data) && mRes.data.length > 0);
    }
    if (eveAlreadyRan) {
      eveningSkippedReason = 'already_ran_today';
    } else {
      const roster = await ensureRoster();
      const [configMap, eventsMap, eveScheduleMap] = await Promise.all([
        loadClassConfigsMap(env, deps),
        loadParentMeetingEventsMap(env, deps),
        typeof deps?.loadAllClassScheduleConfigs === 'function'
          ? deps.loadAllClassScheduleConfigs(env).catch(() => new Map())
          : Promise.resolve(new Map())
      ]);
      let deferredEve = false;
      for (const cls of roster.classes) {
        const cc = normalizeClassCode(cls?.id);
        if (!cc) continue;
        const rawCfg = configMap.get(cc);
        if (!rawCfg) continue;
        const cfg = sanitizeClassConfigRow(rawCfg, cls, settings);
        if (!cfg.enabled || cfg.reviewStatus !== 'approved') continue;

        const clsEvents = eventsMap.get(cc) || [];
        const suggestedForEve = resolveSuggestedMeetingDate(
          eveScheduleMap.get(cc),
          nowMs,
          todayYmd,
          deps,
          clsEvents
        );
        const targetEv = clsEvents.find((e) => {
          if (e.status !== 'due' || e.eveningNudgeSentAt) return false;
          if (e.scheduledDate) return e.scheduledDate === todayYmd;
          const refIso = e.phase1SentAt || e.createdAt || e.lastRemindedAt || '';
          const refYmd = refIso ? getVnDateParts(refIso).dateStr : '';
          const { weekEndYmd } = computeVnWeekBounds(refYmd || suggestedForEve || todayYmd);
          return Boolean(weekEndYmd && weekEndYmd === todayYmd);
        });
        if (!targetEv) continue;

        const { teacherEmails, teacherName } = resolveClassRecipients(cls, roster);
        if (teacherEmails.length === 0) continue;
        if (queuedDispatched + phase2Dispatched + eveningDispatched >= maxDispatchesPerTick) {
          deferredEve = true;
          break;
        }

        const isPinnedEvening = Boolean(targetEv.scheduledDate && targetEv.scheduledDate === todayYmd);
        const eveBody = renderParentMeetingTemplate(
          isPinnedEvening ? DEFAULT_TEACHER_EVENING_TEMPLATE : DEFAULT_TEACHER_EVENING_FLEX_TEMPLATE,
          {
            classCode: cc,
            className: cls?.name || cc,
            sessionNum: targetEv.milestoneSession,
            totalLessons: cls?.total_lessons ?? null,
            teacherName: teacherName || 'Cô giáo',
            scheduledDate: targetEv.scheduledDate || todayYmd
          }
        );
        const eveTitle = isPinnedEvening
          ? `Biên bản họp phụ huynh · ${cc} (Buổi ${targetEv.milestoneSession})`
          : `Nhắc nhẹ cuối tuần · ${cc} (Buổi ${targetEv.milestoneSession})`;

        if (typeof deps?.emitTargetedLifecycleNotification === 'function') {
          for (const tEm of teacherEmails) {
            await deps.emitTargetedLifecycleNotification(env, {
              eventId: `PM_TEA_EVE_${cc}_B${targetEv.milestoneSession}_${tEm}_${todayYmd}`,
              type: 'parent_meeting_teacher_reminder',
              eventType: 'parent_meeting_teacher_reminder',
              recipientEmail: tEm,
              recipientRole: 'teacher',
              senderEmail: 'system@khongtunhi.com',
              classCode: cc,
              title: eveTitle,
              body: eveBody,
              actionUrl: `/custom-page/so-lien-lac-test#/teacher/classes?class=${encodeURIComponent(cc)}&meetings=1`,
              actionLabel: 'Gửi biên bản',
              allowSelfPush: true,
              meta: { milestoneSession: targetEv.milestoneSession, eveningReminder: true },
              ctx: options?.ctx || null
            }).catch(() => null);
          }
        }

        await upsertParentMeetingEvent(env, deps, {
          ...targetEv,
          eveningNudgeSentAt: nowIso
        });
        eveningDispatched += 1;
      }

      if (!deferredEve) {
        await deps.supabaseRequest(env, 'ktn_dlp_alerts?on_conflict=id', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body: {
            id: eveMarkerId,
            room_id: PARENT_MEETING_CRON_MARKER_ROOM_ID,
            sender_email: 'cron@khongtunhi.com',
            sender_name: 'PARENT_MEETING_EVENING',
            sender_role: 'system',
            blocked_content: JSON.stringify({ todayYmd, eveningDispatched, createdAt: nowIso }),
            reason: 'PARENT_MEETING_EVENING_RUN',
            resolved: true,
            created_at: nowIso
          }
        }).catch(() => null);
      }
    }
  }

  return {
    ok: true,
    todayYmd,
    queuedDispatched,
    phase2Dispatched,
    eveningDispatched,
    morningSkippedReason,
    eveningSkippedReason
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
    let followUpCount = 0;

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
      if (summary.hasFollowUpNeed) followUpCount += 1;
    }
    return { dueOrOverdueCount, overdueCount, pendingReviewCount, followUpCount };
  } catch {
    return { dueOrOverdueCount: 0, overdueCount: 0, pendingReviewCount: 0, followUpCount: 0 };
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
    let isSameOriginR2 = false;
    try {
      const parsedExt = new URL(externalUrl);
      const reqHost = new URL(request.url).hostname.toLowerCase();
      const extHost = parsedExt.hostname.toLowerCase();
      if (
        parsedExt.pathname.startsWith('/api/ktn/media/r2/') &&
        (extHost === reqHost || extHost === 'khongtunhi.com' || extHost.endsWith('.khongtunhi.com'))
      ) {
        isSameOriginR2 = true;
      }
    } catch {
      isSameOriginR2 = false;
    }
    if (!isSameOriginR2 && !trustedPrefixes.some((p) => externalUrl.startsWith(p))) {
      return '';
    }
  }
  return externalUrl;
}

function sanitizeMinutesFileUrlLocal(raw, request, env) {
  const str = String(raw || '').trim();
  if (!str) return '';
  const storageUrl = sanitizeProofImageUrlLocal(str, request, env);
  if (storageUrl) return storageUrl;
  return sanitizeSafeHttpsUrl(str, false);
}

function resolveSuggestedMeetingDate(sched, nowMs, todayYmd, deps, classEvents = null) {
  let refMs = nowMs;
  let refYmd = todayYmd;
  if (Array.isArray(classEvents) && classEvents.length > 0) {
    const dueEvs = classEvents
      .map((e) => sanitizeEventRow(e))
      .filter((e) => e.status === 'due')
      .sort((a, b) => b.milestoneSession - a.milestoneSession);
    const activeDue = dueEvs[0];
    const refIso = activeDue?.phase1SentAt || activeDue?.createdAt || activeDue?.lastRemindedAt || '';
    const parsedMs = refIso ? Date.parse(refIso) : NaN;
    if (Number.isFinite(parsedMs)) {
      refMs = parsedMs;
      refYmd = getVnDateParts(parsedMs).dateStr || todayYmd;
    }
  }
  if (sched && sched.status === 'confirmed' && typeof deps?.computeUpcomingClassSessions === 'function') {
    try {
      const upcoming = deps.computeUpcomingClassSessions(sched, refMs, 5);
      if (Array.isArray(upcoming)) {
        const hit = upcoming.find(
          (s) => s && !s.isCancelled && normalizeYmd(s.date) && normalizeYmd(s.date) >= refYmd
        );
        if (hit) return normalizeYmd(hit.date);
      }
    } catch {
      // fallback to refYmd
    }
  }
  return refYmd;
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

  const nowMs = Date.now();
  const todayYmd = getVnDateParts(nowMs).dateStr;
  const normEm = typeof deps?.normalizeEmail === 'function' ? deps.normalizeEmail : normalizeEmail;

  // 0. GET /api/ktn/parent-meetings/student-active (Dành cho Học viên / Phụ huynh xem lịch họp của lớp đang theo học)
  if (path === '/api/ktn/parent-meetings/student-active' && method === 'GET') {
    if (session.role !== 'student') {
      return deps.jsonResponse({
        ok: false,
        error: 'STUDENT_ONLY',
        message: 'Chỉ tài khoản Học viên / Phụ huynh dùng mục này.'
      }, 403);
    }
    const studentEmail = normEm(session.email || '');
    if (!studentEmail) {
      return deps.jsonResponse({ ok: true, todayYmd, meetings: [] });
    }

    let stuRow = null;
    let directRes = await deps.supabaseRequest(
      env,
      `ktn_students?email=eq.${encodeURIComponent(studentEmail)}&select=email,code,name,class_code,aliases,account_status,enrolled_classes&limit=1`
    ).catch(() => ({ ok: false, status: 500, data: [] }));
    if (directRes && !directRes.ok && directRes.status === 400) {
      directRes = await deps.supabaseRequest(
        env,
        `ktn_students?email=eq.${encodeURIComponent(studentEmail)}&select=email,code,name,class_code,aliases&limit=1`
      ).catch(() => ({ ok: false, status: 500, data: [] }));
    }
    if (directRes?.ok && Array.isArray(directRes.data) && directRes.data[0]) {
      stuRow = directRes.data[0];
    } else if (typeof deps?.fetchAllKtnStudents === 'function') {
      let allStuRes = await deps.fetchAllKtnStudents(
        env,
        'email,code,name,class_code,aliases,account_status,enrolled_classes'
      ).catch(() => ({ ok: false, status: 500, data: [] }));
      if (allStuRes && !allStuRes.ok && allStuRes.status === 400) {
        allStuRes = await deps.fetchAllKtnStudents(
          env,
          'email,code,name,class_code,aliases'
        ).catch(() => ({ ok: false, status: 500, data: [] }));
      }
      if (allStuRes?.ok && Array.isArray(allStuRes.data)) {
        stuRow = allStuRes.data.find((r) => normEm(r?.email || '') === studentEmail) || null;
      }
    }
    if (!stuRow) {
      return deps.jsonResponse({ ok: true, todayYmd, meetings: [] });
    }

    const rawEnrolled =
      typeof deps?.extractStudentEnrolledClasses === 'function'
        ? deps.extractStudentEnrolledClasses(stuRow)
        : [normalizeClassCode(stuRow?.class_code || '')].filter(Boolean);
    const enrolledCodes = Array.from(new Set(rawEnrolled.map(normalizeClassCode).filter(Boolean)));
    if (enrolledCodes.length === 0) {
      return deps.jsonResponse({ ok: true, todayYmd, meetings: [] });
    }

    const [settings, roster, configMap, eventsMap, scheduleMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps, enrolledCodes),
      loadClassConfigsMap(env, deps, enrolledCodes),
      loadParentMeetingEventsMap(env, deps, enrolledCodes),
      typeof deps?.loadAllClassScheduleConfigs === 'function'
        ? deps.loadAllClassScheduleConfigs(env).catch(() => new Map())
        : Promise.resolve(new Map())
    ]);

    const meetings = [];
    for (const cls of roster.classes) {
      const cc = normalizeClassCode(cls?.id);
      if (!cc) continue;
      const clsEvents = eventsMap.get(cc) || [];
      const suggestedDate = resolveSuggestedMeetingDate(scheduleMap.get(cc), nowMs, todayYmd, deps, clsEvents);
      const summary = computeClassParentMeetingSummary(
        cls,
        configMap.get(cc) || null,
        clsEvents,
        settings,
        todayYmd,
        { suggestedMeetingDate: suggestedDate }
      );
      if (!summary.config.enabled || summary.config.reviewStatus !== 'approved') continue;
      if (!summary.activeDueEvent) continue;

      const { teacherName } = resolveClassRecipients(cls, roster);
      const schedDate = summary.activeDueEvent.scheduledDate || null;
      const effectiveDate = schedDate || suggestedDate || null;
      meetings.push({
        classCode: summary.classCode,
        className: summary.className,
        milestoneSession: summary.activeDueEvent.milestoneSession,
        totalLessons: summary.totalLessons,
        scheduledDate: schedDate,
        suggestedMeetingDate: suggestedDate || null,
        effectiveDate,
        weekStartYmd: summary.flexibleWeekStart || null,
        weekEndYmd: summary.flexibleWeekEnd || null,
        isFlexibleWeek: !schedDate,
        isToday: Boolean(schedDate && schedDate === todayYmd),
        teacherName: teacherName || 'Cô giáo'
      });
    }

    return deps.jsonResponse({ ok: true, todayYmd, meetings });
  }

  if (!['admin', 'teacher'].includes(session.role)) {
    return deps.jsonResponse({
      ok: false,
      error: 'FORBIDDEN',
      message: 'Bạn không có quyền truy cập khu vực họp phụ huynh.'
    }, 403);
  }

  // 1. POST /api/ktn/parent-meetings/cron-remind
  if (isCronRoute) {
    if (session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý có quyền kích hoạt nhắc tự động.' }, 403);
    }
    const body = await request.json().catch(() => ({}));
    const result = await runParentMeetingReminderCron(env, deps, {
      nowMs: Number.isFinite(Number(body?.nowMs)) ? Number(body.nowMs) : nowMs,
      forceMorning: body?.forceMorning === true,
      forceEvening: body?.forceEvening === true,
      ctx
    });
    return deps.jsonResponse(result);
  }

  // 2. GET /api/ktn/parent-meetings/overview (Admin only)
  if (path === '/api/ktn/parent-meetings/overview' && method === 'GET') {
    if (session.role !== 'admin') {
      return deps.jsonResponse({ ok: false, error: 'ADMIN_ONLY', message: 'Chỉ Quản lý được xem tổng quan họp phụ huynh.' }, 403);
    }
    const [settings, roster, configMap, eventsMap, scheduleMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps),
      loadClassConfigsMap(env, deps),
      loadParentMeetingEventsMap(env, deps),
      typeof deps?.loadAllClassScheduleConfigs === 'function'
        ? deps.loadAllClassScheduleConfigs(env).catch(() => new Map())
        : Promise.resolve(new Map())
    ]);

    const counts = {
      totalClasses: 0,
      pendingReview: 0,
      due: 0,
      overdue: 0,
      completedAll: 0,
      upcoming: 0,
      disabled: 0,
      noMilestones: 0,
      followUp: 0
    };

    const classSummaries = roster.classes.map((cls) => {
      const cc = normalizeClassCode(cls?.id);
      const clsEvents = eventsMap.get(cc) || [];
      const suggestedDate = resolveSuggestedMeetingDate(scheduleMap.get(cc), nowMs, todayYmd, deps, clsEvents);
      const summary = computeClassParentMeetingSummary(
        cls,
        configMap.get(cc) || null,
        clsEvents,
        settings,
        todayYmd,
        { suggestedMeetingDate: suggestedDate }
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
      if (summary.hasFollowUpNeed) counts.followUp += 1;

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

    const [settings, roster, configMap, eventsMap, scheduleMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps, assignedCodes),
      loadClassConfigsMap(env, deps, assignedCodes),
      loadParentMeetingEventsMap(env, deps, assignedCodes),
      typeof deps?.loadAllClassScheduleConfigs === 'function'
        ? deps.loadAllClassScheduleConfigs(env).catch(() => new Map())
        : Promise.resolve(new Map())
    ]);

    const classes = roster.classes.map((cls) => {
      const cc = normalizeClassCode(cls?.id);
      const clsEvents = eventsMap.get(cc) || [];
      const suggestedDate = resolveSuggestedMeetingDate(scheduleMap.get(cc), nowMs, todayYmd, deps, clsEvents);
      return {
        ...computeClassParentMeetingSummary(
          cls,
          configMap.get(cc) || null,
          clsEvents,
          settings,
          todayYmd,
          { suggestedMeetingDate: suggestedDate }
        ),
        studentCount: (roster.studentRecordsByClass?.get(cc) || []).length
      };
    });

    return deps.jsonResponse({ ok: true, todayYmd, classes });
  }

  // Routes scoped to /api/ktn/parent-meetings/classes/:classCode...
  const clsMatch = path.match(/^\/api\/ktn\/parent-meetings\/classes\/([^/]+)(?:\/(complete|schedule|nudge-teacher|send-now))?$/i);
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
    const [settings, roster, configMap, eventsMap, scheduleMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps, [classCode], { includeInactive: session.role === 'admin' }),
      loadClassConfigsMap(env, deps, [classCode]),
      loadParentMeetingEventsMap(env, deps, [classCode]),
      typeof deps?.loadAllClassScheduleConfigs === 'function'
        ? deps.loadAllClassScheduleConfigs(env).catch(() => new Map())
        : Promise.resolve(new Map())
    ]);
    const cls = roster.classes.find((c) => normalizeClassCode(c.id) === classCode);
    if (!cls) {
      return deps.jsonResponse({ ok: false, error: 'CLASS_NOT_FOUND', message: `Không tìm thấy lớp ${classCode}.` }, 404);
    }
    const clsEvents = eventsMap.get(classCode) || [];
    const suggestedDate = resolveSuggestedMeetingDate(scheduleMap.get(classCode), nowMs, todayYmd, deps, clsEvents);
    const summary = computeClassParentMeetingSummary(
      cls,
      configMap.get(classCode) || null,
      clsEvents,
      settings,
      todayYmd,
      { suggestedMeetingDate: suggestedDate }
    );
    const { studentEmails, teacherEmails, teacherName } = resolveClassRecipients(cls, roster);
    const students = roster.studentRecordsByClass?.get(classCode) || [];
    return deps.jsonResponse({
      ok: true,
      todayYmd,
      classItem: {
        ...cls,
        teacherName: teacherName || 'Chưa phân công',
        teacherEmail: teacherEmails[0] || normalizeEmail(cls?.teacher_email || ''),
        studentCount: studentEmails.length
      },
      students,
      summary: {
        ...summary,
        studentCount: studentEmails.length
      },
      settings
    });
  }

  // 6.5 POST /api/ktn/parent-meetings/classes/:classCode/schedule (Linh hoạt trong tuần hoặc chốt 1 ngày cụ thể)
  if (subAction === 'schedule' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const isFlexibleReq = body?.flexibleWeek === true || body?.mode === 'flexible_week';
    const scheduledDate = isFlexibleReq
      ? null
      : normalizeYmd(body?.scheduledDate ?? body?.scheduled_date ?? '');
    if (!isFlexibleReq && !scheduledDate) {
      return deps.jsonResponse({
        ok: false,
        error: 'INVALID_SCHEDULED_DATE',
        message: 'Vui lòng chọn ngày hẹn họp hợp lệ (YYYY-MM-DD) hoặc chọn Linh hoạt trong tuần.'
      }, 400);
    }
    if (!isFlexibleReq && session.role === 'teacher' && scheduledDate < todayYmd) {
      return deps.jsonResponse({
        ok: false,
        error: 'PAST_SCHEDULED_DATE',
        message: 'Ngày hẹn họp không thể nằm ở quá khứ.'
      }, 400);
    }

    const [settings, roster, configMap, eventsMap, scheduleMap] = await Promise.all([
      loadParentMeetingSettings(env, deps),
      loadRosterContext(env, deps, [classCode]),
      loadClassConfigsMap(env, deps, [classCode]),
      loadParentMeetingEventsMap(env, deps, [classCode]),
      typeof deps?.loadAllClassScheduleConfigs === 'function'
        ? deps.loadAllClassScheduleConfigs(env).catch(() => new Map())
        : Promise.resolve(new Map())
    ]);
    const cls = roster.classes.find((c) => normalizeClassCode(c.id) === classCode);
    if (!cls) {
      return deps.jsonResponse({ ok: false, error: 'CLASS_NOT_FOUND', message: `Không tìm thấy lớp ${classCode}.` }, 404);
    }

    const existingEvents = eventsMap.get(classCode) || [];
    const preSummary = computeClassParentMeetingSummary(
      cls,
      configMap.get(classCode) || null,
      existingEvents,
      settings,
      todayYmd
    );
    const rawMs = Math.floor(Number(body?.milestoneSession || body?.milestone_session || 0));
    const milestoneSession =
      Number.isInteger(rawMs) && rawMs >= 1
        ? rawMs
        : preSummary.activeDueEvent?.milestoneSession ||
          preSummary.exactMilestoneSession ||
          preSummary.nextMilestone ||
          0;
    if (!Number.isInteger(milestoneSession) || milestoneSession < 1 || milestoneSession > 500) {
      return deps.jsonResponse({
        ok: false,
        error: 'INVALID_MILESTONE',
        message: 'Chưa xác định được mốc buổi họp phụ huynh của lớp.'
      }, 400);
    }

    const existing = existingEvents.find((e) => e.milestoneSession === milestoneSession) || null;
    if (existing?.status === 'completed') {
      return deps.jsonResponse({
        ok: false,
        error: 'MEETING_ALREADY_COMPLETED',
        message: 'Kỳ họp này đã gửi biên bản hoàn tất.'
      }, 400);
    }

    const nowIso = new Date(nowMs).toISOString();
    const prevDate = existing?.scheduledDate || null;
    const dateChanged = prevDate !== scheduledDate;
    const saveRes = await upsertParentMeetingEvent(env, deps, {
      ...(existing || {}),
      classCode,
      milestoneSession,
      status: 'due',
      phase1Status: existing?.phase1Status || 'sent',
      phase1SentAt: existing?.phase1SentAt || nowIso,
      phase2SentAt: dateChanged ? null : existing?.phase2SentAt || null,
      scheduledDate,
      scheduledByEmail: session.email,
      scheduledAt: nowIso,
      eveningNudgeSentAt: dateChanged ? null : existing?.eveningNudgeSentAt || null,
      triggeredBy: existing?.triggeredBy || 'teacher_scheduled',
      createdAt: existing?.createdAt || nowIso
    });
    if (!saveRes.ok) {
      return deps.jsonResponse({
        ok: false,
        error: 'SCHEDULE_SAVE_FAILED',
        message: 'Không thể lưu ngày hẹn họp phụ huynh.'
      }, 502);
    }

    const shouldNotifyChat =
      dateChanged &&
      ((Boolean(scheduledDate) && body?.notifyClassChat !== false) ||
        (!scheduledDate && Boolean(prevDate) && body?.notifyClassChat !== false));
    let chatNotified = false;
    if (shouldNotifyChat) {
      const clsDisplay = cls.name || classCode;
      const vnDate = scheduledDate ? formatYmdToVnDisplay(scheduledDate) : '';
      const prevVnDate = prevDate ? formatYmdToVnDisplay(prevDate) : '';
      const revTag = `${scheduledDate || 'FLEX'}-${Math.floor(nowMs / 1000)}`;
      const { studentEmails } = resolveClassRecipients(cls, roster);
      let msgText = '';
      let pushTitle = '';
      let pushBody = '';
      if (!scheduledDate && prevDate) {
        msgText = `Cập nhật lịch họp phụ huynh lớp ${clsDisplay} (Buổi ${milestoneSession}): thay đổi lịch ngày ${prevVnDate} sang hẹn linh hoạt trong tuần. Cô giáo sẽ nhắn lại khung giờ mới trong nhóm lớp ạ.`;
        pushTitle = `Cập nhật lịch họp · ${classCode}`;
        pushBody = `Cô giáo sẽ nhắn lại ngày giờ họp phụ huynh mới của lớp ${clsDisplay} trong nhóm lớp.`;
      } else if (prevDate && scheduledDate) {
        msgText = `Cập nhật lịch họp phụ huynh lớp ${clsDisplay} (Buổi ${milestoneSession}): chuyển từ ngày ${prevVnDate} sang ngày ${vnDate}. Giờ và link họp cô giáo sẽ nhắn trong nhóm lớp ạ.`;
        pushTitle = `Đổi lịch họp phụ huynh · ${classCode}`;
        pushBody = `Lớp ${clsDisplay} chuyển lịch họp sang ngày ${vnDate}. Xem giờ mới trong nhóm lớp.`;
      } else if (scheduledDate) {
        msgText = `Lịch họp phụ huynh lớp ${clsDisplay} (Buổi ${milestoneSession}): ngày ${vnDate}. Giờ và link họp cô giáo sẽ nhắn trong nhóm lớp nhé.`;
        pushTitle = `Họp phụ huynh ${vnDate} · ${classCode}`;
        pushBody = `Lớp ${clsDisplay} (Buổi ${milestoneSession}) họp ngày ${vnDate}. Xem giờ và link trong nhóm lớp.`;
      }
      if (msgText && typeof deps?.postSystemMessageToClassChat === 'function') {
        const cRes = await deps.postSystemMessageToClassChat(env, {
          classCode,
          senderEmail: session.email || 'system@khongtunhi.com',
          senderName: session.name || 'Học Viện Khổng Tử Nhí',
          senderRole: session.role === 'teacher' ? 'teacher' : 'admin',
          clientMessageId: `AUTO-PM-SCHED-${classCode}-B${milestoneSession}-${revTag}`,
          content: msgText
        }).catch(() => ({ ok: false }));
        chatNotified = Boolean(cRes?.ok);
      }
      if (pushTitle && studentEmails.length > 0 && typeof deps?.emitBatchTargetedLifecycleNotifications === 'function') {
        await deps.emitBatchTargetedLifecycleNotifications(env, {
          recipientEmails: studentEmails,
          recipientRole: 'student',
          senderEmail: session.email || 'system@khongtunhi.com',
          type: 'parent_meeting_reminder',
          eventType: 'parent_meeting_reminder',
          classCode,
          roomId: `class:${classCode}`,
          title: pushTitle,
          body: pushBody,
          actionUrl: `/custom-page/so-lien-lac-test#/chat?room=${encodeURIComponent(`class:${classCode}`)}`,
          actionLabel: 'Xem nhóm lớp',
          buildEventId: (em) => `PM_STU_SCHED_${classCode}_B${milestoneSession}_${revTag}_${em}`,
          meta: { milestoneSession, scheduledDate },
          ctx
        }).catch(() => null);
      }
    }

    const updatedEvents = [
      ...existingEvents.filter((e) => e.milestoneSession !== milestoneSession),
      saveRes.event
    ];
    const suggestedDate = resolveSuggestedMeetingDate(scheduleMap.get(classCode), nowMs, todayYmd, deps, updatedEvents);
    const summary = computeClassParentMeetingSummary(
      cls,
      configMap.get(classCode) || null,
      updatedEvents,
      settings,
      todayYmd,
      { suggestedMeetingDate: suggestedDate }
    );
    return deps.jsonResponse({
      ok: true,
      chatNotified,
      event: saveRes.event,
      summary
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
      body?.reviewStatus === 'pending' || body?.reviewStatus === 'approved'
        ? body.reviewStatus
        : prevCfg.reviewStatus || 'approved';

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

    const rawInMinutes =
      body?.minutesData && typeof body.minutesData === 'object' && !Array.isArray(body.minutesData)
        ? body.minutesData
        : body?.minutes_data && typeof body.minutes_data === 'object' && !Array.isArray(body.minutes_data)
          ? body.minutes_data
          : null;
    const requireStructured = body?.requireStructuredMinutes === true || Boolean(rawInMinutes);

    const rawMinutesFileUrl = String(
      rawInMinutes?.minutesFileUrl ?? rawInMinutes?.minutes_file_url ?? body?.minutesFileUrl ?? ''
    ).trim();
    let minutesFileUrl = '';
    if (rawMinutesFileUrl) {
      minutesFileUrl = sanitizeMinutesFileUrlLocal(rawMinutesFileUrl, request, env);
      if (!minutesFileUrl) {
        return deps.jsonResponse({
          ok: false,
          error: 'INVALID_MINUTES_FILE_URL',
          message: 'Đường dẫn tệp biên bản đính kèm chưa hợp lệ.'
        }, 400);
      }
    }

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
    const hasProofField = 'proofImageUrl' in body || 'proof_image_url' in body;
    const finalProofUrl =
      proofImageUrl ||
      (mode === 'edit' && hasProofField ? '' : existing?.proofImageUrl || '');

    if (session.role === 'teacher' && mode !== 'edit' && !finalProofUrl) {
      return deps.jsonResponse({
        ok: false,
        error: 'MEETING_PROOF_IMAGE_REQUIRED',
        message: 'Vui lòng đính kèm ảnh minh chứng buổi họp phụ huynh trước khi gửi biên bản.'
      }, 400);
    }

    const inClassSummary = String(
      rawInMinutes?.classSummary ?? rawInMinutes?.class_summary ?? body?.classSummary ?? ''
    ).trim().slice(0, 1500);
    const inParentFeedback = String(
      rawInMinutes?.parentFeedback ?? rawInMinutes?.parent_feedback ?? body?.parentFeedback ?? ''
    ).trim().slice(0, 1500);

    if (session.role === 'teacher' && mode !== 'edit' && requireStructured) {
      if (inClassSummary.length < 3) {
        return deps.jsonResponse({
          ok: false,
          error: 'MEETING_SUMMARY_REQUIRED',
          message: 'Vui lòng nhập tóm tắt tình hình học tập của lớp.'
        }, 400);
      }
      if (inParentFeedback.length < 2) {
        return deps.jsonResponse({
          ok: false,
          error: 'MEETING_FEEDBACK_REQUIRED',
          message: 'Vui lòng nhập ý kiến phụ huynh hoặc chọn "Phụ huynh đồng thuận, không có đề xuất thêm".'
        }, 400);
      }
    }

    const classStudents = roster.studentRecordsByClass?.get(classCode) || [];
    let finalMinutesData = existing?.minutesData || null;
    if (rawInMinutes || inClassSummary || inParentFeedback || minutesFileUrl) {
      const rawAttEmails = Array.isArray(
        rawInMinutes?.attendedStudentEmails ?? rawInMinutes?.attended_student_emails
      )
        ? (rawInMinutes.attendedStudentEmails ?? rawInMinutes.attended_student_emails)
        : null;
      let attendedStudentEmails = existing?.minutesData?.attendedStudentEmails || [];
      let totalStudents = classStudents.length;
      let attendedCount = 0;
      let absentStudentNames = [];

      if (rawAttEmails !== null && classStudents.length > 0) {
        const attSet = new Set(rawAttEmails.map(normEm).filter(Boolean));
        const attendedRecords = classStudents.filter((s) => attSet.has(normEm(s.email)));
        const absentRecords = classStudents.filter((s) => !attSet.has(normEm(s.email)));
        attendedStudentEmails = attendedRecords.map((s) => s.email);
        attendedCount = attendedRecords.length;
        totalStudents = classStudents.length;
        absentStudentNames = absentRecords.map((s) => s.name);
      } else {
        const reqTotal = Number(rawInMinutes?.totalStudents ?? rawInMinutes?.total_students);
        const reqAtt = Number(rawInMinutes?.attendedCount ?? rawInMinutes?.attended_count);
        totalStudents =
          Number.isFinite(reqTotal) && reqTotal >= 0
            ? Math.floor(reqTotal)
            : classStudents.length;
        attendedCount =
          Number.isFinite(reqAtt) && reqAtt >= 0
            ? Math.floor(reqAtt)
            : rawAttEmails
              ? rawAttEmails.length
              : totalStudents;
        if (rawAttEmails) {
          attendedStudentEmails = Array.from(new Set(rawAttEmails.map(normEm).filter(Boolean)));
        }
        if (Array.isArray(rawInMinutes?.absentStudentNames)) {
          absentStudentNames = rawInMinutes.absentStudentNames
            .map((n) => String(n || '').trim())
            .filter(Boolean);
        }
      }

      const resolvedFileUrl =
        minutesFileUrl ||
        (mode === 'edit' && rawMinutesFileUrl === '' && rawInMinutes && 'minutesFileUrl' in rawInMinutes
          ? ''
          : existing?.minutesData?.minutesFileUrl || '');
      const resolvedFileName = resolvedFileUrl
        ? String(
            rawInMinutes?.minutesFileName ??
              rawInMinutes?.minutes_file_name ??
              existing?.minutesData?.minutesFileName ??
              'bien-ban-hop-phu-huynh'
          ).trim()
        : '';

      finalMinutesData = sanitizeMinutesData({
        attendedStudentEmails,
        attendedCount,
        totalStudents,
        absentStudentNames,
        classSummary: inClassSummary || existing?.minutesData?.classSummary || '',
        parentFeedback: inParentFeedback || existing?.minutesData?.parentFeedback || '',
        hasFollowUpNeed:
          typeof rawInMinutes?.hasFollowUpNeed === 'boolean'
            ? rawInMinutes.hasFollowUpNeed
            : detectParentFeedbackFollowUp(inParentFeedback || existing?.minutesData?.parentFeedback || ''),
        minutesFileUrl: resolvedFileUrl,
        minutesFileName: resolvedFileName
      });
    }

    const explicitNote = String(body?.note || '').trim().slice(0, 600);
    let note = explicitNote;
    if (!note && finalMinutesData) {
      const ratioPrefix =
        finalMinutesData.totalStudents > 0
          ? `[Tham dự: ${finalMinutesData.attendedCount}/${finalMinutesData.totalStudents} PH] `
          : finalMinutesData.attendedCount > 0
            ? `[Tham dự: ${finalMinutesData.attendedCount} PH] `
            : '';
      const sumPart = finalMinutesData.classSummary ? finalMinutesData.classSummary : '';
      const fbPart = finalMinutesData.parentFeedback
        ? ` | Ý kiến PH: ${finalMinutesData.parentFeedback}`
        : '';
      note = `${ratioPrefix}${sumPart}${fbPart}`.trim().slice(0, 600);
    }

    const nowIso = new Date(nowMs).toISOString();
    const saveEvtRes = await upsertParentMeetingEvent(env, deps, {
      ...(existing || {}),
      classCode,
      milestoneSession,
      status: 'completed',
      phase1Status: existing?.phase1Status || 'skipped',
      scheduledDate: existing?.scheduledDate || heldDate,
      heldDate,
      proofImageUrl: finalProofUrl,
      recordingUrl: recordingUrl || (mode === 'edit' ? '' : existing?.recordingUrl || ''),
      note,
      minutesData: finalMinutesData,
      completedByEmail: session.email,
      completedByName: session.name || session.email,
      completedByRole: session.role,
      completedAt: existing?.completedAt || nowIso,
      triggeredBy: existing?.triggeredBy || 'manual_complete',
      createdAt: existing?.createdAt || nowIso
    });

    if (!saveEvtRes.ok) {
      return deps.jsonResponse({ ok: false, error: 'SAVE_EVENT_FAILED', message: 'Không thể lưu biên bản họp phụ huynh.' }, 502);
    }

    // Báo cho Quản lý Trung tâm (senior + ops) khi giáo viên gửi biên bản họp phụ huynh
    if (session.role === 'teacher' && mode !== 'edit' && typeof deps?.emitTargetedLifecycleNotification === 'function') {
      const adminEmails =
        typeof deps?.getAcademicSupportAdminEmails === 'function'
          ? deps.getAcademicSupportAdminEmails(env)
          : [];
      const [y, m, d] = heldDate.split('-');
      const vnHeld = `${d}/${m}/${y}`;
      const attSummary =
        finalMinutesData && finalMinutesData.totalStudents > 0
          ? ` — Tham dự: ${finalMinutesData.attendedCount}/${finalMinutesData.totalStudents} PH`
          : finalMinutesData && finalMinutesData.attendedCount > 0
            ? ` — Tham dự: ${finalMinutesData.attendedCount} PH`
            : '';
      const followUpBadge = finalMinutesData?.hasFollowUpNeed
        ? ' · Có ý kiến PH cần TT hỗ trợ'
        : '';
      const fallbackNoteSuffix = !finalMinutesData && note ? ` — ${note}` : '';
      for (const admEmail of adminEmails) {
        await deps.emitTargetedLifecycleNotification(env, {
          eventId: `PM_DONE_${classCode}_B${milestoneSession}_${admEmail}`,
          type: 'parent_meeting_completed',
          eventType: 'parent_meeting_completed',
          recipientEmail: admEmail,
          recipientRole: 'admin',
          senderEmail: session.email,
          classCode,
          title: `Biên bản họp phụ huynh · ${classCode} (Buổi ${milestoneSession})`,
          body: `Giáo viên ${session.name || session.email} đã gửi biên bản họp ngày ${vnHeld}${attSummary}${followUpBadge}${fallbackNoteSuffix}.`,
          actionUrl: `/custom-page/so-lien-lac-test#/admin/classes?view=parent-meetings&class=${encodeURIComponent(classCode)}`,
          actionLabel: 'Xem biên bản',
          allowSelfPush: false,
          meta: {
            milestoneSession,
            heldDate,
            proofImageUrl: finalProofUrl,
            hasFollowUpNeed: Boolean(finalMinutesData?.hasFollowUpNeed)
          },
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
        reason: `Xác nhận biên bản họp phụ huynh ${classCode} (Buổi ${milestoneSession}) ngày ${heldDate}`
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
    const fallbackBody = `Lớp ${cls?.name || classCode} (Buổi ${milestoneSession}) đang chờ biên bản họp phụ huynh. Cô cập nhật khi thuận tiện nhé.`;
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
          title: `Nhắc nhẹ họp phụ huynh · ${classCode} (Buổi ${milestoneSession})`,
          body: nudgeBody,
          actionUrl: `/custom-page/so-lien-lac-test#/teacher/classes?class=${encodeURIComponent(classCode)}&meetings=1`,
          actionLabel: 'Gửi biên bản',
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

    const vnTodayYmd = getVnDateParts(nowMs).dateStr;
    const pinnedSchedDate = normalizeYmd(existing?.scheduledDate || '') || null;
    const phase = existing?.phase1Status === 'sent' && pinnedSchedDate === vnTodayYmd ? 2 : 1;
    const manualDedupeSuffix = `-${nowMs}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const sent = await dispatchReminderPhase({
      env,
      deps,
      cls,
      milestoneSession,
      phase,
      scheduledDate: pinnedSchedDate,
      settings,
      roster,
      nowMs,
      ctx,
      dedupeSuffix: manualDedupeSuffix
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
