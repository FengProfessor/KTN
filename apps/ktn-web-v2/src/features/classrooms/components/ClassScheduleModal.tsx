import React, { useState, useMemo, useEffect } from 'react';
import {
  Calendar,
  CalendarClock,
  Plus,
  Trash2,
  X,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Video,
  History,
  Lock,
} from 'lucide-react';
import { CalendarDatePicker, formatYmdToVnDisplay } from '@/components/ui/CalendarDatePicker';
import {
  ScrollTimePicker,
  computeDurationMinutes,
  shiftTimeByMinutes,
} from '@/components/ui/ScrollTimePicker';
import type {
  ClassScheduleConfig,
  ClassScheduleException,
  CustomClassSession,
  KtnClassItem,
  KtnStudentRecord,
  KtnTeacherRecord,
} from '@/types/ktn.types';
import { SearchableTeacherCombobox } from './SearchableTeacherCombobox';
import { ParentMeetingMilestonesInput } from '@/features/parent-meetings/ParentMeetingMilestonesInput';
import {
  buildDefaultDraftForClass,
  type ParentMeetingDraftInput,
  type ParentMeetingSettings,
} from '@/features/parent-meetings/parentMeetingUtils';
import { findScheduleOverlaps } from '@/features/admin/utils/opsInputGuards';
import { getServerNowMs } from '@/services/api/ktnApiClient';
import { sanitizeMeetingUrl } from '@/lib/utils';
import { useI18n, trStatic, type AppLanguage } from '@/i18n';

function getDayOptions(lang: AppLanguage) {
  return [
    { value: 1, label: trStatic('Thứ 2', 'Monday', lang), short: trStatic('T2', 'Mon', lang) },
    { value: 2, label: trStatic('Thứ 3', 'Tuesday', lang), short: trStatic('T3', 'Tue', lang) },
    { value: 3, label: trStatic('Thứ 4', 'Wednesday', lang), short: trStatic('T4', 'Wed', lang) },
    { value: 4, label: trStatic('Thứ 5', 'Thursday', lang), short: trStatic('T5', 'Thu', lang) },
    { value: 5, label: trStatic('Thứ 6', 'Friday', lang), short: trStatic('T6', 'Fri', lang) },
    { value: 6, label: trStatic('Thứ 7', 'Saturday', lang), short: trStatic('T7', 'Sat', lang) },
    { value: 0, label: trStatic('Chủ nhật', 'Sunday', lang), short: trStatic('CN', 'Sun', lang) },
  ] as const;
}

const DAY_SORT_ORDER: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 0: 7 };
const EMPTY_TEACHERS: KtnTeacherRecord[] = [];
const EMPTY_CLASSES: KtnClassItem[] = [];
const EMPTY_STUDENTS: KtnStudentRecord[] = [];

function getExceptionTypeLabels(lang: AppLanguage): Record<ClassScheduleException['type'], string> {
  return {
    rescheduled: trStatic('Đổi giờ / Đổi buổi', 'Rescheduled', lang),
    postponed: trStatic('Hoãn buổi học', 'Postponed', lang),
    holiday: trStatic('Nghỉ lễ', 'Holiday', lang),
    cancelled: trStatic('Hủy buổi học', 'Cancelled', lang),
  };
}

function getTodayVnStr(): string {
  const vnNow = new Date(getServerNowMs() + 7 * 3600 * 1000);
  const y = vnNow.getUTCFullYear();
  const m = String(vnNow.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnNow.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getIsoDayFromDateStr(dateStr: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return 1;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCDay();
}

export function normalizeClassCodeInput(raw: string, trimDashes = true): string {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D')
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '')
    .replace(/-+/g, '-');
  return trimDashes ? cleaned.replace(/^-+|-+$/g, '') : cleaned.replace(/^-+/, '');
}

function formatDayLabelByLang(isoDay: number, lang: AppLanguage): string {
  return (
    getDayOptions(lang).find((d) => d.value === isoDay)?.label ||
    trStatic(`Thứ ${isoDay + 1}`, `Day ${isoDay + 1}`, lang)
  );
}

interface WeeklySessionRow {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

const VN_WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
const MAX_WEEKLY_SESSIONS = 14;

interface WeeklySlotEntry {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

function parseHHMMToMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mins = Number(m[2]);
  if (h < 0 || h > 23 || mins < 0 || mins > 59) return null;
  return h * 60 + mins;
}

function sortWeeklySlots<T extends { dayOfWeek: number; startTime: string; endTime: string }>(
  list: T[]
): T[] {
  return [...list].sort(
    (a, b) =>
      (DAY_SORT_ORDER[a.dayOfWeek] || 9) - (DAY_SORT_ORDER[b.dayOfWeek] || 9) ||
      String(a.startTime || '').localeCompare(String(b.startTime || '')) ||
      String(a.endTime || '').localeCompare(String(b.endTime || ''))
  );
}

function normalizeIncomingSlotArray(
  raw: ClassScheduleConfig['scheduleSlots'],
  fallbackStart: string,
  fallbackEnd: string
): WeeklySlotEntry[] {
  const out: WeeklySlotEntry[] = [];
  const seen = new Set<string>();
  const push = (dowRaw: unknown, sl?: { startTime?: string; endTime?: string }) => {
    const dow = Number(dowRaw);
    if (!Number.isInteger(dow) || dow < 0 || dow > 6 || !sl?.startTime) return;
    const st = String(sl.startTime);
    const et = String(sl.endTime || fallbackEnd || '20:30');
    const key = `${dow}|${st}|${et}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ dayOfWeek: dow, startTime: st, endTime: et });
  };
  if (Array.isArray(raw)) {
    for (const sl of raw) {
      push(sl?.dayOfWeek, sl);
    }
  } else if (raw && typeof raw === 'object') {
    for (const [key, val] of Object.entries(
      raw as Record<string, { startTime?: string; endTime?: string; dayOfWeek?: number }>
    )) {
      push(val?.dayOfWeek ?? key, val);
    }
  }
  if (out.length === 0 && fallbackStart && fallbackEnd) {
    return out;
  }
  return sortWeeklySlots(out);
}

function findSameDaySlotOverlap(rows: WeeklySessionRow[]): {
  dayOfWeek: number;
  first: WeeklySessionRow;
  second: WeeklySessionRow;
  firstIdx: number;
  secondIdx: number;
} | null {
  const byDay = new Map<number, Array<{ row: WeeklySessionRow; idx: number; sMin: number; eMin: number }>>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!Number.isInteger(r.dayOfWeek) || r.dayOfWeek < 0 || r.dayOfWeek > 6) continue;
    const sMin = parseHHMMToMinutes(r.startTime);
    const eMin = parseHHMMToMinutes(r.endTime);
    if (sMin === null || eMin === null || eMin <= sMin) continue;
    const list = byDay.get(r.dayOfWeek) || [];
    list.push({ row: r, idx: i, sMin, eMin });
    byDay.set(r.dayOfWeek, list);
  }
  for (const [dayOfWeek, list] of byDay.entries()) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.sMin - b.sMin || a.eMin - b.eMin);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const curr = list[i];
      if (prev.eMin > curr.sMin) {
        return {
          dayOfWeek,
          first: prev.row,
          second: curr.row,
          firstIdx: prev.idx,
          secondIdx: curr.idx,
        };
      }
    }
  }
  return null;
}

function pickSmartNextWeekday(usedDays: number[]): number {
  const validUsed = usedDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (validUsed.length === 0) return 1;
  const usedSet = new Set(validUsed);
  const preferredPairs: Record<number, number> = {
    1: 4,
    2: 5,
    3: 6,
    4: 0,
    5: 1,
    6: 2,
    0: 3,
  };
  const paired = preferredPairs[validUsed[validUsed.length - 1]];
  if (paired !== undefined && !usedSet.has(paired)) {
    return paired;
  }
  const firstUnused = VN_WEEKDAY_ORDER.find((d) => !usedSet.has(d));
  return firstUnused !== undefined ? firstUnused : -1;
}

function formatDayShortByLang(isoDay: number, lang: AppLanguage): string {
  return (
    getDayOptions(lang).find((d) => d.value === isoDay)?.short ||
    formatDayLabelByLang(isoDay, lang)
  );
}

function formatWeeklyScheduleSummary(
  code: string,
  days: number[],
  slots: WeeklySlotEntry[],
  fallbackStart: string,
  fallbackEnd: string,
  lang: AppLanguage,
  tr: (vi: string, en: string) => string
): string {
  const slotsByDay = new Map<number, WeeklySlotEntry[]>();
  for (const sl of slots) {
    if (!Number.isInteger(sl.dayOfWeek) || sl.dayOfWeek < 0 || sl.dayOfWeek > 6 || !sl.startTime) continue;
    const list = slotsByDay.get(sl.dayOfWeek) || [];
    list.push(sl);
    slotsByDay.set(sl.dayOfWeek, list);
  }
  for (const list of slotsByDay.values()) {
    list.sort((a, b) => a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime));
  }
  const mergedDays = Array.from(
    new Set([...days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6), ...Array.from(slotsByDay.keys())])
  ).sort((a, b) => (DAY_SORT_ORDER[a] || 9) - (DAY_SORT_ORDER[b] || 9));
  if (mergedDays.length === 0) {
    return tr(
      `Lớp ${code} — Chưa chọn đủ Thứ và Giờ học`,
      `Class ${code} — Select days & class times`
    );
  }
  const resolvedByDay = mergedDays.map((d) => {
    const list = slotsByDay.get(d);
    const daySlots =
      list && list.length > 0
        ? list
        : fallbackStart && fallbackEnd
          ? [{ dayOfWeek: d, startTime: fallbackStart, endTime: fallbackEnd }]
          : [];
    return { day: d, daySlots };
  });
  const hasMultiShiftDay = resolvedByDay.some((r) => r.daySlots.length > 1);
  if (hasMultiShiftDay) {
    if (resolvedByDay.length === 1) {
      const r = resolvedByDay[0];
      const ranges = r.daySlots.map((s) => `${s.startTime}–${s.endTime}`).join(', ');
      return tr(
        `Lớp ${code} — ${formatDayLabelByLang(r.day, lang)} (${ranges})`,
        `Class ${code} — ${formatDayLabelByLang(r.day, lang)} (${ranges})`
      );
    }
    const parts = resolvedByDay
      .map((r) => {
        const ranges =
          r.daySlots.length > 0
            ? r.daySlots.map((s) => `${s.startTime}–${s.endTime}`).join(', ')
            : tr('chưa đặt giờ', 'unset');
        return `${formatDayShortByLang(r.day, lang)} (${ranges})`;
      })
      .join(' · ');
    return tr(`Lớp ${code} — ${parts}`, `Class ${code} — ${parts}`);
  }
  const resolved = resolvedByDay.map((r) => {
    const sl = r.daySlots[0];
    const st = sl?.startTime || fallbackStart;
    const et = sl?.endTime || fallbackEnd;
    return { day: r.day, st, et, range: st && et ? `${st}–${et}` : '' };
  });
  const distinctRanges = new Set(resolved.map((r) => r.range).filter(Boolean));
  if (distinctRanges.size > 1) {
    const parts = resolved
      .map((r) => `${formatDayShortByLang(r.day, lang)} (${r.range || tr('chưa đặt giờ', 'unset')})`)
      .join(' · ');
    return tr(`Lớp ${code} — ${parts}`, `Class ${code} — ${parts}`);
  }
  const singleRange = Array.from(distinctRanges)[0] || '';
  if (!singleRange) {
    return tr(
      `Lớp ${code} — Chưa chọn đủ Thứ và Giờ học`,
      `Class ${code} — Select days & class times`
    );
  }
  const dayStr = mergedDays.map((d) => formatDayLabelByLang(d, lang)).join(' & ');
  return tr(`Lớp ${code} — ${dayStr} — ${singleRange}`, `Class ${code} — ${dayStr} — ${singleRange}`);
}

export interface ClassScheduleModalProps {
  open: boolean;
  mode: 'create_class' | 'edit_schedule';
  role: 'admin' | 'teacher';
  classItem?: KtnClassItem | null;
  teachers?: KtnTeacherRecord[];
  allClasses?: KtnClassItem[];
  allStudents?: KtnStudentRecord[];
  isSubmitting?: boolean;
  parentMeetingSettings?: ParentMeetingSettings | null;
  initialParentMeetingConfig?: ParentMeetingDraftInput | null;
  onClose: () => void;
  onSaveClassAndSchedule: (payload: {
    isCreateClass: boolean;
    originalClassCode?: string;
    clientRequestId?: string;
    classCode: string;
    className: string;
    teacherCode?: string;
    teacherEmail?: string;
    totalLessons?: number;
    parentMeetingConfig?: ParentMeetingDraftInput & { touched: boolean };
    schedulePayload: {
      classCode: string;
      daysOfWeek: number[];
      startTime: string;
      endTime: string;
      scheduleSlots?: ClassScheduleConfig['scheduleSlots'];
      timezone: string;
      effectiveFrom: string;
      effectiveUntil: string | null;
      mode: 'weekly' | 'custom_sessions';
      scheduleMode?: 'weekly' | 'custom_sessions';
      customSessions: CustomClassSession[];
      exceptions: ClassScheduleException[];
      meetingUrl: string;
      status: 'confirmed' | 'unconfirmed' | 'paused';
      notifyMembers: boolean;
      teacherWeeklyUpdate?: boolean;
      resetTeacherWeeklyLock?: boolean;
    };
  }) => Promise<void>;
}

export const ClassScheduleModal: React.FC<ClassScheduleModalProps> = ({
  open,
  mode,
  role,
  classItem,
  teachers = EMPTY_TEACHERS,
  allClasses = EMPTY_CLASSES,
  allStudents = EMPTY_STUDENTS,
  isSubmitting = false,
  parentMeetingSettings = null,
  initialParentMeetingConfig = null,
  onClose,
  onSaveClassAndSchedule,
}) => {
  const { lang, tr } = useI18n();
  const dayOptions = useMemo(() => getDayOptions(lang), [lang]);
  const exceptionTypeLabels = useMemo(() => getExceptionTypeLabels(lang), [lang]);
  const todayStr = useMemo(() => getTodayVnStr(), []);
  const isAdmin = role === 'admin';
  const isCreateMode = mode === 'create_class' && isAdmin;

  // Idempotency seed per modal open session
  const [clientRequestIdSeed, setClientRequestIdSeed] = useState<string>(
    () => `CLS-REQ-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  // Class identity fields (for create_class or admin editing teacher)
  const [classCode, setClassCode] = useState('');
  const [className, setClassName] = useState('');
  const [selectedTeacherEmail, setSelectedTeacherEmail] = useState('');
  const [totalLessons, setTotalLessons] = useState<number>(25);
  const [pmDraft, setPmDraft] = useState<ParentMeetingDraftInput>(() =>
    buildDefaultDraftForClass({ id: '', name: '' }, parentMeetingSettings)
  );
  const [pmTouched, setPmTouched] = useState<boolean>(false);

  // Schedule fields — NEVER pre-fill fake "19:30 Thứ 3 & Thứ 6" for unconfirmed classes!
  const [scheduleMode, setScheduleMode] = useState<'weekly' | 'custom_sessions'>('weekly');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([]);
  const [startTime, setStartTime] = useState<string>('');
  const [endTime, setEndTime] = useState<string>('');
  const [scheduleSlots, setScheduleSlots] = useState<WeeklySlotEntry[]>([]);
  const [timezone] = useState<string>('Asia/Ho_Chi_Minh');
  const [effectiveFrom, setEffectiveFrom] = useState<string>(todayStr);
  const [effectiveUntil, setEffectiveUntil] = useState<string>('');
  const [meetingUrl, setMeetingUrl] = useState<string>('');
  const [status, setStatus] = useState<'confirmed' | 'unconfirmed' | 'paused'>('confirmed');
  const [statusManuallyChanged, setStatusManuallyChanged] = useState<boolean>(false);
  const [notifyMembers, setNotifyMembers] = useState<boolean>(true);

  // Custom sessions (when scheduleMode === 'custom_sessions' or extra sessions in weekly mode)
  const [customSessions, setCustomSessions] = useState<CustomClassSession[]>([]);
  const [newExtraDate, setNewExtraDate] = useState<string>(todayStr);
  const [newExtraStartTime, setNewExtraStartTime] = useState<string>('19:30');
  const [newExtraEndTime, setNewExtraEndTime] = useState<string>('20:30');
  const [newExtraTitle, setNewExtraTitle] = useState<string>('');

  // Flexible weekly editor state (shared by Teacher & Admin)
  const [activeTab, setActiveTab] = useState<'weekly' | 'single'>('weekly');
  const [weeklyRows, setWeeklyRows] = useState<WeeklySessionRow[]>([]);
  const [weeklyDirty, setWeeklyDirty] = useState<boolean>(false);
  const [pendingWeeklyLockConfirm, setPendingWeeklyLockConfirm] = useState<boolean>(false);
  const [adminUnlockRequested, setAdminUnlockRequested] = useState<boolean>(false);
  const isTeacherWeeklyLocked = false;

  // Exceptions (rescheduled / postponed / holiday / cancelled)
  const [exceptions, setExceptions] = useState<ClassScheduleException[]>([]);
  const [newExcDate, setNewExcDate] = useState<string>(todayStr);
  const [newExcOriginalStartTime, setNewExcOriginalStartTime] = useState<string>('');
  const [newExcType, setNewExcType] = useState<ClassScheduleException['type']>(
    role === 'teacher' ? 'rescheduled' : 'postponed'
  );
  const [newExcStartTime, setNewExcStartTime] = useState<string>('19:30');
  const [newExcEndTime, setNewExcEndTime] = useState<string>('20:30');
  const [newExcNewDate, setNewExcNewDate] = useState<string>('');
  const [newExcNote, setNewExcNote] = useState<string>('');

  const [formError, setFormError] = useState<string>('');
  const [datePickerOpen, setDatePickerOpen] = useState<boolean>(false);
  const defaultDurationMins = useMemo(
    () => computeDurationMinutes(startTime, endTime, 60),
    [startTime, endTime]
  );

  const selectableTeachers = useMemo(() => {
    const currentEmailNorm = (selectedTeacherEmail || classItem?.teacher_email || '')
      .trim()
      .toLowerCase();
    return teachers.filter((t) => {
      if ((t.email || '').trim().toLowerCase() === currentEmailNorm && currentEmailNorm) {
        return true;
      }
      if (t.active === false) return false;
      const st = String(t.status || '').toLowerCase();
      if (st === 'locked' || st === 'suspended' || st === 'inactive') return false;
      return true;
    });
  }, [teachers, selectedTeacherEmail, classItem?.teacher_email]);

  useEffect(() => {
    if (!open) {
      setDatePickerOpen(false);
      return;
    }
    setFormError('');
    setStatusManuallyChanged(false);
    setActiveTab('weekly');
    setWeeklyDirty(false);
    setPendingWeeklyLockConfirm(false);
    setAdminUnlockRequested(false);
    setClientRequestIdSeed(
      `CLS-REQ-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    );

    if (isCreateMode || !classItem) {
      setClassCode('');
      setClassName('');
      setSelectedTeacherEmail('');
      setTotalLessons(25);
      setPmTouched(false);
      setPmDraft(buildDefaultDraftForClass({ id: '', name: '' }, parentMeetingSettings));
      setScheduleMode('weekly');
      setDaysOfWeek([]);
      setStartTime('');
      setEndTime('');
      setScheduleSlots([]);
      setEffectiveFrom(todayStr);
      setEffectiveUntil('');
      setMeetingUrl('');
      setStatus('unconfirmed');
      setCustomSessions([]);
      setExceptions([]);
      setNewExcOriginalStartTime('');
      setWeeklyRows([{ id: 'wrow-init-0', dayOfWeek: -1, startTime: '19:30', endTime: '20:30' }]);
      return;
    }

    setClassCode(classItem.id || '');
    setClassName(classItem.name || tr(`Lớp ${classItem.id}`, `Class ${classItem.id}`));
    setSelectedTeacherEmail(classItem.teacher_email || '');
    setTotalLessons(Number(classItem.total_lessons) || 25);
    setPmTouched(false);
    setPmDraft(
      initialParentMeetingConfig
        ? {
            enabled: Boolean(initialParentMeetingConfig.enabled),
            milestones: [...initialParentMeetingConfig.milestones],
            repeatEvery: initialParentMeetingConfig.repeatEvery ?? null,
            repeatOffset: initialParentMeetingConfig.repeatOffset ?? null,
            ruleKey: initialParentMeetingConfig.ruleKey,
          }
        : buildDefaultDraftForClass(
            { id: classItem.id || '', name: classItem.name || '' },
            parentMeetingSettings
          )
    );

    const cfg: ClassScheduleConfig | null | undefined = classItem.scheduleConfig;
    const defaultStart = cfg?.startTime || '19:30';
    const defaultEnd = cfg?.endTime || '20:30';
    setNewExcDate(todayStr);
    setNewExcOriginalStartTime('');
    setNewExcType(!isAdmin ? 'rescheduled' : 'postponed');
    setNewExcStartTime(defaultStart);
    setNewExcEndTime(defaultEnd);
    setNewExcNewDate('');
    setNewExcNote('');
    setNewExtraDate(todayStr);
    setNewExtraStartTime(defaultStart);
    setNewExtraEndTime(defaultEnd);
    setNewExtraTitle('');
    if (cfg && (cfg.status === 'confirmed' || cfg.daysOfWeek?.length || cfg.customSessions?.length)) {
      const savedMode =
        cfg.scheduleMode === 'custom_sessions' || cfg.mode === 'custom_sessions'
          ? 'custom_sessions'
          : 'weekly';
      setScheduleMode(savedMode);
      setDaysOfWeek(Array.isArray(cfg.daysOfWeek) ? cfg.daysOfWeek : []);
      setStartTime(cfg.startTime || '');
      setEndTime(cfg.endTime || '');
      const normalizedIncoming = normalizeIncomingSlotArray(
        cfg.scheduleSlots,
        cfg.startTime || '19:30',
        cfg.endTime || '20:30'
      );
      setScheduleSlots(normalizedIncoming);
      setEffectiveFrom(cfg.effectiveFrom || todayStr);
      setEffectiveUntil(cfg.effectiveUntil || '');
      setMeetingUrl(sanitizeMeetingUrl(cfg.meetingUrl || ''));
      setStatus(cfg.status || 'confirmed');
      setCustomSessions(Array.isArray(cfg.customSessions) ? cfg.customSessions : []);
      setExceptions(Array.isArray(cfg.exceptions) ? cfg.exceptions : []);

      const slotDaysSet = new Set(normalizedIncoming.map((sl) => sl.dayOfWeek));
      const fallbackDays = (Array.isArray(cfg.daysOfWeek) ? cfg.daysOfWeek.map(Number) : []).filter(
        (d) => Number.isInteger(d) && d >= 0 && d <= 6 && !slotDaysSet.has(d)
      );
      const initialSlotRows: WeeklySlotEntry[] = sortWeeklySlots([
        ...normalizedIncoming,
        ...Array.from(new Set(fallbackDays)).map((d) => ({
          dayOfWeek: d,
          startTime: cfg.startTime || '19:30',
          endTime: cfg.endTime || '20:30',
        })),
      ]);
      if (savedMode === 'weekly' && initialSlotRows.length > 0) {
        setWeeklyRows(
          initialSlotRows.map((sl, idx) => ({
            id: `wrow-init-${sl.dayOfWeek}-${idx}`,
            dayOfWeek: sl.dayOfWeek,
            startTime: sl.startTime,
            endTime: sl.endTime,
          }))
        );
      } else {
        setWeeklyRows([
          {
            id: 'wrow-init-0',
            dayOfWeek: -1,
            startTime: cfg.startTime || '19:30',
            endTime: cfg.endTime || '20:30',
          },
        ]);
      }
    } else {
      // Do NOT auto-populate fake defaults when class has no official schedule
      setScheduleMode('weekly');
      setDaysOfWeek([]);
      setStartTime('');
      setEndTime('');
      setScheduleSlots([]);
      setEffectiveFrom(todayStr);
      setEffectiveUntil('');
      setMeetingUrl('');
      setStatus(
        cfg?.status === 'paused' || classItem.scheduleStatus === 'paused'
          ? 'paused'
          : 'unconfirmed'
      );
      setCustomSessions([]);
      setExceptions([]);
      setWeeklyRows([{ id: 'wrow-init-0', dayOfWeek: -1, startTime: '19:30', endTime: '20:30' }]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isCreateMode, classItem?.id, classItem?.teacher_email, classItem?.scheduleConfig?.updatedAt, todayStr]);

  useEffect(() => {
    if (!open || !isCreateMode || pmTouched) return;
    setPmDraft(
      buildDefaultDraftForClass(
        { id: classCode, name: className },
        parentMeetingSettings
      )
    );
  }, [open, isCreateMode, pmTouched, classCode, className, parentMeetingSettings]);

  const handleApplyLegacySuggestion = () => {
    const sug = classItem?.suggestedFromLegacyText;
    if (!sug) return;
    const sugStart = sug.startTime || '19:30';
    const sugEnd = sug.endTime || '20:30';
    if (Array.isArray(sug.daysOfWeek) && sug.daysOfWeek.length > 0) {
      setDaysOfWeek(sug.daysOfWeek);
      const sortedSugDays = [...sug.daysOfWeek].sort(
        (a, b) => (DAY_SORT_ORDER[a] || 9) - (DAY_SORT_ORDER[b] || 9)
      );
      setWeeklyRows(
        sortedSugDays.map((d, idx) => ({
          id: `wrow-legacy-${d}-${idx}`,
          dayOfWeek: d,
          startTime: sugStart,
          endTime: sugEnd,
        }))
      );
      setWeeklyDirty(true);
      setPendingWeeklyLockConfirm(false);
    }
    if (sug.startTime) setStartTime(sug.startTime);
    if (sug.endTime) setEndTime(sug.endTime);
    setScheduleMode('weekly');
    setStatus('confirmed');
    setFormError('');
  };

  const handleAddWeeklyRow = () => {
    if (weeklyRows.length >= MAX_WEEKLY_SESSIONS) return;
    const usedDays = weeklyRows
      .map((r) => r.dayOfWeek)
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    const smartDay = pickSmartNextWeekday(usedDays);
    const lastRow = weeklyRows[weeklyRows.length - 1];
    const nextDay =
      smartDay >= 0
        ? smartDay
        : lastRow && lastRow.dayOfWeek >= 0
          ? lastRow.dayOfWeek
          : 1;
    let nextStart = lastRow?.startTime || startTime || '19:30';
    let nextEnd = lastRow?.endTime || endTime || '20:30';
    if (smartDay < 0 && lastRow) {
      const dur = computeDurationMinutes(lastRow.startTime, lastRow.endTime, defaultDurationMins);
      const lastEndMin = parseHHMMToMinutes(lastRow.endTime);
      if (lastEndMin !== null && lastEndMin + dur <= 23 * 60 + 59) {
        nextStart = lastRow.endTime;
        nextEnd = shiftTimeByMinutes(nextStart, dur);
      }
    }
    setWeeklyRows((prev) => [
      ...prev,
      {
        id: `wrow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dayOfWeek: nextDay,
        startTime: nextStart,
        endTime: nextEnd,
      },
    ]);
    if (isAdmin && !statusManuallyChanged && nextDay >= 0) {
      setStatus('confirmed');
    }
    setWeeklyDirty(true);
    setPendingWeeklyLockConfirm(false);
    setFormError('');
  };

  const handleUpdateWeeklyRowDay = (rowId: string, nextDay: number) => {
    const nextRows = weeklyRows.map((row) => {
      if (row.id !== rowId) return row;
      let nextStart = row.startTime || startTime || '19:30';
      let nextEnd = row.endTime || endTime || '20:30';
      if (Number.isInteger(nextDay) && nextDay >= 0 && nextDay <= 6) {
        const othersOnDay = weeklyRows.filter(
          (other) => other.id !== rowId && other.dayOfWeek === nextDay
        );
        const curS = parseHHMMToMinutes(nextStart);
        const curE = parseHHMMToMinutes(nextEnd);
        const overlapsExisting =
          curS !== null &&
          curE !== null &&
          curE > curS &&
          othersOnDay.some((other) => {
            const os = parseHHMMToMinutes(other.startTime);
            const oe = parseHHMMToMinutes(other.endTime);
            return os !== null && oe !== null && oe > os && curS < oe && os < curE;
          });
        if (overlapsExisting && othersOnDay.length > 0) {
          const dur = computeDurationMinutes(nextStart, nextEnd, defaultDurationMins);
          const validEnds = othersOnDay
            .map((o) => ({ endStr: o.endTime, endMin: parseHHMMToMinutes(o.endTime) }))
            .filter((x): x is { endStr: string; endMin: number } => x.endMin !== null)
            .sort((a, b) => b.endMin - a.endMin);
          if (validEnds.length > 0) {
            const candStartMin = validEnds[0].endMin;
            const candEndMin = candStartMin + dur;
            if (candEndMin <= 23 * 60 + 59 && candEndMin > candStartMin) {
              const candStart = validEnds[0].endStr;
              const candEnd = shiftTimeByMinutes(candStart, dur);
              const stillOverlaps = othersOnDay.some((other) => {
                const os = parseHHMMToMinutes(other.startTime);
                const oe = parseHHMMToMinutes(other.endTime);
                return os !== null && oe !== null && oe > os && candStartMin < oe && os < candEndMin;
              });
              if (!stillOverlaps) {
                nextStart = candStart;
                nextEnd = candEnd;
              }
            }
          }
        }
      }
      return {
        ...row,
        dayOfWeek: nextDay,
        startTime: nextStart,
        endTime: nextEnd,
      };
    });
    setWeeklyRows(nextRows);
    if (isAdmin && !statusManuallyChanged) {
      const hasAnyDay = nextRows.some((r) => Number.isInteger(r.dayOfWeek) && r.dayOfWeek >= 0 && r.dayOfWeek <= 6);
      setStatus(hasAnyDay ? 'confirmed' : 'unconfirmed');
    }
    setWeeklyDirty(true);
    setPendingWeeklyLockConfirm(false);
    setFormError('');
  };

  const handleUpdateWeeklyRowStart = (rowId: string, nextStart: string) => {
    setWeeklyRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const rowDur = computeDurationMinutes(row.startTime, row.endTime, defaultDurationMins);
        return {
          ...row,
          startTime: nextStart,
          endTime: /^\d{2}:\d{2}$/.test(nextStart)
            ? shiftTimeByMinutes(nextStart, rowDur)
            : row.endTime,
        };
      })
    );
    setWeeklyDirty(true);
    setPendingWeeklyLockConfirm(false);
    setFormError('');
  };

  const handleUpdateWeeklyRowEnd = (rowId: string, nextEnd: string) => {
    setWeeklyRows((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, endTime: nextEnd } : row))
    );
    setWeeklyDirty(true);
    setPendingWeeklyLockConfirm(false);
    setFormError('');
  };

  const handleRemoveWeeklyRow = (rowId: string) => {
    if (weeklyRows.length <= 1) return;
    const nextRows = weeklyRows.filter((row) => row.id !== rowId);
    setWeeklyRows(nextRows);
    if (isAdmin && !statusManuallyChanged) {
      const hasAnyDay = nextRows.some((r) => Number.isInteger(r.dayOfWeek) && r.dayOfWeek >= 0 && r.dayOfWeek <= 6);
      if (!hasAnyDay) setStatus('unconfirmed');
    }
    setWeeklyDirty(true);
    setPendingWeeklyLockConfirm(false);
    setFormError('');
  };

  const handleAddCustomSession = () => {
    setCustomSessions((prev) => [
      ...prev,
      {
        date: todayStr,
        startTime: startTime || '19:30',
        endTime: endTime || '20:30',
        title: tr(`Buổi học ${prev.length + 1}`, `Session ${prev.length + 1}`),
      },
    ]);
    if (isCreateMode && !statusManuallyChanged) {
      setStatus('confirmed');
    }
  };

  const handleAddExtraSession = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newExtraDate)) {
      setFormError(tr('Vui lòng chọn ngày hợp lệ cho buổi học lẻ.', 'Please choose a valid session date.'));
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(newExtraStartTime) || !/^\d{2}:\d{2}$/.test(newExtraEndTime)) {
      setFormError(
        tr('Vui lòng chọn giờ bắt đầu và kết thúc hợp lệ (HH:mm).', 'Please enter valid start and end times (HH:mm).')
      );
      return;
    }
    const sMin = parseHHMMToMinutes(newExtraStartTime);
    const eMin = parseHHMMToMinutes(newExtraEndTime);
    if (sMin === null || eMin === null || eMin <= sMin) {
      setFormError(
        tr('Buổi học thêm: Giờ kết thúc phải sau giờ bắt đầu.', 'Extra session: End time must be after start time.')
      );
      return;
    }
    const nextItem: CustomClassSession = {
      date: newExtraDate,
      startTime: newExtraStartTime,
      endTime: newExtraEndTime,
      title: newExtraTitle.trim() || tr('Buổi học bổ sung', 'Extra session'),
    };
    setCustomSessions((prev) =>
      [...prev.filter((cs) => !(cs.date === nextItem.date && cs.startTime === nextItem.startTime)), nextItem].sort(
        (a, b) => `${a.date}|${a.startTime}`.localeCompare(`${b.date}|${b.startTime}`)
      )
    );
    setNewExtraTitle('');
    setFormError('');
  };

  const handleAddException = () => {
    if (!newExcDate) return;
    if (newExcType === 'rescheduled') {
      const sMin = parseHHMMToMinutes(newExcStartTime);
      const eMin = parseHHMMToMinutes(newExcEndTime);
      if (sMin === null || eMin === null || eMin <= sMin) {
        setFormError(
          tr('Giờ kết thúc mới phải sau giờ bắt đầu mới.', 'New end time must be after new start time.')
        );
        return;
      }
    }
    const targetOrigStart = /^\d{2}:\d{2}$/.test(newExcOriginalStartTime)
      ? newExcOriginalStartTime
      : '';
    const item: ClassScheduleException = {
      date: newExcDate,
      ...(targetOrigStart ? { originalStartTime: targetOrigStart } : {}),
      type: newExcType,
      ...(newExcType === 'rescheduled'
        ? {
            newDate: newExcNewDate || newExcDate,
            startTime: newExcStartTime || startTime || '19:30',
            endTime: newExcEndTime || endTime || '20:30',
          }
        : {}),
      note: newExcNote.trim() || exceptionTypeLabels[newExcType],
    };
    setExceptions((prev) => [
      ...prev.filter(
        (e) => !(e.date === newExcDate && (e.originalStartTime || '') === targetOrigStart)
      ),
      item,
    ]);
    setNewExcNote('');
    setFormError('');
  };

  const activeWeeklyState = useMemo(() => {
    const validRows = sortWeeklySlots(
      weeklyRows
        .filter((r) => Number.isInteger(r.dayOfWeek) && r.dayOfWeek >= 0 && r.dayOfWeek <= 6)
        .map((r) => ({
          dayOfWeek: r.dayOfWeek,
          startTime: r.startTime || '19:30',
          endTime: r.endTime || '20:30',
        }))
    );
    const uniqueDays = Array.from(new Set(validRows.map((r) => r.dayOfWeek))).sort(
      (a, b) => (DAY_SORT_ORDER[a] || 9) - (DAY_SORT_ORDER[b] || 9)
    );
    if (isAdmin) {
      if (scheduleMode === 'custom_sessions') {
        return {
          daysOfWeek,
          scheduleSlots,
          startTime,
          endTime,
          scheduleMode,
          status,
        };
      }
      if (weeklyDirty || validRows.length > 0) {
        return {
          daysOfWeek: uniqueDays,
          scheduleSlots: validRows,
          startTime: validRows[0]?.startTime || '',
          endTime: validRows[0]?.endTime || '',
          scheduleMode: 'weekly' as const,
          status,
        };
      }
      return {
        daysOfWeek,
        scheduleSlots,
        startTime,
        endTime,
        scheduleMode,
        status,
      };
    }
    if (weeklyDirty || (scheduleMode === 'weekly' && validRows.length > 0)) {
      return {
        daysOfWeek: uniqueDays,
        scheduleSlots: validRows,
        startTime: validRows[0]?.startTime || '',
        endTime: validRows[0]?.endTime || '',
        scheduleMode:
          weeklyDirty && validRows.length > 0 ? ('weekly' as const) : scheduleMode,
        status:
          validRows.length > 0
            ? ((status === 'paused' ? 'paused' : 'confirmed') as 'confirmed' | 'unconfirmed' | 'paused')
            : status,
      };
    }
    return {
      daysOfWeek,
      scheduleSlots,
      startTime,
      endTime,
      scheduleMode,
      status,
    };
  }, [isAdmin, weeklyRows, weeklyDirty, daysOfWeek, scheduleSlots, startTime, endTime, scheduleMode, status]);

  const excDateSlots = useMemo(() => {
    if (activeWeeklyState.scheduleMode !== 'weekly' || !/^\d{4}-\d{2}-\d{2}$/.test(newExcDate)) {
      return [] as WeeklySlotEntry[];
    }
    const dow = getIsoDayFromDateStr(newExcDate);
    return sortWeeklySlots(activeWeeklyState.scheduleSlots.filter((sl) => sl.dayOfWeek === dow));
  }, [activeWeeklyState.scheduleMode, activeWeeklyState.scheduleSlots, newExcDate]);

  useEffect(() => {
    if (excDateSlots.length >= 2) {
      const stillValid = excDateSlots.some((sl) => sl.startTime === newExcOriginalStartTime);
      if (!stillValid) {
        setNewExcOriginalStartTime(excDateSlots[0].startTime);
        setNewExcStartTime(excDateSlots[0].startTime);
        setNewExcEndTime(excDateSlots[0].endTime);
      }
    } else {
      if (newExcOriginalStartTime) setNewExcOriginalStartTime('');
      if (excDateSlots.length === 1) {
        setNewExcStartTime(excDateSlots[0].startTime);
        setNewExcEndTime(excDateSlots[0].endTime);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newExcDate, excDateSlots]);

  // Live preview of upcoming sessions over the next 21 days
  const previewSessions = useMemo(() => {
    if (activeWeeklyState.status !== 'confirmed' && customSessions.length === 0) return [];
    const results: Array<{
      date: string;
      dayLabel: string;
      startTime: string;
      endTime: string;
      status: string;
      note?: string;
    }> = [];

    const excByDate = new Map<
      string,
      { wholeDay: ClassScheduleException | null; byStartTime: Map<string, ClassScheduleException> }
    >();
    const ensureGroup = (dt: string) => {
      if (!excByDate.has(dt)) excByDate.set(dt, { wholeDay: null, byStartTime: new Map() });
      return excByDate.get(dt)!;
    };
    const makeupByDate = new Map<string, ClassScheduleException[]>();
    for (const exc of exceptions) {
      if (!exc?.date) continue;
      const origStart = exc.originalStartTime && /^\d{2}:\d{2}$/.test(exc.originalStartTime) ? exc.originalStartTime : '';
      const group = ensureGroup(exc.date);
      if (exc.type === 'rescheduled' && exc.newDate && exc.newDate !== exc.date) {
        const moved: ClassScheduleException = {
          ...exc,
          type: 'postponed',
          note: exc.note || tr(`Đổi lịch sang ${exc.newDate}`, `Rescheduled to ${exc.newDate}`),
        };
        if (origStart) group.byStartTime.set(origStart, moved);
        else group.wholeDay = moved;
        const list = makeupByDate.get(exc.newDate) || [];
        list.push({ ...exc, date: exc.newDate, type: 'rescheduled' });
        makeupByDate.set(exc.newDate, list);
      } else {
        if (origStart) group.byStartTime.set(origStart, exc);
        else group.wholeDay = exc;
      }
    }

    if (activeWeeklyState.scheduleMode === 'custom_sessions') {
      if (activeWeeklyState.status !== 'confirmed') return [];
      for (const cs of customSessions) {
        if (!cs.date || !cs.startTime) continue;
        const group = excByDate.get(cs.date);
        const exc = group?.byStartTime.get(cs.startTime) || group?.wholeDay || null;
        const targetDate = exc?.newDate || cs.date;
        const isoDay = getIsoDayFromDateStr(targetDate);
        results.push({
          date: targetDate,
          dayLabel: formatDayLabelByLang(isoDay, lang),
          startTime: exc?.startTime || cs.startTime,
          endTime: exc?.endTime || cs.endTime || '20:30',
          status: exc ? exc.type : 'scheduled',
          note: exc?.note || cs.title,
        });
      }
      return results.slice(0, 8);
    }

    const slotsByDay = new Map<number, WeeklySlotEntry[]>();
    for (const sl of activeWeeklyState.scheduleSlots) {
      const list = slotsByDay.get(sl.dayOfWeek) || [];
      list.push(sl);
      slotsByDay.set(sl.dayOfWeek, list);
    }

    const emittedSlots = new Set<string>();
    if (
      activeWeeklyState.status === 'confirmed' &&
      (activeWeeklyState.daysOfWeek.length > 0 || slotsByDay.size > 0) &&
      activeWeeklyState.startTime &&
      activeWeeklyState.endTime
    ) {
      const baseParts = todayStr.split('-').map(Number);
      const baseUtc = Date.UTC(baseParts[0], baseParts[1] - 1, baseParts[2]);
      for (let offset = 0; offset < 21; offset++) {
        const d = new Date(baseUtc + offset * 86400000);
        const y = d.getUTCFullYear();
        const m = String(d.getUTCMonth() + 1).padStart(2, '0');
        const day = String(d.getUTCDate()).padStart(2, '0');
        const dateStr = `${y}-${m}-${day}`;
        if (effectiveFrom && dateStr < effectiveFrom) continue;
        if (effectiveUntil && dateStr > effectiveUntil) continue;
        const jsDay = d.getUTCDay();
        const dayGroup = excByDate.get(dateStr) || null;
        const daySlots = slotsByDay.get(jsDay) || [];
        const isRegularDay = daySlots.length > 0 || activeWeeklyState.daysOfWeek.includes(jsDay);
        const makeups = makeupByDate.get(dateStr) || [];

        if (isRegularDay) {
          const items =
            daySlots.length > 0
              ? daySlots
              : [{ dayOfWeek: jsDay, startTime: activeWeeklyState.startTime, endTime: activeWeeklyState.endTime }];
          for (const sl of items) {
            const exc = dayGroup?.byStartTime.get(sl.startTime) || dayGroup?.wholeDay || null;
            const isMovedAway = exc?.type === 'postponed' && exc.newDate && exc.newDate !== dateStr;
            const st = isMovedAway ? sl.startTime : exc?.startTime || sl.startTime;
            const et = isMovedAway ? sl.endTime : exc?.endTime || sl.endTime;
            emittedSlots.add(`${dateStr}|${st}`);
            emittedSlots.add(`${dateStr}|${sl.startTime}`);
            results.push({
              date: dateStr,
              dayLabel: formatDayLabelByLang(getIsoDayFromDateStr(dateStr), lang),
              startTime: st,
              endTime: et,
              status: exc ? exc.type : 'scheduled',
              note: exc?.note,
            });
          }
        } else if (dayGroup) {
          const sameDayReschedules: ClassScheduleException[] = [];
          if (dayGroup.wholeDay?.type === 'rescheduled') sameDayReschedules.push(dayGroup.wholeDay);
          for (const ex of dayGroup.byStartTime.values()) {
            if (ex.type === 'rescheduled') sameDayReschedules.push(ex);
          }
          for (const exc of sameDayReschedules) {
            const st = exc.startTime || activeWeeklyState.startTime;
            const et = exc.endTime || activeWeeklyState.endTime;
            emittedSlots.add(`${dateStr}|${st}`);
            results.push({
              date: dateStr,
              dayLabel: formatDayLabelByLang(getIsoDayFromDateStr(dateStr), lang),
              startTime: st,
              endTime: et,
              status: 'rescheduled',
              note: exc.note,
            });
          }
        }

        for (const mk of makeups) {
          const st = mk.startTime || daySlots[0]?.startTime || activeWeeklyState.startTime;
          const et = mk.endTime || daySlots[0]?.endTime || activeWeeklyState.endTime;
          emittedSlots.add(`${dateStr}|${st}`);
          results.push({
            date: dateStr,
            dayLabel: formatDayLabelByLang(getIsoDayFromDateStr(dateStr), lang),
            startTime: st,
            endTime: et,
            status: 'rescheduled',
            note: mk.note,
          });
        }
        if (results.length >= 6) break;
      }
    }

    for (const cs of customSessions) {
      if (!cs.date || !cs.startTime || cs.date < todayStr) continue;
      if (emittedSlots.has(`${cs.date}|${cs.startTime}`)) continue;
      emittedSlots.add(`${cs.date}|${cs.startTime}`);
      const isoDay = getIsoDayFromDateStr(cs.date);
      results.push({
        date: cs.date,
        dayLabel: formatDayLabelByLang(isoDay, lang),
        startTime: cs.startTime,
        endTime: cs.endTime || '20:30',
        status: 'extra',
        note: cs.title || tr('Buổi học bổ sung', 'Extra session'),
      });
    }

    return results
      .sort((a, b) => `${a.date}|${a.startTime}`.localeCompare(`${b.date}|${b.startTime}`))
      .slice(0, 8);
  }, [
    activeWeeklyState,
    effectiveFrom,
    effectiveUntil,
    customSessions,
    exceptions,
    todayStr,
    lang,
    tr,
  ]);

  const scheduleOverlaps = useMemo(() => {
    if (
      activeWeeklyState.scheduleMode !== 'weekly' ||
      activeWeeklyState.status === 'paused' ||
      allClasses.length === 0
    ) {
      return { teacherConflicts: [], studentConflicts: [] };
    }
    const cleanTeacher = (selectedTeacherEmail || classItem?.teacher_email || '').trim();
    const matched = cleanTeacher
      ? teachers.find(
          (t) =>
            (t.email || '').trim().toLowerCase() === cleanTeacher.toLowerCase() ||
            (t.code || '').trim() === cleanTeacher
        )
      : undefined;
    return findScheduleOverlaps({
      currentClassCode: (classCode || classItem?.id || '').trim().toUpperCase(),
      teacherEmail: matched?.email || cleanTeacher,
      daysOfWeek: activeWeeklyState.daysOfWeek,
      startTime: activeWeeklyState.startTime,
      endTime: activeWeeklyState.endTime,
      scheduleSlots: activeWeeklyState.scheduleSlots,
      allClasses,
      allStudents,
      status: activeWeeklyState.status,
    });
  }, [
    activeWeeklyState,
    allClasses,
    allStudents,
    selectedTeacherEmail,
    classItem?.teacher_email,
    classItem?.id,
    teachers,
    classCode,
  ]);

  const formattedSummaryLine = useMemo(() => {
    const code = (classCode || classItem?.id || 'LOP').toUpperCase();
    if (activeWeeklyState.status !== 'confirmed') {
      return tr(
        `Lớp ${code} — Chưa có lịch học chính thức`,
        `Class ${code} — No official schedule yet`
      );
    }
    if (activeWeeklyState.scheduleMode === 'custom_sessions') {
      if (customSessions.length === 0) {
        return tr(`Lớp ${code} — Chưa có buổi học nào`, `Class ${code} — No sessions added yet`);
      }
      return tr(
        `Lớp ${code} — Lịch riêng từng buổi (${customSessions.length} buổi)`,
        `Class ${code} — Custom sessions (${customSessions.length})`
      );
    }
    return formatWeeklyScheduleSummary(
      code,
      activeWeeklyState.daysOfWeek,
      activeWeeklyState.scheduleSlots,
      activeWeeklyState.startTime,
      activeWeeklyState.endTime,
      lang,
      tr
    );
  }, [
    classCode,
    classItem?.id,
    activeWeeklyState,
    customSessions.length,
    lang,
    tr,
  ]);

  const validWeeklyCount = useMemo(() => {
    return weeklyRows.filter(
      (r) => Number.isInteger(r.dayOfWeek) && r.dayOfWeek >= 0 && r.dayOfWeek <= 6
    ).length;
  }, [weeklyRows]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting && !datePickerOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isSubmitting, datePickerOpen, onClose]);

  if (!open) return null;

  const validateAndSerializeWeeklyRows = (
    rows: WeeklySessionRow[],
    requireAllRowsSelected: boolean
  ): {
    daysOfWeek: number[];
    scheduleSlots: WeeklySlotEntry[];
    startTime: string;
    endTime: string;
  } | null => {
    const validRows: WeeklySessionRow[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const hasValidDay = Number.isInteger(r.dayOfWeek) && r.dayOfWeek >= 0 && r.dayOfWeek <= 6;
      if (!hasValidDay) {
        if (requireAllRowsSelected) {
          setFormError(
            tr(
              `Vui lòng chọn Thứ cho Buổi ${i + 1} hoặc xóa dòng thừa.`,
              `Please select a weekday for Session ${i + 1} or remove the extra row.`
            )
          );
          setActiveTab('weekly');
          return null;
        }
        continue;
      }
      const sMin = parseHHMMToMinutes(r.startTime);
      const eMin = parseHHMMToMinutes(r.endTime);
      if (sMin === null || eMin === null || eMin <= sMin) {
        setFormError(
          tr(
            `Buổi ${i + 1}: Giờ kết thúc phải sau giờ bắt đầu.`,
            `Session ${i + 1}: End time must be after start time.`
          )
        );
        setActiveTab('weekly');
        return null;
      }
      validRows.push(r);
    }
    if (requireAllRowsSelected && validRows.length === 0) {
      setFormError(
        tr(
          'Vui lòng chọn ít nhất một Thứ trong tuần cho lịch học chính thức.',
          'Please select at least one day of the week for the official schedule.'
        )
      );
      setActiveTab('weekly');
      return null;
    }
    const overlap = findSameDaySlotOverlap(validRows);
    if (overlap) {
      const dayLabel = formatDayLabelByLang(overlap.dayOfWeek, lang);
      setFormError(
        tr(
          `${dayLabel} có 2 ca bị trùng khung giờ (${overlap.first.startTime}–${overlap.first.endTime} và ${overlap.second.startTime}–${overlap.second.endTime}). Vui lòng chỉnh lại cho không chồng giờ.`,
          `${dayLabel} has overlapping shifts (${overlap.first.startTime}–${overlap.first.endTime} and ${overlap.second.startTime}–${overlap.second.endTime}). Please adjust so they do not overlap.`
        )
      );
      setActiveTab('weekly');
      return null;
    }
    const sortedSlots: WeeklySlotEntry[] = sortWeeklySlots(
      validRows.map((r) => ({
        dayOfWeek: r.dayOfWeek,
        startTime: r.startTime,
        endTime: r.endTime,
      }))
    );
    const uniqueDays = Array.from(new Set(sortedSlots.map((r) => r.dayOfWeek))).sort(
      (a, b) => (DAY_SORT_ORDER[a] || 9) - (DAY_SORT_ORDER[b] || 9)
    );
    return {
      daysOfWeek: uniqueDays,
      scheduleSlots: sortedSlots,
      startTime: sortedSlots[0]?.startTime || startTime || '19:30',
      endTime: sortedSlots[0]?.endTime || endTime || '20:30',
    };
  };

  const buildValidatedSubmission = () => {
    setFormError('');

    const cleanCode = normalizeClassCodeInput(classCode || classItem?.id || '', true);
    const origCode = !isCreateMode ? String(classItem?.id || '').trim().toUpperCase() : '';
    if (!cleanCode) {
      setFormError(
        tr('Vui lòng nhập mã lớp (ví dụ: YCT2-04).', 'Please enter class code (e.g., YCT2-04).')
      );
      return null;
    }
    if (!isCreateMode && isAdmin && origCode && cleanCode !== origCode) {
      const hasDup = allClasses.some(
        (c) => String(c.id || '').trim().toUpperCase() === cleanCode && c.active !== false
      );
      if (hasDup) {
        setFormError(
          tr(
            `Mã lớp ${cleanCode} đã có lớp khác sử dụng. Vui lòng đặt mã khác (hoặc dùng nút "Lên lộ mới").`,
            `Class code ${cleanCode} is already in use. Please pick another code.`
          )
        );
        return null;
      }
    }

    if (isAdmin && status === 'confirmed' && scheduleMode === 'custom_sessions' && customSessions.length === 0) {
      setFormError(
        tr(
          'Vui lòng thêm ít nhất 1 buổi học cho chế độ lịch riêng từng buổi.',
          'Please add at least 1 session for custom session mode.'
        )
      );
      setActiveTab('weekly');
      return null;
    }

    const sanitizedMeetingUrl = isAdmin
      ? sanitizeMeetingUrl(meetingUrl)
      : sanitizeMeetingUrl(classItem?.scheduleConfig?.meetingUrl || '');
    if (isAdmin && meetingUrl.trim() && !sanitizedMeetingUrl) {
      const trimmedMeet = meetingUrl.trim();
      setFormError(
        trimmedMeet.includes('...')
          ? tr(
              'Link phòng học đang bị rút gọn dấu "...". Vui lòng sao chép đầy đủ đường dẫn gốc rồi dán lại.',
              'The meeting link appears truncated with "...". Please paste the full URL.'
            )
          : /pmi-detail\.html|voovmeeting\.com\/df\//i.test(trimmedMeet)
            ? tr(
                'Đây là link trang chi tiết VooV (pmi-detail.html) khiến học sinh không vào lớp được. Vui lòng copy link mời vào phòng (voovmeeting.com/dm/... hoặc /p/...).',
                'This VooV detail link cannot be joined directly. Please paste the meeting invite link (voovmeeting.com/dm/... or /p/...).'
              )
            : tr(
                'Link phòng học chưa đúng (dùng Zoom, Google Meet, VooV... và không dùng link Zalo).',
                'Invalid live classroom link (use Zoom, Google Meet, VooV...; Zalo links are not supported).'
              )
      );
      return null;
    }

    const cleanSelectedTeacher = selectedTeacherEmail.trim();
    const matchedTeacher = cleanSelectedTeacher
      ? teachers.find(
          (t) =>
            (t.email || '').trim().toLowerCase() === cleanSelectedTeacher.toLowerCase() ||
            (t.code || '').trim() === cleanSelectedTeacher
        )
      : undefined;

    const resolvedSubmitTeacherCode = isAdmin
      ? cleanSelectedTeacher
        ? matchedTeacher?.code || ''
        : ''
      : matchedTeacher?.code || classItem?.teacher_code;

    const resolvedSubmitTeacherEmail = isAdmin
      ? cleanSelectedTeacher
        ? matchedTeacher?.email || cleanSelectedTeacher
        : ''
      : matchedTeacher?.email || cleanSelectedTeacher || classItem?.teacher_email;

    let submitDaysOfWeek = daysOfWeek;
    let submitStartTime = startTime || '19:30';
    let submitEndTime = endTime || '20:30';
    const submitMode: 'weekly' | 'custom_sessions' =
      !isAdmin && !isTeacherWeeklyLocked && weeklyDirty ? 'weekly' : scheduleMode;
    let submitStatus: 'confirmed' | 'unconfirmed' | 'paused' = status;
    let normalizedScheduleSlots: WeeklySlotEntry[] = [];

    if (!isAdmin) {
      if (!isTeacherWeeklyLocked && weeklyDirty) {
        const serialized = validateAndSerializeWeeklyRows(weeklyRows, true);
        if (!serialized) return null;
        submitDaysOfWeek = serialized.daysOfWeek;
        normalizedScheduleSlots = serialized.scheduleSlots;
        submitStartTime = serialized.startTime;
        submitEndTime = serialized.endTime;
        submitStatus = status === 'paused' ? 'paused' : 'confirmed';
      } else if (scheduleMode === 'weekly') {
        normalizedScheduleSlots = sortWeeklySlots(
          scheduleSlots.map((slot) => ({
            dayOfWeek: slot.dayOfWeek,
            startTime: /^\d{2}:\d{2}$/.test(slot.startTime)
              ? slot.startTime
              : startTime || '19:30',
            endTime: /^\d{2}:\d{2}$/.test(slot.endTime) ? slot.endTime : endTime || '20:30',
          }))
        );
      }
    } else if (scheduleMode === 'weekly') {
      if (weeklyDirty) {
        const serialized = validateAndSerializeWeeklyRows(weeklyRows, status === 'confirmed');
        if (!serialized) return null;
        submitDaysOfWeek = serialized.daysOfWeek;
        normalizedScheduleSlots = serialized.scheduleSlots;
        submitStartTime = serialized.startTime;
        submitEndTime = serialized.endTime;
      } else {
        if (status === 'confirmed') {
          if (daysOfWeek.length === 0 && scheduleSlots.length === 0) {
            setFormError(
              tr(
                'Vui lòng chọn ít nhất một Thứ trong tuần cho lịch học chính thức.',
                'Please select at least one day of the week for the official schedule.'
              )
            );
            setActiveTab('weekly');
            return null;
          }
          if (
            (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) &&
            scheduleSlots.length === 0
          ) {
            setFormError(
              tr(
                'Vui lòng chọn Giờ bắt đầu và Giờ kết thúc hợp lệ (HH:mm).',
                'Please select valid Start Time and End Time (HH:mm).'
              )
            );
            setActiveTab('weekly');
            return null;
          }
        }
        normalizedScheduleSlots = sortWeeklySlots(
          scheduleSlots.map((slot) => ({
            dayOfWeek: slot.dayOfWeek,
            startTime: /^\d{2}:\d{2}$/.test(slot.startTime)
              ? slot.startTime
              : startTime || '19:30',
            endTime: /^\d{2}:\d{2}$/.test(slot.endTime) ? slot.endTime : endTime || '20:30',
          }))
        );
      }
    }

    return {
      isCreateClass: isCreateMode,
      ...(origCode ? { originalClassCode: origCode } : {}),
      clientRequestId: `${clientRequestIdSeed}:${encodeURIComponent(cleanCode)}`,
      classCode: cleanCode,
      className: (className || tr(`Lớp ${cleanCode}`, `Class ${cleanCode}`)).trim(),
      teacherCode: resolvedSubmitTeacherCode,
      teacherEmail: resolvedSubmitTeacherEmail,
      totalLessons,
      ...(isAdmin ? { parentMeetingConfig: { ...pmDraft, touched: pmTouched } } : {}),
      schedulePayload: {
        classCode: cleanCode,
        daysOfWeek: submitDaysOfWeek,
        startTime: submitStartTime,
        endTime: submitEndTime,
        scheduleSlots: normalizedScheduleSlots,
        timezone,
        effectiveFrom: effectiveFrom || todayStr,
        effectiveUntil: effectiveUntil.trim() ? effectiveUntil.trim() : null,
        mode: submitMode,
        scheduleMode: submitMode,
        customSessions,
        exceptions,
        meetingUrl: sanitizedMeetingUrl,
        status: submitStatus,
        notifyMembers,
        ...(!isAdmin ? { teacherWeeklyUpdate: weeklyDirty } : {}),
        ...(isAdmin && adminUnlockRequested ? { resetTeacherWeeklyLock: true } : {}),
      },
    };
  };

  const executeSavePayload = async (
    payload: NonNullable<ReturnType<typeof buildValidatedSubmission>>
  ) => {
    try {
      await onSaveClassAndSchedule(payload);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tr('Không thể lưu lịch học. Vui lòng kiểm tra lại.', 'Could not save schedule. Please review fields.')
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = buildValidatedSubmission();
    if (!payload) return;

    if (false && !isAdmin && weeklyDirty && false && !pendingWeeklyLockConfirm) {
      setPendingWeeklyLockConfirm(true);
      return;
    }

    await executeSavePayload(payload);
  };

  const handleConfirmWeeklyLockSave = async () => {
    const payload = buildValidatedSubmission();
    if (!payload) return;
    await executeSavePayload(payload);
  };

  return (
    <div
      data-testid="class-schedule-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          isCreateMode
            ? tr('Tạo lớp mới & Cài lịch học', 'Create Class & Set Schedule')
            : isAdmin
              ? tr(`Cài lịch học chính thức — ${classCode}`, `Set Official Schedule — ${classCode}`)
              : tr(`Đổi / Thêm buổi học — Lớp ${classCode}`, `Edit / Add Sessions — Class ${classCode}`)
        }
        data-testid="class-schedule-modal"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-4 py-3">
          <div>
            <h2 className="font-display text-sm font-bold text-stone-900 sm:text-base">
              {isCreateMode
                ? tr('Tạo lớp mới & Cài lịch học chính thức', 'Create Class & Set Official Schedule')
                : isAdmin
                  ? tr(`Cài lịch học chính thức — Lớp ${classCode}`, `Official Schedule — Class ${classCode}`)
                  : tr(`Lịch học — Lớp ${classCode}`, `Class Schedule — ${classCode}`)}
            </h2>
            <p className="text-[11px] font-medium text-stone-500">
              {isAdmin
                ? tr(
                    'Cài lịch cố định theo từng buổi riêng, đổi/hoãn buổi lẻ hoặc quản lý thông tin lớp',
                    'Set weekly sessions with independent times, adjust single dates, or manage class info'
                  )
                : tr(
                    'Cài lịch cố định hằng tuần (mỗi buổi chọn ca riêng) hoặc chỉnh từng buổi lẻ',
                    'Set weekly sessions with independent times or edit individual dates'
                  )}
            </p>
          </div>
          <button
            type="button"
            data-testid="close-schedule-modal-btn"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-100"
            aria-label={tr('Đóng', 'Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          {formError && (
            <div
              role="alert"
              data-testid="schedule-modal-error"
              className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-900"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" />
              <span>{formError}</span>
            </div>
          )}

          {/* Legacy Unconfirmed Schedule Banner (Admin & Teacher on Weekly Tab) */}
          {activeTab === 'weekly' &&
            !isCreateMode &&
            !(isAdmin && status === 'confirmed') &&
            !(!isAdmin && (status === 'confirmed' || isTeacherWeeklyLocked)) &&
            classItem?.legacyScheduleText &&
            classItem?.scheduleStatus !== 'confirmed' &&
            !weeklyDirty && (
              <div
                data-testid="legacy-schedule-suggestion-banner"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 p-3"
              >
                <div>
                  <p className="font-bold text-amber-950">
                    {tr('Lịch văn bản cũ chưa xác nhận:', 'Unconfirmed legacy schedule text:')}{' '}
                    &ldquo;{classItem.legacyScheduleText}&rdquo;
                  </p>
                  {isAdmin && (
                    <p className="text-[11px] text-amber-800">
                      {tr(
                        'Chưa có lịch chuẩn để nhắc giờ tự động. Bấm chuyển đổi rồi Lưu.',
                        'Convert to structured times to enable reminders, then Save.'
                      )}
                    </p>
                  )}
                </div>
                {classItem.suggestedFromLegacyText && (
                  <button
                    type="button"
                    data-testid="apply-legacy-schedule-btn"
                    onClick={handleApplyLegacySuggestion}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-800 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-900"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {isAdmin
                      ? tr('Chuyển thành lịch chính thức', 'Convert to Official Schedule')
                      : tr('Áp dụng nhanh', 'Quick apply')}
                  </button>
                )}
              </div>
            )}

          {/* Section 1: Class Info (Admin only) */}
          {isAdmin && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-stone-50/60 p-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Mã lớp *', 'Class Code *')}
                </label>
                <input
                  type="text"
                  data-testid="schedule-class-code-input"
                  disabled={!isAdmin || isSubmitting}
                  value={classCode}
                  onChange={(e) => setClassCode(normalizeClassCodeInput(e.target.value, false))}
                  placeholder={tr('VD: YCT2-04', 'e.g., YCT2-04')}
                  className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-900 disabled:bg-stone-100"
                />
                {!isCreateMode &&
                  isAdmin &&
                  classItem?.id &&
                  classCode.trim().toUpperCase() &&
                  classCode.trim().toUpperCase() !== String(classItem.id).trim().toUpperCase() && (
                    <p
                      data-testid="schedule-class-code-rename-hint"
                      className="mt-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[10.5px] font-semibold text-amber-900"
                    >
                      {tr(
                        'Đổi mã lớp sẽ tự chuyển toàn bộ học viên, lịch học và các buổi đã dạy sang mã mới.',
                        'Renaming moves all students, schedule, and taught sessions to the new code.'
                      )}
                    </p>
                  )}
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Tên hiển thị lớp học *', 'Class Display Name *')}
                </label>
                <input
                  type="text"
                  data-testid="schedule-class-name-input"
                  disabled={!isAdmin}
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder={tr('VD: Lớp YCT 2 — Ca tối Thứ 3 & Thứ 6', 'e.g., YCT 2 — Evening Tue & Fri')}
                  className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-900 disabled:bg-stone-100"
                />
              </div>

              <div className="relative z-30 sm:col-span-2">
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Giáo viên phụ trách (Chỉ Quản lý được đổi)', 'Assigned Teacher (Admin only)')}
                </label>
                <SearchableTeacherCombobox
                  value={selectedTeacherEmail}
                  onChange={setSelectedTeacherEmail}
                  teachers={selectableTeachers}
                  disabled={isSubmitting}
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Tổng số buổi', 'Total Sessions')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={totalLessons}
                  onChange={(e) => setTotalLessons(Number(e.target.value) || 25)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-900"
                />
              </div>

              <div className="sm:col-span-2">
                <ParentMeetingMilestonesInput
                  classInfo={{ id: classCode, name: className }}
                  totalLessons={totalLessons}
                  settings={parentMeetingSettings}
                  value={pmDraft}
                  disabled={isSubmitting}
                  compact
                  onChange={(next) => {
                    setPmTouched(true);
                    setPmDraft(next);
                  }}
                />
              </div>
            </div>
          )}

          {/* Shared 2-Tab Switcher (Weekly Fixed Schedule vs Single Session / Makeup) */}
          <div
            data-testid={isAdmin ? 'admin-schedule-tabs' : 'teacher-schedule-tabs'}
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-stone-200 bg-stone-100 p-1"
          >
            <button
              type="button"
              data-testid={isAdmin ? 'admin-tab-weekly' : 'teacher-tab-weekly'}
              onClick={() => setActiveTab('weekly')}
              className={`flex min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-extrabold transition-colors sm:px-2.5 sm:text-xs ${
                activeTab === 'weekly'
                  ? 'bg-red-800 text-white shadow-xs'
                  : 'text-stone-700 hover:bg-white/70'
              }`}
            >
              {!isAdmin && isTeacherWeeklyLocked ? (
                <Lock className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Calendar className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="truncate sm:hidden">{tr('Lịch tuần', 'Weekly')}</span>
              <span className="hidden truncate sm:inline">{tr('Lịch cố định hằng tuần', 'Weekly Schedule')}</span>
              {validWeeklyCount > 0 && (
                <span
                  className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                    activeTab === 'weekly'
                      ? 'bg-white/20 text-white'
                      : 'bg-red-100 text-red-900'
                  }`}
                >
                  <span className="sm:hidden">{validWeeklyCount}</span>
                  <span className="hidden sm:inline">{tr(`${validWeeklyCount} buổi`, `${validWeeklyCount}`)}</span>
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid={isAdmin ? 'admin-tab-single' : 'teacher-tab-single'}
              onClick={() => setActiveTab('single')}
              className={`flex min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-extrabold transition-colors sm:px-2.5 sm:text-xs ${
                activeTab === 'single'
                  ? 'bg-red-800 text-white shadow-xs'
                  : 'text-stone-700 hover:bg-white/70'
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate sm:hidden">{tr('Buổi lẻ', 'Single')}</span>
              <span className="hidden truncate sm:inline">{tr('Đổi / Thêm 1 buổi lẻ', 'Single Session / Makeup')}</span>
              {exceptions.length + customSessions.length > 0 && (
                <span
                  className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                    activeTab === 'single'
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {exceptions.length + customSessions.length}
                </span>
              )}
            </button>
          </div>

          {activeTab === 'weekly' ? (
            !isAdmin && isTeacherWeeklyLocked ? (
              <div
                data-testid="teacher-weekly-locked-view"
                className="space-y-3 overflow-hidden rounded-xl border-2 border-stone-300 bg-stone-50/70 p-3.5 shadow-xs"
              >
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                  <div className="space-y-1.5">
                    <p className="font-display text-xs font-extrabold text-amber-950">
                      {tr(
                        'Lịch cố định hằng tuần đã khóa (đã chỉnh 1 lần khi nhận lớp)',
                        'Weekly schedule is locked (already finalized once)'
                      )}
                      {classItem?.scheduleConfig?.teacherWeeklyLockedAt && (
                        <span className="ml-1.5 font-semibold text-amber-800">
                          •{' '}
                          {formatYmdToVnDisplay(
                            String(classItem.scheduleConfig.teacherWeeklyLockedAt).slice(0, 10)
                          )}
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] leading-relaxed text-amber-900">
                      {tr(
                        'Lịch cố định không thể tự sửa lại nữa. Nếu phát sinh hoãn, đổi lịch dạy hoặc học bù cho buổi cụ thể, vui lòng bấm vào tab "Đổi / Thêm 1 buổi lẻ". Trường hợp cần đổi hẳn lịch cố định cả lớp, vui lòng nhắn Quản lý hỗ trợ.',
                        'The weekly schedule can no longer be edited here. For individual postponements, reschedules, or makeup classes, please use the "Single Session / Makeup" tab. Contact Admin if the entire class schedule must change.'
                      )}
                    </p>
                    <button
                      type="button"
                      data-testid="teacher-switch-to-single-tab-btn"
                      onClick={() => setActiveTab('single')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-2xs hover:bg-amber-800"
                    >
                      <CalendarClock className="h-3.5 w-3.5" />
                      <span>
                        {tr('Mở tab "Đổi / Thêm 1 buổi lẻ"', 'Open "Single Session / Makeup" tab')}
                      </span>
                    </button>
                  </div>
                </div>

                {weeklyRows.some((r) => r.dayOfWeek >= 0) && (
                  <div className="space-y-1.5">
                    {weeklyRows
                      .filter((r) => r.dayOfWeek >= 0)
                      .map((row, idx) => (
                        <div
                          key={row.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2"
                        >
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-stone-700 px-2 py-0.5 text-[10.5px] font-extrabold text-white">
                              {tr(`Buổi ${idx + 1}`, `Session ${idx + 1}`)}
                            </span>
                            <span className="font-bold text-stone-900">
                              {formatDayLabelByLang(row.dayOfWeek, lang)}
                            </span>
                          </div>
                          <span className="rounded-md bg-stone-100 px-2 py-0.5 text-xs font-extrabold tabular-nums text-stone-800">
                            {row.startTime} – {row.endTime}
                          </span>
                        </div>
                      ))}
                  </div>
                )}

                <div
                  data-testid="schedule-live-summary"
                  className="rounded-lg border border-stone-200 bg-white px-3 py-2 font-display text-xs font-bold text-stone-800"
                >
                  {formattedSummaryLine}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {!isAdmin && (
                  <div
                    data-testid="teacher-weekly-flexible-notice"
                    className="flex items-start gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-stone-700"
                  >
                    <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-800" />
                    <p className="text-[11px] leading-relaxed">
                      {tr(
                        'Chỉnh lịch cố định sẽ tự lưu lịch sử và báo cho Quản lý. Để hoãn hoặc đổi riêng 1 buổi, dùng tab "Đổi / Thêm 1 buổi lẻ".',
                        'Weekly schedule edits are logged and shared with Admin. Use "Single Session / Makeup" for one-off changes.'
                      )}
                    </p>
                  </div>
                )}

                {isAdmin && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/70 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-red-800" />
                      <span className="font-display text-xs font-bold text-stone-900">
                        {tr('Cấu hình giờ học chính thức', 'Official Schedule Settings')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        data-testid="schedule-status-select"
                        tabIndex={-1}
                        aria-hidden="true"
                        value={status}
                        onChange={(e) => {
                          setStatusManuallyChanged(true);
                          setStatus(e.target.value as 'confirmed' | 'unconfirmed' | 'paused');
                        }}
                        className="sr-only"
                      >
                        <option value="confirmed">{tr('Đã xác nhận lịch chính thức', 'Confirmed official schedule')}</option>
                        <option value="unconfirmed">{tr('Chưa có lịch học chính thức', 'No official schedule yet')}</option>
                        <option value="paused">{tr('Tạm dừng nhắc lịch', 'Reminders paused')}</option>
                      </select>

                      <div className="inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-stone-200 bg-stone-50 p-0.5 text-[11px] font-bold">
                        {(
                          [
                            { id: 'confirmed', label: tr('Đã xác nhận', 'Confirmed') },
                            { id: 'unconfirmed', label: tr('Chưa có lịch', 'Unconfirmed') },
                            { id: 'paused', label: tr('Tạm dừng', 'Paused') },
                          ] as const
                        ).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setStatusManuallyChanged(true);
                              setStatus(item.id);
                            }}
                            className={`min-h-[30px] rounded-lg px-2.5 py-1 transition-colors ${
                              status === item.id
                                ? 'bg-[#991B1B] text-white shadow-2xs'
                                : 'text-stone-700 hover:bg-white'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>

                      <select
                        data-testid="schedule-mode-select"
                        tabIndex={-1}
                        aria-hidden="true"
                        value={scheduleMode}
                        onChange={(e) =>
                          setScheduleMode(e.target.value as 'weekly' | 'custom_sessions')
                        }
                        className="sr-only"
                      >
                        <option value="weekly">{tr('Lặp hằng tuần', 'Weekly recurring')}</option>
                        <option value="custom_sessions">{tr('Lịch riêng từng buổi', 'Custom session dates')}</option>
                      </select>

                      <div className="inline-flex items-center gap-0.5 rounded-xl border border-stone-200 bg-stone-50 p-0.5 text-[11px] font-bold">
                        {(
                          [
                            { id: 'weekly', label: tr('Lặp hằng tuần', 'Weekly') },
                            { id: 'custom_sessions', label: tr('Lịch riêng', 'Custom') },
                          ] as const
                        ).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setScheduleMode(item.id)}
                            className={`min-h-[30px] rounded-lg px-2.5 py-1 transition-colors ${
                              scheduleMode === item.id
                                ? 'bg-stone-900 text-white shadow-2xs'
                                : 'text-stone-700 hover:bg-white'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {(!isAdmin || scheduleMode === 'weekly') ? (
                  (() => {
                    const rowTid = (suffix: string) =>
                      isAdmin ? `admin-weekly-${suffix}` : `teacher-weekly-${suffix}`;
                    return (
                      <div
                        data-testid={rowTid('schedule-editor')}
                        className="overflow-hidden rounded-xl border-2 border-red-800/80 bg-white shadow-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-red-800 px-3.5 py-2 text-white">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="h-4 w-4 shrink-0" />
                            <p className="font-display text-xs font-extrabold sm:text-[13px]">
                              {tr('Lịch học hằng tuần của lớp', 'Weekly Class Sessions')}
                            </p>
                          </div>
                          <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white">
                            {tr(`${validWeeklyCount} buổi/tuần`, `${validWeeklyCount}/week`)}
                          </span>
                        </div>

                        <div className="space-y-2.5 p-3">
                          {!isAdmin && scheduleMode === 'custom_sessions' && !weeklyDirty && (
                            <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                              {tr(
                                'Lớp đang dùng lịch riêng từng buổi. Nếu chọn lịch cố định bên dưới và Lưu, lớp sẽ chuyển sang lặp hằng tuần.',
                                'Class currently uses custom session dates. Saving weekly sessions below switches it to weekly recurrence.'
                              )}
                            </p>
                          )}

                          {(() => {
                            const dayCounts = new Map<number, number>();
                            const rowShiftIndex = new Map<string, number>();
                            for (const r of weeklyRows) {
                              if (r.dayOfWeek >= 0) {
                                dayCounts.set(r.dayOfWeek, (dayCounts.get(r.dayOfWeek) || 0) + 1);
                              }
                            }
                            const orderedByDay = sortWeeklySlots(
                              weeklyRows.filter((r) => r.dayOfWeek >= 0)
                            );
                            const runningIdxByDay = new Map<number, number>();
                            for (const r of orderedByDay) {
                              const nextIdx = (runningIdxByDay.get(r.dayOfWeek) || 0) + 1;
                              runningIdxByDay.set(r.dayOfWeek, nextIdx);
                              rowShiftIndex.set(r.id, nextIdx);
                            }

                            return weeklyRows.map((row, idx) => {
                              const usedCountByOthers = new Map<number, number>();
                              for (const other of weeklyRows) {
                                if (other.id !== row.id && other.dayOfWeek >= 0) {
                                  usedCountByOthers.set(
                                    other.dayOfWeek,
                                    (usedCountByOthers.get(other.dayOfWeek) || 0) + 1
                                  );
                                }
                              }
                              const startMin = parseHHMMToMinutes(row.startTime);
                              const endMin = parseHHMMToMinutes(row.endTime);
                              const isTimeInvalid =
                                startMin !== null && endMin !== null && endMin <= startMin;
                              const overlappingIdx =
                                !isTimeInvalid &&
                                row.dayOfWeek >= 0 &&
                                startMin !== null &&
                                endMin !== null
                                  ? weeklyRows.findIndex((other) => {
                                      if (other.id === row.id || other.dayOfWeek !== row.dayOfWeek) {
                                        return false;
                                      }
                                      const os = parseHHMMToMinutes(other.startTime);
                                      const oe = parseHHMMToMinutes(other.endTime);
                                      return (
                                        os !== null &&
                                        oe !== null &&
                                        oe > os &&
                                        startMin < oe &&
                                        os < endMin
                                      );
                                    })
                                  : -1;
                              const durationMins =
                                startMin !== null && endMin !== null && endMin > startMin
                                  ? endMin - startMin
                                  : null;
                              const totalShiftsOnDay =
                                row.dayOfWeek >= 0 ? dayCounts.get(row.dayOfWeek) || 0 : 0;
                              const shiftNumOnDay = rowShiftIndex.get(row.id) || 0;

                              return (
                                <div
                                  key={row.id}
                                  data-testid={rowTid(`row-${idx}`)}
                                  className={`space-y-2 rounded-xl border p-2.5 ${
                                    overlappingIdx >= 0
                                      ? 'border-red-300 bg-red-50/40'
                                      : 'border-stone-200 bg-stone-50/70'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="rounded-md bg-red-800 px-2 py-0.5 text-[11px] font-extrabold text-white">
                                        {tr(`Buổi ${idx + 1}`, `Session ${idx + 1}`)}
                                      </span>
                                      {totalShiftsOnDay >= 2 && (
                                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                                          {tr(`Ca ${shiftNumOnDay}`, `Shift ${shiftNumOnDay}`)}
                                        </span>
                                      )}
                                      {isTimeInvalid ? (
                                        <span className="text-[11px] font-bold text-red-700">
                                          {tr('Giờ kết thúc phải sau giờ bắt đầu', 'End time must be after start')}
                                        </span>
                                      ) : overlappingIdx >= 0 ? (
                                        <span
                                          data-testid={rowTid(`overlap-${idx}`)}
                                          className="text-[11px] font-bold text-red-700"
                                        >
                                          {tr(
                                            `Trùng giờ với Buổi ${overlappingIdx + 1}`,
                                            `Overlaps with Session ${overlappingIdx + 1}`
                                          )}
                                        </span>
                                      ) : durationMins !== null ? (
                                        <span className="rounded-full bg-stone-200/80 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                                          {tr(`${durationMins} phút`, `${durationMins} mins`)}
                                        </span>
                                      ) : null}
                                    </div>

                                    {weeklyRows.length > 1 && (
                                      <button
                                        type="button"
                                        data-testid={rowTid(`remove-${idx}`)}
                                        onClick={() => handleRemoveWeeklyRow(row.id)}
                                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50"
                                        aria-label={tr(`Xóa buổi ${idx + 1}`, `Remove session ${idx + 1}`)}
                                      >
                                        <Trash2 className="h-3 w-3" />
                                        <span>{tr('Xóa', 'Delete')}</span>
                                      </button>
                                    )}
                                  </div>

                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[155px_1fr_auto_1fr] sm:items-center">
                                    <select
                                      data-testid={rowTid(`day-${idx}`)}
                                      aria-label={tr(`Thứ của Buổi ${idx + 1}`, `Weekday for Session ${idx + 1}`)}
                                      value={row.dayOfWeek >= 0 ? String(row.dayOfWeek) : ''}
                                      onChange={(e) => {
                                        const rawVal = e.target.value;
                                        handleUpdateWeeklyRowDay(
                                          row.id,
                                          rawVal === '' ? -1 : Number(rawVal)
                                        );
                                      }}
                                      className="h-[36px] w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-900"
                                    >
                                      <option value="" disabled>
                                        {tr('Chọn thứ...', 'Select day...')}
                                      </option>
                                      {dayOptions.map((day) => {
                                        const otherCount = usedCountByOthers.get(day.value) || 0;
                                        return (
                                          <option key={day.value} value={day.value}>
                                            {day.label}
                                            {otherCount > 0
                                              ? ` (${tr(`đã có ${otherCount} ca`, `${otherCount} set`)})`
                                              : ''}
                                          </option>
                                        );
                                      })}
                                    </select>

                                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:contents">
                                      <ScrollTimePicker
                                        testId={rowTid(`start-${idx}`)}
                                        ariaLabel={tr(`Giờ bắt đầu Buổi ${idx + 1}`, `Session ${idx + 1} start time`)}
                                        value={row.startTime}
                                        onChange={(val) => handleUpdateWeeklyRowStart(row.id, val)}
                                      />
                                      <span className="text-center font-bold text-stone-400">→</span>
                                      <ScrollTimePicker
                                        testId={rowTid(`end-${idx}`)}
                                        ariaLabel={tr(`Giờ kết thúc Buổi ${idx + 1}`, `Session ${idx + 1} end time`)}
                                        value={row.endTime}
                                        onChange={(val) => handleUpdateWeeklyRowEnd(row.id, val)}
                                      />
                                    </div>
                                  </div>
                                </div>
                              );
                            });
                          })()}

                          {weeklyRows.length < MAX_WEEKLY_SESSIONS && (
                            <button
                              type="button"
                              data-testid={rowTid('add-row-btn')}
                              onClick={handleAddWeeklyRow}
                              className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-red-300 bg-red-50/40 px-3 py-2 text-xs font-extrabold text-red-900 hover:bg-red-50"
                            >
                              <Plus className="h-4 w-4" />
                              <span>
                                {tr(
                                  `Thêm buổi ${weeklyRows.length + 1}`,
                                  `Add session ${weeklyRows.length + 1}`
                                )}
                              </span>
                            </button>
                          )}

                          <div
                            data-testid="schedule-live-summary"
                            className="rounded-lg border border-red-200/80 bg-red-50/60 px-3 py-2 font-display text-xs font-bold text-red-950"
                          >
                            {formattedSummaryLine}
                          </div>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  /* Custom Sessions Mode (Admin only) */
                  <div className="space-y-3 rounded-xl border border-stone-200 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-stone-700">
                        {tr(
                          `Danh sách các buổi học riêng (${customSessions.length})`,
                          `Custom Sessions (${customSessions.length})`
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={handleAddCustomSession}
                        className="inline-flex items-center gap-1 rounded-lg bg-stone-800 px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {tr('Thêm buổi', 'Add Session')}
                      </button>
                    </div>
                    {customSessions.map((cs, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 gap-2 rounded-lg border border-stone-200 bg-stone-50 p-2 sm:grid-cols-4"
                      >
                        <CalendarDatePicker
                          value={cs.date}
                          onOpenChange={setDatePickerOpen}
                          onChange={(nextDate) => {
                            const next = [...customSessions];
                            next[idx] = { ...cs, date: nextDate };
                            setCustomSessions(next);
                          }}
                        />
                        <ScrollTimePicker
                          value={cs.startTime}
                          onChange={(nextStart) => {
                            const next = [...customSessions];
                            const dur = computeDurationMinutes(cs.startTime, cs.endTime, defaultDurationMins);
                            next[idx] = {
                              ...cs,
                              startTime: nextStart,
                              endTime: nextStart ? shiftTimeByMinutes(nextStart, dur) : cs.endTime,
                            };
                            setCustomSessions(next);
                          }}
                        />
                        <ScrollTimePicker
                          value={cs.endTime}
                          onChange={(nextEnd) => {
                            const next = [...customSessions];
                            next[idx] = { ...cs, endTime: nextEnd };
                            setCustomSessions(next);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setCustomSessions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="inline-flex items-center justify-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-bold text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {tr('Xóa', 'Delete')}
                        </button>
                      </div>
                    ))}
                    <div
                      data-testid="schedule-live-summary"
                      className="rounded-lg border border-red-200/80 bg-red-50/60 px-3 py-2 font-display text-xs font-bold text-red-950"
                    >
                      {formattedSummaryLine}
                    </div>
                  </div>
                )}

                {isAdmin && (
                  <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/50 p-3">
                    {scheduleMode === 'weekly' && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block font-bold text-stone-700">
                            {tr('Ngày bắt đầu áp dụng', 'Effective From')}
                          </label>
                          <CalendarDatePicker
                            testId="schedule-effective-from-input"
                            ariaLabel={tr('Ngày bắt đầu áp dụng', 'Effective From')}
                            value={effectiveFrom}
                            onOpenChange={setDatePickerOpen}
                            onChange={setEffectiveFrom}
                          />
                        </div>

                        <div>
                          <label className="mb-1 block font-bold text-stone-700">
                            {tr('Ngày kết thúc (Tùy chọn)', 'Effective Until (Optional)')}
                          </label>
                          <CalendarDatePicker
                            testId="schedule-effective-until-input"
                            ariaLabel={tr('Ngày kết thúc', 'Effective Until')}
                            value={effectiveUntil}
                            allowClear
                            placeholder={tr('Không đặt ngày kết thúc', 'No end date')}
                            onOpenChange={setDatePickerOpen}
                            onChange={setEffectiveUntil}
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block font-bold text-stone-700">
                        <Video className="mr-1 inline h-3.5 w-3.5 text-stone-500" />
                        {tr('Link phòng học (tùy chọn)', 'Live classroom link (optional)')}
                      </label>
                      <input
                        type="text"
                        inputMode="url"
                        data-testid="schedule-meeting-url-input"
                        value={meetingUrl}
                        onChange={(e) => setMeetingUrl(e.target.value)}
                        placeholder={tr('https://zoom.us/j/... hoặc để trống', 'https://zoom.us/j/... or leave blank')}
                        className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                      />
                    </div>

                    {false && !isCreateMode && classItem?.scheduleConfig?.teacherWeeklyLocked && (
                      <div
                        data-testid="admin-teacher-weekly-lock-strip"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/80 px-3 py-2 text-xs"
                      >
                        <span className="inline-flex items-center gap-1.5 font-bold text-amber-950">
                          <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                          {tr(
                            'Giáo viên đã dùng lượt chỉnh lịch cố định 1 lần',
                            'Teacher has used their 1-time weekly schedule edit'
                          )}
                        </span>
                        <label className="flex cursor-pointer items-center gap-1.5 font-extrabold text-amber-900">
                          <input
                            type="checkbox"
                            data-testid="admin-unlock-teacher-weekly-btn"
                            checked={adminUnlockRequested}
                            onChange={(e) => setAdminUnlockRequested(e.target.checked)}
                            className="h-4 w-4 rounded accent-amber-700"
                          />
                          <span>
                            {tr('Mở khóa cho GV chỉnh lại 1 lần', 'Unlock for 1 teacher re-edit')}
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          ) : (
            <div
              data-testid={isAdmin ? 'admin-current-weekly-summary' : 'teacher-current-weekly-summary'}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2"
            >
              <div className="min-w-0 flex-1 font-display text-xs font-bold text-stone-800">
                {formattedSummaryLine}
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('weekly')}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-extrabold text-red-800 hover:bg-red-50"
              >
                {!isAdmin && isTeacherWeeklyLocked && <Lock className="h-3 w-3" />}
                <span>
                  {!isAdmin && isTeacherWeeklyLocked
                    ? tr('Xem lịch cố định', 'View weekly schedule')
                    : tr('Sửa lịch tuần', 'Edit weekly')}
                </span>
              </button>
            </div>
          )}

          {/* Section 3: Date-specific Exceptions (Postpone / Cancel / Reschedule / Holiday) */}
          {activeTab === 'single' && (
            <div className="overflow-hidden rounded-xl border-2 border-amber-500/80 bg-amber-50/35 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-600 px-3.5 py-2 text-white">
              <div className="flex items-center gap-1.5">
                <CalendarClock className="h-4 w-4 shrink-0" />
                <p className="font-display text-xs font-extrabold sm:text-[13px]">
                  {isAdmin
                    ? tr(
                        'Ngoại lệ theo ngày (Đổi giờ 1 buổi / Hoãn / Nghỉ lễ / Hủy buổi)',
                        'Date Exceptions (Reschedule / Postpone / Holiday / Cancel)'
                      )
                    : tr(
                        'Đổi giờ / Hoãn / Hủy một buổi',
                        'Reschedule / Postpone / Cancel a Session'
                      )}
                </p>
              </div>
              {exceptions.length > 0 && (
                <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white">
                  {tr(`${exceptions.length} buổi chỉnh`, `${exceptions.length} updated`)}
                </span>
              )}
            </div>

            <div className="space-y-2.5 p-3">
              {excDateSlots.length >= 2 && (
                <div className="rounded-lg border border-amber-300/80 bg-white/90 p-2.5">
                  <label className="mb-1 block text-[11px] font-bold text-amber-950">
                    {tr('Áp dụng cho ca học nào trong ngày?', 'Apply to which shift on this day?')}
                  </label>
                  <select
                    data-testid="exception-target-shift-select"
                    value={newExcOriginalStartTime}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewExcOriginalStartTime(val);
                      const matched = excDateSlots.find((sl) => sl.startTime === val);
                      if (matched) {
                        setNewExcStartTime(matched.startTime);
                        setNewExcEndTime(matched.endTime);
                      }
                    }}
                    className="h-[36px] w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-900"
                  >
                    {excDateSlots.map((sl, sIdx) => (
                      <option key={`${sl.dayOfWeek}-${sl.startTime}-${sIdx}`} value={sl.startTime}>
                        {tr(
                          `Ca ${sIdx + 1} (${sl.startTime}–${sl.endTime})`,
                          `Shift ${sIdx + 1} (${sl.startTime}–${sl.endTime})`
                        )}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-amber-950">
                    {tr('Ngày buổi học gốc', 'Original Session Date')}
                  </label>
                  <CalendarDatePicker
                    testId="exception-date-input"
                    ariaLabel={tr('Ngày buổi học gốc', 'Original Session Date')}
                    accent="amber"
                    value={newExcDate}
                    onOpenChange={setDatePickerOpen}
                    onChange={setNewExcDate}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-amber-950">
                    {tr('Loại thay đổi', 'Exception Type')}
                  </label>
                  <select
                    data-testid="exception-type-select"
                    value={newExcType}
                    onChange={(e) =>
                      setNewExcType(e.target.value as ClassScheduleException['type'])
                    }
                    className="h-[36px] w-full rounded-lg border border-amber-300 bg-white px-2 py-1.5 text-xs font-semibold text-stone-900"
                  >
                    <option value="postponed">{tr('Hoãn buổi học', 'Postpone session')}</option>
                    <option value="cancelled">{tr('Hủy buổi học', 'Cancel session')}</option>
                    <option value="holiday">{tr('Nghỉ lễ', 'Holiday')}</option>
                    <option value="rescheduled">{tr('Đổi giờ / Đổi ngày', 'Reschedule time/date')}</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-amber-950">
                    {tr('Lý do / Ghi chú gửi học viên', 'Reason / Note for students')}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      data-testid="exception-note-input"
                      value={newExcNote}
                      onChange={(e) => setNewExcNote(e.target.value)}
                      placeholder={tr('VD: Nghỉ lễ / Đổi giờ sang 20:00', 'e.g., Public holiday / Moved to 20:00')}
                      className="h-[36px] min-w-0 flex-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      data-testid="add-exception-btn"
                      onClick={handleAddException}
                      className="h-[36px] shrink-0 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-extrabold text-white shadow-2xs hover:bg-amber-800"
                    >
                      {tr('+ Thêm', '+ Add')}
                    </button>
                  </div>
                </div>
              </div>

              {newExcType === 'rescheduled' && (
                <div className="grid grid-cols-1 gap-2 rounded-lg border border-amber-300/80 bg-white/90 p-2.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-amber-950">
                      {tr('Ngày học bù (Tùy chọn)', 'Makeup Date (Optional)')}
                    </label>
                    <CalendarDatePicker
                      testId="exception-new-date-input"
                      ariaLabel={tr('Ngày học bù', 'Makeup Date')}
                      accent="amber"
                      allowClear
                      placeholder={tr('Giữ nguyên ngày gốc', 'Keep original date')}
                      value={newExcNewDate}
                      onOpenChange={setDatePickerOpen}
                      onChange={setNewExcNewDate}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-amber-950">
                      {tr('Giờ bắt đầu mới', 'New Start Time')}
                    </label>
                    <ScrollTimePicker
                      testId="exception-new-start-input"
                      ariaLabel={tr('Giờ bắt đầu mới', 'New Start Time')}
                      accent="amber"
                      value={newExcStartTime}
                      onChange={(nextStart) => {
                        setNewExcStartTime(nextStart);
                        if (/^\d{2}:\d{2}$/.test(nextStart)) {
                          setNewExcEndTime(shiftTimeByMinutes(nextStart, defaultDurationMins));
                        }
                      }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-amber-950">
                      {tr('Giờ kết thúc mới', 'New End Time')}
                    </label>
                    <ScrollTimePicker
                      testId="exception-new-end-input"
                      ariaLabel={tr('Giờ kết thúc mới', 'New End Time')}
                      accent="amber"
                      value={newExcEndTime}
                      onChange={setNewExcEndTime}
                    />
                  </div>
                </div>
              )}

              {exceptions.length > 0 && (
                <div data-testid="schedule-exceptions-list" className="space-y-1.5 pt-1">
                  {exceptions.map((exc, excIdx) => (
                    <div
                      key={`${exc.date}-${exc.originalStartTime || 'all'}-${excIdx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-stone-900">
                          {formatYmdToVnDisplay(exc.date) || exc.date}
                        </span>
                        {exc.originalStartTime && (
                          <span className="ml-1.5 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-700">
                            {tr(`Ca ${exc.originalStartTime}`, `Shift ${exc.originalStartTime}`)}
                          </span>
                        )}
                        <span className="mx-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                          {exceptionTypeLabels[exc.type] || exc.type}
                        </span>
                        {exc.type === 'rescheduled' && (
                          <span className="text-[11px] font-semibold text-stone-700">
                            → {formatYmdToVnDisplay(exc.newDate || exc.date) || exc.newDate || exc.date} ({exc.startTime}–{exc.endTime})
                          </span>
                        )}
                        {exc.note && (
                          <span className="ml-1.5 text-[11px] text-stone-500">• {exc.note}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setExceptions((prev) => prev.filter((_, i) => i !== excIdx))
                        }
                        className="text-stone-400 hover:text-red-700"
                        aria-label={tr(`Xóa ngoại lệ ngày ${exc.date}`, `Delete exception for ${exc.date}`)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          )}

          {/* Section 3b: Add Extra One-Off Sessions (Makeup / Intensive) */}
          {activeTab === 'single' && (!isAdmin || scheduleMode === 'weekly') && (
            <div className="overflow-hidden rounded-xl border-2 border-blue-600/80 bg-blue-50/35 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-blue-700 px-3.5 py-2 text-white">
                <div className="flex items-center gap-1.5">
                  <Plus className="h-4 w-4 shrink-0" />
                  <p className="font-display text-xs font-extrabold sm:text-[13px]">
                    {tr(
                      'Thêm buổi học lẻ (học bù / tăng cường)',
                      'Add Extra Session (Makeup / Intensive)'
                    )}
                  </p>
                </div>
                {customSessions.length > 0 && (
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white">
                    {tr(`${customSessions.length} buổi lẻ`, `${customSessions.length} extra`)}
                  </span>
                )}
              </div>

              <div className="space-y-2.5 p-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-blue-950">
                      {tr('Ngày học thêm', 'Extra Session Date')}
                    </label>
                    <CalendarDatePicker
                      testId="extra-session-date-input"
                      ariaLabel={tr('Ngày học thêm', 'Extra Session Date')}
                      accent="blue"
                      value={newExtraDate}
                      onOpenChange={setDatePickerOpen}
                      onChange={setNewExtraDate}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-blue-950">
                      {tr('Giờ bắt đầu', 'Start Time')}
                    </label>
                    <ScrollTimePicker
                      testId="extra-session-start-input"
                      ariaLabel={tr('Giờ bắt đầu buổi thêm', 'Extra Session Start Time')}
                      accent="blue"
                      value={newExtraStartTime}
                      onChange={(nextStart) => {
                        setNewExtraStartTime(nextStart);
                        if (/^\d{2}:\d{2}$/.test(nextStart)) {
                          setNewExtraEndTime(shiftTimeByMinutes(nextStart, defaultDurationMins));
                        }
                      }}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-blue-950">
                      {tr('Giờ kết thúc', 'End Time')}
                    </label>
                    <ScrollTimePicker
                      testId="extra-session-end-input"
                      ariaLabel={tr('Giờ kết thúc buổi thêm', 'Extra Session End Time')}
                      accent="blue"
                      value={newExtraEndTime}
                      onChange={setNewExtraEndTime}
                    />
                  </div>

                  <div className="flex flex-col justify-end">
                    <button
                      type="button"
                      data-testid="add-extra-session-btn"
                      onClick={handleAddExtraSession}
                      className="inline-flex h-[36px] items-center justify-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-extrabold text-white shadow-2xs hover:bg-blue-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{tr('Thêm buổi', 'Add session')}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-blue-950">
                    {tr('Ghi chú buổi thêm (tùy chọn)', 'Note for extra session (optional)')}
                  </label>
                  <input
                    type="text"
                    data-testid="extra-session-title-input"
                    value={newExtraTitle}
                    onChange={(e) => setNewExtraTitle(e.target.value)}
                    placeholder={tr('VD: Ôn tập trước thi / Học bù', 'e.g., Pre-exam review / Makeup')}
                    className="h-[36px] w-full rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>

                {customSessions.length > 0 && (
                  <div data-testid="extra-sessions-list" className="space-y-1.5 pt-1">
                    {customSessions.map((cs, idx) => (
                      <div
                        key={`${cs.date}-${cs.startTime}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-stone-900">
                            {formatYmdToVnDisplay(cs.date) || cs.date}
                          </span>
                          <span className="mx-1.5 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-900">
                            {cs.startTime}–{cs.endTime || '20:30'}
                          </span>
                          {cs.title && (
                            <span className="text-[11px] text-stone-600">• {cs.title}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setCustomSessions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-stone-400 hover:text-red-700"
                          aria-label={tr(`Xóa buổi thêm ngày ${cs.date}`, `Delete extra session on ${cs.date}`)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Section 4: Upcoming Sessions Preview */}
          <div
            data-testid="schedule-upcoming-preview"
            className="rounded-xl border border-stone-200 bg-stone-50/80 p-3"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="font-display text-xs font-bold text-stone-900">
                {tr('Xem trước các buổi học sắp tới', 'Upcoming Sessions Preview')}
              </span>
              <span className="text-[11px] text-stone-500">
                {tr('Tự động nhắc trước 30 phút (Giờ VN)', 'Auto-remind 30m prior (VN time)')}
              </span>
            </div>

            {previewSessions.length === 0 ? (
              <p className="py-2 text-center text-xs text-stone-500">
                {tr('Chưa có buổi học sắp tới được xác nhận.', 'No upcoming confirmed sessions yet.')}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {previewSessions.map((s, idx) => {
                  const isCancelledOrPostponed =
                    s.status === 'cancelled' || s.status === 'postponed' || s.status === 'holiday';
                  return (
                    <div
                      key={`${s.date}-${idx}`}
                      className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
                        isCancelledOrPostponed
                          ? 'border-stone-200 bg-stone-100 text-stone-400 line-through'
                          : 'border-emerald-200 bg-white text-stone-800'
                      }`}
                    >
                      <div>
                        <p className="font-bold">
                          {s.dayLabel}, {formatYmdToVnDisplay(s.date) || s.date}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {s.startTime} – {s.endTime}
                          {s.note ? ` • ${s.note}` : ''}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isCancelledOrPostponed
                            ? 'bg-stone-200 text-stone-600'
                            : s.status === 'rescheduled'
                            ? 'bg-amber-100 text-amber-900'
                            : s.status === 'extra'
                            ? 'bg-sky-100 text-sky-900'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {isCancelledOrPostponed
                          ? exceptionTypeLabels[s.status as ClassScheduleException['type']]
                          : s.status === 'rescheduled'
                          ? tr('Đã đổi giờ', 'Rescheduled')
                          : s.status === 'extra'
                          ? tr('Buổi bổ sung', 'Extra session')
                          : tr('Sẽ nhắc giờ', 'Will notify')}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Audit log info & notify checkbox */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-700">
              <input
                type="checkbox"
                checked={notifyMembers}
                onChange={(e) => setNotifyMembers(e.target.checked)}
                className="h-4 w-4 rounded accent-red-800"
              />
              <span>
                {tr(
                  'Thông báo cho học viên & giáo viên trong lớp khi thay đổi lịch',
                  'Notify students & teacher when schedule changes'
                )}
              </span>
            </label>

            {classItem?.scheduleConfig?.updatedBy && (
              <span className="inline-flex items-center gap-1 text-[11px] text-stone-500">
                <History className="h-3 w-3" />
                {tr('Cập nhật bởi:', 'Updated by:')} {classItem.scheduleConfig.updatedBy}
              </span>
            )}
          </div>

          {((isAdmin &&
            (scheduleOverlaps.teacherConflicts.length > 0 ||
              scheduleOverlaps.studentConflicts.length > 0)) ||
            (!isAdmin && scheduleOverlaps.teacherConflicts.length > 0)) && (
            <div
              data-testid="schedule-overlap-warning"
              className="space-y-1.5 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-950"
            >
              <p className="flex items-center gap-1.5 font-bold text-red-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" />
                <span>
                  {tr(
                    'Cảnh báo trùng lịch học (vẫn có thể lưu nếu bạn chủ động sắp xếp):',
                    'Schedule conflict warning (you can still save if intentional):'
                  )}
                </span>
              </p>
              {scheduleOverlaps.teacherConflicts.slice(0, 4).map((c, idx) => (
                <p key={`t-${c.classId}-${c.dayOfWeek}-${idx}`} className="text-[11px] font-semibold">
                  • {tr('Trùng giờ giáo viên với lớp', 'Teacher overlap with class')}{' '}
                  <strong>{c.classId}</strong> ({c.dayLabel}, {c.otherTime})
                </p>
              ))}
              {isAdmin &&
                scheduleOverlaps.studentConflicts.slice(0, 4).map((c, idx) => (
                  <p key={`s-${c.classId}-${c.dayOfWeek}-${idx}`} className="text-[11px] font-semibold">
                    • {tr('Học viên', 'Student')} <strong>{c.studentName}</strong>{' '}
                    {tr('trùng giờ với lớp', 'overlaps with class')} <strong>{c.classId}</strong> (
                    {c.dayLabel}, {c.otherTime})
                  </p>
                ))}
            </div>
          )}

          {/* 2-Step Confirmation Box before locking Teacher's 1-time Weekly Schedule edit */}
          {!isAdmin && !isTeacherWeeklyLocked && weeklyDirty && pendingWeeklyLockConfirm && (
            <div
              data-testid="teacher-weekly-confirm-box"
              className="space-y-2.5 rounded-xl border-2 border-amber-500 bg-amber-50 p-3.5 shadow-sm"
            >
              <div className="flex items-start gap-2">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                <div className="space-y-1">
                  <p className="font-display text-xs font-extrabold text-amber-950">
                    {tr('Xác nhận chốt Lịch cố định hằng tuần?', 'Confirm locking Weekly Schedule?')}
                  </p>
                  <p className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 font-display text-xs font-bold text-red-950">
                    {formattedSummaryLine}
                  </p>
                  <p className="text-[11px] leading-relaxed text-amber-900">
                    {tr(
                      'Vui lòng kiểm tra kỹ — sau khi xác nhận hệ thống sẽ khóa lịch cố định (chỉ được sửa 1 lần khi nhận lớp). Sau này phát sinh hoãn hoặc đổi lịch dạy vui lòng bấm vào tab "Đổi / Thêm 1 buổi lẻ".',
                      'Please double-check — once confirmed, the weekly schedule locks permanently. Use the "Single Session / Makeup" tab for future session changes.'
                    )}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingWeeklyLockConfirm(false)}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  {tr('Kiểm tra lại', 'Review again')}
                </button>
                <button
                  type="button"
                  data-testid="confirm-teacher-weekly-lock-btn"
                  disabled={isSubmitting}
                  onClick={() => {
                    void handleConfirmWeeklyLockSave();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-2xs hover:bg-amber-800 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    {isSubmitting
                      ? tr('Đang lưu...', 'Saving...')
                      : tr('Xác nhận chốt & Lưu', 'Confirm Lock & Save')}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 border-t border-stone-200 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            {!(
              !isAdmin &&
              !isTeacherWeeklyLocked &&
              weeklyDirty &&
              pendingWeeklyLockConfirm
            ) && (
              <button
                type="submit"
                data-testid="save-class-schedule-btn"
                disabled={isSubmitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-red-900 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {isSubmitting
                    ? tr('Đang lưu...', 'Saving...')
                    : isCreateMode
                      ? tr('Tạo lớp & Lưu lịch học', 'Create Class & Save')
                      : tr('Lưu lịch học', 'Save Schedule')}
                </span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
