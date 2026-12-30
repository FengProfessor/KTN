import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  UserPlus,
  BookOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Send,
  X,
  Copy,
  Loader2,
  GraduationCap,
} from 'lucide-react';
import { KtnApiError, ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore, DEMO_USERS } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n, translateCourseTitle } from '@/i18n';
import { CANONICAL_IZTEACH_COURSE_TITLES, formatChatTimestamp } from '@/lib/utils';
import {
  DEMO_CLASSES,
  DEMO_COURSES,
  DEMO_HOMEWORKS,
} from '@/lib/demoData';
import { TeacherAssignHomeworkPopup } from './TeacherAssignHomeworkPopup';
import { TeacherGradingPopup } from './TeacherGradingPopup';
import { TeacherClassSheet } from './TeacherClassSheet';
import { SearchableEntityCombobox } from '@/features/classrooms/components/SearchableEntityCombobox';

const TeacherForumInbox = lazy(() =>
  import('./TeacherForumInbox').then((m) => ({ default: m.TeacherForumInbox }))
);
const GlobalPendingGradingPillAndDrawer = lazy(() =>
  import('./GlobalPendingGradingDrawer').then((m) => ({
    default: m.GlobalPendingGradingPillAndDrawer,
  }))
);
import {
  filterTeacherAssignedClasses,
  getVnNowParts,
  groupActiveSubstituteEntriesByClass,
} from '../utils/scheduleCalendarUtils';
import type {
  KtnClassItem,
  KtnClassSession,
  KtnCourse,
  KtnCourseGrantRequest,
  KtnHomework,
  KtnStudentRecord,
  KtnTeacherSheetStudent,
  KtnTeachingAssignment,
} from '@/types/ktn.types';

export const TeacherWorkspace: React.FC = () => {
  const { lang, tr } = useI18n();
  const { section } = useParams<{ section?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const isForumRoute =
    section === 'forum' ||
    location.pathname.startsWith('/teacher/forum') ||
    searchParams.get('tab') === 'forum' ||
    Boolean(searchParams.get('questionId'));

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [classSidebarSearch, setClassSidebarSearch] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>(() =>
    (searchParams.get('class') || searchParams.get('classCode') || '').trim().toUpperCase()
  );

  // Sync ?class / ?session / ?hwId from URL deep-links (notifications / calendar "Vào lớp")
  const urlClassParam = (searchParams.get('class') || searchParams.get('classCode') || '')
    .trim()
    .toUpperCase();
  const rawSessionParam = Number(searchParams.get('session') || searchParams.get('sessionNum') || 0);
  const urlSessionParam =
    Number.isInteger(rawSessionParam) && rawSessionParam >= 1 ? rawSessionParam : undefined;
  const urlHwIdParam = (searchParams.get('hwId') || '').trim();
  const urlCourseIdParam = (searchParams.get('courseId') || '').trim().toLowerCase();

  const [workspaceView, setWorkspaceView] = useState<'class' | 'web_courses'>(() =>
    urlCourseIdParam ? 'web_courses' : 'class'
  );
  const [webCourseFilter, setWebCourseFilter] = useState<string>(
    () => urlCourseIdParam || 'ALL'
  );
  const [webStatusFilter, setWebStatusFilter] = useState<
    'pending' | 'all' | 'graded' | 'revision_requested'
  >('pending');
  const [selectedSubAssignIdByClass, setSelectedSubAssignIdByClass] = useState<
    Record<string, string>
  >({});

  useEffect(() => {
    if (urlCourseIdParam) {
      setWorkspaceView('web_courses');
      setWebCourseFilter(urlCourseIdParam);
    } else if (urlClassParam) {
      setSelectedClassId(urlClassParam);
      setWorkspaceView('class');
    }
  }, [urlClassParam, urlCourseIdParam]);

  const classesQuery = useQuery<KtnClassItem[]>({
    queryKey: ['ktn-classes', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_CLASSES;
      return ktnApi.getClasses();
    },
    enabled: Boolean(user) || isDemoMode,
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
    enabled: (Boolean(user) || isDemoMode) && !isForumRoute,
  });

  const { data: teachingAssignData } = useQuery({
    queryKey: ['ktn-teacher-teaching-assignments', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getTeacherTeachingAssignments !== 'function') {
        return { ok: true, incoming: [], outgoing: [] };
      }
      return ktnApi.getTeacherTeachingAssignments();
    },
    enabled: (Boolean(user) || isDemoMode) && !isForumRoute && user?.role === 'teacher',
    staleTime: 30_000,
  });

  const [vnNow, setVnNow] = useState(() => getVnNowParts());
  useEffect(() => {
    const tick = () => setVnNow(getVnNowParts());
    const timer = window.setInterval(tick, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const primaryClassesList = useMemo(() => {
    const raw = classesQuery.data ?? (isDemoMode ? DEMO_CLASSES : []);
    return filterTeacherAssignedClasses(raw, user, isDemoMode);
  }, [classesQuery.data, isDemoMode, user]);

  const { substituteClassesList, substituteEntryByClass, substituteListByClass } = useMemo(() => {
    const primaryIdSet = new Set(primaryClassesList.map((c) => c.id.toUpperCase()));
    const incoming: KtnTeachingAssignment[] = Array.isArray(teachingAssignData?.incoming)
      ? teachingAssignData.incoming
      : [];
    const grouped = groupActiveSubstituteEntriesByClass(incoming, primaryIdSet, vnNow.dateStr);
    const byClass = new Map<string, KtnTeachingAssignment>();
    const subClasses: KtnClassItem[] = [];
    for (const [cc, list] of grouped.entries()) {
      if (!cc || list.length === 0) continue;
      const chosenId = selectedSubAssignIdByClass[cc];
      const inc = (chosenId && list.find((item) => item.id === chosenId)) || list[0];
      byClass.set(cc, inc);
      const sDate = String(inc.sessionDate || '').trim().slice(0, 10);
      const ddMm = /^\d{4}-\d{2}-\d{2}$/.test(sDate) ? `${sDate.slice(8, 10)}/${sDate.slice(5, 7)}` : '';
      const baseMeta = [
        inc.sessionNum ? `${tr('Buổi', 'S')} ${inc.sessionNum}` : '',
        ddMm,
        inc.startTime ? inc.startTime : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const metaLabel =
        list.length > 1
          ? `${baseMeta} (+${list.length - 1} ${tr('buổi', 'more')})`
          : baseMeta;
      subClasses.push({
        id: cc,
        name: inc.className || cc,
        teacher_code: '',
        teacher_name: inc.originalTeacherName || '',
        schedule: metaLabel,
        total_lessons: null,
        current_lesson: inc.sessionNum || 1,
        active: true,
        isSubstituteOnly: true,
      });
    }
    return {
      substituteClassesList: subClasses,
      substituteEntryByClass: byClass,
      substituteListByClass: grouped,
    };
  }, [primaryClassesList, teachingAssignData?.incoming, vnNow.dateStr, tr, selectedSubAssignIdByClass]);

  const classesList = useMemo(
    () => [...primaryClassesList, ...substituteClassesList],
    [primaryClassesList, substituteClassesList]
  );

  const effectiveClassId = useMemo(() => {
    if (selectedClassId && classesList.some((c) => c.id.toUpperCase() === selectedClassId)) {
      return selectedClassId;
    }
    if (urlClassParam && classesList.some((c) => c.id.toUpperCase() === urlClassParam)) {
      return urlClassParam;
    }
    return classesList[0]?.id?.toUpperCase() || '';
  }, [selectedClassId, classesList, urlClassParam]);

  const activeClassItem = useMemo(
    () => classesList.find((c) => c.id.toUpperCase() === effectiveClassId) || null,
    [classesList, effectiveClassId]
  );
  const activeSubstituteAssignment = useMemo(
    () => (effectiveClassId ? substituteEntryByClass.get(effectiveClassId) || null : null),
    [effectiveClassId, substituteEntryByClass]
  );
  const activeSubstituteSessionsForClass = useMemo(
    () => (effectiveClassId ? substituteListByClass.get(effectiveClassId) || [] : []),
    [effectiveClassId, substituteListByClass]
  );

  const showClassSidebarSearch = classesList.length > 8;
  const filteredSidebarClasses = useMemo(() => {
    const q = classSidebarSearch.trim().toLowerCase();
    if (!q) return classesList;
    return classesList.filter((cls) => {
      const hay = [cls.id, cls.name, cls.teacher_name, cls.teacher_code]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [classesList, classSidebarSearch]);
  const filteredPrimarySidebarClasses = useMemo(
    () => filteredSidebarClasses.filter((cls) => !cls.isSubstituteOnly),
    [filteredSidebarClasses]
  );
  const filteredSubstituteSidebarClasses = useMemo(
    () => filteredSidebarClasses.filter((cls) => Boolean(cls.isSubstituteOnly)),
    [filteredSidebarClasses]
  );

  const allHomeworks = homeworksQuery.data || [];
  const webCourseHomeworks = useMemo(
    () =>
      allHomeworks
        .filter((h) => !String(h.course_id || '').trim().toUpperCase().startsWith('CLASS_'))
        .sort(
          (a, b) =>
            (Date.parse(b.submitted_at || '') || 0) - (Date.parse(a.submitted_at || '') || 0)
        ),
    [allHomeworks]
  );
  const pendingHomeworks = useMemo(
    () => allHomeworks.filter((h) => h.status === 'pending'),
    [allHomeworks]
  );
  const pendingWebCourseCount = useMemo(
    () => webCourseHomeworks.filter((h) => h.status === 'pending').length,
    [webCourseHomeworks]
  );
  const teacherAssignedCourses = Array.isArray(user?.assignedCourses) ? user.assignedCourses : [];
  const showWebCourseTab =
    user?.role === 'admin' ||
    teacherAssignedCourses.length > 0 ||
    webCourseHomeworks.length > 0;
  const effectiveWorkspaceView: 'class' | 'web_courses' =
    workspaceView === 'web_courses' || (!effectiveClassId && showWebCourseTab)
      ? 'web_courses'
      : 'class';

  const didInitWebStatusRef = useRef(false);
  useEffect(() => {
    if (didInitWebStatusRef.current || homeworksQuery.isLoading) return;
    didInitWebStatusRef.current = true;
    if (pendingWebCourseCount === 0 && webCourseHomeworks.length > 0) {
      setWebStatusFilter('all');
    }
  }, [homeworksQuery.isLoading, pendingWebCourseCount, webCourseHomeworks.length]);

  const pendingCountByClass = useMemo(() => {
    const counts = new Map<string, number>();
    for (const h of pendingHomeworks) {
      const hCid = String(h.course_id || '').trim().toUpperCase();
      if (hCid && !hCid.startsWith('CLASS_')) continue;
      const cls = String(
        h.class_code || (hCid.startsWith('CLASS_') ? hCid.slice(6) : '')
      )
        .trim()
        .toUpperCase();
      if (cls) counts.set(cls, (counts.get(cls) || 0) + 1);
    }
    return counts;
  }, [pendingHomeworks]);



  // Prefetch BFF class sheet on class hover
  const handlePrefetchClassSheet = (classCode: string) => {
    if (!classCode || isDemoMode) return;
    const subEntry = substituteEntryByClass.get(classCode.toUpperCase());
    const sDate = subEntry?.sessionDate ? String(subEntry.sessionDate).trim().slice(0, 10) : '';
    const sNum =
      subEntry?.sessionNum && Number(subEntry.sessionNum) >= 1
        ? Math.floor(Number(subEntry.sessionNum))
        : null;
    void queryClient.prefetchQuery({
      queryKey: ['ktn-teacher-class-sheet', classCode, user?.email, isDemoMode, sDate || null, sNum],
      queryFn: () =>
        sDate || sNum
          ? ktnApi.getTeacherClassSheet(classCode, { sessionDate: sDate || undefined, sessionNum: sNum })
          : ktnApi.getTeacherClassSheet(classCode),
      staleTime: 45_000,
    });
  };

  // All-in-one Assign BTVN Popup state
  const [assignPopupState, setAssignPopupState] = useState<{
    open: boolean;
    sessionNum: number;
    existingSession: KtnClassSession | null;
  }>({ open: false, sessionNum: 1, existingSession: null });

  // Focused Grading Popup state
  const [gradingPopupState, setGradingPopupState] = useState<{
    open: boolean;
    homework: KtnHomework | null;
    unsubmittedContext: {
      classCode: string;
      sessionNum: number;
      homeworkTitle?: string;
      student: KtnTeacherSheetStudent;
    } | null;
    orderedSiblings: Array<{
      homework?: KtnHomework | null;
      student: KtnTeacherSheetStudent;
      sessionNum: number;
      homeworkTitle?: string;
    }>;
  }>({
    open: false,
    homework: null,
    unsubmittedContext: null,
    orderedSiblings: [],
  });

  // Auto-open Grading Popup when arriving via push notification ?hwId=...
  const handledDeepHwIdRef = useRef<string>('');
  useEffect(() => {
    if (!urlHwIdParam) {
      handledDeepHwIdRef.current = '';
      return;
    }
    if (handledDeepHwIdRef.current === urlHwIdParam) return;
    const match = allHomeworks.find((h) => h.id === urlHwIdParam);
    if (match) {
      handledDeepHwIdRef.current = urlHwIdParam;
      setGradingPopupState({
        open: true,
        homework: match,
        unsubmittedContext: null,
        orderedSiblings: [],
      });
    }
  }, [urlHwIdParam, allHomeworks]);

  // Create Student Modal state (preserved for C1/C2 onboarding & RBAC)
  const [createStudentModalOpen, setCreateStudentModalOpen] = useState<boolean>(false);
  const [newStuName, setNewStuName] = useState<string>('');
  const [newStuEmail, setNewStuEmail] = useState<string>('');
  const [newStuPhone, setNewStuPhone] = useState<string>('');
  const [newStuParentName, setNewStuParentName] = useState<string>('');
  const [newStuParentPhone, setNewStuParentPhone] = useState<string>('');
  const [newStuClassCode, setNewStuClassCode] = useState<string>('');
  const [newStuNotes, setNewStuNotes] = useState<string>('');
  const [createStudentError, setCreateStudentError] = useState<string | null>(null);
  const createStudentRequestRef = useRef<{ signature: string; clientRequestId: string } | null>(null);
  const [createdStudentResult, setCreatedStudentResult] = useState<{
    name: string;
    email: string;
    code: string;
    classCode: string;
    initialPassword: string;
    phone?: string;
    parentName?: string;
    parentPhone?: string;
    note?: string;
    clientRequestId?: string;
  } | null>(null);

  // Course Grant Request Modal state (lazy-loads courses & grant requests ONLY when open!)
  const [courseRequestModalOpen, setCourseRequestModalOpen] = useState<boolean>(false);
  const [reqStudentEmail, setReqStudentEmail] = useState<string>('');
  const [reqCourseId, setReqCourseId] = useState<string>('');
  const [reqReason, setReqReason] = useState<string>('');
  const [courseRequestError, setCourseRequestError] = useState<string | null>(null);
  const [localCreatedStudents, setLocalCreatedStudents] = useState<KtnStudentRecord[]>([]);
  const courseGrantRequestRef = useRef<{ signature: string; clientRequestId: string } | null>(null);

  const coursesQuery = useQuery<KtnCourse[]>({
    queryKey: ['ktn-courses-catalog-teacher', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_COURSES;
      return ktnApi.getCourses();
    },
    enabled: courseRequestModalOpen && (Boolean(user) || isDemoMode),
  });

  const webCourseOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const cid of teacherAssignedCourses) {
      const clean = String(cid || '').trim().toLowerCase();
      if (clean) ids.add(clean);
    }
    for (const hw of webCourseHomeworks) {
      const clean = String(hw.course_id || '').trim().toLowerCase();
      if (clean) ids.add(clean);
    }
    return Array.from(ids).map((cid) => ({
      id: cid,
      label:
        CANONICAL_IZTEACH_COURSE_TITLES[cid]?.shortTitle ||
        translateCourseTitle(
          (coursesQuery.data || DEMO_COURSES).find((c) => c.id.toLowerCase() === cid)?.title ||
            cid,
          lang
        ),
    }));
  }, [teacherAssignedCourses, webCourseHomeworks, coursesQuery.data, lang]);

  const filteredWebCourseHomeworks = useMemo(() => {
    return webCourseHomeworks.filter((h) => {
      if (webStatusFilter !== 'all' && h.status !== webStatusFilter) return false;
      if (
        webCourseFilter !== 'ALL' &&
        String(h.course_id || '').trim().toLowerCase() !== webCourseFilter
      ) {
        return false;
      }
      return true;
    });
  }, [webCourseHomeworks, webStatusFilter, webCourseFilter]);

  const courseGrantRequestsQuery = useQuery<{
    ok: boolean;
    requests: KtnCourseGrantRequest[];
    pendingCount: number;
  }>({
    queryKey: ['ktn-course-grant-requests', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return { ok: true, requests: [], pendingCount: 0 };
      return ktnApi.getCourseGrantRequests();
    },
    enabled: courseRequestModalOpen && (Boolean(user) || isDemoMode),
  });

  useEffect(() => {
    if (courseRequestModalOpen && !reqCourseId) {
      const firstId = (coursesQuery.data || DEMO_COURSES)[0]?.id;
      if (firstId) setReqCourseId(firstId);
    }
  }, [courseRequestModalOpen, reqCourseId, coursesQuery.data]);

  // Read current class sheet students from cache when opening modals (matches 6-element sheetQueryKey)
  const activeSheetCache = (() => {
    const entries = queryClient.getQueriesData<{
      students?: KtnTeacherSheetStudent[];
    }>({ queryKey: ['ktn-teacher-class-sheet', effectiveClassId] });
    for (const [, data] of entries) {
      if (data && Array.isArray(data.students) && data.students.length > 0) {
        return data;
      }
    }
    return entries[0]?.[1];
  })();
  const modalStudentsList: KtnStudentRecord[] = useMemo(() => {
    const base =
      activeSheetCache?.students ||
      (isDemoMode
        ? Object.values(DEMO_USERS)
            .filter((u) => u.role === 'student' && String(u.classCode || '').toUpperCase() === effectiveClassId)
            .map((u) => ({
              code: u.code || u.id,
              email: u.email,
              name: u.name,
              class_code: u.classCode || effectiveClassId,
              has_live_class: Boolean(u.hasLiveClass),
              has_online_courses: Boolean(u.hasOnlineCourses),
              online_courses: u.onlineCourses || [],
              studentCase: (u.studentCase || 'sll_only') as KtnStudentRecord['studentCase'],
            }))
        : []);
    const merged = [...localCreatedStudents.filter((s) => String(s.class_code || '').toUpperCase() === effectiveClassId)];
    for (const s of base) {
      if (!merged.some((m) => m.email.toLowerCase() === s.email.toLowerCase())) {
        merged.push(s);
      }
    }
    return merged;
  }, [activeSheetCache?.students, isDemoMode, effectiveClassId, localCreatedStudents]);

  const teacherCreateStudentMutation = useMutation({
    mutationFn: async () => {
      setCreateStudentError(null);
      const fallbackPrimaryId = (!activeClassItem?.isSubstituteOnly ? effectiveClassId : '') || primaryClassesList[0]?.id || '';
      const chosenClass = (newStuClassCode || fallbackPrimaryId).trim().toUpperCase();
      if (!chosenClass) {
        throw new Error(tr('Vui lòng chọn lớp học trực tiếp.', 'Please select a live class.'));
      }
      if (!newStuName.trim() || !newStuEmail.trim()) {
        throw new Error(tr('Vui lòng nhập đầy đủ họ tên và email học viên.', 'Please enter student name and email.'));
      }
      const cleanName = newStuName.trim();
      const cleanEmail = newStuEmail.trim().toLowerCase();
      const cleanPhone = newStuPhone.trim();
      const cleanParentName = newStuParentName.trim();
      const cleanParentPhone = newStuParentPhone.trim();
      const cleanNote = newStuNotes.trim();
      const sig = `${chosenClass}|${cleanEmail}|${cleanName}`;
      if (!createStudentRequestRef.current || createStudentRequestRef.current.signature !== sig) {
        createStudentRequestRef.current = {
          signature: sig,
          clientRequestId: `tcs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        };
      }
      const clientRequestId = createStudentRequestRef.current.clientRequestId;

      if (isDemoMode) {
        return {
          ok: true,
          operationId: clientRequestId,
          student: {
            code: `KTN-2026-${Math.floor(100 + Math.random() * 899)}`,
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone || cleanParentPhone || undefined,
            parent_name: cleanParentName || undefined,
            parent_phone: cleanParentPhone || undefined,
            internal_note: cleanNote || undefined,
            class_code: chosenClass,
            has_live_class: true,
            has_online_courses: false,
            online_courses: [],
            studentCase: 'sll_only' as const,
          },
          initialPassword: '12345678',
          classCode: chosenClass,
          message: tr('Đã tạo học viên mới.', 'Created new student.'),
        };
      }

      return ktnApi.teacherCreateStudent({
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone || cleanParentPhone || undefined,
        studentPhone: cleanPhone || undefined,
        parentName: cleanParentName || undefined,
        parentPhone: cleanParentPhone || undefined,
        classCode: chosenClass,
        note: cleanNote || undefined,
        clientRequestId,
      } as Parameters<typeof ktnApi.teacherCreateStudent>[0]);
    },
    onSuccess: (res) => {
      const stuObj = (res.student || {}) as KtnStudentRecord & {
        studentCode?: string;
        classCode?: string;
        parent_phone?: string;
        parentPhone?: string;
        parentName?: string;
        note?: string;
      };
      const rawRes = res as Record<string, any>;
      const resolvedClassCode =
        res.classCode || stuObj.class_code || stuObj.classCode || newStuClassCode || effectiveClassId || '';
      const resolvedParentPhone =
        stuObj.parent_phone || stuObj.parentPhone || newStuParentPhone.trim() || undefined;
      const explicitStudentPhone =
        (stuObj as Record<string, any>).student_phone ||
        (stuObj as Record<string, any>).studentPhone ||
        newStuPhone.trim() ||
        '';
      const resolvedPassword = String(
        res.initialPassword ||
          rawRes?.credentials?.initialPassword ||
          rawRes?.credentials?.tempPassword ||
          ''
      );
      const createdRecord: KtnStudentRecord & { parent_phone?: string; parentPhone?: string } = {
        ...stuObj,
        code: stuObj.code || stuObj.studentCode || 'KTN-NEW',
        name: stuObj.name || newStuName.trim(),
        email: stuObj.email || newStuEmail.trim().toLowerCase(),
        class_code: resolvedClassCode,
        phone: explicitStudentPhone || (stuObj.phone && stuObj.phone !== resolvedParentPhone ? stuObj.phone : ''),
        parent_name: stuObj.parent_name || newStuParentName.trim() || undefined,
        parent_phone: resolvedParentPhone,
        parentPhone: resolvedParentPhone,
        internal_note: stuObj.internal_note || newStuNotes.trim() || undefined,
        has_live_class: true,
        has_online_courses: Boolean(stuObj.has_online_courses),
        online_courses: Array.isArray(stuObj.online_courses) ? stuObj.online_courses : [],
        studentCase: stuObj.studentCase || 'sll_only',
      };
      setLocalCreatedStudents((prev) => [
        createdRecord,
        ...prev.filter((s) => s.email.toLowerCase() !== createdRecord.email.toLowerCase()),
      ]);
      queryClient.setQueriesData<any>(
        { queryKey: ['ktn-teacher-class-sheet', resolvedClassCode] },
        (prev: any) => {
          if (!prev) return prev;
          const prevStus = Array.isArray(prev.students) ? prev.students : [];
          if (prevStus.some((s: any) => String(s.email).toLowerCase() === createdRecord.email.toLowerCase())) {
            return prev;
          }
          return { ...prev, students: [createdRecord, ...prevStus] };
        }
      );

      setCreatedStudentResult({
        name: createdRecord.name,
        email: createdRecord.email,
        code: createdRecord.code,
        classCode: resolvedClassCode,
        initialPassword: resolvedPassword,
        phone: explicitStudentPhone || undefined,
        parentName: createdRecord.parent_name,
        parentPhone: resolvedParentPhone,
        note: createdRecord.internal_note || undefined,
        clientRequestId: createStudentRequestRef.current?.clientRequestId,
      });
      createStudentRequestRef.current = null;
      setNewStuName('');
      setNewStuEmail('');
      setNewStuPhone('');
      setNewStuParentName('');
      setNewStuParentPhone('');
      setNewStuNotes('');
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      addToast({
        title: tr(`Đã tạo học viên vào lớp ${resolvedClassCode}`, `Created student in class ${resolvedClassCode}`),
        variant: 'success',
      });
    },
    onError: (err) => {
      setCreateStudentError(
        err instanceof Error
          ? err.message
          : tr('Không thể tạo học viên mới.', 'Unable to create new student.')
      );
    },
  });

  const createCourseRequestMutation = useMutation({
    mutationFn: async () => {
      setCourseRequestError(null);
      if (!reqStudentEmail.trim()) {
        throw new Error(tr('Vui lòng chọn học viên trong lớp phụ trách.', 'Please select a student in your assigned class.'));
      }
      if (!reqCourseId.trim()) {
        throw new Error(tr('Vui lòng chọn khóa học video đề xuất mở.', 'Please select a video course to request.'));
      }
      const cleanStuEmail = reqStudentEmail.trim().toLowerCase();
      const cleanCourseId = reqCourseId.trim();
      const stObj = modalStudentsList.find((s) => s.email.toLowerCase() === cleanStuEmail);
      const stuClassCandidates = Array.from(
        new Set(
          [
            stObj?.class_code,
            ...(Array.isArray(stObj?.enrolledClasses) ? stObj.enrolledClasses : []),
            effectiveClassId,
          ]
            .map((c) => String(c || '').trim().toUpperCase())
            .filter(Boolean)
        )
      );
      const isAssignedClass =
        user?.role === 'admin' ||
        stuClassCandidates.some((targetCls) =>
          primaryClassesList.some(
            (c) => String(c.id || '').trim().toUpperCase() === targetCls
          )
        );
      if (!isAssignedClass) {
        throw new Error(
          tr(
            'Chỉ được đề nghị cấp khóa học cho học viên thuộc lớp trực tiếp bạn phụ trách.',
            'Course grants can only be requested for students in your assigned classes.'
          )
        );
      }
      const courseObj = (coursesQuery.data || DEMO_COURSES).find((c) => c.id === cleanCourseId);
      const cleanReason =
        reqReason.trim().length >= 3
          ? reqReason.trim()
          : tr('Giáo viên phụ trách đề xuất mở khóa video bổ trợ', 'Homeroom teacher recommends unlocking video course');
      const reqSig = `${cleanStuEmail}|${cleanCourseId}`;
      if (!courseGrantRequestRef.current || courseGrantRequestRef.current.signature !== reqSig) {
        courseGrantRequestRef.current = {
          signature: reqSig,
          clientRequestId: `cgr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        };
      }
      const clientRequestId = courseGrantRequestRef.current.clientRequestId;
      if (isDemoMode) {
        return { ok: true, request: { id: clientRequestId } };
      }
      return ktnApi.createCourseGrantRequest({
        id: clientRequestId,
        clientRequestId,
        studentEmail: cleanStuEmail,
        studentId: stObj?.code,
        studentName: stObj?.name,
        classCode: stuClassCandidates[0] || effectiveClassId,
        requestedCourseId: cleanCourseId,
        requestedCourseTitle: courseObj?.title,
        reason: cleanReason,
      } as Parameters<typeof ktnApi.createCourseGrantRequest>[0]);
    },
    onSuccess: () => {
      courseGrantRequestRef.current = null;
      setCourseRequestModalOpen(false);
      setReqReason('');
      void queryClient.invalidateQueries({ queryKey: ['ktn-course-grant-requests'] });
      addToast({
        title: tr('Đã gửi đề nghị mở khóa học online!', 'Online course access request submitted!'),
        variant: 'success',
      });
    },
    onError: (err) => {
      setCourseRequestError(
        err instanceof Error
          ? err.message
          : tr('Không thể gửi đề nghị mở khóa học.', 'Unable to submit course request.')
      );
    },
  });

  if (isForumRoute) {
    return (
      <div data-testid="teacher-workspace-forum-view" className="space-y-4">
        <TeacherForumInbox />
      </div>
    );
  }

  const selectClass = (code: string) => {
    const clean = code.trim().toUpperCase();
    setSelectedClassId(clean);
    setWorkspaceView('class');
    setAssignPopupState((p) => (p.open ? { ...p, open: false } : p));
    setGradingPopupState((p) => (p.open ? { ...p, open: false } : p));
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('class', clean);
    nextParams.delete('courseId');
    nextParams.delete('classCode');
    nextParams.delete('session');
    nextParams.delete('sessionNum');
    nextParams.delete('hwId');
    setSearchParams(nextParams, { replace: true });
  };

  const selectWebCoursesView = () => {
    setWorkspaceView('web_courses');
    setAssignPopupState((p) => (p.open ? { ...p, open: false } : p));
    setGradingPopupState((p) => (p.open ? { ...p, open: false } : p));
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('class');
    nextParams.delete('classCode');
    nextParams.delete('session');
    nextParams.delete('sessionNum');
    nextParams.delete('hwId');
    setSearchParams(nextParams, { replace: true });
  };

  return (
    <div data-testid="teacher-workspace" className="space-y-3">
      {/* Top Action Strip: Sidebar toggle + Global Chờ chấm (N) pill + Create Student */}
      <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto no-scrollbar rounded-2xl border border-stone-200 bg-white px-2.5 py-2 shadow-2xs sm:flex-wrap sm:overflow-visible sm:px-3.5 sm:py-2.5">
        <div className="flex shrink-0 flex-nowrap items-center gap-1.5 sm:flex-wrap sm:gap-2">
          {user?.role === 'admin' && (
            <button
              type="button"
              data-testid="admin-back-from-sheet-btn"
              onClick={() =>
                navigate(
                  searchParams.get('from') === 'attendance'
                    ? '/admin/teachers?tab=attendance'
                    : '/admin/classes'
                )
              }
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-stone-300 bg-stone-50 px-2.5 py-1 text-xs font-bold text-stone-800 hover:bg-stone-100"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span>{tr('Quay lại Quản lý', 'Back to Admin')}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="toggle-class-sidebar-btn"
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
            title={
              sidebarCollapsed
                ? tr('Mở danh sách lớp', 'Show classes')
                : tr('Thu gọn danh sách lớp', 'Hide classes')
            }
            aria-label={
              sidebarCollapsed
                ? tr('Mở danh sách lớp', 'Show classes')
                : tr('Thu gọn danh sách lớp', 'Hide classes')
            }
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
          <span className="text-xs font-bold text-stone-500">
            {user?.role === 'admin'
              ? tr(`${classesList.length} lớp học`, `${classesList.length} classes`)
              : tr(`${primaryClassesList.length} lớp phụ trách`, `${primaryClassesList.length} assigned classes`)}
          </span>
          {user?.role !== 'admin' && substituteClassesList.length > 0 && (
            <span
              data-testid="teacher-substitute-count-pill"
              className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-900"
            >
              {tr(`${substituteClassesList.length} dạy thay`, `${substituteClassesList.length} sub`)}
            </span>
          )}
        </div>

        <div className="flex shrink-0 flex-nowrap items-center gap-1.5 sm:gap-2">
          <Suspense fallback={null}>
            <GlobalPendingGradingPillAndDrawer
              pendingHomeworks={pendingHomeworks}
              onSelectHomework={(hw, orderedList) => {
                const queue = Array.isArray(orderedList) && orderedList.length > 0 ? orderedList : pendingHomeworks;
                const siblings = queue.map((item) => {
                  const ln = Number(item.lesson_num || 1);
                  const sNum = ln >= 100 ? Math.floor(ln / 100) : ln;
                  return {
                    homework: item,
                    student: {
                      code: item.student_code || '',
                      email: item.student_email,
                      name: item.student_name || item.student_email,
                    } as KtnTeacherSheetStudent,
                    sessionNum: sNum,
                    homeworkTitle: item.lesson_title || undefined,
                  };
                });
                setGradingPopupState({
                  open: true,
                  homework: hw,
                  unsubmittedContext: null,
                  orderedSiblings: siblings,
                });
              }}
            />
          </Suspense>
          <button
            type="button"
            data-testid="teacher-create-student-btn"
            onClick={() => {
              setCreateStudentError(null);
              setCreatedStudentResult(null);
              setNewStuClassCode((!activeClassItem?.isSubstituteOnly ? effectiveClassId : '') || primaryClassesList[0]?.id || '');
              setCreateStudentModalOpen(true);
            }}
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-red-800 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-900 sm:px-3"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>{tr('+ Thêm học viên', '+ Add Student')}</span>
          </button>
        </div>
      </div>

      {/* Mobile Compact Horizontal Class Chips */}
      {showClassSidebarSearch && (
        <div className="relative lg:hidden">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={classSidebarSearch}
            onChange={(e) => setClassSidebarSearch(e.target.value)}
            placeholder={tr('Tìm mã lớp hoặc tên giáo viên...', 'Search class or teacher...')}
            className="h-9 w-full rounded-xl border border-stone-200 bg-white pl-8 pr-3 text-xs text-stone-900 placeholder:text-stone-400 focus:border-red-700 focus:outline-none"
          />
        </div>
      )}
      <div
        data-testid="teacher-class-chips"
        className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden"
      >
        {showWebCourseTab && (
          <button
            type="button"
            data-testid="web-courses-chip"
            onClick={selectWebCoursesView}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition-colors ${
              effectiveWorkspaceView === 'web_courses'
                ? 'border-red-800 bg-red-800 text-white'
                : 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>{tr('Bài nộp Khóa Web', 'Web Course HW')}</span>
            {pendingWebCourseCount > 0 && (
              <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {pendingWebCourseCount}
              </span>
            )}
          </button>
        )}
        {filteredSidebarClasses.map((cls) => {
          const active =
            effectiveWorkspaceView === 'class' &&
            cls.id.toUpperCase() === effectiveClassId;
          const isSub = Boolean(cls.isSubstituteOnly);
          const pending = pendingCountByClass.get(cls.id.toUpperCase()) || 0;
          const subAssign = isSub ? substituteEntryByClass.get(cls.id.toUpperCase()) : null;
          const hasToday = isSub
            ? subAssign?.sessionDate === vnNow.dateStr
            : Boolean(
                cls.scheduleConfig?.daysOfWeek?.includes(vnNow.dayOfWeek) ||
                  cls.upcomingSessions?.some((u) => (u.sessionDate || u.date) === vnNow.dateStr && !u.isCancelled)
              );
          return (
            <button
              key={cls.id}
              type="button"
              data-testid={`class-chip-${cls.id}`}
              onClick={() => selectClass(cls.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition-colors ${
                isSub
                  ? active
                    ? 'border-amber-600 bg-amber-600 text-white'
                    : 'border-dashed border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
                  : active
                    ? 'border-red-800 bg-red-800 text-white'
                    : 'border-stone-200 bg-white text-stone-800 hover:bg-stone-50'
              }`}
            >
              {hasToday && (
                <span
                  className={`h-2 w-2 rounded-full ${active ? 'bg-amber-200' : 'bg-emerald-500'}`}
                  title={tr('Có lịch hôm nay', 'Class today')}
                />
              )}
              <span>{cls.id}</span>
              {isSub && (
                <span
                  className={`rounded-full px-1.5 py-0 text-[9.5px] font-extrabold ${
                    active ? 'bg-white/20 text-white' : 'bg-amber-500 text-white'
                  }`}
                >
                  {subAssign?.assignmentType === 'native_teacher'
                    ? tr('Bản ngữ', 'Native')
                    : subAssign?.assignmentType === 'assistant'
                      ? tr('Trợ giảng', 'TA')
                      : tr('Dạy thay', 'Sub')}
                </span>
              )}
              {pending > 0 && (
                <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {pending}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Desktop Layout: Collapsible Slack-Style Vertical Class Sidebar + Google Sheet Main Area */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        {!sidebarCollapsed && (
          <aside
            data-testid="teacher-class-sidebar"
            className="hidden w-60 shrink-0 flex-col gap-1 rounded-2xl border border-stone-200 bg-white p-2 shadow-2xs lg:flex"
          >
            <div className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
              {user?.role === 'admin'
                ? tr('Danh sách lớp', 'All Classes')
                : tr('Danh sách lớp', 'My Classes')}
            </div>
            {showClassSidebarSearch && (
              <div className="relative px-1 pb-1">
                <Search className="pointer-events-none absolute left-3 top-[11px] h-3.5 w-3.5 text-stone-400" />
                <input
                  type="search"
                  data-testid="teacher-class-sidebar-search"
                  value={classSidebarSearch}
                  onChange={(e) => setClassSidebarSearch(e.target.value)}
                  placeholder={tr('Tìm lớp / GV...', 'Search class...')}
                  className="h-8 w-full rounded-lg border border-stone-200 bg-stone-50 pl-7 pr-2 text-[11px] text-stone-900 placeholder:text-stone-400 focus:border-red-700 focus:bg-white focus:outline-none"
                />
              </div>
            )}
            <div className="flex max-h-[calc(100vh-190px)] flex-col gap-1 overflow-y-auto pr-0.5">
            {classesList.length === 0 ? (
              <div className="p-4 text-center text-xs text-stone-500">
                {tr('Chưa có lớp học nào.', 'No classes assigned yet.')}
              </div>
            ) : filteredSidebarClasses.length === 0 ? (
              <div className="p-3 text-center text-[11px] text-stone-500">
                {tr('Không tìm thấy lớp phù hợp.', 'No matching class.')}
              </div>
            ) : (
              <>
                {filteredPrimarySidebarClasses.map((cls) => {
                  const active =
                    effectiveWorkspaceView === 'class' &&
                    cls.id.toUpperCase() === effectiveClassId;
                  const pending = pendingCountByClass.get(cls.id.toUpperCase()) || 0;
                  const hasToday = Boolean(
                    cls.scheduleConfig?.daysOfWeek?.includes(vnNow.dayOfWeek) ||
                      cls.upcomingSessions?.some(
                        (u) => (u.sessionDate || u.date) === vnNow.dateStr && !u.isCancelled
                      )
                  );
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      data-testid={`class-sidebar-item-${cls.id}`}
                      onMouseEnter={() => handlePrefetchClassSheet(cls.id)}
                      onClick={() => selectClass(cls.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'bg-red-800 text-white shadow-2xs'
                          : 'text-stone-800 hover:bg-stone-100'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {hasToday && (
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                active ? 'bg-amber-300' : 'bg-emerald-500'
                              }`}
                            />
                          )}
                          <span className="truncate font-display text-xs font-extrabold">
                            {cls.id}
                          </span>
                        </div>
                        <p
                          className={`truncate text-[10px] ${
                            active ? 'text-red-100' : 'text-stone-500'
                          }`}
                        >
                          {cls.schedule || cls.name}
                        </p>
                      </div>
                      {pending > 0 && (
                        <span className="shrink-0 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {pending}
                        </span>
                      )}
                    </button>
                  );
                })}
                {filteredSubstituteSidebarClasses.length > 0 && (
                  <div data-testid="teacher-substitute-sidebar-group" className="mt-1.5 border-t border-dashed border-amber-300 pt-1.5">
                    <div className="px-2 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-800">
                      {tr('Dạy thay / Đồng giảng', 'Sub / Co-teach')}
                    </div>
                    <div className="flex flex-col gap-1">
                      {filteredSubstituteSidebarClasses.map((cls) => {
                        const active =
                          effectiveWorkspaceView === 'class' &&
                          cls.id.toUpperCase() === effectiveClassId;
                        const subAssignItem = substituteEntryByClass.get(cls.id.toUpperCase());
                        const rolePill =
                          subAssignItem?.assignmentType === 'native_teacher'
                            ? tr('Bản ngữ', 'Native')
                            : subAssignItem?.assignmentType === 'assistant'
                              ? tr('Trợ giảng', 'TA')
                              : tr('Dạy thay', 'Sub');
                        return (
                          <button
                            key={cls.id}
                            type="button"
                            data-testid={`class-sidebar-item-${cls.id}`}
                            onMouseEnter={() => handlePrefetchClassSheet(cls.id)}
                            onClick={() => selectClass(cls.id)}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                              active
                                ? 'border-amber-600 bg-amber-100/90 text-amber-950 shadow-2xs'
                                : 'border-dashed border-amber-300 bg-amber-50/60 text-stone-900 hover:bg-amber-100/60'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="truncate font-display text-xs font-extrabold">
                                  {cls.id}
                                </span>
                                <span className="shrink-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white">
                                  {rolePill}
                                </span>
                              </div>
                              {cls.schedule && (
                                <p className="mt-0.5 truncate text-[10px] font-bold text-amber-900">
                                  {cls.schedule}
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
            </div>
            {showWebCourseTab && (
              <>
                <div className="mt-2 border-t border-stone-100 px-2 pt-2 text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
                  {tr('Khóa học tự học', 'Web Courses')}
                </div>
                <button
                  type="button"
                  data-testid="web-courses-sidebar-item"
                  onClick={selectWebCoursesView}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    effectiveWorkspaceView === 'web_courses'
                      ? 'bg-red-800 text-white shadow-2xs'
                      : 'text-stone-800 hover:bg-amber-50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <BookOpen className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate font-display text-xs font-extrabold">
                        {tr('Bài nộp Khóa Web', 'Web Course HW')}
                      </span>
                    </div>
                    <p
                      className={`truncate text-[10px] ${
                        effectiveWorkspaceView === 'web_courses' ? 'text-red-100' : 'text-stone-500'
                      }`}
                    >
                      {tr(`${webCourseHomeworks.length} bài đã nộp`, `${webCourseHomeworks.length} submissions`)}
                    </p>
                  </div>
                  {pendingWebCourseCount > 0 && (
                    <span className="shrink-0 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {pendingWebCourseCount}
                    </span>
                  )}
                </button>
              </>
            )}
          </aside>
        )}

        {/* Main Google Sheet Area */}
        <div className="min-w-0 flex-1">
          {effectiveWorkspaceView === 'web_courses' ? (
            <div
              data-testid="teacher-web-course-homeworks-panel"
              className="space-y-3 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xs sm:p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
                <div>
                  <h2 className="font-display text-sm font-extrabold text-stone-900 sm:text-base">
                    {tr('Bài tập học viên mua Khóa Web', 'Web Course Student Submissions')}
                  </h2>
                  <p className="text-xs text-stone-500">
                    {tr(
                      'Theo dõi, xem kết quả làm bài và chấm điểm cho học viên tự học theo khóa video.',
                      'Review and grade homework submitted by self-paced video course students.'
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={tr('Lọc theo khóa học', 'Filter by course')}
                    data-testid="web-course-filter-select"
                    value={webCourseFilter}
                    onChange={(e) => setWebCourseFilter(e.target.value)}
                    className="rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-800"
                  >
                    <option value="ALL">{tr('Tất cả khóa học', 'All courses')}</option>
                    {webCourseOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['pending', tr('Chờ chấm', 'Pending'), pendingWebCourseCount],
                    ['all', tr('Tất cả', 'All'), webCourseHomeworks.length],
                    [
                      'graded',
                      tr('Đã chấm', 'Graded'),
                      webCourseHomeworks.filter((h) => h.status === 'graded').length,
                    ],
                    [
                      'revision_requested',
                      tr('Cần sửa', 'Revision'),
                      webCourseHomeworks.filter((h) => h.status === 'revision_requested').length,
                    ],
                  ] as const
                ).map(([key, label, count]) => (
                  <button
                    key={key}
                    type="button"
                    data-testid={`web-status-filter-${key}`}
                    onClick={() => setWebStatusFilter(key)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
                      webStatusFilter === key
                        ? 'border-red-800 bg-red-800 text-white'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <span>{label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                        webStatusFilter === key
                          ? 'bg-white/20 text-white'
                          : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                ))}
              </div>

              {filteredWebCourseHomeworks.length === 0 ? (
                <div
                  data-testid="web-course-homeworks-empty"
                  className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-8 text-center text-xs text-stone-500"
                >
                  {tr(
                    'Chưa có bài nộp nào trong mục này.',
                    'No web-course submissions match this filter.'
                  )}
                </div>
              ) : (
                <div className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white">
                  {filteredWebCourseHomeworks.map((hw) => {
                    const cid = String(hw.course_id || '').trim().toLowerCase();
                    const courseLabel =
                      CANONICAL_IZTEACH_COURSE_TITLES[cid]?.shortTitle ||
                      tr('Khóa học Web', 'Web Course');
                    const attCount = Array.isArray(hw.attachments)
                      ? hw.attachments.filter((a) => Boolean(a?.fileUrl || a?.cdnUrl)).length
                      : hw.file_url
                      ? 1
                      : 0;
                    const wbText =
                      hw.workbook_answers && typeof hw.workbook_answers === 'object'
                        ? String((hw.workbook_answers as Record<string, unknown>).textAnswer || '')
                        : '';
                    const notePreview = (wbText || hw.student_note || '').trim();
                    return (
                      <div
                        key={hw.id}
                        data-testid={`web-hw-row-${hw.id}`}
                        className="flex flex-col justify-between gap-3 p-3 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-display text-xs font-extrabold text-stone-900 sm:text-sm">
                              {hw.student_name || hw.student_email}
                            </span>
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                              {courseLabel} · {tr('Bài', 'L')} {hw.lesson_num}
                            </span>
                            {hw.status === 'graded' ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
                                {hw.score !== null && hw.score !== undefined
                                  ? `${tr('Đã chấm:', 'Graded:')} ${hw.score}/10`
                                  : tr('Đã chấm', 'Graded')}
                              </span>
                            ) : hw.status === 'revision_requested' ? (
                              <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-extrabold text-red-900">
                                {tr('Cần sửa', 'Revision')}
                              </span>
                            ) : (
                              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold text-blue-900">
                                {tr('Chờ chấm', 'Pending')}
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-semibold text-stone-700">{hw.lesson_title}</p>
                          {notePreview && (
                            <p className="line-clamp-2 text-[11px] text-stone-600">{notePreview}</p>
                          )}
                          <p className="text-[10.5px] text-stone-400">
                            {formatChatTimestamp(hw.submitted_at)}
                            {attCount > 0 ? ` · ${attCount} ${tr('tệp đính kèm', 'attachment(s)')}` : ''}
                          </p>
                        </div>

                        <button
                          type="button"
                          data-testid={`grade-web-hw-btn-${hw.id}`}
                          onClick={() =>
                            setGradingPopupState({
                              open: true,
                              homework: hw,
                              unsubmittedContext: null,
                              orderedSiblings: [],
                            })
                          }
                          className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-xl bg-red-800 px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-red-900"
                        >
                          {hw.status === 'graded'
                            ? tr('Xem / Sửa điểm', 'View / Edit Grade')
                            : tr('Chấm bài', 'Grade')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : !effectiveClassId ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
              <GraduationCap className="mx-auto mb-2 h-8 w-8 text-stone-300" />
              {tr('Chưa có lớp học được phân công.', 'No classes assigned yet.')}
            </div>
          ) : (
            <TeacherClassSheet
              classCode={effectiveClassId}
              classItem={activeClassItem}
              substituteAssignment={activeSubstituteAssignment}
              substituteSessionsForClass={activeSubstituteSessionsForClass}
              onSelectSubstituteAssignment={(assignId) =>
                setSelectedSubAssignIdByClass((prev) => ({
                  ...prev,
                  [effectiveClassId]: assignId,
                }))
              }
              focusSessionNum={urlSessionParam}
              extraStudents={localCreatedStudents}
              onOpenAssignPopup={(sNum, existingSess) =>
                setAssignPopupState({
                  open: true,
                  sessionNum: sNum,
                  existingSession: existingSess,
                })
              }
              onOpenGradingPopup={({ homework, unsubmittedContext, orderedSiblings }) =>
                setGradingPopupState({
                  open: true,
                  homework: homework || null,
                  unsubmittedContext: unsubmittedContext || null,
                  orderedSiblings: orderedSiblings || [],
                })
              }
              onRequestCourse={(student) => {
                setCourseRequestError(null);
                setReqStudentEmail(student.email);
                setCourseRequestModalOpen(true);
              }}
              onOpenCreateStudent={
                activeClassItem?.isSubstituteOnly
                  ? undefined
                  : () => {
                      setCreateStudentError(null);
                      setCreatedStudentResult(null);
                      setNewStuClassCode(effectiveClassId);
                      setCreateStudentModalOpen(true);
                    }
              }
            />
          )}
        </div>
      </div>

      {/* All-in-One Assign BTVN Popup */}
      <TeacherAssignHomeworkPopup
        open={assignPopupState.open}
        onClose={() => setAssignPopupState((p) => ({ ...p, open: false }))}
        classCode={effectiveClassId}
        sessionNum={assignPopupState.sessionNum}
        existingSession={assignPopupState.existingSession}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet', effectiveClassId] });
          void queryClient.invalidateQueries({ queryKey: ['ktn-class-sessions', effectiveClassId] });
        }}
      />

      {/* Focused Thin-Bordered Grading Popup */}
      <TeacherGradingPopup
        open={gradingPopupState.open}
        onClose={() => {
          setGradingPopupState((p) => ({ ...p, open: false }));
          if (urlHwIdParam) {
            const nextParams = new URLSearchParams(searchParams);
            nextParams.delete('hwId');
            setSearchParams(nextParams, { replace: true });
          }
        }}
        homework={gradingPopupState.homework}
        unsubmittedContext={gradingPopupState.unsubmittedContext}
        hasNextStudent={(() => {
          const curHwId = gradingPopupState.homework?.id || '';
          const curEm = (
            gradingPopupState.homework?.student_email ||
            gradingPopupState.unsubmittedContext?.student.email ||
            ''
          ).toLowerCase();
          const idx = gradingPopupState.orderedSiblings.findIndex((s) =>
            curHwId
              ? s.homework?.id === curHwId
              : !s.homework && s.student.email.toLowerCase() === curEm
          );
          return idx >= 0 && idx + 1 < gradingPopupState.orderedSiblings.length;
        })()}
        onGradedSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet'] });
          void queryClient.invalidateQueries({ queryKey: ['ktn-homeworks'] });
          void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-forum-inbox'] });
          void queryClient.invalidateQueries({ queryKey: ['ktn-lesson-forum'] });
          void queryClient.invalidateQueries({ queryKey: ['ktn-forum-leaderboard'] });
          void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
          void queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
        }}
        onNextStudent={() => {
          const curHwId = gradingPopupState.homework?.id || '';
          const curEm = (
            gradingPopupState.homework?.student_email ||
            gradingPopupState.unsubmittedContext?.student.email ||
            ''
          ).toLowerCase();
          const idx = gradingPopupState.orderedSiblings.findIndex((s) =>
            curHwId
              ? s.homework?.id === curHwId
              : !s.homework && s.student.email.toLowerCase() === curEm
          );
          const next = idx >= 0 ? gradingPopupState.orderedSiblings[idx + 1] : null;
          if (!next) {
            setGradingPopupState((p) => ({ ...p, open: false }));
            return;
          }
          setGradingPopupState((prev) => ({
            ...prev,
            homework: next.homework || null,
            unsubmittedContext: next.homework
              ? null
              : {
                  classCode: effectiveClassId,
                  sessionNum: next.sessionNum,
                  homeworkTitle: next.homeworkTitle,
                  student: next.student,
                },
          }));
        }}
      />

      {/* Modal 1: Teacher Create Student (preserved C1/C2 contract) */}
      {createStudentModalOpen && (
        <div
          data-testid="teacher-create-student-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-xl sm:p-5">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-stone-900">
                  {tr('Tạo học viên mới (Lớp phụ trách)', 'Create new student (Assigned class)')}
                </h3>
                <p className="text-[11px] text-stone-500">
                  {tr('Chỉ xếp vào lớp bạn phụ trách · Không tự động mở khóa học video', 'Assigned classes only · No auto video courses')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateStudentModalOpen(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {primaryClassesList.length === 0 ? (
              <div
                data-testid="teacher-no-assigned-classes-warning"
                className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-semibold text-amber-950"
              >
                {tr('Bạn chưa được phân công lớp. Vui lòng liên hệ Quản lý.', 'You have not been assigned any class yet.')}
              </div>
            ) : createdStudentResult ? (
              <div data-testid="teacher-created-student-credentials" className="mt-4 space-y-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
                  <p className="font-bold">
                    {tr(
                      `✓ Đã tạo tài khoản học viên và xếp vào lớp ${createdStudentResult.classCode}`,
                      `✓ Student account created in class ${createdStudentResult.classCode}`
                    )}
                  </p>
                  <div className="mt-2 space-y-1 rounded-lg bg-white p-2.5 text-stone-800">
                    <p>{tr('Họ tên:', 'Name:')} <strong>{createdStudentResult.name}</strong></p>
                    <p data-testid="teacher-created-student-email-display">
                      {tr('Email:', 'Email:')} <strong>{createdStudentResult.email}</strong>
                    </p>
                    <p data-testid="teacher-created-student-password-display">
                      {tr('Mật khẩu:', 'Password:')} <strong className="text-red-800">{createdStudentResult.initialPassword}</strong>
                    </p>
                    {createdStudentResult.phone && (
                      <p data-testid="teacher-created-student-phone-display">
                        {tr('SĐT học viên:', 'Student phone:')} <strong>{createdStudentResult.phone}</strong>
                      </p>
                    )}
                    {createdStudentResult.parentName && (
                      <p data-testid="teacher-created-student-parent-name-display">
                        {tr('Phụ huynh:', 'Parent:')} <strong>{createdStudentResult.parentName}</strong>
                      </p>
                    )}
                    {createdStudentResult.parentPhone && (
                      <p data-testid="teacher-created-student-parent-phone-display">
                        {tr('SĐT phụ huynh:', 'Parent phone:')} <strong>{createdStudentResult.parentPhone}</strong>
                      </p>
                    )}
                    {createdStudentResult.note && (
                      <p data-testid="teacher-created-student-note-display">
                        {tr('Ghi chú:', 'Note:')} <strong>{createdStudentResult.note}</strong>
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    data-testid="teacher-request-course-from-created-btn"
                    onClick={() => {
                      const targetEmail = createdStudentResult.email;
                      setCreatedStudentResult(null);
                      setCreateStudentModalOpen(false);
                      setCourseRequestError(null);
                      setReqStudentEmail(targetEmail);
                      setCourseRequestModalOpen(true);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-950"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-amber-800" />
                    <span>{tr('Đề nghị mở khóa học online', 'Request online course')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const text = `${createdStudentResult.name} (${createdStudentResult.code})\nEmail: ${createdStudentResult.email}\nPassword: ${createdStudentResult.initialPassword}`;
                      const fallbackCopy = () => {
                        try {
                          const ta = document.createElement('textarea');
                          ta.value = text;
                          ta.style.position = 'fixed';
                          ta.style.opacity = '0';
                          document.body.appendChild(ta);
                          ta.select();
                          const ok = Boolean(document.execCommand?.('copy'));
                          document.body.removeChild(ta);
                          return ok;
                        } catch {
                          return false;
                        }
                      };
                      let copied = false;
                      try {
                        if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
                          await navigator.clipboard.writeText(text);
                          copied = true;
                        } else {
                          copied = fallbackCopy();
                        }
                      } catch {
                        copied = fallbackCopy();
                      }
                      if (copied) {
                        addToast({ title: tr('Đã sao chép!', 'Copied!'), variant: 'success' });
                      } else {
                        addToast({ title: tr('Không thể sao chép', 'Could not copy'), variant: 'error' });
                      }
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-800"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{tr('Sao chép', 'Copy')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatedStudentResult(null);
                      setCreateStudentModalOpen(false);
                    }}
                    className="min-h-[36px] rounded-xl bg-red-800 px-4 py-1.5 text-xs font-bold text-white"
                  >
                    {tr('Hoàn tất', 'Done')}
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  teacherCreateStudentMutation.mutate();
                }}
                className="mt-3.5 space-y-2.5"
              >
                {createStudentError && (
                  <div
                    role="alert"
                    data-testid="teacher-create-student-error"
                    className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs font-semibold text-red-900"
                  >
                    {createStudentError}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-stone-800">{tr('Lớp học *', 'Class *')}</label>
                  <select
                    data-testid="teacher-create-student-class-select"
                    value={newStuClassCode || (!activeClassItem?.isSubstituteOnly ? effectiveClassId : '') || primaryClassesList[0]?.id || ''}
                    onChange={(e) => setNewStuClassCode(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-xs font-bold text-stone-900"
                  >
                    {primaryClassesList.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.id} · {translateCourseTitle(cls.name, lang)}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  required
                  data-testid="teacher-create-student-name-input"
                  value={newStuName}
                  onChange={(e) => setNewStuName(e.target.value)}
                  placeholder={tr('Họ và tên học viên *', 'Student full name *')}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
                <input
                  type="email"
                  required
                  data-testid="teacher-create-student-email-input"
                  value={newStuEmail}
                  onChange={(e) => setNewStuEmail(e.target.value)}
                  placeholder={tr('Email đăng nhập *', 'Login email *')}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
                <input
                  type="tel"
                  data-testid="teacher-create-student-phone-input"
                  value={newStuPhone}
                  onChange={(e) => setNewStuPhone(e.target.value)}
                  placeholder={tr('Số điện thoại học viên', 'Student phone')}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  data-testid="teacher-create-student-parent-name-input"
                  value={newStuParentName}
                  onChange={(e) => setNewStuParentName(e.target.value)}
                  placeholder={tr('Họ tên phụ huynh', 'Parent name')}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
                <input
                  type="tel"
                  data-testid="teacher-create-student-parent-phone-input"
                  value={newStuParentPhone}
                  onChange={(e) => setNewStuParentPhone(e.target.value)}
                  placeholder={tr('SĐT phụ huynh', 'Parent phone')}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  data-testid="teacher-create-student-note-input"
                  value={newStuNotes}
                  onChange={(e) => setNewStuNotes(e.target.value)}
                  placeholder={tr('Ghi chú', 'Notes')}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCreateStudentModalOpen(false)}
                    className="min-h-[36px] rounded-xl border border-stone-300 px-3.5 py-1.5 text-xs font-semibold text-stone-700"
                  >
                    {tr('Hủy', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    data-testid="teacher-submit-create-student-btn"
                    disabled={teacherCreateStudentMutation.isPending}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
                  >
                    {teacherCreateStudentMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    <span>{tr('Tạo học viên', 'Create Student')}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal 2: Lazy-Loaded Teacher Request Online Course Access */}
      {courseRequestModalOpen && (
        <div
          data-testid="teacher-request-course-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-xl sm:p-5">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-stone-900">
                  {tr('Đề nghị mở khóa học online', 'Request online course access')}
                </h3>
                <p className="text-[11px] text-stone-500">
                  {tr('Gửi yêu cầu để Quản lý duyệt và cấp quyền khóa học video', 'Submit request for Admin approval')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCourseRequestModalOpen(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createCourseRequestMutation.mutate();
              }}
              className="mt-3.5 space-y-3"
            >
              {courseRequestError && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs font-semibold text-red-900">
                  {courseRequestError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-stone-800">
                  {tr('Chọn học viên *', 'Select student *')}
                </label>
                <div className="mt-1">
                  <SearchableEntityCombobox
                    allowClear
                    value={reqStudentEmail}
                    onChange={(nextVal) => setReqStudentEmail(nextVal)}
                    selectTestId="teacher-request-course-student-select"
                    triggerTestId="teacher-request-course-student-trigger"
                    ariaLabel={tr('Chọn học viên', 'Select student')}
                    placeholder={tr('-- Gõ tên hoặc email học viên --', '-- Type student name or email --')}
                    emptyText={tr('Không tìm thấy học viên phù hợp', 'No matching student')}
                    options={modalStudentsList.map((st) => ({
                      value: st.email,
                      label: `${st.name} (${st.email})`,
                      subLabel: st.email,
                      searchText: `${st.name} ${st.email} ${st.code || ''}`,
                    }))}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-800">
                  {tr('Khóa học video đề xuất mở *', 'Video course *')}
                </label>
                <div className="mt-1">
                  <SearchableEntityCombobox
                    allowClear
                    value={reqCourseId}
                    onChange={(nextVal) => setReqCourseId(nextVal)}
                    selectTestId="teacher-request-course-select"
                    ariaLabel={tr('Khóa học video đề xuất mở', 'Video course')}
                    placeholder={tr('-- Gõ tên khóa học video --', '-- Type video course --')}
                    options={(coursesQuery.data || DEMO_COURSES).map((c) => ({
                      value: c.id,
                      label: translateCourseTitle(c.title, lang),
                      searchText: `${c.id} ${c.title} ${c.shortTitle || ''}`,
                    }))}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-800">
                  {tr('Lý do đề xuất', 'Reason')}
                </label>
                <textarea
                  rows={2}
                  data-testid="teacher-request-course-reason-input"
                  value={reqReason}
                  onChange={(e) => setReqReason(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCourseRequestModalOpen(false)}
                  className="min-h-[36px] rounded-xl border border-stone-300 px-3.5 py-1.5 text-xs font-semibold text-stone-700"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  data-testid="teacher-submit-course-request-btn"
                  disabled={createCourseRequestMutation.isPending}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
                >
                  {createCourseRequestMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  <span>{tr('Gửi đề nghị', 'Submit request')}</span>
                </button>
              </div>
            </form>

            {(courseGrantRequestsQuery.data?.requests || []).length > 0 && (
              <div className="mt-4 border-t border-stone-100 pt-3">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  {tr('Đề nghị đã gửi', 'Submitted Requests')}
                </p>
                <div className="max-h-36 space-y-1.5 overflow-y-auto">
                  {(courseGrantRequestsQuery.data?.requests || []).map((req) => {
                    const reqCourseTitle =
                      (req as unknown as { course_title?: string }).course_title ||
                      req.requested_course_title ||
                      req.requested_course_id;
                    return (
                      <div
                        key={req.id}
                        data-testid={`teacher-course-request-item-${req.id}`}
                        className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[11px]"
                      >
                        <p className="font-bold text-stone-900">
                          <span>{req.student_name} · </span>
                          <span>{translateCourseTitle(reqCourseTitle, lang)}</span>
                        </p>
                        <p className="text-[10px] text-stone-500">
                          {req.status === 'pending'
                            ? tr('Chờ duyệt', 'Pending')
                            : req.status === 'approved'
                            ? tr('Đã duyệt', 'Approved')
                            : req.status === 'rejected'
                            ? tr('Từ chối', 'Rejected')
                            : req.status}{' '}
                          — {req.reason}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
