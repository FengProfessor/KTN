import React, { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Archive,
  CalendarDays,
  Camera,
  Check,
  ClipboardCopy,
  Clock,
  CreditCard,
  ExternalLink,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  MessageSquare,
  FilePlus2,
  CheckCheck,
  Video,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { useUiStore } from '@/stores/useUiStore';
import { useAuthStore, DEMO_USERS } from '@/stores/useAuthStore';
import { getServerNowMs, KtnApiError, ktnApi, resolveMediaUrl } from '@/services/api/ktnApiClient';
import { DEMO_CLASS_SESSIONS, DEMO_HOMEWORKS } from '@/lib/demoData';
import {
  extractRecordingUrlFromText,
  formatRecordingSourceLabel,
  getHoChiMinhCalendarDateString,
  sanitizeMeetingUrl,
} from '@/lib/utils';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { getStudentTuitionBadgeMeta } from '@/features/tuition/tuitionUtils';
import { ClassScheduleModal } from '@/features/classrooms/components/ClassScheduleModal';
import { CalendarDatePicker } from '@/components/ui/CalendarDatePicker';
import { ScrollTimePicker } from '@/components/ui/ScrollTimePicker';
import {
  DEFAULT_WEB_ATTENDANCE_START_DATE,
  computeClassSheetSessionDates,
  countScheduledShiftsOnDate,
  enumerateActiveConfigOccurrences,
  formatVnDateShort,
  getScheduledShiftInfoOnDate,
  getVnNowParts,
  isPastMonthSessionLockedForRole,
  isPreWebPracticeMonth,
  previewAnchorSessionDates,
} from '../utils/scheduleCalendarUtils';
import { buildClassSessionParentReport } from '../utils/btvnReportBuilder';
import { StudentHoverCard } from './StudentHoverCard';
import { SessionCoTeacherModal } from './SessionCoTeacherModal';
import { TeacherCompletionProofModal } from './TeacherCompletionProofModal';
import type {
  KtnClassCloseRequest,
  KtnClassItem,
  KtnClassSession,
  KtnHomework,
  KtnPendingCompletionsResponse,
  KtnTeacherClassSheetResponse,
  KtnTeacherSheetStudent,
  KtnTeachingAssignment,
} from '@/types/ktn.types';

const TeacherTuitionModal = lazyWithRetry(() =>
  import('@/features/tuition/TeacherTuitionModal').then((m) => ({
    default: m.TeacherTuitionModal,
  }))
);
const TeacherParentMeetingsModal = lazyWithRetry(() =>
  import('@/features/parent-meetings/TeacherParentMeetingsModal').then((m) => ({
    default: m.TeacherParentMeetingsModal,
  }))
);

export interface TeacherClassSheetProps {
  classCode: string;
  classItem?: KtnClassItem | null;
  substituteAssignment?: KtnTeachingAssignment | null;
  substituteSessionsForClass?: KtnTeachingAssignment[];
  onSelectSubstituteAssignment?: (assignmentId: string) => void;
  focusSessionNum?: number;
  onOpenAssignPopup: (sessionNum: number, existingSession: KtnClassSession | null) => void;
  onOpenGradingPopup: (payload: {
    homework?: KtnHomework | null;
    unsubmittedContext?: {
      classCode: string;
      sessionNum: number;
      homeworkTitle?: string;
      student: KtnTeacherSheetStudent;
    } | null;
    orderedSiblings?: Array<{
      homework?: KtnHomework | null;
      student: KtnTeacherSheetStudent;
      sessionNum: number;
      homeworkTitle?: string;
    }>;
  }) => void;
  onRequestCourse: (student: KtnTeacherSheetStudent) => void;
  onOpenCreateStudent?: () => void;
  extraStudents?: KtnTeacherSheetStudent[];
}

type AttStatus = 'present' | 'late' | 'absent_excused' | 'absent_unexcused';

function normalizeAttCode(raw?: string | null): AttStatus | null {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'present') return 'present';
  if (s === 'late') return 'late';
  if (s === 'excused' || s === 'absent_excused') return 'absent_excused';
  if (s === 'absent' || s === 'absent_unexcused') return 'absent_unexcused';
  return null;
}

export const TeacherClassSheet: React.FC<TeacherClassSheetProps> = ({
  classCode,
  classItem,
  substituteAssignment,
  substituteSessionsForClass,
  onSelectSubstituteAssignment,
  focusSessionNum,
  onOpenAssignPopup,
  onOpenGradingPopup,
  onRequestCourse,
  onOpenCreateStudent,
  extraStudents,
}) => {
  const isPreknownSubstitute = Boolean(substituteAssignment || classItem?.isSubstituteOnly);
  const { lang, tr } = useI18n();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);
  const user = useAuthStore((s) => s.user);

  const [tuitionModalOpen, setTuitionModalOpen] = useState(false);
  const [focusedTuitionEmail, setFocusedTuitionEmail] = useState<string | null>(null);
  const [parentMeetingModalOpen, setParentMeetingModalOpen] = useState(false);

  const [extraSessions, setExtraSessions] = useState<number[]>([]);
  const [anchorInput, setAnchorInput] = useState<string>('');
  const [anchorDateInput, setAnchorDateInput] = useState<string>('');
  const [newSessionInput, setNewSessionInput] = useState<string>('');
  const [sessionPopoverOpen, setSessionPopoverOpen] = useState(false);
  const [selectedSessionNum, setSelectedSessionNum] = useState<number>(
    focusSessionNum && focusSessionNum >= 1 ? focusSessionNum : 0
  );
  const [showSheetPostponeForm, setShowSheetPostponeForm] = useState(false);
  const [sheetPostponeReason, setSheetPostponeReason] = useState('');
  const [sheetMakeupDate, setSheetMakeupDate] = useState('');
  const [sheetMakeupTime, setSheetMakeupTime] = useState('');
  const [sheetPostponeError, setSheetPostponeError] = useState('');
  const [showEditSessionForm, setShowEditSessionForm] = useState(false);
  const [editSessionDateInput, setEditSessionDateInput] = useState('');
  const [editSessionNumInput, setEditSessionNumInput] = useState('');
  const [editSessionError, setEditSessionError] = useState('');
  const [confirmUnconfirmOpen, setConfirmUnconfirmOpen] = useState(false);
  const [confirmDeleteColumnOpen, setConfirmDeleteColumnOpen] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleModalSubmitting, setScheduleModalSubmitting] = useState(false);
  const [sessionActionModalOpen, setSessionActionModalOpen] = useState(false);
  const [sessionActionDatePickerOpen, setSessionActionDatePickerOpen] = useState(false);
  const [proofModalOpen, setProofModalOpen] = useState(false);
  const [coTeacherModalOpen, setCoTeacherModalOpen] = useState(false);
  const [recordingInputValue, setRecordingInputValue] = useState<string>('');
  const [recordingEditorOpen, setRecordingEditorOpen] = useState<boolean>(false);
  const [recordingPostToChat, setRecordingPostToChat] = useState<boolean>(true);
  const [recordingError, setRecordingError] = useState<string>('');
  const recordingInputRef = useRef<HTMLInputElement | null>(null);
  const pendingRecordingOpenSessionRef = useRef<number | null>(null);
  const sessionPopoverRef = useRef<HTMLDivElement | null>(null);
  const sessionHeaderRefs = useRef<Record<number, HTMLTableCellElement | null>>({});

  // Attendance mini-menu anchored to clicked cell
  const [attMenuState, setAttMenuState] = useState<{
    student: KtnTeacherSheetStudent;
    sessionNum: number;
    anchorRect: { top: number; left: number; right: number; bottom: number };
  } | null>(null);
  const attMenuRef = useRef<HTMLDivElement | null>(null);
  const [attMenuPos, setAttMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  // Student Hover/Tap Card
  const [hoverStudent, setHoverStudent] = useState<{
    student: KtnTeacherSheetStudent;
    anchorRect: { top: number; left: number; right: number; bottom: number };
    pinned?: boolean;
  } | null>(null);
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
      return ktnApi.getTeacherTeachingAssignments();
    },
    enabled: !isPreknownSubstitute,
    staleTime: 30_000,
  });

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

  const openStudentHover = (
    student: KtnTeacherSheetStudent,
    el: HTMLElement,
    options?: { togglePin?: boolean }
  ) => {
    clearHoverTimer();
    const rect = el.getBoundingClientRect();
    const anchorRect = {
      top: rect.top,
      left: rect.left,
      right: rect.right,
      bottom: rect.bottom,
    };
    setHoverStudent((prev) => {
      const prevKey = prev
        ? String(prev.student.email || prev.student.code || '').trim().toLowerCase()
        : '';
      const nextKey = String(student.email || student.code || '').trim().toLowerCase();
      const sameStudent = Boolean(prev && prevKey && prevKey === nextKey);

      if (options?.togglePin) {
        if (sameStudent && prev?.pinned) {
          return null;
        }
        return {
          student,
          anchorRect,
          pinned: true,
        };
      }
      if (prev && prev.pinned && !sameStudent) {
        return prev;
      }
      if (sameStudent && prev) {
        return {
          student,
          anchorRect,
          pinned: Boolean(prev.pinned),
        };
      }
      return {
        student,
        anchorRect,
        pinned: false,
      };
    });
  };

  const scheduleHoverClose = () => {
    clearHoverTimer();
    hoverCloseTimerRef.current = setTimeout(() => {
      setHoverStudent((prev) => (prev && !prev.pinned ? null : prev));
    }, 220);
  };

  const scrolledFocusKeyRef = useRef<string>('');

  useEffect(() => {
    clearHoverTimer();
    setExtraSessions([]);
    setAttMenuState(null);
    setHoverStudent(null);
    setSessionPopoverOpen(false);
    scrolledFocusKeyRef.current = '';
    setNewSessionInput('');
    setSelectedSessionNum(focusSessionNum && focusSessionNum >= 1 ? focusSessionNum : 0);
    setShowSheetPostponeForm(false);
    setSheetPostponeReason('');
    setSheetMakeupDate('');
    setSheetMakeupTime('');
    setSheetPostponeError('');
    setShowEditSessionForm(false);
    setEditSessionError('');
    setConfirmUnconfirmOpen(false);
    setConfirmDeleteColumnOpen(false);
    setSessionActionModalOpen(false);
    setSessionActionDatePickerOpen(false);
    setRecordingInputValue('');
    setRecordingEditorOpen(false);
    setRecordingPostToChat(true);
    setRecordingError('');
    setCloseClassModalOpen(false);
    setCloseClassReason('Đã dạy xong hết khóa');
    setCloseClassError('');
  }, [classCode]);

  const [closeClassModalOpen, setCloseClassModalOpen] = useState(false);
  const [closeClassReason, setCloseClassReason] = useState('Đã dạy xong hết khóa');
  const [closeRequestType, setCloseRequestType] = useState<'close' | 'advance_level'>('close');
  const [closeClassError, setCloseClassError] = useState('');
  const [demoCloseRequestByClass, setDemoCloseRequestByClass] = useState<
    Record<string, KtnClassCloseRequest | null>
  >({});

  useEffect(() => {
    if (focusSessionNum && focusSessionNum >= 1) {
      setSelectedSessionNum(focusSessionNum);
    }
  }, [focusSessionNum]);

  useEffect(() => {
    setShowEditSessionForm(false);
    setEditSessionError('');
    setConfirmUnconfirmOpen(false);
    setConfirmDeleteColumnOpen(false);
  }, [selectedSessionNum]);

  useEffect(() => {
    if (!sessionPopoverOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (sessionPopoverRef.current && !sessionPopoverRef.current.contains(e.target as Node)) {
        setSessionPopoverOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSessionPopoverOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [sessionPopoverOpen]);

  useEffect(() => {
    if (!hoverStudent) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest(
          '[data-testid="student-hover-card"], [data-testid^="sheet-student-cell-"], [data-testid^="sheet-student-name-"]'
        )
      ) {
        return;
      }
      clearHoverTimer();
      setHoverStudent(null);
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [hoverStudent]);

  const subReqSessionDate = substituteAssignment?.sessionDate
    ? String(substituteAssignment.sessionDate).trim().slice(0, 10)
    : '';
  const subReqSessionNum =
    substituteAssignment?.sessionNum && Number(substituteAssignment.sessionNum) >= 1
      ? Math.floor(Number(substituteAssignment.sessionNum))
      : null;

  const sheetQueryKey = useMemo(
    () =>
      [
        'ktn-teacher-class-sheet',
        classCode,
        user?.email,
        isDemoMode,
        subReqSessionDate || null,
        subReqSessionNum,
      ] as const,
    [classCode, user?.email, isDemoMode, subReqSessionDate, subReqSessionNum]
  );

  const sheetQuery = useQuery<KtnTeacherClassSheetResponse>({
    queryKey: sheetQueryKey,
    queryFn: async () => {
      if (isDemoMode) {
        const students: KtnTeacherSheetStudent[] = Object.values(DEMO_USERS)
          .filter(
            (u) =>
              u.role === 'student' &&
              String(u.classCode || '').toUpperCase() === classCode
          )
          .map((u) => ({
            code: u.code || u.id,
            email: u.email,
            name: u.name,
            class_code: u.classCode || classCode,
            has_live_class: Boolean(u.hasLiveClass),
            has_online_courses: Boolean(u.hasOnlineCourses),
            online_courses: u.onlineCourses || [],
            studentCase: (u.studentCase || 'sll_only') as KtnTeacherSheetStudent['studentCase'],
            attendanceRate: 95,
            homeworkRate: 85,
          }));
        const sessions = DEMO_CLASS_SESSIONS.filter(
          (s) => String(s.classCode || '').toUpperCase() === classCode
        );
        const homeworks = DEMO_HOMEWORKS.filter(
          (h) => String(h.class_code || '').toUpperCase() === classCode
        );
        return {
          ok: true,
          classCode,
          classInfo: classItem || null,
          students,
          sessions,
          attendance: [],
          homeworks,
        };
      }
      try {
        return subReqSessionDate || subReqSessionNum
          ? await ktnApi.getTeacherClassSheet(classCode, {
              sessionDate: subReqSessionDate || undefined,
              sessionNum: subReqSessionNum,
            })
          : await ktnApi.getTeacherClassSheet(classCode);
      } catch (err) {
        // Fallback only for unit-test mocks or legacy pre-endpoint backends (never bypass 401/403)
        if (err instanceof KtnApiError && (err.status === 401 || err.status === 403)) {
          throw err;
        }
        const [students, sessions, attRes, homeworks] = await Promise.all([
          ktnApi.getStudents(classCode).catch(() => []),
          ktnApi.getClassSessions(classCode).catch(() => []),
          ktnApi.getAttendance({ classCode }).catch(() => ({ records: [] })),
          ktnApi.getHomeworks(classCode).catch(() => []),
        ]);
        const filteredStudents = (students || []).filter(
          (s) => String(s.class_code || '').toUpperCase() === classCode || (s.enrolledClasses || []).includes(classCode)
        );
        return {
          ok: true,
          classCode,
          classInfo: classItem || null,
          students: filteredStudents,
          sessions: sessions || [],
          attendance: Array.isArray((attRes as { records?: unknown[] }).records)
            ? ((attRes as { records: KtnTeacherClassSheetResponse['attendance'] }).records)
            : [],
          homeworks: homeworks || [],
        };
      }
    },
    enabled: Boolean(classCode) && (Boolean(user) || isDemoMode),
  });

  const isSubstituteOnly = Boolean(
    isPreknownSubstitute ||
      sheetQuery.data?.isSubstituteOnly ||
      sheetQuery.data?.classInfo?.isSubstituteOnly
  );

  const classTuitionQuery = useQuery({
    queryKey: ['ktn-tuition-class', classCode, user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getClassTuition !== 'function') return null;
      return ktnApi.getClassTuition(classCode);
    },
    enabled: Boolean(classCode) && Boolean(user) && !isDemoMode && !isSubstituteOnly,
    staleTime: 60_000,
    retry: false,
  });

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
      !isSubstituteOnly &&
      (Boolean(user) || isDemoMode) &&
      (user?.role === 'teacher' || user?.role === 'admin' || isDemoMode),
    staleTime: 30_000,
    retry: false,
  });

  const [dismissedRejectedCloseIds, setDismissedRejectedCloseIds] = useState<string[]>([]);

  const closeRequestsQuery = useQuery<KtnClassCloseRequest[]>({
    queryKey: ['ktn-teacher-close-requests', classCode, user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        const cur = demoCloseRequestByClass[classCode];
        return cur ? [cur] : [];
      }
      if (typeof ktnApi?.getClassCloseRequests !== 'function') return [];
      try {
        const res = await ktnApi.getClassCloseRequests({ classCode, status: 'all' });
        return Array.isArray(res?.requests) ? res.requests : [];
      } catch {
        return [];
      }
    },
    enabled: Boolean(classCode) && !isSubstituteOnly,
    staleTime: 30_000,
    retry: false,
  });

  const pendingCloseRequest = useMemo(() => {
    if (isDemoMode) {
      const cur = demoCloseRequestByClass[classCode];
      return cur && cur.status === 'pending' ? cur : null;
    }
    return (closeRequestsQuery.data || []).find((r) => r.status === 'pending') || null;
  }, [isDemoMode, demoCloseRequestByClass, classCode, closeRequestsQuery.data]);

  const latestRejectedCloseRequest = useMemo(() => {
    if (pendingCloseRequest) return null;
    const list = (closeRequestsQuery.data || []).filter((r) => r.status === 'rejected');
    if (list.length === 0) return null;
    const sorted = [...list].sort((a, b) =>
      String(b.reviewedAt || b.updatedAt || b.createdAt || '').localeCompare(
        String(a.reviewedAt || a.updatedAt || a.createdAt || '')
      )
    );
    const latest = sorted[0];
    if (!latest || dismissedRejectedCloseIds.includes(latest.id)) return null;
    return latest;
  }, [pendingCloseRequest, closeRequestsQuery.data, dismissedRejectedCloseIds]);

  const requestCloseClassMutation = useMutation({
    mutationFn: async (vars: { reasonText: string; requestType: 'close' | 'advance_level' }) => {
      const { reasonText, requestType } = vars;
      setCloseClassError('');
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 150));
        const req: KtnClassCloseRequest = {
          id: `DEMO_CCLOSE_${classCode}_${Date.now()}`,
          classCode,
          className: effectiveClassInfo?.name || classCode,
          teacherEmail: user?.email || 'teacher@khongtunhi.com',
          teacherName: user?.name || 'Giáo viên',
          currentLesson: Number(effectiveClassInfo?.current_lesson || 0),
          totalLessons: effectiveClassInfo?.total_lessons ?? null,
          studentCount: students.length,
          requestType,
          reason: reasonText.trim() || 'Đã dạy xong hết khóa',
          status: 'pending',
          createdAt: new Date().toISOString(),
        };
        setDemoCloseRequestByClass((prev) => ({ ...prev, [classCode]: req }));
        return { ok: true, request: req };
      }
      return ktnApi.requestCloseClass({
        classCode,
        reason: reasonText.trim() || undefined,
        ...(requestType === 'advance_level' ? { requestType } : {}),
      });
    },
    onSuccess: (_res, vars) => {
      setCloseClassModalOpen(false);
      setCloseClassError('');
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-close-requests'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-class-close-requests'] });
      addToast({
        title:
          vars.requestType === 'advance_level'
            ? tr('Đã gửi đề xuất lên lộ mới', 'Level-up request sent')
            : tr('Đã gửi đề xuất đóng lớp', 'Close request sent'),
        description: tr(
          `Quản lý đã nhận thông báo duyệt lớp ${classCode}.`,
          `Admin was notified to review ${classCode}.`
        ),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      const msg = err.message || tr('Chưa gửi được đề xuất đóng lớp.', 'Could not submit close request.');
      setCloseClassError(msg);
      addToast({
        title: tr('Chưa gửi được đề xuất đóng lớp', 'Could not submit close request'),
        description: msg,
        variant: 'error',
      });
    },
  });

  const cancelCloseRequestMutation = useMutation({
    mutationFn: async (req: KtnClassCloseRequest) => {
      if (isDemoMode) {
        setDemoCloseRequestByClass((prev) => ({ ...prev, [classCode]: null }));
        return { ok: true, request: { ...req, status: 'cancelled' as const } };
      }
      return ktnApi.cancelClassCloseRequest({ requestId: req.id, classCode });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-close-requests'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-class-close-requests'] });
      addToast({
        title: tr(`Đã thu hồi đề xuất đóng lớp ${classCode}`, `Cancelled close request for ${classCode}`),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Chưa thu hồi được đề xuất', 'Could not cancel request'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const classPendingItems = useMemo(() => {
    const raw = Array.isArray(pendingCompletionsQuery.data?.items)
      ? pendingCompletionsQuery.data.items
      : [];
    const upper = String(classCode || '').trim().toUpperCase();
    return raw
      .filter((it) => String(it.classCode || '').trim().toUpperCase() === upper)
      .sort(
        (a, b) =>
          String(a.sessionDate || '').localeCompare(String(b.sessionDate || '')) ||
          (a.sessionNum ?? 0) - (b.sessionNum ?? 0)
      );
  }, [pendingCompletionsQuery.data?.items, classCode]);

  const tuitionRollup = classTuitionQuery.data?.tuition || null;
  const tuitionByEmail = useMemo(() => {
    const map = new Map<string, NonNullable<typeof tuitionRollup>['students'][number]>();
    if (tuitionRollup?.students) {
      for (const s of tuitionRollup.students) {
        map.set(s.email.toLowerCase(), s);
      }
    }
    return map;
  }, [tuitionRollup]);

  useEffect(() => {
    if (searchParams.get('tuition') === '1' && tuitionRollup) {
      setTuitionModalOpen(true);
    }
    if (searchParams.get('meetings') === '1') {
      setParentMeetingModalOpen(true);
    }
  }, [searchParams, tuitionRollup]);

  const classParentMeetingsQuery = useQuery({
    queryKey: ['parent-meetings-class', classCode, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || !classCode || typeof ktnApi?.getClassParentMeetings !== 'function') {
        return null;
      }
      try {
        return await ktnApi.getClassParentMeetings(classCode);
      } catch {
        return null;
      }
    },
    enabled: Boolean(classCode && !isDemoMode && !isSubstituteOnly && Boolean(user)),
    staleTime: 30_000,
    retry: false,
  });
  const classParentMeetingSummary = classParentMeetingsQuery.data?.summary || null;

  const myParentMeetingsQuery = useQuery({
    queryKey: ['parent-meetings-my-classes', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getMyParentMeetings !== 'function') return null;
      try {
        return await ktnApi.getMyParentMeetings();
      } catch {
        return null;
      }
    },
    enabled: Boolean(parentMeetingModalOpen && !isDemoMode && !isSubstituteOnly && Boolean(user)),
    staleTime: 60_000,
    retry: false,
  });

  useLayoutEffect(() => {
    if (!attMenuState) return;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const w = attMenuRef.current?.offsetWidth || 180;
    const h = attMenuRef.current?.offsetHeight || 168;
    const pad = 10;
    let left = attMenuState.anchorRect.left;
    if (left + w > vw - pad) left = Math.max(pad, vw - w - pad);
    let top = attMenuState.anchorRect.bottom + 4;
    if (top + h > vh - pad) top = Math.max(pad, attMenuState.anchorRect.top - h - 4);
    setAttMenuPos((prev) => (prev.top === top && prev.left === left ? prev : { top, left }));
  }, [attMenuState]);

  useEffect(() => {
    if (!attMenuState) return;
    const onDocDown = (e: MouseEvent) => {
      if (attMenuRef.current && !attMenuRef.current.contains(e.target as Node)) {
        setAttMenuState(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAttMenuState(null);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [attMenuState]);

  const sheetData = sheetQuery.data;
  const students = useMemo(() => {
    const base = sheetData?.students || [];
    if (!extraStudents || extraStudents.length === 0) return base;
    const extraForClass = extraStudents.filter(
      (s) => String(s.class_code || '').toUpperCase() === classCode
    );
    if (extraForClass.length === 0) return base;
    const merged = [...extraForClass];
    for (const s of base) {
      if (!merged.some((m) => String(m.email).toLowerCase() === String(s.email).toLowerCase())) {
        merged.push(s);
      }
    }
    return merged;
  }, [sheetData?.students, extraStudents, classCode]);
  const sessions = sheetData?.sessions || [];
  const attendanceList = sheetData?.attendance || [];
  const homeworksList = sheetData?.homeworks || [];
  const effectiveClassInfo = sheetData?.classInfo || classItem;
  const effectiveSubstituteSession = useMemo(() => {
    if (sheetData?.substituteSession) return sheetData.substituteSession;
    if (!substituteAssignment) return null;
    const fallbackNum =
      Number(substituteAssignment.sessionNum) ||
      Number(sessions[0]?.session_num || sessions[0]?.sessionNum) ||
      1;
    return {
      assignmentId: substituteAssignment.id,
      assignmentType: substituteAssignment.assignmentType || 'substitute',
      status: substituteAssignment.status || 'assigned',
      sessionNum: fallbackNum,
      sessionDate: substituteAssignment.sessionDate || '',
      startTime: substituteAssignment.startTime || '',
      endTime: substituteAssignment.endTime || '',
      originalTeacherName: substituteAssignment.originalTeacherName || '',
      meetingUrl: substituteAssignment.meetingUrl || '',
    };
  }, [sheetData?.substituteSession, substituteAssignment, sessions]);
  const syncedCurrentLesson = effectiveClassInfo?.current_lesson;
  const syncedWebStartDate = effectiveClassInfo?.scheduleConfig?.webStartDate || '';
  const syncedWebStartNum = effectiveClassInfo?.scheduleConfig?.webStartSessionNum || null;

  useEffect(() => {
    const startNum = syncedWebStartNum || syncedCurrentLesson;
    setAnchorInput(startNum && startNum >= 1 ? String(startNum) : '1');
    setAnchorDateInput(
      syncedWebStartDate || DEFAULT_WEB_ATTENDANCE_START_DATE
    );
  }, [classCode, syncedCurrentLesson, syncedWebStartNum, syncedWebStartDate]);

  const anchorPreviewItems = useMemo(() => {
    const parsedNum = Math.floor(Number(anchorInput));
    return previewAnchorSessionDates(
      effectiveClassInfo?.scheduleConfig,
      anchorDateInput,
      Number.isInteger(parsedNum) && parsedNum >= 1 ? parsedNum : 1,
      3
    );
  }, [effectiveClassInfo?.scheduleConfig, anchorDateInput, anchorInput]);

  const sessionMap = useMemo(() => {
    const map = new Map<number, KtnClassSession>();
    for (const s of sessions) {
      const n = Number(s.session_num || s.sessionNum);
      if (Number.isInteger(n) && n >= 1) map.set(n, s);
    }
    return map;
  }, [sessions]);

  const sessionNumbers = useMemo(() => {
    if (isSubstituteOnly) {
      const subNum = Number(
        effectiveSubstituteSession?.sessionNum ||
          sessions[0]?.session_num ||
          sessions[0]?.sessionNum ||
          1
      );
      return [Number.isInteger(subNum) && subNum >= 1 ? subNum : 1];
    }
    const nums = new Set<number>(extraSessions);
    for (const s of sessions) {
      const n = Number(s.session_num || s.sessionNum);
      if (Number.isInteger(n) && n >= 1) nums.add(n);
    }
    for (const a of attendanceList) {
      const n = Number(a.session_num || a.lesson_num);
      if (Number.isInteger(n) && n >= 1) nums.add(n);
    }
    for (const h of homeworksList) {
      const ln = Number(h.lesson_num || 0);
      const n = ln >= 100 ? Math.floor(ln / 100) : ln;
      if (Number.isInteger(n) && n >= 1) nums.add(n);
    }
    const anchor = Number(effectiveClassInfo?.current_lesson || 0);
    if (Number.isInteger(anchor) && anchor >= 1) nums.add(anchor);
    if (syncedWebStartNum && Number.isInteger(syncedWebStartNum) && syncedWebStartNum >= 1) {
      nums.add(syncedWebStartNum);
      if (
        syncedWebStartDate &&
        effectiveClassInfo?.scheduleConfig?.status === 'confirmed'
      ) {
        const postponedDbSet = new Set<string>();
        for (const ds of sessions) {
          if (ds.status === 'postponed' && ds.session_date) {
            postponedDbSet.add(String(ds.session_date).slice(0, 10));
          }
        }
        const todayStrNow = getVnNowParts(getServerNowMs()).dateStr;
        const tomorrowDt = new Date(`${todayStrNow}T00:00:00Z`);
        tomorrowDt.setUTCDate(tomorrowDt.getUTCDate() + 1);
        const tomorrowStr = tomorrowDt.toISOString().slice(0, 10);
        if (syncedWebStartDate <= todayStrNow) {
          const occs = enumerateActiveConfigOccurrences(
            effectiveClassInfo.scheduleConfig,
            syncedWebStartDate,
            tomorrowStr,
            postponedDbSet
          );
          const capCount = Math.min(30, occs.length);
          for (let i = 0; i < capCount; i += 1) {
            nums.add(syncedWebStartNum + i);
          }
        }
      }
    }
    for (const p of classPendingItems) {
      if (typeof p.sessionNum === 'number' && Number.isInteger(p.sessionNum) && p.sessionNum >= 1) {
        nums.add(p.sessionNum);
      }
    }
    if (focusSessionNum && Number.isInteger(focusSessionNum) && focusSessionNum >= 1) {
      nums.add(focusSessionNum);
    }
    return Array.from(nums).sort((a, b) => a - b);
  }, [
    isSubstituteOnly,
    effectiveSubstituteSession?.sessionNum,
    extraSessions,
    sessions,
    attendanceList,
    homeworksList,
    effectiveClassInfo?.current_lesson,
    effectiveClassInfo?.scheduleConfig,
    syncedWebStartDate,
    syncedWebStartNum,
    classPendingItems,
    focusSessionNum,
  ]);

  const sessionKey = sessionNumbers.join(',');

  useEffect(() => {
    if (!focusSessionNum || focusSessionNum < 1) return;
    const focusKey = `${classCode}:${focusSessionNum}`;
    if (scrolledFocusKeyRef.current === focusKey) return;
    const el = sessionHeaderRefs.current[focusSessionNum];
    if (el && typeof el.scrollIntoView === 'function') {
      scrolledFocusKeyRef.current = focusKey;
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [classCode, focusSessionNum, sessionKey]);

  // Index attendance note by `${email}|${sNum}`
  const attendanceNoteMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of attendanceList) {
      const em = String(r.student_email || '').trim().toLowerCase();
      const sNum = Number(r.session_num || r.lesson_num || 0);
      const noteText = String(r.note ?? (r as { teacher_note?: string }).teacher_note ?? '').trim();
      if (em && sNum >= 1 && noteText) {
        map.set(`${em}|${sNum}`, noteText);
      }
    }
    return map;
  }, [attendanceList]);

  // Index attendance by `${email}|${sNum}`
  const attendanceMap = useMemo(() => {
    const map = new Map<string, AttStatus>();
    for (const r of attendanceList) {
      const em = String(r.student_email || '').trim().toLowerCase();
      const sNum = Number(r.session_num || r.lesson_num || 0);
      const st = normalizeAttCode(r.status);
      if (em && sNum >= 1 && st) {
        map.set(`${em}|${sNum}`, st);
      }
    }
    return map;
  }, [attendanceList]);

  // Index ALL homeworks by `${email}|${sNum}` (prioritize pending / revision_requested first, then lesson_num asc)
  const homeworkListMap = useMemo(() => {
    const rankStatus = (status?: string | null): number => {
      if (status === 'pending') return 0;
      if (status === 'revision_requested') return 1;
      return 2;
    };
    const map = new Map<string, KtnHomework[]>();
    for (const hw of homeworksList) {
      const em = String(hw.student_email || '').trim().toLowerCase();
      const ln = Number(hw.lesson_num || 0);
      const sNum = ln >= 100 ? Math.floor(ln / 100) : ln;
      if (!em || sNum < 1) continue;
      const key = `${em}|${sNum}`;
      const list = map.get(key) || [];
      list.push(hw);
      map.set(key, list);
    }
    map.forEach((list) => {
      list.sort(
        (a, b) =>
          rankStatus(a.status) - rankStatus(b.status) ||
          Number(a.lesson_num || 0) - Number(b.lesson_num || 0)
      );
    });
    return map;
  }, [homeworksList]);

  const homeworkMap = useMemo(() => {
    const map = new Map<string, KtnHomework>();
    homeworkListMap.forEach((list, key) => {
      if (list.length > 0) map.set(key, list[0]);
    });
    return map;
  }, [homeworkListMap]);

  const remindedAttendanceSessionsRef = useRef<Set<number>>(new Set());
  const vnTodayStr = getVnNowParts(getServerNowMs()).dateStr;

  const sheetSessionDateMap = useMemo(
    () =>
      computeClassSheetSessionDates({
        sessionNumbers,
        dbSessions: sessions,
        pendingItems: classPendingItems,
        scheduleConfig: effectiveClassInfo?.scheduleConfig || null,
        vnToday: vnTodayStr,
      }),
    [sessionNumbers, sessions, classPendingItems, effectiveClassInfo?.scheduleConfig, vnTodayStr]
  );

  const getSessionDateForNum = (sessionNum: number): string => {
    const computed = sheetSessionDateMap.get(sessionNum);
    if (computed) return computed;
    const sObj = sessionMap.get(sessionNum);
    const raw = String(sObj?.session_date || sObj?.sessionDate || '').trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const pendingMatch = classPendingItems.find((it) => it.sessionNum === sessionNum);
    const fromPending = String(pendingMatch?.sessionDate || '').trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(fromPending)) return fromPending;
    return vnTodayStr;
  };

  const handleCopyBtvnReport = async (sNum: number, fallbackDate?: string) => {
    const sObj = sessionMap.get(sNum);
    const reportDate =
      String(sObj?.session_date || sObj?.sessionDate || '').trim().slice(0, 10) ||
      fallbackDate ||
      '';
    const reportText = buildClassSessionParentReport({
      className: effectiveClassInfo?.name || classCode,
      classCode,
      sessionNum: sNum,
      sessionDate: reportDate,
      recordingUrl: sObj?.recording_url || sObj?.recordingUrl || '',
      exercises: sObj?.exercises || [],
      students,
      attendanceByEmail: attendanceMap,
      homeworksByEmailSession: homeworkListMap,
    });
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reportText);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = reportText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      addToast({
        title: tr(`Đã copy báo cáo Buổi ${sNum}`, `Copied Session ${sNum} report`),
        description: tr(
          'Sẵn sàng dán vào nhóm Zalo phụ huynh.',
          'Ready to paste into parent group.'
        ),
        variant: 'success',
      });
    } else {
      addToast({
        title: tr('Không thể tự động copy báo cáo', 'Could not copy report automatically'),
        description: tr('Vui lòng kiểm tra quyền clipboard của trình duyệt.', 'Please check browser clipboard permissions.'),
        variant: 'error',
      });
    }
  };

  const saveSingleAttMutation = useMutation({
    mutationFn: async (vars: {
      student: KtnTeacherSheetStudent;
      sessionNum: number;
      status: AttStatus;
    }) => {
      const sessionDate = getSessionDateForNum(vars.sessionNum);
      if (isDemoMode) {
        return {
          ok: true,
          classCode,
          sessionNum: vars.sessionNum,
          records: [
            {
              class_code: classCode,
              student_email: vars.student.email,
              student_name: vars.student.name,
              session_num: vars.sessionNum,
              date: sessionDate,
              status: vars.status,
            },
          ],
        };
      }
      const existingNote = attendanceNoteMap.get(`${vars.student.email.trim().toLowerCase()}|${vars.sessionNum}`) || undefined;
      return ktnApi.saveAttendance({
        classCode,
        sessionNum: vars.sessionNum,
        date: sessionDate,
        records: [
          {
            studentEmail: vars.student.email,
            studentName: vars.student.name,
            status: vars.status,
            ...(existingNote !== undefined ? { note: existingNote } : {}),
          },
        ],
      });
    },
    onMutate: async (vars) => {
      const qKey = sheetQueryKey;
      await queryClient.cancelQueries({ queryKey: qKey });
      const prev = queryClient.getQueryData<KtnTeacherClassSheetResponse>(qKey);
      const sessionDate = getSessionDateForNum(vars.sessionNum);
      if (prev) {
        const emLower = vars.student.email.trim().toLowerCase();
        const existingRec = prev.attendance.find(
          (r) =>
            String(r.student_email || '').trim().toLowerCase() === emLower &&
            Number(r.session_num || r.lesson_num) === vars.sessionNum
        );
        const existingNote =
          existingRec?.note !== undefined
            ? existingRec.note
            : attendanceNoteMap.get(`${emLower}|${vars.sessionNum}`);
        const filtered = prev.attendance.filter(
          (r) =>
            !(
              String(r.student_email || '').trim().toLowerCase() === emLower &&
              Number(r.session_num || r.lesson_num) === vars.sessionNum
            )
        );
        const nextAttendance = [
          ...filtered,
          {
            class_code: classCode,
            student_email: vars.student.email,
            student_name: vars.student.name,
            session_num: vars.sessionNum,
            lesson_num: vars.sessionNum,
            date: sessionDate,
            status: vars.status,
            ...(existingNote !== undefined ? { note: existingNote } : {}),
          },
        ];
        const nextStudents = prev.students.map((stu) => {
          if (String(stu.email || '').trim().toLowerCase() !== emLower) return stu;
          const myRecs = nextAttendance.filter(
            (r) => String(r.student_email || '').trim().toLowerCase() === emLower
          );
          const presentCnt = myRecs.filter((r) => r.status === 'present' || r.status === 'late').length;
          return {
            ...stu,
            attendanceRate: myRecs.length > 0 ? Math.round((presentCnt / myRecs.length) * 100) : stu.attendanceRate,
          };
        });
        queryClient.setQueryData<KtnTeacherClassSheetResponse>(qKey, {
          ...prev,
          students: nextStudents,
          attendance: nextAttendance,
        });
      }
      return { prev, qKey };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev && ctx?.qKey) {
        queryClient.setQueryData(ctx.qKey, ctx.prev);
      }
      addToast({
        title: tr('Không lưu được điểm danh', 'Could not save attendance'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
    onSuccess: (_data, vars) => {
      const sObj = sessionMap.get(vars.sessionNum);
      const isScheduledNotTaught =
        sObj?.status !== 'taught' && sObj?.status !== 'postponed';
      const shouldRemindPayroll =
        isScheduledNotTaught && !remindedAttendanceSessionsRef.current.has(vars.sessionNum);
      if (shouldRemindPayroll) {
        remindedAttendanceSessionsRef.current.add(vars.sessionNum);
      }
      if (vars.status === 'absent_unexcused' || vars.status === 'late') {
        addToast({
          title: tr('Đã lưu & gửi thông báo', 'Saved & notified student'),
          description: shouldRemindPayroll
            ? `${vars.student.name} · ${tr(
                'Nhớ xác nhận "Đã dạy" + ảnh minh chứng để tính công buổi này.',
                'Remember to confirm "Taught" + proof photo to count payroll.'
              )}`
            : `${vars.student.name}`,
          variant: 'success',
        });
      } else if (shouldRemindPayroll) {
        addToast({
          title: tr(
            `Đã lưu điểm danh Buổi ${vars.sessionNum}`,
            `Saved attendance for Session ${vars.sessionNum}`
          ),
          description: tr(
            `Nhớ bấm Buổi ${vars.sessionNum} → "Đã dạy" + ảnh minh chứng để tính công buổi này.`,
            `Remember to tap Session ${vars.sessionNum} → "Taught" + proof photo to count payroll.`
          ),
          variant: 'warning',
        });
      }
    },
    onSettled: () => {
      if (!isDemoMode) {
        void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      }
    },
  });

  const [mobileQuickAttOpen, setMobileQuickAttOpen] = useState(false);
  const [mobileQuickSessionNum, setMobileQuickSessionNum] = useState<number | null>(null);
  const [allPresentUndoSnapshot, setAllPresentUndoSnapshot] = useState<{
    sessionNum: number;
    prevRecords: Array<{ studentEmail: string; studentName: string; status: AttStatus; note?: string }>;
    prevQueryData?: KtnTeacherClassSheetResponse;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  const markAllPresentMutation = useMutation({
    mutationFn: async (vars: {
      sessionNum: number;
      prevStatuses: Map<string, AttStatus>;
      preserveExceptions: boolean;
    }) => {
      const { sessionNum, prevStatuses, preserveExceptions } = vars;
      const sessionDate = getSessionDateForNum(sessionNum);
      if (isDemoMode) {
        return { ok: true };
      }
      return ktnApi.saveAttendance({
        classCode,
        sessionNum,
        date: sessionDate,
        records: students.map((s) => {
          const emLower = s.email.trim().toLowerCase();
          const existingSt = prevStatuses.get(emLower);
          const preservedStatus: AttStatus =
            preserveExceptions && existingSt && existingSt !== 'present'
              ? existingSt
              : 'present';
          const existingNote = attendanceNoteMap.get(`${emLower}|${sessionNum}`) || undefined;
          return {
            studentEmail: s.email,
            studentName: s.name,
            status: preservedStatus,
            ...(existingNote !== undefined ? { note: existingNote } : {}),
          };
        }),
      });
    },
    onMutate: async ({ sessionNum, prevStatuses, preserveExceptions }) => {
      const qKey = sheetQueryKey;
      await queryClient.cancelQueries({ queryKey: qKey });
      const prev = queryClient.getQueryData<KtnTeacherClassSheetResponse>(qKey);
      const sessionDate = getSessionDateForNum(sessionNum);

      const prevRecordsSnapshot: Array<{
        studentEmail: string;
        studentName: string;
        status: AttStatus;
        note?: string;
      }> = [];
      for (const s of students) {
        const emLower = s.email.trim().toLowerCase();
        const st = prevStatuses.get(emLower);
        if (st) {
          prevRecordsSnapshot.push({
            studentEmail: s.email,
            studentName: s.name,
            status: st,
            note: attendanceNoteMap.get(`${emLower}|${sessionNum}`) || undefined,
          });
        }
      }

      if (prev) {
        const rest = prev.attendance.filter(
          (r) => Number(r.session_num || r.lesson_num) !== sessionNum
        );
        const mergedSessionRows = students.map((s) => {
          const emLower = s.email.trim().toLowerCase();
          const existingSt = prevStatuses.get(emLower);
          const preservedStatus: AttStatus =
            preserveExceptions && existingSt && existingSt !== 'present'
              ? existingSt
              : 'present';
          return {
            class_code: classCode,
            student_email: s.email,
            student_name: s.name,
            session_num: sessionNum,
            lesson_num: sessionNum,
            date: sessionDate,
            status: preservedStatus,
          };
        });
        const nextAttendance = [...rest, ...mergedSessionRows];
        const nextStudents = prev.students.map((stu) => {
          const emLower = String(stu.email || '').trim().toLowerCase();
          const myRecs = nextAttendance.filter(
            (r) => String(r.student_email || '').trim().toLowerCase() === emLower
          );
          const presentCnt = myRecs.filter((r) => r.status === 'present' || r.status === 'late').length;
          return {
            ...stu,
            attendanceRate: myRecs.length > 0 ? Math.round((presentCnt / myRecs.length) * 100) : stu.attendanceRate,
          };
        });
        queryClient.setQueryData<KtnTeacherClassSheetResponse>(qKey, {
          ...prev,
          students: nextStudents,
          attendance: nextAttendance,
        });
      }
      setAllPresentUndoSnapshot({
        sessionNum,
        prevRecords: prevRecordsSnapshot,
        prevQueryData: prev,
      });
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = window.setTimeout(() => {
        setAllPresentUndoSnapshot(null);
      }, 6000);
      return { prev, qKey };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev && ctx?.qKey) queryClient.setQueryData(ctx.qKey, ctx.prev);
      setAllPresentUndoSnapshot(null);
      addToast({
        title: tr('Lưu điểm danh thất bại', 'Attendance save failed'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
    onSuccess: (_res, { sessionNum: sNum, prevStatuses, preserveExceptions }) => {
      const sObj = sessionMap.get(sNum);
      const isScheduledNotTaught =
        sObj?.status !== 'taught' && sObj?.status !== 'postponed';
      if (isScheduledNotTaught) {
        remindedAttendanceSessionsRef.current.add(sNum);
      }
      const preservedExceptions = preserveExceptions
        ? Array.from(prevStatuses.values()).filter((st) => st !== 'present').length
        : 0;
      addToast({
        title:
          preservedExceptions > 0
            ? tr(
                `Đã điền Có mặt các ô trống · Giữ nguyên ${preservedExceptions} HS vắng/muộn (Buổi ${sNum})`,
                `Filled remaining students Present · Preserved ${preservedExceptions} exceptions`
              )
            : tr(`Cả lớp có mặt · Buổi ${sNum}`, `All Present · Session ${sNum}`),
        description: isScheduledNotTaught
          ? tr(
              `Nhớ bấm Buổi ${sNum} → "Đã dạy" + ảnh minh chứng để tính công buổi này.`,
              `Remember to tap Session ${sNum} → "Taught" + proof photo to count payroll.`
            )
          : undefined,
        variant: 'success',
      });
    },
    onSettled: () => {
      if (!isDemoMode) {
        void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      }
    },
  });

  const handleTriggerMarkAllPresent = (sNum: number) => {
    const prevStatuses = new Map<string, AttStatus>();
    for (const s of students) {
      const emLower = s.email.trim().toLowerCase();
      const st = attendanceMap.get(`${emLower}|${sNum}`);
      if (st) prevStatuses.set(emLower, st);
    }
    const unmarkedCount = students.filter(
      (s) => !prevStatuses.has(s.email.trim().toLowerCase())
    ).length;
    markAllPresentMutation.mutate({
      sessionNum: sNum,
      prevStatuses,
      preserveExceptions: unmarkedCount > 0,
    });
  };

  const handleUndoMarkAllPresent = async () => {
    if (!allPresentUndoSnapshot) return;
    const snap = allPresentUndoSnapshot;
    setAllPresentUndoSnapshot(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    const qKey = sheetQueryKey;
    if (snap.prevQueryData) {
      queryClient.setQueryData(qKey, snap.prevQueryData);
    }
    if (!isDemoMode && snap.prevRecords.length > 0) {
      try {
        await ktnApi.saveAttendance({
          classCode,
          sessionNum: snap.sessionNum,
          date: getSessionDateForNum(snap.sessionNum),
          records: snap.prevRecords,
        });
      } catch {
        // query invalidation below reconciles state
      }
      void queryClient.invalidateQueries({ queryKey: qKey });
    }
    addToast({
      title: tr(`Đã hoàn tác điểm danh nhanh Buổi ${snap.sessionNum}`, `Undid quick attendance for Session ${snap.sessionNum}`),
      variant: 'default',
    });
  };

  const handleSetCurrentLesson = async () => {
    const num = Math.floor(Number(anchorInput));
    if (!Number.isInteger(num) || num < 1) return;
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(anchorDateInput.trim())
      ? anchorDateInput.trim()
      : getHoChiMinhCalendarDateString(getServerNowMs());
    if (!sessionNumbers.includes(num)) {
      setExtraSessions((prev) => [...prev, num]);
    }
    try {
      if (!isDemoMode) {
        await ktnApi.recordTeacherSessionAction({
          classCode,
          sessionNum: num,
          action: 'set_web_start_anchor',
          webStartDate: cleanDate,
        });
        await queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
        await queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
        await queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
        await queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet', classCode] });
        await queryClient.invalidateQueries({ queryKey: ['ktn-class-sessions'] });
        await queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
        await queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
        await queryClient.invalidateQueries({ queryKey: ['ktn-admin-teaching-assignments'] });
        await queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
        await queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      }
      setSessionPopoverOpen(false);
      addToast({
        title: tr(
          `Đã đặt mốc nhận web: Buổi ${num} (${formatVnDateShort(cleanDate)})`,
          `Set web start: Session ${num} (${formatVnDateShort(cleanDate)})`
        ),
        variant: 'success',
      });
    } catch (err) {
      addToast({
        title: tr('Không đặt được mốc nhận web', 'Could not update web start anchor'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const sessionCompletionMutation = useMutation({
    mutationFn: async (vars: {
      action: 'taught' | 'postponed';
      sessionNum: number;
      sessionDate: string;
      startTime?: string;
      postponeReason?: string;
      makeupDate?: string;
      makeupTime?: string;
      proofImageUrl?: string;
      recordingUrl?: string;
      allowOverwriteDate?: boolean;
      confirmAdditionalShift?: boolean;
      source?: 'sheet' | 'calendar_or_banner';
    }) => {
      if (isDemoMode) {
        return {
          ok: true,
          classCode,
          action: vars.action,
          sessionNum: vars.sessionNum,
          currentLesson: vars.action === 'taught' ? vars.sessionNum + 1 : vars.sessionNum,
        };
      }
      if (isSubstituteOnly && effectiveSubstituteSession?.assignmentId && vars.action === 'taught') {
        const res = await ktnApi.completeTeachingAssignment({
          assignmentId: effectiveSubstituteSession.assignmentId,
          proofImageUrl: vars.proofImageUrl,
          recordingUrl: vars.recordingUrl,
        });
        return {
          ok: Boolean(res?.ok),
          classCode,
          action: vars.action,
          sessionNum: vars.sessionNum,
          currentLesson: vars.sessionNum + 1,
        };
      }
      return ktnApi.recordTeacherSessionAction({
        classCode,
        sessionNum: vars.sessionNum,
        action: vars.action,
        sessionDate: vars.sessionDate,
        ...(vars.startTime ? { startTime: vars.startTime } : {}),
        allowOverwriteDate: vars.allowOverwriteDate,
        confirmAdditionalShift: vars.confirmAdditionalShift,
        source: vars.source,
        postponeReason: vars.postponeReason,
        makeupDate: vars.makeupDate,
        makeupTime: vars.makeupTime,
        proofImageUrl: vars.proofImageUrl,
        recordingUrl: vars.recordingUrl,
      });
    },
    onSuccess: (_res, vars) => {
      setProofModalOpen(false);
      setSessionActionModalOpen(false);
      setShowSheetPostponeForm(false);
      setSheetPostponeReason('');
      setSheetMakeupDate('');
      setSheetMakeupTime('');
      setSheetPostponeError('');
      if (vars.action === 'taught') {
        addToast({
          title: tr(
            `Đã chấm công Buổi ${vars.sessionNum} (${formatVnDateShort(vars.sessionDate)})`,
            `Marked Session ${vars.sessionNum} taught (${formatVnDateShort(vars.sessionDate)})`
          ),
          variant: 'success',
        });
      } else {
        addToast({
          title: tr(
            `Đã hoãn ngày ${formatVnDateShort(vars.sessionDate)} · Giữ Buổi ${vars.sessionNum} cho buổi học kế tiếp`,
            `Postponed ${formatVnDateShort(vars.sessionDate)} · Kept Session ${vars.sessionNum} for next class`
          ),
          variant: 'success',
        });
      }
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet', classCode] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-class-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
      void queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      void queryClient.invalidateQueries({ queryKey: ['parent-meetings-class', classCode] });
      void queryClient.invalidateQueries({ queryKey: ['parent-meetings-my-classes'] });
    },
    onError: (err) => {
      addToast({
        title: tr('Không lưu được trạng thái buổi dạy', 'Could not update session status'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const sessionManageMutation = useMutation({
    mutationFn: async (vars: {
      action: 'update_session' | 'unconfirm' | 'delete_session' | 'compact_postponed';
      sessionNum: number;
      sessionDate?: string;
      startTime?: string;
      newSessionNum?: number;
    }) => {
      if (isDemoMode) {
        return {
          ok: true,
          classCode,
          action: vars.action,
          sessionNum: vars.newSessionNum || vars.sessionNum,
        };
      }
      return ktnApi.recordTeacherSessionAction({
        classCode,
        sessionNum: vars.sessionNum,
        action: vars.action,
        sessionDate: vars.sessionDate,
        ...(vars.startTime ? { startTime: vars.startTime } : {}),
        newSessionNum: vars.newSessionNum,
      });
    },
    onSuccess: (res, vars) => {
      setShowEditSessionForm(false);
      setEditSessionError('');
      setConfirmUnconfirmOpen(false);
      setConfirmDeleteColumnOpen(false);
      if (vars.action === 'delete_session') {
        setExtraSessions((prev) => prev.filter((n) => n !== vars.sessionNum));
        setSessionActionModalOpen(false);
        if (selectedSessionNum === vars.sessionNum) {
          setSelectedSessionNum(0);
        }
        addToast({
          title: tr(`Đã xóa cột Buổi ${vars.sessionNum}`, `Deleted Session ${vars.sessionNum}`),
          variant: 'success',
        });
      } else if (vars.action === 'unconfirm') {
        addToast({
          title: tr(
            `Đã hủy chấm công Buổi ${vars.sessionNum} (giữ nguyên điểm danh & BTVN)`,
            `Unconfirmed Session ${vars.sessionNum}`
          ),
          variant: 'success',
        });
      } else if (vars.action === 'update_session') {
        const nextNum = res?.sessionNum || vars.newSessionNum || vars.sessionNum;
        if (nextNum !== vars.sessionNum) {
          setExtraSessions((prev) => prev.filter((n) => n !== vars.sessionNum));
          setSelectedSessionNum(nextNum);
        }
        addToast({
          title: tr(
            `Đã cập nhật Buổi ${nextNum}${vars.sessionDate ? ` (${formatVnDateShort(vars.sessionDate)})` : ''}`,
            `Updated Session ${nextNum}`
          ),
          variant: 'success',
        });
      } else if (vars.action === 'compact_postponed') {
        setSessionActionModalOpen(false);
        addToast({
          title: tr(
            `Đã dồn lại số buổi kế tiếp về Buổi ${vars.sessionNum}`,
            `Compacted subsequent sessions starting at Session ${vars.sessionNum}`
          ),
          variant: 'success',
        });
      }
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet', classCode] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-class-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : tr('Thao tác thất bại.', 'Action failed.');
      setEditSessionError(msg);
      addToast({
        title: tr('Không thực hiện được', 'Action failed'),
        description: msg,
        variant: 'error',
      });
    },
  });

  const replacePracticeAndMoveMutation = useMutation({
    mutationFn: async (vars: {
      conflictSessionNum: number;
      sourceSessionNum: number;
      targetDate: string;
    }) => {
      if (isDemoMode) {
        return {
          ok: true,
          sessionNum: vars.conflictSessionNum,
          targetDate: vars.targetDate,
        };
      }
      await ktnApi.recordTeacherSessionAction({
        classCode,
        sessionNum: vars.conflictSessionNum,
        action: 'delete_session',
      });
      await ktnApi.recordTeacherSessionAction({
        classCode,
        sessionNum: vars.sourceSessionNum,
        action: 'update_session',
        sessionDate: vars.targetDate,
        newSessionNum: vars.conflictSessionNum,
      });
      return {
        ok: true,
        sessionNum: vars.conflictSessionNum,
        targetDate: vars.targetDate,
      };
    },
    onSuccess: (res, vars) => {
      setShowEditSessionForm(false);
      setEditSessionError('');
      setConfirmUnconfirmOpen(false);
      setConfirmDeleteColumnOpen(false);
      setExtraSessions((prev) =>
        prev.filter((n) => n !== vars.sourceSessionNum && n !== vars.conflictSessionNum)
      );
      setSelectedSessionNum(res.sessionNum);
      addToast({
        title: tr(
          `Đã dọn buổi cũ và đổi sang Buổi ${res.sessionNum} (${formatVnDateShort(vars.targetDate)})`,
          `Cleared old session and moved to Session ${res.sessionNum}`
        ),
        variant: 'success',
      });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet', classCode] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-class-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : tr('Chưa xử lý được buổi trùng.', 'Could not resolve conflict.');
      setEditSessionError(msg);
      addToast({
        title: tr('Không thực hiện được', 'Action failed'),
        description: msg,
        variant: 'error',
      });
    },
  });

  const currentLessonNum = Number(syncedCurrentLesson || 0);
  const nextSessionNum =
    sessionNumbers.length > 0
      ? sessionNumbers[sessionNumbers.length - 1] + 1
      : currentLessonNum >= 1
      ? currentLessonNum
      : 1;

  const activeSessionNum = useMemo(() => {
    if (selectedSessionNum >= 1) return selectedSessionNum;
    if (focusSessionNum && focusSessionNum >= 1) return focusSessionNum;
    const firstValidPending = classPendingItems.find((it) => it.sessionNum && it.sessionNum >= 1);
    if (firstValidPending?.sessionNum) {
      return firstValidPending.sessionNum;
    }
    if (currentLessonNum >= 1) return currentLessonNum;
    if (sessionNumbers.length > 0) return sessionNumbers[sessionNumbers.length - 1];
    return 0;
  }, [selectedSessionNum, focusSessionNum, classPendingItems, currentLessonNum, sessionNumbers]);

  const activeSessionObj = activeSessionNum >= 1 ? sessionMap.get(activeSessionNum) || null : null;
  const activeRecordingUrl = sanitizeMeetingUrl(
    activeSessionObj?.recording_url || activeSessionObj?.recordingUrl || ''
  );

  const previousRecordingMatch = useMemo(() => {
    const sorted = [...sessions]
      .filter((s) => {
        const n = Number(s.session_num || s.sessionNum || 0);
        const url = sanitizeMeetingUrl(s.recording_url || s.recordingUrl || '');
        return n >= 1 && n !== activeSessionNum && Boolean(url);
      })
      .sort(
        (a, b) =>
          Number(b.session_num || b.sessionNum || 0) -
          Number(a.session_num || a.sessionNum || 0)
      );
    if (sorted.length === 0) return null;
    const latest = sorted[0];
    const url = sanitizeMeetingUrl(latest.recording_url || latest.recordingUrl || '');
    const sessionNum = Number(latest.session_num || latest.sessionNum || 1);
    return {
      sessionNum,
      url,
      isDriveFolder: /drive\.google\.com\/drive\/folders\//i.test(url),
    };
  }, [sessions, activeSessionNum]);

  useEffect(() => {
    setRecordingInputValue(activeRecordingUrl);
    if (pendingRecordingOpenSessionRef.current === activeSessionNum) {
      pendingRecordingOpenSessionRef.current = null;
      setRecordingEditorOpen(true);
    } else {
      setRecordingEditorOpen(false);
    }
    setRecordingPostToChat(!activeRecordingUrl);
    setRecordingError('');
  }, [activeSessionNum, activeRecordingUrl]);

  const saveRecordingMutation = useMutation({
    mutationFn: async (vars: {
      sessionNum: number;
      sessionDate: string;
      title: string;
      recordingUrl: string;
      postToChat: boolean;
    }) => {
      if (isDemoMode) {
        return {
          id: `${classCode}-B${vars.sessionNum}`,
          classCode,
          session_num: vars.sessionNum,
          sessionNum: vars.sessionNum,
          session_title: vars.title,
          title: vars.title,
          session_date: vars.sessionDate,
          recording_url: vars.recordingUrl,
          recordingUrl: vars.recordingUrl,
          exercises: activeSessionObj?.exercises || [],
        } as KtnClassSession;
      }
      return ktnApi.saveClassSession({
        classCode,
        sessionNum: vars.sessionNum,
        title: vars.title,
        sessionDate: vars.sessionDate,
        recordingUrl: vars.recordingUrl,
        postToClassChat: vars.postToChat,
        postRecordingToChat: vars.postToChat,
        mode: 'upsert',
        exercises: [],
      });
    },
    onSuccess: (savedSession, vars) => {
      setRecordingEditorOpen(false);
      setRecordingError('');
      queryClient.setQueryData<KtnTeacherClassSheetResponse>(
        sheetQueryKey,
        (prev) => {
          if (!prev) return prev;
          const prevList = prev.sessions || [];
          const idx = prevList.findIndex(
            (s) => Number(s.session_num || s.sessionNum) === vars.sessionNum
          );
          const nextItem: KtnClassSession = {
            ...(idx >= 0 ? prevList[idx] : {}),
            ...(savedSession || {}),
            classCode,
            session_num: vars.sessionNum,
            sessionNum: vars.sessionNum,
            recording_url: vars.recordingUrl,
            recordingUrl: vars.recordingUrl,
          };
          const nextSessions =
            idx >= 0
              ? prevList.map((item, i) => (i === idx ? nextItem : item))
              : [...prevList, nextItem];
          return { ...prev, sessions: nextSessions };
        }
      );
      if (!isDemoMode) {
        void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet', classCode] });
        void queryClient.invalidateQueries({ queryKey: ['ktn-class-sessions'] });
        void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
        void queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
        void queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      }
      addToast({
        title: vars.recordingUrl
          ? tr(
              `Đã lưu video xem lại Buổi ${vars.sessionNum}`,
              `Saved replay video for Session ${vars.sessionNum}`
            )
          : tr(
              `Đã gỡ video xem lại Buổi ${vars.sessionNum}`,
              `Removed replay video for Session ${vars.sessionNum}`
            ),
        variant: 'success',
      });
    },
    onError: (err) => {
      const msg =
        err instanceof Error
          ? err.message
          : tr('Chưa lưu được link video xem lại.', 'Could not save replay link.');
      setRecordingError(msg);
    },
  });

  const sessionActionModalBusy =
    sessionCompletionMutation.isPending ||
    sessionManageMutation.isPending ||
    saveRecordingMutation.isPending;

  useEffect(() => {
    if (!sessionActionModalOpen) {
      setSessionActionDatePickerOpen(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sessionActionDatePickerOpen && !sessionActionModalBusy) {
        setSessionActionModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sessionActionModalOpen, sessionActionDatePickerOpen, sessionActionModalBusy]);

  useEffect(() => {
    if (!closeClassModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !requestCloseClassMutation.isPending) {
        setCloseClassModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeClassModalOpen, requestCloseClassMutation.isPending]);

  const handleSaveRecording = () => {
    if (activeSessionNum < 1) return;
    const raw = recordingInputValue.trim();
    const res = extractRecordingUrlFromText(raw, lang === 'en' ? 'en' : 'vi');
    if (raw && res.error) {
      setRecordingError(res.error);
      return;
    }
    setRecordingError('');
    saveRecordingMutation.mutate({
      sessionNum: activeSessionNum,
      sessionDate: resolvedSessionDate,
      title:
        activeSessionObj?.title ||
        activeSessionObj?.session_title ||
        `Buổi ${activeSessionNum}`,
      recordingUrl: res.url,
      postToChat: Boolean(res.url && recordingPostToChat),
    });
  };
  const activePendingMatch =
    activeSessionNum >= 1
      ? classPendingItems.find((it) => it.sessionNum === activeSessionNum) || null
      : null;

  const activePostponedOriginalDate = useMemo(() => {
    if (activeSessionObj?.status !== 'postponed') return '';
    const raw = String(activeSessionObj?.session_date || activeSessionObj?.sessionDate || '').trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
  }, [activeSessionObj]);

  const resolvedSessionDate = useMemo(() => {
    const fromComputed = activeSessionNum >= 1 ? sheetSessionDateMap.get(activeSessionNum) || '' : '';
    if (activeSessionObj?.status === 'postponed' && /^\d{4}-\d{2}-\d{2}$/.test(fromComputed)) {
      return fromComputed;
    }
    const fromDb = String(
      activeSessionObj?.session_date || activeSessionObj?.sessionDate || ''
    )
      .trim()
      .slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(fromDb)) return fromDb;
    const rawTaught = activeSessionObj?.taught_at || activeSessionObj?.taughtAt || '';
    if (rawTaught) {
      const ms = Date.parse(String(rawTaught));
      if (Number.isFinite(ms)) return getVnNowParts(ms).dateStr;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(fromComputed)) return fromComputed;
    const fromPending = String(activePendingMatch?.sessionDate || '').trim().slice(0, 10);
    if (fromPending) return fromPending;
    return vnTodayStr;
  }, [activeSessionObj, activeSessionNum, sheetSessionDateMap, activePendingMatch, vnTodayStr]);

  const isActiveRolledAfterPostpone = useMemo(() => {
    return (
      activeSessionObj?.status === 'postponed' &&
      Boolean(activePostponedOriginalDate && resolvedSessionDate && resolvedSessionDate > activePostponedOriginalDate)
    );
  }, [activeSessionObj?.status, activePostponedOriginalDate, resolvedSessionDate]);

  const activeLegacyPostponedHasLaterSessions = useMemo(() => {
    if (activeSessionObj?.status !== 'postponed' || activeSessionNum < 1) {
      return false;
    }
    return sessions.some((s) => {
      const n = Number(s.session_num || s.sessionNum || 0);
      return n > activeSessionNum && s.status !== 'postponed';
    });
  }, [activeSessionObj?.status, activeSessionNum, sessions]);

  const classCoTeachers = useMemo(() => {
    const all = [
      ...(teachingAssignmentsQuery.data?.outgoing || []),
      ...(teachingAssignmentsQuery.data?.incoming || []),
    ];
    const seen = new Set<string>();
    const list: KtnTeachingAssignment[] = [];
    for (const a of all) {
      if (!a || (a.assignmentType !== 'native_teacher' && a.assignmentType !== 'assistant')) continue;
      if (a.status === 'cancelled') continue;
      if (String(a.classCode || '').trim().toUpperCase() !== String(classCode || '').trim().toUpperCase()) continue;
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      list.push(a);
    }
    return list;
  }, [teachingAssignmentsQuery.data, classCode]);

  const activeSessionCoTeachers = useMemo(() => {
    return classCoTeachers.filter((a) => {
      if (resolvedSessionDate && a.sessionDate) {
        return a.sessionDate === resolvedSessionDate;
      }
      return activeSessionNum >= 1 && a.sessionNum === activeSessionNum;
    });
  }, [classCoTeachers, activeSessionNum, resolvedSessionDate]);

  const activeColumnHasStudentData = useMemo(() => {
    if (activeSessionNum < 1) return false;
    const hasAtt = attendanceList.some(
      (r) => Number(r.session_num || r.lesson_num || 0) === activeSessionNum
    );
    if (hasAtt) return true;
    return homeworksList.some((hw) => {
      const ln = Number(hw.lesson_num || 0);
      const sNum = ln >= 100 ? Math.floor(ln / 100) : ln;
      return sNum === activeSessionNum;
    });
  }, [activeSessionNum, attendanceList, homeworksList]);

  const activeTargetDateYmd = useMemo(() => {
    if (isActiveRolledAfterPostpone && resolvedSessionDate) {
      return resolvedSessionDate;
    }
    return String(
      activeSessionObj?.session_date || activeSessionObj?.sessionDate || resolvedSessionDate || ''
    )
      .trim()
      .slice(0, 10);
  }, [isActiveRolledAfterPostpone, activeSessionObj?.session_date, activeSessionObj?.sessionDate, resolvedSessionDate]);

  const isActiveSessionPastMonth = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(activeTargetDateYmd)) return false;
    return activeTargetDateYmd.slice(0, 7) < vnTodayStr.slice(0, 7);
  }, [activeTargetDateYmd, vnTodayStr]);

  const isActiveSessionPracticeMonth = useMemo(() => {
    return isPreWebPracticeMonth(activeTargetDateYmd);
  }, [activeTargetDateYmd]);

  const isActiveSessionPastMonthLocked = useMemo(() => {
    return isPastMonthSessionLockedForRole({
      sessionDate: activeTargetDateYmd,
      vnTodayStr,
      role: user?.role,
      action: 'cleanup_or_edit',
    });
  }, [activeTargetDateYmd, vnTodayStr, user?.role]);

  const isActiveSessionConfirmLocked = useMemo(() => {
    return isPastMonthSessionLockedForRole({
      sessionDate: activeTargetDateYmd,
      vnTodayStr,
      role: user?.role,
      action: 'confirm_new',
    });
  }, [activeTargetDateYmd, vnTodayStr, user?.role]);

  const openOrAddSessionColumn = (targetNum: number) => {
    if (!Number.isInteger(targetNum) || targetNum < 1) return;
    if (!sessionNumbers.includes(targetNum)) {
      setExtraSessions((prev) => [...prev, targetNum]);
    }
    requestAnimationFrame(() => {
      const el = sessionHeaderRefs.current[targetNum];
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    });
  };

  const handleAddNextSessionColumn = () => {
    openOrAddSessionColumn(nextSessionNum);
  };

  const handleAddCustomSessionColumn = () => {
    const parsed = Math.floor(Number(newSessionInput));
    if (!Number.isInteger(parsed) || parsed < 1) return;
    openOrAddSessionColumn(parsed);
    setNewSessionInput('');
    setSessionPopoverOpen(false);
  };

  const renderAttBadge = (st: AttStatus | null) => {
    if (st === 'present') {
      return (
        <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800">
          <Check className="h-3 w-3" />
          {tr('Có', 'OK')}
        </span>
      );
    }
    if (st === 'late') {
      return (
        <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
          {tr('Muộn', 'Late')}
        </span>
      );
    }
    if (st === 'absent_excused') {
      return (
        <span className="inline-flex items-center rounded-md bg-stone-200 px-1.5 py-0.5 text-[11px] font-bold text-stone-700">
          {tr('Phép', 'Exc')}
        </span>
      );
    }
    if (st === 'absent_unexcused') {
      return (
        <span className="inline-flex items-center rounded-md bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-800">
          {tr('Vắng', 'Abs')}
        </span>
      );
    }
    return <span className="text-xs font-bold text-stone-300">—</span>;
  };

  return (
    <div data-testid="teacher-class-sheet" className="space-y-2.5">
      {latestRejectedCloseRequest && (
        <div
          data-testid="sheet-close-request-rejected-notice"
          role="status"
          className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-950"
        >
          <div className="min-w-0">
            <span className="font-bold">
              {tr('Yêu cầu đóng lớp chưa được duyệt:', 'Close request was rejected:')}
            </span>{' '}
            <span>
              {latestRejectedCloseRequest.reviewNote ||
                tr('Vui lòng liên hệ Quản lý để biết thêm chi tiết.', 'Please contact Admin for details.')}
            </span>
          </div>
          <button
            type="button"
            data-testid="sheet-dismiss-rejected-close-btn"
            onClick={() =>
              setDismissedRejectedCloseIds((prev) =>
                prev.includes(latestRejectedCloseRequest.id)
                  ? prev
                  : [...prev, latestRejectedCloseRequest.id]
              )
            }
            aria-label={tr('Đóng thông báo', 'Dismiss notice')}
            className="shrink-0 rounded p-0.5 text-rose-700 hover:bg-rose-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {/* Compact Sheet Toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 shadow-2xs ${
          isSubstituteOnly ? 'border-amber-300 bg-amber-50/40' : 'border-stone-200 bg-white'
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-sm font-extrabold text-stone-900 sm:text-base">
              {classCode}
            </h2>
            {isSubstituteOnly ? (
              <>
                <span
                  data-testid="sheet-substitute-mode-badge"
                  className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-950"
                >
                  {(() => {
                    const sNum = sessionNumbers[0] || 1;
                    const rawD = String(
                      effectiveSubstituteSession?.sessionDate ||
                        sessions[0]?.session_date ||
                        sessions[0]?.sessionDate ||
                        ''
                    ).trim();
                    const dShort = /^\d{4}-\d{2}-\d{2}$/.test(rawD)
                      ? formatVnDateShort(rawD).slice(0, 5)
                      : '';
                    const tRange =
                      effectiveSubstituteSession?.startTime && effectiveSubstituteSession?.endTime
                        ? `${effectiveSubstituteSession.startTime}–${effectiveSubstituteSession.endTime}`
                        : effectiveSubstituteSession?.startTime || '';
                    const parts = [
                      effectiveSubstituteSession?.assignmentType === 'native_teacher'
                        ? tr('GV bản ngữ', 'Native Teacher')
                        : effectiveSubstituteSession?.assignmentType === 'assistant'
                          ? tr('Trợ giảng', 'TA')
                          : tr('Dạy thay', 'Substitute'),
                      `${tr('Buổi', 'Session')} ${sNum}`,
                      dShort,
                      tRange,
                    ].filter(Boolean);
                    return parts.join(' · ');
                  })()}
                </span>
                {Array.isArray(substituteSessionsForClass) &&
                  substituteSessionsForClass.length > 1 &&
                  onSelectSubstituteAssignment && (
                    <div
                      data-testid="sheet-substitute-session-switcher"
                      className="inline-flex flex-wrap items-center gap-1"
                    >
                      {substituteSessionsForClass.map((subItem) => {
                        const isCurrentSub = substituteAssignment?.id === subItem.id;
                        const dRaw = String(subItem.sessionDate || '').trim().slice(0, 10);
                        const dLbl = /^\d{4}-\d{2}-\d{2}$/.test(dRaw)
                          ? `${dRaw.slice(8, 10)}/${dRaw.slice(5, 7)}`
                          : '';
                        return (
                          <button
                            key={subItem.id}
                            type="button"
                            data-testid={`substitute-session-pill-${subItem.id}`}
                            onClick={() => onSelectSubstituteAssignment(subItem.id)}
                            className={`rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold transition-colors ${
                              isCurrentSub
                                ? 'border-[#991B1B] bg-[#991B1B] text-white'
                                : 'border-amber-300 bg-white text-amber-950 hover:bg-amber-50'
                            }`}
                          >
                            {[subItem.sessionNum ? `B${subItem.sessionNum}` : '', dLbl]
                              .filter(Boolean)
                              .join(' · ')}
                          </button>
                        );
                      })}
                    </div>
                  )}
              </>
            ) : (
              effectiveClassInfo?.name && (
                <span className="truncate text-xs font-medium text-stone-500">
                  {effectiveClassInfo.name}
                </span>
              )
            )}
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-bold text-stone-700">
              {students.length} {tr('học sinh', 'students')}
            </span>
            {!isSubstituteOnly && effectiveClassInfo?.total_lessons && effectiveClassInfo.total_lessons > 0 && (() => {
              const curL = Number(effectiveClassInfo.current_lesson || 0);
              const totL = Number(effectiveClassInfo.total_lessons);
              const isNear80 = curL * 100 >= totL * 80;
              const isDone = curL >= totL;
              const pct = Math.round((curL / totL) * 100);
              return (
                <span
                  data-testid="sheet-lesson-progress-pill"
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    isDone
                      ? 'bg-rose-100 text-rose-900'
                      : isNear80
                        ? 'bg-amber-100 text-amber-950'
                        : 'bg-stone-100 text-stone-600'
                  }`}
                >
                  {isDone
                    ? tr(`Buổi ${curL}/${totL} · Đủ buổi`, `Session ${curL}/${totL} · Done`)
                    : isNear80
                      ? tr(`Buổi ${curL}/${totL} · ${pct}%`, `Session ${curL}/${totL} · ${pct}%`)
                      : `${tr('Buổi', 'Session')} ${curL}/${totL}`}
                </span>
              );
            })()}
          </div>
          {!isSubstituteOnly && (effectiveClassInfo?.officialScheduleText || effectiveClassInfo?.schedule) && (
            <p className="text-[11px] text-stone-500">
              {effectiveClassInfo?.officialScheduleText || effectiveClassInfo?.schedule}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isSubstituteOnly && (
            <>
          {/* Compact current-session pill -> opens popover only when adjusting anchor or opening custom session # */}
          <div ref={sessionPopoverRef} className="relative">
            <button
              type="button"
              data-testid="sheet-current-session-pill"
              onClick={() => setSessionPopoverOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                sessionPopoverOpen
                  ? 'border-red-300 bg-red-50 text-red-900'
                  : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
              }`}
              title={tr('Chỉnh buổi hiện tại hoặc mốc nhận web', 'Edit current session or web start')}
            >
              <span>
                {syncedWebStartDate && syncedWebStartNum
                  ? tr(
                      `Mốc: B${syncedWebStartNum} (${formatVnDateShort(syncedWebStartDate).slice(0, 5)})`,
                      `Anchor: S${syncedWebStartNum} (${formatVnDateShort(syncedWebStartDate).slice(0, 5)})`
                    )
                  : tr('Chấm công từ 10/12', 'Track from 10/12')}
              </span>
              <Pencil className="h-3 w-3 text-stone-500" />
            </button>

            {sessionPopoverOpen && (
              <div
                data-testid="sheet-session-popover"
                className="fixed inset-x-3 bottom-16 z-50 mx-auto max-h-[80dvh] max-w-sm overflow-y-auto rounded-2xl border border-stone-200 bg-white p-3 shadow-2xl sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:z-40 sm:mt-1.5 sm:max-h-none sm:w-80 sm:rounded-xl sm:shadow-xl"
              >
                <div className="space-y-2.5">
                  <div>
                    <p className="text-[11px] font-extrabold text-stone-900">
                      {tr('Mốc chấm công web của lớp', 'Class web attendance start')}
                    </p>
                    {syncedWebStartDate && syncedWebStartNum ? (
                      <p className="mt-0.5 text-[10.5px] font-medium text-emerald-800">
                        {tr(
                          `Tính từ ${formatVnDateShort(syncedWebStartDate)} (bắt đầu gọi là Buổi ${syncedWebStartNum})`,
                          `From ${formatVnDateShort(syncedWebStartDate)} (starting label: S${syncedWebStartNum})`
                        )}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-[10.5px] text-stone-500">
                        {tr(
                          'Web tính chấm công từ 10/12/2026 (trước đó chấm Excel). Buổi chỉ là tên gọi nối tiếp.',
                          'Web tracking starts 10/12/2026 (Excel was used earlier). Session # is just the sequential label.'
                        )}
                      </p>
                    )}
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-0.5 block text-[10px] font-bold text-stone-700">
                          {tr('Từ ngày (DD/MM/YYYY)', 'From date (DD/MM/YYYY)')}
                        </label>
                        <CalendarDatePicker
                          testId="sheet-anchor-date-input"
                          ariaLabel={tr('Từ ngày mốc nhận web', 'Anchor start date')}
                          value={anchorDateInput}
                          onChange={setAnchorDateInput}
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] font-bold text-stone-700">
                          {tr('Tên buổi đầu tiên', 'Starting session #')}
                        </label>
                        <input
                          type="number"
                          min="1"
                          data-testid="sheet-anchor-session-input"
                          value={anchorInput}
                          onChange={(e) => setAnchorInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSetCurrentLesson();
                            }
                          }}
                          placeholder={tr('VD: 32', 'e.g. 32')}
                          className="min-h-[36px] w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-900 focus:border-red-700 focus:outline-none"
                        />
                      </div>
                    </div>
                    {anchorPreviewItems.length > 0 && (
                      <p
                        data-testid="sheet-anchor-preview"
                        className="mt-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[10.5px] font-semibold text-stone-700"
                      >
                        {tr('Nhảy buổi:', 'Sequence:')}{' '}
                        {anchorPreviewItems
                          .map((p) => `${formatVnDateShort(p.dateStr).slice(0, 5)} (B${p.sessionNum})`)
                          .join(' → ')}
                      </p>
                    )}
                    <button
                      type="button"
                      data-testid="sheet-anchor-session-btn"
                      onClick={handleSetCurrentLesson}
                      className="mt-1.5 w-full rounded-lg bg-stone-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-stone-950"
                    >
                      {tr('Lưu mốc nhận web', 'Save web start')}
                    </button>
                  </div>

                  <div className="border-t border-stone-100 pt-2.5">
                    <p className="text-[11px] font-bold text-stone-800">
                      {tr('Mở cột buổi bất kỳ', 'Open specific session column')}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <input
                        type="number"
                        min="1"
                        data-testid="sheet-add-session-input"
                        value={newSessionInput}
                        onChange={(e) => setNewSessionInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomSessionColumn();
                          }
                        }}
                        placeholder={tr('Nhập số buổi (VD: 15)', 'Session # (e.g. 15)')}
                        className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-900 focus:border-red-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        data-testid="sheet-add-custom-session-btn"
                        onClick={handleAddCustomSessionColumn}
                        className="shrink-0 rounded-lg bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
                      >
                        {tr('Mở cột', 'Open')}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 1-tap Next Session Column Button */}
          <button
            type="button"
            data-testid="sheet-add-session-btn"
            onClick={handleAddNextSessionColumn}
            className="inline-flex items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1.5 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-red-900"
            title={tr(`Mở thêm cột Buổi ${nextSessionNum}`, `Add Session ${nextSessionNum} column`)}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{tr(`Buổi ${nextSessionNum}`, `Session ${nextSessionNum}`)}</span>
          </button>

          <button
            type="button"
            data-testid="sheet-edit-schedule-btn"
            onClick={() => setScheduleModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
            title={tr('Sửa lịch học cố định của lớp hoặc đổi/thêm buổi lẻ', 'Edit weekly schedule or adjust single sessions')}
          >
            <CalendarDays className="h-3.5 w-3.5 text-red-800" />
            <span>{tr('Sửa lịch lớp', 'Edit schedule')}</span>
          </button>
            </>
          )}

          <button
            type="button"
            onClick={() => navigate(`/chat?room=class:${encodeURIComponent(classCode)}`)}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
          >
            <MessageSquare className="h-3.5 w-3.5 text-red-800" />
            {tr('Chat lớp', 'Chat')}
          </button>

          {!isSubstituteOnly && (
            <>
          {tuitionRollup && (() => {
            const st = tuitionRollup.classStatus;
            const needCount = tuitionRollup.overdueCount + tuitionRollup.dueSoonCount;
            const btnStyle =
              st === 'overdue'
                ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                : st === 'due_soon'
                  ? 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                  : st === 'paid_full'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                    : st === 'collecting'
                      ? 'border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100';
            const subText =
              st === 'overdue'
                ? tr(`${tuitionRollup.overdueCount} quá hạn`, `${tuitionRollup.overdueCount} overdue`)
                : st === 'due_soon'
                  ? tr(`${needCount} sắp hạn`, `${needCount} due soon`)
                  : st === 'paid_full'
                    ? tr('Đã thu đủ', 'Paid')
                    : st === 'collecting'
                      ? `${tuitionRollup.paidCount}/${tuitionRollup.totalStudents}`
                      : '';
            const badgeClass =
              st === 'overdue'
                ? 'bg-rose-200/80 text-rose-950'
                : st === 'due_soon'
                  ? 'bg-amber-200/80 text-amber-950'
                  : st === 'paid_full'
                    ? 'bg-emerald-200/80 text-emerald-950'
                    : 'bg-sky-200/70 text-sky-950';
            return (
              <button
                type="button"
                data-testid="sheet-tuition-btn"
                onClick={() => {
                  setFocusedTuitionEmail(null);
                  setTuitionModalOpen(true);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${btnStyle}`}
                title={tr('Xem tình hình học phí lớp và gửi nhắc phụ huynh', 'View class tuition and remind parents')}
              >
                <CreditCard className="h-3.5 w-3.5 shrink-0" />
                <span>{tr('Học phí', 'Tuition')}</span>
                {subText && (
                  <span className={`rounded-full px-1.5 py-0 text-[10px] font-extrabold ${badgeClass}`}>
                    {subText}
                  </span>
                )}
              </button>
            );
          })()}

          {classParentMeetingSummary &&
            (classParentMeetingSummary.config.enabled ||
              classParentMeetingSummary.events.length > 0 ||
              classParentMeetingSummary.isPendingReview) && (() => {
              const hasDue =
                classParentMeetingSummary.statusKey === 'due' ||
                classParentMeetingSummary.statusKey === 'overdue';
              const isOverdue = classParentMeetingSummary.statusKey === 'overdue';
              return (
                <button
                  type="button"
                  data-testid="sheet-parent-meeting-btn"
                  onClick={() => setParentMeetingModalOpen(true)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    isOverdue
                      ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                      : hasDue
                        ? 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                  }`}
                  title={tr('Xem mốc họp phụ huynh và xác nhận đã họp', 'View parent meetings')}
                >
                  <span>{tr('Họp PH', 'Parent Meeting')}</span>
                  {hasDue && classParentMeetingSummary.activeDueEvent && (
                    <span className="rounded-full bg-red-800 px-1.5 py-0 text-[10px] font-extrabold text-white">
                      B{classParentMeetingSummary.activeDueEvent.milestoneSession}
                    </span>
                  )}
                </button>
              );
            })()}

          {onOpenCreateStudent && (
            <button
              type="button"
              data-testid="sheet-create-student-btn"
              onClick={onOpenCreateStudent}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
            >
              <UserPlus className="h-3.5 w-3.5 text-red-800" />
              {tr('+ Học viên', '+ Student')}
            </button>
          )}

          {pendingCloseRequest ? (
            <div className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-950">
              <Clock className="h-3.5 w-3.5 text-amber-700" />
              <span data-testid="sheet-close-request-pending-badge">
                {tr('Chờ duyệt đóng lớp', 'Close pending')}
              </span>
              <button
                type="button"
                data-testid="sheet-cancel-close-request-btn"
                disabled={cancelCloseRequestMutation.isPending}
                onClick={() => cancelCloseRequestMutation.mutate(pendingCloseRequest)}
                className="ml-1 rounded border border-amber-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
              >
                {tr('Thu hồi', 'Cancel')}
              </button>
            </div>
          ) : (() => {
            const curL = Number(effectiveClassInfo?.current_lesson || 0);
            const totL = Number(effectiveClassInfo?.total_lessons || 0);
            const isNear80 = totL > 0 && curL * 100 >= totL * 80;
            return (
              <button
                type="button"
                data-testid="sheet-request-close-class-btn"
                onClick={() => {
                  setCloseClassError('');
                  setCloseClassReason('Đã dạy xong hết khóa');
                  setCloseRequestType('close');
                  setCloseClassModalOpen(true);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  isNear80
                    ? 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                }`}
                title={tr('Đề xuất Quản lý đóng lớp khi đã dạy xong khóa học', 'Request admin to close finished class')}
              >
                <Archive className="h-3.5 w-3.5 text-amber-700" />
                <span>{tr('Đóng lớp', 'Close class')}</span>
              </button>
            );
          })()}
            </>
          )}
        </div>
      </div>

      {/* 6-second Undo Banner after Quick Mark-All-Present */}
      {allPresentUndoSnapshot && (
        <div
          data-testid="sheet-all-present-undo-banner"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-950 shadow-2xs"
        >
          <span className="font-semibold">
            {tr(
              `Đã điền Có mặt các học sinh chưa điểm danh của Buổi ${allPresentUndoSnapshot.sessionNum}.`,
              `Marked remaining students Present for Session ${allPresentUndoSnapshot.sessionNum}.`
            )}
          </span>
          <button
            type="button"
            data-testid="sheet-all-present-undo-btn"
            onClick={() => void handleUndoMarkAllPresent()}
            className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-emerald-400 bg-white px-2.5 py-1 text-[11px] font-extrabold text-emerald-900 hover:bg-emerald-100"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{tr('Hoàn tác', 'Undo')}</span>
          </button>
        </div>
      )}

      {/* Mobile (< 640px) 1-Tap Vertical Quick Attendance Panel */}
      {students.length > 0 && sessionNumbers.length > 0 && (
        <div className="rounded-xl border border-stone-200 bg-white p-2.5 shadow-2xs sm:hidden">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              data-testid="mobile-quick-attendance-toggle-btn"
              onClick={() => {
                setMobileQuickAttOpen((prev) => {
                  const next = !prev;
                  if (next && !mobileQuickSessionNum) {
                    setMobileQuickSessionNum(
                      activeSessionNum || focusSessionNum || sessionNumbers[sessionNumbers.length - 1]
                    );
                  }
                  return next;
                });
              }}
              className="inline-flex min-h-[38px] flex-1 items-center justify-between rounded-lg bg-stone-50 px-3 py-1.5 text-left text-xs font-extrabold text-stone-900"
            >
              <span className="flex items-center gap-1.5">
                <UserCheck className="h-4 w-4 text-red-800" />
                <span>{tr('Điểm danh nhanh trên điện thoại', 'Mobile Quick Attendance')}</span>
              </span>
              <span className="rounded-md bg-red-800 px-2 py-0.5 text-[10.5px] font-bold text-white">
                {mobileQuickAttOpen ? tr('Thu gọn', 'Hide') : tr('Mở 1 chạm', 'Open')}
              </span>
            </button>
          </div>

          {mobileQuickAttOpen && (() => {
            const targetSNum =
              mobileQuickSessionNum && sessionNumbers.includes(mobileQuickSessionNum)
                ? mobileQuickSessionNum
                : activeSessionNum || sessionNumbers[sessionNumbers.length - 1];
            const targetDateStr = getSessionDateForNum(targetSNum);
            const targetLocked = isPastMonthSessionLockedForRole({
              sessionDate: targetDateStr,
              vnTodayStr,
              role: user?.role,
              action: 'cleanup_or_edit',
            });
            return (
              <div
                data-testid="mobile-quick-attendance-panel"
                className="mt-2.5 space-y-2 border-t border-stone-100 pt-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-1 items-center gap-1 overflow-x-auto pb-0.5">
                    {sessionNumbers.slice(-6).map((sn) => (
                      <button
                        key={`mob-sn-${sn}`}
                        type="button"
                        onClick={() => setMobileQuickSessionNum(sn)}
                        className={`min-h-[32px] shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                          targetSNum === sn
                            ? 'bg-red-800 text-white'
                            : 'border border-stone-200 bg-stone-50 text-stone-700'
                        }`}
                      >
                        {tr('Buổi', 'S')} {sn}
                      </button>
                    ))}
                  </div>
                  {!targetLocked && (
                    <button
                      type="button"
                      onClick={() => handleTriggerMarkAllPresent(targetSNum)}
                      className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span>{tr('Đủ mặt ô trống', 'Fill present')}</span>
                    </button>
                  )}
                </div>

                <div className="divide-y divide-stone-100">
                  {students.map((stu) => {
                    const emLower = stu.email.trim().toLowerCase();
                    const curSt = attendanceMap.get(`${emLower}|${targetSNum}`) || null;
                    const opts: Array<{ st: AttStatus; label: string; activeCls: string }> = [
                      { st: 'present', label: tr('Có', 'P'), activeCls: 'bg-emerald-700 text-white border-emerald-700' },
                      { st: 'late', label: tr('Muộn', 'L'), activeCls: 'bg-amber-600 text-white border-amber-600' },
                      { st: 'absent_excused', label: tr('Phép', 'E'), activeCls: 'bg-sky-700 text-white border-sky-700' },
                      { st: 'absent_unexcused', label: tr('Vắng', 'A'), activeCls: 'bg-rose-700 text-white border-rose-700' },
                    ];
                    return (
                      <div
                        key={`mob-att-${stu.email}`}
                        className="flex min-h-[44px] items-center justify-between gap-2 py-1.5"
                      >
                        <span className="min-w-0 flex-1 truncate text-xs font-bold text-stone-900">
                          {stu.name}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          {opts.map((o) => (
                            <button
                              key={o.st}
                              type="button"
                              disabled={targetLocked}
                              onClick={() =>
                                saveSingleAttMutation.mutate({
                                  student: stu,
                                  sessionNum: targetSNum,
                                  status: o.st,
                                })
                              }
                              className={`min-h-[36px] min-w-[40px] rounded-lg border px-2 py-1 text-[11px] font-extrabold transition-colors ${
                                curSt === o.st
                                  ? o.activeCls
                                  : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                              } disabled:opacity-50`}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Sheet Table */}
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xs">
        {sheetQuery.isLoading ? (
          <div className="p-8 text-center text-xs text-stone-500">
            {tr('Đang tải bảng lớp học...', 'Loading class sheet...')}
          </div>
        ) : sessionNumbers.length === 0 ? (
          <div>
            <div
              data-testid="sheet-empty-sessions-state"
              className="border-b border-stone-200 bg-stone-50/70 p-6 text-center space-y-2"
            >
              <p className="text-sm font-bold text-stone-800">
                {tr('Lớp chưa mở buổi học nào', 'No sessions opened yet')}
              </p>
              <p className="text-xs text-stone-500">
                {tr(
                  'Bấm nút bên dưới để mở buổi đầu tiên, hoặc bấm "Đặt mốc nhận web" nếu lớp bắt đầu từ giữa khóa.',
                  'Tap below to open your first session, or tap "Set web start" if starting mid-course.'
                )}
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleAddNextSessionColumn}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-red-900"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{tr(`Mở Buổi ${nextSessionNum}`, `Open Session ${nextSessionNum}`)}</span>
                </button>
              </div>
            </div>
            {students.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50">
                      <th className="sticky left-0 z-20 min-w-[160px] border-r border-stone-200 bg-stone-50 px-3 py-2 font-display text-xs font-extrabold text-stone-900">
                        {tr('Học sinh', 'Student')}
                      </th>
                      <th className="px-3 py-2 text-[11px] font-semibold text-stone-500">
                        {tr('Chưa mở buổi học', 'No open sessions yet')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {students.map((stu) => (
                      <tr
                        key={stu.email || stu.code}
                        data-testid={`teacher-student-row-${stu.email}`}
                        className="hover:bg-stone-50/60"
                      >
                        <td
                          data-testid={`sheet-student-cell-${stu.email}`}
                          className="sticky left-0 z-10 border-r border-stone-200 bg-white px-3 py-2"
                          onMouseEnter={(e) => openStudentHover(stu, e.currentTarget)}
                          onMouseLeave={scheduleHoverClose}
                        >
                          <button
                            type="button"
                            data-testid={`sheet-student-name-${stu.email}`}
                            onClick={(e) =>
                              openStudentHover(stu, e.currentTarget.closest('td') || e.currentTarget, {
                                togglePin: true,
                              })
                            }
                            className="max-w-[168px] truncate text-left text-xs font-bold text-stone-900 hover:text-red-800 hover:underline"
                          >
                            {stu.name}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-stone-400">
                          {tr('Nhập số buổi ở trên để bắt đầu', 'Enter a session # above to begin')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-20">
                {/* Row 1: Session grouped headers */}
                <tr className="border-b border-stone-200 bg-stone-50">
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-20 min-w-[140px] sm:min-w-[180px] border-r border-stone-200 bg-stone-50 px-3 py-2 text-left font-display text-xs font-extrabold text-stone-900"
                  >
                    {tr('Học sinh', 'Student')}
                  </th>
                  {sessionNumbers.map((sNum) => {
                    const sObj = sessionMap.get(sNum) || null;
                    const hasPublishedEx = Boolean(
                      sObj && Array.isArray(sObj.exercises) && sObj.exercises.some((ex) => ex.status !== 'draft')
                    );
                    const recUrl = sObj?.recording_url || sObj?.recordingUrl;
                    const isFocused = focusSessionNum === sNum;
                    const isSelected = activeSessionNum === sNum;
                    const pendingMatchForCol = classPendingItems.find((it) => it.sessionNum === sNum);
                    let sDate = sheetSessionDateMap.get(sNum) || String(sObj?.session_date || sObj?.sessionDate || '').trim().slice(0, 10);
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(sDate) && (sObj?.taught_at || sObj?.taughtAt)) {
                      const ms = Date.parse(String(sObj?.taught_at || sObj?.taughtAt));
                      if (Number.isFinite(ms)) sDate = getVnNowParts(ms).dateStr;
                    }
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(sDate) && pendingMatchForCol?.sessionDate) {
                      sDate = pendingMatchForCol.sessionDate;
                    }
                    const rawPostponedDbDate =
                      sObj?.status === 'postponed'
                        ? String(sObj?.session_date || sObj?.sessionDate || '').trim().slice(0, 10)
                        : '';
                    const isColRolledAfterPostpone = Boolean(
                      rawPostponedDbDate && sDate && sDate > rawPostponedDbDate
                    );
                    const isPastUnconfirmed =
                      sObj?.status !== 'taught' &&
                      (sObj?.status !== 'postponed' || isColRolledAfterPostpone) &&
                      (Boolean(pendingMatchForCol) || Boolean(sDate && sDate < vnTodayStr));
                    return (
                      <th
                        key={`h-sess-${sNum}`}
                        ref={(el) => {
                          sessionHeaderRefs.current[sNum] = el;
                        }}
                        data-testid={`sheet-session-header-${sNum}`}
                        data-focused={isFocused ? 'true' : undefined}
                        data-selected={isSelected ? 'true' : undefined}
                        colSpan={2}
                        className={`min-w-[168px] border-r border-stone-200 px-2 py-1.5 text-center transition-colors ${
                          isFocused
                            ? 'bg-amber-50 ring-2 ring-inset ring-amber-400'
                            : isSelected
                            ? 'bg-red-50/40 ring-1 ring-inset ring-red-300'
                            : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-center gap-1">
                          <button
                            type="button"
                            data-testid={`sheet-select-session-btn-${sNum}`}
                            onClick={() => {
                              setSelectedSessionNum(sNum);
                              setShowSheetPostponeForm(false);
                              setSheetPostponeError('');
                              setShowEditSessionForm(false);
                              setEditSessionError('');
                              setConfirmUnconfirmOpen(false);
                              setConfirmDeleteColumnOpen(false);
                              setRecordingEditorOpen(false);
                              setRecordingError('');
                              setSessionActionModalOpen(true);
                            }}
                            className="rounded px-1.5 py-0.5 font-display text-xs font-extrabold text-stone-900 hover:bg-stone-200/70"
                            title={tr(`Bấm để chấm công, hoãn hoặc thêm bản ngữ/trợ giảng cho Buổi ${sNum}`, `Click to manage Session ${sNum}`)}
                          >
                            {tr('Buổi', 'S')} {sNum}
                          </button>
                          {sObj?.status === 'taught' && (
                            <span className="rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-emerald-800">
                              ✓ {tr('Đã dạy', 'Taught')}
                            </span>
                          )}
                          {sObj?.status === 'postponed' && !isColRolledAfterPostpone && (
                            <span className="rounded bg-stone-200 px-1 py-0.5 text-[9px] font-bold text-stone-600">
                              {tr('Hoãn', 'Postponed')}
                            </span>
                          )}
                          {isColRolledAfterPostpone && !isPastUnconfirmed && (
                            <span
                              data-testid={`sheet-session-rolled-badge-${sNum}`}
                              title={tr(
                                `Đã hoãn ngày ${formatVnDateShort(rawPostponedDbDate)} — giữ nguyên Buổi ${sNum} cho ngày ${formatVnDateShort(sDate)}`,
                                `Postponed ${formatVnDateShort(rawPostponedDbDate)} — kept Session ${sNum} for ${formatVnDateShort(sDate)}`
                              )}
                              className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-900"
                            >
                              {tr('Dời lịch', 'Moved')}
                            </span>
                          )}
                          {isPastUnconfirmed && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSessionNum(sNum);
                                setShowSheetPostponeForm(false);
                                setShowEditSessionForm(false);
                                setConfirmUnconfirmOpen(false);
                                setConfirmDeleteColumnOpen(false);
                                setRecordingEditorOpen(false);
                                setSessionActionModalOpen(true);
                              }}
                              className="rounded bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold text-rose-800 hover:bg-rose-200"
                            >
                              {tr('Chưa chấm', 'Unconfirmed')}
                            </button>
                          )}
                          {(() => {
                            const safeRecUrl = recUrl ? sanitizeMeetingUrl(recUrl) : '';
                            return safeRecUrl ? (
                              <a
                                href={safeRecUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={tr('Video xem lại', 'Replay video')}
                                className="text-red-700 hover:text-red-900"
                              >
                                <Video className="h-3 w-3" />
                              </a>
                            ) : null;
                          })()}
                        </div>
                        {sDate && /^\d{4}-\d{2}-\d{2}$/.test(sDate) && (
                          <p
                            data-testid={`sheet-session-date-${sNum}`}
                            className="mt-0.5 text-[10px] font-semibold text-stone-500"
                          >
                            {formatVnDateShort(sDate).slice(0, 5)}
                            {(() => {
                              const slotSt = String(sObj?.slotStartTime || sObj?.slot_start_time || '').trim().slice(0, 5);
                              const isMultiShift =
                                countScheduledShiftsOnDate(effectiveClassInfo?.scheduleConfig, sDate) >= 2;
                              return slotSt && isMultiShift ? ` · ${slotSt}` : '';
                            })()}
                            {isColRolledAfterPostpone && (
                              <span
                                data-testid={`sheet-session-postponed-from-${sNum}`}
                                className="ml-1 text-[9px] font-normal text-stone-400"
                              >
                                ({tr('hoãn', 'off')} {formatVnDateShort(rawPostponedDbDate).slice(0, 5)})
                              </span>
                            )}
                          </p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
                          <button
                            type="button"
                            data-testid={`sheet-assign-hw-btn-${sNum}`}
                            onClick={() => onOpenAssignPopup(sNum, sObj)}
                            className={`inline-flex min-h-[32px] items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                              hasPublishedEx
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                : 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
                            }`}
                          >
                            <FilePlus2 className="h-3 w-3" />
                            {hasPublishedEx ? tr('Sửa BTVN', 'Edit BTVN') : tr('Giao BTVN', 'Assign BTVN')}
                          </button>
                          <button
                            type="button"
                            data-testid={`sheet-session-recording-btn-${sNum}`}
                            onClick={() => {
                              pendingRecordingOpenSessionRef.current = sNum;
                              setSelectedSessionNum(sNum);
                              setShowSheetPostponeForm(false);
                              setSheetPostponeError('');
                              setRecordingInputValue(recUrl ? sanitizeMeetingUrl(recUrl) || recUrl : '');
                              setRecordingPostToChat(!recUrl);
                              setRecordingError('');
                              setRecordingEditorOpen(true);
                              setSessionActionModalOpen(true);
                              requestAnimationFrame(() => recordingInputRef.current?.focus());
                            }}
                            className={`inline-flex min-h-[32px] items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                              recUrl
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                : 'border-stone-200 bg-white text-stone-600 hover:border-red-300 hover:text-red-800'
                            }`}
                            title={
                              recUrl
                                ? tr(`Sửa link video xem lại Buổi ${sNum}`, `Edit Session ${sNum} replay video`)
                                : tr(`Gắn link video xem lại Buổi ${sNum}`, `Attach Session ${sNum} replay video`)
                            }
                          >
                            <Video className="h-3 w-3" />
                            <span>{recUrl ? tr('Video', 'Video') : tr('+ Video', '+ Video')}</span>
                          </button>
                          <button
                            type="button"
                            data-testid={`sheet-copy-btvn-report-btn-${sNum}`}
                            onClick={() => void handleCopyBtvnReport(sNum, sDate)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[10px] font-bold text-stone-700 transition-colors hover:border-red-300 hover:text-red-800"
                            title={tr(`Copy báo cáo BTVN Buổi ${sNum} gửi Zalo phụ huynh`, `Copy Session ${sNum} parent report`)}
                          >
                            <ClipboardCopy className="h-3 w-3" />
                            <span>{tr('Báo cáo BTVN', 'BTVN Report')}</span>
                          </button>
                        </div>
                      </th>
                    );
                  })}
                </tr>

                {/* Row 2: Sub-columns Điểm danh + BTVN */}
                <tr className="border-b border-stone-200 bg-stone-50/70 text-[10px] font-bold uppercase tracking-wide text-stone-600">
                  {sessionNumbers.map((sNum) => (
                    <React.Fragment key={`sub-${sNum}`}>
                      <th className="w-[84px] border-r border-stone-100 px-1.5 py-1 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <span>{tr('Điểm danh', 'Attend')}</span>
                          {students.length > 0 && (
                            <button
                              type="button"
                              data-testid={`sheet-all-present-btn-${sNum}`}
                              disabled={markAllPresentMutation.isPending}
                              onClick={() => handleTriggerMarkAllPresent(sNum)}
                              className="inline-flex min-h-[26px] items-center gap-0.5 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold normal-case text-emerald-800 hover:bg-emerald-200"
                              title={tr('Điền Có mặt cho các học sinh chưa điểm danh (giữ nguyên HS vắng/phép/muộn)', 'Mark remaining students present (preserve exceptions)')}
                            >
                              <CheckCheck className="h-3 w-3" />
                              {tr('Tất cả', 'All')}
                            </button>
                          )}
                        </div>
                      </th>
                      <th className="w-[84px] border-r border-stone-200 px-1.5 py-1 text-center">
                        {tr('BTVN', 'HW')}
                      </th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-stone-100">
                {students.length === 0 ? (
                  <tr>
                    <td
                      colSpan={1 + sessionNumbers.length * 2}
                      className="p-6 text-center text-xs text-stone-500"
                    >
                      {tr('Chưa có học viên nào trong lớp này.', 'No students enrolled in this class yet.')}
                    </td>
                  </tr>
                ) : (
                  students.map((stu) => {
                    const stuEmLower = String(stu.email || '').trim().toLowerCase();
                    const stuTuition = tuitionByEmail.get(stuEmLower);
                    const stuTuitionMeta =
                      stuTuition && stuTuition.effectiveStatus !== 'unconfigured'
                        ? getStudentTuitionBadgeMeta(stuTuition.effectiveStatus, stuTuition.daysUntilDue)
                        : null;
                    return (
                      <tr
                        key={stu.email || stu.code}
                        data-testid={`teacher-student-row-${stu.email}`}
                        className="hover:bg-stone-50/60"
                      >
                        <td
                          data-testid={`sheet-student-cell-${stu.email}`}
                          className="sticky left-0 z-10 border-r border-stone-200 bg-white px-3 py-2"
                          onMouseEnter={(e) => openStudentHover(stu, e.currentTarget)}
                          onMouseLeave={scheduleHoverClose}
                        >
                          <div className="flex flex-col items-start gap-0.5">
                            <button
                              type="button"
                              data-testid={`sheet-student-name-${stu.email}`}
                              onClick={(e) =>
                                openStudentHover(stu, e.currentTarget.closest('td') || e.currentTarget, {
                                  togglePin: true,
                                })
                              }
                              className="max-w-[130px] sm:max-w-[168px] truncate text-left text-xs font-bold text-stone-900 hover:text-red-800 hover:underline"
                              title={stu.name}
                            >
                              {stu.name}
                            </button>
                            {stuTuitionMeta && stuTuition && (() => {
                              const eff = String(stuTuition.effectiveStatus || '');
                              const compactFeeLabel =
                                eff === 'paid' || eff === 'exempt' || eff === 'waived'
                                  ? tr('Đã đóng phí', 'Paid')
                                  : eff === 'transfer_claimed'
                                    ? tr('Đã báo CK', 'Claimed')
                                    : eff === 'partial'
                                      ? tr('Phí: Đóng 1 phần', 'Fee: Partial')
                                      : eff === 'overdue'
                                        ? tr(`Phí: Quá hạn ${Math.abs(stuTuition.daysUntilDue || 1)}n`, `Overdue ${Math.abs(stuTuition.daysUntilDue || 1)}d`)
                                        : eff === 'due_today'
                                          ? tr('Phí: Hạn hôm nay', 'Fee: Due today')
                                          : eff === 'due_soon'
                                            ? tr(`Phí: Còn ${stuTuition.daysUntilDue ?? 1} ngày`, `Fee: ${stuTuition.daysUntilDue ?? 1}d left`)
                                            : tr(`Phí: ${stuTuitionMeta.labelVi}`, `Fee: ${stuTuitionMeta.labelVi}`);
                              return (
                                <button
                                  type="button"
                                  data-testid={`sheet-student-tuition-badge-${stu.email}`}
                                  onClick={() => {
                                    setFocusedTuitionEmail(stuEmLower);
                                    setTuitionModalOpen(true);
                                  }}
                                  title={tr('Bấm để xem hoặc nhắc học phí học viên này', 'Click to view or remind tuition for this student')}
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition hover:brightness-95 ${stuTuitionMeta.pillClass}`}
                                >
                                  <CreditCard className="h-2.5 w-2.5 shrink-0" />
                                  <span>{compactFeeLabel}</span>
                                </button>
                              );
                            })()}
                          </div>
                        </td>

                        {sessionNumbers.map((sNum) => {
                          const sObj = sessionMap.get(sNum) || null;
                          const publishedEx = sObj?.exercises?.find((ex) => ex.status !== 'draft') || null;
                          const attSt = attendanceMap.get(`${stuEmLower}|${sNum}`) || null;
                          const hwList = homeworkListMap.get(`${stuEmLower}|${sNum}`) || [];
                          const hw = homeworkMap.get(`${stuEmLower}|${sNum}`) || null;
                          const sDateStr = getSessionDateForNum(sNum);
                          const isAttLockedPastMonth = isPastMonthSessionLockedForRole({
                            sessionDate: sDateStr,
                            vnTodayStr,
                            role: user?.role,
                            action: 'cleanup_or_edit',
                          });

                          return (
                            <React.Fragment key={`${stuEmLower}-s${sNum}`}>
                              {/* Attendance Cell */}
                              <td className="border-r border-stone-100 p-1 text-center">
                                <button
                                  type="button"
                                  disabled={isAttLockedPastMonth}
                                  data-testid={`sheet-att-cell-${stu.email}-S${sNum}`}
                                  title={
                                    isAttLockedPastMonth
                                      ? tr('Tháng trước đã chốt công — liên hệ Quản lý nếu cần chỉnh điểm danh.', 'Past month locked — contact Admin to adjust.')
                                      : undefined
                                  }
                                  onClick={(e) => {
                                    if (isAttLockedPastMonth) return;
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    clearHoverTimer();
                                    setHoverStudent(null);
                                    setAttMenuState({
                                      student: stu,
                                      sessionNum: sNum,
                                      anchorRect: {
                                        top: rect.top,
                                        left: rect.left,
                                        right: rect.right,
                                        bottom: rect.bottom,
                                      },
                                    });
                                  }}
                                  className={`inline-flex min-h-[28px] w-full items-center justify-center rounded-md ${
                                    isAttLockedPastMonth ? 'cursor-not-allowed opacity-70' : 'hover:bg-stone-100'
                                  }`}
                                >
                                  {renderAttBadge(attSt)}
                                </button>
                              </td>

                              {/* BTVN Cell */}
                              <td className="border-r border-stone-200 p-1 text-center">
                                {!publishedEx && !hw ? (
                                  <button
                                    type="button"
                                    data-testid={`sheet-hw-cell-${stu.email}-S${sNum}`}
                                    data-status="not_assigned"
                                    onClick={() => onOpenAssignPopup(sNum, sObj)}
                                    title={tr('Chưa giao BTVN buổi này — bấm để giao', 'No BTVN assigned — click to assign')}
                                    className="inline-flex min-h-[28px] w-full items-center justify-center rounded-md text-xs font-bold text-stone-300 hover:bg-stone-50 hover:text-stone-500"
                                  >
                                    ·
                                  </button>
                                ) : hw ? (
                                  <button
                                    type="button"
                                    data-testid={`sheet-hw-cell-${stu.email}-S${sNum}`}
                                    data-status={hw.status}
                                    onClick={() => {
                                      const siblings: Array<{
                                        homework?: KtnHomework | null;
                                        student: KtnTeacherSheetStudent;
                                        sessionNum: number;
                                        homeworkTitle?: string;
                                      }> = [];
                                      for (const st of students) {
                                        const stList = homeworkListMap.get(`${String(st.email).toLowerCase()}|${sNum}`) || [];
                                        if (stList.length > 0) {
                                          for (const item of stList) {
                                            siblings.push({
                                              homework: item,
                                              student: st,
                                              sessionNum: sNum,
                                              homeworkTitle: item.lesson_title || publishedEx?.title || `BTVN Buổi ${sNum}`,
                                            });
                                          }
                                        } else {
                                          siblings.push({
                                            homework: null,
                                            student: st,
                                            sessionNum: sNum,
                                            homeworkTitle: publishedEx?.title || `BTVN Buổi ${sNum}`,
                                          });
                                        }
                                      }
                                      onOpenGradingPopup({
                                        homework: hw,
                                        orderedSiblings: siblings,
                                      });
                                    }}
                                    className={`inline-flex min-h-[28px] w-full items-center justify-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold transition-colors ${
                                      hw.status === 'graded'
                                        ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                        : 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                                    }`}
                                  >
                                    {hw.status === 'graded' ? (
                                      <>
                                        <Check className="h-3 w-3 shrink-0" />
                                        {hw.score !== null && hw.score !== undefined ? hw.score : ''}
                                      </>
                                    ) : (
                                      <Clock className="h-3.5 w-3.5 shrink-0" />
                                    )}
                                    {hwList.length > 1 && (
                                      <span
                                        data-testid={`sheet-hw-multi-badge-${stu.email}-S${sNum}`}
                                        className="ml-0.5 rounded bg-white/80 px-1 py-0 text-[9px] font-extrabold text-stone-800"
                                      >
                                        {tr(`${hwList.length} bài`, `${hwList.length} ex`)}
                                      </span>
                                    )}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    data-testid={`sheet-hw-cell-${stu.email}-S${sNum}`}
                                    data-status="unsubmitted"
                                    onClick={() => {
                                      const siblings = students.map((st) => ({
                                        homework: homeworkMap.get(`${String(st.email).toLowerCase()}|${sNum}`) || null,
                                        student: st,
                                        sessionNum: sNum,
                                        homeworkTitle: publishedEx?.title || `BTVN Buổi ${sNum}`,
                                      }));
                                      onOpenGradingPopup({
                                        unsubmittedContext: {
                                          classCode,
                                          sessionNum: sNum,
                                          homeworkTitle: publishedEx?.title || `BTVN Buổi ${sNum}`,
                                          student: stu,
                                        },
                                        orderedSiblings: siblings,
                                      });
                                    }}
                                    className="inline-flex min-h-[28px] w-full items-center justify-center rounded-md bg-stone-200 px-1.5 py-0.5 text-xs font-extrabold text-stone-600 hover:bg-stone-300"
                                    title={tr('Chưa nộp bài', 'Not submitted')}
                                  >
                                    -
                                  </button>
                                )}
                              </td>
                            </React.Fragment>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Viewport Collision-Aware 4-Button Attendance Mini-Menu */}
      {attMenuState && (
        <div
          ref={attMenuRef}
          data-testid="att-cell-menu"
          style={{ top: attMenuPos.top, left: attMenuPos.left }}
          className="fixed z-50 !mt-0 w-44 rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl"
        >
          <p className="truncate px-2 py-1 text-[10px] font-bold text-stone-500">
            {attMenuState.student.name} · {tr('Buổi', 'S')} {attMenuState.sessionNum}
          </p>
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                { status: 'present', label: tr('Có mặt', 'Present'), cls: 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100' },
                { status: 'late', label: tr('Muộn', 'Late'), cls: 'bg-amber-50 text-amber-800 hover:bg-amber-100' },
                { status: 'absent_excused', label: tr('Phép', 'Excused'), cls: 'bg-stone-100 text-stone-700 hover:bg-stone-200' },
                { status: 'absent_unexcused', label: tr('Vắng', 'Absent'), cls: 'bg-red-50 text-red-800 hover:bg-red-100' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.status}
                type="button"
                data-testid={`att-menu-btn-${opt.status}`}
                onClick={() => {
                  const target = attMenuState;
                  setAttMenuState(null);
                  saveSingleAttMutation.mutate({
                    student: target.student,
                    sessionNum: target.sessionNum,
                    status: opt.status,
                  });
                }}
                className={`rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${opt.cls}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Student Hover/Tap Info Popover */}
      <StudentHoverCard
        student={hoverStudent?.student || null}
        anchorRect={hoverStudent?.anchorRect || null}
        onClose={() => {
          clearHoverTimer();
          setHoverStudent(null);
        }}
        onMouseEnter={clearHoverTimer}
        onMouseLeave={scheduleHoverClose}
        onMessageStudent={(st) => {
          clearHoverTimer();
          setHoverStudent(null);
          navigate(`/chat?room=student:${encodeURIComponent(st.email)}`, {
            state: {
              directStudent: {
                email: st.email,
                name: st.name,
                classCode: st.class_code || classCode,
              },
            },
          });
        }}
        onRequestCourse={(st) => {
          clearHoverTimer();
          setHoverStudent(null);
          onRequestCourse(st);
        }}
      />

      {tuitionModalOpen && tuitionRollup && (
        <Suspense fallback={null}>
          <TeacherTuitionModal
            rollup={tuitionRollup}
            focusStudentEmail={focusedTuitionEmail}
            onClose={() => {
              setTuitionModalOpen(false);
              setFocusedTuitionEmail(null);
              if (searchParams.get('tuition') === '1') {
                const next = new URLSearchParams(searchParams);
                next.delete('tuition');
                setSearchParams(next, { replace: true });
              }
            }}
          />
        </Suspense>
      )}
      {parentMeetingModalOpen && classParentMeetingSummary && (
        <Suspense fallback={null}>
          <TeacherParentMeetingsModal
            open={parentMeetingModalOpen}
            summary={classParentMeetingSummary}
            allClasses={myParentMeetingsQuery.data?.classes || []}
            initialClassCode={classCode}
            students={classParentMeetingsQuery.data?.students}
            onClose={() => {
              setParentMeetingModalOpen(false);
              if (searchParams.get('meetings') === '1') {
                const next = new URLSearchParams(searchParams);
                next.delete('meetings');
                setSearchParams(next, { replace: true });
              }
            }}
          />
        </Suspense>
      )}
      {/* On-Demand Session Action Modal (opens when clicking column "Buổi X" or "+ Video") */}
      {sessionActionModalOpen && activeSessionNum >= 1 && (() => {
        const isAfterReminderCutover =
          vnTodayStr < DEFAULT_WEB_ATTENDANCE_START_DATE ||
          !resolvedSessionDate ||
          resolvedSessionDate >= DEFAULT_WEB_ATTENDANCE_START_DATE;
        const isActivePastUnconfirmed =
          activeSessionObj?.status !== 'taught' &&
          (activeSessionObj?.status !== 'postponed' || isActiveRolledAfterPostpone) &&
          (Boolean(activePendingMatch) || (isAfterReminderCutover && resolvedSessionDate < vnTodayStr));
        return (
          <div
            data-testid="sheet-session-action-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget && !sessionActionModalBusy) {
                setSessionActionModalOpen(false);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3"
          >
            <div
              role="dialog"
              aria-modal="true"
              data-testid="sheet-session-action-modal"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="font-display text-sm font-extrabold text-stone-900 sm:text-base">
                      {tr('Buổi', 'Session')} {activeSessionNum}
                    </h3>
                    <span className="text-xs font-semibold text-stone-500">
                      · {formatVnDateShort(resolvedSessionDate)}
                    </span>
                    {activeSessionObj?.status === 'taught' ? (
                      <span
                        data-testid="sheet-active-session-status-badge"
                        className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900"
                      >
                        ✓ {tr('Đã dạy', 'Taught')}
                      </span>
                    ) : activeSessionObj?.status === 'postponed' && !isActiveRolledAfterPostpone ? (
                      <span
                        data-testid="sheet-active-session-status-badge"
                        className="inline-flex items-center rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-bold text-stone-700"
                      >
                        {tr('Hoãn', 'Postponed')}
                      </span>
                    ) : isActivePastUnconfirmed ? (
                      <span
                        data-testid="sheet-active-session-status-badge"
                        className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800"
                      >
                        {tr('Chưa chấm công', 'Unconfirmed')}
                      </span>
                    ) : isActiveRolledAfterPostpone ? (
                      <span
                        data-testid="sheet-active-session-status-badge"
                        className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900"
                      >
                        {tr(`Dời từ ${formatVnDateShort(activePostponedOriginalDate).slice(0, 5)}`, `Moved from ${formatVnDateShort(activePostponedOriginalDate).slice(0, 5)}`)}
                      </span>
                    ) : null}
                  </div>
                  {isActiveRolledAfterPostpone && (
                    <p
                      data-testid="sheet-rolled-postpone-notice"
                      className="mt-1 text-[11px] font-medium text-amber-900"
                    >
                      {tr(
                        `Đã hoãn ngày ${formatVnDateShort(activePostponedOriginalDate)}${activeSessionObj?.postpone_reason ? ` (${activeSessionObj.postpone_reason})` : ''} — giữ nguyên Buổi ${activeSessionNum} cho ngày ${formatVnDateShort(resolvedSessionDate)}.`,
                        `Postponed ${formatVnDateShort(activePostponedOriginalDate)} — kept Session ${activeSessionNum} for ${formatVnDateShort(resolvedSessionDate)}.`
                      )}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="sheet-session-action-close-btn"
                  onClick={() => setSessionActionModalOpen(false)}
                  aria-label={tr('Đóng', 'Close')}
                  className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(activeSessionObj?.proofImageUrl || activeSessionObj?.proof_image_url) && (
                  <a
                    href={resolveMediaUrl(activeSessionObj?.proofImageUrl || activeSessionObj?.proof_image_url || '')}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="sheet-proof-image-link"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                    title={tr('Xem ảnh minh chứng', 'View proof photo')}
                  >
                    <span>{tr('Ảnh', 'Photo')}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                )}

                {isActiveSessionPastMonthLocked && (
                  <span
                    data-testid="sheet-past-month-locked-badge"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-100 px-2.5 py-1 text-[11px] font-semibold text-stone-600"
                    title={tr('Buổi tháng trước đã khóa — liên hệ Quản lý nếu cần sửa', 'Past month locked')}
                  >
                    <Lock className="h-3 w-3 shrink-0" />
                    <span>{tr('Tháng trước đã khóa', 'Past month locked')}</span>
                  </span>
                )}

                {!isActiveSessionPastMonthLocked &&
                  user?.role !== 'admin' &&
                  isActiveSessionPracticeMonth && (
                    <span
                      data-testid="sheet-practice-month-badge"
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
                    >
                      <span>{tr('Tháng 11 làm quen — Có thể đổi số hoặc xóa cột', 'Nov practice — Can renumber or delete')}</span>
                    </span>
                  )}

                {user?.role === 'admin' && isActiveSessionPastMonth && (
                  <span
                    data-testid="sheet-admin-past-month-badge"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-900"
                  >
                    <ShieldCheck className="h-3 w-3 shrink-0 text-sky-700" />
                    <span>{tr('Quyền Quản lý — Có thể sửa tháng trước (tự lưu lịch sử)', 'Admin — Can edit past month (audited)')}</span>
                  </span>
                )}

                {!isActiveSessionConfirmLocked && (
                  <button
                    type="button"
                    data-testid="sheet-confirm-taught-btn"
                    disabled={sessionCompletionMutation.isPending}
                    onClick={() => {
                      setSessionActionModalOpen(false);
                      setProofModalOpen(true);
                    }}
                    className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold shadow-2xs transition-colors disabled:opacity-60 ${
                      activeSessionObj?.status === 'taught'
                        ? 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                        : 'bg-emerald-700 text-white hover:bg-emerald-800'
                    }`}
                  >
                    {activeSessionObj?.status === 'taught' ? (
                      <>
                        <Camera className="h-3.5 w-3.5 shrink-0" />
                        <span>{tr('Đổi ảnh', 'Photo')}</span>
                      </>
                    ) : (
                      <>
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>{tr('Đã dạy', 'Taught')}</span>
                      </>
                    )}
                  </button>
                )}

                {!isSubstituteOnly && !isActiveSessionConfirmLocked && (activeSessionObj?.status !== 'postponed' || isActiveRolledAfterPostpone) && (
                  <button
                    type="button"
                    data-testid="sheet-add-co-teacher-btn"
                    onClick={() => {
                      setSessionActionModalOpen(false);
                      setCoTeacherModalOpen(true);
                    }}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-900 hover:bg-blue-100"
                    title={tr('Thêm GV bản ngữ / Trợ giảng cho buổi này', 'Add native teacher / TA')}
                  >
                    <UserCheck className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                    <span>{tr('+ Bản ngữ / TG', '+ Native / TA')}</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="sheet-modal-copy-btvn-report-btn"
                  onClick={() => void handleCopyBtvnReport(activeSessionNum, resolvedSessionDate)}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                  title={tr(`Copy báo cáo BTVN Buổi ${activeSessionNum} gửi Zalo phụ huynh`, `Copy Session ${activeSessionNum} parent report`)}
                >
                  <ClipboardCopy className="h-3.5 w-3.5 shrink-0 text-red-800" />
                  <span>{tr('Báo cáo BTVN', 'BTVN Report')}</span>
                </button>

                {!isSubstituteOnly && !isActiveSessionConfirmLocked && activeSessionObj?.status !== 'taught' && (
                  <button
                    type="button"
                    data-testid="sheet-postpone-toggle-btn"
                    disabled={sessionCompletionMutation.isPending}
                    onClick={() => {
                      setShowEditSessionForm(false);
                      setConfirmUnconfirmOpen(false);
                      setConfirmDeleteColumnOpen(false);
                      setShowSheetPostponeForm((prev) => !prev);
                      setSheetPostponeError('');
                    }}
                    className={`inline-flex min-h-[38px] items-center justify-center rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                      showSheetPostponeForm
                        ? 'border-amber-300 bg-amber-100 text-amber-950'
                        : 'border-stone-200 bg-white text-stone-700 hover:bg-amber-50'
                    }`}
                  >
                    <span>{tr('Hoãn', 'Postpone')}</span>
                  </button>
                )}

                {!isSubstituteOnly && Boolean(activeSessionObj) && !isActiveSessionPastMonthLocked && (
                  <button
                    type="button"
                    data-testid="sheet-edit-session-toggle-btn"
                    onClick={() => {
                      setEditSessionDateInput(resolvedSessionDate);
                      setEditSessionNumInput(String(activeSessionNum));
                      setEditSessionError('');
                      setConfirmUnconfirmOpen(false);
                      setConfirmDeleteColumnOpen(false);
                      setShowSheetPostponeForm(false);
                      setShowEditSessionForm((prev) => !prev);
                    }}
                    className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                      showEditSessionForm
                        ? 'border-red-300 bg-red-50 text-red-900'
                        : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <Pencil className="h-3 w-3 shrink-0" />
                    <span>{tr('Sửa ngày / số buổi', 'Edit date / #')}</span>
                  </button>
                )}

                {!isSubstituteOnly &&
                  activeSessionObj?.status === 'taught' &&
                  !isActiveSessionPastMonthLocked && (
                  <button
                    type="button"
                    data-testid="sheet-unconfirm-session-btn"
                    onClick={() => {
                      setShowEditSessionForm(false);
                      setConfirmDeleteColumnOpen(false);
                      setShowSheetPostponeForm(false);
                      setConfirmUnconfirmOpen((prev) => !prev);
                    }}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
                  >
                    <RotateCcw className="h-3 w-3 shrink-0" />
                    <span>{tr('Hủy công', 'Unconfirm')}</span>
                  </button>
                )}

                {!isSubstituteOnly &&
                  activeLegacyPostponedHasLaterSessions &&
                  !activeColumnHasStudentData &&
                  !isActiveSessionPastMonthLocked && (
                  <button
                    type="button"
                    data-testid="sheet-compact-postponed-btn"
                    disabled={sessionManageMutation.isPending}
                    onClick={() =>
                      sessionManageMutation.mutate({
                        action: 'compact_postponed',
                        sessionNum: activeSessionNum,
                      })
                    }
                    className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-50"
                    title={tr('Cập nhật lại số buổi của các buổi dạy phía sau lùi về lấp chỗ buổi hoãn này', 'Compact subsequent session numbers after this postponed session')}
                  >
                    <RotateCcw className="h-3 w-3 shrink-0" />
                    <span>{tr('Cập nhật lại số buổi sau', 'Renumber later sessions')}</span>
                  </button>
                )}

                {!isSubstituteOnly &&
                  !activeColumnHasStudentData &&
                  !isActiveSessionPastMonthLocked &&
                  (Boolean(activeSessionObj) || extraSessions.includes(activeSessionNum)) && (
                  <button
                    type="button"
                    data-testid="sheet-delete-session-btn"
                    onClick={() => {
                      setShowEditSessionForm(false);
                      setConfirmUnconfirmOpen(false);
                      setShowSheetPostponeForm(false);
                      setConfirmDeleteColumnOpen((prev) => !prev);
                    }}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50"
                    title={tr('Xóa cột buổi trống (chưa có điểm danh & BTVN)', 'Delete empty session column')}
                  >
                    <Trash2 className="h-3 w-3 shrink-0" />
                    <span>{tr('Xóa cột', 'Delete')}</span>
                  </button>
                )}
              </div>

              {showEditSessionForm && (
                <div
                  data-testid="sheet-edit-session-form"
                  className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-2.5"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-0.5 block text-[11px] font-bold text-stone-700">
                        {tr('Ngày dạy thực tế', 'Session date')}
                      </label>
                      <CalendarDatePicker
                        testId="sheet-edit-session-date-input"
                        ariaLabel={tr('Ngày dạy thực tế', 'Session date')}
                        value={editSessionDateInput}
                        onOpenChange={setSessionActionDatePickerOpen}
                        onChange={(val) => {
                          setEditSessionDateInput(val);
                          setEditSessionError('');
                        }}
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[11px] font-bold text-stone-700">
                        {tr('Số buổi', 'Session #')}
                      </label>
                      <input
                        type="number"
                        min="1"
                        data-testid="sheet-edit-session-num-input"
                        value={editSessionNumInput}
                        onChange={(e) => {
                          setEditSessionNumInput(e.target.value);
                          setEditSessionError('');
                        }}
                        className="h-[36px] w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-900"
                      />
                    </div>
                  </div>
                  {(() => {
                    const parsedEditNum = Math.floor(Number(editSessionNumInput));
                    const conflictSession =
                      Number.isInteger(parsedEditNum) &&
                      parsedEditNum >= 1 &&
                      parsedEditNum !== activeSessionNum
                        ? sessionMap.get(parsedEditNum) || null
                        : null;
                    if (!conflictSession) return null;
                    const conflictDate = String(
                      conflictSession.session_date || conflictSession.sessionDate || ''
                    )
                      .trim()
                      .slice(0, 10);
                    const conflictHasStudentData =
                      attendanceList.some(
                        (r) => Number(r.session_num || r.lesson_num || 0) === parsedEditNum
                      ) ||
                      homeworksList.some((hw) => {
                        const ln = Number(hw.lesson_num || 0);
                        const sNum = ln >= 100 ? Math.floor(ln / 100) : ln;
                        return sNum === parsedEditNum;
                      });
                    const conflictIsPracticeMonth = isPreWebPracticeMonth(conflictDate);
                    const conflictDateShort = conflictDate ? formatVnDateShort(conflictDate) : '';
                    return (
                      <div
                        data-testid="sheet-edit-conflict-helper"
                        className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-950"
                      >
                        {conflictIsPracticeMonth && !conflictHasStudentData ? (
                          <>
                            <p className="font-semibold leading-snug">
                              {tr(
                                `Buổi ${parsedEditNum} hiện đang là buổi làm quen ngày ${conflictDateShort} (chưa có điểm danh & BTVN).`,
                                `Session ${parsedEditNum} is a practice session on ${conflictDateShort} (no attendance or homework).`
                              )}
                            </p>
                            <button
                              type="button"
                              data-testid="sheet-edit-replace-practice-btn"
                              disabled={
                                replacePracticeAndMoveMutation.isPending ||
                                sessionManageMutation.isPending
                              }
                              onClick={() => {
                                if (!/^\d{4}-\d{2}-\d{2}$/.test(editSessionDateInput)) {
                                  setEditSessionError(
                                    tr('Vui lòng chọn ngày dạy hợp lệ.', 'Choose a valid date.')
                                  );
                                  return;
                                }
                                replacePracticeAndMoveMutation.mutate({
                                  conflictSessionNum: parsedEditNum,
                                  sourceSessionNum: activeSessionNum,
                                  targetDate: editSessionDateInput,
                                });
                              }}
                              className="inline-flex min-h-[34px] w-full items-center justify-center rounded-lg bg-amber-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-800 disabled:opacity-60 sm:w-auto"
                            >
                              {replacePracticeAndMoveMutation.isPending
                                ? tr('Đang dọn buổi cũ...', 'Replacing...')
                                : tr(
                                    `Xóa buổi ${conflictDateShort} & đổi thành Buổi ${parsedEditNum}`,
                                    `Delete ${conflictDateShort} & move to S${parsedEditNum}`
                                  )}
                            </button>
                          </>
                        ) : (
                          <>
                            <p className="font-semibold leading-snug">
                              {tr(
                                `Buổi ${parsedEditNum} đã tồn tại${conflictDateShort ? ` (${conflictDateShort})` : ''}. Hãy mở Buổi ${parsedEditNum} đổi sang số khác trước rồi quay lại.`,
                                `Session ${parsedEditNum} already exists${conflictDateShort ? ` (${conflictDateShort})` : ''}. Open Session ${parsedEditNum} first to renumber it.`
                              )}
                            </p>
                            <button
                              type="button"
                              data-testid="sheet-edit-jump-conflict-btn"
                              onClick={() => {
                                setSelectedSessionNum(parsedEditNum);
                                setShowEditSessionForm(false);
                                setEditSessionError('');
                              }}
                              className="inline-flex min-h-[32px] items-center justify-center rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                            >
                              {tr(`Mở Buổi ${parsedEditNum}`, `Open Session ${parsedEditNum}`)}
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })()}
                  {editSessionError && (
                    <p role="alert" className="text-[11px] font-semibold text-rose-700">
                      {editSessionError}
                    </p>
                  )}
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowEditSessionForm(false)}
                      className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-600"
                    >
                      {tr('Hủy', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      data-testid="sheet-edit-session-save-btn"
                      disabled={sessionManageMutation.isPending}
                      onClick={() => {
                        const nextNum = Math.floor(Number(editSessionNumInput));
                        if (!Number.isInteger(nextNum) || nextNum < 1) {
                          setEditSessionError(tr('Số buổi phải >= 1.', 'Session # must be >= 1.'));
                          return;
                        }
                        if (!/^\d{4}-\d{2}-\d{2}$/.test(editSessionDateInput)) {
                          setEditSessionError(tr('Vui lòng chọn ngày dạy hợp lệ.', 'Choose a valid date.'));
                          return;
                        }
                        sessionManageMutation.mutate({
                          action: 'update_session',
                          sessionNum: activeSessionNum,
                          sessionDate: editSessionDateInput,
                          ...(() => {
                            const st = String(
                              activeSessionObj?.slotStartTime || activeSessionObj?.slot_start_time || ''
                            )
                              .trim()
                              .slice(0, 5);
                            return st ? { startTime: st } : {};
                          })(),
                          ...(nextNum !== activeSessionNum ? { newSessionNum: nextNum } : {}),
                        });
                      }}
                      className="rounded-lg bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
                    >
                      {tr('Lưu thay đổi', 'Save changes')}
                    </button>
                  </div>
                </div>
              )}

              {confirmUnconfirmOpen && (
                <div
                  data-testid="sheet-unconfirm-confirm-bar"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs"
                >
                  <span className="font-semibold text-amber-950">
                    {tr(
                      `Hủy chấm công Buổi ${activeSessionNum}? (Không mất điểm danh & BTVN)`,
                      `Unconfirm Session ${activeSessionNum}? (Attendance & homework stay safe)`
                    )}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmUnconfirmOpen(false)}
                      className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-bold text-stone-600"
                    >
                      {tr('Giữ lại', 'Keep')}
                    </button>
                    <button
                      type="button"
                      data-testid="sheet-confirm-unconfirm-btn"
                      disabled={sessionManageMutation.isPending}
                      onClick={() =>
                        sessionManageMutation.mutate({
                          action: 'unconfirm',
                          sessionNum: activeSessionNum,
                        })
                      }
                      className="rounded-lg bg-amber-600 px-3 py-1 font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      {tr('Xác nhận hủy công', 'Confirm')}
                    </button>
                  </div>
                </div>
              )}

              {confirmDeleteColumnOpen && (
                <div
                  data-testid="sheet-delete-confirm-bar"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs"
                >
                  <span className="font-semibold text-rose-950">
                    {tr(
                      `Xóa cột Buổi ${activeSessionNum}?`,
                      `Delete empty Session ${activeSessionNum} column?`
                    )}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteColumnOpen(false)}
                      className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-bold text-stone-600"
                    >
                      {tr('Hủy', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      data-testid="sheet-confirm-delete-btn"
                      disabled={sessionManageMutation.isPending}
                      onClick={() => {
                        if (activeSessionObj) {
                          sessionManageMutation.mutate({
                            action: 'delete_session',
                            sessionNum: activeSessionNum,
                          });
                        } else {
                          setExtraSessions((prev) => prev.filter((n) => n !== activeSessionNum));
                          setSelectedSessionNum(0);
                          setConfirmDeleteColumnOpen(false);
                          setSessionActionModalOpen(false);
                        }
                      }}
                      className="rounded-lg bg-rose-700 px-3 py-1 font-bold text-white hover:bg-rose-800 disabled:opacity-50"
                    >
                      {tr('Xóa cột này', 'Delete column')}
                    </button>
                  </div>
                </div>
              )}

              {activeSessionCoTeachers.length > 0 && (
                <div
                  data-testid="sheet-co-teachers-strip"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {activeSessionCoTeachers.map((ct) => (
                    <span
                      key={ct.id}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        ct.status === 'completed'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : ct.status === 'rejected'
                          ? 'border-rose-200 bg-rose-50 text-rose-800'
                          : ct.status === 'pending_approval'
                          ? 'border-amber-200 bg-amber-50 text-amber-900'
                          : 'border-indigo-200 bg-indigo-50 text-indigo-900'
                      }`}
                    >
                      <span>
                        {ct.assignmentType === 'native_teacher'
                          ? tr('Bản ngữ:', 'Native:')
                          : tr('Trợ giảng:', 'TA:')}{' '}
                        {ct.assignedTeacherName || ct.assignedTeacherEmail}
                        {ct.assignmentType === 'native_teacher' && ct.replacesPrimaryCredit && (
                          <em className="ml-1 not-italic font-extrabold text-amber-800">
                            ({tr('Thay công GV chính', 'Replaces primary')})
                          </em>
                        )}
                      </span>
                      <span className="opacity-80">
                        ·{' '}
                        {ct.status === 'completed'
                          ? tr('✓ Đã dạy', '✓ Taught')
                          : ct.status === 'rejected'
                          ? tr('Từ chối', 'Rejected')
                          : ct.status === 'pending_approval'
                          ? tr('Chờ duyệt', 'Pending')
                          : tr('Đã phân công', 'Assigned')}
                      </span>
                    </span>
                  ))}
                </div>
              )}

              {showSheetPostponeForm && (
                <div
                  data-testid="sheet-postpone-form"
                  className="space-y-2 border-t border-stone-100 pt-2.5"
                >
                  <input
                    type="text"
                    data-testid="sheet-postpone-reason-input"
                    value={sheetPostponeReason}
                    onChange={(e) => {
                      setSheetPostponeReason(e.target.value);
                      if (sheetPostponeError) setSheetPostponeError('');
                    }}
                    placeholder={tr(
                      'Lý do hoãn (bắt buộc)...',
                      'Postpone reason (required)...'
                    )}
                    className="min-w-0 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs text-stone-900 focus:border-amber-600 focus:outline-none"
                  />
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <CalendarDatePicker
                      ariaLabel={tr('Ngày học bù (tùy chọn)', 'Makeup date (optional)')}
                      allowClear
                      placeholder={tr('Ngày học bù (tùy chọn)', 'Makeup date (optional)')}
                      value={sheetMakeupDate}
                      onOpenChange={setSessionActionDatePickerOpen}
                      onChange={setSheetMakeupDate}
                    />
                    <ScrollTimePicker
                      ariaLabel={tr('Giờ học bù (tùy chọn)', 'Makeup time (optional)')}
                      allowClear
                      placeholder={tr('Giờ học bù', 'Makeup time')}
                      value={sheetMakeupTime}
                      onOpenChange={setSessionActionDatePickerOpen}
                      onChange={setSheetMakeupTime}
                    />
                  </div>
                  {sheetPostponeError && (
                    <p
                      role="alert"
                      data-testid="sheet-postpone-error"
                      className="text-[11px] font-semibold text-red-700"
                    >
                      {sheetPostponeError}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowSheetPostponeForm(false);
                        setSheetPostponeError('');
                      }}
                      className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-600 hover:bg-stone-50"
                    >
                      {tr('Hủy', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      data-testid="sheet-confirm-postpone-btn"
                      disabled={sessionCompletionMutation.isPending}
                      onClick={() => {
                        const reason = sheetPostponeReason.trim();
                        if (!reason) {
                          setSheetPostponeError(
                            tr('Vui lòng nhập lý do hoãn.', 'Please enter a reason.')
                          );
                          return;
                        }
                        sessionCompletionMutation.mutate({
                          action: 'postponed',
                          sessionNum: activeSessionNum,
                          sessionDate: resolvedSessionDate,
                          ...(() => {
                            const st = String(
                              activeSessionObj?.slotStartTime || activeSessionObj?.slot_start_time || ''
                            )
                              .trim()
                              .slice(0, 5);
                            return st ? { startTime: st } : {};
                          })(),
                          postponeReason: reason,
                          makeupDate: sheetMakeupDate || undefined,
                          makeupTime: sheetMakeupTime || undefined,
                        });
                      }}
                      className="inline-flex min-h-[38px] items-center justify-center rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
                    >
                      {tr('Xác nhận hoãn', 'Confirm postpone')}
                    </button>
                  </div>
                </div>
              )}

              {/* Replay Video Link Editor inside Modal */}
              <div
                data-testid="sheet-recording-bar"
                className="border-t border-stone-100 pt-2.5"
              >
                {activeRecordingUrl && !recordingEditorOpen ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 font-semibold text-stone-700">
                        <Video className="h-3.5 w-3.5 shrink-0 text-red-700" />
                        {tr('Video xem lại:', 'Replay video:')}
                      </span>
                      {(() => {
                        const safeActiveRecUrl = sanitizeMeetingUrl(activeRecordingUrl);
                        return safeActiveRecUrl ? (
                          <a
                            href={safeActiveRecUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid="sheet-recording-open-link"
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1 text-xs font-bold text-red-900 hover:bg-red-100"
                          >
                            <span>{formatRecordingSourceLabel(safeActiveRecUrl, lang === 'en' ? 'en' : 'vi')}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        ) : null;
                      })()}
                    </div>
                    <button
                      type="button"
                      data-testid="sheet-recording-edit-btn"
                      onClick={() => {
                        setRecordingInputValue(activeRecordingUrl);
                        setRecordingPostToChat(false);
                        setRecordingError('');
                        setRecordingEditorOpen(true);
                        requestAnimationFrame(() => recordingInputRef.current?.focus());
                      }}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-bold text-stone-700 hover:bg-stone-100"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>{tr('Sửa', 'Edit')}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="relative min-w-0 flex-1 basis-[200px]">
                        <input
                          ref={recordingInputRef}
                          type="text"
                          data-testid="sheet-recording-url-input"
                          value={recordingInputValue}
                          onChange={(e) => {
                            setRecordingInputValue(e.target.value);
                            if (recordingError) setRecordingError('');
                          }}
                          onPaste={(e) => {
                            const pasted = e.clipboardData?.getData('text') || '';
                            if (!pasted.trim()) return;
                            const extracted = extractRecordingUrlFromText(
                              pasted,
                              lang === 'en' ? 'en' : 'vi'
                            );
                            if (extracted.url) {
                              e.preventDefault();
                              setRecordingInputValue(extracted.url);
                              setRecordingError('');
                            } else if (extracted.error) {
                              e.preventDefault();
                              setRecordingInputValue(pasted.replace(/[\r\n]+/g, ' ').trim());
                              setRecordingError(extracted.error);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveRecording();
                            }
                          }}
                          placeholder={tr(
                            'Dán link video xem lại (Google Drive, VooV, Zoom...)',
                            'Paste replay video link (Google Drive, VooV, Zoom...)'
                          )}
                          className="w-full min-w-0 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 focus:border-red-700 focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        data-testid="sheet-recording-save-btn"
                        disabled={saveRecordingMutation.isPending}
                        onClick={handleSaveRecording}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-60"
                      >
                        <Video className="h-3.5 w-3.5" />
                        <span>{tr('Lưu', 'Save')}</span>
                      </button>
                      {activeRecordingUrl && (
                        <button
                          type="button"
                          data-testid="sheet-recording-cancel-btn"
                          onClick={() => {
                            setRecordingEditorOpen(false);
                            setRecordingError('');
                            setRecordingInputValue(activeRecordingUrl);
                          }}
                          className="inline-flex min-h-[34px] shrink-0 items-center rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-600 hover:bg-stone-100"
                        >
                          {tr('Hủy', 'Cancel')}
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-stone-600">
                        <input
                          type="checkbox"
                          data-testid="sheet-recording-post-chat"
                          checked={recordingPostToChat}
                          onChange={(e) => setRecordingPostToChat(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-stone-300 text-red-800 focus:ring-red-700"
                        />
                        <span>{tr('Gửi vào chat lớp', 'Post to class chat')}</span>
                      </label>

                      {previousRecordingMatch &&
                        recordingInputValue.trim() !== previousRecordingMatch.url && (
                          <button
                            type="button"
                            data-testid="sheet-recording-reuse-btn"
                            onClick={() => {
                              setRecordingInputValue(previousRecordingMatch.url);
                              setRecordingError('');
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                          >
                            <Video className="h-3 w-3" />
                            <span>
                              {previousRecordingMatch.isDriveFolder
                                ? tr('Dùng lại thư mục Drive buổi trước', 'Reuse Drive folder')
                                : tr(
                                    `Dùng lại link Buổi ${previousRecordingMatch.sessionNum}`,
                                    `Reuse Session ${previousRecordingMatch.sessionNum} link`
                                  )}
                            </span>
                          </button>
                        )}
                    </div>

                    {recordingError && (
                      <p
                        role="alert"
                        data-testid="sheet-recording-error"
                        className="rounded-md bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700"
                      >
                        {recordingError}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      <TeacherCompletionProofModal
        open={Boolean(proofModalOpen && activeSessionNum >= 1)}
        allowPastMonth={user?.role === 'admin'}
        target={
          activeSessionNum >= 1
            ? {
                title: `${classCode} — ${tr('Buổi', 'Session')} ${activeSessionNum}`,
                subtitle: formatVnDateShort(resolvedSessionDate || vnTodayStr),
                classCode,
                sessionNum: activeSessionNum,
                initialSessionDate: resolvedSessionDate || vnTodayStr,
                allowEditDate:
                  !isActiveSessionConfirmLocked && activeSessionObj?.status !== 'taught',
                badgeLabel: tr('Chính khóa', 'Regular'),
                badgeTone: 'slate',
                initialProofImageUrl:
                  activeSessionObj?.proofImageUrl || activeSessionObj?.proof_image_url || undefined,
                initialRecordingUrl:
                  activeSessionObj?.recordingUrl || activeSessionObj?.recording_url || undefined,
                ...(() => {
                  const st = String(
                    activeSessionObj?.slotStartTime || activeSessionObj?.slot_start_time || ''
                  )
                    .trim()
                    .slice(0, 5);
                  const info = getScheduledShiftInfoOnDate(
                    effectiveClassInfo?.scheduleConfig,
                    resolvedSessionDate || vnTodayStr,
                    st
                  );
                  return info
                    ? { scheduledShiftIndex: info.index, scheduledShiftTotal: info.total }
                    : {};
                })(),
                existingSessions: sessions,
              }
            : null
        }
        onClose={() => setProofModalOpen(false)}
        onSubmit={async ({ proofImageUrl, recordingUrl, sessionDate, confirmAdditionalShift }) => {
          const st = String(
            activeSessionObj?.slotStartTime || activeSessionObj?.slot_start_time || ''
          )
            .trim()
            .slice(0, 5);
          await sessionCompletionMutation.mutateAsync({
            action: 'taught',
            sessionNum: activeSessionNum,
            sessionDate: sessionDate || resolvedSessionDate || vnTodayStr,
            ...(st ? { startTime: st } : {}),
            confirmAdditionalShift,
            source: 'sheet',
            proofImageUrl,
            recordingUrl: recordingUrl.trim(),
          });
        }}
      />

      <ClassScheduleModal
        open={scheduleModalOpen}
        mode="edit_schedule"
        role={user?.role === 'admin' ? 'admin' : 'teacher'}
        classItem={effectiveClassInfo}
        allClasses={queryClient.getQueryData<KtnClassItem[]>(['ktn-classes']) || []}
        isSubmitting={scheduleModalSubmitting}
        onClose={() => setScheduleModalOpen(false)}
        onSaveClassAndSchedule={async ({ schedulePayload }) => {
          setScheduleModalSubmitting(true);
          try {
            if (!isDemoMode) {
              await ktnApi.saveClassSchedule(schedulePayload);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['ktn-classes'] }),
                queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] }),
                queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] }),
                queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet', classCode] }),
                queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] }),
                queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] }),
              ]);
            }
            setScheduleModalOpen(false);
            addToast({
              title: tr(`Đã cập nhật lịch học lớp ${classCode}`, `Updated schedule for ${classCode}`),
              variant: 'success',
            });
          } catch (err) {
            addToast({
              title: tr('Không lưu được lịch học', 'Could not save schedule'),
              description: err instanceof Error ? err.message : undefined,
              variant: 'error',
            });
          } finally {
            setScheduleModalSubmitting(false);
          }
        }}
      />

      <SessionCoTeacherModal
        open={coTeacherModalOpen}
        classCode={classCode}
        className={effectiveClassInfo?.name}
        sessionNum={activeSessionNum >= 1 ? activeSessionNum : null}
        sessionDate={resolvedSessionDate || vnTodayStr}
        sessionStatus={activeSessionObj?.status}
        startTime={
          String(
            activeSessionObj?.slotStartTime ||
              activeSessionObj?.slot_start_time ||
              effectiveClassInfo?.scheduleConfig?.startTime ||
              ''
          )
            .trim()
            .slice(0, 5) || undefined
        }
        endTime={
          String(
            effectiveClassInfo?.scheduleConfig?.endTime || ''
          )
            .trim()
            .slice(0, 5) || undefined
        }
        existingSessions={sessions}
        existingProofUrl={
          activeSessionObj?.proofImageUrl || activeSessionObj?.proof_image_url || undefined
        }
        existingRecordingUrl={
          activeSessionObj?.recordingUrl || activeSessionObj?.recording_url || undefined
        }
        existingCoTeachers={classCoTeachers}
        onClose={() => setCoTeacherModalOpen(false)}
      />

      {closeClassModalOpen && (
        <div
          data-testid="teacher-close-class-modal"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !requestCloseClassMutation.isPending) {
              setCloseClassModalOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-stone-200 pb-3">
              <div>
                <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-stone-900">
                  <Archive className="h-4 w-4 text-amber-700" />
                  <span>
                    {tr(`Đề xuất đóng lớp · ${classCode}`, `Request to close · ${classCode}`)}
                  </span>
                </h3>
                <p className="mt-0.5 text-xs text-stone-500">
                  {effectiveClassInfo?.name || classCode} · {students.length} {tr('học sinh', 'students')}
                  {effectiveClassInfo?.total_lessons
                    ? ` · ${tr('Buổi', 'Session')} ${effectiveClassInfo.current_lesson}/${effectiveClassInfo.total_lessons}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                aria-label={tr('Đóng hộp thoại', 'Close dialog')}
                onClick={() => setCloseClassModalOpen(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                requestCloseClassMutation.mutate({
                  reasonText: closeClassReason,
                  requestType: closeRequestType,
                });
              }}
              className="mt-4 space-y-3 text-xs"
            >
              {classPendingItems.length > 0 && (
                <div
                  data-testid="teacher-close-class-pending-warning"
                  className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950"
                >
                  <p className="font-bold text-amber-900">
                    {tr(
                      `Lưu ý: Lớp còn ${classPendingItems.length} buổi học chưa bấm "Đã dạy" + ảnh minh chứng.`,
                      `Warning: ${classPendingItems.length} past session(s) have not been marked Taught with proof photo.`
                    )}
                  </p>
                  <p className="mt-0.5 text-[11px] text-amber-800">
                    {tr(
                      'Nên xác nhận xong các buổi đã dạy trước khi đóng lớp để bảo đảm đầy đủ công.',
                      'Confirm taught sessions before closing the class so payroll stays complete.'
                    )}
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-950">
                <p className="flex items-center gap-1.5 font-bold text-emerald-900">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span>
                    {tr(
                      'Gửi Quản lý duyệt · Giữ nguyên 100% công dạy',
                      'Sent to Admin · 100% payroll preserved'
                    )}
                  </span>
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-emerald-900">
                  {tr(
                    'Toàn bộ buổi đã dạy, điểm danh và bài tập của cô vẫn được tính đầy đủ.',
                    'All taught sessions, attendance, and homework remain fully counted.'
                  )}
                </p>
              </div>

              <div>
                <p className="mb-1.5 font-bold text-stone-700">
                  {tr('Chọn nhanh lý do:', 'Quick reason:')}
                </p>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    data-testid="teacher-close-preset-advance"
                    onClick={() => {
                      setCloseClassReason(
                        tr('Đã dạy xong khóa — đề xuất lên lộ mới', 'Finished course — request next level')
                      );
                      setCloseRequestType('advance_level');
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      closeRequestType === 'advance_level'
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                        : 'border-emerald-200 bg-emerald-50/50 text-emerald-800 hover:bg-emerald-50'
                    }`}
                  >
                    {tr('Đã xong khóa — xin Lên lộ mới', 'Finished — Request Next Level')}
                  </button>
                  {[
                    tr('Đã dạy xong hết khóa', 'Finished all lessons'),
                    tr('Lớp gộp sang lớp mới', 'Merged to new class'),
                    tr('Học viên tạm dừng', 'Students paused'),
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setCloseClassReason(preset);
                        setCloseRequestType('close');
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        closeRequestType === 'close' && closeClassReason === preset
                          ? 'border-red-800 bg-red-50 text-red-900'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  data-testid="teacher-close-class-reason-input"
                  value={closeClassReason}
                  onChange={(e) => setCloseClassReason(e.target.value)}
                  placeholder={tr('Ghi chú thêm cho Quản lý (tùy chọn)...', 'Optional note for Admin...')}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs text-stone-900 focus:border-red-800 focus:outline-none"
                />
              </div>

              {closeClassError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
                  {closeClassError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCloseClassModalOpen(false)}
                  className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  data-testid="confirm-teacher-close-class-btn"
                  disabled={requestCloseClassMutation.isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
                >
                  <Archive className="h-3.5 w-3.5" />
                  <span>
                    {requestCloseClassMutation.isPending
                      ? tr('Đang gửi...', 'Submitting...')
                      : tr('Gửi đề xuất', 'Send request')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
