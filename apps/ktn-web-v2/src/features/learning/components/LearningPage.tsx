import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  PlayCircle,
  CheckCircle2,
  BookOpen,
  Headphones,
  FileCheck2,
  FileText,
  Download,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  ArrowLeft,
  PanelRightClose,
  PanelRightOpen,
  BookmarkPlus,
  StickyNote,
  Trash2,
  Maximize2,
  Volume2,
  ListVideo,
  MessageSquare,
  AlertCircle,
  RotateCcw,
  Sparkles,
  Lock,
  Clock,
  CreditCard,
  X,
  Loader2,
  ShieldCheck,
  Copy,
  Layers,
} from 'lucide-react';
import { HlsVideoPlayer, VideoPlayerStatus } from './HlsVideoPlayer';
import { ProtectedPdfModal } from './ProtectedPdfModal';
import { HomeworkPanel } from './HomeworkPanel';
import { LessonForumPanel } from './LessonForumPanel';
import { getWorkbookRolloutFlags } from '../config/workbookRolloutConfig';
import { HSK3_COURSE_ID, hasHskSgkBundle } from '../data/hskLessonBundles';
import { KtnApiError, getServerNowMs, ktnApi } from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { DEMO_COURSES, DEMO_HOMEWORKS, DEMO_LESSONS } from '@/lib/demoData';
import {
  computeCourseExpirationInfo,
  disambiguateCatalogCourses,
  formatVnd,
} from '@/lib/utils';
import {
  useI18n,
  trStatic,
  translateCourseTitle,
  type AppLanguage,
} from '@/i18n';
import {
  KtnCourse,
  KtnDrmPlaybackInfo,
  KtnHomework,
  KtnLearningMaterial,
  KtnLessonUnit,
  KtnOrder,
  KtnStudentRecord,
  KtnVietQrPaymentInfo,
  OnlineCourseEntitlement,
  StudentOrderTrackerStage,
} from '@/types/ktn.types';

const VALID_VN_PHONE_REGEX = /^0\d{9}$/;

interface LessonNoteItem {
  id: string;
  sec: number;
  partLabel: string;
  text: string;
  createdAt: number;
}

function formatClockSec(totalSec: number): string {
  const safe = Number.isFinite(totalSec) && totalSec >= 0 ? Math.floor(totalSec) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getLessonNotesStorageKey(courseId: string, lessonNum: number, userEmail?: string | null): string {
  const cleanEmail = String(userEmail || '').trim().toLowerCase();
  if (cleanEmail) {
    return `ktn_lesson_notes_v1_${cleanEmail}_${courseId}_L${lessonNum}`;
  }
  return `ktn_lesson_notes_v1_${courseId}_L${lessonNum}`;
}

function readLessonNotesFromStorage(courseId: string, lessonNum: number, userEmail?: string | null): LessonNoteItem[] {
  try {
    const scopedKey = getLessonNotesStorageKey(courseId, lessonNum, userEmail);
    let raw = localStorage.getItem(scopedKey);
    if (!raw && userEmail) {
      raw = localStorage.getItem(getLessonNotesStorageKey(courseId, lessonNum));
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LessonNoteItem[]) : [];
  } catch {
    return [];
  }
}

function formatMaterialBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function getStudentTrackerStages(
  lang: AppLanguage
): Array<{
  id: StudentOrderTrackerStage;
  label: string;
}> {
  return [
    { id: 'received', label: trStatic('Đã tiếp nhận', 'Received', lang) },
    { id: 'contacted', label: trStatic('Đã liên hệ', 'Contacted', lang) },
    {
      id: 'awaiting_payment',
      label: trStatic('Chờ thanh toán', 'Awaiting payment', lang),
    },
    {
      id: 'payment_verified',
      label: trStatic('Đã xác minh thanh toán', 'Payment verified', lang),
    },
    { id: 'activating', label: trStatic('Đang kích hoạt', 'Activating', lang) },
    { id: 'unlocked', label: trStatic('Đã mở khóa', 'Unlocked', lang) },
    { id: 'needs_support', label: trStatic('Cần hỗ trợ', 'Needs support', lang) },
  ];
}

function translateMaterialActionLabel(
  actionLabel: string | null | undefined,
  page: number | string | null | undefined,
  fallbackNoPage: string,
  lang: AppLanguage
): string {
  if (lang !== 'en') {
    return actionLabel || (page ? `Mở xem (Trang ${page})` : fallbackNoPage);
  }
  if (!actionLabel) {
    return page ? `Open (Page ${page})` : fallbackNoPage;
  }
  const trimmed = actionLabel.trim();
  const pageMatch = trimmed.match(/^Mở xem \(Trang (.+)\)$/i);
  if (pageMatch) return `Open (Page ${pageMatch[1]})`;
  if (/^Mở xem tài liệu$/i.test(trimmed)) return 'Open material';
  if (/^Xem tài liệu$/i.test(trimmed)) return 'View material';
  return trimmed
    .replace(/^Mở xem\b/i, 'Open')
    .replace(/\bTrang\b/gi, 'Page');
}

function translateOrderTrackerLabel(
  ord: KtnOrder,
  currentStage: StudentOrderTrackerStage,
  lang: AppLanguage
): string {
  if (lang !== 'en') {
    return ord.student_tracker_label || 'Đang xử lý';
  }
  const raw = (ord.student_tracker_label || '').trim();
  if (raw === 'Chờ thanh toán (Đã báo chuyển khoản)') {
    return 'Awaiting payment (Transfer reported)';
  }
  const stages = getStudentTrackerStages('en');
  const stageMatch = stages.find((s) => s.id === currentStage);
  if (!raw || raw === 'Đang xử lý') {
    return stageMatch?.label || 'Processing';
  }
  const viStages = getStudentTrackerStages('vi');
  const viIdx = viStages.findIndex((s) => s.label === raw);
  if (viIdx >= 0) return stages[viIdx].label;
  return stageMatch?.label || raw;
}

export const LearningPage: React.FC = () => {
  const { lang, isEn, tr } = useI18n();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const refreshPermissions = useAuthStore((s) => s.refreshPermissions);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const videoDemoScenario = useUiStore((s) => s.videoDemoScenario);
  const setVideoDemoScenario = useUiStore((s) => s.setVideoDemoScenario);
  const completedLessons = useUiStore((s) => s.completedLessons);
  const toggleLessonCompleted = useUiStore((s) => s.toggleLessonCompleted);
  const addToast = useUiStore((s) => s.addToast);

  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    () => searchParams.get('courseId') || '6adadba969897b0002482ca5'
  );
  const [selectedLessonNum, setSelectedLessonNum] = useState<number>(() => {
    const p = Number(searchParams.get('lesson'));
    return Number.isFinite(p) && p > 0 ? p : 1;
  });
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(
    () => searchParams.get('unitId') || null
  );
  const [activeTab, setActiveTab] = useState<'overview' | 'materials' | 'homework' | 'forum'>(() => {
    const t = searchParams.get('tab');
    const bk = searchParams.get('book');
    const cid = (searchParams.get('courseId') || '').trim().toLowerCase();
    if (t === 'forum' || t === 'qa') return 'forum';
    if (t === 'homework' || bk === 'sgk' || bk === 'mock') return 'homework';
    if (t === 'materials' || t === 'audio') return 'materials';
    return 'overview';
  });
  const [preferredBookTab, setPreferredBookTab] = useState<'sbt' | 'sgk' | 'mock'>(() =>
    searchParams.get('book') === 'sgk'
      ? 'sgk'
      : searchParams.get('book') === 'mock'
      ? 'mock'
      : 'sbt'
  );
  const [preferredBookNonce, setPreferredBookNonce] = useState<number>(0);
  const [forumDraftTimestamp, setForumDraftTimestamp] = useState<number | null>(null);
  const [forumDraftPrefill, setForumDraftPrefill] = useState<{
    title: string;
    topicTag?: string;
  } | null>(null);
  const [seekVideoTimestamp, setSeekVideoTimestamp] = useState<{
    seconds: number;
    nonce: number;
  } | null>(null);
  const highlightQuestionId = searchParams.get('questionId');
  const [mobileLessonDrawerOpen, setMobileLessonDrawerOpen] = useState(false);
  const [isTheaterMode, setIsTheaterMode] = useState(false);
  const [viewingMaterial, setViewingMaterial] = useState<KtnLearningMaterial | null>(null);
  const [courseMenuOpen, setCourseMenuOpen] = useState(false);
  const courseMenuRef = useRef<HTMLDivElement | null>(null);
  const [rightPanelTab, setRightPanelTab] = useState<'syllabus' | 'notes'>('syllabus');
  const [expandedLessonNums, setExpandedLessonNums] = useState<Record<number, boolean>>({});
  const [homeworkVideoExpanded, setHomeworkVideoExpanded] = useState(false);
  const [catalogDrawerOpen, setCatalogDrawerOpen] = useState(false);
  const [liveVideoState, setLiveVideoState] = useState<{
    currentTime: number;
    duration: number;
    isPlaying: boolean;
  }>({ currentTime: 0, duration: 0, isPlaying: false });
  const [noteDraft, setNoteDraft] = useState('');
  const syllabusItemRefs = useRef<Record<number, HTMLDivElement | null>>({});

  // Phase 4.2: Demo Video Modal state
  const [demoModalCourse, setDemoModalCourse] = useState<KtnCourse | null>(null);
  const [demoEnded, setDemoEnded] = useState(false);

  // Phase 4.3 & 4.4: In-App Course Registration Modal state
  const [registerModalCourse, setRegisterModalCourse] = useState<KtnCourse | null>(
    null
  );
  const [regParentPhone, setRegParentPhone] = useState('');
  const [regParentName, setRegParentName] = useState('');
  const [regStudentName, setRegStudentName] = useState('');
  const [regNote, setRegNote] = useState('');
  const [regDurationPreset, setRegDurationPreset] = useState<'1m' | '3m'>('1m');
  const [regUpdateProfilePhone, setRegUpdateProfilePhone] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regIdempotencyKey, setRegIdempotencyKey] = useState(
    () => `STU-ORD-${Date.now()}`
  );
  const [activeCreatedOrder, setActiveCreatedOrder] = useState<{
    order: KtnOrder;
    paymentInfo: KtnVietQrPaymentInfo | null;
  } | null>(null);
  const [reportTxRefInput, setReportTxRefInput] = useState('');

  const syncUrlParams = (
    nextCourseId: string,
    nextLessonNum: number,
    nextTab?: 'overview' | 'materials' | 'homework' | 'forum',
    nextUnitId?: string | null
  ) => {
    const next = new URLSearchParams(searchParams);
    next.set('courseId', nextCourseId);
    next.set('lesson', String(nextLessonNum));
    if (nextUnitId) next.set('unitId', nextUnitId);
    else next.delete('unitId');
    if (nextTab) {
      if (nextTab === 'overview') next.delete('tab');
      else next.set('tab', nextTab);
      if (nextTab !== 'forum') {
        next.delete('questionId');
      }
    }
    setSearchParams(next, { replace: true });
  };

  // Sync deep-link query params (?courseId=...&lesson=...&tab=homework|forum&questionId=...)
  useEffect(() => {
    const cid = searchParams.get('courseId');
    const lnum = Number(searchParams.get('lesson'));
    const uid = searchParams.get('unitId');
    const tab = searchParams.get('tab');
    const bk = searchParams.get('book');
    const qId = searchParams.get('questionId');
    const seekSec = Number(searchParams.get('t') || searchParams.get('seek'));
    if (cid) setSelectedCourseId(cid);
    if (Number.isFinite(lnum) && lnum > 0) setSelectedLessonNum(lnum);
    if (uid !== null) setSelectedUnitId(uid || null);
    if (Number.isFinite(seekSec) && seekSec > 0) {
      setSeekVideoTimestamp({ seconds: seekSec, nonce: Date.now() });
    }
    if (bk === 'sgk') {
      setPreferredBookTab('sgk');
    } else if (bk === 'mock') {
      setPreferredBookTab('mock');
    } else if (bk === 'sbt') {
      setPreferredBookTab('sbt');
    }
    if (tab === 'homework' || bk === 'sgk' || bk === 'mock') {
      setActiveTab('homework');
    } else if (tab === 'materials' || tab === 'audio') {
      setActiveTab('materials');
    } else if (tab === 'overview') {
      setActiveTab('overview');
    } else if (tab === 'forum' || tab === 'qa' || qId) {
      setActiveTab('forum');
    }
  }, [searchParams]);

  // Sync default course to user's first active entitled course when logging in (unless explicitly specified via URL)
  useEffect(() => {
    if (!searchParams.get('courseId') && !isDemoMode) {
      if (user?.role === 'teacher' && Array.isArray(user.assignedCourses) && user.assignedCourses.length > 0) {
        const hasAssigned = user.assignedCourses.some(
          (cid) => String(cid || '').toLowerCase() === selectedCourseId.toLowerCase()
        );
        if (!hasAssigned) {
          setSelectedCourseId(user.assignedCourses[0]);
        }
      } else if (user?.onlineCourses && user.onlineCourses.length > 0) {
        const hasCurrent = user.onlineCourses.some((c) => c.id === selectedCourseId);
        if (!hasCurrent) {
          const firstActive = user.onlineCourses.find((c) => !c.isExpired) || user.onlineCourses[0];
          setSelectedCourseId(firstActive.id);
        }
      }
    }
  }, [user, isDemoMode, selectedCourseId, searchParams]);

  // 1. Fetch Course Catalog
  const coursesQuery = useQuery<KtnCourse[]>({
    queryKey: ['ktn-courses-catalog', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_COURSES;
      return ktnApi.getCourses();
    },
    enabled: Boolean(user) || isDemoMode,
  });

  // 1b. Fetch Student Profile (for accurate pre-fill of phone & parent_name in registration modal)
  const studentMeQuery = useQuery<KtnStudentRecord | null>({
    queryKey: ['ktn-student-me', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || !user || user.role !== 'student') return null;
      return ktnApi.getStudentMe();
    },
    enabled: Boolean(user && user.role === 'student' && !isDemoMode),
  });

  // 1c. Fetch Student's Own Orders (Phase 4.4)
  const myOrdersQuery = useQuery<KtnOrder[]>({
    queryKey: ['ktn-student-my-orders', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || !user) return [];
      return ktnApi.getMyOrders();
    },
    enabled: Boolean(user && !isDemoMode && user.role !== 'teacher'),
  });

  const rolloutFlags = getWorkbookRolloutFlags(searchParams.toString());

  const coursesList = useMemo(() => {
    return isDemoMode ? DEMO_COURSES : (coursesQuery.data || []).filter((c) => !c.isBundle);
  }, [isDemoMode, coursesQuery.data]);

  const canonicalizeCourseKey = (rawId: string): string => {
    const clean = String(rawId || '').trim();
    const low = clean.toLowerCase();
    if (low === 'hsk_mini' || low === 'hsk-mini') return '6adadba969897b0002482ca5';
    return clean;
  };

  const entitledCourseMap = useMemo(() => {
    const map = new Map<string, OnlineCourseEntitlement>();
    const addEntry = (idVal: string, val: OnlineCourseEntitlement) => {
      if (!idVal) return;
      const canon = canonicalizeCourseKey(idVal);
      const prev = map.get(idVal) || map.get(canon);
      const merged = { ...prev, ...val };
      map.set(idVal, merged);
      if (canon !== idVal) {
        map.set(canon, { ...merged, id: canon });
      }
      if (canon === '6adadba969897b0002482ca5') {
        const miniPrev = map.get('HSK_MINI');
        map.set('HSK_MINI', { ...miniPrev, ...merged, id: 'HSK_MINI' });
      }
    };
    for (const c of user?.onlineCourses || []) {
      if (c?.id) addEntry(c.id, c);
    }
    if (!isDemoMode) {
      for (const c of studentMeQuery.data?.online_courses || []) {
        if (typeof c === 'string') {
          if (!map.has(c)) {
            addEntry(c, { id: c, code: c, title: c });
          }
        } else if (c?.id) {
          addEntry(c.id, c);
        }
      }
      for (const ord of myOrdersQuery.data || []) {
        if (
          ord.approval_status === 'approved' &&
          ord.provisioningStatus !== 'partial_failure' &&
          ord.provisioningStatus !== 'sync_failed' &&
          ord.course_id
        ) {
          const prev = map.get(ord.course_id);
          if (!prev) {
            addEntry(ord.course_id, {
              id: ord.course_id,
              code: ord.course_id,
              title: ord.course_name || ord.course_id,
              limitTime: ord.limit_time || ord.limitTime || null,
              expiresAt: ord.expires_at || ord.expiresAt || null,
              durationPreset: ord.duration_preset || ord.durationPreset,
              isExpired: false,
            });
          }
        }
      }
    }
    return map;
  }, [user?.onlineCourses, isDemoMode, studentMeQuery.data?.online_courses, myOrdersQuery.data]);

  const entitledCourseIdSet = useMemo(
    () => new Set<string>(entitledCourseMap.keys()),
    [entitledCourseMap]
  );

  const getCourseEntitlement = (courseId: string): OnlineCourseEntitlement | null => {
    return entitledCourseMap.get(courseId) || null;
  };

  // If studentMeQuery or myOrdersQuery detects a newly unlocked course not yet in user.onlineCourses, silently refresh session once per missing-course signature
  const lastUnlockSyncSigRef = useRef<string>('');
  useEffect(() => {
    if (isDemoMode || !user || user.role !== 'student') {
      lastUnlockSyncSigRef.current = '';
      return;
    }
    const sessionCanonicalIds = new Set<string>(
      (user.onlineCourses || [])
        .map((c) => canonicalizeCourseKey(String(c?.id || '')).toLowerCase())
        .filter(Boolean)
    );
    // Use raw coursesQuery.data (NOT coursesList, which filters out bundles) to expand bundle order IDs
    const bundleMap = new Map<string, string[]>();
    for (const c of coursesQuery.data || []) {
      if (c?.isBundle && c.id && Array.isArray(c.bundleCourseIds) && c.bundleCourseIds.length > 0) {
        bundleMap.set(
          String(c.id).trim().toLowerCase(),
          c.bundleCourseIds
            .map((bid) => canonicalizeCourseKey(String(bid || '')).toLowerCase())
            .filter(Boolean)
        );
      }
    }
    const sessionExpiryByCanonicalId = new Map<string, number>();
    for (const c of user.onlineCourses || []) {
      const cKey = canonicalizeCourseKey(String(c?.id || '')).toLowerCase();
      if (!cKey) continue;
      const expMs = c?.expiresAt ? Date.parse(String(c.expiresAt)) : 0;
      if (Number.isFinite(expMs) && expMs > (sessionExpiryByCanonicalId.get(cKey) || 0)) {
        sessionExpiryByCanonicalId.set(cKey, expMs);
      }
    }
    const rawExpiries = (user as { courseExpiries?: Record<string, string | null | undefined> })?.courseExpiries;
    if (rawExpiries && typeof rawExpiries === 'object') {
      for (const [k, v] of Object.entries(rawExpiries)) {
        const cKey = canonicalizeCourseKey(k).toLowerCase();
        const expMs = v ? Date.parse(String(v)) : 0;
        if (cKey && Number.isFinite(expMs) && expMs > (sessionExpiryByCanonicalId.get(cKey) || 0)) {
          sessionExpiryByCanonicalId.set(cKey, expMs);
        }
      }
    }
    const missingSet = new Set<string>();
    const extendedExpiryKeys = new Set<string>();
    for (const cid of entitledCourseIdSet) {
      const rawLow = String(cid || '').trim().toLowerCase();
      if (!rawLow) continue;
      if (coursesQuery.isLoading && rawLow.startsWith('bundle')) continue;
      const expanded = bundleMap.get(rawLow);
      const targets =
        expanded && expanded.length > 0
          ? expanded
          : [canonicalizeCourseKey(cid).toLowerCase()];
      const freshEntitlement = entitledCourseMap.get(cid);
      const freshExpMs = freshEntitlement?.expiresAt ? Date.parse(String(freshEntitlement.expiresAt)) : 0;
      for (const target of targets) {
        if (target && !sessionCanonicalIds.has(target)) {
          missingSet.add(target);
        } else if (
          target &&
          Number.isFinite(freshExpMs) &&
          freshExpMs > (sessionExpiryByCanonicalId.get(target) || 0)
        ) {
          extendedExpiryKeys.add(`${target}:${freshEntitlement?.expiresAt || freshExpMs}`);
        }
      }
    }
    if (missingSet.size === 0 && extendedExpiryKeys.size === 0) {
      lastUnlockSyncSigRef.current = '';
      return;
    }
    const missingSig = `${String(user.email || '').trim().toLowerCase()}|${Array.from(missingSet).sort().join(',')}|${Array.from(extendedExpiryKeys).sort().join(',')}`;
    if (lastUnlockSyncSigRef.current === missingSig) {
      return;
    }
    lastUnlockSyncSigRef.current = missingSig;
    void refreshPermissions().catch(() => null);
  }, [
    entitledCourseIdSet,
    entitledCourseMap,
    coursesQuery.data,
    coursesQuery.isLoading,
    isDemoMode,
    user?.email,
    user?.role,
    user?.onlineCourses,
    refreshPermissions,
  ]);

  const isCourseEntitled = (courseId: string): boolean => {
    if (user?.role === 'admin') return true;
    if (user?.role === 'teacher') {
      if (Boolean(highlightQuestionId || searchParams.get('tab') === 'forum')) {
        return true;
      }
      const targetKey = canonicalizeCourseKey(courseId).toLowerCase();
      return (
        Array.isArray(user.assignedCourses) &&
        user.assignedCourses.some(
          (cid) => canonicalizeCourseKey(String(cid || '')).toLowerCase() === targetKey
        )
      );
    }
    if (entitledCourseIdSet.has(courseId) || entitledCourseIdSet.has(canonicalizeCourseKey(courseId))) return true;
    if (isDemoMode && entitledCourseIdSet.size === 0) {
      return courseId === DEMO_COURSES[0]?.id;
    }
    return false;
  };

  const myEntitledCourses = useMemo(
    () =>
      disambiguateCatalogCourses(
        coursesList.filter((c) => isCourseEntitled(c.id))
      ),
    [coursesList, user, isDemoMode, entitledCourseIdSet]
  );

  const exploreUnentitledCourses = useMemo(
    () =>
      disambiguateCatalogCourses(
        coursesList.filter((c) => !isCourseEntitled(c.id))
      ),
    [coursesList, user, isDemoMode, entitledCourseIdSet]
  );

  const activeCourse: KtnCourse = useMemo(() => {
    return (
      coursesList.find((c) => c.id === selectedCourseId) ||
      coursesList[0] ||
      (isDemoMode
        ? DEMO_COURSES[0]
        : {
            id: selectedCourseId,
            code: 'HSK',
            title: tr('Khóa học tiếng Trung Khổng Tử Nhí', 'Khong Tu Nhi Chinese Course'),
            shortTitle: tr('Khóa học', 'Course'),
          })
    );
  }, [coursesList, selectedCourseId, isDemoMode, tr]);

  const [nowMs, setNowMs] = useState<number>(() => getServerNowMs());
  const activeCourseEntitlement = useMemo(
    () => getCourseEntitlement(activeCourse.id),
    [entitledCourseMap, activeCourse.id]
  );
  const activeCourseExpInfo = useMemo(
    () => computeCourseExpirationInfo(activeCourseEntitlement, nowMs, lang),
    [activeCourseEntitlement, nowMs, lang]
  );

  const hasAnyExpiringSoonCourse = useMemo(() => {
    if (activeCourseExpInfo.statusKey === 'expiring_soon') return true;
    for (const ent of entitledCourseMap.values()) {
      const info = computeCourseExpirationInfo(ent, nowMs, lang);
      if (info.statusKey === 'expiring_soon') return true;
    }
    return false;
  }, [activeCourseExpInfo.statusKey, entitledCourseMap, nowMs, lang]);

  useEffect(() => {
    setNowMs(getServerNowMs());
  }, [activeCourseEntitlement?.limitTime, activeCourseEntitlement?.expiresAt, activeCourse.id]);

  // Update clock every 1s client-side from server timestamp when any course is <= 7 days remaining (never poll API every second)
  useEffect(() => {
    if (!hasAnyExpiringSoonCourse) return;
    const timer = window.setInterval(() => {
      setNowMs(getServerNowMs());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasAnyExpiringSoonCourse]);

  const refetchStudentMe = studentMeQuery.refetch;

  const lastFocusSyncAtRef = useRef<number>(0);
  // Re-sync silently when tab is reopened/focused without unmounting active video player
  useEffect(() => {
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(getServerNowMs());
        if (!isDemoMode && user?.role === 'student') {
          const now = Date.now();
          if (now - lastFocusSyncAtRef.current < 5000) return;
          lastFocusSyncAtRef.current = now;
          void refetchStudentMe();
          void refreshPermissions().catch(() => null);
        }
      }
    };
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [isDemoMode, user?.role, refetchStudentMe, refreshPermissions]);

  // Non-intrusive copyright guard for PrintScreen & Ctrl/Cmd+S while viewing lessons
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;

      const isSaveShortcut = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's';
      const isPrintScreen = e.key === 'PrintScreen';
      if (isSaveShortcut) e.preventDefault();

      if (isSaveShortcut || isPrintScreen) {
        addToast({
          title: tr('Nội dung có bản quyền Khổng Tử Nhí', 'Khong Tu Nhi Copyright Notice'),
          description: tr(
            'Bài giảng và tài liệu chỉ dành cho học viên học tập cá nhân, nghiêm cấm tải lậu hoặc phát tán.',
            'Lessons and materials are for personal study only; unauthorized saving or redistribution is prohibited.'
          ),
          variant: 'warning',
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addToast, tr]);

  // Open Registration Modal and auto-fill from session/profile (Phase 4.3)
  const openRegistrationModal = (course: KtnCourse) => {
    const stuProfile = studentMeQuery.data;
    setRegisterModalCourse(course);
    setActiveCreatedOrder(null);
    setRegError(null);
    setRegStudentName(stuProfile?.name || user?.name || '');
    setRegParentPhone(stuProfile?.phone || user?.phone || '');
    setRegParentName(stuProfile?.parent_name || user?.parentName || '');
    setRegNote('');
    setRegDurationPreset('1m');
    setRegUpdateProfilePhone(false);
    setRegIdempotencyKey(`STU-ORD-${course.id}-${Date.now()}`);
  };

  const openDemoVideoModal = (course: KtnCourse) => {
    setDemoEnded(false);
    setDemoModalCourse(course);
  };

  // Create In-App Student Order Mutation (Phase 4.4)
  const createStudentOrderMutation = useMutation({
    mutationFn: async () => {
      if (!registerModalCourse) throw new Error(tr('Chưa chọn khóa học', 'No course selected'));
      setRegError(null);
      const cleanPhone = regParentPhone.replace(/[^\d]/g, '');
      if (!VALID_VN_PHONE_REGEX.test(cleanPhone)) {
        throw new Error(
          tr(
            'Số điện thoại / Zalo phụ huynh không hợp lệ (vui lòng nhập đủ 10 số bắt đầu bằng 0).',
            'Invalid parent phone / Zalo number (please enter 10 digits starting with 0).'
          )
        );
      }

      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 300));
        const demoOrder: KtnOrder = {
          order_id: `ORD-DEMO-${Date.now().toString().slice(-5)}`,
          student_name: regStudentName || user?.name || tr('Học viên KTN', 'KTN Student'),
          parent_name: regParentName.trim(),
          student_email: user?.email || 'hoangngan@khongtunhi.com',
          phone: cleanPhone,
          parent_phone: cleanPhone,
          course_id: registerModalCourse.id,
          course_name: registerModalCourse.title,
          amount:
            registerModalCourse.isBundle
              ? (registerModalCourse.price || 2990000)
              : regDurationPreset === '3m'
              ? (registerModalCourse.price || 360000) * 3
              : (registerModalCourse.price || 360000),
          payment_method: 'VietQR',
          payment_status: 'pending_verification',
          payment_detailed_status: 'unpaid',
          contact_status: 'not_called',
          approval_status: 'pending',
          source: 'authenticated_student',
          source_label: tr('Học viên đang đăng nhập', 'Logged-in student'),
          student_tracker_stage: 'received',
          student_tracker_label: tr('Đã tiếp nhận', 'Received'),
          created_at: new Date().toISOString(),
        };
        return {
          ok: true,
          orderId: demoOrder.order_id,
          order: demoOrder,
          paymentInfo: {
            bankId: 'MB',
            bankName: tr('MB Bank (Ngân hàng Quân Đội)', 'MB Bank'),
            accountNumber: '0000000000',
            accountName: 'HOC VIEN KHONG TU NHI',
            amount: demoOrder.amount,
            transferContent: demoOrder.order_id,
            qrUrl: `https://img.vietqr.io/image/MB-0000000000-compact2.png?amount=${demoOrder.amount}&addInfo=${demoOrder.order_id}`,
          },
          message: tr('Đơn của em đang chờ xác nhận.', 'Your order is pending confirmation.'),
        };
      }

      const modalEnt = getCourseEntitlement(registerModalCourse.id);
      const modalExp = computeCourseExpirationInfo(modalEnt, nowMs, lang);
      return ktnApi.createStudentOrder({
        courseId: registerModalCourse.id,
        durationPreset: registerModalCourse.isBundle ? 'unlimited' : regDurationPreset,
        isRenewal: Boolean(modalEnt && (modalExp.isExpired || modalExp.statusKey === 'expiring_soon')),
        studentName: regStudentName.trim() || user?.name || undefined,
        parentName: regParentName.trim() || undefined,
        parentPhone: cleanPhone,
        note: regNote.trim() || undefined,
        updateProfilePhone: regUpdateProfilePhone,
        idempotencyKey: regIdempotencyKey,
      });
    },
    onSuccess: (res) => {
      setRegError(null);
      setActiveCreatedOrder({
        order: res.order,
        paymentInfo: res.paymentInfo || res.order.payment_info || null,
      });
      queryClient.invalidateQueries({ queryKey: ['ktn-student-my-orders'] });
      if (regUpdateProfilePhone) {
        queryClient.invalidateQueries({ queryKey: ['ktn-student-me'] });
      }
      addToast({
        title: tr('Đơn của em đang chờ xác nhận.', 'Your order is pending confirmation.'),
        description: tr(
          `Mã đơn ${res.orderId} đã được ghi nhận thành công.`,
          `Order ID ${res.orderId} has been recorded.`
        ),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      setRegError(err.message);
    },
  });

  // Report Transfer Mutation
  const reportPaymentMutation = useMutation({
    mutationFn: async (params: { orderId: string; paymentTxRef?: string }) => {
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 250));
        return {
          ok: true,
          order: activeCreatedOrder?.order
            ? {
                ...activeCreatedOrder.order,
                payment_detailed_status: 'customer_reported' as const,
                student_tracker_stage: 'awaiting_payment' as const,
                student_tracker_label: tr(
                  'Chờ thanh toán (Đã báo chuyển khoản)',
                  'Awaiting payment (Transfer reported)'
                ),
              }
            : ({} as KtnOrder),
          message: tr(
            'Đã ghi nhận thông báo chuyển khoản. Học vụ sẽ kiểm tra giao dịch và xác nhận sớm nhất!',
            'Transfer report recorded. Academic staff will verify and confirm shortly!'
          ),
        };
      }
      return ktnApi.reportOrderPayment(params);
    },
    onSuccess: (res) => {
      if (res.order && res.order.order_id) {
        setActiveCreatedOrder((prev) =>
          prev
            ? {
                ...prev,
                order: res.order,
              }
            : null
        );
      }
      queryClient.invalidateQueries({ queryKey: ['ktn-student-my-orders'] });
      addToast({
        title: tr('Đã gửi thông báo chuyển khoản!', 'Transfer report sent!'),
        description: res.message,
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Không thể gửi báo cáo chuyển khoản', 'Unable to send transfer report'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  // 2. Fetch Lesson Units for Selected Course (block GET /api/ktn/courses/units whenever live-only or unentitled student lacks course entitlement)
  const studentNeedsEntitlementCheck = Boolean(
    !isDemoMode &&
      videoDemoScenario === 'live_real' &&
      user?.role === 'student' &&
      !isCourseEntitled(activeCourse.id)
  );
  const studentEntitlementSettled = Boolean(
    (studentMeQuery.isFetched || studentMeQuery.isError) &&
      (myOrdersQuery.isFetched || myOrdersQuery.isError)
  );
  const studentDefinitelyUnentitled =
    studentNeedsEntitlementCheck && studentEntitlementSettled;
  const studentAwaitingEntitlementCheck =
    studentNeedsEntitlementCheck && !studentEntitlementSettled;

  const unitsQuery = useQuery<KtnLessonUnit[]>({
    queryKey: [
      'ktn-course-units',
      activeCourse.id,
      user?.email,
      isDemoMode,
      videoDemoScenario,
      isDemoMode || videoDemoScenario !== 'live_real' ? lang : 'live',
    ],
    queryFn: async () => {
      if (isDemoMode || videoDemoScenario !== 'live_real') {
        if (videoDemoScenario === 'loading') {
          await new Promise((r) => setTimeout(r, 1500));
        }
        if (videoDemoScenario === 'unentitled') {
          throw new KtnApiError({
            message: tr(
              'Tài khoản chưa được mở khóa khóa học này.',
              'Your account does not have access to this course yet.'
            ),
            status: 403,
            code: 'COURSE_NOT_ENTITLED',
          });
        }
        if (videoDemoScenario === 'error') {
          throw new KtnApiError({
            message: tr('Không tải được video bài giảng.', 'Unable to load lesson video.'),
            status: 502,
            code: 'STREAM_ERROR',
          });
        }
        return DEMO_LESSONS;
      }

      if (user?.role === 'student' && !isCourseEntitled(activeCourse.id)) {
        return [];
      }

      return ktnApi.getCourseUnits(activeCourse.id);
    },
    enabled:
      (Boolean(user) || isDemoMode) &&
      !studentNeedsEntitlementCheck &&
      !studentDefinitelyUnentitled &&
      !studentAwaitingEntitlementCheck,
    retry: false,
  });

  const lessons: KtnLessonUnit[] = useMemo(() => {
    if (unitsQuery.data && unitsQuery.data.length > 0) {
      return unitsQuery.data;
    }
    if (isDemoMode) return DEMO_LESSONS;
    return [];
  }, [unitsQuery.data, isDemoMode]);

  const groupedMainLessons = useMemo(() => {
    const groups = new Map<
      number,
      {
        lessonNum: number;
        primaryUnit: KtnLessonUnit;
        subUnits: KtnLessonUnit[];
        title: string;
        titleZh: string;
        titleVi: string;
        duration: string;
      }
    >();

    for (const u of lessons) {
      if (u.unitType === 'workbook') continue;
      const lNum = Number(u.lessonNumber || u.num || 1);
      if (!groups.has(lNum)) {
        groups.set(lNum, {
          lessonNum: lNum,
          primaryUnit: u,
          subUnits: [],
          title: u.title,
          titleZh: u.titleZh || '',
          titleVi: u.titleVi || '',
          duration: u.duration || '12:00',
        });
      }
      groups.get(lNum)!.subUnits.push(u);
    }

    return Array.from(groups.values());
  }, [lessons]);

  const workbookUnits = useMemo(
    () => lessons.filter((u) => u.unitType === 'workbook'),
    [lessons]
  );

  const activeLesson: KtnLessonUnit | null = useMemo(() => {
    if (lessons.length === 0) return null;
    if (selectedUnitId) {
      const byUnitId = lessons.find(
        (l) =>
          String(l.unitId || l._id || l.id) === String(selectedUnitId)
      );
      if (byUnitId) return byUnitId;
    }
    return (
      lessons.find(
        (l) => Number(l.lessonNumber || l.num) === Number(selectedLessonNum)
      ) ||
      lessons[0] ||
      null
    );
  }, [lessons, selectedLessonNum, selectedUnitId]);

  const activeLessonGroup = useMemo(() => {
    if (!activeLesson) return null;
    const lNum = Number(activeLesson.lessonNumber || activeLesson.num);
    return groupedMainLessons.find((g) => g.lessonNum === lNum) || null;
  }, [groupedMainLessons, activeLesson]);

  // 3. Fetch Student Homeworks
  const homeworksQuery = useQuery<KtnHomework[]>({
    queryKey: ['ktn-homeworks', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_HOMEWORKS;
      return ktnApi.getHomeworks();
    },
    enabled: Boolean(user) || isDemoMode,
  });

  const currentLessonHomework = useMemo(() => {
    if (!activeLesson) return null;
    if (isDemoMode && videoDemoScenario === 'homework_pending') {
      return null;
    }
    if (isDemoMode && videoDemoScenario === 'homework_submitted') {
      return {
        ...DEMO_HOMEWORKS[0],
        id: 'DEMO-HW-SUBMITTED-STATE',
        course_id: activeCourse.id,
        lesson_num: activeLesson.num,
        lesson_title: activeLesson.title,
        status: 'pending' as const,
        score: null,
        teacher_feedback: '',
        student_note: tr(
          'Con vừa nộp bản thu âm đọc từ mới bài này ạ!',
          'I just submitted my vocabulary audio recording for this lesson!'
        ),
      };
    }
    const list = homeworksQuery.data || [];
    const targetLessonNum = Number(activeLesson.lessonNumber || activeLesson.num);
    return (
      list.find(
        (h) =>
          String(h.course_id) === String(activeCourse.id) &&
          Number(h.lesson_num) === targetLessonNum
      ) || null
    );
  }, [homeworksQuery.data, activeCourse.id, activeLesson, isDemoMode, videoDemoScenario, tr]);

  // 4. Submit Homework Mutation (Presigned S3 Upload + POST /api/ktn/homeworks, or Text Answer, up to 3 files)
  const submitHomeworkMutation = useMutation({
    mutationFn: async (params: {
      file?: File | Blob | null;
      fileName?: string;
      files?: Array<{ blob: File | Blob; name: string }>;
      note: string;
      submissionMode?: 'file' | 'text';
      textAnswer?: string;
      workbookAnswers?: Record<string, unknown>;
      onProgress?: (pct: number) => void;
    }) => {
      if (!activeLesson) throw new Error(tr('Chưa chọn bài học', 'No lesson selected'));
      if (user?.role === 'teacher' || user?.role === 'admin') {
        throw new Error(
          tr(
            'Chế độ Giáo viên xem thử — không ghi nhận nộp BTVN học viên',
            'Teacher preview mode — student homework submission is disabled'
          )
        );
      }
      const targetLessonNum = Number(activeLesson.lessonNumber || activeLesson.num);

      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 450));
        return {
          homework: {
            ...DEMO_HOMEWORKS[0],
            id: `demo_hw_${activeCourse.id}_${targetLessonNum}`,
            student_email: user?.email || 'demo@khongtunhi.com',
            student_name: user?.name || tr('Học viên KTN', 'KTN Student'),
            class_code: user?.classCode || null,
            course_id: activeCourse.id,
            lesson_num: targetLessonNum,
            lesson_title: activeLesson.title,
            file_url: '',
            file_type: params.submissionMode === 'text' ? 'text' : 'audio',
            attachments: [],
            workbook_answers: params.workbookAnswers ? { ...params.workbookAnswers, ...(params.textAnswer ? { textAnswer: params.textAnswer } : {}) } : params.textAnswer ? { textAnswer: params.textAnswer } : {},
            student_note: params.note,
            status: 'pending' as const,
            score: null,
            teacher_feedback: '',
            submitted_at: new Date().toISOString(),
          },
          syncStatus: 'synced',
        };
      }

      const effectiveMaxFiles = Math.max(
        1,
        Math.min(10, Number(activeLesson.homeworkAssignment?.maxFiles) || 5)
      );
      const filesList =
        Array.isArray(params.files) && params.files.length > 0
          ? params.files.slice(0, effectiveMaxFiles)
          : params.file
          ? [{ blob: params.file, name: params.fileName || `btvn-bai-${targetLessonNum}.dat` }]
          : [];

      if (filesList.length === 0 || params.submissionMode === 'text') {
        return ktnApi.submitHomework({
          courseId: activeCourse.id,
          classCode: '',
          lessonNum: targetLessonNum,
          lessonTitle: activeLesson.title,
          unitId: activeLesson.unitId || activeLesson._id || activeLesson.id || null,
          fileUrl: '',
          fileType: 'text/plain',
          studentNote: params.note,
          textAnswer: params.textAnswer || params.note,
          workbookAnswers: params.workbookAnswers,
          submissionMode: 'text',
          attachments: [],
        });
      }

      const uploadedItems: Array<{ title: string; fileUrl: string; mediaType: string; size: number }> = [];
      for (let i = 0; i < filesList.length; i++) {
        const f = filesList[i];
        const uploaded = await ktnApi.uploadHomeworkFile(
          f.blob,
          f.name || `btvn-bai-${targetLessonNum}-${i + 1}.dat`,
          (pct) => {
            const overallPct = Math.round(((i + pct / 100) / filesList.length) * 100);
            params.onProgress?.(overallPct);
          }
        );
        uploadedItems.push({
          title:
            f.name ||
            tr(`Bài nộp Bài ${targetLessonNum} (${i + 1})`, `Lesson ${targetLessonNum} submission (${i + 1})`),
          fileUrl: uploaded.fileUrl,
          mediaType: uploaded.fileType,
          size: uploaded.size,
        });
      }

      const primary = uploadedItems[0];
      return ktnApi.submitHomework({
        courseId: activeCourse.id,
        classCode: '',
        lessonNum: targetLessonNum,
        lessonTitle: activeLesson.title,
        unitId: activeLesson.unitId || activeLesson._id || activeLesson.id || null,
        fileUrl: primary.fileUrl,
        fileType: primary.mediaType,
        studentNote: params.note,
        textAnswer: params.textAnswer || undefined,
        workbookAnswers: params.workbookAnswers,
        submissionMode: 'file',
        attachments: uploadedItems,
      });
    },
    onSuccess: (res) => {
      if (res?.homework) {
        queryClient.setQueryData<KtnHomework[]>(
          ['ktn-homeworks', user?.email, isDemoMode],
          (prev = []) => {
            const next = prev.filter(
              (h) =>
                h.id !== res.homework.id &&
                !(
                  String(h.course_id) === String(res.homework.course_id) &&
                  Number(h.lesson_num) === Number(res.homework.lesson_num)
                )
            );
            return [res.homework, ...next];
          }
        );
      }
      if (!isDemoMode) {
        queryClient.invalidateQueries({ queryKey: ['ktn-homeworks'] });
        queryClient.invalidateQueries({ queryKey: ['ktn-forum-questions'] });
        queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
        queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
        queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
      }
      const submittedCourseId = String(res?.homework?.course_id || activeCourse.id || '');
      const submittedLessonNum = Number(res?.homework?.lesson_num || activeLessonNumber || 1);
      const postedForumQId = String(
        res?.forumQuestionId ||
          (res?.homework?.workbook_answers as Record<string, unknown> | undefined)
            ?._forumQuestionId ||
          ''
      ).trim();
      const isCourseForumSubmission = !submittedCourseId.toUpperCase().startsWith('CLASS_');

      addToast({
        title: isCourseForumSubmission
          ? tr('Đã nộp bài tập & đăng lên Diễn đàn!', 'Homework submitted & posted to Forum!')
          : tr('Đã nộp bài tập thành công!', 'Homework submitted successfully!'),
        description: isCourseForumSubmission
          ? tr(
              `Bài làm Bài ${submittedLessonNum} đã lên mục Bài tập trên Diễn đàn để thầy/cô chấm.`,
              `Your Lesson ${submittedLessonNum} homework is live in the Forum under Homework for teachers to grade.`
            )
          : user?.classCode
          ? tr(
              `Bài làm của em đã được lưu và gửi tới giáo viên phụ trách lớp ${user.classCode}.`,
              `Your work has been saved and sent to the teacher of class ${user.classCode}.`
            )
          : tr(
              'Bài làm của em đã được gửi lên Hỏi đáp để thầy/cô vào nhận chấm và chữa bài.',
              'Your work has been posted to Q&A for teachers to claim and grade.'
            ),
        variant: 'success',
      });

      if (isCourseForumSubmission && !isDemoMode && user?.role === 'student') {
        setActiveTab('forum');
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('courseId', activeCourse.id);
        nextParams.set('lesson', String(submittedLessonNum));
        nextParams.set('tab', 'forum');
        if (postedForumQId) {
          nextParams.set('questionId', postedForumQId);
        }
        const uId = activeLesson?.unitId || activeLesson?._id || activeLesson?.id || null;
        if (uId) nextParams.set('unitId', String(uId));
        setSearchParams(nextParams, { replace: true });
      }
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Chưa nộp được bài tập', 'Could not submit homework'),
        description:
          err?.message ||
          tr(
            'Đã xảy ra lỗi khi gửi bài tập. Em hãy thử lại nhé.',
            'An error occurred while submitting homework. Please try again.'
          ),
        variant: 'error',
      });
    },
  });

  // Determine video player status override
  const playerStatusOverride: VideoPlayerStatus | null = useMemo(() => {
    if (videoDemoScenario === 'loading') return 'loading';
    if (videoDemoScenario === 'unentitled') return 'unentitled';
    if (videoDemoScenario === 'error') return 'error';
    if (videoDemoScenario === 'playing') return 'playing';
    if (videoDemoScenario === 'paused') return 'paused';

    if (
      user?.role === 'student' &&
      isCourseEntitled(activeCourse.id) &&
      activeCourseExpInfo.isExpired
    ) {
      return 'expired';
    }

    if (studentDefinitelyUnentitled) {
      return 'unentitled';
    }
    if (studentAwaitingEntitlementCheck) {
      return 'loading';
    }
    if (unitsQuery.isLoading) return 'loading';
    if (unitsQuery.isError) {
      const err = unitsQuery.error as KtnApiError;
      if (
        err?.code === 'COURSE_EXPIRED' ||
        String(err?.message || '').includes('COURSE_EXPIRED') ||
        // Preserve raw Vietnamese backend API error substring matching
        String(err?.message || '').includes('hết thời hạn truy cập') ||
        String(err?.message || '').includes('Thời hạn truy cập khóa học đã kết thúc')
      ) {
        return 'expired';
      }
      if (
        err?.status === 403 ||
        err?.code === 'COURSE_NOT_ENTITLED' ||
        String(err?.message || '').includes('COURSE_NOT_ENTITLED') ||
        // Preserve raw Vietnamese backend API error substring matching
        String(err?.message || '').includes('chưa được cấp quyền') ||
        String(err?.message || '').includes('chưa được mở khóa')
      ) {
        return 'unentitled';
      }
      return 'error';
    }
    if (
      !isDemoMode &&
      videoDemoScenario === 'live_real' &&
      unitsQuery.isSuccess &&
      (!activeLesson ||
        (!activeLesson.streamUrl && !activeLesson.video && !activeLesson.drmEnabled))
    ) {
      return 'unavailable';
    }
    return null;
  }, [
    videoDemoScenario,
    user?.role,
    activeCourse.id,
    activeCourseExpInfo.isExpired,
    entitledCourseIdSet,
    studentDefinitelyUnentitled,
    studentAwaitingEntitlementCheck,
    unitsQuery.isLoading,
    unitsQuery.isError,
    unitsQuery.error,
    unitsQuery.isSuccess,
    isDemoMode,
    activeLesson,
  ]);

  const unavailableVideoMessage = useMemo(() => {
    if (!activeLesson) {
      return tr(
        'Khóa học này chưa có video bài giảng nào được đăng tải. Em hãy liên hệ Học vụ để được hỗ trợ nhé.',
        'This course does not have any published video lessons yet. Please contact academic support.'
      );
    }
    if (
      (activeLesson.materials?.length || 0) > 0 ||
      (activeLesson.audioTracks?.length || 0) > 0
    ) {
      return tr(
        'Video bài giảng của bài này đang được Học viện cập nhật. Em vẫn có thể học Giáo trình, nghe Audio và làm Bài tập ở các tab bên dưới!',
        'The lecture video for this lesson is being updated. You can still use the Textbook, Audio, and Homework tabs below!'
      );
    }
    return tr(
      'Bài giảng này hiện chưa có video. Em có thể chuyển sang bài kế tiếp hoặc nhắn cho thầy/cô hỗ trợ nhé.',
      'No video is available for this lesson yet. Please continue to the next lesson or ask your teacher.'
    );
  }, [activeLesson, tr]);

  const [drmManualRetrying, setDrmManualRetrying] = useState(false);

  const activeDrmUnitId = String(
    activeLesson?.unitId || activeLesson?._id || activeLesson?.id || ''
  ).trim();
  const isDrmLessonActive = Boolean(
    !isDemoMode &&
      videoDemoScenario === 'live_real' &&
      activeLesson?.drmEnabled &&
      activeDrmUnitId &&
      playerStatusOverride !== 'expired' &&
      playerStatusOverride !== 'unentitled'
  );
  const drmPlaybackQuery = useQuery<KtnDrmPlaybackInfo | null>({
    queryKey: ['ktn-drm-playback', activeCourse.id, activeDrmUnitId, user?.email],
    queryFn: async () => {
      if (!activeDrmUnitId) return null;
      return ktnApi.getDrmPlayback(activeDrmUnitId, activeCourse.id);
    },
    enabled: isDrmLessonActive,
    staleTime: 1000 * 45,
    gcTime: 1000 * 90,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
  });

  const effectivePlayerStatusOverride: VideoPlayerStatus | null = useMemo(() => {
    if (playerStatusOverride) return playerStatusOverride;
    if (drmPlaybackQuery.isError) {
      const drmErr = drmPlaybackQuery.error as KtnApiError;
      if (drmErr?.code === 'COURSE_EXPIRED') return 'expired';
      if (drmErr?.code === 'COURSE_NOT_ENTITLED') return 'unentitled';
    }
    return null;
  }, [playerStatusOverride, drmPlaybackQuery.isError, drmPlaybackQuery.error]);

  const lastExpiredSyncKeyRef = useRef<string>('');
  // When countdown transitions to expired or server returns 403 COURSE_EXPIRED, silently re-verify permissions server-side once per course
  useEffect(() => {
    const shouldVerifyExpired = Boolean(
      !isDemoMode &&
        user?.role === 'student' &&
        isCourseEntitled(activeCourse.id) &&
        (activeCourseExpInfo.isExpired || effectivePlayerStatusOverride === 'expired')
    );
    if (!shouldVerifyExpired) {
      lastExpiredSyncKeyRef.current = '';
      return;
    }
    const expiredSyncKey = `${String(user?.email || '').trim().toLowerCase()}|${activeCourse.id}`;
    if (lastExpiredSyncKeyRef.current === expiredSyncKey) {
      return;
    }
    lastExpiredSyncKeyRef.current = expiredSyncKey;
    void studentMeQuery.refetch();
    void refreshPermissions().catch(() => null);
    if (activeCourseExpInfo.isExpired && !unitsQuery.isError) {
      void unitsQuery.refetch();
    }
  }, [
    activeCourseExpInfo.isExpired,
    effectivePlayerStatusOverride,
    activeCourse.id,
    isDemoMode,
    user?.role,
    user?.email,
    refreshPermissions,
  ]);

  const activeLessonNumber = Number(activeLesson?.lessonNumber || activeLesson?.num || 1);
  const lessonKey = `${activeCourse.id}:${activeLessonNumber}`;
  const isCurrentLessonCompleted = Boolean(completedLessons[lessonKey]);

  const [lessonNotes, setLessonNotes] = useState<LessonNoteItem[]>(() =>
    readLessonNotesFromStorage(activeCourse.id, activeLessonNumber, user?.email)
  );

  useEffect(() => {
    setLessonNotes(readLessonNotesFromStorage(activeCourse.id, activeLessonNumber, user?.email));
    setNoteDraft('');
  }, [activeCourse.id, activeLessonNumber, user?.email]);

  useEffect(() => {
    setHomeworkVideoExpanded(false);
  }, [activeTab]);

  // Close course switcher dropdown on outside click or Escape
  useEffect(() => {
    if (!courseMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (courseMenuRef.current && !courseMenuRef.current.contains(e.target as Node)) {
        setCourseMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCourseMenuOpen(false);
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onEsc);
    };
  }, [courseMenuOpen]);

  // Single-key 'F' shortcut toggles Góc tập trung when not typing in an input
  useEffect(() => {
    const onFocusHotkey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsTheaterMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onFocusHotkey);
    return () => window.removeEventListener('keydown', onFocusHotkey);
  }, []);

  // Scroll active lesson gently into view inside right syllabus list
  useEffect(() => {
    const el = syllabusItemRefs.current[activeLessonNumber];
    try {
      el?.scrollIntoView?.({ block: 'nearest' });
    } catch {
      // ignore in jsdom
    }
  }, [activeLessonNumber, activeCourse.id]);

  const orderedMainUnits = useMemo(
    () => groupedMainLessons.flatMap((g) => g.subUnits),
    [groupedMainLessons]
  );
  const currentMainUnitIndex = useMemo(() => {
    if (!activeLesson || orderedMainUnits.length === 0) return -1;
    const activeUid = String(activeLesson.unitId || activeLesson._id || activeLesson.id || '');
    return orderedMainUnits.findIndex(
      (u) => String(u.unitId || u._id || u.id || '') === activeUid
    );
  }, [orderedMainUnits, activeLesson]);
  const prevMainUnit =
    currentMainUnitIndex > 0 ? orderedMainUnits[currentMainUnitIndex - 1] : null;
  const nextMainUnit =
    currentMainUnitIndex >= 0 && currentMainUnitIndex < orderedMainUnits.length - 1
      ? orderedMainUnits[currentMainUnitIndex + 1]
      : null;

  const persistNotes = (next: LessonNoteItem[]) => {
    setLessonNotes(next);
    try {
      localStorage.setItem(
        getLessonNotesStorageKey(activeCourse.id, activeLessonNumber, user?.email),
        JSON.stringify(next)
      );
    } catch {
      // ignore storage quota errors
    }
  };

  const handleSaveNote = () => {
    const clean = noteDraft.trim();
    if (!clean) return;
    const partLabel = activeLesson?.partNumber
      ? tr(`Phần ${activeLesson.partNumber}`, `Part ${activeLesson.partNumber}`)
      : tr(`Bài ${activeLessonNumber}`, `Lesson ${activeLessonNumber}`);
    const newItem: LessonNoteItem = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sec: Math.max(0, Math.floor(liveVideoState.currentTime || 0)),
      partLabel,
      text: clean,
      createdAt: Date.now(),
    };
    persistNotes([newItem, ...lessonNotes]);
    setNoteDraft('');
    addToast({
      title: tr(
        `Đã lưu ghi chú lúc ${formatClockSec(newItem.sec)}`,
        `Saved note at ${formatClockSec(newItem.sec)}`
      ),
      variant: 'success',
    });
  };

  const handleDeleteNote = (id: string) => {
    persistNotes(lessonNotes.filter((n) => n.id !== id));
  };

  const handleJumpToNote = (sec: number) => {
    setHomeworkVideoExpanded(true);
    setSeekVideoTimestamp({ seconds: sec, nonce: Date.now() });
  };

  const latestWatchTelemetryRef = useRef<
    Record<string, { watchedSeconds: number; durationSeconds: number; unitId: string }>
  >({});

  const handleVideoWatchProgress = React.useCallback(
    (info: {
      unitId: string;
      watchedSeconds: number;
      positionSeconds: number;
      durationSeconds: number;
      reason: 'heartbeat' | 'pause' | 'ended';
    }) => {
      const lessonKey = `${activeCourse.id}-L${activeLessonNumber}`;
      const prev = latestWatchTelemetryRef.current[lessonKey];
      const mergedWatched = Math.max(prev?.watchedSeconds || 0, info.watchedSeconds);
      const mergedDuration = Math.max(prev?.durationSeconds || 0, info.durationSeconds);
      latestWatchTelemetryRef.current[lessonKey] = {
        watchedSeconds: mergedWatched,
        durationSeconds: mergedDuration,
        unitId: info.unitId,
      };
      if (!isDemoMode && user?.email) {
        void ktnApi
          .saveLearningProgress({
            lessonKey,
            courseId: activeCourse.id,
            unitId: info.unitId,
            lessonNum: activeLessonNumber,
            watchedSeconds: mergedWatched,
            durationSeconds: mergedDuration,
            watchOnly: true,
            silentBackgroundSync: true,
          })
          .catch(() => null);
      }
    },
    [activeCourse.id, activeLessonNumber, isDemoMode, user?.email]
  );

  const handleToggleCompleted = () => {
    if (!activeLesson) return;
    const willComplete = !isCurrentLessonCompleted;
    const lessonKey = `${activeCourse.id}-L${activeLessonNumber}`;
    const watchMeta = latestWatchTelemetryRef.current[lessonKey];
    toggleLessonCompleted(activeCourse.id, activeLessonNumber);
    if (!isDemoMode && user?.email) {
      void ktnApi
        .saveLearningProgress({
          lessonKey,
          courseId: activeCourse.id,
          unitId:
            watchMeta?.unitId ||
            activeLesson.unitId ||
            activeLesson._id ||
            activeLesson.id ||
            null,
          lessonNum: activeLessonNumber,
          watchedSeconds: watchMeta?.watchedSeconds,
          durationSeconds:
            watchMeta?.durationSeconds || Math.max(0, Math.round(liveVideoState.duration || 0)),
          completed: willComplete,
        })
        .catch(() => null);
    }
    addToast({
      title: willComplete
        ? tr('Tuyệt vời! Đã hoàn thành bài học 🎉', 'Great! Lesson marked complete 🎉')
        : tr('Đã bỏ đánh dấu hoàn thành bài học', 'Unmarked lesson completion'),
      variant: 'success',
    });
  };

  const totalCurriculumCount = Math.max(
    groupedMainLessons.length > 0 ? groupedMainLessons.length : lessons.length,
    activeCourse.lessonsCount || 1
  );
  const completedCount =
    groupedMainLessons.length > 0
      ? groupedMainLessons.filter(
          (g) => completedLessons[`${activeCourse.id}:${g.lessonNum}`]
        ).length
      : lessons.length > 0
      ? lessons.filter((l) => completedLessons[`${activeCourse.id}:${l.num}`]).length
      : Object.keys(completedLessons).filter(
          (k) => k.startsWith(`${activeCourse.id}:`) && completedLessons[k]
        ).length;

  const activeCourseSubmittedHomeworks = useMemo(
    () =>
      (homeworksQuery.data || []).filter(
        (h) => String(h.course_id) === String(activeCourse.id)
      ),
    [homeworksQuery.data, activeCourse.id]
  );

  const myOrdersList = myOrdersQuery.data || [];

  const handleSelectLessonGroup = (group: {
    lessonNum: number;
    primaryUnit: KtnLessonUnit;
  }) => {
    const uid =
      group.primaryUnit.unitId || group.primaryUnit._id || group.primaryUnit.id || null;
    setSelectedLessonNum(group.lessonNum);
    setSelectedUnitId(uid);
    syncUrlParams(activeCourse.id, group.lessonNum, activeTab, uid);
  };

  const handleSelectUnit = (unit: KtnLessonUnit) => {
    const lNum = Number(unit.lessonNumber || unit.num || 1);
    const uid = unit.unitId || unit._id || unit.id || null;
    setSelectedLessonNum(lNum);
    setSelectedUnitId(uid);
    syncUrlParams(activeCourse.id, lNum, activeTab, uid);
  };

  const activeOrderedCourses = useMemo(
    () =>
      disambiguateCatalogCourses(
        [...coursesList].sort((a, b) => {
          const aEnt = isCourseEntitled(a.id) ? 0 : 1;
          const bEnt = isCourseEntitled(b.id) ? 0 : 1;
          return aEnt - bEnt;
        })
      ),
    [coursesList, user, isDemoMode, entitledCourseIdSet]
  );

  const isHomeworkFocused =
    activeTab === 'homework' &&
    !homeworkVideoExpanded &&
    effectivePlayerStatusOverride !== 'unentitled' &&
    effectivePlayerStatusOverride !== 'expired';
  const isRightPanelHidden = isTheaterMode || isHomeworkFocused;
  const showFullCatalogSection =
    myEntitledCourses.length === 0 ||
    effectivePlayerStatusOverride === 'unentitled' ||
    effectivePlayerStatusOverride === 'expired' ||
    catalogDrawerOpen;
  const progressPct =
    totalCurriculumCount > 0
      ? Math.min(100, Math.round((completedCount / totalCurriculumCount) * 100))
      : 0;

  return (
    <div data-testid="video-learning-page" className="min-h-[calc(100vh-4rem)] pb-8 sm:pb-6">
      {/* Demo Mode Video State Switcher */}
      {isDemoMode && (
        <div className="mx-3 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-1.5 text-xs">
          <span className="font-semibold text-amber-950">
            {tr('Trạng thái kiểm thử Phòng học (Demo):', 'Classroom Demo State:')}
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'live_real', label: tr('Sẵn sàng phát', 'Ready') },
                { id: 'playing', label: tr('Đang phát', 'Playing') },
                { id: 'paused', label: tr('Tạm dừng', 'Paused') },
                { id: 'loading', label: tr('Đang tải (Loading)', 'Loading') },
                { id: 'error', label: tr('Lỗi Stream + Thử lại', 'Stream Error + Retry') },
                { id: 'unentitled', label: tr('Chưa mở khóa (403 Guard)', 'Locked (403 Guard)') },
                { id: 'homework_pending', label: tr('Có bài tập cần nộp', 'Homework Pending') },
                { id: 'homework_submitted', label: tr('Đã nộp bài tập', 'Homework Submitted') },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                data-testid={`video-demo-btn-${st.id}`}
                onClick={() => setVideoDemoScenario(st.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  videoDemoScenario === st.id
                    ? 'bg-red-800 text-white'
                    : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {!isDemoMode && coursesQuery.isError && (
        <div
          role="alert"
          className="mx-3 mt-2 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
        >
          <div className="flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
            <span>
              {tr('Chưa tải được danh sách khóa học.', 'Unable to load course list.')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              void coursesQuery.refetch();
              if (!studentNeedsEntitlementCheck) {
                void unitsQuery.refetch();
              }
            }}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-red-800"
          >
            <RotateCcw className="h-3 w-3" />
            {tr('Thử lại', 'Retry')}
          </button>
        </div>
      )}

      {/* 1. Slim Single-Row Focus Classroom Header (48px) */}
      <header
        data-testid="learning-course-switcher-header"
        className="sticky top-0 z-40 flex min-h-[48px] flex-nowrap items-center justify-between gap-1.5 border-b border-stone-200 bg-white/95 px-2 py-1.5 backdrop-blur-md md:flex-wrap md:gap-2 sm:px-4"
      >
        <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 sm:gap-2.5 md:flex-initial">
          <button
            type="button"
            data-testid="learning-back-home-btn"
            onClick={() => navigate('/')}
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-bold text-stone-700 transition-colors hover:bg-stone-100"
            title={tr('Về Trang chủ', 'Back to Home')}
          >
            <ArrowLeft className="h-3.5 w-3.5 text-red-800" />
            <span className="hidden sm:inline">{tr('Trang chủ', 'Home')}</span>
          </button>

          <div className="hidden h-4 w-px bg-stone-200 sm:block" />

          {/* Compact Course Switcher Dropdown (Hides locked course clutter during study) */}
          <div ref={courseMenuRef} className="relative min-w-0">
            <button
              type="button"
              data-testid="learning-course-dropdown-btn"
              aria-expanded={courseMenuOpen}
              aria-haspopup="listbox"
              onClick={() => setCourseMenuOpen((prev) => !prev)}
              className="inline-flex max-w-[180px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/75 px-2 py-1 text-left transition-colors hover:bg-red-100/80 sm:max-w-[300px] sm:px-2.5"
            >
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-red-800 font-display text-[11px] font-extrabold text-amber-300">
                K
              </span>
              <h1
                data-testid="learning-active-course-title"
                className="truncate font-display text-xs font-bold text-stone-900 sm:text-[13px]"
              >
                {translateCourseTitle(activeCourse.title, lang)}
              </h1>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-red-800 transition-transform ${
                  courseMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {courseMenuOpen && coursesList.length > 0 && (
              <div
                data-testid="learning-course-pills"
                role="listbox"
                className="absolute left-0 top-full z-50 mt-1.5 max-h-[70vh] w-[min(90vw,320px)] overflow-y-auto rounded-xl border border-stone-200 bg-white p-2 shadow-xl"
              >
                {activeOrderedCourses.some((c) => isCourseEntitled(c.id)) && (
                  <p className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    {tr('Khóa đang học của em', 'My Enrolled Courses')}
                  </p>
                )}
                <div className="space-y-1">
                  {activeOrderedCourses
                    .filter((c) => isCourseEntitled(c.id))
                    .map((course) => {
                      const isActiveCourse = activeCourse.id === course.id;
                      return (
                        <button
                          key={course.id}
                          type="button"
                          data-testid={`select-course-${course.id}`}
                          onClick={() => {
                            setSelectedCourseId(course.id);
                            setSelectedLessonNum(1);
                            setSelectedUnitId(null);
                            setCourseMenuOpen(false);
                            syncUrlParams(course.id, 1, activeTab, null);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-bold transition-colors ${
                            isActiveCourse
                              ? 'bg-red-800 text-white'
                              : 'bg-stone-50 text-stone-800 hover:bg-stone-100'
                          }`}
                        >
                          <span className="truncate">
                            {translateCourseTitle(course.displayLabel || course.title, lang)}
                          </span>
                          <CheckCircle2
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isActiveCourse ? 'text-amber-300' : 'text-emerald-600'
                            }`}
                          />
                        </button>
                      );
                    })}
                </div>

                {activeOrderedCourses.some((c) => !isCourseEntitled(c.id)) && (
                  <>
                    <div className="my-2 border-t border-stone-100" />
                    <p className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      {tr('Khám phá thêm', 'Explore More')}
                    </p>
                    <div className="space-y-1">
                      {activeOrderedCourses
                        .filter((c) => !isCourseEntitled(c.id))
                        .map((course) => {
                          const isActiveCourse = activeCourse.id === course.id;
                          return (
                            <button
                              key={course.id}
                              type="button"
                              data-testid={`select-course-${course.id}`}
                              onClick={() => {
                                setSelectedCourseId(course.id);
                                setSelectedLessonNum(1);
                                setSelectedUnitId(null);
                                setCourseMenuOpen(false);
                                syncUrlParams(course.id, 1, activeTab, null);
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition-colors ${
                                isActiveCourse
                                  ? 'bg-red-800 text-white'
                                  : 'text-stone-700 hover:bg-stone-100'
                              }`}
                            >
                              <span className="truncate">
                                {translateCourseTitle(course.displayLabel || course.title, lang)}
                              </span>
                              <Lock
                                className="h-3 w-3 shrink-0 opacity-60"
                                aria-label={tr('Chưa mở', 'Locked')}
                              />
                            </button>
                          );
                        })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Inline Sub-part Video Switcher inside Header (When lesson has multiple parts like 8.1/8.2) */}
          {activeLesson &&
            effectivePlayerStatusOverride !== 'unentitled' &&
            effectivePlayerStatusOverride !== 'expired' &&
            activeLessonGroup &&
            activeLessonGroup.subUnits.length > 1 && (
              <div
                data-testid="lesson-parts-switcher"
                className="hidden flex-wrap items-center gap-1 rounded-lg bg-stone-100 p-0.5 md:flex"
              >
                <span className="hidden items-center gap-1 pl-1.5 text-[11px] font-bold text-stone-500 xl:inline-flex">
                  <Layers className="h-3 w-3 text-red-800" />
                  {tr('Phần:', 'Parts:')}
                </span>
                {activeLessonGroup.subUnits.map((sub, sIdx) => {
                  const subUid = sub.unitId || sub._id || sub.id;
                  const activeUid =
                    activeLesson.unitId || activeLesson._id || activeLesson.id;
                  const isCurrentPart = String(subUid) === String(activeUid);
                  const partCode = sub.partNumber || `${activeLessonGroup.lessonNum}.${sIdx + 1}`;
                  return (
                    <button
                      key={subUid || sIdx}
                      type="button"
                      data-testid={`switch-part-${partCode}`}
                      onClick={() => handleSelectUnit(sub)}
                      className={`inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                        isCurrentPart
                          ? 'bg-red-800 text-white shadow-2xs'
                          : 'text-stone-700 hover:bg-white'
                      }`}
                    >
                      <PlayCircle className="h-3 w-3" />
                      <span>{partCode}</span>
                      {sub.duration && (
                        <span
                          className={`hidden text-[10px] sm:inline ${
                            isCurrentPart ? 'text-red-100' : 'text-stone-400'
                          }`}
                        >
                          {sub.duration}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
        </div>

        {/* Header Right: Progress Bar + Expiration Pill + Focus Mode Toggle + Mobile Lesson Drawer */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <div className="hidden items-center gap-1.5 rounded-lg bg-stone-100 px-2 py-1 sm:inline-flex">
            <div className="h-1.5 w-12 overflow-hidden rounded-full bg-stone-300">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span
              data-testid="learning-course-progress-pill"
              className="text-[11px] font-bold tabular-nums text-emerald-800"
            >
              {completedCount}/{totalCurriculumCount} {tr('bài', 'lessons')}
            </span>
          </div>

          {user?.role === 'student' && isCourseEntitled(activeCourse.id) && (
            activeCourseExpInfo.isExpired || effectivePlayerStatusOverride === 'expired' ? (
              <button
                type="button"
                data-testid="learning-active-course-countdown"
                onClick={() => openRegistrationModal(activeCourse)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-red-300 bg-red-100 px-2.5 py-1 text-[11px] font-bold text-red-900 hover:bg-red-200"
              >
                <Clock className="h-3 w-3 text-red-800" />
                <span>
                  {activeCourseExpInfo.isExpired
                    ? activeCourseExpInfo.studentCardText
                    : tr('Đã hết hạn · Gia hạn', 'Expired · Renew')}
                </span>
              </button>
            ) : (
              <span
                data-testid="learning-active-course-countdown"
                className={`hidden items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold ring-1 md:inline-flex ${
                  activeCourseExpInfo.statusKey === 'expiring_soon'
                    ? 'bg-amber-50 font-mono text-amber-900 ring-amber-300'
                    : 'bg-stone-100 text-stone-700 ring-stone-200'
                }`}
              >
                <Clock className="h-3 w-3 shrink-0" />
                <span>{activeCourseExpInfo.studentCardText}</span>
              </span>
            )
          )}

          {/* Desktop 1-Tap Focus Mode Toggle */}
          <button
            type="button"
            data-testid="learning-focus-mode-toggle"
            aria-pressed={isTheaterMode}
            onClick={() => setIsTheaterMode((prev) => !prev)}
            className={`hidden min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors lg:inline-flex ${
              isTheaterMode
                ? 'bg-red-800 text-white shadow-2xs hover:bg-red-900'
                : 'border border-stone-200 bg-white text-stone-800 hover:border-red-300 hover:bg-red-50 hover:text-red-900'
            }`}
            title={tr('Ẩn/hiện cột mục lục bên phải (Phím F)', 'Toggle right syllabus panel (Key F)')}
          >
            {isTheaterMode ? (
              <PanelRightOpen className="h-3.5 w-3.5" />
            ) : (
              <PanelRightClose className="h-3.5 w-3.5 text-red-800" />
            )}
            <span>
              {isTheaterMode
                ? tr('Mở mục lục', 'Show Lessons')
                : tr('Góc tập trung', 'Focus Mode')}
            </span>
          </button>

          {activeLesson &&
            effectivePlayerStatusOverride !== 'unentitled' &&
            effectivePlayerStatusOverride !== 'expired' && (
              <button
                type="button"
                data-testid="mobile-lesson-drawer-toggle"
                onClick={() => setMobileLessonDrawerOpen((prev) => !prev)}
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-bold text-stone-800 hover:bg-stone-100 lg:hidden"
              >
                <ListVideo className="h-3.5 w-3.5 text-red-800" />
                <span>
                  {tr('Bài', 'Lessons')} ({totalCurriculumCount})
                </span>
              </button>
            )}
        </div>
      </header>

      {/* 2. Focus Classroom Two-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left / Main Stage Column (75% default -> 100% in Focus Mode or Homework Full Width) */}
        <div
          className={`flex min-w-0 flex-col ${
            isRightPanelHidden ? 'lg:col-span-12' : 'lg:col-span-8 xl:col-span-9'
          }`}
        >
          {/* Mobile Collapsible Lesson Picker */}
          {mobileLessonDrawerOpen &&
            activeLesson &&
            effectivePlayerStatusOverride !== 'unentitled' &&
            effectivePlayerStatusOverride !== 'expired' && (
              <div
                data-testid="mobile-lesson-drawer"
                className="m-2.5 rounded-xl border border-stone-200 bg-white p-2 shadow-sm lg:hidden"
              >
                <div className="max-h-64 space-y-1 overflow-y-auto">
                  {groupedMainLessons.map((grp) => {
                    const isSelected =
                      activeLesson.unitType !== 'workbook' &&
                      Number(grp.lessonNum) === Number(activeLessonNumber);
                    const done = Boolean(
                      completedLessons[`${activeCourse.id}:${grp.lessonNum}`]
                    );
                    return (
                      <div
                        key={grp.lessonNum}
                        className="rounded-lg border border-stone-100 bg-stone-50/50 p-1"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectLessonGroup(grp);
                            if (grp.subUnits.length <= 1) {
                              setMobileLessonDrawerOpen(false);
                            }
                          }}
                          className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs ${
                            isSelected
                              ? 'bg-red-50 font-bold text-red-900'
                              : 'font-semibold text-stone-800 hover:bg-stone-100'
                          }`}
                        >
                          <span className="line-clamp-1">{grp.title}</span>
                          <div className="ml-2 flex shrink-0 items-center gap-1.5">
                            <span className="text-[11px] text-stone-500">{grp.duration}</span>
                            {done && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                          </div>
                        </button>

                        {grp.subUnits.length > 1 && (
                          <div className="mt-1 flex flex-wrap gap-1 px-1.5 pb-1">
                            {grp.subUnits.map((sub, sIdx) => {
                              const subUid = sub.unitId || sub._id || sub.id;
                              const activeUid =
                                activeLesson.unitId || activeLesson._id || activeLesson.id;
                              const isPartActive = String(subUid) === String(activeUid);
                              const pCode = sub.partNumber || `${grp.lessonNum}.${sIdx + 1}`;
                              return (
                                <button
                                  key={subUid || sIdx}
                                  type="button"
                                  onClick={() => {
                                    handleSelectUnit(sub);
                                    setMobileLessonDrawerOpen(false);
                                  }}
                                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                    isPartActive
                                      ? 'bg-red-800 text-white'
                                      : 'border border-stone-200 bg-white text-stone-700'
                                  }`}
                                >
                                  {tr(`Phần ${pCode}`, `Part ${pCode}`)}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {workbookUnits.length > 0 && (
                    <div className="pt-1.5">
                      <p className="px-2 pb-1 text-[11px] font-bold uppercase text-stone-500">
                        {tr('Sách bài tập (SBT)', 'Workbook (WB)')}
                      </p>
                      {workbookUnits.map((wb) => {
                        const wbUid = wb.unitId || wb._id || wb.id;
                        const activeUid =
                          activeLesson.unitId || activeLesson._id || activeLesson.id;
                        const isSelected = String(wbUid) === String(activeUid);
                        return (
                          <button
                            key={wbUid || wb.num}
                            type="button"
                            onClick={() => {
                              handleSelectUnit(wb);
                              setMobileLessonDrawerOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs ${
                              isSelected
                                ? 'bg-red-50 font-bold text-red-900'
                                : 'text-stone-700 hover:bg-stone-50'
                            }`}
                          >
                            <span className="truncate">{wb.title}</span>
                            <span className="ml-2 shrink-0 text-[11px] text-stone-500">
                              {wb.duration}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

          {/* Mobile Compact Sub-part Switcher (keeps top header single-row on <=640px) */}
          {!isHomeworkFocused &&
            activeLesson &&
            effectivePlayerStatusOverride !== 'unentitled' &&
            effectivePlayerStatusOverride !== 'expired' &&
            activeLessonGroup &&
            activeLessonGroup.subUnits.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto border-b border-stone-200 bg-stone-50 px-2.5 py-1.5 md:hidden">
                <span className="shrink-0 text-[11px] font-bold text-stone-500">
                  {tr('Phần:', 'Parts:')}
                </span>
                {activeLessonGroup.subUnits.map((sub, sIdx) => {
                  const subUid = sub.unitId || sub._id || sub.id;
                  const activeUid = activeLesson.unitId || activeLesson._id || activeLesson.id;
                  const isCurrentPart = String(subUid) === String(activeUid);
                  const partCode = sub.partNumber || `${activeLessonGroup.lessonNum}.${sIdx + 1}`;
                  return (
                    <button
                      key={`mob-part-${subUid || sIdx}`}
                      type="button"
                      onClick={() => handleSelectUnit(sub)}
                      className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                        isCurrentPart
                          ? 'bg-red-800 text-white shadow-2xs'
                          : 'border border-stone-200 bg-white text-stone-700'
                      }`}
                    >
                      <PlayCircle className="h-3 w-3" />
                      <span>{partCode}</span>
                    </button>
                  );
                })}
              </div>
            )}

          {/* Smart Mini Video Bar (Auto-shown in Homework tab so SBT workbook expands 100%) */}
          {isHomeworkFocused && (
            <div
              data-testid="homework-mini-video-bar"
              className="flex flex-nowrap items-center justify-between gap-2 border-b border-stone-800 bg-[#1B1716] px-2.5 py-1.5 text-white sm:flex-wrap sm:px-5 sm:py-2"
            >
              <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-800 text-white sm:h-7 sm:w-7">
                  <PlayCircle className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-bold text-stone-100 sm:text-xs">
                    <span className="sm:hidden">{tr('Video đang thu gọn', 'Video collapsed')}</span>
                    <span className="hidden sm:inline">
                      {tr(
                        'Video đang thu gọn để làm bài tập rộng hơn',
                        'Video collapsed for full-width homework'
                      )}{' '}
                      · {activeLesson?.title || ''}
                    </span>
                  </p>
                  <p className="hidden text-[11px] text-stone-300 sm:block">
                    {liveVideoState.currentTime > 0
                      ? tr(
                          `Đang dừng ở mốc ${formatClockSec(liveVideoState.currentTime)}`,
                          `At ${formatClockSec(liveVideoState.currentTime)}`
                        )
                      : tr(
                          'Bấm “Mở lại video” bất cứ lúc nào để xem tiếp bài giảng.',
                          'Tap “Show video” anytime to resume watching.'
                        )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="homework-restore-video-btn"
                onClick={() => setHomeworkVideoExpanded(true)}
                className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-white/25 sm:min-h-[32px] sm:gap-1.5 sm:px-3 sm:text-xs"
              >
                <Maximize2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                <span>{tr('Mở lại video', 'Show video')}</span>
              </button>
            </div>
          )}

          {/* Dark Cinema Video Stage (Kept mounted via CSS `hidden` when Homework is expanded so stream state never drops) */}
          <div
            className={
              isHomeworkFocused
                ? 'hidden'
                : 'bg-[#161312] px-2 py-2 sm:px-5 sm:py-3'
            }
          >
            <div className="mx-auto max-w-[1040px]">
              <HlsVideoPlayer
                cinemaFrameless
                unitId={activeDrmUnitId || `${activeCourse.id}-L${activeLessonNumber}`}
                lessonTitle={
                  activeLesson?.title || tr('Bài giảng tiếng Trung KTN', 'KTN Chinese Lesson')
                }
                courseName={translateCourseTitle(activeCourse.title, lang)}
                streamUrl={
                  effectivePlayerStatusOverride === 'expired' ||
                  effectivePlayerStatusOverride === 'unentitled'
                    ? null
                    : activeLesson?.streamUrl || activeLesson?.video || null
                }
                fallbackVideoUrl={
                  effectivePlayerStatusOverride === 'expired' ||
                  effectivePlayerStatusOverride === 'unentitled'
                    ? null
                    : activeLesson?.video || null
                }
                drmEnabled={Boolean(activeLesson?.drmEnabled)}
                drmPolicy={activeLesson?.drmPolicy || 'drmDisabled'}
                drmPlayback={
                  effectivePlayerStatusOverride === 'expired' ||
                  effectivePlayerStatusOverride === 'unentitled'
                    ? null
                    : drmPlaybackQuery.data || null
                }
                isDrmLoading={Boolean(
                  isDrmLessonActive &&
                    (drmPlaybackQuery.isLoading ||
                      drmManualRetrying ||
                      (drmPlaybackQuery.isFetching && !drmPlaybackQuery.data))
                )}
                drmPlaybackError={
                  drmPlaybackQuery.isError
                    ? drmPlaybackQuery.error instanceof Error
                      ? drmPlaybackQuery.error.message
                      : tr('Không lấy được cấu hình phát video.', 'Unable to load video session.')
                    : null
                }
                onRefreshDrmToken={() => {
                  if (isDrmLessonActive) {
                    void drmPlaybackQuery.refetch();
                  }
                }}
                statusOverride={effectivePlayerStatusOverride}
                unavailableMessage={unavailableVideoMessage}
                unentitledReason={
                  unitsQuery.error instanceof Error
                    ? unitsQuery.error.message
                    : drmPlaybackQuery.error instanceof Error
                    ? drmPlaybackQuery.error.message
                    : undefined
                }
                isCompleted={isCurrentLessonCompleted}
                onMarkCompleted={handleToggleCompleted}
                isTheaterMode={isTheaterMode}
                onToggleTheaterMode={() => setIsTheaterMode((prev) => !prev)}
                onPlaybackTimeChange={setLiveVideoState}
                onWatchProgress={handleVideoWatchProgress}
                onRetryStream={() => {
                  if (videoDemoScenario === 'error') setVideoDemoScenario('live_real');
                  void unitsQuery.refetch();
                  if (isDrmLessonActive) {
                    setDrmManualRetrying(true);
                    void drmPlaybackQuery.refetch().finally(() => {
                      setDrmManualRetrying(false);
                    });
                  }
                }}
                onWatchDemoCourse={() => openDemoVideoModal(activeCourse)}
                onRequestUnlockCourse={() => openRegistrationModal(activeCourse)}
                seekToTimestampSeconds={seekVideoTimestamp}
                onAskAtTimestamp={(seconds) => {
                  setForumDraftTimestamp(seconds);
                  setActiveTab('forum');
                  syncUrlParams(
                    activeCourse.id,
                    activeLessonNumber,
                    'forum',
                    selectedUnitId
                  );
                }}
              />
            </div>
          </div>

          {effectivePlayerStatusOverride === 'expired' && (
            <div className="space-y-3 p-3 sm:p-5">
              <div
                data-testid="expired-course-preserved-progress-box"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950"
              >
                <div>
                  <p className="font-bold text-amber-900">
                    {tr(
                      `Tiến độ học (${completedCount}/${totalCurriculumCount} bài) và bài tập đã nộp (${activeCourseSubmittedHomeworks.length} bài) được bảo lưu nguyên vẹn.`,
                      `Your progress (${completedCount}/${totalCurriculumCount} lessons) and submitted homework (${activeCourseSubmittedHomeworks.length}) are safely preserved.`
                    )}
                  </p>
                  <p className="mt-0.5 text-[11px] text-amber-800">
                    {tr(
                      'Sau khi gia hạn khóa học, em sẽ tiếp tục học từ bài đang dở mà không cần tạo tài khoản mới.',
                      'After renewing, you can resume right where you left off without creating a new account.'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="expired-course-renew-inline-btn"
                  onClick={() => openRegistrationModal(activeCourse)}
                  className="rounded-lg bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
                >
                  {tr('Đã hết hạn · Gia hạn', 'Expired · Renew')}
                </button>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-3.5">
                <LessonForumPanel
                  courseId={activeCourse.id}
                  courseTitle={translateCourseTitle(activeCourse.title, lang)}
                  unitId={String(
                    activeLesson?.unitId ||
                      activeLesson?._id ||
                      activeLesson?.id ||
                      `lesson-${activeLessonNumber}`
                  )}
                  lessonNumber={activeLessonNumber}
                  lessonTitle={activeLesson?.title || tr(`Bài ${activeLessonNumber}`, `Lesson ${activeLessonNumber}`)}
                  highlightQuestionId={highlightQuestionId}
                  courseAccessMode="expired"
                  courseExpiresAt={activeCourseExpInfo.expiresAtIso}
                  onRequestConsultOrRenew={() => openRegistrationModal(activeCourse)}
                />
              </div>
            </div>
          )}

          {effectivePlayerStatusOverride === 'unentitled' && (
            <div className="p-3 sm:p-5">
              <div className="rounded-xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-3.5">
                <LessonForumPanel
                  courseId={activeCourse.id}
                  courseTitle={translateCourseTitle(activeCourse.title, lang)}
                  unitId={String(
                    activeLesson?.unitId ||
                      activeLesson?._id ||
                      activeLesson?.id ||
                      `lesson-${activeLessonNumber}`
                  )}
                  lessonNumber={activeLessonNumber}
                  lessonTitle={activeLesson?.title || tr(`Bài ${activeLessonNumber}`, `Lesson ${activeLessonNumber}`)}
                  courseAccessMode="unentitled"
                  onRequestConsultOrRenew={() => openRegistrationModal(activeCourse)}
                />
              </div>
            </div>
          )}

          {/* 3. Lesson Title + Clean Underline Tabs Above the Fold */}
          {activeLesson &&
            effectivePlayerStatusOverride !== 'unentitled' &&
            effectivePlayerStatusOverride !== 'expired' && (
              <>
                <div className="border-b border-stone-200 bg-white px-3 pt-2.5 sm:px-5">
                  <div
                    data-testid="lesson-header-banner"
                    className="flex flex-wrap items-center justify-between gap-2 pb-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-md bg-red-800 px-2 py-0.5 text-[11px] font-bold text-white">
                          {activeLesson.unitType === 'workbook'
                            ? activeLesson.partNumber || tr('SBT', 'WB')
                            : activeLesson.partNumber && String(activeLesson.partNumber).includes('.')
                            ? tr(`Phần ${activeLesson.partNumber}`, `Part ${activeLesson.partNumber}`)
                            : new RegExp(`^(?:bài|lesson)\\s*${activeLessonNumber}\\b`, 'i').test(
                                String(activeLesson.title || '').trim()
                              )
                            ? `${activeLessonNumber}/${totalCurriculumCount}`
                            : tr(
                                `Bài ${activeLessonNumber}/${totalCurriculumCount}`,
                                `Lesson ${activeLessonNumber}/${totalCurriculumCount}`
                              )}
                        </span>
                        {activeLesson.duration && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500">
                            <Clock className="h-3 w-3" />
                            {activeLesson.duration}
                          </span>
                        )}
                        {isCurrentLessonCompleted && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            {tr('Đã xong', 'Done')}
                          </span>
                        )}
                      </div>

                      <h2
                        data-testid="active-lesson-title"
                        className="mt-1 font-display text-sm font-bold leading-snug text-stone-900 sm:text-base"
                      >
                        {activeLesson.title}
                      </h2>

                      {(activeLesson.titleZh || activeLesson.titleVi) &&
                        !(
                          activeLesson.titleZh &&
                          activeLesson.title.includes(activeLesson.titleZh) &&
                          (!activeLesson.titleVi || activeLesson.title.includes(activeLesson.titleVi))
                        ) && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                            {activeLesson.titleZh && (
                              <span
                                data-testid="active-lesson-title-zh"
                                className="font-bold text-red-900"
                              >
                                {activeLesson.titleZh}
                              </span>
                            )}
                            {activeLesson.titleZh && activeLesson.titleVi && (
                              <span className="text-stone-400">·</span>
                            )}
                            {activeLesson.titleVi && (
                              <span
                                data-testid="active-lesson-title-vi"
                                className="font-medium text-stone-600"
                              >
                                {activeLesson.titleVi}
                              </span>
                            )}
                          </div>
                        )}
                    </div>

                    {/* Contextual 1-Tap Flow Action */}
                    {activeTab !== 'homework' ? (
                      <button
                        type="button"
                        data-testid="quick-go-homework-btn"
                        onClick={() => {
                          setActiveTab('homework');
                          syncUrlParams(
                            activeCourse.id,
                            activeLessonNumber,
                            'homework',
                            selectedUnitId
                          );
                        }}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-100/90 px-3 py-1 text-xs font-bold text-amber-950 transition-colors hover:bg-amber-200"
                      >
                        <FileCheck2 className="h-3.5 w-3.5 text-red-800" />
                        <span>{tr('Làm bài tập →', 'Practice →')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setHomeworkVideoExpanded(true);
                          setActiveTab('overview');
                          syncUrlParams(
                            activeCourse.id,
                            activeLessonNumber,
                            'overview',
                            selectedUnitId
                          );
                        }}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-bold text-stone-700 hover:bg-stone-100"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>{tr('Quay lại bài giảng', 'Back to video')}</span>
                      </button>
                    )}
                  </div>

                  {/* Underline Navigation Tabs */}
                  <div className="flex items-center justify-between gap-2 overflow-x-auto">
                    <div className="flex shrink-0 items-center gap-4 sm:gap-6">
                      <button
                        type="button"
                        data-testid="tab-lesson-overview"
                        onClick={() => {
                          setActiveTab('overview');
                          syncUrlParams(
                            activeCourse.id,
                            activeLessonNumber,
                            'overview',
                            selectedUnitId
                          );
                        }}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 pb-2.5 pt-1 text-xs font-bold transition-colors ${
                          activeTab === 'overview'
                            ? 'border-red-800 text-red-900'
                            : 'border-transparent text-stone-500 hover:text-stone-900'
                        }`}
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>{tr('Nội dung', 'Overview')}</span>
                      </button>

                      <button
                        type="button"
                        data-testid="tab-lesson-homework"
                        onClick={() => {
                          setActiveTab('homework');
                          syncUrlParams(
                            activeCourse.id,
                            activeLessonNumber,
                            'homework',
                            selectedUnitId
                          );
                        }}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 pb-2.5 pt-1 text-xs font-bold transition-colors ${
                          activeTab === 'homework'
                            ? 'border-red-800 text-red-900'
                            : 'border-transparent text-stone-500 hover:text-stone-900'
                        }`}
                      >
                        <FileCheck2 className="h-3.5 w-3.5" />
                        <span>{tr('Bài tập', 'Homework')}</span>
                        {currentLessonHomework?.status === 'graded' ? (
                          <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[11px] leading-none text-white">
                            {currentLessonHomework.score}
                            {tr('đ', ' pts')}
                          </span>
                        ) : currentLessonHomework ? (
                          <span className="rounded-full bg-emerald-700 px-1.5 py-0.5 text-[11px] leading-none text-white">
                            {tr('Đã nộp', 'Submitted')}
                          </span>
                        ) : activeLesson.homeworkAssignment?.assigned !== false ? (
                          <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] leading-none text-white">
                            {tr('Cần làm', 'To do')}
                          </span>
                        ) : null}
                      </button>

                      <button
                        type="button"
                        data-testid="tab-lesson-materials"
                        onClick={() => {
                          setActiveTab('materials');
                          syncUrlParams(
                            activeCourse.id,
                            activeLessonNumber,
                            'materials',
                            selectedUnitId
                          );
                        }}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 pb-2.5 pt-1 text-xs font-bold transition-colors ${
                          activeTab === 'materials'
                            ? 'border-red-800 text-red-900'
                            : 'border-transparent text-stone-500 hover:text-stone-900'
                        }`}
                      >
                        <Headphones className="h-3.5 w-3.5" />
                        <span>
                          {tr('Học liệu', 'Materials')} (
                          {(activeLesson.materials?.length || 0) +
                            (activeLesson.audioTracks?.length || 0)}
                          )
                        </span>
                      </button>

                      <button
                        type="button"
                        data-testid="tab-lesson-forum"
                        onClick={() => {
                          setActiveTab('forum');
                          syncUrlParams(
                            activeCourse.id,
                            activeLessonNumber,
                            'forum',
                            selectedUnitId
                          );
                        }}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 pb-2.5 pt-1 text-xs font-bold transition-colors ${
                          activeTab === 'forum'
                            ? 'border-red-800 text-red-900'
                            : 'border-transparent text-stone-500 hover:text-stone-900'
                        }`}
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>{tr('Hỏi đáp', 'Q&A')}</span>
                      </button>
                    </div>

                    <div className="mb-1.5 flex shrink-0 items-center gap-1.5">
                      {user?.classCode ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/chat?room=class:${user.classCode}`)}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-bold text-stone-800 hover:bg-stone-100"
                        >
                          <MessageSquare className="h-3.5 w-3.5 text-red-800" />
                          <span>
                            {tr(`Nhóm lớp ${user.classCode}`, `Class ${user.classCode}`)}
                          </span>
                        </button>
                      ) : activeTab !== 'forum' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('forum');
                            syncUrlParams(
                              activeCourse.id,
                              activeLessonNumber,
                              'forum',
                              selectedUnitId
                            );
                          }}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-900 hover:bg-red-100"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>{tr('Hỏi GV bài này', 'Ask Teacher')}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* 4. Focused Tab Content Area */}
                <div className="flex-1 bg-[#FAF8F5] px-3 py-3 sm:px-5 sm:py-4">
                  {/* Tab 1: Nội dung */}
                  {activeTab === 'overview' && (
                    <div data-testid="lesson-overview-panel" className="mx-auto max-w-5xl space-y-3">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <div className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-2xs md:col-span-2">
                          <p className="text-xs font-bold text-red-900">
                            {tr('Chủ đề & Ngữ pháp trọng tâm:', 'Topic & Key Grammar:')}
                          </p>
                          <p className="mt-1.5 text-xs leading-relaxed text-stone-700">
                            {activeLesson.grammar ||
                              tr(
                                'Xem video bài giảng, luyện nghe phát âm chuẩn và thực hành bài tập theo hướng dẫn.',
                                'Watch the lesson video, practice pronunciation, and complete exercises as guided.'
                              )}
                          </p>
                        </div>

                        <div className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-3.5 shadow-2xs">
                          <div>
                            <p className="text-xs font-bold text-stone-900">
                              {tr('Thao tác nhanh', 'Quick Study Actions')}
                            </p>
                            <div className="mt-2 space-y-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('homework');
                                  syncUrlParams(
                                    activeCourse.id,
                                    activeLessonNumber,
                                    'homework',
                                    selectedUnitId
                                  );
                                }}
                                className="flex w-full items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-950 hover:bg-amber-100"
                              >
                                <span>{tr('Làm bài tập SBT', 'Open Workbook')}</span>
                                <span>→</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isTheaterMode) setIsTheaterMode(false);
                                  setRightPanelTab('notes');
                                }}
                                className="flex w-full items-center justify-between rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                              >
                                <span>
                                  {tr(
                                    `Ghi chú bài này (${lessonNotes.length})`,
                                    `Lesson Notes (${lessonNotes.length})`
                                  )}
                                </span>
                                <BookmarkPlus className="h-3.5 w-3.5 text-red-800" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Quick access to real verified materials of this lesson */}
                      {(activeLesson.materials && activeLesson.materials.length > 0) ||
                      (activeLesson.audioTracks && activeLesson.audioTracks.length > 0) ? (
                        <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-3.5 shadow-2xs">
                          <div className="flex items-center justify-between">
                            <h3 className="text-xs font-bold uppercase tracking-wide text-stone-600">
                              {tr('Học liệu của bài này', 'Lesson Materials')}
                            </h3>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveTab('materials');
                                syncUrlParams(
                                  activeCourse.id,
                                  activeLessonNumber,
                                  'materials',
                                  selectedUnitId
                                );
                              }}
                              className="text-xs font-bold text-red-800 hover:underline"
                            >
                              {tr('Xem tất cả →', 'View all →')}
                            </button>
                          </div>

                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            {(activeLesson.materials || []).slice(0, 3).map((mat) => {
                              const isPdfMat =
                                Boolean(mat.mimeType?.includes('pdf')) ||
                                Boolean(mat.type?.includes('pdf'));
                              return (
                                <a
                                  key={mat.id}
                                  href={mat.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-testid={`overview-material-link-${mat.id}`}
                                  onClick={(e) => {
                                    if (isPdfMat) {
                                      e.preventDefault();
                                      setViewingMaterial(mat);
                                    }
                                  }}
                                  className="flex flex-col justify-between rounded-xl border border-stone-200 bg-stone-50 p-2.5 transition-colors hover:border-red-300 hover:bg-red-50/40"
                                >
                                  <div>
                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase text-red-800">
                                      <FileText className="h-3 w-3" />
                                      {mat.page
                                        ? tr(`Trang ${mat.page}`, `Page ${mat.page}`)
                                        : tr('Tài liệu PDF', 'PDF Material')}
                                    </span>
                                    <p className="mt-0.5 line-clamp-1 text-xs font-bold text-stone-900">
                                      {mat.title}
                                    </p>
                                  </div>
                                  <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-red-800">
                                    {translateMaterialActionLabel(
                                      mat.actionLabel,
                                      undefined,
                                      tr('Mở xem tài liệu', 'Open material'),
                                      lang
                                    )}
                                    <ExternalLink className="h-3 w-3" />
                                  </span>
                                </a>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div
                          data-testid="overview-no-materials-notice"
                          className="rounded-xl border border-dashed border-stone-200 bg-white px-3 py-2.5 text-xs text-stone-500"
                        >
                          {tr(
                            'Bài này chưa có tài liệu đính kèm.',
                            'No attached materials for this lesson yet.'
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Tab 2: Học liệu (PDF + MP3) */}
                  {activeTab === 'materials' && (
                    <div
                      data-testid="lesson-materials-section"
                      className="mx-auto max-w-5xl space-y-3 rounded-xl border border-stone-200 bg-white p-3.5 shadow-2xs sm:p-4"
                    >
                      <h3
                        data-testid="lesson-materials-heading"
                        className="font-display text-sm font-bold text-stone-900"
                      >
                        {tr('Học liệu của bài này', 'Lesson Materials')}
                      </h3>

                      {(!activeLesson.materials || activeLesson.materials.length === 0) &&
                      (!activeLesson.audioTracks || activeLesson.audioTracks.length === 0) ? (
                        <div
                          data-testid="empty-lesson-materials"
                          className="rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 py-5 text-center text-xs font-semibold text-stone-600"
                        >
                          {tr(
                            'Bài này chưa có tài liệu đính kèm.',
                            'No attached materials for this lesson yet.'
                          )}
                        </div>
                      ) : (
                        <>
                          {activeLesson.materials && activeLesson.materials.length > 0 && (
                            <div className="space-y-2">
                              <h4 className="text-[11px] font-bold uppercase tracking-wide text-stone-500">
                                {tr(
                                  `Tài liệu PDF (${activeLesson.materials.length})`,
                                  `Documents (${activeLesson.materials.length})`
                                )}
                              </h4>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {activeLesson.materials.map((mat) => {
                                  const sizeStr = formatMaterialBytes(mat.size);
                                  const downloadHref =
                                    mat.baseUrl || mat.fileUrl || mat.url;
                                  const isPdfMat =
                                    Boolean(mat.mimeType?.includes('pdf')) ||
                                    Boolean(mat.type?.includes('pdf'));
                                  return (
                                    <div
                                      key={mat.id}
                                      data-testid={`material-card-${mat.id}`}
                                      className="flex flex-col justify-between rounded-xl border border-stone-200 bg-stone-50/80 p-2.5 shadow-2xs"
                                    >
                                      <div className="flex items-start gap-2">
                                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-800 text-white">
                                          <FileText className="h-3.5 w-3.5" />
                                        </span>
                                        <div className="min-w-0 flex-1">
                                          <p className="text-xs font-bold leading-snug text-stone-900">
                                            {mat.title}
                                          </p>
                                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                                            {mat.page && (
                                              <span className="rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-900">
                                                {tr(`Trang ${mat.page}`, `Page ${mat.page}`)}
                                              </span>
                                            )}
                                            {sizeStr && <span>· {sizeStr}</span>}
                                            <span>
                                              ·{' '}
                                              {mat.canDownload === true
                                                ? tr('Tải được', 'Downloadable')
                                                : tr('Xem trực tuyến', 'View only')}
                                            </span>
                                          </div>
                                        </div>
                                      </div>

                                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                        <a
                                          href={mat.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          data-testid={`material-open-btn-${mat.id}`}
                                          onClick={(e) => {
                                            if (isPdfMat) {
                                              e.preventDefault();
                                              setViewingMaterial(mat);
                                            }
                                          }}
                                          className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-800 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-red-900"
                                        >
                                          <ExternalLink className="h-3.5 w-3.5" />
                                          <span>
                                            {translateMaterialActionLabel(
                                              mat.actionLabel,
                                              mat.page,
                                              tr('Mở xem', 'Open'),
                                              lang
                                            )}
                                          </span>
                                        </a>
                                        {mat.type === 'sgk_pdf' &&
                                          rolloutFlags.enableSgkInteractiveReader &&
                                          hasHskSgkBundle(activeCourse.id, activeLessonNumber) && (
                                            <button
                                              type="button"
                                              data-testid="open-interactive-sgk-btn"
                                              onClick={() => {
                                                setPreferredBookTab('sgk');
                                                setPreferredBookNonce((n) => n + 1);
                                                setActiveTab('homework');
                                              }}
                                              className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-amber-50 px-2.5 py-1.5 text-xs font-extrabold text-red-900 hover:bg-amber-100"
                                            >
                                              <Sparkles className="h-3.5 w-3.5 text-red-800" />
                                              <span>{tr('Mở SGK nghe chỉ từng dòng', 'Open textbook with line-by-line audio')}</span>
                                            </button>
                                          )}
                                        {mat.canDownload === true && (
                                          <a
                                            href={downloadHref}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            download
                                            data-testid={`material-download-btn-${mat.id}`}
                                            className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                                          >
                                            <Download className="h-3.5 w-3.5" />
                                            <span>{tr('Tải về', 'Download')}</span>
                                          </a>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {activeLesson.audioTracks && activeLesson.audioTracks.length > 0 && (
                            <div className="space-y-2">
                              <h4 className="text-[11px] font-bold uppercase tracking-wide text-stone-500">
                                {tr(
                                  `File nghe MP3 (${activeLesson.audioTracks.length})`,
                                  `MP3 Audio (${activeLesson.audioTracks.length})`
                                )}
                              </h4>
                              <div className="space-y-2">
                                {activeLesson.audioTracks.map((audio, idx) => (
                                  <div
                                    key={audio.url || idx}
                                    data-testid={`lesson-audio-row-${idx}`}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 p-2.5"
                                  >
                                    <div className="flex min-w-0 items-center gap-2">
                                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-800 text-white">
                                        <Volume2 className="h-3.5 w-3.5" />
                                      </span>
                                      <div className="min-w-0">
                                        <p className="truncate text-xs font-bold text-stone-900">
                                          {audio.name}
                                        </p>
                                        <span className="text-[11px] font-semibold text-stone-500">
                                          {audio.category === 'sbt' || audio.category === 'mp3_sbt'
                                            ? tr('Audio SBT', 'Workbook Audio')
                                            : tr('Audio SGK', 'Textbook Audio')}
                                        </span>
                                      </div>
                                    </div>
                                    <audio
                                      controls
                                      preload="none"
                                      {...({ controlsList: 'nodownload noplaybackrate' } as Record<string, string>)}
                                      onContextMenu={(e) => e.preventDefault()}
                                      data-testid={`lesson-audio-player-${idx}`}
                                      src={audio.url}
                                      className="h-8 w-full max-w-xs sm:w-64"
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* Tab 3: Bài tập (Full-width centered container, kept mounted only when active so switching preserves recorder/file) */}
                  <div className={activeTab === 'homework' ? 'mx-auto max-w-5xl' : 'hidden'}>
                    <HomeworkPanel
                      key={`${activeCourse.id}:${activeLessonNumber}:${activeLesson.unitId || ''}`}
                      courseId={activeCourse.id}
                      lessonNum={activeLessonNumber}
                      unitId={
                        activeLesson.unitId || activeLesson._id || activeLesson.id || null
                      }
                      lessonTitle={activeLesson.title}
                      classCode={user?.classCode || ''}
                      homeworkAssignment={activeLesson.homeworkAssignment}
                      existingSubmission={currentLessonHomework}
                      isSubmitting={submitHomeworkMutation.isPending}
                      canManageHomeworkConfig={
                        user?.role === 'admin' ||
                        (user?.role === 'teacher' &&
                          Array.isArray(user?.assignedCourses) &&
                          user.assignedCourses.some(
                            (cid) =>
                              canonicalizeCourseKey(String(cid || '')).toLowerCase() ===
                              canonicalizeCourseKey(activeCourse.id).toLowerCase()
                          ))
                      }
                      sbtMaterial={
                        (activeLesson.materials || []).find((m) => m.type === 'sbt_pdf') || null
                      }
                      sgkMaterial={
                        (activeLesson.materials || []).find((m) => m.type === 'sgk_pdf') || null
                      }
                      preferredBookTab={preferredBookTab}
                      preferredBookNonce={preferredBookNonce}
                      audioTracks={activeLesson.audioTracks || []}
                      user={user}
                      onOpenFullPdf={(mat, pdfPage) =>
                        setViewingMaterial(
                          pdfPage
                            ? { ...mat, page: pdfPage, url: `${mat.url.split('#')[0]}#page=${pdfPage}` }
                            : mat
                        )
                      }
                      onOpenMaterials={() => {
                        setActiveTab('materials');
                        syncUrlParams(
                          activeCourse.id,
                          activeLessonNumber,
                          'materials',
                          activeLesson.unitId || activeLesson._id || activeLesson.id || null
                        );
                      }}
                      onAskInForum={(prefill) => {
                        setForumDraftPrefill(prefill);
                        setActiveTab('forum');
                        syncUrlParams(
                          activeCourse.id,
                          activeLessonNumber,
                          'forum',
                          activeLesson.unitId || activeLesson._id || activeLesson.id || null
                        );
                      }}
                      onOpenForumQuestion={(qId) => {
                        setActiveTab('forum');
                        const nextParams = new URLSearchParams(searchParams);
                        nextParams.set('courseId', activeCourse.id);
                        nextParams.set('lesson', String(activeLessonNumber));
                        nextParams.set('tab', 'forum');
                        if (qId) nextParams.set('questionId', qId);
                        const uId = activeLesson.unitId || activeLesson._id || activeLesson.id || null;
                        if (uId) nextParams.set('unitId', String(uId));
                        setSearchParams(nextParams, { replace: true });
                      }}
                      onHomeworkConfigSaved={() => {
                        unitsQuery.refetch();
                      }}
                      onSubmitHomework={async (params) => {
                        await submitHomeworkMutation.mutateAsync(params);
                      }}
                    />
                  </div>

                  {/* Tab 4: Hỏi đáp */}
                  {activeTab === 'forum' && (
                    <div className="mx-auto max-w-5xl bg-white px-3 py-2 sm:px-5">
                      <LessonForumPanel
                        courseId={activeCourse.id}
                        courseTitle={translateCourseTitle(activeCourse.title, lang)}
                        unitId={String(
                          activeLesson.unitId ||
                            activeLesson._id ||
                            activeLesson.id ||
                            `lesson-${activeLessonNumber}`
                        )}
                        lessonNumber={activeLessonNumber}
                        lessonTitle={activeLesson.title}
                        highlightQuestionId={highlightQuestionId}
                        initialTimestampSeconds={forumDraftTimestamp}
                        initialDraftTitle={forumDraftPrefill?.title || null}
                        initialTopicTag={forumDraftPrefill?.topicTag || null}
                        onClearInitialDraft={() => setForumDraftPrefill(null)}
                        courseAccessMode={
                          user?.role === 'student' && !isCourseEntitled(activeCourse.id)
                            ? 'unentitled'
                            : user?.role === 'student' && activeCourseExpInfo.isExpired
                            ? 'expired'
                            : 'active'
                        }
                        courseExpiresAt={activeCourseExpInfo.expiresAtIso}
                        onRequestConsultOrRenew={() => openRegistrationModal(activeCourse)}
                        onClearInitialTimestamp={() => setForumDraftTimestamp(null)}
                        onSeekVideoTimestamp={(seconds: number) => {
                          setHomeworkVideoExpanded(true);
                          setSeekVideoTimestamp({ seconds, nonce: Date.now() });
                        }}
                        onSeekToTimestamp={(seconds: number) => {
                          setHomeworkVideoExpanded(true);
                          setSeekVideoTimestamp({ seconds, nonce: Date.now() });
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* 5. Slim Prev / Next Lesson Bottom Bar */}
                {orderedMainUnits.length > 1 && (
                  <div
                    data-testid="lesson-bottom-nav"
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-white px-3 py-2 text-xs sm:px-5"
                  >
                    <button
                      type="button"
                      data-testid="lesson-nav-prev-btn"
                      disabled={!prevMainUnit}
                      onClick={() => prevMainUnit && handleSelectUnit(prevMainUnit)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1 font-bold text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>
                        {prevMainUnit
                          ? tr(
                              `Bài trước (${prevMainUnit.partNumber || prevMainUnit.lessonNumber || prevMainUnit.num})`,
                              `Previous (${prevMainUnit.partNumber || prevMainUnit.lessonNumber || prevMainUnit.num})`
                            )
                          : tr('Bài đầu tiên', 'First lesson')}
                      </span>
                    </button>

                    <span className="hidden text-[11px] font-medium text-stone-500 xl:inline">
                      {tr(
                        'Mẹo: Nhấn phím F để mở hoặc thu gọn Góc tập trung',
                        'Tip: Press F to toggle Focus Mode'
                      )}
                    </span>

                    <button
                      type="button"
                      data-testid="lesson-nav-next-btn"
                      disabled={!nextMainUnit}
                      onClick={() => nextMainUnit && handleSelectUnit(nextMainUnit)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-red-800 px-3 py-1 font-bold text-white transition-colors hover:bg-red-900 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span>
                        {nextMainUnit
                          ? tr(
                              `Bài tiếp theo (${nextMainUnit.partNumber || nextMainUnit.lessonNumber || nextMainUnit.num})`,
                              `Next (${nextMainUnit.partNumber || nextMainUnit.lessonNumber || nextMainUnit.num})`
                            )
                          : tr('Bài cuối khóa', 'Last lesson')}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </>
            )}
        </div>

        {/* Right Collapsible Panel: Smart Accordion Syllabus + Timestamped Notes */}
        <aside
          className={
            isRightPanelHidden
              ? 'hidden'
              : 'hidden lg:col-span-4 lg:flex lg:flex-col xl:col-span-3 lg:border-l lg:border-stone-200 lg:bg-white'
          }
        >
          <div
            data-testid="curriculum-sidebar"
            className="flex flex-col lg:sticky lg:top-[49px] lg:h-[calc(100vh-49px)]"
          >
            {/* Panel Header Tabs: Mục lục | Ghi chú + Collapse Button */}
            <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-stone-50/90 px-3 py-2">
              <div className="flex items-center gap-1 rounded-lg bg-stone-200/75 p-0.5 text-xs font-bold">
                <button
                  type="button"
                  data-testid="sidebar-tab-syllabus"
                  onClick={() => setRightPanelTab('syllabus')}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    rightPanelTab === 'syllabus'
                      ? 'bg-white text-stone-900 shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {tr(`Mục lục (${totalCurriculumCount})`, `Lessons (${totalCurriculumCount})`)}
                </button>
                <button
                  type="button"
                  data-testid="sidebar-tab-notes"
                  onClick={() => setRightPanelTab('notes')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors ${
                    rightPanelTab === 'notes'
                      ? 'bg-white text-stone-900 shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <StickyNote className="h-3 w-3 text-red-800" />
                  <span>
                    {tr(`Ghi chú (${lessonNotes.length})`, `Notes (${lessonNotes.length})`)}
                  </span>
                </button>
              </div>

              <button
                type="button"
                data-testid="sidebar-collapse-btn"
                onClick={() => setIsTheaterMode(true)}
                aria-label={tr('Thu gọn cột phải', 'Hide right panel')}
                title={tr('Thu gọn để tập trung xem video', 'Collapse to focus on video')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-stone-500 hover:bg-stone-200 hover:text-stone-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Right Tab A: Smart Accordion Syllabus (Only active or explicitly peeked lesson expands!) */}
            <div
              className={
                rightPanelTab === 'syllabus'
                  ? 'flex-1 space-y-1 overflow-y-auto p-2'
                  : 'hidden'
              }
            >
              {groupedMainLessons.map((grp) => {
                const isSelectedLesson =
                  activeLesson?.unitType !== 'workbook' &&
                  Number(grp.lessonNum) === Number(activeLessonNumber);
                const isDone = Boolean(
                  completedLessons[`${activeCourse.id}:${grp.lessonNum}`]
                );
                const isExpanded =
                  isSelectedLesson || Boolean(expandedLessonNums[grp.lessonNum]);

                return (
                  <div
                    key={grp.lessonNum}
                    ref={(el) => {
                      syllabusItemRefs.current[grp.lessonNum] = el;
                    }}
                    className={`rounded-xl border transition-all ${
                      isSelectedLesson
                        ? 'border-red-300 bg-red-50/75'
                        : 'border-transparent hover:border-stone-200 hover:bg-stone-50/80'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 p-2">
                      <button
                        type="button"
                        data-testid={`lesson-sidebar-item-${grp.lessonNum}`}
                        onClick={() => handleSelectLessonGroup(grp)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <div
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                            isDone
                              ? 'bg-emerald-600 text-white'
                              : isSelectedLesson
                              ? 'bg-red-800 text-white'
                              : 'bg-stone-100 text-stone-700'
                          }`}
                        >
                          {isDone ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : isSelectedLesson ? (
                            <PlayCircle className="h-3.5 w-3.5" />
                          ) : (
                            grp.lessonNum
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`truncate text-xs leading-snug ${
                              isSelectedLesson
                                ? 'font-bold text-red-950'
                                : isDone
                                ? 'font-medium text-stone-500'
                                : 'font-semibold text-stone-800'
                            }`}
                          >
                            {grp.title}
                          </p>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-stone-400">
                            <span className="tabular-nums">{grp.duration}</span>
                            {grp.primaryUnit.audioTracks &&
                              grp.primaryUnit.audioTracks.length > 0 && (
                                <span>· {grp.primaryUnit.audioTracks.length} MP3</span>
                              )}
                            {isDone && (
                              <span className="font-semibold text-emerald-700">
                                {tr('· Đã xong', '· Done')}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>

                      {grp.subUnits.length > 1 && (
                        <button
                          type="button"
                          aria-label={tr(
                            `Mở rộng các phần bài ${grp.lessonNum}`,
                            `Expand lesson ${grp.lessonNum} parts`
                          )}
                          onClick={() =>
                            setExpandedLessonNums((prev) => ({
                              ...prev,
                              [grp.lessonNum]: !prev[grp.lessonNum],
                            }))
                          }
                          className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-stone-200 bg-white px-1.5 py-0.5 text-[11px] font-bold text-stone-600 hover:bg-stone-100"
                        >
                          <span>{grp.subUnits.length}p</span>
                          <ChevronDown
                            className={`h-3 w-3 transition-transform ${
                              isExpanded ? 'rotate-180 text-red-800' : ''
                            }`}
                          />
                        </button>
                      )}
                    </div>

                    {/* Keep sub-part DOM buttons mounted cleanly inside hidden wrapper when collapsed */}
                    {grp.subUnits.length > 1 && (
                      <div
                        className={
                          isExpanded
                            ? 'flex flex-wrap gap-1.5 border-t border-red-200/60 px-2.5 pb-2 pt-1.5 pl-9'
                            : 'hidden'
                        }
                      >
                        {grp.subUnits.map((sub, sIdx) => {
                          const subUid = sub.unitId || sub._id || sub.id;
                          const activeUid =
                            activeLesson?.unitId ||
                            activeLesson?._id ||
                            activeLesson?.id;
                          const isCurrentPart = String(subUid) === String(activeUid);
                          const partCode =
                            sub.partNumber || `${grp.lessonNum}.${sIdx + 1}`;
                          return (
                            <button
                              key={subUid || sIdx}
                              type="button"
                              data-testid={`lesson-part-btn-${partCode}`}
                              onClick={() => handleSelectUnit(sub)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                                isCurrentPart
                                  ? 'bg-red-800 text-white shadow-2xs'
                                  : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                              }`}
                            >
                              <PlayCircle className="h-3 w-3" />
                              <span>{tr(`Phần ${partCode}`, `Part ${partCode}`)}</span>
                              {sub.duration && (
                                <span
                                  className={`text-[10px] ${
                                    isCurrentPart ? 'text-red-100' : 'text-stone-400'
                                  }`}
                                >
                                  ({sub.duration})
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {workbookUnits.length > 0 && (
                <div
                  data-testid="sidebar-workbook-section"
                  className="mt-3 border-t border-stone-200 pt-3"
                >
                  <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    {tr(
                      `Chữa Sách Bài Tập (${workbookUnits.length} phần)`,
                      `Workbook Review (${workbookUnits.length} parts)`
                    )}
                  </p>
                  <div className="space-y-1.5">
                    {workbookUnits.map((wb) => {
                      const wbUid = wb.unitId || wb._id || wb.id;
                      const activeUid =
                        activeLesson?.unitId || activeLesson?._id || activeLesson?.id;
                      const isSelected = String(wbUid) === String(activeUid);
                      const wbCode = wb.partNumber || `SBT ${wb.num}`;
                      return (
                        <button
                          key={wbUid || wb.num}
                          type="button"
                          data-testid={`lesson-sidebar-item-${wb.num}`}
                          onClick={() => handleSelectUnit(wb)}
                          className={`flex w-full items-start gap-2.5 rounded-xl border p-2 text-left transition-all ${
                            isSelected
                              ? 'border-red-200 bg-red-50/90'
                              : 'border-stone-100 bg-stone-50/60 hover:bg-stone-100/70'
                          }`}
                        >
                          <div
                            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${
                              isSelected
                                ? 'bg-red-800 text-white'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {tr('SBT', 'WB')}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p
                              data-testid={`workbook-unit-title-${wbCode}`}
                              className={`text-xs leading-snug ${
                                isSelected
                                  ? 'font-bold text-red-950'
                                  : 'font-semibold text-stone-800'
                              }`}
                            >
                              {wb.title}
                            </p>
                            <p className="mt-0.5 text-[11px] text-stone-500">
                              {wb.rawTitle} • {wb.duration || '12:00'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right Tab B: Timestamped Smart Notes */}
            <div
              data-testid="sidebar-notes-panel"
              className={
                rightPanelTab === 'notes'
                  ? 'flex flex-1 flex-col gap-3 overflow-y-auto p-3'
                  : 'hidden'
              }
            >
              <div className="rounded-xl border border-amber-200 bg-amber-50/75 p-2.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-950">
                    {tr('Ghi chú tại mốc', 'Note at')}{' '}
                    <span className="font-mono text-red-800">
                      {formatClockSec(liveVideoState.currentTime)}
                    </span>
                  </span>
                  <span className="text-[11px] text-amber-800">
                    {tr('Tự gắn giây video', 'Auto-timestamped')}
                  </span>
                </div>
                <textarea
                  rows={2}
                  data-testid="lesson-note-input"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder={tr(
                    'Ghi nhanh từ mới hoặc mẫu câu cần nhớ...',
                    'Jot down new vocabulary or grammar point...'
                  )}
                  className="w-full rounded-lg border border-stone-300 bg-white p-2 text-xs text-stone-900 focus:border-red-700 focus:outline-none"
                />
                <button
                  type="button"
                  data-testid="lesson-note-save-btn"
                  disabled={!noteDraft.trim()}
                  onClick={handleSaveNote}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-red-800 py-1.5 text-xs font-bold text-white transition-colors hover:bg-red-900 disabled:opacity-45"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  <span>{tr('Lưu ghi chú', 'Save note')}</span>
                </button>
              </div>

              {lessonNotes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-4 text-center text-xs text-stone-500">
                  {tr(
                    'Chưa có ghi chú nào cho bài này. Nghe tới đoạn quan trọng hãy ghi lại để bấm phát là tua đúng chỗ!',
                    'No notes yet for this lesson. Save notes at key timestamps to jump right back anytime!'
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {lessonNotes.map((note) => (
                    <div
                      key={note.id}
                      data-testid={`lesson-note-item-${note.id}`}
                      className="rounded-xl border border-stone-200 bg-stone-50/70 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          data-testid={`lesson-note-jump-${note.id}`}
                          onClick={() => handleJumpToNote(note.sec)}
                          className="rounded-md bg-red-100 px-2 py-0.5 font-mono text-[11px] font-bold text-red-900 hover:bg-red-200"
                        >
                          ▶ {formatClockSec(note.sec)}
                        </button>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-stone-400">{note.partLabel}</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteNote(note.id)}
                            aria-label={tr('Xóa ghi chú', 'Delete note')}
                            className="rounded p-0.5 text-stone-400 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-stone-800">
                        {note.text}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom Padding Wrapper for Student Orders Tracker + Toggleable Course Catalog */}
      <div className="mx-auto max-w-[1440px] space-y-3 px-3 pt-3 sm:px-5">
      {/* PHASE 4.4: STUDENT ACTIVE ORDERS TRACKER (If student has placed orders) */}
      {myOrdersList.length > 0 && (
        <section
          data-testid="student-orders-tracker-section"
          className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wide text-amber-950 sm:text-sm">
                <Clock className="h-4 w-4 text-red-800" />
                {tr(
                  `Đơn đăng ký khóa học của em (${myOrdersList.length})`,
                  `My Course Orders (${myOrdersList.length})`
                )}
              </h2>
              <p
                data-testid="student-order-waiting-banner-text"
                className="mt-0.5 text-xs font-semibold text-stone-700"
              >
                {myOrdersList.some((o) => o.approval_status === 'pending')
                  ? tr(
                      'Đơn của em đang chờ xác nhận.',
                      'Your order is pending confirmation.'
                    )
                  : tr(
                      'Tất cả đơn đăng ký của em đã được xử lý.',
                      'All your registration orders have been processed.'
                    )}
              </p>
            </div>
          </div>

          <div className="mt-2.5 space-y-2.5">
            {myOrdersList.map((ord) => {
              const currentStage: StudentOrderTrackerStage =
                ord.student_tracker_stage ||
                (ord.approval_status === 'approved' ? 'unlocked' : 'received');

              return (
                <div
                  key={ord.order_id}
                  data-testid={`student-my-order-card-${ord.order_id}`}
                  className="rounded-xl border border-stone-200 bg-white p-3 text-xs shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-extrabold text-red-900">
                        {ord.order_id}
                      </span>{' '}
                      ·{' '}
                      <strong className="text-stone-900">
                        {translateCourseTitle(ord.course_name, lang)}
                      </strong>{' '}
                      ·{' '}
                      <span className="font-extrabold text-red-800">
                        {formatVnd(ord.amount)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        data-testid={`student-my-order-stage-${ord.order_id}`}
                        className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-950"
                      >
                        {translateOrderTrackerLabel(ord, currentStage, lang)}
                      </span>
                      {ord.approval_status === 'pending' && (
                        <button
                          type="button"
                          data-testid={`student-my-order-open-payment-${ord.order_id}`}
                          onClick={() => {
                            const matchedCourse =
                              coursesList.find((c) => c.id === ord.course_id) ||
                              activeCourse;
                            setRegisterModalCourse(matchedCourse);
                            setActiveCreatedOrder({
                              order: ord,
                              paymentInfo: ord.payment_info || null,
                            });
                          }}
                          className="rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900"
                        >
                          {tr('Xem TT chuyển khoản', 'View bank details')}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 7-Stage Status Strip */}
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {getStudentTrackerStages(lang).map((st) => {
                      const isCurrent = st.id === currentStage;
                      return (
                        <span
                          key={st.id}
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            isCurrent
                              ? 'bg-red-800 text-white'
                              : 'bg-stone-100 text-stone-500'
                          }`}
                        >
                          {st.label}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* PHASE 4.1: KHÓA CỦA EM & KHÁM PHÁ THÊM (Tucked into clean drawer when student is already studying an active course) */}
      {!showFullCatalogSection ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs shadow-2xs">
          <span className="font-semibold text-stone-600">
            {tr(
              `Đang mở phòng học tập trung cho khóa ${translateCourseTitle(activeCourse.title, lang)}.`,
              `Focused classroom active for ${translateCourseTitle(activeCourse.title, lang)}.`
            )}
          </span>
          <button
            type="button"
            data-testid="toggle-course-catalog-btn"
            onClick={() => setCatalogDrawerOpen(true)}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1 font-bold text-red-900 hover:bg-red-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
            <span>
              {tr(
                `Xem các khóa học khác (${coursesList.length})`,
                `Browse all courses (${coursesList.length})`
              )}
            </span>
          </button>
        </div>
      ) : (
      <section
        data-testid="student-course-catalog-sections"
        className="space-y-3 rounded-2xl border border-stone-200 bg-white p-3.5 sm:p-4 shadow-2xs"
      >
        {myEntitledCourses.length > 0 && catalogDrawerOpen && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setCatalogDrawerOpen(false)}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-bold text-stone-600 hover:bg-stone-100"
            >
              <X className="h-3.5 w-3.5" />
              <span>{tr('Thu gọn danh sách khóa học', 'Hide course catalog')}</span>
            </button>
          </div>
        )}
        {/* Group 1: Khóa của em (Prioritized first) */}
        <div data-testid="student-my-courses-section">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wide text-stone-900 sm:text-sm">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              {tr(
                `Khóa của em (${myEntitledCourses.length})`,
                `My Courses (${myEntitledCourses.length})`
              )}
            </h2>
          </div>

          {myEntitledCourses.length === 0 ? (
            <p className="mt-2 rounded-xl bg-stone-50 p-3 text-xs text-stone-600">
              {tr(
                'Tài khoản của em hiện chưa có khóa học video nào được kích hoạt. Em có thể xem học thử và đăng ký khóa học ở mục Khám phá thêm bên dưới.',
                'Your account does not have any activated video courses yet. You can watch a free preview and enroll below.'
              )}
            </p>
          ) : (
            <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {myEntitledCourses.map((course) => {
                const isSelected = activeCourse.id === course.id;
                const courseExp = computeCourseExpirationInfo(
                  getCourseEntitlement(course.id),
                  nowMs,
                  lang
                );
                return (
                  <div
                    key={course.id}
                    data-testid={`my-entitled-course-card-${course.id}`}
                    className={`flex items-center justify-between gap-2.5 rounded-xl border p-2.5 transition-colors ${
                      courseExp.isExpired
                        ? 'border-red-200 bg-red-50/40'
                        : isSelected
                        ? 'border-red-800 bg-red-50/50'
                        : 'border-stone-200 bg-stone-50/70 hover:bg-stone-100/80'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            courseExp.isExpired
                              ? 'bg-red-100 text-red-900'
                              : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {courseExp.isExpired
                            ? tr('Đã hết hạn', 'Expired')
                            : tr('Đã mở khóa', 'Unlocked')}{' '}
                          · {course.lessonsCount || 15} {tr('bài', 'lessons')}
                        </span>
                        <span
                          data-testid={`my-course-expiration-badge-${course.id}`}
                          className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            courseExp.isExpired
                              ? 'bg-red-200 text-red-950'
                              : courseExp.statusKey === 'expiring_soon'
                              ? 'bg-amber-100 font-mono text-amber-900'
                              : 'bg-stone-100 text-stone-700'
                          }`}
                        >
                          {courseExp.studentCardText}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs font-bold text-stone-900">
                        {translateCourseTitle(course.title, lang)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {courseExp.isExpired ? (
                        <button
                          type="button"
                          data-testid={`renew-my-course-btn-${course.id}`}
                          onClick={() => openRegistrationModal(course)}
                          className="shrink-0 rounded-lg bg-red-800 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-900"
                        >
                          {tr('Gia hạn', 'Renew')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCourseId(course.id);
                            setSelectedLessonNum(1);
                            syncUrlParams(course.id, 1, activeTab);
                          }}
                          className="shrink-0 rounded-lg bg-red-800 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-900"
                        >
                          {isSelected ? tr('Đang học', 'Studying') : tr('Vào học', 'Start')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Group 2: Khám phá thêm (Unentitled courses below — compact, informative, non-intrusive) */}
        {exploreUnentitledCourses.length > 0 && (
          <div
            data-testid="student-explore-courses-section"
            className="border-t border-stone-200 pt-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wide text-stone-900 sm:text-sm">
                <Sparkles className="h-4 w-4 text-amber-600" />
                {tr(
                  `Khám phá thêm (${exploreUnentitledCourses.length})`,
                  `Explore More (${exploreUnentitledCourses.length})`
                )}
              </h2>
            </div>

            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {exploreUnentitledCourses.map((course) => (
                <div
                  key={course.id}
                  data-testid={`explore-course-card-${course.id}`}
                  className="flex flex-col justify-between rounded-xl border border-stone-200 bg-stone-50/70 p-3 shadow-2xs transition-all hover:border-red-300 hover:bg-white"
                >
                  <div>
                    {/* Cover Thumbnail + Status Badge */}
                    <div className="relative mb-2.5 h-28 w-full overflow-hidden rounded-lg bg-gradient-to-br from-red-950 via-red-900 to-stone-900">
                      {course.thumb ? (
                        <img
                          src={course.thumb}
                          alt={translateCourseTitle(course.title, lang)}
                          loading="lazy"
                          className="h-full w-full object-cover opacity-90"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center px-3 text-center">
                          <span className="font-display text-xs font-extrabold text-amber-200">
                            {course.badge ||
                              (course.shortTitle
                                ? translateCourseTitle(course.shortTitle, lang)
                                : translateCourseTitle(course.title, lang))}
                          </span>
                        </div>
                      )}
                      <span
                        data-testid={`course-unentitled-badge-${course.id}`}
                        className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-stone-950/85 px-2 py-0.5 text-[10px] font-bold text-amber-300"
                      >
                        <Lock className="h-2.5 w-2.5" />
                        {tr('Chưa mở', 'Locked')}
                      </span>
                      <span className="absolute bottom-2 left-2 rounded-md bg-white/95 px-2 py-0.5 text-[10px] font-extrabold text-stone-900">
                        {course.lessonsCount || 15} {tr('bài học', 'lessons')}
                      </span>
                    </div>

                    <h3
                      data-testid={`explore-course-title-${course.id}`}
                      className="font-display text-xs font-bold text-stone-900 sm:text-sm"
                    >
                      {translateCourseTitle(course.title, lang)}
                    </h3>

                    <p
                      data-testid={`explore-course-desc-${course.id}`}
                      className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-stone-600"
                    >
                      {course.description ||
                        tr(
                          'Giáo trình chuẩn quốc tế kèm bài giảng video tương tác và luyện phát âm cùng giáo viên Khổng Tử Nhí.',
                          'International-standard curriculum with interactive video lessons and pronunciation practice with KTN teachers.'
                        )}
                    </p>
                  </div>

                  <div className="mt-3 border-t border-stone-200/80 pt-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] font-semibold text-stone-500">
                        {tr('Học phí trọn khóa:', 'Full course fee:')}
                      </span>
                      <span
                        data-testid={`explore-course-price-${course.id}`}
                        className="font-display text-sm font-extrabold text-red-800"
                      >
                        {formatVnd(course.price || 360000)}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        data-testid={`watch-demo-course-btn-${course.id}`}
                        onClick={() => openDemoVideoModal(course)}
                        className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-100"
                      >
                        <PlayCircle className="h-3.5 w-3.5 text-red-800" />
                        <span>{tr('Xem học thử', 'Free Preview')}</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`register-course-btn-${course.id}`}
                        onClick={() => openRegistrationModal(course)}
                        className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl bg-red-800 px-2.5 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-red-900"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{tr('Đăng ký khóa học', 'Enroll Now')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
      )}
      </div>

      {/* PHASE 4.2: DEMO VIDEO MODAL */}
      {demoModalCourse && (
        <div
          data-testid="course-demo-video-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/75 p-3 sm:p-4"
          onClick={() => setDemoModalCourse(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                    {tr('Học thử miễn phí', 'Free Preview')}
                  </span>
                  {demoModalCourse.demoVideoUrl && (
                    <span
                      data-testid="course-demo-duration-badge"
                      className="rounded-md bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-700"
                    >
                      {tr(
                        `Thời lượng học thử: ${demoModalCourse.demoDurationSeconds || 90} giây`,
                        `Preview limit: ${demoModalCourse.demoDurationSeconds || 90}s`
                      )}
                    </span>
                  )}
                </div>
                <h3 className="mt-0.5 truncate font-display text-sm font-bold text-stone-900">
                  {translateCourseTitle(demoModalCourse.title, lang)}
                </h3>
              </div>
              <button
                type="button"
                data-testid="close-demo-modal-btn"
                onClick={() => setDemoModalCourse(null)}
                aria-label={tr('Đóng học thử', 'Close preview')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3.5 sm:p-4">
              {demoModalCourse.demoVideoUrl ? (
                <div className="relative">
                  <HlsVideoPlayer
                    lessonTitle={
                      demoModalCourse.lessonSample ||
                      tr('Bài 1: Bài giảng học thử', 'Lesson 1: Preview Lesson')
                    }
                    courseName={translateCourseTitle(demoModalCourse.title, lang)}
                    streamUrl={demoModalCourse.demoVideoUrl}
                    isCompleted={false}
                    onMarkCompleted={() => {}}
                    onRetryStream={() => setDemoEnded(false)}
                    maxDemoSeconds={demoModalCourse.demoDurationSeconds || 90}
                    onDemoEnded={() => setDemoEnded(true)}
                  />

                  {demoEnded && (
                    <div
                      data-testid="course-demo-ended-cta"
                      className="absolute inset-0 z-30 flex flex-col items-center justify-center rounded-2xl bg-stone-950/90 p-6 text-center text-white"
                    >
                      <Sparkles className="h-8 w-8 text-amber-400" />
                      <h4 className="mt-2 font-display text-base font-bold">
                        {tr(
                          `Đã hết thời lượng xem học thử (${demoModalCourse.demoDurationSeconds || 90} giây)`,
                          `Free preview ended (${demoModalCourse.demoDurationSeconds || 90}s limit)`
                        )}
                      </h4>
                      <p className="mt-1 max-w-md text-xs text-stone-300">
                        {tr(
                          `Đăng ký mở khóa trọn bộ ${demoModalCourse.lessonsCount || 15} bài giảng video, file nghe MP3 và được giáo viên chấm chữa bài tập từng buổi!`,
                          `Enroll to unlock all ${demoModalCourse.lessonsCount || 15} video lessons, MP3 audio tracks, and teacher homework grading!`
                        )}
                      </p>
                      <button
                        type="button"
                        data-testid="demo-ended-register-btn"
                        onClick={() => {
                          const target = demoModalCourse;
                          setDemoModalCourse(null);
                          openRegistrationModal(target);
                        }}
                        className="mt-4 inline-flex min-h-[38px] items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-stone-950 hover:bg-amber-400"
                      >
                        <Sparkles className="h-4 w-4" />
                        <span>
                          {tr(
                            `Đăng ký khóa học ngay (${formatVnd(demoModalCourse.price || 360000)})`,
                            `Enroll Now (${formatVnd(demoModalCourse.price || 360000)})`
                          )}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  data-testid="course-demo-unavailable"
                  className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-6 text-center"
                >
                  <AlertCircle className="mx-auto h-8 w-8 text-amber-700" />
                  <h4 className="mt-2 font-display text-sm font-bold text-stone-900">
                    {tr('Chưa có bài học thử', 'Preview not available')}
                  </h4>
                  <p className="mt-1 text-xs text-stone-600">
                    {tr(
                      'Khóa học này hiện chưa có video học thử công khai. Em có thể đăng ký khóa học để Học vụ tư vấn lộ trình chi tiết.',
                      'No public preview video is available for this course yet. Enroll below for detailed guidance from our academic team.'
                    )}
                  </p>
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
                <div className="text-xs">
                  <span className="text-stone-500">
                    {tr('Học phí trọn khóa: ', 'Full course fee: ')}
                  </span>
                  <strong className="font-display text-sm font-extrabold text-red-800">
                    {formatVnd(demoModalCourse.price || 360000)}
                  </strong>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDemoModalCourse(null)}
                    className="min-h-[36px] rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-bold text-stone-700"
                  >
                    {tr('Đóng', 'Close')}
                  </button>
                  <button
                    type="button"
                    data-testid="demo-modal-open-register-btn"
                    onClick={() => {
                      const target = demoModalCourse;
                      setDemoModalCourse(null);
                      openRegistrationModal(target);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-red-900"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{tr('Đăng ký khóa học', 'Enroll Now')}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PHASE 4.3 & 4.4: IN-APP COURSE REGISTRATION & VIETQR PAYMENT MODAL */}
      {registerModalCourse && (
        <div
          data-testid="course-registration-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/75 p-3 sm:p-4"
          onClick={() => setRegisterModalCourse(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-4 py-3">
              <div>
                <span className="rounded-md bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-900">
                  {tr('Đăng ký mở khóa học phần', 'Course Unlock Registration')}
                </span>
                <h3 className="mt-0.5 font-display text-sm font-bold text-stone-900">
                  {translateCourseTitle(registerModalCourse.title, lang)}
                </h3>
              </div>
              <button
                type="button"
                data-testid="close-registration-modal-btn"
                onClick={() => setRegisterModalCourse(null)}
                aria-label={tr(
                  'Đóng cửa sổ đăng ký khóa học',
                  'Close course registration modal'
                )}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!activeCreatedOrder ? (
              <form
                data-testid="course-registration-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  createStudentOrderMutation.mutate();
                }}
                className="space-y-3 p-4 text-xs"
              >
                {regError && (
                  <div
                    role="alert"
                    data-testid="course-registration-error"
                    className="rounded-xl border border-red-300 bg-red-50 p-2.5 text-xs font-semibold text-red-900"
                  >
                    {regError}
                  </div>
                )}

                <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 p-3">
                  <div>
                    <p className="font-bold text-stone-900">
                      {translateCourseTitle(registerModalCourse.title, lang)}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      {registerModalCourse.lessonsCount || 15}{' '}
                      {tr(
                        'bài giảng · Cấp quyền trên tài khoản đang đăng nhập',
                        'lessons · Granted to the logged-in account'
                      )}
                    </p>
                  </div>
                  <span
                    data-testid="reg-modal-course-price"
                    className="font-display text-base font-extrabold text-red-800"
                  >
                    {formatVnd(
                      registerModalCourse.isBundle
                        ? (registerModalCourse.price || 2990000)
                        : regDurationPreset === '3m'
                        ? (registerModalCourse.price || 360000) * 3
                        : (registerModalCourse.price || 360000)
                    )}
                  </span>
                </div>

                {!registerModalCourse.isBundle && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="reg-duration-1m"
                      onClick={() => setRegDurationPreset('1m')}
                      className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                        regDurationPreset === '1m'
                          ? 'border-red-800 bg-red-50 text-red-950'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      <p className="font-bold">{tr('Gói 1 tháng', '1 Month')}</p>
                      <p className="text-[11px] font-extrabold text-red-800">
                        {formatVnd(registerModalCourse.price || 360000)}
                      </p>
                    </button>
                    <button
                      type="button"
                      data-testid="reg-duration-3m"
                      onClick={() => setRegDurationPreset('3m')}
                      className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                        regDurationPreset === '3m'
                          ? 'border-red-800 bg-red-50 text-red-950'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      <p className="font-bold">{tr('Gói 3 tháng', '3 Months')}</p>
                      <p className="text-[11px] font-extrabold text-red-800">
                        {formatVnd((registerModalCourse.price || 360000) * 3)}
                      </p>
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700">
                      {tr(
                        'Email tài khoản học viên (Chỉ đọc)',
                        'Student Account Email (Read-only)'
                      )}
                    </label>
                    <input
                      type="email"
                      readOnly
                      data-testid="reg-student-email-readonly"
                      value={user?.email || ''}
                      className="mt-1 w-full cursor-not-allowed rounded-xl border border-stone-200 bg-stone-100 px-3 py-1.5 text-xs font-bold text-stone-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700">
                      {tr('Họ tên học viên', 'Student Full Name')}
                    </label>
                    <input
                      type="text"
                      readOnly={Boolean(studentMeQuery.data?.name || user?.name)}
                      data-testid="reg-student-name-input"
                      value={regStudentName}
                      onChange={(e) => setRegStudentName(e.target.value)}
                      className={`mt-1 w-full rounded-xl border px-3 py-1.5 text-xs font-bold ${
                        studentMeQuery.data?.name || user?.name
                          ? 'border-stone-200 bg-stone-100 text-stone-700'
                          : 'border-stone-300 bg-white text-stone-900'
                      }`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700">
                      {tr(
                        'Số điện thoại / Zalo phụ huynh *',
                        'Parent Phone / Zalo *'
                      )}
                    </label>
                    <input
                      type="tel"
                      required
                      data-testid="reg-parent-phone-input"
                      value={regParentPhone}
                      onChange={(e) => setRegParentPhone(e.target.value)}
                      placeholder={tr('VD: 0912345678', 'e.g. 0912345678')}
                      className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-1.5 font-mono text-xs font-bold text-stone-900 focus:border-red-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700">
                      {tr(
                        'Tên phụ huynh / Người liên hệ',
                        'Parent / Contact Name'
                      )}
                    </label>
                    <input
                      type="text"
                      data-testid="reg-parent-name-input"
                      value={regParentName}
                      onChange={(e) => setRegParentName(e.target.value)}
                      placeholder={tr(
                        'VD: Chị Hương (Mẹ bé)',
                        'e.g. Ms. Huong (Parent)'
                      )}
                      className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-900 focus:border-red-800 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-700">
                    {tr(
                      'Ghi chú cho Học vụ (tùy chọn)',
                      'Note for Academic Staff (optional)'
                    )}
                  </label>
                  <input
                    type="text"
                    data-testid="reg-note-input"
                    value={regNote}
                    onChange={(e) => setRegNote(e.target.value)}
                    placeholder={tr(
                      'VD: Nhờ cô tư vấn thêm lịch học tối...',
                      'e.g. Please advise evening class schedule...'
                    )}
                    className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs text-stone-900 focus:border-red-800 focus:outline-none"
                  />
                </div>

                <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-[11px] text-stone-700">
                  <input
                    type="checkbox"
                    data-testid="reg-update-profile-phone-checkbox"
                    checked={regUpdateProfilePhone}
                    onChange={(e) => setRegUpdateProfilePhone(e.target.checked)}
                    className="mt-0.5 rounded border-stone-300 text-red-800"
                  />
                  <span>
                    {tr(
                      'Đồng thời cập nhật số điện thoại liên hệ này vào hồ sơ học viên của em (nếu không chọn, hồ sơ gốc giữ nguyên số cũ).',
                      'Also update this contact phone number in my student profile (if unchecked, keep existing profile number).'
                    )}
                  </span>
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRegisterModalCourse(null)}
                    className="min-h-[38px] rounded-xl border border-stone-300 px-3.5 py-1.5 text-xs font-bold text-stone-700"
                  >
                    {tr('Hủy', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    data-testid="reg-submit-order-btn"
                    disabled={createStudentOrderMutation.isPending}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-red-900 disabled:opacity-50"
                  >
                    {createStudentOrderMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CreditCard className="h-4 w-4" />
                    )}
                    <span>
                      {tr('Tạo đơn đăng ký khóa học', 'Create Enrollment Order')}
                    </span>
                  </button>
                </div>
              </form>
            ) : (
              /* Order Created Confirmation & VietQR View (Phase 4.4) */
              <div
                data-testid="course-order-confirmation-view"
                className="space-y-3.5 p-4 text-xs"
              >
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-emerald-950">
                  <p
                    data-testid="student-order-pending-headline"
                    className="flex items-center gap-1.5 font-display text-sm font-extrabold text-emerald-900"
                  >
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    {tr(
                      'Đơn của em đang chờ xác nhận.',
                      'Your order is pending confirmation.'
                    )}
                  </p>
                  <p className="mt-1 text-[11px]">
                    {tr('Mã đơn:', 'Order ID:')}{' '}
                    <strong
                      data-testid="student-created-order-id"
                      className="font-mono text-red-900"
                    >
                      {activeCreatedOrder.order.order_id}
                    </strong>{' '}
                    ·{' '}
                    {tr(
                      'Tài khoản nhận khóa học:',
                      'Course access account:'
                    )}{' '}
                    <strong>{activeCreatedOrder.order.student_email}</strong>
                  </p>
                </div>

                {/* 7-Stage Progress Tracker */}
                <div className="space-y-1.5 rounded-xl border border-stone-200 bg-stone-50 p-3">
                  <p className="text-[11px] font-bold text-stone-700">
                    {tr('Trạng thái xử lý đơn hàng:', 'Order processing status:')}
                  </p>
                  <div
                    data-testid="student-order-7stage-list"
                    className="flex flex-wrap gap-1.5"
                  >
                    {getStudentTrackerStages(lang).map((st) => {
                      const currentStage =
                        activeCreatedOrder.order.student_tracker_stage || 'received';
                      const isCurrent = st.id === currentStage;
                      return (
                        <span
                          key={st.id}
                          data-testid={`student-tracker-pill-${st.id}`}
                          className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                            isCurrent
                              ? 'bg-red-800 text-white shadow-2xs'
                              : 'border border-stone-200 bg-white text-stone-600'
                          }`}
                        >
                          {st.label}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* VietQR Payment Box */}
                {activeCreatedOrder.paymentInfo && (
                  <div
                    data-testid="student-vietqr-payment-box"
                    className="rounded-xl border border-stone-200 bg-white p-3"
                  >
                    <p className="font-bold text-stone-900">
                      {tr(
                        'Thông tin chuyển khoản học phí qua VietQR:',
                        'Tuition Transfer Info via VietQR:'
                      )}
                    </p>
                    <div className="mt-2 flex flex-col items-center gap-3 sm:flex-row">
                      <img
                        src={activeCreatedOrder.paymentInfo.qrUrl}
                        alt={tr(
                          'VietQR Học viện Khổng Tử Nhí',
                          'Khong Tu Nhi Academy VietQR'
                        )}
                        className="h-36 w-36 shrink-0 rounded-xl border border-stone-200 object-contain p-1"
                      />
                      <div className="w-full space-y-1 text-[11px] text-stone-700">
                        <p>
                          {tr('Ngân hàng:', 'Bank:')}{' '}
                          <strong className="text-stone-900">
                            {isEn &&
                            activeCreatedOrder.paymentInfo.bankName.includes('Ngân hàng Quân Đội')
                              ? 'MB Bank'
                              : activeCreatedOrder.paymentInfo.bankName}
                          </strong>
                        </p>
                        <p>
                          {tr('Số tài khoản:', 'Account number:')}{' '}
                          <strong className="font-mono text-stone-900">
                            {activeCreatedOrder.paymentInfo.accountNumber}
                          </strong>
                        </p>
                        <p>
                          {tr('Chủ tài khoản:', 'Account holder:')}{' '}
                          <strong className="text-stone-900">
                            {activeCreatedOrder.paymentInfo.accountName}
                          </strong>
                        </p>
                        <p>
                          {tr('Số tiền:', 'Amount:')}{' '}
                          <strong className="font-display text-xs font-extrabold text-red-800">
                            {formatVnd(activeCreatedOrder.paymentInfo.amount)}
                          </strong>
                        </p>
                        <div className="flex items-center justify-between rounded-lg bg-amber-50 px-2.5 py-1.5">
                          <span>
                            {tr('Nội dung CK:', 'Transfer note:')}{' '}
                            <strong className="font-mono text-red-900">
                              {activeCreatedOrder.paymentInfo.transferContent}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard
                                ?.writeText(
                                  activeCreatedOrder.paymentInfo!.transferContent
                                )
                                .catch(() => {});
                              addToast({
                                title: tr(
                                  'Đã sao chép nội dung chuyển khoản!',
                                  'Transfer note copied!'
                                ),
                                variant: 'success',
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[10px] font-bold text-red-800 shadow-2xs"
                          >
                            <Copy className="h-3 w-3" />
                            {tr('Sao chép', 'Copy')}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Customer Self-Reported Transfer Action */}
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-2.5">
                      <input
                        type="text"
                        data-testid="student-report-tx-input"
                        value={reportTxRefInput}
                        onChange={(e) => setReportTxRefInput(e.target.value)}
                        placeholder={tr(
                          'Mã giao dịch ngân hàng (nếu có)...',
                          'Bank transaction ref (optional)...'
                        )}
                        className="flex-1 rounded-xl border border-stone-300 bg-stone-50 px-3 py-1.5 font-mono text-xs"
                      />
                      <button
                        type="button"
                        data-testid="student-report-payment-btn"
                        disabled={
                          reportPaymentMutation.isPending ||
                          activeCreatedOrder.order.payment_detailed_status ===
                            'customer_reported' ||
                          activeCreatedOrder.order.payment_status === 'paid'
                        }
                        onClick={() =>
                          reportPaymentMutation.mutate({
                            orderId: activeCreatedOrder.order.order_id,
                            paymentTxRef: reportTxRefInput.trim() || undefined,
                          })
                        }
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>
                          {activeCreatedOrder.order.payment_detailed_status ===
                          'customer_reported'
                            ? tr(
                                'Đã báo chuyển khoản (Chờ xác nhận)',
                                'Transfer reported (Awaiting review)'
                              )
                            : tr(
                                'Em / Phụ huynh đã chuyển khoản',
                                'I / Parent have transferred'
                              )}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    data-testid="student-close-confirmation-btn"
                    onClick={() => setRegisterModalCourse(null)}
                    className="min-h-[36px] rounded-xl bg-stone-800 px-4 py-1.5 text-xs font-bold text-white"
                  >
                    {tr('Đóng', 'Close')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {viewingMaterial && (
        <ProtectedPdfModal
          material={viewingMaterial}
          onClose={() => setViewingMaterial(null)}
        />
      )}
    </div>
  );
};
