import type {
  KtnClassItem,
  KtnClassSession,
  KtnHomework,
  KtnStudentRecord,
  KtnUserSession,
  OnlineCourseEntitlement,
  StudentCase,
} from '@/types/ktn.types';
import type { CalendarSessionBlock } from '@/features/teacher/utils/scheduleCalendarUtils';

export interface StudentFlowSummary {
  studentCase: StudentCase;
  enrolledClassCodes: string[];
  hasLiveClass: boolean;
  hasOnlineCourses: boolean;
  shouldShowScheduleCalendar: boolean;
}

export interface SessionHomeworkSummary {
  totalExercises: number;
  unsubmittedCount: number;
  revisionCount: number;
  gradedCount: number;
  pendingCount: number;
}

export interface PositionedCalendarBlock {
  block: CalendarSessionBlock;
  colIndex: number;
  colCount: number;
}

function normalizeClassCode(raw: unknown): string {
  return String(raw || '').trim().toUpperCase();
}

function dedupeClassCodes(codes: Array<unknown>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of codes) {
    const clean = normalizeClassCode(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function hasAuthoritativeStudentMe(
  studentMe: Partial<KtnStudentRecord> | null | undefined
): studentMe is Partial<KtnStudentRecord> {
  return Boolean(
    studentMe &&
      typeof studentMe === 'object' &&
      (typeof studentMe.email === 'string' || typeof studentMe.code === 'string')
  );
}

/**
 * Resolves ALL enrolled live class codes for a student (supports single classCode AND multi-class enrolledClasses).
 * Respects demo personas strictly (student_online / student_unassigned have 0 classes in demo mode).
 */
export function resolveStudentEnrolledClassCodes(
  user: Pick<KtnUserSession, 'role' | 'classCode' | 'enrolledClasses' | 'hasLiveClass'> | null | undefined,
  studentMe: Partial<KtnStudentRecord> | null | undefined,
  isDemoMode: boolean
): string[] {
  if (isDemoMode) {
    if (!user) return [];
    const fromDemoUser = dedupeClassCodes([
      user.classCode,
      ...(Array.isArray(user.enrolledClasses) ? user.enrolledClasses : []),
    ]);
    return fromDemoUser;
  }

  // If fresh /students/me returned a valid KtnStudentRecord (has email or code), trust its live assignment
  // so admin class additions/removals take effect immediately without requiring re-login.
  if (hasAuthoritativeStudentMe(studentMe)) {
    const hasExplicitClassFields =
      'class_code' in studentMe || 'enrolledClasses' in studentMe;
    if (hasExplicitClassFields) {
      return dedupeClassCodes([
        studentMe.class_code,
        ...(Array.isArray(studentMe.enrolledClasses) ? studentMe.enrolledClasses : []),
      ]);
    }
  }

  return dedupeClassCodes([
    user?.classCode,
    ...(Array.isArray(user?.enrolledClasses) ? user.enrolledClasses : []),
  ]);
}

/**
 * Resolves authoritative video course entitlements for a student.
 * Trusts fresh /students/me even when empty ([]) so admin course revocations take effect immediately.
 */
export function resolveStudentOnlineCourses(
  user: Pick<KtnUserSession, 'onlineCourses' | 'hasOnlineCourses'> | null | undefined,
  studentMe: Partial<KtnStudentRecord> | null | undefined,
  isDemoMode: boolean
): OnlineCourseEntitlement[] {
  if (isDemoMode) {
    if (!user || user.hasOnlineCourses === false) return [];
    return Array.isArray(user.onlineCourses) ? user.onlineCourses : [];
  }

  if (hasAuthoritativeStudentMe(studentMe) && Array.isArray(studentMe.online_courses)) {
    return studentMe.online_courses;
  }

  return Array.isArray(user?.onlineCourses) ? user.onlineCourses : [];
}

/**
 * Computes canonical StudentCase + UI gating flags:
 * - both: live class(es) + video course(s) -> calendar + next class + continue learning
 * - sll_only: live class(es) only -> calendar + next class (no video course clutter)
 * - online_only: video course(s) only -> continue learning + course list (NO calendar)
 * - unassigned: empty student -> honest onboarding card + free utilities (NO calendar)
 */
export function resolveStudentFlowState(params: {
  enrolledClassCodes: string[];
  entitledCourses: Array<Pick<OnlineCourseEntitlement, 'id'>>;
}): StudentFlowSummary {
  const enrolledClassCodes = dedupeClassCodes(params.enrolledClassCodes);
  const hasLiveClass = enrolledClassCodes.length > 0;
  const hasOnlineCourses =
    Array.isArray(params.entitledCourses) && params.entitledCourses.length > 0;

  let studentCase: StudentCase;
  if (hasLiveClass && hasOnlineCourses) {
    studentCase = 'both';
  } else if (hasLiveClass) {
    studentCase = 'sll_only';
  } else if (hasOnlineCourses) {
    studentCase = 'online_only';
  } else {
    studentCase = 'unassigned';
  }

  return {
    studentCase,
    enrolledClassCodes,
    hasLiveClass,
    hasOnlineCourses,
    shouldShowScheduleCalendar: hasLiveClass,
  };
}

/**
 * Filters /api/ktn/classes strictly to the student's enrolled classes (preserves enrolled order).
 */
export function filterStudentEnrolledClasses(
  rawClasses: KtnClassItem[],
  enrolledClassCodes: string[]
): KtnClassItem[] {
  const active = (rawClasses || []).filter((c) => c && c.active !== false);
  const codeSet = new Set(dedupeClassCodes(enrolledClassCodes));
  if (codeSet.size === 0) return [];
  const byCode = new Map<string, KtnClassItem>();
  for (const cls of active) {
    const cid = normalizeClassCode(cls.id);
    if (cid && codeSet.has(cid)) {
      byCode.set(cid, cls);
    }
  }
  const ordered: KtnClassItem[] = [];
  for (const code of dedupeClassCodes(enrolledClassCodes)) {
    const matched = byCode.get(code);
    if (matched) ordered.push(matched);
  }
  return ordered;
}

/**
 * Picks the soonest upcoming live class among a student's enrolled classes.
 */
export function pickNextUpcomingClass(classes: KtnClassItem[]): KtnClassItem | null {
  if (!Array.isArray(classes) || classes.length === 0) return null;
  if (classes.length === 1) return classes[0];

  const withNext = classes
    .filter((c) => Boolean(c.nextSession && !c.nextSession.isCancelled))
    .sort((a, b) => {
      const aKey = `${a.nextSession?.sessionDate || '9999-99-99'} ${a.nextSession?.startTime || '99:99'}`;
      const bKey = `${b.nextSession?.sessionDate || '9999-99-99'} ${b.nextSession?.startTime || '99:99'}`;
      return aKey.localeCompare(bKey);
    });

  if (withNext.length > 0) return withNext[0];

  const confirmed = classes.find((c) => c.scheduleStatus === 'confirmed');
  return confirmed || classes[0];
}

/**
 * Summarizes published exercises for a specific class session on the student calendar popover.
 * Strictly excludes teacher 'draft' exercises.
 */
export function summarizeSessionHomeworkStatus(
  classCode: string,
  sessionNum: number,
  sessionsByClass: Record<string, KtnClassSession[]>,
  homeworks: KtnHomework[]
): SessionHomeworkSummary | null {
  const cleanCode = normalizeClassCode(classCode);
  if (!cleanCode || sessionNum <= 0) return null;
  const sessions = sessionsByClass[cleanCode] || [];
  const matchedSession = sessions.find(
    (s) => Number(s.sessionNum || s.session_num) === sessionNum
  );
  if (!matchedSession) return null;

  const publishedExercises = (matchedSession.exercises || []).filter(
    (ex) => String(ex?.status || '').trim().toLowerCase() !== 'draft'
  );
  if (publishedExercises.length === 0) return null;

  const liveCourseId = `CLASS_${cleanCode}`;
  let unsubmittedCount = 0;
  let revisionCount = 0;
  let gradedCount = 0;
  let pendingCount = 0;

  const sortedHomeworks = [...(homeworks || [])].sort(
    (a, b) =>
      new Date(b.submitted_at || 0).getTime() - new Date(a.submitted_at || 0).getTime()
  );

  publishedExercises.forEach((ex, idx) => {
    const exNum = Number(ex.num || idx + 1);
    const liveLessonNum = sessionNum * 100 + exNum;
    const matchedHw = sortedHomeworks.find((h) => {
      const hCourse = String(h.course_id || '').trim().toUpperCase();
      const isSameClass =
        hCourse === liveCourseId ||
        (!hCourse && normalizeClassCode(h.class_code) === cleanCode);
      if (!isSameClass) return false;
      return (
        Number(h.lesson_num) === liveLessonNum ||
        (exNum === 1 && Number(h.lesson_num) === sessionNum)
      );
    });

    if (!matchedHw) {
      unsubmittedCount += 1;
    } else if (matchedHw.status === 'graded') {
      gradedCount += 1;
    } else if (matchedHw.status === 'revision_requested') {
      revisionCount += 1;
    } else {
      pendingCount += 1;
    }
  });

  return {
    totalExercises: publishedExercises.length,
    unsubmittedCount,
    revisionCount,
    gradedCount,
    pendingCount,
  };
}

/**
 * Computes side-by-side column lanes for overlapping same-day blocks on the desktop weekly calendar
 * so multi-class students never have one class block visually hidden under another.
 */
export function layoutOverlappingDayBlocks(
  dayBlocks: CalendarSessionBlock[]
): PositionedCalendarBlock[] {
  if (!Array.isArray(dayBlocks) || dayBlocks.length === 0) return [];
  const sorted = [...dayBlocks].sort(
    (a, b) =>
      a.startMinutes - b.startMinutes ||
      b.endMinutes - a.endMinutes ||
      a.classCode.localeCompare(b.classCode)
  );

  // Match StudentScheduleCalendar's minimum visual block height (46px at 60px/hour -> 46 min)
  // so consecutive short sessions (e.g. 30-min blocks) never visually collide on top of each other.
  const MIN_VISUAL_SPAN_MINUTES = 46;

  // Partition into overlap clusters
  const clusters: CalendarSessionBlock[][] = [];
  let currentCluster: CalendarSessionBlock[] = [];
  let clusterMaxEnd = -1;

  for (const b of sorted) {
    const bEnd = Math.max(b.endMinutes, b.startMinutes + MIN_VISUAL_SPAN_MINUTES);
    if (currentCluster.length === 0 || b.startMinutes < clusterMaxEnd) {
      currentCluster.push(b);
      clusterMaxEnd = Math.max(clusterMaxEnd, bEnd);
    } else {
      clusters.push(currentCluster);
      currentCluster = [b];
      clusterMaxEnd = bEnd;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const result: PositionedCalendarBlock[] = [];
  for (const cluster of clusters) {
    const laneEndTimes: number[] = [];
    const assigned: Array<{ block: CalendarSessionBlock; colIndex: number }> = [];

    for (const block of cluster) {
      const bEnd = Math.max(block.endMinutes, block.startMinutes + MIN_VISUAL_SPAN_MINUTES);
      let lane = laneEndTimes.findIndex((endMin) => endMin <= block.startMinutes);
      if (lane === -1) {
        lane = laneEndTimes.length;
        laneEndTimes.push(bEnd);
      } else {
        laneEndTimes[lane] = bEnd;
      }
      assigned.push({ block, colIndex: lane });
    }

    const colCount = Math.max(1, laneEndTimes.length);
    for (const item of assigned) {
      result.push({
        block: item.block,
        colIndex: item.colIndex,
        colCount,
      });
    }
  }

  return result;
}

export interface SmartPriorityHomeworkResult {
  items: KtnHomework[];
  todoCount: number;
  totalCount: number;
}

function getHomeworkPriorityTier(hw: KtnHomework): number {
  if (hw.status === 'revision_requested') return 0;
  if (String(hw.id || '').startsWith('UNSUB-')) return 1;
  if (hw.status === 'pending') return 2;
  return 3;
}

/**
 * Prioritizes actionable homework (revision_requested -> unsubmitted -> pending -> graded)
 * across all enrolled classes so urgent BTVN is never buried by older graded work.
 */
export function buildSmartPriorityHomeworks(params: {
  homeworks: KtnHomework[];
  enrolledClassCodes: string[];
  sessionsByClass: Record<string, KtnClassSession[]>;
  userEmail?: string;
  userName?: string;
  isEn?: boolean;
  maxItems?: number;
}): SmartPriorityHomeworkResult {
  const {
    homeworks = [],
    enrolledClassCodes = [],
    sessionsByClass = {},
    userEmail = '',
    userName = '',
    isEn = false,
    maxItems = 2,
  } = params;

  const fallbackNowIso = new Date().toISOString();
  const unsubmittedItems: KtnHomework[] = [];

  for (const rawCode of enrolledClassCodes) {
    const clsCode = normalizeClassCode(rawCode);
    if (!clsCode) continue;
    const liveCourseId = `CLASS_${clsCode}`;
    const sessions = sessionsByClass[clsCode] || [];

    for (const s of sessions) {
      const sNum = Number(s.sessionNum || s.session_num || 1);
      const exercises = s.exercises || [];
      for (let idx = 0; idx < exercises.length; idx++) {
        const ex = exercises[idx];
        if (String(ex?.status || '').trim().toLowerCase() === 'draft') continue;
        const exNum = Number(ex.num || idx + 1);
        const liveLessonNum = sNum * 100 + exNum;

        const alreadySubmitted = homeworks.some((h) => {
          const hCourse = String(h.course_id || '').trim().toUpperCase();
          return (
            hCourse === liveCourseId &&
            (Number(h.lesson_num) === liveLessonNum ||
              (exNum === 1 && Number(h.lesson_num) === sNum))
          );
        });

        if (!alreadySubmitted) {
          unsubmittedItems.push({
            id: `UNSUB-${liveCourseId}-${liveLessonNum}`,
            student_email: userEmail,
            student_name: userName,
            class_code: clsCode,
            course_id: liveCourseId,
            lesson_num: liveLessonNum,
            lesson_title: isEn
              ? `Class ${clsCode} · Session ${sNum} · ${ex.title}`
              : `Lớp ${clsCode} · Buổi ${sNum} · ${ex.title}`,
            file_url: '',
            file_type: ex.type || 'audio',
            attachments: [],
            student_note:
              ex.prompt ||
              ex.instruction ||
              (isEn
                ? `Class ${clsCode} homework to complete`
                : `Bài tập lớp ${clsCode} cần hoàn thành`),
            status: 'pending',
            score: null,
            teacher_feedback: null,
            submitted_at:
              s.updatedAt || s.session_date || s.sessionDate || fallbackNowIso,
          });
        }
      }
    }
  }

  const seenIds = new Set<string>();
  const combined: KtnHomework[] = [];
  for (const hw of [...homeworks, ...unsubmittedItems]) {
    const hwId = String(hw?.id || '');
    if (!hwId || seenIds.has(hwId)) continue;
    seenIds.add(hwId);
    combined.push(hw);
  }

  const sorted = [...combined].sort((a, b) => {
    const tierA = getHomeworkPriorityTier(a);
    const tierB = getHomeworkPriorityTier(b);
    if (tierA !== tierB) return tierA - tierB;

    const timeA = new Date(a.submitted_at || 0).getTime();
    const timeB = new Date(b.submitted_at || 0).getTime();
    if (timeB !== timeA) return timeB - timeA;

    if (tierA === 1) {
      const sessA = Math.floor(Number(a.lesson_num || 0) / 100);
      const sessB = Math.floor(Number(b.lesson_num || 0) / 100);
      if (sessB !== sessA) return sessB - sessA;
      return Number(a.lesson_num || 0) - Number(b.lesson_num || 0);
    }

    return 0;
  });

  const todoCount = sorted.filter((hw) => getHomeworkPriorityTier(hw) <= 1).length;

  return {
    items: sorted.slice(0, maxItems),
    todoCount,
    totalCount: sorted.length,
  };
}

/**
 * Formats homework into a concise 1-line mobile title (e.g. "BTVN buổi 1 · Thu âm đọc...").
 */
export function formatCompactHomeworkLabel(
  hw: Pick<KtnHomework, 'course_id' | 'class_code' | 'lesson_num' | 'lesson_title'>,
  isMultiClass: boolean,
  lang: 'vi' | 'en' = 'vi'
): string {
  const rawTitle = String(hw.lesson_title || '').trim();
  const isLiveClassHw = String(hw.course_id || '')
    .trim()
    .toUpperCase()
    .startsWith('CLASS_');
  const classCode = normalizeClassCode(
    hw.class_code || (isLiveClassHw ? String(hw.course_id).slice(6) : '')
  );

  if (isLiveClassHw) {
    const lessonNum = Number(hw.lesson_num || 1);
    const sessionNum =
      lessonNum >= 100 ? Math.floor(lessonNum / 100) : Math.max(1, lessonNum);
    const cleanTopic = rawTitle
      .replace(/^(?:Lớp|Class)\s+[A-Za-z0-9_-]+\s*[·:\-–—]\s*/i, '')
      .replace(/^(?:Buổi|Session)\s*\d+\s*[·:\-–—]\s*/i, '')
      .replace(/^(?:Bài|Lesson|Ex(?:ercise)?)\s*\d+\s*[:·\-–—]\s*/i, '')
      .trim();

    const classPrefix = isMultiClass && classCode ? `${classCode} · ` : '';
    if (lang === 'en') {
      return `${classPrefix}Session ${sessionNum} HW${cleanTopic ? ` · ${cleanTopic}` : ''}`;
    }
    return `${classPrefix}BTVN buổi ${sessionNum}${cleanTopic ? ` · ${cleanTopic}` : ''}`;
  }

  const cleanTopic = rawTitle
    .replace(/^(?:Bài|Lesson)\s*\d+\s*[:·\-–—]\s*/i, '')
    .trim();
  const lessonNum = Number(hw.lesson_num || 1);
  if (lang === 'en') {
    return `Lesson ${lessonNum}${cleanTopic ? ` · ${cleanTopic}` : ''}`;
  }
  return `Bài ${lessonNum}${cleanTopic ? ` · ${cleanTopic}` : ''}`;
}
