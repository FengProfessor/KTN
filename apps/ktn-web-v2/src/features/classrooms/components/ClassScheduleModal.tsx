import React, { useState, useMemo, useEffect } from 'react';
import {
  Calendar,
  CalendarClock,
  Clock,
  Globe,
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

function parseHHMMToMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mins = Number(m[2]);
  if (h < 0 || h > 23 || mins < 0 || mins > 59) return null;
  return h * 60 + mins;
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
  slots: Record<string, { startTime: string; endTime: string }>,
  fallbackStart: string,
  fallbackEnd: string,
  lang: AppLanguage,
  tr: (vi: string, en: string) => string
): string {
  if (days.length === 0) {
    return tr(
      `Lớp ${code} — Chưa chọn đủ Thứ và Giờ học`,
      `Class ${code} — Select days & class times`
    );
  }
  const sortedDays = [...days].sort((a, b) => (DAY_SORT_ORDER[a] || 9) - (DAY_SORT_ORDER[b] || 9));
  const resolved = sortedDays.map((d) => {
    const sl = slots[String(d)];
    const st = sl?.startTime || fallbackStart;
    const et = sl?.endTime || fallbackEnd;
    return { day: d, st, et, range: st && et ? `${st}–${et}` : '' };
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
  const dayStr = sortedDays.map((d) => formatDayLabelByLang(d, lang)).join(' & ');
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
  onClose: () => void;
  onSaveClassAndSchedule: (payload: {
    isCreateClass: boolean;
    clientRequestId?: string;
    classCode: string;
    className: string;
    teacherCode?: string;
    teacherEmail?: string;
    totalLessons?: number;
    schedulePayload: {
      classCode: string;
      daysOfWeek: number[];
      startTime: string;
      endTime: string;
      scheduleSlots?: Record<string, { startTime: string; endTime: string }>;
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

  // Schedule fields — NEVER pre-fill fake "19:30 Thứ 3 & Thứ 6" for unconfirmed classes!
  const [scheduleMode, setScheduleMode] = useState<'weekly' | 'custom_sessions'>('weekly');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([]);
  const [startTime, setStartTime] = useState<string>('');
  const [endTime, setEndTime] = useState<string>('');
  const [scheduleSlots, setScheduleSlots] = useState<
    Record<string, { startTime: string; endTime: string }>
  >({});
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

  // Teacher flexible weekly editor state
  const [teacherTab, setTeacherTab] = useState<'weekly' | 'single'>('weekly');
  const [weeklyRows, setWeeklyRows] = useState<WeeklySessionRow[]>([]);
  const [weeklyDirty, setWeeklyDirty] = useState<boolean>(false);
  const [pendingWeeklyLockConfirm, setPendingWeeklyLockConfirm] = useState<boolean>(false);
  const [adminUnlockRequested, setAdminUnlockRequested] = useState<boolean>(false);
  const isTeacherWeeklyLocked = !isAdmin && Boolean(classItem?.scheduleConfig?.teacherWeeklyLocked);

  // Exceptions (rescheduled / postponed / holiday / cancelled)
  const [exceptions, setExceptions] = useState<ClassScheduleException[]>([]);
  const [newExcDate, setNewExcDate] = useState<string>(todayStr);
  const [newExcType, setNewExcType] = useState<ClassScheduleException['type']>(
    role === 'teacher' ? 'rescheduled' : 'postponed'
  );
  const [newExcStartTime, setNewExcStartTime] = useState<string>('19:30');
  const [newExcEndTime, setNewExcEndTime] = useState<string>('20:30');
  const [newExcNewDate, setNewExcNewDate] = useState<string>('');
  const [newExcNote, setNewExcNote] = useState<string>('');

  const [formError, setFormError] = useState<string>('');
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
    if (!open) return;
    setFormError('');
    setStatusManuallyChanged(false);
    setTeacherTab(!isAdmin && Boolean(classItem?.scheduleConfig?.teacherWeeklyLocked) ? 'single' : 'weekly');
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
      setScheduleMode('weekly');
      setDaysOfWeek([]);
      setStartTime('');
      setEndTime('');
      setScheduleSlots({});
      setEffectiveFrom(todayStr);
      setEffectiveUntil('');
      setMeetingUrl('');
      setStatus('unconfirmed');
      setCustomSessions([]);
      setExceptions([]);
      setWeeklyRows([{ id: 'wrow-init-0', dayOfWeek: -1, startTime: '19:30', endTime: '20:30' }]);
      return;
    }

    setClassCode(classItem.id || '');
    setClassName(classItem.name || tr(`Lớp ${classItem.id}`, `Class ${classItem.id}`));
    setSelectedTeacherEmail(classItem.teacher_email || '');
    setTotalLessons(Number(classItem.total_lessons) || 25);

    const cfg: ClassScheduleConfig | null | undefined = classItem.scheduleConfig;
    const defaultStart = cfg?.startTime || '19:30';
    const defaultEnd = cfg?.endTime || '20:30';
    setNewExcDate(todayStr);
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
      const normalizeIncomingSlots = (
        raw: ClassScheduleConfig['scheduleSlots']
      ): Record<string, { startTime: string; endTime: string }> => {
        if (Array.isArray(raw)) {
          const out: Record<string, { startTime: string; endTime: string }> = {};
          for (const sl of raw) {
            const dow = Number(sl?.dayOfWeek);
            if (Number.isInteger(dow) && dow >= 0 && dow <= 6 && sl?.startTime) {
              out[String(dow)] = {
                startTime: String(sl.startTime),
                endTime: String(sl.endTime || cfg.endTime || '20:30'),
              };
            }
          }
          return out;
        }
        if (raw && typeof raw === 'object') {
          const out: Record<string, { startTime: string; endTime: string }> = {};
          for (const [key, val] of Object.entries(raw as Record<string, { startTime?: string; endTime?: string; dayOfWeek?: number }>)) {
            const dow = Number(val?.dayOfWeek ?? key);
            if (Number.isInteger(dow) && dow >= 0 && dow <= 6 && val?.startTime) {
              out[String(dow)] = {
                startTime: String(val.startTime),
                endTime: String(val.endTime || cfg.endTime || '20:30'),
              };
            }
          }
          return out;
        }
        return {};
      };
      const normalizedIncoming = normalizeIncomingSlots(cfg.scheduleSlots);
      setScheduleSlots(normalizedIncoming);
      setEffectiveFrom(cfg.effectiveFrom || todayStr);
      setEffectiveUntil(cfg.effectiveUntil || '');
      setMeetingUrl(sanitizeMeetingUrl(cfg.meetingUrl || ''));
      setStatus(cfg.status || 'confirmed');
      setCustomSessions(Array.isArray(cfg.customSessions) ? cfg.customSessions : []);
      setExceptions(Array.isArray(cfg.exceptions) ? cfg.exceptions : []);

      const initialWeekDays = Array.from(
        new Set([
          ...(Array.isArray(cfg.daysOfWeek) ? cfg.daysOfWeek.map(Number) : []),
          ...Object.keys(normalizedIncoming).map(Number),
        ].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
      ).sort((a, b) => (DAY_SORT_ORDER[a] || 9) - (DAY_SORT_ORDER[b] || 9));
      if (savedMode === 'weekly' && initialWeekDays.length > 0) {
        setWeeklyRows(
          initialWeekDays.map((d, idx) => ({
            id: `wrow-init-${d}-${idx}`,
            dayOfWeek: d,
            startTime: normalizedIncoming[String(d)]?.startTime || cfg.startTime || '19:30',
            endTime: normalizedIncoming[String(d)]?.endTime || cfg.endTime || '20:30',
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
      setScheduleSlots({});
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

  const toggleDayOfWeek = (day: number) => {
    const removing = daysOfWeek.includes(day);
    const next = removing
      ? daysOfWeek.filter((d) => d !== day)
      : [...daysOfWeek, day].sort((a, b) => (DAY_SORT_ORDER[a] || 9) - (DAY_SORT_ORDER[b] || 9));
    setDaysOfWeek(next);
    if (removing) {
      setScheduleSlots((slots) => {
        if (!slots[String(day)]) return slots;
        const copy = { ...slots };
        delete copy[String(day)];
        return copy;
      });
    }
    if (!statusManuallyChanged) {
      if (next.length > 0) {
        if (!startTime) setStartTime('19:30');
        if (!endTime) setEndTime('20:30');
        setStatus('confirmed');
      } else {
        setStatus('unconfirmed');
      }
    }
  };

  const handleApplyLegacySuggestion = () => {
    const sug = classItem?.suggestedFromLegacyText;
    if (!sug) return;
    const sugStart = sug.startTime || '19:30';
    const sugEnd = sug.endTime || '20:30';
    if (Array.isArray(sug.daysOfWeek) && sug.daysOfWeek.length > 0) {
      setDaysOfWeek(sug.daysOfWeek);
      if (!isAdmin) {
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
    }
    if (sug.startTime) setStartTime(sug.startTime);
    if (sug.endTime) setEndTime(sug.endTime);
    setStatus('confirmed');
    setFormError('');
  };

  const handleAddWeeklyRow = () => {
    if (weeklyRows.length >= 7) return;
    const usedDays = weeklyRows
      .map((r) => r.dayOfWeek)
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    const nextDay = pickSmartNextWeekday(usedDays);
    const lastRow = weeklyRows[weeklyRows.length - 1];
    const nextStart = lastRow?.startTime || startTime || '19:30';
    const nextEnd = lastRow?.endTime || endTime || '20:30';
    setWeeklyRows((prev) => [
      ...prev,
      {
        id: `wrow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dayOfWeek: nextDay,
        startTime: nextStart,
        endTime: nextEnd,
      },
    ]);
    setWeeklyDirty(true);
    setPendingWeeklyLockConfirm(false);
    setFormError('');
  };

  const handleUpdateWeeklyRowDay = (rowId: string, nextDay: number) => {
    setWeeklyRows((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? {
              ...row,
              dayOfWeek: nextDay,
              startTime: row.startTime || startTime || '19:30',
              endTime: row.endTime || endTime || '20:30',
            }
          : row
      )
    );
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
    setWeeklyRows((prev) => prev.filter((row) => row.id !== rowId));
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
    const item: ClassScheduleException = {
      date: newExcDate,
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
    setExceptions((prev) => [...prev.filter((e) => e.date !== newExcDate), item]);
    setNewExcNote('');
  };

  const activeWeeklyState = useMemo(() => {
    if (isAdmin) {
      return {
        daysOfWeek,
        scheduleSlots,
        startTime,
        endTime,
        scheduleMode,
        status,
      };
    }
    const dedupMap = new Map<number, WeeklySessionRow>();
    for (const r of weeklyRows) {
      if (Number.isInteger(r.dayOfWeek) && r.dayOfWeek >= 0 && r.dayOfWeek <= 6 && !dedupMap.has(r.dayOfWeek)) {
        dedupMap.set(r.dayOfWeek, r);
      }
    }
    const sortedValidRows = Array.from(dedupMap.values()).sort(
      (a, b) => (DAY_SORT_ORDER[a.dayOfWeek] || 9) - (DAY_SORT_ORDER[b.dayOfWeek] || 9)
    );
    if (weeklyDirty || (scheduleMode === 'weekly' && sortedValidRows.length > 0)) {
      const activeSlotsMap: Record<string, { startTime: string; endTime: string }> = {};
      for (const r of sortedValidRows) {
        activeSlotsMap[String(r.dayOfWeek)] = {
          startTime: r.startTime || '19:30',
          endTime: r.endTime || '20:30',
        };
      }
      return {
        daysOfWeek: sortedValidRows.map((r) => r.dayOfWeek),
        scheduleSlots: activeSlotsMap,
        startTime: sortedValidRows[0]?.startTime || '',
        endTime: sortedValidRows[0]?.endTime || '',
        scheduleMode:
          weeklyDirty && sortedValidRows.length > 0 ? ('weekly' as const) : scheduleMode,
        status:
          sortedValidRows.length > 0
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

    const excByDate = new Map<string, ClassScheduleException>();
    for (const exc of exceptions) {
      if (!exc?.date) continue;
      if (exc.type === 'rescheduled' && exc.newDate && exc.newDate !== exc.date) {
        excByDate.set(exc.date, {
          ...exc,
          type: 'postponed',
          note: exc.note || tr(`Đổi lịch sang ${exc.newDate}`, `Rescheduled to ${exc.newDate}`),
        });
        excByDate.set(exc.newDate, {
          ...exc,
          date: exc.newDate,
          type: 'rescheduled',
        });
      } else {
        excByDate.set(exc.date, exc);
      }
    }

    if (activeWeeklyState.scheduleMode === 'custom_sessions') {
      if (activeWeeklyState.status !== 'confirmed') return [];
      for (const cs of customSessions) {
        if (!cs.date || !cs.startTime) continue;
        const exc = excByDate.get(cs.date);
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

    const emittedSlots = new Set<string>();
    if (
      activeWeeklyState.status === 'confirmed' &&
      activeWeeklyState.daysOfWeek.length > 0 &&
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
        const exc = excByDate.get(dateStr);
        const isExtraRescheduled = Boolean(exc && exc.type === 'rescheduled');
        if (!activeWeeklyState.daysOfWeek.includes(jsDay) && !isExtraRescheduled) continue;

        const targetDate = dateStr;
        const targetIsoDay = getIsoDayFromDateStr(targetDate);
        const daySlot = activeWeeklyState.scheduleSlots[String(jsDay)];
        const st = exc?.startTime || daySlot?.startTime || activeWeeklyState.startTime;
        const et = exc?.endTime || daySlot?.endTime || activeWeeklyState.endTime;
        emittedSlots.add(`${targetDate}|${st}`);
        results.push({
          date: targetDate,
          dayLabel: formatDayLabelByLang(targetIsoDay, lang),
          startTime: st,
          endTime: et,
          status: exc ? exc.type : 'scheduled',
          note: exc?.note,
        });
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
    const uniq = new Set(
      weeklyRows.map((r) => r.dayOfWeek).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    );
    return uniq.size;
  }, [weeklyRows]);

  if (!open) return null;

  const buildValidatedSubmission = () => {
    setFormError('');

    const cleanCode = normalizeClassCodeInput(classCode || classItem?.id || '', true);
    if (!cleanCode) {
      setFormError(
        tr('Vui lòng nhập mã lớp (ví dụ: YCT2-04).', 'Please enter class code (e.g., YCT2-04).')
      );
      return null;
    }

    if (isAdmin && status === 'confirmed') {
      if (scheduleMode === 'weekly') {
        if (daysOfWeek.length === 0) {
          setFormError(
            tr(
              'Vui lòng chọn ít nhất một Thứ trong tuần cho lịch học chính thức.',
              'Please select at least one day of the week for the official schedule.'
            )
          );
          return null;
        }
        if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
          setFormError(
            tr(
              'Vui lòng chọn Giờ bắt đầu và Giờ kết thúc hợp lệ (HH:mm).',
              'Please select valid Start Time and End Time (HH:mm).'
            )
          );
          return null;
        }
      } else if (customSessions.length === 0) {
        setFormError(
          tr(
            'Vui lòng thêm ít nhất 1 buổi học cho chế độ lịch riêng từng buổi.',
            'Please add at least 1 session for custom session mode.'
          )
        );
        return null;
      }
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
    let submitMode: 'weekly' | 'custom_sessions' = scheduleMode;
    let submitStatus: 'confirmed' | 'unconfirmed' | 'paused' = status;
    const normalizedScheduleSlots: Record<string, { startTime: string; endTime: string }> = {};

    if (!isAdmin) {
      if (!isTeacherWeeklyLocked && weeklyDirty) {
        const seenDays = new Set<number>();
        for (let i = 0; i < weeklyRows.length; i++) {
          const r = weeklyRows[i];
          if (!Number.isInteger(r.dayOfWeek) || r.dayOfWeek < 0 || r.dayOfWeek > 6) {
            setFormError(
              tr(
                `Vui lòng chọn Thứ cho Buổi ${i + 1} hoặc xóa dòng thừa.`,
                `Please select a weekday for Session ${i + 1} or remove the extra row.`
              )
            );
            setTeacherTab('weekly');
            return null;
          }
          if (seenDays.has(r.dayOfWeek)) {
            setFormError(
              tr(
                'Các buổi trong tuần bị trùng thứ. Vui lòng chọn thứ khác nhau.',
                'Duplicate weekdays detected. Please choose distinct weekdays.'
              )
            );
            setTeacherTab('weekly');
            return null;
          }
          seenDays.add(r.dayOfWeek);
          const sMin = parseHHMMToMinutes(r.startTime);
          const eMin = parseHHMMToMinutes(r.endTime);
          if (sMin === null || eMin === null || eMin <= sMin) {
            setFormError(
              tr(
                `Buổi ${i + 1}: Giờ kết thúc phải sau giờ bắt đầu.`,
                `Session ${i + 1}: End time must be after start time.`
              )
            );
            setTeacherTab('weekly');
            return null;
          }
        }
        const sortedRows = [...weeklyRows].sort(
          (a, b) => (DAY_SORT_ORDER[a.dayOfWeek] || 9) - (DAY_SORT_ORDER[b.dayOfWeek] || 9)
        );
        submitDaysOfWeek = sortedRows.map((r) => r.dayOfWeek);
        for (const r of sortedRows) {
          normalizedScheduleSlots[String(r.dayOfWeek)] = {
            startTime: r.startTime,
            endTime: r.endTime,
          };
        }
        submitStartTime = sortedRows[0]?.startTime || '19:30';
        submitEndTime = sortedRows[0]?.endTime || '20:30';
        submitMode = 'weekly';
        submitStatus = status === 'paused' ? 'paused' : 'confirmed';
      } else if (scheduleMode === 'weekly') {
        for (const d of daysOfWeek) {
          const slot = scheduleSlots[String(d)];
          if (slot && (/^\d{2}:\d{2}$/.test(slot.startTime) || /^\d{2}:\d{2}$/.test(slot.endTime))) {
            normalizedScheduleSlots[String(d)] = {
              startTime: /^\d{2}:\d{2}$/.test(slot.startTime)
                ? slot.startTime
                : startTime || '19:30',
              endTime: /^\d{2}:\d{2}$/.test(slot.endTime) ? slot.endTime : endTime || '20:30',
            };
          }
        }
      }
    } else if (scheduleMode === 'weekly') {
      for (const d of daysOfWeek) {
        const slot = scheduleSlots[String(d)];
        if (slot && (/^\d{2}:\d{2}$/.test(slot.startTime) || /^\d{2}:\d{2}$/.test(slot.endTime))) {
          normalizedScheduleSlots[String(d)] = {
            startTime: /^\d{2}:\d{2}$/.test(slot.startTime)
              ? slot.startTime
              : startTime || '19:30',
            endTime: /^\d{2}:\d{2}$/.test(slot.endTime) ? slot.endTime : endTime || '20:30',
          };
        }
      }
    }

    return {
      isCreateClass: isCreateMode,
      clientRequestId: `${clientRequestIdSeed}:${encodeURIComponent(cleanCode)}`,
      classCode: cleanCode,
      className: (className || tr(`Lớp ${cleanCode}`, `Class ${cleanCode}`)).trim(),
      teacherCode: resolvedSubmitTeacherCode,
      teacherEmail: resolvedSubmitTeacherEmail,
      totalLessons,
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
        ...(!isAdmin ? { teacherWeeklyUpdate: !isTeacherWeeklyLocked && weeklyDirty } : {}),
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

    if (!isAdmin && !isTeacherWeeklyLocked && weeklyDirty && !pendingWeeklyLockConfirm) {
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
                    'Quyền Quản lý: Toàn quyền tạo lớp, phân công giáo viên, xác nhận lịch và hoãn/hủy buổi',
                    'Admin Role: Create classes, assign teachers, confirm schedules & manage exceptions'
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

          {/* Legacy Unconfirmed Schedule Banner (Admin only) */}
          {isAdmin &&
            !isCreateMode &&
            classItem?.legacyScheduleText &&
            classItem?.scheduleStatus !== 'confirmed' && (
              <div
                data-testid="legacy-schedule-suggestion-banner"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 p-3"
              >
                <div>
                  <p className="font-bold text-amber-950">
                    {tr('Lịch văn bản cũ chưa xác nhận:', 'Unconfirmed legacy schedule text:')}{' '}
                    &ldquo;{classItem.legacyScheduleText}&rdquo;
                  </p>
                  <p className="text-[11px] text-amber-800">
                    {tr(
                      'Chưa có lịch chuẩn để nhắc giờ tự động. Bấm chuyển đổi rồi Lưu.',
                      'Convert to structured times to enable reminders, then Save.'
                    )}
                  </p>
                </div>
                {classItem.suggestedFromLegacyText && (
                  <button
                    type="button"
                    data-testid="apply-legacy-schedule-btn"
                    onClick={handleApplyLegacySuggestion}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-800 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-900"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {tr('Chuyển thành lịch chính thức', 'Convert to Official Schedule')}
                  </button>
                )}
              </div>
            )}

          {!isAdmin && (
            <>
              {/* Teacher 2-Tab Switcher */}
              <div
                data-testid="teacher-schedule-tabs"
                className="grid grid-cols-2 gap-1.5 rounded-xl border border-stone-200 bg-stone-100 p-1"
              >
                <button
                  type="button"
                  data-testid="teacher-tab-weekly"
                  onClick={() => setTeacherTab('weekly')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-extrabold transition-colors ${
                    teacherTab === 'weekly'
                      ? 'bg-red-800 text-white shadow-xs'
                      : 'text-stone-700 hover:bg-white/70'
                  }`}
                >
                  {isTeacherWeeklyLocked ? (
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Calendar className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">{tr('Lịch cố định hằng tuần', 'Weekly Schedule')}</span>
                  {validWeeklyCount > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                        teacherTab === 'weekly'
                          ? 'bg-white/20 text-white'
                          : 'bg-red-100 text-red-900'
                      }`}
                    >
                      {tr(`${validWeeklyCount} buổi`, `${validWeeklyCount}`)}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  data-testid="teacher-tab-single"
                  onClick={() => setTeacherTab('single')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-extrabold transition-colors ${
                    teacherTab === 'single'
                      ? 'bg-red-800 text-white shadow-xs'
                      : 'text-stone-700 hover:bg-white/70'
                  }`}
                >
                  <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tr('Đổi / Thêm 1 buổi lẻ', 'Single Session / Makeup')}</span>
                  {exceptions.length + customSessions.length > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                        teacherTab === 'single'
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {exceptions.length + customSessions.length}
                    </span>
                  )}
                </button>
              </div>

              {teacherTab === 'weekly' ? (
                isTeacherWeeklyLocked ? (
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
                          onClick={() => setTeacherTab('single')}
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
                  <div
                    data-testid="teacher-weekly-onetime-notice"
                    className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <div className="space-y-0.5">
                      <p className="font-display text-xs font-extrabold text-amber-950">
                        {tr('Chỉ được chỉnh 1 lần duy nhất khi nhận lớp', 'Editable once only upon class assignment')}
                      </p>
                      <p className="text-[11px] leading-relaxed text-amber-900">
                        {tr(
                          'Vui lòng kiểm tra đúng thứ & giờ từng buổi và sửa ngay lần này — sau khi lưu hệ thống sẽ khóa lại, không tự sửa được nữa. Sau này phát sinh hoãn, đổi lịch dạy hoặc học bù, thầy/cô vui lòng bấm vào tab "Đổi / Thêm 1 buổi lẻ".',
                          'Please verify every weekday and time carefully before saving — once saved, the weekly schedule locks permanently. For future postponements, reschedules, or makeup sessions, please use the "Single Session / Makeup" tab.'
                        )}
                      </p>
                    </div>
                  </div>

                  {classItem?.legacyScheduleText && status !== 'confirmed' && !weeklyDirty && (
                    <div
                      data-testid="legacy-schedule-suggestion-banner"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 p-3"
                    >
                      <div>
                        <p className="font-bold text-amber-950">
                          {tr('Lịch văn bản cũ:', 'Legacy schedule text:')}{' '}
                          &ldquo;{classItem.legacyScheduleText}&rdquo;
                        </p>
                      </div>
                      {classItem.suggestedFromLegacyText && (
                        <button
                          type="button"
                          data-testid="apply-legacy-schedule-btn"
                          onClick={handleApplyLegacySuggestion}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-800 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-900"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {tr('Áp dụng nhanh', 'Quick apply')}
                        </button>
                      )}
                    </div>
                  )}

                  <div
                    data-testid="teacher-weekly-schedule-editor"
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
                      {scheduleMode === 'custom_sessions' && !weeklyDirty && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                          {tr(
                            'Lớp đang dùng lịch riêng từng buổi. Nếu chọn lịch cố định bên dưới và Lưu, lớp sẽ chuyển sang lặp hằng tuần.',
                            'Class currently uses custom session dates. Saving weekly sessions below switches it to weekly recurrence.'
                          )}
                        </p>
                      )}

                      {weeklyRows.map((row, idx) => {
                        const usedByOthers = new Set(
                          weeklyRows
                            .filter((other) => other.id !== row.id && other.dayOfWeek >= 0)
                            .map((other) => other.dayOfWeek)
                        );
                        const startMin = parseHHMMToMinutes(row.startTime);
                        const endMin = parseHHMMToMinutes(row.endTime);
                        const isTimeInvalid =
                          startMin !== null && endMin !== null && endMin <= startMin;
                        const durationMins =
                          startMin !== null && endMin !== null && endMin > startMin
                            ? endMin - startMin
                            : null;

                        return (
                          <div
                            key={row.id}
                            data-testid={`teacher-weekly-row-${idx}`}
                            className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="rounded-md bg-red-800 px-2 py-0.5 text-[11px] font-extrabold text-white">
                                  {tr(`Buổi ${idx + 1}`, `Session ${idx + 1}`)}
                                </span>
                                {isTimeInvalid ? (
                                  <span className="text-[11px] font-bold text-red-700">
                                    {tr('Giờ kết thúc phải sau giờ bắt đầu', 'End time must be after start')}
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
                                  data-testid={`teacher-weekly-remove-${idx}`}
                                  onClick={() => handleRemoveWeeklyRow(row.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50"
                                  aria-label={tr(`Xóa buổi ${idx + 1}`, `Remove session ${idx + 1}`)}
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>{tr('Xóa', 'Delete')}</span>
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[140px_1fr_auto_1fr] sm:items-center">
                              <select
                                data-testid={`teacher-weekly-day-${idx}`}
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
                                  const isUsed = usedByOthers.has(day.value);
                                  return (
                                    <option key={day.value} value={day.value} disabled={isUsed}>
                                      {day.label}
                                      {isUsed ? ` (${tr('đã chọn', 'selected')})` : ''}
                                    </option>
                                  );
                                })}
                              </select>

                              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:contents">
                                <ScrollTimePicker
                                  testId={`teacher-weekly-start-${idx}`}
                                  ariaLabel={tr(`Giờ bắt đầu Buổi ${idx + 1}`, `Session ${idx + 1} start time`)}
                                  value={row.startTime}
                                  onChange={(val) => handleUpdateWeeklyRowStart(row.id, val)}
                                />
                                <span className="text-center font-bold text-stone-400">→</span>
                                <ScrollTimePicker
                                  testId={`teacher-weekly-end-${idx}`}
                                  ariaLabel={tr(`Giờ kết thúc Buổi ${idx + 1}`, `Session ${idx + 1} end time`)}
                                  value={row.endTime}
                                  onChange={(val) => handleUpdateWeeklyRowEnd(row.id, val)}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {weeklyRows.length < 7 && (
                        <button
                          type="button"
                          data-testid="teacher-weekly-add-row-btn"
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
                </div>
                )
              ) : (
                <div
                  data-testid="teacher-current-weekly-summary"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2"
                >
                  <div className="min-w-0 flex-1 font-display text-xs font-bold text-stone-800">
                    {formattedSummaryLine}
                  </div>
                  <button
                    type="button"
                    onClick={() => setTeacherTab('weekly')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-extrabold text-red-800 hover:bg-red-50"
                  >
                    {isTeacherWeeklyLocked && <Lock className="h-3 w-3" />}
                    <span>
                      {isTeacherWeeklyLocked
                        ? tr('Xem lịch cố định', 'View weekly schedule')
                        : tr('Sửa lịch tuần', 'Edit weekly')}
                    </span>
                  </button>
                </div>
              )}
            </>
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
                  disabled={!isCreateMode}
                  value={classCode}
                  onChange={(e) => setClassCode(normalizeClassCodeInput(e.target.value, false))}
                  placeholder={tr('VD: YCT2-04', 'e.g., YCT2-04')}
                  className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-900 disabled:bg-stone-100"
                />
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
            </div>
          )}

          {/* Section 2: Schedule Status & Mode (Admin only) */}
          {isAdmin && (
            <div className="space-y-3 rounded-xl border border-stone-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-red-800" />
                <span className="font-display text-xs font-bold text-stone-900">
                  {tr('Cấu hình giờ học chính thức', 'Official Schedule Settings')}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  data-testid="schedule-status-select"
                  value={status}
                  onChange={(e) => {
                    setStatusManuallyChanged(true);
                    setStatus(e.target.value as 'confirmed' | 'unconfirmed' | 'paused');
                  }}
                  className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-bold text-stone-800"
                >
                  <option value="confirmed">{tr('Đã xác nhận lịch chính thức', 'Confirmed official schedule')}</option>
                  <option value="unconfirmed">{tr('Chưa có lịch học chính thức', 'No official schedule yet')}</option>
                  <option value="paused">{tr('Tạm dừng nhắc lịch', 'Reminders paused')}</option>
                </select>

                <select
                  data-testid="schedule-mode-select"
                  value={scheduleMode}
                  onChange={(e) =>
                    setScheduleMode(e.target.value as 'weekly' | 'custom_sessions')
                  }
                  className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700"
                >
                  <option value="weekly">{tr('Lặp hằng tuần', 'Weekly recurring')}</option>
                  <option value="custom_sessions">{tr('Lịch riêng từng buổi', 'Custom session dates')}</option>
                </select>
              </div>
            </div>

            {scheduleMode === 'weekly' ? (
              <>
                {/* Days of week */}
                <div>
                  <label className="mb-1.5 block font-bold text-stone-700">
                    {tr('Chọn thứ trong tuần *', 'Days of Week *')}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {dayOptions.map((day) => {
                      const active = daysOfWeek.includes(day.value);
                      return (
                        <button
                          key={day.value}
                          type="button"
                          data-testid={`schedule-day-btn-${day.value}`}
                          onClick={() => toggleDayOfWeek(day.value)}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                            active
                              ? 'border-red-800 bg-red-800 text-white shadow-2xs'
                              : 'border-stone-300 bg-stone-50 text-stone-700 hover:bg-stone-100'
                          }`}
                        >
                          {day.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Start/End Time & Timezone */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block font-bold text-stone-700">
                      <Clock className="mr-1 inline h-3.5 w-3.5 text-stone-500" />
                      {tr('Giờ bắt đầu *', 'Start Time *')}
                    </label>
                    <ScrollTimePicker
                      testId="schedule-start-time-input"
                      ariaLabel={tr('Giờ bắt đầu', 'Start Time')}
                      value={startTime}
                      onChange={(val) => {
                        setStartTime(val);
                        if (/^\d{2}:\d{2}$/.test(val)) {
                          const dur = computeDurationMinutes(startTime, endTime, 60);
                          setEndTime(shiftTimeByMinutes(val, dur));
                        }
                        if (
                          isCreateMode &&
                          !statusManuallyChanged &&
                          daysOfWeek.length > 0 &&
                          /^\d{2}:\d{2}$/.test(val)
                        ) {
                          setStatus('confirmed');
                        }
                      }}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-bold text-stone-700">
                      <Clock className="mr-1 inline h-3.5 w-3.5 text-stone-500" />
                      {tr('Giờ kết thúc *', 'End Time *')}
                    </label>
                    <ScrollTimePicker
                      testId="schedule-end-time-input"
                      ariaLabel={tr('Giờ kết thúc', 'End Time')}
                      value={endTime}
                      onChange={setEndTime}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-bold text-stone-700">
                      <Globe className="mr-1 inline h-3.5 w-3.5 text-stone-500" />
                      {tr('Múi giờ', 'Timezone')}
                    </label>
                    <input
                      type="text"
                      disabled
                      value={timezone}
                      className="w-full rounded-lg border border-stone-200 bg-stone-100 px-2.5 py-1.5 text-xs font-semibold text-stone-600"
                    />
                  </div>
                </div>

                {/* Optional Per-Weekday Time Slots (only when >1 weekday is active) */}
                {daysOfWeek.length > 1 && (
                  <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-2.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-stone-700">
                        {tr(
                          'Giờ riêng từng thứ (tùy chọn — bỏ trống để dùng giờ chung)',
                          'Custom time per weekday (optional — leave blank for default time)'
                        )}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {daysOfWeek.map((d) => {
                        const dayLabel =
                          dayOptions.find((opt) => opt.value === d)?.label || String(d);
                        const slot = scheduleSlots[String(d)] || { startTime: '', endTime: '' };
                        return (
                          <div
                            key={d}
                            className="flex flex-wrap items-center gap-2 text-[11px]"
                          >
                            <span className="w-16 shrink-0 font-bold text-stone-800">
                              {dayLabel}
                            </span>
                            <ScrollTimePicker
                              testId={`schedule-slot-start-${d}`}
                              ariaLabel={`${dayLabel} ${tr('bắt đầu', 'start')}`}
                              value={slot.startTime}
                              className="w-28"
                              onChange={(val) => {
                                const slotDur = computeDurationMinutes(
                                  slot.startTime || startTime,
                                  slot.endTime || endTime,
                                  defaultDurationMins
                                );
                                setScheduleSlots((prev) => ({
                                  ...prev,
                                  [String(d)]: {
                                    startTime: val,
                                    endTime: val ? shiftTimeByMinutes(val, slotDur) : prev[String(d)]?.endTime || endTime || '20:30',
                                  },
                                }));
                              }}
                            />
                            <span className="text-stone-400">→</span>
                            <ScrollTimePicker
                              testId={`schedule-slot-end-${d}`}
                              ariaLabel={`${dayLabel} ${tr('kết thúc', 'end')}`}
                              value={slot.endTime}
                              className="w-28"
                              onChange={(val) => {
                                setScheduleSlots((prev) => ({
                                  ...prev,
                                  [String(d)]: {
                                    startTime: prev[String(d)]?.startTime || startTime || '19:30',
                                    endTime: val,
                                  },
                                }));
                              }}
                            />
                            {(slot.startTime || slot.endTime) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setScheduleSlots((prev) => {
                                    const copy = { ...prev };
                                    delete copy[String(d)];
                                    return copy;
                                  })
                                }
                                className="rounded px-1.5 py-0.5 text-[10px] font-bold text-stone-500 hover:bg-stone-200 hover:text-stone-800"
                              >
                                {tr('Mặc định', 'Reset')}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Effective From & Effective Until */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-bold text-stone-700">
                      {tr('Ngày bắt đầu áp dụng', 'Effective From')}
                    </label>
                    <CalendarDatePicker
                      testId="schedule-effective-from-input"
                      ariaLabel={tr('Ngày bắt đầu áp dụng', 'Effective From')}
                      value={effectiveFrom}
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
                      placeholder={tr('Không giới hạn', 'No end date')}
                      onChange={setEffectiveUntil}
                    />
                  </div>
                </div>
              </>
            ) : (
              /* Custom Sessions Mode */
              <div className="space-y-2">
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
              </div>
            )}

            {/* Optional valid online room link */}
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

            {/* Admin unlock strip when teacher already used their 1-time edit */}
            {isAdmin && !isCreateMode && classItem?.scheduleConfig?.teacherWeeklyLocked && (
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

            {/* Live summary banner */}
            <div
              data-testid="schedule-live-summary"
              className="rounded-xl border border-red-200 bg-red-50/70 px-3 py-2 font-display text-xs font-bold text-red-950"
            >
              {formattedSummaryLine}
            </div>
            </div>
          )}

          {/* Section 3: Date-specific Exceptions (Postpone / Cancel / Reschedule / Holiday) */}
          {(isAdmin || teacherTab === 'single') && (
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
                  {exceptions.map((exc) => (
                    <div
                      key={exc.date}
                      className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-stone-900">
                          {formatYmdToVnDisplay(exc.date) || exc.date}
                        </span>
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
                          setExceptions((prev) => prev.filter((item) => item.date !== exc.date))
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
          {(isAdmin ? scheduleMode === 'weekly' : teacherTab === 'single') && (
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
