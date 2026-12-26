import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  PlayCircle,
  Bell,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Sparkles,
  BookOpenCheck,
  Trophy,
  Gamepad2,
  Shapes,
  ChevronRight,
  MessageSquare,
  Compass,
} from 'lucide-react';
import { KtnApiError, ktnApi, getServerNowMs } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import {
  DEMO_CLASSES,
  DEMO_CLASS_SESSIONS,
  DEMO_COURSES,
  DEMO_HOMEWORKS,
  DEMO_LESSONS,
  DEMO_NOTIFICATIONS,
} from '@/lib/demoData';
import {
  computeCourseExpirationInfo,
  formatRelativeTime,
  resolveHomeworkLink,
  resolveNotificationLink,
} from '@/lib/utils';
import {
  KtnClassItem,
  KtnClassSession,
  KtnCourse,
  KtnHomework,
  KtnLessonUnit,
  KtnNotification,
  KtnStudentRecord,
  OnlineCourseEntitlement,
} from '@/types/ktn.types';
import {
  SectionHeading,
  CompactListItem,
  MobileTaskList,
} from '@/components/shared/CompactUi';
import {
  useI18n,
  translateCourseTitle,
  translateNotificationItem,
} from '@/i18n';
import {
  buildSmartPriorityHomeworks,
  filterStudentEnrolledClasses,
  formatCompactHomeworkLabel,
  pickNextUpcomingClass,
  resolveStudentEnrolledClassCodes,
  resolveStudentFlowState,
  resolveStudentOnlineCourses,
} from '../utils/studentFlowUtils';
import { StudentScheduleCalendar } from './StudentScheduleCalendar';
import { StudentParentMeetingBanner } from '@/features/parent-meetings/StudentParentMeetingBanner';

const ExpiringCourseCountdownBadge: React.FC<{
  entitlement: OnlineCourseEntitlement | null;
  lang: 'vi' | 'en';
  initialNowMs: number;
}> = React.memo(({ entitlement, lang, initialNowMs }) => {
  const [tickNowMs, setTickNowMs] = useState<number>(initialNowMs);
  useEffect(() => {
    setTickNowMs(initialNowMs);
  }, [initialNowMs, entitlement?.limitTime, entitlement?.expiresAt]);
  const expInfo = useMemo(
    () => computeCourseExpirationInfo(entitlement, tickNowMs, lang),
    [entitlement, tickNowMs, lang]
  );
  useEffect(() => {
    if (expInfo.statusKey !== 'expiring_soon') return;
    const timer = window.setInterval(() => {
      setTickNowMs(getServerNowMs());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expInfo.statusKey]);

  return (
    <span
      data-testid="dashboard-course-expiration-badge"
      className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
        expInfo.isExpired
          ? 'bg-red-100 text-red-900'
          : expInfo.statusKey === 'expiring_soon'
          ? 'bg-amber-100 font-mono text-amber-900'
          : 'bg-stone-100 text-stone-700'
      }`}
    >
      {expInfo.studentCardText}
    </span>
  );
});
ExpiringCourseCountdownBadge.displayName = 'ExpiringCourseCountdownBadge';

export const StudentHome: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const completedLessons = useUiStore((s) => s.completedLessons);
  const { lang, isEn, tr } = useI18n();
  const lastFocusSyncAtRef = useRef<number>(0);

  // Canonical in-app Flashcard route (#/flashcards inside KTN PWA, with 'disabled' fallback)
  const flashcardUrl = useMemo(() => {
    const envUrl = import.meta.env.VITE_KTN_FLASHCARD_URL;
    if (typeof envUrl === 'string' && envUrl.trim()) {
      const trimmed = envUrl.trim();
      if (trimmed === 'disabled' || trimmed === 'none') return '';
      if (!trimmed.includes('github.io')) return trimmed;
    }
    if (typeof window !== 'undefined') {
      const winUrl = (window as unknown as { __KTN_FLASHCARD_URL__?: string })
        .__KTN_FLASHCARD_URL__;
      if (typeof winUrl === 'string' && winUrl.trim()) {
        const trimmed = winUrl.trim();
        if (trimmed === 'disabled' || trimmed === 'none') return '';
        if (!trimmed.includes('github.io')) return trimmed;
      }
    }
    return '#/flashcards';
  }, []);

  // 1. Fresh student profile (authoritative enrolledClasses + online_courses with expiration)
  const studentMeQuery = useQuery<KtnStudentRecord>({
    queryKey: ['ktn-student-me', user?.email, isDemoMode],
    queryFn: async () => ktnApi.getStudentMe(),
    enabled: Boolean(user?.email) && !isDemoMode,
    retry: false,
  });

  // Resolve ALL enrolled live classes (supports 0, 1, or multiple classes; respects demo personas strictly)
  const enrolledClassCodes = useMemo(
    () => resolveStudentEnrolledClassCodes(user, studentMeQuery.data, isDemoMode),
    [user, studentMeQuery.data, isDemoMode]
  );

  const liveOnlineCourses = useMemo<OnlineCourseEntitlement[]>(
    () => resolveStudentOnlineCourses(user, studentMeQuery.data, isDemoMode),
    [user, studentMeQuery.data, isDemoMode]
  );

  // Keep global auth session metadata (sidebar, header subtitle, profile) in sync
  // whenever authoritative /students/me reflects live admin class or course changes.
  useEffect(() => {
    if (isDemoMode || !user || user.role !== 'student') return;
    const me = studentMeQuery.data;
    if (!me || typeof me !== 'object' || (typeof me.email !== 'string' && typeof me.code !== 'string')) {
      return;
    }
    const nextClassCode = enrolledClassCodes[0] || null;
    const prevClasses = resolveStudentEnrolledClassCodes(user, null, false);
    const prevCourses = Array.isArray(user.onlineCourses) ? user.onlineCourses : [];
    const classesChanged =
      prevClasses.join(',') !== enrolledClassCodes.join(',') ||
      (user.classCode || null) !== nextClassCode;
    const coursesChanged =
      prevCourses.map((c) => `${c.id}:${c.expiresAt || ''}:${c.isExpired ? 1 : 0}`).join('|') !==
      liveOnlineCourses.map((c) => `${c.id}:${c.expiresAt || ''}:${c.isExpired ? 1 : 0}`).join('|');

    if (!classesChanged && !coursesChanged) return;
    const nextFlow = resolveStudentFlowState({
      enrolledClassCodes,
      entitledCourses: liveOnlineCourses,
    });
    const updatedUser = {
      ...user,
      classCode: nextClassCode,
      enrolledClasses: enrolledClassCodes,
      hasLiveClass: nextFlow.hasLiveClass,
      hasOnlineCourses: nextFlow.hasOnlineCourses,
      onlineCourses: liveOnlineCourses,
      studentCase: nextFlow.studentCase,
    };
    useAuthStore.setState((state) => ({
      user: state.user?.email === user.email ? updatedUser : state.user,
      authUser: state.authUser?.email === user.email ? updatedUser : state.authUser,
    }));
  }, [isDemoMode, user, studentMeQuery.data, enrolledClassCodes, liveOnlineCourses]);

  // 2. Fetch courses catalog ONLY when student has entitled video courses and NO live class
  const hasLiveClassEnrolled = enrolledClassCodes.length > 0;
  const hasAnyCourseEntitlement = isDemoMode
    ? user?.hasOnlineCourses !== false &&
      (Array.isArray(user?.onlineCourses) ? user.onlineCourses.length > 0 : true)
    : liveOnlineCourses.length > 0;

  const coursesCatalogQuery = useQuery<KtnCourse[]>({
    queryKey: ['ktn-courses-catalog', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_COURSES;
      return ktnApi.getCourses();
    },
    enabled: hasAnyCourseEntitlement && (Boolean(user) || isDemoMode),
  });

  // 3. Fetch full class schedule data (scheduleConfig + upcomingSessions + nextSession) ONLY when enrolled in >= 1 class
  // Shares cache key ['ktn-classes', user?.email, isDemoMode] with ClassroomsPage to avoid duplicate requests
  const classesQuery = useQuery<KtnClassItem[]>({
    queryKey: ['ktn-classes', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_CLASSES;
      return ktnApi.getClasses();
    },
    enabled: enrolledClassCodes.length > 0 && (Boolean(user) || isDemoMode),
  });

  const enrolledClasses = useMemo(() => {
    if (enrolledClassCodes.length === 0) return [];
    const raw = isDemoMode ? DEMO_CLASSES : classesQuery.data || [];
    return filterStudentEnrolledClasses(raw, enrolledClassCodes);
  }, [enrolledClassCodes, isDemoMode, classesQuery.data]);

  const primaryNextClass = useMemo(
    () => pickNextUpcomingClass(enrolledClasses),
    [enrolledClasses]
  );
  const primaryClassCode = primaryNextClass?.id || enrolledClassCodes[0] || null;

  // 4. Entitled video courses based strictly on user session / studentMe entitlements
  const myVideoCourses = useMemo(() => {
    if (isDemoMode) {
      if (!hasAnyCourseEntitlement) return [];
      if (Array.isArray(user?.onlineCourses) && user.onlineCourses.length > 0) {
        return user.onlineCourses.map((ent) => {
          const matched = DEMO_COURSES.find((c) => c.id === ent.id || c.code === ent.code);
          return (
            matched || {
              id: ent.id,
              code: ent.code || 'COURSE',
              title: ent.title,
              shortTitle: ent.shortTitle || ent.title,
              badge: '',
              lessonsCount: 15,
              price: 0,
              oldPrice: 0,
            }
          );
        });
      }
      return DEMO_COURSES.slice(0, 2);
    }
    const entitledList = liveOnlineCourses;
    if (entitledList.length === 0) return [];
    const catalog = coursesCatalogQuery.data || [];
    return entitledList.map((ent) => {
      const matched = catalog.find((c) => c.id === ent.id || c.code === ent.code);
      return (
        matched || {
          id: ent.id,
          code: ent.code || 'COURSE',
          title: ent.title,
          shortTitle: ent.shortTitle || ent.title,
          badge: '',
          lessonsCount: 15,
          price: 0,
          oldPrice: 0,
        }
      );
    });
  }, [isDemoMode, hasAnyCourseEntitlement, user?.onlineCourses, liveOnlineCourses, coursesCatalogQuery.data]);

  const flowState = useMemo(
    () =>
      resolveStudentFlowState({
        enrolledClassCodes,
        entitledCourses: myVideoCourses,
      }),
    [enrolledClassCodes, myVideoCourses]
  );

  const primaryCourse = myVideoCourses[0] || null;
  const secondaryCourses = useMemo(() => myVideoCourses.slice(1), [myVideoCourses]);

  const primaryCourseEntitlement = useMemo<OnlineCourseEntitlement | null>(() => {
    if (!primaryCourse) return null;
    const found = liveOnlineCourses.find(
      (c) => c.id === primaryCourse.id || c.code === primaryCourse.code
    );
    return (
      found || {
        id: primaryCourse.id,
        code: primaryCourse.code,
        title: primaryCourse.title,
        shortTitle: primaryCourse.shortTitle || primaryCourse.title,
        limitTime: null,
        expiresAt: null,
        isExpired: false,
      }
    );
  }, [primaryCourse, liveOnlineCourses]);

  const [nowMs, setNowMs] = useState<number>(() => getServerNowMs());
  const primaryCourseExpInfo = useMemo(
    () => computeCourseExpirationInfo(primaryCourseEntitlement, nowMs, lang),
    [primaryCourseEntitlement, nowMs, lang]
  );

  useEffect(() => {
    setNowMs(getServerNowMs());
  }, [primaryCourseEntitlement?.limitTime, primaryCourseEntitlement?.expiresAt]);

  useEffect(() => {
    if (primaryCourseExpInfo.statusKey !== 'expiring_soon') return;
    const timer = window.setInterval(() => {
      setNowMs(getServerNowMs());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [primaryCourseExpInfo.statusKey]);

  useEffect(() => {
    if (!flowState.hasLiveClass || primaryCourseExpInfo.statusKey === 'expiring_soon') return;
    const timer = window.setInterval(() => {
      setNowMs(getServerNowMs());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [flowState.hasLiveClass, primaryCourseExpInfo.statusKey]);

  useEffect(() => {
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(getServerNowMs());
        const now = Date.now();
        if (!isDemoMode && user?.email && now - lastFocusSyncAtRef.current >= 15000) {
          lastFocusSyncAtRef.current = now;
          studentMeQuery.refetch();
          if (enrolledClassCodes.length > 0) {
            void queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
          }
        }
      }
    };
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [isDemoMode, user?.email, studentMeQuery, enrolledClassCodes.length, queryClient]);

  // 5. Fetch units for primary entitled course whenever student has an active entitled course (including hybrid Live + Video)
  const unitsQuery = useQuery<KtnLessonUnit[]>({
    queryKey: ['ktn-course-units', primaryCourse?.id, user?.email, isDemoMode],
    queryFn: async () => {
      if (!primaryCourse) return [];
      if (isDemoMode) return DEMO_LESSONS;
      return ktnApi.getCourseUnits(primaryCourse.id);
    },
    enabled:
      hasAnyCourseEntitlement &&
      Boolean(primaryCourse?.id) &&
      !primaryCourseExpInfo.isExpired &&
      (Boolean(user) || isDemoMode),
    retry: false,
  });

  // 6. Homeworks, Class Sessions (all enrolled classes) & Notifications
  const homeworksQuery = useQuery<KtnHomework[]>({
    queryKey: ['ktn-homeworks', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return flowState.hasLiveClass || flowState.hasOnlineCourses ? DEMO_HOMEWORKS : [];
      }
      return ktnApi.getHomeworks();
    },
    enabled:
      (flowState.hasLiveClass || flowState.hasOnlineCourses) &&
      (Boolean(user) || isDemoMode),
  });

  const enrolledCodesKey = enrolledClassCodes.join(',');
  const sessionsMapQuery = useQuery<{
    map: Record<string, KtnClassSession[]>;
    forbiddenCode: string | null;
  }>({
    queryKey: ['ktn-student-calendar-sessions', enrolledCodesKey, user?.email, isDemoMode],
    queryFn: async () => {
      if (enrolledClassCodes.length === 0) return { map: {}, forbiddenCode: null };
      if (isDemoMode) {
        const demoMap: Record<string, KtnClassSession[]> = {};
        for (const code of enrolledClassCodes) {
          demoMap[code] = DEMO_CLASS_SESSIONS.filter(
            (s) => String(s.classCode || '').toUpperCase() === code
          );
        }
        return { map: demoMap, forbiddenCode: null };
      }
      let forbiddenCode: string | null = null;
      const entries = await Promise.all(
        enrolledClassCodes.map(async (cls) => {
          try {
            const list = await ktnApi.getClassSessions(cls);
            return [cls, list] as const;
          } catch (err) {
            if (
              err instanceof KtnApiError &&
              (err.status === 403 ||
                err.code === 'STUDENT_CLASS_SCOPE_FORBIDDEN' ||
                err.code === 'CLASS_ARCHIVED_OR_INACTIVE')
            ) {
              forbiddenCode = cls;
            }
            return [cls, [] as KtnClassSession[]] as const;
          }
        })
      );
      return { map: Object.fromEntries(entries), forbiddenCode };
    },
    enabled: enrolledClassCodes.length > 0 && (Boolean(user) || isDemoMode),
    retry: false,
  });

  const sessionsByClass = useMemo(
    () => sessionsMapQuery.data?.map || {},
    [sessionsMapQuery.data?.map]
  );

  useEffect(() => {
    const forbiddenCode = sessionsMapQuery.data?.forbiddenCode;
    if (!forbiddenCode) return;
    void useAuthStore.getState().refreshPermissions?.().catch(() => null);
    queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-student-me'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
    queryClient.removeQueries({ queryKey: ['ktn-class-sessions', forbiddenCode] });
  }, [sessionsMapQuery.data?.forbiddenCode, queryClient]);

  const notificationsQuery = useQuery<{
    notifications: KtnNotification[];
    readIds: string[];
  }>({
    queryKey: ['ktn-notifications', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        if (flowState.studentCase === 'unassigned') {
          return { notifications: [], readIds: [] };
        }
        return {
          notifications: DEMO_NOTIFICATIONS,
          readIds: DEMO_NOTIFICATIONS.filter((n) => n.read).map((n) => n.id),
        };
      }
      return ktnApi.getNotifications({ limit: 50, offset: 0 });
    },
    enabled: Boolean(user) || isDemoMode,
    staleTime: 10000,
  });

  const markReadMutation = useMutation({
    mutationFn: async (notifId: string) => {
      if (isDemoMode) return { markedCount: 1 };
      return ktnApi.markNotificationsRead([notifId]);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-notifications-summary'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const homeworks = homeworksQuery.data || [];
  const notificationsList = notificationsQuery.data?.notifications || [];

  // Calculate real lesson progress for primary course using unified curriculum denominator
  const courseUnits = unitsQuery.data || [];
  const mainCourseLessonNums = new Set(
    courseUnits
      .filter((u) => u.unitType !== 'workbook')
      .map((u) => Number(u.lessonNumber || u.num || 1))
  );
  const effectiveLessonDenom = Math.max(
    mainCourseLessonNums.size,
    primaryCourse?.lessonsCount || 0
  );
  const completedInCourse = primaryCourse
    ? Array.from(mainCourseLessonNums).filter(
        (lNum) => completedLessons[`${primaryCourse.id}:${lNum}`]
      ).length
    : 0;
  const nextLesson =
    courseUnits.find((u) => primaryCourse && !completedLessons[`${primaryCourse.id}:${u.num}`]) ||
    courseUnits[0] ||
    null;
  const progressPercent =
    effectiveLessonDenom > 0
      ? Math.round((completedInCourse / effectiveLessonDenom) * 100)
      : undefined;

  // Smart priority homeworks (revision_requested -> unsubmitted -> pending -> graded)
  const homeworkSummary = useMemo(
    () =>
      buildSmartPriorityHomeworks({
        homeworks,
        enrolledClassCodes,
        sessionsByClass,
        userEmail: user?.email,
        userName: user?.name,
        isEn,
        maxItems: 2,
      }),
    [homeworks, enrolledClassCodes, sessionsByClass, user?.email, user?.name, isEn]
  );
  const priorityHomeworks = homeworkSummary.items;

  const dedupedNotifications = useMemo(() => {
    const shownHwLessons = new Set(priorityHomeworks.map((hw) => Number(hw.lesson_num)));
    return notificationsList
      .filter(
        (n) =>
          !(
            n.type === 'homework_graded' &&
            n.lessonNum !== undefined &&
            shownHwLessons.has(Number(n.lessonNum))
          )
      )
      .slice(0, 2);
  }, [notificationsList, priorityHomeworks]);

  const isClassesLoading = !isDemoMode && flowState.hasLiveClass && classesQuery.isLoading;

  const hasApiError =
    !isDemoMode &&
    (homeworksQuery.isError ||
      notificationsQuery.isError ||
      (flowState.hasLiveClass && (classesQuery.isError || sessionsMapQuery.isError)));

  return (
    <div
      data-testid="student-dashboard-page"
      data-role-home="student"
      data-student-case={flowState.studentCase}
      className="space-y-3 sm:space-y-3.5"
    >
      {hasApiError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
        >
          <div className="flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
            <span>{tr('Chưa tải được dữ liệu mới nhất.', 'Unable to load the latest data.')}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              studentMeQuery.refetch();
              if (flowState.hasLiveClass) {
                classesQuery.refetch();
                sessionsMapQuery.refetch();
              }
              if (flowState.hasLiveClass || flowState.hasOnlineCourses) {
                homeworksQuery.refetch();
              }
              notificationsQuery.refetch();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-red-800 shadow-2xs"
          >
            <RotateCcw className="h-3 w-3" />
            {tr('Thử lại', 'Retry')}
          </button>
        </div>
      )}

      {/* 0. Parent Meeting Notice Banner */}
      <StudentParentMeetingBanner hasLiveClass={flowState.hasLiveClass} />

      {/* 1. Primary Context Area: Schedule Hero (live class) / Video Course (online_only) / Onboarding (unassigned) */}
      <div data-testid="dashboard-courses-vs-classrooms" className="space-y-2.5">
        {/* Case A & B: Has >= 1 Live Class -> Unified Visual Weekly Schedule Hero */}
        {flowState.hasLiveClass && primaryClassCode ? (
          isClassesLoading ? (
            <div
              data-testid="student-schedule-calendar-loading"
              className="h-36 animate-pulse rounded-2xl border border-stone-200 bg-white/80 p-3.5 shadow-2xs"
            >
              <div className="h-5 w-44 rounded bg-stone-200" />
              <div className="mt-3 grid grid-cols-7 gap-1.5">
                {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="h-14 rounded-xl bg-stone-100" />
                ))}
              </div>
            </div>
          ) : enrolledClasses.length > 0 ? (
            <StudentScheduleCalendar
              classes={enrolledClasses}
              sessionsByClass={sessionsByClass}
              homeworks={homeworks}
              nowMs={nowMs}
            />
          ) : (
            <section className="flex items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white px-3.5 py-2.5 shadow-2xs">
              <div className="min-w-0">
                <p className="font-mono text-xs font-extrabold text-red-900">
                  {enrolledClassCodes.join(' · ')}
                </p>
                <p className="truncate text-[11px] text-stone-500">
                  {tr('Chưa tải được lịch lớp', 'Class schedule unavailable')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/classrooms?class=${encodeURIComponent(primaryClassCode)}`)}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
              >
                <span>{tr('Xem lớp', 'View class')}</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </section>
          )
        ) : null}

        {/* Hybrid student strip: has BOTH live class AND video courses */}
        {flowState.hasLiveClass && primaryCourse && (
          <section
            data-testid="student-hybrid-continue-strip"
            className="flex items-center justify-between gap-2.5 rounded-xl border border-amber-200/90 bg-gradient-to-r from-amber-50/90 via-white to-red-50/40 px-3 py-2 shadow-2xs"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-800 text-amber-300">
                <PlayCircle className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[10px] font-bold uppercase tracking-wide text-red-900">
                  {tr('Học tiếp bài đang dở', 'Continue lesson')}
                </p>
                <p className="truncate text-xs font-extrabold text-stone-900">
                  {translateCourseTitle(primaryCourse.shortTitle || primaryCourse.title, lang)}
                  {progressPercent !== undefined ? ` · ${progressPercent}%` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                navigate(
                  nextLesson
                    ? `/learning?courseId=${encodeURIComponent(primaryCourse.id)}&lesson=${nextLesson.num}`
                    : `/learning?courseId=${encodeURIComponent(primaryCourse.id)}`
                )
              }
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900"
            >
              <span>{tr('Học tiếp', 'Resume')}</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </section>
        )}

        {/* Case C (online_only): Has >= 1 Video Course & NO live class -> Continue Learning Card + Quick Chips */}
        {!flowState.hasLiveClass && primaryCourse ? (
          <div className="space-y-2">
            <section
              data-testid="student-continue-learning-card"
              className="flex items-center justify-between gap-2.5 rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50/90 via-white to-red-50/40 p-3 shadow-2xs sm:p-3.5"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-800 text-amber-300">
                  <PlayCircle className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-[10.5px] font-bold uppercase tracking-wide text-red-900">
                      {translateCourseTitle(primaryCourse.shortTitle || primaryCourse.title, lang)}
                    </span>
                    {progressPercent !== undefined && (
                      <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                        {progressPercent}%
                      </span>
                    )}
                    <ExpiringCourseCountdownBadge
                      entitlement={primaryCourseEntitlement}
                      lang={lang === 'en' ? 'en' : 'vi'}
                      initialNowMs={nowMs}
                    />
                  </div>
                  <p className="truncate font-display text-xs font-bold text-stone-900 sm:text-sm">
                    {nextLesson?.title
                      ? translateCourseTitle(nextLesson.title, lang)
                      : translateCourseTitle(primaryCourse.title, lang)}
                  </p>
                  {courseUnits.length > 0 && (
                    <p className="text-[11px] text-stone-500">
                      {tr(
                        `Đã học ${completedInCourse}/${courseUnits.length} bài`,
                        `Completed ${completedInCourse}/${courseUnits.length} lessons`
                      )}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                data-testid="dashboard-continue-learning-btn"
                onClick={() =>
                  navigate(
                    primaryCourseExpInfo.isExpired
                      ? `/learning?courseId=${encodeURIComponent(primaryCourse.id)}`
                      : nextLesson
                      ? `/learning?courseId=${encodeURIComponent(primaryCourse.id)}&lesson=${nextLesson.num}`
                      : `/learning?courseId=${encodeURIComponent(primaryCourse.id)}`
                  )
                }
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold shadow-2xs ${
                  primaryCourseExpInfo.isExpired
                    ? 'bg-red-800 text-white hover:bg-red-900'
                    : 'bg-amber-400 text-stone-950 hover:bg-amber-300'
                }`}
              >
                <PlayCircle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {primaryCourseExpInfo.isExpired ? tr('Gia hạn', 'Renew') : tr('Học tiếp', 'Continue')}
                </span>
              </button>
            </section>

            {/* Compact strip for 2nd+ unlocked video courses (especially helpful for online_only students) */}
            {secondaryCourses.length > 0 && (
              <div
                data-testid="student-other-courses-strip"
                className="flex flex-wrap items-center gap-1.5 rounded-xl border border-stone-200/80 bg-white px-3 py-2 shadow-2xs"
              >
                <span className="text-[11px] font-bold text-stone-500">
                  {tr('Khóa video khác:', 'More courses:')}
                </span>
                {secondaryCourses.map((course) => {
                  const ent = liveOnlineCourses.find(
                    (c) => c.id === course.id || c.code === course.code
                  );
                  const expInfo = ent
                    ? computeCourseExpirationInfo(ent, nowMs, lang)
                    : null;
                  return (
                    <button
                      key={course.id}
                      type="button"
                      data-testid={`student-quick-course-${course.id}`}
                      onClick={() =>
                        navigate(`/learning?courseId=${encodeURIComponent(course.id)}`)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-[11px] font-bold text-stone-800 transition-colors hover:border-amber-400 hover:bg-amber-100"
                    >
                      <PlayCircle className="h-3 w-3 shrink-0 text-red-800" />
                      <span className="max-w-[180px] truncate">
                        {translateCourseTitle(course.shortTitle || course.title, lang)}
                      </span>
                      {expInfo?.isExpired && (
                        <span className="rounded bg-red-100 px-1 py-0.5 text-[9.5px] font-extrabold text-red-800">
                          {tr('Hết hạn', 'Expired')}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {/* Case D: Unassigned / Empty Student -> Honest, Actionable Onboarding Card (NO calendar) */}
        {flowState.studentCase === 'unassigned' && (
          <section
            data-testid="student-unassigned-home-card"
            className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xs sm:p-4"
          >
            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <Compass className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-sm font-bold text-stone-900">
                  {tr(
                    'Chưa có lớp trực tiếp hoặc khóa học video',
                    'No live class or video course assigned yet'
                  )}
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-stone-600">
                  {tr(
                    'Em có thể khám phá khóa học video, nhắn Học vụ để xếp lớp, hoặc luyện từ vựng miễn phí bên dưới.',
                    'Explore video courses, message Academic Office for class placement, or practice vocabulary for free below.'
                  )}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="student-unassigned-browse-courses-btn"
                    onClick={() => navigate('/learning')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-red-800 px-3 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-red-900"
                  >
                    <PlayCircle className="h-3.5 w-3.5" />
                    <span>{tr('Khám phá khóa học', 'Browse Courses')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="student-unassigned-contact-btn"
                    onClick={() => navigate('/chat')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-bold text-stone-800 hover:border-red-300 hover:bg-red-50 hover:text-red-900"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>{tr('Nhắn Học vụ', 'Contact Support')}</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* 2. Bài tập thông minh 1 dòng (Ưu tiên Cần sửa / Chưa làm lên đầu) */}
      {priorityHomeworks.length > 0 && (
        <section data-testid="student-priority-homework-section" className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-1.5">
              <h2 className="font-display text-[13px] font-bold text-stone-900 sm:text-sm">
                {tr('Bài tập', 'Homework')}
              </h2>
              {homeworkSummary.todoCount > 0 ? (
                <span
                  data-testid="student-homework-todo-badge"
                  className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-extrabold text-red-800"
                >
                  {homeworkSummary.todoCount} {tr('chưa làm', 'to do')}
                </span>
              ) : (
                <span className="rounded-full bg-stone-200/80 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                  {priorityHomeworks.length}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => navigate(flowState.hasLiveClass ? '/classrooms' : '/learning')}
              className="text-xs font-bold text-red-800 hover:underline"
            >
              {tr('Tất cả →', 'All →')}
            </button>
          </div>
          <MobileTaskList testId="student-priority-homework-list">
            {priorityHomeworks.map((hw) => {
              const isUnsub = String(hw.id || '').startsWith('UNSUB-');
              const isRevision = hw.status === 'revision_requested';
              const isGraded = hw.status === 'graded';
              const compactLabel = formatCompactHomeworkLabel(
                hw,
                enrolledClassCodes.length > 1,
                lang
              );

              return (
                <button
                  key={`hw-${hw.id}`}
                  type="button"
                  data-testid={`dashboard-hw-item-${hw.id}`}
                  onClick={() => navigate(resolveHomeworkLink(hw))}
                  className="flex min-h-[42px] w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-stone-50 active:bg-stone-100"
                >
                  {isRevision ? (
                    <span className="shrink-0 whitespace-nowrap rounded-md bg-orange-100 px-1.5 py-0.5 text-[10.5px] font-extrabold text-orange-800">
                      {tr('Cần sửa', 'Revise')}
                    </span>
                  ) : isUnsub ? (
                    <span className="shrink-0 whitespace-nowrap rounded-md bg-red-100 px-1.5 py-0.5 text-[10.5px] font-extrabold text-red-800">
                      {tr('Chưa làm', 'To do')}
                    </span>
                  ) : isGraded ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-md bg-emerald-700 px-1.5 py-0.5 text-[10.5px] font-extrabold text-white">
                      <CheckCircle2 className="h-2.5 w-2.5" />
                      {typeof hw.score === 'number' && Number.isFinite(hw.score)
                        ? `${hw.score}/10`
                        : tr('Đã chấm', 'Graded')}
                    </span>
                  ) : (
                    <span className="shrink-0 whitespace-nowrap rounded-md bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-extrabold text-amber-900">
                      {tr('Chờ chấm', 'Pending')}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold text-stone-800">
                    {compactLabel}
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                </button>
              );
            })}
          </MobileTaskList>
        </section>
      )}

      {/* 3. Dock 4 tiện ích tự luyện gọn 1 hàng (Flashcard · Bộ thủ · Trò chơi · Video ngắn) */}
      <section data-testid="chinese-discovery-section" className="space-y-1.5 pt-0.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="flex items-center gap-1.5 font-display text-[13px] font-bold text-stone-900 sm:text-sm">
            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
            <span>{tr('Tự luyện', 'Practice')}</span>
          </h2>
        </div>

        <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
          {/* 1 — Flashcard */}
          <div data-testid="discovery-card-flashcard" className="min-w-0">
            {flashcardUrl ? (
              <a
                href={flashcardUrl}
                data-testid="flashcard-cta-btn"
                onClick={(e) => {
                  if (flashcardUrl.startsWith('#/') || flashcardUrl.startsWith('/')) {
                    e.preventDefault();
                    navigate(flashcardUrl.replace(/^#/, ''));
                  }
                }}
                className="group flex h-full w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-amber-200/90 bg-gradient-to-b from-amber-50/80 to-white p-2 text-center shadow-2xs transition-all hover:border-amber-400 active:scale-95 sm:p-2.5"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800 group-hover:bg-amber-200/80">
                  <BookOpenCheck className="h-5 w-5" />
                </span>
                <span className="line-clamp-1 text-[11px] font-bold leading-tight text-stone-800 sm:text-xs">
                  Flashcard
                </span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                data-testid="flashcard-cta-btn"
                title={tr('Thẻ từ vựng đang được cập nhật', 'Flashcards are being updated')}
                className="relative flex h-full w-full cursor-not-allowed flex-col items-center justify-center gap-1.5 rounded-2xl border border-stone-200 bg-stone-50 p-2 text-center opacity-75 sm:p-2.5"
              >
                <span className="absolute right-1 top-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[8.5px] font-bold leading-none text-amber-800">
                  {tr('Sắp có', 'Soon')}
                </span>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100/70 text-amber-700">
                  <BookOpenCheck className="h-5 w-5" />
                </span>
                <span className="line-clamp-1 text-[11px] font-bold leading-tight text-stone-600 sm:text-xs">
                  Flashcard
                </span>
              </button>
            )}
          </div>

          {/* 2 — Bộ thủ */}
          <div data-testid="discovery-card-radicals" className="min-w-0">
            <button
              type="button"
              data-testid="student-card-radicals-btn"
              onClick={() => navigate('/radicals')}
              className="group relative flex h-full w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-rose-200/90 bg-gradient-to-b from-rose-50/80 to-white p-2 text-center shadow-2xs transition-all hover:border-rose-400 active:scale-95 sm:p-2.5"
            >
              <span className="absolute right-1.5 top-1.5 rounded-full bg-rose-700 px-1.5 py-0.5 text-[8.5px] font-extrabold leading-none text-white">
                {tr('Mới', 'New')}
              </span>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-800 group-hover:bg-rose-200/80">
                <Shapes className="h-5 w-5" />
              </span>
              <span className="line-clamp-1 text-[11px] font-bold leading-tight text-stone-800 sm:text-xs">
                {tr('Bộ thủ', 'Radicals')}
              </span>
            </button>
          </div>

          {/* 3 — Trò chơi */}
          <div data-testid="discovery-card-games" className="min-w-0">
            <button
              type="button"
              data-testid="student-card-games-btn"
              onClick={() => navigate('/games')}
              className="group relative flex h-full w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-emerald-200/90 bg-gradient-to-b from-emerald-50/80 to-white p-2 text-center shadow-2xs transition-all hover:border-emerald-400 active:scale-95 sm:p-2.5"
            >
              <span className="absolute right-1.5 top-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[8.5px] font-extrabold leading-none text-white">
                {tr('Đấu 1v1', '1v1')}
              </span>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800 group-hover:bg-emerald-200/80">
                <Gamepad2 className="h-5 w-5" />
              </span>
              <span className="line-clamp-1 text-[11px] font-bold leading-tight text-stone-800 sm:text-xs">
                <span>{tr('Trò chơi', 'Games')}</span>
                <span className="sr-only">
                  {tr(' tiếng Trung', ' — Chinese Games')}
                </span>
              </span>
              <span data-testid="games-coming-soon-badge" className="sr-only">
                {tr('Chơi ngay', 'Play Now')}
              </span>
            </button>
          </div>

          {/* 4 — Bảng Xếp Hạng Online */}
          <div data-testid="discovery-card-short-video" className="min-w-0">
            <button
              type="button"
              data-testid="student-card-leaderboard-btn"
              onClick={() => navigate('/leaderboard')}
              className="group relative flex h-full w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-amber-300/90 bg-gradient-to-b from-amber-50/90 to-white p-2 text-center shadow-2xs transition-all hover:border-amber-500 active:scale-95 sm:p-2.5"
            >
              <span
                data-testid="short-video-coming-soon-badge"
                className="sr-only"
              >
                {tr('Sắp có', 'Soon')}
              </span>
              <span className="absolute right-1.5 top-1.5 rounded-full bg-red-800 px-1.5 py-0.5 text-[8.5px] font-extrabold leading-none text-white">
                {tr('Sôi nổi', 'Live')}
              </span>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800 group-hover:bg-amber-200/80">
                <Trophy className="h-5 w-5" />
              </span>
              <span className="line-clamp-1 text-[11px] font-bold leading-tight text-stone-800 sm:text-xs">
                {tr('Bảng Xếp Hạng', 'Leaderboard')}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* 4. Hoạt động gần đây rút gọn (Ẩn trên mobile để tránh trùng lặp với footer Thông báo) */}
      {dedupedNotifications.length > 0 && (
        <section
          data-testid="student-recent-activity-section"
          className="hidden space-y-1.5 md:block"
        >
          <SectionHeading
            title={tr('Hoạt động gần đây', 'Recent Activity')}
            count={dedupedNotifications.length}
            actionLabel={tr('Xem tất cả →', 'View all →')}
            onAction={() => navigate('/notifications')}
          />
          <MobileTaskList testId="student-recent-feed">
            {dedupedNotifications.map((notif) => {
              const localizedNotif = translateNotificationItem(notif, lang);
              return (
                <CompactListItem
                  key={notif.id}
                  testId={`dashboard-notif-item-${notif.id}`}
                  unread={!notif.read}
                  icon={
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-800">
                      <Bell className="h-4 w-4" />
                    </div>
                  }
                  title={localizedNotif.title}
                  subtitle={localizedNotif.body}
                  meta={formatRelativeTime(notif.createdAt)}
                  onClick={() => {
                    if (!notif.read) {
                      markReadMutation.mutate(notif.id);
                    }
                    const target = resolveNotificationLink(notif, user?.role);
                    if (/^https?:\/\//i.test(target)) {
                      window.open(target, '_blank', 'noopener,noreferrer');
                    } else {
                      navigate(target);
                    }
                  }}
                />
              );
            })}
          </MobileTaskList>
        </section>
      )}
    </div>
  );
};
