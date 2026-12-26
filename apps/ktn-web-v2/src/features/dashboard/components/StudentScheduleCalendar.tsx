import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar as CalendarIcon,
  CalendarHeart,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  BookOpen,
  MessageSquare,
  FileCheck2,
  Video,
  X,
} from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import {
  buildClassColorMap,
  computeWeekCalendarBlocks,
  getClassColorTheme,
  getVnNowParts,
  getVnWeekDays,
  parseTimeToMinutes,
  type CalendarSessionBlock,
} from '@/features/teacher/utils/scheduleCalendarUtils';
import {
  layoutOverlappingDayBlocks,
  pickNextUpcomingClass,
  summarizeSessionHomeworkStatus,
} from '../utils/studentFlowUtils';
import { sanitizeMeetingUrl } from '@/lib/utils';
import { useI18n, translateDayLabel, translateScheduleText } from '@/i18n';
import type { KtnClassItem, KtnClassSession, KtnHomework } from '@/types/ktn.types';

interface StudentScheduleCalendarProps {
  classes: KtnClassItem[];
  sessionsByClass: Record<string, KtnClassSession[]>;
  homeworks: KtnHomework[];
  nowMs?: number;
}

const ROW_PX_PER_HOUR = 60;

function formatVnShortDate(dateStr?: string | null): string {
  const s = String(dateStr || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}` : s;
}

function extractCustomSessionTopic(
  session: KtnClassSession | null | undefined,
  sessionNum: number
): string {
  if (!session) return '';
  const raw = String(session.title || session.session_title || '').trim();
  if (!raw) return '';
  if (/^(?:buổi|buoi|session|lesson)\s*\d*$/i.test(raw)) return '';
  if (sessionNum > 0 && raw === String(sessionNum)) return '';
  return raw;
}

export const StudentScheduleCalendar: React.FC<StudentScheduleCalendarProps> = ({
  classes,
  sessionsByClass,
  homeworks,
  nowMs,
}) => {
  const { lang, tr } = useI18n();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);

  const studentPmQuery = useQuery({
    queryKey: ['parent-meetings-student-active', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getStudentActiveParentMeetings !== 'function') return null;
      try {
        return await ktnApi.getStudentActiveParentMeetings();
      } catch {
        return null;
      }
    },
    enabled: Boolean(user?.email && !isDemoMode && user?.role === 'student' && (classes?.length || 0) > 0),
    staleTime: 60_000,
    retry: false,
  });

  const [weekOffset, setWeekOffset] = useState<number>(0);
  const weekDays = useMemo(() => getVnWeekDays(weekOffset, nowMs), [weekOffset, nowMs]);

  const pmByDate = useMemo(() => {
    const map = new Map<string, NonNullable<typeof studentPmQuery.data>['meetings']>();
    for (const m of studentPmQuery.data?.meetings || []) {
      const fixedDt = String(m.scheduledDate || '').slice(0, 10);
      if (!fixedDt) continue;
      if (!map.has(fixedDt)) map.set(fixedDt, []);
      map.get(fixedDt)!.push(m);
    }
    return map;
  }, [studentPmQuery.data?.meetings]);

  const flexibleWeekMeetings = useMemo(() => {
    const viewStart = weekDays[0]?.dateStr || '';
    const viewEnd = weekDays[weekDays.length - 1]?.dateStr || '';
    if (!viewStart || !viewEnd) return [];
    return (studentPmQuery.data?.meetings || []).filter((m) => {
      if (m.scheduledDate) return false;
      const wStart = String(m.weekStartYmd || '').slice(0, 10);
      const wEnd = String(m.weekEndYmd || '').slice(0, 10);
      if (wStart && wEnd) {
        return wStart <= viewEnd && wEnd >= viewStart;
      }
      const anchor = String(m.effectiveDate || m.suggestedMeetingDate || '').slice(0, 10);
      return Boolean(anchor && anchor >= viewStart && anchor <= viewEnd);
    });
  }, [studentPmQuery.data?.meetings, weekDays]);

  const hasFixedDayWeekPm = useMemo(
    () => weekDays.some((wd) => (pmByDate.get(wd.dateStr)?.length || 0) > 0),
    [weekDays, pmByDate]
  );
  const hasAnyWeekPm = flexibleWeekMeetings.length > 0 || hasFixedDayWeekPm;
  const [expandStuDayPm, setExpandStuDayPm] = useState(false);

  const vnNowParts = useMemo(() => getVnNowParts(nowMs), [nowMs]);
  const initialVnToday = vnNowParts.dateStr;
  const vnNowMinutes = useMemo(() => parseTimeToMinutes(vnNowParts.timeStr, -1), [vnNowParts.timeStr]);
  const [selectedMobileDay, setSelectedMobileDay] = useState<string>(initialVnToday);

  useEffect(() => {
    if (!weekDays.some((d) => d.dateStr === selectedMobileDay)) {
      const todayMatch = weekDays.find((d) => d.isToday);
      setSelectedMobileDay(todayMatch?.dateStr || weekDays[0]?.dateStr || '');
    }
  }, [weekDays, selectedMobileDay]);

  const activeClasses = useMemo(
    () => (classes || []).filter((c) => c && c.active !== false),
    [classes]
  );

  const classColorMap = useMemo(
    () => buildClassColorMap(activeClasses.map((c) => c.id)),
    [activeClasses]
  );

  const hasAnyScheduledClass = useMemo(
    () =>
      activeClasses.some(
        (c) =>
          c.scheduleStatus === 'confirmed' ||
          c.scheduleConfig?.status === 'confirmed' ||
          (Array.isArray(c.upcomingSessions) && c.upcomingSessions.length > 0) ||
          Boolean(c.nextSession)
      ),
    [activeClasses]
  );

  const unscheduledClasses = useMemo(
    () =>
      activeClasses.filter(
        (c) =>
          c.scheduleStatus !== 'confirmed' &&
          c.scheduleConfig?.status !== 'confirmed' &&
          !(Array.isArray(c.upcomingSessions) && c.upcomingSessions.length > 0) &&
          !c.nextSession
      ),
    [activeClasses]
  );

  const weekBlocks = useMemo(
    () => computeWeekCalendarBlocks(activeClasses, weekDays, sessionsByClass, nowMs),
    [activeClasses, weekDays, sessionsByClass, nowMs]
  );

  // Always compute today's real status from current week (weekOffset = 0)
  // so browsing prev/next week never alters the Today Status Banner.
  const currentWeekDays = useMemo(() => getVnWeekDays(0, nowMs), [nowMs]);
  const currentWeekBlocks = useMemo(
    () =>
      weekOffset === 0
        ? weekBlocks
        : computeWeekCalendarBlocks(activeClasses, currentWeekDays, sessionsByClass, nowMs),
    [weekOffset, weekBlocks, activeClasses, currentWeekDays, sessionsByClass, nowMs]
  );

  const todayBlocks = useMemo(
    () => currentWeekBlocks.filter((b) => b.dateStr === initialVnToday),
    [currentWeekBlocks, initialVnToday]
  );
  const todayScheduledBlocks = useMemo(
    () =>
      todayBlocks.filter(
        (b) =>
          b.status !== 'taught' &&
          b.status !== 'postponed' &&
          b.status !== 'cancelled' &&
          b.status !== 'holiday'
      ),
    [todayBlocks]
  );
  const todayUpcomingBlocks = useMemo(
    () =>
      todayScheduledBlocks
        .filter((b) => !(vnNowMinutes >= 0 && b.endMinutes <= vnNowMinutes))
        .sort((a, b) => a.startMinutes - b.startMinutes),
    [todayScheduledBlocks, vnNowMinutes]
  );
  const todayEndedUntaughtBlocks = useMemo(
    () =>
      todayScheduledBlocks
        .filter((b) => vnNowMinutes >= 0 && b.endMinutes <= vnNowMinutes)
        .sort((a, b) => a.startMinutes - b.startMinutes),
    [todayScheduledBlocks, vnNowMinutes]
  );
  const todayTaughtBlocks = useMemo(
    () => todayBlocks.filter((b) => b.status === 'taught'),
    [todayBlocks]
  );
  const todayPostponedBlocks = useMemo(
    () =>
      todayBlocks.filter(
        (b) => b.status === 'postponed' || b.status === 'cancelled' || b.status === 'holiday'
      ),
    [todayBlocks]
  );

  const todayBannerBlocks =
    todayUpcomingBlocks.length > 0 ? todayUpcomingBlocks : todayEndedUntaughtBlocks;

  const todayStatus: 'has_class' | 'taught' | 'postponed' | 'no_class' =
    todayUpcomingBlocks.length > 0
      ? 'has_class'
      : todayTaughtBlocks.length > 0
      ? 'taught'
      : todayEndedUntaughtBlocks.length > 0
      ? 'has_class'
      : todayPostponedBlocks.length > 0
      ? 'postponed'
      : 'no_class';

  const todayJoinBlock = useMemo(
    () =>
      todayUpcomingBlocks.find((b) => Boolean(sanitizeMeetingUrl(b.meetingUrl))) || null,
    [todayUpcomingBlocks]
  );
  const todayJoinUrl = todayJoinBlock ? sanitizeMeetingUrl(todayJoinBlock.meetingUrl) : '';

  const todayDayFull = useMemo(() => {
    const viNames = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
    const enNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return (lang === 'en' ? enNames : viNames)[vnNowParts.dayOfWeek] || '';
  }, [lang, vnNowParts.dayOfWeek]);
  const todayShortDate = `${String(vnNowParts.day).padStart(2, '0')}/${String(vnNowParts.month).padStart(2, '0')}`;

  const nextWeekDays = useMemo(() => getVnWeekDays(1, nowMs), [nowMs]);
  const nextUpcomingShortcut = useMemo(() => {
    const futureThisWeek = currentWeekBlocks.find(
      (b) =>
        b.dateStr > initialVnToday &&
        b.status !== 'taught' &&
        b.status !== 'postponed' &&
        b.status !== 'cancelled' &&
        b.status !== 'holiday'
    );
    if (futureThisWeek) {
      const wd = currentWeekDays.find((d) => d.dateStr === futureThisWeek.dateStr);
      return {
        dateStr: futureThisWeek.dateStr,
        dayShort: wd ? (lang === 'en' ? wd.dayShortEn : wd.dayShortVi) : '',
        startTime: futureThisWeek.startTime,
        targetWeekOffset: 0,
      };
    }
    const primaryNext = pickNextUpcomingClass(activeClasses);
    const ns = primaryNext?.nextSession;
    if (ns && !ns.isCancelled && ns.status !== 'postponed') {
      const ds = String(ns.sessionDate || '').slice(0, 10);
      const isNextWeek = nextWeekDays.some((d) => d.dateStr === ds);
      const isCurrWeek = currentWeekDays.some((d) => d.dateStr === ds);
      return {
        dateStr: ds,
        dayShort: translateDayLabel(ns.dayLabel, lang),
        startTime: ns.startTime,
        targetWeekOffset: isNextWeek ? 1 : isCurrWeek ? 0 : null,
      };
    }
    return null;
  }, [currentWeekBlocks, initialVnToday, currentWeekDays, activeClasses, nextWeekDays, lang]);

  // Collapse unused empty hours on desktop calendar grid without leaving an empty trailing hour row
  const { startHour, endHour } = useMemo(() => {
    if (weekBlocks.length === 0) return { startHour: 18, endHour: 21 };
    let minH = 23;
    let maxH = 0;
    for (const b of weekBlocks) {
      minH = Math.min(minH, Math.floor(b.startMinutes / 60));
      maxH = Math.max(maxH, Math.ceil(b.endMinutes / 60));
    }
    return {
      startHour: Math.max(6, minH),
      endHour: Math.min(23, Math.max(minH + 1, maxH - 1)),
    };
  }, [weekBlocks]);

  const hoursList = useMemo(() => {
    const arr: number[] = [];
    for (let h = startHour; h <= endHour; h++) arr.push(h);
    return arr;
  }, [startHour, endHour]);

  const mobileDayBlocks = useMemo(
    () => weekBlocks.filter((b) => b.dateStr === selectedMobileDay),
    [weekBlocks, selectedMobileDay]
  );

  const firstScheduledDayInWeek = useMemo(() => {
    if (weekBlocks.length === 0) return null;
    const upcomingInWeek = weekBlocks.find((b) => b.dateStr >= selectedMobileDay);
    const chosen = upcomingInWeek || weekBlocks[0];
    return weekDays.find((d) => d.dateStr === chosen.dateStr) || null;
  }, [weekBlocks, selectedMobileDay, weekDays]);

  const weekRangeLabel =
    weekDays.length === 7 ? `${weekDays[0].dayNumLabel} – ${weekDays[6].dayNumLabel}` : '';

  // Read-only viewport-aware popover state
  const [activePopover, setActivePopover] = useState<{
    block: CalendarSessionBlock;
    anchorRect: { top: number; left: number; right: number; bottom: number };
    pinned?: boolean;
  } | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const activePopoverRef = useRef(activePopover);
  activePopoverRef.current = activePopover;
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number; isMobileSheet: boolean }>({
    top: 16,
    left: 16,
    isMobileSheet: false,
  });

  const clearHoverTimer = () => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  const closePopover = () => {
    clearHoverTimer();
    activePopoverRef.current = null;
    setActivePopover(null);
  };

  useEffect(() => {
    return () => {
      if (hoverCloseTimerRef.current) clearTimeout(hoverCloseTimerRef.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (!activePopover) return;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const isMobileSheet = vw < 768;
    if (isMobileSheet) {
      setPopoverPos((prev) =>
        prev.isMobileSheet ? prev : { top: 0, left: 0, isMobileSheet: true }
      );
      return;
    }
    const w = popoverRef.current?.offsetWidth || 256;
    const h = popoverRef.current?.offsetHeight || 220;
    const pad = 12;
    let left = activePopover.anchorRect.right + 8;
    if (left + w > vw - pad) {
      left = Math.max(pad, activePopover.anchorRect.left - w - 8);
      if (left + w > vw - pad) left = Math.max(pad, vw - w - pad);
    }
    const top = Math.max(pad, Math.min(activePopover.anchorRect.top, vh - h - pad));
    setPopoverPos((prev) =>
      !prev.isMobileSheet && prev.top === top && prev.left === left
        ? prev
        : { top, left, isMobileSheet: false }
    );
  }, [activePopover]);

  useEffect(() => {
    if (!activePopover) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePopover();
    };
    const onDocDown = (e: MouseEvent) => {
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest(
          '[data-testid="student-calendar-popover"], [data-testid^="student-calendar-block-"], [data-testid^="student-calendar-mobile-block-"]'
        )
      ) {
        return;
      }
      closePopover();
    };
    const onScrollOrResize = () => {
      if (typeof window !== 'undefined' && window.innerWidth >= 768) {
        closePopover();
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('scroll', onScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [activePopover]);

  const openBlockPopover = (
    block: CalendarSessionBlock,
    el: HTMLElement,
    options?: { pin?: boolean }
  ) => {
    clearHoverTimer();
    const rect = el.getBoundingClientRect();
    const anchorRect = {
      top: rect.top,
      left: rect.left,
      right: rect.right,
      bottom: rect.bottom,
    };
    const currentPop = activePopoverRef.current;
    const isSameBlock = Boolean(currentPop && currentPop.block.id === block.id);
    const nextPopover = {
      block,
      anchorRect,
      pinned: Boolean(options?.pin || (isSameBlock && currentPop?.pinned)),
    };
    activePopoverRef.current = nextPopover;
    setActivePopover(nextPopover);
  };

  const scheduleHoverClose = () => {
    clearHoverTimer();
    hoverCloseTimerRef.current = setTimeout(() => {
      setActivePopover((prev) => {
        if (prev && !prev.pinned) {
          activePopoverRef.current = null;
          return null;
        }
        return prev;
      });
    }, 220);
  };

  // Never render for students with 0 live classes
  if (activeClasses.length === 0) {
    return null;
  }

  // If student has live class(es) but NONE have a confirmed schedule yet, keep UI clean without an empty 7-day grid
  if (!hasAnyScheduledClass && weekBlocks.length === 0) {
    return (
      <section
        data-testid="student-calendar-unscheduled-notice"
        className="space-y-2 rounded-2xl border border-stone-200 bg-white px-3.5 py-3 text-xs text-stone-600 shadow-2xs"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <CalendarIcon className="h-4 w-4 shrink-0 text-amber-600" />
            <div className="min-w-0">
              <p className="truncate font-bold text-stone-900">
                {activeClasses.map((c) => c.id).join(' · ')}
              </p>
              <p className="truncate text-[11px] text-stone-500">
                {tr('Chưa có lịch cố định', 'Schedule pending confirmation')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/classrooms?class=${encodeURIComponent(activeClasses[0].id)}`)}
            className="shrink-0 rounded-xl bg-red-800 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-900"
          >
            {tr('Xem lớp', 'View class')} →
          </button>
        </div>
        {activeClasses.length > 1 && (
          <div
            data-testid="student-enrolled-classes-strip"
            className="flex flex-wrap items-center gap-1.5 border-t border-stone-100 pt-2"
          >
            {activeClasses.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => navigate(`/classrooms?class=${encodeURIComponent(c.id)}`)}
                className="rounded-lg border border-stone-200 bg-stone-50 px-2 py-0.5 font-mono text-[10.5px] font-bold text-stone-700 hover:border-red-300 hover:text-red-800"
              >
                {c.id}
              </button>
            ))}
          </div>
        )}
      </section>
    );
  }

  const getStatusMeta = (b: CalendarSessionBlock) => {
    const isPostponed =
      b.status === 'postponed' || b.status === 'cancelled' || b.status === 'holiday';
    const isTaught = b.status === 'taught';
    if (isPostponed) {
      return {
        isPostponed: true,
        isTaught: false,
        label:
          b.status === 'holiday'
            ? tr('Nghỉ lễ', 'Holiday')
            : b.status === 'cancelled'
            ? tr('Đã hủy', 'Cancelled')
            : tr('Tạm hoãn', 'Postponed'),
        pillClass: 'bg-stone-200 text-stone-700',
      };
    }
    if (isTaught) {
      return {
        isPostponed: false,
        isTaught: true,
        label: tr('Đã học', 'Completed'),
        pillClass: 'bg-emerald-700 text-white',
      };
    }
    if (b.isMakeup || b.status === 'rescheduled') {
      return {
        isPostponed: false,
        isTaught: false,
        label: b.isMakeup ? tr('Học bù', 'Makeup') : tr('Đổi giờ', 'Rescheduled'),
        pillClass: 'bg-amber-600 text-white',
      };
    }
    return {
      isPostponed: false,
      isTaught: false,
      label: tr('Sắp học', 'Scheduled'),
      pillClass: 'bg-red-800 text-white',
    };
  };

  const isMultiClass = activeClasses.length > 1;
  const popoverBlock = activePopover?.block || null;
  const popoverStatus = popoverBlock ? getStatusMeta(popoverBlock) : null;
  const popoverMeetingUrl =
    popoverBlock && !popoverStatus?.isPostponed && !popoverStatus?.isTaught
      ? sanitizeMeetingUrl(popoverBlock.meetingUrl)
      : '';
  const popoverSessionList = popoverBlock
    ? sessionsByClass?.[popoverBlock.classCode] || []
    : [];
  const popoverSession = popoverBlock
    ? popoverSessionList.find(
        (s) =>
          String(s.sessionDate || s.session_date || '').slice(0, 10) === popoverBlock.dateStr &&
          String(s.slotStartTime || s.slot_start_time || '').trim() === popoverBlock.startTime
      ) ||
      (popoverBlock.sessionNum > 0
        ? popoverSessionList.find((s) => {
            if (Number(s.sessionNum || s.session_num) !== popoverBlock.sessionNum) return false;
            const sDate = String(s.sessionDate || s.session_date || '').slice(0, 10);
            return (
              !sDate ||
              sDate === popoverBlock.dateStr ||
              sDate === String(popoverBlock.originalDate || '').slice(0, 10)
            );
          })
        : undefined) ||
      popoverSessionList.find(
        (s) =>
          String(s.sessionDate || s.session_date || '').slice(0, 10) === popoverBlock.dateStr &&
          !String(s.slotStartTime || s.slot_start_time || '').trim()
      ) ||
      null
    : null;
  const popoverTopic = popoverBlock
    ? extractCustomSessionTopic(popoverSession, popoverBlock.sessionNum)
    : '';
  const rawPopoverNote = popoverBlock
    ? String(popoverSession?.summary || popoverBlock.note || '').trim()
    : '';
  const popoverNote =
    popoverBlock &&
    rawPopoverNote &&
    rawPopoverNote !== String(popoverBlock.postponeReason || '').trim()
      ? rawPopoverNote
      : '';
  const popoverRecordingUrl = sanitizeMeetingUrl(
    popoverSession?.recordingUrl || popoverSession?.recording_url || ''
  );
  const popoverDayMatch = popoverBlock
    ? weekDays.find((d) => d.dateStr === popoverBlock.dateStr) || null
    : null;
  const popoverDayShort = popoverDayMatch
    ? lang === 'en'
      ? popoverDayMatch.dayShortEn
      : popoverDayMatch.dayShortVi
    : '';
  const popoverHwSummary = popoverBlock
    ? summarizeSessionHomeworkStatus(
        popoverBlock.classCode,
        popoverBlock.sessionNum,
        sessionsByClass,
        homeworks
      )
    : null;
  const popoverNeedHwCount = popoverHwSummary
    ? popoverHwSummary.unsubmittedCount + popoverHwSummary.revisionCount
    : 0;

  return (
    <section
      data-testid="student-schedule-calendar"
      aria-label={tr('Lịch học tuần', 'Weekly Class Schedule')}
      className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs"
    >
      {/* Layer 1: Unmistakable Today Status Banner */}
      <div
        data-testid="student-today-status-banner"
        data-today-status={todayStatus}
        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 ${
          todayStatus === 'has_class'
            ? 'bg-gradient-to-r from-red-800 to-rose-700 text-white'
            : todayStatus === 'taught'
            ? 'border-b border-emerald-200/80 bg-emerald-50 text-emerald-950'
            : todayStatus === 'postponed'
            ? 'border-b border-amber-200/80 bg-amber-50 text-amber-950'
            : 'border-b border-stone-200/80 bg-stone-50 text-stone-800'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            closePopover();
            setWeekOffset(0);
            setSelectedMobileDay(initialVnToday);
          }}
          className="flex min-w-0 items-center gap-2 text-left"
        >
          {todayStatus === 'has_class' ? (
            <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-amber-300" />
          ) : todayStatus === 'taught' ? (
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-600" />
          ) : todayStatus === 'postponed' ? (
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500" />
          ) : (
            <span className="shrink-0 rounded-md bg-red-800 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
              {tr('Hôm nay', 'Today')}
            </span>
          )}
          <span className="truncate font-display text-xs font-extrabold sm:text-[13px]">
            {todayStatus === 'no_class'
              ? `${todayDayFull}, ${todayShortDate}`
              : `${tr('Hôm nay', 'Today')} · ${todayDayFull}, ${todayShortDate}`}
          </span>
        </button>

        {todayStatus === 'has_class' ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                closePopover();
                setWeekOffset(0);
                setSelectedMobileDay(initialVnToday);
              }}
              className="shrink-0 whitespace-nowrap rounded-full bg-amber-300 px-2.5 py-0.5 text-[11px] font-black text-red-950 shadow-2xs"
            >
              {todayBannerBlocks.length > 1
                ? tr(`Có ${todayBannerBlocks.length} buổi hôm nay`, `${todayBannerBlocks.length} classes today`)
                : tr(`Có lịch học · ${todayBannerBlocks[0].startTime}`, `Class today · ${todayBannerBlocks[0].startTime}`)}
            </button>
            {todayJoinUrl && (
              <a
                href={todayJoinUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="student-today-banner-join-btn"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-2xs ring-1 ring-emerald-300/60 hover:bg-emerald-500"
              >
                <ExternalLink className="h-3 w-3 shrink-0" />
                <span>
                  {activeClasses.length > 1 && todayJoinBlock?.classCode
                    ? tr(`Vào học · ${todayJoinBlock.classCode}`, `Join · ${todayJoinBlock.classCode}`)
                    : tr('Vào học', 'Join')}
                </span>
              </a>
            )}
          </div>
        ) : todayStatus === 'taught' ? (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
            ✓ {tr('Đã học hôm nay', 'Done today')}
          </span>
        ) : todayStatus === 'postponed' ? (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-200 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-950">
            {todayPostponedBlocks[0]?.makeupDate
              ? `${tr('Bù', 'Makeup')} ${formatVnShortDate(todayPostponedBlocks[0].makeupDate)}`
              : tr('Tạm hoãn', 'Postponed')}
          </span>
        ) : nextUpcomingShortcut ? (
          <button
            type="button"
            data-testid="student-today-next-jump-btn"
            onClick={() => {
              closePopover();
              if (nextUpcomingShortcut.targetWeekOffset !== null) {
                setWeekOffset(nextUpcomingShortcut.targetWeekOffset);
                setSelectedMobileDay(nextUpcomingShortcut.dateStr);
              } else {
                navigate(`/classrooms?class=${encodeURIComponent(activeClasses[0].id)}`);
              }
            }}
            className="shrink-0 whitespace-nowrap rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-800 hover:bg-red-100"
          >
            {tr('Buổi tới:', 'Next:')} {nextUpcomingShortcut.dayShort} · {nextUpcomingShortcut.startTime} →
          </button>
        ) : (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-stone-200/80 px-2.5 py-0.5 text-[11px] font-semibold text-stone-600">
            {tr('Không có lịch', 'No class today')}
          </span>
        )}
      </div>

      {/* Layer 2: Slim Integrated Week Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-3 py-2 sm:px-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            data-testid="student-calendar-week-range"
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-stone-800"
          >
            <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-red-800" />
            <span>{tr('Lịch tuần', 'Week')}</span>
            <span className="text-stone-400">·</span>
            <span>{weekRangeLabel}</span>
          </span>
          {activeClasses.length > 1 && (
            <span
              data-testid="student-calendar-class-count"
              className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-800"
            >
              {activeClasses.length} {tr('lớp', 'classes')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {/* Compact Status Legend (Desktop) */}
          <div className="hidden items-center gap-2.5 text-[10px] font-semibold text-stone-500 sm:flex">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-red-700" />
              {tr('Sắp học', 'Upcoming')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-600" />
              {tr('Đã học', 'Done')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              {tr('Học bù', 'Makeup')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-stone-400" />
              {tr('Tạm hoãn', 'Postponed')}
            </span>
          </div>

          <div className="inline-flex items-center rounded-xl border border-stone-200 bg-stone-50 p-0.5">
            <button
              type="button"
              data-testid="student-calendar-prev-week-btn"
              onClick={() => {
                closePopover();
                setWeekOffset((w) => w - 1);
              }}
              className="rounded-lg p-1 text-stone-600 hover:bg-white hover:text-stone-900"
              aria-label={tr('Tuần trước', 'Previous week')}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="student-calendar-today-btn"
              onClick={() => {
                closePopover();
                setWeekOffset(0);
                setSelectedMobileDay(initialVnToday);
              }}
              className="px-2 py-0.5 text-[11px] font-bold text-stone-800 hover:text-red-800"
            >
              {tr('Hôm nay', 'Today')}
            </button>
            <button
              type="button"
              data-testid="student-calendar-next-week-btn"
              onClick={() => {
                closePopover();
                setWeekOffset((w) => w + 1);
              }}
              className="rounded-lg p-1 text-stone-600 hover:bg-white hover:text-stone-900"
              aria-label={tr('Tuần sau', 'Next week')}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {activeClasses.length > 1 && (
          <div
            data-testid="student-calendar-class-legend"
            className="w-full border-t border-stone-100 pt-1.5"
          >
            <div
              data-testid="student-enrolled-classes-strip"
              className="flex flex-wrap items-center gap-1.5"
            >
              {activeClasses.map((c) => {
                const theme = getClassColorTheme(c.id, classColorMap);
                return (
                  <button
                    key={c.id}
                    type="button"
                    data-class-color={theme.id}
                    onClick={() => navigate(`/classrooms?class=${encodeURIComponent(c.id)}`)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold transition-opacity hover:opacity-85 ${theme.legendClass}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${theme.dotClass}`} />
                    <span>{c.id}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Layer 4: Desktop Google Calendar Week Grid (collapses unused empty hours) */}
      <div
        data-testid="student-calendar-week-grid"
        className="hidden overflow-hidden border-t border-stone-100 bg-white md:block"
      >
        <div className="grid grid-cols-[52px_repeat(7,minmax(0,1fr))] border-b border-stone-200 bg-stone-50">
          <div className="border-r border-stone-200 px-1 py-1.5 text-center text-[10px] font-bold text-stone-400">
            VN
          </div>
          {weekDays.map((wd) => (
            <div
              key={wd.dateStr}
              className={`border-r border-stone-100 px-1.5 py-1.5 text-center last:border-r-0 ${
                wd.isToday ? 'bg-red-50/70' : ''
              }`}
            >
              <p
                className={`text-[10.5px] font-bold ${
                  wd.isToday ? 'text-red-800' : 'text-stone-500'
                }`}
              >
                {lang === 'en' ? wd.dayShortEn : wd.dayShortVi}
              </p>
              <p
                className={`text-xs font-extrabold ${
                  wd.isToday ? 'text-red-900' : 'text-stone-800'
                }`}
              >
                {wd.dayNumLabel}
              </p>
            </div>
          ))}
        </div>

        {/* All-Day / Flexible-Week Parent Meeting Schedule Row */}
        {hasAnyWeekPm && (
          <div
            data-testid="student-calendar-pm-allday-row"
            className="divide-y divide-stone-200 border-b border-stone-200 bg-stone-50/85"
          >
            {flexibleWeekMeetings.length > 0 && (() => {
              const firstM = flexibleWeekMeetings[0];
              const rangeTxt = `${formatVnShortDate(firstM?.weekStartYmd || weekDays[0]?.dateStr)}–${formatVnShortDate(firstM?.weekEndYmd || weekDays[weekDays.length - 1]?.dateStr)}`;
              return (
                <div className="grid grid-cols-[52px_minmax(0,1fr)] items-center">
                  <div className="flex h-full items-center justify-center border-r border-stone-200 px-1 py-2 text-center text-[11px] font-semibold text-stone-500">
                    {tr('Họp PH', 'Meet')}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 tabular-nums">
                        <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                        <span>
                          {tr(
                            `Họp phụ huynh · Trong tuần ${rangeTxt}:`,
                            `Parent meeting · Week ${rangeTxt}:`
                          )}
                        </span>
                      </span>
                      {flexibleWeekMeetings.map((m) => (
                        <button
                          key={`pm-stu-week-${m.classCode}`}
                          type="button"
                          data-testid={`student-calendar-pm-week-${m.classCode}`}
                          onClick={() => navigate(`/chat?room=${encodeURIComponent(`class:${m.classCode}`)}`)}
                          title={tr(
                            `Họp phụ huynh lớp ${m.className} (Buổi ${m.milestoneSession}) — Mở nhóm lớp`,
                            `Parent meeting ${m.className} — Open class chat`
                          )}
                          className="inline-flex items-center gap-1.5 rounded border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-semibold leading-[1.45] text-stone-800 tabular-nums transition-colors hover:border-red-800 hover:text-red-800"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-600" />
                          <span>{m.classCode}</span>
                          <span className="text-stone-400">Buổi {m.milestoneSession}</span>
                          <MessageSquare className="h-3 w-3 text-stone-400" />
                        </button>
                      ))}
                    </div>
                    <span className="hidden text-xs text-stone-500 lg:inline">
                      {tr('Xem giờ và link họp trong nhóm lớp', 'Check exact time & link in class chat')}
                    </span>
                  </div>
                </div>
              );
            })()}
            {hasFixedDayWeekPm && (
              <div className="grid grid-cols-[52px_repeat(7,minmax(0,1fr))]">
                <div className="flex items-center justify-center border-r border-stone-200 px-1 py-1.5 text-center text-[11px] font-semibold text-stone-500">
                  {flexibleWeekMeetings.length > 0 ? tr('Ngày hẹn', 'Date') : tr('Họp PH', 'Meet')}
                </div>
                {weekDays.map((wd) => {
                  const dayMeetings = pmByDate.get(wd.dateStr) || [];
                  const shownMeetings = expandStuDayPm ? dayMeetings : dayMeetings.slice(0, 2);
                  const hiddenCount = Math.max(0, dayMeetings.length - shownMeetings.length);
                  return (
                    <div
                      key={`pm-stu-cell-${wd.dateStr}`}
                      className="space-y-1 border-r border-stone-100 p-1 last:border-r-0"
                    >
                      {shownMeetings.map((m) => (
                        <button
                          key={`pm-stu-${m.classCode}`}
                          type="button"
                          data-testid={`student-calendar-pm-${m.classCode}-${wd.dateStr}`}
                          onClick={() => navigate(`/chat?room=${encodeURIComponent(`class:${m.classCode}`)}`)}
                          title={tr(
                            `Họp phụ huynh lớp ${m.className} (Buổi ${m.milestoneSession}) — Mở nhóm lớp`,
                            `Parent meeting ${m.className} — Open class chat`
                          )}
                          className={`flex w-full items-center justify-between gap-1 rounded border px-1.5 py-0.5 text-left text-[11px] font-semibold leading-[1.4] tabular-nums transition-colors ${
                            wd.isToday
                              ? 'border-red-200 bg-red-50/60 text-red-950 hover:border-red-400 hover:bg-white'
                              : 'border-stone-300 bg-white text-stone-900 hover:border-stone-500'
                          }`}
                        >
                          <span className="inline-flex min-w-0 items-center gap-1 truncate py-[0.1em] -my-[0.1em]">
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                wd.isToday ? 'bg-red-800' : 'bg-stone-600'
                              }`}
                            />
                            <span className="truncate">{m.classCode}</span>
                          </span>
                          <span className="shrink-0 text-[10px] text-stone-400">B{m.milestoneSession}</span>
                        </button>
                      ))}
                      {hiddenCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setExpandStuDayPm(true)}
                          className="w-full rounded px-1 py-0.5 text-center text-[11px] font-semibold text-stone-500 tabular-nums hover:bg-white hover:text-stone-900"
                        >
                          +{hiddenCount} {tr('lớp', 'more')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div
          className="relative grid grid-cols-[52px_repeat(7,minmax(0,1fr))]"
          style={{ height: hoursList.length * ROW_PX_PER_HOUR }}
        >
          {/* Left Time Axis */}
          <div className="border-r border-stone-200 bg-stone-50/40">
            {hoursList.map((h) => (
              <div
                key={h}
                style={{ height: ROW_PX_PER_HOUR }}
                className="border-b border-stone-100 px-1.5 pt-1 text-right font-mono text-[10px] font-semibold text-stone-400"
              >
                {String(h).padStart(2, '0')}:00
              </div>
            ))}
          </div>

          {/* 7 Day Columns */}
          {weekDays.map((wd) => {
            const rawDayBlocks = weekBlocks.filter((b) => b.dateStr === wd.dateStr);
            const positioned = layoutOverlappingDayBlocks(rawDayBlocks);
            const blockKeyCounts = new Map<string, number>();
            const showNowLine =
              wd.isToday &&
              vnNowMinutes >= startHour * 60 &&
              vnNowMinutes <= (endHour + 1) * 60;
            const nowTopPx = showNowLine
              ? ((vnNowMinutes - startHour * 60) / 60) * ROW_PX_PER_HOUR
              : 0;
            return (
              <div
                key={`stu-col-${wd.dateStr}`}
                className={`relative border-r border-stone-100 last:border-r-0 ${
                  wd.isToday ? 'bg-red-50/20' : ''
                }`}
              >
                {hoursList.map((h) => (
                  <div
                    key={h}
                    style={{ height: ROW_PX_PER_HOUR }}
                    className="border-b border-stone-100/80"
                  />
                ))}

                {showNowLine && (
                  <div
                    aria-hidden="true"
                    data-testid="student-calendar-now-line"
                    style={{ top: nowTopPx }}
                    className="pointer-events-none absolute left-0 right-0 z-10 flex items-center"
                  >
                    <span className="-ml-1 h-2 w-2 rounded-full bg-red-600" />
                    <span className="h-[1.5px] flex-1 bg-red-500/80" />
                  </div>
                )}

                {positioned.map(({ block: b, colIndex, colCount }) => {
                  const baseKey = `${b.classCode}-${b.dateStr}`;
                  const dupIdx = (blockKeyCounts.get(baseKey) || 0) + 1;
                  blockKeyCounts.set(baseKey, dupIdx);
                  const testId =
                    dupIdx === 1
                      ? `student-calendar-block-${baseKey}`
                      : `student-calendar-block-${baseKey}-${dupIdx}`;
                  const topPx = Math.max(
                    0,
                    ((b.startMinutes - startHour * 60) / 60) * ROW_PX_PER_HOUR
                  );
                  const heightPx = Math.max(
                    46,
                    ((b.endMinutes - b.startMinutes) / 60) * ROW_PX_PER_HOUR - 2
                  );
                  const statusMeta = getStatusMeta(b);
                  const classTheme = getClassColorTheme(b.classCode, classColorMap);
                  const widthPct = 100 / colCount;
                  const leftPct = colIndex * widthPct;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      data-testid={testId}
                      data-class-color={classTheme.id}
                      onMouseEnter={(e) => openBlockPopover(b, e.currentTarget)}
                      onMouseLeave={scheduleHoverClose}
                      onClick={(e) => openBlockPopover(b, e.currentTarget, { pin: true })}
                      style={{
                        top: topPx + 1,
                        height: heightPx,
                        left: `calc(${leftPct}% + 3px)`,
                        width: `calc(${widthPct}% - 6px)`,
                      }}
                      className={`absolute overflow-hidden rounded-lg border border-l-[3px] px-1.5 py-1 text-left transition-shadow hover:z-10 hover:shadow-md ${
                        statusMeta.isPostponed
                          ? 'border-stone-200 border-l-stone-300 bg-stone-100 text-stone-400 line-through'
                          : statusMeta.isTaught
                          ? `border-emerald-300 ${classTheme.accentBorderClass} bg-emerald-50 text-emerald-950`
                          : b.isMakeup
                          ? `border-amber-300 ${classTheme.accentBorderClass} bg-amber-50 text-amber-950`
                          : classTheme.blockClass
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                        <span className="truncate">
                          {b.startTime}–{b.endTime}
                        </span>
                        {b.sessionNum > 0 && (
                          <span
                            className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-extrabold ${
                              statusMeta.isPostponed || statusMeta.isTaught || b.isMakeup
                                ? statusMeta.pillClass
                                : classTheme.pillClass
                            }`}
                          >
                            {tr('B', 'S')}
                            {b.sessionNum}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 flex items-center justify-between gap-1 font-display text-[11.5px] font-extrabold">
                        <span className="truncate">{b.classCode}</span>
                        {!statusMeta.isPostponed &&
                          !statusMeta.isTaught &&
                          sanitizeMeetingUrl(b.meetingUrl) && (
                            <ExternalLink
                              className="h-2.5 w-2.5 shrink-0 text-emerald-700"
                              aria-hidden="true"
                            />
                          )}
                      </p>
                    </button>
                  );
                })}
              </div>
            );
          })}

          {/* Empty-week inline overlay when no sessions fall in the selected week */}
          {weekBlocks.length === 0 && !hasAnyWeekPm && (
            <div
              data-testid="student-calendar-empty-week-notice"
              className="pointer-events-auto absolute inset-0 left-[52px] flex items-center justify-center bg-white/75 backdrop-blur-[1px]"
            >
              <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs text-stone-600 shadow-xs">
                <span>
                  {tr('Không có buổi học nào trong tuần này.', 'No classes scheduled in this week.')}
                </span>
                {weekOffset !== 0 && (
                  <button
                    type="button"
                    data-testid="student-calendar-back-to-current-week-btn"
                    onClick={() => {
                      closePopover();
                      setWeekOffset(0);
                    }}
                    className="rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100"
                  >
                    {tr('Về tuần này', 'This week')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Layer 3: Mobile Color-Coded 7-Day Strip + Focused Day Card */}
      <div
        data-testid="student-calendar-mobile-agenda"
        className="md:hidden"
      >
        <div className="grid grid-cols-7 gap-1 px-2.5 pt-2.5 pb-1.5">
          {weekDays.map((wd) => {
            const active = wd.dateStr === selectedMobileDay;
            const dayItems = weekBlocks.filter((b) => b.dateStr === wd.dateStr);
            const dayPmCount = pmByDate.get(wd.dateStr)?.length || 0;
            const activeItems = dayItems.filter(
              (b) => b.status !== 'postponed' && b.status !== 'cancelled' && b.status !== 'holiday'
            );
            const hasActiveClass = activeItems.length > 0 || dayPmCount > 0;
            const allTaught =
              activeItems.length > 0 && activeItems.every((b) => b.status === 'taught');
            const hasOnlyPostponed = dayItems.length > 0 && !hasActiveClass;

            const tileStyle = wd.isToday
              ? active
                ? 'border-red-800 bg-red-800 text-white shadow-sm'
                : 'border-red-400 bg-red-50 text-red-900 ring-1 ring-red-300'
              : hasActiveClass
              ? active
                ? 'border-stone-900 bg-stone-900 text-white shadow-sm'
                : allTaught
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-amber-300 bg-amber-50/95 text-amber-950'
              : hasOnlyPostponed
              ? active
                ? 'border-stone-700 bg-stone-700 text-white'
                : 'border-stone-200 bg-stone-100 text-stone-400'
              : active
              ? 'border-stone-800 bg-stone-800 text-white'
              : 'border-transparent bg-stone-50/60 text-stone-400 hover:bg-stone-100';

            return (
              <button
                key={wd.dateStr}
                type="button"
                data-testid={`student-calendar-mobile-day-${wd.dateStr}`}
                data-is-today={wd.isToday ? 'true' : 'false'}
                data-has-class={hasActiveClass ? 'true' : 'false'}
                onClick={() => setSelectedMobileDay(wd.dateStr)}
                className={`flex min-h-[60px] flex-col items-center justify-center gap-0.5 rounded-xl border px-0.5 py-1.5 transition-all ${tileStyle}`}
              >
                <span className="text-[10px] font-bold leading-none">
                  {lang === 'en' ? wd.dayShortEn : wd.dayShortVi}
                </span>
                <span className="text-[13px] font-black leading-tight">
                  {wd.dayNumLabel.slice(0, 2)}
                </span>
                <span className="flex h-3.5 items-center justify-center">
                  {hasActiveClass && !allTaught ? (
                    <span
                      className={`rounded px-1 py-0.5 text-[8.5px] font-extrabold leading-none tabular-nums ${
                        active
                          ? 'bg-amber-300/25 text-amber-200'
                          : wd.isToday
                          ? 'bg-red-700 text-white'
                          : 'bg-amber-200/90 text-amber-950'
                      }`}
                    >
                      {activeItems.length > 1
                        ? `${activeItems.length}b`
                        : activeItems[0]?.startTime || tr('Họp', 'PM')}
                    </span>
                  ) : allTaught ? (
                    <span className="text-[9.5px] font-black leading-none">✓</span>
                  ) : hasOnlyPostponed ? (
                    <span className="text-[8px] font-bold leading-none">
                      {tr('Hoãn', 'Off')}
                    </span>
                  ) : wd.isToday ? (
                    <span className="text-[8.5px] font-extrabold uppercase leading-none">
                      {tr('Nay', 'Now')}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>

        {/* Slim 1-Line Color Legend */}
        <div className="flex items-center gap-3 px-3 pb-2 text-[10px] font-semibold text-stone-500">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-red-700" />
            {tr('Hôm nay', 'Today')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            {tr('Có lịch', 'Class')}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            {tr('Đã học', 'Done')}
          </span>
        </div>

        <div className="space-y-1.5 px-2.5 pb-2.5">
          {flexibleWeekMeetings.length > 0 && (() => {
            const firstM = flexibleWeekMeetings[0];
            const rangeTxt = `${formatVnShortDate(firstM?.weekStartYmd || weekDays[0]?.dateStr)}–${formatVnShortDate(firstM?.weekEndYmd || weekDays[weekDays.length - 1]?.dateStr)}`;
            return (
              <div
                data-testid="student-calendar-mobile-pm-week-group"
                className="space-y-2 rounded-xl border border-stone-200 border-l-[3px] border-l-amber-600 bg-white p-3 shadow-2xs"
              >
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-stone-900 tabular-nums">
                  <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-stone-500" />
                  <span>
                    {flexibleWeekMeetings.length === 1
                      ? tr(
                          `Họp phụ huynh · Trong tuần ${rangeTxt}`,
                          `Parent meeting · Week ${rangeTxt}`
                        )
                      : tr(
                          `Họp phụ huynh trong tuần (${rangeTxt}) · ${flexibleWeekMeetings.length} lớp`,
                          `Parent meetings (${rangeTxt}) · ${flexibleWeekMeetings.length}`
                        )}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {flexibleWeekMeetings.map((m) => (
                    <button
                      key={`stu-mob-pm-week-${m.classCode}`}
                      type="button"
                      data-testid={`student-calendar-mobile-pm-week-${m.classCode}`}
                      onClick={() => navigate(`/chat?room=${encodeURIComponent(`class:${m.classCode}`)}`)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-900 tabular-nums"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-600" />
                      <span>{m.classCode} · Buổi {m.milestoneSession}</span>
                      <MessageSquare className="h-3.5 w-3.5 text-stone-500" />
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}
          {(pmByDate.get(selectedMobileDay) || []).map((m) => (
            <div
              key={`stu-mob-pm-${m.classCode}`}
              data-testid={`student-calendar-mobile-pm-${m.classCode}`}
              className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 border-l-[3px] border-l-red-800 bg-white px-3 py-2.5 shadow-2xs"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-extrabold text-stone-900 tabular-nums">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-red-800" />
                  <span className="truncate py-[0.15em] -my-[0.15em]">
                    {tr('Họp phụ huynh', 'Parent meeting')} · {m.classCode} (Buổi {m.milestoneSession})
                  </span>
                </div>
                <p className="truncate text-xs text-stone-500">
                  {tr('Xem giờ và link họp trong nhóm lớp', 'Check exact time & link in class chat')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/chat?room=${encodeURIComponent(`class:${m.classCode}`)}`)}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-red-800 px-3 py-1 text-xs font-bold text-white hover:bg-red-900"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>{tr('Xem nhóm lớp', 'Chat')}</span>
              </button>
            </div>
          ))}
          {mobileDayBlocks.length === 0 && (pmByDate.get(selectedMobileDay)?.length || 0) === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-100 bg-stone-50/80 px-3 py-2 text-xs text-stone-500">
              <span>
                {weekBlocks.length === 0
                  ? tr('Không có buổi học nào trong tuần này.', 'No classes in this week.')
                  : tr('Không có buổi học trong ngày này.', 'No classes on this day.')}
              </span>
              {firstScheduledDayInWeek && firstScheduledDayInWeek.dateStr !== selectedMobileDay ? (
                <button
                  type="button"
                  data-testid="student-calendar-mobile-jump-btn"
                  onClick={() => setSelectedMobileDay(firstScheduledDayInWeek.dateStr)}
                  className="rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100"
                >
                  {tr('Xem', 'Jump to')}{' '}
                  {lang === 'en'
                    ? firstScheduledDayInWeek.dayShortEn
                    : firstScheduledDayInWeek.dayShortVi}{' '}
                  {firstScheduledDayInWeek.dayNumLabel} →
                </button>
              ) : weekBlocks.length === 0 && weekOffset !== 0 ? (
                <button
                  type="button"
                  data-testid="student-calendar-mobile-today-week-btn"
                  onClick={() => {
                    closePopover();
                    setWeekOffset(0);
                    setSelectedMobileDay(initialVnToday);
                  }}
                  className="rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100"
                >
                  {tr('Về tuần này', 'This week')}
                </button>
              ) : null}
            </div>
          ) : (
            (() => {
              const mobKeyCounts = new Map<string, number>();
              return mobileDayBlocks.map((b) => {
                const statusMeta = getStatusMeta(b);
                const classTheme = getClassColorTheme(b.classCode, classColorMap);
                const baseKey = `${b.classCode}-${b.dateStr}`;
                const dupIdx = (mobKeyCounts.get(baseKey) || 0) + 1;
                mobKeyCounts.set(baseKey, dupIdx);
                const mobTestId =
                  dupIdx === 1
                    ? `student-calendar-mobile-block-${baseKey}`
                    : `student-calendar-mobile-block-${baseKey}-${dupIdx}`;
                const joinTestId =
                  dupIdx === 1
                    ? `student-calendar-mobile-join-${baseKey}`
                    : `student-calendar-mobile-join-${baseKey}-${dupIdx}`;
                const blockMeetingUrl =
                  !statusMeta.isPostponed && !statusMeta.isTaught
                    ? sanitizeMeetingUrl(b.meetingUrl)
                    : '';
                const teacherName = String(b.classItem.teacher_name || '').trim();
                const hasTeacher =
                  Boolean(teacherName) && teacherName !== 'Chưa phân công giáo viên';

                return (
                  <div
                    key={`stu-mob-${b.id}`}
                    className={`flex items-center justify-between gap-2 rounded-xl border border-l-4 px-3 py-2.5 shadow-2xs ${
                      statusMeta.isPostponed
                        ? 'border-stone-200 border-l-stone-300 bg-stone-50 text-stone-400'
                        : statusMeta.isTaught
                        ? `border-emerald-200 ${classTheme.accentBorderClass} bg-emerald-50/70 text-stone-900`
                        : b.isMakeup
                        ? `border-amber-200 ${classTheme.accentBorderClass} bg-amber-50/70 text-stone-900`
                        : classTheme.mobileClass
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={mobTestId}
                      data-class-color={classTheme.id}
                      onClick={(e) => openBlockPopover(b, e.currentTarget, { pin: true })}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-mono text-sm font-black ${
                            statusMeta.isPostponed ? 'text-stone-400 line-through' : 'text-stone-900'
                          }`}
                        >
                          {b.startTime}–{b.endTime}
                        </span>
                        {b.sessionNum > 0 && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              statusMeta.isPostponed || statusMeta.isTaught || b.isMakeup
                                ? statusMeta.pillClass
                                : classTheme.pillClass
                            }`}
                          >
                            {tr('Buổi', 'Session')} {b.sessionNum}
                          </span>
                        )}
                        {(statusMeta.isPostponed || statusMeta.isTaught || b.isMakeup) && (
                          <span className="text-[10px] font-bold text-stone-500">
                            {statusMeta.label}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-stone-700">
                        <span className="font-mono font-extrabold text-red-900">
                          {b.classCode}
                        </span>
                        {hasTeacher ? (
                          <span className="font-medium text-stone-500"> · {teacherName}</span>
                        ) : null}
                      </p>
                    </button>

                    {blockMeetingUrl ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <a
                          href={blockMeetingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid={joinTestId}
                          className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-extrabold text-white shadow-2xs hover:bg-emerald-800"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>{tr('Vào học', 'Join')}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              b.sessionNum >= 1
                                ? `/classrooms?class=${encodeURIComponent(b.classCode)}&session=${b.sessionNum}`
                                : `/classrooms?class=${encodeURIComponent(b.classCode)}`
                            )
                          }
                          title={tr('Xem lớp', 'View class')}
                          aria-label={tr('Xem lớp', 'View class')}
                          className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 hover:border-red-300 hover:bg-red-50 hover:text-red-800"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            b.sessionNum >= 1
                              ? `/classrooms?class=${encodeURIComponent(b.classCode)}&session=${b.sessionNum}`
                              : `/classrooms?class=${encodeURIComponent(b.classCode)}`
                          )
                        }
                        className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl bg-red-800 px-2.5 py-2 text-xs font-bold text-white hover:bg-red-900"
                      >
                        <span>{tr('Xem lớp', 'Class')}</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              });
            })()
          )}
        </div>
      </div>

      {/* Unscheduled secondary class strip (if student has both scheduled & unscheduled classes) */}
      {unscheduledClasses.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-[11px] text-stone-600">
          <span className="font-bold">
            {tr('Lớp chưa có lịch cố định:', 'Pending schedule:')}
          </span>
          {unscheduledClasses.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => navigate(`/classrooms?class=${encodeURIComponent(c.id)}`)}
              className="rounded-lg border border-stone-300 bg-white px-2 py-0.5 font-bold text-stone-800 hover:border-red-400 hover:text-red-800"
            >
              {c.id} →
            </button>
          ))}
        </div>
      )}

      {/* Read-Only Viewport-Aware Student Session Popover (Desktop anchored / Mobile bottom sheet) */}
      {popoverBlock && popoverStatus && (
        <>
          {popoverPos.isMobileSheet && (
            <div
              data-testid="student-calendar-popover-backdrop"
              onClick={closePopover}
              className="fixed inset-0 z-40 !mt-0 bg-stone-950/35 backdrop-blur-[1px] md:hidden"
            />
          )}
          <div
            ref={popoverRef}
            data-testid="student-calendar-popover"
            onMouseEnter={popoverPos.isMobileSheet ? undefined : clearHoverTimer}
            onMouseLeave={popoverPos.isMobileSheet ? undefined : scheduleHoverClose}
            style={
              popoverPos.isMobileSheet
                ? undefined
                : { top: popoverPos.top, left: popoverPos.left }
            }
            className={
              popoverPos.isMobileSheet
                ? 'fixed inset-x-3 bottom-16 z-50 !mt-0 mx-auto max-w-sm rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xl'
                : 'fixed z-50 !mt-0 w-64 max-w-[calc(100vw-24px)] rounded-xl border border-stone-200 bg-white p-3 shadow-2xl'
            }
          >
          {(() => {
            const sublineParts: string[] = [];
            if (popoverPos.isMobileSheet) {
              sublineParts.push(
                `${popoverDayShort ? `${popoverDayShort} ` : ''}${formatVnShortDate(popoverBlock.dateStr)} · ${popoverBlock.startTime}–${popoverBlock.endTime}`
              );
            }
            if (isMultiClass) {
              if (popoverBlock.sessionNum > 0) {
                sublineParts.push(popoverBlock.classCode);
              }
              const tName = String(popoverBlock.classItem.teacher_name || '').trim();
              if (tName && tName !== 'Chưa phân công giáo viên') {
                sublineParts.push(tName);
              }
            }
            const sublineText = sublineParts.join(' · ');
            return (
              <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-display text-sm font-extrabold text-stone-900">
                      {popoverBlock.sessionNum > 0
                        ? `${tr('Buổi', 'Session')} ${popoverBlock.sessionNum}`
                        : popoverBlock.classCode}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${popoverStatus.pillClass}`}
                    >
                      {popoverStatus.label}
                    </span>
                  </div>
                  {sublineText && (
                    <p className="mt-0.5 truncate text-[11px] font-medium text-stone-500">
                      {sublineText}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={closePopover}
                  className="-mr-1 -mt-0.5 rounded p-1 text-stone-400 hover:bg-stone-100"
                  aria-label={tr('Đóng', 'Close')}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })()}

          {/* Session topic / teacher note (shown ONLY when distinct from "Buổi N") */}
          {(popoverTopic || popoverNote) && (
            <div className="mt-2 space-y-0.5 text-[11px]">
              {popoverTopic && (
                <p
                  data-testid="student-calendar-popover-topic"
                  className="font-semibold text-stone-800"
                >
                  {popoverTopic}
                </p>
              )}
              {popoverNote && (
                <p className="line-clamp-2 text-stone-600">{popoverNote}</p>
              )}
            </div>
          )}

          {/* Postpone / Makeup details if present */}
          {(popoverBlock.postponeReason || popoverBlock.makeupDate || popoverBlock.originalDate) && (
            <div className="mt-2 space-y-0.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
              {popoverBlock.postponeReason && (
                <p className="font-medium">
                  {tr('Lý do:', 'Reason:')} {popoverBlock.postponeReason}
                </p>
              )}
              {popoverBlock.makeupDate && (
                <p className="font-bold">
                  {tr('Học bù:', 'Makeup:')} {formatVnShortDate(popoverBlock.makeupDate)}
                  {popoverBlock.makeupTime ? ` (${popoverBlock.makeupTime})` : ''}
                </p>
              )}
              {popoverBlock.originalDate && (
                <p className="font-semibold">
                  {tr('Học bù cho ngày', 'Makeup for')}{' '}
                  {formatVnShortDate(popoverBlock.originalDate)}
                </p>
              )}
            </div>
          )}

          {/* Actionable Homework Status Row (never blank guesswork) */}
          {(popoverHwSummary || !popoverStatus.isPostponed) && (
            <div
              data-testid="student-calendar-popover-hw"
              className={`mt-2 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                popoverHwSummary
                  ? popoverNeedHwCount > 0
                    ? 'bg-red-50 text-red-900'
                    : popoverHwSummary.pendingCount > 0
                    ? 'bg-amber-50 text-amber-900'
                    : 'bg-emerald-50 text-emerald-900'
                  : 'bg-stone-50 text-stone-500'
              }`}
            >
              <FileCheck2
                className={`h-3.5 w-3.5 shrink-0 ${
                  popoverHwSummary
                    ? popoverNeedHwCount > 0
                      ? 'text-red-700'
                      : popoverHwSummary.pendingCount > 0
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                    : 'text-stone-400'
                }`}
              />
              <span>
                {popoverHwSummary
                  ? popoverNeedHwCount > 0
                    ? tr(
                        `${popoverHwSummary.totalExercises} bài tập · ${popoverNeedHwCount} cần làm`,
                        `${popoverHwSummary.totalExercises} exercises · ${popoverNeedHwCount} to do`
                      )
                    : popoverHwSummary.pendingCount > 0
                    ? tr(
                        `${popoverHwSummary.totalExercises} bài tập · Đã nộp, chờ chấm`,
                        `${popoverHwSummary.totalExercises} exercises · Submitted, awaiting grade`
                      )
                    : tr(
                        `${popoverHwSummary.totalExercises} bài tập · Đã chấm`,
                        `${popoverHwSummary.totalExercises} exercises · Graded`
                      )
                  : tr('Chưa có BTVN buổi này', 'No homework for this session')}
              </span>
            </div>
          )}

          {/* Read-only Student Quick Actions */}
          <div className="mt-2.5 flex flex-col gap-1.5">
            {popoverMeetingUrl && (
              <a
                href={popoverMeetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="student-calendar-join-meeting-btn"
                className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{tr('Vào phòng học', 'Join Live Room')}</span>
              </a>
            )}
            {popoverRecordingUrl && (
              <a
                href={popoverRecordingUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="student-calendar-recording-btn"
                className="inline-flex min-h-[32px] items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
              >
                <Video className="h-3.5 w-3.5" />
                <span>{tr('Xem lại video', 'Watch Recording')}</span>
              </a>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="student-calendar-view-class-btn"
                onClick={() => {
                  const cls = popoverBlock.classCode;
                  const sNum = popoverBlock.sessionNum;
                  closePopover();
                  navigate(
                    sNum >= 1
                      ? `/classrooms?class=${encodeURIComponent(cls)}&session=${sNum}`
                      : `/classrooms?class=${encodeURIComponent(cls)}`
                  );
                }}
                className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg bg-red-800 px-2 py-1.5 text-[11px] font-bold text-white hover:bg-red-900"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>
                  {popoverNeedHwCount > 0
                    ? tr('Nộp BTVN', 'Submit HW')
                    : tr('Xem buổi học', 'View Session')}
                </span>
              </button>
              <button
                type="button"
                data-testid="student-calendar-open-chat-btn"
                onClick={() => {
                  const cls = popoverBlock.classCode;
                  closePopover();
                  navigate(`/chat?room=class:${encodeURIComponent(cls)}`);
                }}
                className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-[11px] font-bold text-stone-800 hover:border-red-300 hover:bg-red-50 hover:text-red-900"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>{tr('Chat lớp', 'Class Chat')}</span>
              </button>
            </div>
          </div>
        </div>
        </>
      )}
    </section>
  );
};
