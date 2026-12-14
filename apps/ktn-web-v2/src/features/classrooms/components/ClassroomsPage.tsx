import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Users,
  Calendar,
  BookOpen,
  MessageSquare,
  CheckCircle2,
  Clock,
  FileCheck2,
  GraduationCap,
  Sparkles,
  AlertCircle,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Paperclip,
  FileText,
  Download,
  ExternalLink,
  Video,
  ZoomIn,
  X,
} from 'lucide-react';
import {
  KtnApiError,
  ktnApi,
  resolveUploadedMediaUrl,
  formatBytes,
  type KtnExerciseAttachment,
} from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { sanitizeMeetingUrl, formatExerciseDisplayTitle, formatRecordingSourceLabel } from '@/lib/utils';
import { HomeworkPanel } from '@/features/learning/components/HomeworkPanel';
import {
  DEMO_CLASSES,
  DEMO_CLASS_SESSIONS,
  DEMO_HOMEWORKS,
} from '@/lib/demoData';
import { KtnClassItem, KtnClassSession, KtnHomework, KtnStudentRecord } from '@/types/ktn.types';
import { useI18n, translateScheduleText, translateDayLabel } from '@/i18n';
import {
  resolveStudentEnrolledClassCodes,
  resolveStudentOnlineCourses,
} from '@/features/dashboard/utils/studentFlowUtils';

function isSafeAttachmentUrl(raw?: string | null): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  return /^https?:\/\//i.test(trimmed);
}

function renderTextWithClickableLinks(text?: string | null): React.ReactNode {
  const raw = String(text || '');
  if (!raw) return null;
  const urlRegex = /https?:\/\/[^\s<>"']+/gi;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = urlRegex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(raw.slice(lastIndex, match.index));
    }
    const matchedStr = match[0];
    const cleanUrl = matchedStr.replace(/[.,;:!?)\]}'"]+$/, '');
    const trailing = matchedStr.slice(cleanUrl.length);
    if (/^https?:\/\//i.test(cleanUrl)) {
      nodes.push(
        <a
          key={`link-${keyIdx++}`}
          href={cleanUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-red-800 underline break-all hover:text-red-950"
        >
          {cleanUrl}
        </a>
      );
      if (trailing) {
        nodes.push(trailing);
      }
    } else {
      nodes.push(matchedStr);
    }
    lastIndex = match.index + matchedStr.length;
  }

  if (lastIndex < raw.length) {
    nodes.push(raw.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : raw;
}

export const ClassroomsPage: React.FC = () => {
  const { lang, isEn, tr } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const sessionParam = Number(searchParams.get('session'));
  const exerciseParam = Number(searchParams.get('exercise'));
  const hasDeepLinkSession =
    (Number.isFinite(sessionParam) && sessionParam > 0) ||
    (Number.isFinite(exerciseParam) && exerciseParam >= 100);

  const [selectedSessionNum, setSelectedSessionNum] = useState<number>(() => {
    if (Number.isFinite(sessionParam) && sessionParam > 0) return sessionParam;
    if (Number.isFinite(exerciseParam) && exerciseParam >= 100) {
      return Math.floor(exerciseParam / 100);
    }
    return 1;
  });
  const [activeExerciseLessonNum, setActiveExerciseLessonNum] = useState<number | null>(() => {
    if (Number.isFinite(exerciseParam) && exerciseParam >= 100) return exerciseParam;
    return null;
  });
  const [mobileSessionsExpanded, setMobileSessionsExpanded] = useState<boolean>(false);
  const [showAllRecordings, setShowAllRecordings] = useState<boolean>(false);
  const [previewAttachment, setPreviewAttachment] =
    useState<KtnExerciseAttachment | null>(null);
  const didAutoSelectSessionRef = useRef<boolean>(false);

  useEffect(() => {
    const sParam = Number(searchParams.get('session'));
    const exParam = Number(searchParams.get('exercise'));
    if (Number.isFinite(sParam) && sParam > 0) {
      setSelectedSessionNum(sParam);
    } else if (Number.isFinite(exParam) && exParam >= 100) {
      setSelectedSessionNum(Math.floor(exParam / 100));
    }
    if (Number.isFinite(exParam) && exParam >= 100) {
      setActiveExerciseLessonNum(exParam);
    }
  }, [searchParams]);

  // Subscribe to authoritative /students/me for students (shares cache with StudentHome)
  // so cold deep-links like /classrooms?class=<newlyAddedClass> work immediately without false RBAC blocks.
  const studentMeQuery = useQuery<KtnStudentRecord>({
    queryKey: ['ktn-student-me', user?.email, isDemoMode],
    queryFn: async () => ktnApi.getStudentMe(),
    enabled: user?.role === 'student' && Boolean(user?.email) && !isDemoMode,
    staleTime: 15_000,
    retry: false,
  });

  const urlClassParam = (
    searchParams.get('class') ||
    searchParams.get('classCode') ||
    ''
  )
    .trim()
    .toUpperCase();

  const studentEnrolledCodes = resolveStudentEnrolledClassCodes(
    user,
    studentMeQuery.data,
    isDemoMode
  );
  const studentOnlineCourses = resolveStudentOnlineCourses(
    user,
    studentMeQuery.data,
    isDemoMode
  );
  const studentOwnClassCode = studentEnrolledCodes[0] || '';
  const isUrlInStudentClasses = Boolean(
    urlClassParam && studentEnrolledCodes.includes(urlClassParam)
  );
  const isCrossClassBlockedForStudent =
    user?.role === 'student' &&
    Boolean(urlClassParam) &&
    studentEnrolledCodes.length > 0 &&
    !isUrlInStudentClasses &&
    !studentMeQuery.isFetching;

  const activeClassCode =
    user?.role === 'teacher' || user?.role === 'admin'
      ? urlClassParam ||
        user?.assignedClasses?.[0] ||
        user?.classCode ||
        (isDemoMode ? 'YCT2-04' : '')
      : isUrlInStudentClasses
      ? urlClassParam
      : studentOwnClassCode;

  const classesQuery = useQuery<KtnClassItem[]>({
    queryKey: ['ktn-classes', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_CLASSES;
      return ktnApi.getClasses();
    },
    enabled:
      (user?.role !== 'student' || studentEnrolledCodes.length > 0) &&
      (Boolean(user) || isDemoMode),
  });

  const getErrStatus = (err: unknown): number => {
    if (err instanceof KtnApiError) return err.status;
    if (err && typeof err === 'object' && 'status' in err) {
      const s = Number((err as { status?: unknown }).status);
      return Number.isFinite(s) ? s : 0;
    }
    return 0;
  };
  const getErrCode = (err: unknown): string => {
    if (err instanceof KtnApiError) return String(err.code || '');
    if (err && typeof err === 'object' && 'code' in err) {
      return String((err as { code?: unknown }).code || '');
    }
    return '';
  };

  const sessionsQuery = useQuery<KtnClassSession[]>({
    queryKey: ['ktn-class-sessions', activeClassCode, user?.email, isDemoMode],
    queryFn: async () => {
      if (!activeClassCode) return [];
      if (isDemoMode) return DEMO_CLASS_SESSIONS;
      return ktnApi.getClassSessions(activeClassCode);
    },
    enabled: Boolean(activeClassCode) && (Boolean(user) || isDemoMode),
    retry: (failureCount, err) => {
      const status = getErrStatus(err);
      return status !== 401 && status !== 403 && status !== 404 && failureCount < 2;
    },
  });

  const homeworksQuery = useQuery<KtnHomework[]>({
    queryKey: ['ktn-homeworks', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_HOMEWORKS;
      return ktnApi.getHomeworks();
    },
    enabled: Boolean(activeClassCode) && (Boolean(user) || isDemoMode),
  });

  const attendanceQuery = useQuery({
    queryKey: ['ktn-student-attendance', activeClassCode, user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || !activeClassCode) {
        return {
          ok: true,
          classCode: activeClassCode,
          sessionNum: null,
          records: [],
          summary: { total: 1, present: 1, late: 0, absentExcused: 0, absentUnexcused: 0 },
        };
      }
      return ktnApi.getAttendance({ classCode: activeClassCode });
    },
    enabled: Boolean(activeClassCode) && (Boolean(user) || isDemoMode),
    retry: (failureCount, err) => {
      const status = getErrStatus(err);
      return status !== 401 && status !== 403 && status !== 404 && failureCount < 2;
    },
  });

  useEffect(() => {
    const err = sessionsQuery.error || attendanceQuery.error;
    const status = getErrStatus(err);
    const code = getErrCode(err);
    if (
      err &&
      (status === 403 ||
        code === 'STUDENT_CLASS_SCOPE_FORBIDDEN' ||
        code === 'TEACHER_CLASS_SCOPE_FORBIDDEN' ||
        code === 'CLASS_ARCHIVED_OR_INACTIVE')
    ) {
      void useAuthStore.getState().refreshPermissions?.().catch(() => null);
      queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-homeworks'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      if (activeClassCode) {
        queryClient.removeQueries({ queryKey: ['ktn-class-sessions', activeClassCode] });
        queryClient.removeQueries({ queryKey: ['ktn-student-attendance', activeClassCode] });
      }
      if (urlClassParam) {
        navigate('/classrooms', { replace: true });
      }
    }
  }, [sessionsQuery.error, attendanceQuery.error, activeClassCode, urlClassParam, navigate, queryClient]);

  // Default to the nearest session with unsubmitted homework or exercises/content when no deep-link is in the URL
  useEffect(() => {
    if (hasDeepLinkSession || didAutoSelectSessionRef.current) return;
    const list = sessionsQuery.data || [];
    if (list.length === 0) return;
    didAutoSelectSessionRef.current = true;
    const liveCourseId = `CLASS_${String(activeClassCode || '').toUpperCase()}`;
    const hws = homeworksQuery.data || [];
    const withUnsubmitted = list.find((s) => {
      const sNum = Number(s.sessionNum || s.session_num || 1);
      const exs = (s.exercises || []).filter(
        (ex) => user?.role !== 'student' || ex.status !== 'draft'
      );
      if (exs.length === 0) return false;
      return exs.some((ex, idx) => {
        const exNum = Number(ex.num || idx + 1);
        const liveLessonNum = sNum * 100 + exNum;
        const matched = hws.find(
          (h) =>
            String(h.course_id || '').trim().toUpperCase() === liveCourseId &&
            (Number(h.lesson_num) === liveLessonNum ||
              (exNum === 1 && Number(h.lesson_num) === sNum))
        );
        return !matched || matched.status === 'revision_requested';
      });
    });
    const targetSession =
      withUnsubmitted ||
      list.find((s) => {
        const visibleExs = (s.exercises || []).filter(
          (ex) => user?.role !== 'student' || ex.status !== 'draft'
        );
        const recUrl = sanitizeMeetingUrl(s.recording_url || s.recordingUrl || '');
        return visibleExs.length > 0 || Boolean(s.summary) || Boolean(recUrl);
      });
    if (targetSession) {
      const sNum = Number(targetSession.sessionNum || targetSession.session_num || 1);
      setSelectedSessionNum(sNum);
    }
  }, [hasDeepLinkSession, sessionsQuery.data, homeworksQuery.data, activeClassCode, user?.role]);

  const submitLiveClassHwMutation = useMutation({
    mutationFn: async (payload: {
      lessonNum: number;
      lessonTitle: string;
      studentNote: string;
      file?: File | Blob | null;
      fileName?: string;
      files?: Array<{ blob: File | Blob; name: string }>;
      maxFiles?: number;
      submissionMode?: 'file' | 'text';
      textAnswer?: string;
      onProgress?: (percent: number) => void;
    }) => {
      const liveCourseId = `CLASS_${activeClassCode}`;
      const effectiveMaxFiles = Math.max(
        1,
        Math.min(10, Number(payload.maxFiles) || 5)
      );
      const filesList =
        payload.files && payload.files.length > 0
          ? payload.files.slice(0, effectiveMaxFiles)
          : payload.file
          ? [{ blob: payload.file, name: payload.fileName || `btvn-lop-${activeClassCode}-${payload.lessonNum}.dat` }]
          : [];

      if (isDemoMode) {
        payload.onProgress?.(100);
        const demoAtts = filesList.map((f, idx) => ({
          title: f.name || `Tệp ${idx + 1}`,
          fileUrl: 'https://d21acfi38wn3iy.cloudfront.net/demo-live.wav',
          mediaType: 'audio/wav',
          size: 1024,
        }));
        return {
          homework: {
            id: 'HW-LIVE-DEMO-' + Date.now(),
            student_email: user?.email || 'demo@khongtunhi.com',
            student_name: user?.name || tr('Học viên Demo', 'Demo Student'),
            class_code: activeClassCode,
            course_id: liveCourseId,
            lesson_num: payload.lessonNum,
            lesson_title: payload.lessonTitle,
            file_url: demoAtts[0]?.fileUrl || '',
            file_type: demoAtts[0]?.mediaType || 'text/plain',
            attachments: demoAtts,
            student_note: payload.studentNote,
            status: 'pending' as const,
            score: null,
            teacher_feedback: '',
            submitted_at: new Date().toISOString(),
          },
          syncStatus: 'local_classroom_only',
          mirroredToIzTeach: false,
        };
      }

      if (filesList.length === 0 || payload.submissionMode === 'text') {
        return ktnApi.submitHomework({
          courseId: liveCourseId,
          lessonNum: payload.lessonNum,
          lessonTitle: payload.lessonTitle,
          classCode: activeClassCode,
          fileUrl: '',
          fileType: 'text/plain',
          studentNote: payload.studentNote,
          textAnswer: payload.textAnswer || payload.studentNote,
          submissionMode: 'text',
          attachments: [],
        });
      }

      const uploadedItems: Array<{ title: string; fileUrl: string; mediaType: string; size: number }> = [];
      for (let i = 0; i < filesList.length; i++) {
        const f = filesList[i];
        const up = await ktnApi.uploadHomeworkFile(
          f.blob,
          f.name || `btvn-lop-${activeClassCode}-${payload.lessonNum}-${i + 1}.dat`,
          (pct) => {
            const overallPct = Math.round(((i + pct / 100) / filesList.length) * 100);
            payload.onProgress?.(overallPct);
          }
        );
        uploadedItems.push({
          title: f.name || tr(`Bài nộp Buổi ${payload.lessonNum} (${i + 1})`, `Session ${payload.lessonNum} file (${i + 1})`),
          fileUrl: up.fileUrl,
          mediaType: up.fileType,
          size: up.size,
        });
      }

      const primary = uploadedItems[0];
      return ktnApi.submitHomework({
        courseId: liveCourseId,
        lessonNum: payload.lessonNum,
        lessonTitle: payload.lessonTitle,
        classCode: activeClassCode,
        fileUrl: primary.fileUrl,
        fileType: primary.mediaType,
        studentNote: payload.studentNote,
        submissionMode: 'file',
        attachments: uploadedItems,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ktn-homeworks'] });
      addToast({
        title: tr('Đã nộp bài tập lớp trực tiếp', 'Live class homework submitted'),
        description: tr(
          `Bài làm đã gửi tới Giáo viên lớp ${activeClassCode}.`,
          `Your work was sent to the teacher of class ${activeClassCode}.`
        ),
        variant: 'success',
      });
    },
  });

  // Never display a fake class if user has no assigned class in live mode
  const assignedClass: KtnClassItem | null = activeClassCode
    ? (classesQuery.data || []).find(
        (c) => String(c.id || '').trim().toUpperCase() === activeClassCode
      ) ||
      (isDemoMode
        ? DEMO_CLASSES.find((c) => String(c.id || '').trim().toUpperCase() === activeClassCode)
        : null) ||
      null
    : null;

  const sessions = sessionsQuery.data || [];
  const recordingSessions = sessions
    .map((s) => {
      const sNum = Number(s.sessionNum || s.session_num || 0);
      const recUrl = sanitizeMeetingUrl(s.recording_url || s.recordingUrl || '');
      const rawDate = String(s.session_date || s.sessionDate || '').trim().slice(0, 10);
      const dateMatch = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const dateDisplay = dateMatch ? `${dateMatch[3]}/${dateMatch[2]}/${dateMatch[1]}` : '';
      return {
        session: s,
        sessionNum: sNum,
        title: s.title || s.session_title || tr(`Buổi ${sNum}`, `Session ${sNum}`),
        summary: String(s.summary || '').trim(),
        dateDisplay,
        recUrl,
        sourceLabel: formatRecordingSourceLabel(recUrl, lang === 'en' ? 'en' : 'vi'),
      };
    })
    .filter((item) => item.sessionNum >= 1 && Boolean(item.recUrl))
    .sort((a, b) => b.sessionNum - a.sessionNum);

  const visibleRecordingSessions = showAllRecordings
    ? recordingSessions
    : recordingSessions.slice(0, 5);

  const activeSession =
    sessions.find((s) => Number(s.sessionNum || s.session_num) === Number(selectedSessionNum)) ||
    sessions[0] ||
    null;
  const activeSessionRecUrl = activeSession
    ? sanitizeMeetingUrl(activeSession.recording_url || activeSession.recordingUrl || '')
    : '';

  const hasApiError =
    !isDemoMode && (classesQuery.isError || sessionsQuery.isError || homeworksQuery.isError);

  return (
    <div data-testid="classrooms-page" className="space-y-3 pb-16 sm:space-y-4 sm:pb-6">
      {isCrossClassBlockedForStudent && (
        <div
          role="alert"
          data-testid="student-cross-class-blocked-alert"
          className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-800" />
          <span>
            {tr(
              `Bạn không có quyền truy cập tài liệu của lớp ${urlClassParam}. Hệ thống đang hiển thị lớp ${studentOwnClassCode} của bạn.`,
              `You don't have access to materials for class ${urlClassParam}. Showing your enrolled class ${studentOwnClassCode}.`
            )}
          </span>
        </div>
      )}
      {hasApiError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
        >
          <div className="flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
            <span>{tr('Chưa tải được dữ liệu lớp học.', 'Could not load class data.')}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              classesQuery.refetch();
              sessionsQuery.refetch();
              homeworksQuery.refetch();
            }}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-red-800"
          >
            <RotateCcw className="h-3 w-3" />
            {tr('Thử lại', 'Retry')}
          </button>
        </div>
      )}

      {/* Multi-class switcher pills for students enrolled in > 1 live class */}
      {user?.role === 'student' && studentEnrolledCodes.length > 1 && (
        <div
          data-testid="student-classroom-switcher"
          className="flex flex-wrap items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 shadow-2xs"
        >
          <span className="text-[11px] font-bold text-stone-500">
            {tr('Lớp của em:', 'My classes:')}
          </span>
          {studentEnrolledCodes.map((code) => {
            const isCurrent = code === activeClassCode;
            return (
              <button
                key={code}
                type="button"
                data-testid={`student-classroom-tab-${code}`}
                onClick={() => {
                  didAutoSelectSessionRef.current = false;
                  setActiveExerciseLessonNum(null);
                  navigate(`/classrooms?class=${encodeURIComponent(code)}`);
                }}
                className={`rounded-lg px-2.5 py-1 font-mono text-xs font-bold transition-colors ${
                  isCurrent
                    ? 'bg-red-800 text-white shadow-2xs'
                    : 'border border-stone-200 bg-stone-50 text-stone-700 hover:border-red-300 hover:text-red-800'
                }`}
              >
                {code}
              </button>
            );
          })}
        </div>
      )}

      {/* Section 1: Strictly Live Classroom Info (No Video Course Promotions) */}
      <div
        data-testid="live-classroom-card"
        className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xs sm:p-4"
      >
        {assignedClass ? (
          <>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-900">
                  <Users className="h-3.5 w-3.5 text-red-800" />
                  {tr('LỚP TRỰC TIẾP', 'LIVE CLASS')}
                </span>
                <span className="rounded-lg bg-stone-100 px-2 py-0.5 font-mono text-xs font-bold text-stone-700">
                  {tr('Mã lớp:', 'Class Code:')} {assignedClass.id}
                </span>
              </div>

              <h1 className="mt-1.5 font-display text-base font-bold text-stone-900 sm:text-lg">
                {assignedClass.name}
              </h1>

              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <div className="flex items-start gap-2 rounded-xl border border-stone-200 bg-stone-50 p-2 sm:p-2.5">
                  <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-red-800" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10.5px] text-stone-500">
                      {tr('Giáo viên phụ trách', 'Assigned Teacher')}
                    </p>
                    <p className="break-words text-xs font-bold text-stone-900">
                      {assignedClass.teacher_name || tr('Chưa phân công giáo viên', 'No teacher assigned yet')}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-xl border border-stone-200 bg-stone-50 p-2 sm:p-2.5">
                  <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10.5px] text-stone-500">
                      {tr('Lịch học chính thức', 'Official Schedule')}
                    </p>
                    <p
                      data-testid="student-classroom-schedule-text"
                      className="break-words text-xs font-bold text-stone-900"
                    >
                      {assignedClass.scheduleStatus === 'confirmed' &&
                      assignedClass.officialScheduleText
                        ? translateScheduleText(assignedClass.officialScheduleText, lang)
                        : tr('Chưa có lịch học chính thức', 'No official schedule yet')}
                    </p>
                  </div>
                </div>
              </div>

              {assignedClass.nextSession && (() => {
                const isNextCancelled =
                  Boolean(assignedClass.nextSession.isCancelled) ||
                  assignedClass.nextSession.status === 'postponed' ||
                  assignedClass.nextSession.status === 'cancelled';
                const safeMeetUrl = isNextCancelled
                  ? ''
                  : sanitizeMeetingUrl(assignedClass.nextSession.meetingUrl);
                return (
                  <div
                    data-testid="student-classroom-next-session-banner"
                    className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                      isNextCancelled
                        ? 'border-stone-200 bg-stone-50 text-stone-700'
                        : 'border-emerald-200 bg-emerald-50/70'
                    }`}
                  >
                    <div>
                      <p
                        className={`font-bold ${
                          isNextCancelled ? 'text-stone-700' : 'text-emerald-950'
                        }`}
                      >
                        {isNextCancelled
                          ? tr('Buổi học tạm hoãn:', 'Session postponed:')
                          : tr('Buổi học tiếp theo:', 'Next session:')}{' '}
                        <span className={isNextCancelled ? 'line-through' : undefined}>
                          {translateDayLabel(assignedClass.nextSession.dayLabel, lang)},{' '}
                          {assignedClass.nextSession.sessionDate} ({assignedClass.nextSession.startTime}–
                          {assignedClass.nextSession.endTime})
                        </span>
                      </p>
                      {assignedClass.nextSession.note && (
                        <p
                          className={`text-[11px] ${
                            isNextCancelled ? 'text-stone-600' : 'text-emerald-800'
                          }`}
                        >
                          {assignedClass.nextSession.note}
                        </p>
                      )}
                    </div>
                    {safeMeetUrl ? (
                      <a
                        href={safeMeetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="student-classroom-join-meeting-btn"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-900"
                      >
                        {tr('Vào phòng học →', 'Join Room →')}
                      </a>
                    ) : null}
                  </div>
                );
              })()}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5">
              <button
                type="button"
                data-testid="classroom-open-chat-btn"
                onClick={() => navigate(`/chat?room=class:${assignedClass.id}`)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-red-900"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {tr(`Chat lớp ${assignedClass.id}`, `Class ${assignedClass.id} Chat`)}
              </button>

              {attendanceQuery.data?.summary && (
                <span
                  data-testid="student-attendance-summary-badge"
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-900"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  {tr('Chuyên cần:', 'Attendance:')}{' '}
                  {attendanceQuery.data.summary.present + attendanceQuery.data.summary.late}/
                  {Math.max(1, attendanceQuery.data.summary.total)}{' '}
                  {tr('buổi', 'sessions')}
                </span>
              )}
            </div>
          </>
        ) : (
          /* Honest Empty State when student is NOT assigned to any live class */
          <div
            data-testid="unassigned-class-empty-state"
            className="flex flex-col items-start justify-center py-3"
          >
            <p className="font-display text-sm font-bold text-stone-900 sm:text-base">
              {tr(
                'Em chưa được xếp vào lớp học trực tiếp.',
                'You are not assigned to a live class yet.'
              )}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="unassigned-class-contact-btn"
                onClick={() => navigate('/chat')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-900"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {tr('Liên hệ Học vụ', 'Contact Academic Office')}
              </button>
              {studentOnlineCourses.length > 0 && (
                <button
                  type="button"
                  data-testid="unassigned-class-go-learning-btn"
                  onClick={() => navigate('/learning')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-950 hover:bg-amber-100"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  {tr('Học khóa video của em', 'Go to My Video Courses')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Section 1.5: Replay Videos Table (Video xem lại buổi học) */}
      {assignedClass && (
        <div
          data-testid="student-recordings-section"
          className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xs sm:p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Video className="h-4 w-4 shrink-0 text-red-800" />
              <h2 className="font-display text-sm font-bold text-stone-900 sm:text-base">
                {tr('Video xem lại buổi học', 'Class Replay Videos')}
              </h2>
            </div>
            <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-900">
              {recordingSessions.length} {tr('video', 'videos')}
            </span>
          </div>

          {recordingSessions.length === 0 ? (
            <p
              data-testid="student-recordings-empty"
              className="mt-2 rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-500"
            >
              {tr(
                'Chưa có video xem lại nào. Khi giáo viên cập nhật link buổi học, danh sách sẽ hiển thị tại đây.',
                'No replay videos yet. When your teacher adds a replay link, it will appear here.'
              )}
            </p>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="mt-2.5 hidden overflow-x-auto sm:block">
                <table
                  data-testid="student-recordings-table"
                  className="w-full border-collapse text-left text-xs"
                >
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50 text-[11px] font-bold uppercase tracking-wide text-stone-600">
                      <th className="px-3 py-2">{tr('Buổi', 'Session')}</th>
                      <th className="px-3 py-2">{tr('Ngày học', 'Date')}</th>
                      <th className="px-3 py-2">{tr('Nội dung buổi học', 'Lesson summary')}</th>
                      <th className="px-3 py-2 text-right">{tr('Xem video', 'Watch')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {visibleRecordingSessions.map((item) => (
                      <tr key={`rec-row-${item.sessionNum}`} className="hover:bg-stone-50/70">
                        <td className="whitespace-nowrap px-3 py-2 font-bold text-stone-900">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSessionNum(item.sessionNum);
                              setActiveExerciseLessonNum(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-0.5 text-xs font-bold text-red-900 hover:bg-red-100"
                          >
                            {tr(`Buổi ${item.sessionNum}`, `Session ${item.sessionNum}`)}
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-stone-600">
                          {item.dateDisplay || '—'}
                        </td>
                        <td className="max-w-md px-3 py-2 text-stone-700">
                          <p className="truncate font-semibold text-stone-900">{item.title}</p>
                          {item.summary && (
                            <p className="truncate text-[11px] text-stone-500">{item.summary}</p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          <a
                            href={item.recUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid={`student-recording-link-${item.sessionNum}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-red-800 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-900"
                          >
                            <Video className="h-3 w-3 shrink-0" />
                            <span>
                              {tr('Xem video', 'Watch')} ({item.sourceLabel}) →
                            </span>
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List (0 horizontal overflow on 320px/390px) */}
              <div
                data-testid="student-recordings-mobile-list"
                className="mt-2.5 space-y-2 sm:hidden"
              >
                {visibleRecordingSessions.map((item) => (
                  <div
                    key={`rec-mob-${item.sessionNum}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/70 p-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSessionNum(item.sessionNum);
                            setActiveExerciseLessonNum(null);
                          }}
                          className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-900"
                        >
                          {tr(`Buổi ${item.sessionNum}`, `S${item.sessionNum}`)}
                        </button>
                        {item.dateDisplay && (
                          <span className="font-mono text-[10.5px] text-stone-500">
                            {item.dateDisplay}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-xs font-bold text-stone-900">
                        {item.title}
                      </p>
                      {item.summary && (
                        <p className="truncate text-[11px] text-stone-500">{item.summary}</p>
                      )}
                    </div>
                    <a
                      href={item.recUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`student-recording-mobile-link-${item.sessionNum}`}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-900"
                    >
                      <Video className="h-3 w-3 shrink-0" />
                      <span>{tr('Xem', 'Watch')}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </div>
                ))}
              </div>

              {recordingSessions.length > 5 && (
                <div className="mt-2.5 text-center">
                  <button
                    type="button"
                    data-testid="student-recordings-toggle-more-btn"
                    onClick={() => setShowAllRecordings((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-bold text-stone-700 hover:bg-stone-100"
                  >
                    {showAllRecordings
                      ? tr('Thu gọn', 'Show less')
                      : tr(
                          `Xem thêm (${recordingSessions.length - 5} buổi)`,
                          `Show ${recordingSessions.length - 5} more`
                        )}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Section 2: Classroom Sessions & Assigned Exercises */}
      {assignedClass && (
        <div className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xs sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-2.5">
            <div>
              <h2 className="font-display text-sm font-bold text-stone-900 sm:text-base">
                {tr(`Buổi học & Bài tập lớp ${assignedClass.id}`, `Sessions & Homework — Class ${assignedClass.id}`)}
              </h2>
              {activeSession && (
                <p className="text-[11px] font-medium text-stone-500 lg:hidden">
                  {tr('Đang xem: Buổi', 'Viewing: Session')}{' '}
                  {activeSession.sessionNum || activeSession.session_num} —{' '}
                  {activeSession.title || activeSession.session_title}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-bold text-stone-700">
                {sessions.length} {tr('buổi', 'sessions')}
              </span>
              {sessions.length > 1 && (
                <button
                  type="button"
                  data-testid="toggle-mobile-session-list-btn"
                  onClick={() => setMobileSessionsExpanded((prev) => !prev)}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-bold text-stone-700 lg:hidden"
                >
                  <span>
                    {mobileSessionsExpanded
                      ? tr('Thu gọn buổi', 'Hide sessions')
                      : tr('Chọn buổi học', 'Select session')}
                  </span>
                  {mobileSessionsExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3.5 lg:grid-cols-12">
            {/* Session Timeline Selector: Compact horizontal strip on mobile (unless expanded), full list on desktop */}
            <div
              data-testid="classroom-session-selector"
              className={
                mobileSessionsExpanded
                  ? 'max-h-60 space-y-1.5 overflow-y-auto lg:col-span-4 lg:max-h-none lg:overflow-visible'
                  : 'flex items-center gap-1.5 overflow-x-auto pb-1 lg:col-span-4 lg:block lg:space-y-1.5 lg:overflow-visible lg:pb-0'
              }
            >
              {sessions.length === 0 ? (
                <p className="rounded-xl bg-stone-50 p-3 text-xs text-stone-500">
                  {tr('Chưa có buổi học nào được cập nhật.', 'No sessions updated yet.')}
                </p>
              ) : (
                sessions.map((session) => {
                  const sNum = session.sessionNum || session.session_num || 1;
                  const activeNum = activeSession?.sessionNum || activeSession?.session_num || 1;
                  const isSelected = Number(sNum) === Number(activeNum);
                  return (
                    <button
                      key={session.id || sNum}
                      type="button"
                      data-testid={`session-item-${sNum}`}
                      onClick={() => {
                        setSelectedSessionNum(sNum);
                        setActiveExerciseLessonNum(null);
                        setMobileSessionsExpanded(false);
                      }}
                      className={`flex items-center gap-2 rounded-xl border text-left transition-all ${
                        mobileSessionsExpanded
                          ? 'w-full p-2.5'
                          : 'shrink-0 px-2.5 py-1.5 lg:w-full lg:p-2.5'
                      } ${
                        isSelected
                          ? 'border-red-300 bg-red-50/90 shadow-2xs'
                          : 'border-stone-200 bg-white hover:bg-stone-50'
                      }`}
                    >
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-display text-xs font-bold lg:h-8 lg:w-8 ${
                          isSelected
                            ? 'bg-red-800 text-white'
                            : 'bg-stone-100 text-stone-700'
                        }`}
                      >
                        {isEn ? `S${sNum}` : `B${sNum}`}
                      </div>
                      <div
                        className={`min-w-0 flex-1 ${
                          mobileSessionsExpanded ? 'block' : 'hidden lg:block'
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <p className="truncate text-xs font-bold text-stone-900">
                            {session.title || session.session_title}
                          </p>
                          {Boolean(sanitizeMeetingUrl(session.recording_url || session.recordingUrl || '')) && (
                            <Video
                              className="h-3 w-3 shrink-0 text-red-700"
                              aria-label={tr('Có video xem lại', 'Has replay video')}
                            />
                          )}
                        </div>
                        <p className="text-[11px] text-stone-500">
                          {(session.exercises || []).filter((ex) => user?.role !== 'student' || ex.status !== 'draft').length} {tr('bài tập', 'exercises')}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Active Session Details & Exercises (8 cols) */}
            <div className="lg:col-span-8">
              {activeSession ? (
                <div className="rounded-xl bg-stone-50/50 p-2.5 sm:rounded-2xl sm:border sm:border-stone-200 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      data-testid="active-session-badge"
                      className="rounded-md bg-red-800 px-2 py-0.5 text-[10.5px] font-bold text-white"
                    >
                      {tr('BUỔI', 'SESSION')} {activeSession.sessionNum || activeSession.session_num}
                    </span>
                    <span className="text-xs font-semibold text-stone-600">
                      {tr('GV:', 'Teacher:')}{' '}
                      {assignedClass.teacher_name || tr('Chưa phân công giáo viên', 'No teacher assigned yet')}
                    </span>
                  </div>

                  <h3 className="mt-1.5 font-display text-sm font-bold text-stone-900 sm:text-base">
                    {activeSession.title || activeSession.session_title}
                  </h3>
                  {activeSession.summary && (
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-stone-700">
                      {renderTextWithClickableLinks(activeSession.summary)}
                    </p>
                  )}

                  {activeSessionRecUrl && (
                    <div
                      data-testid="student-active-session-recording-card"
                      className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-1.5 font-bold text-red-950">
                        <Video className="h-4 w-4 shrink-0 text-red-700" />
                        <span className="truncate">
                          {tr(
                            `Video xem lại Buổi ${activeSession.sessionNum || activeSession.session_num}`,
                            `Session ${activeSession.sessionNum || activeSession.session_num} Replay`
                          )}{' '}
                          ({formatRecordingSourceLabel(activeSessionRecUrl, lang === 'en' ? 'en' : 'vi')})
                        </span>
                      </div>
                      <a
                        href={activeSessionRecUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="student-active-session-recording-btn"
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
                      >
                        <span>{tr('Mở video →', 'Open video →')}</span>
                      </a>
                    </div>
                  )}

                  {/* Exercises List */}
                  <div className="mt-3 space-y-2.5">
                    <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-700">
                      <FileCheck2 className="h-3.5 w-3.5 text-red-800" />
                      {tr('Bài tập được giao', 'Assigned Exercises')} (
                      {
                        (activeSession.exercises || []).filter(
                          (ex) => user?.role !== 'student' || ex.status !== 'draft'
                        ).length
                      }
                      )
                    </h4>

                    {(activeSession.exercises || [])
                      .filter((ex) => user?.role !== 'student' || ex.status !== 'draft')
                      .map((ex, idx) => {
                        const sNum = Number(
                          activeSession.sessionNum || activeSession.session_num || 1
                        );
                        const exNum = Number(ex.num || idx + 1);
                        const liveLessonNum = sNum * 100 + exNum;
                        const liveCourseId = `CLASS_${assignedClass.id.toUpperCase()}`;

                        // Match ONLY live-classroom homework for this class & session/exercise, NEVER video-course homework
                        const matchedHw = (homeworksQuery.data || []).find((h) => {
                          const hCourseId = String(h.course_id || '').trim().toUpperCase();
                          const isSameLiveClass =
                            hCourseId === liveCourseId ||
                            (!hCourseId &&
                              String(h.class_code || '').trim().toUpperCase() ===
                                assignedClass.id.toUpperCase());
                          if (!isSameLiveClass) return false;
                          return (
                            Number(h.lesson_num) === liveLessonNum ||
                            (exNum === 1 && Number(h.lesson_num) === sNum)
                          );
                        });

                        const isDrawerOpen = activeExerciseLessonNum === liveLessonNum;
                        const teacherAttachments = Array.isArray(ex.attachments)
                          ? ex.attachments
                          : [];

                        return (
                          <div key={ex.id || exNum} className="space-y-2">
                            <div
                              data-testid={`classroom-exercise-${liveLessonNum}`}
                              className="space-y-2.5 rounded-xl border border-stone-200 bg-white p-3 shadow-2xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2.5">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="text-xs font-bold text-stone-900">
                                      {formatExerciseDisplayTitle(ex, idx, tr)}
                                    </p>
                                    {ex.dueDate && (
                                      <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700">
                                        {tr('Hạn nộp:', 'Due:')} {ex.dueDate}
                                      </span>
                                    )}
                                    {matchedHw?.status === 'graded' ? (
                                      <span
                                        data-testid={`classroom-hw-status-${liveLessonNum}`}
                                        className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800"
                                      >
                                        <CheckCircle2 className="h-3 w-3" />
                                        {typeof matchedHw.score === 'number' &&
                                        Number.isFinite(matchedHw.score)
                                          ? `${tr('Đã chấm:', 'Graded:')} ${matchedHw.score}/10`
                                          : tr('Đã chấm', 'Graded')}
                                      </span>
                                    ) : matchedHw?.status === 'revision_requested' ? (
                                      <span
                                        data-testid={`classroom-hw-status-${liveLessonNum}`}
                                        className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-900"
                                      >
                                        <AlertCircle className="h-3 w-3" />
                                        {tr('Cần sửa', 'Revision requested')}
                                      </span>
                                    ) : matchedHw ? (
                                      <span
                                        data-testid={`classroom-hw-status-${liveLessonNum}`}
                                        className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800"
                                      >
                                        <Clock className="h-3 w-3" />
                                        {tr(`Đã nộp (Lớp ${assignedClass.id})`, `Submitted (Class ${assignedClass.id})`)}
                                      </span>
                                    ) : (
                                      <span
                                        data-testid={`classroom-hw-status-${liveLessonNum}`}
                                        className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900"
                                      >
                                        <Sparkles className="h-3 w-3" />
                                        {tr('Cần hoàn thành', 'To Do')}
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 whitespace-pre-wrap text-xs text-stone-600">
                                    {renderTextWithClickableLinks(ex.prompt || ex.instruction)}
                                  </p>
                                </div>

                                <button
                                  type="button"
                                  data-testid={`classroom-open-hw-btn-${liveLessonNum}`}
                                  onClick={() =>
                                    setActiveExerciseLessonNum(
                                      isDrawerOpen ? null : liveLessonNum
                                    )
                                  }
                                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
                                >
                                  <BookOpen className="h-3.5 w-3.5" />
                                  <span>
                                    {isDrawerOpen
                                      ? tr('Đóng', 'Close')
                                      : matchedHw
                                        ? tr('Xem bài nộp', 'View Work')
                                        : tr('Nộp bài', 'Submit')}
                                  </span>
                                </button>
                              </div>

                              {/* C4: Teacher Exercise Attachments right below prompt (separate from student HomeworkPanel) */}
                              {teacherAttachments.length > 0 && (
                                <div
                                  data-testid={`student-exercise-attachments-block-${liveLessonNum}`}
                                  className="space-y-1.5 rounded-xl border border-stone-200 bg-stone-50/80 p-2.5"
                                >
                                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-stone-800">
                                    <Paperclip className="h-3.5 w-3.5 text-red-800" />
                                    <span>
                                      {tr(
                                        `Tài liệu đề bài từ giáo viên (${teacherAttachments.length} tệp)`,
                                        `Teacher exercise files (${teacherAttachments.length})`
                                      )}
                                    </span>
                                  </p>
                                  <div className="space-y-2">
                                    {teacherAttachments.map((att) => {
                                      const resolvedUrl = resolveUploadedMediaUrl(att.url);
                                      const safeUrl = isSafeAttachmentUrl(resolvedUrl);
                                      const mimeLower = (att.mimeType || '').toLowerCase();
                                      const nameLower = (att.name || '').toLowerCase();
                                      const isImage =
                                        mimeLower.startsWith('image/') ||
                                        /\.(jpg|jpeg|png|webp|gif|heic|heif)$/i.test(nameLower);
                                      const isPdf =
                                        mimeLower.includes('pdf') ||
                                        nameLower.endsWith('.pdf');
                                      const isAudio =
                                        mimeLower.startsWith('audio/') ||
                                        /\.(mp3|m4a|wav|aac|ogg)$/i.test(nameLower);
                                      const isVideo =
                                        mimeLower.startsWith('video/') ||
                                        /\.(mp4|mov|webm)$/i.test(nameLower);

                                      return (
                                        <div
                                          key={att.id}
                                          data-testid={`student-exercise-attachment-${att.id}`}
                                          className="space-y-2 rounded-lg border border-stone-200 bg-white p-2 text-xs"
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex min-w-0 flex-1 items-center gap-2">
                                              {isImage && safeUrl ? (
                                                <img
                                                  src={resolvedUrl}
                                                  alt={att.name}
                                                  className="h-9 w-9 shrink-0 rounded object-cover"
                                                />
                                              ) : (
                                                <FileText className="h-4 w-4 shrink-0 text-red-800" />
                                              )}
                                              <div className="min-w-0 flex-1">
                                                <p className="truncate font-bold text-stone-900">
                                                  {att.name}
                                                </p>
                                                <p className="text-[10px] text-stone-500">
                                                  {formatBytes(att.sizeBytes || 0)}
                                                </p>
                                              </div>
                                            </div>

                                            <div className="flex shrink-0 items-center gap-1.5">
                                              {(isImage || isPdf) && safeUrl && (
                                                <button
                                                  type="button"
                                                  data-testid={`student-preview-attachment-btn-${att.id}`}
                                                  onClick={() => setPreviewAttachment(att)}
                                                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-800 hover:bg-stone-50"
                                                >
                                                  <ZoomIn className="h-3.5 w-3.5" />
                                                  <span>
                                                    {isPdf
                                                      ? tr('Xem PDF', 'View PDF')
                                                      : tr('Xem ảnh', 'View Image')}
                                                  </span>
                                                </button>
                                              )}
                                              {safeUrl ? (
                                                <a
                                                  href={resolvedUrl}
                                                  download={att.name}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  data-testid={`student-download-attachment-btn-${att.id}`}
                                                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-900 hover:bg-red-100"
                                                >
                                                  <Download className="h-3.5 w-3.5" />
                                                  <span>{tr('Tải về', 'Download')}</span>
                                                </a>
                                              ) : resolvedUrl ? (
                                                <span
                                                  data-testid={`student-unsafe-attachment-label-${att.id}`}
                                                  aria-disabled="true"
                                                  className="inline-flex cursor-not-allowed items-center gap-1 rounded-lg border border-stone-200 bg-stone-100 px-2.5 py-1 text-[11px] font-semibold text-stone-500"
                                                >
                                                  {tr('Liên kết không an toàn', 'Unsafe link')}
                                                </span>
                                              ) : null}
                                            </div>
                                          </div>

                                          {isAudio && safeUrl && (
                                            <audio
                                              controls
                                              src={resolvedUrl}
                                              data-testid={`student-exercise-audio-player-${att.id}`}
                                              className="h-9 w-full"
                                            />
                                          )}

                                          {isVideo && safeUrl && (
                                            <video
                                              controls
                                              src={resolvedUrl}
                                              data-testid={`student-exercise-video-player-${att.id}`}
                                              className="max-h-56 w-full rounded-lg bg-black"
                                            />
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>

                            {isDrawerOpen && (
                              <HomeworkPanel
                                key={`${liveCourseId}:${liveLessonNum}`}
                                courseId={liveCourseId}
                                lessonNum={liveLessonNum}
                                lessonTitle={tr(
                                  `Lớp ${assignedClass.id} · Buổi ${sNum} · ${ex.title}`,
                                  `Class ${assignedClass.id} · Session ${sNum} · ${ex.title}`
                                )}
                                classCode={assignedClass.id}
                                homeworkAssignment={{
                                  assigned: true,
                                  mandatory: true,
                                  title: ex.title,
                                  instructions:
                                    ex.prompt ||
                                    ex.instruction ||
                                    tr(
                                      'Hoàn thành bài luyện tập của buổi học.',
                                      'Complete the practice exercise for this session.'
                                    ),
                                  allowedTypes:
                                    ex.submissionType === 'audio'
                                      ? ['audio', 'text']
                                      : ex.submissionType === 'text'
                                        ? ['text']
                                        : ex.submissionType === 'file'
                                          ? ['image', 'pdf', 'video', 'text']
                                          : ['audio', 'image', 'pdf', 'video', 'text'],
                                  deadline: ex.dueDate || null,
                                  maxFiles: 5,
                                }}
                                existingSubmission={matchedHw || null}
                                isSubmitting={submitLiveClassHwMutation.isPending}
                                onSubmitHomework={async ({
                                  file,
                                  fileName,
                                  files,
                                  note,
                                  submissionMode,
                                  textAnswer,
                                  onProgress,
                                }) => {
                                  await submitLiveClassHwMutation.mutateAsync({
                                    lessonNum: liveLessonNum,
                                    lessonTitle: tr(
                                      `Lớp ${assignedClass.id} · Buổi ${sNum} · ${ex.title}`,
                                      `Class ${assignedClass.id} · Session ${sNum} · ${ex.title}`
                                    ),
                                    studentNote: note,
                                    file,
                                    fileName,
                                    files,
                                    maxFiles: 5,
                                    submissionMode,
                                    textAnswer,
                                    onProgress,
                                  });
                                }}
                              />
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Student Exercise Attachment Preview Modal (Image / PDF) */}
      {previewAttachment && (
        <div
          data-testid="student-attachment-preview-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-stone-200 bg-white p-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-2.5">
              <div>
                <h3 className="font-display text-sm font-bold text-stone-900">
                  {previewAttachment.name}
                </h3>
                <p className="text-[11px] text-stone-500">
                  {formatBytes(previewAttachment.sizeBytes || 0)}
                </p>
              </div>
              <button
                type="button"
                aria-label={tr('Đóng xem trước tài liệu', 'Close attachment preview')}
                onClick={() => setPreviewAttachment(null)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-[70vh] overflow-auto">
              {(() => {
                const previewResolvedUrl = resolveUploadedMediaUrl(previewAttachment.url);
                if (!isSafeAttachmentUrl(previewResolvedUrl)) {
                  return (
                    <div
                      data-testid="student-unsafe-preview-notice"
                      className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-center text-xs font-semibold text-stone-600"
                    >
                      {tr(
                        'Không thể xem trước tệp do đường dẫn không an toàn.',
                        'Cannot preview file due to an unsafe URL.'
                      )}
                    </div>
                  );
                }
                const isPreviewImg =
                  (previewAttachment.mimeType || '').toLowerCase().startsWith('image/') ||
                  /\.(jpg|jpeg|png|webp|gif|heic|heif)$/i.test(previewAttachment.name);
                return isPreviewImg ? (
                  <img
                    src={previewResolvedUrl}
                    alt={previewAttachment.name}
                    className="mx-auto max-h-[60vh] rounded-xl object-contain"
                  />
                ) : (
                  <iframe
                    title={previewAttachment.name}
                    src={previewResolvedUrl}
                    className="h-[60vh] w-full rounded-xl border border-stone-200"
                  />
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};


