/**
 * Pure Lesson Q&A Forum Competition, SLA, Anti-Gaming & Period Lock Engine.
 * Zero direct global fetch calls — all I/O executes through injected `deps`
 * so production Cloudflare Worker and local Vitest VM sandbox behave identically.
 */

import {
  VN_OFFSET_MS,
  getVnDateParts as sharedGetVnDateParts,
  normalizeEmail as sharedNormalizeEmail,
  toEpochMs as sharedToEpochMs
} from './worker-shared-utils.mjs';

export { VN_OFFSET_MS };

export const FORUM_COMPETITION_CONFIG = {
  FIRST_ANSWER_POINTS: 5,
  FOLLOWUP_ANSWER_POINTS: 2,
  FAST_RESPONSE_POINTS: 3,
  VIDEO_ATTACHED_POINTS: 5,
  AUDIO_ATTACHED_POINTS: 2,
  ACCEPTED_ANSWER_POINTS: 10,
  HELPFUL_VOTE_POINTS: 2,
  LONG_PENDING_RESOLVED_POINTS: 3,
  DAILY_DIRECT_POINTS_CAP: 50,
  MAX_SCORED_HELPFUL_PER_ANSWER: 3,
  CLAIM_TTL_MINUTES: 60,
  CLAIM_TTL_MS: 60 * 60 * 1000,
  MIN_ANSWER_LENGTH: 15,
  FAST_RESPONSE_MAX_BUSINESS_MINUTES: 120,
  LONG_PENDING_HOURS: 12,
  BUSINESS_HOURS_START_VN: 8,
  BUSINESS_HOURS_END_VN: 22,
  MAX_VIDEO_BYTES: 100 * 1024 * 1024,
  MAX_AUDIO_BYTES: 20 * 1024 * 1024,
  // Backward-compatible aliases
  ANSWER_CREATED: 5,
  FOLLOWUP_ANSWER: 2,
  FAST_RESPONSE: 3,
  VIDEO_ATTACHED: 5,
  AUDIO_ATTACHED: 2,
  ACCEPTED_ANSWER: 10,
  HELPFUL_VOTE: 2,
  LONG_PENDING_RESOLVED: 3,
  substantive_answer: 5,
  fast_response: 3,
  marked_helpful: 2,
  accepted_answer: 10,
  verified_guidance_video: 5,
  verified_guidance_audio: 2,
  long_pending_resolved: 3,
  daily_substantive_cap: 50,
  long_pending_threshold_ms: 12 * 3600 * 1000
};

export const DIRECT_POINT_EVENT_TYPES = new Set([
  'answer_created',
  'substantive_answer',
  'fast_response',
  'video_attached',
  'verified_guidance_video',
  'audio_attached',
  'long_pending_resolved'
]);

const VIDEO_EXT_REGEX = /\.(mp4|mov|webm|m4v)(\?|$)/i;
const AUDIO_EXT_REGEX = /\.(mp3|wav|m4a|ogg|aac|webm)(\?|$)/i;

export function normalizeEmailLocal(raw) {
  return sharedNormalizeEmail(raw);
}

export function toEpochMs(isoOrMs, fallbackMs = Date.now()) {
  return sharedToEpochMs(isoOrMs, fallbackMs);
}

export function getVnDateParts(isoOrMs = Date.now()) {
  const parts = sharedGetVnDateParts(isoOrMs);
  return {
    epochMs: parts.epochMs,
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
    dayOfWeek: parts.dayOfWeek,
    monthKey: parts.monthKey,
    dateKey: parts.dateKey
  };
}

export function getVnMonthKey(isoOrMs = Date.now()) {
  return getVnDateParts(isoOrMs).monthKey;
}

export function getVnDateKey(isoOrMs = Date.now()) {
  return getVnDateParts(isoOrMs).dateKey;
}

export function vnDateTimeToEpochMs(dateKey, hour = 0, minute = 0, second = 0, ms = 0) {
  const m = String(dateKey || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return NaN;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return Date.UTC(year, month - 1, day, hour, minute, second, ms) - VN_OFFSET_MS;
}

export function getVnMonthBounds(monthKey) {
  const m = String(monthKey || '').trim().match(/^(\d{4})-(\d{2})$/);
  if (!m) {
    return getVnMonthBounds(getVnMonthKey(Date.now()));
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const startMs = Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - VN_OFFSET_MS;
  const endMs = Date.UTC(year, month, 1, 0, 0, 0, 0) - VN_OFFSET_MS - 1;
  return {
    monthKey: `${m[1]}-${m[2]}`,
    startMs,
    endMs
  };
}

export function getVnWeekWindow(referenceMs = Date.now()) {
  const parts = getVnDateParts(referenceMs);
  // Offset to Monday (0 = Sunday -> 6 days back, 1 = Monday -> 0 days back)
  const daysFromMonday = parts.dayOfWeek === 0 ? 6 : parts.dayOfWeek - 1;
  const vnMidnightMs = Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0) - VN_OFFSET_MS;
  const startMs = vnMidnightMs - daysFromMonday * 86400 * 1000;
  const endMs = startMs + 7 * 86400 * 1000 - 1;
  const startParts = getVnDateParts(startMs);
  const endParts = getVnDateParts(endMs);
  return {
    weekKey: startParts.dateKey,
    startMs,
    endMs,
    startDate: startParts.dateKey,
    endDate: endParts.dateKey,
    label: `${String(startParts.day).padStart(2, '0')}/${String(startParts.month).padStart(2, '0')} – ${String(endParts.day).padStart(2, '0')}/${String(endParts.month).padStart(2, '0')}/${endParts.year}`
  };
}

export function isWithinVnBusinessHours(epochMs = Date.now()) {
  const { hour } = getVnDateParts(epochMs);
  return (
    hour >= FORUM_COMPETITION_CONFIG.BUSINESS_HOURS_START_VN &&
    hour < FORUM_COMPETITION_CONFIG.BUSINESS_HOURS_END_VN
  );
}

/**
 * Computes elapsed minutes between `startIsoOrMs` and `endIsoOrMs` inside
 * Vietnam business hours [08:00, 22:00) GMT+7.
 */
export function computeBusinessElapsedMinutesVn(startIsoOrMs, endIsoOrMs = Date.now()) {
  const startMs = toEpochMs(startIsoOrMs, NaN);
  const endMs = toEpochMs(endIsoOrMs, NaN);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 0;
  }
  const startParts = getVnDateParts(startMs);
  const endParts = getVnDateParts(endMs);
  const startDayMidnightMs =
    Date.UTC(startParts.year, startParts.month - 1, startParts.day, 0, 0, 0, 0) - VN_OFFSET_MS;
  const endDayMidnightMs =
    Date.UTC(endParts.year, endParts.month - 1, endParts.day, 0, 0, 0, 0) - VN_OFFSET_MS;

  const bizStartOffsetMs = FORUM_COMPETITION_CONFIG.BUSINESS_HOURS_START_VN * 3600_000;
  const bizEndOffsetMs = FORUM_COMPETITION_CONFIG.BUSINESS_HOURS_END_VN * 3600_000;
  const fullDayBizMs = Math.max(0, bizEndOffsetMs - bizStartOffsetMs);
  const overlapOnDay = (dayMidMs) => {
    const segStart = Math.max(startMs, dayMidMs + bizStartOffsetMs);
    const segEnd = Math.min(endMs, dayMidMs + bizEndOffsetMs);
    return segEnd > segStart ? segEnd - segStart : 0;
  };

  let activeMs;
  if (startDayMidnightMs === endDayMidnightMs) {
    activeMs = overlapOnDay(startDayMidnightMs);
  } else {
    const middleDays = Math.max(0, Math.round((endDayMidnightMs - startDayMidnightMs) / 86400_000) - 1);
    activeMs =
      overlapOnDay(startDayMidnightMs) +
      middleDays * fullDayBizMs +
      overlapOnDay(endDayMidnightMs);
  }
  return Math.max(0, Math.round(activeMs / 60000));
}

export function isVerifiedForumMediaUrl(rawUrl, kind = 'video') {
  const s = String(rawUrl || '').trim();
  if (!s) return false;
  if (s.startsWith('blob:') || s.startsWith('data:')) return false;

  const isLocalApiPath = s.startsWith('/api/ktn/') || s.startsWith('/resource/');
  let pathname = s;
  if (!isLocalApiPath) {
    let parsed;
    try {
      parsed = new URL(s);
    } catch {
      return false;
    }
    const protocol = parsed.protocol.toLowerCase();
    const host = parsed.hostname.toLowerCase();
    const isLocalHost = host === 'localhost' || host === '127.0.0.1';
    if (protocol !== 'https:' && !(isLocalHost && protocol === 'http:')) {
      return false;
    }
    const isTrustedHost =
      host === 'd21acfi38wn3iy.cloudfront.net' ||
      host.endsWith('.cloudfront.net') ||
      host.endsWith('.amazonaws.com') ||
      host.endsWith('.supabase.co') ||
      host === 'khongtunhi.com' ||
      host.endsWith('.khongtunhi.com') ||
      host.endsWith('.izteach.vn') ||
      isLocalHost;
    if (!isTrustedHost) return false;
    pathname = parsed.pathname || '';
  }

  if (kind === 'video') {
    return VIDEO_EXT_REGEX.test(pathname) || pathname.startsWith('/api/ktn/media/');
  }
  if (kind === 'audio') {
    return AUDIO_EXT_REGEX.test(pathname) || pathname.startsWith('/api/ktn/media/');
  }
  return true;
}

export function isQuestionClaimExpired(q, nowMs = Date.now()) {
  if (!q || q.status !== 'claimed') return false;
  const expiresRaw = q.claim_expires_at || q.claimExpiresAt || null;
  if (expiresRaw) {
    const expMs = Date.parse(String(expiresRaw));
    if (Number.isFinite(expMs)) {
      return nowMs >= expMs;
    }
  }
  const claimedRaw = q.claimed_at || q.claimedAt || null;
  if (!claimedRaw) return true;
  const claimedMs = Date.parse(String(claimedRaw));
  if (!Number.isFinite(claimedMs)) return true;
  return nowMs - claimedMs >= FORUM_COMPETITION_CONFIG.CLAIM_TTL_MS;
}

export function normalizeClaimExpiryForQuestion(q, nowMs = Date.now()) {
  if (!q || q.status !== 'claimed') return q;
  if (!isQuestionClaimExpired(q, nowMs)) return q;
  return {
    ...q,
    status: 'open',
    claimed_by_teacher_id: null,
    claimed_by_teacher_email: null,
    claimed_by_teacher_name: null,
    claimed_at: null,
    claim_expires_at: null
  };
}

export function computeQuestionSlaMeta(q, nowMs = Date.now(), answers = []) {
  const answerList = Array.isArray(answers) ? answers : (Array.isArray(q?.answers) ? q.answers : []);
  const hasTeacherAnswer =
    Boolean(
      q?.hasTeacherAnswer ??
      q?.has_teacher_answer ??
      q?.first_teacher_answered_at ??
      q?.firstTeacherAnsweredAt ??
      q?.first_answered_at ??
      q?.firstAnsweredAt
    ) ||
    answerList.some(
      (a) => a && a.status !== 'hidden' && (a.author_role === 'teacher' || a.author_role === 'admin' || a.authorRole === 'teacher' || a.authorRole === 'admin')
    );
  const isResolvedOrAnswered = q?.status === 'resolved' || q?.status === 'answered' || hasTeacherAnswer;
  const createdMs = toEpochMs(q?.created_at || q?.createdAt, nowMs);
  const elapsedHours = Math.max(0, Number(((nowMs - createdMs) / 3600000).toFixed(1)));
  const businessWaitMinutes = computeBusinessElapsedMinutesVn(createdMs, nowMs);

  let slaStatus = 'normal';
  if (!isResolvedOrAnswered && q?.status !== 'hidden') {
    if (businessWaitMinutes >= FORUM_COMPETITION_CONFIG.LONG_PENDING_HOURS * 60) {
      slaStatus = 'overdue_12h';
    } else if (businessWaitMinutes >= FORUM_COMPETITION_CONFIG.FAST_RESPONSE_MAX_BUSINESS_MINUTES) {
      slaStatus = 'warn_2h';
    }
  }

  let claimRemainingMinutes = null;
  let claimExpiresAt = q?.claim_expires_at || q?.claimExpiresAt || null;
  const claimExpired = isQuestionClaimExpired(q, nowMs);
  if (q?.status === 'claimed' && !claimExpired) {
    const claimedMs = toEpochMs(q?.claimed_at || q?.claimedAt, nowMs);
    const expMs = claimExpiresAt ? toEpochMs(claimExpiresAt, claimedMs + FORUM_COMPETITION_CONFIG.CLAIM_TTL_MS) : claimedMs + FORUM_COMPETITION_CONFIG.CLAIM_TTL_MS;
    claimExpiresAt = new Date(expMs).toISOString();
    claimRemainingMinutes = Math.max(1, Math.ceil((expMs - nowMs) / 60000));
  }

  return {
    slaStatus,
    businessWaitMinutes,
    elapsedHours,
    claimExpired,
    claimExpiresAt,
    claimRemainingMinutes
  };
}

export function getEventVnMonthKey(ev) {
  if (ev?.month_key && /^\d{4}-\d{2}$/.test(String(ev.month_key).trim())) {
    return String(ev.month_key).trim();
  }
  return getVnMonthKey(ev?.created_at || ev?.createdAt || Date.now());
}

export function getEventVnDateKey(ev) {
  return getVnDateKey(ev?.created_at || ev?.createdAt || Date.now());
}

export function applyDailyDirectPointsCap(allEvents, teacherEmail, vnDateKey, requestedDelta, cap = FORUM_COMPETITION_CONFIG.DAILY_DIRECT_POINTS_CAP) {
  const cleanEmail = normalizeEmailLocal(teacherEmail);
  const req = Math.max(0, Math.round(Number(requestedDelta) || 0));
  if (!cleanEmail || req <= 0) {
    return {
      awardedDelta: 0,
      capped: false,
      usedBefore: 0,
      usedAfter: 0,
      cap
    };
  }
  const usedBefore = Math.max(
    0,
    (Array.isArray(allEvents) ? allEvents : [])
      .filter((ev) => {
        if (!ev) return false;
        if (normalizeEmailLocal(ev.teacher_email || ev.teacherEmail) !== cleanEmail) return false;
        if (getEventVnDateKey(ev) !== vnDateKey) return false;
        return DIRECT_POINT_EVENT_TYPES.has(String(ev.event_type || ev.eventType || ''));
      })
      .reduce((acc, ev) => acc + (Number(ev.points_delta ?? ev.pointsDelta) || 0), 0)
  );
  const remaining = Math.max(0, cap - usedBefore);
  const awardedDelta = Math.min(req, remaining);
  return {
    awardedDelta,
    capped: awardedDelta < req,
    usedBefore,
    usedAfter: usedBefore + awardedDelta,
    cap
  };
}

export function buildRevokeEventForHiddenAnswer(allEvents, answer, actorSession, reason = '', nowIso = new Date().toISOString()) {
  const answerId = String(answer?.id || '').trim();
  if (!answerId) return null;
  const revokeEventId = `PTEVT-REVOKE-${answerId}`;
  const eventsList = Array.isArray(allEvents) ? allEvents : [];
  if (eventsList.some((ev) => String(ev?.event_id || ev?.id || '') === revokeEventId)) {
    return null; // already revoked idempotently
  }
  const positiveEvents = eventsList.filter(
    (ev) => String(ev?.answer_id || ev?.answerId || '') === answerId && (Number(ev?.points_delta ?? ev?.pointsDelta) || 0) > 0
  );
  const positiveForAnswer = positiveEvents.reduce(
    (acc, ev) => acc + (Number(ev.points_delta ?? ev.pointsDelta) || 0),
    0
  );

  if (positiveForAnswer <= 0) return null;

  const teacherEmail = normalizeEmailLocal(answer.author_email || answer.teacher_email || '');
  const teacherId = String(answer.teacher_id || teacherEmail || '').trim();
  if (!teacherEmail && !teacherId) return null;

  const originalMonthKey =
    positiveEvents.find((ev) => ev?.month_key)?.month_key ||
    getVnMonthKey(answer.created_at || nowIso);

  return {
    event_id: revokeEventId,
    teacher_id: teacherId,
    teacher_email: teacherEmail,
    teacher_name: String(answer.author_name || answer.teacher_name || teacherEmail).trim(),
    question_id: answer.question_id || null,
    answer_id: answerId,
    event_type: 'answer_hidden_revoke',
    points_delta: -positiveForAnswer,
    month_key: originalMonthKey,
    reason: reason || `Thu hồi điểm do ẩn câu trả lời vi phạm (${answerId})`,
    actor_email: normalizeEmailLocal(actorSession?.email || 'system@khongtunhi.com'),
    created_by_email: normalizeEmailLocal(actorSession?.email || 'system@khongtunhi.com'),
    created_at: nowIso
  };
}

function isSyntheticE2eTeacher(t) {
  const email = normalizeEmailLocal(t?.email || t?.teacherEmail || '');
  const code = String(t?.code || t?.teacherCode || t?.id || t?.teacherId || '').trim();
  const name = String(t?.name || t?.teacherName || '').trim();
  return /^e2e\./i.test(email) || /^e2e\./i.test(code) || /^e2e\./i.test(name);
}

export function computeTeacherBadges(entry, rankIndex = -1) {
  const badges = [];
  const points = Number(entry?.periodPoints ?? entry?.monthlyPoints ?? 0) || 0;
  if (points > 0 && !isSyntheticE2eTeacher(entry)) {
    if (rankIndex === 0) {
      badges.push({ id: 'top_1', label: 'Quán quân Hỏi đáp', tone: 'gold' });
    } else if (rankIndex === 1) {
      badges.push({ id: 'top_2', label: 'Á quân Hỏi đáp', tone: 'silver' });
    } else if (rankIndex === 2) {
      badges.push({ id: 'top_3', label: 'Top 3 Hỏi đáp', tone: 'bronze' });
    }
  }
  if ((Number(entry?.fastResponsesCount) || 0) >= 2) {
    badges.push({ id: 'fast_responder', label: 'Phản hồi siêu tốc', tone: 'sky' });
  }
  if ((Number(entry?.videoGuidesCount) || 0) >= 1) {
    badges.push({ id: 'video_mentor', label: 'Chuyên gia Video', tone: 'crimson' });
  }
  if ((Number(entry?.audioGuidesCount) || 0) >= 1) {
    badges.push({ id: 'audio_coach', label: 'Giọng đọc mẫu chuẩn', tone: 'amber' });
  }
  if ((Number(entry?.acceptedAnswersCount) || 0) >= 2 || (Number(entry?.helpfulVotesCount) || 0) >= 3) {
    badges.push({ id: 'student_favorite', label: 'Thầy/Cô được yêu thích', tone: 'emerald' });
  }
  if ((Number(entry?.longPendingResolvedCount) || 0) >= 1) {
    badges.push({ id: 'rescue_hero', label: 'Giải cứu tận tâm', tone: 'purple' });
  }
  return badges;
}

export function getEventTypeLabelVi(eventType) {
  switch (String(eventType || '').trim()) {
    case 'answer_created':
    case 'substantive_answer':
      return 'Trả lời câu hỏi bài học';
    case 'fast_response':
      return 'Phản hồi nhanh (< 2 giờ làm việc)';
    case 'video_attached':
    case 'verified_guidance_video':
      return 'Video hướng dẫn giải đáp';
    case 'audio_attached':
      return 'Ghi âm đọc mẫu phát âm';
    case 'accepted_answer':
      return 'Học viên xác nhận Hiểu bài';
    case 'helpful_vote':
    case 'marked_helpful':
      return 'Học viên đánh giá Hữu ích';
    case 'long_pending_resolved':
      return 'Giải cứu câu hỏi tồn > 12 giờ';
    case 'answer_hidden_revoke':
      return 'Thu hồi điểm (ẩn câu trả lời)';
    case 'admin_adjust':
    case 'admin_adjustment':
      return 'Quản lý thưởng bổ sung';
    case 'admin_revoke':
      return 'Quản lý thu hồi điểm';
    case 'period_bonus':
      return 'Thưởng vinh danh cuối kỳ';
    default:
      return 'Ghi nhận thi đua';
  }
}

export function buildForumCompetitionReport({
  teachers = [],
  allEvents = [],
  allAnswers = [],
  allQuestions = [],
  periodType = 'month',
  monthKey = '',
  nowMs = Date.now(),
  periodLockRecord = null
} = {}) {
  const safePeriodType = ['week', 'month', 'all'].includes(String(periodType || '').toLowerCase())
    ? String(periodType || '').toLowerCase()
    : 'month';
  const targetMonthKey =
    monthKey && /^\d{4}-\d{2}$/.test(String(monthKey).trim())
      ? String(monthKey).trim()
      : getVnMonthKey(nowMs);
  const weekWindow = getVnWeekWindow(nowMs);
  const monthBounds = getVnMonthBounds(targetMonthKey);

  const isInWindow = (isoOrMs, explicitMonthKey = '') => {
    if (safePeriodType === 'all') return true;
    if (safePeriodType === 'week') {
      const ts = toEpochMs(isoOrMs, NaN);
      return Number.isFinite(ts) && ts >= weekWindow.startMs && ts <= weekWindow.endMs;
    }
    if (explicitMonthKey && /^\d{4}-\d{2}$/.test(explicitMonthKey)) {
      return explicitMonthKey === targetMonthKey;
    }
    return getVnMonthKey(isoOrMs) === targetMonthKey;
  };

  // Build answer lookup by question_id for SLA metrics
  const answersByQ = new Map();
  for (const a of Array.isArray(allAnswers) ? allAnswers : []) {
    if (!a || a.status === 'hidden') continue;
    const qid = String(a.question_id || a.questionId || '');
    if (!qid) continue;
    if (!answersByQ.has(qid)) answersByQ.set(qid, []);
    answersByQ.get(qid).push(a);
  }

  const visibleQuestions = (Array.isArray(allQuestions) ? allQuestions : []).filter(
    (q) => q && q.status !== 'hidden'
  );
  const periodQuestions = visibleQuestions.filter((q) =>
    isInWindow(q.created_at || q.createdAt, q.month_key)
  );
  let openCount = 0;
  let claimedCount = 0;
  let warn2hCount = 0;
  let overdue12hCount = 0;
  let answeredCount = 0;
  let resolvedCount = 0;

  for (const q of periodQuestions) {
    const normQ = normalizeClaimExpiryForQuestion(q, nowMs);
    const qAns = answersByQ.get(String(normQ.id)) || [];
    const sla = computeQuestionSlaMeta(normQ, nowMs, qAns);
    const hasAccepted = Boolean(normQ.accepted_answer_id) || qAns.some((a) => a.is_accepted);
    if (normQ.status === 'resolved' || hasAccepted) {
      resolvedCount += 1;
      answeredCount += 1;
    } else if (normQ.status === 'answered' || qAns.length > 0) {
      answeredCount += 1;
    } else {
      if (normQ.status === 'claimed') claimedCount += 1;
      else openCount += 1;
      if (sla.slaStatus === 'overdue_12h') overdue12hCount += 1;
      else if (sla.slaStatus === 'warn_2h') warn2hCount += 1;
    }
  }

  const safeAllEvents = Array.isArray(allEvents) ? allEvents : [];
  const periodEvents = safeAllEvents.filter((ev) =>
    isInWindow(ev.created_at || ev.createdAt, ev.month_key)
  );
  const periodAnswers = (Array.isArray(allAnswers) ? allAnswers : []).filter(
    (a) => a && a.status !== 'hidden' && isInWindow(a.created_at || a.createdAt)
  );

  const teacherByEmail = new Map();
  for (const t of Array.isArray(teachers) ? teachers : []) {
    const em = normalizeEmailLocal(t.email);
    if (em) teacherByEmail.set(em, t);
  }

  const eventDetails = periodEvents
    .map((ev) => {
      const tEmail = normalizeEmailLocal(ev.teacher_email || ev.teacherEmail);
      const tObj = teacherByEmail.get(tEmail);
      const delta = Number(ev.points_delta ?? ev.pointsDelta) || 0;
      return {
        eventId: String(ev.event_id || ev.id || ''),
        teacherId: String(ev.teacher_id || tObj?.id || tEmail),
        teacherEmail: tEmail,
        teacherName: String(ev.teacher_name || tObj?.name || tEmail || 'Giáo viên'),
        questionId: ev.question_id || null,
        answerId: ev.answer_id || null,
        eventType: String(ev.event_type || ev.eventType || 'answer_created'),
        eventTypeLabel: getEventTypeLabelVi(ev.event_type || ev.eventType),
        pointsDelta: delta,
        reason: String(ev.reason || ''),
        monthKey: getEventVnMonthKey(ev),
        createdAt: String(ev.created_at || ev.createdAt || ''),
        _ts: toEpochMs(ev.created_at || ev.createdAt, 0)
      };
    })
    .sort((a, b) => b._ts - a._ts)
    .map(({ _ts, ...rest }) => rest);

  const todayVnKey = getVnDateKey(nowMs);
  const questionById = new Map(visibleQuestions.map((q) => [String(q.id), q]));

  const isLockedMonth =
    safePeriodType === 'month' &&
    periodLockRecord &&
    periodLockRecord.status === 'locked' &&
    Array.isArray(periodLockRecord.snapshot_leaderboard) &&
    periodLockRecord.snapshot_leaderboard.length > 0;

  let leaderboard;
  let totalRespMinutes = 0;
  let totalRespCount = 0;
  if (isLockedMonth) {
    leaderboard = periodLockRecord.snapshot_leaderboard
      .filter((row) => !isSyntheticE2eTeacher(row))
      .map((row, idx) => ({
        ...row,
        rank: idx + 1
      }));
  } else {
    const rankedTeachers = (Array.isArray(teachers) ? teachers : []).filter(
      (t) => !isSyntheticE2eTeacher(t)
    );
    const teacherIdxByEmail = new Map();
    const teacherIdxByCode = new Map();
    const allEventsByTeacher = rankedTeachers.map(() => []);
    const periodEventsByTeacher = rankedTeachers.map(() => []);
    const periodAnswersByTeacher = rankedTeachers.map(() => []);

    for (let idx = 0; idx < rankedTeachers.length; idx += 1) {
      const t = rankedTeachers[idx];
      const tEmail = normalizeEmailLocal(t.email);
      const tCode = String(t.code || t.id || '').trim();
      if (tEmail) teacherIdxByEmail.set(tEmail, idx);
      if (tCode) teacherIdxByCode.set(tCode.toUpperCase(), idx);
    }

    for (const e of safeAllEvents) {
      const cleanEm = normalizeEmailLocal(e.teacher_email || e.teacherEmail);
      const rawId = e.teacher_id || e.teacherId;
      const cleanCode = rawId ? String(rawId).trim().toUpperCase() : '';
      const emIdx = cleanEm ? teacherIdxByEmail.get(cleanEm) : undefined;
      const codeIdx = cleanCode ? teacherIdxByCode.get(cleanCode) : undefined;
      if (emIdx === undefined && codeIdx === undefined) continue;
      const inPeriod = isInWindow(e.created_at || e.createdAt, e.month_key);
      if (emIdx !== undefined) {
        allEventsByTeacher[emIdx].push(e);
        if (inPeriod) periodEventsByTeacher[emIdx].push(e);
      } else if (codeIdx !== undefined) {
        allEventsByTeacher[codeIdx].push(e);
        if (inPeriod) periodEventsByTeacher[codeIdx].push(e);
      }
    }

    for (const a of periodAnswers) {
      const cleanEm = normalizeEmailLocal(a.author_email || a.teacher_email);
      const rawId = a.teacher_id;
      const cleanCode = rawId ? String(rawId).trim().toUpperCase() : '';
      const emIdx = cleanEm ? teacherIdxByEmail.get(cleanEm) : undefined;
      const codeIdx = cleanCode ? teacherIdxByCode.get(cleanCode) : undefined;
      if (emIdx !== undefined) {
        periodAnswersByTeacher[emIdx].push(a);
      } else if (codeIdx !== undefined) {
        periodAnswersByTeacher[codeIdx].push(a);
      }
    }

    const rawRows = rankedTeachers.map((t, idx) => {
      const tEmail = normalizeEmailLocal(t.email);
      const tCode = String(t.code || t.id || '').trim();
      const tAllEvents = allEventsByTeacher[idx];
      const tPeriodEvents = periodEventsByTeacher[idx];
      const tPeriodAnswers = periodAnswersByTeacher[idx];

      const totalPoints = Math.max(
        0,
        tAllEvents.reduce((acc, e) => acc + (Number(e.points_delta ?? e.pointsDelta) || 0), 0)
      );
      const periodPoints = Math.max(
        0,
        tPeriodEvents.reduce((acc, e) => acc + (Number(e.points_delta ?? e.pointsDelta) || 0), 0)
      );
      const todayDirectPointsUsed = Math.max(
        0,
        tAllEvents
          .filter(
            (e) =>
              getEventVnDateKey(e) === todayVnKey &&
              DIRECT_POINT_EVENT_TYPES.has(String(e.event_type || e.eventType || ''))
          )
          .reduce((acc, e) => acc + (Number(e.points_delta ?? e.pointsDelta) || 0), 0)
      );

      const firstAnswersCount = tPeriodEvents.filter(
        (e) =>
          (e.event_type === 'answer_created' || e.event_type === 'substantive_answer') &&
          Number(e.points_delta ?? e.pointsDelta) >= FORUM_COMPETITION_CONFIG.FIRST_ANSWER_POINTS
      ).length;
      const fastResponsesCount = tPeriodEvents.filter((e) => e.event_type === 'fast_response').length;
      const longPendingResolvedCount = tPeriodEvents.filter(
        (e) => e.event_type === 'long_pending_resolved'
      ).length;
      const revokedPoints = Math.abs(
        tPeriodEvents
          .filter((e) => Number(e.points_delta ?? e.pointsDelta) < 0)
          .reduce((acc, e) => acc + (Number(e.points_delta ?? e.pointsDelta) || 0), 0)
      );
      const adminAdjustPoints = tPeriodEvents
        .filter((e) =>
          ['admin_adjust', 'admin_adjustment', 'admin_revoke', 'period_bonus'].includes(
            String(e.event_type || '')
          )
        )
        .reduce((acc, e) => acc + (Number(e.points_delta ?? e.pointsDelta) || 0), 0);

      // Compute avg response time (business minutes) across period answers
      const responseSamples = [];
      for (const a of tPeriodAnswers) {
        if (Number.isFinite(Number(a.response_business_minutes))) {
          responseSamples.push(Math.max(0, Number(a.response_business_minutes)));
        } else {
          const q = questionById.get(String(a.question_id || a.questionId || ''));
          if (q && q.created_at && a.created_at) {
            responseSamples.push(computeBusinessElapsedMinutesVn(q.created_at, a.created_at));
          }
        }
      }
      const responseSamplesSum = responseSamples.reduce((s, v) => s + v, 0);
      totalRespMinutes += responseSamplesSum;
      totalRespCount += responseSamples.length;
      const avgResponseMinutes =
        responseSamples.length > 0
          ? Math.round(responseSamplesSum / responseSamples.length)
          : null;

      const acceptedAnswersCount = tPeriodAnswers.filter((a) => Boolean(a.is_accepted)).length;
      const videoGuidesCount = tPeriodAnswers.filter(
        (a) => Boolean(a.video_verified && a.video_url)
      ).length;
      const audioGuidesCount = tPeriodAnswers.filter(
        (a) =>
          Boolean(a.audio_verified && a.audio_url) ||
          (Array.isArray(a.attachments) &&
            a.attachments.some(
              (att) =>
                (att?.kind === 'audio' || String(att?.type || '').startsWith('audio')) &&
                isVerifiedForumMediaUrl(att?.url || att?.fileUrl, 'audio')
            ))
      ).length;
      const helpfulVotesCount = tPeriodAnswers.reduce(
        (acc, a) => acc + (Number(a.helpful_count) || 0),
        0
      );

      return {
        teacherId: t.id || tCode || tEmail,
        teacherCode: tCode || t.id || '',
        teacherEmail: tEmail,
        teacherName: t.name || tEmail,
        title: t.title || 'Giáo viên',
        avatar: t.avatar || null,
        active: t.active !== false && t.status !== 'locked',
        totalPoints,
        monthlyPoints: periodPoints,
        periodPoints,
        todayDirectPointsUsed,
        dailyDirectPointsCap: FORUM_COMPETITION_CONFIG.DAILY_DIRECT_POINTS_CAP,
        answersCount: tPeriodAnswers.length,
        firstAnswersCount,
        fastResponsesCount,
        acceptedAnswersCount,
        helpfulVotesCount,
        videoGuidesCount,
        audioGuidesCount,
        longPendingResolvedCount,
        revokedPoints,
        adminAdjustPoints,
        avgResponseMinutes,
        badges: [],
        recentEvents: tPeriodEvents.slice(0, 15)
      };
    });

    rawRows.sort(
      (a, b) =>
        b.periodPoints - a.periodPoints ||
        b.acceptedAnswersCount - a.acceptedAnswersCount ||
        b.answersCount - a.answersCount ||
        b.totalPoints - a.totalPoints
    );

    leaderboard = rawRows.map((row, idx) => ({
      ...row,
      rank: idx + 1,
      badges: computeTeacherBadges(row, idx)
    }));
  }

  let avgResponseMinutesAll = null;
  if (!isLockedMonth) {
    avgResponseMinutesAll = totalRespCount > 0 ? Math.round(totalRespMinutes / totalRespCount) : null;
  } else {
    let weightedSum = 0;
    let weightedCount = 0;
    for (const r of leaderboard) {
      if (typeof r.avgResponseMinutes === 'number' && Number.isFinite(r.avgResponseMinutes)) {
        const w = Math.max(1, Number(r.answersCount) || 0);
        weightedSum += r.avgResponseMinutes * w;
        weightedCount += w;
      }
    }
    avgResponseMinutesAll = weightedCount > 0 ? Math.round(weightedSum / weightedCount) : null;
  }

  const hasFrozenSummary =
    safePeriodType === 'month' &&
    periodLockRecord?.status === 'locked' &&
    periodLockRecord.snapshot_summary &&
    typeof periodLockRecord.snapshot_summary === 'object' &&
    Object.keys(periodLockRecord.snapshot_summary).length > 0;

  const liveSlaOverview = {
    totalVisibleQuestions: periodQuestions.length,
    openUnclaimedCount: openCount,
    claimedInProgressCount: claimedCount,
    warn2hCount,
    overdue12hCount,
    answeredCount,
    resolvedCount,
    avgResponseMinutes: avgResponseMinutesAll
  };
  const slaOverview = hasFrozenSummary
    ? { ...liveSlaOverview, ...periodLockRecord.snapshot_summary }
    : liveSlaOverview;

  return {
    ok: true,
    periodType: safePeriodType,
    month: targetMonthKey,
    week: weekWindow,
    periodLabel:
      safePeriodType === 'week'
        ? `Tuần ${weekWindow.label}`
        : safePeriodType === 'all'
        ? 'Tất cả thời gian'
        : `Tháng ${targetMonthKey.slice(5)}/${targetMonthKey.slice(0, 4)}`,
    periodBounds:
      safePeriodType === 'week'
        ? { startMs: weekWindow.startMs, endMs: weekWindow.endMs }
        : safePeriodType === 'month'
        ? { startMs: monthBounds.startMs, endMs: monthBounds.endMs }
        : null,
    periodLock: periodLockRecord
      ? {
          monthKey: periodLockRecord.month_key || targetMonthKey,
          status: periodLockRecord.status || 'open',
          locked: periodLockRecord.status === 'locked',
          lockedAt: periodLockRecord.locked_at || null,
          lockedByEmail: periodLockRecord.locked_by_email || null,
          lockedByName: periodLockRecord.locked_by_name || null,
          lockNote: periodLockRecord.lock_note || '',
          unlockedAt: periodLockRecord.unlocked_at || null,
          unlockedByEmail: periodLockRecord.unlocked_by_email || null,
          unlockReason: periodLockRecord.unlock_reason || ''
        }
      : {
          monthKey: targetMonthKey,
          status: 'open',
          locked: false,
          lockedAt: null,
          lockedByEmail: null,
          lockedByName: null,
          lockNote: '',
          unlockedAt: null,
          unlockedByEmail: null,
          unlockReason: ''
        },
    openQuestionsCount:
      Number(slaOverview.openUnclaimedCount || 0) + Number(slaOverview.claimedInProgressCount || 0),
    totalQuestionsCount: Number(slaOverview.totalVisibleQuestions || 0),
    slaOverview,
    pointsConfig: FORUM_COMPETITION_CONFIG,
    leaderboard,
    eventDetails
  };
}

export async function loadCompetitionPeriodRecord(env, deps, monthKey) {
  const cleanMonth = String(monthKey || '').trim();
  if (!/^\d{4}-\d{2}$/.test(cleanMonth)) return null;
  const { supabaseRequest, isSupabaseTableUnavailable, markSupabaseTableUnavailable } = deps;

  let tblRow = null;
  let primaryOk = false;
  if (!isSupabaseTableUnavailable(env, 'ktn_forum_competition_periods')) {
    const res = await supabaseRequest(
      env,
      `ktn_forum_competition_periods?month_key=eq.${encodeURIComponent(cleanMonth)}&limit=1`
    ).catch(() => ({ ok: false, data: [] }));
    if (res?.status === 404) {
      markSupabaseTableUnavailable(env, 'ktn_forum_competition_periods');
    } else if (res?.ok) {
      primaryOk = true;
      if (Array.isArray(res.data) && res.data[0]) {
        tblRow = res.data[0];
      }
    }
  }

  if (tblRow) {
    return tblRow;
  }

  if (primaryOk && env?.KTN_FORUM_LEGACY_ALERT_READ !== 'true') {
    return null;
  }

  const alertId = `FORUM_COMP_PERIOD_${cleanMonth}`;
  const alertRes = await supabaseRequest(
    env,
    `ktn_dlp_alerts?room_id=eq.FORUM_COMPETITION_PERIOD&id=eq.${encodeURIComponent(alertId)}&limit=1`
  ).catch(() => ({ ok: false, data: [] }));

  let alertRow = null;
  if (alertRes?.ok && Array.isArray(alertRes.data) && alertRes.data[0]) {
    try {
      alertRow = JSON.parse(alertRes.data[0].blocked_content || '{}');
    } catch {}
  }

  return alertRow || null;
}

export async function saveCompetitionPeriodRecord(env, deps, record) {
  const cleanMonth = String(record?.month_key || '').trim();
  if (!cleanMonth) return { ok: false, record: null };
  const nowIso = new Date().toISOString();
  const payload = {
    month_key: cleanMonth,
    status: record.status === 'locked' ? 'locked' : 'open',
    locked_at: record.locked_at || null,
    locked_by_email: record.locked_by_email || null,
    locked_by_name: record.locked_by_name || null,
    lock_note: String(record.lock_note || ''),
    unlocked_at: record.unlocked_at || null,
    unlocked_by_email: record.unlocked_by_email || null,
    unlock_reason: String(record.unlock_reason || ''),
    points_config: record.points_config || FORUM_COMPETITION_CONFIG,
    snapshot_leaderboard: Array.isArray(record.snapshot_leaderboard)
      ? record.snapshot_leaderboard
      : [],
    snapshot_summary: record.snapshot_summary || {},
    created_at: record.created_at || nowIso,
    updated_at: nowIso
  };

  const {
    supabaseRequest,
    upsertStructuredAlertRecord,
    isSupabaseTableUnavailable,
    markSupabaseTableUnavailable
  } = deps;

  let primarySaved = false;
  if (!isSupabaseTableUnavailable(env, 'ktn_forum_competition_periods')) {
    const tblRes = await supabaseRequest(
      env,
      'ktn_forum_competition_periods?on_conflict=month_key',
      {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: payload
      }
    ).catch(() => ({ ok: false }));
    if (tblRes?.ok) {
      primarySaved = true;
    } else if (tblRes?.status === 404) {
      markSupabaseTableUnavailable(env, 'ktn_forum_competition_periods');
    }
  }

  if (primarySaved) {
    return { ok: true, record: payload };
  }

  const alertSave = await upsertStructuredAlertRecord(env, {
    id: `FORUM_COMP_PERIOD_${cleanMonth}`,
    roomId: 'FORUM_COMPETITION_PERIOD',
    senderEmail: payload.locked_by_email || payload.unlocked_by_email || 'admin@khongtunhi.com',
    senderName: payload.locked_by_name || 'Quản lý Học viện',
    senderRole: 'admin',
    payload,
    reason: `FORUM_PERIOD_${payload.status.toUpperCase()}_${cleanMonth}`
  });

  return { ok: Boolean(alertSave?.ok), record: payload };
}

/**
 * Cron job:
 * 1) Releases any claimed questions older than 60 minutes back to 'open'.
 * 2) Sends deduplicated SLA reminders for unanswered questions (>= 2h business hours, >= 12h rescue)
 *    during Vietnam daytime hours [08:00, 22:00).
 */
export async function runForumSlaAndClaimCron(env, deps, options = {}) {
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const {
    supabaseRequest,
    normalizeEmail,
    loadTeacherDirectory,
    loadAllForumQuestions,
    loadAllForumAnswers,
    saveForumQuestion,
    dispatchWebPushForQuery,
    invalidateUsersNotifSummaryCache,
    getAcademicSupportAdminEmails,
    shortPersonName,
    smartTruncate,
    shortCoursePushLabel,
    COURSE_CHAT_ALIASES = {}
  } = deps;

  const rawPendingQs = await loadAllForumQuestions(env, {
    includeHidden: false,
    statuses: ['open', 'claimed']
  });
  const pendingQs = Array.isArray(rawPendingQs)
    ? rawPendingQs.filter((q) => q && (q.status === 'open' || q.status === 'claimed'))
    : [];

  if (pendingQs.length === 0) {
    return {
      ok: true,
      releasedCount: 0,
      reminded2hCount: 0,
      reminded12hCount: 0,
      skippedOutsideBusinessHours: !isWithinVnBusinessHours(nowMs),
      skippedEmptyQueue: true
    };
  }

  const activeQIds = pendingQs.map((q) => q.id).filter(Boolean);
  const [allAns, teachers, coursesRes, dedupAlertsRes] = await Promise.all([
    loadAllForumAnswers(env, activeQIds),
    loadTeacherDirectory(env),
    supabaseRequest(env, 'ktn_courses?select=*').catch(() => ({ ok: false, data: [] })),
    supabaseRequest(
      env,
      'ktn_dlp_alerts?room_id=eq.FORUM_SLA_REMINDER_LOG&order=created_at.desc&limit=500'
    ).catch(() => ({ ok: false, data: [] }))
  ]);
  const allQs = pendingQs;

  const answersByQ = new Map();
  for (const a of Array.isArray(allAns) ? allAns : []) {
    if (!a || a.status === 'hidden') continue;
    const qid = String(a.question_id || a.questionId || '');
    if (!qid) continue;
    if (!answersByQ.has(qid)) answersByQ.set(qid, []);
    answersByQ.get(qid).push(a);
  }

  let releasedCount = 0;
  if (Array.isArray(allQs)) {
    for (let i = 0; i < allQs.length; i += 1) {
      const q = allQs[i];
      if (q && q.status === 'claimed' && isQuestionClaimExpired(q, nowMs)) {
        const releasedQ = normalizeClaimExpiryForQuestion(q, nowMs);
        await saveForumQuestion(env, releasedQ, { role: 'system', email: 'system@khongtunhi.com' }).catch(() => null);
        allQs[i] = releasedQ;
        releasedCount += 1;
      }
    }
  }

  // Only push reminders inside Vietnam daytime hours [08:00, 22:00)
  if (!isWithinVnBusinessHours(nowMs)) {
    return {
      ok: true,
      releasedCount,
      reminded2hCount: 0,
      reminded12hCount: 0,
      skippedOutsideBusinessHours: true
    };
  }

  const sentIds = new Set(
    (dedupAlertsRes?.ok && Array.isArray(dedupAlertsRes.data) ? dedupAlertsRes.data : []).map((r) =>
      String(r?.id || '')
    )
  );

  const activeTeachers = (Array.isArray(teachers) ? teachers : []).filter(
    (t) => t && t.active !== false && t.status !== 'locked' && t.status !== 'suspended'
  );
  const activeTeacherEmails = activeTeachers
    .map((t) => normalizeEmail(t.email))
    .filter(Boolean);
  const adminEmails = typeof getAcademicSupportAdminEmails === 'function' ? getAcademicSupportAdminEmails(env) : [];

  const courseRows = coursesRes?.ok && Array.isArray(coursesRes.data) ? coursesRes.data : [];

  const getCourseTeacherEmails = (rawCourseId) => {
    const cleanCid = String(rawCourseId || '').trim().toLowerCase();
    const canonicalCid = COURSE_CHAT_ALIASES[cleanCid] || cleanCid;
    const set = new Set();
    for (const c of courseRows) {
      const cid = String(c?.course_id || c?.id || '').trim().toLowerCase();
      const normCid = COURSE_CHAT_ALIASES[cid] || cid;
      const em = normalizeEmail(c?.teacher_email || '');
      if ((normCid === canonicalCid || cid === cleanCid) && em && activeTeacherEmails.includes(em)) {
        set.add(em);
      }
    }
    for (const t of activeTeachers) {
      const em = normalizeEmail(t.email);
      const assigned = Array.isArray(t.assigned_courses) ? t.assigned_courses : [];
      if (
        assigned.some((cid) => {
          const c = String(cid || '').trim().toLowerCase();
          return (COURSE_CHAT_ALIASES[c] || c) === canonicalCid || c === cleanCid;
        })
      ) {
        set.add(em);
      }
    }
    return set.size > 0 ? Array.from(set) : activeTeacherEmails;
  };

  let reminded2hCount = 0;
  let reminded12hCount = 0;
  const invalidatedEmails = new Set();

  for (const q of Array.isArray(allQs) ? allQs : []) {
    if (!q || q.status === 'hidden' || q.status === 'resolved' || q.status === 'answered') continue;
    const qAns = answersByQ.get(String(q.id)) || [];
    const hasTeacherAns =
      Boolean(
        q.has_teacher_answer ??
        q.hasTeacherAnswer ??
        q.first_teacher_answered_at ??
        q.firstTeacherAnsweredAt ??
        q.first_answered_at ??
        q.firstAnsweredAt
      ) ||
      qAns.some(
        (a) => a && a.status !== 'hidden' && (a.author_role === 'teacher' || a.author_role === 'admin' || a.authorRole === 'teacher' || a.authorRole === 'admin')
      );
    if (hasTeacherAns) continue;

    const sla = computeQuestionSlaMeta(q, nowMs, qAns);
    const shortCourse =
      typeof shortCoursePushLabel === 'function' ? shortCoursePushLabel(q.course_id) : 'Khóa online';
    const studentShort =
      typeof shortPersonName === 'function'
        ? shortPersonName(q.student_name, 'student')
        : q.student_name || 'Học viên';
    const snippet =
      typeof smartTruncate === 'function' ? smartTruncate(q.title || q.content, 50) : String(q.title || '').slice(0, 50);

    if (sla.slaStatus === 'overdue_12h') {
      const eventId = `FORUM-SLA-12H-${q.id}`;
      if (!sentIds.has(eventId) && !q.sla_reminded_12h_at) {
        const recipients = Array.from(new Set([...activeTeacherEmails, ...adminEmails])).filter(Boolean);
        if (recipients.length > 0) {
          await dispatchWebPushForQuery(
            env,
            '',
            {
              id: eventId,
              eventId,
              eventType: 'forum_question',
              courseId: q.course_id || '',
              unitId: q.unit_id || '',
              lessonNum: q.lesson_num || 1,
              questionId: q.id,
              title: `Giải cứu câu hỏi tồn > 12h (+3đ) · ${shortCourse}`,
              body: `${studentShort} (Bài ${q.lesson_num || 1}): ${snippet}`,
              action_url: `/custom-page/so-lien-lac-test#/teacher?tab=forum&questionId=${encodeURIComponent(q.id)}`
            },
            {
              eventId,
              eventType: 'forum_question',
              recipientEmails: recipients
            }
          ).catch(() => null);
          await deps.upsertStructuredAlertRecord(env, {
            id: eventId,
            roomId: 'FORUM_SLA_REMINDER_LOG',
            senderEmail: 'system@khongtunhi.com',
            senderName: 'Hệ thống',
            senderRole: 'system',
            payload: { questionId: q.id, level: '12h', sentAt: new Date(nowMs).toISOString() },
            reason: 'FORUM_SLA_12H'
          }).catch(() => null);
          await saveForumQuestion(
            env,
            { ...q, sla_reminded_12h_at: new Date(nowMs).toISOString() },
            { role: 'system', email: 'system@khongtunhi.com' }
          ).catch(() => null);
          recipients.forEach((em) => invalidatedEmails.add(em));
          sentIds.add(eventId);
          reminded12hCount += 1;
        }
      }
    } else if (sla.slaStatus === 'warn_2h') {
      const eventId = `FORUM-SLA-2H-${q.id}`;
      if (!sentIds.has(eventId) && !q.sla_reminded_2h_at) {
        const recipients = getCourseTeacherEmails(q.course_id);
        if (recipients.length > 0) {
          await dispatchWebPushForQuery(
            env,
            '',
            {
              id: eventId,
              eventId,
              eventType: 'forum_question',
              courseId: q.course_id || '',
              unitId: q.unit_id || '',
              lessonNum: q.lesson_num || 1,
              questionId: q.id,
              title: `Câu hỏi chờ hơn 2 giờ · ${shortCourse}`,
              body: `${studentShort} đang chờ giải đáp (Bài ${q.lesson_num || 1}): ${snippet}`,
              action_url: `/custom-page/so-lien-lac-test#/teacher?tab=forum&questionId=${encodeURIComponent(q.id)}`
            },
            {
              eventId,
              eventType: 'forum_question',
              recipientEmails: recipients
            }
          ).catch(() => null);
          await deps.upsertStructuredAlertRecord(env, {
            id: eventId,
            roomId: 'FORUM_SLA_REMINDER_LOG',
            senderEmail: 'system@khongtunhi.com',
            senderName: 'Hệ thống',
            senderRole: 'system',
            payload: { questionId: q.id, level: '2h', sentAt: new Date(nowMs).toISOString() },
            reason: 'FORUM_SLA_2H'
          }).catch(() => null);
          await saveForumQuestion(
            env,
            { ...q, sla_reminded_2h_at: new Date(nowMs).toISOString() },
            { role: 'system', email: 'system@khongtunhi.com' }
          ).catch(() => null);
          recipients.forEach((em) => invalidatedEmails.add(em));
          sentIds.add(eventId);
          reminded2hCount += 1;
        }
      }
    }
  }

  if (invalidatedEmails.size > 0 && typeof invalidateUsersNotifSummaryCache === 'function') {
    await invalidateUsersNotifSummaryCache(Array.from(invalidatedEmails), options.ctx || null, 40).catch(() => null);
  }

  return {
    ok: true,
    releasedCount,
    reminded2hCount,
    reminded12hCount,
    skippedOutsideBusinessHours: false
  };
}
