import React, { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarCheck2,
  CalendarDays,
  CalendarHeart,
  Camera,
  ChevronLeft,
  ChevronRight,
  Check,
  Copy,
  ExternalLink,
  Link2,
  PauseCircle,
  Pencil,
  RotateCcw,
  ArrowRight,
  ArrowRightLeft,
  Calendar as CalendarIcon,
  MessageSquare,
  Plus,
  Trophy,
  Trash2,
  UserCheck,
  Video,
  X,
} from 'lucide-react';
import { getServerNowMs, ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n } from '@/i18n';
import { DEMO_CLASSES, DEMO_HOMEWORKS } from '@/lib/demoData';
import { ClassScheduleModal } from '@/features/classrooms/components/ClassScheduleModal';
import { CalendarDatePicker } from '@/components/ui/CalendarDatePicker';
import {
  ScrollTimePicker,
  computeDurationMinutes,
  shiftTimeByMinutes,
} from '@/components/ui/ScrollTimePicker';
import {
  buildClassColorMap,
  classifyCalendarBlockState,
  computeWeekCalendarBlocks,
  countScheduledShiftsOnDate,
  extractMeetingUrlFromText,
  filterTeacherAssignedClasses,
  formatMeetingLinkLabel,
  formatVnDateShort,
  getClassColorTheme,
  getScheduledShiftInfoOnDate,
  getVnNowParts,
  getVnWeekDays,
  isPastMonthSessionLockedForRole,
  mergeTeachingAssignmentsIntoBlocks,
  type CalendarSessionBlock,
} from '../utils/scheduleCalendarUtils';
import { TeacherCompletionAlertBanner } from './TeacherCompletionAlertBanner';
import { TeacherParentMeetingAlertBanner } from '@/features/parent-meetings/TeacherParentMeetingAlertBanner';
import {
  TeacherCompletionProofModal,
  type CompletionProofSessionTarget,
} from './TeacherCompletionProofModal';
import { TeacherGradingPopup } from './TeacherGradingPopup';
import { SessionCoTeacherModal } from './SessionCoTeacherModal';
import { WebStartAnchorModal } from './WebStartAnchorModal';

const GlobalPendingGradingPillAndDrawer = lazy(() =>
  import('./GlobalPendingGradingDrawer').then((m) => ({
    default: m.GlobalPendingGradingPillAndDrawer,
  }))
);
const TeacherParentMeetingsModal = lazy(() =>
  import('@/features/parent-meetings/TeacherParentMeetingsModal').then((m) => ({
    default: m.TeacherParentMeetingsModal,
  }))
);
const TeacherMonthlyPayrollDrawer = lazy(() =>
  import('./TeacherMonthlyPayrollDrawer').then((m) => ({
    default: m.TeacherMonthlyPayrollDrawer,
  }))
);
import type {
  KtnClassItem,
  KtnClassSession,
  KtnHomework,
  KtnPendingCompletionsResponse,
  KtnTeachingAssignment,
} from '@/types/ktn.types';

export const TeacherHome: React.FC = () => {
  const { lang, tr } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const [serverNowMs, setServerNowMs] = useState<number>(() => getServerNowMs());
  useEffect(() => {
    const syncClock = () => setServerNowMs(getServerNowMs());
    const timer = window.setInterval(syncClock, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncClock();
      }
    };
    window.addEventListener('focus', syncClock);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncClock);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const weekDays = useMemo(() => getVnWeekDays(weekOffset, serverNowMs), [weekOffset, serverNowMs]);

  const initialVnToday = getVnNowParts(serverNowMs).dateStr;
  const [selectedMobileDay, setSelectedMobileDay] = useState<string>(initialVnToday);

  useEffect(() => {
    if (!weekDays.some((d) => d.dateStr === selectedMobileDay)) {
      const todayMatch = weekDays.find((d) => d.isToday);
      setSelectedMobileDay(todayMatch?.dateStr || weekDays[0]?.dateStr || '');
    }
  }, [weekDays, selectedMobileDay]);

  const classesQuery = useQuery<KtnClassItem[]>({
    queryKey: ['ktn-classes', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_CLASSES;
      return ktnApi.getClasses();
    },
    enabled: Boolean(user) || isDemoMode,
    staleTime: 30_000,
  });

  const homeworksQuery = useQuery<KtnHomework[]>({
    queryKey: ['ktn-homeworks', 'teacher-all', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_HOMEWORKS;
      const [recent, pending] = await Promise.all([
        ktnApi.getHomeworks(),
        ktnApi.getHomeworks({ status: 'pending', limit: 200 }).catch(() => [] as KtnHomework[]),
      ]);
      const byId = new Map<string, KtnHomework>();
      for (const item of pending) {
        if (item?.id) byId.set(item.id, item);
      }
      for (const item of recent) {
        if (item?.id && !byId.has(item.id)) byId.set(item.id, item);
      }
      return byId.size > 0 ? Array.from(byId.values()) : recent;
    },
    enabled: Boolean(user) || isDemoMode,
    staleTime: 30_000,
  });

  const classesList = useMemo(() => {
    const raw = classesQuery.data ?? (isDemoMode ? DEMO_CLASSES : []);
    return filterTeacherAssignedClasses(raw, user, isDemoMode);
  }, [classesQuery.data, isDemoMode, user]);

  const classColorMap = useMemo(
    () => buildClassColorMap(classesList.map((c) => c.id)),
    [classesList]
  );

  // Fetch class sessions for confirmed classes so taught/postponed status syncs cleanly on calendar
  const confirmedClassCodes = useMemo(
    () => classesList.map((c) => c.id).filter(Boolean),
    [classesList]
  );

  const sessionsMapQuery = useQuery<Record<string, KtnClassSession[]>>({
    queryKey: ['ktn-teacher-calendar-sessions', confirmedClassCodes.join(','), user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || confirmedClassCodes.length === 0) return {};
      const entries = await Promise.all(
        confirmedClassCodes.map(async (cls) => {
          try {
            const list = await ktnApi.getClassSessions(cls);
            return [cls.toUpperCase(), list] as const;
          } catch {
            return [cls.toUpperCase(), [] as KtnClassSession[]] as const;
          }
        })
      );
      return Object.fromEntries(entries);
    },
    enabled: confirmedClassCodes.length > 0 && (Boolean(user) || isDemoMode),
    staleTime: 30_000,
  });

  const teachingAssignmentsQuery = useQuery<{
    ok: boolean;
    incoming: KtnTeachingAssignment[];
    outgoing: KtnTeachingAssignment[];
  }>({
    queryKey: ['ktn-teacher-teaching-assignments', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getTeacherTeachingAssignments !== 'function') {
        return { ok: true, incoming: [], outgoing: [] };
      }
      try {
        return await ktnApi.getTeacherTeachingAssignments();
      } catch {
        return { ok: true, incoming: [], outgoing: [] };
      }
    },
    enabled: Boolean(user) || isDemoMode,
    staleTime: 30_000,
    retry: false,
  });

  const weekBlocks = useMemo(() => {
    const rawBlocks = computeWeekCalendarBlocks(
      classesList,
      weekDays,
      sessionsMapQuery.data || {},
      serverNowMs
    );
    return mergeTeachingAssignmentsIntoBlocks(
      rawBlocks,
      weekDays,
      teachingAssignmentsQuery.data?.incoming || [],
      teachingAssignmentsQuery.data?.outgoing || []
    );
  }, [
    classesList,
    weekDays,
    sessionsMapQuery.data,
    serverNowMs,
    teachingAssignmentsQuery.data,
  ]);

  const pendingCompletionsQuery = useQuery<KtnPendingCompletionsResponse | null>({
    queryKey: ['ktn-teacher-pending-completions', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getTeacherPendingCompletions !== 'function') {
        return null;
      }
      try {
        return await ktnApi.getTeacherPendingCompletions();
      } catch {
        return null;
      }
    },
    enabled:
      (Boolean(user) || isDemoMode) &&
      (user?.role === 'teacher' || user?.role === 'admin' || isDemoMode),
    staleTime: 30_000,
    retry: false,
  });

  // Collapse unused empty hours on desktop Google Calendar grid
  const { startHour, endHour } = useMemo(() => {
    if (weekBlocks.length === 0) return { startHour: 18, endHour: 22 };
    let minH = 23;
    let maxH = 0;
    for (const b of weekBlocks) {
      minH = Math.min(minH, Math.floor(b.startMinutes / 60));
      maxH = Math.max(maxH, Math.ceil(b.endMinutes / 60));
    }
    return {
      startHour: Math.max(6, minH),
      endHour: Math.min(23, Math.max(minH + 2, maxH)),
    };
  }, [weekBlocks]);

  const hoursList = useMemo(() => {
    const arr: number[] = [];
    for (let h = startHour; h <= endHour; h++) arr.push(h);
    return arr;
  }, [startHour, endHour]);

  const pendingHomeworks = useMemo(
    () => (homeworksQuery.data || []).filter((h) => h.status === 'pending'),
    [homeworksQuery.data]
  );

  const tuitionOverviewQuery = useQuery({
    queryKey: ['ktn-tuition-overview', 'teacher', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getTuitionOverview !== 'function') return null;
      return ktnApi.getTuitionOverview({ summary: true });
    },
    enabled: Boolean(user) && !isDemoMode,
    staleTime: 60_000,
    retry: false,
  });

  const teacherAttentionTuitionClass = useMemo(() => {
    const list = tuitionOverviewQuery.data?.classes || [];
    return (
      list.find(
        (c) => !c.markedFullyPaid && (Number(c.overdueCount || 0) + Number(c.dueSoonCount || 0) > 0)
      ) || null
    );
  }, [tuitionOverviewQuery.data]);

  const forumSummaryQuery = useQuery({
    queryKey: ['ktn-teacher-home-forum-summary', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return {
          unansweredCount: 1,
          overdue12hCount: 0,
          warn2hCount: 0,
          myPoints: 23,
          myRank: 1,
        };
      }
      const hasForumApi =
        typeof ktnApi?.getForumLeaderboard === 'function' &&
        typeof ktnApi?.getForumQuestions === 'function';
      if (!hasForumApi) return null;
      const [lbRes, qRes] = await Promise.all([
        ktnApi.getForumLeaderboard().catch(() => null),
        ktnApi.getForumQuestions({ status: 'unanswered' }).catch(() => null),
      ]);
      const rows = lbRes?.leaderboard || [];
      const myEmailLower = String(user?.email || '').trim().toLowerCase();
      const myCodeUpper = String(user?.code || '').trim().toUpperCase();
      const idx = rows.findIndex((r: any) => {
        const em = String(r.teacherEmail || '').trim().toLowerCase();
        const code = String(r.teacherCode || r.teacherId || '').trim().toUpperCase();
        return (myEmailLower && em === myEmailLower) || (myCodeUpper && code === myCodeUpper);
      });
      const myEntry = idx >= 0 ? rows[idx] : null;
      const qs = qRes?.questions || [];
      return {
        unansweredCount:
          Number(
            (qRes?.summary as any)?.unansweredCount ??
              qRes?.summary?.openCount ??
              qs.length ??
              lbRes?.openQuestionsCount ??
              0
          ) || 0,
        overdue12hCount: Number(lbRes?.slaOverview?.overdue12hCount ?? 0) || 0,
        warn2hCount: Number(lbRes?.slaOverview?.warn2hCount ?? 0) || 0,
        myPoints: Number(myEntry?.periodPoints ?? myEntry?.monthlyPoints ?? 0) || 0,
        myRank: idx >= 0 ? idx + 1 : null,
      };
    },
    enabled:
      (Boolean(user) || isDemoMode) &&
      (user?.role === 'teacher' || user?.role === 'admin' || isDemoMode),
    staleTime: 60_000,
    retry: false,
  });

  // Grading modal triggered from GlobalPendingGradingDrawer
  const [gradingTargetHw, setGradingTargetHw] = useState<KtnHomework | null>(null);
  const [gradingQueue, setGradingQueue] = useState<KtnHomework[]>([]);

  // Popover state on block click/hover
  const [activePopover, setActivePopover] = useState<{
    block: CalendarSessionBlock;
    anchorRect: { top: number; left: number; right: number; bottom: number };
    pinned?: boolean;
  } | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const activePopoverRef = useRef(activePopover);
  activePopoverRef.current = activePopover;
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number; isMobileSheet?: boolean }>({
    top: 16,
    left: 16,
    isMobileSheet: false,
  });
  const [showPostponeForm, setShowPostponeForm] = useState<boolean>(false);
  const [postponeReason, setPostponeReason] = useState<string>('');
  const [makeupDate, setMakeupDate] = useState<string>('');
  const [makeupTime, setMakeupTime] = useState<string>('');
  const [showSubstituteForm, setShowSubstituteForm] = useState<boolean>(false);
  const [substituteReason, setSubstituteReason] = useState<string>('');
  const [proofModalState, setProofModalState] = useState<{
    open: boolean;
    mode: 'complete' | 'edit_record';
    block: CalendarSessionBlock;
    sessionNum: number;
  } | null>(null);
  const [anchorOverride, setAnchorOverride] = useState<string>('');
  const [popoverError, setPopoverError] = useState<string>('');
  const [showLinkEditor, setShowLinkEditor] = useState<boolean>(false);
  const [linkInputValue, setLinkInputValue] = useState<string>('');
  const [linkScope, setLinkScope] = useState<'session' | 'class_default'>('session');
  const [linkPostToChat, setLinkPostToChat] = useState<boolean>(false);
  const [linkCopied, setLinkCopied] = useState<boolean>(false);
  const [taughtCountdownSec, setTaughtCountdownSec] = useState<number | null>(null);
  const [scheduleModalClassItem, setScheduleModalClassItem] = useState<KtnClassItem | null>(null);
  const [scheduleClassPickerOpen, setScheduleClassPickerOpen] = useState<boolean>(false);
  const [scheduleSaving, setScheduleSaving] = useState<boolean>(false);
  const [webAnchorTarget, setWebAnchorTarget] = useState<{
    classCode: string;
    className?: string;
    initialSessionNum: number;
    initialDate?: string;
  } | null>(null);
  const [coTeacherTarget, setCoTeacherTarget] = useState<{
    classCode: string;
    className?: string;
    sessionNum: number | null;
    sessionDate: string;
    startTime?: string;
    endTime?: string;
    proofImageUrl?: string;
    recordingUrl?: string;
  } | null>(null);
  const [showRescheduleForm, setShowRescheduleForm] = useState<boolean>(false);
  const [rescheduleNewDate, setRescheduleNewDate] = useState<string>('');
  const [rescheduleStartTime, setRescheduleStartTime] = useState<string>('');
  const [rescheduleEndTime, setRescheduleEndTime] = useState<string>('');
  const [rescheduleNote, setRescheduleNote] = useState<string>('');
  const [rescheduleNotify, setRescheduleNotify] = useState<boolean>(true);
  const [showPopoverEditDateForm, setShowPopoverEditDateForm] = useState<boolean>(false);
  const [popoverEditDateInput, setPopoverEditDateInput] = useState<string>('');
  const [confirmPopoverUnconfirm, setConfirmPopoverUnconfirm] = useState<boolean>(false);
  const [showSwitchToPostponedForm, setShowSwitchToPostponedForm] = useState<boolean>(false);
  const [switchPostponeReason, setSwitchPostponeReason] = useState<string>('');
  const [switchMakeupDate, setSwitchMakeupDate] = useState<string>('');
  const [switchMakeupTime, setSwitchMakeupTime] = useState<string>('');
  const [showTransferShiftPicker, setShowTransferShiftPicker] = useState<boolean>(false);
  const [quickAddModalOpen, setQuickAddModalOpen] = useState<boolean>(false);
  const [quickAddClassCode, setQuickAddClassCode] = useState<string>('');
  const [quickAddDate, setQuickAddDate] = useState<string>('');
  const [quickAddStartTime, setQuickAddStartTime] = useState<string>('19:00');
  const [quickAddEndTime, setQuickAddEndTime] = useState<string>('20:00');
  const [quickAddNote, setQuickAddNote] = useState<string>('');
  const [quickAddNotify, setQuickAddNotify] = useState<boolean>(true);
  const [quickAddError, setQuickAddError] = useState<string>('');

  const coTeacherExistingList = useMemo(() => {
    if (!coTeacherTarget) return [];
    const all = [
      ...(teachingAssignmentsQuery.data?.outgoing || []),
      ...(teachingAssignmentsQuery.data?.incoming || []),
    ];
    const seen = new Set<string>();
    const targetCode = String(coTeacherTarget.classCode || '').trim().toUpperCase();
    const list: KtnTeachingAssignment[] = [];
    for (const a of all) {
      if (!a || (a.assignmentType !== 'native_teacher' && a.assignmentType !== 'assistant')) continue;
      if (a.status === 'cancelled') continue;
      if (String(a.classCode || '').trim().toUpperCase() !== targetCode) continue;
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      list.push(a);
    }
    return list;
  }, [coTeacherTarget, teachingAssignmentsQuery.data]);

  const livePopoverBlock = useMemo(() => {
    if (!activePopover) return null;
    return weekBlocks.find((b) => b.id === activePopover.block.id) || activePopover.block;
  }, [activePopover, weekBlocks]);

  const pinPopover = () => {
    setActivePopover((prev) => {
      if (!prev || prev.pinned) return prev;
      const next = { ...prev, pinned: true };
      activePopoverRef.current = next;
      return next;
    });
  };

  const closePopover = () => {
    clearHoverTimer();
    setTaughtCountdownSec(null);
    activePopoverRef.current = null;
    setActivePopover(null);
  };

  useEffect(() => {
    if (taughtCountdownSec === null) return;
    if (taughtCountdownSec <= 0) {
      closePopover();
      return;
    }
    const timer = window.setTimeout(() => {
      setTaughtCountdownSec((prev) => (prev === null ? null : prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taughtCountdownSec]);

  useEffect(() => {
    setTaughtCountdownSec(null);
  }, [activePopover?.block.id]);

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
    const w = popoverRef.current?.offsetWidth || 296;
    const h = popoverRef.current?.offsetHeight || 280;
    const pad = 12;
    let left = activePopover.anchorRect.right + 8;
    if (left + w > vw - pad) {
      left = Math.max(pad, activePopover.anchorRect.left - w - 8);
      if (left + w > vw - pad) left = Math.max(pad, vw - w - pad);
    }
    let top = activePopover.anchorRect.top;
    if (top + h > vh - pad) top = Math.max(pad, vh - h - pad);
    setPopoverPos((prev) =>
      !prev.isMobileSheet && prev.top === top && prev.left === left
        ? prev
        : { top, left, isMobileSheet: false }
    );
  }, [
    activePopover,
    showPostponeForm,
    showLinkEditor,
    showSubstituteForm,
    showRescheduleForm,
    showPopoverEditDateForm,
    confirmPopoverUnconfirm,
    showSwitchToPostponedForm,
    showTransferShiftPicker,
  ]);

  const clearHoverTimer = () => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (hoverCloseTimerRef.current) clearTimeout(hoverCloseTimerRef.current);
    };
  }, []);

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
          '[data-testid="calendar-session-popover"], [data-testid^="calendar-block-"], [data-testid^="calendar-mobile-block-"]'
        )
      ) {
        return;
      }
      closePopover();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDocDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDocDown);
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
    setPopoverError('');
    const currentPop = activePopoverRef.current;
    const isSameBlock = Boolean(currentPop && currentPop.block.id === block.id);
    if (!isSameBlock) {
      setShowPostponeForm(false);
      setPostponeReason('');
      setMakeupDate('');
      setMakeupTime('');
      setShowSubstituteForm(false);
      setSubstituteReason('');
      setAnchorOverride(block.sessionNum > 0 ? String(block.sessionNum) : '');
      setShowLinkEditor(false);
      setLinkInputValue('');
      setLinkScope('session');
      setLinkPostToChat(false);
      setLinkCopied(false);
      setShowRescheduleForm(false);
      setRescheduleNewDate('');
      setRescheduleStartTime('');
      setRescheduleEndTime('');
      setRescheduleNote('');
      setRescheduleNotify(true);
      setShowPopoverEditDateForm(false);
      setPopoverEditDateInput('');
      setConfirmPopoverUnconfirm(false);
      setShowSwitchToPostponedForm(false);
      setSwitchPostponeReason('');
      setSwitchMakeupDate('');
      setSwitchMakeupTime('');
      setShowTransferShiftPicker(false);
    }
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

  const sessionActionMutation = useMutation({
    mutationFn: async (vars: {
      classCode: string;
      sessionNum: number;
      action:
        | 'taught'
        | 'postponed'
        | 'unpostpone'
        | 'set_current_lesson'
        | 'update_session'
        | 'unconfirm'
        | 'transfer_shift'
        | 'switch_to_postponed';
      sessionDate: string;
      startTime?: string;
      slotStartTime?: string;
      targetStartTime?: string;
      fromStartTime?: string;
      originalStartTime?: string;
      postponeReason?: string;
      makeupDate?: string;
      makeupTime?: string;
      proofImageUrl?: string;
      recordingUrl?: string;
      assignmentId?: string;
      confirmAdditionalShift?: boolean;
      source?: 'sheet' | 'calendar_or_banner';
    }) => {
      if (isDemoMode) {
        return {
          ok: true,
          classCode: vars.classCode,
          action: vars.action,
          sessionNum: vars.sessionNum,
          currentLesson: vars.action === 'taught' ? vars.sessionNum + 1 : vars.sessionNum,
        };
      }
      if (vars.action === 'taught' && vars.assignmentId) {
        const res = await ktnApi.completeTeachingAssignment({
          assignmentId: vars.assignmentId,
          proofImageUrl: vars.proofImageUrl,
          recordingUrl: vars.recordingUrl,
        });
        return {
          ok: Boolean(res?.ok),
          classCode: vars.classCode,
          action: vars.action,
          sessionNum: vars.sessionNum,
          currentLesson: vars.sessionNum + 1,
        };
      }
      return ktnApi.recordTeacherSessionAction(vars);
    },
    onSuccess: (res, vars) => {
      setProofModalState(null);
      if (!vars.assignmentId && typeof res.currentLesson === 'number') {
        queryClient.setQueriesData<KtnClassItem[]>(
          { queryKey: ['ktn-classes'] },
          (prev) =>
            Array.isArray(prev)
              ? prev.map((c) =>
                  c.id.toUpperCase() === vars.classCode.toUpperCase()
                    ? { ...c, current_lesson: res.currentLesson! }
                    : c
                )
              : prev
        );
      }
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet', vars.classCode] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-class-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
      void queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      if (vars.action === 'taught') {
        setShowPostponeForm(false);
        setShowSubstituteForm(false);
        setShowRescheduleForm(false);
        setShowPopoverEditDateForm(false);
        setConfirmPopoverUnconfirm(false);
        setShowSwitchToPostponedForm(false);
        setShowTransferShiftPicker(false);
        setPopoverError('');
        pinPopover();
        setTaughtCountdownSec(3);
      } else {
        closePopover();
        addToast({
          title:
            vars.action === 'postponed'
              ? tr(
                  `Đã hoãn${vars.startTime ? ` ca ${vars.startTime}` : ''} ngày ${formatVnDateShort(vars.sessionDate)} & nhắn nhóm lớp`,
                  `Postponed ${vars.sessionDate} & notified class`
                )
              : vars.action === 'unpostpone'
              ? tr(
                  `Đã bỏ hoãn${vars.startTime ? ` ca ${vars.startTime}` : ''} ngày ${formatVnDateShort(vars.sessionDate)}`,
                  `Restored session on ${formatVnDateShort(vars.sessionDate)}`
                )
              : vars.action === 'transfer_shift'
              ? tr(
                  `Đã chuyển công Buổi ${vars.sessionNum} sang ca ${vars.targetStartTime || ''}`,
                  `Transferred Session ${vars.sessionNum} to ${vars.targetStartTime || ''}`
                )
              : vars.action === 'switch_to_postponed'
              ? tr(
                  `Đã đổi Buổi ${vars.sessionNum}${vars.startTime ? ` ca ${vars.startTime}` : ''} sang Tạm hoãn`,
                  `Switched Session ${vars.sessionNum} to Postponed`
                )
              : vars.action === 'update_session'
              ? tr(`Đã sửa ngày buổi ${vars.sessionNum} thành ${formatVnDateShort(vars.sessionDate)}`, `Updated session date`)
              : vars.action === 'unconfirm'
              ? tr(`Đã hủy chấm công Buổi ${vars.sessionNum}`, `Unconfirmed session ${vars.sessionNum}`)
              : tr(`Đã đặt buổi hiện tại: Buổi ${res.currentLesson}`, `Set current session: ${res.currentLesson}`),
          variant: 'success',
        });
      }
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : tr('Thao tác thất bại', 'Action failed');
      setPopoverError(msg);
      addToast({
        title: tr('Thao tác thất bại', 'Action failed'),
        description: msg,
        variant: 'error',
      });
    },
  });

  const rescheduleMutation = useMutation({
    mutationFn: async (vars: {
      block: CalendarSessionBlock;
      newDate: string;
      startTime: string;
      endTime: string;
      note: string;
      notifyMembers: boolean;
    }) => {
      if (isDemoMode) return { ok: true };
      const cfg = vars.block.classItem.scheduleConfig;
      const prevExceptions = Array.isArray(cfg?.exceptions) ? cfg.exceptions : [];
      const blockDow = vars.block.dayOfWeek;
      const sameDayWeeklySlotsCount = Array.isArray(cfg?.scheduleSlots)
        ? cfg.scheduleSlots.filter((sl) => Number(sl?.dayOfWeek) === blockDow).length
        : 0;
      const targetOrigStart =
        !vars.block.isMakeup && sameDayWeeklySlotsCount >= 2 && vars.block.startTime
          ? vars.block.startTime
          : '';
      const nextExceptions = [
        ...prevExceptions.filter((ex) =>
          vars.block.isMakeup
            ? !(
                ex.newDate === vars.block.dateStr ||
                (vars.block.originalDate &&
                  ex.date === vars.block.originalDate &&
                  (!targetOrigStart || (ex.originalStartTime || '') === targetOrigStart))
              )
            : targetOrigStart
              ? !(ex.date === vars.block.dateStr && (ex.originalStartTime || '') === targetOrigStart)
              : ex.date !== vars.block.dateStr
        ),
        {
          date: vars.block.isMakeup && vars.block.originalDate ? vars.block.originalDate : vars.block.dateStr,
          ...(targetOrigStart ? { originalStartTime: targetOrigStart } : {}),
          type: 'rescheduled' as const,
          newDate: vars.newDate,
          startTime: vars.startTime,
          endTime: vars.endTime,
          note: vars.note || `Đổi từ ${formatVnDateShort(vars.block.dateStr)} sang ${formatVnDateShort(vars.newDate)}`,
        },
      ];
      return ktnApi.saveClassSchedule({
        classCode: vars.block.classCode,
        daysOfWeek: cfg?.daysOfWeek || [],
        startTime: cfg?.startTime || vars.block.startTime || '19:30',
        endTime: cfg?.endTime || vars.block.endTime || '20:30',
        timezone: cfg?.timezone || 'Asia/Ho_Chi_Minh',
        effectiveFrom: cfg?.effectiveFrom || vars.block.dateStr,
        effectiveUntil: cfg?.effectiveUntil ?? null,
        mode: cfg?.scheduleMode || cfg?.mode || 'weekly',
        scheduleSlots: cfg?.scheduleSlots,
        customSessions: cfg?.customSessions || [],
        exceptions: nextExceptions,
        meetingUrl: cfg?.meetingUrl || '',
        status: cfg?.status || 'confirmed',
        notifyMembers: vars.notifyMembers,
        teacherWeeklyUpdate: false,
      });
    },
    onSuccess: (_res, vars) => {
      setShowRescheduleForm(false);
      closePopover();
      void queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      addToast({
        title: tr(
          `Đã đổi buổi ${vars.block.classCode} sang ${formatVnDateShort(vars.newDate)} (${vars.startTime}–${vars.endTime})`,
          `Rescheduled ${vars.block.classCode} to ${formatVnDateShort(vars.newDate)}`
        ),
        variant: 'success',
      });
    },
    onError: (err) => {
      setPopoverError(
        err instanceof Error ? err.message : tr('Không đổi được lịch buổi học.', 'Could not reschedule session.')
      );
    },
  });

  const removeScheduleAdjustmentMutation = useMutation({
    mutationFn: async (vars: {
      block: CalendarSessionBlock;
      kind: 'delete_extra' | 'undo_reschedule';
    }) => {
      if (isDemoMode) return { ok: true };
      const cfg = vars.block.classItem.scheduleConfig;
      const prevCustom = Array.isArray(cfg?.customSessions) ? cfg.customSessions : [];
      const prevExceptions = Array.isArray(cfg?.exceptions) ? cfg.exceptions : [];
      const nextCustom =
        vars.kind === 'delete_extra'
          ? prevCustom.filter((cs) => {
              const d = String(cs?.date || '').trim().slice(0, 10);
              const st = String(cs?.startTime || '').trim().slice(0, 5);
              return !(d === vars.block.dateStr && (!vars.block.startTime || !st || st === vars.block.startTime));
            })
          : prevCustom;
      const nextExceptions =
        vars.kind === 'undo_reschedule'
          ? prevExceptions.filter((ex) => {
              if (!ex) return false;
              const matchesNew =
                vars.block.isMakeup &&
                ex.newDate === vars.block.dateStr &&
                (!vars.block.originalDate || ex.date === vars.block.originalDate) &&
                (!vars.block.exceptionOriginalStartTime ||
                  (ex.originalStartTime || '') === vars.block.exceptionOriginalStartTime);
              const matchesSource =
                !vars.block.isMakeup &&
                ex.date === vars.block.dateStr &&
                ex.type === 'rescheduled' &&
                (!vars.block.exceptionOriginalStartTime ||
                  (ex.originalStartTime || '') === vars.block.exceptionOriginalStartTime);
              return !(matchesNew || matchesSource);
            })
          : prevExceptions;
      return ktnApi.saveClassSchedule({
        classCode: vars.block.classCode,
        daysOfWeek: cfg?.daysOfWeek || [],
        startTime: cfg?.startTime || vars.block.startTime || '19:30',
        endTime: cfg?.endTime || vars.block.endTime || '20:30',
        timezone: cfg?.timezone || 'Asia/Ho_Chi_Minh',
        effectiveFrom: cfg?.effectiveFrom || vars.block.dateStr,
        effectiveUntil: cfg?.effectiveUntil ?? null,
        mode: cfg?.scheduleMode || cfg?.mode || 'weekly',
        scheduleSlots: cfg?.scheduleSlots,
        customSessions: nextCustom,
        exceptions: nextExceptions,
        meetingUrl: cfg?.meetingUrl || '',
        status: cfg?.status || 'confirmed',
        notifyMembers: false,
        teacherWeeklyUpdate: false,
      });
    },
    onSuccess: (_res, vars) => {
      closePopover();
      void queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      addToast({
        title:
          vars.kind === 'delete_extra'
            ? tr(
                `Đã xóa buổi lẻ ${vars.block.classCode} (${formatVnDateShort(vars.block.dateStr)})`,
                `Deleted extra session ${vars.block.classCode}`
              )
            : tr(
                `Đã hoàn tác đổi lịch ${vars.block.classCode}`,
                `Undid reschedule for ${vars.block.classCode}`
              ),
        variant: 'success',
      });
    },
    onError: (err) => {
      setPopoverError(
        err instanceof Error ? err.message : tr('Chưa thực hiện được thao tác này.', 'Action failed.')
      );
    },
  });

  const quickAddExtraSessionMutation = useMutation({
    mutationFn: async (vars: {
      classItem: KtnClassItem;
      date: string;
      startTime: string;
      endTime: string;
      note: string;
      notifyMembers: boolean;
    }) => {
      if (isDemoMode) return { ok: true };
      const cfg = vars.classItem.scheduleConfig;
      const prevCustom = Array.isArray(cfg?.customSessions) ? cfg.customSessions : [];
      const duplicate = prevCustom.some(
        (cs) =>
          String(cs?.date || '').trim().slice(0, 10) === vars.date &&
          String(cs?.startTime || '').trim().slice(0, 5) === vars.startTime
      );
      if (duplicate) {
        throw new Error(
          tr(
            `Lớp ${vars.classItem.id} đã có buổi lẻ lúc ${vars.startTime} ngày ${formatVnDateShort(vars.date)}.`,
            `An extra session already exists at ${vars.startTime} on ${formatVnDateShort(vars.date)}.`
          )
        );
      }
      const nextCustom = [
        ...prevCustom,
        {
          date: vars.date,
          startTime: vars.startTime,
          endTime: vars.endTime,
          ...(vars.note ? { title: vars.note } : {}),
        },
      ];
      return ktnApi.saveClassSchedule({
        classCode: vars.classItem.id,
        daysOfWeek: cfg?.daysOfWeek || [],
        startTime: cfg?.startTime || vars.startTime || '19:00',
        endTime: cfg?.endTime || vars.endTime || '20:00',
        timezone: cfg?.timezone || 'Asia/Ho_Chi_Minh',
        effectiveFrom: cfg?.effectiveFrom || vars.date,
        effectiveUntil: cfg?.effectiveUntil ?? null,
        mode: cfg?.scheduleMode || cfg?.mode || (cfg?.daysOfWeek?.length ? 'weekly' : 'custom_sessions'),
        scheduleSlots: cfg?.scheduleSlots,
        customSessions: nextCustom,
        exceptions: cfg?.exceptions || [],
        meetingUrl: cfg?.meetingUrl || '',
        status: cfg?.status || 'confirmed',
        notifyMembers: vars.notifyMembers,
        teacherWeeklyUpdate: false,
      });
    },
    onSuccess: (_res, vars) => {
      setQuickAddModalOpen(false);
      setQuickAddNote('');
      setQuickAddError('');
      void queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      addToast({
        title: tr(
          `Đã thêm buổi lẻ ${vars.classItem.id} · ${formatVnDateShort(vars.date)} (${vars.startTime}–${vars.endTime})`,
          `Added extra session ${vars.classItem.id}`
        ),
        variant: 'success',
      });
    },
    onError: (err) => {
      setQuickAddError(
        err instanceof Error ? err.message : tr('Không thêm được buổi lẻ.', 'Could not add extra session.')
      );
    },
  });

  const substituteRequestMutation = useMutation({
    mutationFn: async (vars: {
      classCode: string;
      sessionDate: string;
      startTime?: string;
      endTime?: string;
      sessionNum?: number;
      reason: string;
    }) => {
      return ktnApi.requestSubstituteSession(vars);
    },
    onSuccess: (_res, vars) => {
      setShowSubstituteForm(false);
      setSubstituteReason('');
      setPopoverError('');
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teaching-assignments'] });
      addToast({
        title: tr(
          `Đã gửi yêu cầu dạy thay buổi ${formatVnDateShort(vars.sessionDate)} (${vars.classCode}) tới Quản lý`,
          `Substitute request sent for ${vars.classCode} (${vars.sessionDate})`
        ),
        variant: 'success',
      });
    },
    onError: (err) => {
      setPopoverError(
        err instanceof Error && err.message
          ? err.message
          : tr('Chưa gửi được yêu cầu dạy thay.', 'Unable to submit substitute request.')
      );
    },
  });

  const meetingLinkMutation = useMutation({
    mutationFn: async (vars: {
      classCode: string;
      dateStr: string;
      startTime: string;
      meetingUrl?: string;
      scope: 'session' | 'class_default';
      mode: 'set' | 'clear';
      postToClassChat?: boolean;
      assignmentId?: string;
    }) => {
      if (isDemoMode) {
        return {
          ok: true,
          classCode: vars.classCode,
          meetingUrl: vars.mode === 'set' ? vars.meetingUrl || '' : '',
          scope: vars.scope,
          mode: vars.mode,
          postedToChat: Boolean(vars.postToClassChat && vars.mode === 'set'),
        };
      }
      if (vars.assignmentId) {
        const res = await ktnApi.setTeachingAssignmentMeetingLink({
          assignmentId: vars.assignmentId,
          meetingUrl: vars.mode === 'set' ? vars.meetingUrl || '' : '',
          mode: vars.mode,
        });
        return {
          ok: Boolean(res?.ok),
          classCode: vars.classCode,
          meetingUrl: vars.mode === 'set' ? (res?.assignment?.meetingUrl || vars.meetingUrl || '') : '',
          scope: 'session' as const,
          mode: vars.mode,
          postedToChat: Boolean(res?.postedToChat),
        };
      }
      return ktnApi.setTeacherSessionMeetingLink(vars);
    },
    onSuccess: (res, vars) => {
      setShowLinkEditor(false);
      setPopoverError('');
      queryClient.setQueriesData<KtnClassItem[]>(
        { queryKey: ['ktn-classes'] },
        (prev) => {
          const list = Array.isArray(prev) ? prev : isDemoMode ? DEMO_CLASSES : null;
          if (!list) return prev;
          return list.map((c) => {
            if (c.id.toUpperCase() !== vars.classCode.toUpperCase()) return c;
            if (res.scheduleConfig) {
              return {
                ...c,
                scheduleConfig: res.scheduleConfig,
                ...(Array.isArray(res.upcomingSessions) ? { upcomingSessions: res.upcomingSessions } : {}),
                ...(res.nextSession !== undefined ? { nextSession: res.nextSession } : {}),
              };
            }
            const curCfg = c.scheduleConfig || {
              classCode: vars.classCode,
              daysOfWeek: [],
              startTime: vars.startTime || '19:30',
              endTime: '20:30',
              timezone: 'Asia/Ho_Chi_Minh',
              effectiveFrom: '2026-01-01',
              effectiveUntil: null,
              mode: 'weekly' as const,
              customSessions: [],
              exceptions: [],
              status: 'confirmed' as const,
            };
            const nextMap = { ...(curCfg.sessionMeetingUrls || {}) };
            const slotKey = vars.startTime ? `${vars.dateStr}|${vars.startTime}` : vars.dateStr;
            let nextDefault = curCfg.meetingUrl || '';
            if (vars.scope === 'class_default') {
              nextDefault = vars.mode === 'set' ? vars.meetingUrl || '' : '';
              if (vars.mode === 'set' && nextMap[slotKey] === '__NONE__') delete nextMap[slotKey];
            } else if (vars.mode === 'clear') {
              if (nextDefault) nextMap[slotKey] = '__NONE__';
              else delete nextMap[slotKey];
            } else if (vars.meetingUrl) {
              nextMap[slotKey] = vars.meetingUrl;
            }
            return {
              ...c,
              scheduleConfig: {
                ...curCfg,
                meetingUrl: nextDefault,
                sessionMeetingUrls: nextMap,
                ...(vars.mode === 'set' && vars.meetingUrl
                  ? { lastMeetingUrl: vars.meetingUrl, lastMeetingUrlAt: new Date().toISOString() }
                  : {}),
              },
            };
          });
        }
      );
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet', vars.classCode] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-class-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
      void queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      addToast({
        title:
          vars.mode === 'clear'
            ? tr('Đã gỡ link phòng học', 'Meeting link removed')
            : res.postedToChat
            ? tr('Đã lưu link & gửi vào Chat lớp', 'Link saved & posted to class chat')
            : tr('Đã gắn link phòng học (tự gửi Chat trước 30p)', 'Meeting link saved (auto-posts 30m before class)'),
        variant: 'success',
      });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : tr('Không lưu được link.', 'Unable to save link.');
      setPopoverError(msg);
      addToast({
        title: tr('Lỗi gắn link phòng học', 'Meeting link error'),
        description: msg,
        variant: 'error',
      });
    },
  });

  const mobileDayBlocks = useMemo(
    () => weekBlocks.filter((b) => b.dateStr === selectedMobileDay),
    [weekBlocks, selectedMobileDay]
  );

  const weekRangeLabel =
    weekDays.length === 7 ? `${weekDays[0].dayNumLabel} – ${weekDays[6].dayNumLabel}` : '';

  const unscheduledClasses = useMemo(
    () => classesList.filter((c) => c.scheduleStatus !== 'confirmed' && !c.upcomingSessions?.length),
    [classesList]
  );

  const ROW_PX_PER_HOUR = 64;

  const teacherPmQuery = useQuery({
    queryKey: ['parent-meetings-my-classes', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getMyParentMeetings !== 'function') return null;
      try {
        return await ktnApi.getMyParentMeetings();
      } catch {
        return null;
      }
    },
    enabled: Boolean(user && !isDemoMode && (user.role === 'teacher' || user.role === 'admin')),
    staleTime: 60_000,
    retry: false,
  });

  const teacherPmByDate = useMemo(() => {
    type PmCalItem = {
      classCode: string;
      className: string;
      milestoneSession: number;
      state: 'overdue' | 'today' | 'scheduled' | 'completed';
    };
    const map = new Map<string, PmCalItem[]>();
    const push = (dt: string, item: PmCalItem) => {
      const clean = String(dt || '').slice(0, 10);
      if (!clean) return;
      if (!map.has(clean)) map.set(clean, []);
      map.get(clean)!.push(item);
    };
    for (const cls of teacherPmQuery.data?.classes || []) {
      if ((cls.statusKey === 'due' || cls.statusKey === 'overdue') && cls.activeDueEvent && cls.scheduledDate) {
        push(cls.scheduledDate, {
          classCode: cls.classCode,
          className: cls.className,
          milestoneSession: cls.activeDueEvent.milestoneSession,
          state:
            cls.statusKey === 'overdue'
              ? 'overdue'
              : cls.isMeetingToday
                ? 'today'
                : 'scheduled',
        });
      }
      for (const ev of cls.events || []) {
        if (ev.status === 'completed' && ev.heldDate) {
          push(ev.heldDate, {
            classCode: cls.classCode,
            className: cls.className,
            milestoneSession: ev.milestoneSession,
            state: 'completed',
          });
        }
      }
    }
    return map;
  }, [teacherPmQuery.data?.classes]);

  const teacherFlexibleWeekPms = useMemo(() => {
    const viewStart = weekDays[0]?.dateStr || '';
    const viewEnd = weekDays[weekDays.length - 1]?.dateStr || '';
    if (!viewStart || !viewEnd) return [];
    const fmtShort = (ymd?: string | null) => {
      const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? `${m[3]}/${m[2]}` : '';
    };
    const items: Array<{
      classCode: string;
      className: string;
      milestoneSession: number;
      isOverdue: boolean;
      rangeTxt: string;
    }> = [];
    for (const cls of teacherPmQuery.data?.classes || []) {
      if ((cls.statusKey !== 'due' && cls.statusKey !== 'overdue') || !cls.activeDueEvent || cls.scheduledDate) {
        continue;
      }
      const wStart = String(cls.flexibleWeekStart || '').slice(0, 10);
      const wEnd = String(cls.flexibleWeekEnd || '').slice(0, 10);
      const anchor = String(cls.suggestedMeetingDate || cls.activeDueEvent.phase1SentAt || '').slice(0, 10);
      const matchesWeek = wStart && wEnd
        ? wStart <= viewEnd && wEnd >= viewStart
        : Boolean(anchor && anchor >= viewStart && anchor <= viewEnd);
      if (!matchesWeek) continue;
      const sLbl = fmtShort(wStart || viewStart);
      const eLbl = fmtShort(wEnd || viewEnd);
      items.push({
        classCode: cls.classCode,
        className: cls.className,
        milestoneSession: cls.activeDueEvent.milestoneSession,
        isOverdue: cls.statusKey === 'overdue',
        rangeTxt: sLbl && eLbl ? `${sLbl}–${eLbl}` : '',
      });
    }
    return items;
  }, [teacherPmQuery.data?.classes, weekDays]);

  const hasFixedTeacherWeekPm = useMemo(
    () => weekDays.some((wd) => (teacherPmByDate.get(wd.dateStr)?.length || 0) > 0),
    [weekDays, teacherPmByDate]
  );
  const hasAnyTeacherWeekPm = teacherFlexibleWeekPms.length > 0 || hasFixedTeacherWeekPm;

  const [pmHubState, setPmHubState] = useState<{ open: boolean; classCode: string | null }>({
    open: false,
    classCode: null,
  });
  const [expandWeekPmBar, setExpandWeekPmBar] = useState(false);
  const [expandDayPmCells, setExpandDayPmCells] = useState(false);
  const openPmHub = (code?: string | null) => {
    setPmHubState({ open: true, classCode: code || null });
  };

  return (
    <div data-testid="teacher-home" className="space-y-3">
      {/* Proactive Unconfirmed Session Alert Banner (in-flow, 0% jargon) */}
      <TeacherCompletionAlertBanner variant="strip" />
      <TeacherParentMeetingAlertBanner onOpenClassModal={openPmHub} />

      {/* Compact Lesson Q&A & Competition Pill */}
      {forumSummaryQuery.data &&
        (forumSummaryQuery.data.unansweredCount > 0 || forumSummaryQuery.data.myPoints > 0) && (
          <div
            data-testid="teacher-home-forum-strip"
            className={`flex flex-row items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-xs shadow-2xs sm:px-3.5 ${
              forumSummaryQuery.data.overdue12hCount > 0
                ? 'border-rose-200 bg-rose-50/70'
                : forumSummaryQuery.data.unansweredCount > 0
                ? 'border-amber-200 bg-amber-50/70'
                : 'border-stone-200 bg-white'
            }`}
          >
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <span className="inline-flex items-center gap-1.5 font-bold text-stone-900">
                <MessageSquare className="h-3.5 w-3.5 shrink-0 text-red-800" />
                {forumSummaryQuery.data.unansweredCount > 0
                  ? tr(
                      `${forumSummaryQuery.data.unansweredCount} chờ giải đáp`,
                      `${forumSummaryQuery.data.unansweredCount} waiting`
                    )
                  : tr('Hỏi đáp đã xong', 'Q&A cleared')}
              </span>
              {forumSummaryQuery.data.overdue12hCount > 0 && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10.5px] font-bold text-rose-900">
                  {tr(
                    `${forumSummaryQuery.data.overdue12hCount} tồn >12h (+3đ)`,
                    `${forumSummaryQuery.data.overdue12hCount} >12h (+3)`
                  )}
                </span>
              )}
              <span className="inline-flex items-center gap-1 font-semibold text-amber-900">
                <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                {tr(
                  `${forumSummaryQuery.data.myPoints}đ`,
                  `${forumSummaryQuery.data.myPoints} pts`
                )}
                {forumSummaryQuery.data.myRank
                  ? ` · #${forumSummaryQuery.data.myRank}`
                  : ''}
              </span>
            </div>
            <button
              type="button"
              data-testid="teacher-home-open-forum-btn"
              onClick={() => navigate('/teacher?tab=forum')}
              className="inline-flex min-h-[34px] w-auto shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
            >
              <span>{tr('Hỏi đáp →', 'Q&A →')}</span>
            </button>
          </div>
        )}

      {/* Compact Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white px-3.5 py-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-stone-200 bg-stone-50 p-0.5">
            <button
              type="button"
              data-testid="calendar-prev-week-btn"
              onClick={() => setWeekOffset((w) => w - 1)}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1.5 text-stone-600 hover:bg-white hover:text-stone-900 md:min-h-[34px] md:min-w-[34px]"
              aria-label={tr('Tuần trước', 'Previous week')}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              data-testid="calendar-today-btn"
              onClick={() => setWeekOffset(0)}
              className="inline-flex min-h-[44px] items-center px-2.5 py-1 text-xs font-bold text-stone-800 hover:text-red-800 md:min-h-[34px]"
            >
              {tr('Hôm nay', 'Today')}
            </button>
            <button
              type="button"
              data-testid="calendar-next-week-btn"
              onClick={() => setWeekOffset((w) => w + 1)}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1.5 text-stone-600 hover:bg-white hover:text-stone-900 md:min-h-[34px] md:min-w-[34px]"
              aria-label={tr('Tuần sau', 'Next week')}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <span
            data-testid="calendar-week-range"
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-stone-800 sm:text-sm"
          >
            <CalendarIcon className="h-4 w-4 text-red-800" />
            {weekRangeLabel}
          </span>
        </div>

        <div className="flex w-full flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar sm:w-auto sm:flex-wrap sm:overflow-visible">
          {teacherAttentionTuitionClass && (
            <button
              type="button"
              data-testid="teacher-tuition-alert-pill"
              onClick={() =>
                navigate(
                  `/teacher/classes?class=${encodeURIComponent(teacherAttentionTuitionClass.classCode)}&tuition=1`
                )
              }
              className={`inline-flex min-h-[34px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-bold shadow-2xs transition-colors ${
                teacherAttentionTuitionClass.overdueCount > 0
                  ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                  : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              <span>
                {tr(
                  `Học phí lớp ${teacherAttentionTuitionClass.classCode}: ${teacherAttentionTuitionClass.overdueCount + teacherAttentionTuitionClass.dueSoonCount} HS sắp/quá hạn`,
                  `Tuition ${teacherAttentionTuitionClass.classCode}`
                )}
              </span>
            </button>
          )}
          <Suspense fallback={null}>
            <TeacherMonthlyPayrollDrawer />
          </Suspense>
          {classesList.length > 0 && (
            <>
              <button
                type="button"
                data-testid="teacher-home-quick-add-session-btn"
                onClick={() => {
                  const defaultClass = classesList[0];
                  const fallbackDate = getVnNowParts(serverNowMs).dateStr;
                  const defStart = defaultClass?.scheduleConfig?.startTime || '19:00';
                  const defEnd =
                    defaultClass?.scheduleConfig?.endTime || shiftTimeByMinutes(defStart, 60);
                  setQuickAddClassCode(defaultClass?.id || '');
                  setQuickAddDate(
                    weekDays.some((d) => d.dateStr === fallbackDate)
                      ? fallbackDate
                      : weekDays[0]?.dateStr || fallbackDate
                  );
                  setQuickAddStartTime(defStart);
                  setQuickAddEndTime(defEnd);
                  setQuickAddNote('');
                  setQuickAddNotify(true);
                  setQuickAddError('');
                  setQuickAddModalOpen(true);
                }}
                className="inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100"
                title={tr('Thêm 1 buổi dạy bù hoặc tăng cường mà không đổi lịch cố định', 'Add one-off extra session without changing weekly schedule')}
              >
                <Plus className="h-3.5 w-3.5 text-emerald-700" />
                <span>{tr('Thêm buổi lẻ', 'Add session')}</span>
              </button>
              <div className="relative shrink-0">
                <button
                  type="button"
                  data-testid="teacher-home-edit-schedule-btn"
                  onClick={() => {
                    if (classesList.length === 1) {
                      setScheduleModalClassItem(classesList[0]);
                    } else {
                      setScheduleClassPickerOpen((prev) => !prev);
                    }
                  }}
                  className="inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-extrabold text-stone-700 hover:bg-stone-50"
                  title={tr('Sửa lịch học cố định của lớp hoặc đổi/thêm buổi lẻ', 'Edit weekly schedule or adjust single sessions')}
                >
                  <CalendarDays className="h-3.5 w-3.5 text-red-800" />
                  <span>{tr('Sửa lịch lớp', 'Edit schedule')}</span>
                </button>
                {scheduleClassPickerOpen && classesList.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label={tr('Đóng chọn lớp', 'Close class picker')}
                      onClick={() => setScheduleClassPickerOpen(false)}
                      className="fixed inset-0 z-40 bg-black/20 sm:hidden"
                    />
                    <div
                      data-testid="teacher-home-schedule-class-picker"
                      className="fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-50 max-h-[75dvh] overflow-y-auto rounded-2xl border border-stone-200 bg-white p-2 shadow-2xl sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:z-40 sm:mt-1.5 sm:max-h-none sm:w-56 sm:rounded-xl sm:p-1.5 sm:shadow-xl"
                    >
                      <p className="px-2 py-1 text-[10.5px] font-bold text-stone-500">
                        {tr('Chọn lớp muốn sửa lịch:', 'Select class:')}
                      </p>
                      {classesList.map((cls) => (
                        <button
                          key={cls.id}
                          type="button"
                          data-testid={`teacher-schedule-pick-${cls.id}`}
                          onClick={() => {
                            setScheduleClassPickerOpen(false);
                            setScheduleModalClassItem(cls);
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-bold text-stone-800 hover:bg-red-50 hover:text-red-900 sm:py-1.5"
                        >
                          <span className="truncate">{cls.id}</span>
                          <span className="ml-2 truncate text-[10.5px] font-normal text-stone-500">
                            {cls.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
          <Suspense fallback={null}>
            <GlobalPendingGradingPillAndDrawer
              pendingHomeworks={pendingHomeworks}
              onSelectHomework={(hw, orderedList) => {
                setGradingTargetHw(hw);
                setGradingQueue(Array.isArray(orderedList) && orderedList.length > 0 ? orderedList : pendingHomeworks);
              }}
            />
          </Suspense>
        </div>

        {classesList.length > 1 && (
          <div
            data-testid="teacher-calendar-class-legend"
            className="flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar border-t border-stone-100 pt-2 sm:flex-wrap"
          >
            {classesList.map((c) => {
              const theme = getClassColorTheme(c.id, classColorMap);
              return (
                <span
                  key={c.id}
                  data-class-color={theme.id}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${theme.legendClass}`}
                >
                  <span className={`h-2 w-2 rounded-full ${theme.dotClass}`} />
                  <span>{c.id}</span>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop Google Calendar Week Grid (collapses unused empty hours) */}
      <div
        data-testid="teacher-calendar-week-grid"
        className="hidden overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xs md:block"
      >
        {/* 7 Day Header */}
        <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] border-b border-stone-200 bg-stone-50">
          <div className="border-r border-stone-200 px-1 py-2 text-center text-[10px] font-bold text-stone-400">
            VN
          </div>
          {weekDays.map((wd) => (
            <div
              key={wd.dateStr}
              className={`border-r border-stone-100 px-2 py-2 text-center last:border-r-0 ${
                wd.isToday ? 'bg-red-50/70' : ''
              }`}
            >
              <p className={`text-[11px] font-bold ${wd.isToday ? 'text-red-800' : 'text-stone-500'}`}>
                {lang === 'en' ? wd.dayShortEn : wd.dayShortVi}
              </p>
              <p className={`text-xs font-extrabold ${wd.isToday ? 'text-red-900' : 'text-stone-800'}`}>
                {wd.dayNumLabel}
              </p>
            </div>
          ))}
        </div>

        {/* All-Day / Flexible-Week Parent Meeting Schedule Row (Editorial Ledger) */}
        {hasAnyTeacherWeekPm && (
          <div
            data-testid="teacher-calendar-pm-allday-row"
            className="divide-y divide-stone-200 border-b border-stone-200 bg-stone-50/85"
          >
            {teacherFlexibleWeekPms.length > 0 && (
              <div className="grid grid-cols-[56px_minmax(0,1fr)] items-center">
                <div className="flex h-full items-center justify-center border-r border-stone-200 px-1.5 py-2 text-center text-[11px] font-semibold text-stone-500">
                  {tr('Họp PH', 'Meet')}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 tabular-nums">
                      <CalendarDays className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                      <span>
                        {tr(
                          `Hẹn trong tuần${teacherFlexibleWeekPms[0]?.rangeTxt ? ` (${teacherFlexibleWeekPms[0].rangeTxt})` : ''}${teacherFlexibleWeekPms.length > 1 ? ` · ${teacherFlexibleWeekPms.length} lớp` : ''}:`,
                          `Within week${teacherFlexibleWeekPms.length > 1 ? ` (${teacherFlexibleWeekPms.length})` : ''}:`
                        )}
                      </span>
                    </span>
                    {(expandWeekPmBar ? teacherFlexibleWeekPms : teacherFlexibleWeekPms.slice(0, 5)).map((pm) => (
                      <button
                        key={`tea-pm-week-${pm.classCode}-${pm.milestoneSession}`}
                        type="button"
                        data-testid={`teacher-calendar-pm-week-${pm.classCode}`}
                        onClick={() => openPmHub(pm.classCode)}
                        className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold leading-[1.45] tabular-nums transition-colors ${
                          pm.isOverdue
                            ? 'border-red-200 bg-red-50/60 text-red-900 hover:border-red-400 hover:bg-white'
                            : 'border-stone-200 bg-white text-stone-800 hover:border-red-800 hover:text-red-800'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            pm.isOverdue ? 'bg-red-800' : 'bg-amber-600'
                          }`}
                        />
                        <span>{pm.classCode}</span>
                        <span className="text-stone-400">B{pm.milestoneSession}</span>
                      </button>
                    ))}
                    {teacherFlexibleWeekPms.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setExpandWeekPmBar((v) => !v)}
                        className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-stone-500 tabular-nums hover:text-stone-900"
                      >
                        {expandWeekPmBar
                          ? tr('Thu gọn', 'Less')
                          : `+${teacherFlexibleWeekPms.length - 5} ${tr('lớp', 'more')}`}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openPmHub(teacherFlexibleWeekPms[0]?.classCode)}
                    className="ml-auto shrink-0 text-xs font-semibold text-red-800 hover:underline"
                  >
                    {tr('Biên bản →', 'Minutes →')}
                  </button>
                </div>
              </div>
            )}
            {hasFixedTeacherWeekPm && (
              <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))]">
                <div className="flex items-center justify-center border-r border-stone-200 px-1.5 py-1.5 text-center text-[11px] font-semibold text-stone-500">
                  {teacherFlexibleWeekPms.length > 0 ? tr('Ngày hẹn', 'Date') : tr('Họp PH', 'Meet')}
                </div>
                {weekDays.map((wd) => {
                  const dayPms = teacherPmByDate.get(wd.dateStr) || [];
                  const shownPms = expandDayPmCells ? dayPms : dayPms.slice(0, 2);
                  const hiddenCount = Math.max(0, dayPms.length - shownPms.length);
                  return (
                    <div
                      key={`tea-pm-col-${wd.dateStr}`}
                      className="space-y-1 border-r border-stone-100 p-1 last:border-r-0"
                    >
                      {shownPms.map((pm) => {
                        const dotTone =
                          pm.state === 'completed'
                            ? 'bg-emerald-600'
                            : pm.state === 'overdue' || pm.state === 'today'
                              ? 'bg-red-800'
                              : 'bg-stone-600';
                        return (
                          <button
                            key={`tea-pm-${pm.classCode}-${pm.milestoneSession}`}
                            type="button"
                            data-testid={`teacher-calendar-pm-${pm.classCode}-${wd.dateStr}`}
                            onClick={() => openPmHub(pm.classCode)}
                            className={`flex w-full items-center justify-between gap-1 rounded border px-1.5 py-0.5 text-left text-[11px] font-semibold leading-[1.4] tabular-nums transition-colors ${
                              pm.state === 'completed'
                                ? 'border-stone-200 bg-stone-50 text-stone-500 hover:bg-white'
                                : pm.state === 'overdue' || pm.state === 'today'
                                  ? 'border-red-200 bg-red-50/50 text-red-950 hover:border-red-400 hover:bg-white'
                                  : 'border-stone-300 bg-white text-stone-900 hover:border-stone-500'
                            }`}
                          >
                            <span className="inline-flex min-w-0 items-center gap-1 truncate py-[0.1em] -my-[0.1em]">
                              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotTone}`} />
                              <span className="truncate">{pm.classCode}</span>
                            </span>
                            <span className="shrink-0 text-[10px] text-stone-400">B{pm.milestoneSession}</span>
                          </button>
                        );
                      })}
                      {hiddenCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setExpandDayPmCells(true)}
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

        {/* Hour Grid Body */}
        <div
          className="relative grid grid-cols-[56px_repeat(7,minmax(0,1fr))]"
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

          {/* Day Columns */}
          {weekDays.map((wd) => {
            const dayBlocks = weekBlocks.filter((b) => b.dateStr === wd.dateStr);
            return (
              <div
                key={`col-${wd.dateStr}`}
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

                {dayBlocks.map((b, dayBlockIdx) => {
                  const topPx = Math.max(
                    0,
                    ((b.startMinutes - startHour * 60) / 60) * ROW_PX_PER_HOUR
                  );
                  const heightPx = Math.max(
                    54,
                    ((b.endMinutes - b.startMinutes) / 60) * ROW_PX_PER_HOUR - 2
                  );
                  const hasPriorSameClassBlock = dayBlocks
                    .slice(0, dayBlockIdx)
                    .some((prev) => prev.classCode === b.classCode);
                  const blockTestId = hasPriorSameClassBlock
                    ? `calendar-block-${b.classCode}-${b.dateStr}-B${b.sessionNum || dayBlockIdx + 1}`
                    : `calendar-block-${b.classCode}-${b.dateStr}`;
                  const blockState = classifyCalendarBlockState(b, serverNowMs);
                  const isPostponed = blockState === 'postponed';
                  const isTaught = blockState === 'taught';
                  const isUnconfirmedOverdue = blockState === 'unconfirmed_overdue';
                  const isHandedOff = Boolean(b.isHandedOff);
                  const isPreWebStart = Boolean(b.isPreWebStart) && !isTaught && !isPostponed && !isHandedOff;
                  const isSub = b.assignmentType === 'substitute' && !isHandedOff;
                  const isTrial = b.assignmentType === 'trial';
                  const isNativeIncoming = b.assignmentType === 'native_teacher' && !isHandedOff;
                  const isAssistantIncoming = b.assignmentType === 'assistant' && !isHandedOff;
                  const isPendingSubAssign = !isHandedOff && b.assignmentStatus === 'pending_assign';
                  const classTheme = getClassColorTheme(b.classCode, classColorMap);
                  const stateTitle = isHandedOff
                    ? b.assignmentType === 'native_teacher'
                      ? b.assignmentStatus === 'completed'
                        ? tr(`GV Bản ngữ (${b.assignedTeacherName || 'GV'}) · ✓ Đã dạy`, 'Native · ✓ Taught')
                        : b.assignmentStatus === 'pending_approval'
                        ? tr(`GV Bản ngữ (${b.assignedTeacherName || 'GV'}) · Chờ duyệt`, 'Native · Pending')
                        : tr(`GV Bản ngữ (${b.assignedTeacherName || 'GV'}) · 0 công`, 'Native · 0 credit')
                      : tr(`${b.assignedTeacherName || 'GV khác'} dạy thay · 0 công`, `Substituted`)
                    : isPreWebStart
                    ? tr(
                        `Trước mốc ${b.classItem?.scheduleConfig?.webStartDate ? formatVnDateShort(b.classItem.scheduleConfig.webStartDate).slice(0, 5) : '10/12'}`,
                        'Pre-web session'
                      )
                    : isUnconfirmedOverdue
                    ? tr('Chưa chấm công', 'Unconfirmed')
                    : isTaught
                    ? tr('✓ Đã dạy', '✓ Taught')
                    : isPostponed
                    ? tr('Hoãn', 'Postponed')
                    : isSub
                    ? tr('Dạy thay', 'Substitute')
                    : isTrial
                    ? tr('Dạy thử', 'Trial')
                    : isNativeIncoming
                    ? tr('GV bản ngữ', 'Native Teacher')
                    : isAssistantIncoming
                    ? tr('Trợ giảng', 'TA')
                    : b.isMakeup
                    ? tr('Học bù', 'Makeup')
                    : tr('Sắp tới', 'Upcoming');
                  return (
                    <button
                      key={b.id}
                      type="button"
                      data-testid={blockTestId}
                      data-class-color={classTheme.id}
                      data-completion-state={blockState}
                      title={`${b.classCode} · ${stateTitle}`}
                      onMouseEnter={(e) => openBlockPopover(b, e.currentTarget)}
                      onMouseLeave={scheduleHoverClose}
                      onClick={(e) => openBlockPopover(b, e.currentTarget, { pin: true })}
                      style={{ top: topPx + 1, height: heightPx }}
                      className={`absolute left-1 right-1 overflow-hidden rounded-lg border border-l-[3px] px-1.5 py-0.5 text-left transition-shadow hover:z-10 hover:shadow-md ${
                        isHandedOff || isPreWebStart
                          ? 'border-stone-200 border-l-stone-400 bg-stone-50/85 text-stone-500 opacity-75'
                          : isPostponed
                          ? 'border-stone-200 border-l-stone-300 bg-stone-100 text-stone-500 line-through'
                          : isTaught
                          ? `border-emerald-300 ${classTheme.accentBorderClass} bg-emerald-50 text-emerald-950`
                          : isUnconfirmedOverdue
                          ? 'border-rose-300 border-l-amber-600 bg-amber-50/95 text-rose-950'
                          : isSub
                          ? 'border-sky-300 border-l-sky-600 bg-sky-50 text-sky-950'
                          : isTrial
                          ? 'border-violet-300 border-l-violet-600 bg-violet-50 text-violet-950'
                          : isNativeIncoming
                          ? 'border-indigo-300 border-l-indigo-600 bg-indigo-50 text-indigo-950'
                          : isAssistantIncoming
                          ? 'border-teal-300 border-l-teal-600 bg-teal-50 text-teal-950'
                          : b.isMakeup
                          ? `border-amber-300 ${classTheme.accentBorderClass} bg-amber-50 text-amber-950`
                          : classTheme.blockClass
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold leading-tight">
                        <span className="truncate">
                          {b.startTime}–{b.endTime}
                        </span>
                        <span
                          className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-extrabold ${
                            isHandedOff || isPreWebStart
                              ? 'bg-stone-200 text-stone-700'
                              : isTaught
                              ? 'bg-emerald-700 text-white'
                              : isUnconfirmedOverdue
                              ? 'bg-rose-700 text-white'
                              : isPostponed
                              ? 'bg-stone-300 text-stone-700'
                              : isSub
                              ? 'bg-sky-700 text-white'
                              : isTrial
                              ? 'bg-violet-700 text-white'
                              : isNativeIncoming
                              ? 'bg-indigo-700 text-white'
                              : isAssistantIncoming
                              ? 'bg-teal-700 text-white'
                              : b.isMakeup
                              ? 'bg-amber-600 text-white'
                              : classTheme.pillClass
                          }`}
                        >
                          {isTrial
                            ? tr('Dạy thử', 'Trial')
                            : isPreWebStart
                            ? tr('Trước web', 'Pre-web')
                            : isPostponed
                            ? tr('Tạm hoãn', 'Postponed')
                            : b.sessionNum > 0
                            ? `${tr('Buổi', 'S')} ${b.sessionNum}`
                            : tr('Chọn buổi', 'Set #')}
                        </span>
                      </div>
                      <p className="mt-0.5 flex items-center justify-between gap-1 font-display text-xs font-extrabold leading-tight">
                        <span className="truncate">
                          {isTrial && b.trialStudentName ? `${b.trialStudentName}` : b.classCode}
                        </span>
                        {b.meetingUrl && !isPostponed && !isHandedOff && (
                          <span
                            data-testid="teacher-calendar-block-has-link"
                            title={formatMeetingLinkLabel(b.meetingUrl)}
                            className="inline-flex shrink-0 items-center text-emerald-700"
                          >
                            <Video className="h-3 w-3" />
                          </span>
                        )}
                      </p>
                      {(isHandedOff || isTaught || isUnconfirmedOverdue || isPostponed || isSub || isTrial || isNativeIncoming || isAssistantIncoming || isPendingSubAssign || b.isMakeup) && (
                        <p
                          className={`mt-0.5 truncate text-[9.5px] font-bold leading-tight ${
                            isHandedOff
                              ? 'text-stone-600'
                              : isTaught
                              ? 'text-emerald-800'
                              : isUnconfirmedOverdue
                              ? 'text-rose-800'
                              : isPostponed
                              ? 'text-stone-500'
                              : isSub
                              ? 'text-sky-800'
                              : isTrial
                              ? 'text-violet-800'
                              : isNativeIncoming
                              ? 'text-indigo-800'
                              : isAssistantIncoming
                              ? 'text-teal-800'
                              : 'text-amber-800'
                          }`}
                        >
                          {isHandedOff
                            ? b.assignmentType === 'native_teacher'
                              ? b.assignmentStatus === 'completed'
                                ? tr(`BẢN NGỮ (${b.assignedTeacherName || 'GV'}) · ✓ Đã dạy`, 'Native · ✓ Taught')
                                : b.assignmentStatus === 'pending_approval'
                                ? tr(`BẢN NGỮ (${b.assignedTeacherName || 'GV'}) · Chờ duyệt`, 'Native · Pending')
                                : tr(`BẢN NGỮ (${b.assignedTeacherName || 'GV'}) · Đã phân công`, 'Native · Assigned')
                              : tr(`${b.assignedTeacherName || 'GV khác'} dạy thay · 0 công`, 'Subbed out')
                            : isTaught
                            ? isSub
                              ? tr('✓ Đã dạy thay', '✓ Taught sub')
                              : isTrial
                              ? tr('✓ Đã dạy thử', '✓ Taught trial')
                              : isNativeIncoming
                              ? tr('✓ Đã dạy (Bản ngữ)', '✓ Taught (Native)')
                              : isAssistantIncoming
                              ? tr('✓ Đã dạy (TG)', '✓ Taught (TA)')
                              : tr('✓ Đã dạy', '✓ Taught')
                            : isUnconfirmedOverdue
                            ? tr('Chưa chấm', 'Unconfirmed')
                            : isPostponed
                            ? tr('Hoãn', 'Postponed')
                            : isPendingSubAssign
                            ? tr('Chờ điều GV thay', 'Waiting sub')
                            : isSub
                            ? tr(`Dạy thay${b.originalTeacherName ? ` · ${b.originalTeacherName}` : ''}`, 'Substitute')
                            : isTrial
                            ? tr(`Dạy thử · ${b.classCode}`, 'Trial')
                            : isNativeIncoming
                            ? tr(`GV bản ngữ${b.originalTeacherName ? ` · ${b.originalTeacherName}` : ''}`, 'Native')
                            : isAssistantIncoming
                            ? tr(`Trợ giảng${b.originalTeacherName ? ` · ${b.originalTeacherName}` : ''}`, 'TA')
                            : tr('Học bù', 'Makeup')}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Mobile Day Agenda View */}
      <div
        data-testid="teacher-calendar-mobile-agenda"
        className="space-y-2.5 md:hidden"
      >
        <div className="grid grid-cols-7 gap-1 rounded-xl border border-stone-200 bg-white p-1.5">
          {weekDays.map((wd) => {
            const active = wd.dateStr === selectedMobileDay;
            const hasClasses =
              weekBlocks.some((b) => b.dateStr === wd.dateStr) ||
              (teacherPmByDate.get(wd.dateStr)?.length || 0) > 0;
            return (
              <button
                key={wd.dateStr}
                type="button"
                onClick={() => setSelectedMobileDay(wd.dateStr)}
                className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg py-1.5 text-[10px] font-bold transition-colors ${
                  active
                    ? 'bg-red-800 text-white'
                    : wd.isToday
                    ? 'bg-red-50 text-red-900'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                <span>{lang === 'en' ? wd.dayShortEn : wd.dayShortVi}</span>
                <span className="text-[11px] font-extrabold">{wd.dayNumLabel.slice(0, 2)}</span>
                {hasClasses && (
                  <span
                    className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                      active ? 'bg-amber-300' : 'bg-red-700'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          {teacherFlexibleWeekPms.length > 0 && (
            <div
              data-testid="teacher-calendar-mobile-pm-week-group"
              className={`space-y-2 rounded-xl border border-stone-200 border-l-[3px] bg-white p-3 shadow-2xs ${
                teacherFlexibleWeekPms.some((p) => p.isOverdue)
                  ? 'border-l-red-800'
                  : 'border-l-amber-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-stone-900 tabular-nums">
                  <CalendarDays className="h-3.5 w-3.5 shrink-0 text-stone-500" />
                  <span>
                    {tr(
                      `Họp phụ huynh trong tuần${teacherFlexibleWeekPms[0]?.rangeTxt ? ` (${teacherFlexibleWeekPms[0].rangeTxt})` : ''} · ${teacherFlexibleWeekPms.length} lớp`,
                      `Parent meetings this week · ${teacherFlexibleWeekPms.length} classes`
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openPmHub(teacherFlexibleWeekPms[0]?.classCode)}
                  className="min-h-[34px] shrink-0 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1 text-xs font-bold text-stone-900"
                >
                  {tr('Xem tất cả', 'View all')}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {teacherFlexibleWeekPms.map((pm) => (
                  <button
                    key={`tea-mob-pm-week-${pm.classCode}-${pm.milestoneSession}`}
                    type="button"
                    data-testid={`teacher-calendar-mobile-pm-week-${pm.classCode}`}
                    onClick={() => openPmHub(pm.classCode)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums ${
                      pm.isOverdue
                        ? 'border-red-200 bg-red-50/60 text-red-950'
                        : 'border-stone-200 bg-stone-50 text-stone-900'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        pm.isOverdue ? 'bg-red-800' : 'bg-amber-600'
                      }`}
                    />
                    <span>{pm.classCode}</span>
                    <span className="text-stone-400">Buổi {pm.milestoneSession}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {(teacherPmByDate.get(selectedMobileDay) || []).map((pm) => (
            <button
              key={`tea-mob-pm-${pm.classCode}-${pm.milestoneSession}`}
              type="button"
              data-testid={`teacher-calendar-mobile-pm-${pm.classCode}`}
              onClick={() => openPmHub(pm.classCode)}
              className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-stone-200 border-l-[3px] bg-white px-3 py-2.5 text-left shadow-2xs ${
                pm.state === 'completed'
                  ? 'border-l-emerald-700 text-stone-700'
                  : pm.state === 'overdue' || pm.state === 'today'
                    ? 'border-l-red-800 text-stone-900'
                    : 'border-l-stone-700 text-stone-900'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-bold tabular-nums">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      pm.state === 'completed'
                        ? 'bg-emerald-600'
                        : pm.state === 'overdue' || pm.state === 'today'
                          ? 'bg-red-800'
                          : 'bg-stone-600'
                    }`}
                  />
                  <span className="truncate py-[0.15em] -my-[0.15em]">
                    {pm.state === 'completed'
                      ? tr('Đã hoàn tất họp phụ huynh', 'Completed parent meeting')
                      : tr('Họp phụ huynh', 'Parent meeting')}{' '}
                    · {pm.classCode} (Buổi {pm.milestoneSession})
                  </span>
                </div>
              </div>
              <span className="shrink-0 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-800">
                {pm.state === 'completed' ? tr('Xem', 'View') : tr('Biên bản', 'Minutes')}
              </span>
            </button>
          ))}
          {mobileDayBlocks.length === 0 && (teacherPmByDate.get(selectedMobileDay)?.length || 0) === 0 ? (
            <div className="rounded-xl border border-stone-200 bg-white p-6 text-center text-xs text-stone-500">
              {tr('Không có lịch dạy trong ngày này.', 'No classes scheduled for this day.')}
            </div>
          ) : (
            mobileDayBlocks.map((b, mobIdx) => {
              const hasPriorSameClassMob = mobileDayBlocks
                .slice(0, mobIdx)
                .some((prev) => prev.classCode === b.classCode);
              const mobBlockTestId = hasPriorSameClassMob
                ? `calendar-mobile-block-${b.classCode}-${b.dateStr}-B${b.sessionNum || mobIdx + 1}`
                : `calendar-mobile-block-${b.classCode}-${b.dateStr}`;
              const blockState = classifyCalendarBlockState(b, serverNowMs);
              const isPostponed = blockState === 'postponed';
              const isTaught = blockState === 'taught';
              const isUnconfirmedOverdue = blockState === 'unconfirmed_overdue';
              const isHandedOff = Boolean(b.isHandedOff);
              const isPreWebStart = Boolean(b.isPreWebStart) && !isTaught && !isPostponed && !isHandedOff;
              const isSub = b.assignmentType === 'substitute' && !isHandedOff;
              const isTrial = b.assignmentType === 'trial';
              const isNativeIncoming = b.assignmentType === 'native_teacher' && !isHandedOff;
              const isAssistantIncoming = b.assignmentType === 'assistant' && !isHandedOff;
              const isPendingSubAssign = !isHandedOff && b.assignmentStatus === 'pending_assign';
              const classTheme = getClassColorTheme(b.classCode, classColorMap);
              return (
                <button
                  key={`mob-${b.id}`}
                  type="button"
                  data-testid={mobBlockTestId}
                  data-class-color={classTheme.id}
                  data-completion-state={blockState}
                  onClick={(e) => openBlockPopover(b, e.currentTarget, { pin: true })}
                  className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-l-[3px] px-3.5 py-3 text-left shadow-2xs ${
                    isHandedOff || isPreWebStart
                      ? 'border-stone-200 border-l-stone-400 bg-stone-50/85 text-stone-500 opacity-75'
                      : isPostponed
                      ? 'border-stone-200 border-l-stone-300 bg-stone-50 text-stone-500 line-through'
                      : isTaught
                      ? `border-emerald-200 ${classTheme.accentBorderClass} bg-emerald-50/70 text-stone-900`
                      : isUnconfirmedOverdue
                      ? 'border-rose-300 border-l-amber-600 bg-amber-50/90 text-rose-950'
                      : isSub
                      ? 'border-sky-300 border-l-sky-600 bg-sky-50/80 text-sky-950'
                      : isTrial
                      ? 'border-violet-300 border-l-violet-600 bg-violet-50/80 text-violet-950'
                      : isNativeIncoming
                      ? 'border-indigo-300 border-l-indigo-600 bg-indigo-50/80 text-indigo-950'
                      : isAssistantIncoming
                      ? 'border-teal-300 border-l-teal-600 bg-teal-50/80 text-teal-950'
                      : b.isMakeup
                      ? `border-amber-200 ${classTheme.accentBorderClass} bg-amber-50/70 text-stone-900`
                      : classTheme.mobileClass
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-stone-500">
                      {b.startTime} – {b.endTime}
                    </p>
                    <p className="flex items-center gap-1.5 font-display text-sm font-extrabold">
                      <span className="truncate">
                        {isTrial && b.trialStudentName ? `${b.trialStudentName}` : b.classCode}
                      </span>
                      {b.meetingUrl && !isPostponed && !isHandedOff && (
                        <Video className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                      )}
                    </p>
                    <p className="truncate text-[11px] text-stone-500">{b.className}</p>
                    {(isHandedOff || isTaught || isUnconfirmedOverdue || isPostponed || isSub || isTrial || isNativeIncoming || isAssistantIncoming || isPendingSubAssign || b.isMakeup) && (
                      <p
                        className={`mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isHandedOff
                            ? 'bg-stone-200 text-stone-700'
                            : isTaught
                            ? 'bg-emerald-100 text-emerald-900'
                            : isUnconfirmedOverdue
                            ? 'bg-rose-100 text-rose-900'
                            : isPostponed
                            ? 'bg-stone-200 text-stone-700'
                            : isSub
                            ? 'bg-sky-100 text-sky-800'
                            : isTrial
                            ? 'bg-violet-100 text-violet-800'
                            : isNativeIncoming
                            ? 'bg-indigo-100 text-indigo-800'
                            : isAssistantIncoming
                            ? 'bg-teal-100 text-teal-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {isHandedOff
                          ? b.assignmentType === 'native_teacher'
                            ? b.assignmentStatus === 'completed'
                              ? tr(`BẢN NGỮ (${b.assignedTeacherName || 'GV'}) · ✓ Đã dạy`, 'Native · ✓ Taught')
                              : b.assignmentStatus === 'pending_approval'
                              ? tr(`BẢN NGỮ (${b.assignedTeacherName || 'GV'}) · Chờ duyệt`, 'Native · Pending')
                              : tr(`BẢN NGỮ (${b.assignedTeacherName || 'GV'}) · Đã phân công`, 'Native · Assigned')
                            : tr(`${b.assignedTeacherName || 'GV khác'} dạy thay · 0 công`, 'Subbed out')
                          : isTaught
                          ? isNativeIncoming
                            ? tr('✓ Đã dạy (Bản ngữ)', '✓ Taught (Native)')
                            : isAssistantIncoming
                            ? tr('✓ Đã dạy (TG)', '✓ Taught (TA)')
                            : tr('✓ Đã dạy', '✓ Taught')
                          : isUnconfirmedOverdue
                          ? tr('Chưa chấm công', 'Unconfirmed')
                          : isPostponed
                          ? tr('Hoãn', 'Postponed')
                          : isPendingSubAssign
                          ? tr('Chờ điều GV thay', 'Waiting sub')
                          : isSub
                          ? tr(`Dạy thay${b.originalTeacherName ? ` · ${b.originalTeacherName}` : ''}`, 'Substitute')
                          : isTrial
                          ? tr(`Dạy thử · ${b.classCode}`, 'Trial')
                          : isNativeIncoming
                          ? tr(`GV bản ngữ${b.originalTeacherName ? ` · ${b.originalTeacherName}` : ''}`, 'Native')
                          : isAssistantIncoming
                          ? tr(`Trợ giảng${b.originalTeacherName ? ` · ${b.originalTeacherName}` : ''}`, 'TA')
                          : tr('Học bù', 'Makeup')}
                      </p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold ${
                      isHandedOff || isPreWebStart
                        ? 'bg-stone-200 text-stone-700'
                        : isTaught
                        ? 'bg-emerald-700 text-white'
                        : isUnconfirmedOverdue
                        ? 'bg-rose-700 text-white'
                        : isPostponed
                        ? 'bg-stone-200 text-stone-700'
                        : isSub
                        ? 'bg-sky-700 text-white'
                        : isTrial
                        ? 'bg-violet-700 text-white'
                        : isNativeIncoming
                        ? 'bg-indigo-700 text-white'
                        : isAssistantIncoming
                        ? 'bg-teal-700 text-white'
                        : b.isMakeup
                        ? 'bg-amber-600 text-white'
                        : classTheme.pillClass
                    }`}
                  >
                    {isTrial
                      ? tr('Dạy thử', 'Trial')
                      : isPreWebStart
                      ? tr('Trước web', 'Pre-web')
                      : b.sessionNum > 0
                      ? `${tr('Buổi', 'Session')} ${b.sessionNum}`
                      : tr('Chọn buổi', 'Set #')}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Minimal fallback strip only if a class lacks confirmed schedule */}
      {unscheduledClasses.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-[11px] text-stone-600">
          <span className="font-bold">
            {tr('Lớp chưa cài giờ cố định:', 'Unscheduled classes:')}
          </span>
          {unscheduledClasses.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => navigate(`/teacher?class=${encodeURIComponent(c.id)}`)}
              className="rounded-lg border border-stone-300 bg-white px-2 py-0.5 font-bold text-stone-800 hover:border-red-400 hover:text-red-800"
            >
              {c.id} →
            </button>
          ))}
        </div>
      )}

      {/* Viewport-Aware Session Popover (Anchored on Desktop / Bottom Sheet on Mobile) */}
      {livePopoverBlock && (
        <>
          {popoverPos.isMobileSheet && (
            <div
              data-testid="calendar-popover-backdrop"
              onClick={closePopover}
              className="fixed inset-0 z-40 !mt-0 bg-stone-950/35 backdrop-blur-[1px] md:hidden"
            />
          )}
          <div
            ref={popoverRef}
            data-testid="calendar-session-popover"
            onMouseEnter={popoverPos.isMobileSheet ? undefined : clearHoverTimer}
            onMouseLeave={popoverPos.isMobileSheet ? undefined : scheduleHoverClose}
            style={
              popoverPos.isMobileSheet
                ? undefined
                : { top: popoverPos.top, left: popoverPos.left }
            }
            className={
              popoverPos.isMobileSheet
                ? 'fixed inset-x-3 bottom-16 z-50 !mt-0 mx-auto max-h-[85dvh] max-w-sm overflow-y-auto rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xl'
                : 'fixed z-50 !mt-0 max-h-[85dvh] w-72 max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-stone-200 bg-white p-3 shadow-2xl'
            }
          >
          <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-2">
            <div className="min-w-0">
              <p className="font-display text-sm font-extrabold text-stone-900">
                {livePopoverBlock.assignmentType === 'trial' && livePopoverBlock.trialStudentName
                  ? `${livePopoverBlock.trialStudentName} · ${livePopoverBlock.startTime}–${livePopoverBlock.endTime}`
                  : `${livePopoverBlock.classCode} · ${livePopoverBlock.startTime}–${livePopoverBlock.endTime}`}
              </p>
              <p className="text-[11px] font-medium text-stone-500">
                {formatVnDateShort(livePopoverBlock.dateStr)} ·{' '}
                {livePopoverBlock.assignmentType === 'trial'
                  ? tr('Dạy thử 1 buổi', 'Trial session')
                  : livePopoverBlock.sessionNum > 0
                  ? `${tr('Buổi', 'Session')} ${livePopoverBlock.sessionNum}`
                  : tr('Chưa đặt số buổi', 'Session # unset')}
              </p>
              {livePopoverBlock.assignmentType === 'substitute' && !livePopoverBlock.isHandedOff && (
                <p className="mt-0.5 text-[11px] font-semibold text-sky-800">
                  {tr(
                    `Dạy thay${livePopoverBlock.originalTeacherName ? ` cô ${livePopoverBlock.originalTeacherName}` : ''} (+1 công)`,
                    'Substitute session (+1 credit)'
                  )}
                </p>
              )}
              {livePopoverBlock.assignmentType === 'trial' && livePopoverBlock.trialLevelNote && (
                <p className="mt-0.5 text-[11px] text-violet-800">
                  {tr('Trình độ:', 'Level:')} {livePopoverBlock.trialLevelNote}
                </p>
              )}
              {(() => {
                const isPopoverPreWeb =
                  Boolean(livePopoverBlock.isPreWebStart) &&
                  livePopoverBlock.status !== 'taught' &&
                  livePopoverBlock.status !== 'postponed' &&
                  !livePopoverBlock.isHandedOff;
                const popState = classifyCalendarBlockState(livePopoverBlock, serverNowMs);
                if (
                  !isPopoverPreWeb &&
                  popState === 'upcoming' &&
                  !livePopoverBlock.isMakeup &&
                  !livePopoverBlock.isHandedOff &&
                  !livePopoverBlock.assignmentType
                ) {
                  return null;
                }
                return (
                  <span
                    data-testid="calendar-popover-completion-badge"
                    className={`mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      livePopoverBlock.isHandedOff || isPopoverPreWeb
                        ? 'bg-stone-200 text-stone-700'
                        : popState === 'taught'
                        ? 'bg-emerald-100 text-emerald-900'
                        : popState === 'unconfirmed_overdue'
                        ? 'bg-rose-100 text-rose-900'
                        : popState === 'postponed'
                        ? 'bg-stone-200 text-stone-700'
                        : livePopoverBlock.assignmentType === 'substitute'
                        ? 'bg-sky-100 text-sky-900'
                        : livePopoverBlock.assignmentType === 'trial'
                        ? 'bg-violet-100 text-violet-900'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {livePopoverBlock.isHandedOff
                      ? tr(`${livePopoverBlock.assignedTeacherName || 'GV khác'} dạy thay · 0 công`, 'Subbed out')
                      : isPopoverPreWeb
                      ? tr('Trước mốc web', 'Pre-web')
                      : popState === 'taught'
                      ? tr('✓ Đã dạy', '✓ Taught')
                      : popState === 'unconfirmed_overdue'
                      ? tr('Chưa chấm công', 'Unconfirmed')
                      : popState === 'postponed'
                      ? tr('Hoãn', 'Postponed')
                      : livePopoverBlock.assignmentType === 'substitute'
                      ? tr('Dạy thay', 'Substitute')
                      : livePopoverBlock.assignmentType === 'trial'
                      ? tr('Dạy thử', 'Trial')
                      : tr('Học bù', 'Makeup')}
                  </span>
                );
              })()}
            </div>
            <button
              type="button"
              onClick={closePopover}
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded p-1 text-stone-400 hover:bg-stone-100"
              aria-label={tr('Đóng', 'Close')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Anchor / choose starting session number cleanly */}
          {!livePopoverBlock.assignmentId &&
            !livePopoverBlock.isHandedOff &&
            !(livePopoverBlock.isPreWebStart && livePopoverBlock.status !== 'taught' && livePopoverBlock.status !== 'postponed') &&
            livePopoverBlock.status !== 'taught' &&
            livePopoverBlock.status !== 'postponed' &&
            !showRescheduleForm &&
            !showPostponeForm &&
            !showSubstituteForm && (
          <div className="mt-2 space-y-1.5 rounded-lg bg-stone-50 px-2 py-1.5 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 font-semibold text-stone-600">
                {tr('Số buổi:', 'Session #:')}
              </span>
              <input
                type="number"
                min="1"
                data-testid="calendar-anchor-session-input"
                value={anchorOverride}
                onFocus={pinPopover}
                onChange={(e) => {
                  setAnchorOverride(e.target.value);
                  setPopoverError('');
                }}
                placeholder="?"
                className="w-14 rounded border border-stone-300 bg-white px-1.5 py-0.5 text-center text-xs font-bold text-stone-900"
              />
              <button
                type="button"
                onClick={() => {
                  pinPopover();
                  const n = Math.floor(Number(anchorOverride));
                  if (!Number.isInteger(n) || n < 1) {
                    setPopoverError(tr('Nhập số buổi hợp lệ (>= 1).', 'Enter a valid session # (>= 1).'));
                    return;
                  }
                  setPopoverError('');
                  sessionActionMutation.mutate({
                    classCode: livePopoverBlock.classCode,
                    sessionNum: n,
                    action: 'set_current_lesson',
                    sessionDate: livePopoverBlock.dateStr || getVnNowParts(serverNowMs).dateStr,
                  });
                }}
                className="min-h-[44px] sm:min-h-[36px] rounded bg-stone-700 px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-stone-900"
              >
                {tr('Đặt', 'Set')}
              </button>
            </div>
            {livePopoverBlock.sessionNum === 0 && !anchorOverride && (() => {
              const pendingMatch = (pendingCompletionsQuery.data?.items || []).find(
                (it) =>
                  it.classCode.toUpperCase() === livePopoverBlock.classCode.toUpperCase() &&
                  it.sessionDate === livePopoverBlock.dateStr
              );
              const classDbList =
                sessionsMapQuery.data?.[livePopoverBlock.classCode.toUpperCase()] || [];
              const maxDbSessionNum = classDbList.reduce((acc, s) => {
                const n = Number(s.session_num || s.sessionNum || 0);
                return Number.isFinite(n) && n > acc ? n : acc;
              }, 0);
              const suggestedSessionNum =
                pendingMatch?.sessionNum || (maxDbSessionNum >= 1 ? maxDbSessionNum + 1 : 1);
              return (
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-stone-200/70 pt-1.5">
                  <span className="text-[10px] text-stone-500">
                    {tr('Chạm gợi ý hoặc nhập số buổi trước khi bấm Đã dạy', 'Tap suggestion or enter # before Taught')}
                  </span>
                    <button
                      type="button"
                      data-testid="calendar-quick-session-btn"
                      onClick={() => {
                        pinPopover();
                        setAnchorOverride(String(suggestedSessionNum));
                        setPopoverError('');
                      }}
                      className="inline-flex min-h-[44px] sm:min-h-[36px] items-center rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-900 hover:bg-amber-100"
                    >
                      {tr(`Gợi ý: Buổi ${suggestedSessionNum}`, `Suggest: Session ${suggestedSessionNum}`)}
                    </button>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Per-Session Meeting Link Section + "Reuse previous link" prompt */}
          {livePopoverBlock.status !== 'postponed' &&
            livePopoverBlock.status !== 'cancelled' &&
            livePopoverBlock.status !== 'holiday' &&
            !(livePopoverBlock.isPreWebStart && livePopoverBlock.status !== 'taught') &&
            !showRescheduleForm &&
            !showPostponeForm &&
            !showSubstituteForm &&
            (() => {
              const currentUrl = livePopoverBlock.meetingUrl || '';
              const lastUrl = livePopoverBlock.classItem?.scheduleConfig?.lastMeetingUrl || '';
              const linkSource = livePopoverBlock.meetingUrlSource || 'none';
              return (
                <div
                  data-testid="teacher-popover-meeting-link-section"
                  className="mt-2 rounded-lg border border-stone-200 bg-stone-50/70 p-2 text-[11px]"
                >
                  {showLinkEditor ? (
                    <div data-testid="teacher-meeting-link-editor" className="space-y-2">
                      <input
                        type="text"
                        data-testid="teacher-meeting-link-input"
                        value={linkInputValue}
                        onFocus={pinPopover}
                        onChange={(e) => {
                          setLinkInputValue(e.target.value);
                          setPopoverError('');
                        }}
                        placeholder={tr(
                          'Dán link Meet / Zoom / VooV...',
                          'Paste Meet / Zoom / VooV link...'
                        )}
                        className="w-full rounded-md border border-stone-300 bg-white px-2 py-1 text-xs text-stone-900"
                      />
                      {livePopoverBlock.assignmentId ? (
                        <p className="rounded bg-sky-50 px-2 py-1 text-[10px] font-medium text-sky-900">
                          {livePopoverBlock.assignmentType === 'substitute' ||
                          livePopoverBlock.assignmentType === 'native_teacher'
                            ? tr(
                                'Link phòng học sẽ tự động gửi vào lịch buổi học và nhóm lớp — bạn không cần vào nhóm chat lớp.',
                                'Link is shared with the class schedule and group automatically.'
                              )
                            : livePopoverBlock.assignmentType === 'assistant'
                              ? tr('Link phòng học cho buổi trợ giảng.', 'Meeting link for this TA session.')
                              : tr('Link phòng học cho buổi dạy thử.', 'Meeting link for this trial session.')}
                        </p>
                      ) : (
                        <>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              data-testid="teacher-link-scope-session"
                              onClick={() => {
                                pinPopover();
                                setLinkScope('session');
                              }}
                              className={`flex-1 rounded px-2 py-1 text-[10px] font-bold ${
                                linkScope === 'session'
                                  ? 'bg-red-800 text-white'
                                  : 'border border-stone-200 bg-white text-stone-600'
                              }`}
                            >
                              {tr('Chỉ buổi này', 'This session')}
                            </button>
                            <button
                              type="button"
                              data-testid="teacher-link-scope-class"
                              onClick={() => {
                                pinPopover();
                                setLinkScope('class_default');
                              }}
                              className={`flex-1 rounded px-2 py-1 text-[10px] font-bold ${
                                linkScope === 'class_default'
                                  ? 'bg-red-800 text-white'
                                  : 'border border-stone-200 bg-white text-stone-600'
                              }`}
                            >
                              {tr('Mặc định cả lớp', 'Class default')}
                            </button>
                          </div>
                          {(() => {
                            const vnToday = getVnNowParts(serverNowMs);
                            const [hh, mm] = String(vnToday.timeStr || '00:00').split(':').map(Number);
                            const nowMins = (Number.isFinite(hh) ? hh : 0) * 60 + (Number.isFinite(mm) ? mm : 0);
                            const isTodayNearStart =
                              livePopoverBlock.dateStr === vnToday.dateStr &&
                              livePopoverBlock.startMinutes - nowMins <= 35 &&
                              livePopoverBlock.startMinutes - nowMins >= -15;
                            if (!isTodayNearStart) return null;
                            return (
                              <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-900">
                                {tr(
                                  'Sắp đến giờ học: hãy bật gửi Chat lớp nếu vừa đổi link mới.',
                                  'Class starting soon: tick Post to Class Chat if changing link.'
                                )}
                              </p>
                            );
                          })()}
                          <label className="flex cursor-pointer items-start gap-1.5 text-[10px] text-stone-600">
                            <input
                              type="checkbox"
                              data-testid="teacher-post-link-chat-checkbox"
                              checked={linkPostToChat}
                              onChange={(e) => {
                                pinPopover();
                                setLinkPostToChat(e.target.checked);
                              }}
                              className="mt-0.5 rounded border-stone-300 text-red-800"
                            />
                            <span>
                              {tr(
                                'Gửi ngay vào Chat lớp (tự gửi trước 30p)',
                                'Post to Class Chat now (auto-posts 30m before)'
                              )}
                            </span>
                          </label>
                        </>
                      )}
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            pinPopover();
                            setShowLinkEditor(false);
                            setPopoverError('');
                          }}
                          className="rounded border border-stone-200 bg-white px-2 py-1 text-[10px] font-bold text-stone-600"
                        >
                          {tr('Hủy', 'Cancel')}
                        </button>
                        <button
                          type="button"
                          data-testid="teacher-save-meeting-link-btn"
                          disabled={meetingLinkMutation.isPending}
                          onClick={() => {
                            pinPopover();
                            const clean = extractMeetingUrlFromText(linkInputValue);
                            if (!clean) {
                              const rawTxt = linkInputValue.trim();
                              setPopoverError(
                                rawTxt.includes('...')
                                  ? tr(
                                      'Link đang bị rút gọn "...". Hãy sao chép đầy đủ link gốc.',
                                      'Link is truncated with "...". Paste the full URL.'
                                    )
                                  : /pmi-detail\.html|voovmeeting\.com\/df\//i.test(rawTxt)
                                    ? tr(
                                        'Link trang chi tiết VooV không vào được lớp. Hãy dán link mời vào phòng (voovmeeting.com/dm/... hoặc /p/...).',
                                        'VooV detail link cannot be joined. Paste the invite link.'
                                      )
                                    : tr(
                                        'Link chưa đúng định dạng (không dùng link Zalo).',
                                        'Invalid link (Zalo links are not supported).'
                                      )
                              );
                              return;
                            }
                            setPopoverError('');
                            meetingLinkMutation.mutate({
                              classCode: livePopoverBlock.classCode,
                              dateStr: livePopoverBlock.dateStr,
                              startTime: livePopoverBlock.startTime,
                              meetingUrl: clean,
                              scope: linkScope,
                              mode: 'set',
                              postToClassChat: linkPostToChat,
                              assignmentId: livePopoverBlock.assignmentId,
                            });
                          }}
                          className="rounded bg-emerald-700 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          {tr('Lưu link', 'Save')}
                        </button>
                      </div>
                    </div>
                  ) : currentUrl ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex min-w-0 items-center gap-1.5 font-semibold text-emerald-900">
                          <Video className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                          <span className="truncate">
                            {formatMeetingLinkLabel(currentUrl)}
                          </span>
                        </div>
                        <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800">
                          {linkSource === 'class_default'
                            ? tr('Mặc định lớp', 'Default')
                            : tr('Buổi này', 'Session')}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <a
                          href={currentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="teacher-popover-join-meeting-btn"
                          onClick={pinPopover}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-800"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>{tr('Mở phòng', 'Open')}</span>
                        </a>
                        <button
                          type="button"
                          onClick={async () => {
                            pinPopover();
                            try {
                              if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
                                await navigator.clipboard.writeText(currentUrl);
                                setLinkCopied(true);
                                setTimeout(() => setLinkCopied(false), 1800);
                              }
                            } catch {
                              addToast({
                                title: tr('Không thể sao chép liên kết', 'Could not copy link'),
                                variant: 'error',
                              });
                            }
                          }}
                          className={`inline-flex h-8 w-8 items-center justify-center rounded border transition-colors ${
                            linkCopied
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                              : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100'
                          }`}
                          aria-label={linkCopied ? tr('Đã sao chép link', 'Link copied') : tr('Sao chép link', 'Copy link')}
                          title={linkCopied ? tr('Đã sao chép link', 'Link copied') : tr('Sao chép link', 'Copy link')}
                        >
                          {linkCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          data-testid="teacher-edit-meeting-link-btn"
                          onClick={() => {
                            pinPopover();
                            setLinkInputValue(currentUrl);
                            setLinkScope(
                              linkSource === 'class_default' ? 'class_default' : 'session'
                            );
                            setLinkPostToChat(false);
                            setShowLinkEditor(true);
                            setPopoverError('');
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded border border-stone-200 bg-white text-stone-600 hover:bg-stone-100"
                          aria-label={tr('Đổi link', 'Edit link')}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid="teacher-clear-meeting-link-btn"
                          disabled={meetingLinkMutation.isPending}
                          onClick={() => {
                            pinPopover();
                            meetingLinkMutation.mutate({
                              classCode: livePopoverBlock.classCode,
                              dateStr: livePopoverBlock.dateStr,
                              startTime: livePopoverBlock.startTime,
                              scope: linkSource === 'class_default' ? 'class_default' : 'session',
                              mode: 'clear',
                              assignmentId: livePopoverBlock.assignmentId,
                            });
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded border border-stone-200 bg-white text-stone-500 hover:border-red-300 hover:text-red-700"
                          aria-label={tr('Gỡ link', 'Remove link')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : lastUrl ? (
                    <div
                      data-testid="teacher-reuse-meeting-link-prompt"
                      className="space-y-1.5"
                    >
                      <p className="font-semibold text-stone-700">
                        {tr(
                          'Dùng lại link cũ của lớp này?',
                          "Reuse this class's previous link?"
                        )}
                      </p>
                      <p className="truncate font-mono text-[10px] text-stone-500">
                        {formatMeetingLinkLabel(lastUrl)} · {lastUrl}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          data-testid="teacher-reuse-meeting-link-btn"
                          disabled={meetingLinkMutation.isPending}
                          onClick={() => {
                            pinPopover();
                            meetingLinkMutation.mutate({
                              classCode: livePopoverBlock.classCode,
                              dateStr: livePopoverBlock.dateStr,
                              startTime: livePopoverBlock.startTime,
                              meetingUrl: lastUrl,
                              scope: 'session',
                              mode: 'set',
                              assignmentId: livePopoverBlock.assignmentId,
                            });
                          }}
                          className="flex-1 rounded bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          ✓ {tr('Dùng lại buổi này', 'Reuse')}
                        </button>
                        <button
                          type="button"
                          data-testid="teacher-paste-new-link-btn"
                          onClick={() => {
                            pinPopover();
                            setLinkInputValue('');
                            setLinkScope('session');
                            setLinkPostToChat(false);
                            setShowLinkEditor(true);
                          }}
                          className="rounded border border-stone-300 bg-white px-2 py-1 text-[10px] font-bold text-stone-700 hover:bg-stone-100"
                        >
                          {tr('Dán link mới', 'New link')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="teacher-add-meeting-link-btn"
                      onClick={() => {
                        pinPopover();
                        setLinkInputValue('');
                        setLinkScope('session');
                        setLinkPostToChat(false);
                        setShowLinkEditor(true);
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-stone-300 bg-white px-2 py-1.5 text-[11px] font-bold text-stone-700 hover:border-red-400 hover:text-red-800"
                    >
                      <Link2 className="h-3.5 w-3.5 text-red-700" />
                      <span>{tr('Gắn link phòng học', 'Attach meeting link')}</span>
                    </button>
                  )}
                </div>
              );
            })()}

          {popoverError && (
            <p
              data-testid="calendar-popover-error"
              role="alert"
              className="mt-1.5 rounded-md bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700"
            >
              {popoverError}
            </p>
          )}

          {taughtCountdownSec !== null ? (
            <div
              data-testid="calendar-popover-taught-countdown"
              className="mt-2.5 space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-900">
                  <Check className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span>{tr('Đã chấm công', 'Marked taught')}</span>
                </span>
                <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-800">
                  <span>
                    {tr(
                      `Tự tắt sau ${taughtCountdownSec}s`,
                      `Closing in ${taughtCountdownSec}s`
                    )}
                  </span>
                  <button
                    type="button"
                    data-testid="calendar-popover-countdown-dismiss-btn"
                    onClick={closePopover}
                    aria-label={tr('Đóng ngay', 'Dismiss now')}
                    className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-emerald-200">
                <div
                  className="h-full bg-emerald-600 transition-all duration-700"
                  style={{
                    width: `${Math.max(0, Math.min(100, (taughtCountdownSec / 3) * 100))}%`,
                  }}
                />
              </div>
            </div>
          ) : livePopoverBlock.isHandedOff ? (
            <div
              data-testid="calendar-popover-handed-off-note"
              className="mt-2.5 rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-[11px] text-stone-700 leading-relaxed space-y-2"
            >
              {livePopoverBlock.assignmentType === 'native_teacher' ? (
                <>
                  <div>
                    <p className="font-bold text-stone-900">
                      {livePopoverBlock.assignmentStatus === 'completed'
                        ? tr(
                            `GV Bản ngữ (${livePopoverBlock.assignedTeacherName || 'GV'}) đã dạy · 0 công chính`,
                            `Native Teacher (${livePopoverBlock.assignedTeacherName || 'Teacher'}) taught · 0 primary credit`
                          )
                        : livePopoverBlock.assignmentStatus === 'pending_approval'
                        ? tr(
                            `GV Bản ngữ (${livePopoverBlock.assignedTeacherName || 'GV'}) · Chờ Quản lý duyệt`,
                            `Native Teacher (${livePopoverBlock.assignedTeacherName || 'Teacher'}) · Pending`
                          )
                        : tr(
                            `GV Bản ngữ (${livePopoverBlock.assignedTeacherName || 'GV'}) đứng lớp · 0 công chính`,
                            `Native Teacher (${livePopoverBlock.assignedTeacherName || 'Teacher'}) · 0 primary credit`
                          )}
                    </p>
                    <p className="mt-1 text-stone-600">
                      {livePopoverBlock.assignmentStatus === 'completed'
                        ? tr(
                            'Buổi học đã hoàn thành và tính công cho GV Bản ngữ.',
                            'This session is completed and credited to the native teacher.'
                          )
                        : tr(
                            'Đã phân công trực tiếp. Sau buổi học, GV bản ngữ hoặc bạn bấm Tải ảnh lớp bên dưới để chốt công.',
                            'Directly assigned. Upload the full class photo below after class to record credit.'
                          )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {livePopoverBlock.assignmentId && (
                      <button
                        type="button"
                        data-testid="calendar-handedoff-upload-proof-btn"
                        onClick={() => {
                          pinPopover();
                          setProofModalState({
                            open: true,
                            mode: 'complete',
                            block: livePopoverBlock,
                            sessionNum: livePopoverBlock.sessionNum || 1,
                          });
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span>{tr('Tải ảnh lớp', 'Upload photo')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="calendar-handedoff-edit-coteach-btn"
                      onClick={() => {
                        setActivePopover(null);
                        setCoTeacherTarget({
                          classCode: livePopoverBlock.classCode,
                          className: livePopoverBlock.className,
                          sessionNum: livePopoverBlock.sessionNum || null,
                          sessionDate: livePopoverBlock.dateStr,
                          startTime: livePopoverBlock.startTime,
                          endTime: livePopoverBlock.endTime,
                          proofImageUrl: livePopoverBlock.proofImageUrl,
                          recordingUrl: livePopoverBlock.recordingUrl,
                        });
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-900 hover:bg-blue-100"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>{tr('Sửa / Thu hồi Bản ngữ & TG', 'Edit / Withdraw Co-teacher')}</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="font-bold text-stone-900">
                    {tr(
                      `Đã chuyển cho ${livePopoverBlock.assignedTeacherName || 'giáo viên khác'} dạy thay`,
                      `Assigned to ${livePopoverBlock.assignedTeacherName || 'another teacher'}`
                    )}
                  </p>
                  <p className="text-stone-600">
                    {tr(
                      'Buổi này không tính công cho bạn (0 công). BTVN lớp 2 cô trao đổi trực tiếp giúp trung tâm nhé.',
                      'This session is credited to the substitute teacher. Please coordinate homework directly.'
                    )}
                  </p>
                </>
              )}
            </div>
          ) : livePopoverBlock.isPreWebStart &&
            livePopoverBlock.status !== 'taught' &&
            livePopoverBlock.status !== 'postponed' ? (
            <div data-testid="calendar-popover-preweb-note" className="mt-2.5 space-y-2">
              <p className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-2 text-[11px] text-stone-600">
                {tr('Buổi trước ngày nhận web (không tính công).', 'Session before web start date (excluded).')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="calendar-action-enter-class-btn"
                  onClick={() => {
                    const cls = livePopoverBlock.classCode;
                    setActivePopover(null);
                    navigate(`/teacher?class=${encodeURIComponent(cls)}`);
                  }}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-red-800 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-900"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  <span>{tr('Mở lớp', 'Open class')}</span>
                </button>
                <button
                  type="button"
                  data-testid="calendar-set-web-anchor-btn"
                  onClick={() => {
                    pinPopover();
                    setWebAnchorTarget({
                      classCode: livePopoverBlock.classCode,
                      className: livePopoverBlock.className,
                      initialSessionNum:
                        livePopoverBlock.classItem?.scheduleConfig?.webStartSessionNum || 1,
                      initialDate:
                        livePopoverBlock.classItem?.scheduleConfig?.webStartDate ||
                        livePopoverBlock.dateStr,
                    });
                  }}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                >
                  <CalendarCheck2 className="h-3.5 w-3.5 text-amber-700" />
                  <span>{tr('Sửa mốc web', 'Edit web start')}</span>
                </button>
              </div>
            </div>
          ) : showSubstituteForm ? (
            <div data-testid="calendar-substitute-form" className="mt-2.5 space-y-2 rounded-xl border border-sky-200 bg-sky-50/70 p-2.5">
              <p className="text-[11px] font-bold text-sky-900">
                {tr('Gửi yêu cầu tìm cô dạy thay tới Quản lý', 'Request substitute teacher')}
              </p>
              <input
                type="text"
                data-testid="calendar-substitute-reason-input"
                value={substituteReason}
                onFocus={pinPopover}
                onChange={(e) => {
                  setSubstituteReason(e.target.value);
                  setPopoverError('');
                }}
                placeholder={tr('Lý do bận / cần dạy thay (bắt buộc)...', 'Reason (required)...')}
                className="min-w-0 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
              />
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowSubstituteForm(false);
                    setPopoverError('');
                  }}
                  className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="button"
                  data-testid="calendar-substitute-submit-btn"
                  disabled={!substituteReason.trim() || substituteRequestMutation.isPending}
                  onClick={() => {
                    const cleanReason = substituteReason.trim();
                    if (!cleanReason) {
                      setPopoverError(tr('Vui lòng nhập lý do cần dạy thay.', 'Please enter reason.'));
                      return;
                    }
                    setPopoverError('');
                    substituteRequestMutation.mutate({
                      classCode: livePopoverBlock.classCode,
                      sessionDate: livePopoverBlock.dateStr,
                      startTime: livePopoverBlock.startTime,
                      endTime: livePopoverBlock.endTime,
                      sessionNum: Math.floor(Number(anchorOverride) || livePopoverBlock.sessionNum || 1),
                      reason: cleanReason,
                    });
                  }}
                  className="inline-flex min-h-[36px] items-center justify-center rounded-lg bg-sky-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-sky-800 disabled:opacity-50"
                >
                  {tr('Gửi Quản lý', 'Send to Admin')}
                </button>
              </div>
            </div>
          ) : showRescheduleForm ? (
            <div data-testid="calendar-reschedule-form" className="mt-2.5 space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-2.5">
              <p className="text-[11px] font-bold text-stone-800">
                {tr('Đổi ngày / giờ riêng buổi này', 'Reschedule this session')}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="col-span-2">
                  <label className="mb-0.5 block text-[10px] font-semibold text-stone-600">
                    {tr('Ngày học mới', 'New date')}
                  </label>
                  <CalendarDatePicker
                    testId="calendar-reschedule-date-input"
                    ariaLabel={tr('Ngày học mới', 'New date')}
                    value={rescheduleNewDate}
                    onOpenChange={(isOpen) => {
                      if (isOpen) pinPopover();
                    }}
                    onChange={setRescheduleNewDate}
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-stone-600">
                    {tr('Từ giờ', 'From')}
                  </label>
                  <ScrollTimePicker
                    testId="calendar-reschedule-start-input"
                    ariaLabel={tr('Từ giờ', 'From')}
                    value={rescheduleStartTime}
                    onOpenChange={(isOpen) => {
                      if (isOpen) pinPopover();
                    }}
                    onChange={(nextStart) => {
                      setRescheduleStartTime(nextStart);
                      if (/^\d{2}:\d{2}$/.test(nextStart)) {
                        const dur = computeDurationMinutes(
                          livePopoverBlock.startTime || '19:30',
                          livePopoverBlock.endTime || '20:30',
                          60
                        );
                        setRescheduleEndTime(shiftTimeByMinutes(nextStart, dur));
                      }
                    }}
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold text-stone-600">
                    {tr('Đến giờ', 'To')}
                  </label>
                  <ScrollTimePicker
                    testId="calendar-reschedule-end-input"
                    ariaLabel={tr('Đến giờ', 'To')}
                    value={rescheduleEndTime}
                    onOpenChange={(isOpen) => {
                      if (isOpen) pinPopover();
                    }}
                    onChange={setRescheduleEndTime}
                  />
                </div>
              </div>
              <input
                type="text"
                data-testid="calendar-reschedule-note-input"
                value={rescheduleNote}
                onFocus={pinPopover}
                onChange={(e) => setRescheduleNote(e.target.value)}
                placeholder={tr('Ghi chú (tùy chọn)...', 'Note (optional)...')}
                className="min-w-0 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
              />
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-stone-700">
                <input
                  type="checkbox"
                  checked={rescheduleNotify}
                  onChange={(e) => setRescheduleNotify(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-red-800"
                />
                <span>{tr('Gửi thông báo cho học sinh', 'Notify students')}</span>
              </label>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowRescheduleForm(false)}
                  className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="button"
                  data-testid="calendar-reschedule-save-btn"
                  disabled={!rescheduleNewDate || rescheduleMutation.isPending}
                  onClick={() =>
                    rescheduleMutation.mutate({
                      block: livePopoverBlock,
                      newDate: rescheduleNewDate,
                      startTime: rescheduleStartTime || livePopoverBlock.startTime || '19:30',
                      endTime: rescheduleEndTime || livePopoverBlock.endTime || '20:30',
                      note: rescheduleNote.trim(),
                      notifyMembers: rescheduleNotify,
                    })
                  }
                  className="inline-flex min-h-[36px] items-center justify-center rounded-lg bg-red-800 px-3 py-1 text-[11px] font-bold text-white hover:bg-red-900 disabled:opacity-50"
                >
                  {tr('Lưu đổi lịch', 'Save change')}
                </button>
              </div>
            </div>
          ) : !showPostponeForm ? (
            <div className="mt-2.5 space-y-1.5">
              {(() => {
                const isActiveClassAssignment =
                  Boolean(livePopoverBlock.assignmentId) &&
                  (livePopoverBlock.assignmentType === 'substitute' ||
                    livePopoverBlock.assignmentType === 'native_teacher' ||
                    livePopoverBlock.assignmentType === 'assistant') &&
                  !livePopoverBlock.isHandedOff;
                const showEnterClassBtn = !livePopoverBlock.assignmentId || isActiveClassAssignment;
                const gridColsClass = livePopoverBlock.assignmentId
                  ? showEnterClassBtn
                    ? 'grid-cols-2'
                    : 'grid-cols-1'
                  : livePopoverBlock.status === 'taught'
                  ? 'grid-cols-2'
                  : 'grid-cols-3';
                return (
              <div className={`grid gap-2 ${gridColsClass}`}>
                <button
                  type="button"
                  data-testid="calendar-action-taught-btn"
                  disabled={sessionActionMutation.isPending}
                  onClick={() => {
                    pinPopover();
                    const sNum = livePopoverBlock.assignmentId
                      ? livePopoverBlock.sessionNum || 1
                      : Math.floor(Number(anchorOverride) || livePopoverBlock.sessionNum || 0);
                    if (!livePopoverBlock.assignmentId && (!Number.isInteger(sNum) || sNum < 1)) {
                      setPopoverError(
                        tr(
                          'Vui lòng nhập số buổi (>= 1) trước khi đánh dấu đã dạy.',
                          'Please enter a session # (>= 1) first.'
                        )
                      );
                      return;
                    }
                    setPopoverError('');
                    setProofModalState({
                      open: true,
                      mode: 'complete',
                      block: livePopoverBlock,
                      sessionNum: sNum,
                    });
                  }}
                  className={
                    livePopoverBlock.status === 'taught'
                      ? 'flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-2 text-[11px] font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-60'
                      : 'flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg bg-emerald-700 px-2 py-2 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-60'
                  }
                >
                  {livePopoverBlock.status === 'taught' ? (
                    <>
                      <Camera className="h-4 w-4" />
                      <span>{tr('Đổi ảnh', 'Photo')}</span>
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" />
                      <span>{tr('Đã dạy', 'Taught')}</span>
                    </>
                  )}
                </button>

                {!livePopoverBlock.assignmentId && livePopoverBlock.status !== 'taught' && (
                  <button
                    type="button"
                    data-testid="calendar-action-postpone-btn"
                    onClick={() => {
                      pinPopover();
                      setPopoverError('');
                      setShowLinkEditor(false);
                      setShowSubstituteForm(false);
                      setShowPostponeForm(true);
                    }}
                    className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-2 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                  >
                    <PauseCircle className="h-4 w-4" />
                    <span>{tr('Hoãn', 'Postpone')}</span>
                  </button>
                )}

                {showEnterClassBtn && (
                  <button
                    type="button"
                    data-testid="calendar-action-enter-class-btn"
                    onClick={() => {
                      const cls = livePopoverBlock.classCode;
                      const sNum = Math.floor(Number(anchorOverride) || livePopoverBlock.sessionNum || 0);
                      setActivePopover(null);
                      navigate(
                        sNum >= 1
                          ? `/teacher?class=${encodeURIComponent(cls)}&session=${sNum}`
                          : `/teacher?class=${encodeURIComponent(cls)}`
                      );
                    }}
                    className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg bg-red-800 px-2 py-2 text-[11px] font-bold text-white hover:bg-red-900"
                  >
                    <ArrowRight className="h-4 w-4" />
                    <span>{tr('Mở lớp', 'Open class')}</span>
                  </button>
                )}
              </div>
                );
              })()}

              {livePopoverBlock.status === 'taught' && (
                <>
                  <button
                    type="button"
                    data-testid="calendar-edit-recording-btn"
                    onClick={() => {
                      pinPopover();
                      const sNum = livePopoverBlock.sessionNum || 1;
                      setProofModalState({
                        open: true,
                        mode: 'edit_record',
                        block: livePopoverBlock,
                        sessionNum: sNum,
                      });
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                  >
                    <Video className="h-3.5 w-3.5 text-stone-600" />
                    <span>
                      {livePopoverBlock.recordingUrl
                        ? tr('Sửa video xem lại', 'Edit video link')
                        : tr('Thêm video xem lại', 'Add video link')}
                    </span>
                  </button>

                  {!livePopoverBlock.assignmentId &&
                    !isPastMonthSessionLockedForRole({
                      sessionDate: livePopoverBlock.dateStr,
                      vnTodayStr: getVnNowParts(serverNowMs).dateStr,
                      role: user?.role,
                      action: 'cleanup_or_edit',
                    }) && (() => {
                      const siblingShiftTargets = weekBlocks.filter(
                        (b) =>
                          b.id !== livePopoverBlock.id &&
                          b.classCode === livePopoverBlock.classCode &&
                          b.dateStr === livePopoverBlock.dateStr &&
                          b.startTime !== livePopoverBlock.startTime &&
                          b.status !== 'taught' &&
                          !b.isHandedOff
                      );
                      return (
                        <>
                          {siblingShiftTargets.length === 1 && (
                            <button
                              type="button"
                              data-testid="calendar-transfer-shift-btn"
                              disabled={sessionActionMutation.isPending}
                              onClick={() =>
                                sessionActionMutation.mutate({
                                  classCode: livePopoverBlock.classCode,
                                  sessionNum: livePopoverBlock.sessionNum || 1,
                                  action: 'transfer_shift',
                                  sessionDate: livePopoverBlock.dateStr,
                                  startTime: livePopoverBlock.startTime,
                                  fromStartTime: livePopoverBlock.startTime,
                                  targetStartTime: siblingShiftTargets[0].startTime,
                                })
                              }
                              className="flex w-full flex-col items-center justify-center gap-0.5 rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-1.5 text-[11px] font-bold text-sky-900 hover:bg-sky-100 disabled:opacity-50"
                            >
                              <span className="inline-flex items-center gap-1">
                                <ArrowRightLeft className="h-3.5 w-3.5 shrink-0 text-sky-700" />
                                <span>
                                  {tr(
                                    `Chuyển sang ca ${siblingShiftTargets[0].startTime}–${siblingShiftTargets[0].endTime}`,
                                    `Move to ${siblingShiftTargets[0].startTime}–${siblingShiftTargets[0].endTime}`
                                  )}
                                </span>
                              </span>
                              <span className="text-[9.5px] font-medium text-sky-700">
                                {tr('Giữ nguyên ảnh minh chứng', 'Keeps proof photo')}
                              </span>
                            </button>
                          )}

                          {siblingShiftTargets.length > 1 && (
                            <div className="space-y-1">
                              <button
                                type="button"
                                data-testid="calendar-transfer-shift-btn"
                                onClick={() => {
                                  pinPopover();
                                  setShowTransferShiftPicker((prev) => !prev);
                                }}
                                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-1.5 text-[11px] font-bold text-sky-900 hover:bg-sky-100"
                              >
                                <ArrowRightLeft className="h-3.5 w-3.5 shrink-0 text-sky-700" />
                                <span>{tr('Chuyển sang ca khác', 'Move to another shift')}</span>
                              </button>
                              {showTransferShiftPicker && (
                                <div className="space-y-1 rounded-lg border border-sky-200 bg-sky-50/40 p-1.5">
                                  <p className="px-1 text-[9.5px] font-semibold text-sky-800">
                                    {tr('Chọn ca đích (giữ nguyên ảnh minh chứng):', 'Pick target shift (keeps proof photo):')}
                                  </p>
                                  {siblingShiftTargets.map((target) => (
                                    <button
                                      key={target.id}
                                      type="button"
                                      data-testid={`calendar-transfer-shift-option-${target.startTime}`}
                                      disabled={sessionActionMutation.isPending}
                                      onClick={() =>
                                        sessionActionMutation.mutate({
                                          classCode: livePopoverBlock.classCode,
                                          sessionNum: livePopoverBlock.sessionNum || 1,
                                          action: 'transfer_shift',
                                          sessionDate: livePopoverBlock.dateStr,
                                          startTime: livePopoverBlock.startTime,
                                          fromStartTime: livePopoverBlock.startTime,
                                          targetStartTime: target.startTime,
                                        })
                                      }
                                      className="flex w-full items-center justify-between rounded-md border border-sky-200 bg-white px-2 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100 disabled:opacity-50"
                                    >
                                      <span>{target.startTime}–{target.endTime}</span>
                                      <span className="text-[9.5px] font-medium text-sky-700">
                                        {tr('Chuyển →', 'Move →')}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              data-testid="calendar-edit-taught-date-btn"
                              onClick={() => {
                                pinPopover();
                                setPopoverEditDateInput(livePopoverBlock.dateStr);
                                setConfirmPopoverUnconfirm(false);
                                setShowSwitchToPostponedForm(false);
                                setShowPopoverEditDateForm((prev) => !prev);
                              }}
                              className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>{tr('Sửa ngày', 'Edit date')}</span>
                            </button>
                            <button
                              type="button"
                              data-testid="calendar-unconfirm-btn"
                              onClick={() => {
                                pinPopover();
                                setShowPopoverEditDateForm(false);
                                setShowSwitchToPostponedForm(false);
                                setConfirmPopoverUnconfirm((prev) => !prev);
                              }}
                              className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>{tr('Hủy chấm công', 'Unconfirm')}</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            data-testid="calendar-switch-to-postponed-btn"
                            onClick={() => {
                              pinPopover();
                              setShowPopoverEditDateForm(false);
                              setConfirmPopoverUnconfirm(false);
                              setSwitchPostponeReason('');
                              setSwitchMakeupDate('');
                              setSwitchMakeupTime('');
                              setPopoverError('');
                              setShowSwitchToPostponedForm((prev) => !prev);
                            }}
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                          >
                            <PauseCircle className="h-3.5 w-3.5 text-amber-700" />
                            <span>{tr('Đổi sang Hoãn', 'Switch to Postponed')}</span>
                          </button>
                        </>
                      );
                    })()}

                  {showPopoverEditDateForm && (
                    <div
                      data-testid="calendar-edit-date-form"
                      className="space-y-1.5 rounded-lg border border-stone-200 bg-stone-50 p-2"
                    >
                      <CalendarDatePicker
                        testId="calendar-edit-date-input"
                        ariaLabel={tr('Sửa ngày buổi học', 'Edit session date')}
                        value={popoverEditDateInput}
                        onOpenChange={(isOpen) => {
                          if (isOpen) pinPopover();
                        }}
                        onChange={setPopoverEditDateInput}
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowPopoverEditDateForm(false)}
                          className="rounded border border-stone-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-600"
                        >
                          {tr('Hủy', 'Cancel')}
                        </button>
                        <button
                          type="button"
                          data-testid="calendar-edit-date-save-btn"
                          disabled={!popoverEditDateInput || sessionActionMutation.isPending}
                          onClick={() =>
                            sessionActionMutation.mutate({
                              classCode: livePopoverBlock.classCode,
                              sessionNum: livePopoverBlock.sessionNum || 1,
                              action: 'update_session',
                              sessionDate: popoverEditDateInput,
                              ...(livePopoverBlock.startTime ? { startTime: livePopoverBlock.startTime } : {}),
                            })
                          }
                          className="rounded bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900"
                        >
                          {tr('Lưu ngày', 'Save date')}
                        </button>
                      </div>
                    </div>
                  )}

                  {confirmPopoverUnconfirm && (
                    <div
                      data-testid="calendar-unconfirm-confirm"
                      className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px]"
                    >
                      <p className="font-semibold text-amber-950">
                        {tr('Bỏ xác nhận Đã dạy cho buổi này?', 'Unconfirm this session?')}
                      </p>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmPopoverUnconfirm(false)}
                          className="rounded border border-stone-200 bg-white px-2 py-1 font-bold text-stone-600"
                        >
                          {tr('Giữ', 'Keep')}
                        </button>
                        <button
                          type="button"
                          data-testid="calendar-unconfirm-confirm-btn"
                          disabled={sessionActionMutation.isPending}
                          onClick={() =>
                            sessionActionMutation.mutate({
                              classCode: livePopoverBlock.classCode,
                              sessionNum: livePopoverBlock.sessionNum || 1,
                              action: 'unconfirm',
                              sessionDate: livePopoverBlock.dateStr,
                            })
                          }
                          className="rounded bg-amber-600 px-2.5 py-1 font-bold text-white hover:bg-amber-700"
                        >
                          {tr('Xác nhận hủy', 'Confirm')}
                        </button>
                      </div>
                    </div>
                  )}

                  {showSwitchToPostponedForm && (
                    <div
                      data-testid="calendar-switch-to-postponed-form"
                      className="space-y-2 rounded-lg border border-amber-300 bg-amber-50/90 p-2.5 text-[11px]"
                    >
                      <p className="font-semibold leading-snug text-amber-950">
                        {tr(
                          `Hủy công Buổi ${livePopoverBlock.sessionNum || 1}${livePopoverBlock.startTime ? ` ca ${livePopoverBlock.startTime}–${livePopoverBlock.endTime}` : ''} & chuyển sang Tạm hoãn (0 công). Các ca khác trong ngày giữ nguyên.`,
                          `Remove credit for Session ${livePopoverBlock.sessionNum || 1} and mark it Postponed (0 credit). Other shifts stay unchanged.`
                        )}
                      </p>
                      <input
                        type="text"
                        data-testid="calendar-switch-postpone-reason-input"
                        value={switchPostponeReason}
                        onFocus={pinPopover}
                        onChange={(e) => {
                          setSwitchPostponeReason(e.target.value);
                          setPopoverError('');
                        }}
                        placeholder={tr('Lý do hoãn (bắt buộc)...', 'Postpone reason (required)...')}
                        className="min-w-0 w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                      />
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <CalendarDatePicker
                          testId="calendar-switch-makeup-date-input"
                          ariaLabel={tr('Ngày dạy bù (tùy chọn)', 'Makeup date (optional)')}
                          allowClear
                          placeholder={tr('Ngày bù', 'Makeup date')}
                          value={switchMakeupDate}
                          onOpenChange={(isOpen) => {
                            if (isOpen) pinPopover();
                          }}
                          onChange={setSwitchMakeupDate}
                        />
                        <ScrollTimePicker
                          testId="calendar-switch-makeup-time-input"
                          ariaLabel={tr('Giờ bắt đầu học bù', 'Makeup start time')}
                          allowClear
                          placeholder="--:--"
                          value={switchMakeupTime}
                          onOpenChange={(isOpen) => {
                            if (isOpen) pinPopover();
                          }}
                          onChange={setSwitchMakeupTime}
                        />
                      </div>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowSwitchToPostponedForm(false)}
                          className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600"
                        >
                          {tr('Giữ nguyên', 'Keep')}
                        </button>
                        <button
                          type="button"
                          data-testid="calendar-switch-postpone-confirm-btn"
                          disabled={!switchPostponeReason.trim() || sessionActionMutation.isPending}
                          onClick={() =>
                            sessionActionMutation.mutate({
                              classCode: livePopoverBlock.classCode,
                              sessionNum: livePopoverBlock.sessionNum || 1,
                              action: 'switch_to_postponed',
                              sessionDate: livePopoverBlock.dateStr,
                              ...(livePopoverBlock.startTime ? { startTime: livePopoverBlock.startTime } : {}),
                              postponeReason: switchPostponeReason.trim(),
                              makeupDate: switchMakeupDate || undefined,
                              makeupTime: switchMakeupTime || undefined,
                            })
                          }
                          className="inline-flex min-h-[34px] items-center justify-center rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                        >
                          {tr('Xác nhận đổi sang Hoãn', 'Confirm Postponed')}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              {!livePopoverBlock.assignmentId &&
                (livePopoverBlock.status === 'postponed' ||
                  livePopoverBlock.status === 'cancelled' ||
                  livePopoverBlock.status === 'holiday') &&
                !isPastMonthSessionLockedForRole({
                  sessionDate: livePopoverBlock.dateStr,
                  vnTodayStr: getVnNowParts(serverNowMs).dateStr,
                  role: user?.role,
                  action: 'cleanup_or_edit',
                }) && (
                  <button
                    type="button"
                    data-testid="calendar-action-unpostpone-btn"
                    disabled={sessionActionMutation.isPending}
                    onClick={() =>
                      sessionActionMutation.mutate({
                        classCode: livePopoverBlock.classCode,
                        sessionNum: livePopoverBlock.sessionNum || 0,
                        action: 'unpostpone',
                        sessionDate: livePopoverBlock.dateStr,
                        ...(livePopoverBlock.startTime ? { startTime: livePopoverBlock.startTime } : {}),
                        ...(livePopoverBlock.exceptionOriginalStartTime || livePopoverBlock.startTime
                          ? {
                              originalStartTime:
                                livePopoverBlock.exceptionOriginalStartTime || livePopoverBlock.startTime,
                            }
                          : {}),
                      })
                    }
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-emerald-700" />
                    <span>{tr('Bỏ hoãn (Khôi phục)', 'Restore session')}</span>
                  </button>
                )}

              {!livePopoverBlock.assignmentId &&
                livePopoverBlock.status !== 'taught' && (
                  <>
                    <button
                      type="button"
                      data-testid="calendar-reschedule-toggle-btn"
                      onClick={() => {
                        pinPopover();
                        setPopoverError('');
                        setShowLinkEditor(false);
                        setShowPostponeForm(false);
                        setShowSubstituteForm(false);
                        setRescheduleNewDate(livePopoverBlock.dateStr);
                        setRescheduleStartTime(livePopoverBlock.startTime || '19:30');
                        setRescheduleEndTime(livePopoverBlock.endTime || '20:30');
                        setRescheduleNote('');
                        setRescheduleNotify(true);
                        setShowRescheduleForm(true);
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                    >
                      <CalendarDays className="h-3.5 w-3.5 text-red-700" />
                      <span>{tr('Đổi ngày/giờ buổi này', 'Reschedule session')}</span>
                    </button>

                    {livePopoverBlock.isExtraSession &&
                      !isPastMonthSessionLockedForRole({
                        sessionDate: livePopoverBlock.dateStr,
                        vnTodayStr: getVnNowParts(serverNowMs).dateStr,
                        role: user?.role,
                        action: 'cleanup_or_edit',
                      }) && (
                        <button
                          type="button"
                          data-testid="calendar-delete-extra-btn"
                          disabled={removeScheduleAdjustmentMutation.isPending}
                          onClick={() =>
                            removeScheduleAdjustmentMutation.mutate({
                              block: livePopoverBlock,
                              kind: 'delete_extra',
                            })
                          }
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-[11px] font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-700" />
                          <span>{tr('Xóa buổi lẻ', 'Delete extra session')}</span>
                        </button>
                      )}

                    {!livePopoverBlock.isExtraSession &&
                      (livePopoverBlock.isMakeup || livePopoverBlock.status === 'rescheduled') &&
                      !isPastMonthSessionLockedForRole({
                        sessionDate: livePopoverBlock.dateStr,
                        vnTodayStr: getVnNowParts(serverNowMs).dateStr,
                        role: user?.role,
                        action: 'cleanup_or_edit',
                      }) && (
                        <button
                          type="button"
                          data-testid="calendar-undo-reschedule-btn"
                          disabled={removeScheduleAdjustmentMutation.isPending}
                          onClick={() =>
                            removeScheduleAdjustmentMutation.mutate({
                              block: livePopoverBlock,
                              kind: 'undo_reschedule',
                            })
                          }
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5 text-amber-700" />
                          <span>{tr('Hoàn tác đổi lịch', 'Undo reschedule')}</span>
                        </button>
                      )}

                    {livePopoverBlock.status !== 'postponed' &&
                      livePopoverBlock.status !== 'cancelled' &&
                      livePopoverBlock.status !== 'holiday' && (
                        <button
                          type="button"
                          data-testid="calendar-action-substitute-btn"
                          onClick={() => {
                            pinPopover();
                            setPopoverError('');
                            setShowLinkEditor(false);
                            setShowPostponeForm(false);
                            setShowSubstituteForm(true);
                          }}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1.5 text-[11px] font-bold text-sky-900 hover:bg-sky-100"
                        >
                          <UserCheck className="h-3.5 w-3.5 text-sky-700" />
                          <span>{tr('Cần dạy thay', 'Need substitute')}</span>
                        </button>
                      )}
                  </>
                )}

              {!livePopoverBlock.assignmentId &&
                livePopoverBlock.status !== 'postponed' &&
                !livePopoverBlock.isHandedOff &&
                !(
                  livePopoverBlock.isPreWebStart &&
                  livePopoverBlock.status !== 'taught'
                ) &&
                (user?.role === 'admin' ||
                  livePopoverBlock.dateStr.slice(0, 7) >=
                    getVnNowParts(serverNowMs).dateStr.slice(0, 7)) && (
                  <button
                    type="button"
                    data-testid="calendar-add-co-teacher-btn"
                    onClick={() => {
                      pinPopover();
                      setCoTeacherTarget({
                        classCode: livePopoverBlock.classCode,
                        className: livePopoverBlock.className,
                        sessionNum: livePopoverBlock.sessionNum > 0 ? livePopoverBlock.sessionNum : null,
                        sessionDate: livePopoverBlock.dateStr,
                        startTime: livePopoverBlock.startTime,
                        endTime: livePopoverBlock.endTime,
                        proofImageUrl: livePopoverBlock.proofImageUrl,
                        recordingUrl: livePopoverBlock.recordingUrl,
                      });
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50/70 px-2.5 py-1.5 text-[11px] font-bold text-violet-900 hover:bg-violet-100"
                  >
                    <UserCheck className="h-3.5 w-3.5 text-violet-700" />
                    <span>{tr('+ Bản ngữ / Trợ giảng', '+ Native / TA')}</span>
                  </button>
                )}

              {!livePopoverBlock.assignmentId &&
                !livePopoverBlock.classItem?.scheduleConfig?.webStartDate && (
                  <button
                    type="button"
                    data-testid="calendar-set-web-anchor-btn"
                    onClick={() => {
                      pinPopover();
                      setWebAnchorTarget({
                        classCode: livePopoverBlock.classCode,
                        className: livePopoverBlock.className,
                        initialSessionNum:
                          Math.floor(Number(anchorOverride) || livePopoverBlock.sessionNum || 1),
                        initialDate: livePopoverBlock.dateStr,
                      });
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                  >
                    <CalendarCheck2 className="h-3.5 w-3.5 text-amber-700" />
                    <span>{tr('Đặt mốc nhận web', 'Set web start')}</span>
                  </button>
                )}
            </div>
          ) : (
            <div data-testid="calendar-postpone-form" className="mt-2.5 space-y-2">
              {(() => {
                const sameDayTotal = Math.max(
                  countScheduledShiftsOnDate(
                    livePopoverBlock.classItem?.scheduleConfig,
                    livePopoverBlock.dateStr
                  ),
                  weekBlocks.filter(
                    (b) =>
                      b.classCode === livePopoverBlock.classCode &&
                      b.dateStr === livePopoverBlock.dateStr &&
                      !b.isHandedOff
                  ).length
                );
                if (sameDayTotal < 2) return null;
                return (
                  <p
                    data-testid="calendar-single-shift-postpone-note"
                    className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10.5px] font-semibold text-amber-900"
                  >
                    {tr(
                      `Chỉ hoãn ca ${livePopoverBlock.startTime}–${livePopoverBlock.endTime} (các ca khác giữ nguyên)`,
                      `Only postponing ${livePopoverBlock.startTime}–${livePopoverBlock.endTime} (other shifts stay unchanged)`
                    )}
                  </p>
                );
              })()}
              <input
                type="text"
                data-testid="calendar-postpone-reason-input"
                value={postponeReason}
                onChange={(e) => setPostponeReason(e.target.value)}
                placeholder={tr('Lý do hoãn (bắt buộc)...', 'Postpone reason (required)...')}
                className="min-w-0 w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs text-stone-900"
              />
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <label className="block space-y-0.5">
                  <span className="block text-[10px] font-semibold text-stone-500">
                    {tr('Ngày dạy bù (tùy chọn)', 'Makeup date (optional)')}
                  </span>
                  <CalendarDatePicker
                    testId="calendar-makeup-date-input"
                    ariaLabel={tr('Ngày dạy bù (tùy chọn)', 'Makeup date (optional)')}
                    allowClear
                    placeholder={tr('Chọn ngày bù', 'Makeup date')}
                    value={makeupDate}
                    onOpenChange={(isOpen) => {
                      if (isOpen) pinPopover();
                    }}
                    onChange={setMakeupDate}
                  />
                </label>
                <label className="block space-y-0.5">
                  <span className="block text-[10px] font-semibold text-stone-500">
                    {tr('Giờ bắt đầu (24h)', 'Start time')}
                  </span>
                  <ScrollTimePicker
                    testId="calendar-makeup-time-input"
                    ariaLabel={tr('Giờ bắt đầu học bù', 'Makeup start time')}
                    allowClear
                    placeholder="--:--"
                    value={makeupTime}
                    onOpenChange={(isOpen) => {
                      if (isOpen) pinPopover();
                    }}
                    onChange={setMakeupTime}
                  />
                </label>
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowPostponeForm(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-stone-200 px-2.5 py-1 text-[11px] font-bold text-stone-600"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="button"
                  data-testid="calendar-confirm-postpone-btn"
                  disabled={!postponeReason.trim() || sessionActionMutation.isPending}
                  onClick={() => {
                    const sNum = Math.floor(
                      Number(anchorOverride) || livePopoverBlock.sessionNum || 0
                    );
                    if (!Number.isInteger(sNum) || sNum < 1) {
                      setPopoverError(
                        tr(
                          'Vui lòng nhập số buổi (>= 1) trước khi hoãn.',
                          'Please enter a session # (>= 1) first.'
                        )
                      );
                      return;
                    }
                    setPopoverError('');
                    sessionActionMutation.mutate({
                      classCode: livePopoverBlock.classCode,
                      sessionNum: sNum,
                      action: 'postponed',
                      sessionDate: livePopoverBlock.dateStr || getVnNowParts(serverNowMs).dateStr,
                      ...(livePopoverBlock.startTime ? { startTime: livePopoverBlock.startTime } : {}),
                      postponeReason: postponeReason.trim(),
                      makeupDate: makeupDate || undefined,
                      makeupTime: makeupTime || undefined,
                    });
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {tr('Xác nhận hoãn', 'Confirm')}
                </button>
              </div>
            </div>
          )}
        </div>
        </>
      )}

      {/* Direct Grading Popup from Pending Drawer */}
      <TeacherGradingPopup
        open={Boolean(gradingTargetHw)}
        onClose={() => {
          setGradingTargetHw(null);
          setGradingQueue([]);
        }}
        homework={gradingTargetHw}
        hasNextStudent={(() => {
          if (!gradingTargetHw) return false;
          const idx = gradingQueue.findIndex((h) => h.id === gradingTargetHw.id);
          return idx >= 0 && idx + 1 < gradingQueue.length;
        })()}
        onNextStudent={() => {
          if (!gradingTargetHw) return;
          const idx = gradingQueue.findIndex((h) => h.id === gradingTargetHw.id);
          const nextHw = idx >= 0 ? gradingQueue[idx + 1] : null;
          if (nextHw) setGradingTargetHw(nextHw);
          else {
            setGradingTargetHw(null);
            setGradingQueue([]);
          }
        }}
        onGradedSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: ['ktn-homeworks'] });
          void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet'] });
        }}
      />

      <TeacherCompletionProofModal
        open={Boolean(proofModalState?.open)}
        mode={proofModalState?.mode || 'complete'}
        allowPastMonth={user?.role === 'admin'}
        target={
          proofModalState
            ? ({
                title:
                  proofModalState.block.assignmentType === 'trial' &&
                  proofModalState.block.trialStudentName
                    ? `${proofModalState.block.trialStudentName} · ${proofModalState.block.classCode}`
                    : `${proofModalState.block.classCode} — ${tr('Buổi', 'Session')} ${proofModalState.sessionNum}`,
                subtitle: `${formatVnDateShort(proofModalState.block.dateStr)} · ${proofModalState.block.startTime}–${proofModalState.block.endTime}`,
                classCode: proofModalState.block.classCode,
                sessionNum: proofModalState.sessionNum,
                initialSessionDate: proofModalState.block.dateStr,
                allowEditDate:
                  !proofModalState.block.assignmentId && proofModalState.block.status !== 'taught',
                assignmentId: proofModalState.block.assignmentId,
                badgeLabel:
                  proofModalState.block.assignmentType === 'substitute'
                    ? tr('Dạy thay', 'Substitute')
                    : proofModalState.block.assignmentType === 'trial'
                    ? tr('Dạy thử', 'Trial')
                    : proofModalState.block.assignmentType === 'native_teacher'
                    ? tr('GV Bản ngữ', 'Native Teacher')
                    : proofModalState.block.assignmentType === 'assistant'
                    ? tr('Trợ giảng', 'TA')
                    : tr('Chính khóa', 'Regular'),
                badgeTone:
                  proofModalState.block.assignmentType === 'substitute'
                    ? 'sky'
                    : proofModalState.block.assignmentType === 'trial'
                    ? 'violet'
                    : 'slate',
                initialProofImageUrl: proofModalState.block.proofImageUrl,
                initialRecordingUrl: proofModalState.block.recordingUrl,
                ...(() => {
                  const info = getScheduledShiftInfoOnDate(
                    proofModalState.block.classItem?.scheduleConfig,
                    proofModalState.block.dateStr,
                    proofModalState.block.startTime
                  );
                  return info
                    ? { scheduledShiftIndex: info.index, scheduledShiftTotal: info.total }
                    : {};
                })(),
                existingSessions:
                  sessionsMapQuery.data?.[proofModalState.block.classCode] ||
                  sessionsMapQuery.data?.[proofModalState.block.classCode.toUpperCase()] ||
                  [],
              } satisfies CompletionProofSessionTarget)
            : null
        }
        onClose={() => setProofModalState(null)}
        onSubmit={async ({ proofImageUrl, recordingUrl, sessionDate, confirmAdditionalShift }) => {
          if (!proofModalState) return;
          await sessionActionMutation.mutateAsync({
            classCode: proofModalState.block.classCode,
            sessionNum: proofModalState.sessionNum,
            action: 'taught',
            sessionDate:
              sessionDate ||
              proofModalState.block.dateStr ||
              getVnNowParts(serverNowMs).dateStr,
            ...(proofModalState.block.startTime
              ? { startTime: proofModalState.block.startTime }
              : {}),
            proofImageUrl,
            recordingUrl: recordingUrl.trim(),
            assignmentId: proofModalState.block.assignmentId,
            confirmAdditionalShift,
            source: 'calendar_or_banner',
          });
        }}
      />

      <ClassScheduleModal
        open={Boolean(scheduleModalClassItem)}
        mode="edit_schedule"
        role="teacher"
        classItem={scheduleModalClassItem}
        allClasses={classesList}
        isSubmitting={scheduleSaving}
        onClose={() => setScheduleModalClassItem(null)}
        onSaveClassAndSchedule={async ({ schedulePayload }) => {
          setScheduleSaving(true);
          try {
            if (!isDemoMode) {
              await ktnApi.saveClassSchedule(schedulePayload);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['ktn-classes'] }),
                queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] }),
                queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] }),
                queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet'] }),
                queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] }),
                queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] }),
              ]);
            }
            const editedCode = scheduleModalClassItem?.id || schedulePayload.classCode;
            setScheduleModalClassItem(null);
            addToast({
              title: tr(`Đã cập nhật lịch học lớp ${editedCode}`, `Updated schedule for ${editedCode}`),
              variant: 'success',
            });
          } catch (err) {
            addToast({
              title: tr('Không lưu được lịch học', 'Could not save schedule'),
              description: err instanceof Error ? err.message : undefined,
              variant: 'error',
            });
          } finally {
            setScheduleSaving(false);
          }
        }}
      />

      <WebStartAnchorModal
        open={Boolean(webAnchorTarget)}
        classCode={webAnchorTarget?.classCode || ''}
        className={webAnchorTarget?.className}
        scheduleConfig={
          webAnchorTarget
            ? classesList.find(
                (c) => c.id.toUpperCase() === webAnchorTarget.classCode.toUpperCase()
              )?.scheduleConfig || null
            : null
        }
        initialSessionNum={webAnchorTarget?.initialSessionNum || 1}
        initialDate={webAnchorTarget?.initialDate}
        onClose={() => setWebAnchorTarget(null)}
      />

      <SessionCoTeacherModal
        open={Boolean(coTeacherTarget)}
        classCode={coTeacherTarget?.classCode || ''}
        className={coTeacherTarget?.className}
        sessionNum={coTeacherTarget?.sessionNum ?? null}
        sessionDate={coTeacherTarget?.sessionDate || ''}
        existingSessions={
          sessionsMapQuery.data?.[coTeacherTarget?.classCode || ''] ||
          sessionsMapQuery.data?.[String(coTeacherTarget?.classCode || '').toUpperCase()] ||
          []
        }
        startTime={coTeacherTarget?.startTime}
        endTime={coTeacherTarget?.endTime}
        existingProofUrl={coTeacherTarget?.proofImageUrl}
        existingRecordingUrl={coTeacherTarget?.recordingUrl}
        existingCoTeachers={coTeacherExistingList}
        onClose={() => setCoTeacherTarget(null)}
      />

      <Suspense fallback={null}>
        <TeacherParentMeetingsModal
          open={pmHubState.open}
          summary={null}
          allClasses={teacherPmQuery.data?.classes || []}
          initialClassCode={pmHubState.classCode}
          onClose={() => setPmHubState({ open: false, classCode: null })}
        />
      </Suspense>

      {quickAddModalOpen && (
        <div
          data-testid="quick-add-extra-session-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !quickAddExtraSessionMutation.isPending) {
              setQuickAddModalOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3"
        >
          <div
            role="dialog"
            aria-modal="true"
            data-testid="quick-add-extra-session-modal"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-2.5">
              <div>
                <h3 className="font-display text-sm font-extrabold text-stone-900">
                  {tr('Thêm buổi học lẻ', 'Add one-off session')}
                </h3>
                <p className="mt-0.5 text-[11px] text-stone-500">
                  {tr(
                    'Chỉ thêm đúng 1 buổi bù hoặc tăng cường, giữ nguyên lịch cố định hàng tuần.',
                    'Adds one makeup or extra session without changing the weekly schedule.'
                  )}
                </p>
              </div>
              <button
                type="button"
                aria-label={tr('Đóng', 'Close')}
                onClick={() => setQuickAddModalOpen(false)}
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-stone-700">
                  {tr('Lớp học', 'Class')}
                </label>
                <select
                  data-testid="quick-add-class-select"
                  value={quickAddClassCode}
                  onChange={(e) => setQuickAddClassCode(e.target.value)}
                  className="h-[38px] w-full rounded-xl border border-stone-300 bg-white px-2.5 text-xs font-bold text-stone-900 focus:border-red-800 focus:outline-none"
                >
                  {classesList.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.id} — {cls.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-stone-700">
                  {tr('Ngày học', 'Session date')}
                </label>
                <CalendarDatePicker
                  testId="quick-add-date-input"
                  ariaLabel={tr('Ngày học', 'Session date')}
                  value={quickAddDate}
                  onChange={setQuickAddDate}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-stone-700">
                    {tr('Từ giờ', 'From')}
                  </label>
                  <ScrollTimePicker
                    testId="quick-add-start-input"
                    ariaLabel={tr('Từ giờ', 'From')}
                    value={quickAddStartTime}
                    onChange={(nextStart) => {
                      setQuickAddStartTime(nextStart);
                      if (/^\d{2}:\d{2}$/.test(nextStart)) {
                        const dur = computeDurationMinutes(
                          quickAddStartTime || '19:00',
                          quickAddEndTime || '20:00',
                          60
                        );
                        setQuickAddEndTime(shiftTimeByMinutes(nextStart, dur));
                      }
                    }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-stone-700">
                    {tr('Đến giờ', 'To')}
                  </label>
                  <ScrollTimePicker
                    testId="quick-add-end-input"
                    ariaLabel={tr('Đến giờ', 'To')}
                    value={quickAddEndTime}
                    onChange={setQuickAddEndTime}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-stone-700">
                  {tr('Ghi chú (tùy chọn)', 'Note (optional)')}
                </label>
                <input
                  type="text"
                  data-testid="quick-add-note-input"
                  value={quickAddNote}
                  onChange={(e) => setQuickAddNote(e.target.value)}
                  placeholder={tr('VD: Bù ca nghỉ tối thứ 7', 'e.g. Makeup shift')}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 focus:border-red-800 focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-stone-700">
                <input
                  type="checkbox"
                  data-testid="quick-add-notify-checkbox"
                  checked={quickAddNotify}
                  onChange={(e) => setQuickAddNotify(e.target.checked)}
                  className="h-4 w-4 rounded accent-red-800"
                />
                <span>{tr('Thông báo cho học sinh trong lớp', 'Notify students in class')}</span>
              </label>

              {quickAddError && (
                <p role="alert" className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">
                  {quickAddError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-stone-100 pt-2.5">
              <button
                type="button"
                onClick={() => setQuickAddModalOpen(false)}
                className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-bold text-stone-600 hover:bg-stone-50"
              >
                {tr('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                data-testid="quick-add-extra-session-submit-btn"
                disabled={
                  quickAddExtraSessionMutation.isPending ||
                  !quickAddClassCode ||
                  !quickAddDate ||
                  !quickAddStartTime ||
                  !quickAddEndTime
                }
                onClick={() => {
                  const targetClass = classesList.find((c) => c.id === quickAddClassCode);
                  if (!targetClass) return;
                  if (quickAddEndTime <= quickAddStartTime) {
                    setQuickAddError(tr('Giờ kết thúc phải sau giờ bắt đầu.', 'End time must be after start time.'));
                    return;
                  }
                  setQuickAddError('');
                  quickAddExtraSessionMutation.mutate({
                    classItem: targetClass,
                    date: quickAddDate,
                    startTime: quickAddStartTime,
                    endTime: quickAddEndTime,
                    note: quickAddNote.trim(),
                    notifyMembers: quickAddNotify,
                  });
                }}
                className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>
                  {quickAddExtraSessionMutation.isPending
                    ? tr('Đang thêm...', 'Adding...')
                    : tr('Thêm vào lịch', 'Add to schedule')}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
