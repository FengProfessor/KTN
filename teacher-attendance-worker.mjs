/**
 * Pure Teacher Attendance, Pending Completion Reminder & Monthly Payroll Summary Engine.
 * Zero direct global fetch calls — all I/O executes through injected `deps`
 * so production Cloudflare Worker and local Vitest VM sandbox behave identically.
 */

import {
  VN_OFFSET_MS,
  getVnDateParts,
  normalizeClassCode as sharedNormalizeClassCode,
  normalizeEmail as sharedNormalizeEmail
} from './worker-shared-utils.mjs';

export { VN_OFFSET_MS };

export const VN_DAY_LABELS = {
  0: 'Chủ Nhật',
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7'
};

export const VN_DAY_SHORT_LABELS = {
  0: 'CN',
  1: 'T2',
  2: 'T3',
  3: 'T4',
  4: 'T5',
  5: 'T6',
  6: 'T7'
};

const VN_WEEKDAY_SORT_ORDER = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 0: 7 };

export function normalizeEmailLocal(raw) {
  return sharedNormalizeEmail(raw);
}

export function normalizeClassCode(raw) {
  return sharedNormalizeClassCode(raw);
}

export function normalizeTimeHHMM(raw, fallback = '') {
  const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallback;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function timeHHMMToMinutes(timeStr) {
  const m = String(timeStr || '').match(/^(\d{2}):(\d{2})$/);
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function addOneHourHHMM(timeStr) {
  const m = String(timeStr || '').match(/^(\d{2}):(\d{2})$/);
  if (!m) return '20:30';
  const nextH = (Number(m[1]) + 1) % 24;
  return `${String(nextH).padStart(2, '0')}:${m[2]}`;
}

export function computeDurationMinutesHHMM(startStr, endStr, fallbackMinutes = 60) {
  const sm = String(startStr || '').match(/^(\d{2}):(\d{2})$/);
  const em = String(endStr || '').match(/^(\d{2}):(\d{2})$/);
  if (!sm || !em) return fallbackMinutes;
  let diff = (Number(em[1]) * 60 + Number(em[2])) - (Number(sm[1]) * 60 + Number(sm[2]));
  if (diff <= 0) diff += 24 * 60;
  return diff > 0 && diff <= 360 ? diff : fallbackMinutes;
}

export function addDurationMinutesHHMM(timeStr, durationMinutes = 60) {
  const m = String(timeStr || '').match(/^(\d{2}):(\d{2})$/);
  if (!m) return '20:30';
  const mins = Number.isFinite(Number(durationMinutes)) && Number(durationMinutes) > 0
    ? Math.round(Number(durationMinutes))
    : 60;
  const totalMins = (Number(m[1]) * 60 + Number(m[2]) + mins) % (24 * 60);
  const hh = Math.floor(totalMins / 60);
  const mm = totalMins % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getVnDateTimeParts(epochMs = Date.now()) {
  const safeMs = Number.isFinite(Number(epochMs)) ? Number(epochMs) : Date.now();
  const parts = getVnDateParts(safeMs);
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    dayOfWeek: parts.dayOfWeek,
    hours: parts.hours,
    minutes: parts.minutes,
    dateStr: parts.dateStr,
    timeStr: parts.timeStr
  };
}

export function vnDateTimeToEpochMs(dateStr, timeStr = '19:30') {
  const dm = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tm = String(timeStr || '19:30').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!dm || !tm) return NaN;
  const year = Number(dm[1]);
  const month = Number(dm[2]);
  const day = Number(dm[3]);
  const hour = Number(tm[1]);
  const minute = Number(tm[2]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return NaN;
  }
  return Date.UTC(year, month - 1, day, hour - 7, minute, 0, 0);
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

export function toVnYmd(isoOrMs) {
  if (isoOrMs === null || isoOrMs === undefined || isoOrMs === '') return '';
  if (typeof isoOrMs === 'string') {
    const trimmed = isoOrMs.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return normalizeYmd(trimmed);
    }
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) {
      return getVnDateTimeParts(parsed).dateStr;
    }
    return '';
  }
  if (typeof isoOrMs === 'number' && Number.isFinite(isoOrMs)) {
    return getVnDateTimeParts(isoOrMs).dateStr;
  }
  return '';
}

export function normalizeMonthYyyyMm(raw, nowMs = Date.now()) {
  const s = String(raw || '').trim();
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) return s;
  return getVnDateTimeParts(nowMs).dateStr.slice(0, 7);
}

export function getDaysInMonth(year, month) {
  return new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
}

export function isNearMonthEndInVn(nowMs = Date.now(), thresholdDays = 3) {
  const vn = getVnDateTimeParts(nowMs);
  const daysInMonth = getDaysInMonth(vn.year, vn.month);
  const remainingDays = Math.max(1, daysInMonth - vn.day + 1);
  const monthStr = `${vn.year}-${String(vn.month).padStart(2, '0')}`;
  return {
    isNearMonthEnd: remainingDays <= thresholdDays,
    remainingDays,
    daysInMonth,
    day: vn.day,
    monthStr
  };
}

function formatVnDateDisplay(ymd) {
  const clean = normalizeYmd(ymd);
  if (!clean) return String(ymd || '');
  const [y, m, d] = clean.split('-');
  return `${d}/${m}/${y}`;
}

export function buildWeekdayScheduleSlotsByDay(cfg) {
  const slotsByDay = new Map();
  const seenKeys = new Set();
  const rawSlots = cfg?.scheduleSlots ?? cfg?.schedule_slots;
  const pushSlot = (dowRaw, sl) => {
    const dow = Number(dowRaw);
    if (!Number.isInteger(dow) || dow < 0 || dow > 6) return;
    const st = normalizeTimeHHMM(sl?.startTime, '');
    if (!st) return;
    const et = normalizeTimeHHMM(sl?.endTime, addOneHourHHMM(st));
    const key = `${dow}|${st}|${et}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    if (!slotsByDay.has(dow)) slotsByDay.set(dow, []);
    slotsByDay.get(dow).push({ dayOfWeek: dow, startTime: st, endTime: et });
  };
  if (Array.isArray(rawSlots)) {
    for (const sl of rawSlots) {
      pushSlot(sl?.dayOfWeek ?? sl?.day, sl);
    }
  } else if (rawSlots && typeof rawSlots === 'object') {
    for (const [k, sl] of Object.entries(rawSlots)) {
      pushSlot(sl?.dayOfWeek ?? sl?.day ?? k, sl);
    }
  }
  for (const list of slotsByDay.values()) {
    list.sort((a, b) => a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime));
  }
  return slotsByDay;
}

export function buildWeekdayScheduleSlotMap(cfg) {
  const slotsByDay = buildWeekdayScheduleSlotsByDay(cfg);
  const slotMap = new Map();
  for (const [dow, list] of slotsByDay.entries()) {
    if (list.length > 0) slotMap.set(dow, list[0]);
  }
  return slotMap;
}

export function parseLegacyScheduleSuggestionLocal(rawText) {
  const text = String(rawText || '').trim();
  if (!text || text === 'Chưa có lịch học chính thức') return null;
  const timeMatch = text.match(/\b(\d{1,2}:\d{2})(?:\s*[-–~]\s*(\d{1,2}:\d{2}))?/);
  const startTime = timeMatch ? normalizeTimeHHMM(timeMatch[1], '19:30') : '19:30';
  const endTime = timeMatch && timeMatch[2]
    ? normalizeTimeHHMM(timeMatch[2], addOneHourHHMM(startTime))
    : addOneHourHHMM(startTime);
  const days = new Set();
  const tMatches = text.matchAll(/(?:thứ|thu|\bt)\s*([2-7])/gi);
  for (const m of tMatches) {
    const num = Number(m[1]);
    if (num >= 2 && num <= 7) days.add(num - 1);
  }
  if (/chủ\s*nhật|chu\s*nhat|\bcn\b/i.test(text)) {
    days.add(0);
  }
  const daysOfWeek = Array.from(days).sort(
    (a, b) => (VN_WEEKDAY_SORT_ORDER[a] || 9) - (VN_WEEKDAY_SORT_ORDER[b] || 9)
  );
  if (daysOfWeek.length === 0) return null;
  return {
    daysOfWeek,
    startTime,
    endTime,
    timezone: 'Asia/Ho_Chi_Minh',
    scheduleMode: 'weekly',
    legacySourceText: text
  };
}

function extractTeacherMetaLocal(row = {}) {
  const aliases = Array.isArray(row.aliases) ? row.aliases : [];
  const aliasClasses = [];
  for (const a of aliases) {
    if (typeof a === 'string' && a.startsWith('__class:')) {
      const c = normalizeClassCode(a.slice(8));
      if (c) aliasClasses.push(c);
    }
  }
  const colClasses = Array.isArray(row.assigned_classes)
    ? row.assigned_classes.map((c) => normalizeClassCode(c)).filter(Boolean)
    : [];
  const assignedClasses = Array.from(new Set([...colClasses, ...aliasClasses]));
  return {
    assignedClasses,
    aliases
  };
}

/**
 * Expand a class schedule config (`CLASS_SCHEDULE_CONFIG`) into all calendar occurrences
 * landing inside `[fromYmd, toYmd]` (`YYYY-MM-DD`, inclusive, capped at 370 days) in `Asia/Ho_Chi_Minh`.
 */
export function enumerateClassOccurrencesInRange(cfg, fromYmd, toYmd, options = {}) {
  if (!cfg || typeof cfg !== 'object') return [];
  const cfgStatus = String(cfg.status || '').trim().toLowerCase();
  if (cfgStatus === 'paused' && !options.includePaused) return [];
  if (cfgStatus !== 'confirmed' && !(cfgStatus === 'paused' && options.includePaused) && !options.includeUnconfirmed) return [];

  const startClean = normalizeYmd(fromYmd);
  const endClean = normalizeYmd(toYmd);
  if (!startClean || !endClean || startClean > endClean) return [];

  const classCode = normalizeClassCode(cfg.classCode || cfg.class_code || options.classCode || '');
  const startDefault = normalizeTimeHHMM(cfg.startTime, '19:30');
  const endDefault = normalizeTimeHHMM(cfg.endTime, addOneHourHHMM(startDefault));
  const effectiveFrom = normalizeYmd(cfg.effectiveFrom || cfg.effective_from);
  const effectiveUntil = normalizeYmd(cfg.effectiveUntil || cfg.effective_until);
  const scheduleMode =
    cfg.scheduleMode === 'custom_sessions' || cfg.mode === 'custom_sessions'
      ? 'custom_sessions'
      : 'weekly';

  const slotsByDay = buildWeekdayScheduleSlotsByDay(cfg);
  const rawDays = Array.isArray(cfg.daysOfWeek)
    ? cfg.daysOfWeek
    : Array.isArray(cfg.day_of_week)
      ? cfg.day_of_week
      : [];
  const daysSet = new Set([
    ...rawDays
      .filter((d) => d !== null && d !== undefined && String(d).trim() !== '' && Number.isInteger(Number(d)))
      .map(Number)
      .filter((d) => d >= 0 && d <= 6),
    ...Array.from(slotsByDay.keys())
  ]);

  const customMap = new Map();
  if (Array.isArray(cfg.customSessions)) {
    for (const cs of cfg.customSessions) {
      const dt = normalizeYmd(cs?.date);
      if (!dt) continue;
      if (!customMap.has(dt)) customMap.set(dt, []);
      customMap.get(dt).push(cs);
    }
  }

  const exceptionsByDate = new Map();
  const ensureExGroup = (dt) => {
    if (!exceptionsByDate.has(dt)) {
      exceptionsByDate.set(dt, { wholeDay: null, byStartTime: new Map() });
    }
    return exceptionsByDate.get(dt);
  };
  const makeupExtrasMap = new Map();
  if (Array.isArray(cfg.exceptions)) {
    for (const ex of cfg.exceptions) {
      const dt = normalizeYmd(ex?.date);
      const exStatus = String(ex?.status || ex?.type || '').trim().toLowerCase();
      if (!dt || !exStatus) continue;
      const origStart = normalizeTimeHHMM(ex?.originalStartTime || ex?.original_start_time, '');
      const newDate = normalizeYmd(ex?.newDate || ex?.makeupDate || ex?.makeup_date);
      const group = ensureExGroup(dt);
      if (
        (exStatus === 'rescheduled' || exStatus === 'postponed' || exStatus === 'cancelled') &&
        newDate &&
        newDate !== dt
      ) {
        const mappedOrig = {
          ...ex,
          ...(origStart ? { originalStartTime: origStart } : {}),
          status: exStatus === 'rescheduled' ? 'postponed' : exStatus,
          type: exStatus === 'rescheduled' ? 'postponed' : exStatus,
          movedToDate: newDate,
          makeupDate: newDate,
          note: ex?.note || `Đổi lịch sang ${newDate}`
        };
        if (origStart) group.byStartTime.set(origStart, mappedOrig);
        else group.wholeDay = mappedOrig;
        const makeupStart = ex?.makeupTime || ex?.makeup_time || ex?.newStartTime || ex?.startTime;
        const makeupEnd = ex?.makeupEndTime || ex?.newEndTime || ex?.endTime;
        if (!makeupExtrasMap.has(newDate)) makeupExtrasMap.set(newDate, []);
        makeupExtrasMap.get(newDate).push({
          ...ex,
          date: newDate,
          originalDate: dt,
          ...(origStart ? { originalStartTime: origStart } : {}),
          status: 'rescheduled',
          type: 'rescheduled',
          isMakeup: true,
          startTime: makeupStart || undefined,
          endTime: makeupEnd || undefined,
          note: ex?.note ? `Bù buổi ${dt}: ${ex.note}` : `Học bù cho buổi ${dt}`
        });
      } else {
        const mapped = {
          ...ex,
          ...(origStart ? { originalStartTime: origStart } : {}),
          status: exStatus,
          type: exStatus
        };
        if (origStart) group.byStartTime.set(origStart, mapped);
        else group.wholeDay = mapped;
      }
    }
  }

  const startDefaultMins = timeHHMMToMinutes(startDefault);
  const endDefaultMins = timeHHMMToMinutes(endDefault);
  const defaultFallbackDurationMins = computeDurationMinutesHHMM(startDefault, endDefault, 60);
  const parsedSlotsByDay = new Map();
  for (const [dow, list] of slotsByDay.entries()) {
    parsedSlotsByDay.set(
      dow,
      list.map((sl) => ({
        ...sl,
        startMins: timeHHMMToMinutes(sl.startTime),
        endMins: timeHHMMToMinutes(sl.endTime),
        defaultDurationMins: computeDurationMinutesHHMM(sl.startTime, sl.endTime, 60)
      }))
    );
  }

  const results = [];
  const [sy, sm, sd] = startClean.split('-').map(Number);
  const [ey, em, ed] = endClean.split('-').map(Number);
  const cursorDt = new Date(Date.UTC(sy, sm - 1, sd));
  const endDtMs = Date.UTC(ey, em - 1, ed);
  const maxDays = Math.max(1, Number(options.maxDays) || 370);

  for (let guard = 0; guard < maxDays && cursorDt.getTime() <= endDtMs; guard++) {
    const dayUtcMs = cursorDt.getTime();
    const year = cursorDt.getUTCFullYear();
    const month = cursorDt.getUTCMonth() + 1;
    const d = cursorDt.getUTCDate();
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dayOfWeek = cursorDt.getUTCDay();
    cursorDt.setUTCDate(d + 1);

    const extraMakeups = makeupExtrasMap.get(dateStr) || [];
    const dayCustomSessions = customMap.get(dateStr) || [];
    const inEffectiveWindow =
      (!effectiveFrom || dateStr >= effectiveFrom) &&
      (!effectiveUntil || dateStr <= effectiveUntil);

    if (!inEffectiveWindow && extraMakeups.length === 0 && dayCustomSessions.length === 0) continue;

    const dayExGroup = exceptionsByDate.get(dateStr) || null;
    const isCustomMode = scheduleMode === 'custom_sessions';
    const dayParsedSlots = parsedSlotsByDay.get(dayOfWeek) || [];
    const isScheduledDay =
      inEffectiveWindow &&
      (isCustomMode ? dayCustomSessions.length > 0 : (dayParsedSlots.length > 0 || daysSet.has(dayOfWeek)));
    const hasSameDayRescheduled = Boolean(
      inEffectiveWindow &&
      dayExGroup &&
      ((dayExGroup.wholeDay && dayExGroup.wholeDay.status === 'rescheduled') ||
        Array.from(dayExGroup.byStartTime.values()).some((e) => e.status === 'rescheduled'))
    );
    const emittedStartTimes = new Set();

    if (isScheduledDay || hasSameDayRescheduled) {
      if (isCustomMode) {
        for (const customSession of dayCustomSessions) {
          const ex =
            (customSession?.startTime && dayExGroup?.byStartTime.get(normalizeTimeHHMM(customSession.startTime, ''))) ||
            dayExGroup?.wholeDay ||
            null;
          let sessionStart;
          let sessionEnd;
          let startMins;
          let endMins;
          if (!ex && !customSession) {
            sessionStart = startDefault;
            sessionEnd = endDefault;
            startMins = startDefaultMins;
            endMins = endDefaultMins;
          } else {
            sessionStart = normalizeTimeHHMM(
              ex?.startTime || ex?.newStartTime || customSession?.startTime || startDefault,
              startDefault
            );
            sessionEnd = normalizeTimeHHMM(
              ex?.endTime || ex?.newEndTime || customSession?.endTime || endDefault,
              addOneHourHHMM(sessionStart)
            );
            startMins = timeHHMMToMinutes(sessionStart);
            endMins = timeHHMMToMinutes(sessionEnd);
          }
          emittedStartTimes.add(sessionStart);
          if (!Number.isFinite(startMins)) continue;
          const startEpochMs = dayUtcMs + (startMins - 420) * 60_000;
          let endEpochMs = Number.isFinite(endMins)
            ? dayUtcMs + (endMins - 420) * 60_000
            : NaN;
          if (Number.isFinite(endEpochMs) && endEpochMs <= startEpochMs) {
            endEpochMs += 86400 * 1000;
          }
          const rawExStatus = String(ex?.status || ex?.type || '').toLowerCase();
          const isCancelled =
            rawExStatus === 'cancelled' ||
            rawExStatus === 'postponed' ||
            rawExStatus === 'holiday';
          const scheduleStatus = isCancelled
            ? rawExStatus
            : rawExStatus === 'rescheduled'
              ? 'rescheduled'
              : 'scheduled';

          results.push({
            classCode,
            date: dateStr,
            sessionDate: dateStr,
            dayOfWeek,
            dayLabel: VN_DAY_LABELS[dayOfWeek] || '',
            dayShortLabel: VN_DAY_SHORT_LABELS[dayOfWeek] || '',
            startTime: sessionStart,
            endTime: sessionEnd,
            timezone: 'Asia/Ho_Chi_Minh',
            startEpochMs,
            endEpochMs,
            scheduleStatus,
            status: scheduleStatus,
            isCancelled,
            isMakeup: false,
            originalDate: null,
            note: String(ex?.note || customSession?.title || '').trim()
          });
        }
      } else {
        const weeklySlots = isScheduledDay
          ? (dayParsedSlots.length > 0
              ? dayParsedSlots
              : [{
                  dayOfWeek,
                  startTime: startDefault,
                  endTime: endDefault,
                  startMins: startDefaultMins,
                  endMins: endDefaultMins,
                  defaultDurationMins: defaultFallbackDurationMins
                }])
          : [];
        for (const weekdaySlot of weeklySlots) {
          const dayDefaultStart = weekdaySlot.startTime;
          const dayDefaultEnd = weekdaySlot.endTime;
          const slotEx = dayExGroup?.byStartTime.get(dayDefaultStart) || dayExGroup?.wholeDay || null;
          let sessionStart;
          let sessionEnd;
          let startMins;
          let endMins;
          if (!slotEx) {
            sessionStart = dayDefaultStart;
            sessionEnd = dayDefaultEnd;
            startMins = weekdaySlot.startMins;
            endMins = weekdaySlot.endMins;
          } else {
            sessionStart = normalizeTimeHHMM(
              slotEx?.startTime || slotEx?.newStartTime || dayDefaultStart,
              dayDefaultStart
            );
            sessionEnd = normalizeTimeHHMM(
              slotEx?.endTime || slotEx?.newEndTime || dayDefaultEnd,
              addOneHourHHMM(sessionStart)
            );
            startMins = timeHHMMToMinutes(sessionStart);
            endMins = timeHHMMToMinutes(sessionEnd);
          }
          emittedStartTimes.add(sessionStart);
          emittedStartTimes.add(dayDefaultStart);
          if (!Number.isFinite(startMins)) continue;
          const startEpochMs = dayUtcMs + (startMins - 420) * 60_000;
          let endEpochMs = Number.isFinite(endMins)
            ? dayUtcMs + (endMins - 420) * 60_000
            : NaN;
          if (Number.isFinite(endEpochMs) && endEpochMs <= startEpochMs) {
            endEpochMs += 86400 * 1000;
          }
          const rawExStatus = String(slotEx?.status || slotEx?.type || '').toLowerCase();
          const isCancelled =
            rawExStatus === 'cancelled' ||
            rawExStatus === 'postponed' ||
            rawExStatus === 'holiday';
          const scheduleStatus = isCancelled
            ? rawExStatus
            : rawExStatus === 'rescheduled'
              ? 'rescheduled'
              : 'scheduled';

          results.push({
            classCode,
            date: dateStr,
            sessionDate: dateStr,
            dayOfWeek,
            dayLabel: VN_DAY_LABELS[dayOfWeek] || '',
            dayShortLabel: VN_DAY_SHORT_LABELS[dayOfWeek] || '',
            startTime: sessionStart,
            endTime: sessionEnd,
            timezone: 'Asia/Ho_Chi_Minh',
            startEpochMs,
            endEpochMs,
            scheduleStatus,
            status: scheduleStatus,
            isCancelled,
            isMakeup: false,
            originalDate: null,
            note: String(slotEx?.note || '').trim()
          });
        }
        if (!isScheduledDay && hasSameDayRescheduled && dayExGroup) {
          const orphanRescheduled = [];
          if (dayExGroup.wholeDay && dayExGroup.wholeDay.status === 'rescheduled') {
            orphanRescheduled.push(dayExGroup.wholeDay);
          }
          for (const ex of dayExGroup.byStartTime.values()) {
            if (ex.status === 'rescheduled') orphanRescheduled.push(ex);
          }
          for (const ex of orphanRescheduled) {
            const sessionStart = normalizeTimeHHMM(ex?.startTime || ex?.newStartTime || startDefault, startDefault);
            const sessionEnd = normalizeTimeHHMM(ex?.endTime || ex?.newEndTime || endDefault, addOneHourHHMM(sessionStart));
            if (emittedStartTimes.has(sessionStart)) continue;
            emittedStartTimes.add(sessionStart);
            const startMins = timeHHMMToMinutes(sessionStart);
            const endMins = timeHHMMToMinutes(sessionEnd);
            if (!Number.isFinite(startMins)) continue;
            const startEpochMs = dayUtcMs + (startMins - 420) * 60_000;
            let endEpochMs = Number.isFinite(endMins) ? dayUtcMs + (endMins - 420) * 60_000 : NaN;
            if (Number.isFinite(endEpochMs) && endEpochMs <= startEpochMs) endEpochMs += 86400 * 1000;
            results.push({
              classCode,
              date: dateStr,
              sessionDate: dateStr,
              dayOfWeek,
              dayLabel: VN_DAY_LABELS[dayOfWeek] || '',
              dayShortLabel: VN_DAY_SHORT_LABELS[dayOfWeek] || '',
              startTime: sessionStart,
              endTime: sessionEnd,
              timezone: 'Asia/Ho_Chi_Minh',
              startEpochMs,
              endEpochMs,
              scheduleStatus: 'rescheduled',
              status: 'rescheduled',
              isCancelled: false,
              isMakeup: false,
              originalDate: null,
              note: String(ex?.note || '').trim()
            });
          }
        }
      }
    }

    if (!isCustomMode && dayCustomSessions.length > 0) {
      for (const customSession of dayCustomSessions) {
        const sessionStart = normalizeTimeHHMM(customSession?.startTime || startDefault, startDefault);
        const sessionEnd = normalizeTimeHHMM(
          customSession?.endTime || addOneHourHHMM(sessionStart),
          addOneHourHHMM(sessionStart)
        );
        if (emittedStartTimes.has(sessionStart)) continue;
        emittedStartTimes.add(sessionStart);
        const startMins = timeHHMMToMinutes(sessionStart);
        const endMins = timeHHMMToMinutes(sessionEnd);
        if (!Number.isFinite(startMins)) continue;
        const startEpochMs = dayUtcMs + (startMins - 420) * 60_000;
        let endEpochMs = Number.isFinite(endMins)
          ? dayUtcMs + (endMins - 420) * 60_000
          : NaN;
        if (Number.isFinite(endEpochMs) && endEpochMs <= startEpochMs) {
          endEpochMs += 86400 * 1000;
        }
        results.push({
          classCode,
          date: dateStr,
          sessionDate: dateStr,
          dayOfWeek,
          dayLabel: VN_DAY_LABELS[dayOfWeek] || '',
          dayShortLabel: VN_DAY_SHORT_LABELS[dayOfWeek] || '',
          startTime: sessionStart,
          endTime: sessionEnd,
          timezone: 'Asia/Ho_Chi_Minh',
          startEpochMs,
          endEpochMs,
          scheduleStatus: 'scheduled',
          status: 'scheduled',
          isCancelled: false,
          isMakeup: false,
          isExtraSession: true,
          originalDate: null,
          note: String(customSession?.title || 'Buổi học bổ sung').trim()
        });
      }
    }

    if (extraMakeups.length > 0) {
      const weekdaySlot = dayParsedSlots[0] || null;
      const dayDefaultStart = weekdaySlot ? weekdaySlot.startTime : startDefault;
      const dayDefaultEnd = weekdaySlot ? weekdaySlot.endTime : endDefault;
      const defaultDurationMins = weekdaySlot
        ? weekdaySlot.defaultDurationMins
        : defaultFallbackDurationMins;
      for (const mkEx of extraMakeups) {
        const sessionStart = normalizeTimeHHMM(mkEx.startTime || dayDefaultStart, dayDefaultStart);
        const sessionEnd = normalizeTimeHHMM(
          mkEx.endTime || addDurationMinutesHHMM(sessionStart, defaultDurationMins),
          dayDefaultEnd
        );
        const startMins = timeHHMMToMinutes(sessionStart);
        const endMins = timeHHMMToMinutes(sessionEnd);
        if (!Number.isFinite(startMins)) continue;
        const startEpochMs = dayUtcMs + (startMins - 420) * 60_000;
        let endEpochMs = Number.isFinite(endMins)
          ? dayUtcMs + (endMins - 420) * 60_000
          : NaN;
        if (Number.isFinite(endEpochMs) && endEpochMs <= startEpochMs) {
          endEpochMs += 86400 * 1000;
        }
        results.push({
          classCode,
          date: dateStr,
          sessionDate: dateStr,
          dayOfWeek,
          dayLabel: VN_DAY_LABELS[dayOfWeek] || '',
          dayShortLabel: VN_DAY_SHORT_LABELS[dayOfWeek] || '',
          startTime: sessionStart,
          endTime: sessionEnd,
          timezone: 'Asia/Ho_Chi_Minh',
          startEpochMs,
          endEpochMs,
          scheduleStatus: 'rescheduled',
          status: 'rescheduled',
          isCancelled: false,
          isMakeup: true,
          originalDate: mkEx.originalDate || null,
          note: String(mkEx.note || '').trim()
        });
      }
    }
  }

  results.sort((a, b) => {
    if (a.startEpochMs !== b.startEpochMs) return a.startEpochMs - b.startEpochMs;
    return (a.isMakeup ? 1 : 0) - (b.isMakeup ? 1 : 0);
  });
  return results;
}

/**
 * Expand a class schedule config (`CLASS_SCHEDULE_CONFIG`) into all calendar occurrences
 * landing inside `monthYyyyMm` (`YYYY-MM`) in `Asia/Ho_Chi_Minh`.
 */
export function enumerateClassOccurrencesInMonth(cfg, monthYyyyMm, options = {}) {
  const targetMonth = normalizeMonthYyyyMm(monthYyyyMm);
  const [yearStr, monthStr] = targetMonth.split('-');
  const lastDay = getDaysInMonth(Number(yearStr), Number(monthStr));
  return enumerateClassOccurrencesInRange(
    cfg,
    `${targetMonth}-01`,
    `${targetMonth}-${String(lastDay).padStart(2, '0')}`,
    options
  );
}

export function enumerateClassOccurrencesLongRange(cfg, fromYmd, toYmd, options = {}) {
  return enumerateClassOccurrencesInRange(cfg, fromYmd, toYmd, {
    ...options,
    maxDays: 2500
  });
}

export function resolveClassWebStartAnchor(cfg) {
  if (!cfg || typeof cfg !== 'object') {
    return { webStartDate: '', webStartSessionNum: null };
  }
  const rawDate = normalizeYmd(cfg.webStartDate || cfg.web_start_date || '');
  const rawNum = Math.floor(Number(cfg.webStartSessionNum ?? cfg.web_start_session_num ?? 0));
  if (rawDate && Number.isInteger(rawNum) && rawNum >= 1) {
    return { webStartDate: rawDate, webStartSessionNum: rawNum };
  }
  if (Array.isArray(cfg.history)) {
    for (const entry of cfg.history) {
      if (!entry || entry.kind !== 'web_start_anchor') continue;
      const hDate = normalizeYmd(entry.webStartDate || '');
      const hNum = Math.floor(Number(entry.webStartSessionNum || 0));
      if (hDate && Number.isInteger(hNum) && hNum >= 1) {
        return { webStartDate: hDate, webStartSessionNum: hNum };
      }
    }
  }
  return { webStartDate: '', webStartSessionNum: null };
}

function makeOccSlotKey(occ) {
  return `${occ.date}::${occ.startTime || ''}::${occ.isMakeup ? 'MK' : 'REG'}`;
}

export function resolveScheduledSessionNumbersForClass({
  cfg,
  clsRow,
  classSessList = [],
  occurrences = [],
  asOfDate = ''
}) {
  const resultMap = new Map();
  const occupiedNums = new Set();
  const taughtByDate = new Map();
  const postponedWholeDates = new Set();
  const postponedSlotKeys = new Set();
  const cfgExceptionWholeDates = new Set();
  const cfgExceptionSlotKeys = new Set();
  for (const ex of Array.isArray(cfg?.exceptions) ? cfg.exceptions : []) {
    const exDate = normalizeYmd(ex?.date || '');
    const exSt = String(ex?.status || ex?.type || '').trim().toLowerCase();
    const exOrigStart = normalizeTimeHHMM(ex?.originalStartTime || ex?.original_start_time, '');
    if (exDate && ['postponed', 'cancelled', 'holiday', 'rescheduled'].includes(exSt)) {
      if (exOrigStart) cfgExceptionSlotKeys.add(`${exDate}::${exOrigStart}`);
      else cfgExceptionWholeDates.add(exDate);
    }
  }

  for (const s of Array.isArray(classSessList) ? classSessList : []) {
    // Only actually taught sessions consume a lesson number; postponed sessions roll their number forward
    if (s.status === 'taught') {
      occupiedNums.add(s.sessionNum);
    }
    if (s.status === 'taught' && s.effectiveDate) {
      if (!taughtByDate.has(s.effectiveDate)) taughtByDate.set(s.effectiveDate, []);
      taughtByDate.get(s.effectiveDate).push(s);
    }
    if (s.status === 'postponed' && s.effectiveDate) {
      const sSlot = normalizeTimeHHMM(s.slotStartTime || s.slot_start_time || '', '');
      const hasCfgEx = sSlot
        ? (cfgExceptionSlotKeys.has(`${s.effectiveDate}::${sSlot}`) || cfgExceptionWholeDates.has(s.effectiveDate))
        : (cfgExceptionWholeDates.has(s.effectiveDate) || Array.from(cfgExceptionSlotKeys).some((k) => k.startsWith(`${s.effectiveDate}::`)));
      if (!hasCfgEx) {
        if (sSlot) postponedSlotKeys.add(`${s.effectiveDate}::${sSlot}`);
        else postponedWholeDates.add(s.effectiveDate);
      }
    }
  }
  const isOccPostponedByDb = (occ) => {
    if (!occ?.date) return false;
    const normStart = normalizeTimeHHMM(occ.startTime || '', '');
    if (normStart && postponedSlotKeys.has(`${occ.date}::${normStart}`)) return true;
    return postponedWholeDates.has(occ.date);
  };
  const pickTaughtMatchForOcc = (occ, candidates, usedSet) => {
    if (!Array.isArray(candidates) || candidates.length === 0) return null;
    const normStart = normalizeTimeHHMM(occ?.startTime || '', '');
    if (normStart) {
      const exact = candidates.find(
        (s) => !usedSet.has(s.sessionNum) && normalizeTimeHHMM(s.slotStartTime || s.slot_start_time || '', '') === normStart
      );
      if (exact) return exact;
    }
    return candidates.find(
      (s) => !usedSet.has(s.sessionNum) && !normalizeTimeHHMM(s.slotStartTime || s.slot_start_time || '', '')
    ) || null;
  };

  const anchor = resolveClassWebStartAnchor(cfg);

  // Case A: Class has an explicit Web-Start Anchor (webStartDate + webStartSessionNum)
  if (anchor.webStartDate && anchor.webStartSessionNum) {
    let maxDate = anchor.webStartDate;
    if (asOfDate && asOfDate > maxDate) maxDate = asOfDate;
    for (const occ of occurrences) {
      if (occ?.date && occ.date > maxDate) maxDate = occ.date;
    }
    const anchorOccupiedNums = new Set();
    for (const s of Array.isArray(classSessList) ? classSessList : []) {
      if (
        s.status === 'taught' &&
        s.effectiveDate &&
        s.effectiveDate >= anchor.webStartDate
      ) {
        anchorOccupiedNums.add(s.sessionNum);
      }
    }
    const timelineOccs = enumerateClassOccurrencesLongRange(cfg, anchor.webStartDate, maxDate)
      .filter((occ) => !occ.isCancelled && !isOccPostponedByDb(occ));

    let counter = anchor.webStartSessionNum;
    const usedNums = new Set();
    for (const occ of timelineOccs) {
      const k = makeOccSlotKey(occ);
      const taughtList = (taughtByDate.get(occ.date) || []).filter(
        (s) => s.effectiveDate >= anchor.webStartDate
      );
      const taughtMatch = pickTaughtMatchForOcc(occ, taughtList, usedNums);
      if (taughtMatch) {
        resultMap.set(k, taughtMatch.sessionNum);
        usedNums.add(taughtMatch.sessionNum);
        counter = Math.max(counter + 1, taughtMatch.sessionNum + 1);
      } else {
        while (anchorOccupiedNums.has(counter) || usedNums.has(counter)) {
          counter += 1;
        }
        resultMap.set(k, counter);
        usedNums.add(counter);
        counter += 1;
      }
    }
    return resultMap;
  }

  // Case B: No web-start anchor yet — anchor on latest taught session (postponed does NOT advance sessionNum)
  const datedTaught = (Array.isArray(classSessList) ? classSessList : [])
    .filter((s) => s.effectiveDate && s.status === 'taught')
    .sort((a, b) => {
      if (a.effectiveDate !== b.effectiveDate) return b.effectiveDate.localeCompare(a.effectiveDate);
      return b.sessionNum - a.sessionNum;
    });
  const datedPostponed = (Array.isArray(classSessList) ? classSessList : [])
    .filter((s) => s.effectiveDate && s.status === 'postponed')
    .sort((a, b) => {
      if (a.effectiveDate !== b.effectiveDate) return a.effectiveDate.localeCompare(b.effectiveDate);
      return a.sessionNum - b.sessionNum;
    });

  let anchorDate = '';
  let anchorNum = null;
  let anchorDone = false;
  if (datedTaught.length > 0) {
    anchorDate = datedTaught[0].effectiveDate;
    anchorNum = datedTaught[0].sessionNum;
    anchorDone = true;
  } else if (datedPostponed.length > 0) {
    anchorDate = datedPostponed[0].effectiveDate;
    anchorNum = Number(clsRow?.current_lesson || 0) >= 1
      ? Math.floor(Number(clsRow.current_lesson))
      : datedPostponed[0].sessionNum;
    anchorDone = false;
  } else if (Number(clsRow?.current_lesson || 0) >= 1) {
    anchorDate = asOfDate || '9999-12-31';
    anchorNum = Math.floor(Number(clsRow.current_lesson));
    anchorDone = false;
  } else {
    return resultMap;
  }

  const dedupedOccs = [];
  const seenKeys = new Set();
  for (const occ of occurrences) {
    if (!occ || occ.isCancelled || isOccPostponedByDb(occ)) continue;
    const k = makeOccSlotKey(occ);
    if (seenKeys.has(k)) continue;
    seenKeys.add(k);
    dedupedOccs.push(occ);
  }

  const beforeOccs = dedupedOccs
    .filter((o) => o.date < anchorDate)
    .sort((a, b) => b.startEpochMs - a.startEpochMs);
  const sameOrAfterOccs = dedupedOccs
    .filter((o) => o.date >= anchorDate)
    .sort((a, b) => a.startEpochMs - b.startEpochMs);

  const usedAssigned = new Set();

  let prevCand = anchorNum - 1;
  for (const occ of beforeOccs) {
    while (prevCand >= 1 && (occupiedNums.has(prevCand) || usedAssigned.has(prevCand))) {
      prevCand -= 1;
    }
    if (prevCand >= 1) {
      resultMap.set(makeOccSlotKey(occ), prevCand);
      usedAssigned.add(prevCand);
      prevCand -= 1;
    } else {
      resultMap.set(makeOccSlotKey(occ), null);
    }
  }

  let nextCand = anchorDone ? anchorNum + 1 : anchorNum;
  for (const occ of sameOrAfterOccs) {
    const k = makeOccSlotKey(occ);
    const taughtMatch = pickTaughtMatchForOcc(occ, taughtByDate.get(occ.date) || [], usedAssigned);
    if (taughtMatch) {
      resultMap.set(k, taughtMatch.sessionNum);
      usedAssigned.add(taughtMatch.sessionNum);
      nextCand = Math.max(nextCand, taughtMatch.sessionNum + 1);
      continue;
    }
    while (occupiedNums.has(nextCand) || usedAssigned.has(nextCand)) {
      nextCand += 1;
    }
    resultMap.set(k, nextCand);
    usedAssigned.add(nextCand);
    nextCand += 1;
  }

  return resultMap;
}

/**
 * Parse `CLASS_TEACHING_ASSIGNMENT` alert rows into normalized substitute & trial assignment records.
 */
export function parseTeachingAssignmentRows(rawRows = []) {
  if (Array.isArray(rawRows) && rawRows.__ktnNormalizedAssignments === true) return rawRows;
  const byId = new Map();
  for (const row of Array.isArray(rawRows) ? rawRows : []) {
    if (!row) continue;
    let parsed = row;
    if (typeof row.blocked_content === 'string') {
      try {
        parsed = JSON.parse(row.blocked_content || '{}');
      } catch {
        parsed = null;
      }
    }
    if (!parsed || typeof parsed !== 'object') continue;
    const id = String(parsed.id || row.id || '').trim();
    if (!id) continue;
    const rawType = String(parsed.type || parsed.assignmentType || '').trim().toLowerCase();
    const type =
      rawType === 'trial'
        ? 'trial'
        : rawType === 'native_teacher' || rawType === 'native'
        ? 'native_teacher'
        : rawType === 'assistant' || rawType === 'ta'
        ? 'assistant'
        : 'substitute';
    const rawStatus = String(parsed.status || 'pending').trim().toLowerCase();
    const status = rawStatus === 'pending_assign'
      ? 'pending'
      : ['pending', 'assigned', 'pending_approval', 'completed', 'rejected', 'cancelled'].includes(rawStatus)
      ? rawStatus
      : 'pending';
    const sessionDate = normalizeYmd(parsed.sessionDate || parsed.session_date || '');
    if (!sessionDate) continue;
    const startTime = normalizeTimeHHMM(parsed.startTime || parsed.start_time || '', '19:30');
    const endTime = normalizeTimeHHMM(
      parsed.endTime || parsed.end_time || '',
      addOneHourHHMM(startTime)
    );
    const classCode =
      type === 'trial'
        ? normalizeClassCode(parsed.classCode || 'DẠY THỬ') || 'DẠY THỬ'
        : normalizeClassCode(parsed.classCode || parsed.class_code || row.sender_name || '');

    byId.set(id, {
      id,
      type,
      status,
      sessionDate,
      startTime,
      endTime,
      classCode,
      className: String(
        parsed.className || parsed.class_name || (type === 'trial' ? parsed.trialStudentName || 'Dạy thử' : `Lớp ${classCode}`)
      ).trim(),
      sessionNum: parsed.sessionNum !== null && parsed.sessionNum !== undefined && Number(parsed.sessionNum) >= 1
        ? Math.floor(Number(parsed.sessionNum))
        : null,
      trialStudentName: String(parsed.trialStudentName || parsed.studentName || '').trim(),
      trialLevelNote: String(parsed.trialLevelNote || parsed.note || '').trim(),
      originalTeacherEmail: normalizeEmailLocal(parsed.originalTeacherEmail || ''),
      originalTeacherCode: String(parsed.originalTeacherCode || '').trim().toUpperCase(),
      originalTeacherName: String(parsed.originalTeacherName || '').trim(),
      requestReason: String(parsed.requestReason || parsed.reason || '').trim(),
      assignedTeacherEmail: normalizeEmailLocal(parsed.assignedTeacherEmail || ''),
      assignedTeacherCode: String(parsed.assignedTeacherCode || '').trim().toUpperCase(),
      assignedTeacherName: String(parsed.assignedTeacherName || '').trim(),
      meetingUrl: String(parsed.meetingUrl || '').trim(),
      proofImageUrl: String(parsed.proofImageUrl || parsed.proof_image_url || '').trim(),
      recordingUrl: String(parsed.recordingUrl || parsed.recording_url || '').trim(),
      taughtAt: parsed.taughtAt || null,
      completionNotes: String(parsed.completionNotes || parsed.summary || '').trim(),
      createdBy: normalizeEmailLocal(parsed.createdBy || row.sender_email || ''),
      createdAt: parsed.createdAt || row.created_at || null,
      assignedBy: normalizeEmailLocal(parsed.assignedBy || ''),
      assignedAt: parsed.assignedAt || null,
      updatedBy: normalizeEmailLocal(parsed.updatedBy || ''),
      updatedAt: parsed.updatedAt || null,
      replacesPrimaryCredit: type === 'native_teacher' ? true : Boolean(parsed.replacesPrimaryCredit),
      reviewedBy: normalizeEmailLocal(parsed.reviewedBy || ''),
      reviewedByName: String(parsed.reviewedByName || '').trim(),
      reviewedAt: parsed.reviewedAt || null,
      rejectionReason: String(parsed.rejectionReason || '').trim()
    });
  }
  const sorted = Array.from(byId.values()).sort((a, b) => {
    if (a.sessionDate !== b.sessionDate) return b.sessionDate.localeCompare(a.sessionDate);
    return (b.startTime || '').localeCompare(a.startTime || '');
  });
  Object.defineProperty(sorted, '__ktnNormalizedAssignments', { value: true, enumerable: false });
  return sorted;
}

/**
 * Merge `ktn_class_sessions` DB rows with `CLASS_SESSION_META` fallback rows by `(classCode, sessionNum)`.
 * Non-empty extended attribution fields (`taught_by_email`, `teacher_code`) in `meta` survive Tier-1 DB fallback.
 */
export function mergeClassSessionRecords(dbRows = [], metaFallbackRows = [], allowedClassSet = null) {
  const hasAllowedFilter = allowedClassSet instanceof Set;
  if (hasAllowedFilter && allowedClassSet.size === 0) return [];

  const metaMap = new Map();
  for (const rawMeta of Array.isArray(metaFallbackRows) ? metaFallbackRows : []) {
    if (!rawMeta) continue;
    let parsed = rawMeta;
    if (typeof rawMeta.blocked_content === 'string') {
      try {
        parsed = JSON.parse(rawMeta.blocked_content || '{}');
      } catch {
        parsed = null;
      }
    }
    if (!parsed || typeof parsed !== 'object') continue;
    const code = normalizeClassCode(parsed.classCode || parsed.class_code || rawMeta.sender_name || '');
    if (!code) continue;
    if (hasAllowedFilter && !allowedClassSet.has(code)) continue;
    const sNum = Math.floor(Number(parsed.sessionNum || parsed.session_num || 0));
    if (!Number.isInteger(sNum) || sNum < 1) continue;
    const metaKey = `${code}::${sNum}`;
    if (!metaMap.has(metaKey)) {
      metaMap.set(metaKey, parsed);
    }
  }

  const mergedMap = new Map();
  const buildNormalized = (row, meta) => {
    const code = normalizeClassCode(row?.class_code || row?.classCode || meta?.classCode || meta?.class_code || '');
    const sNum = Math.floor(Number(row?.session_num ?? row?.sessionNum ?? meta?.sessionNum ?? meta?.session_num ?? 0));
    if (!code || !Number.isInteger(sNum) || sNum < 1) return null;

    const pickStr = (a, b) => {
      const sa = String(a ?? '').trim();
      if (sa) return sa;
      return String(b ?? '').trim();
    };

    const rawStatus = pickStr(row?.status, meta?.status).toLowerCase();
    const status = ['scheduled', 'taught', 'postponed'].includes(rawStatus) ? rawStatus : 'scheduled';
    const isPrimaryScheduled = Boolean(
      row && meta && row !== meta && String(row?.status || '').trim().toLowerCase() === 'scheduled'
    );
    const sessionDate = normalizeYmd(pickStr(row?.session_date || row?.sessionDate, meta?.session_date || meta?.sessionDate));
    const rowHasSlotCol = Boolean(row && row !== meta && Object.prototype.hasOwnProperty.call(row, 'slot_start_time'));
    const rawSlotStart = isPrimaryScheduled
      ? String(row?.slot_start_time ?? row?.slotStartTime ?? '').trim()
      : (rowHasSlotCol && String(row.slot_start_time || '').trim()
          ? row.slot_start_time
          : pickStr(row?.slot_start_time || row?.slotStartTime, meta?.slot_start_time || meta?.slotStartTime));
    const slotStartTime = normalizeTimeHHMM(rawSlotStart, '');
    const taughtAt = isPrimaryScheduled
      ? (row?.taught_at || row?.taughtAt || null)
      : (row?.taught_at || row?.taughtAt || meta?.taught_at || meta?.taughtAt || null);
    const effectiveDate = sessionDate || toVnYmd(taughtAt) || normalizeYmd(row?.effectiveDate || '');
    const taughtByEmail = normalizeEmailLocal(
      pickStr(row?.taught_by_email || row?.taughtByEmail, meta?.taught_by_email || meta?.taughtByEmail)
    );
    const teacherCode = String(
      pickStr(row?.teacher_code || row?.teacherCode, meta?.teacher_code || meta?.teacherCode)
    ).trim().toUpperCase();
    const updatedBy = normalizeEmailLocal(pickStr(row?.updated_by || row?.updatedBy, meta?.updated_by || meta?.updatedBy));
    const postponeReason = isPrimaryScheduled
      ? String(row?.postpone_reason ?? row?.postponeReason ?? '').trim()
      : pickStr(row?.postpone_reason || row?.postponeReason, meta?.postpone_reason || meta?.postponeReason);
    const makeupDate = normalizeYmd(pickStr(row?.makeup_date || row?.makeupDate, meta?.makeup_date || meta?.makeupDate));
    const makeupTime = pickStr(row?.makeup_time || row?.makeupTime, meta?.makeup_time || meta?.makeupTime);
    const summary = pickStr(row?.summary, meta?.summary);
    const sessionTitle = pickStr(row?.session_title || row?.title, meta?.session_title || meta?.title) || `Buổi ${sNum}`;
    const proofImageUrl = isPrimaryScheduled
      ? String(row?.proof_image_url ?? row?.proofImageUrl ?? '').trim()
      : pickStr(row?.proof_image_url || row?.proofImageUrl, meta?.proof_image_url || meta?.proofImageUrl);
    const recordingUrl = isPrimaryScheduled
      ? String(row?.recording_url ?? row?.recordingUrl ?? '').trim()
      : pickStr(row?.recording_url || row?.recordingUrl, meta?.recording_url || meta?.recordingUrl);

    return {
      id: row?.id || `${code}-B${sNum}`,
      classCode: code,
      class_code: code,
      sessionNum: sNum,
      session_num: sNum,
      sessionTitle,
      session_title: sessionTitle,
      status,
      sessionDate,
      session_date: sessionDate,
      slotStartTime,
      slot_start_time: slotStartTime,
      effectiveDate,
      taughtAt,
      taught_at: taughtAt,
      taughtByEmail,
      taught_by_email: taughtByEmail,
      teacherCode,
      teacher_code: teacherCode,
      updatedBy,
      updated_by: updatedBy,
      postponeReason,
      postpone_reason: postponeReason,
      makeupDate,
      makeup_date: makeupDate,
      makeupTime,
      makeup_time: makeupTime,
      proofImageUrl,
      proof_image_url: proofImageUrl,
      recordingUrl,
      recording_url: recordingUrl,
      summary,
      updatedAt: row?.updated_at || row?.updatedAt || null
    };
  };

  for (const row of Array.isArray(dbRows) ? dbRows : []) {
    if (!row) continue;
    const code = normalizeClassCode(row.class_code || row.classCode || '');
    if (!code) continue;
    if (hasAllowedFilter && !allowedClassSet.has(code)) continue;
    const sNum = Math.floor(Number(row.session_num ?? row.sessionNum ?? 0));
    if (!Number.isInteger(sNum) || sNum < 1) continue;
    const key = `${code}::${sNum}`;
    if (
      metaMap.size === 0 &&
      typeof row.effectiveDate === 'string' &&
      typeof row.classCode === 'string' &&
      row.classCode === code &&
      row.sessionNum === sNum &&
      row.class_code === code &&
      row.session_num === sNum
    ) {
      mergedMap.set(key, row);
      continue;
    }
    const item = buildNormalized(row, metaMap.get(key) || null);
    if (item) mergedMap.set(key, item);
  }

  for (const [key, meta] of metaMap.entries()) {
    if (!mergedMap.has(key)) {
      const item = buildNormalized(meta, meta);
      if (item) mergedMap.set(key, item);
    }
  }

  return Array.from(mergedMap.values()).sort((a, b) => {
    if (a.classCode !== b.classCode) return a.classCode.localeCompare(b.classCode);
    return a.sessionNum - b.sessionNum;
  });
}

function isTeacherDeleted(tRow) {
  const aliases = Array.isArray(tRow?.aliases) ? tRow.aliases : [];
  return (
    aliases.includes('__status:deleted') ||
    aliases.some((a) => typeof a === 'string' && a.startsWith('__deleted_at:'))
  );
}

function isTeacherActive(tRow) {
  if (!tRow) return false;
  if (isTeacherDeleted(tRow)) return false;
  const rawStatus = String(tRow.status || 'active').trim().toLowerCase();
  return (
    tRow.active !== false &&
    tRow.is_active !== false &&
    !['inactive', 'locked', 'suspended', 'disabled'].includes(rawStatus)
  );
}

export function buildTeacherIndexes(teachers = [], classes = []) {
  const teachersByEmail = new Map();
  const teachersByCode = new Map();
  const allTeachersByEmail = new Map();
  const allTeachersByCode = new Map();
  const activeTeachers = [];
  const allNonDeletedTeachers = [];

  for (const t of Array.isArray(teachers) ? teachers : []) {
    if (!t) continue;
    const deleted = isTeacherDeleted(t);
    const email = normalizeEmailLocal(t.email);
    const code = String(t.code || '').trim().toUpperCase();
    const record = {
      ...t,
      email,
      code,
      name: String(t.name || t.email || code || '').trim(),
      isActive: !deleted && isTeacherActive(t),
      isDeleted: deleted
    };
    if (email) allTeachersByEmail.set(email, record);
    if (code) allTeachersByCode.set(code, record);
    if (deleted) continue;
    if (email) teachersByEmail.set(email, record);
    if (code) teachersByCode.set(code, record);
    allNonDeletedTeachers.push(record);
    if (record.isActive) activeTeachers.push(record);
  }

  const classById = new Map();
  for (const c of Array.isArray(classes) ? classes : []) {
    const cid = normalizeClassCode(c?.id || c?.code || '');
    if (cid) classById.set(cid, c);
  }

  return {
    teachersByEmail,
    teachersByCode,
    allTeachersByEmail,
    allTeachersByCode,
    activeTeachers,
    allNonDeletedTeachers,
    classById
  };
}

/**
 * Authoritative class ownership map: `ktn_classes.teacher_email` / `teacher_code` wins over stale
 * `ktn_teachers.assigned_classes` so synthetic `e2e.gv.*` teachers never hijack real classes.
 */
export function computeTeacherOwnedClassesMap(teachers = [], classes = [], prebuiltIndexes = null) {
  const { allNonDeletedTeachers, teachersByEmail, teachersByCode, classById } =
    prebuiltIndexes || buildTeacherIndexes(teachers, classes);
  const ownedSetByEmail = new Map();
  for (const t of allNonDeletedTeachers) {
    if (t.email) ownedSetByEmail.set(t.email, new Set());
  }

  for (const clsRow of classById.values()) {
    if (clsRow.active === false) continue;
    const cid = normalizeClassCode(clsRow.id || clsRow.code || '');
    const ownerEmail = normalizeEmailLocal(clsRow.teacher_email || '');
    const ownerCode = String(clsRow.teacher_code || '').trim().toUpperCase();
    let resolvedEmail = ownerEmail;
    if (!resolvedEmail && ownerCode && teachersByCode.has(ownerCode)) {
      resolvedEmail = teachersByCode.get(ownerCode).email;
    }
    if (!resolvedEmail) continue;
    const tRec = teachersByEmail.get(resolvedEmail);
    if (tRec && !tRec.isActive) continue;
    let set = ownedSetByEmail.get(resolvedEmail);
    if (!set) {
      set = new Set();
      ownedSetByEmail.set(resolvedEmail, set);
    }
    set.add(cid);
  }

  // Only honor teacher.assigned_classes for class IDs NOT present in ktn_classes (if class list incomplete)
  for (const t of allNonDeletedTeachers) {
    if (!t.isActive || !t.email) continue;
    const meta = extractTeacherMetaLocal(t);
    for (const cid of meta.assignedClasses) {
      if (classById.has(cid)) {
        // Authoritative check against class row
        const clsRow = classById.get(cid);
        if (clsRow.active === false) continue;
        const clsEmail = normalizeEmailLocal(clsRow.teacher_email || '');
        const clsCode = String(clsRow.teacher_code || '').trim().toUpperCase();
        if (!clsEmail && !clsCode) continue;
        if (clsEmail && clsEmail !== t.email) continue;
        if (!clsEmail && clsCode && clsCode !== t.code) continue;
      } else if (classById.size > 0) {
        // When ktn_classes table is populated, don't invent phantom classes unless absent
        continue;
      }
      const set = ownedSetByEmail.get(t.email);
      if (set) set.add(cid);
    }
  }

  const ownedByEmail = new Map();
  for (const [email, set] of ownedSetByEmail.entries()) {
    ownedByEmail.set(email, Array.from(set));
  }
  return ownedByEmail;
}

export function resolveSessionTeacherAttribution(sessionRow, clsRow, teachersByEmail, teachersByCode) {
  let email = normalizeEmailLocal(sessionRow?.taughtByEmail || sessionRow?.taught_by_email || '');
  const updatedByEmail = normalizeEmailLocal(sessionRow?.updatedBy || sessionRow?.updated_by || '');
  if (!email && updatedByEmail && teachersByEmail.has(updatedByEmail)) {
    email = updatedByEmail;
  }
  if (!email && clsRow) {
    email = normalizeEmailLocal(clsRow.teacher_email || '');
    if (!email && clsRow.teacher_code) {
      const codeKey = String(clsRow.teacher_code).trim().toUpperCase();
      email = teachersByCode.get(codeKey)?.email || '';
    }
  }
  const rowTeacherCode = String(sessionRow?.teacherCode || sessionRow?.teacher_code || '').trim().toUpperCase();
  if (!email && rowTeacherCode && teachersByCode.has(rowTeacherCode)) {
    email = teachersByCode.get(rowTeacherCode).email;
  }

  const matchedTeacher = email ? teachersByEmail.get(email) : null;
  const teacherCode = String(
    matchedTeacher?.code ||
    sessionRow?.teacherCode ||
    sessionRow?.teacher_code ||
    clsRow?.teacher_code ||
    ''
  ).trim().toUpperCase();
  const teacherName = String(
    matchedTeacher?.name ||
    email ||
    teacherCode ||
    'Chưa phân công'
  ).trim();

  return {
    teacherEmail: email,
    teacherCode,
    teacherName
  };
}

function getScheduleConfigFromMap(scheduleConfigsMap, classCode) {
  if (!scheduleConfigsMap) return null;
  if (scheduleConfigsMap instanceof Map) {
    return scheduleConfigsMap.get(classCode) || null;
  }
  if (typeof scheduleConfigsMap === 'object') {
    return scheduleConfigsMap[classCode] || null;
  }
  return null;
}

function listRecentMonthsForLookback(nowMs, lookbackDays = 31) {
  const endVn = getVnDateTimeParts(nowMs);
  const startVn = getVnDateTimeParts(nowMs - Math.max(1, Number(lookbackDays) || 31) * 86400 * 1000);
  const months = new Set();
  let y = startVn.year;
  let m = startVn.month;
  for (let guard = 0; guard < 24; guard++) {
    months.add(`${y}-${String(m).padStart(2, '0')}`);
    if (y === endVn.year && m === endVn.month) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return Array.from(months).sort();
}

function matchDayOccurrencesToSessions(dayOccs, daySessions, usedSessionKeys) {
  const matched = new Array(dayOccs.length).fill(null);
  if (!Array.isArray(dayOccs) || dayOccs.length === 0 || !Array.isArray(daySessions) || daySessions.length === 0) {
    return matched;
  }
  const hasExplicitCancel = dayOccs.some((o) => Boolean(o?.isCancelled));
  const statusRank = (s) => (s?.status === 'taught' ? 3 : s?.status === 'postponed' ? 2 : 1);
  const getSlot = (s) => normalizeTimeHHMM(s?.slotStartTime || s?.slot_start_time || '', '');
  const tryPick = (predicate) => {
    const candidates = daySessions.filter((s) => {
      const key = `${s.classCode}::${s.sessionNum}`;
      return !usedSessionKeys.has(key) && predicate(s);
    });
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => statusRank(b) - statusRank(a) || (a.sessionNum || 0) - (b.sessionNum || 0));
    const picked = candidates[0];
    usedSessionKeys.add(`${picked.classCode}::${picked.sessionNum}`);
    return picked;
  };

  // Pass 1: exact slotStartTime match for non-cancelled occurrences
  for (let i = 0; i < dayOccs.length; i++) {
    if (matched[i] || dayOccs[i]?.isCancelled) continue;
    const occStart = normalizeTimeHHMM(dayOccs[i]?.startTime || '', '');
    if (!occStart) continue;
    const picked = tryPick((s) => getSlot(s) === occStart && !(s.status === 'postponed' && hasExplicitCancel && dayOccs.length >= 2));
    if (picked) matched[i] = picked;
  }
  // Pass 2: legacy slotless `taught` rows to remaining non-cancelled occurrences
  for (let i = 0; i < dayOccs.length; i++) {
    if (matched[i] || dayOccs[i]?.isCancelled) continue;
    const picked = tryPick((s) => !getSlot(s) && s.status === 'taught');
    if (picked) matched[i] = picked;
  }
  // Pass 3: legacy slotless `scheduled` (or single-shift `postponed`) rows to remaining non-cancelled occurrences
  for (let i = 0; i < dayOccs.length; i++) {
    if (matched[i] || dayOccs[i]?.isCancelled) continue;
    const picked = tryPick(
      (s) =>
        !getSlot(s) &&
        (s.status === 'scheduled' || (s.status === 'postponed' && !hasExplicitCancel && dayOccs.length === 1))
    );
    if (picked) matched[i] = picked;
  }
  // Pass 4: cancelled/postponed occurrences only match `postponed` rows (exact slot first, then slotless)
  for (let i = 0; i < dayOccs.length; i++) {
    if (matched[i] || !dayOccs[i]?.isCancelled) continue;
    const occStart = normalizeTimeHHMM(dayOccs[i]?.startTime || '', '');
    const picked =
      (occStart ? tryPick((s) => s.status === 'postponed' && getSlot(s) === occStart) : null) ||
      tryPick((s) => s.status === 'postponed' && !getSlot(s));
    if (picked) matched[i] = picked;
  }
  return matched;
}

function matchOccurrenceToSession(occ, classSessionsByDate, usedSessionKeys) {
  const candidates = classSessionsByDate.get(occ.date);
  if (!candidates || candidates.length === 0) return null;
  return matchDayOccurrencesToSessions([occ], candidates, usedSessionKeys)[0] || null;
}

function addSlotToDateMap(map, clsUpper, sessionDate, startTime) {
  if (!clsUpper || !sessionDate) return;
  const dateKey = `${clsUpper}::${sessionDate}`;
  let times = map.get(dateKey);
  if (!times) {
    times = new Set();
    map.set(dateKey, times);
  }
  const normStart = normalizeTimeHHMM(startTime || '', '');
  times.add(normStart || '*');
}

function isSlotReplacedByMap(map, dateKey, startTime, sameDateCount = 0) {
  const times = map.get(dateKey);
  if (!times || times.size === 0) return false;
  if (times.has('*')) return true;
  const normStart = normalizeTimeHHMM(startTime || '', '');
  if (!normStart) return sameDateCount === 1;
  return times.has(normStart);
}

/**
 * Compute pending (overdue, unconfirmed) teaching sessions for a teacher.
 */
export function computeTeacherPendingCompletions({
  teacherEmail = '',
  nowMs = Date.now(),
  classes = [],
  teachers = [],
  scheduleConfigsMap = new Map(),
  classSessions = [],
  metaFallbackRows = [],
  attendanceRows = [],
  teachingAssignments = [],
  month = '',
  lookbackDays = 31,
  graceMinutes = 0,
  defaultWebStartDate = '',
  prebuiltTeacherIdx = null,
  prebuiltOwnedByEmail = null,
  prebuiltSessionsByClass = null,
  prebuiltNormalizedAssignments = null,
  skipSessionNumbering = false
} = {}) {
  const targetEmail = normalizeEmailLocal(teacherEmail);
  const safeNowMs = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const vnNow = getVnDateTimeParts(safeNowMs);
  const asOfDate = vnNow.dateStr;
  const rawCutover = normalizeYmd(defaultWebStartDate);
  const defaultCutoverDate = rawCutover && asOfDate >= rawCutover ? rawCutover : '';
  const targetMonth = normalizeMonthYyyyMm(month, safeNowMs);
  const nearEnd = isNearMonthEndInVn(safeNowMs, 3);

  const teacherIdx = prebuiltTeacherIdx || buildTeacherIndexes(teachers, classes);
  const { teachersByEmail, classById } = teacherIdx;
  const ownedByEmail = prebuiltOwnedByEmail || computeTeacherOwnedClassesMap(teachers, classes, teacherIdx);
  const ownedClasses = targetEmail ? (ownedByEmail.get(targetEmail) || []) : [];
  const ownedClassSet = new Set(ownedClasses);

  let sessionsByClass;
  if (prebuiltSessionsByClass instanceof Map) {
    sessionsByClass = prebuiltSessionsByClass;
  } else {
    const mergedSessions = mergeClassSessionRecords(classSessions, metaFallbackRows, ownedClassSet);
    sessionsByClass = new Map();
    for (const s of mergedSessions) {
      if (!sessionsByClass.has(s.classCode)) sessionsByClass.set(s.classCode, []);
      sessionsByClass.get(s.classCode).push(s);
    }
  }

  // Index active substitute handoffs & native-teacher takeovers so original teacher isn't nagged
  const handedOffSlotMap = new Map();
  const normalizedAssignments = Array.isArray(prebuiltNormalizedAssignments)
    ? prebuiltNormalizedAssignments
    : parseTeachingAssignmentRows(
        Array.isArray(teachingAssignments) ? teachingAssignments : []
      );
  for (const a of normalizedAssignments) {
    if (!a) continue;
    const isSubstituteActive =
      a.type === 'substitute' && (a.status === 'assigned' || a.status === 'completed');
    const isNativeTakeover =
      a.type === 'native_teacher' &&
      a.replacesPrimaryCredit === true &&
      a.status !== 'cancelled' &&
      a.status !== 'rejected';
    if (!isSubstituteActive && !isNativeTakeover) continue;
    if (a.originalTeacherEmail === targetEmail && a.classCode && a.sessionDate) {
      addSlotToDateMap(handedOffSlotMap, normalizeClassCode(a.classCode), a.sessionDate, a.startTime);
    }
  }

  const monthsToScan = month
    ? [targetMonth]
    : listRecentMonthsForLookback(safeNowMs, lookbackDays);
  const cutoffMs = safeNowMs - Math.max(0, Number(graceMinutes) || 0) * 60000;
  const minLookbackMs = safeNowMs - Math.max(1, Number(lookbackDays) || 31) * 86400 * 1000;
  const minLookbackDate = month ? `${targetMonth}-01` : getVnDateTimeParts(minLookbackMs).dateStr;

  const teacherRec = targetEmail ? teachersByEmail.get(targetEmail) : null;
  const unconfirmedOwnedSet = new Set(
    ownedClasses.filter((cc) => getScheduleConfigFromMap(scheduleConfigsMap, cc)?.status !== 'confirmed')
  );
  const attByClassSession = new Map();
  if (unconfirmedOwnedSet.size > 0) {
    for (const att of Array.isArray(attendanceRows) ? attendanceRows : []) {
      const attClass = normalizeClassCode(att?.class_code || att?.classCode || '');
      if (!attClass || !unconfirmedOwnedSet.has(attClass)) continue;
      const sNum = Math.floor(Number(att?.session_num || att?.lesson_num || 0));
      const dt = normalizeYmd(att?.date || '');
      if (!Number.isInteger(sNum) || sNum < 1 || !dt) continue;
      const stuKey = normalizeEmailLocal(att?.student_email || att?.studentEmail || '')
        || String(att?.student_code || att?.studentCode || att?.id || '').trim().toUpperCase()
        || `row_${attByClassSession.size}`;
      let clsMap = attByClassSession.get(attClass);
      if (!clsMap) {
        clsMap = new Map();
        attByClassSession.set(attClass, clsMap);
      }
      let entry = clsMap.get(sNum);
      if (!entry) {
        entry = { date: dt, students: new Set() };
        clsMap.set(sNum, entry);
      } else if (dt > entry.date) {
        entry.date = dt;
      }
      entry.students.add(stuKey);
    }
  }
  const items = [];

  for (const classCode of ownedClasses) {
    const clsRow = classById.get(classCode);
    if (clsRow && clsRow.active === false) continue;
    const cfg = getScheduleConfigFromMap(scheduleConfigsMap, classCode);

    const classSessList = sessionsByClass.get(classCode) || [];
    const anchor = resolveClassWebStartAnchor(cfg);
    const effectiveWebStartDate =
      anchor.webStartDate && defaultCutoverDate
        ? (anchor.webStartDate >= defaultCutoverDate ? anchor.webStartDate : defaultCutoverDate)
        : (anchor.webStartDate || defaultCutoverDate);
    const sessionsByDate = new Map();
    const settledNums = new Set();
    const settledDates = new Set();
    for (const s of classSessList) {
      if (s.status === 'taught') {
        settledNums.add(s.sessionNum);
      }
      if ((s.status === 'taught' || s.status === 'postponed') && s.effectiveDate) {
        settledDates.add(s.effectiveDate);
      }
      if (s.effectiveDate) {
        if (!sessionsByDate.has(s.effectiveDate)) sessionsByDate.set(s.effectiveDate, []);
        sessionsByDate.get(s.effectiveDate).push(s);
      }
    }

    const assignedPendingNums = new Set();
    const emittedPendingDates = new Set();

    if (cfg && cfg.status === 'confirmed') {
      const usedKeys = new Set();
      const pendingOccs = [];
      const allClassOccsForNumbering = [];
      const useFastRange = Boolean(skipSessionNumbering && !month);

      const processOccurrenceBatch = (occs) => {
        const occsByDate = new Map();
        const pendingDateCountMap = new Map();
        for (const o of occs) {
          if (!occsByDate.has(o.date)) occsByDate.set(o.date, []);
          occsByDate.get(o.date).push(o);
          if (!o.isCancelled) {
            pendingDateCountMap.set(o.date, (pendingDateCountMap.get(o.date) || 0) + 1);
          }
        }
        for (const [dStr, dayOccs] of occsByDate.entries()) {
          const dayMatched = matchDayOccurrencesToSessions(dayOccs, sessionsByDate.get(dStr) || [], usedKeys);
          for (let i = 0; i < dayOccs.length; i++) {
            const occ = dayOccs[i];
            const matched = dayMatched[i] || null;
            if (occ.isCancelled) continue;
            if (effectiveWebStartDate && occ.date < effectiveWebStartDate) continue;
            if (!useFastRange) allClassOccsForNumbering.push(occ);
            if (occ.date < minLookbackDate || occ.date > asOfDate) continue;
            if (occ.endEpochMs > cutoffMs) continue;
            if (isSlotReplacedByMap(handedOffSlotMap, `${classCode}::${occ.date}`, occ.startTime, pendingDateCountMap.get(occ.date) || 0)) continue;
            if (matched && (matched.status === 'taught' || matched.status === 'postponed')) {
              continue;
            }
            pendingOccs.push({ occ, matched });
          }
        }
      };

      if (useFastRange) {
        const fastFrom =
          effectiveWebStartDate && effectiveWebStartDate > minLookbackDate
            ? effectiveWebStartDate
            : minLookbackDate;
        if (fastFrom <= asOfDate) {
          processOccurrenceBatch(enumerateClassOccurrencesInRange(cfg, fastFrom, asOfDate));
        }
      } else {
        for (const mStr of monthsToScan) {
          processOccurrenceBatch(enumerateClassOccurrencesInMonth(cfg, mStr));
        }
      }

      const numMap = (!skipSessionNumbering && pendingOccs.length > 0)
        ? resolveScheduledSessionNumbersForClass({
            cfg,
            clsRow,
            classSessList,
            occurrences: allClassOccsForNumbering,
            asOfDate
          })
        : new Map();

      // Deduplicate identical date/startTime/makeup slots and attach deterministic non-colliding sessionNum (or null)
      const seenOccKeys = new Set();

      pendingOccs.sort((a, b) => a.occ.startEpochMs - b.occ.startEpochMs);
      for (const { occ, matched } of pendingOccs) {
        const dedupSlotKey = `${classCode}::${occ.date}::${occ.startTime}::${occ.isMakeup ? 'MK' : 'REG'}`;
        if (seenOccKeys.has(dedupSlotKey)) continue;
        seenOccKeys.add(dedupSlotKey);

        let resolvedNum = null;
        const mappedNum = numMap.get(makeOccSlotKey(occ));
        if (matched && matched.status !== 'postponed' && Number.isInteger(matched.sessionNum) && !assignedPendingNums.has(matched.sessionNum)) {
          resolvedNum = matched.sessionNum;
        } else if (Number.isInteger(mappedNum) && mappedNum >= 1 && !assignedPendingNums.has(mappedNum)) {
          resolvedNum = mappedNum;
        }
        if (resolvedNum !== null) {
          assignedPendingNums.add(resolvedNum);
        }
        emittedPendingDates.add(occ.date);

        const hoursOverdue = Math.max(
          0.1,
          Math.round(((safeNowMs - occ.endEpochMs) / 3600000) * 10) / 10
        );

        items.push({
          classCode,
          className: String(clsRow?.name || clsRow?.title || `Lớp ${classCode}`),
          sessionNum: resolvedNum,
          sessionDate: occ.date,
          startTime: occ.startTime,
          endTime: occ.endTime,
          endEpochMs: occ.endEpochMs,
          teacherEmail: targetEmail,
          teacherName: teacherRec?.name || targetEmail,
          status: 'uncompleted_excluded',
          hoursOverdue,
          isMakeup: Boolean(occ.isMakeup),
          hasWebStartAnchor: Boolean(anchor.webStartDate),
          webStartDate: effectiveWebStartDate || null
        });
      }
    }

    // Catch sessions where the teacher already marked student attendance (`ktn_attendance`)
    // without confirming "Đã dạy" on classes without a confirmed weekly schedule.
    const attSessions = (!cfg || cfg.status !== 'confirmed') ? attByClassSession.get(classCode) : null;
    if (attSessions && attSessions.size > 0) {
      for (const [sNum, attEntry] of Array.from(attSessions.entries()).sort((a, b) => a[0] - b[0])) {
        const attDate = attEntry.date;
        if (attDate < minLookbackDate || attDate > asOfDate) continue;
        if (month && !attDate.startsWith(`${targetMonth}-`)) continue;
        if (effectiveWebStartDate && attDate < effectiveWebStartDate) continue;
        if (anchor.webStartSessionNum && sNum < anchor.webStartSessionNum) continue;
        if (settledNums.has(sNum) || assignedPendingNums.has(sNum)) continue;
        if (settledDates.has(attDate)) continue;
        if (cfg?.status === 'confirmed' && emittedPendingDates.has(attDate)) continue;
        if (isSlotReplacedByMap(handedOffSlotMap, `${classCode}::${attDate}`, '', 1)) continue;

        assignedPendingNums.add(sNum);
        const startTime = normalizeTimeHHMM(cfg?.startTime || '19:30', '19:30');
        const endTime = normalizeTimeHHMM(cfg?.endTime || addOneHourHHMM(startTime), '20:30');
        const endEpochMs = Math.min(safeNowMs, vnDateTimeToEpochMs(attDate, endTime) || safeNowMs);
        const hoursOverdue = Math.max(
          0.1,
          Math.round(((safeNowMs - endEpochMs) / 3600000) * 10) / 10
        );
        items.push({
          classCode,
          className: String(clsRow?.name || clsRow?.title || `Lớp ${classCode}`),
          sessionNum: sNum,
          sessionDate: attDate,
          startTime,
          endTime,
          endEpochMs,
          teacherEmail: targetEmail,
          teacherName: teacherRec?.name || targetEmail,
          status: 'uncompleted_excluded',
          hoursOverdue,
          isMakeup: false,
          hasWebStartAnchor: Boolean(anchor.webStartDate),
          webStartDate: effectiveWebStartDate || null
        });
      }
    }
  }

  // Also include overdue assigned substitute & trial sessions assigned to this teacher
  for (const assign of normalizedAssignments) {
    if (assign.status !== 'assigned') continue;
    if (assign.assignedTeacherEmail !== targetEmail) continue;
    if (assign.sessionDate < minLookbackDate || assign.sessionDate > asOfDate) continue;
    if (month && !assign.sessionDate.startsWith(`${targetMonth}-`)) continue;
    const startEpochMs = vnDateTimeToEpochMs(assign.sessionDate, assign.startTime || '19:30');
    let endEpochMs = vnDateTimeToEpochMs(assign.sessionDate, assign.endTime || assign.startTime || '19:30');
    if (assign.endTime && Number.isFinite(startEpochMs) && Number.isFinite(endEpochMs) && endEpochMs <= startEpochMs) {
      endEpochMs += 86400_000;
    }
    if (!Number.isFinite(endEpochMs) || endEpochMs > cutoffMs) continue;

    const hoursOverdue = Math.max(
      0.1,
      Math.round(((safeNowMs - endEpochMs) / 3600000) * 10) / 10
    );
    items.push({
      classCode: assign.classCode || (assign.type === 'trial' ? 'DẠY THỬ' : ''),
      className: assign.className || (assign.type === 'trial' ? assign.trialStudentName || 'Học thử' : assign.classCode),
      sessionNum: assign.sessionNum || 1,
      sessionDate: assign.sessionDate,
      startTime: assign.startTime || '19:30',
      endTime: assign.endTime || '20:30',
      endEpochMs,
      teacherEmail: targetEmail,
      teacherName: teacherRec?.name || targetEmail,
      status: 'uncompleted_excluded',
      hoursOverdue,
      isMakeup: false,
      assignmentId: assign.id,
      assignmentType: assign.type,
      originalTeacherName: assign.originalTeacherName || undefined,
      trialStudentName: assign.trialStudentName || undefined
    });
  }

  items.sort((a, b) => a.endEpochMs - b.endEpochMs);

  let cutoffNotice = null;
  if (nearEnd.isNearMonthEnd && items.length > 0) {
    cutoffNotice = `Sắp chốt công cuối tháng ${nearEnd.monthStr} — vui lòng chấm công sớm.`;
  } else if (nearEnd.isNearMonthEnd && items.length === 0) {
    cutoffNotice = `Đã chấm công đủ cuối tháng ${nearEnd.monthStr}.`;
  }

  return {
    ok: true,
    teacherEmail: targetEmail,
    asOfDate,
    month: targetMonth,
    isNearMonthEnd: nearEnd.isNearMonthEnd,
    cutoffNotice,
    pendingCount: items.length,
    items
  };
}

/**
 * Compute strict monthly teacher attendance & pre-payroll reconciliation summary.
 * Invariant: `isCountedForPayroll === (sessionStatus === 'taught')`.
 */
export function computeMonthlyTeacherAttendanceSummary({
  month = '',
  fromDate = '',
  toDate = '',
  nowMs = Date.now(),
  classes = [],
  teachers = [],
  scheduleConfigsMap = new Map(),
  classSessions = [],
  metaFallbackRows = [],
  attendanceRows = [],
  teachingAssignments = [],
  teacherEmailFilter = '',
  reconciliationStatusFilter = 'all',
  defaultWebStartDate = ''
} = {}) {
  const safeNowMs = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const asOfVnDate = getVnDateTimeParts(safeNowMs).dateStr;
  const rawCutover = normalizeYmd(defaultWebStartDate);
  const defaultCutoverDate = rawCutover && asOfVnDate >= rawCutover ? rawCutover : '';
  const targetMonth = normalizeMonthYyyyMm(month, safeNowMs);
  const [mY, mM] = targetMonth.split('-').map(Number);
  const defaultMonthStart = `${targetMonth}-01`;
  const defaultMonthEnd = `${targetMonth}-${String(getDaysInMonth(mY, mM)).padStart(2, '0')}`;
  const cleanFrom = normalizeYmd(fromDate);
  const cleanTo = normalizeYmd(toDate);
  const hasValidRange = Boolean(cleanFrom && cleanTo && cleanFrom <= cleanTo);
  const rangeStart = hasValidRange ? cleanFrom : defaultMonthStart;
  const rangeEnd = hasValidRange ? cleanTo : defaultMonthEnd;
  const filterEmail = normalizeEmailLocal(teacherEmailFilter);
  const filterRecStatus = ['all', 'incomplete', 'complete'].includes(String(reconciliationStatusFilter || '').toLowerCase())
    ? String(reconciliationStatusFilter || '').toLowerCase()
    : 'all';

  const teacherIdx = buildTeacherIndexes(teachers, classes);
  const {
    teachersByEmail,
    allNonDeletedTeachers,
    allTeachersByEmail,
    allTeachersByCode,
    classById
  } = teacherIdx;
  const ownedByEmail = computeTeacherOwnedClassesMap(teachers, classes, teacherIdx);

  // Normalize teaching assignments (substitute + trial + co-teaching native/assistant)
  const parsedAssignments = parseTeachingAssignmentRows(
    Array.isArray(teachingAssignments) ? teachingAssignments : []
  );
  const activeSubBySlot = new Map();
  const usedSubAssignments = new Set();
  const approvedReplacedPrimaryMap = new Map();
  const pendingReplacedPrimaryMap = new Map();
  const trialAssignmentsInRange = [];
  const coTeachingAssignmentsInRange = [];
  for (const a of parsedAssignments) {
    if (!a || a.status === 'cancelled') continue;
    if (a.type === 'substitute' && (a.status === 'assigned' || a.status === 'completed')) {
      if (a.classCode && a.sessionDate) {
        const slotKey = `${normalizeClassCode(a.classCode)}::${a.sessionDate}`;
        if (!activeSubBySlot.has(slotKey)) activeSubBySlot.set(slotKey, []);
        activeSubBySlot.get(slotKey).push(a);
      }
    } else if (a.type === 'trial') {
      if (a.sessionDate >= rangeStart && a.sessionDate <= rangeEnd) {
        trialAssignmentsInRange.push(a);
      }
    } else if (a.type === 'native_teacher' || a.type === 'assistant') {
      if (
        a.type === 'native_teacher' &&
        a.replacesPrimaryCredit === true &&
        a.classCode &&
        a.sessionDate
      ) {
        const clsUpper = normalizeClassCode(a.classCode);
        if (a.status === 'completed') {
          addSlotToDateMap(approvedReplacedPrimaryMap, clsUpper, a.sessionDate, a.startTime);
        } else if (a.status === 'assigned' || a.status === 'pending_approval') {
          addSlotToDateMap(pendingReplacedPrimaryMap, clsUpper, a.sessionDate, a.startTime);
        }
      }
      if (a.sessionDate >= rangeStart && a.sessionDate <= rangeEnd) {
        coTeachingAssignmentsInRange.push(a);
      }
    }
  }

  const pickSubAssignForOccurrence = (clsCode, dateStr, occStartTime, occsOnDate) => {
    const candidates = (activeSubBySlot.get(`${clsCode}::${dateStr}`) || []).filter(
      (a) => !usedSubAssignments.has(a)
    );
    if (candidates.length === 0) return null;
    const normOccStart = normalizeTimeHHMM(occStartTime || '', '');
    const exactMatch = normOccStart
      ? candidates.find((a) => normalizeTimeHHMM(a.startTime || '', '') === normOccStart)
      : null;
    if (exactMatch) {
      usedSubAssignments.add(exactMatch);
      return exactMatch;
    }
    const fallbackMatch = candidates.find((a) => {
      const aStart = normalizeTimeHHMM(a.startTime || '', '');
      if (!aStart) return true;
      return !occsOnDate.some((o) => normalizeTimeHHMM(o.startTime || '', '') === aStart);
    });
    if (fallbackMatch) {
      usedSubAssignments.add(fallbackMatch);
      return fallbackMatch;
    }
    return null;
  };

  const pickSubAssignForDate = (clsCode, dateStr, sessNum = null, sessStartTime = '') => {
    const candidates = (activeSubBySlot.get(`${clsCode}::${dateStr}`) || []).filter(
      (a) => !usedSubAssignments.has(a)
    );
    if (candidates.length === 0) return null;
    const numInt = Number(sessNum);
    const normStart = normalizeTimeHHMM(sessStartTime || '', '');
    const byNum =
      Number.isInteger(numInt) && numInt >= 1
        ? candidates.find((a) => Number(a.sessionNum) === numInt)
        : null;
    const byStart =
      !byNum && normStart
        ? candidates.find((a) => normalizeTimeHHMM(a.startTime || '', '') === normStart)
        : null;
    const cand = byNum || byStart || candidates[0] || null;
    if (cand) usedSubAssignments.add(cand);
    return cand;
  };

  let relevantClassSet = null;
  if (filterEmail) {
    const filterTeacherCode = String(
      (teachersByEmail.get(filterEmail) || allTeachersByEmail.get(filterEmail))?.code || ''
    ).trim().toUpperCase();
    relevantClassSet = new Set(ownedByEmail.get(filterEmail) || []);
    for (const [cid, clsRow] of classById.entries()) {
      const clsEmail = normalizeEmailLocal(clsRow.teacher_email || '');
      const clsCode = String(clsRow.teacher_code || '').trim().toUpperCase();
      if (clsEmail === filterEmail || (filterTeacherCode && clsCode === filterTeacherCode)) {
        relevantClassSet.add(cid);
      }
    }
    for (const a of parsedAssignments) {
      if (!a || !a.classCode) continue;
      if (a.assignedTeacherEmail === filterEmail || a.originalTeacherEmail === filterEmail) {
        relevantClassSet.add(a.classCode);
      }
    }
    for (const s of Array.isArray(classSessions) ? classSessions : []) {
      if (!s) continue;
      const cc = normalizeClassCode(s.class_code || s.classCode || '');
      if (!cc || relevantClassSet.has(cc)) continue;
      const sEmail = normalizeEmailLocal(s.taught_by_email || s.taughtByEmail || '');
      const uEmail = normalizeEmailLocal(s.updated_by || s.updatedBy || '');
      const sCode = String(s.teacher_code || s.teacherCode || '').trim().toUpperCase();
      if (sEmail === filterEmail || uEmail === filterEmail || (filterTeacherCode && sCode === filterTeacherCode)) {
        relevantClassSet.add(cc);
      }
    }
    for (const rawMeta of Array.isArray(metaFallbackRows) ? metaFallbackRows : []) {
      if (!rawMeta) continue;
      const senderClass = normalizeClassCode(rawMeta.sender_name || '');
      if (senderClass && relevantClassSet.has(senderClass)) continue;
      let parsed = rawMeta;
      if (typeof rawMeta.blocked_content === 'string') {
        try {
          parsed = JSON.parse(rawMeta.blocked_content || '{}');
        } catch {
          parsed = null;
        }
      }
      if (!parsed || typeof parsed !== 'object') continue;
      const cc = normalizeClassCode(parsed.classCode || parsed.class_code || senderClass || '');
      if (!cc || relevantClassSet.has(cc)) continue;
      const mEmail = normalizeEmailLocal(parsed.taught_by_email || parsed.taughtByEmail || '');
      const muEmail = normalizeEmailLocal(parsed.updated_by || parsed.updatedBy || '');
      const mCode = String(parsed.teacher_code || parsed.teacherCode || '').trim().toUpperCase();
      if (
        mEmail === filterEmail ||
        muEmail === filterEmail ||
        (filterTeacherCode && mCode === filterTeacherCode)
      ) {
        relevantClassSet.add(cc);
      }
    }
  }

  // Index recorded student attendance rows per session (`class::B<num>` and `class::D<date>`)
  const attStudentsBySessionNum = new Map();
  const attStudentsByDate = new Map();
  const attByClassSessionInRange = new Map();
  for (const att of Array.isArray(attendanceRows) ? attendanceRows : []) {
    const attClass = normalizeClassCode(att?.class_code || att?.classCode || '');
    if (!attClass) continue;
    if (relevantClassSet && !relevantClassSet.has(attClass)) continue;
    const studentKey = normalizeEmailLocal(att?.student_email || att?.studentEmail || '')
      || String(att?.student_code || att?.studentCode || att?.id || '').trim().toUpperCase()
      || `row_${attStudentsByDate.size}_${attStudentsBySessionNum.size}`;
    const sNum = Number(att?.session_num || att?.lesson_num || 0);
    if (Number.isInteger(sNum) && sNum >= 1) {
      const k = `${attClass}::B${sNum}`;
      if (!attStudentsBySessionNum.has(k)) attStudentsBySessionNum.set(k, new Set());
      attStudentsBySessionNum.get(k).add(studentKey);
    }
    const dt = normalizeYmd(att?.date || '');
    if (dt) {
      const kd = `${attClass}::D${dt}`;
      if (!attStudentsByDate.has(kd)) attStudentsByDate.set(kd, new Set());
      attStudentsByDate.get(kd).add(studentKey);
      if (Number.isInteger(sNum) && sNum >= 1 && dt >= rangeStart && dt <= rangeEnd && dt <= asOfVnDate) {
        let clsAttMap = attByClassSessionInRange.get(attClass);
        if (!clsAttMap) {
          clsAttMap = new Map();
          attByClassSessionInRange.set(attClass, clsAttMap);
        }
        let sEntry = clsAttMap.get(sNum);
        if (!sEntry) {
          sEntry = { date: dt, students: new Set() };
          clsAttMap.set(sNum, sEntry);
        } else if (dt > sEntry.date) {
          sEntry.date = dt;
        }
        sEntry.students.add(studentKey);
      }
    }
  }
  const resolveStudentAttendanceCount = (clsCode, sNum, sDate) => {
    const kNum = sNum ? `${clsCode}::B${sNum}` : '';
    const kDate = sDate ? `${clsCode}::D${sDate}` : '';
    const numCount = kNum && attStudentsBySessionNum.has(kNum) ? attStudentsBySessionNum.get(kNum).size : 0;
    const dateCount = kDate && attStudentsByDate.has(kDate) ? attStudentsByDate.get(kDate).size : 0;
    return Math.max(numCount, dateCount);
  };

  const mergedSessions = mergeClassSessionRecords(classSessions, metaFallbackRows, relevantClassSet);
  const sessionsByClass = new Map();
  for (const s of mergedSessions) {
    if (!sessionsByClass.has(s.classCode)) sessionsByClass.set(s.classCode, []);
    sessionsByClass.get(s.classCode).push(s);
  }

  const allSessionDetails = [];
  const rawCrossMonthAnomalies = [];
  const allClassCodes = new Set([
    ...Array.from(classById.keys()),
    ...Array.from(sessionsByClass.keys())
  ]);
  const classCodesToProcess = relevantClassSet
    ? Array.from(relevantClassSet).filter((cc) => allClassCodes.has(cc)).sort()
    : Array.from(allClassCodes).sort();

  for (const classCode of classCodesToProcess) {
    const clsRow = classById.get(classCode) || null;
    const className = String(clsRow?.name || clsRow?.title || `Lớp ${classCode}`);
    const cfg = getScheduleConfigFromMap(scheduleConfigsMap, classCode);
    const classSessList = sessionsByClass.get(classCode) || [];
    const isArchivedClass = Boolean(clsRow && clsRow.active === false);
    const hasRangeRecordedSessions = classSessList.some(
      (s) => s.effectiveDate && s.effectiveDate >= rangeStart && s.effectiveDate <= rangeEnd
    );
    const anchor = resolveClassWebStartAnchor(cfg);
    const effectiveWebStartDate =
      anchor.webStartDate && defaultCutoverDate
        ? (anchor.webStartDate >= defaultCutoverDate ? anchor.webStartDate : defaultCutoverDate)
        : (anchor.webStartDate || defaultCutoverDate);

    if (!isArchivedClass) {
      for (const s of classSessList) {
        if (s.status !== 'taught') continue;
        const taughtVnDate = toVnYmd(s.taughtAt);
        if (
          s.sessionDate &&
          s.sessionDate < rangeStart &&
          taughtVnDate &&
          taughtVnDate >= rangeStart &&
          taughtVnDate <= rangeEnd
        ) {
          const anomAttr = resolveSessionTeacherAttribution(s, clsRow, allTeachersByEmail, allTeachersByCode);
          rawCrossMonthAnomalies.push({
            id: `${classCode}-ANOM-B${s.sessionNum}`,
            classCode,
            className,
            sessionNum: s.sessionNum,
            sessionDate: s.sessionDate,
            taughtVnDate,
            taughtAt: s.taughtAt,
            teacherCode: anomAttr.teacherCode,
            teacherEmail: anomAttr.teacherEmail,
            teacherName: anomAttr.teacherName,
            proofImageUrl: s.proofImageUrl,
            recordingUrl: s.recordingUrl || '',
            notes: s.summary || ''
          });
        }
      }
    }

    const sessionsByDate = new Map();
    const occupiedNums = new Set();
    const settledClassDates = new Set();
    const classExistingDates = new Set();
    const classExistingNums = new Set();
    for (const s of classSessList) {
      if (s.status === 'taught') {
        occupiedNums.add(s.sessionNum);
      }
      if ((s.status === 'taught' || s.status === 'postponed') && s.effectiveDate) {
        settledClassDates.add(s.effectiveDate);
      }
      if (s.effectiveDate) {
        if (!sessionsByDate.has(s.effectiveDate)) sessionsByDate.set(s.effectiveDate, []);
        sessionsByDate.get(s.effectiveDate).push(s);
      }
    }
    const usedSessionKeys = new Set();

    // 1. Expand confirmed schedule occurrences in [rangeStart, rangeEnd] (for archived/closed classes, preserve matched recorded sessions cleanly)
    const shouldExpandArchivedPaused = Boolean(isArchivedClass && cfg && cfg.status === 'paused' && hasRangeRecordedSessions);
    if (cfg && (cfg.status === 'confirmed' || shouldExpandArchivedPaused) && (!isArchivedClass || hasRangeRecordedSessions)) {
      const occs = enumerateClassOccurrencesInRange(cfg, rangeStart, rangeEnd, {
        includePaused: shouldExpandArchivedPaused
      });
      const asOfVnDate = getVnDateTimeParts(safeNowMs).dateStr;
      const numMap = resolveScheduledSessionNumbersForClass({
        cfg,
        clsRow,
        classSessList,
        occurrences: occs.filter((o) => !o.isCancelled && (!effectiveWebStartDate || o.date >= effectiveWebStartDate)),
        asOfDate: asOfVnDate
      });
      const assignedFallbackNums = new Set();

      const occsByDate = new Map();
      for (const o of occs) {
        if (!occsByDate.has(o.date)) occsByDate.set(o.date, []);
        occsByDate.get(o.date).push(o);
      }
      const matchedByOccRef = new Map();
      for (const [dStr, dayOccs] of occsByDate.entries()) {
        const dayMatched = matchDayOccurrencesToSessions(dayOccs, sessionsByDate.get(dStr) || [], usedSessionKeys);
        for (let i = 0; i < dayOccs.length; i++) {
          matchedByOccRef.set(dayOccs[i], dayMatched[i] || null);
        }
      }

      for (const occ of occs) {
        const matched = matchedByOccRef.get(occ) || null;
        if (isArchivedClass && !matched) {
          continue;
        }
        // Respect effective webStartDate: skip unconfirmed / non-taught pre-anchor occurrences so pre-web classes don't report bogus missing sessions
        if (effectiveWebStartDate && occ.date < effectiveWebStartDate) {
          if (!matched || matched.status !== 'taught') {
            continue;
          }
        }
        const slotKey = `${classCode}::${occ.date}`;
        const subAssign = pickSubAssignForOccurrence(
          classCode,
          occ.date,
          occ.startTime,
          occsByDate.get(occ.date) || []
        );
        const sameDateOccCount = (occsByDate.get(occ.date) || []).length;
        const isReplacedApproved = isSlotReplacedByMap(approvedReplacedPrimaryMap, slotKey, occ.startTime, sameDateOccCount);
        const isReplacedPending = isSlotReplacedByMap(pendingReplacedPrimaryMap, slotKey, occ.startTime, sameDateOccCount);
        if (!subAssign && isReplacedApproved) {
          continue;
        }
        if (!subAssign && (!matched || matched.status !== 'taught') && isReplacedPending) {
          continue;
        }
        const attr = subAssign
          ? (() => {
              const subEmail = normalizeEmailLocal(subAssign.assignedTeacherEmail);
              const tRec = subEmail ? allTeachersByEmail.get(subEmail) : null;
              return {
                teacherEmail: subEmail,
                teacherCode: String(tRec?.code || subAssign.assignedTeacherCode || '').trim().toUpperCase(),
                teacherName: String(tRec?.name || subAssign.assignedTeacherName || subEmail || 'Chưa phân công').trim()
              };
            })()
          : resolveSessionTeacherAttribution(matched, clsRow, allTeachersByEmail, allTeachersByCode);

        let sessionStatus;
        let exclusionReason = '';
        if (subAssign) {
          if (subAssign.status === 'completed') {
            sessionStatus = 'taught';
          } else if ((matched && matched.status === 'postponed') || occ.isCancelled) {
            sessionStatus = 'postponed_cancelled';
            exclusionReason = matched?.postponeReason || occ.note || '';
          } else if (occ.endEpochMs <= safeNowMs) {
            sessionStatus = 'uncompleted_excluded';
            exclusionReason = 'Chưa chấm công';
          } else {
            sessionStatus = 'upcoming_scheduled';
            exclusionReason = '';
          }
        } else if (matched && matched.status === 'taught') {
          sessionStatus = 'taught';
        } else if ((matched && matched.status === 'postponed') || occ.isCancelled) {
          sessionStatus = 'postponed_cancelled';
          exclusionReason =
            matched?.postponeReason ||
            occ.note ||
            '';
        } else if (occ.endEpochMs <= safeNowMs) {
          sessionStatus = 'uncompleted_excluded';
          exclusionReason = 'Chưa chấm công';
        } else {
          sessionStatus = 'upcoming_scheduled';
          exclusionReason = '';
        }

        let resolvedSessionNum =
          sessionStatus === 'postponed_cancelled'
            ? null
            : (matched && matched.status !== 'postponed' ? matched.sessionNum : (subAssign?.sessionNum ?? null));
        if (resolvedSessionNum === null && sessionStatus === 'uncompleted_excluded') {
          const mappedNum = numMap.get(makeOccSlotKey(occ));
          if (Number.isInteger(mappedNum) && mappedNum >= 1 && !assignedFallbackNums.has(mappedNum)) {
            resolvedSessionNum = mappedNum;
          }
        }
        if (resolvedSessionNum !== null) {
          assignedFallbackNums.add(resolvedSessionNum);
        }

        const isCountedForPayroll = sessionStatus === 'taught';
        const countedValue = isCountedForPayroll ? 1 : 0;
        const sessionType = subAssign
          ? 'substitute'
          : (occ.isMakeup ? 'makeup' : 'scheduled');
        const proofImageUrl = String(
          subAssign
            ? (subAssign.status === 'completed' ? (subAssign.proofImageUrl || matched?.proofImageUrl || '') : '')
            : (matched?.proofImageUrl || '')
        ).trim();
        const recordingUrl = String(
          subAssign
            ? (subAssign.status === 'completed' ? (subAssign.recordingUrl || matched?.recordingUrl || '') : '')
            : (matched?.recordingUrl || '')
        ).trim();
        const baseNotes = matched?.summary || matched?.postponeReason || occ.note || '';
        const notes = subAssign
          ? `Dạy thay ${subAssign.originalTeacherName || subAssign.originalTeacherEmail}${subAssign.completionNotes ? ` · ${subAssign.completionNotes}` : baseNotes ? ` · ${baseNotes}` : ''}`
          : baseNotes;

        classExistingDates.add(occ.date);
        if (resolvedSessionNum !== null) classExistingNums.add(resolvedSessionNum);
        allSessionDetails.push({
          id: `${classCode}-${occ.date}-${resolvedSessionNum || (occ.isMakeup ? 'MK' : 'SCH')}-${occ.startTime}`,
          classCode,
          className,
          teacherCode: attr.teacherCode,
          teacherEmail: attr.teacherEmail,
          teacherName: attr.teacherName,
          sessionNum: resolvedSessionNum,
          sessionDate: occ.date,
          startTime: occ.startTime,
          endTime: occ.endTime,
          sessionType,
          sessionStatus,
          isCountedForPayroll,
          countedValue,
          exclusionReason,
          taughtAt: subAssign?.taughtAt || matched?.taughtAt || null,
          taughtByEmail: matched?.taughtByEmail || (isCountedForPayroll ? attr.teacherEmail : ''),
          updatedBy: subAssign?.updatedBy || matched?.updatedBy || '',
          notes,
          proofImageUrl,
          recordingUrl,
          assignmentId: subAssign?.id || undefined,
          originalTeacherName: subAssign?.originalTeacherName || undefined,
          studentAttendanceCount: resolveStudentAttendanceCount(classCode, resolvedSessionNum, occ.date)
        });
      }
    }

    // 2. Include extra/unscheduled taught or postponed sessions whose effectiveDate lands in [rangeStart, rangeEnd]
    for (const s of classSessList) {
      const key = `${s.classCode}::${s.sessionNum}`;
      if (usedSessionKeys.has(key)) continue;
      if (!s.effectiveDate || s.effectiveDate < rangeStart || s.effectiveDate > rangeEnd) continue;
      if (s.status !== 'taught' && s.status !== 'postponed') continue;

      const slotKey = `${classCode}::${s.effectiveDate}`;
      const subAssign = pickSubAssignForDate(classCode, s.effectiveDate, s.sessionNum, s.startTime);
      const sameDateCount = (sessionsByDate.get(s.effectiveDate) || []).length;
      const isReplacedApproved = isSlotReplacedByMap(approvedReplacedPrimaryMap, slotKey, s.startTime, sameDateCount);
      const isReplacedPending = isSlotReplacedByMap(pendingReplacedPrimaryMap, slotKey, s.startTime, sameDateCount);
      if (!subAssign && isReplacedApproved) {
        continue;
      }
      if (!subAssign && s.status !== 'taught' && isReplacedPending) {
        continue;
      }
      const attr = subAssign
        ? (() => {
            const subEmail = normalizeEmailLocal(subAssign.assignedTeacherEmail);
            const tRec = subEmail ? allTeachersByEmail.get(subEmail) : null;
            return {
              teacherEmail: subEmail,
              teacherCode: String(tRec?.code || subAssign.assignedTeacherCode || '').trim().toUpperCase(),
              teacherName: String(tRec?.name || subAssign.assignedTeacherName || subEmail || 'Chưa phân công').trim()
            };
          })()
        : resolveSessionTeacherAttribution(s, clsRow, allTeachersByEmail, allTeachersByCode);
      let sessionStatus;
      let exclusionReason = '';
      if (subAssign) {
        if (subAssign.status === 'completed') {
          sessionStatus = 'taught';
        } else if (s.status === 'postponed') {
          sessionStatus = 'postponed_cancelled';
          exclusionReason = s.postponeReason || '';
        } else {
          const subEndMs = vnDateTimeToEpochMs(
            s.effectiveDate,
            subAssign.endTime || subAssign.startTime || '23:59'
          );
          if (!Number.isFinite(subEndMs) || subEndMs <= safeNowMs) {
            sessionStatus = 'uncompleted_excluded';
            exclusionReason = 'Chưa chấm công';
          } else {
            sessionStatus = 'upcoming_scheduled';
          }
        }
      } else {
        sessionStatus = s.status === 'taught' ? 'taught' : 'postponed_cancelled';
        exclusionReason = sessionStatus === 'postponed_cancelled' ? (s.postponeReason || '') : '';
      }
      const isCountedForPayroll = sessionStatus === 'taught';
      const countedValue = isCountedForPayroll ? 1 : 0;

      classExistingDates.add(s.effectiveDate);
      classExistingNums.add(s.sessionNum);
      allSessionDetails.push({
        id: `${classCode}-${s.effectiveDate}-${subAssign ? 'SUB' : 'EX'}-${s.sessionNum}`,
        classCode,
        className,
        teacherCode: attr.teacherCode,
        teacherEmail: attr.teacherEmail,
        teacherName: attr.teacherName,
        sessionNum: s.sessionNum,
        sessionDate: s.effectiveDate,
        startTime: subAssign?.startTime || '',
        endTime: subAssign?.endTime || '',
        sessionType: subAssign ? 'substitute' : 'extra',
        sessionStatus,
        isCountedForPayroll,
        countedValue,
        exclusionReason,
        taughtAt: subAssign?.taughtAt || s.taughtAt || null,
        taughtByEmail: s.taughtByEmail || (isCountedForPayroll ? attr.teacherEmail : ''),
        updatedBy: subAssign?.updatedBy || s.updatedBy || '',
        notes: subAssign
          ? `Dạy thay ${subAssign.originalTeacherName || subAssign.originalTeacherEmail}${subAssign.completionNotes ? ` · ${subAssign.completionNotes}` : s.summary ? ` · ${s.summary}` : ''}`
          : (s.summary || s.postponeReason || ''),
        proofImageUrl: subAssign
          ? (subAssign.status === 'completed' ? (subAssign.proofImageUrl || s.proofImageUrl || '') : '')
          : (s.proofImageUrl || ''),
        recordingUrl: subAssign
          ? (subAssign.status === 'completed' ? (subAssign.recordingUrl || s.recordingUrl || '') : '')
          : (s.recordingUrl || ''),
        assignmentId: subAssign?.id || undefined,
        originalTeacherName: subAssign?.originalTeacherName || undefined,
        studentAttendanceCount: resolveStudentAttendanceCount(classCode, s.sessionNum, s.effectiveDate)
      });
    }

    // 2b. Flag sessions where teacher marked student attendance (`ktn_attendance`) in range
    // but hasn't pressed "Đã dạy" yet on classes without a confirmed weekly schedule.
    const attClsSessions = !isArchivedClass && (!cfg || cfg.status !== 'confirmed')
      ? attByClassSessionInRange.get(classCode)
      : null;
    if (attClsSessions && attClsSessions.size > 0) {
      for (const [sNum, attInfo] of Array.from(attClsSessions.entries()).sort((a, b) => a[0] - b[0])) {
        const attDate = attInfo.date;
        if (effectiveWebStartDate && attDate < effectiveWebStartDate) continue;
        if (anchor.webStartSessionNum && sNum < anchor.webStartSessionNum) continue;
        if (occupiedNums.has(sNum) || classExistingNums.has(sNum) || settledClassDates.has(attDate)) continue;
        const slotKeyAtt = `${classCode}::${attDate}`;
        if (
          activeSubBySlot.has(slotKeyAtt) ||
          isSlotReplacedByMap(approvedReplacedPrimaryMap, slotKeyAtt, '', 1) ||
          isSlotReplacedByMap(pendingReplacedPrimaryMap, slotKeyAtt, '', 1)
        ) {
          continue;
        }
        const attrAtt = resolveSessionTeacherAttribution(null, clsRow, allTeachersByEmail, allTeachersByCode);
        const startT = normalizeTimeHHMM(cfg?.startTime || '19:30', '19:30');
        const endT = normalizeTimeHHMM(cfg?.endTime || addOneHourHHMM(startT), '20:30');
        classExistingNums.add(sNum);
        classExistingDates.add(attDate);
        allSessionDetails.push({
          id: `${classCode}-${attDate}-ATT-${sNum}`,
          classCode,
          className,
          teacherCode: attrAtt.teacherCode,
          teacherEmail: attrAtt.teacherEmail,
          teacherName: attrAtt.teacherName,
          sessionNum: sNum,
          sessionDate: attDate,
          startTime: startT,
          endTime: endT,
          sessionType: 'scheduled',
          sessionStatus: 'uncompleted_excluded',
          isCountedForPayroll: false,
          countedValue: 0,
          exclusionReason: 'Đã điểm danh HS nhưng chưa bấm Đã dạy',
          taughtAt: null,
          taughtByEmail: '',
          updatedBy: '',
          notes: `Đã điểm danh ${attInfo.students.size} học sinh · Chưa xác nhận Đã dạy`,
          proofImageUrl: '',
          recordingUrl: '',
          studentAttendanceCount: attInfo.students.size
        });
      }
    }
  }

  // 3. Include assigned trial teaching sessions inside [rangeStart, rangeEnd]
  for (const trial of trialAssignmentsInRange) {
    const tEmail = normalizeEmailLocal(trial.assignedTeacherEmail);
    const tRec = tEmail ? allTeachersByEmail.get(tEmail) : null;
    const tCode = String(tRec?.code || trial.assignedTeacherCode || '').trim().toUpperCase();
    const tName = String(tRec?.name || trial.assignedTeacherName || tEmail || 'Chưa phân công').trim();
    const startEpochMs = vnDateTimeToEpochMs(trial.sessionDate, trial.startTime || '19:30');
    let endEpochMs = vnDateTimeToEpochMs(trial.sessionDate, trial.endTime || trial.startTime || '19:30');
    if (trial.endTime && Number.isFinite(startEpochMs) && Number.isFinite(endEpochMs) && endEpochMs <= startEpochMs) {
      endEpochMs += 86400_000;
    }
    let sessionStatus;
    let exclusionReason = '';
    if (trial.status === 'completed') {
      sessionStatus = 'taught';
    } else if (trial.status === 'rejected') {
      sessionStatus = 'rejected';
      exclusionReason = trial.rejectionReason || 'Quản lý từ chối ghi nhận công';
    } else if (Number.isFinite(endEpochMs) && endEpochMs <= safeNowMs) {
      sessionStatus = 'uncompleted_excluded';
      exclusionReason = 'Chưa chấm công';
    } else {
      sessionStatus = 'upcoming_scheduled';
    }
    const isCountedForPayroll = sessionStatus === 'taught';
    allSessionDetails.push({
      id: `TRIAL-${trial.id}`,
      classCode: 'DẠY THỬ',
      className: trial.trialStudentName ? `Học thử · ${trial.trialStudentName}` : 'Học thử',
      teacherCode: tCode,
      teacherEmail: tEmail,
      teacherName: tName,
      sessionNum: 1,
      sessionDate: trial.sessionDate,
      startTime: trial.startTime || '',
      endTime: trial.endTime || '',
      sessionType: 'trial',
      sessionStatus,
      isCountedForPayroll,
      countedValue: isCountedForPayroll ? 1 : 0,
      exclusionReason,
      taughtAt: trial.taughtAt || null,
      taughtByEmail: isCountedForPayroll ? tEmail : '',
      updatedBy: trial.updatedBy || '',
      notes: [trial.trialStudentName, trial.trialLevelNote, trial.completionNotes].filter(Boolean).join(' · '),
      proofImageUrl: trial.proofImageUrl || '',
      recordingUrl: trial.recordingUrl || '',
      assignmentId: trial.id,
      trialStudentName: trial.trialStudentName || undefined,
      studentAttendanceCount: 0
    });
  }

  // 4. Include co-teaching assignments (native_teacher / assistant) inside [rangeStart, rangeEnd]
  for (const co of coTeachingAssignmentsInRange) {
    const tEmail = normalizeEmailLocal(co.assignedTeacherEmail);
    const tRec = tEmail ? allTeachersByEmail.get(tEmail) : null;
    const tCode = String(tRec?.code || co.assignedTeacherCode || '').trim().toUpperCase();
    const tName = String(tRec?.name || co.assignedTeacherName || tEmail || 'Chưa phân công').trim();
    const classSessForCo = sessionsByClass.get(co.classCode) || [];
    const matchedCoSess =
      classSessForCo.find(
        (s) =>
          (co.sessionNum && Number(s.sessionNum) === Number(co.sessionNum) && (s.proofImageUrl || s.recordingUrl)) ||
          (co.sessionDate && s.effectiveDate === co.sessionDate && (s.proofImageUrl || s.recordingUrl))
      ) ||
      classSessForCo.find(
        (s) =>
          (co.sessionNum && Number(s.sessionNum) === Number(co.sessionNum)) ||
          (co.sessionDate && s.effectiveDate === co.sessionDate)
      ) ||
      null;
    let sessionStatus;
    let exclusionReason = '';
    if (co.status === 'completed') {
      sessionStatus = 'taught';
    } else if (co.status === 'rejected') {
      sessionStatus = 'rejected';
      exclusionReason = co.rejectionReason || 'Quản lý từ chối';
    } else if (co.status === 'pending_approval') {
      sessionStatus = 'pending_approval';
      exclusionReason = 'Chờ Quản lý duyệt';
    } else {
      const startEpochMs = vnDateTimeToEpochMs(co.sessionDate, co.startTime || '19:30');
      let endEpochMs = vnDateTimeToEpochMs(co.sessionDate, co.endTime || co.startTime || '19:30');
      if (co.endTime && Number.isFinite(startEpochMs) && Number.isFinite(endEpochMs) && endEpochMs <= startEpochMs) {
        endEpochMs += 86400_000;
      }
      if (Number.isFinite(endEpochMs) && endEpochMs <= safeNowMs) {
        sessionStatus = 'uncompleted_excluded';
        exclusionReason = 'Chưa chấm công';
      } else {
        sessionStatus = 'upcoming_scheduled';
      }
    }
    const isCountedForPayroll = sessionStatus === 'taught';
    const roleLabel = co.type === 'native_teacher' ? 'GV bản ngữ' : 'Trợ giảng';
    const notesParts = [
      `${roleLabel}${co.replacesPrimaryCredit ? ' (đứng lớp chính)' : ''}`,
      co.originalTeacherName ? `GV chính: ${co.originalTeacherName}` : '',
      co.completionNotes || ''
    ].filter(Boolean);

    allSessionDetails.push({
      id: `COTEACH-${co.id}`,
      classCode: co.classCode,
      className: co.className || `Lớp ${co.classCode}`,
      teacherCode: tCode,
      teacherEmail: tEmail,
      teacherName: tName,
      sessionNum: co.sessionNum || null,
      sessionDate: co.sessionDate,
      startTime: co.startTime || '',
      endTime: co.endTime || '',
      sessionType: co.type,
      sessionStatus,
      isCountedForPayroll,
      countedValue: isCountedForPayroll ? 1 : 0,
      exclusionReason,
      taughtAt: co.taughtAt || null,
      taughtByEmail: isCountedForPayroll ? tEmail : '',
      updatedBy: co.reviewedBy || co.updatedBy || co.createdBy || '',
      notes: notesParts.join(' · '),
      proofImageUrl: co.proofImageUrl || matchedCoSess?.proofImageUrl || '',
      recordingUrl: co.recordingUrl || matchedCoSess?.recordingUrl || '',
      assignmentId: co.id,
      originalTeacherEmail: co.originalTeacherEmail || undefined,
      originalTeacherName: co.originalTeacherName || undefined,
      replacesPrimaryCredit: Boolean(co.replacesPrimaryCredit),
      reviewedByName: co.reviewedByName || undefined,
      reviewedAt: co.reviewedAt || undefined,
      rejectionReason: co.rejectionReason || undefined,
      studentAttendanceCount: resolveStudentAttendanceCount(co.classCode, co.sessionNum, co.sessionDate)
    });
  }

  // 5. Synthesize unmatched completed substitute sessions inside [rangeStart, rangeEnd]
  // so completed substitute tickets not consumed in Step 1/2 still count for payroll.
  for (const subs of activeSubBySlot.values()) {
    for (const sub of subs) {
      if (!sub || sub.type !== 'substitute' || sub.status !== 'completed') continue;
      if (usedSubAssignments.has(sub)) continue;
      if (!sub.sessionDate || sub.sessionDate < rangeStart || sub.sessionDate > rangeEnd) continue;
      usedSubAssignments.add(sub);
      const clsCode = normalizeClassCode(sub.classCode);
      const clsRow = classById.get(clsCode) || null;
      const clsName = String(clsRow?.name || clsRow?.title || sub.className || `Lớp ${clsCode}`);
      const subEmail = normalizeEmailLocal(sub.assignedTeacherEmail);
      const tRec = subEmail ? allTeachersByEmail.get(subEmail) : null;
      const tCode = String(tRec?.code || sub.assignedTeacherCode || '').trim().toUpperCase();
      const tName = String(tRec?.name || sub.assignedTeacherName || subEmail || 'Chưa phân công').trim();
      const origLabel = sub.originalTeacherName || sub.originalTeacherEmail || '';
      const notesParts = [
        origLabel ? `Dạy thay ${origLabel}` : 'Dạy thay',
        sub.completionNotes || ''
      ].filter(Boolean);
      allSessionDetails.push({
        id: `${clsCode}-${sub.sessionDate}-SUB-UNMATCHED-${sub.id || sub.sessionNum || 'X'}`,
        classCode: clsCode,
        className: clsName,
        teacherCode: tCode,
        teacherEmail: subEmail,
        teacherName: tName,
        sessionNum: sub.sessionNum ?? null,
        sessionDate: sub.sessionDate,
        startTime: sub.startTime || '',
        endTime: sub.endTime || '',
        sessionType: 'substitute',
        sessionStatus: 'taught',
        isCountedForPayroll: true,
        countedValue: 1,
        exclusionReason: '',
        taughtAt: sub.taughtAt || null,
        taughtByEmail: subEmail,
        updatedBy: sub.updatedBy || '',
        notes: notesParts.join(' · '),
        proofImageUrl: String(sub.proofImageUrl || '').trim(),
        recordingUrl: String(sub.recordingUrl || '').trim(),
        assignmentId: sub.id || undefined,
        originalTeacherName: sub.originalTeacherName || undefined,
        studentAttendanceCount: resolveStudentAttendanceCount(clsCode, sub.sessionNum, sub.sessionDate)
      });
    }
  }

  // Group sessionDetails by teacherEmail (initializing active teachers so 0-session active teachers are represented)
  const makeTeacherRowKey = (email, teacherCode) => {
    const cleanEm = normalizeEmailLocal(email);
    return cleanEm || `__unassigned_${String(teacherCode || '').trim().toUpperCase() || 'NONE'}`;
  };
  const teacherRowMap = new Map();
  const classBreakdownByTeacher = new Map();
  const ensureTeacherRow = (email, fallbackInfo = {}) => {
    const cleanEm = normalizeEmailLocal(email);
    const key = makeTeacherRowKey(cleanEm, fallbackInfo.teacherCode);
    if (!teacherRowMap.has(key)) {
      const tRec = cleanEm ? allTeachersByEmail.get(cleanEm) : null;
      const ownedCls = cleanEm ? (ownedByEmail.get(cleanEm) || []) : [];
      teacherRowMap.set(key, {
        teacherCode: String(tRec?.code || fallbackInfo.teacherCode || '').trim().toUpperCase(),
        teacherEmail: cleanEm,
        teacherName: String(tRec?.name || fallbackInfo.teacherName || cleanEm || 'Chưa phân công').trim(),
        assignedClasses: [...ownedCls],
        scheduledTotalCount: 0,
        scheduledPastCount: 0,
        upcomingScheduledCount: 0,
        scheduledTaughtCount: 0,
        substituteTaughtCount: 0,
        trialTaughtCount: 0,
        mainTaughtCount: 0,
        nativeTaughtCount: 0,
        assistantTaughtCount: 0,
        pendingApprovalCount: 0,
        completedCountedCount: 0,
        uncompletedExcludedCount: 0,
        postponedExcludedCount: 0,
        extraTaughtCount: 0,
        classBreakdown: [],
        reconciliationStatus: 'complete',
        reconciliationLabel: 'Đã đủ',
        lastConfirmedAt: null
      });
      classBreakdownByTeacher.set(key, new Map());
    }
    return teacherRowMap.get(key);
  };

  const ensureTeacherClassEntry = (teacherKey, clsCode, clsNameFallback = '') => {
    let map = classBreakdownByTeacher.get(teacherKey);
    if (!map) {
      map = new Map();
      classBreakdownByTeacher.set(teacherKey, map);
    }
    if (!map.has(clsCode)) {
      const clsRow = classById.get(clsCode);
      map.set(clsCode, {
        classCode: clsCode,
        className: String(clsRow?.name || clsRow?.title || clsNameFallback || `Lớp ${clsCode}`),
        taughtCount: 0,
        uncompletedCount: 0,
        postponedCount: 0
      });
    }
    return map.get(clsCode);
  };

  for (const t of allNonDeletedTeachers) {
    if (t.isActive) {
      ensureTeacherRow(t.email);
    }
  }

  for (const det of allSessionDetails) {
    const cleanEm = normalizeEmailLocal(det.teacherEmail);
    const tKey = makeTeacherRowKey(cleanEm, det.teacherCode);
    const row = ensureTeacherRow(cleanEm, det);
    if (det.classCode && det.sessionType !== 'trial' && !row.assignedClasses.includes(det.classCode)) {
      row.assignedClasses.push(det.classCode);
    }
    const breakdownClassCode = det.sessionType === 'trial' ? 'DẠY THỬ' : det.classCode;
    const breakdownClassName = det.sessionType === 'trial' ? 'Dạy thử' : det.className;
    const clsStat = breakdownClassCode
      ? ensureTeacherClassEntry(tKey, breakdownClassCode, breakdownClassName)
      : null;

    if (det.sessionType !== 'extra' && det.sessionType !== 'native_teacher' && det.sessionType !== 'assistant' && det.sessionStatus !== 'postponed_cancelled') {
      row.scheduledTotalCount += 1;
    }
    if (det.sessionStatus === 'taught') {
      row.completedCountedCount += 1;
      if (clsStat) clsStat.taughtCount += 1;
      if (det.sessionType === 'native_teacher') {
        row.nativeTaughtCount += 1;
      } else if (det.sessionType === 'assistant') {
        row.assistantTaughtCount += 1;
      } else if (det.sessionType === 'extra') {
        row.extraTaughtCount += 1;
        row.mainTaughtCount += 1;
      } else if (det.sessionType === 'substitute') {
        row.substituteTaughtCount += 1;
        row.mainTaughtCount += 1;
        row.scheduledPastCount += 1;
      } else if (det.sessionType === 'trial') {
        row.trialTaughtCount += 1;
        row.mainTaughtCount += 1;
        row.scheduledPastCount += 1;
      } else {
        row.scheduledTaughtCount += 1;
        row.mainTaughtCount += 1;
        row.scheduledPastCount += 1;
      }
      if (det.taughtAt && (!row.lastConfirmedAt || String(det.taughtAt) > String(row.lastConfirmedAt))) {
        row.lastConfirmedAt = det.taughtAt;
      }
    } else if (det.sessionStatus === 'pending_approval') {
      row.pendingApprovalCount += 1;
    } else if (det.sessionStatus === 'uncompleted_excluded') {
      row.uncompletedExcludedCount += 1;
      if (det.sessionType !== 'native_teacher' && det.sessionType !== 'assistant') {
        row.scheduledPastCount += 1;
      }
      if (clsStat) clsStat.uncompletedCount += 1;
    } else if (det.sessionStatus === 'postponed_cancelled') {
      row.postponedExcludedCount += 1;
      if (clsStat) clsStat.postponedCount += 1;
    } else if (det.sessionStatus === 'upcoming_scheduled') {
      row.upcomingScheduledCount += 1;
    }
  }

  for (const [tKey, row] of teacherRowMap.entries()) {
    row.assignedClasses.sort();
    for (const clsCode of row.assignedClasses) {
      ensureTeacherClassEntry(tKey, clsCode);
    }
    const bMap = classBreakdownByTeacher.get(tKey);
    row.classBreakdown = bMap
      ? Array.from(bMap.values()).sort((a, b) => a.classCode.localeCompare(b.classCode))
      : [];
    row.reconciliationStatus = row.uncompletedExcludedCount > 0 ? 'incomplete' : 'complete';
    row.reconciliationLabel = row.uncompletedExcludedCount > 0
      ? `Thiếu ${row.uncompletedExcludedCount} buổi`
      : 'Đã đủ';
  }

  let items = Array.from(teacherRowMap.values());
  if (filterEmail) {
    items = items.filter((r) => r.teacherEmail === filterEmail);
  }
  if (filterRecStatus === 'incomplete') {
    items = items.filter((r) => r.reconciliationStatus === 'incomplete');
  } else if (filterRecStatus === 'complete') {
    items = items.filter((r) => r.reconciliationStatus === 'complete');
  }

  items.sort((a, b) => {
    if (b.uncompletedExcludedCount !== a.uncompletedExcludedCount) {
      return b.uncompletedExcludedCount - a.uncompletedExcludedCount;
    }
    if ((b.pendingApprovalCount || 0) !== (a.pendingApprovalCount || 0)) {
      return (b.pendingApprovalCount || 0) - (a.pendingApprovalCount || 0);
    }
    if (b.completedCountedCount !== a.completedCountedCount) {
      return b.completedCountedCount - a.completedCountedCount;
    }
    if (b.assignedClasses.length !== a.assignedClasses.length) {
      return b.assignedClasses.length - a.assignedClasses.length;
    }
    return String(a.teacherCode || a.teacherEmail).localeCompare(String(b.teacherCode || b.teacherEmail));
  });

  const sameDayGroups = new Map();
  for (const d of allSessionDetails) {
    if (d.sessionStatus === 'taught' && ['scheduled', 'makeup', 'extra', 'substitute'].includes(d.sessionType)) {
      const key = `${String(d.classCode || '').trim().toUpperCase()}::${d.sessionDate}`;
      if (!sameDayGroups.has(key)) sameDayGroups.set(key, []);
      sameDayGroups.get(key).push(d);
    }
  }
  for (const group of sameDayGroups.values()) {
    if (group.length <= 1) continue;
    const proofCounts = new Map();
    for (const item of group) {
      const pUrl = String(item.proofImageUrl || '').trim();
      if (pUrl) proofCounts.set(pUrl, (proofCounts.get(pUrl) || 0) + 1);
    }
    for (const item of group) {
      const pUrl = String(item.proofImageUrl || '').trim();
      item.sameDayShiftCount = group.length;
      item.sameDayDuplicateProof = Boolean(pUrl && (proofCounts.get(pUrl) || 0) > 1);
    }
  }

  const allowedRowKeys = new Set(items.map((r) => makeTeacherRowKey(r.teacherEmail, r.teacherCode)));
  const sessionDetails = allSessionDetails
    .filter((d) => {
      if (filterEmail && d.teacherEmail !== filterEmail) return false;
      return allowedRowKeys.has(makeTeacherRowKey(d.teacherEmail, d.teacherCode));
    })
    .sort((a, b) => {
      if (a.sessionDate !== b.sessionDate) return a.sessionDate.localeCompare(b.sessionDate);
      const tCmp = (a.startTime || '').localeCompare(b.startTime || '');
      if (tCmp !== 0) return tCmp;
      return a.classCode.localeCompare(b.classCode);
    });

  const pendingApprovals = sessionDetails.filter((d) => d.sessionStatus === 'pending_approval');

  const kpi = {
    totalTeachers: items.length,
    totalScheduledPastSessions: items.reduce((s, r) => s + r.scheduledPastCount, 0),
    totalCountedSessions: items.reduce((s, r) => s + r.completedCountedCount, 0),
    totalMainTaught: items.reduce((s, r) => s + (r.mainTaughtCount || 0), 0),
    totalNativeTaught: items.reduce((s, r) => s + (r.nativeTaughtCount || 0), 0),
    totalAssistantTaught: items.reduce((s, r) => s + (r.assistantTaughtCount || 0), 0),
    totalPendingApprovals: pendingApprovals.length,
    totalUncompletedExcluded: items.reduce((s, r) => s + r.uncompletedExcludedCount, 0),
    totalPostponedExcluded: items.reduce((s, r) => s + r.postponedExcludedCount, 0),
    teachersWithMissingConfirmations: items.filter((r) => r.uncompletedExcludedCount > 0).length
  };

  const crossMonthAnomalies = rawCrossMonthAnomalies
    .filter((a) => !filterEmail || a.teacherEmail === filterEmail)
    .sort((a, b) => String(b.taughtAt || '').localeCompare(String(a.taughtAt || '')));

  return {
    ok: true,
    month: targetMonth,
    fromDate: rangeStart,
    toDate: rangeEnd,
    generatedAt: new Date(safeNowMs).toISOString(),
    kpi,
    items,
    sessionDetails,
    pendingApprovals,
    crossMonthAnomalies
  };
}

/**
 * Shared pure helper for `GET /api/ktn/teachers` and `GET /api/ktn/admin/teachers/search`.
 * Computes real scheduled, recorded activity, and confirmed taught counts from
 * `CLASS_SCHEDULE_CONFIG` + `ktn_class_sessions` + `ktn_attendance` (with legacy alias/ATTENDANCE_LOG compat),
 * NEVER falling back to `gradedHomeworksCount` or `scheduledSessionsCount`.
 */
export function computeTeacherTeachingStats({
  teacherRow = {},
  teacherEmail = '',
  assignedClasses = [],
  classRows = [],
  scheduleConfigsMap = new Map(),
  mergedSessions = [],
  attendanceRows = [],
  legacyAttendanceLogRows = [],
  monthYyyyMm = '',
  scopeToMonth = false,
  nowMs = Date.now(),
  parseLegacyScheduleSuggestion = parseLegacyScheduleSuggestionLocal
} = {}) {
  const cleanEmail = normalizeEmailLocal(teacherEmail || teacherRow?.email || '');
  const cleanAssigned = Array.from(
    new Set((Array.isArray(assignedClasses) ? assignedClasses : []).map(normalizeClassCode).filter(Boolean))
  );
  const classSet = new Set(cleanAssigned);
  const targetMonth = normalizeMonthYyyyMm(monthYyyyMm, nowMs);

  const classById = new Map();
  for (const c of Array.isArray(classRows) ? classRows : []) {
    const cid = normalizeClassCode(c?.id || c?.code || '');
    if (cid) classById.set(cid, c);
  }

  // 1. Scheduled sessions count in current month (confirmed schedule config first, legacy schedule text fallback)
  let scheduledSessionsCount = 0;
  for (const clsId of cleanAssigned) {
    const cfg = getScheduleConfigFromMap(scheduleConfigsMap, clsId);
    if (cfg && cfg.status === 'confirmed') {
      const occs = enumerateClassOccurrencesInMonth(cfg, targetMonth);
      scheduledSessionsCount += occs.filter((o) => !o.isCancelled).length;
    } else {
      const clsObj = classById.get(clsId);
      const rawSched = String(clsObj?.schedule || '').trim();
      if (rawSched && !rawSched.toLowerCase().includes('đang cập nhật')) {
        const parsed = typeof parseLegacyScheduleSuggestion === 'function'
          ? parseLegacyScheduleSuggestion(rawSched)
          : parseLegacyScheduleSuggestionLocal(rawSched);
        if (parsed && Array.isArray(parsed.daysOfWeek) && parsed.daysOfWeek.length > 0) {
          scheduledSessionsCount += parsed.daysOfWeek.length * 4;
        } else if (parsed && Array.isArray(parsed.weeklySlots) && parsed.weeklySlots.length > 0) {
          scheduledSessionsCount += parsed.weeklySlots.length * 4;
        } else {
          scheduledSessionsCount += 1;
        }
      }
    }
  }

  // 2. Confirmed taught sessions & recorded session activity from real ktn_class_sessions (+ CLASS_SESSION_META)
  const explicitMonthPrefix =
    scopeToMonth === true && /^\d{4}-(0[1-9]|1[0-2])$/.test(String(monthYyyyMm || '').trim())
      ? `${String(monthYyyyMm).trim()}-`
      : '';
  const activityKeys = new Set();
  const confirmedTaughtKeys = new Set();

  for (const s of Array.isArray(mergedSessions) ? mergedSessions : []) {
    const sClass = normalizeClassCode(s?.classCode || s?.class_code || '');
    const sTaughtBy = normalizeEmailLocal(s?.taughtByEmail || s?.taught_by_email || '');
    const matchesTeacher = sTaughtBy
      ? sTaughtBy === cleanEmail
      : (sClass && classSet.has(sClass));
    if (!matchesTeacher) continue;

    if (explicitMonthPrefix) {
      const sDate = normalizeYmd(s?.effectiveDate || s?.sessionDate || s?.session_date || '');
      if (sDate && !sDate.startsWith(explicitMonthPrefix)) continue;
    }

    const sessKey = `${sClass}::B${s.sessionNum || s.session_num || 1}`;
    if (s.status === 'taught') {
      confirmedTaughtKeys.add(sessKey);
      activityKeys.add(sessKey);
    } else if (s.status === 'postponed' || s.taughtAt) {
      activityKeys.add(sessKey);
    }
  }

  // 3. Recorded attendance activity from ktn_attendance (distinct class + session_num)
  for (const att of Array.isArray(attendanceRows) ? attendanceRows : []) {
    const attClass = normalizeClassCode(att?.class_code || att?.classCode || '');
    if (!attClass || !classSet.has(attClass)) continue;
    const dt = normalizeYmd(att?.date || '');
    if (explicitMonthPrefix && dt && !dt.startsWith(explicitMonthPrefix)) continue;
    const sNum = Number(att?.session_num || att?.lesson_num || 0);
    const key = sNum >= 1 ? `${attClass}::B${sNum}` : (dt ? `${attClass}::D${dt}` : '');
    if (key) activityKeys.add(key);
  }

  // 4. Legacy ATTENDANCE_LOG + __confirmed_sessions:<N> alias compatibility
  let legacyVerifiedCount = 0;
  for (const log of Array.isArray(legacyAttendanceLogRows) ? legacyAttendanceLogRows : []) {
    try {
      const parsedAtt = typeof log?.blocked_content === 'string'
        ? JSON.parse(log.blocked_content || '{}')
        : (log || {});
      const attClass = normalizeClassCode(parsedAtt.class_code || parsedAtt.classCode || '');
      const attTeacher = normalizeEmailLocal(parsedAtt.teacher_email || parsedAtt.teacherEmail || log?.sender_email || '');
      if ((attTeacher && attTeacher === cleanEmail) || (attClass && classSet.has(attClass))) {
        const logKey = `LOG::${log?.id || `${attClass}_${parsedAtt.date || activityKeys.size}`}`;
        activityKeys.add(logKey);
        if (parsedAtt.verified === true || parsedAtt.confirmedByAdmin === true) {
          legacyVerifiedCount += 1;
        }
      }
    } catch {}
  }

  let aliasConfirmedNum = 0;
  const aliases = Array.isArray(teacherRow?.aliases) ? teacherRow.aliases : [];
  const aliasConfirmedMatch = aliases.find(
    (a) => typeof a === 'string' && a.startsWith('__confirmed_sessions:')
  );
  if (aliasConfirmedMatch) {
    const parsedNum = Number(aliasConfirmedMatch.split(':')[1]);
    if (Number.isFinite(parsedNum) && parsedNum > 0) {
      aliasConfirmedNum = parsedNum;
    }
  }

  const activitySessionsCount = activityKeys.size;
  const confirmedTaughtSessionsCount = confirmedTaughtKeys.size;
  const confirmedSessionsCount = Math.max(
    confirmedTaughtSessionsCount + legacyVerifiedCount,
    aliasConfirmedNum
  );

  return {
    scheduledSessionsCount,
    activitySessionsCount,
    recordedClassSessionsCount: activitySessionsCount,
    confirmedSessionsCount,
    attendanceConfirmedSessionsCount: confirmedSessionsCount,
    confirmedTaughtSessionsCount,
    teachingVerificationStatus: confirmedSessionsCount > 0 ? 'verified' : 'unverified',
    teachingVerificationLabel: confirmedSessionsCount > 0
      ? `Đã xác minh ${confirmedSessionsCount} buổi thực dạy`
      : 'Chưa xác minh số buổi thực dạy'
  };
}

/**
 * Automated Cron job: scans confirmed classes for past sessions (ended >= graceMinutes ago, within lookbackDays)
 * that still lack `status === 'taught'` or `postponed`/`cancelled`/`holiday`.
 * Emits idempotent `teaching_completion_reminder` notifications + logs dedup marker in `CLASS_REMINDER_LOG`.
 */
function filterCronReminderItems(items = [], filterClassCode = '', completedClassSet = new Set()) {
  const filtered = [];
  const dateSlotCounts = new Map();
  for (const item of items) {
    if (filterClassCode && item.classCode !== filterClassCode) continue;
    if (completedClassSet.has(String(item.classCode || '').trim().toUpperCase())) continue;
    filtered.push(item);
    const gk = `${item.classCode}|${item.sessionDate}|${item.isMakeup ? 1 : 0}`;
    dateSlotCounts.set(gk, (dateSlotCounts.get(gk) || 0) + 1);
  }
  return { filtered, dateSlotCounts };
}

function buildTeacherCompletionDedupMeta(item, teacherEmail, dateSlotCounts) {
  const timeDigits = String(item.startTime || '').replace(/[^0-9]/g, '');
  const timeToken = timeDigits || `S${item.sessionNum || 1}`;
  const makeupToken = item.isMakeup ? '_MK' : '';
  const gk = `${item.classCode}|${item.sessionDate}|${item.isMakeup ? 1 : 0}`;
  const hasMultipleSameDate = (dateSlotCounts.get(gk) || 0) > 1;
  const timeSuffix = hasMultipleSameDate ? `_${timeToken}` : '';
  const legacyDedupKey = `TEACHER_COMPLETION_REMIND_${item.classCode}_${item.sessionDate}_${timeToken}${makeupToken}_${teacherEmail}`;
  const stableDedupKey = `TEACHER_COMPLETION_REMIND_${item.classCode}_${item.sessionDate}${makeupToken}_${teacherEmail}`;
  const dedupKey = `TEACHER_COMPLETION_REMIND_${item.classCode}_${item.sessionDate}${timeSuffix}${makeupToken}_${teacherEmail}`;
  return { timeDigits, dedupKey, legacyDedupKey, stableDedupKey, hasMultipleSameDate };
}

function isReminderAlreadySent(alreadySentIds, dedupMeta) {
  return (
    alreadySentIds.has(dedupMeta.dedupKey) ||
    alreadySentIds.has(dedupMeta.legacyDedupKey) ||
    (!dedupMeta.hasMultipleSameDate && alreadySentIds.has(dedupMeta.stableDedupKey))
  );
}

export async function runTeacherCompletionReminderCron(env, deps, options = {}) {
  const safeNowMs = Number.isFinite(Number(options?.nowMs)) ? Number(options.nowMs) : Date.now();
  const lookbackDays = Math.max(1, Math.min(31, Number(options?.lookbackDays || 7)));
  const graceMinutes = Math.max(0, Number(options?.graceMinutes ?? 30));
  const filterClassCode = normalizeClassCode(options?.classCode || '');

  if (typeof deps?.supabaseRequest !== 'function') {
    return { ok: false, error: 'MISSING_SUPABASE_DEPENDENCY', remindedCount: 0, notifications: [] };
  }

  const scheduleMap = typeof deps.loadAllClassScheduleConfigs === 'function'
    ? await deps.loadAllClassScheduleConfigs(env, filterClassCode ? [filterClassCode] : null)
    : new Map();

  let hasConfirmed = false;
  for (const cfg of scheduleMap.values()) {
    if (cfg && cfg.status === 'confirmed') {
      hasConfirmed = true;
      break;
    }
  }
  if (!hasConfirmed) {
    return {
      ok: true,
      fastExit: true,
      checkedSchedules: scheduleMap.size,
      remindedCount: 0,
      skippedAlreadyReminded: 0,
      notifications: []
    };
  }

  const minLookbackDate = getVnDateTimeParts(safeNowMs - (lookbackDays + 2) * 86400 * 1000).dateStr;
  const minReminderCreatedIso = new Date(safeNowMs - (lookbackDays + 14) * 86400 * 1000).toISOString();
  const fetchPagedOrSingle = (queryWithoutLimit, fallbackLimitQuery, maxPages = 10) => {
    if (typeof deps?.fetchAllSupabaseRows === 'function') {
      return deps.fetchAllSupabaseRows(env, queryWithoutLimit, { pageSize: 1000, maxPages }).catch(() => ({ ok: false, data: [] }));
    }
    return deps.supabaseRequest(env, fallbackLimitQuery).catch(() => ({ ok: false, data: [] }));
  };

  const [clsRes, teaRes, sessRes, metaRes, reminderLogRes, assignRes] = await Promise.all([
    deps.supabaseRequest(
      env,
      filterClassCode
        ? `ktn_classes?id=eq.${encodeURIComponent(filterClassCode)}&active=eq.true&select=id,name,teacher_code,teacher_email,current_lesson,total_lessons,active`
        : 'ktn_classes?active=eq.true&select=id,name,teacher_code,teacher_email,current_lesson,total_lessons,active&limit=2000'
    ).catch(() => ({ ok: false, data: [] })),
    deps.supabaseRequest(
      env,
      'ktn_teachers?select=code,email,name,active,status,aliases,assigned_classes&limit=1000'
    ).catch(() => ({ ok: false, data: [] })),
    fetchPagedOrSingle(
      filterClassCode
        ? `ktn_class_sessions?class_code=eq.${encodeURIComponent(filterClassCode)}&select=id,class_code,session_num,session_date,slot_start_time,status,taught_at,taught_by_email,teacher_code,updated_by&order=session_date.desc,id.asc`
        : `ktn_class_sessions?or=(session_date.gte.${minLookbackDate},session_date.is.null)&select=id,class_code,session_num,session_date,slot_start_time,status,taught_at,taught_by_email,teacher_code,updated_by&order=session_date.desc,id.asc`,
      filterClassCode
        ? `ktn_class_sessions?class_code=eq.${encodeURIComponent(filterClassCode)}&select=id,class_code,session_num,session_date,status,taught_at,taught_by_email,teacher_code,updated_by&limit=500`
        : `ktn_class_sessions?or=(session_date.gte.${minLookbackDate},session_date.is.null)&select=id,class_code,session_num,session_date,status,taught_at,taught_by_email,teacher_code,updated_by&limit=5000`,
      10
    ).then(async (r) => {
      if (r && !r.ok && r.status === 400) {
        return fetchPagedOrSingle(
          filterClassCode
            ? `ktn_class_sessions?class_code=eq.${encodeURIComponent(filterClassCode)}&select=id,class_code,session_num,session_date,status,taught_at,taught_by_email,teacher_code,updated_by&order=session_date.desc,id.asc`
            : `ktn_class_sessions?or=(session_date.gte.${minLookbackDate},session_date.is.null)&select=id,class_code,session_num,session_date,status,taught_at,taught_by_email,teacher_code,updated_by&order=session_date.desc,id.asc`,
          filterClassCode
            ? `ktn_class_sessions?class_code=eq.${encodeURIComponent(filterClassCode)}&select=id,class_code,session_num,session_date,status,taught_at,taught_by_email,teacher_code,updated_by&limit=500`
            : `ktn_class_sessions?or=(session_date.gte.${minLookbackDate},session_date.is.null)&select=id,class_code,session_num,session_date,status,taught_at,taught_by_email,teacher_code,updated_by&limit=5000`,
          10
        );
      }
      return r;
    }),
    fetchPagedOrSingle(
      filterClassCode
        ? `ktn_dlp_alerts?room_id=eq.CLASS_SESSION_META&sender_name=eq.${encodeURIComponent(filterClassCode)}&order=created_at.desc,id.asc`
        : 'ktn_dlp_alerts?room_id=eq.CLASS_SESSION_META&order=created_at.desc,id.asc',
      filterClassCode
        ? `ktn_dlp_alerts?room_id=eq.CLASS_SESSION_META&sender_name=eq.${encodeURIComponent(filterClassCode)}&limit=500`
        : 'ktn_dlp_alerts?room_id=eq.CLASS_SESSION_META&limit=2000',
      10
    ),
    fetchPagedOrSingle(
      `ktn_dlp_alerts?room_id=eq.CLASS_REMINDER_LOG&reason=eq.TEACHER_COMPLETION_REMINDER&created_at=gte.${encodeURIComponent(minReminderCreatedIso)}&select=id&order=created_at.desc,id.asc`,
      `ktn_dlp_alerts?room_id=eq.CLASS_REMINDER_LOG&reason=eq.TEACHER_COMPLETION_REMINDER&created_at=gte.${encodeURIComponent(minReminderCreatedIso)}&select=id&order=created_at.desc&limit=1000`,
      5
    ),
    fetchPagedOrSingle(
      'ktn_dlp_alerts?room_id=eq.CLASS_TEACHING_ASSIGNMENT&order=created_at.desc,id.asc',
      'ktn_dlp_alerts?room_id=eq.CLASS_TEACHING_ASSIGNMENT&limit=2000',
      10
    )
  ]);

  const classes = clsRes?.ok && Array.isArray(clsRes.data) ? clsRes.data : [];
  const completedClassSet = new Set(
    classes
      .filter((c) => {
        const total = Number(c?.total_lessons || 0);
        const cur = Number(c?.current_lesson || 0);
        return total > 0 && cur >= total;
      })
      .map((c) => String(c?.id || '').trim().toUpperCase())
      .filter(Boolean)
  );
  const teachers = teaRes?.ok && Array.isArray(teaRes.data) ? teaRes.data : [];
  const classSessions = sessRes?.ok && Array.isArray(sessRes.data) ? sessRes.data : [];
  const metaRows = metaRes?.ok && Array.isArray(metaRes.data) ? metaRes.data : [];
  const teachingAssignments = parseTeachingAssignmentRows(
    assignRes?.ok && Array.isArray(assignRes.data) ? assignRes.data : []
  );
  const alreadySentIds = new Set(
    (reminderLogRes?.ok && Array.isArray(reminderLogRes.data) ? reminderLogRes.data : [])
      .map((r) => String(r?.id || '').trim())
      .filter(Boolean)
  );

  const teacherIdx = buildTeacherIndexes(teachers, classes);
  const ownedByEmail = computeTeacherOwnedClassesMap(teachers, classes, teacherIdx);
  const { activeTeachers } = teacherIdx;
  const nearEnd = isNearMonthEndInVn(safeNowMs, 3);
  const nowIso = new Date(safeNowMs).toISOString();

  const isCronRun = options?.fromCron === true;
  const maxNotificationsPerRun = Number.isFinite(Number(options?.maxNotificationsPerRun))
    ? Math.max(0, Math.floor(Number(options.maxNotificationsPerRun)))
    : (isCronRun ? 4 : Infinity);
  const maxEmitSubrequests = Number.isFinite(Number(options?.maxEmitSubrequests))
    ? Math.max(0, Math.floor(Number(options.maxEmitSubrequests)))
    : (isCronRun ? 26 : Infinity);

  const notifications = [];
  let remindedCount = 0;
  let skippedAlreadyReminded = 0;
  let estimatedEmitSubrequests = 0;
  let stoppedByBudget = false;

  const defaultWebStartDate = String(options?.defaultWebStartDate || '').trim();
  const activeSubOrTrialTeacherEmails = new Set();
  for (const a of teachingAssignments) {
    if (
      a &&
      a.status === 'assigned' &&
      (a.type === 'substitute' || a.type === 'trial' || a.type === 'native_teacher' || a.type === 'assistant') &&
      a.assignedTeacherEmail
    ) {
      activeSubOrTrialTeacherEmails.add(normalizeEmailLocal(a.assignedTeacherEmail));
    }
  }

  const eligibleTeachers = activeTeachers
    .filter((t) => {
      if (!t.email) return false;
      const owned = ownedByEmail.get(t.email) || [];
      return owned.length > 0 || activeSubOrTrialTeacherEmails.has(normalizeEmailLocal(t.email));
    })
    .sort((a, b) => String(a.email).localeCompare(String(b.email)));

  const shardCount = Number.isFinite(Number(options?.teacherShardCount))
    ? Math.max(1, Math.floor(Number(options.teacherShardCount)))
    : (isCronRun && !filterClassCode && eligibleTeachers.length > 24
        ? Math.min(4, Math.ceil(eligibleTeachers.length / 25))
        : 1);
  const shardIndex = shardCount > 1
    ? Math.abs(Math.floor(safeNowMs / (15 * 60 * 1000))) % shardCount
    : 0;
  const teachersToScan = shardCount > 1
    ? eligibleTeachers.filter((_, idx) => idx % shardCount === shardIndex)
    : eligibleTeachers;

  let shardClassSet = null;
  if (shardCount > 1) {
    shardClassSet = new Set();
    for (const t of teachersToScan) {
      for (const cc of ownedByEmail.get(t.email) || []) shardClassSet.add(cc);
    }
  }
  const preMergedSessions = mergeClassSessionRecords(classSessions, metaRows, shardClassSet);
  const prebuiltSessionsByClass = new Map();
  for (const s of preMergedSessions) {
    if (!prebuiltSessionsByClass.has(s.classCode)) prebuiltSessionsByClass.set(s.classCode, []);
    prebuiltSessionsByClass.get(s.classCode).push(s);
  }

  for (const t of teachersToScan) {
    if (stoppedByBudget) break;

    const basePendingArgs = {
      teacherEmail: t.email,
      nowMs: safeNowMs,
      classes,
      teachers,
      scheduleConfigsMap: scheduleMap,
      classSessions: preMergedSessions,
      metaFallbackRows: [],
      teachingAssignments,
      lookbackDays,
      graceMinutes,
      defaultWebStartDate,
      prebuiltTeacherIdx: teacherIdx,
      prebuiltOwnedByEmail: ownedByEmail,
      prebuiltSessionsByClass,
      prebuiltNormalizedAssignments: teachingAssignments
    };

    const fastPending = computeTeacherPendingCompletions({
      ...basePendingArgs,
      skipSessionNumbering: true
    });
    const fastEval = filterCronReminderItems(fastPending.items, filterClassCode, completedClassSet);
    if (fastEval.filtered.length === 0) continue;

    let needsFullPass = false;
    for (const fastItem of fastEval.filtered) {
      const fastMeta = buildTeacherCompletionDedupMeta(fastItem, t.email, fastEval.dateSlotCounts);
      if (!fastMeta.timeDigits || !isReminderAlreadySent(alreadySentIds, fastMeta)) {
        needsFullPass = true;
        break;
      }
    }
    if (!needsFullPass) {
      skippedAlreadyReminded += fastEval.filtered.length;
      continue;
    }

    const pendingRes = computeTeacherPendingCompletions({
      ...basePendingArgs,
      skipSessionNumbering: false
    });
    const { filtered: itemsToProcess, dateSlotCounts } = filterCronReminderItems(
      pendingRes.items,
      filterClassCode,
      completedClassSet
    );

    for (const item of itemsToProcess) {
      const dedupMeta = buildTeacherCompletionDedupMeta(item, t.email, dateSlotCounts);
      const { dedupKey } = dedupMeta;
      const notifEventId = `NOTIF_${dedupKey}`;
      if (isReminderAlreadySent(alreadySentIds, dedupMeta)) {
        skippedAlreadyReminded += 1;
        continue;
      }
      if (remindedCount >= maxNotificationsPerRun || estimatedEmitSubrequests >= maxEmitSubrequests) {
        stoppedByBudget = true;
        break;
      }
      alreadySentIds.add(dedupKey);

      const dateDisplay = formatVnDateDisplay(item.sessionDate);
      const title = nearEnd.isNearMonthEnd
        ? `Sắp chốt công tháng · ${item.classCode}`
        : `Chưa chấm công · ${item.classCode}`;
      const body = nearEnd.isNearMonthEnd
        ? `Buổi ${dateDisplay} (${item.startTime}–${item.endTime}) chưa chấm công. Sắp chốt tháng, thầy/cô bấm Đã dạy sớm nhé.`
        : `Buổi ${dateDisplay} (${item.startTime}–${item.endTime}) đã xong. Bấm Đã dạy để tính công tháng này.`;

      if (typeof deps?.emitTargetedLifecycleNotification === 'function') {
        const emitRes = await deps.emitTargetedLifecycleNotification(env, {
          eventId: notifEventId,
          type: 'teaching_completion_reminder',
          eventType: 'teaching_completion_reminder',
          recipientEmail: t.email,
          recipientRole: 'teacher',
          senderEmail: 'system@khongtunhi.com',
          classCode: item.classCode,
          sessionDate: item.sessionDate,
          sessionNum: item.sessionNum,
          title,
          body,
          actionUrl: `/custom-page/so-lien-lac-test#/teacher?class=${encodeURIComponent(item.classCode)}`,
          actionLabel: 'Chấm công ngay',
          meta: {
            classCode: item.classCode,
            sessionDate: item.sessionDate,
            sessionNum: item.sessionNum,
            startTime: item.startTime,
            endTime: item.endTime,
            isNearMonthEnd: nearEnd.isNearMonthEnd
          }
        }).catch(() => null);

        if (emitRes?.ok && emitRes.idempotentReplay) {
          estimatedEmitSubrequests += 2;
        } else if (emitRes?.ok) {
          const subCnt = Number(emitRes?.pushResult?.subscriptionCount || emitRes?.pushResult?.total || 0);
          const expCnt = Number(emitRes?.pushResult?.expiredRemoved || 0);
          estimatedEmitSubrequests += 11 + subCnt + expCnt;
        } else {
          estimatedEmitSubrequests += 4;
        }

        if (emitRes?.ok) {
          alreadySentIds.add(dedupKey);
          await deps.supabaseRequest(env, 'ktn_dlp_alerts?on_conflict=id', {
            method: 'POST',
            prefer: 'resolution=merge-duplicates,return=minimal',
            body: {
              id: dedupKey,
              room_id: 'CLASS_REMINDER_LOG',
              sender_email: t.email,
              sender_name: item.classCode,
              sender_role: 'teacher',
              reason: 'TEACHER_COMPLETION_REMINDER',
              blocked_content: JSON.stringify({
                id: dedupKey,
                notifEventId,
                type: 'teaching_completion_reminder',
                classCode: item.classCode,
                sessionDate: item.sessionDate,
                sessionNum: item.sessionNum,
                startTime: item.startTime,
                teacherEmail: t.email,
                createdAt: nowIso
              }),
              resolved: true,
              created_at: nowIso
            }
          }).catch(() => null);

          if (emitRes.idempotentReplay) {
            skippedAlreadyReminded += 1;
          } else {
            remindedCount += 1;
            notifications.push({
              eventId: notifEventId,
              teacherEmail: t.email,
              classCode: item.classCode,
              sessionDate: item.sessionDate,
              sessionNum: item.sessionNum,
              startTime: item.startTime
            });
          }
        }
      }
    }
    if (stoppedByBudget) break;
  }

  return {
    ok: true,
    checkedSchedules: scheduleMap.size,
    remindedCount,
    skippedAlreadyReminded,
    stoppedByBudget,
    shardIndex,
    shardCount,
    notifications
  };
}

const DEFAULT_SIGNED_PROOF_TTL_MS = 7 * 24 * 3600 * 1000;

function toBase64UrlUtf8(str) {
  return btoa(unescape(encodeURIComponent(str)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function toBase64UrlUint8(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Sign a short-lived `?mt=` media read token compatible with
 * `verifyS3RelayUploadToken` in `cloudflare-worker-sw-proxy.js`.
 */
export async function signMediaReadToken(r2Key, secret, ttlMs = DEFAULT_SIGNED_PROOF_TTL_MS) {
  const cleanKey = String(r2Key || '').replace(/^resource\//, '').replace(/^\/+/, '').trim();
  const cleanSecret = String(secret || '').trim();
  if (!cleanKey || !cleanSecret || !globalThis.crypto?.subtle) return '';
  const now = Date.now();
  const payload = {
    k: 's3relay',
    s: cleanKey,
    iat: now,
    exp: now + (Number.isFinite(Number(ttlMs)) && Number(ttlMs) > 0 ? Number(ttlMs) : DEFAULT_SIGNED_PROOF_TTL_MS)
  };
  const bodyB64 = toBase64UrlUtf8(JSON.stringify(payload));
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(cleanSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(bodyB64));
  const sigB64 = toBase64UrlUint8(new Uint8Array(sigBuf));
  return `${bodyB64}.${sigB64}`;
}

/**
 * Append 7-day signed `?mt=` query tokens onto `/api/ktn/media/r2/` proof URLs
 * inside a monthly attendance summary payload so exported `.xlsx` links open
 * without `401 MEDIA_AUTH_REQUIRED`.
 */
export async function attachSignedProofUrls(summary, secret, ttlMs = DEFAULT_SIGNED_PROOF_TTL_MS) {
  const cleanSecret = String(secret || '').trim();
  if (!summary || typeof summary !== 'object' || !cleanSecret) return summary;
  const tokenCache = new Map();
  const signUrl = async (rawUrl) => {
    const urlStr = String(rawUrl || '').trim();
    if (!urlStr) return urlStr;
    const marker = '/api/ktn/media/r2/';
    const markerIdx = urlStr.indexOf(marker);
    if (markerIdx === -1) return urlStr;
    if (/[?&]mt=/i.test(urlStr)) return urlStr;
    const afterMarker = urlStr.slice(markerIdx + marker.length);
    const keyPart = afterMarker.split(/[?#]/)[0];
    let decodedKey = keyPart;
    try {
      decodedKey = decodeURIComponent(keyPart);
    } catch {
      decodedKey = keyPart;
    }
    const cleanKey = String(decodedKey || '').replace(/^resource\//, '').replace(/^\/+/, '').trim();
    if (!cleanKey || cleanKey.includes('..') || cleanKey.includes('\\')) return urlStr;
    let token = tokenCache.get(cleanKey);
    if (token === undefined) {
      token = await signMediaReadToken(cleanKey, cleanSecret, ttlMs);
      tokenCache.set(cleanKey, token);
    }
    if (!token) return urlStr;
    const hashIdx = urlStr.indexOf('#');
    const base = hashIdx >= 0 ? urlStr.slice(0, hashIdx) : urlStr;
    const hash = hashIdx >= 0 ? urlStr.slice(hashIdx) : '';
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}mt=${encodeURIComponent(token)}${hash}`;
  };

  const lists = [summary.sessionDetails, summary.pendingApprovals, summary.crossMonthAnomalies];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (item && item.proofImageUrl) {
        item.proofImageUrl = await signUrl(item.proofImageUrl);
      }
    }
  }
  return summary;
}
