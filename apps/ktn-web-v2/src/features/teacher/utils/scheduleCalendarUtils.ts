import { sanitizeMeetingUrl } from '@/lib/utils';
import type {
  ClassScheduleConfig,
  ClassScheduleException,
  KtnClassItem,
  KtnClassSession,
  KtnTeachingAssignment,
  KtnTeachingAssignmentStatus,
  KtnTeachingAssignmentType,
} from '@/types/ktn.types';

export interface VnWeekDay {
  dateStr: string;
  dayOfWeek: number; // 0=Sun..6=Sat
  dayShortVi: string;
  dayShortEn: string;
  dayNumLabel: string;
  isToday: boolean;
}

export interface CalendarSessionBlock {
  id: string;
  classCode: string;
  className: string;
  classItem: KtnClassItem;
  dateStr: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  sessionNum: number; // 0 if unset / unanchored yet
  status: 'scheduled' | 'taught' | 'postponed' | 'rescheduled' | 'cancelled' | 'holiday';
  isMakeup?: boolean;
  isExtraSession?: boolean;
  isPreWebStart?: boolean;
  originalDate?: string;
  exceptionType?: ClassScheduleException['type'];
  exceptionOriginalStartTime?: string;
  slotStartTime?: string;
  postponeReason?: string;
  makeupDate?: string;
  makeupTime?: string;
  meetingUrl?: string;
  meetingUrlSource?: 'session' | 'class_default' | 'none';
  note?: string;
  proofImageUrl?: string;
  recordingUrl?: string;
  assignmentId?: string;
  assignmentType?: KtnTeachingAssignmentType;
  assignmentStatus?: KtnTeachingAssignmentStatus;
  originalTeacherName?: string;
  assignedTeacherName?: string;
  trialStudentName?: string;
  trialLevelNote?: string;
  isHandedOff?: boolean;
}

export const MEETING_URL_NONE_SENTINEL = '__NONE__';
export const DEFAULT_WEB_ATTENDANCE_START_DATE = '2026-12-10';

function addDaysYmd(ymd: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return ymd;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Enumerates active (non-cancelled / non-postponed) scheduled sessions for a class
 * in `[fromDateYmd, toDateExclusiveYmd)`.
 */
export function enumerateActiveConfigOccurrences(
  cfg: ClassScheduleConfig | null | undefined,
  fromDateYmd: string,
  toDateExclusiveYmd: string,
  postponedDbSlots?: Set<string>
): Array<{ dateStr: string; startTime: string }> {
  if (!cfg || !/^\d{4}-\d{2}-\d{2}$/.test(fromDateYmd) || !/^\d{4}-\d{2}-\d{2}$/.test(toDateExclusiveYmd)) {
    return [];
  }
  if (fromDateYmd >= toDateExclusiveYmd) return [];

  const slotsByDay = normalizeSlotsByDay(cfg);
  const daysSet = new Set<number>([
    ...(Array.isArray(cfg.daysOfWeek) ? cfg.daysOfWeek.map(Number) : []),
    ...Array.from(slotsByDay.keys()),
  ]);
  const isCustomMode = cfg.mode === 'custom_sessions' || cfg.scheduleMode === 'custom_sessions';
  const startDefault = cfg.startTime || '19:30';

  const customMap = new Map<string, Array<{ startTime: string }>>();
  for (const cs of cfg.customSessions || []) {
    if (cs?.date && /^\d{4}-\d{2}-\d{2}$/.test(cs.date)) {
      if (!customMap.has(cs.date)) customMap.set(cs.date, []);
      customMap.get(cs.date)!.push({ startTime: cs.startTime || startDefault });
    }
  }

  const exceptionsByDate = groupExceptionsByDate(cfg.exceptions);
  const makeupByDate = new Map<string, Array<{ startTime: string }>>();
  for (const ex of cfg.exceptions || []) {
    const dt = String(ex?.date || '').trim();
    const st = String(ex?.status || ex?.type || '').toLowerCase();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dt) || !st) continue;
    const mkDate = String(ex?.makeupDate || ex?.newDate || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(mkDate) && mkDate !== dt && ['postponed', 'rescheduled', 'cancelled'].includes(st)) {
      if (!makeupByDate.has(mkDate)) makeupByDate.set(mkDate, []);
      makeupByDate.get(mkDate)!.push({ startTime: ex?.makeupTime || ex?.startTime || startDefault });
    }
  }

  const out: Array<{ dateStr: string; startTime: string }> = [];
  const [sy, sm, sd] = fromDateYmd.split('-').map(Number);
  const [ey, em, ed] = toDateExclusiveYmd.split('-').map(Number);
  const cursor = new Date(Date.UTC(sy, sm - 1, sd));
  const endMs = Date.UTC(ey, em - 1, ed);

  for (let guard = 0; guard < 400 && cursor.getTime() < endMs; guard++) {
    const dateStr = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-${String(cursor.getUTCDate()).padStart(2, '0')}`;
    const dow = cursor.getUTCDay();
    cursor.setUTCDate(cursor.getUTCDate() + 1);

    if (postponedDbSlots?.has(dateStr)) continue;
    const isSlotPostponedInDb = (st: string) =>
      Boolean(postponedDbSlots && (postponedDbSlots.has(dateStr) || (st && postponedDbSlots.has(`${dateStr}::${st}`))));
    const inWindow =
      (!cfg.effectiveFrom || dateStr >= cfg.effectiveFrom) &&
      (!cfg.effectiveUntil || dateStr <= cfg.effectiveUntil);
    const dayExGroup = exceptionsByDate.get(dateStr) || null;
    const customList = customMap.get(dateStr) || [];
    const daySlots = slotsByDay.get(dow) || [];
    const emitted = new Set<string>();

    if (isCustomMode) {
      if (inWindow && customList.length > 0) {
        for (const cItem of customList) {
          const ex = (cItem.startTime && dayExGroup?.byStartTime.get(cItem.startTime)) || dayExGroup?.wholeDay || null;
          const exStatus = String(ex?.status || ex?.type || '').toLowerCase();
          const isCancelled =
            exStatus === 'postponed' ||
            exStatus === 'cancelled' ||
            exStatus === 'holiday' ||
            (exStatus === 'rescheduled' && Boolean(ex?.newDate && ex.newDate !== dateStr));
          if (isCancelled || isSlotPostponedInDb(cItem.startTime)) continue;
          const st = ex?.startTime || cItem.startTime || startDefault;
          emitted.add(st);
          out.push({ dateStr, startTime: st });
        }
      }
    } else {
      const isRegularDay = inWindow && (daySlots.length > 0 || daysSet.has(dow));
      if (isRegularDay) {
        const weeklySlots = daySlots.length > 0 ? daySlots : [{ startTime: startDefault, endTime: addOneHourTime(startDefault) }];
        for (const slot of weeklySlots) {
          const ex = dayExGroup?.byStartTime.get(slot.startTime) || dayExGroup?.wholeDay || null;
          const exStatus = String(ex?.status || ex?.type || '').toLowerCase();
          const isCancelled =
            exStatus === 'postponed' ||
            exStatus === 'cancelled' ||
            exStatus === 'holiday' ||
            (exStatus === 'rescheduled' && Boolean(ex?.newDate && ex.newDate !== dateStr));
          if (isCancelled || isSlotPostponedInDb(slot.startTime)) {
            emitted.add(slot.startTime);
            continue;
          }
          const st = ex?.startTime || slot.startTime || startDefault;
          emitted.add(st);
          emitted.add(slot.startTime);
          out.push({ dateStr, startTime: st });
        }
      } else if (inWindow && dayExGroup) {
        const sameDayList: ClassScheduleException[] = [];
        if (dayExGroup.wholeDay && String(dayExGroup.wholeDay.status || dayExGroup.wholeDay.type || '').toLowerCase() === 'rescheduled' && !dayExGroup.wholeDay.newDate && !dayExGroup.wholeDay.makeupDate) {
          sameDayList.push(dayExGroup.wholeDay);
        }
        for (const ex of dayExGroup.byStartTime.values()) {
          if (String(ex.status || ex.type || '').toLowerCase() === 'rescheduled' && !ex.newDate && !ex.makeupDate) {
            sameDayList.push(ex);
          }
        }
        for (const ex of sameDayList) {
          const st = ex.startTime || startDefault;
          if (!emitted.has(st)) {
            emitted.add(st);
            out.push({ dateStr, startTime: st });
          }
        }
      }
      if (customList.length > 0) {
        for (const cItem of customList) {
          const st = cItem.startTime || startDefault;
          if (!emitted.has(st)) {
            emitted.add(st);
            out.push({ dateStr, startTime: st });
          }
        }
      }
    }

    for (const mk of makeupByDate.get(dateStr) || []) {
      if (!emitted.has(mk.startTime)) {
        emitted.add(mk.startTime);
        out.push({ dateStr, startTime: mk.startTime });
      }
    }
  }
  return out;
}

function normalizeShiftHHMM(raw?: string | null): string {
  const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '';
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getScheduledShiftsForDate(
  cfg: ClassScheduleConfig | null | undefined,
  dateStr: string
): Array<{ startTime: string; endTime: string }> {
  const clean = String(dateStr || '').trim().slice(0, 10);
  if (!cfg || !/^\d{4}-\d{2}-\d{2}$/.test(clean)) return [];
  const slotsMap = new Map<string, { startTime: string; endTime: string }>();
  const dt = new Date(`${clean}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return [];
  const dow = dt.getUTCDay();
  const isCustomMode = cfg.mode === 'custom_sessions' || cfg.scheduleMode === 'custom_sessions';
  const startDefault = normalizeShiftHHMM(cfg.startTime) || '19:30';
  const endDefault = normalizeShiftHHMM(cfg.endTime) || addOneHourTime(startDefault);

  if (!isCustomMode) {
    const slotsByDay = normalizeSlotsByDay(cfg);
    const daySlots = slotsByDay.get(dow) || [];
    if (daySlots.length > 0) {
      for (const sl of daySlots) {
        const st = normalizeShiftHHMM(sl.startTime);
        if (st && !slotsMap.has(st)) {
          slotsMap.set(st, { startTime: st, endTime: normalizeShiftHHMM(sl.endTime) || addOneHourTime(st) });
        }
      }
    } else if (Array.isArray(cfg.daysOfWeek) && cfg.daysOfWeek.map(Number).includes(dow)) {
      slotsMap.set(startDefault, { startTime: startDefault, endTime: endDefault });
    }
  }
  for (const cs of cfg.customSessions || []) {
    if (String(cs?.date || '').trim().slice(0, 10) !== clean) continue;
    const st = normalizeShiftHHMM(cs.startTime) || startDefault;
    if (!slotsMap.has(st)) {
      slotsMap.set(st, { startTime: st, endTime: normalizeShiftHHMM(cs.endTime) || addOneHourTime(st) });
    }
  }
  for (const ex of cfg.exceptions || []) {
    const mkDate = String(ex?.newDate || ex?.makeupDate || '').trim().slice(0, 10);
    const origDate = String(ex?.date || '').trim().slice(0, 10);
    if (mkDate === clean && origDate && origDate !== clean) {
      const st = normalizeShiftHHMM(ex.makeupTime || ex.startTime) || startDefault;
      if (!slotsMap.has(st)) {
        slotsMap.set(st, { startTime: st, endTime: normalizeShiftHHMM(ex.endTime) || addOneHourTime(st) });
      }
    }
  }
  return Array.from(slotsMap.values()).sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export function countScheduledShiftsOnDate(
  cfg: ClassScheduleConfig | null | undefined,
  dateStr: string
): number {
  return getScheduledShiftsForDate(cfg, dateStr).length;
}

export function getScheduledShiftInfoOnDate(
  cfg: ClassScheduleConfig | null | undefined,
  dateStr: string,
  startTime?: string | null
): { index: number; total: number } | null {
  const shifts = getScheduledShiftsForDate(cfg, dateStr);
  if (shifts.length === 0) return null;
  const norm = normalizeShiftHHMM(startTime);
  const idx = norm ? shifts.findIndex((s) => s.startTime === norm) : -1;
  return idx >= 0 ? { index: idx + 1, total: shifts.length } : null;
}

/**
 * Generates a short live preview of sequential session numbers from an anchor `(date, num)`.
 */
export function previewAnchorSessionDates(
  cfg: ClassScheduleConfig | null | undefined,
  startDateYmd: string,
  startSessionNum: number,
  count = 3
): Array<{ dateStr: string; sessionNum: number }> {
  const safeNum = Math.max(1, Math.floor(Number(startSessionNum) || 1));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(startDateYmd || '').trim())) return [];
  if (!cfg || cfg.status !== 'confirmed') {
    return [{ dateStr: startDateYmd, sessionNum: safeNum }];
  }
  const occs = enumerateActiveConfigOccurrences(cfg, startDateYmd, addDaysYmd(startDateYmd, 45));
  if (occs.length === 0) {
    return [{ dateStr: startDateYmd, sessionNum: safeNum }];
  }
  return occs.slice(0, Math.max(1, count)).map((occ, idx) => ({
    dateStr: occ.dateStr,
    sessionNum: safeNum + idx,
  }));
}

/**
 * Resolves display/default YYYY-MM-DD dates for Class Sheet columns without backfilling
 * future/past scheduled dates onto unrelated taught or unconfirmed columns.
 */
export function computeClassSheetSessionDates(params: {
  sessionNumbers: number[];
  dbSessions: Array<{
    session_num?: number | null;
    sessionNum?: number | null;
    session_date?: string | null;
    sessionDate?: string | null;
    status?: string | null;
    taught_at?: string | null;
    taughtAt?: string | null;
    makeup_date?: string | null;
    makeupDate?: string | null;
  }>;
  pendingItems?: Array<{ sessionNum?: number | null; sessionDate?: string | null }>;
  scheduleConfig?: ClassScheduleConfig | null;
  vnToday: string;
}): Map<number, string> {
  const result = new Map<number, string>();
  const sortedNums = Array.from(
    new Set(
      (params.sessionNumbers || [])
        .map((n) => Math.floor(Number(n)))
        .filter((n) => Number.isInteger(n) && n >= 1)
    )
  ).sort((a, b) => a - b);
  if (sortedNums.length === 0) return result;

  const cfg = params.scheduleConfig;
  const cfgExceptionWholeDates = new Set<string>();
  const cfgExceptionSlotKeys = new Set<string>();
  for (const ex of cfg?.exceptions || []) {
    const exDate = String(ex?.date || '').trim().slice(0, 10);
    const exSt = String(ex?.status || ex?.type || '').trim().toLowerCase();
    const exOrig = normalizeShiftHHMM(ex?.originalStartTime);
    if (/^\d{4}-\d{2}-\d{2}$/.test(exDate) && ['postponed', 'cancelled', 'holiday', 'rescheduled'].includes(exSt)) {
      if (exOrig) cfgExceptionSlotKeys.add(`${exDate}::${exOrig}`);
      else cfgExceptionWholeDates.add(exDate);
    }
  }

  const dbByNum = new Map<number, (typeof params.dbSessions)[number]>();
  const occupiedCountByDate = new Map<string, number>();
  const postponedDates = new Set<string>();
  const taughtRowsWithDate: Array<{ num: number; ymd: string }> = [];
  for (const s of params.dbSessions || []) {
    const num = Math.floor(Number(s?.session_num || s?.sessionNum || 0));
    if (num >= 1 && !dbByNum.has(num)) dbByNum.set(num, s);
    let ymd = String(s?.session_date || s?.sessionDate || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) && s?.status === 'taught' && (s?.taught_at || s?.taughtAt)) {
      const ms = Date.parse(String(s.taught_at || s.taughtAt));
      if (Number.isFinite(ms)) ymd = getVnNowParts(ms).dateStr;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
      if (s?.status === 'postponed') {
        const sSlot = normalizeShiftHHMM((s as { slot_start_time?: string | null; slotStartTime?: string | null })?.slot_start_time || (s as { slotStartTime?: string | null })?.slotStartTime);
        const hasCfgEx = sSlot
          ? (cfgExceptionSlotKeys.has(`${ymd}::${sSlot}`) || cfgExceptionWholeDates.has(ymd))
          : (cfgExceptionWholeDates.has(ymd) || Array.from(cfgExceptionSlotKeys).some((k) => k.startsWith(`${ymd}::`)));
        if (!hasCfgEx) {
          postponedDates.add(sSlot ? `${ymd}::${sSlot}` : ymd);
        }
      }
      if (s?.status === 'taught') {
        occupiedCountByDate.set(ymd, (occupiedCountByDate.get(ymd) || 0) + 1);
        if (num >= 1) taughtRowsWithDate.push({ num, ymd });
      }
    }
  }

  const pendingByNum = new Map<number, string>();
  for (const p of params.pendingItems || []) {
    const n = Math.floor(Number(p?.sessionNum || 0));
    const d = String(p?.sessionDate || '').trim().slice(0, 10);
    if (n >= 1 && /^\d{4}-\d{2}-\d{2}$/.test(d) && !pendingByNum.has(n)) {
      pendingByNum.set(n, d);
    }
  }

  const unresolvedNums: number[] = [];
  const postponedFallbackByNum = new Map<number, string>();
  for (const sNum of sortedNums) {
    const ds = dbByNum.get(sNum);
    let ymd = String(ds?.session_date || ds?.sessionDate || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) && (ds?.taught_at || ds?.taughtAt)) {
      const ms = Date.parse(String(ds.taught_at || ds.taughtAt));
      if (Number.isFinite(ms)) ymd = getVnNowParts(ms).dateStr;
    }
    if (ds?.status === 'postponed') {
      const laterTaught = taughtRowsWithDate.filter((tr) => tr.num > sNum);
      const laterTaughtMinDate =
        laterTaught.length > 0
          ? laterTaught.reduce((mn, tr) => (tr.ymd < mn ? tr.ymd : mn), laterTaught[0].ymd)
          : '';
      const pendingDate = pendingByNum.get(sNum);
      if (pendingDate && (!ymd || pendingDate >= ymd) && (!laterTaughtMinDate || pendingDate <= laterTaughtMinDate)) {
        result.set(sNum, pendingDate);
        occupiedCountByDate.set(pendingDate, (occupiedCountByDate.get(pendingDate) || 0) + 1);
        continue;
      }
      if (laterTaughtMinDate && /^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
        result.set(sNum, ymd);
        continue;
      }
      const rawMakeup = String(ds?.makeup_date || ds?.makeupDate || '').trim().slice(0, 10);
      if ((!cfg || cfg.status !== 'confirmed') && /^\d{4}-\d{2}-\d{2}$/.test(rawMakeup)) {
        result.set(sNum, rawMakeup);
        continue;
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
        postponedFallbackByNum.set(sNum, ymd);
      }
      if (cfg && cfg.status === 'confirmed') {
        unresolvedNums.push(sNum);
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
        result.set(sNum, ymd);
      }
      continue;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
      result.set(sNum, ymd);
      continue;
    }
    const pendingDate = pendingByNum.get(sNum);
    if (pendingDate) {
      result.set(sNum, pendingDate);
      occupiedCountByDate.set(pendingDate, (occupiedCountByDate.get(pendingDate) || 0) + 1);
      continue;
    }
    if (!ds || ds.status !== 'taught') {
      unresolvedNums.push(sNum);
    }
  }

  if (unresolvedNums.length > 0 && cfg && cfg.status === 'confirmed') {
    const webStartRaw = String(cfg.webStartDate || '').trim().slice(0, 10);
    const webStartDate = /^\d{4}-\d{2}-\d{2}$/.test(webStartRaw) ? webStartRaw : '';
    const webStartNum =
      typeof cfg.webStartSessionNum === 'number' && Number.isFinite(cfg.webStartSessionNum) && cfg.webStartSessionNum >= 1
        ? Math.floor(cfg.webStartSessionNum)
        : 0;

    if (webStartDate && webStartNum >= 1) {
      const scanEnd = addDaysYmd(webStartDate > params.vnToday ? webStartDate : params.vnToday, 120);
      const timelineOccs = enumerateActiveConfigOccurrences(cfg, webStartDate, scanEnd, postponedDates);
      const taughtByDateFromAnchor = new Map<string, number[]>();
      const anchorOccupiedNums = new Set<number>();
      for (const s of params.dbSessions || []) {
        if (s?.status !== 'taught') continue;
        const n = Math.floor(Number(s?.session_num || s?.sessionNum || 0));
        if (!Number.isInteger(n) || n < 1) continue;
        let ymd = String(s?.session_date || s?.sessionDate || '').trim().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) && (s?.taught_at || s?.taughtAt)) {
          const ms = Date.parse(String(s.taught_at || s.taughtAt));
          if (Number.isFinite(ms)) ymd = getVnNowParts(ms).dateStr;
        }
        if (ymd && ymd >= webStartDate) {
          anchorOccupiedNums.add(n);
          const arr = taughtByDateFromAnchor.get(ymd) || [];
          arr.push(n);
          taughtByDateFromAnchor.set(ymd, arr);
        }
      }
      const assignedTimelineNums = new Set<number>();
      const dateByNum = new Map<number, string>();
      let counter = webStartNum;
      for (const occ of timelineOccs) {
        const matchedTaught = (taughtByDateFromAnchor.get(occ.dateStr) || []).find(
          (n) => !assignedTimelineNums.has(n)
        );
        if (matchedTaught !== undefined) {
          assignedTimelineNums.add(matchedTaught);
          counter = Math.max(counter + 1, matchedTaught + 1);
        } else {
          while (anchorOccupiedNums.has(counter) || assignedTimelineNums.has(counter)) {
            counter += 1;
          }
          if (!dateByNum.has(counter)) dateByNum.set(counter, occ.dateStr);
          assignedTimelineNums.add(counter);
          counter += 1;
        }
      }
      for (const sNum of unresolvedNums) {
        if (sNum < webStartNum) continue;
        const d = dateByNum.get(sNum);
        if (d) {
          result.set(sNum, d);
          occupiedCountByDate.set(d, (occupiedCountByDate.get(d) || 0) + 1);
        }
      }
    } else {
      let earliestFloor = params.vnToday;
      for (const fbDate of postponedFallbackByNum.values()) {
        if (fbDate < earliestFloor) earliestFloor = fbDate;
      }
      const scanEnd = addDaysYmd(params.vnToday > earliestFloor ? params.vnToday : earliestFloor, 120);
      const occs = enumerateActiveConfigOccurrences(cfg, earliestFloor, scanEnd, postponedDates);
      const remainingSkip = new Map(occupiedCountByDate);
      const availableDates: string[] = [];
      for (const o of occs) {
        const skip = remainingSkip.get(o.dateStr) || 0;
        if (skip > 0) {
          remainingSkip.set(o.dateStr, skip - 1);
          continue;
        }
        availableDates.push(o.dateStr);
      }

      let occIdx = 0;
      for (const sNum of unresolvedNums) {
        const minDate = postponedFallbackByNum.get(sNum) || params.vnToday;
        while (occIdx < availableDates.length && availableDates[occIdx] < minDate) {
          occIdx += 1;
        }
        if (occIdx < availableDates.length) {
          const pickedDate = availableDates[occIdx];
          result.set(sNum, pickedDate);
          occupiedCountByDate.set(pickedDate, (occupiedCountByDate.get(pickedDate) || 0) + 1);
          occIdx += 1;
        }
      }
    }
  }

  for (const [sNum, fbDate] of postponedFallbackByNum.entries()) {
    if (!result.has(sNum)) {
      result.set(sNum, fbDate);
    }
  }

  return result;
}

export interface CalendarClassColorTheme {
  id: string;
  blockClass: string;
  mobileClass: string;
  accentBorderClass: string;
  pillClass: string;
  dotClass: string;
  legendClass: string;
}

export const CALENDAR_CLASS_COLOR_THEMES: readonly CalendarClassColorTheme[] = [
  {
    id: 'rose',
    blockClass: 'border-rose-200 border-l-rose-700 bg-rose-50/90 text-rose-950',
    mobileClass: 'border-rose-200 border-l-rose-700 bg-rose-50/40 text-stone-900',
    accentBorderClass: 'border-l-rose-700',
    pillClass: 'bg-rose-700 text-white',
    dotClass: 'bg-rose-600',
    legendClass: 'border-rose-200 bg-rose-50 text-rose-900',
  },
  {
    id: 'sky',
    blockClass: 'border-sky-200 border-l-sky-700 bg-sky-50/90 text-sky-950',
    mobileClass: 'border-sky-200 border-l-sky-700 bg-sky-50/40 text-stone-900',
    accentBorderClass: 'border-l-sky-700',
    pillClass: 'bg-sky-700 text-white',
    dotClass: 'bg-sky-600',
    legendClass: 'border-sky-200 bg-sky-50 text-sky-900',
  },
  {
    id: 'violet',
    blockClass: 'border-violet-200 border-l-violet-700 bg-violet-50/90 text-violet-950',
    mobileClass: 'border-violet-200 border-l-violet-700 bg-violet-50/40 text-stone-900',
    accentBorderClass: 'border-l-violet-700',
    pillClass: 'bg-violet-700 text-white',
    dotClass: 'bg-violet-600',
    legendClass: 'border-violet-200 bg-violet-50 text-violet-900',
  },
  {
    id: 'teal',
    blockClass: 'border-teal-200 border-l-teal-700 bg-teal-50/90 text-teal-950',
    mobileClass: 'border-teal-200 border-l-teal-700 bg-teal-50/40 text-stone-900',
    accentBorderClass: 'border-l-teal-700',
    pillClass: 'bg-teal-700 text-white',
    dotClass: 'bg-teal-600',
    legendClass: 'border-teal-200 bg-teal-50 text-teal-900',
  },
  {
    id: 'orange',
    blockClass: 'border-orange-200 border-l-orange-600 bg-orange-50/90 text-orange-950',
    mobileClass: 'border-orange-200 border-l-orange-600 bg-orange-50/40 text-stone-900',
    accentBorderClass: 'border-l-orange-600',
    pillClass: 'bg-orange-600 text-white',
    dotClass: 'bg-orange-500',
    legendClass: 'border-orange-200 bg-orange-50 text-orange-900',
  },
  {
    id: 'indigo',
    blockClass: 'border-indigo-200 border-l-indigo-700 bg-indigo-50/90 text-indigo-950',
    mobileClass: 'border-indigo-200 border-l-indigo-700 bg-indigo-50/40 text-stone-900',
    accentBorderClass: 'border-l-indigo-700',
    pillClass: 'bg-indigo-700 text-white',
    dotClass: 'bg-indigo-600',
    legendClass: 'border-indigo-200 bg-indigo-50 text-indigo-900',
  },
  {
    id: 'fuchsia',
    blockClass: 'border-fuchsia-200 border-l-fuchsia-700 bg-fuchsia-50/90 text-fuchsia-950',
    mobileClass: 'border-fuchsia-200 border-l-fuchsia-700 bg-fuchsia-50/40 text-stone-900',
    accentBorderClass: 'border-l-fuchsia-700',
    pillClass: 'bg-fuchsia-700 text-white',
    dotClass: 'bg-fuchsia-600',
    legendClass: 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-900',
  },
  {
    id: 'cyan',
    blockClass: 'border-cyan-200 border-l-cyan-700 bg-cyan-50/90 text-cyan-950',
    mobileClass: 'border-cyan-200 border-l-cyan-700 bg-cyan-50/40 text-stone-900',
    accentBorderClass: 'border-l-cyan-700',
    pillClass: 'bg-cyan-700 text-white',
    dotClass: 'bg-cyan-600',
    legendClass: 'border-cyan-200 bg-cyan-50 text-cyan-900',
  },
];

/**
 * Assigns distinct colors to class codes sequentially without collisions (for up to 8 classes),
 * sorted alphabetically so colors remain stable across renders.
 */
export function buildClassColorMap(classCodes: string[]): Map<string, CalendarClassColorTheme> {
  const uniqueSorted = Array.from(
    new Set(
      (classCodes || [])
        .map((c) => String(c || '').trim().toUpperCase())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  const map = new Map<string, CalendarClassColorTheme>();
  uniqueSorted.forEach((code, idx) => {
    map.set(code, CALENDAR_CLASS_COLOR_THEMES[idx % CALENDAR_CLASS_COLOR_THEMES.length]);
  });
  return map;
}

export function getClassColorTheme(
  classCode: string,
  colorMap?: Map<string, CalendarClassColorTheme>
): CalendarClassColorTheme {
  const clean = String(classCode || '').trim().toUpperCase();
  if (colorMap && colorMap.has(clean)) {
    return colorMap.get(clean)!;
  }
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return CALENDAR_CLASS_COLOR_THEMES[hash % CALENDAR_CLASS_COLOR_THEMES.length];
}

/**
 * Resolves the effective meeting URL for a specific session occurrence using 3-tier precedence:
 * 1) `dateStr|startTime` slot override (if `'__NONE__'` -> explicitly suppressed `''`)
 * 2) `dateStr` day override (if `'__NONE__'` -> explicitly suppressed `''`)
 * 3) `cfg.meetingUrl` class-level default
 */
export function resolveSessionMeetingUrl(
  cfg: Partial<ClassScheduleConfig> | null | undefined,
  dateStr: string,
  startTime = ''
): { url: string; source: 'session' | 'class_default' | 'none' } {
  const map =
    cfg?.sessionMeetingUrls && typeof cfg.sessionMeetingUrls === 'object'
      ? cfg.sessionMeetingUrls
      : null;

  const lookup = (key: string): { resolved: true; url: string; source: 'session' | 'none' } | null => {
    if (!map || !key || !Object.prototype.hasOwnProperty.call(map, key)) return null;
    const raw = String(map[key] || '').trim();
    if (!raw) return null;
    if (raw === MEETING_URL_NONE_SENTINEL) {
      return { resolved: true, url: '', source: 'none' };
    }
    const clean = sanitizeMeetingUrl(raw);
    return clean ? { resolved: true, url: clean, source: 'session' } : null;
  };

  if (dateStr && startTime) {
    const slotMatch = lookup(`${dateStr}|${startTime}`);
    if (slotMatch) return { url: slotMatch.url, source: slotMatch.source };
  }
  if (dateStr) {
    const dateMatch = lookup(dateStr);
    if (dateMatch) return { url: dateMatch.url, source: dateMatch.source };
  }

  const classDefault = sanitizeMeetingUrl(
    cfg?.meetingUrl || (cfg as { meeting_url?: string } | null | undefined)?.meeting_url || ''
  );
  if (classDefault) {
    return { url: classDefault, source: 'class_default' };
  }
  return { url: '', source: 'none' };
}

function isSessionMeetingUrlCleared(
  cfg: Partial<ClassScheduleConfig> | null | undefined,
  dateStr: string,
  startTime = ''
): boolean {
  const map =
    cfg?.sessionMeetingUrls && typeof cfg.sessionMeetingUrls === 'object'
      ? cfg.sessionMeetingUrls
      : null;
  if (!map) return false;
  if (dateStr && startTime && map[`${dateStr}|${startTime}`] === MEETING_URL_NONE_SENTINEL) {
    return true;
  }
  if (dateStr && map[dateStr] === MEETING_URL_NONE_SENTINEL) {
    return true;
  }
  return false;
}

/**
 * Extracts a safe https:// meeting URL from a pasted invite snippet or bare Meet/Zoom/VooV/Teams domain.
 * Returns '' if invalid, non-HTTPS, or Zalo link.
 */
export function extractMeetingUrlFromText(raw: string): string {
  const txt = String(raw || '').trim();
  if (!txt) return '';

  // Reject explicit insecure http:// URLs instead of silently upgrading them
  if (/^http:\/\//i.test(txt)) return '';

  const urlMatch = txt.match(/https?:\/\/[^\s<>"'\])]+/i);
  if (urlMatch) {
    const cleaned = urlMatch[0].replace(/[.,;:!?)\]}]+$/, '');
    return sanitizeMeetingUrl(cleaned);
  }

  const bareMatch = txt.match(
    /\b((?:meet\.google\.com|(?:[a-z0-9-]+\.)?zoom\.us|voovmeeting\.com|teams\.microsoft\.com)\/[^\s<>"'\])]+)/i
  );
  if (bareMatch) {
    const cleaned = bareMatch[1].replace(/[.,;:!?)\]}]+$/, '');
    return sanitizeMeetingUrl(`https://${cleaned}`);
  }

  return sanitizeMeetingUrl(txt);
}

/**
 * Formats a compact provider badge label (e.g. "Google Meet", "Zoom", "VooV", hostname).
 */
export function formatMeetingLinkLabel(rawUrl: string): string {
  const clean = sanitizeMeetingUrl(rawUrl);
  if (!clean) return '';
  try {
    const host = new URL(clean).hostname.toLowerCase().replace(/^www\./, '');
    if (host.includes('meet.google.com')) return 'Google Meet';
    if (host.includes('zoom.us')) return 'Zoom';
    if (host.includes('voovmeeting.com')) return 'VooV Meeting';
    if (host.includes('teams.microsoft.com')) return 'MS Teams';
    return host;
  } catch {
    return clean;
  }
}

const DAY_SHORTS_VI: Record<number, string> = {
  1: 'T2',
  2: 'T3',
  3: 'T4',
  4: 'T5',
  5: 'T6',
  6: 'T7',
  0: 'CN',
};

const DAY_SHORTS_EN: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  0: 'Sun',
};

export type CalendarCompletionState =
  | 'taught'
  | 'unconfirmed_overdue'
  | 'postponed'
  | 'upcoming';

export function formatVnDateShort(ymd: string): string {
  const clean = String(ymd || '').trim().slice(0, 10);
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return clean;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function getVnNowParts(nowMs = Date.now()): {
  year: number;
  month: number;
  day: number;
  dayOfWeek: number;
  dateStr: string;
  timeStr: string;
} {
  const d = new Date(nowMs + 7 * 3600 * 1000);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const dayOfWeek = d.getUTCDay();
  const hours = d.getUTCHours();
  const minutes = d.getUTCMinutes();
  return {
    year,
    month,
    day,
    dayOfWeek,
    dateStr: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    timeStr: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
  };
}

export function getVnWeekDays(weekOffset = 0, nowMs = Date.now()): VnWeekDay[] {
  const vnNow = getVnNowParts(nowMs);
  const deltaToMonday = vnNow.dayOfWeek === 0 ? -6 : 1 - vnNow.dayOfWeek;
  const todayMidnightVnMs = Date.UTC(vnNow.year, vnNow.month - 1, vnNow.day);
  const mondayMs = todayMidnightVnMs + (deltaToMonday + weekOffset * 7) * 86400 * 1000;

  const days: VnWeekDay[] = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(mondayMs + i * 86400 * 1000);
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const d = dt.getUTCDate();
    const dow = dt.getUTCDay();
    const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    days.push({
      dateStr,
      dayOfWeek: dow,
      dayShortVi: DAY_SHORTS_VI[dow] || '',
      dayShortEn: DAY_SHORTS_EN[dow] || '',
      dayNumLabel: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`,
      isToday: dateStr === vnNow.dateStr,
    });
  }
  return days;
}

export function parseTimeToMinutes(hhmm: string, fallback = 19 * 60 + 30): number {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return fallback;
  return h * 60 + min;
}

export function classifyCalendarBlockState(
  block: Pick<CalendarSessionBlock, 'dateStr' | 'endMinutes' | 'status' | 'isHandedOff' | 'isPreWebStart'> & {
    startMinutes?: number;
    startTime?: string;
    endTime?: string;
    classItem?: Pick<KtnClassItem, 'scheduleConfig'>;
  },
  nowMs = Date.now()
): CalendarCompletionState {
  if (block.isHandedOff) return 'upcoming';
  if (block.status === 'taught') return 'taught';
  if (
    block.status === 'postponed' ||
    block.status === 'cancelled' ||
    block.status === 'holiday'
  ) {
    return 'postponed';
  }
  const webStartDate = String(block.classItem?.scheduleConfig?.webStartDate || '').trim();
  if (
    block.isPreWebStart === true ||
    (/^\d{4}-\d{2}-\d{2}$/.test(webStartDate) && block.dateStr < webStartDate)
  ) {
    return 'upcoming';
  }
  const vnNow = getVnNowParts(nowMs);
  if (
    vnNow.dateStr >= DEFAULT_WEB_ATTENDANCE_START_DATE &&
    /^\d{4}-\d{2}-\d{2}$/.test(String(block.dateStr || '').trim()) &&
    String(block.dateStr).trim().slice(0, 10) < DEFAULT_WEB_ATTENDANCE_START_DATE
  ) {
    return 'upcoming';
  }
  const nowMinutes = parseTimeToMinutes(vnNow.timeStr, 0);
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(block.dateStr || '').trim());
  let isEnded: boolean;
  if (dateMatch) {
    const dayMidnightVnMs =
      Date.UTC(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3])) -
      7 * 3600 * 1000;
    const hasMidnightRollover =
      block.endMinutes < 24 * 60 &&
      ((typeof block.startTime === 'string' &&
        typeof block.endTime === 'string' &&
        block.startTime !== '' &&
        block.endTime !== '' &&
        parseTimeToMinutes(block.endTime, 0) <= parseTimeToMinutes(block.startTime, 0)) ||
        (typeof block.startMinutes === 'number' && block.endMinutes <= block.startMinutes));
    const endEpochMs =
      dayMidnightVnMs + block.endMinutes * 60_000 + (hasMidnightRollover ? 86400_000 : 0);
    isEnded = endEpochMs <= nowMs;
  } else {
    isEnded =
      block.dateStr < vnNow.dateStr ||
      (block.dateStr === vnNow.dateStr && block.endMinutes <= nowMinutes);
  }
  return isEnded ? 'unconfirmed_overdue' : 'upcoming';
}

function addOneHourTime(hhmm: string): string {
  const mins = parseTimeToMinutes(hhmm, 19 * 60 + 30) + 60;
  const wrapped = mins % (24 * 60);
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
}

function groupExceptionsByDate(
  exceptions?: ClassScheduleException[] | null
): Map<string, { wholeDay: ClassScheduleException | null; byStartTime: Map<string, ClassScheduleException> }> {
  const map = new Map<
    string,
    { wholeDay: ClassScheduleException | null; byStartTime: Map<string, ClassScheduleException> }
  >();
  for (const ex of exceptions || []) {
    const dt = String(ex?.date || '').trim();
    const st = String(ex?.status || ex?.type || '').toLowerCase();
    if (!dt || !st) continue;
    if (!map.has(dt)) {
      map.set(dt, { wholeDay: null, byStartTime: new Map() });
    }
    const group = map.get(dt)!;
    const origStart = String(ex?.originalStartTime || '').trim();
    if (origStart && /^\d{2}:\d{2}$/.test(origStart)) {
      group.byStartTime.set(origStart, ex);
    } else {
      group.wholeDay = ex;
    }
  }
  return map;
}

function normalizeSlotsByDay(
  cfg?: ClassScheduleConfig | null
): Map<number, Array<{ startTime: string; endTime: string }>> {
  const map = new Map<number, Array<{ startTime: string; endTime: string }>>();
  const seenKeys = new Set<string>();
  const raw = cfg?.scheduleSlots;
  if (!raw) return map;
  const pushSlot = (dowRaw: unknown, item?: { startTime?: string; endTime?: string }) => {
    const dow = Number(dowRaw);
    if (!Number.isInteger(dow) || dow < 0 || dow > 6 || !item?.startTime) return;
    const st = String(item.startTime);
    const et = String(item.endTime || addOneHourTime(st));
    const key = `${dow}|${st}|${et}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    const list = map.get(dow) || [];
    list.push({ startTime: st, endTime: et });
    map.set(dow, list);
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      pushSlot(item?.dayOfWeek, item);
    }
  } else if (typeof raw === 'object') {
    for (const [k, val] of Object.entries(raw)) {
      pushSlot(k, val);
    }
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime));
  }
  return map;
}

/**
 * Computes weekly occurrences across all confirmed classes (plus upcomingSessions fallback),
 * attaching strict sessionNum (`current_lesson` or matched `ktn_class_sessions` row by date).
 */
export function computeWeekCalendarBlocks(
  classes: KtnClassItem[],
  weekDays: VnWeekDay[],
  sessionsByClass: Record<string, KtnClassSession[]> = {},
  nowMs = Date.now()
): CalendarSessionBlock[] {
  const vnToday = getVnNowParts(nowMs).dateStr;
  const weekDateSet = new Set(weekDays.map((d) => d.dateStr));
  const blocks: CalendarSessionBlock[] = [];

  for (const cls of classes) {
    if (cls.active === false) continue;
    const classCode = String(cls.id || '').trim().toUpperCase();
    const cfg = cls.scheduleConfig || null;
    const dbSessions = Array.isArray(sessionsByClass[classCode]) ? sessionsByClass[classCode] : [];
    const dbByDate = new Map<string, KtnClassSession[]>();
    const usedDbSessions = new Set<KtnClassSession>();
    for (const ds of dbSessions) {
      let dStr = String(ds.session_date || ds.sessionDate || '').trim().slice(0, 10);
      if (!dStr) {
        const rawTaughtAt = ds.taught_at || ds.taughtAt;
        if (rawTaughtAt) {
          const parsedMs = Date.parse(String(rawTaughtAt));
          if (Number.isFinite(parsedMs)) {
            dStr = getVnNowParts(parsedMs).dateStr;
          }
        }
      }
      if (!dStr) continue;
      const list = dbByDate.get(dStr) || [];
      list.push(ds);
      dbByDate.set(dStr, list);
    }

    const baseAnchorNum =
      typeof cls.current_lesson === 'number' && Number.isFinite(cls.current_lesson)
        ? Math.max(0, Math.floor(cls.current_lesson))
        : 0;

    // Collect raw occurrences in this week from scheduleConfig OR fallback upcomingSessions
    const occByDate: Array<{
      dateStr: string;
      dayOfWeek: number;
      startTime: string;
      endTime: string;
      status: CalendarSessionBlock['status'];
      isMakeup?: boolean;
      isExtraSession?: boolean;
      originalDate?: string;
      exceptionType?: ClassScheduleException['type'];
      exceptionOriginalStartTime?: string;
      postponeReason?: string;
      makeupDate?: string;
      makeupTime?: string;
      note?: string;
      meetingUrl?: string;
      meetingUrlSource?: 'session' | 'class_default' | 'none';
    }> = [];

    if (cfg && cfg.status === 'confirmed') {
      const slotsByDay = normalizeSlotsByDay(cfg);
      const daysSet = new Set<number>([
        ...(Array.isArray(cfg.daysOfWeek) ? cfg.daysOfWeek.map(Number) : []),
        ...Array.from(slotsByDay.keys()),
      ]);
      const startDefault = cfg.startTime || '19:30';
      const endDefault = cfg.endTime || addOneHourTime(startDefault);
      const customMap = new Map<
        string,
        Array<{ startTime: string; endTime: string; title?: string; meetingUrl?: string }>
      >();
      for (const cs of cfg.customSessions || []) {
        if (cs?.date) {
          if (!customMap.has(cs.date)) customMap.set(cs.date, []);
          customMap.get(cs.date)!.push(cs);
        }
      }
      const upcomingBySlot = new Map<string, string>();
      const upcomingByDate = new Map<string, string>();
      for (const up of cls.upcomingSessions || []) {
        const upDate = String(up?.sessionDate || up?.date || '').trim().slice(0, 10);
        const upCleanUrl = sanitizeMeetingUrl(up?.meetingUrl || '');
        if (!upDate || !upCleanUrl) continue;
        if (up?.startTime) upcomingBySlot.set(`${upDate}|${up.startTime}`, upCleanUrl);
        if (!upcomingByDate.has(upDate)) upcomingByDate.set(upDate, upCleanUrl);
      }
      const nextSessionCleanUrl =
        cls.nextSession && !cls.nextSession.isCancelled
          ? sanitizeMeetingUrl(cls.nextSession.meetingUrl || '')
          : '';
      const nextSessionDate = String(
        cls.nextSession?.sessionDate || cls.nextSession?.date || ''
      )
        .trim()
        .slice(0, 10);

      const exceptionsByDate = groupExceptionsByDate(cfg.exceptions);
      const makeupByDate = new Map<string, Array<ClassScheduleException & { originalDate: string }>>();
      for (const ex of cfg.exceptions || []) {
        const dt = String(ex?.date || '').trim();
        const st = String(ex?.status || ex?.type || '').toLowerCase();
        if (!dt || !st) continue;
        const mkDate = String(ex?.makeupDate || ex?.newDate || '').trim();
        if (mkDate && mkDate !== dt && ['postponed', 'rescheduled', 'cancelled'].includes(st)) {
          if (!makeupByDate.has(mkDate)) makeupByDate.set(mkDate, []);
          makeupByDate.get(mkDate)!.push({ ...ex, originalDate: dt });
        }
      }

      for (const wd of weekDays) {
        const inWindow =
          (!cfg.effectiveFrom || wd.dateStr >= cfg.effectiveFrom) &&
          (!cfg.effectiveUntil || wd.dateStr <= cfg.effectiveUntil);
        const dayExGroup = exceptionsByDate.get(wd.dateStr) || null;
        const customList = customMap.get(wd.dateStr) || [];
        const daySlots = slotsByDay.get(wd.dayOfWeek) || [];
        const isCustomMode =
          cfg.mode === 'custom_sessions' || cfg.scheduleMode === 'custom_sessions';
        const isScheduledDay =
          inWindow &&
          (isCustomMode ? customList.length > 0 : (daySlots.length > 0 || daysSet.has(wd.dayOfWeek)));
        const emittedStartTimes = new Set<string>();

        const pushResolvedOccurrence = (
          st: string,
          et: string,
          ex: ClassScheduleException | null,
          title?: string,
          meetingUrlRaw?: string
        ) => {
          const exStatus = String(ex?.status || ex?.type || '').toLowerCase();
          const mappedStatus: CalendarSessionBlock['status'] =
            exStatus === 'postponed' || exStatus === 'cancelled' || exStatus === 'holiday'
              ? (exStatus as CalendarSessionBlock['status'])
              : exStatus === 'rescheduled'
              ? ex?.newDate && ex.newDate !== wd.dateStr
                ? 'postponed'
                : 'rescheduled'
              : 'scheduled';
          const resolvedLink = resolveSessionMeetingUrl(cfg, wd.dateStr, st);
          let effectiveUrl = resolvedLink.url;
          let effectiveSource: 'session' | 'class_default' | 'none' = resolvedLink.source;
          if (!effectiveUrl && !isSessionMeetingUrlCleared(cfg, wd.dateStr, st)) {
            const fallbackUrl =
              sanitizeMeetingUrl(meetingUrlRaw || '') ||
              upcomingBySlot.get(`${wd.dateStr}|${st}`) ||
              upcomingByDate.get(wd.dateStr) ||
              (nextSessionDate === wd.dateStr ? nextSessionCleanUrl : '');
            if (fallbackUrl) {
              effectiveUrl = fallbackUrl;
              effectiveSource = 'session';
            }
          }
          occByDate.push({
            dateStr: wd.dateStr,
            dayOfWeek: wd.dayOfWeek,
            startTime: st,
            endTime: et,
            status: mappedStatus,
            exceptionType: ex?.type || undefined,
            exceptionOriginalStartTime: ex ? (ex.originalStartTime || st) : undefined,
            postponeReason: ex?.note || undefined,
            makeupDate: ex?.makeupDate || ex?.newDate || undefined,
            makeupTime: ex?.makeupTime || undefined,
            note: ex?.note || title || undefined,
            meetingUrl: effectiveUrl || undefined,
            meetingUrlSource: effectiveSource,
          });
        };

        if (isCustomMode) {
          if (isScheduledDay) {
            for (const cItem of customList) {
              const ex =
                (cItem?.startTime && dayExGroup?.byStartTime.get(cItem.startTime)) ||
                dayExGroup?.wholeDay ||
                null;
              const st = ex?.startTime || cItem?.startTime || startDefault;
              const et = ex?.endTime || cItem?.endTime || endDefault;
              emittedStartTimes.add(st);
              pushResolvedOccurrence(st, et, ex, cItem?.title, cItem?.meetingUrl);
            }
          }
        } else {
          if (isScheduledDay) {
            const weeklyItems =
              daySlots.length > 0
                ? daySlots
                : [{ startTime: startDefault, endTime: endDefault }];
            for (const slot of weeklyItems) {
              const ex = dayExGroup?.byStartTime.get(slot.startTime) || dayExGroup?.wholeDay || null;
              const exStatus = String(ex?.status || ex?.type || '').toLowerCase();
              const isMovedAway =
                exStatus === 'rescheduled' && Boolean(ex?.newDate && ex.newDate !== wd.dateStr);
              const st = isMovedAway ? slot.startTime : (ex?.startTime || slot.startTime || startDefault);
              const et = isMovedAway ? slot.endTime : (ex?.endTime || slot.endTime || endDefault);
              emittedStartTimes.add(st);
              emittedStartTimes.add(slot.startTime);
              pushResolvedOccurrence(st, et, ex);
            }
          } else if (inWindow && dayExGroup) {
            const sameDayList: ClassScheduleException[] = [];
            if (
              dayExGroup.wholeDay &&
              String(dayExGroup.wholeDay.status || dayExGroup.wholeDay.type || '').toLowerCase() === 'rescheduled' &&
              !dayExGroup.wholeDay.newDate &&
              !dayExGroup.wholeDay.makeupDate
            ) {
              sameDayList.push(dayExGroup.wholeDay);
            }
            for (const ex of dayExGroup.byStartTime.values()) {
              if (
                String(ex.status || ex.type || '').toLowerCase() === 'rescheduled' &&
                !ex.newDate &&
                !ex.makeupDate
              ) {
                sameDayList.push(ex);
              }
            }
            for (const ex of sameDayList) {
              const st = ex.startTime || startDefault;
              const et = ex.endTime || endDefault;
              emittedStartTimes.add(st);
              pushResolvedOccurrence(st, et, ex);
            }
          }
        }

        if (!isCustomMode && customList.length > 0) {
          for (const cItem of customList) {
            const st = cItem?.startTime || startDefault;
            const et = cItem?.endTime || addOneHourTime(st);
            if (emittedStartTimes.has(st)) continue;
            emittedStartTimes.add(st);
            const resolvedLink = resolveSessionMeetingUrl(cfg, wd.dateStr, st);
            let effectiveUrl = resolvedLink.url;
            let effectiveSource: 'session' | 'class_default' | 'none' = resolvedLink.source;
            if (!effectiveUrl && !isSessionMeetingUrlCleared(cfg, wd.dateStr, st)) {
              const fallbackUrl =
                sanitizeMeetingUrl(cItem?.meetingUrl || '') ||
                upcomingBySlot.get(`${wd.dateStr}|${st}`) ||
                upcomingByDate.get(wd.dateStr) ||
                (nextSessionDate === wd.dateStr ? nextSessionCleanUrl : '');
              if (fallbackUrl) {
                effectiveUrl = fallbackUrl;
                effectiveSource = 'session';
              }
            }
            occByDate.push({
              dateStr: wd.dateStr,
              dayOfWeek: wd.dayOfWeek,
              startTime: st,
              endTime: et,
              status: 'scheduled',
              isExtraSession: true,
              note: cItem?.title || 'Buổi học bổ sung',
              meetingUrl: effectiveUrl || undefined,
              meetingUrlSource: effectiveSource,
            });
          }
        }

        const makeups = makeupByDate.get(wd.dateStr) || [];
        for (const mk of makeups) {
          const slot = daySlots[0];
          const st = mk.makeupTime || mk.startTime || slot?.startTime || startDefault;
          const et = mk.endTime || addOneHourTime(st);
          const resolvedMakeupLink = resolveSessionMeetingUrl(cfg, wd.dateStr, st);
          let effectiveMakeupUrl = resolvedMakeupLink.url;
          let effectiveMakeupSource: 'session' | 'class_default' | 'none' =
            resolvedMakeupLink.source;
          if (!effectiveMakeupUrl && !isSessionMeetingUrlCleared(cfg, wd.dateStr, st)) {
            const fallbackUrl =
              upcomingBySlot.get(`${wd.dateStr}|${st}`) ||
              upcomingByDate.get(wd.dateStr) ||
              (nextSessionDate === wd.dateStr ? nextSessionCleanUrl : '');
            if (fallbackUrl) {
              effectiveMakeupUrl = fallbackUrl;
              effectiveMakeupSource = 'session';
            }
          }
          occByDate.push({
            dateStr: wd.dateStr,
            dayOfWeek: wd.dayOfWeek,
            startTime: st,
            endTime: et,
            status: 'rescheduled',
            isMakeup: true,
            originalDate: mk.originalDate,
            exceptionType: mk.type,
            exceptionOriginalStartTime: mk.originalStartTime || undefined,
            note: mk.note ? `Bù ${mk.originalDate}: ${mk.note}` : `Học bù buổi ${mk.originalDate}`,
            meetingUrl: effectiveMakeupUrl || undefined,
            meetingUrlSource: effectiveMakeupSource,
          });
        }
      }
    } else if (Array.isArray(cls.upcomingSessions) && cls.upcomingSessions.length > 0) {
      for (const up of cls.upcomingSessions) {
        const dStr = up.sessionDate || up.date || '';
        if (!dStr || !weekDateSet.has(dStr)) continue;
        occByDate.push({
          dateStr: dStr,
          dayOfWeek: up.dayOfWeek,
          startTime: up.startTime || '19:30',
          endTime: up.endTime || '20:30',
          status: up.status || 'scheduled',
          isMakeup: up.isMakeup,
          originalDate: up.originalDate,
          postponeReason: up.note,
          note: up.note,
          meetingUrl: up.meetingUrl,
          meetingUrlSource: up.meetingUrlSource || (up.meetingUrl ? 'session' : 'none'),
        });
      }
    } else if (cls.nextSession) {
      const up = cls.nextSession;
      const dStr = up.sessionDate || up.date || '';
      if (dStr && weekDateSet.has(dStr)) {
        occByDate.push({
          dateStr: dStr,
          dayOfWeek: up.dayOfWeek,
          startTime: up.startTime || '19:30',
          endTime: up.endTime || '20:30',
          status: up.status || 'scheduled',
          note: up.note,
          meetingUrl: up.meetingUrl,
          meetingUrlSource: up.meetingUrlSource || (up.meetingUrl ? 'session' : 'none'),
        });
      }
    }

    // Assign strict session numbers across week occurrences:
    // - If DB ktn_class_sessions has an entry for dateStr -> use its session_num + status ('taught'|'postponed')
    // - Else non-cancelled upcoming/today occurrences starting from baseAnchorNum advance monotonically within the preview ONLY
    //   strictly reflecting current_lesson (`old` if teacher forgot to tick previous session; future slots Preview +offset)
    occByDate.sort((a, b) => a.dateStr.localeCompare(b.dateStr) || a.startTime.localeCompare(b.startTime));
    let forwardOffset = 0;

    const statusPriority = (st?: string): number =>
      st === 'taught' ? 3 : st === 'postponed' ? 2 : st === 'scheduled' ? 1 : 0;

    const isCancelledOcc = (st?: CalendarSessionBlock['status']): boolean =>
      st === 'postponed' || st === 'cancelled' || st === 'holiday';

    const datesWithExplicitCancelOcc = new Set<string>(
      occByDate.filter((o) => isCancelledOcc(o.status)).map((o) => o.dateStr)
    );

    // 4-pass slot-aware matcher (identical to teacher-attendance-worker.mjs):
    // 1) exact slot_start_time match for active occurrences
    // 2) legacy slotless 'taught' rows to remaining active occurrences
    // 3) legacy slotless 'scheduled' (or single-shift 'postponed') to remaining active occurrences
    // 4) cancelled/postponed occurrences only match 'postponed' rows (exact slot first, then slotless)
    const matchedDbByIndex = new Array<KtnClassSession | undefined>(occByDate.length);
    const getDbSlot = (ds: KtnClassSession): string =>
      normalizeShiftHHMM(ds.slot_start_time || ds.slotStartTime);
    const dayOccCountByDate = new Map<string, number>();
    for (const o of occByDate) {
      dayOccCountByDate.set(o.dateStr, (dayOccCountByDate.get(o.dateStr) || 0) + 1);
    }
    const pickDbRow = (dateStr: string, predicate: (ds: KtnClassSession) => boolean): KtnClassSession | undefined => {
      const candidates = (dbByDate.get(dateStr) || []).filter((ds) => !usedDbSessions.has(ds) && predicate(ds));
      if (candidates.length === 0) return undefined;
      candidates.sort(
        (a, b) =>
          statusPriority(b.status) - statusPriority(a.status) ||
          (Number(a.session_num || a.sessionNum) || 0) - (Number(b.session_num || b.sessionNum) || 0)
      );
      const picked = candidates[0];
      usedDbSessions.add(picked);
      return picked;
    };

    // Pass 1: exact slot_start_time match for non-cancelled occurrences
    for (let idx = 0; idx < occByDate.length; idx++) {
      const occ = occByDate[idx];
      if (isCancelledOcc(occ.status)) continue;
      const occStart = normalizeShiftHHMM(occ.startTime);
      if (!occStart) continue;
      const dayCount = dayOccCountByDate.get(occ.dateStr) || 1;
      const picked = pickDbRow(
        occ.dateStr,
        (ds) =>
          getDbSlot(ds) === occStart &&
          !(ds.status === 'postponed' && datesWithExplicitCancelOcc.has(occ.dateStr) && dayCount >= 2)
      );
      if (picked) matchedDbByIndex[idx] = picked;
    }

    // Pass 2: legacy slotless 'taught' rows to remaining non-cancelled occurrences
    for (let idx = 0; idx < occByDate.length; idx++) {
      if (matchedDbByIndex[idx]) continue;
      const occ = occByDate[idx];
      if (isCancelledOcc(occ.status)) continue;
      const picked = pickDbRow(occ.dateStr, (ds) => !getDbSlot(ds) && ds.status === 'taught');
      if (picked) matchedDbByIndex[idx] = picked;
    }

    // Pass 3: legacy slotless 'scheduled' (or single-shift 'postponed') to remaining non-cancelled occurrences
    for (let idx = 0; idx < occByDate.length; idx++) {
      if (matchedDbByIndex[idx]) continue;
      const occ = occByDate[idx];
      if (isCancelledOcc(occ.status)) continue;
      const dayCount = dayOccCountByDate.get(occ.dateStr) || 1;
      const picked = pickDbRow(
        occ.dateStr,
        (ds) =>
          !getDbSlot(ds) &&
          (ds.status === 'scheduled' ||
            (ds.status === 'postponed' && !datesWithExplicitCancelOcc.has(occ.dateStr) && dayCount === 1))
      );
      if (picked) matchedDbByIndex[idx] = picked;
    }

    // Pass 4: cancelled/postponed/holiday occurrences only match unused 'postponed' DB rows (exact slot first)
    for (let idx = 0; idx < occByDate.length; idx++) {
      if (matchedDbByIndex[idx]) continue;
      const occ = occByDate[idx];
      if (!isCancelledOcc(occ.status)) continue;
      const occStart = normalizeShiftHHMM(occ.startTime);
      const picked =
        (occStart ? pickDbRow(occ.dateStr, (ds) => ds.status === 'postponed' && getDbSlot(ds) === occStart) : undefined) ||
        pickDbRow(occ.dateStr, (ds) => ds.status === 'postponed' && !getDbSlot(ds));
      if (picked) matchedDbByIndex[idx] = picked;
    }

    const webStartDateRaw = String(cfg?.webStartDate || '').trim();
    const explicitWebStartDate = /^\d{4}-\d{2}-\d{2}$/.test(webStartDateRaw) ? webStartDateRaw : '';
    const webStartDate = explicitWebStartDate
      ? explicitWebStartDate
      : vnToday >= DEFAULT_WEB_ATTENDANCE_START_DATE
        ? DEFAULT_WEB_ATTENDANCE_START_DATE
        : '';
    const webStartNum =
      typeof cfg?.webStartSessionNum === 'number' && Number.isFinite(cfg.webStartSessionNum) && cfg.webStartSessionNum >= 1
        ? Math.floor(cfg.webStartSessionNum)
        : 0;
    const weekStartStr = weekDays[0]?.dateStr || '';
    const cfgExceptionWholeDates = new Set<string>();
    const cfgExceptionSlotKeys = new Set<string>();
    for (const ex of cfg?.exceptions || []) {
      const exDate = String(ex?.date || '').trim().slice(0, 10);
      const exSt = String(ex?.status || ex?.type || '').trim().toLowerCase();
      const exOrig = normalizeShiftHHMM(ex?.originalStartTime);
      if (/^\d{4}-\d{2}-\d{2}$/.test(exDate) && ['postponed', 'cancelled', 'holiday', 'rescheduled'].includes(exSt)) {
        if (exOrig) cfgExceptionSlotKeys.add(`${exDate}::${exOrig}`);
        else cfgExceptionWholeDates.add(exDate);
      }
    }
    const postponedDbDates = new Set<string>();
    const taughtBeforeWeekNums: number[] = [];
    const occupiedSessionNums = new Set<number>();
    for (const ds of dbSessions) {
      const nOcc = Number(ds.session_num || ds.sessionNum);
      if (ds.status === 'taught' && Number.isInteger(nOcc) && nOcc >= 1) {
        occupiedSessionNums.add(nOcc);
      }
      const dStr = String(ds.session_date || ds.sessionDate || '').trim().slice(0, 10);
      if (!dStr) continue;
      if (ds.status === 'postponed') {
        const dsSlot = normalizeShiftHHMM(ds.slot_start_time || ds.slotStartTime);
        const hasCfgEx = dsSlot
          ? (cfgExceptionSlotKeys.has(`${dStr}::${dsSlot}`) || cfgExceptionWholeDates.has(dStr))
          : (cfgExceptionWholeDates.has(dStr) || Array.from(cfgExceptionSlotKeys).some((k) => k.startsWith(`${dStr}::`)));
        if (!hasCfgEx) {
          postponedDbDates.add(dsSlot ? `${dStr}::${dsSlot}` : dStr);
        }
      }
      if (ds.status === 'taught' && weekStartStr && dStr < weekStartStr) {
        if (!webStartDate || dStr >= webStartDate) {
          const n = Number(ds.session_num || ds.sessionNum);
          if (Number.isInteger(n) && n >= 1) taughtBeforeWeekNums.push(n);
        }
      }
    }
    const maxTaughtBeforeWeek =
      taughtBeforeWeekNums.length > 0 ? Math.max(...taughtBeforeWeekNums) : 0;

    let effectiveBaseAnchor = baseAnchorNum > 0 ? baseAnchorNum : webStartNum;
    if (cfg && explicitWebStartDate && webStartNum >= 1) {
      const preWeekScheduled =
        weekStartStr > explicitWebStartDate
          ? enumerateActiveConfigOccurrences(
              cfg,
              explicitWebStartDate,
              weekStartStr,
              postponedDbDates
            ).length
          : 0;
      effectiveBaseAnchor = Math.max(webStartNum + preWeekScheduled, maxTaughtBeforeWeek + 1);
    } else if (maxTaughtBeforeWeek >= 1 && maxTaughtBeforeWeek >= effectiveBaseAnchor) {
      effectiveBaseAnchor = maxTaughtBeforeWeek + 1;
    }

    for (let idx = 0; idx < occByDate.length; idx++) {
      const occ = occByDate[idx];
      const matchedDb = matchedDbByIndex[idx];
      let finalStatus = occ.status;
      let sessionNum = effectiveBaseAnchor;
      let postponeReason = occ.postponeReason;
      let makeupDate = occ.makeupDate;
      let makeupTime = occ.makeupTime;

      const isPreWebStart = Boolean(
        webStartDate &&
          occ.dateStr < webStartDate &&
          (!matchedDb || (matchedDb.status !== 'taught' && matchedDb.status !== 'postponed'))
      );

      if (isPreWebStart) {
        sessionNum = 0;
      } else if (matchedDb) {
        sessionNum = Number(matchedDb.session_num || matchedDb.sessionNum) || effectiveBaseAnchor;
        if (matchedDb.status === 'taught' || matchedDb.status === 'postponed') {
          finalStatus = matchedDb.status;
        }
        postponeReason = matchedDb.postpone_reason || matchedDb.postponeReason || postponeReason;
        makeupDate = matchedDb.makeup_date || matchedDb.makeupDate || makeupDate;
        makeupTime = matchedDb.makeup_time || matchedDb.makeupTime || makeupTime;
        if (
          !isCancelledOcc(finalStatus) &&
          effectiveBaseAnchor > 0 &&
          sessionNum > 0 &&
          effectiveBaseAnchor + forwardOffset <= sessionNum
        ) {
          forwardOffset = sessionNum - effectiveBaseAnchor + 1;
        }
      } else if (effectiveBaseAnchor > 0) {
        if (finalStatus === 'postponed' || finalStatus === 'cancelled' || finalStatus === 'holiday') {
          sessionNum = effectiveBaseAnchor + forwardOffset;
        } else if (webStartDate ? occ.dateStr >= webStartDate : occ.dateStr >= vnToday) {
          while (occupiedSessionNums.has(effectiveBaseAnchor + forwardOffset)) {
            forwardOffset += 1;
          }
          sessionNum = effectiveBaseAnchor + forwardOffset;
          occupiedSessionNums.add(sessionNum);
          forwardOffset += 1;
        } else {
          sessionNum = effectiveBaseAnchor;
        }
      }

      blocks.push({
        id: `${classCode}-${occ.dateStr}-${occ.startTime}${occ.isMakeup ? '-mk' : ''}`,
        classCode,
        className: cls.name || classCode,
        classItem: cls,
        dateStr: occ.dateStr,
        dayOfWeek: occ.dayOfWeek,
        startTime: occ.startTime,
        endTime: occ.endTime,
        startMinutes: parseTimeToMinutes(occ.startTime, 19 * 60),
        endMinutes: parseTimeToMinutes(occ.endTime, 20 * 60),
        sessionNum,
        status: finalStatus,
        isMakeup: occ.isMakeup,
        isExtraSession: occ.isExtraSession,
        isPreWebStart,
        originalDate: occ.originalDate,
        exceptionType: occ.exceptionType,
        exceptionOriginalStartTime: occ.exceptionOriginalStartTime,
        slotStartTime: matchedDb ? normalizeShiftHHMM(matchedDb.slot_start_time || matchedDb.slotStartTime) || undefined : undefined,
        postponeReason,
        makeupDate,
        makeupTime,
        meetingUrl: occ.meetingUrl,
        meetingUrlSource: occ.meetingUrlSource,
        note: occ.note,
        proofImageUrl:
          matchedDb?.proofImageUrl || matchedDb?.proof_image_url || undefined,
        recordingUrl:
          matchedDb?.recordingUrl || matchedDb?.recording_url || undefined,
      });
    }

    // Surface extra/2nd-shift confirmed `taught` sessions on the week calendar
    // even if they fell off the recurring weekly slot or shared the same date as another shift.
    const weekDayMap = new Map(weekDays.map((w) => [w.dateStr, w]));
    const extraSlotsByDay = cfg ? normalizeSlotsByDay(cfg) : null;
    const extraStartDefault = cfg?.startTime || '19:30';
    const extraEndDefault = cfg?.endTime || addOneHourTime(extraStartDefault);
    for (const ds of dbSessions) {
      if (usedDbSessions.has(ds) || ds.status !== 'taught') continue;
      let dStr = String(ds.session_date || ds.sessionDate || '').trim().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dStr) && (ds.taught_at || ds.taughtAt)) {
        const ms = Date.parse(String(ds.taught_at || ds.taughtAt));
        if (Number.isFinite(ms)) dStr = getVnNowParts(ms).dateStr;
      }
      const wd = weekDayMap.get(dStr);
      if (!wd) continue;
      usedDbSessions.add(ds);
      const sNum = Number(ds.session_num || ds.sessionNum) || 1;
      const slot = extraSlotsByDay?.get(wd.dayOfWeek)?.[0];
      const baseStart = slot?.startTime || extraStartDefault;
      const baseEnd = slot?.endTime || extraEndDefault;
      const sameDayOverlap = blocks.some(
        (b) => b.classCode === classCode && b.dateStr === dStr && b.startTime === baseStart
      );
      const baseStartMins = parseTimeToMinutes(baseStart, 19 * 60);
      const baseEndMins = parseTimeToMinutes(baseEnd, 20 * 60);
      const startMinutes = sameDayOverlap ? Math.min(22 * 60 + 30, baseStartMins + 30) : baseStartMins;
      const endMinutes = sameDayOverlap
        ? Math.min(23 * 60 + 30, Math.max(startMinutes + 45, baseEndMins + 30))
        : baseEndMins;
      blocks.push({
        id: `${classCode}-${dStr}-extra-B${sNum}`,
        classCode,
        className: cls.name || classCode,
        classItem: cls,
        dateStr: dStr,
        dayOfWeek: wd.dayOfWeek,
        startTime: baseStart,
        endTime: baseEnd,
        startMinutes,
        endMinutes,
        sessionNum: sNum,
        status: 'taught',
        isPreWebStart: false,
        proofImageUrl: ds.proofImageUrl || ds.proof_image_url || undefined,
        recordingUrl: ds.recordingUrl || ds.recording_url || undefined,
      });
    }
  }

  return blocks.sort(
    (a, b) => a.dateStr.localeCompare(b.dateStr) || a.startMinutes - b.startMinutes || a.classCode.localeCompare(b.classCode)
  );
}

export function mergeTeachingAssignmentsIntoBlocks(
  baseBlocks: CalendarSessionBlock[],
  weekDays: VnWeekDay[],
  incoming: KtnTeachingAssignment[] = [],
  outgoing: KtnTeachingAssignment[] = []
): CalendarSessionBlock[] {
  const weekDateSet = new Set(weekDays.map((d) => d.dateStr));
  const outgoingBySlotKey = new Map<string, KtnTeachingAssignment>();
  const outgoingByDateKey = new Map<string, KtnTeachingAssignment>();
  for (const out of outgoing || []) {
    if (!out || out.status === 'cancelled' || out.status === 'rejected') continue;
    const isSubHandoff = out.assignmentType === 'substitute';
    const isNativeTakeover = out.assignmentType === 'native_teacher';
    if (!isSubHandoff && !isNativeTakeover) continue;
    const clsKey = String(out.classCode || '').trim().toUpperCase();
    const normStart = normalizeShiftHHMM(out.startTime);
    if (normStart) {
      outgoingBySlotKey.set(`${clsKey}|${out.sessionDate}|${normStart}`, out);
    } else {
      outgoingByDateKey.set(`${clsKey}|${out.sessionDate}`, out);
    }
  }

  const nextBlocks: CalendarSessionBlock[] = baseBlocks.map((b) => {
    const clsKey = String(b.classCode || '').trim().toUpperCase();
    const normStart = normalizeShiftHHMM(b.startTime);
    const match =
      (normStart ? outgoingBySlotKey.get(`${clsKey}|${b.dateStr}|${normStart}`) : undefined) ||
      outgoingByDateKey.get(`${clsKey}|${b.dateStr}`);
    if (!match) return b;
    return {
      ...b,
      assignmentId: match.id,
      assignmentType: match.assignmentType,
      assignmentStatus: match.status,
      assignedTeacherName: match.assignedTeacherName,
      isHandedOff:
        match.assignmentType === 'substitute'
          ? match.status === 'assigned' || match.status === 'completed'
          : match.status === 'completed' ||
            ((match.status === 'assigned' || match.status === 'pending_approval') &&
              b.status !== 'taught'),
    };
  });

  const existingIds = new Set(nextBlocks.map((b) => b.id));
  for (const inc of incoming || []) {
    if (
      !inc ||
      inc.status === 'cancelled' ||
      inc.status === 'rejected' ||
      inc.status === 'pending_assign' ||
      (inc.assignmentType !== 'substitute' &&
        inc.assignmentType !== 'trial' &&
        inc.assignmentType !== 'native_teacher' &&
        inc.assignmentType !== 'assistant')
    ) {
      continue;
    }
    if (!inc.sessionDate || !weekDateSet.has(inc.sessionDate)) continue;
    const blockId = `assign-${inc.id}`;
    if (existingIds.has(blockId)) continue;

    const dt = new Date(`${inc.sessionDate}T12:00:00Z`);
    const dayOfWeek = Number.isNaN(dt.getTime()) ? 1 : dt.getUTCDay();
    const startTime = inc.startTime || '19:30';
    const endTime = inc.endTime || '20:30';
    const stubClass: KtnClassItem = {
      id: inc.classCode,
      name:
        inc.assignmentType === 'trial'
          ? `Dạy thử: ${inc.trialStudentName || 'Học viên mới'}`
          : inc.className || inc.classCode,
      teacher_code: '',
      teacher_name: inc.assignedTeacherName || '',
      schedule: `${startTime}–${endTime}`,
      active: true,
      total_lessons: 1,
      current_lesson: inc.sessionNum || 1,
      student_count: 1,
    };

    nextBlocks.push({
      id: blockId,
      classCode: inc.classCode,
      className: stubClass.name,
      classItem: stubClass,
      dateStr: inc.sessionDate,
      dayOfWeek,
      startTime,
      endTime,
      startMinutes: parseTimeToMinutes(startTime, 19 * 60),
      endMinutes: parseTimeToMinutes(endTime, 20 * 60),
      sessionNum: inc.sessionNum || 1,
      status: inc.status === 'completed' ? 'taught' : 'scheduled',
      meetingUrl: inc.meetingUrl || undefined,
      meetingUrlSource: inc.meetingUrl ? 'session' : 'none',
      note: inc.notes || inc.requestReason || undefined,
      proofImageUrl: inc.proofImageUrl || undefined,
      recordingUrl: inc.recordingUrl || undefined,
      assignmentId: inc.id,
      assignmentType: inc.assignmentType,
      assignmentStatus: inc.status,
      originalTeacherName: inc.originalTeacherName,
      assignedTeacherName: inc.assignedTeacherName,
      trialStudentName: inc.trialStudentName,
      trialLevelNote: inc.trialLevelNote,
      isHandedOff: false,
    });
  }

  return nextBlocks.sort(
    (a, b) => a.dateStr.localeCompare(b.dateStr) || a.startMinutes - b.startMinutes || a.classCode.localeCompare(b.classCode)
  );
}

/**
 * RBAC scope filter for teacher classes: enforces assignedClasses / classCode / teacher_email
 * so teachers cannot view or manage unassigned classes even if extra classes are returned or passed via URL.
 */
export function filterTeacherAssignedClasses(
  rawClasses: KtnClassItem[],
  user: {
    email?: string | null;
    role?: string | null;
    classCode?: string | null;
    assignedClasses?: string[] | null;
  } | null | undefined,
  isDemoMode: boolean
): KtnClassItem[] {
  const active = (rawClasses || []).filter((c) => c.active !== false);
  if (!user || isDemoMode || user.role === 'admin') return active;
  const emailLower = String(user.email || '').trim().toLowerCase();
  const explicitSet = new Set(
    [...(Array.isArray(user.assignedClasses) ? user.assignedClasses : []), user.classCode || '']
      .map((x) => String(x || '').trim().toUpperCase())
      .filter(Boolean)
  );
  if (explicitSet.size > 0) {
    return active.filter((c) => {
      const cid = String(c.id || '').trim().toUpperCase();
      const cTeacher = String(c.teacher_email || '').trim().toLowerCase();
      return explicitSet.has(cid) || Boolean(emailLower && cTeacher === emailLower);
    });
  }
  if (Array.isArray(user.assignedClasses)) {
    return emailLower
      ? active.filter((c) => String(c.teacher_email || '').trim().toLowerCase() === emailLower)
      : [];
  }
  if (emailLower && active.some((c) => Boolean(c.teacher_email))) {
    return active.filter((c) => String(c.teacher_email || '').trim().toLowerCase() === emailLower);
  }
  return active;
}

/**
 * Generates collision-free next-level class code & display name suggestion
 * when advancing an existing class (e.g. `LO6-N01` -> `LO7-N05` if `N01..N04` are used).
 */
export function suggestNextLevelClassDraft(
  sourceClass: { id: string; name?: string | null; total_lessons?: number | null },
  existingClassCodes: string[] = []
): { newClassCode: string; newClassName: string; totalLessons: number } {
  const sourceId = String(sourceClass?.id || '').trim().toUpperCase();
  const usedSet = new Set(
    (existingClassCodes || []).map((c) => String(c || '').trim().toUpperCase()).filter(Boolean)
  );
  if (sourceId) usedSet.add(sourceId);

  let nextCode = '';
  const levelGroupMatch = sourceId.match(/^([A-Z]+?)(\d+)(-[A-Z]*?)(\d+)$/);
  if (levelGroupMatch) {
    const [, prefix, lvlStr, mid, grpStr] = levelGroupMatch;
    const nextLvl = Number(lvlStr) + 1;
    const width = grpStr.length;
    const directCandidate = `${prefix}${nextLvl}${mid}${grpStr}`;
    if (!usedSet.has(directCandidate)) {
      nextCode = directCandidate;
    } else {
      for (let g = 1; g <= 999; g += 1) {
        const cand = `${prefix}${nextLvl}${mid}${String(g).padStart(width, '0')}`;
        if (!usedSet.has(cand)) {
          nextCode = cand;
          break;
        }
      }
    }
  } else {
    const levelPrefixMatch = sourceId.match(/^([A-Z]+?)(\d+)(-.+)$/);
    if (levelPrefixMatch) {
      const [, prefix, lvlStr, rest] = levelPrefixMatch;
      const nextLvl = Number(lvlStr) + 1;
      const directCandidate = `${prefix}${nextLvl}${rest}`;
      if (!usedSet.has(directCandidate)) {
        nextCode = directCandidate;
      } else {
        for (let g = 2; g <= 999; g += 1) {
          const cand = `${prefix}${nextLvl}-N${String(g).padStart(2, '0')}`;
          if (!usedSet.has(cand)) {
            nextCode = cand;
            break;
          }
        }
      }
    }
  }

  if (!nextCode) {
    const base = sourceId || 'LOP';
    let idx = 2;
    while (usedSet.has(`${base}-K${idx}`) && idx < 999) idx += 1;
    nextCode = `${base}-K${idx}`;
  }

  const rawName = String(sourceClass?.name || sourceId).trim();
  const cleanOldKg = rawName
    .replace(/\s*(?:_|\(|\·|-)?\s*KG\s*\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\)?/gi, '')
    .trim();
  const bumpedName = cleanOldKg.replace(
    /(L[ỘO]\s*|HSK\s*|YCT\s*)(\d+)/gi,
    (_m, label: string, nStr: string) => `${label}${Number(nStr) + 1}`
  );
  const newClassName =
    bumpedName && bumpedName !== cleanOldKg
      ? bumpedName
      : cleanOldKg
        ? `${cleanOldKg} (${nextCode})`
        : nextCode;

  const totalLessons =
    typeof sourceClass?.total_lessons === 'number' &&
    Number.isFinite(sourceClass.total_lessons) &&
    sourceClass.total_lessons >= 1
      ? Math.floor(sourceClass.total_lessons)
      : 25;

  return { newClassCode: nextCode, newClassName, totalLessons };
}

/** First month of official web-based teacher payroll. Prior months (e.g. Nov 2026) were settled on Excel. */
export const OFFICIAL_WEB_PAYROLL_START_MONTH = '2026-12';

export function isPreWebPracticeMonth(ymd?: string | null): boolean {
  const clean = String(ymd || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false;
  return clean.slice(0, 7) < OFFICIAL_WEB_PAYROLL_START_MONTH;
}

export function isPastMonthSessionLockedForRole(params: {
  sessionDate?: string | null;
  vnTodayStr: string;
  role?: string | null;
  action: 'cleanup_or_edit' | 'confirm_new';
}): boolean {
  if (params.role === 'admin') return false;
  const clean = String(params.sessionDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false;
  const todayMonth = String(params.vnTodayStr || '').trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(todayMonth)) return false;
  if (clean.slice(0, 7) >= todayMonth) return false;
  if (params.action === 'cleanup_or_edit' && isPreWebPracticeMonth(clean)) {
    return false;
  }
  return true;
}

export const SUBSTITUTE_WORKSPACE_RETENTION_DAYS = 3;

export function getSubstituteWorkspaceCutoffYmd(
  vnTodayStr: string,
  retentionDays: number = SUBSTITUTE_WORKSPACE_RETENTION_DAYS
): string {
  const clean = String(vnTodayStr || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return '';
  const dt = new Date(`${clean}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return '';
  dt.setUTCDate(dt.getUTCDate() - Math.max(0, Math.floor(retentionDays)));
  return dt.toISOString().slice(0, 10);
}

export function isSubstituteAssignmentActiveInWorkspace(
  inc: {
    assignmentType?: string | null;
    type?: string | null;
    status?: string | null;
    classCode?: string | null;
    sessionDate?: string | null;
  } | null | undefined,
  vnTodayStr: string
): boolean {
  if (!inc) return false;
  const kind = String(inc.assignmentType || inc.type || '').trim().toLowerCase();
  if (kind === 'trial') return false;
  const st = String(inc.status || '').trim().toLowerCase();
  if (st === 'cancelled' || st === 'rejected' || st === 'pending' || st === 'pending_assign') {
    return false;
  }
  const cc = String(inc.classCode || '').trim().toUpperCase();
  if (!cc) return false;
  const sDate = String(inc.sessionDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sDate)) return false;
  const cutoffYmd = getSubstituteWorkspaceCutoffYmd(vnTodayStr);
  if (!cutoffYmd) return false;
  return sDate >= cutoffYmd;
}

export function sortActiveSubstituteSessions<
  T extends {
    status?: string | null;
    sessionDate?: string | null;
    startTime?: string | null;
  },
>(list: readonly T[], vnTodayStr: string): T[] {
  return [...list].sort((a, b) => {
    const aDone = String(a.status || '').trim().toLowerCase() === 'completed';
    const bDone = String(b.status || '').trim().toLowerCase() === 'completed';
    if (aDone !== bDone) return aDone ? 1 : -1;

    const aDate = String(a.sessionDate || '').trim().slice(0, 10);
    const bDate = String(b.sessionDate || '').trim().slice(0, 10);
    const aUpcoming = aDate >= vnTodayStr;
    const bUpcoming = bDate >= vnTodayStr;
    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;

    if (aUpcoming) {
      return (
        aDate.localeCompare(bDate) ||
        String(a.startTime || '').localeCompare(String(b.startTime || ''))
      );
    }
    return (
      bDate.localeCompare(aDate) ||
      String(b.startTime || '').localeCompare(String(a.startTime || ''))
    );
  });
}

export function groupActiveSubstituteEntriesByClass<
  T extends {
    assignmentType?: string | null;
    type?: string | null;
    status?: string | null;
    classCode?: string | null;
    sessionDate?: string | null;
    startTime?: string | null;
  },
>(incoming: T[], primaryClassIds: Set<string>, vnTodayStr: string): Map<string, T[]> {
  const result = new Map<string, T[]>();
  if (!Array.isArray(incoming) || incoming.length === 0) return result;
  const rawByClass = new Map<string, T[]>();
  for (const inc of incoming) {
    if (!isSubstituteAssignmentActiveInWorkspace(inc, vnTodayStr)) continue;
    const cc = String(inc.classCode || '').trim().toUpperCase();
    if (!cc || primaryClassIds.has(cc)) continue;
    const arr = rawByClass.get(cc);
    if (arr) arr.push(inc);
    else rawByClass.set(cc, [inc]);
  }
  for (const [cc, list] of rawByClass.entries()) {
    result.set(cc, sortActiveSubstituteSessions(list, vnTodayStr));
  }
  return result;
}

export function selectActiveSubstituteEntriesByClass<
  T extends {
    assignmentType?: string | null;
    type?: string | null;
    status?: string | null;
    classCode?: string | null;
    sessionDate?: string | null;
    startTime?: string | null;
  },
>(incoming: T[], primaryClassIds: Set<string>, vnTodayStr: string): T[] {
  const grouped = groupActiveSubstituteEntriesByClass(incoming, primaryClassIds, vnTodayStr);
  const picked: T[] = [];
  for (const list of grouped.values()) {
    if (list.length > 0) picked.push(list[0]);
  }
  return picked;
}
