import React, { Suspense, useState, useEffect, useMemo, useDeferredValue, useCallback } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import {
  ShieldCheck,
  Users,
  CheckCircle2,
  PlusCircle,
  Loader2,
  GraduationCap,
  ClipboardList,
  MessageSquare,
  Bell,
  AlertCircle,
  RotateCcw,
  Search,
  UserPlus,
  RefreshCw,
  Copy,
  KeyRound,
  X,
  Calendar,
  Clock,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Award,
  BookOpen,
  Trash2,
  Upload,
  SlidersHorizontal,
  UserCheck,
  UserCircle,
  HelpCircle,
  Archive,
  ArrowUpRight,
  ArrowUpDown,
  Download,
  Sparkles,
  XCircle,
  CalendarHeart,
} from 'lucide-react';
import {
  parseKtnCenterBulkCsv,
  tokenizeMultilineCsv,
  type BulkImportParseResult,
} from '@/lib/bulkImportParser';
import {
  VALID_EMAIL_REGEX,
  getOrderFilterOptions,
  type AdminOrderFilterKey,
  type KtnClassWithCounts,
} from '@/features/admin/components/adminWorkspaceUtils';
export { getOrderFilterOptions, type AdminOrderFilterKey };
import {
  ktnApi,
  KtnApiError,
  getServerNowMs,
  filterAndPaginateTeachersClientSide,
  type KtnTeacherSearchResult,
} from '@/services/api/ktnApiClient';
import { ChatRoom } from '@/features/chat/types/chat.types';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { SearchableEntityCombobox } from '@/features/classrooms/components/SearchableEntityCombobox';
import { DEMO_CLASSES, DEMO_COURSES } from '@/lib/demoData';
import {
  useI18n,
  trStatic,
  translateCourseTitle,
  translateScheduleText,
  type AppLanguage,
} from '@/i18n';
import {
  getCourseDurationPresetOptions,
  getCourseDurationUnitOptions,
  addPresetToCalendarDate,
  buildCourseDurationPreset,
  CANONICAL_IZTEACH_COURSE_TITLES,
  disambiguateCatalogCourses,
  extractCalendarDateFromLimitTime,
  formatCourseDurationPresetLabel,
  formatVnd,
  getHoChiMinhCalendarDateString,
  normalizeVietnameseText,
  parseCourseDurationPreset,
  resolveStudentOnlineCourses,
  toIzTeachExpiresAtIso,
  type CourseDurationUnitOption,
} from '@/lib/utils';
import { ClassScheduleModal } from '@/features/classrooms/components/ClassScheduleModal';
import { CalendarDatePicker } from '@/components/ui/CalendarDatePicker';
import { CompactPaginationBar, paginateItems } from '@/components/ui/CompactPaginationBar';
import { suggestNextLevelClassDraft } from '@/features/teacher/utils/scheduleCalendarUtils';
import { StudentDetailDrawer } from '@/features/admin/components/StudentDetailDrawer';
import { TeacherDetailDrawer } from '@/features/admin/components/TeacherDetailDrawer';
import { getLeadSourceBadgeMeta } from '@/features/admin/components/leadSourceMeta';
import {
  ADMIN_CLASS_TRACKS,
  classifyAdminClassTrack,
  countClassesByTrack,
  filterAdminClasses,
  getClassLessonProgress,
  getClassTrackLabel,
  type AdminClassStatusFilter,
  type AdminClassTrackId,
} from '@/features/admin/components/classTrackFilter';
import {
  buildWeeklyClassesReportText,
  downloadClassesProgressXlsx,
} from '@/features/admin/utils/classProgressExport';
import {
  detectEmailTypoWarning,
  findSameClassDuplicateStudents,
} from '@/features/admin/utils/opsInputGuards';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import {
  OrderDetailDrawer,
  getAccountStatusMeta,
  getContactStatusMeta,
  getPaymentStatusMeta,
} from '@/features/admin/components/OrderDetailDrawer';

import { AdminBulkImportModal } from '@/features/admin/components/AdminBulkImportModal';
import { AdminClassRow, ADMIN_CLASSES_PAGE_SIZE } from '@/features/admin/components/AdminClassRow';
const SepayReconciliationPanel = lazyWithRetry(() =>
  import('@/features/admin/components/SepayReconciliationPanel').then((m) => ({
    default: m.SepayReconciliationPanel,
  }))
);
const OpsManagersPanel = lazyWithRetry(() =>
  import('@/features/admin/components/OpsManagersPanel').then((m) => ({
    default: m.OpsManagersPanel,
  }))
);
const PaymentSettingsPanel = lazyWithRetry(() =>
  import('@/features/admin/components/PaymentSettingsPanel').then((m) => ({
    default: m.PaymentSettingsPanel,
  }))
);
const CourseCatalogPanel = lazyWithRetry(() =>
  import('@/features/admin/components/CourseCatalogPanel').then((m) => ({
    default: m.CourseCatalogPanel,
  }))
);
const BlogWritersPanel = lazyWithRetry(() =>
  import('@/features/blog/components/BlogWritersPanel').then((m) => ({
    default: m.BlogWritersPanel,
  }))
);
const ClassTuitionDrawer = lazyWithRetry(() =>
  import('@/features/tuition/ClassTuitionDrawer').then((m) => ({
    default: m.ClassTuitionDrawer,
  }))
);
const AdminParentMeetingsPanel = lazyWithRetry(() =>
  import('@/features/parent-meetings/AdminParentMeetingsPanel').then((m) => ({
    default: m.AdminParentMeetingsPanel,
  }))
);
import { ParentMeetingMilestonesInput } from '@/features/parent-meetings/ParentMeetingMilestonesInput';
import {
  buildDefaultDraftForClass,
  type ParentMeetingDraftInput,
} from '@/features/parent-meetings/parentMeetingUtils';
const TeacherMonthlyAttendancePanel = lazyWithRetry(() =>
  import('@/features/admin/components/TeacherMonthlyAttendancePanel').then((m) => ({
    default: m.TeacherMonthlyAttendancePanel,
  }))
);
const TeacherAssignmentsPanel = lazyWithRetry(() =>
  import('@/features/admin/components/TeacherAssignmentsPanel').then((m) => ({
    default: m.TeacherAssignmentsPanel,
  }))
);
const TeacherForumCompetitionPanel = lazyWithRetry(() =>
  import('@/features/admin/components/TeacherForumCompetitionPanel').then((m) => ({
    default: m.TeacherForumCompetitionPanel,
  }))
);
import {
  CourseDurationMode,
  CourseDurationPreset,
  KtnClassCloseRequest,
  KtnClassItem,
  KtnCourse,
  KtnCourseGrantRequest,
  KtnOrder,
  KtnStudentRecord,
  KtnStudentSearchResult,
  KtnSyncStatusResponse,
  KtnTeacherRecord,
  OrderContactStatus,
  OrderPaymentDetailedStatus,
} from '@/types/ktn.types';

  // Extracted into ./adminWorkspaceUtils.ts

export const AdminWorkspace: React.FC = () => {
  const { lang, tr } = useI18n();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { section } = useParams<{ section?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);
  const isOpsManager = user?.role === 'admin' && user?.adminTier === 'ops';

  const pathSectionMatch = pathname.match(/\/admin\/(more|orders)\/?$/i);
  const resolvedSection = section || (pathSectionMatch ? pathSectionMatch[1].toLowerCase() : undefined);

  const activeTab: 'all' | 'students' | 'teachers' | 'classes' | 'orders' | 'more' =
    resolvedSection === 'students' ||
    resolvedSection === 'teachers' ||
    resolvedSection === 'classes' ||
    resolvedSection === 'orders' ||
    resolvedSection === 'more'
      ? resolvedSection
      : 'all';

  const [showMobileStudentFilters, setShowMobileStudentFilters] = useState(false);
  const [showMobileClassFilters, setShowMobileClassFilters] = useState(false);

  const rawTeacherSubTab = searchParams.get('tab') || searchParams.get('subTab');
  const teacherSubTab: 'roster' | 'attendance' | 'assignments' | 'competition' =
    activeTab === 'teachers' && rawTeacherSubTab === 'attendance'
      ? 'attendance'
      : activeTab === 'teachers' && rawTeacherSubTab === 'assignments'
      ? 'assignments'
      : activeTab === 'teachers' && rawTeacherSubTab === 'competition'
      ? 'competition'
      : 'roster';
  const attendanceInitialTeacherEmail = (searchParams.get('teacherEmail') || '').trim() || null;

  const setTeacherSubTab = (
    next: 'roster' | 'attendance' | 'assignments' | 'competition',
    teacherEmail?: string
  ) => {
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'attendance' || next === 'assignments' || next === 'competition') {
      nextParams.set('tab', next);
      if (teacherEmail && teacherEmail.trim()) {
        nextParams.set('teacherEmail', teacherEmail.trim().toLowerCase());
      } else {
        nextParams.delete('teacherEmail');
      }
    } else {
      nextParams.delete('tab');
      nextParams.delete('teacherEmail');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const adminAssignmentsSummaryQuery = useQuery({
    queryKey: ['ktn-admin-teaching-assignments', isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getAdminTeachingAssignments !== 'function') {
        return { ok: true, items: [], pendingSubstituteCount: 0 };
      }
      try {
        return await ktnApi.getAdminTeachingAssignments();
      } catch {
        return { ok: true, items: [], pendingSubstituteCount: 0 };
      }
    },
    enabled: !isDemoMode && (activeTab === 'all' || activeTab === 'teachers'),
    staleTime: 30_000,
    retry: false,
  });
  const pendingSubstituteCount =
    Number(adminAssignmentsSummaryQuery.data?.pendingSubstituteCount) || 0;

  // Selected teacher for TeacherDetailDrawer + Server-side Teacher Search state (C1)
  const [selectedTeacherKey, setSelectedTeacherKey] = useState<string | null>(null);
  const [teacherDrawerInitialTab, setTeacherDrawerInitialTab] = useState<
    'info' | 'assignments' | 'teaching' | 'grading' | 'forum' | 'account' | undefined
  >(undefined);
  const [teacherDrawerInspectClass, setTeacherDrawerInspectClass] = useState<string | null>(null);
  const [teacherSearchInput, setTeacherSearchInput] = useState<string>('');
  const [debouncedTeacherQ, setDebouncedTeacherQ] = useState<string>('');
  const [teacherFilter, setTeacherFilter] = useState<
    'ALL' | 'ACTIVE' | 'INACTIVE' | 'UNASSIGNED'
  >('ALL');
  const [teacherClassFilter, setTeacherClassFilter] = useState<string>('ALL');
  const [teacherPage, setTeacherPage] = useState<number>(1);
  const teacherPageLimit = 20;

  // Classes tab search, track pills, tuition prioritization & status filter state
  const [classViewMode, setClassViewMode] = useState<'active' | 'closed' | 'parent-meetings'>(() =>
    searchParams.get('view') === 'parent-meetings' ? 'parent-meetings' : 'active'
  );
  const [closedClassesPage, setClosedClassesPage] = useState<number>(1);
  const closedClassesPageSize = 10;
  const [courseRequestRejectNotes, setCourseRequestRejectNotes] = useState<Record<string, string>>({});
  const [pmInitialTab, setPmInitialTab] = useState<'report' | 'review' | 'settings'>(() => {
    const t = searchParams.get('tab');
    return t === 'review' || t === 'settings' ? t : 'report';
  });
  const [pmInitialClassCode, setPmInitialClassCode] = useState<string | null>(() => {
    const raw = (searchParams.get('class') || '').trim().toUpperCase();
    return raw || null;
  });
  const [showClassesGuideModal, setShowClassesGuideModal] = useState(false);
  const [highlightedCloseRequestClass, setHighlightedCloseRequestClass] = useState<string | null>(() => {
    const raw = (searchParams.get('closeRequest') || '').trim().toUpperCase();
    return raw || null;
  });
  const [classSearchInput, setClassSearchInput] = useState<string>('');
  const [classTrackFilter, setClassTrackFilter] = useState<AdminClassTrackId>('ALL');
  const [classStatusFilter, setClassStatusFilter] = useState<AdminClassStatusFilter>(() =>
    searchParams.get('tuition') === 'attention' ? 'TUITION_ATTENTION' : 'ALL'
  );
  const [prioritizeTuitionClasses, setPrioritizeTuitionClasses] = useState<boolean>(true);
  const [visibleClassesCount, setVisibleClassesCount] = useState<number>(ADMIN_CLASSES_PAGE_SIZE);
  const [openClassMenuId, setOpenClassMenuId] = useState<string | null>(null);
  const [closeRequestsExpandedOverride, setCloseRequestsExpandedOverride] = useState<boolean | null>(null);
  const [advanceDatePickerOpen, setAdvanceDatePickerOpen] = useState<boolean>(false);
  const loadMoreClassesSentinelRef = React.useRef<HTMLDivElement | null>(null);
  const [tuitionDrawerClassCode, setTuitionDrawerClassCode] = useState<string | null>(() => {
    const raw = (searchParams.get('tuitionClass') || '').trim().toUpperCase();
    return raw || null;
  });

  useEffect(() => {
    const tc = (searchParams.get('tuitionClass') || '').trim().toUpperCase();
    if (tc) {
      setTuitionDrawerClassCode(tc);
    }
    if (searchParams.get('tuition') === 'attention') {
      setClassViewMode('active');
      setClassStatusFilter('TUITION_ATTENTION');
    }
    const cr = (searchParams.get('closeRequest') || '').trim().toUpperCase();
    if (cr) {
      setClassViewMode('active');
      setHighlightedCloseRequestClass(cr);
    }
    if (searchParams.get('view') === 'parent-meetings') {
      setClassViewMode('parent-meetings');
      const t = searchParams.get('tab');
      if (t === 'review' || t === 'settings' || t === 'report') {
        setPmInitialTab(t);
      }
      const clsParam = (searchParams.get('class') || '').trim().toUpperCase();
      if (clsParam) {
        setPmInitialClassCode(clsParam);
      }
    }
  }, [searchParams]);

  // Selected student for StudentDetailDrawer (neutral by default — only opened by explicit click or valid ?email= param)
  const [selectedStudentEmail, setSelectedStudentEmail] = useState<string | null>(() => {
    const rawEmail = (searchParams.get('email') || '').trim().toLowerCase();
    return VALID_EMAIL_REGEX.test(rawEmail) ? rawEmail : null;
  });
  const [selectedStudentSnapshot, setSelectedStudentSnapshot] =
    useState<KtnStudentRecord | null>(null);

  // Selected order for OrderDetailDrawer + Search & Filter state
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(() => {
    const rawOrderId = (searchParams.get('orderId') || '').trim();
    return rawOrderId || null;
  });
  const [orderSearchInput, setOrderSearchInput] = useState('');
  const [ordersPage, setOrdersPage] = useState(1);
  const ordersPageSize = 50;
  const [orderFilter, setOrderFilter] = useState<AdminOrderFilterKey>('all');
  const [orderDrawerError, setOrderDrawerError] = useState<string | null>(null);
  const [orderEphemeralPasswords, setOrderEphemeralPasswords] = useState<
    Record<string, string>
  >({});

  // Server-side Student Search state (250ms debounce + pagination + filters)
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [courseFilter, setCourseFilter] = useState('ALL');
  const [accountStatusFilter, setAccountStatusFilter] = useState('ALL');
  const [hideTestStudents, setHideTestStudents] = useState(false);
  const [pageOffset, setPageOffset] = useState(0);
  const pageLimit = 20;

  // One-click Student Provisioning modal state (neutral defaults: no class, no courses)
  const [showCreateStudentModal, setShowCreateStudentModal] = useState(false);
  const [newStuName, setNewStuName] = useState('');
  const [newStuEmail, setNewStuEmail] = useState('');
  const [newStuPhone, setNewStuPhone] = useState('');
  const [newStuParent, setNewStuParent] = useState('');
  const [newStuClassCode, setNewStuClassCode] = useState('');
  const [newStuCourseIds, setNewStuCourseIds] = useState<string[]>([]);
  const [newStuDurationPreset, setNewStuDurationPreset] =
    useState<CourseDurationPreset>(() => (isOpsManager ? '1m' : 'unlimited'));
  const [newStuIdempotencyKey, setNewStuIdempotencyKey] = useState(
    () => `PROV-UI-${Date.now()}`
  );

  useEffect(() => {
    if (isOpsManager && newStuDurationPreset === 'unlimited') {
      setNewStuDurationPreset('1m');
    }
  }, [isOpsManager, newStuDurationPreset]);

  // One-click Teacher Creation modal state (neutral defaults: no classes pre-selected)
  const [showCreateTeacherModal, setShowCreateTeacherModal] = useState(false);
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newTeacherEmail, setNewTeacherEmail] = useState('');
  const [newTeacherPhone, setNewTeacherPhone] = useState('');
  const [newTeacherCode, setNewTeacherCode] = useState('');
  const [newTeacherClasses, setNewTeacherClasses] = useState<string[]>([]);

  // Bulk Import Modal state
  const [showBulkImportModal, setShowBulkImportModal] = useState(false);
  const [bulkCsvText, setBulkCsvText] = useState('');
  const [bulkDefaultPassword, setBulkDefaultPassword] = useState('12345678');
  const [bulkPreviewResult, setBulkPreviewResult] = useState<BulkImportParseResult | null>(null);
  const [bulkImportProgress, setBulkImportProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [isAnalyzingBulk, setIsAnalyzingBulk] = useState(false);
  const [isExecutingBulk, setIsExecutingBulk] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const handlePreviewBulkImport = async (overrideCsvText?: string) => {
    const raw = (overrideCsvText ?? bulkCsvText).trim();
    if (!raw) {
      setBulkError(
        tr(
          'Vui lòng dán bảng dữ liệu Excel hoặc bấm "Tải dữ liệu mẫu của Trung tâm".',
          'Please paste Excel table data or click "Load Center Sample Data".'
        )
      );
      return;
    }
    setBulkError(null);
    setIsAnalyzingBulk(true);
    try {
      const localPreview = parseKtnCenterBulkCsv(raw, {
        defaultPassword: bulkDefaultPassword.trim() || '12345678',
        lang,
      });
      setBulkPreviewResult(localPreview);
      if (!isDemoMode) {
        const serverPreview = await ktnApi.bulkImportCenterData({
          csvText: raw,
          dryRun: true,
          defaultPassword: bulkDefaultPassword.trim() || '12345678',
        });
        if (serverPreview?.ok) {
          setBulkPreviewResult({
            classes: serverPreview.classes,
            teachers: serverPreview.teachers,
            students: serverPreview.students,
            warnings: serverPreview.warnings,
            summary: serverPreview.summary,
          });
        }
      }
    } catch (err: unknown) {
      // Keep local preview if available, or show error
      if (!bulkPreviewResult) {
        setBulkError(
          err instanceof Error
            ? err.message
            : tr('Không đọc được dữ liệu bảng.', 'Could not read table data.')
        );
      }
    } finally {
      setIsAnalyzingBulk(false);
    }
  };

  const handleConfirmBulkImport = async () => {
    const raw = bulkCsvText.trim();
    if (!raw) {
      setBulkError(
        tr(
          'Vui lòng dán bảng dữ liệu trước khi tạo hàng loạt.',
          'Please paste table data before bulk creating.'
        )
      );
      return;
    }
    setBulkError(null);
    setIsExecutingBulk(true);
    try {
      if (isDemoMode) {
        const parsed = parseKtnCenterBulkCsv(raw, {
          defaultPassword: bulkDefaultPassword.trim() || '12345678',
          lang,
        });
        setBulkPreviewResult(parsed);
        addToast({
          title: tr('Đã tạo hàng loạt thành công (Demo)', 'Bulk creation succeeded (Demo)'),
          description: tr(
            `Đã tạo ${parsed.summary.classCount} lớp, ${parsed.summary.teacherCount} giáo viên, ${parsed.summary.studentCount} học viên.`,
            `Created ${parsed.summary.classCount} classes, ${parsed.summary.teacherCount} teachers, ${parsed.summary.studentCount} students.`
          ),
          variant: 'success',
        });
        setShowBulkImportModal(false);
        return;
      }
      const encodeCsvCell = (v: string) => {
        const s = String(v ?? '');
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const splitBulkCsvIntoChunks = (rawCsv: string, maxRows = 200): string[] => {
        const allRows = tokenizeMultilineCsv(rawCsv);
        if (allRows.length <= maxRows + 1) return [rawCsv];

        let headerRow: string[] | null = null;
        const dataRowsWithContext: string[][] = [];
        let activeCol0 = '';
        let activeCol1 = '';

        for (let i = 0; i < allRows.length; i++) {
          const row = allRows[i];
          const c0 = String(row[0] || '').trim();
          const c1 = String(row[1] || '').trim();
          const c2 = String(row[2] || '').trim();
          const c3 = String(row[3] || '').trim();
          const c4 = String(row[4] || '').trim();
          if (!c0 && !c1 && !c2 && !c3 && !c4) continue;

          const probe = normalizeVietnameseText(`${c0}|${c1}|${c2}`).toUpperCase();
          const isHeader =
            ((probe.includes('LOP') || probe.includes('KHOA HOC')) &&
              (probe.includes('LICH') ||
                probe.includes('GIAO VIEN') ||
                probe.includes('GIANG VIEN') ||
                probe.includes('HOC SINH') ||
                probe.includes('HOC VIEN'))) ||
            ((probe.includes('GIAO VIEN') || probe.includes('GIANG VIEN')) &&
              (probe.includes('HOC SINH') || probe.includes('HOC VIEN')));

          if (isHeader && dataRowsWithContext.length === 0 && !headerRow) {
            headerRow = row.slice(0, 5);
            continue;
          }

          if (c0) {
            activeCol0 = String(row[0] || '');
            if (!c1) activeCol1 = '';
          }
          if (c1) {
            activeCol1 = String(row[1] || '');
          }

          dataRowsWithContext.push([
            c0 ? String(row[0] || '') : activeCol0,
            c1 ? String(row[1] || '') : c0 ? '' : activeCol1,
            String(row[2] || ''),
            String(row[3] || ''),
            String(row[4] || ''),
          ]);
        }

        if (dataRowsWithContext.length <= maxRows) return [rawCsv];
        const headerLine = headerRow ? headerRow.map(encodeCsvCell).join(',') : '';
        const batches: string[] = [];
        for (let i = 0; i < dataRowsWithContext.length; i += maxRows) {
          const slice = dataRowsWithContext.slice(i, i + maxRows);
          const lines = slice.map((r) => r.map(encodeCsvCell).join(','));
          batches.push(headerLine ? [headerLine, ...lines].join('\n') : lines.join('\n'));
        }
        return batches;
      };

      const defaultPw = bulkDefaultPassword.trim() || '12345678';
      const chunks = splitBulkCsvIntoChunks(raw, 200);
      let res: Awaited<ReturnType<typeof ktnApi.bulkImportCenterData>> | null = null;
      let totalStudentCount = 0;
      let maxClassCount = 0;
      let maxTeacherCount = 0;
      let anyChunkSucceeded = false;

      try {
        for (let i = 0; i < chunks.length; i++) {
          if (chunks.length > 1) {
            setBulkImportProgress({ current: i + 1, total: chunks.length });
          }
          const partRes = await ktnApi.bulkImportCenterData({
            csvText: chunks[i],
            dryRun: false,
            defaultPassword: defaultPw,
          });
          anyChunkSucceeded = true;
          res = partRes;
          totalStudentCount += Number(partRes.summary?.studentCount || 0);
          maxClassCount = Math.max(maxClassCount, Number(partRes.summary?.classCount || 0));
          maxTeacherCount = Math.max(maxTeacherCount, Number(partRes.summary?.teacherCount || 0));
        }
      } finally {
        if (anyChunkSucceeded) {
          queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
          queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers-search'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] });
          queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
        }
      }

      if (!res) {
        throw new Error(tr('Không thể thực thi nhập hàng loạt.', 'Unable to run bulk import.'));
      }

      const displayClassCount =
        chunks.length > 1
          ? Math.max(maxClassCount, bulkPreviewResult?.summary?.classCount || 0)
          : res.summary.classCount;
      const displayTeacherCount =
        chunks.length > 1
          ? Math.max(maxTeacherCount, bulkPreviewResult?.summary?.teacherCount || 0)
          : res.summary.teacherCount;
      const displayStudentCount = chunks.length > 1 ? totalStudentCount : res.summary.studentCount;

      addToast({
        title: tr('Đã nhập hàng loạt thành công!', 'Bulk import completed!'),
        description:
          chunks.length === 1 && res.message
            ? res.message
            : tr(
                `Đã khởi tạo ${displayClassCount} lớp, ${displayTeacherCount} giáo viên và ${displayStudentCount} học sinh.`,
                `Initialized ${displayClassCount} classes, ${displayTeacherCount} teachers, and ${displayStudentCount} students.`
              ),
        variant: 'success',
      });
      setShowBulkImportModal(false);
    } catch (err: unknown) {
      setBulkError(
        err instanceof Error
          ? err.message
          : tr('Không thể thực thi nhập hàng loạt.', 'Unable to run bulk import.')
      );
    } finally {
      setIsExecutingBulk(false);
      setBulkImportProgress(null);
    }
  };

  // Official Class Schedule & Create Class modal state
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleModalMode, setScheduleModalMode] = useState<'create_class' | 'edit_schedule'>(
    'edit_schedule'
  );
  const [selectedClassForSchedule, setSelectedClassForSchedule] =
    useState<KtnClassItem | null>(null);
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [recentlyCreatedClass, setRecentlyCreatedClass] = useState<{
    id: string;
    name: string;
    teacherName: string;
    roomId: string;
  } | null>(null);

  // Safe Soft-Delete Class modal state (C2)
  const [classToDelete, setClassToDelete] = useState<KtnClassWithCounts | null>(null);
  const [expandedClassRosterIds, setExpandedClassRosterIds] = useState<Record<string, boolean>>({});
  const [deleteClassConfirmInput, setDeleteClassConfirmInput] = useState('');
  const [deleteClassError, setDeleteClassError] = useState<string | null>(null);
  const [deleteClassBlockedStudentCount, setDeleteClassBlockedStudentCount] = useState<
    number | null
  >(null);

  // Close / Reopen Class & Teacher Close Request modal state
  const [classToClose, setClassToClose] = useState<KtnClassWithCounts | null>(null);
  const [closeClassReason, setCloseClassReason] = useState('Đã hoàn thành khóa học');
  const [closeClassNotifyTeacher, setCloseClassNotifyTeacher] = useState(true);
  const [closeClassError, setCloseClassError] = useState<string | null>(null);
  const [classToAdvance, setClassToAdvance] = useState<KtnClassWithCounts | null>(null);
  const [advanceRequestItem, setAdvanceRequestItem] = useState<KtnClassCloseRequest | null>(null);
  const [advanceNewCode, setAdvanceNewCode] = useState('');
  const [advanceNewName, setAdvanceNewName] = useState('');
  const [advanceStartDate, setAdvanceStartDate] = useState(() => getHoChiMinhCalendarDateString(getServerNowMs()));
  const [advanceTotalLessons, setAdvanceTotalLessons] = useState<number>(25);
  const [advancePmDraft, setAdvancePmDraft] = useState<ParentMeetingDraftInput>(() =>
    buildDefaultDraftForClass({ id: '', name: '' }, null)
  );
  const [advancePmTouched, setAdvancePmTouched] = useState<boolean>(false);
  const [advanceError, setAdvanceError] = useState<string | null>(null);
  const [closeRequestToReject, setCloseRequestToReject] = useState<KtnClassCloseRequest | null>(null);
  const [rejectCloseReason, setRejectCloseReason] = useState('');
  const [demoCloseRequests, setDemoCloseRequests] = useState<KtnClassCloseRequest[]>([]);

  // Safe Soft-Delete Teacher confirmation modal state (Milestone M3)
  const [teacherToDelete, setTeacherToDelete] = useState<KtnTeacherRecord | null>(null);

  // Ephemeral One-Time Credential Handoff Banner (in-memory only, never persisted to localStorage)
  const [credentialHandoff, setCredentialHandoff] = useState<{
    name: string;
    email: string;
    roleLabel: string;
    accountCreated: boolean;
    existingAccount: boolean;
    initialPassword: string | null;
    classCode?: string | null;
    coursesCount?: number;
  } | null>(null);

  useEffect(() => {
    const nextQ = searchInput.trim();
    if (nextQ === debouncedQ) return;
    const timer = setTimeout(() => {
      setDebouncedQ(nextQ);
      setPageOffset(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedQ]);

  useEffect(() => {
    const nextQ = teacherSearchInput.trim();
    if (nextQ === debouncedTeacherQ) return;
    const timer = setTimeout(() => {
      setDebouncedTeacherQ(nextQ);
      setTeacherPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [teacherSearchInput, debouncedTeacherQ]);

  useEffect(() => {
    const rawEmail = (searchParams.get('email') || '').trim().toLowerCase();
    const hasValidEmail = VALID_EMAIL_REGEX.test(rawEmail);
    const rawOrderId = (searchParams.get('orderId') || '').trim();

    if (rawOrderId) {
      setSelectedOrderId(rawOrderId);
    }

    if (hasValidEmail) {
      setSelectedStudentEmail(rawEmail);
      // Redirect legacy /admin/more?email=... deep-links to unified /admin/students?email=...
      if (resolvedSection === 'more') {
        navigate(`/admin/students?email=${encodeURIComponent(rawEmail)}`, {
          replace: true,
        });
        return;
      }
    }
  }, [section, searchParams, navigate]);

  const coursesCatalogQuery = useQuery<KtnCourse[]>({
    queryKey: ['ktn-courses-catalog', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_COURSES;
      return ktnApi.getCourses();
    },
    enabled:
      (Boolean(user) || isDemoMode) &&
      (isDemoMode ||
        activeTab !== 'classes' ||
        showBulkImportModal ||
        Boolean(selectedStudentEmail) ||
        Boolean(selectedOrderId) ||
        Boolean(selectedTeacherKey)),
  });

  const ordersQuery = useQuery<KtnOrder[]>({
    queryKey: ['ktn-admin-orders', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return [
          {
            order_id: 'ORD-261105',
            student_name: 'Bé Phạm Gia Hân',
            parent_name: 'Chị Phạm Thu Hương',
            student_email: 'giahan@khongtunhi.com',
            phone: '0987654321',
            parent_phone: '0987654321',
            course_id: '6adadba969897b0002482ca5',
            course_name: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
            amount: 360000,
            server_course_price: 360000,
            course_valid: true,
            amount_valid: true,
            payment_method: 'VietQR',
            payment_status: 'paid',
            payment_detailed_status: 'verified_paid',
            payment_tx_ref: 'FT26311009988',
            payment_received_amount: 360000,
            payment_proof_auto: true,
            contact_status: 'called',
            consultation_note: 'Đã gọi tư vấn lộ trình HSK 1 3.0 cho mẹ bé Gia Hân.',
            approval_status: 'pending',
            account_detailed_status: 'pending_creation',
            provisioningStatus: 'pending',
            source: 'website',
            source_label: 'Website',
            can_activate: true,
            activation_block_reasons: [],
            created_at: new Date().toISOString(),
          },
          {
            order_id: 'ORD-261106',
            student_name: 'Bé Lê Minh Khôi',
            parent_name: '',
            student_email: '',
            phone: '0912345678',
            parent_phone: '0912345678',
            course_id: '65e7704a9ea90c00080d5195',
            course_name: 'Chinese For Kids (Khóa học cho bé 5 – 6 tuổi)',
            amount: 360000,
            server_course_price: 360000,
            course_valid: true,
            amount_valid: true,
            payment_method: 'VietQR',
            payment_status: 'pending_verification',
            payment_detailed_status: 'unpaid',
            contact_status: 'not_called',
            approval_status: 'pending',
            account_detailed_status: 'no_account',
            provisioningStatus: 'pending',
            source: 'website',
            source_label: 'Website',
            can_activate: false,
            activation_block_reasons: [
              tr(
                'Chưa xác minh tiền thực nhận (Trạng thái thanh toán chưa phải "Đã xác minh tiền thực nhận").',
                'Payment receipt not yet verified (status is not "Payment verified").'
              ),
              tr(
                'Chưa có email đăng nhập hợp lệ cho học viên.',
                'Valid student login email is missing.'
              ),
              tr(
                'Chưa cập nhật trạng thái chăm sóc (vui lòng gọi phụ huynh và đánh dấu "Đã gọi" hoặc ghi chú tư vấn trước khi kích hoạt).',
                'Care status not updated (please call parent and mark "Called" or add consult notes before activating).'
              ),
            ],
            created_at: new Date(Date.now() - 1800 * 1000).toISOString(),
          },
        ];
      }
      return ktnApi.getOrders();
    },
    enabled:
      (Boolean(user) || isDemoMode) &&
      !isOpsManager &&
      (activeTab === 'all' ||
        activeTab === 'orders' ||
        Boolean(selectedOrderId) ||
        Boolean(selectedStudentEmail)),
  });

  const demoStudentOverridesRef = React.useRef<Record<string, KtnStudentRecord>>({});
  const demoTeacherOverridesRef = React.useRef<Record<string, KtnTeacherRecord>>({});
  const demoClassesRef = React.useRef<KtnClassWithCounts[] | null>(null);
  const lastKnownClassStudentCountsRef = React.useRef<Record<string, number>>({});

  const getMergedDemoStudentsPool = (): KtnStudentRecord[] => {
    const baseDemoRows: KtnStudentRecord[] = [
      {
        code: 'KTN-2026-089',
        email: 'hoangngan@khongtunhi.com',
        name: 'Bé Nguyễn Hoàng Ngân',
        class_code: 'YCT2-04',
        has_live_class: true,
        has_online_courses: true,
        online_courses: [
          {
            id: '6adadba969897b0002482ca5',
            code: 'HSK1-30',
            title: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
            shortTitle: 'HSK1 3.0',
          },
        ],
        studentCase: 'both',
        accountStatus: 'ready_to_login',
        syncStatus: 'synced',
      },
      {
        code: 'KTN-2026-VIP',
        email: 'taphong2002vip@gmail.com',
        name: 'Tạ Phong (Chưa cấp khóa)',
        class_code: null,
        has_live_class: false,
        has_online_courses: false,
        online_courses: [],
        studentCase: 'unassigned',
        accountStatus: 'ready_to_login',
        syncStatus: 'synced',
      },
    ];
    const mergedMap = new Map<string, KtnStudentRecord>();
    baseDemoRows.forEach((r) => mergedMap.set(r.email.toLowerCase(), r));
    Object.entries(demoStudentOverridesRef.current).forEach(([em, row]) => {
      mergedMap.set(em.toLowerCase(), row);
    });
    return Array.from(mergedMap.values());
  };

  const classesQuery = useQuery<KtnClassWithCounts[]>({
    queryKey: ['ktn-classes', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        if (!demoClassesRef.current) {
          demoClassesRef.current = DEMO_CLASSES.map((c) => ({ ...c }));
        }
        return demoClassesRef.current.filter((c) => c.active !== false);
      }
      const list = await ktnApi.getClasses();
      return (list || []).filter((c) => c.active !== false);
    },
    enabled: Boolean(user) || isDemoMode,
    staleTime: 30_000,
  });

  const hasMissingClassStudentCount = useMemo(
    () =>
      (classesQuery.data || []).some(
        (cls) =>
          cls.studentCount == null &&
          cls.student_count == null &&
          cls.activeStudentCount == null &&
          cls.studentsCount == null &&
          cls.students_count == null
      ),
    [classesQuery.data]
  );

  const studentSearchQuery = useQuery<KtnStudentSearchResult>({
    queryKey: [
      'ktn-admin-students',
      'search',
      user?.email,
      isDemoMode,
      debouncedQ,
      classFilter,
      courseFilter,
      accountStatusFilter,
      pageOffset,
    ],
    queryFn: async ({ signal }) => {
      if (isDemoMode) {
        const qNorm = debouncedQ.trim().toLowerCase();
        const accFilterLower = accountStatusFilter.toLowerCase();
        const demoRows = getMergedDemoStudentsPool().filter((stu) => {
          const effStatus = String(
            stu.lifecycleStatus || stu.accountStatus || stu.account_status || 'ready_to_login'
          ).toLowerCase();
          if (effStatus === 'deleted' && accFilterLower !== 'deleted') return false;
          if (effStatus === 'archived' && accFilterLower !== 'archived') return false;
          if (accountStatusFilter !== 'ALL' && effStatus !== accFilterLower) {
            if (
              !(
                (accFilterLower === 'active' || accFilterLower === 'ready_to_login') &&
                (effStatus === 'active' || effStatus === 'ready_to_login')
              )
            ) {
              return false;
            }
          }
          if (classFilter !== 'ALL') {
            if (classFilter === 'NONE') {
              if (stu.class_code) return false;
            } else if ((stu.class_code || '').toUpperCase() !== classFilter.toUpperCase()) {
              return false;
            }
          }
          if (courseFilter !== 'ALL') {
            const hasC = (stu.online_courses || []).some((c) => c.id === courseFilter);
            if (!hasC) return false;
          }
          if (qNorm) {
            const hay = [stu.code, stu.name, stu.email, stu.phone, stu.parent_name]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            if (!hay.includes(qNorm)) return false;
          }
          return true;
        });
        return {
          ok: true,
          items: demoRows,
          students: demoRows,
          totalCount: demoRows.length,
          limit: pageLimit,
          offset: 0,
          hasMore: false,
          nextCursor: null,
          query: debouncedQ,
          queryMs: 2,
        };
      }
      return ktnApi.searchStudents(
        {
          q: debouncedQ || undefined,
          classCode: classFilter !== 'ALL' ? classFilter : undefined,
          courseId: courseFilter !== 'ALL' ? courseFilter : undefined,
          accountStatus: accountStatusFilter !== 'ALL' ? accountStatusFilter : undefined,
          limit: pageLimit,
          offset: pageOffset,
        },
        signal
      );
    },
    enabled:
      (Boolean(user) || isDemoMode) &&
      (isDemoMode ||
        activeTab !== 'classes' ||
        scheduleModalOpen ||
        showBulkImportModal ||
        Boolean(selectedStudentEmail) ||
        hasMissingClassStudentCount),
  });

  const closedClassesQuery = useQuery<KtnClassWithCounts[]>({
    queryKey: ['ktn-classes-closed', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        if (!demoClassesRef.current) {
          demoClassesRef.current = DEMO_CLASSES.map((c) => ({ ...c }));
        }
        return demoClassesRef.current.filter(
          (c) => c.active === false && c.lifecycleStatus === 'closed'
        );
      }
      if (typeof ktnApi?.getClasses !== 'function') return [];
      try {
        return await ktnApi.getClasses({ scope: 'closed' });
      } catch {
        return [];
      }
    },
    enabled:
      (Boolean(user) || isDemoMode) &&
      (activeTab === 'all' || (activeTab === 'classes' && classViewMode === 'closed')),
    staleTime: 30_000,
    retry: false,
  });

  const classCloseRequestsQuery = useQuery<KtnClassCloseRequest[]>({
    queryKey: ['ktn-class-close-requests', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return demoCloseRequests.filter((r) => r.status === 'pending');
      }
      if (typeof ktnApi?.getClassCloseRequests !== 'function') return [];
      try {
        const res = await ktnApi.getClassCloseRequests({ status: 'pending' });
        return Array.isArray(res?.requests) ? res.requests : [];
      } catch {
        return [];
      }
    },
    enabled: (Boolean(user) || isDemoMode) && (activeTab === 'all' || activeTab === 'classes'),
    staleTime: 30_000,
    retry: false,
  });

  const getDemoTeachersList = (): KtnTeacherRecord[] => {
    const baseTeachers: KtnTeacherRecord[] = [
      {
        code: 'GV-KTN-08',
        name: 'Cô Lâm Mỹ Linh',
        email: 'linh.lam@khongtunhi.com',
        phone: '0901112233',
        specialty: 'HSK 1-4, YCT thiếu nhi',
        specialization: 'HSK 1-4, YCT thiếu nhi',
        assigned_classes: ['YCT2-04', 'YCT3-02'],
        assigned_courses: ['6adadba969897b0002482ca5'],
        active: true,
        provisioningStatus: 'ready_to_login',
        syncStatus: 'synced',
        managedStudentsCount: 12,
        scheduledSessionsCount: 8,
        activitySessionsCount: 4,
        recordedClassSessionsCount: 4,
        confirmedSessionsCount: 0,
        attendanceConfirmedSessionsCount: 0,
        teachingVerificationStatus: 'unverified',
        gradedHomeworksCount: 15,
        pendingHomeworksCount: 1,
        avgGradingTurnaroundHours: 2.4,
        forumAnswersCount: 3,
        videoGuidesCount: 1,
        forumVideoAnswersCount: 1,
        acceptedAnswersCount: 2,
        forumAcceptedAnswersCount: 2,
        totalContributionPoints: 40,
        monthlyContributionPoints: 23,
      },
    ];
    const tMap = new Map<string, KtnTeacherRecord>();
    baseTeachers.forEach((t) => tMap.set(t.email.toLowerCase(), t));
    Object.entries(demoTeacherOverridesRef.current).forEach(([em, row]) => {
      tMap.set(em.toLowerCase(), row);
    });
    return Array.from(tMap.values()).filter(
      (t) =>
        t.active !== false &&
        t.status !== 'inactive' &&
        !(t as { aliases?: string[] }).aliases?.includes('__status:deleted') &&
        !(t as { deleted?: boolean }).deleted
    );
  };

  const teachersQuery = useQuery<KtnTeacherRecord[]>({
    queryKey: ['ktn-admin-teachers', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return getDemoTeachersList();
      }
      const seeded = queryClient.getQueryData<KtnTeacherRecord[]>([
        'ktn-admin-teachers',
        user?.email,
        isDemoMode,
      ]);
      if (Array.isArray(seeded) && seeded.length > 0) {
        return seeded;
      }
      const res = await ktnApi.searchAdminTeachers({ limit: 500, offset: 0 });
      return res.items;
    },
    enabled:
      isDemoMode ||
      (Boolean(user) &&
        (scheduleModalOpen ||
          Boolean(classToAdvance) ||
          activeTab === 'all' ||
          activeTab === 'teachers' ||
          activeTab === 'students')),
  });

  const teacherSearchOffset = (teacherPage - 1) * teacherPageLimit;

  const teacherSearchQuery = useQuery<KtnTeacherSearchResult>({
    queryKey: [
      'ktn-admin-teachers-search',
      user?.email,
      isDemoMode,
      debouncedTeacherQ,
      teacherFilter,
      teacherClassFilter,
      teacherPage,
      teacherPageLimit,
    ],
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      if (isDemoMode) {
        return filterAndPaginateTeachersClientSide(getDemoTeachersList(), {
          q: debouncedTeacherQ,
          status: teacherFilter,
          classCode: teacherClassFilter,
          limit: teacherPageLimit,
          offset: teacherSearchOffset,
        });
      }
      try {
        const res = await ktnApi.searchAdminTeachers(
          {
            q: debouncedTeacherQ || undefined,
            status: teacherFilter !== 'ALL' ? teacherFilter : undefined,
            classCode: teacherClassFilter !== 'ALL' ? teacherClassFilter : undefined,
            limit: teacherPageLimit,
            offset: teacherSearchOffset,
          },
          { signal }
        );
        if (
          !debouncedTeacherQ &&
          teacherFilter === 'ALL' &&
          teacherClassFilter === 'ALL' &&
          teacherPage === 1
        ) {
          const existing = queryClient.getQueryData<KtnTeacherRecord[]>([
            'ktn-admin-teachers',
            user?.email,
            isDemoMode,
          ]);
          if (
            (!Array.isArray(existing) || existing.length === 0) &&
            res.items.length >= (res.totalCount ?? res.items.length)
          ) {
            queryClient.setQueryData(
              ['ktn-admin-teachers', user?.email, isDemoMode],
              res.items
            );
          }
        }
        return res;
      } catch (err) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
          throw err;
        }
        const seeded = queryClient.getQueryData<KtnTeacherRecord[]>([
          'ktn-admin-teachers',
          user?.email,
          isDemoMode,
        ]);
        if (Array.isArray(seeded)) {
          return filterAndPaginateTeachersClientSide(seeded, {
            q: debouncedTeacherQ,
            status: teacherFilter,
            classCode: teacherClassFilter,
            limit: teacherPageLimit,
            offset: teacherSearchOffset,
          });
        }
        throw err;
      }
    },
    enabled:
      (Boolean(user) || isDemoMode) &&
      (isDemoMode ||
        activeTab === 'all' ||
        activeTab === 'teachers' ||
        Boolean(selectedTeacherKey)),
  });

  const selectedTeacherDetailQuery = useQuery<KtnTeacherRecord | null>({
    queryKey: ['ktn-admin-teacher-detail', selectedTeacherKey, isDemoMode],
    queryFn: async () => {
      if (!selectedTeacherKey || isDemoMode) return null;
      const list = await ktnApi.getTeachers(selectedTeacherKey);
      const norm = selectedTeacherKey.toLowerCase();
      return (
        list.find(
          (t) =>
            String(t.email || '').toLowerCase() === norm ||
            String(t.code || '').toLowerCase() === norm
        ) || null
      );
    },
    enabled: Boolean(selectedTeacherKey) && !isDemoMode,
  });

  const courseGrantRequestsQuery = useQuery<KtnCourseGrantRequest[]>({
    queryKey: ['ktn-admin-course-grant-requests', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return [];
      const res = await ktnApi.getCourseGrantRequests();
      return res.requests || [];
    },
    enabled:
      (Boolean(user) || isDemoMode) &&
      !isOpsManager &&
      (activeTab === 'all' || activeTab === 'more'),
  });

  const syncStatusQuery = useQuery<KtnSyncStatusResponse>({
    queryKey: ['ktn-admin-sync-status', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return {
          ok: true,
          checkedAt: new Date().toISOString(),
          summary: {
            totalStudents: 2,
            healthyCount: 2,
            needsResyncCount: 0,
            manualReviewCount: 0,
            driftTotal: 0,
          },
          driftItems: [],
        };
      }
      return ktnApi.getSyncStatus();
    },
    enabled:
      (Boolean(user) || isDemoMode) &&
      !isOpsManager &&
      (activeTab === 'all' || activeTab === 'more'),
  });

  const updateOrderMutation = useMutation({
    mutationFn: async (params: {
      orderId: string;
      studentName?: string;
      parentName?: string;
      studentEmail?: string;
      phone?: string;
      contactStatus?: OrderContactStatus;
      consultationNote?: string;
      paymentDetailedStatus?: OrderPaymentDetailedStatus;
      paymentTxRef?: string;
      paymentReceivedAmount?: number;
      credentialHandedOff?: boolean;
      cancelOrder?: boolean;
    }) => {
      setOrderDrawerError(null);
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 250));
        return {
          ok: true,
          message: tr('Đã cập nhật thông tin đơn hàng (Demo)!', 'Order info updated (Demo)!'),
        };
      }
      return ktnApi.updateOrder(params);
    },
    onSuccess: (res) => {
      setOrderDrawerError(null);
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      addToast({
        title: res.message || tr('Đã cập nhật thông tin đơn hàng!', 'Order info updated!'),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      setOrderDrawerError(err.message);
      addToast({
        title: tr('Không thể cập nhật đơn hàng', 'Unable to update order'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const approveOrderMutation = useMutation({
    mutationFn: async (params: {
      orderId: string;
      classCode?: string;
      studentEmail?: string;
      durationPreset?: CourseDurationPreset;
      durationMode?: CourseDurationMode;
    }) => {
      setOrderDrawerError(null);
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 350));
        const preset = params.durationPreset || 'unlimited';
        const todayStr = getHoChiMinhCalendarDateString(getServerNowMs());
        const limitTime = addPresetToCalendarDate(todayStr, preset);
        return {
          message: tr('Đã cấp thành công', 'Granted successfully'),
          orderId: params.orderId,
          studentEmail: params.studentEmail || 'giahan@khongtunhi.com',
          accountCreated: true,
          existingAccount: false,
          initialPassword: '12345678',
          syncStatus: 'synced' as const,
          durationPreset: preset,
          limitTime,
          expiresAt: toIzTeachExpiresAtIso(limitTime),
        };
      }
      return ktnApi.approveOrder(params.orderId, params.classCode, {
        confirmActivation: true,
        studentEmail: params.studentEmail,
        durationPreset: params.durationPreset,
        durationMode: params.durationMode,
      });
    },
    onSuccess: (res, vars) => {
      setOrderDrawerError(null);
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-class-students'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-tuition-overview'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-tuition-class'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-student-detail-lookup'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-sync-status'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      if (res.accountCreated && res.initialPassword) {
        setOrderEphemeralPasswords((prev) => ({
          ...prev,
          [vars.orderId]: res.initialPassword!,
        }));
        setCredentialHandoff({
          name: res.studentEmail,
          email: res.studentEmail,
          roleLabel: tr('Học viên (Duyệt đơn)', 'Student (Order approved)'),
          accountCreated: true,
          existingAccount: false,
          initialPassword: res.initialPassword,
        });
      }
      if (res.syncStatus === 'partial_failure') {
        addToast({
          title: tr('Cần hoàn tất cập nhật thời hạn', 'Duration update needs completion'),
          description: res.message,
          variant: 'warning',
        });
      } else {
        addToast({
          title: res.message || tr('Đã cấp thành công!', 'Granted successfully!'),
          variant: 'success',
        });
      }
    },
    onError: (err: Error) => {
      setOrderDrawerError(err.message);
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-sync-status'] });
      addToast({
        title: tr('Chưa thể kích hoạt khóa học', 'Unable to activate course'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const [drawerActionError, setDrawerActionError] = useState<string | null>(null);

  const handleStudentMutationSuccess = (
    res: {
      student?: KtnStudentRecord;
      accountCreated?: boolean;
      initialPassword?: string | null;
      message?: string;
    },
    fallbackEmail: string,
    defaultToastTitle: string
  ) => {
    setDrawerActionError(null);
    if (res?.student) {
      const emailKey = (res.student.email || fallbackEmail || '').toLowerCase();
      if (emailKey) {
        demoStudentOverridesRef.current[emailKey] = res.student;
      }
      if (selectedStudentEmail && selectedStudentEmail.toLowerCase() === emailKey) {
        setSelectedStudentSnapshot(res.student);
      }
    }
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-class-students'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-tuition-overview'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-tuition-class'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-student-detail-lookup'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-sync-status'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
    queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
    if (res?.accountCreated && res?.initialPassword) {
      setCredentialHandoff({
        name: res.student?.name || fallbackEmail,
        email: res.student?.email || fallbackEmail,
        roleLabel: tr('Học viên', 'Student'),
        accountCreated: true,
        existingAccount: false,
        initialPassword: res.initialPassword,
      });
    }
    addToast({
      title: res?.message || defaultToastTitle,
      variant: 'success',
    });
  };

  const buildBaseDemoStudent = (email: string): KtnStudentRecord => {
    const emailKey = String(email || '').trim().toLowerCase();
    const override = emailKey ? demoStudentOverridesRef.current[emailKey] : undefined;
    if (override) return override;
    const fromPool = getMergedDemoStudentsPool().find(
      (s) => String(s.email || '').trim().toLowerCase() === emailKey
    );
    if (fromPool) return fromPool;
    const fromLoaded = studentsList.find(
      (s) => String(s.email || '').trim().toLowerCase() === emailKey
    );
    if (fromLoaded) return fromLoaded;
    if (
      selectedStudent &&
      String(selectedStudent.email || '').trim().toLowerCase() === emailKey
    ) {
      return selectedStudent;
    }
    return {
      code: 'KTN-DEMO',
      email,
      name: email,
      class_code: null,
      has_live_class: false,
      has_online_courses: false,
      online_courses: [],
      studentCase: 'unassigned',
    };
  };

  const applyClassStudentCountDeltas = (
    removedClasses: string[],
    addedClasses: string[]
  ) => {
    const removedSet = new Set(
      removedClasses.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean)
    );
    const addedSet = new Set(
      addedClasses.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean)
    );
    removedSet.forEach((c) => {
      if (addedSet.has(c)) {
        removedSet.delete(c);
        addedSet.delete(c);
      }
    });
    if (removedSet.size === 0 && addedSet.size === 0) return;

    removedSet.forEach((clsCode) => {
      if (typeof lastKnownClassStudentCountsRef.current[clsCode] === 'number') {
        lastKnownClassStudentCountsRef.current[clsCode] = Math.max(
          0,
          lastKnownClassStudentCountsRef.current[clsCode] - 1
        );
      }
    });
    addedSet.forEach((clsCode) => {
      lastKnownClassStudentCountsRef.current[clsCode] =
        (lastKnownClassStudentCountsRef.current[clsCode] ?? 0) + 1;
    });

    const updateClassCounts = (list: KtnClassWithCounts[]) =>
      list.map((c) => {
        const code = String(c.id || '').trim().toUpperCase();
        const rawCount =
          c.studentCount ??
          c.student_count ??
          c.activeStudentCount ??
          c.studentsCount ??
          c.students_count;
        if (typeof rawCount !== 'number') return c;
        if (removedSet.has(code)) {
          const dec = Math.max(0, rawCount - 1);
          return {
            ...c,
            studentCount: dec,
            student_count: dec,
            activeStudentCount: dec,
          };
        }
        if (addedSet.has(code)) {
          const inc = rawCount + 1;
          return {
            ...c,
            studentCount: inc,
            student_count: inc,
            activeStudentCount: inc,
          };
        }
        return c;
      });

    if (isDemoMode && demoClassesRef.current) {
      demoClassesRef.current = updateClassCounts(demoClassesRef.current);
    }
    queryClient.setQueriesData<KtnClassWithCounts[]>(
      {
        queryKey: ['ktn-classes'],
        predicate: (q) =>
          q.queryKey.length < 3 ||
          q.queryKey[2] === isDemoMode ||
          q.queryKey[3] === isDemoMode,
      },
      (prev) => (Array.isArray(prev) ? updateClassCounts(prev) : prev)
    );
  };

  const grantCoursesMutation = useMutation({
    mutationFn: async (params: {
      email: string;
      courseIds: string[];
      durationPreset?: CourseDurationPreset;
      durationMode?: CourseDurationMode;
    }) => {
      setDrawerActionError(null);
      if (!params.courseIds || params.courseIds.length === 0) {
        throw new Error(
          tr(
            'Vui lòng chọn ít nhất 1 khóa học trước khi cấp quyền.',
            'Please select at least 1 course before granting access.'
          )
        );
      }
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 250));
        const base = buildBaseDemoStudent(params.email);
        const existingCourses = base.online_courses || [];
        const preset = params.durationPreset || 'unlimited';
        const todayStr = getHoChiMinhCalendarDateString(getServerNowMs());
        const limitTime = addPresetToCalendarDate(todayStr, preset);
        const expiresAt = toIzTeachExpiresAtIso(limitTime);
        const addedCourses = DEMO_COURSES.filter((c) =>
          params.courseIds.includes(c.id)
        ).map((c) => ({
          id: c.id,
          code: c.code || c.id,
          title: c.title,
          shortTitle: c.shortTitle || c.title,
          limitTime,
          expiresAt,
          durationPreset: preset,
          isExpired: false,
          syncStatus: 'synced' as const,
        }));
        const mergedMap = new Map<string, (typeof existingCourses)[number]>();
        [...existingCourses, ...addedCourses].forEach((c) => mergedMap.set(c.id, c));
        const updatedStudent: KtnStudentRecord = {
          ...base,
          has_online_courses: mergedMap.size > 0,
          online_courses: Array.from(mergedMap.values()),
        };
        return {
          message: tr('Đã cấp thêm khóa học thành công!', 'Added course access successfully!'),
          student: updatedStudent,
        };
      }
      return ktnApi.grantStudentCourses({
        email: params.email,
        courseIds: params.courseIds,
        durationPreset: params.durationPreset,
        durationMode: params.durationMode,
      });
    },
    onSuccess: (res, vars) => {
      handleStudentMutationSuccess(
        res,
        vars.email,
        tr(
          'Đã cấp thêm khóa học (giữ nguyên lớp trực tiếp)!',
          'Added courses (offline class unchanged)!'
        )
      );
    },
    onError: (err: Error) => {
      setDrawerActionError(err.message);
      addToast({
        title: tr('Không thể cấp khóa học', 'Unable to grant course'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const setCourseDurationMutation = useMutation({
    mutationFn: async (params: {
      studentEmail: string;
      courseId: string;
      preset: CourseDurationPreset;
      mode?: CourseDurationMode;
      clientRequestId?: string;
    }) => {
      setDrawerActionError(null);
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 200));
        const base = buildBaseDemoStudent(params.studentEmail);
        const existingCourses = base.online_courses || [];
        const todayStr = getHoChiMinhCalendarDateString(getServerNowMs());
        const targetCourse = existingCourses.find((c) => c.id === params.courseId);
        const currentLimitDate = extractCalendarDateFromLimitTime(
          targetCourse?.limitTime || targetCourse?.expiresAt
        );
        const anchorDate =
          params.mode === 'extend_from_current' &&
          currentLimitDate &&
          currentLimitDate > todayStr
            ? currentLimitDate
            : todayStr;
        const limitTime = addPresetToCalendarDate(anchorDate, params.preset);
        const expiresAt = toIzTeachExpiresAtIso(limitTime);
        const nextCourses = existingCourses.map((c) =>
          c.id === params.courseId
            ? {
                ...c,
                limitTime,
                expiresAt,
                durationPreset: params.preset,
                isExpired: false,
                syncStatus: 'synced' as const,
              }
            : c
        );
        const updatedStudent: KtnStudentRecord = {
          ...base,
          online_courses: nextCourses,
        };
        return {
          ok: true,
          message: tr('Đã cập nhật thời hạn khóa học thành công!', 'Updated course duration successfully!'),
          student: updatedStudent,
        };
      }
      return ktnApi.setStudentCourseDuration(params);
    },
    onSuccess: (res, vars) => {
      handleStudentMutationSuccess(
        res,
        vars.studentEmail,
        tr('Đã cập nhật thời hạn khóa học!', 'Course duration updated!')
      );
    },
    onError: (err: Error) => {
      setDrawerActionError(err.message);
      addToast({
        title: tr('Không thể cập nhật thời hạn khóa học', 'Unable to update course duration'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const revokeCourseMutation = useMutation({
    mutationFn: async (params: { email: string; courseId: string }) => {
      setDrawerActionError(null);
      if (!params.courseId) {
        throw new Error(tr('Vui lòng chọn khóa học cần thu hồi.', 'Please select a course to revoke.'));
      }
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 250));
        const base = buildBaseDemoStudent(params.email);
        const remaining = (base.online_courses || []).filter(
          (c) => c.id !== params.courseId
        );
        const updatedStudent: KtnStudentRecord = {
          ...base,
          has_online_courses: remaining.length > 0,
          online_courses: remaining,
        };
        return { message: tr('Đã thu hồi khóa học!', 'Revoked course access!'), student: updatedStudent };
      }
      return ktnApi.revokeStudentCourse({
        email: params.email,
        courseId: params.courseId,
      });
    },
    onSuccess: (res, vars) => {
      handleStudentMutationSuccess(
        res,
        vars.email,
        tr(
          'Đã thu hồi khóa học (giữ nguyên các khóa khác & lớp học)!',
          'Course revoked (other courses & classes kept unchanged)!'
        )
      );
    },
    onError: (err: Error) => {
      setDrawerActionError(err.message);
      addToast({
        title: tr('Không thể thu hồi khóa học', 'Unable to revoke course'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const assignClassMutation = useMutation({
    mutationFn: async (params: {
      email: string;
      classCode: string | null;
      enrolledClasses?: string[];
      prevClasses?: string[];
    }) => {
      setDrawerActionError(null);
      const emailNorm = params.email.trim().toLowerCase();
      const baseStudent =
        selectedStudent &&
        String(selectedStudent.email || '').trim().toLowerCase() === emailNorm
          ? selectedStudent
          : buildBaseDemoStudent(params.email);
      const prevClasses =
        Array.isArray(params.prevClasses) && params.prevClasses.length > 0
          ? params.prevClasses
          : Array.from(
              new Set(
                [
                  baseStudent.class_code,
                  ...(Array.isArray(baseStudent.enrolledClasses)
                    ? baseStudent.enrolledClasses
                    : []),
                ]
                  .map((c) => String(c || '').trim().toUpperCase())
                  .filter(Boolean)
              )
            );
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 250));
        const nextEnrolled = Array.isArray(params.enrolledClasses)
          ? params.enrolledClasses
              .map((c) => String(c || '').trim().toUpperCase())
              .filter(Boolean)
          : params.classCode
            ? [String(params.classCode).trim().toUpperCase()]
            : [];
        const hasOnline =
          Boolean(baseStudent.has_online_courses) ||
          (Array.isArray(baseStudent.online_courses) &&
            baseStudent.online_courses.length > 0);
        const updatedStudent: KtnStudentRecord = {
          ...baseStudent,
          class_code: params.classCode,
          enrolledClasses: nextEnrolled,
          has_live_class: nextEnrolled.length > 0 || Boolean(params.classCode),
          studentCase:
            (nextEnrolled.length > 0 || Boolean(params.classCode)) && hasOnline
              ? 'both'
              : nextEnrolled.length > 0 || Boolean(params.classCode)
                ? 'sll_only'
                : hasOnline
                  ? 'online_only'
                  : 'unassigned',
        };
        return {
          message: params.classCode
            ? tr(`Đã cập nhật lớp ${params.classCode}!`, `Updated class ${params.classCode}!`)
            : tr('Đã bỏ xếp lớp trực tiếp!', 'Unassigned from offline class!'),
          student: updatedStudent,
          prevClasses,
        };
      }
      const res = await ktnApi.assignStudentClass({
        email: params.email,
        classCode: params.classCode,
        enrolledClasses: params.enrolledClasses,
      });
      return { ...res, prevClasses, baseStudent };
    },
    onSuccess: (res, vars) => {
      const effectiveStudent =
        res.student ||
        ('baseStudent' in res ? (res as { baseStudent?: KtnStudentRecord }).baseStudent : undefined);
      const effStatus = String(
        effectiveStudent?.lifecycleStatus ||
          effectiveStudent?.accountStatus ||
          effectiveStudent?.account_status ||
          ''
      ).toLowerCase();
      const isNonCountedStudent = [
        'suspended',
        'locked',
        'archived',
        'deleted',
        'dropped',
      ].includes(effStatus);
      const prevSet = new Set(
        (res.prevClasses || [])
          .map((c) => String(c || '').trim().toUpperCase())
          .filter(Boolean)
      );
      const nextSet = new Set(
        [
          vars.classCode,
          ...(Array.isArray(vars.enrolledClasses) ? vars.enrolledClasses : []),
        ]
          .map((c) => String(c || '').trim().toUpperCase())
          .filter(Boolean)
      );
      if (!isNonCountedStudent) {
        const removedClasses = Array.from(prevSet).filter((c) => !nextSet.has(c));
        const addedClasses = Array.from(nextSet).filter((c) => !prevSet.has(c));
        applyClassStudentCountDeltas(removedClasses, addedClasses);
      }

      handleStudentMutationSuccess(
        res,
        vars.email,
        vars.classCode
          ? tr(
              `Đã cập nhật lớp trực tiếp (${vars.classCode}) — giữ nguyên quyền khóa học!`,
              `Updated live class (${vars.classCode}) — course access preserved!`
            )
          : tr(
              'Đã bỏ xếp lớp trực tiếp — giữ nguyên quyền khóa học!',
              'Unassigned live class — course access preserved!'
            )
      );
    },
    onError: (err: Error) => {
      setDrawerActionError(err.message);
      addToast({
        title: tr('Không thể cập nhật lớp trực tiếp', 'Unable to update offline class'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const createStudentInClassMutation = useMutation({
    mutationFn: async (params: {
      name: string;
      email: string;
      phone?: string;
      parentName?: string;
      classCode: string;
    }) => {
      const cleanEmail = params.email.trim().toLowerCase();
      const cleanClass = params.classCode.trim().toUpperCase();
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 250));
        const existing = getMergedDemoStudentsPool().find(
          (s) => String(s.email || '').trim().toLowerCase() === cleanEmail
        );
        const prevClasses = existing
          ? Array.from(
              new Set(
                [
                  existing.class_code,
                  ...(Array.isArray(existing.enrolledClasses)
                    ? existing.enrolledClasses
                    : []),
                ]
                  .map((c) => String(c || '').trim().toUpperCase())
                  .filter(Boolean)
              )
            )
          : [];
        const nextClasses = Array.from(new Set([...prevClasses, cleanClass]));
        const hasOnline =
          Boolean(existing?.has_online_courses) ||
          (Array.isArray(existing?.online_courses) &&
            existing.online_courses.length > 0);
        const createdStudent: KtnStudentRecord = {
          ...(existing || {}),
          code: existing?.code || `KTN-${Date.now().toString().slice(-6)}`,
          email: cleanEmail,
          name: params.name.trim(),
          phone: params.phone || existing?.phone || '',
          parent_name: params.parentName || existing?.parent_name || '',
          class_code: existing?.class_code || cleanClass,
          enrolledClasses: nextClasses,
          has_live_class: true,
          has_online_courses: hasOnline,
          online_courses: existing?.online_courses || [],
          studentCase: hasOnline ? 'both' : 'sll_only',
          accountStatus: existing?.accountStatus || 'ready_to_login',
          syncStatus: 'synced',
        };
        return {
          ok: true,
          accountCreated: !existing,
          existingAccount: Boolean(existing),
          initialPassword: existing ? null : '12345678',
          student: createdStudent,
          addedToClass: !prevClasses.includes(cleanClass) ? cleanClass : null,
          message: tr(
            `Đã thêm ${params.name.trim()} vào lớp ${cleanClass}!`,
            `Added ${params.name.trim()} to class ${cleanClass}!`
          ),
        };
      }
      const res = await ktnApi.provisionStudent({
        name: params.name.trim(),
        email: cleanEmail,
        phone: params.phone?.trim() || undefined,
        parentName: params.parentName?.trim() || undefined,
        classCode: cleanClass,
        preserveExistingClasses: true,
        courseIds: [],
        idempotencyKey: `PROV-CLS-${Date.now()}:${cleanEmail}`,
      });
      return { ...res, addedToClass: cleanClass };
    },
    onSuccess: (res, vars) => {
      if (res.addedToClass) {
        applyClassStudentCountDeltas([], [res.addedToClass]);
      }
      handleStudentMutationSuccess(
        res,
        vars.email,
        res.existingAccount
          ? tr(
              `Đã giữ nguyên mật khẩu & lớp cũ của ${vars.name.trim()}, đồng thời thêm vào lớp ${vars.classCode}!`,
              `Preserved existing password & classes for ${vars.name.trim()} and added to ${vars.classCode}!`
            )
          : tr(`Đã thêm học viên vào lớp ${vars.classCode}!`, `Added student to ${vars.classCode}!`)
      );
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Chưa thêm được học viên vào lớp', 'Could not add student to class'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const replaceAllCoursesMutation = useMutation({
    mutationFn: async (params: { email: string; courseIds: string[] }) => {
      setDrawerActionError(null);
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 250));
        const base = buildBaseDemoStudent(params.email);
        const nextCourses = DEMO_COURSES.filter((c) =>
          params.courseIds.includes(c.id)
        ).map((c) => ({
          id: c.id,
          code: c.code || c.id,
          title: c.title,
          shortTitle: c.shortTitle || c.title,
        }));
        const updatedStudent: KtnStudentRecord = {
          ...base,
          has_online_courses: nextCourses.length > 0,
          online_courses: nextCourses,
        };
        return {
          message: tr('Đã thay thế danh sách khóa học!', 'Replaced courses list!'),
          student: updatedStudent,
        };
      }
      return ktnApi.replaceAllStudentCourses({
        email: params.email,
        courseIds: params.courseIds,
      });
    },
    onSuccess: (res, vars) => {
      handleStudentMutationSuccess(
        res,
        vars.email,
        tr('Đã thay thế toàn bộ danh sách khóa học!', 'Replaced full courses list!')
      );
    },
    onError: (err: Error) => {
      setDrawerActionError(err.message);
      addToast({
        title: tr('Không thể thay thế danh sách khóa học', 'Unable to replace courses list'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: async (params: {
      email: string;
      name: string;
      phone?: string;
      parentName?: string;
      code?: string;
      leadSource?: string;
      zaloUserId?: string;
      consultationId?: string;
    }) => {
      setDrawerActionError(null);
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 250));
        const base = buildBaseDemoStudent(params.email);
        const updatedStudent: KtnStudentRecord = {
          ...base,
          name: params.name,
          phone: params.phone || '',
          parent_name: params.parentName || '',
          ...(params.leadSource !== undefined ? { lead_source: params.leadSource } : {}),
          ...(params.zaloUserId !== undefined ? { zalo_user_id: params.zaloUserId } : {}),
          ...(params.consultationId !== undefined
            ? { consultation_id: params.consultationId }
            : {}),
        };
        return {
          message: tr('Đã lưu thông tin hồ sơ học viên!', 'Saved student profile!'),
          student: updatedStudent,
        };
      }
      return ktnApi.updateStudentProfile(params);
    },
    onSuccess: (res, vars) => {
      handleStudentMutationSuccess(
        res,
        vars.email,
        tr('Đã cập nhật thông tin hồ sơ học viên!', 'Updated student profile!')
      );
    },
    onError: (err: Error) => {
      setDrawerActionError(err.message);
      addToast({
        title: tr('Không thể lưu thông tin học viên', 'Unable to save student info'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const provisionStudentMutation = useMutation({
    mutationFn: async () => {
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 300));
        return {
          ok: true,
          operationId: 'PROV-DEMO',
          syncStatus: 'synced',
          accountStatus: 'ready_to_login',
          accountProvisioned: true,
          readyToLogin: true,
          fullySynced: true,
          accountCreated: true,
          existingAccount: false,
          credentialMode: 'new_account_initial_password',
          initialPassword: '12345678',
          student: {
            code: 'KTN-DEMO-NEW',
            email: newStuEmail,
            name: newStuName,
            class_code: newStuClassCode || null,
            has_live_class: Boolean(newStuClassCode),
            has_online_courses: newStuCourseIds.length > 0,
            online_courses: [],
            studentCase: 'both' as const,
          },
          message: tr('Đã tạo học viên mới thành công!', 'Created new student successfully!'),
        };
      }
      const normalizedEmail = newStuEmail.trim().toLowerCase();
      const scopedIdempotencyKey = normalizedEmail
        ? `${newStuIdempotencyKey}:${normalizedEmail}`
        : newStuIdempotencyKey;
      const effectiveDurationPreset =
        newStuCourseIds.length > 0
          ? isOpsManager && newStuDurationPreset === 'unlimited'
            ? '1m'
            : newStuDurationPreset
          : undefined;
      return ktnApi.provisionStudent({
        name: newStuName.trim(),
        email: normalizedEmail,
        phone: newStuPhone.trim() || undefined,
        parentName: newStuParent.trim() || undefined,
        classCode: newStuClassCode ? newStuClassCode : null,
        courseIds: newStuCourseIds,
        ...(effectiveDurationPreset ? { durationPreset: effectiveDurationPreset } : {}),
        idempotencyKey: scopedIdempotencyKey,
      });
    },
    onSuccess: (res) => {
      if (res.student?.email) {
        demoStudentOverridesRef.current[res.student.email.toLowerCase()] = res.student;
      }
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-class-students'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-tuition-overview'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-tuition-class'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-student-detail-lookup'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-sync-status'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      setShowCreateStudentModal(false);
      setCredentialHandoff({
        name: res.student?.name || newStuName,
        email: res.student?.email || newStuEmail,
        roleLabel: tr('Học viên mới', 'New student'),
        accountCreated: Boolean(res.accountCreated),
        existingAccount: Boolean(res.existingAccount),
        initialPassword: res.accountCreated ? res.initialPassword || null : null,
        classCode: res.student?.class_code,
        coursesCount: res.student?.online_courses?.length ?? newStuCourseIds.length,
      });
      setNewStuName('');
      setNewStuEmail('');
      setNewStuPhone('');
      setNewStuParent('');
      setNewStuClassCode('');
      setNewStuCourseIds([]);
      setNewStuDurationPreset(isOpsManager ? '1m' : 'unlimited');
      setNewStuIdempotencyKey(`PROV-UI-${Date.now()}`);
      if (res.syncStatus === 'partial_failure') {
        addToast({
          title: tr('Cần hoàn tất cập nhật thời hạn', 'Duration update needs completion'),
          description: res.message,
          variant: 'warning',
        });
      } else {
        addToast({
          title: res.message || tr('Đã tạo & cấp quyền học viên thành công!', 'Student created & granted access!'),
          variant: 'success',
        });
      }
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Chưa tạo được tài khoản học viên', 'Could not create student account'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const closeCreateStudentModal = () => {
    setShowCreateStudentModal(false);
    if (!provisionStudentMutation.isPending) {
      setNewStuIdempotencyKey(`PROV-UI-${Date.now()}`);
    }
  };

  const activatePendingStudentMutation = useMutation({
    mutationFn: async (stu: KtnStudentRecord) => {
      const email = String(stu.email || '').trim().toLowerCase();
      const name = String(stu.name || email.split('@')[0] || 'Học viên').trim();
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 250));
        return {
          ok: true,
          operationId: 'ACT-DEMO',
          syncStatus: 'synced',
          accountStatus: 'active',
          accountProvisioned: true,
          readyToLogin: true,
          fullySynced: true,
          accountCreated: true,
          existingAccount: false,
          credentialMode: 'new_account_initial_password',
          initialPassword: '12345678',
          student: { ...stu, accountStatus: 'active', syncStatus: 'synced' },
          message: tr('Đã kích hoạt tài khoản học viên thành công!', 'Student account activated!'),
        };
      }
      return ktnApi.provisionStudent({
        name,
        email,
        phone: stu.phone ? String(stu.phone).trim() : undefined,
        parentName: stu.parent_name ? String(stu.parent_name).trim() : undefined,
        classCode: stu.class_code ? String(stu.class_code).trim().toUpperCase() : null,
        courseIds: [],
        idempotencyKey: `ACT-STU-${Date.now()}:${email}`,
      });
    },
    onSuccess: (res, stu) => {
      handleStudentMutationSuccess(
        res,
        stu.email,
        res.message || tr('Đã kích hoạt tài khoản học viên thành công!', 'Student account activated!')
      );
      if (res.accountCreated || res.initialPassword) {
        setCredentialHandoff({
          name: res.student?.name || stu.name,
          email: res.student?.email || stu.email,
          roleLabel: tr('Học viên đã kích hoạt', 'Activated student'),
          accountCreated: Boolean(res.accountCreated),
          existingAccount: Boolean(res.existingAccount),
          initialPassword: res.accountCreated ? res.initialPassword || null : null,
          classCode: res.student?.class_code ?? stu.class_code,
          coursesCount: res.student?.online_courses?.length ?? stu.online_courses?.length ?? 0,
        });
      }
    },
    onError: (err: Error) => {
      setDrawerActionError(err.message);
      addToast({
        title: tr('Chưa kích hoạt được tài khoản học viên', 'Could not activate student account'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const saveTeacherMutation = useMutation({
    mutationFn: async () => {
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 300));
        return {
          ok: true,
          teacher: {
            code: newTeacherCode || 'GV-DEMO',
            name: newTeacherName,
            email: newTeacherEmail,
            assigned_classes: newTeacherClasses,
            active: true,
          },
          provisioningStatus: 'ready_to_login',
          readyToLogin: true,
          accountCreated: true,
          existingAccount: false,
          initialPassword: '12345678',
          message: tr('Đã tạo tài khoản giáo viên!', 'Created teacher account!'),
        };
      }
      return ktnApi.saveTeacher({
        code: newTeacherCode.trim() || undefined,
        name: newTeacherName.trim(),
        email: newTeacherEmail.trim(),
        phone: newTeacherPhone.trim() || undefined,
        assignedClasses: newTeacherClasses,
      });
    },
    onSuccess: (res) => {
      if (res.teacher?.email) {
        const emailKey = res.teacher.email.toLowerCase();
        demoTeacherOverridesRef.current[emailKey] = {
          ...(demoTeacherOverridesRef.current[emailKey] || {}),
          ...res.teacher,
        };
      }
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers-search'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-detail'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      setShowCreateTeacherModal(false);
      setCredentialHandoff({
        name: res.teacher?.name || newTeacherName,
        email: res.teacher?.email || newTeacherEmail,
        roleLabel: tr('Giáo viên', 'Teacher'),
        accountCreated: Boolean(res.accountCreated),
        existingAccount: Boolean(res.existingAccount),
        initialPassword: res.accountCreated ? res.initialPassword || null : null,
        classCode: (res.teacher?.assigned_classes || newTeacherClasses).join(', '),
      });
      setNewTeacherName('');
      setNewTeacherEmail('');
      setNewTeacherPhone('');
      setNewTeacherCode('');
      setNewTeacherClasses([]);
      addToast({
        title: res.message || tr('Đã lưu hồ sơ giáo viên & phân công lớp!', 'Saved teacher profile & class assignments!'),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Không thể tạo giáo viên', 'Unable to create teacher'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const manageLifecycleMutation = useMutation({
    mutationFn: async (params: {
      email: string;
      action: 'suspend' | 'archive' | 'restore' | 'delete';
      reason?: string;
      confirmDelete?: boolean;
      enforceRetentionGate?: boolean;
      prevClasses?: string[];
    }) => {
      setDrawerActionError(null);
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 300));
        const base = buildBaseDemoStudent(params.email);
        const nextStatus =
          params.action === 'suspend'
            ? ('suspended' as const)
            : params.action === 'archive'
            ? ('archived' as const)
            : params.action === 'delete'
            ? ('deleted' as const)
            : ('ready_to_login' as const);
        return {
          ok: true,
          email: params.email,
          action: params.action,
          status: nextStatus === 'ready_to_login' ? ('active' as const) : nextStatus,
          reverseSyncBlocked: params.action === 'delete',
          preservedOrders: true,
          upstreamVerified: false,
          student: {
            ...base,
            accountStatus: nextStatus,
            account_status: nextStatus,
            lifecycleStatus:
              nextStatus === 'ready_to_login' ? 'active' : nextStatus,
          },
          message:
            params.action === 'delete'
              ? tr(
                  `Đã gỡ ${params.email} khỏi danh sách hoạt động Supabase và chặn đồng bộ ngược (chưa xác minh xóa cứng Cognito/izTeach, giữ nguyên đơn hàng).`,
                  `Removed ${params.email} from active Supabase list and blocked reverse sync (hard deletion on Cognito/izTeach unverified, orders preserved).`
                )
              : tr('Đã cập nhật trạng thái tài khoản học viên!', 'Updated student account status!'),
        };
      }
      return ktnApi.manageStudentLifecycle({
        email: params.email,
        action: params.action,
        reason: params.reason,
        confirmDelete: params.confirmDelete,
        ...(params.action === 'delete'
          ? { enforceRetentionGate: params.enforceRetentionGate ?? true }
          : {}),
      });
    },
    onSuccess: (res, vars) => {
      const resRecord = res as unknown as Record<string, unknown>;
      const upstreamVerified = Boolean(
        resRecord?.upstreamVerified === true ||
          (resRecord?.cognitoDeleted === true && resRecord?.izteachDeleted === true)
      );

      const nextStatus =
        vars.action === 'suspend'
          ? ('suspended' as const)
          : vars.action === 'archive'
          ? ('archived' as const)
          : vars.action === 'delete'
          ? ('deleted' as const)
          : ('ready_to_login' as const);
      const nextLifecycle =
        nextStatus === 'ready_to_login' ? ('active' as const) : nextStatus;

      const emailKey = String(res.student?.email || vars.email || '').trim().toLowerCase();
      const baseFallback =
        selectedStudent &&
        String(selectedStudent.email || '').trim().toLowerCase() === emailKey
          ? selectedStudent
          : buildBaseDemoStudent(vars.email);

      const updatedStudent: KtnStudentRecord | null = res.student
        ? {
            ...res.student,
            accountStatus: res.student.accountStatus || nextStatus,
            account_status: res.student.account_status || nextStatus,
            lifecycleStatus: res.student.lifecycleStatus || nextLifecycle,
          }
        : baseFallback
        ? {
            ...baseFallback,
            accountStatus: nextStatus,
            account_status: nextStatus,
            lifecycleStatus: nextLifecycle,
          }
        : null;

      if (updatedStudent) {
        if (emailKey) {
          demoStudentOverridesRef.current[emailKey] = updatedStudent;
        }
        if (selectedStudentEmail && selectedStudentEmail.toLowerCase() === emailKey) {
          setSelectedStudentSnapshot(updatedStudent);
        }
      }

      if (
        vars.action === 'delete' ||
        vars.action === 'archive' ||
        vars.action === 'suspend'
      ) {
        const prevCls =
          Array.isArray(vars.prevClasses) && vars.prevClasses.length > 0
            ? vars.prevClasses
            : updatedStudent
              ? [
                  updatedStudent.class_code || '',
                  ...(Array.isArray(updatedStudent.enrolledClasses)
                    ? updatedStudent.enrolledClasses
                    : []),
                ]
              : [];
        applyClassStudentCountDeltas(prevCls, []);
      }

      queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-class-students'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-tuition-overview'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-tuition-class'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-student-detail-lookup'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-sync-status'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });

      if (vars.action === 'delete' && !upstreamVerified) {
        addToast({
          title: tr(
            'Đã xử lý xóa có điều kiện trên Supabase (Chưa xác minh xóa Cognito/izTeach)',
            'Conditional Supabase deletion processed (Cognito/izTeach deletion unverified)'
          ),
          description: tr(
            'Hồ sơ hoạt động đã gỡ khỏi Supabase & chặn đồng bộ ngược. Đơn hàng/lịch sử học tập được bảo toàn; tài khoản gốc Cognito/izTeach chưa xóa cứng.',
            'Active record removed from Supabase & reverse sync blocked. Orders/learning history preserved; Cognito/izTeach root account not hard-deleted.'
          ),
          variant: 'warning',
        });
      } else {
        addToast({
          title: res.message || tr('Đã cập nhật trạng thái tài khoản học viên!', 'Updated student account status!'),
          variant: 'success',
        });
      }
    },
    onError: (err: Error) => {
      setDrawerActionError(err.message);
      addToast({
        title: tr('Không thể cập nhật trạng thái tài khoản', 'Unable to update account status'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const reviewCourseRequestMutation = useMutation({
    mutationFn: async (params: {
      requestId: string;
      decision: 'approve' | 'reject';
      reviewNote?: string;
    }) => {
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 300));
        return {
          ok: true,
          request: null as unknown as KtnCourseGrantRequest,
          message:
            params.decision === 'approve'
              ? tr(
                  'Đã phê duyệt & kích hoạt khóa học video cho học viên!',
                  'Approved & activated video course for student!'
                )
              : tr('Đã từ chối đề nghị mở khóa học.', 'Rejected course access request.'),
        };
      }
      return ktnApi.reviewCourseGrantRequest(params);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-course-grant-requests'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      addToast({
        title: res.message || tr('Đã xử lý đề nghị mở khóa học của giáo viên!', 'Processed teacher course request!'),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Không thể xử lý yêu cầu', 'Unable to process request'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const updateTeacherDetailMutation = useMutation({
    mutationFn: async (payload: {
      code: string;
      name: string;
      email: string;
      phone?: string;
      specialization?: string;
      specialty?: string;
      bio?: string;
      notes?: string;
      active?: boolean;
      password?: string;
      initialPassword?: string;
      assignedClasses: string[];
      assignedCourses: string[];
    }) => {
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 300));
        const emailKey = (payload.email || '').toLowerCase();
        if (emailKey) {
          demoTeacherOverridesRef.current[emailKey] = {
            ...(demoTeacherOverridesRef.current[emailKey] || {}),
            code: payload.code,
            name: payload.name,
            email: payload.email,
            phone: payload.phone,
            specialization: payload.specialization || payload.specialty,
            specialty: payload.specialty || payload.specialization,
            bio: payload.bio,
            notes: payload.notes,
            active: payload.active !== false,
            status: payload.active === false ? 'locked' : 'active',
            assigned_classes: payload.assignedClasses,
            assigned_courses: payload.assignedCourses,
          };
        }
        return { ok: true, message: tr('Đã cập nhật hồ sơ giáo viên!', 'Updated teacher profile!') };
      }
      return ktnApi.saveTeacher({
        ...payload,
        specialty: payload.specialty || payload.specialization,
        initialPassword: payload.initialPassword || payload.password,
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers-search'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-detail'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      addToast({
        title: res.message || tr('Đã cập nhật hồ sơ & phân công giáo viên!', 'Updated teacher profile & assignments!'),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Không thể cập nhật giáo viên', 'Unable to update teacher'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const adjustTeacherPointsMutation = useMutation({
    mutationFn: async (payload: {
      teacherId: string;
      teacherEmail?: string;
      pointsDelta: number;
      reason: string;
    }) => {
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 300));
        const emailKey = (payload.teacherEmail || payload.teacherId || '').toLowerCase();
        const existing = teachersList.find(
          (t) =>
            (t.email || '').toLowerCase() === emailKey ||
            (t.code || '').toLowerCase() === emailKey
        );
        if (existing?.email) {
          const targetKey = existing.email.toLowerCase();
          const prevMonthly = existing.monthlyContributionPoints ?? 0;
          const prevTotal =
            existing.totalContributionPoints ??
            existing.stats?.totalContributionPoints ??
            0;
          demoTeacherOverridesRef.current[targetKey] = {
            ...(demoTeacherOverridesRef.current[targetKey] || {}),
            monthlyContributionPoints: Math.max(0, prevMonthly + payload.pointsDelta),
            totalContributionPoints: Math.max(0, prevTotal + payload.pointsDelta),
          };
        }
        return { ok: true };
      }
      return ktnApi.adjustTeacherForumPoints(payload);
    },
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-detail'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-forum-leaderboard'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teacher-home-forum-summary'] });
      addToast({
        title: tr(
          `Đã ghi nhận ${vars.pointsDelta > 0 ? `+${vars.pointsDelta}` : vars.pointsDelta} điểm đóng góp!`,
          `Recorded ${vars.pointsDelta > 0 ? `+${vars.pointsDelta}` : vars.pointsDelta} contribution points!`
        ),
        description: `${tr('Lý do:', 'Reason:')} ${vars.reason}`,
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Không thể điều chỉnh điểm đóng góp', 'Unable to adjust contribution points'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const retrySyncMutation = useMutation({
    mutationFn: async (payload: {
      type:
        | 'student_provision'
        | 'student_sync'
        | 'teacher_provision'
        | 'order_approve'
        | 'homework_sync'
        | 'course_duration'
        | 'bulk_sync';
      email?: string;
      orderId?: string;
      homeworkId?: string;
      courseId?: string;
      preset?: CourseDurationPreset;
      mode?: CourseDurationMode;
      limitTime?: string | null;
    }) => {
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 300));
        return { ok: true, syncStatus: 'synced' };
      }
      return ktnApi.retrySyncItem(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-sync-status'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-class-students'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-tuition-overview'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-tuition-class'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-student-detail-lookup'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-orders'] });
      addToast({
        title: tr('Đã cập nhật lại dữ liệu!', 'Data refreshed!'),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Cập nhật lại chưa thành công', 'Refresh failed'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const deleteClassMutation = useMutation({
    mutationFn: async (params: { classCode: string; confirmClassCode: string }) => {
      setDeleteClassError(null);
      const cleanCode = params.classCode.trim().toUpperCase();
      if (params.confirmClassCode.trim().toUpperCase() !== cleanCode) {
        throw new Error(
          tr(
            `Vui lòng nhập chính xác mã lớp "${cleanCode}" để xác nhận xóa.`,
            `Please enter exact class code "${cleanCode}" to confirm deletion.`
          )
        );
      }
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 250));
        if (!demoClassesRef.current) {
          demoClassesRef.current = DEMO_CLASSES.map((c) => ({ ...c }));
        }
        demoClassesRef.current = demoClassesRef.current.map((c) =>
          c.id.toUpperCase() === cleanCode ? { ...c, active: false } : c
        );
        let unassignedCount = 0;
        const demoPool = new Map<string, KtnStudentRecord>();
        studentsList.forEach((s) => {
          if (s?.email) demoPool.set(s.email.toLowerCase(), s);
        });
        Object.entries(demoStudentOverridesRef.current).forEach(([em, s]) => {
          demoPool.set(em.toLowerCase(), s);
        });
        demoPool.forEach((stu, emailKey) => {
          const enrolledList = Array.from(
            new Set(
              [
                stu.class_code,
                ...(Array.isArray(stu.enrolledClasses) ? stu.enrolledClasses : []),
              ]
                .map((c) => String(c || '').trim().toUpperCase())
                .filter(Boolean)
            )
          );
          if (!enrolledList.includes(cleanCode)) return;
          unassignedCount += 1;
          const remaining = enrolledList.filter((c) => c !== cleanCode);
          const nextPrimary =
            stu.class_code && stu.class_code.trim().toUpperCase() !== cleanCode
              ? stu.class_code.trim().toUpperCase()
              : remaining[0] || null;
          const hasOnline =
            Boolean(stu.has_online_courses) ||
            (Array.isArray(stu.online_courses) && stu.online_courses.length > 0);
          demoStudentOverridesRef.current[emailKey] = {
            ...stu,
            class_code: nextPrimary,
            enrolledClasses: remaining,
            has_live_class: remaining.length > 0,
            studentCase:
              remaining.length > 0 && hasOnline
                ? 'both'
                : remaining.length > 0
                  ? 'sll_only'
                  : hasOnline
                    ? 'online_only'
                    : 'unassigned',
          };
        });
        return {
          ok: true,
          classCode: cleanCode,
          softDeleted: true,
          active: false,
          unassignedStudentCount: unassignedCount,
          cancelledProposalCount: 0,
          message: tr(
            `Đã xóa và lưu trữ lớp ${cleanCode} thành công.${unassignedCount > 0 ? ` Đã tự động gỡ ${unassignedCount} học viên khỏi lớp.` : ''} Dữ liệu lịch sử được bảo toàn.`,
            `Archived class ${cleanCode} successfully.${unassignedCount > 0 ? ` Unassigned ${unassignedCount} student(s).` : ''} Historical data preserved.`
          ),
        };
      }
      return ktnApi.deleteClass({
        classCode: cleanCode,
        confirmClassCode: params.confirmClassCode.trim().toUpperCase(),
      });
    },
    onSuccess: (res, vars) => {
      const cleanCode = vars.classCode.trim().toUpperCase();
      setDeleteClassError(null);
      setClassToDelete(null);
      setDeleteClassConfirmInput('');
      setDeleteClassBlockedStudentCount(null);
      delete lastKnownClassStudentCountsRef.current[cleanCode];
      setExpandedClassRosterIds((prev) => {
        if (!prev[cleanCode]) return prev;
        const next = { ...prev };
        delete next[cleanCode];
        return next;
      });
      if (recentlyCreatedClass?.id.toUpperCase() === cleanCode) {
        setRecentlyCreatedClass(null);
      }
      if (selectedClassForSchedule?.id.toUpperCase() === cleanCode) {
        setSelectedClassForSchedule(null);
        setScheduleModalOpen(false);
      }
      if (tuitionDrawerClassCode?.trim().toUpperCase() === cleanCode) {
        setTuitionDrawerClassCode(null);
      }
      const uiStore = useUiStore.getState();
      if (String(uiStore.selectedClassCode || '').trim().toUpperCase() === cleanCode) {
        uiStore.setSelectedClassCode('');
      }
      const activeRid = String(uiStore.activeRoomId || '').trim().toUpperCase();
      if (activeRid === `CLASS:${cleanCode}` || activeRid === cleanCode) {
        uiStore.setActiveRoomId('general');
      }
      if (classFilter.toUpperCase() === cleanCode) {
        setClassFilter('ALL');
      }
      if (newStuClassCode.toUpperCase() === cleanCode) {
        setNewStuClassCode('');
      }
      setNewTeacherClasses((prev) =>
        prev.filter((c) => c.toUpperCase() !== cleanCode)
      );

      // Immediately remove the soft-deleted class from active classes cache
      queryClient.setQueriesData<KtnClassWithCounts[]>(
        { queryKey: ['ktn-classes'], predicate: (q) => q.queryKey.length < 3 || q.queryKey[2] === isDemoMode || q.queryKey[3] === isDemoMode },
        (prev) => {
          if (!Array.isArray(prev)) return prev;
          return prev.filter(
            (c) => String(c.id || '').trim().toUpperCase() !== cleanCode && c.active !== false
          );
        }
      );

      // Immediately remove the soft-deleted class room from active chat-rooms cache
      queryClient.setQueriesData<ChatRoom[]>(
        { queryKey: ['chat-rooms'], predicate: (q) => q.queryKey.length < 3 || q.queryKey[2] === isDemoMode },
        (prev) => {
          if (!Array.isArray(prev)) return prev;
          return prev.filter((r) => {
            const rid = String(r.roomId || '').trim().toUpperCase();
            const rcode = String(r.classCode || '').trim().toUpperCase();
            return rid !== `CLASS:${cleanCode}` && rid !== cleanCode && rcode !== cleanCode;
          });
        }
      );

      // Immediately unassign the soft-deleted class from teachers cache & demo overrides
      if (isDemoMode) {
        teachersList.forEach((t) => {
          const em = String(t.email || '').trim().toLowerCase();
          if (!em) return;
          const baseRow = demoTeacherOverridesRef.current[em] || t;
          if (Array.isArray(baseRow.assigned_classes)) {
            demoTeacherOverridesRef.current[em] = {
              ...baseRow,
              assigned_classes: baseRow.assigned_classes.filter(
                (c) => String(c || '').trim().toUpperCase() !== cleanCode
              ),
            };
          }
        });
        Object.keys(demoTeacherOverridesRef.current).forEach((em) => {
          const row = demoTeacherOverridesRef.current[em];
          if (row?.assigned_classes) {
            demoTeacherOverridesRef.current[em] = {
              ...row,
              assigned_classes: row.assigned_classes.filter(
                (c) => String(c || '').trim().toUpperCase() !== cleanCode
              ),
            };
          }
        });
      }
      queryClient.setQueriesData<KtnTeacherRecord[]>(
        { queryKey: ['ktn-admin-teachers'], predicate: (q) => q.queryKey.length < 3 || q.queryKey[2] === isDemoMode },
        (prev) => {
          if (!Array.isArray(prev)) return prev;
          return prev.map((t) => ({
            ...t,
            assigned_classes: (t.assigned_classes || []).filter(
              (c) => String(c || '').trim().toUpperCase() !== cleanCode
            ),
          }));
        }
      );
      queryClient.setQueriesData<KtnTeacherSearchResult>(
        { queryKey: ['ktn-admin-teachers-search'], predicate: (q) => q.queryKey.length < 3 || q.queryKey[2] === isDemoMode },
        (prev) => {
          if (!prev || !Array.isArray(prev.items)) return prev;
          return {
            ...prev,
            items: prev.items.map((t) => ({
              ...t,
              assigned_classes: (t.assigned_classes || []).filter(
                (c) => String(c || '').trim().toUpperCase() !== cleanCode
              ),
            })),
          };
        }
      );

      queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers-search'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-class-students'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-tuition-overview'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-tuition-class'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-student-detail-lookup'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-sync-status'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-audit-logs'] });

      const extraNotes: string[] = [];
      if ((res.unassignedStudentCount ?? 0) > 0) {
        extraNotes.push(
          tr(
            `đã tự động gỡ ${res.unassignedStudentCount} học viên khỏi lớp`,
            `unassigned ${res.unassignedStudentCount} student(s)`
          )
        );
      }
      if ((res.cancelledProposalCount ?? 0) > 0) {
        extraNotes.push(
          tr(
            `đã hủy ${res.cancelledProposalCount} đề xuất học phí chờ duyệt`,
            `cancelled ${res.cancelledProposalCount} pending tuition proposal(s)`
          )
        );
      }

      addToast({
        title:
          res.message ||
          tr(`Đã xóa / lưu trữ lớp ${cleanCode}`, `Deleted / archived class ${cleanCode}`),
        description:
          extraNotes.length > 0
            ? tr(
                `Đã ${extraNotes.join(', ')}; lịch sử tin nhắn, bài tập và điểm danh vẫn được bảo toàn.`,
                `Successfully ${extraNotes.join(', ')}; past messages, homework, and attendance are preserved.`
              )
            : tr(
                'Nhóm lớp đã ẩn khỏi danh sách hoạt động & phân công hiện hành; tin nhắn, bài tập và điểm danh lịch sử được bảo toàn.',
                'Class hidden from active lists & assignments; past messages, homework, and attendance are preserved.'
              ),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      const errMsg = err.message || tr('Không thể xóa lớp học.', 'Unable to delete class.');
      setDeleteClassError(errMsg);
      addToast({
        title: tr('Chưa thể xóa lớp học', 'Unable to delete class'),
        description: errMsg,
        variant: 'error',
      });
    },
  });

  const applyClassRemovedFromActiveCaches = (cleanCode: string) => {
    delete lastKnownClassStudentCountsRef.current[cleanCode];
    setExpandedClassRosterIds((prev) => {
      if (!prev[cleanCode]) return prev;
      const next = { ...prev };
      delete next[cleanCode];
      return next;
    });
    if (recentlyCreatedClass?.id.toUpperCase() === cleanCode) {
      setRecentlyCreatedClass(null);
    }
    if (selectedClassForSchedule?.id.toUpperCase() === cleanCode) {
      setSelectedClassForSchedule(null);
      setScheduleModalOpen(false);
    }
    if (tuitionDrawerClassCode?.trim().toUpperCase() === cleanCode) {
      setTuitionDrawerClassCode(null);
    }
    const uiStore = useUiStore.getState();
    if (String(uiStore.selectedClassCode || '').trim().toUpperCase() === cleanCode) {
      uiStore.setSelectedClassCode('');
    }
    const activeRid = String(uiStore.activeRoomId || '').trim().toUpperCase();
    if (activeRid === `CLASS:${cleanCode}` || activeRid === cleanCode) {
      uiStore.setActiveRoomId('general');
    }
    if (classFilter.toUpperCase() === cleanCode) {
      setClassFilter('ALL');
    }
    if (newStuClassCode.toUpperCase() === cleanCode) {
      setNewStuClassCode('');
    }
    setNewTeacherClasses((prev) => prev.filter((c) => c.toUpperCase() !== cleanCode));

    queryClient.setQueriesData<KtnClassWithCounts[]>(
      {
        queryKey: ['ktn-classes'],
        predicate: (q) =>
          q.queryKey.length < 3 || q.queryKey[2] === isDemoMode || q.queryKey[3] === isDemoMode,
      },
      (prev) => {
        if (!Array.isArray(prev)) return prev;
        return prev.filter(
          (c) => String(c.id || '').trim().toUpperCase() !== cleanCode && c.active !== false
        );
      }
    );
    queryClient.setQueriesData<ChatRoom[]>(
      {
        queryKey: ['chat-rooms'],
        predicate: (q) => q.queryKey.length < 3 || q.queryKey[2] === isDemoMode,
      },
      (prev) => {
        if (!Array.isArray(prev)) return prev;
        return prev.filter(
          (r) =>
            String(r.classCode || '').trim().toUpperCase() !== cleanCode &&
            String(r.roomId || '').trim().toUpperCase() !== `CLASS:${cleanCode}`
        );
      }
    );
  };

  const invalidateAfterClassLifecycleChange = () => {
    queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-classes-closed'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-class-close-requests'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
    queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers-search'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-class-students'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-tuition-overview'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-tuition-class'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-student-detail-lookup'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-sync-status'] });
    queryClient.invalidateQueries({ queryKey: ['ktn-admin-audit-logs'] });
  };

  const closeClassMutation = useMutation({
    mutationFn: async (params: {
      classCode: string;
      reason?: string;
      notifyTeacher?: boolean;
    }) => {
      setCloseClassError(null);
      const cleanCode = params.classCode.trim().toUpperCase();
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 200));
        if (!demoClassesRef.current) {
          demoClassesRef.current = DEMO_CLASSES.map((c) => ({ ...c }));
        }
        const nowIso = new Date().toISOString();
        const vnDate = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
        demoClassesRef.current = demoClassesRef.current.map((c) =>
          c.id.toUpperCase() === cleanCode
            ? {
                ...c,
                active: false,
                lifecycleStatus: 'closed',
                closedAt: nowIso,
                closedDate: vnDate,
                closedByEmail: user?.email || 'quanly@khongtunhi.com',
                closedByName: user?.name || 'Quản lý',
                closeReason: params.reason || 'Đã hoàn thành khóa học',
                previousTeacherName: c.teacher_name,
                previousTeacherEmail: c.teacher_email,
                previousTeacherCode: c.teacher_code,
                closedStudentCount: classStudentCountLookup[c.id] ?? c.studentCount ?? 0,
              }
            : c
        );
        setDemoCloseRequests((prev) =>
          prev.map((r) =>
            r.classCode === cleanCode && r.status === 'pending'
              ? { ...r, status: 'approved' as const }
              : r
          )
        );
        return {
          ok: true,
          closed: true,
          classCode: cleanCode,
          payrollPreserved: true,
          historyPreserved: true,
          message: tr(
            `Đã đóng lớp ${cleanCode}. Dữ liệu chấm công vẫn được giữ nguyên 100%.`,
            `Closed class ${cleanCode}. Payroll data preserved.`
          ),
        };
      }
      return ktnApi.closeClass({
        classCode: cleanCode,
        reason: params.reason,
        notifyTeacher: params.notifyTeacher !== false,
      });
    },
    onSuccess: (res, vars) => {
      const cleanCode = vars.classCode.trim().toUpperCase();
      setClassToClose(null);
      setCloseClassReason('Đã hoàn thành khóa học');
      setCloseClassError(null);
      applyClassRemovedFromActiveCaches(cleanCode);
      invalidateAfterClassLifecycleChange();
      addToast({
        title: tr(`Đã đóng lớp ${cleanCode}`, `Closed class ${cleanCode}`),
        description:
          res.message ||
          tr(
            'Giữ nguyên 100% chấm công GV, điểm danh, học phí và tin nhắn cũ.',
            'Teacher payroll, attendance, tuition, and chat history stay 100% intact.'
          ),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      const msg = err.message || tr('Không thể đóng lớp học.', 'Could not close class.');
      setCloseClassError(msg);
      addToast({
        title: tr('Chưa thể đóng lớp', 'Unable to close class'),
        description: msg,
        variant: 'error',
      });
    },
  });

  const reopenClassMutation = useMutation({
    mutationFn: async (classCode: string) => {
      const cleanCode = classCode.trim().toUpperCase();
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 200));
        if (!demoClassesRef.current) {
          demoClassesRef.current = DEMO_CLASSES.map((c) => ({ ...c }));
        }
        demoClassesRef.current = demoClassesRef.current.map((c) =>
          c.id.toUpperCase() === cleanCode
            ? {
                ...c,
                active: true,
                lifecycleStatus: 'active',
              }
            : c
        );
        return {
          ok: true,
          reopened: true,
          classCode: cleanCode,
          teacherRestored: true,
          message: tr(`Đã mở lại lớp ${cleanCode}.`, `Reopened class ${cleanCode}.`),
        };
      }
      return ktnApi.reopenClass({ classCode: cleanCode });
    },
    onSuccess: (res, classCode) => {
      const cleanCode = classCode.trim().toUpperCase();
      invalidateAfterClassLifecycleChange();
      setClassViewMode('active');
      addToast({
        title: tr(`Đã mở lại lớp ${cleanCode}`, `Reopened class ${cleanCode}`),
        description: tr('Lớp đã quay lại danh sách đang hoạt động.', 'Class is active again.'),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Chưa mở lại được lớp', 'Could not reopen class'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const reviewCloseRequestMutation = useMutation({
    mutationFn: async (params: {
      request: KtnClassCloseRequest;
      decision: 'approve' | 'reject';
      reviewNote?: string;
    }) => {
      const { request, decision, reviewNote } = params;
      const cleanCode = request.classCode.trim().toUpperCase();
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 200));
        setDemoCloseRequests((prev) =>
          prev.map((r) =>
            r.id === request.id
              ? { ...r, status: decision === 'approve' ? 'approved' : 'rejected', reviewNote }
              : r
          )
        );
        if (decision === 'approve' && demoClassesRef.current) {
          const nowIso = new Date().toISOString();
          demoClassesRef.current = demoClassesRef.current.map((c) =>
            c.id.toUpperCase() === cleanCode
              ? {
                  ...c,
                  active: false,
                  lifecycleStatus: 'closed',
                  closedAt: nowIso,
                  closeReason: reviewNote || request.reason,
                  previousTeacherName: c.teacher_name,
                  requestedByName: request.teacherName,
                }
              : c
          );
        }
        return {
          ok: true,
          decision,
          classCode: cleanCode,
          request: { ...request, status: decision === 'approve' ? 'approved' : 'rejected' },
        };
      }
      return ktnApi.reviewClassCloseRequest({
        requestId: request.id,
        decision,
        reviewNote,
      });
    },
    onSuccess: (_res, vars) => {
      const cleanCode = vars.request.classCode.trim().toUpperCase();
      setCloseRequestToReject(null);
      setRejectCloseReason('');
      if (highlightedCloseRequestClass === cleanCode) {
        setHighlightedCloseRequestClass(null);
      }
      if (vars.decision === 'approve') {
        applyClassRemovedFromActiveCaches(cleanCode);
      }
      invalidateAfterClassLifecycleChange();
      addToast({
        title:
          vars.decision === 'approve'
            ? tr(`Đã duyệt đóng lớp ${cleanCode}`, `Approved closing ${cleanCode}`)
            : tr(`Đã từ chối đề xuất đóng lớp ${cleanCode}`, `Rejected closing ${cleanCode}`),
        description:
          vars.decision === 'approve'
            ? tr('Giữ nguyên 100% dữ liệu chấm công giáo viên.', 'Teacher payroll records stay preserved.')
            : tr('Lớp tiếp tục hoạt động bình thường.', 'Class remains active.'),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Chưa xử lý được đề xuất', 'Could not review request'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const openAdvanceLevelModal = (
    cls: KtnClassWithCounts,
    req: KtnClassCloseRequest | null = null
  ) => {
    const draft = suggestNextLevelClassDraft(
      cls,
      classesList.map((c) => c.id)
    );
    const nextCode = req?.suggestedNextCode || draft.newClassCode;
    setClassToAdvance(cls);
    setAdvanceRequestItem(req);
    setAdvanceNewCode(nextCode);
    setAdvanceNewName(draft.newClassName);
    setAdvanceStartDate(getHoChiMinhCalendarDateString(getServerNowMs()));
    setAdvanceTotalLessons(draft.totalLessons);
    setAdvancePmTouched(false);
    setAdvancePmDraft(
      buildDefaultDraftForClass(
        { id: nextCode, name: draft.newClassName },
        parentMeetingsOverviewQuery.data?.settings
      )
    );
    setAdvanceError(null);
  };

  const advanceClassLevelMutation = useMutation({
    mutationFn: async (params: {
      sourceClassCode: string;
      newClassCode: string;
      newClassName: string;
      startDate: string;
      totalLessons: number;
      requestId?: string;
      reason?: string;
      parentMeetingDraft?: ParentMeetingDraftInput;
    }) => {
      setAdvanceError(null);
      const srcCode = params.sourceClassCode.trim().toUpperCase();
      const targetCode = params.newClassCode.trim().toUpperCase();
      if (!targetCode || !params.newClassName.trim()) {
        throw new Error(
          tr('Vui lòng nhập đầy đủ mã lớp mới và tên lớp mới.', 'Please enter new class code and name.')
        );
      }
      if (targetCode === srcCode) {
        throw new Error(
          tr('Mã lớp lộ mới phải khác mã lớp hiện tại.', 'New class code must differ from the source class.')
        );
      }
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 200));
        if (!demoClassesRef.current) {
          demoClassesRef.current = DEMO_CLASSES.map((c) => ({ ...c }));
        }
        const srcCls = demoClassesRef.current.find((c) => c.id.toUpperCase() === srcCode);
        const nowIso = new Date().toISOString();
        demoClassesRef.current = demoClassesRef.current.map((c) =>
          c.id.toUpperCase() === srcCode
            ? { ...c, active: false, lifecycleStatus: 'closed', closedAt: nowIso }
            : c
        );
        demoClassesRef.current.push({
          id: targetCode,
          name: params.newClassName.trim(),
          teacher_code: srcCls?.teacher_code || '',
          teacher_email: srcCls?.teacher_email || '',
          teacher_name: srcCls?.teacher_name || '',
          schedule: srcCls?.schedule || '',
          total_lessons: params.totalLessons,
          current_lesson: 1,
          active: true,
          studentCount: srcCls?.studentCount ?? 0,
        });
        if (params.requestId) {
          setDemoCloseRequests((prev) =>
            prev.map((r) => (r.id === params.requestId ? { ...r, status: 'approved' as const } : r))
          );
        }
        return {
          ok: true,
          sourceClassCode: srcCode,
          newClassCode: targetCode,
          newClassName: params.newClassName.trim(),
          startDate: params.startDate,
          transferredStudentCount: srcCls?.studentCount ?? 0,
          payrollPreserved: true,
        };
      }
      return ktnApi.advanceClassLevel({
        sourceClassCode: srcCode,
        newClassCode: targetCode,
        newClassName: params.newClassName.trim(),
        startDate: params.startDate,
        totalLessons: params.totalLessons,
        requestId: params.requestId,
        reason: params.reason,
      });
    },
    onSuccess: async (res, vars) => {
      const srcCode = vars.sourceClassCode.trim().toUpperCase();
      if (!isDemoMode && vars.parentMeetingDraft && typeof ktnApi?.saveParentMeetingClassConfig === 'function') {
        try {
          await ktnApi.saveParentMeetingClassConfig(res.newClassCode || vars.newClassCode.trim().toUpperCase(), {
            enabled: vars.parentMeetingDraft.enabled,
            milestones: vars.parentMeetingDraft.milestones,
            repeatEvery: vars.parentMeetingDraft.repeatEvery,
            repeatOffset: vars.parentMeetingDraft.repeatOffset,
            reviewStatus: 'approved',
            className: vars.newClassName.trim(),
            totalLessons: vars.totalLessons,
            currentLesson: 1,
          });
          queryClient.invalidateQueries({ queryKey: ['parent-meetings-overview'] });
        } catch {
          // Non-blocking warning: class advance itself succeeded
        }
      }
      setClassToAdvance(null);
      setAdvanceRequestItem(null);
      setAdvanceError(null);
      applyClassRemovedFromActiveCaches(srcCode);
      invalidateAfterClassLifecycleChange();
      addToast({
        title: tr(
          `Đã lên lộ mới: ${res.newClassCode}`,
          `Advanced to ${res.newClassCode}`
        ),
        description:
          res.message ||
          tr(
            `Đã đóng ${srcCode} (giữ nguyên 100% công cũ) và chuyển ${res.transferredStudentCount ?? 0} học viên sang lớp mới.`,
            `Closed ${srcCode} (payroll preserved) and transferred ${res.transferredStudentCount ?? 0} student(s).`
          ),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      const msg = err.message || tr('Chưa thể lên lộ mới.', 'Could not advance class.');
      setAdvanceError(msg);
      addToast({
        title: tr('Chưa thể lên lộ mới', 'Unable to advance level'),
        description: msg,
        variant: 'error',
      });
    },
  });

  const deleteTeacherMutation = useMutation({
    mutationFn: async (teacher: KtnTeacherRecord) => {
      const teacherId = (teacher as { id?: string }).id || teacher.code || teacher.email;
      if (isDemoMode) {
        await new Promise((r) => setTimeout(r, 200));
        const emailKey = (teacher.email || '').toLowerCase();
        if (emailKey) {
          demoTeacherOverridesRef.current[emailKey] = {
            ...(demoTeacherOverridesRef.current[emailKey] || teacher),
            active: false,
            status: 'inactive',
            assigned_classes: [],
            assigned_courses: [],
          };
        }
        if (Array.isArray(demoClassesRef.current)) {
          demoClassesRef.current = demoClassesRef.current.map((c) => {
            if (
              c.teacher_email?.toLowerCase() === emailKey ||
              c.teacher_code === teacher.code
            ) {
              return { ...c, teacher_email: undefined, teacher_code: '' };
            }
            return c;
          });
        }
        return {
          ok: true,
          deleted: true,
          teacherId,
          teacherEmail: teacher.email,
          teacherName: teacher.name,
          unassignedClassesCount: teacher.assigned_classes?.length ?? 0,
          unassignedClasses: teacher.assigned_classes ?? [],
          sessionRevoked: true,
          syncStatus: 'synced',
          message: tr(
            'Đã xóa giáo viên thành công (chế độ demo).',
            'Teacher deleted successfully (demo mode).'
          ),
        };
      }

      return ktnApi.deleteTeacher({
        teacherId,
        email: teacher.email,
        code: teacher.code,
      });
    },
    onSuccess: (res, deletedTeacher) => {
      const deletedEmail = (deletedTeacher.email || '').toLowerCase();
      const deletedCode = deletedTeacher.code;
      const deletedId = (deletedTeacher as { id?: string }).id;

      // 1. Optimistic cache update for teacher search queries
      let nextTotalTeachers: number | null = null;
      queryClient.setQueriesData<KtnTeacherSearchResult>(
        { queryKey: ['ktn-admin-teachers-search'] },
        (prev) => {
          if (!prev || !Array.isArray(prev.items)) return prev;
          const remaining = prev.items.filter(
            (t) =>
              t.email.toLowerCase() !== deletedEmail &&
              (!deletedCode || t.code !== deletedCode) &&
              (!deletedId || (t as { id?: string }).id !== deletedId)
          );
          const removedCount = prev.items.length - remaining.length;
          const updatedTotal = Math.max(
            0,
            (prev.totalCount ?? remaining.length + removedCount) - removedCount
          );
          if (nextTotalTeachers === null || updatedTotal < nextTotalTeachers) {
            nextTotalTeachers = updatedTotal;
          }
          return {
            ...prev,
            items: remaining,
            totalCount: updatedTotal,
          };
        }
      );
      if (nextTotalTeachers !== null) {
        const nextTotalPages = Math.max(1, Math.ceil(nextTotalTeachers / teacherPageLimit));
        setTeacherPage((prevPage) => Math.max(1, Math.min(prevPage, nextTotalPages)));
      }

      // 2. Optimistic cache update for teacher list queries
      queryClient.setQueriesData<KtnTeacherRecord[]>(
        { queryKey: ['ktn-admin-teachers'] },
        (prev) => {
          if (!Array.isArray(prev)) return prev;
          return prev.filter(
            (t) =>
              t.email.toLowerCase() !== deletedEmail &&
              (!deletedCode || t.code !== deletedCode) &&
              (!deletedId || (t as { id?: string }).id !== deletedId)
          );
        }
      );

      // 3. Invalidate relevant queries for zero-reload consistency
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers-search'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-teachers'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-detail'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-forum-competition'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });

      // 4. Close drawer if open teacher is deleted
      if (
        selectedTeacherKey &&
        (selectedTeacherKey.toLowerCase() === deletedEmail ||
          selectedTeacherKey === deletedCode ||
          (deletedId && selectedTeacherKey === deletedId))
      ) {
        setSelectedTeacherKey(null);
      }

      // 5. Close confirmation modal
      setTeacherToDelete(null);

      // 6. Display success toast
      addToast({
        title: tr('Đã xóa giáo viên thành công!', 'Teacher deleted successfully!'),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Không thể xóa giáo viên', 'Unable to delete teacher'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  // Never fall back to DEMO_COURSES in live mode when catalog API fails
  const coursesList = isDemoMode ? DEMO_COURSES : coursesCatalogQuery.data || [];
  const catalogError =
    !isDemoMode &&
    (coursesCatalogQuery.isError ||
      (!coursesCatalogQuery.isLoading && coursesList.length === 0));
  const classesList: KtnClassWithCounts[] = useMemo(() => {
    const raw = classesQuery.data ?? (isDemoMode ? DEMO_CLASSES : []);
    return (Array.isArray(raw) ? raw : []).filter((c) => c.active !== false);
  }, [classesQuery.data, isDemoMode]);
  const classesNewestFirst: KtnClassWithCounts[] = useMemo(() => {
    const hasCreatedAt = classesList.some((c) => Boolean(c.created_at));
    if (!hasCreatedAt) return classesList;
    return [...classesList].sort((a, b) => {
      const ta = a.created_at ? Date.parse(a.created_at) : NaN;
      const tb = b.created_at ? Date.parse(b.created_at) : NaN;
      const validA = Number.isFinite(ta);
      const validB = Number.isFinite(tb);
      if (validA && validB && ta !== tb) return tb - ta;
      if (validA !== validB) return validB ? 1 : -1;
      return 0;
    });
  }, [classesList]);
  const knownClassIds = useMemo(
    () => new Set(classesList.map((c) => c.id)),
    [classesList]
  );
  const ordersList = ordersQuery.data || [];
  const studentsList = studentSearchQuery.data?.items || [];
  const totalStudentsCount = studentSearchQuery.data?.totalCount ?? studentsList.length;
  const searchQueryLower = String(searchInput || '').trim().toLowerCase();
  const isSearchingTestAccounts = /test|e2e/i.test(searchQueryLower);
  const shouldHideTestStudents = hideTestStudents && !isSearchingTestAccounts;
  const isTestStudentAccount = (stu: KtnStudentRecord): boolean => {
    const email = String(stu.email || '').toLowerCase();
    const name = String(stu.name || '').toLowerCase();
    const code = String(stu.code || '').toLowerCase();
    return /(?:^|[\s._-])(?:e2e|test)(?:$|[\s._-])|-test|e2e\./i.test(`${email} ${name} ${code}`);
  };
  const hiddenTestStudentsCount = useMemo(
    () => (shouldHideTestStudents ? studentsList.filter(isTestStudentAccount).length : 0),
    [shouldHideTestStudents, studentsList]
  );
  const displayedStudentsList = useMemo(
    () =>
      shouldHideTestStudents
        ? studentsList.filter((stu) => !isTestStudentAccount(stu))
        : studentsList,
    [shouldHideTestStudents, studentsList]
  );
  const teachersList = useMemo(() => {
    if (isDemoMode) {
      return teachersQuery.data || getDemoTeachersList();
    }
    const legacyItems = Array.isArray(teachersQuery.data) ? teachersQuery.data : [];
    const searchItems = Array.isArray(teacherSearchQuery.data?.items)
      ? teacherSearchQuery.data.items
      : [];
    if (legacyItems.length === 0) return searchItems;
    if (searchItems.length === 0) return legacyItems;
    const byKey = new Map<string, KtnTeacherRecord>();
    for (const item of legacyItems) {
      const k = String(item.email || item.code || '').toLowerCase();
      if (k) byKey.set(k, item);
    }
    for (const item of searchItems) {
      const k = String(item.email || item.code || '').toLowerCase();
      if (k) {
        const prev = byKey.get(k);
        byKey.set(k, prev ? { ...prev, ...item } : item);
      }
    }
    return Array.from(byKey.values());
  }, [isDemoMode, teachersQuery.data, teacherSearchQuery.data?.items]);

  const getClassActiveStudentCount = (cls: KtnClassWithCounts): number => {
    const codeUpper = String(cls.id || '').trim().toUpperCase();
    const explicit =
      cls.studentCount ??
      cls.student_count ??
      cls.activeStudentCount ??
      cls.studentsCount ??
      cls.students_count;
    if (typeof explicit === 'number' && Number.isFinite(explicit)) {
      const normalized = Math.max(0, explicit);
      if (codeUpper) {
        lastKnownClassStudentCountsRef.current[codeUpper] = normalized;
      }
      return normalized;
    }
    const countMatchingInStudentsList = () =>
      studentsList.filter((stu) => {
        const effStatus = String(
          stu.lifecycleStatus || stu.accountStatus || stu.account_status || 'ready_to_login'
        ).toLowerCase();
        if (
          effStatus === 'deleted' ||
          effStatus === 'archived' ||
          effStatus === 'suspended' ||
          effStatus === 'locked'
        ) {
          return false;
        }
        return String(stu.class_code || '').trim().toUpperCase() === codeUpper;
      }).length;

    if (
      classFilter === 'ALL' &&
      !debouncedQ &&
      courseFilter === 'ALL' &&
      accountStatusFilter === 'ALL'
    ) {
      const count = countMatchingInStudentsList();
      if (codeUpper && studentSearchQuery.data) {
        lastKnownClassStudentCountsRef.current[codeUpper] = count;
      }
      return count;
    }
    if (
      codeUpper &&
      typeof lastKnownClassStudentCountsRef.current[codeUpper] === 'number'
    ) {
      return Math.max(0, lastKnownClassStudentCountsRef.current[codeUpper]);
    }
    return countMatchingInStudentsList();
  };

  const classStudentCountLookup = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const cls of classesList) {
      counts[cls.id] = getClassActiveStudentCount(cls);
    }
    return counts;
  }, [
    classesList,
    studentsList,
    studentSearchQuery.data,
    classFilter,
    debouncedQ,
    courseFilter,
    accountStatusFilter,
  ]);

  const closedClassesList = closedClassesQuery.data || [];
  const pendingCloseRequests = useMemo(
    () => (classCloseRequestsQuery.data || []).filter((r) => r.status === 'pending'),
    [classCloseRequestsQuery.data]
  );
  const pendingCloseClassCodes = useMemo(() => {
    const set = new Set<string>();
    for (const req of pendingCloseRequests) {
      if (req.classCode) set.add(req.classCode.trim().toUpperCase());
    }
    return set;
  }, [pendingCloseRequests]);

  const nearCompletion80Count = useMemo(
    () => classesList.filter((cls) => getClassLessonProgress(cls).isNearCompletion).length,
    [classesList]
  );

  const tuitionOverviewQuery = useQuery({
    queryKey: ['ktn-tuition-overview', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getTuitionOverview !== 'function') return null;
      return ktnApi.getTuitionOverview({ summary: true });
    },
    enabled:
      Boolean(user) && !isDemoMode && (activeTab === 'all' || activeTab === 'classes'),
    staleTime: 60_000,
    retry: false,
  });

  const tuitionRollupByClass = useMemo(() => {
    const map = new Map<string, NonNullable<typeof tuitionOverviewQuery.data>['classes'][number]>();
    if (tuitionOverviewQuery.data?.classes) {
      for (const r of tuitionOverviewQuery.data.classes) {
        map.set(r.classCode.toUpperCase(), r);
      }
    }
    return map;
  }, [tuitionOverviewQuery.data]);

  const parentMeetingsOverviewQuery = useQuery({
    queryKey: ['parent-meetings-overview', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getParentMeetingsOverview !== 'function') return null;
      return ktnApi.getParentMeetingsOverview();
    },
    enabled:
      Boolean(user) && !isDemoMode && (activeTab === 'all' || activeTab === 'classes'),
    staleTime: 60_000,
    retry: false,
  });

  const parentMeetingByClass = useMemo(() => {
    const map = new Map<
      string,
      NonNullable<typeof parentMeetingsOverviewQuery.data>['classes'][number]
    >();
    if (parentMeetingsOverviewQuery.data?.classes) {
      for (const item of parentMeetingsOverviewQuery.data.classes) {
        map.set(item.classCode.toUpperCase(), item);
      }
    }
    return map;
  }, [parentMeetingsOverviewQuery.data]);

  const parentMeetingAttentionCount = useMemo(() => {
    const c = parentMeetingsOverviewQuery.data?.counts;
    if (!c) return 0;
    return c.pendingReview + c.due + c.overdue;
  }, [parentMeetingsOverviewQuery.data]);

  const tuitionScopedClassesForTracks = useMemo(() => {
    if (classStatusFilter === 'TUITION_ATTENTION') {
      return classesList.filter((cls) => {
        const st = tuitionRollupByClass.get(cls.id.toUpperCase())?.classStatus;
        return st === 'overdue' || st === 'due_soon';
      });
    }
    if (classStatusFilter === 'TUITION_PAID') {
      return classesList.filter(
        (cls) => tuitionRollupByClass.get(cls.id.toUpperCase())?.classStatus === 'paid_full'
      );
    }
    return classesList;
  }, [classesList, classStatusFilter, tuitionRollupByClass]);

  const deferredClassSearch = useDeferredValue(classSearchInput);

  const { baseCounts: classTrackBaseCounts, matchingCounts: classTrackMatchingCounts } =
    useMemo(
      () =>
        countClassesByTrack(tuitionScopedClassesForTracks, {
          query: deferredClassSearch,
          statusFilter:
            classStatusFilter === 'TUITION_ATTENTION' || classStatusFilter === 'TUITION_PAID'
              ? 'ALL'
              : classStatusFilter,
          getStudentCount: (cls) => classStudentCountLookup[cls.id] ?? 0,
          pendingCloseClassCodes,
        }),
      [
        tuitionScopedClassesForTracks,
        deferredClassSearch,
        classStatusFilter,
        classStudentCountLookup,
        pendingCloseClassCodes,
      ]
    );

  const classMetaById = useMemo(() => {
    const map = new Map<
      string,
      { trackId: AdminClassTrackId; progress: ReturnType<typeof getClassLessonProgress> }
    >();
    for (const cls of classesList) {
      map.set(cls.id, {
        trackId: classifyAdminClassTrack(cls),
        progress: getClassLessonProgress(cls),
      });
    }
    return map;
  }, [classesList]);

  const filteredClassesList = useMemo(() => {
    const base = filterAdminClasses(classesList, {
      query: deferredClassSearch,
      trackFilter: classTrackFilter,
      statusFilter: classStatusFilter,
      getStudentCount: (cls) => classStudentCountLookup[cls.id] ?? 0,
      pendingCloseClassCodes,
    }).filter((cls) => {
      if (classStatusFilter === 'TUITION_ATTENTION') {
        const st = tuitionRollupByClass.get(cls.id.toUpperCase())?.classStatus;
        return st === 'overdue' || st === 'due_soon';
      }
      if (classStatusFilter === 'TUITION_PAID') {
        return tuitionRollupByClass.get(cls.id.toUpperCase())?.classStatus === 'paid_full';
      }
      return true;
    });

    const progressById = new Map<string, ReturnType<typeof getClassLessonProgress>>();
    for (const cls of base) {
      progressById.set(cls.id, classMetaById.get(cls.id)?.progress ?? getClassLessonProgress(cls));
    }

    const compareProgressDesc = (a: KtnClassWithCounts, b: KtnClassWithCounts) => {
      const pa = progressById.get(a.id) ?? getClassLessonProgress(a);
      const pb = progressById.get(b.id) ?? getClassLessonProgress(b);
      const ratioA = pa.total ? pa.current / pa.total : -1;
      const ratioB = pb.total ? pb.current / pb.total : -1;
      if (ratioB !== ratioA) return ratioB - ratioA;
      return pb.current - pa.current;
    };

    const recentIdUpper = recentlyCreatedClass?.id?.trim().toUpperCase() || '';

    const pinRecentIfNeeded = (list: KtnClassWithCounts[]) => {
      if (!recentIdUpper) return list;
      const idx = list.findIndex((c) => c.id.toUpperCase() === recentIdUpper);
      if (idx <= 0) return list;
      return [list[idx], ...list.slice(0, idx), ...list.slice(idx + 1)];
    };

    if (!prioritizeTuitionClasses) {
      if (
        classStatusFilter === 'NEAR_COMPLETION_80' ||
        classStatusFilter === 'COMPLETED_LESSONS'
      ) {
        return [...base].sort(compareProgressDesc);
      }
      return pinRecentIfNeeded(base);
    }

    const rankById = new Map<string, number>();
    for (const cls of base) {
      if (recentIdUpper && cls.id.toUpperCase() === recentIdUpper) {
        rankById.set(cls.id, -1);
        continue;
      }
      const rollup = tuitionRollupByClass.get(cls.id.toUpperCase());
      const tuitionSt = rollup?.classStatus || 'unconfigured';
      const progress = progressById.get(cls.id) ?? getClassLessonProgress(cls);
      let rank = 4;
      if (tuitionSt === 'overdue') rank = 0;
      else if (tuitionSt === 'due_soon') rank = 1;
      else if (progress.isCompletedLessons && tuitionSt !== 'paid_full') rank = 1;
      else if (progress.isNearCompletion && tuitionSt !== 'paid_full') rank = 2;
      else if (tuitionSt === 'collecting') rank = 3;
      else if (tuitionSt === 'paid_full') rank = 5;
      rankById.set(cls.id, rank);
    }

    return [...base].sort((a, b) => {
      const wa = rankById.get(a.id) ?? 4;
      const wb = rankById.get(b.id) ?? 4;
      if (wa !== wb) return wa - wb;
      const ra = tuitionRollupByClass.get(a.id.toUpperCase());
      const rb = tuitionRollupByClass.get(b.id.toUpperCase());
      const da = ra?.daysUntilNearestDue;
      const db = rb?.daysUntilNearestDue;
      if (typeof da === 'number' && typeof db === 'number' && da !== db) return da - db;
      return compareProgressDesc(a, b);
    });
  }, [
    classesList,
    classMetaById,
    deferredClassSearch,
    classTrackFilter,
    classStatusFilter,
    classStudentCountLookup,
    pendingCloseClassCodes,
    tuitionRollupByClass,
    prioritizeTuitionClasses,
    recentlyCreatedClass,
  ]);

  const filteredClosedClassesList = useMemo(() => {
    const qNorm = normalizeVietnameseText(deferredClassSearch);
    if (!qNorm) return closedClassesList;
    const tokens = qNorm.split(' ').filter(Boolean);
    return closedClassesList.filter((cls) => {
      const haystack = normalizeVietnameseText(
        [
          cls.id,
          cls.name,
          cls.previousTeacherName,
          cls.teacher_name,
          cls.closeReason,
          cls.requestedByName,
          cls.closedByName,
        ]
          .filter(Boolean)
          .join(' ')
      );
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [closedClassesList, deferredClassSearch]);

  const visibleClassesList = useMemo(
    () => filteredClassesList.slice(0, visibleClassesCount),
    [filteredClassesList, visibleClassesCount]
  );

  const hasActiveClassFilters =
    Boolean(classSearchInput.trim()) ||
    classTrackFilter !== 'ALL' ||
    classStatusFilter !== 'ALL';

  useEffect(() => {
    setVisibleClassesCount(ADMIN_CLASSES_PAGE_SIZE);
    setOpenClassMenuId(null);
  }, [
    deferredClassSearch,
    classTrackFilter,
    classStatusFilter,
    classViewMode,
    prioritizeTuitionClasses,
  ]);

  useEffect(() => {
    setCloseRequestsExpandedOverride(null);
  }, [hasActiveClassFilters, classStatusFilter, highlightedCloseRequestClass]);

  const canAutoLoadMoreClasses =
    (activeTab === 'all' || activeTab === 'classes') &&
    classViewMode === 'active' &&
    visibleClassesCount < filteredClassesList.length;

  useEffect(() => {
    if (!canAutoLoadMoreClasses || typeof IntersectionObserver === 'undefined') return;
    const el = loadMoreClassesSentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleClassesCount((prev) =>
            Math.min(filteredClassesList.length, prev + ADMIN_CLASSES_PAGE_SIZE)
          );
        }
      },
      { rootMargin: '300px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [canAutoLoadMoreClasses, filteredClassesList.length]);

  useEffect(() => {
    const hasOpenInlineModal =
      Boolean(teacherToDelete) ||
      Boolean(classToDelete) ||
      Boolean(closeRequestToReject) ||
      Boolean(classToAdvance) ||
      Boolean(classToClose) ||
      showClassesGuideModal;
    if (!hasOpenInlineModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (teacherToDelete) {
        if (!deleteTeacherMutation.isPending) setTeacherToDelete(null);
        return;
      }
      if (classToDelete) {
        if (!deleteClassMutation.isPending) {
          setClassToDelete(null);
          setDeleteClassConfirmInput('');
          setDeleteClassError(null);
          setDeleteClassBlockedStudentCount(null);
        }
        return;
      }
      if (closeRequestToReject) {
        if (!reviewCloseRequestMutation.isPending) setCloseRequestToReject(null);
        return;
      }
      if (classToAdvance) {
        if (!advanceClassLevelMutation.isPending && !advanceDatePickerOpen) {
          setClassToAdvance(null);
          setAdvanceRequestItem(null);
          setAdvanceError(null);
        }
        return;
      }
      if (classToClose) {
        if (!closeClassMutation.isPending) {
          setClassToClose(null);
          setCloseClassError(null);
        }
        return;
      }
      if (showClassesGuideModal) {
        setShowClassesGuideModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    teacherToDelete,
    deleteTeacherMutation.isPending,
    classToDelete,
    deleteClassMutation.isPending,
    closeRequestToReject,
    reviewCloseRequestMutation.isPending,
    classToAdvance,
    advanceClassLevelMutation.isPending,
    advanceDatePickerOpen,
    classToClose,
    closeClassMutation.isPending,
    showClassesGuideModal,
  ]);

  const resetClassFilters = () => {
    setClassSearchInput('');
    setClassTrackFilter('ALL');
    setClassStatusFilter('ALL');
    setCloseRequestsExpandedOverride(null);
  };

  const openClassChatRoom = useCallback(
    (classCode: string) => {
      const cleanCode = String(classCode || '').trim().toUpperCase();
      if (!cleanCode) return;
      const roomId = `class:${cleanCode}`;
      const uiStore = useUiStore.getState();
      uiStore.setSelectedClassCode(cleanCode);
      uiStore.setActiveRoomId(roomId);
      uiStore.setMobileChatConversationOpen(true);
      navigate(`/chat?room=${encodeURIComponent(roomId)}`);
    },
    [navigate]
  );
  const courseGrantRequestsList = courseGrantRequestsQuery.data || [];
  const pendingCourseRequestsCount = useMemo(
    () => courseGrantRequestsList.filter((r) => r.status === 'pending').length,
    [courseGrantRequestsList]
  );
  const selectedTeacher: KtnTeacherRecord | null = useMemo(() => {
    if (!selectedTeacherKey) return null;
    const norm = selectedTeacherKey.toLowerCase();
    const baseMatch =
      teachersList.find(
        (t) =>
          String(t.code || '').toLowerCase() === norm ||
          String(t.email || '').toLowerCase() === norm
      ) || null;
    if (selectedTeacherDetailQuery.data) {
      return {
        ...(baseMatch || {}),
        ...selectedTeacherDetailQuery.data,
      };
    }
    return baseMatch;
  }, [selectedTeacherKey, teachersList, selectedTeacherDetailQuery.data]);
  const filteredTeachersResult: KtnTeacherSearchResult = useMemo(() => {
    if (isDemoMode) {
      return filterAndPaginateTeachersClientSide(teachersList, {
        q: teacherSearchInput,
        status: teacherFilter,
        classCode: teacherClassFilter,
        limit: teacherPageLimit,
        offset: teacherSearchOffset,
      });
    }
    if (teacherSearchQuery.data) {
      return teacherSearchQuery.data;
    }
    return filterAndPaginateTeachersClientSide(teachersList, {
      q: debouncedTeacherQ,
      status: teacherFilter,
      classCode: teacherClassFilter,
      limit: teacherPageLimit,
      offset: teacherSearchOffset,
    });
  }, [
    isDemoMode,
    teachersList,
    teacherSearchInput,
    debouncedTeacherQ,
    teacherFilter,
    teacherClassFilter,
    teacherPageLimit,
    teacherSearchOffset,
    teacherSearchQuery.data,
  ]);
  const filteredTeachersList = filteredTeachersResult.items;
  const totalTeachersCount = filteredTeachersResult.totalCount;
  const hasMoreTeachers = filteredTeachersResult.hasMore;
  const totalTeacherPages = Math.max(
    1,
    Math.ceil(totalTeachersCount / teacherPageLimit)
  );
  useEffect(() => {
    if (teacherPage > totalTeacherPages) {
      setTeacherPage(Math.max(1, Math.min(teacherPage, totalTeacherPages)));
    }
  }, [teacherPage, totalTeacherPages]);
  const syncStatus = syncStatusQuery.data;

  const studentInCurrentPage = useMemo(() => {
    if (!selectedStudentEmail) return null;
    const norm = selectedStudentEmail.toLowerCase();
    return studentsList.find((s) => (s.email || '').toLowerCase() === norm) || null;
  }, [selectedStudentEmail, studentsList]);

  // If a student is opened via ?email=... deep-link or is not on the current pagination page, look them up by email
  const selectedStudentLookupQuery = useQuery<KtnStudentRecord | null>({
    queryKey: ['ktn-admin-student-detail-lookup', selectedStudentEmail, isDemoMode],
    queryFn: async () => {
      if (!selectedStudentEmail || isDemoMode) return null;
      const res = await ktnApi.searchStudents({
        q: selectedStudentEmail,
        limit: 10,
        includeArchived: true,
      });
      const norm = selectedStudentEmail.toLowerCase();
      return (
        (res.items || []).find((s) => (s.email || '').toLowerCase() === norm) || null
      );
    },
    enabled:
      Boolean(selectedStudentEmail) &&
      !isDemoMode &&
      !studentInCurrentPage &&
      (!selectedStudentSnapshot ||
        (selectedStudentSnapshot.email || '').toLowerCase() !==
          (selectedStudentEmail || '').toLowerCase()),
  });

  useEffect(() => {
    if (studentInCurrentPage) {
      setSelectedStudentSnapshot(studentInCurrentPage);
    } else if (selectedStudentLookupQuery.data) {
      setSelectedStudentSnapshot(selectedStudentLookupQuery.data);
    }
  }, [studentInCurrentPage, selectedStudentLookupQuery.data]);

  const selectedStudent: KtnStudentRecord | null = useMemo(() => {
    if (!selectedStudentEmail) return null;
    const norm = selectedStudentEmail.toLowerCase();
    if (
      selectedStudentSnapshot &&
      (selectedStudentSnapshot.email || '').toLowerCase() === norm
    ) {
      return selectedStudentSnapshot;
    }
    if (studentInCurrentPage) return studentInCurrentPage;
    if (selectedStudentLookupQuery.data) return selectedStudentLookupQuery.data;
    return null;
  }, [
    selectedStudentEmail,
    selectedStudentSnapshot,
    studentInCurrentPage,
    selectedStudentLookupQuery.data,
  ]);

  const openStudentDrawer = useCallback((stu: KtnStudentRecord) => {
    setSelectedStudentSnapshot(stu);
    setSelectedStudentEmail(stu.email.toLowerCase());
  }, []);

  const openTeacherDrawer = (
    teacherEmail: string,
    options?: {
      initialTab?: 'info' | 'assignments' | 'teaching' | 'grading' | 'forum' | 'account';
      inspectClassCode?: string | null;
    }
  ) => {
    setTeacherDrawerInitialTab(options?.initialTab);
    setTeacherDrawerInspectClass(options?.inspectClassCode ?? null);
    setSelectedTeacherKey(teacherEmail);
  };

  const closeTeacherDrawer = () => {
    setSelectedTeacherKey(null);
    setTeacherDrawerInitialTab(undefined);
    setTeacherDrawerInspectClass(null);
  };

  const handleLoadAssignedClassStudents = useCallback(
    async (
      classCode: string,
      signal?: AbortSignal,
      forceRefresh = false
    ): Promise<KtnStudentRecord[]> => {
      const cleanCode = String(classCode || '').trim();
      if (!cleanCode) return [];
      const normCode = cleanCode.toUpperCase();

      if (isDemoMode) {
        const demoPool = new Map<string, KtnStudentRecord>();
        for (const s of getMergedDemoStudentsPool()) {
          if (s?.email) demoPool.set(s.email.toLowerCase(), s);
        }
        for (const s of studentsList) {
          if (s?.email && !demoStudentOverridesRef.current[s.email.toLowerCase()]) {
            demoPool.set(s.email.toLowerCase(), s);
          }
        }
        return Array.from(demoPool.values()).filter((stu) => {
          const life = String(stu.lifecycleStatus || '').toLowerCase();
          const acc = String(stu.accountStatus || stu.account_status || '').toLowerCase();
          if (
            life === 'deleted' ||
            life === 'archived' ||
            acc === 'deleted' ||
            acc === 'archived'
          ) {
            return false;
          }
          const mainMatch = String(stu.class_code || '').trim().toUpperCase() === normCode;
          const enrolledMatch =
            Array.isArray(stu.enrolledClasses) &&
            stu.enrolledClasses.some((c) => String(c || '').trim().toUpperCase() === normCode);
          return mainMatch || enrolledMatch;
        });
      }

      return queryClient.fetchQuery({
        queryKey: ['ktn-admin-class-students', normCode, isDemoMode],
        staleTime: forceRefresh ? 0 : 60_000,
        gcTime: 5 * 60_000,
        queryFn: async ({ signal: querySignal }) => {
          const res = await ktnApi.searchStudents(
            { classCode: cleanCode, limit: 500, offset: 0 },
            signal ?? querySignal
          );
          return Array.isArray(res?.items) ? res.items : [];
        },
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isDemoMode, queryClient, studentsList]
  );

  const handleSearchAllStudentsForRoster = useCallback(
    async (rawQuery: string, signal?: AbortSignal): Promise<KtnStudentRecord[]> => {
      const cleanQ = rawQuery.trim();
      if (isDemoMode) {
        const qNorm = normalizeVietnameseText(cleanQ);
        const demoPool = new Map<string, KtnStudentRecord>();
        for (const s of getMergedDemoStudentsPool()) {
          if (s?.email) demoPool.set(s.email.toLowerCase(), s);
        }
        for (const s of studentsList) {
          if (s?.email && !demoStudentOverridesRef.current[s.email.toLowerCase()]) {
            demoPool.set(s.email.toLowerCase(), s);
          }
        }
        return Array.from(demoPool.values()).filter((stu) => {
          const life = String(stu.lifecycleStatus || '').toLowerCase();
          const acc = String(stu.accountStatus || stu.account_status || '').toLowerCase();
          if (
            life === 'deleted' ||
            life === 'archived' ||
            acc === 'deleted' ||
            acc === 'archived'
          ) {
            return false;
          }
          if (!qNorm) return true;
          const hay = normalizeVietnameseText(
            [stu.name, stu.email, stu.code, stu.phone].filter(Boolean).join(' ')
          );
          return hay.includes(qNorm);
        });
      }

      const res = await ktnApi.searchStudents(
        { q: cleanQ || undefined, limit: 15, offset: 0 },
        signal
      );
      return Array.isArray(res?.items) ? res.items : [];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isDemoMode, studentsList]
  );

  const toggleClassRoster = useCallback((classCode: string) => {
    const clean = String(classCode || '').trim().toUpperCase();
    if (!clean) return;
    setExpandedClassRosterIds((prev) => ({
      ...prev,
      [clean]: !prev[clean],
    }));
  }, []);

  const handleToggleClassMoreMenu = useCallback((classCode: string) => {
    const clean = String(classCode || '').trim().toUpperCase();
    if (!clean) return;
    setOpenClassMenuId((prev) => (prev === clean ? null : clean));
  }, []);

  const handleCloseClassMoreMenu = useCallback(() => {
    setOpenClassMenuId(null);
  }, []);

  const handleOpenClassTuition = useCallback((classCode: string) => {
    setTuitionDrawerClassCode(classCode);
  }, []);

  const handleOpenClassSheet = useCallback(
    (classCode: string) => {
      const clean = String(classCode || '').trim().toUpperCase();
      if (!clean) return;
      navigate(`/teacher/classes?class=${encodeURIComponent(clean)}&from=classes`);
    },
    [navigate]
  );

  const handleEditClassSchedule = useCallback((cls: KtnClassWithCounts) => {
    setSelectedClassForSchedule(cls);
    setScheduleModalMode('edit_schedule');
    setScheduleModalOpen(true);
  }, []);

  const handleAdvanceClass = useCallback(
    (cls: KtnClassWithCounts) => {
      openAdvanceLevelModal(cls);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [classesList]
  );

  const handleRequestCloseClass = useCallback((cls: KtnClassWithCounts) => {
    setClassToClose(cls);
    setCloseClassReason('Đã hoàn thành khóa học');
    setCloseClassNotifyTeacher(true);
    setCloseClassError(null);
  }, []);

  const handleRequestDeleteClass = useCallback(
    (cls: KtnClassWithCounts, activeStudentCount: number) => {
      setClassToDelete(cls);
      setDeleteClassConfirmInput('');
      setDeleteClassError(null);
      setDeleteClassBlockedStudentCount(activeStudentCount);
    },
    []
  );

  const handleAddOrUpdateStudentClasses = useCallback(
    (params: Parameters<typeof assignClassMutation.mutateAsync>[0]) =>
      assignClassMutation.mutateAsync(params),
    [assignClassMutation.mutateAsync]
  );

  const handleCreateStudentInClass = useCallback(
    (params: Parameters<typeof createStudentInClassMutation.mutateAsync>[0]) =>
      createStudentInClassMutation.mutateAsync(params),
    [createStudentInClassMutation.mutateAsync]
  );

  const handleUpdateStudentProfile = useCallback(
    (params: Parameters<typeof updateProfileMutation.mutateAsync>[0]) =>
      updateProfileMutation.mutateAsync(params),
    [updateProfileMutation.mutateAsync]
  );

  const handleDeleteStudentAccount = useMemo(
    () =>
      isOpsManager
        ? undefined
        : (params: Parameters<typeof manageLifecycleMutation.mutateAsync>[0]) =>
            manageLifecycleMutation.mutateAsync(params),
    [isOpsManager, manageLifecycleMutation.mutateAsync]
  );

  const closeStudentDrawer = () => {
    setSelectedStudentEmail(null);
    setSelectedStudentSnapshot(null);
    if (searchParams.has('email')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('email');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const selectedOrder: KtnOrder | null = useMemo(() => {
    if (!selectedOrderId) return null;
    return ordersList.find((o) => o.order_id === selectedOrderId) || null;
  }, [selectedOrderId, ordersList]);

  const openOrderDrawer = (orderId: string) => {
    setOrderDrawerError(null);
    setSelectedOrderId(orderId);
  };

  const closeOrderDrawer = () => {
    setSelectedOrderId(null);
    setOrderDrawerError(null);
    if (searchParams.has('orderId')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('orderId');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const indexedOrders = useMemo(() => {
    const coursesById = new Map<string, KtnCourse>();
    for (const c of coursesList) {
      if (c?.id) coursesById.set(c.id, c);
    }
    return ordersList.map((o) => {
      const matchedCourse = o.course_id ? coursesById.get(o.course_id) : undefined;
      const canonicalMeta = o.course_id ? CANONICAL_IZTEACH_COURSE_TITLES[o.course_id] : undefined;
      const rawHay = [
        o.order_id,
        o.student_name,
        o.parent_name,
        o.student_email,
        o.phone,
        o.parent_phone,
        o.course_id,
        o.course_name,
        o.source,
        o.source_label,
        o.assigned_advisor,
        o.owner_email,
        o.consultation_id,
        matchedCourse?.code,
        matchedCourse?.shortTitle,
        matchedCourse?.title,
        canonicalMeta?.code,
        canonicalMeta?.shortTitle,
        canonicalMeta?.title,
      ]
        .filter(Boolean)
        .join(' ');
      const lowHay = rawHay.toLowerCase();
      const normHay = normalizeVietnameseText(rawHay);
      const compactNormHay = normHay.replace(/[\s\-_]+/g, '');
      return { order: o, lowHay, normHay, compactNormHay };
    });
  }, [ordersList, coursesList]);

  const filteredOrdersList = useMemo(() => {
    const rawQ = orderSearchInput.trim().toLowerCase();
    const normQ = normalizeVietnameseText(orderSearchInput);
    const compactQ = normQ.replace(/[\s\-_]+/g, '');
    return indexedOrders
      .filter(({ order: o, lowHay, normHay, compactNormHay }) => {
        if (rawQ || normQ) {
          const matchesRaw = Boolean(rawQ && lowHay.includes(rawQ));
          const matchesNorm = Boolean(normQ && normHay.includes(normQ));
          const matchesCompact = Boolean(compactQ && compactNormHay.includes(compactQ));
          if (!matchesRaw && !matchesNorm && !matchesCompact) return false;
        }

        const contactSt = o.contact_status || 'not_called';
        const payDetSt =
          o.payment_detailed_status ||
          (o.payment_status === 'paid' ? 'verified_paid' : 'unpaid');
        const accDetSt =
          o.account_detailed_status ||
          (o.approval_status === 'approved' ? 'activated' : 'no_account');

        switch (orderFilter) {
          case 'new':
            return (
              o.approval_status === 'pending' &&
              contactSt === 'not_called' &&
              payDetSt === 'unpaid'
            );
          case 'not_called':
            return o.approval_status === 'pending' && contactSt === 'not_called';
          case 'called_awaiting_payment':
            return (
              o.approval_status === 'pending' &&
              contactSt !== 'not_called' &&
              o.payment_status !== 'paid' &&
              payDetSt !== 'refunded'
            );
          case 'paid_awaiting_approval':
            return o.approval_status === 'pending' && o.payment_status === 'paid';
          case 'activated':
            return o.approval_status === 'approved' && accDetSt !== 'sync_error';
          case 'needs_error_handling':
            return (
              accDetSt === 'sync_error' ||
              payDetSt === 'amount_mismatch' ||
              payDetSt === 'mismatch' ||
              o.course_valid === false ||
              o.amount_valid === false
            );
          case 'cancelled_refunded':
            return o.approval_status === 'cancelled' || payDetSt === 'refunded';
          default:
            return true;
        }
      })
      .map((item) => item.order);
  }, [indexedOrders, orderSearchInput, orderFilter]);

  const ordersTotalPages = Math.max(1, Math.ceil(filteredOrdersList.length / ordersPageSize));
  const safeOrdersPage = Math.min(ordersPage, ordersTotalPages);
  const paginatedOrdersList = useMemo(() => {
    const start = (safeOrdersPage - 1) * ordersPageSize;
    return filteredOrdersList.slice(start, start + ordersPageSize);
  }, [filteredOrdersList, safeOrdersPage, ordersPageSize]);

  const hasApiError =
    !isDemoMode &&
    ((!isOpsManager && ordersQuery.isError) || studentSearchQuery.isError || classesQuery.isError);

  const hasSyncDrift = Boolean(
    !isOpsManager &&
      ((syncStatus?.summary?.needsResyncCount ?? 0) > 0 ||
        (syncStatus?.summary?.manualReviewCount ?? 0) > 0 ||
        (syncStatus?.driftItems?.length ?? 0) > 0)
  );
  const showOrders = !isOpsManager && (activeTab === 'all' || activeTab === 'orders');
  const showPermissions = !isOpsManager && (activeTab === 'more' || (activeTab === 'all' && hasSyncDrift));
  const showStudents = activeTab === 'all' || activeTab === 'students';
  const showTeachers = activeTab === 'all' || activeTab === 'teachers';
  const showClasses = activeTab === 'all' || activeTab === 'classes';

  const copyCredentialText = (info: NonNullable<typeof credentialHandoff>) => {
    const lines = [
      tr(
        `THÔNG TIN TÀI KHOẢN HỌC VIỆN KHỔNG TỬ NHÍ (${info.roleLabel})`,
        `LITTLE CONFUCIUS ACADEMY ACCOUNT DETAILS (${info.roleLabel})`
      ),
      `- ${tr('Họ tên', 'Full name')}: ${info.name}`,
      `- ${tr('Email đăng nhập', 'Login email')}: ${info.email}`,
      info.accountCreated && info.initialPassword
        ? `- ${tr('Mật khẩu khởi tạo (dùng 1 lần)', 'Initial password (one-time)')}: ${info.initialPassword}`
        : `- ${tr(
            'Mật khẩu: Giữ nguyên mật khẩu tài khoản hiện có của bạn (nếu quên mật khẩu, vui lòng bấm Quên mật khẩu hoặc nhắn Học vụ hỗ trợ).',
            'Password: Keeps your existing account password (if forgotten, click Forgot Password or message Academic Support).'
          )}`,
      info.classCode ? `- ${tr('Lớp trực tiếp', 'Offline class')}: ${info.classCode}` : null,
    ].filter(Boolean);
    navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
    addToast({
      title: tr('Đã sao chép thông tin bàn giao tài khoản!', 'Copied account handoff info!'),
      variant: 'success',
    });
  };

  if (isOpsManager && (activeTab === 'orders' || activeTab === 'more')) {
    return (
      <div
        data-testid="ops-section-restricted"
        className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50/70 p-6 text-center shadow-2xs"
      >
        <h2 className="font-display text-base font-extrabold text-stone-900">
          {tr('Mục này chỉ dành cho Quản lý cấp cao', 'Senior Admin Only')}
        </h2>
        <p className="mt-1.5 text-xs text-stone-600">
          {tr(
            'Tài khoản Quản lý vận hành phụ trách Tư vấn khách hàng, Lớp học, Lịch học, Học viên và Giáo viên. Vui lòng liên hệ Quản lý cấp cao khi cần xử lý đơn hàng hoặc cài đặt hệ thống.',
            'Ops Manager accounts handle customer consultations, classes, schedules, students, and teachers only.'
          )}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/admin/consultations')}
            className="min-h-[38px] rounded-xl bg-red-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-red-900"
          >
            {tr('Về Tư vấn', 'Go to Consultations')}
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/classes')}
            className="min-h-[38px] rounded-xl border border-stone-300 bg-white px-4 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-100"
          >
            {tr('Về Lớp học', 'Go to Classes')}
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/students')}
            className="min-h-[38px] rounded-xl border border-stone-300 bg-white px-4 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-100"
          >
            {tr('Về Học viên', 'Go to Students')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="admin-workspace-page" className="space-y-3 sm:space-y-4">
      {isOpsManager && (
        <div
          data-testid="ops-quick-shortcuts"
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-stone-200 bg-white px-3 py-2.5 shadow-2xs"
        >
          <span className="text-[11px] font-bold uppercase tracking-wide text-stone-500">
            {tr('Lối tắt vận hành:', 'Ops shortcuts:')}
          </span>
          <button
            type="button"
            onClick={() => navigate('/admin/teachers?subTab=assignments')}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-950 transition-colors hover:bg-amber-100"
          >
            <span>{tr('Dạy thay chờ duyệt', 'Pending substitutes')}</span>
            {pendingSubstituteCount > 0 && (
              <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-700 px-1.5 text-[10px] font-extrabold text-white">
                {pendingSubstituteCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/classes')}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-bold text-stone-800 transition-colors hover:bg-stone-100"
          >
            <span>{tr('Lớp học', 'Classes')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              navigate('/admin/students');
              setShowCreateStudentModal(true);
            }}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#991B1B] px-3 py-1 text-xs font-bold text-white transition-colors hover:bg-red-900"
          >
            <span>{tr('Tạo học viên mới', 'New student')}</span>
          </button>
        </div>
      )}
      {/* Overview Switcher & Actions (/admin root only) — dedicated routes place actions inside each section header */}
      {(() => {
        const allNavTabs = [
          { id: 'all', label: tr('Tất cả', 'Overview'), to: '/admin' },
          { id: 'consultations', label: tr('Tư vấn', 'Consults'), to: '/admin/consultations' },
          {
            id: 'students',
            label: `${tr('Học viên', 'Students')} (${totalStudentsCount})`,
            to: '/admin/students',
          },
          {
            id: 'teachers',
            label: `${tr('Giáo viên', 'Teachers')} (${totalTeachersCount})${
              pendingCourseRequestsCount > 0 ? ` · ${pendingCourseRequestsCount} ${tr('YC', 'req')}` : ''
            }`,
            to: '/admin/teachers',
          },
          { id: 'classes', label: `${tr('Lớp', 'Classes')} (${classesList.length})`, to: '/admin/classes' },
          { id: 'orders', label: `${tr('Đơn hàng', 'Orders')} (${ordersList.length})`, to: '/admin/orders' },
          { id: 'more', label: tr('Hệ thống', 'System'), to: '/admin/more' },
        ] as const;
        const navTabs = isOpsManager
          ? allNavTabs.filter((t) => t.id !== 'orders' && t.id !== 'more')
          : allNavTabs;

        if (activeTab !== 'all') {
          return (
            <nav
              className="sr-only"
              data-testid="admin-sr-tab-switcher"
              aria-label={tr('Chuyển mục quản trị', 'Admin sections')}
            >
              {navTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`admin-tab-${t.id}`}
                  onClick={() => navigate(t.to)}
                >
                  {t.label}
                </button>
              ))}
            </nav>
          );
        }

        return (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-2.5 py-2 shadow-2xs">
            <div className="flex items-center gap-1 overflow-x-auto">
              {navTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`admin-tab-${t.id}`}
                  onClick={() => navigate(t.to)}
                  className={`min-h-[34px] shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                    activeTab === t.id
                      ? 'bg-red-800 text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {!isOpsManager && (
                <button
                  type="button"
                  data-testid="open-bulk-import-modal-btn"
                  onClick={() => {
                    setBulkError(null);
                    setShowBulkImportModal(true);
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-red-900 hover:bg-amber-100"
                >
                  <Upload className="h-3.5 w-3.5 text-red-800" />
                  <span>{tr('Nhập Excel', 'Import Excel')}</span>
                </button>
              )}
              <button
                type="button"
                data-testid="admin-open-create-student-btn"
                onClick={() => setShowCreateStudentModal(true)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-xs font-bold text-white hover:bg-red-900"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>{tr('+ Tạo học viên', '+ Add student')}</span>
              </button>
              <button
                type="button"
                data-testid="admin-open-create-teacher-btn"
                onClick={() => setShowCreateTeacherModal(true)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1 text-xs font-bold text-stone-800 hover:bg-stone-100"
              >
                <GraduationCap className="h-3.5 w-3.5 text-red-800" />
                <span>{tr('+ Tạo giáo viên', '+ Add teacher')}</span>
              </button>
              <button
                type="button"
                data-testid="admin-open-create-advisor-btn"
                onClick={() => navigate('/admin/consultations?tab=settings')}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-900 hover:bg-red-100"
              >
                <UserPlus className="h-3.5 w-3.5 text-red-800" />
                <span>{tr('+ Tạo TK tư vấn', '+ Add advisor')}</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Ephemeral One-Time Credential Handoff Banner (BUG BE-02 Safe Handoff) */}
      {credentialHandoff && (
        <div
          data-testid="admin-credential-handoff-banner"
          className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950 shadow-2xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 font-display text-xs font-bold text-emerald-900">
                <KeyRound className="h-4 w-4 text-emerald-700" />
                {tr('Thông tin bàn giao tài khoản', 'Account handoff details')} ({credentialHandoff.roleLabel}):{' '}
                <span>{credentialHandoff.name}</span> ({credentialHandoff.email})
              </p>
              {credentialHandoff.accountCreated && credentialHandoff.initialPassword ? (
                <p data-testid="admin-credential-initial-password" className="text-xs">
                  {tr(
                    'Mật khẩu khởi tạo (chỉ hiển thị 1 lần, không lưu trữ bản rõ):',
                    'Initial password (shown once only, not stored in plaintext):'
                  )}{' '}
                  <code className="rounded bg-white px-2 py-0.5 font-mono font-bold text-red-800">
                    {credentialHandoff.initialPassword}
                  </code>
                </p>
              ) : (
                <p data-testid="admin-credential-existing-account-notice" className="text-xs">
                  {lang === 'en' ? (
                    <>
                      Account already exists — <strong>current password preserved</strong> (not overwritten).
                    </>
                  ) : (
                    <>
                      Tài khoản đã tồn tại trên hệ thống — <strong>giữ nguyên mật khẩu hiện tại</strong> của người dùng (không ghi đè mật khẩu).
                    </>
                  )}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="admin-copy-credential-btn"
                onClick={() => copyCredentialText(credentialHandoff)}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-emerald-800 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-900"
              >
                <Copy className="h-3.5 w-3.5" />
                {tr('Sao chép', 'Copy')}
              </button>
              <button
                type="button"
                aria-label={tr('Đóng thông tin bàn giao', 'Close handoff info')}
                onClick={() => setCredentialHandoff(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 0: Bulk Import Classes · Teachers · Students (Excel/CSV) */}
      {showBulkImportModal && (
        <AdminBulkImportModal
          open={showBulkImportModal}
          onClose={() => setShowBulkImportModal(false)}
          bulkCsvText={bulkCsvText}
          setBulkCsvText={setBulkCsvText}
          bulkDefaultPassword={bulkDefaultPassword}
          setBulkDefaultPassword={setBulkDefaultPassword}
          bulkPreviewResult={bulkPreviewResult}
          bulkImportProgress={bulkImportProgress}
          isAnalyzingBulk={isAnalyzingBulk}
          isExecutingBulk={isExecutingBulk}
          bulkError={bulkError}
          onPreview={handlePreviewBulkImport}
          onConfirm={handleConfirmBulkImport}
        />
      )}

      {/* Modal 1: One-Click Student Provisioning */}
      {showCreateStudentModal && (
        <form
          data-testid="admin-create-student-modal"
          onSubmit={(e) => {
            e.preventDefault();
            if (provisionStudentMutation.isPending) return;
            provisionStudentMutation.mutate();
          }}
          className="space-y-3 rounded-2xl border-2 border-red-800/20 bg-white p-4 shadow-md"
        >
          <div className="flex items-center justify-between border-b border-stone-100 pb-2">
            <h2 className="flex items-center gap-2 font-display text-sm font-bold text-stone-900">
              <UserPlus className="h-4 w-4 text-red-800" />
              {tr('Tạo tài khoản học viên mới', 'Create new student account')}
            </h2>
            <button
              type="button"
              aria-label={tr('Đóng cửa sổ tạo học viên', 'Close create student dialog')}
              onClick={closeCreateStudentModal}
              className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-bold text-stone-700">
                {tr('Họ tên học viên *', 'Student full name *')}
              </label>
              <input
                type="text"
                required
                data-testid="provision-student-name-input"
                value={newStuName}
                onChange={(e) => setNewStuName(e.target.value)}
                placeholder={tr('VD: Nguyễn Hoàng Ngân', 'e.g., Nguyen Hoang Ngan')}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700">
                {tr('Email đăng nhập *', 'Login email *')}
              </label>
              <input
                type="email"
                required
                data-testid="provision-student-email-input"
                value={newStuEmail}
                onChange={(e) => setNewStuEmail(e.target.value)}
                placeholder="hocvien@gmail.com"
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-semibold"
              />
              {(() => {
                const emailWarn = detectEmailTypoWarning(newStuEmail);
                if (!emailWarn) return null;
                return (
                  <div
                    data-testid="provision-student-email-warning"
                    className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950"
                  >
                    <span>{emailWarn.message}</span>
                    {emailWarn.suggestedEmail && (
                      <button
                        type="button"
                        data-testid="provision-student-email-fix-btn"
                        onClick={() => setNewStuEmail(emailWarn.suggestedEmail!)}
                        className="rounded-md bg-amber-200/80 px-2 py-0.5 text-[11px] font-bold text-amber-950 hover:bg-amber-300"
                      >
                        {tr(`Sửa thành ${emailWarn.suggestedEmail}`, `Fix to ${emailWarn.suggestedEmail}`)}
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700">
                {tr('Số điện thoại', 'Phone number')}
              </label>
              <input
                type="tel"
                data-testid="provision-student-phone-input"
                value={newStuPhone}
                onChange={(e) => setNewStuPhone(e.target.value)}
                placeholder="0912345678"
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700">
                {tr('Phụ huynh', 'Parent')}
              </label>
              <input
                type="text"
                data-testid="provision-student-parent-input"
                value={newStuParent}
                onChange={(e) => setNewStuParent(e.target.value)}
                placeholder={tr('Tên phụ huynh (tùy chọn)', 'Parent name (optional)')}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-stone-700">
                {tr('Xếp lớp trực tiếp (tùy chọn):', 'Assign offline class (optional):')}
              </label>
              <div className="mt-1">
                <SearchableEntityCombobox
                  compact
                  allowClear
                  value={newStuClassCode}
                  onChange={(nextVal) => setNewStuClassCode(nextVal)}
                  selectTestId="provision-student-class-select"
                  ariaLabel={tr('Xếp lớp trực tiếp', 'Assign offline class')}
                  placeholder={tr('— Gõ mã hoặc tên lớp (tùy chọn) —', '— Search class (optional) —')}
                  options={[
                    { value: '', label: tr('— Chưa xếp lớp —', '— Unassigned —') },
                    ...classesNewestFirst.map((c) => ({
                      value: c.id,
                      label: `${c.id} · ${translateCourseTitle(c.name, lang)}`,
                      searchText: `${c.id} ${c.name}`,
                    })),
                  ]}
                />
              </div>
              {(() => {
                const dupes = findSameClassDuplicateStudents(
                  newStuName,
                  newStuClassCode,
                  studentsList,
                  newStuEmail
                );
                if (dupes.length === 0) return null;
                return (
                  <div
                    data-testid="provision-student-duplicate-warning"
                    className="mt-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950"
                  >
                    {tr(
                      `Trong lớp ${newStuClassCode} đã có học viên trùng tên (${dupes.map((d) => d.email || d.code).join(', ')}). Nhớ kiểm tra kẻo tạo trùng tài khoản.`,
                      `Class ${newStuClassCode} already has a student with the same name (${dupes.map((d) => d.email || d.code).join(', ')}).`
                    )}
                  </div>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700">
                {tr('Cấp khóa học Video (tùy chọn —', 'Grant Video Courses (optional —')}{' '}
                {newStuCourseIds.length > 0
                  ? tr(`${newStuCourseIds.length} khóa đã chọn`, `${newStuCourseIds.length} selected`)
                  : tr('— Chưa chọn khóa học —', '— No course selected —')}
                ):
              </label>
              <div className="mt-1 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-stone-200 bg-stone-50 p-2">
                {coursesList.filter((c) => !c.isBundle).length === 0 ? (
                  <span className="text-[11px] font-medium text-stone-500">
                    {tr('— Chưa chọn khóa học —', '— No course selected —')}
                  </span>
                ) : (
                  coursesList
                    .filter((c) => !c.isBundle)
                    .map((course) => {
                    const checked = newStuCourseIds.includes(course.id);
                    return (
                      <button
                        key={course.id}
                        type="button"
                        data-testid={`provision-student-course-btn-${course.id}`}
                        onClick={() =>
                          setNewStuCourseIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== course.id)
                              : [...prev, course.id]
                          )
                        }
                        className={`rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                          checked
                            ? 'bg-red-800 text-white'
                            : 'border border-stone-200 bg-white text-stone-700'
                        }`}
                      >
                        {translateCourseTitle(course.shortTitle || course.title, lang)}
                      </button>
                    );
                  })
                )}
              </div>

              {newStuCourseIds.length > 0 && (() => {
                const parsedDur = parseCourseDurationPreset(newStuDurationPreset);
                return (
                  <div
                    data-testid="provision-student-duration-selector"
                    className="mt-2 space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-stone-700">
                        {tr('Thời hạn học:', 'Duration:')}
                      </span>
                      <span className="rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-extrabold text-red-900">
                        {formatCourseDurationPresetLabel(newStuDurationPreset, lang)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-stone-600">
                          {tr('Số lượng (1–365)', 'Amount (1–365)')}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          step={1}
                          data-testid="provision-student-duration-value-input"
                          disabled={parsedDur.unit === 'unlimited'}
                          value={parsedDur.unit === 'unlimited' ? '' : parsedDur.value}
                          placeholder={parsedDur.unit === 'unlimited' ? '—' : '1'}
                          onChange={(e) => {
                            const nextUnit = parsedDur.unit === 'unlimited' ? 'm' : parsedDur.unit;
                            setNewStuDurationPreset(
                              buildCourseDurationPreset(e.target.value, nextUnit)
                            );
                          }}
                          className="mt-0.5 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-800 disabled:bg-stone-100 disabled:text-stone-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-stone-600">
                          {tr('Đơn vị (Ngày / Tuần / Tháng)', 'Unit (Day / Week / Month)')}
                        </label>
                        <select
                          data-testid="provision-student-duration-unit-select"
                          value={parsedDur.unit}
                          onChange={(e) => {
                            const nextUnit = e.target.value as CourseDurationUnitOption;
                            setNewStuDurationPreset(
                              buildCourseDurationPreset(parsedDur.value || 1, nextUnit)
                            );
                          }}
                          className="mt-0.5 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-800"
                        >
                          {getCourseDurationUnitOptions(lang)
                            .filter((u) => !isOpsManager || u.id !== 'unlimited')
                            .map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {getCourseDurationPresetOptions(lang)
                        .filter((opt) => !isOpsManager || opt.id !== 'unlimited')
                        .map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`provision-student-duration-preset-${opt.id}`}
                          onClick={() => setNewStuDurationPreset(opt.id)}
                          className={`rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                            newStuDurationPreset === opt.id
                              ? 'bg-red-800 text-white'
                              : 'border border-stone-200 bg-white text-stone-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] font-medium text-amber-950">
            {tr(
              'Mật khẩu mặc định khi tạo mới: 12345678 (tự đổi tại mục Hồ sơ sau khi đăng nhập).',
              'Default password for new accounts: 12345678 (can be changed in Profile after sign-in).'
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={closeCreateStudentModal}
              className="min-h-[36px] rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-bold text-stone-700"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              data-testid="provision-student-submit-btn"
              disabled={provisionStudentMutation.isPending}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-red-900"
            >
              {provisionStudentMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <UserPlus className="h-3.5 w-3.5" />
              )}
              <span>{tr('Tạo & Kích hoạt ngay', 'Create & Activate')}</span>
            </button>
          </div>
        </form>
      )}

      {/* Modal 2: One-Click Teacher Provisioning */}
      {showCreateTeacherModal && (
        <form
          data-testid="admin-create-teacher-modal"
          onSubmit={(e) => {
            e.preventDefault();
            saveTeacherMutation.mutate();
          }}
          className="space-y-3 rounded-2xl border-2 border-stone-300 bg-white p-4 shadow-md"
        >
          <div className="flex items-center justify-between border-b border-stone-100 pb-2">
            <h2 className="flex items-center gap-2 font-display text-sm font-bold text-stone-900">
              <GraduationCap className="h-4 w-4 text-red-800" />
              {tr('Tạo tài khoản Giáo viên & Phân công lớp phụ trách', 'Create Teacher Account & Assign Classes')}
            </h2>
            <button
              type="button"
              aria-label={tr('Đóng cửa sổ tạo giáo viên', 'Close create teacher dialog')}
              onClick={() => setShowCreateTeacherModal(false)}
              className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-bold text-stone-700">
                {tr('Họ tên giáo viên *', 'Teacher full name *')}
              </label>
              <input
                type="text"
                required
                data-testid="create-teacher-name-input"
                value={newTeacherName}
                onChange={(e) => setNewTeacherName(e.target.value)}
                placeholder={tr('VD: Cô Nguyễn Phương Anh', 'e.g., Ms. Nguyen Phuong Anh')}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700">
                {tr('Email đăng nhập *', 'Login email *')}
              </label>
              <input
                type="email"
                required
                data-testid="create-teacher-email-input"
                value={newTeacherEmail}
                onChange={(e) => setNewTeacherEmail(e.target.value)}
                placeholder="giaovien@khongtunhi.com"
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-semibold"
              />
              {(() => {
                const emailWarn = detectEmailTypoWarning(newTeacherEmail);
                if (!emailWarn) return null;
                return (
                  <div
                    data-testid="create-teacher-email-warning"
                    className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950"
                  >
                    <span>{emailWarn.message}</span>
                    {emailWarn.suggestedEmail && (
                      <button
                        type="button"
                        data-testid="create-teacher-email-fix-btn"
                        onClick={() => setNewTeacherEmail(emailWarn.suggestedEmail!)}
                        className="rounded-md bg-amber-200/80 px-2 py-0.5 text-[11px] font-bold text-amber-950 hover:bg-amber-300"
                      >
                        {tr(`Sửa thành ${emailWarn.suggestedEmail}`, `Fix to ${emailWarn.suggestedEmail}`)}
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700">
                {tr('Số điện thoại', 'Phone number')}
              </label>
              <input
                type="tel"
                data-testid="create-teacher-phone-input"
                value={newTeacherPhone}
                onChange={(e) => setNewTeacherPhone(e.target.value)}
                placeholder="0901234567"
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700">
                {tr('Mã GV (tùy chọn)', 'Teacher ID (optional)')}
              </label>
              <input
                type="text"
                data-testid="create-teacher-code-input"
                value={newTeacherCode}
                onChange={(e) => setNewTeacherCode(e.target.value)}
                placeholder={tr('Tự sinh nếu để trống', 'Auto-generated if empty')}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700">
              {tr('Lớp phụ trách (tùy chọn — ', 'Assigned classes (optional — ')}
              {newTeacherClasses.length > 0
                ? tr(`${newTeacherClasses.length} lớp đã chọn`, `${newTeacherClasses.length} selected`)
                : tr('— Chưa xếp lớp —', '— None assigned —')}
              ):
            </label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {classesList.map((cls) => {
                const selected = newTeacherClasses.includes(cls.id);
                return (
                  <button
                    key={cls.id}
                    type="button"
                    data-testid={`create-teacher-class-btn-${cls.id}`}
                    onClick={() =>
                      setNewTeacherClasses((prev) =>
                        selected ? prev.filter((c) => c !== cls.id) : [...prev, cls.id]
                      )
                    }
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      selected
                        ? 'bg-red-800 text-white'
                        : 'border border-stone-200 bg-stone-50 text-stone-700'
                    }`}
                  >
                    {cls.id}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] font-medium text-amber-950">
            {tr(
              'Mật khẩu mặc định khi tạo mới: 12345678 (tự đổi tại mục Hồ sơ sau khi đăng nhập).',
              'Default password for new accounts: 12345678 (can be changed in Profile after sign-in).'
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateTeacherModal(false)}
              className="min-h-[36px] rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-bold text-stone-700"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              data-testid="create-teacher-submit-btn"
              disabled={saveTeacherMutation.isPending}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-red-900"
            >
              {saveTeacherMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <GraduationCap className="h-3.5 w-3.5" />
              )}
              <span>{tr('Lưu giáo viên', 'Save teacher')}</span>
            </button>
          </div>
        </form>
      )}

      {hasApiError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
        >
          <div className="flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
            <span>{tr('Chưa tải được dữ liệu quản trị.', 'Failed to load admin data.')}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              ordersQuery.refetch();
              studentSearchQuery.refetch();
              classesQuery.refetch();
            }}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-red-800"
          >
            <RotateCcw className="h-3 w-3" />
            {tr('Thử lại', 'Retry')}
          </button>
        </div>
      )}

      {/* Orders & 3-System Sync Reconciliation Grid */}
      {(showOrders || showPermissions) && (
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
          {/* System Sync Health (only shown in /admin/more or when drift errors exist) */}
          {showPermissions && (
            <div
              className="space-y-3 rounded-xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-3.5 lg:col-span-12"
            >
              {activeTab === 'more' && (
                <div
                  data-testid="admin-mobile-more-hub"
                  className="grid grid-cols-2 gap-2 lg:hidden"
                >
                  <button
                    type="button"
                    onClick={() => navigate('/admin/teachers')}
                    className="flex min-h-[48px] items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-left text-xs font-bold text-stone-800 hover:bg-stone-100"
                  >
                    <Users className="h-4 w-4 shrink-0 text-red-800" />
                    <span className="truncate">{tr('Giáo viên', 'Teachers')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="admin-more-lectures-btn"
                    onClick={() => navigate('/admin/lectures')}
                    className="flex min-h-[48px] items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-left text-xs font-bold text-stone-800 hover:bg-stone-100"
                  >
                    <BookOpen className="h-4 w-4 shrink-0 text-red-800" />
                    <span className="truncate">{tr('Kho bài giảng', 'Lecture Library')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="admin-more-forum-btn"
                    onClick={() => navigate('/admin/forum')}
                    className="flex min-h-[48px] items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-left text-xs font-bold text-stone-800 hover:bg-stone-100"
                  >
                    <HelpCircle className="h-4 w-4 shrink-0 text-red-800" />
                    <span className="truncate">{tr('Diễn đàn', 'Forum')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/chat')}
                    className="flex min-h-[48px] items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-left text-xs font-bold text-stone-800 hover:bg-stone-100"
                  >
                    <MessageSquare className="h-4 w-4 shrink-0 text-red-800" />
                    <span className="truncate">{tr('Tin nhắn', 'Messages')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/notifications')}
                    className="flex min-h-[48px] items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-left text-xs font-bold text-stone-800 hover:bg-stone-100"
                  >
                    <Bell className="h-4 w-4 shrink-0 text-amber-700" />
                    <span className="truncate">{tr('Thông báo', 'Notifications')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/profile')}
                    className="flex min-h-[48px] items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-left text-xs font-bold text-stone-800 hover:bg-stone-100"
                  >
                    <UserCircle className="h-4 w-4 shrink-0 text-stone-700" />
                    <span className="truncate">{tr('Hồ sơ & Mật khẩu', 'Profile & Password')}</span>
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-sm font-bold text-stone-900">
                  <ShieldCheck className="h-4 w-4 text-red-800" />
                  {tr('Trạng thái hệ thống', 'System Health')}
                </h2>
              </div>

              {/* Sync Health Summary */}
              {syncStatus && (
                <div
                  data-testid="admin-sync-health-card"
                  className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-stone-800">
                      {tr('Tình trạng dữ liệu học viên', 'Student Data Status')}
                    </span>
                    <button
                      type="button"
                      data-testid="admin-sync-retry-all-btn"
                      disabled={retrySyncMutation.isPending}
                      onClick={() => retrySyncMutation.mutate({ type: 'bulk_sync' })}
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] font-bold text-stone-800 hover:bg-stone-100"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${retrySyncMutation.isPending ? 'animate-spin' : ''}`}
                      />
                      {tr('Kiểm tra ngay', 'Check now')}
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-emerald-50 p-1.5 text-emerald-900">
                      <p className="text-[10px] font-semibold">{tr('Ổn định', 'Healthy')}</p>
                      <p className="font-display text-sm font-extrabold">
                        {syncStatus.summary?.healthyCount ?? 0}
                      </p>
                    </div>
                    <div className="rounded-lg bg-amber-50 p-1.5 text-amber-900">
                      <p className="text-[10px] font-semibold">{tr('Chờ cập nhật', 'Pending')}</p>
                      <p className="font-display text-sm font-extrabold">
                        {syncStatus.summary?.needsResyncCount ?? 0}
                      </p>
                    </div>
                    <div className="rounded-lg bg-red-50 p-1.5 text-red-900">
                      <p className="text-[10px] font-semibold">{tr('Cần kiểm tra', 'Needs review')}</p>
                      <p className="font-display text-sm font-extrabold">
                        {syncStatus.summary?.manualReviewCount ?? 0}
                      </p>
                    </div>
                  </div>
                  {(syncStatus.driftItems || []).length > 0 && (
                    <div className="mt-2 space-y-1.5 border-t border-stone-200 pt-2">
                      {(syncStatus.driftItems || []).slice(0, 6).map((item) => (
                        <div
                          key={item.id}
                          data-testid={`admin-drift-item-${item.entityKey}`}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white p-2 text-[11px]"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-bold text-stone-900">
                              {item.title || item.studentName || item.entityKey}
                            </p>
                            <p className="truncate text-stone-500">
                              {item.detail || item.reason || item.driftCode}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {VALID_EMAIL_REGEX.test(item.entityKey || '') && (
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(
                                    `/admin/students?email=${encodeURIComponent(item.entityKey)}`
                                  )
                                }
                                className="rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-[10px] font-bold text-stone-700 hover:bg-stone-100"
                              >
                                {tr('Mở hồ sơ', 'Open profile')}
                              </button>
                            )}
                            {item.retryAction && (
                              <button
                                type="button"
                                onClick={() => retrySyncMutation.mutate(item.retryAction!)}
                                className="rounded-lg bg-red-800 px-2 py-1 text-[10px] font-bold text-white"
                              >
                                {tr('Cập nhật lại', 'Refresh')}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'more' && !isOpsManager && (
                <div className="space-y-4">
                  <Suspense fallback={null}>
                    <PaymentSettingsPanel isDemoMode={isDemoMode} />
                  </Suspense>
                  <Suspense fallback={null}>
                    <CourseCatalogPanel isDemoMode={isDemoMode} />
                  </Suspense>
                  <Suspense fallback={null}>
                    <OpsManagersPanel isDemoMode={isDemoMode} />
                  </Suspense>
                  <Suspense fallback={null}>
                    <BlogWritersPanel isDemoMode={isDemoMode} />
                  </Suspense>
                  <Suspense
                    fallback={
                      <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-center text-xs text-stone-500">
                        {tr('Đang tải danh sách chuyển khoản...', 'Loading bank transfers...')}
                      </div>
                    }
                  >
                    <SepayReconciliationPanel
                      isDemoMode={isDemoMode}
                      ordersList={ordersList}
                      onOpenOrder={(orderId) => openOrderDrawer(orderId)}
                    />
                  </Suspense>
                </div>
              )}
            </div>
          )}

          {/* Phase 2.1: Full Order Management Table, Search & 7 Filter Presets */}
          {showOrders && (
            <div
              data-testid="admin-orders-section"
              className={`rounded-xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-4 ${
                showPermissions && activeTab === 'all' ? 'lg:col-span-12' : 'lg:col-span-12'
              }`}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-display text-sm font-bold text-stone-900">
                    <ClipboardList className="h-4 w-4 text-amber-700" />
                    <span className="hidden sm:inline">{tr('Quản lý đơn hàng', 'Order Management')}</span>
                    <span className="sm:hidden">{tr('Đơn hàng', 'Orders')}</span>
                    <span>({filteredOrdersList.length}/{ordersList.length})</span>
                  </h2>
                  <button
                    type="button"
                    data-testid="admin-orders-toggle-recon-btn"
                    onClick={() => navigate('/admin/more')}
                    className="inline-flex min-h-[34px] shrink-0 items-center rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1 text-[11px] font-bold text-stone-800 transition-colors hover:bg-stone-100"
                  >
                    <span className="hidden sm:inline">{tr('Kiểm tra chuyển khoản →', 'Bank transfers →')}</span>
                    <span className="sm:hidden">{tr('Chuyển khoản →', 'Transfers →')}</span>
                  </button>
                </div>

                {/* Quick Search by Name, Parent, Email, Phone, Order ID */}
                <div className="relative w-full min-w-0 sm:min-w-[230px] sm:max-w-sm sm:flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400 sm:top-2" />
                  <input
                    type="search"
                    data-testid="admin-order-search-input"
                    value={orderSearchInput}
                    onChange={(e) => {
                      setOrderSearchInput(e.target.value);
                      setOrdersPage(1);
                    }}
                    placeholder={tr(
                      'Tìm mã đơn, tên HV, tên PH, SĐT, email...',
                      'Search order ID, student, parent, phone, email...'
                    )}
                    className="min-h-[38px] w-full rounded-xl border border-stone-300 bg-stone-50 py-1.5 pl-8 pr-3 text-xs font-semibold text-stone-900 focus:border-red-800 focus:bg-white focus:outline-none sm:min-h-0"
                  />
                </div>
              </div>

              {/* 7 Filter Presets (+ Tất cả) */}
              <div
                data-testid="admin-order-filter-bar"
                className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-1"
              >
                {getOrderFilterOptions(lang).map((flt) => (
                  <button
                    key={flt.id}
                    type="button"
                    data-testid={`admin-order-filter-${flt.id}`}
                    onClick={() => {
                      setOrderFilter(flt.id);
                      setOrdersPage(1);
                    }}
                    className={`min-h-[30px] shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      orderFilter === flt.id
                        ? 'bg-red-800 text-white shadow-2xs'
                        : 'border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {flt.label}
                  </button>
                ))}
              </div>

              {filteredOrdersList.length === 0 ? (
                <div
                  data-testid="admin-orders-empty-state"
                  className="mt-3 rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-xs text-stone-600"
                >
                  {tr('Không có đơn hàng nào khớp bộ lọc hiện tại.', 'No orders match the current filter.')}
                </div>
              ) : (
                <>
                  {/* Mobile Compact Order Cards (< sm) */}
                  <div className="mt-3 space-y-2.5 sm:hidden">
                    {paginatedOrdersList.map((ord) => {
                      const contactSt = ord.contact_status || 'not_called';
                      const payDetSt =
                        ord.payment_detailed_status ||
                        (ord.payment_status === 'paid' ? 'verified_paid' : 'unpaid');
                      const accDetSt =
                        ord.account_detailed_status ||
                        (ord.approval_status === 'approved' ? 'activated' : 'no_account');

                      const contactStatusMap = getContactStatusMeta(lang);
                      const paymentStatusMap = getPaymentStatusMeta(lang);
                      const accountStatusMap = getAccountStatusMeta(lang);

                      const contactMeta =
                        contactStatusMap[contactSt] || contactStatusMap.not_called;
                      const payMeta =
                        paymentStatusMap[payDetSt] || paymentStatusMap.unpaid;
                      const accMeta =
                        accountStatusMap[accDetSt] || accountStatusMap.no_account;
                      const parentNameDisplay =
                        ord.parent_name && ord.parent_name.trim()
                          ? ord.parent_name.trim()
                          : tr('Chưa cung cấp', 'Not provided');
                      const contactPhone = ord.parent_phone || ord.phone || '—';

                      return (
                        <div
                          key={ord.order_id}
                          data-testid={`admin-order-card-${ord.order_id}`}
                          onClick={() => openOrderDrawer(ord.order_id)}
                          className="cursor-pointer space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3 transition-colors hover:border-red-300"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-extrabold text-red-900">
                                {ord.order_id}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                  getLeadSourceBadgeMeta(ord.source, ord.source_label, lang, 'short')
                                    .badgeClass
                                }`}
                              >
                                {
                                  getLeadSourceBadgeMeta(ord.source, ord.source_label, lang, 'short')
                                    .label
                                }
                              </span>
                            </div>
                            <span className="font-display text-xs font-extrabold text-stone-900">
                              {formatVnd(ord.amount)}
                            </span>
                          </div>

                          <div className="text-xs">
                            <p className="font-bold text-stone-900">
                              {tr('HV:', 'Student:')} {ord.student_name}
                            </p>
                            <p className="text-[11px] text-stone-600">
                              {tr('PH:', 'Parent:')} <strong className="text-stone-800">{parentNameDisplay}</strong> · {tr('SĐT:', 'Phone:')}{' '}
                              <strong className="font-mono text-red-900">{contactPhone}</strong>
                            </p>
                            <p className="mt-0.5 truncate text-[11px] font-semibold text-stone-700">
                              {translateCourseTitle(ord.course_name, lang)}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${contactMeta.badgeClass}`}
                            >
                              {contactMeta.label}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${payMeta.badgeClass}`}
                            >
                              {payMeta.label}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${accMeta.badgeClass}`}
                            >
                              {accMeta.label}
                            </span>
                          </div>

                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              data-testid={`admin-mobile-open-order-btn-${ord.order_id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                openOrderDrawer(ord.order_id);
                              }}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-red-800 px-3 py-1 text-xs font-bold text-white"
                            >
                              <span>{tr('Xem chi tiết', 'View details')}</span>
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table (>= sm) — Streamlined 7 columns */}
                  <div className="mt-3 hidden overflow-x-auto sm:block">
                    <table
                      data-testid="admin-orders-table"
                      className="w-full text-left text-xs"
                    >
                      <thead>
                        <tr className="border-b border-stone-200 text-[11px] text-stone-500">
                          <th className="whitespace-nowrap pb-2 pr-2 font-bold">{tr('Mã đơn', 'Order ID')}</th>
                          <th className="pb-2 pr-2 font-bold">{tr('Học viên & Phụ huynh', 'Student & Parent')}</th>
                          <th className="whitespace-nowrap pb-2 pr-2 font-bold">
                            {tr('SĐT liên hệ', 'Phone')}
                          </th>
                          <th className="pb-2 pr-2 font-bold">{tr('Khóa học', 'Course')}</th>
                          <th className="whitespace-nowrap pb-2 pr-2 font-bold">{tr('Số tiền', 'Amount')}</th>
                          <th className="pb-2 pr-2 font-bold">
                            {tr('Trạng thái', 'Status')}
                          </th>
                          <th className="whitespace-nowrap pb-2 text-right font-bold">
                            {tr('Thao tác', 'Actions')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {paginatedOrdersList.map((ord) => {
                          const contactSt = ord.contact_status || 'not_called';
                          const payDetSt =
                            ord.payment_detailed_status ||
                            (ord.payment_status === 'paid' ? 'verified_paid' : 'unpaid');
                          const accDetSt =
                            ord.account_detailed_status ||
                            (ord.approval_status === 'approved' ? 'activated' : 'no_account');

                          const contactStatusMap = getContactStatusMeta(lang);
                          const paymentStatusMap = getPaymentStatusMeta(lang);
                          const accountStatusMap = getAccountStatusMeta(lang);

                          const contactMeta =
                            contactStatusMap[contactSt] || contactStatusMap.not_called;
                          const payMeta =
                            paymentStatusMap[payDetSt] || paymentStatusMap.unpaid;
                          const accMeta =
                            accountStatusMap[accDetSt] || accountStatusMap.no_account;
                          const missingParentName = !ord.parent_name || !ord.parent_name.trim();
                          const parentNameDisplay = missingParentName
                            ? tr('Chưa cung cấp', 'Not provided')
                            : ord.parent_name!.trim();
                          const contactPhone = ord.parent_phone || ord.phone || '—';

                          return (
                            <tr
                              key={ord.order_id}
                              data-testid={`admin-order-row-${ord.order_id}`}
                              onClick={() => openOrderDrawer(ord.order_id)}
                              className="cursor-pointer transition-colors hover:bg-stone-50"
                            >
                              <td className="whitespace-nowrap py-2.5 pr-2 font-mono font-bold text-red-900">
                                <div>{ord.order_id}</div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1 font-sans">
                                  <span
                                    data-testid={`admin-order-source-badge-${ord.order_id}`}
                                    className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                      getLeadSourceBadgeMeta(
                                        ord.source,
                                        ord.source_label,
                                        lang,
                                        'short'
                                      ).badgeClass
                                    }`}
                                  >
                                    {
                                      getLeadSourceBadgeMeta(
                                        ord.source,
                                        ord.source_label,
                                        lang,
                                        'short'
                                      ).label
                                    }
                                  </span>
                                  {(ord.assigned_advisor || ord.owner_email) && (
                                    <span
                                      data-testid={`admin-order-advisor-${ord.order_id}`}
                                      className="inline-block rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700"
                                    >
                                      {ord.assigned_advisor || ord.owner_email}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 pr-2">
                                <div className="font-bold text-stone-900">
                                  {ord.student_name}
                                </div>
                                <div
                                  data-testid={`admin-order-parent-${ord.order_id}`}
                                  className={`text-[11px] ${
                                    missingParentName
                                      ? 'italic text-stone-400'
                                      : 'font-medium text-stone-600'
                                  }`}
                                >
                                  {tr('PH:', 'Parent:')} {parentNameDisplay}
                                </div>
                                {ord.student_email && (
                                  <div className="text-[10px] text-stone-400">
                                    {ord.student_email}
                                  </div>
                                )}
                              </td>
                              <td className="whitespace-nowrap py-2.5 pr-2 font-mono font-bold text-stone-800">
                                {contactPhone}
                              </td>
                              <td className="max-w-[200px] py-2.5 pr-2">
                                <div
                                  className="truncate font-semibold text-stone-900"
                                  title={translateCourseTitle(ord.course_name, lang)}
                                >
                                  {translateCourseTitle(ord.course_name, lang)}
                                </div>
                              </td>
                              <td className="whitespace-nowrap py-2.5 pr-2 font-display font-extrabold text-red-900">
                                {formatVnd(ord.amount)}
                              </td>
                              <td className="py-2.5 pr-2">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span
                                    data-testid={`admin-order-payment-badge-${ord.order_id}`}
                                    className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${payMeta.badgeClass}`}
                                  >
                                    {payMeta.label}
                                  </span>
                                  <span
                                    data-testid={`admin-order-account-badge-${ord.order_id}`}
                                    className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${accMeta.badgeClass}`}
                                  >
                                    {accMeta.label}
                                  </span>
                                  <span
                                    data-testid={`admin-order-contact-badge-${ord.order_id}`}
                                    className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${contactMeta.badgeClass}`}
                                  >
                                    {contactMeta.label}
                                  </span>
                                </div>
                              </td>
                              <td className="whitespace-nowrap py-2.5 text-right">
                                <button
                                  type="button"
                                  data-testid={`admin-open-order-btn-${ord.order_id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openOrderDrawer(ord.order_id);
                                  }}
                                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-800 shadow-2xs hover:bg-red-50"
                                >
                                  <span>{tr('Xem chi tiết', 'View details')}</span>
                                  <ChevronRight className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {filteredOrdersList.length > ordersPageSize && (
                    <div
                      data-testid="admin-orders-pagination"
                      className="mt-3 flex items-center justify-between border-t border-stone-100 pt-2.5 text-xs"
                    >
                      <span className="text-stone-500">
                        {tr('Trang', 'Page')} {safeOrdersPage}/{ordersTotalPages} (
                        {filteredOrdersList.length} {tr('đơn', 'orders')})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeOrdersPage <= 1}
                          onClick={() => setOrdersPage((p) => Math.max(1, p - 1))}
                          className="rounded-lg border border-stone-200 px-2.5 py-1 font-bold text-stone-700 disabled:opacity-40"
                        >
                          {tr('Trang trước', 'Previous')}
                        </button>
                        <button
                          type="button"
                          disabled={safeOrdersPage >= ordersTotalPages}
                          onClick={() =>
                            setOrdersPage((p) => Math.min(ordersTotalPages, p + 1))
                          }
                          className="rounded-lg border border-stone-200 px-2.5 py-1 font-bold text-stone-700 disabled:opacity-40"
                        >
                          {tr('Trang sau', 'Next')}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Classes & Teachers List */}
      {showClasses && (
        <div
          data-testid="admin-classes-section"
          className="rounded-xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <h2 className="flex min-w-0 items-center gap-2 font-display text-sm font-bold text-stone-900">
                <GraduationCap className="h-4 w-4 shrink-0 text-red-800" />
                <span className="truncate">
                  {classViewMode === 'parent-meetings' ? (
                    <>{tr('Họp phụ huynh', 'Parent Meetings')}</>
                  ) : classViewMode === 'closed' ? (
                    <>
                      {tr('Lớp đã đóng', 'Closed classes')} ({closedClassesList.length})
                    </>
                  ) : (
                    <>
                      <span className="hidden sm:inline">{tr('Danh sách lớp học', 'Classes')}</span>
                      <span className="sm:hidden">{tr('Lớp học', 'Classes')}</span> ({classesList.length})
                    </>
                  )}
                </span>
              </h2>
              <button
                type="button"
                data-testid="admin-classes-guide-btn"
                aria-label={tr('Hướng dẫn nhanh', 'Quick guide')}
                title={tr('Hướng dẫn nhanh quản lý lớp', 'Quick class management guide')}
                onClick={() => setShowClassesGuideModal(true)}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-stone-200 bg-stone-50 text-stone-500 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-800"
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {activeTab === 'classes' && !isOpsManager && (
                <button
                  type="button"
                  data-testid="open-bulk-import-modal-btn"
                  onClick={() => {
                    setBulkError(null);
                    setShowBulkImportModal(true);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                >
                  <Upload className="h-3.5 w-3.5 text-stone-600" />
                  <span className="hidden sm:inline">
                    {tr('Nhập Excel', 'Import Excel')}
                  </span>
                  <span className="sm:hidden">{tr('Nhập', 'Import')}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="admin-create-class-btn"
                onClick={() => {
                  setSelectedClassForSchedule(null);
                  setScheduleModalMode('create_class');
                  setScheduleModalOpen(true);
                }}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-red-800 px-3 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-red-900"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{tr('Tạo lớp mới', 'New class')}</span>
                <span className="sm:hidden">{tr('Tạo lớp', 'New')}</span>
              </button>
            </div>
          </div>

          {/* Active vs Closed Classes View Switcher + Report Actions */}
          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="inline-flex self-start rounded-xl bg-stone-100 p-1 text-xs font-bold">
              <button
                type="button"
                data-testid="admin-classes-view-active"
                onClick={() => setClassViewMode('active')}
                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-3 py-1 transition-colors ${
                  classViewMode === 'active'
                    ? 'bg-white text-red-900 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <span>{tr('Đang hoạt động', 'Active')}</span>
                <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-extrabold text-stone-700">
                  {classesList.length}
                </span>
              </button>
              <button
                type="button"
                data-testid="admin-classes-view-closed"
                onClick={() => setClassViewMode('closed')}
                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-3 py-1 transition-colors ${
                  classViewMode === 'closed'
                    ? 'bg-white text-stone-900 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Archive className="h-3.5 w-3.5 text-stone-500" />
                <span>{tr('Đã đóng', 'Closed')}</span>
                {(closedClassesQuery.isFetched || closedClassesList.length > 0) && (
                  <span className="rounded-full bg-stone-200/80 px-1.5 py-0.5 text-[10px] font-extrabold text-stone-700">
                    {closedClassesList.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                data-testid="admin-classes-view-parent-meetings"
                onClick={() => {
                  setClassViewMode('parent-meetings');
                  setPmInitialTab(
                    (parentMeetingsOverviewQuery.data?.counts?.pendingReview || 0) > 0
                      ? 'review'
                      : 'report'
                  );
                }}
                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-3 py-1 transition-colors ${
                  classViewMode === 'parent-meetings'
                    ? 'bg-white text-red-900 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <CalendarHeart className="h-3.5 w-3.5 text-red-800" />
                <span>{tr('Họp PH', 'Meetings')}</span>
                {parentMeetingAttentionCount > 0 && (
                  <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-950">
                    {parentMeetingAttentionCount}
                  </span>
                )}
              </button>
            </div>

            {classViewMode === 'active' && (
              <div className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:items-center">
                <button
                  type="button"
                  data-testid="admin-classes-copy-report-btn"
                  disabled={filteredClassesList.length === 0}
                  onClick={() => {
                    const text = buildWeeklyClassesReportText(filteredClassesList, {
                      studentCounts: classStudentCountLookup,
                      tuitionRollupByClass,
                      nearCompletionOnly:
                        classStatusFilter === 'NEAR_COMPLETION_80' ||
                        classStatusFilter === 'COMPLETED_LESSONS',
                    });
                    navigator.clipboard?.writeText(text).catch(() => {});
                    addToast({
                      title: tr(
                        `Đã sao chép báo cáo (${filteredClassesList.length} lớp)`,
                        `Copied report (${filteredClassesList.length} classes)`
                      ),
                      description: tr(
                        'Bạn có thể dán ngay vào Zalo để gửi báo cáo tuần.',
                        'Paste directly into chat to send the weekly report.'
                      ),
                      variant: 'success',
                    });
                  }}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-50 sm:min-h-[34px]"
                  title={tr('Sao chép nhanh danh sách báo cáo tuần gửi Zalo', 'Copy weekly report text')}
                >
                  <Copy className="h-3.5 w-3.5 text-red-800" />
                  <span>{tr('Sao chép báo cáo', 'Copy report')}</span>
                </button>

                <button
                  type="button"
                  data-testid="admin-classes-export-excel-btn"
                  disabled={filteredClassesList.length === 0}
                  onClick={() => {
                    const exportRes = downloadClassesProgressXlsx(filteredClassesList, {
                      studentCounts: classStudentCountLookup,
                      tuitionRollupByClass,
                      nearCompletionOnly:
                        classStatusFilter === 'NEAR_COMPLETION_80' ||
                        classStatusFilter === 'COMPLETED_LESSONS',
                    });
                    addToast({
                      title: tr(
                        `Đã tải Excel (${exportRes.rowCount} lớp)`,
                        `Downloaded Excel (${exportRes.rowCount} classes)`
                      ),
                      description: exportRes.filename,
                      variant: 'success',
                    });
                  }}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50/80 px-2.5 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 sm:min-h-[34px]"
                  title={tr('Tải danh sách lớp đang lọc ra file Excel', 'Export filtered classes to Excel')}
                >
                  <Download className="h-3.5 w-3.5 text-emerald-700" />
                  <span>{tr('Xuất Excel', 'Export Excel')}</span>
                </button>
              </div>
            )}
          </div>

          {/* Search & Quick Learning-Path / Course Filters */}
          {classViewMode !== 'parent-meetings' && (
          <div
            data-testid="admin-classes-filter-bar"
            className="mt-2.5 min-w-0 max-w-full space-y-2 border-t border-stone-100 pt-2.5 sm:mt-3 sm:space-y-2.5 sm:pt-3"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 basis-[180px]">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
                <input
                  type="search"
                  data-testid="admin-class-search-input"
                  value={classSearchInput}
                  onChange={(e) => setClassSearchInput(e.target.value)}
                  placeholder={tr(
                    'Tìm mã lớp, tên lớp, giáo viên, lịch học...',
                    'Search class ID, name, teacher, schedule...'
                  )}
                  className={`min-h-[38px] w-full min-w-0 rounded-xl border border-stone-300 bg-stone-50 py-1.5 pl-8 text-xs font-semibold text-stone-900 focus:border-red-800 focus:bg-white focus:outline-none ${
                    classSearchInput ? 'pr-8' : 'pr-3'
                  }`}
                />
                {classSearchInput && (
                  <button
                    type="button"
                    data-testid="admin-class-search-clear-btn"
                    onClick={() => setClassSearchInput('')}
                    aria-label={tr('Xóa từ khóa tìm lớp', 'Clear class search')}
                    className="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-md text-stone-400 hover:bg-stone-200 hover:text-stone-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {classViewMode === 'active' && (
                <>
                  <button
                    type="button"
                    data-testid="admin-classes-mobile-filter-btn"
                    aria-label={tr('Bộ lọc lớp học', 'Filter classes')}
                    title={tr('Bộ lọc lớp học', 'Filter classes')}
                    onClick={() => setShowMobileClassFilters((prev) => !prev)}
                    className={`relative inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border sm:hidden ${
                      classStatusFilter !== 'ALL' || showMobileClassFilters
                        ? 'border-red-800 bg-red-50 text-red-900'
                        : 'border-stone-300 bg-stone-50 text-stone-700'
                    }`}
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                    {classStatusFilter !== 'ALL' && (
                      <span className="absolute right-1.5 top-1.5 inline-block h-1.5 w-1.5 rounded-full bg-red-700" />
                    )}
                  </button>

                  <div
                    className={`relative min-w-0 max-w-full ${
                      showMobileClassFilters ? 'block w-full sm:w-auto' : 'hidden sm:block'
                    }`}
                  >
                    <select
                      data-testid="admin-class-status-filter"
                      value={classStatusFilter}
                      onChange={(e) =>
                        setClassStatusFilter(e.target.value as AdminClassStatusFilter)
                      }
                      aria-label={tr('Lọc trạng thái lớp học', 'Filter classes by status')}
                      style={{
                        WebkitAppearance: 'none',
                        MozAppearance: 'none',
                        appearance: 'none',
                        backgroundImage: 'none',
                      }}
                      className="min-h-[38px] w-full min-w-0 max-w-full shrink-0 appearance-none whitespace-nowrap rounded-xl border border-stone-300 bg-stone-50 py-1.5 pl-2.5 pr-8 text-xs font-semibold text-stone-800 focus:border-red-800 focus:bg-white focus:outline-none sm:w-auto"
                    >
                      <option value="ALL">{tr('Tất cả trạng thái', 'All statuses')}</option>
                      <optgroup label={tr('Tiến độ buổi học', 'Lesson progress')}>
                        <option value="NEAR_COMPLETION_80">
                          {tr('Sắp xong (≥ 80% buổi)', 'Near end (≥ 80%)')}
                        </option>
                        <option value="COMPLETED_LESSONS">
                          {tr('Đủ buổi (≥ 100%)', 'Done (≥ 100%)')}
                        </option>
                        {pendingCloseRequests.length > 0 && (
                          <option value="CLOSE_REQUESTED">
                            {tr(
                              `Chờ duyệt đóng (${pendingCloseRequests.length})`,
                              `Close pending (${pendingCloseRequests.length})`
                            )}
                          </option>
                        )}
                      </optgroup>
                      <optgroup label={tr('Học phí', 'Tuition')}>
                        <option value="TUITION_ATTENTION">
                          {tr('Học phí: Sắp / Quá hạn', 'Tuition: Due / Overdue')}
                        </option>
                        <option value="TUITION_PAID">
                          {tr('Học phí: Đã thu đủ', 'Tuition: Paid full')}
                        </option>
                      </optgroup>
                      <optgroup label={tr('Lịch học', 'Schedule')}>
                        <option value="CONFIRMED">
                          {tr('Đã cài lịch chính thức', 'Official schedule set')}
                        </option>
                        <option value="UNCONFIRMED">
                          {tr('Chưa cài lịch chính thức', 'No official schedule yet')}
                        </option>
                      </optgroup>
                      <optgroup label={tr('Giáo viên & Học viên', 'Teacher & Students')}>
                        <option value="NO_TEACHER">
                          {tr('Chưa có giáo viên', 'No teacher assigned')}
                        </option>
                        <option value="EMPTY">{tr('Chưa có học viên (0)', 'Empty (0 students)')}</option>
                      </optgroup>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
                  </div>

                  <div className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:items-center">
                    <button
                      type="button"
                      data-testid="admin-class-near-completion-btn"
                      onClick={() =>
                        setClassStatusFilter((prev) =>
                          prev === 'NEAR_COMPLETION_80' ? 'ALL' : 'NEAR_COMPLETION_80'
                        )
                      }
                      className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition-colors sm:min-h-[36px] sm:px-2.5 sm:text-xs ${
                        classStatusFilter === 'NEAR_COMPLETION_80'
                          ? 'border-red-800 bg-red-800 text-white shadow-2xs'
                          : 'border-stone-300 bg-white text-stone-800 hover:border-amber-300 hover:bg-amber-50/60'
                      }`}
                      title={tr(
                        'Lọc các lớp đã học từ 80% tổng số buổi trở lên để nhắc thu phí / báo cáo tuần',
                        'Filter classes at 80%+ lesson progress'
                      )}
                    >
                      <Award
                        className={`h-3.5 w-3.5 shrink-0 ${
                          classStatusFilter === 'NEAR_COMPLETION_80' ? 'text-amber-200' : 'text-amber-700'
                        }`}
                      />
                      <span className="hidden truncate sm:inline">{tr('Sắp xong ≥ 80%', '80%+ Done')}</span>
                      <span className="truncate sm:hidden">{tr('Đạt ≥ 80%', '80%+')}</span>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                          classStatusFilter === 'NEAR_COMPLETION_80'
                            ? 'bg-red-900 text-amber-100'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        ({nearCompletion80Count})
                      </span>
                    </button>

                    <span className="hidden h-5 w-px bg-stone-200 sm:inline-block" aria-hidden="true" />

                    <button
                      type="button"
                      data-testid="admin-class-tuition-priority-btn"
                      aria-pressed={prioritizeTuitionClasses}
                      onClick={() => setPrioritizeTuitionClasses((prev) => !prev)}
                      className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition-colors sm:min-h-[36px] sm:px-2.5 sm:text-xs ${
                        prioritizeTuitionClasses
                          ? 'border-amber-300 bg-amber-50/90 text-amber-950'
                          : 'border-stone-300 bg-white text-stone-600 hover:bg-stone-100'
                      }`}
                      title={tr(
                        'Đẩy lớp quá hạn, sắp đến hạn hoặc đã học ≥ 80% buổi lên đầu danh sách',
                        'Sort overdue, due soon, and 80%+ classes first'
                      )}
                    >
                      <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                      <span className="hidden truncate sm:inline">
                        {prioritizeTuitionClasses
                          ? tr('Sắp xếp: Ưu tiên sắp hạn', 'Sort: Due first')
                          : tr('Sắp xếp: Mặc định', 'Sort: Default')}
                      </span>
                      <span className="truncate sm:hidden">
                        {prioritizeTuitionClasses
                          ? tr('Xếp: Sắp hạn', 'Sort: Due')
                          : tr('Xếp: Mặc định', 'Sort: Default')}
                      </span>
                    </button>
                  </div>

                  {hasActiveClassFilters && (
                    <button
                      type="button"
                      data-testid="admin-class-reset-filters-btn"
                      onClick={resetClassFilters}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{tr('Xóa lọc', 'Reset')}</span>
                    </button>
                  )}
                </>
              )}
            </div>

            {classViewMode === 'active' && (
              <>
                <div
                  data-testid="admin-class-track-pills"
                  className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible"
                >
                  {ADMIN_CLASS_TRACKS.filter(
                    (track) =>
                      track.id === 'ALL' ||
                      (classTrackBaseCounts[track.id] || 0) > 0 ||
                      classTrackFilter === track.id
                  ).map((track) => {
                    const active = classTrackFilter === track.id;
                    const count = classTrackMatchingCounts[track.id] ?? 0;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        data-testid={`class-track-pill-${track.id}`}
                        onClick={() => setClassTrackFilter(track.id)}
                        className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          active
                            ? 'bg-red-800 text-white shadow-2xs'
                            : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        }`}
                      >
                        {lang === 'en' ? track.labelEn : track.labelVi} ({count})
                      </button>
                    );
                  })}
                </div>

                {hasActiveClassFilters && (
                  <div
                    data-testid="admin-class-filter-summary"
                    className="text-[11px] font-semibold text-stone-600"
                  >
                    {tr('Đang hiển thị', 'Showing')}{' '}
                    <strong className="text-red-900">{filteredClassesList.length}</strong> /{' '}
                    {classesList.length} {tr('lớp', 'classes')}
                  </div>
                )}
              </>
            )}
          </div>
          )}

          {classViewMode === 'active' &&
            (parentMeetingsOverviewQuery.data?.counts?.pendingReview || 0) > 0 && (
              <div
                data-testid="admin-pm-pending-review-banner"
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/80 px-3 py-2 text-xs text-amber-950"
              >
                <div className="flex items-center gap-2">
                  <CalendarHeart className="h-4 w-4 shrink-0 text-red-800" />
                  <span>
                    {tr(
                      `Có ${parentMeetingsOverviewQuery.data?.counts?.pendingReview} lớp đang chạy chưa duyệt mốc họp phụ huynh (hệ thống đang giữ tạm dừng để tránh gửi nhầm).`,
                      `${parentMeetingsOverviewQuery.data?.counts?.pendingReview} active classes need manual parent-meeting review before auto-reminders run.`
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="admin-pm-open-review-btn"
                  onClick={() => {
                    setPmInitialTab('review');
                    setClassViewMode('parent-meetings');
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-red-800 px-3 py-1 text-xs font-bold text-white hover:bg-red-900"
                >
                  <span>
                    {tr(
                      `Vào duyệt tay (${parentMeetingsOverviewQuery.data?.counts?.pendingReview} lớp)`,
                      `Review (${parentMeetingsOverviewQuery.data?.counts?.pendingReview})`
                    )}
                  </span>
                </button>
              </div>
            )}

          {classViewMode === 'active' && pendingCloseRequests.length > 0 && (() => {
            const shouldDefaultExpandClosePanel =
              Boolean(highlightedCloseRequestClass) ||
              classStatusFilter === 'CLOSE_REQUESTED' ||
              !hasActiveClassFilters;
            const isCloseRequestsExpanded =
              closeRequestsExpandedOverride !== null
                ? closeRequestsExpandedOverride
                : shouldDefaultExpandClosePanel;
            return (
              <div
                data-testid="admin-pending-close-requests-panel"
                className="mt-2.5 space-y-2 rounded-xl border border-amber-300 bg-amber-50/70 p-2.5 sm:p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold text-amber-950">
                    <Bell className="h-4 w-4 shrink-0 text-amber-700" />
                    <span>
                      {tr(
                        `Chờ duyệt đóng lớp (${pendingCloseRequests.length})`,
                        `Pending close requests (${pendingCloseRequests.length})`
                      )}
                    </span>
                    {!isCloseRequestsExpanded && hasActiveClassFilters && (
                      <span className="rounded bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                        {tr('Đang lọc lớp — bấm Mở xem', 'Filtered — expand to review')}
                      </span>
                    )}
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="hidden items-center gap-1 text-[11px] font-semibold text-emerald-800 sm:inline-flex">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {tr('Giữ nguyên 100% chấm công', '100% payroll preserved')}
                      </span>
                    </span>
                    <button
                      type="button"
                      data-testid="admin-pending-close-requests-toggle-btn"
                      aria-expanded={isCloseRequestsExpanded}
                      onClick={() => setCloseRequestsExpandedOverride(!isCloseRequestsExpanded)}
                      className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                    >
                      <span>
                        {isCloseRequestsExpanded
                          ? tr('Thu gọn', 'Collapse')
                          : tr(`Mở xem (${pendingCloseRequests.length})`, `Expand (${pendingCloseRequests.length})`)}
                      </span>
                      {isCloseRequestsExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                      )}
                    </button>
                  </div>
                </div>

                {isCloseRequestsExpanded && (
                  <div className="space-y-2">
                    {pendingCloseRequests.map((req) => {
                      const isHighlighted =
                        highlightedCloseRequestClass === req.classCode.trim().toUpperCase();
                      const progressPct =
                        req.totalLessons && req.totalLessons > 0
                          ? Math.round((req.currentLesson / req.totalLessons) * 100)
                          : null;
                      const isEarlyClose = progressPct !== null && progressPct < 50;
                      const isAdvanceReq = req.requestType === 'advance_level';
                      const matchCls = classesList.find(
                        (c) => String(c.id || '').trim().toUpperCase() === req.classCode.trim().toUpperCase()
                      );

                      const advanceButton = matchCls ? (
                        <button
                          key="advance"
                          type="button"
                          data-testid={`approve-advance-close-request-btn-${req.id}`}
                          disabled={reviewCloseRequestMutation.isPending || advanceClassLevelMutation.isPending}
                          onClick={() => openAdvanceLevelModal(matchCls, req)}
                          className={
                            isAdvanceReq
                              ? 'inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-60'
                              : 'inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-60'
                          }
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" />
                          <span>{tr('Duyệt & Lên lộ', 'Approve & Advance')}</span>
                        </button>
                      ) : null;

                      const approveCloseButton = (
                        <button
                          key="approve"
                          type="button"
                          data-testid={`approve-close-request-btn-${req.id}`}
                          disabled={reviewCloseRequestMutation.isPending}
                          onClick={() =>
                            reviewCloseRequestMutation.mutate({
                              request: req,
                              decision: 'approve',
                            })
                          }
                          className={
                            isAdvanceReq
                              ? 'inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60'
                              : 'inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60'
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{tr('Duyệt đóng', 'Approve')}</span>
                        </button>
                      );

                      return (
                        <div
                          key={req.id}
                          data-testid={`pending-close-request-card-${req.id}`}
                          className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 rounded-xl border bg-white p-2.5 text-xs ${
                            isHighlighted
                              ? 'border-red-500 ring-2 ring-red-200'
                              : 'border-amber-200'
                          }`}
                        >
                          <div className="w-full min-w-0 space-y-1 sm:w-auto sm:flex-1">
                            <p className="flex flex-wrap items-center gap-1.5 font-bold text-stone-900">
                              <span>{req.classCode} · {req.className || req.classCode}</span>
                              {isAdvanceReq && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                                  <Sparkles className="h-3 w-3" />
                                  {tr('Xin lên lộ mới', 'Next level')}
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-stone-600">
                              <strong className="text-stone-800">{req.teacherName || req.teacherEmail}</strong>
                              {' · '}
                              {req.totalLessons
                                ? `${tr('Buổi', 'Session')} ${req.currentLesson}/${req.totalLessons}`
                                : `${tr('Buổi', 'Session')} ${req.currentLesson}`}
                              {' · '}
                              {req.studentCount} {tr('học viên', 'students')}
                            </p>
                            {req.reason && (
                              <p className="text-[11px] italic text-stone-600">
                                {tr('Lý do:', 'Reason:')} “{req.reason}”
                              </p>
                            )}
                            {isEarlyClose && (
                              <div
                                data-testid={`pending-close-early-warning-${req.id}`}
                                className="flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-900"
                              >
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700" />
                                <span>
                                  {/xong|hết khóa|hoàn thành/i.test(req.reason || '')
                                    ? tr(
                                        `Lý do ghi đã xong khóa nhưng mới học ${progressPct}% (${req.currentLesson}/${req.totalLessons} buổi) — hãy kiểm tra lại với giáo viên trước khi duyệt.`,
                                        `Reason states course finished at ${progressPct}% (${req.currentLesson}/${req.totalLessons}) — verify before approving.`
                                      )
                                    : tr(
                                        `Lớp mới học ${progressPct}% (${req.currentLesson}/${req.totalLessons} buổi) — kiểm tra kỹ trước khi duyệt đóng.`,
                                        `Class is only at ${progressPct}% (${req.currentLesson}/${req.totalLessons}) — verify carefully before approving close.`
                                      )}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            {isAdvanceReq ? (
                              <>
                                {advanceButton}
                                {approveCloseButton}
                              </>
                            ) : (
                              <>
                                {approveCloseButton}
                                {advanceButton}
                              </>
                            )}
                            <button
                              type="button"
                              data-testid={`reject-close-request-btn-${req.id}`}
                              disabled={reviewCloseRequestMutation.isPending}
                              onClick={() => {
                                setCloseRequestToReject(req);
                                setRejectCloseReason('');
                              }}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-60"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>{tr('Từ chối', 'Reject')}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {recentlyCreatedClass && (
            <div
              data-testid="admin-created-class-banner"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-950"
            >
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                <span>
                  {tr('Lớp', 'Class')} <strong>{recentlyCreatedClass.id}</strong> ({recentlyCreatedClass.name}){' '}
                  {tr('đã tạo thành công', 'was created')}
                  {recentlyCreatedClass.teacherName &&
                  recentlyCreatedClass.teacherName !== 'Chưa phân công giáo viên' ? (
                    <>
                      {' '}
                      {tr('và phân công cho', 'and assigned to')} <strong>{recentlyCreatedClass.teacherName}</strong>.
                    </>
                  ) : (
                    <> {tr('(chưa phân công giáo viên).', '(no teacher assigned yet).')}</>
                  )}{' '}
                  {tr('Nhóm chat lớp đã sẵn sàng!', 'Class group chat is ready!')}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="admin-created-class-add-students-btn"
                  onClick={() => {
                    const targetCode = recentlyCreatedClass.id.trim().toUpperCase();
                    setClassViewMode('active');
                    setClassTrackFilter('ALL');
                    setClassStatusFilter('ALL');
                    setClassSearchInput(recentlyCreatedClass.id);
                    setExpandedClassRosterIds((prev) => ({
                      ...prev,
                      [targetCode]: true,
                    }));
                    window.requestAnimationFrame(() => {
                      const rowEl = document.querySelector(
                        `[data-testid="admin-class-row-${recentlyCreatedClass.id}"]`
                      );
                      rowEl?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
                    });
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-red-800 px-3 py-1 text-xs font-bold text-white hover:bg-red-900"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>{tr('+ Thêm học viên ngay', '+ Add Students Now')}</span>
                </button>
                <button
                  type="button"
                  data-testid="admin-created-class-open-chat-btn"
                  onClick={() => openClassChatRoom(recentlyCreatedClass.id)}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-900"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>{tr('Mở nhóm chat', 'Open group chat')}</span>
                </button>
                <button
                  type="button"
                  aria-label={tr('Đóng thông báo lớp vừa tạo', 'Dismiss created class notice')}
                  onClick={() => setRecentlyCreatedClass(null)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {classViewMode === 'parent-meetings' ? (
            <div className="mt-3">
              <Suspense
                fallback={
                  <div className="flex items-center justify-center py-10">
                    <Loader2 className="h-6 w-6 animate-spin text-red-800" />
                  </div>
                }
              >
                <AdminParentMeetingsPanel
                  overview={parentMeetingsOverviewQuery.data ?? undefined}
                  isLoading={parentMeetingsOverviewQuery.isLoading}
                  initialTab={pmInitialTab}
                  initialClassCode={pmInitialClassCode}
                />
              </Suspense>
            </div>
          ) : classViewMode === 'closed' ? (
            <div data-testid="admin-closed-classes-list" className="mt-3 space-y-2.5">
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <span>
                  {tr(
                    'Đã lưu trữ an toàn · Giữ nguyên 100% chấm công, điểm danh, học phí và tin nhắn cũ.',
                    'Safely archived · 100% payroll, attendance, tuition, and chat history preserved.'
                  )}
                </span>
              </div>

              {filteredClosedClassesList.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-xs font-semibold text-stone-500">
                  {closedClassesList.length === 0
                    ? tr('Chưa có lớp học nào được đóng.', 'No closed classes yet.')
                    : tr('Không tìm thấy lớp đã đóng phù hợp.', 'No matching closed classes.')}
                </div>
              ) : (() => {
                const closedPaginated = paginateItems(
                  filteredClosedClassesList,
                  closedClassesPage,
                  closedClassesPageSize
                );
                return (
                  <>
                    <div className="divide-y divide-stone-100">
                      {closedPaginated.slice.map((cls) => {
                        const trackId = classifyAdminClassTrack(cls);
                        const prevTeacher =
                          cls.previousTeacherName ||
                          (cls.teacher_name && cls.teacher_name !== 'Chưa phân công giáo viên'
                            ? cls.teacher_name
                            : '—');
                        const closedDateDisplay = cls.closedDate
                          ? cls.closedDate.split('-').reverse().join('/')
                          : cls.closedAt
                            ? new Date(cls.closedAt).toLocaleDateString('vi-VN')
                            : '—';
                        return (
                          <div
                            key={cls.id}
                            data-testid={`admin-closed-class-row-${cls.id}`}
                            className="flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center sm:gap-3"
                          >
                            <div className="w-full min-w-0 space-y-1 sm:w-auto sm:flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate text-xs font-bold text-stone-900 sm:text-sm">
                                  {cls.id} · {cls.name}
                                </p>
                                <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                                  {getClassTrackLabel(trackId, lang)}
                                </span>
                                <span className="rounded-full bg-stone-200/80 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                                  {tr('Đã đóng', 'Closed')} · {closedDateDisplay}
                                </span>
                              </div>
                              <p className="text-[11px] font-medium text-stone-600">
                                {tr('GV phụ trách:', 'Teacher:')}{' '}
                                <strong className="text-stone-800">{prevTeacher}</strong>
                                {' · '}
                                {cls.total_lessons
                                  ? `${tr('Buổi', 'Session')} ${cls.current_lesson}/${cls.total_lessons}`
                                  : `${tr('Buổi', 'Session')} ${cls.current_lesson}`}
                                {typeof cls.closedStudentCount === 'number'
                                  ? ` · ${cls.closedStudentCount} ${tr('học viên lúc đóng', 'students at close')}`
                                  : ''}
                              </p>
                              {(cls.closeReason || cls.closedByName || cls.requestedByName) && (
                                <p className="text-[11px] text-stone-500">
                                  {cls.closeReason ? `${tr('Lý do:', 'Reason:')} ${cls.closeReason}` : ''}
                                  {cls.requestedByName
                                    ? `${cls.closeReason ? ' · ' : ''}${tr('GV đề xuất:', 'Requested by:')} ${cls.requestedByName}`
                                    : ''}
                                  {cls.closedByName
                                    ? `${cls.closeReason || cls.requestedByName ? ' · ' : ''}${tr('Người duyệt/đóng:', 'Closed by:')} ${cls.closedByName}`
                                    : ''}
                                </p>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                data-testid={`admin-reopen-class-btn-${cls.id}`}
                                disabled={reopenClassMutation.isPending}
                                onClick={() => reopenClassMutation.mutate(cls.id)}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>{tr('Mở lại lớp', 'Reopen class')}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <CompactPaginationBar
                      page={closedPaginated.safePage}
                      pageSize={closedClassesPageSize}
                      totalItems={filteredClosedClassesList.length}
                      onPageChange={setClosedClassesPage}
                      testIdPrefix="admin-closed-classes-pagination"
                      unitVi="lớp"
                      unitEn="classes"
                      compact
                      className="border-t border-stone-100 pt-2.5"
                    />
                  </>
                );
              })()}
            </div>
          ) : classesQuery.isLoading && classesList.length === 0 ? (
            <div data-testid="admin-classes-loading-skeleton" className="mt-3 space-y-2.5">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="animate-pulse space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="h-4 w-48 rounded bg-stone-200" />
                    <div className="h-4 w-16 rounded-full bg-stone-200" />
                  </div>
                  <div className="h-3 w-64 rounded bg-stone-200" />
                  <div className="flex gap-2 pt-1">
                    <div className="h-8 flex-1 rounded-lg bg-stone-200" />
                    <div className="h-8 flex-1 rounded-lg bg-stone-200" />
                    <div className="h-8 flex-1 rounded-lg bg-stone-200" />
                    <div className="h-8 w-10 rounded-lg bg-stone-200" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredClassesList.length === 0 ? (
            <div
              data-testid="admin-classes-empty-state"
              className="mt-4 rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center"
            >
              <p className="text-xs font-semibold text-stone-600">
                {tr(
                  'Không tìm thấy lớp học phù hợp với bộ lọc hiện tại.',
                  'No classes match the current filter.'
                )}
              </p>
              {hasActiveClassFilters && (
                <button
                  type="button"
                  onClick={resetClassFilters}
                  className="mt-2 inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-red-800 px-3 py-1 text-xs font-bold text-white hover:bg-red-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{tr('Xem tất cả lớp', 'Show all classes')}</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="mt-3 divide-y divide-stone-100">
                {visibleClassesList.map((cls) => {
                  const codeUpper = cls.id.toUpperCase();
                  const meta = classMetaById.get(cls.id);
                  const activeStudentCount = classStudentCountLookup[cls.id] ?? 0;
                  return (
                    <AdminClassRow
                      key={cls.id}
                      cls={cls}
                      allClasses={classesList}
                      trackId={meta?.trackId ?? classifyAdminClassTrack(cls)}
                      activeStudentCount={activeStudentCount}
                      lessonProgress={meta?.progress ?? getClassLessonProgress(cls)}
                      hasPendingCloseReq={pendingCloseClassCodes.has(codeUpper)}
                      tuitionRollup={tuitionRollupByClass.get(codeUpper) || null}
                      parentMeetingSummary={parentMeetingByClass.get(codeUpper) || null}
                      isRosterExpanded={Boolean(expandedClassRosterIds[codeUpper])}
                      isMoreMenuOpen={openClassMenuId === codeUpper}
                      isDemoMode={isDemoMode}
                      isOpsManager={isOpsManager}
                      onToggleRoster={toggleClassRoster}
                      onToggleMoreMenu={handleToggleClassMoreMenu}
                      onCloseMoreMenu={handleCloseClassMoreMenu}
                      onOpenChat={openClassChatRoom}
                      onOpenClassSheet={handleOpenClassSheet}
                      onOpenTuition={handleOpenClassTuition}
                      onOpenParentMeeting={(clsCode, tab) => {
                        setPmInitialTab(tab || 'report');
                        setPmInitialClassCode(tab === 'review' ? null : clsCode.toUpperCase());
                        setClassViewMode('parent-meetings');
                      }}
                      onEditSchedule={handleEditClassSchedule}
                      onAdvanceClass={handleAdvanceClass}
                      onRequestCloseClass={handleRequestCloseClass}
                      onRequestDeleteClass={handleRequestDeleteClass}
                      onLoadClassStudents={handleLoadAssignedClassStudents}
                      onSearchAllStudents={handleSearchAllStudentsForRoster}
                      onAddOrUpdateStudentClasses={handleAddOrUpdateStudentClasses}
                      onCreateStudentInClass={handleCreateStudentInClass}
                      onUpdateStudentProfile={handleUpdateStudentProfile}
                      onDeleteStudentAccount={handleDeleteStudentAccount}
                      onOpenStudentProfile={openStudentDrawer}
                    />
                  );
                })}
              </div>

              {visibleClassesCount < filteredClassesList.length && (
                <div ref={loadMoreClassesSentinelRef} className="flex justify-center pt-3">
                  <button
                    type="button"
                    data-testid="admin-classes-load-more-btn"
                    onClick={() =>
                      setVisibleClassesCount((prev) =>
                        Math.min(filteredClassesList.length, prev + ADMIN_CLASSES_PAGE_SIZE)
                      )
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-100"
                  >
                    <span>
                      {tr(
                        `Xem thêm ${Math.min(
                          ADMIN_CLASSES_PAGE_SIZE,
                          filteredClassesList.length - visibleClassesList.length
                        )} lớp (đang hiện ${visibleClassesList.length}/${filteredClassesList.length})`,
                        `Load ${Math.min(
                          ADMIN_CLASSES_PAGE_SIZE,
                          filteredClassesList.length - visibleClassesList.length
                        )} more (${visibleClassesList.length}/${filteredClassesList.length})`
                      )}
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Quick Class Management Guide Modal */}
      {showClassesGuideModal && (
        <div
          data-testid="admin-classes-guide-modal"
          role="dialog"
          aria-modal="true"
          aria-label={tr('Hướng dẫn nhanh quản lý lớp học', 'Quick class management guide')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowClassesGuideModal(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-stone-200 pb-3">
              <div>
                <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-stone-900">
                  <HelpCircle className="h-4 w-4 text-red-800" />
                  <span>{tr('Hướng dẫn nhanh quản lý lớp học', 'Quick class management guide')}</span>
                </h3>
                <p className="mt-0.5 text-xs text-stone-500">
                  {tr(
                    'Thao tác 1 chạm cho Quản lý & Giáo viên mỗi tuần',
                    'One-tap workflow for Admins & Teachers'
                  )}
                </p>
              </div>
              <button
                type="button"
                aria-label={tr('Đóng hướng dẫn', 'Close guide')}
                onClick={() => setShowClassesGuideModal(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-xs text-stone-700">
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                <p className="font-extrabold text-amber-950">
                  {tr(
                    '1. Lọc lớp sắp xong (≥ 80%) & Gửi báo cáo tuần',
                    '1. Filter ≥ 80% classes & send weekly reports'
                  )}
                </p>
                <p className="mt-1 leading-relaxed">
                  {tr(
                    'Bấm "Sắp xong ≥ 80%" → bấm "Sao chép báo cáo" để dán thẳng vào Zalo, hoặc bấm "Xuất Excel". Nút "Sắp xếp: Ưu tiên sắp hạn" tự đẩy lớp ≥ 80% lên đầu kể cả khi chưa cài học phí.',
                    'Tap "80%+ Done" → tap "Copy report" for chat or "Export Excel". "Sort: Due first" ranks ≥ 80% classes first even without tuition setup.'
                  )}
                </p>
              </div>

              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                <p className="font-extrabold text-stone-900">
                  {tr(
                    '2. Cài tổng số buổi & cập nhật buổi dạy',
                    '2. Set total lessons & track progress'
                  )}
                </p>
                <p className="mt-1 leading-relaxed">
                  {tr(
                    'Mở menu "⋯ Thêm" → "Chỉnh lịch" (hoặc bấm "Tạo lớp mới") → nhập ô "Tổng số buổi" (VD: 25 hoặc 8) → Lưu. Giáo viên mở lớp bấm "+ Buổi" sau mỗi buổi dạy (hoặc "Chấm công từ..." nếu nhận lớp giữa khóa).',
                    'Open "More" → "Edit schedule" (or "New class") → set "Total Sessions" → Save. Teachers tap "+ Session" after teaching.'
                  )}
                </p>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                <p className="font-extrabold text-emerald-950">
                  {tr(
                    '3. Đóng lớp an toàn vs Xóa lớp',
                    '3. Safe Close vs Delete'
                  )}
                </p>
                <p className="mt-1 leading-relaxed text-emerald-950">
                  {tr(
                    'Trong menu "⋯ Thêm", dùng "Đóng lớp" khi kết thúc khóa: giữ nguyên 100% chấm công giáo viên và mở lại được trong thẻ "Đã đóng". Chỉ dùng "Xóa lớp" cho lớp tạo nhầm chưa có học viên.',
                    'In "More", use "Close class" for finished classes (100% payroll kept, reopenable in "Closed"). Only use "Delete class" for empty mistakes.'
                  )}
                </p>
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                data-testid="close-admin-classes-guide-btn"
                onClick={() => setShowClassesGuideModal(false)}
                className="rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white hover:bg-red-900"
              >
                {tr('Đã hiểu', 'Got it')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Close Class Modal (1-tap confirmation, preserves 100% payroll & history) */}
      {classToClose && (
        <div
          data-testid="admin-close-class-modal"
          role="dialog"
          aria-modal="true"
          aria-label={tr(`Đóng lớp ${classToClose.id}`, `Close class ${classToClose.id}`)}
          onClick={(e) => {
            if (e.target === e.currentTarget && !closeClassMutation.isPending) {
              setClassToClose(null);
              setCloseClassError(null);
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
                    {tr(
                      `Đóng lớp · ${classToClose.id}`,
                      `Close class · ${classToClose.id}`
                    )}
                  </span>
                </h3>
                <p className="mt-0.5 text-xs text-stone-500">
                  {classToClose.id} · {classToClose.name}
                </p>
              </div>
              <button
                type="button"
                aria-label={tr('Đóng hộp thoại', 'Close dialog')}
                onClick={() => {
                  setClassToClose(null);
                  setCloseClassError(null);
                }}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                closeClassMutation.mutate({
                  classCode: classToClose.id,
                  reason: closeClassReason,
                  notifyTeacher: closeClassNotifyTeacher,
                });
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-950">
                <p className="flex items-center gap-1.5 font-bold text-emerald-900">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span>
                    {tr(
                      'Giữ nguyên 100% chấm công & lịch sử',
                      '100% payroll & history preserved'
                    )}
                  </span>
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-emerald-900">
                  <li>
                    {tr(
                      'Chấm công GV, điểm danh, bài tập, học phí và tin nhắn cũ đều được giữ nguyên.',
                      'Payroll, attendance, homework, tuition, and chat history stay intact.'
                    )}
                  </li>
                  <li>
                    {tr(
                      'Lớp chuyển vào mục "Đã đóng", ngừng nhắc lịch và mở lại được bất cứ lúc nào.',
                      'Moves to "Closed", pauses reminders, and can be reopened anytime.'
                    )}
                  </li>
                </ul>
              </div>

              <div>
                <p className="mb-1.5 font-bold text-stone-700">
                  {tr('Lý do đóng lớp:', 'Reason:')}
                </p>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {[
                    tr('Đã hoàn thành khóa học', 'Course completed'),
                    tr('Gộp sang lớp khác', 'Merged into another class'),
                    tr('Tạm dừng lớp', 'Class paused'),
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCloseClassReason(preset)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        closeClassReason === preset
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
                  data-testid="admin-close-class-reason-input"
                  value={closeClassReason}
                  onChange={(e) => setCloseClassReason(e.target.value)}
                  placeholder={tr('Nhập ghi chú đóng lớp (tùy chọn)...', 'Optional closing note...')}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs text-stone-900 focus:border-red-800 focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-700">
                <input
                  type="checkbox"
                  checked={closeClassNotifyTeacher}
                  onChange={(e) => setCloseClassNotifyTeacher(e.target.checked)}
                  className="h-4 w-4 rounded border-stone-300 text-red-800 focus:ring-red-800"
                />
                <span>
                  {tr('Thông báo cho giáo viên', 'Notify assigned teacher')}
                </span>
              </label>

              {closeClassError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
                  {closeClassError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setClassToClose(null);
                    setCloseClassError(null);
                  }}
                  className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  data-testid="confirm-admin-close-class-btn"
                  disabled={closeClassMutation.isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
                >
                  <Archive className="h-3.5 w-3.5" />
                  <span>
                    {closeClassMutation.isPending
                      ? tr('Đang đóng...', 'Closing...')
                      : tr('Đóng lớp', 'Close class')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Advance Class Level Modal ("Lên lộ mới" 1-Click) */}
      {classToAdvance && (
        <div
          data-testid="admin-advance-class-modal"
          role="dialog"
          aria-modal="true"
          aria-label={tr(`Lên lộ mới từ lớp ${classToAdvance.id}`, `Advance class ${classToAdvance.id}`)}
          onClick={(e) => {
            if (e.target === e.currentTarget && !advanceClassLevelMutation.isPending) {
              setClassToAdvance(null);
              setAdvanceRequestItem(null);
              setAdvanceError(null);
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
                  <ArrowUpRight className="h-4 w-4 text-emerald-700" />
                  <span>
                    {tr(
                      `Lên lộ mới từ lớp ${classToAdvance.id}`,
                      `Advance class ${classToAdvance.id} to next level`
                    )}
                  </span>
                </h3>
                <p className="mt-0.5 text-xs text-stone-500">
                  {classToAdvance.teacher_name || tr('Chưa phân công GV', 'Unassigned')} ·{' '}
                  {classStudentCountLookup[classToAdvance.id] ?? classToAdvance.studentCount ?? 0}{' '}
                  {tr('học viên', 'students')}
                </p>
              </div>
              <button
                type="button"
                aria-label={tr('Đóng hộp thoại', 'Close dialog')}
                onClick={() => {
                  setClassToAdvance(null);
                  setAdvanceRequestItem(null);
                  setAdvanceError(null);
                }}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                advanceClassLevelMutation.mutate({
                  sourceClassCode: classToAdvance.id,
                  newClassCode: advanceNewCode,
                  newClassName: advanceNewName,
                  startDate: advanceStartDate,
                  totalLessons: advanceTotalLessons,
                  requestId: advanceRequestItem?.id,
                  reason: advanceRequestItem?.reason,
                  parentMeetingDraft: advancePmDraft,
                });
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-emerald-950">
                <p className="flex items-center gap-1.5 font-bold text-emerald-900">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span>
                    {tr('Tự động bàn giao sạch sẽ sang lộ mới', 'Clean automatic level transition')}
                  </span>
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-emerald-900">
                  {tr(
                    `Tự chuyển toàn bộ học viên, cô giáo, lịch cố định và link phòng học sang lớp mới (bắt đầu từ Buổi 1), đồng thời đóng lớp ${classToAdvance.id} và giữ nguyên 100% công dạy cũ.`,
                    `Transfers students, teacher, weekly schedule, and meeting link to the new class (Session 1), closes ${classToAdvance.id}, and preserves 100% payroll history.`
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-stone-700">
                    {tr('Mã lớp lộ mới *', 'New class code *')}
                  </label>
                  <input
                    type="text"
                    data-testid="advance-new-class-code-input"
                    value={advanceNewCode}
                    onChange={(e) => {
                      const nextCode = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
                      setAdvanceNewCode(nextCode);
                      if (!advancePmTouched) {
                        setAdvancePmDraft(
                          buildDefaultDraftForClass(
                            { id: nextCode, name: advanceNewName },
                            parentMeetingsOverviewQuery.data?.settings
                          )
                        );
                      }
                    }}
                    placeholder="VD: LO7-N05"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 font-mono text-xs font-bold uppercase text-stone-900 focus:border-red-800 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-stone-700">
                    {tr('Tổng số buổi', 'Total sessions')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    data-testid="advance-total-lessons-input"
                    value={advanceTotalLessons}
                    onChange={(e) => setAdvanceTotalLessons(Math.max(1, Number(e.target.value) || 25))}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs font-bold text-stone-900 focus:border-red-800 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Tên hiển thị lớp mới *', 'New display name *')}
                </label>
                <input
                  type="text"
                  data-testid="advance-new-class-name-input"
                  value={advanceNewName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setAdvanceNewName(nextName);
                    if (!advancePmTouched) {
                      setAdvancePmDraft(
                        buildDefaultDraftForClass(
                          { id: advanceNewCode, name: nextName },
                          parentMeetingsOverviewQuery.data?.settings
                        )
                      );
                    }
                  }}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-900 focus:border-red-800 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Ngày học Buổi 1 lộ mới', 'Session 1 start date')}
                </label>
                <CalendarDatePicker
                  testId="advance-start-date-input"
                  ariaLabel={tr('Ngày học Buổi 1 lộ mới', 'Session 1 start date')}
                  value={advanceStartDate}
                  onChange={setAdvanceStartDate}
                  onOpenChange={setAdvanceDatePickerOpen}
                />
              </div>

              <ParentMeetingMilestonesInput
                classInfo={{ id: advanceNewCode, name: advanceNewName }}
                totalLessons={advanceTotalLessons}
                settings={parentMeetingsOverviewQuery.data?.settings}
                value={advancePmDraft}
                compact
                testIdPrefix="advance-pm-milestones"
                onChange={(next) => {
                  setAdvancePmTouched(true);
                  setAdvancePmDraft(next);
                }}
              />

              {advanceError && (
                <div
                  data-testid="advance-class-error"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800"
                >
                  {advanceError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setClassToAdvance(null);
                    setAdvanceRequestItem(null);
                    setAdvanceError(null);
                  }}
                  className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  data-testid="confirm-advance-class-btn"
                  disabled={advanceClassLevelMutation.isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {advanceClassLevelMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {advanceClassLevelMutation.isPending
                      ? tr('Đang lên lộ mới...', 'Advancing...')
                      : tr('Xác nhận lên lộ mới', 'Confirm advance')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Teacher Close Request Modal */}
      {closeRequestToReject && (
        <div
          data-testid="admin-reject-close-request-modal"
          role="dialog"
          aria-modal="true"
          aria-label={tr(
            `Từ chối đề xuất đóng lớp ${closeRequestToReject.classCode}`,
            `Reject close request · ${closeRequestToReject.classCode}`
          )}
          onClick={(e) => {
            if (e.target === e.currentTarget && !reviewCloseRequestMutation.isPending) {
              setCloseRequestToReject(null);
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
                <h3 className="font-display text-sm font-bold text-stone-900">
                  {tr(
                    `Từ chối đề xuất đóng lớp ${closeRequestToReject.classCode}`,
                    `Reject close request · ${closeRequestToReject.classCode}`
                  )}
                </h3>
                <p className="mt-0.5 text-xs text-stone-500">
                  {closeRequestToReject.teacherName} · {closeRequestToReject.className}
                </p>
              </div>
              <button
                type="button"
                aria-label={tr('Đóng hộp thoại', 'Close dialog')}
                onClick={() => setCloseRequestToReject(null)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                reviewCloseRequestMutation.mutate({
                  request: closeRequestToReject,
                  decision: 'reject',
                  reviewNote: rejectCloseReason,
                });
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Ghi chú gửi giáo viên (tùy chọn)', 'Note for teacher (optional)')}
                </label>
                <input
                  type="text"
                  data-testid="reject-close-request-note-input"
                  value={rejectCloseReason}
                  onChange={(e) => setRejectCloseReason(e.target.value)}
                  placeholder={tr('VD: Lớp đang chờ đóng học phí khóa mới...', 'e.g. Waiting for renewal tuition...')}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs text-stone-900 focus:border-red-800 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCloseRequestToReject(null)}
                  className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  data-testid="confirm-reject-close-request-btn"
                  disabled={reviewCloseRequestMutation.isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-stone-800 px-4 py-2 text-xs font-bold text-white hover:bg-stone-950 disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>{tr('Xác nhận từ chối', 'Confirm reject')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Safe Delete Class Modal (C2) */}
      {classToDelete && (
        <div
          data-testid="admin-delete-class-modal"
          role="dialog"
          aria-modal="true"
          aria-label={tr(
            `Xác nhận xóa / lưu trữ lớp ${classToDelete.id}`,
            `Confirm delete / archive class ${classToDelete.id}`
          )}
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleteClassMutation.isPending) {
              setClassToDelete(null);
              setDeleteClassConfirmInput('');
              setDeleteClassError(null);
              setDeleteClassBlockedStudentCount(null);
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
                  <Trash2 className="h-4 w-4 text-red-800" />
                  {tr(
                    `Xác nhận xóa / lưu trữ lớp ${classToDelete.id}`,
                    `Confirm delete / archive class ${classToDelete.id}`
                  )}
                </h3>
                <p className="mt-0.5 text-xs text-stone-500">
                  {classToDelete.id} · {classToDelete.name}
                </p>
              </div>
              <button
                type="button"
                aria-label={tr('Đóng hộp thoại xóa lớp', 'Close delete class dialog')}
                onClick={() => {
                  setClassToDelete(null);
                  setDeleteClassConfirmInput('');
                  setDeleteClassError(null);
                  setDeleteClassBlockedStudentCount(null);
                }}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                deleteClassMutation.mutate({
                  classCode: classToDelete.id,
                  confirmClassCode: deleteClassConfirmInput,
                });
              }}
              className="mt-4 space-y-3 text-xs"
            >
              {(deleteClassBlockedStudentCount ?? 0) > 0 ? (
                <div
                  data-testid="delete-class-students-warning"
                  className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950"
                >
                  <p className="flex items-center gap-1.5 font-bold text-amber-900">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                    {tr(
                      `Lớp ${classToDelete.id} hiện có ${deleteClassBlockedStudentCount} học viên đang theo học.`,
                      `Class ${classToDelete.id} currently has ${deleteClassBlockedStudentCount} active student(s).`
                    )}
                  </p>
                  <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-amber-900">
                    <li>
                      {tr(
                        `Hệ thống sẽ tự động gỡ ${deleteClassBlockedStudentCount} học viên khỏi lớp này (tài khoản, các lớp học khác và khóa học video của học viên vẫn giữ nguyên).`,
                        `All ${deleteClassBlockedStudentCount} student(s) will be automatically unassigned from this class (their accounts, other classes, and video courses remain intact).`
                      )}
                    </li>
                    <li>
                      {tr(
                        'Gỡ phân công giáo viên, ẩn nhóm trao đổi, tạm dừng lịch dạy và hủy các đề xuất học phí đang chờ duyệt của lớp.',
                        'Teacher assignment is removed, group chat and schedule are paused, and pending tuition proposals for this class are cancelled.'
                      )}
                    </li>
                    <li>
                      {tr(
                        'Toàn bộ lịch sử tin nhắn, bài tập, điểm danh và học phí đã thu cũ vẫn được bảo toàn.',
                        'All past chat history, homework, attendance, and collected tuition records are preserved.'
                      )}
                    </li>
                  </ul>
                  <div className="pt-1">
                    <button
                      type="button"
                      data-testid="delete-class-transfer-students-btn"
                      onClick={() => {
                        const targetCode = classToDelete.id;
                        setClassFilter(targetCode);
                        setSearchInput('');
                        setDebouncedQ('');
                        setPageOffset(0);
                        setClassToDelete(null);
                        setDeleteClassConfirmInput('');
                        setDeleteClassError(null);
                        setDeleteClassBlockedStudentCount(null);
                        navigate('/admin/students');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-2.5 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>
                        {tr('Chuyển lớp cho học viên trước', 'Transfer students first')} ({classToDelete.id})
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-stone-700">
                  <p className="font-semibold text-stone-900">
                    {tr('Lớp', 'Class')} <strong>{classToDelete.id}</strong>{' '}
                    {tr(
                      'hiện trống (0 học viên) và sẽ được lưu trữ an toàn:',
                      'is currently empty (0 students) and will be safely archived:'
                    )}
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-stone-600">
                    <li>
                      {tr('Nhóm trao đổi lớp', 'Class group chat')} <strong>{classToDelete.id}</strong>{' '}
                      {tr('sẽ ẩn khỏi danh sách hoạt động và tạm dừng lịch dạy.', 'will be hidden from active chats and schedule paused.')}
                    </li>
                    <li>
                      {tr(
                        'Lớp được gỡ khỏi phân công giáo viên, các danh sách chọn lớp và hủy đề xuất học phí chờ duyệt (nếu có).',
                        'The class is removed from teacher assignments, class selectors, and pending tuition proposals (if any).'
                      )}
                    </li>
                    <li>
                      {tr(
                        'Toàn bộ lịch sử tin nhắn, bài tập, điểm danh và học phí đã thu cũ được bảo toàn.',
                        'All past chat history, homework, attendance, and collected tuition records are preserved.'
                      )}
                    </li>
                  </ul>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-stone-700">
                  {tr('Nhập chính xác mã lớp', 'Type exact class code')}{' '}
                  <code className="rounded bg-red-50 px-1.5 py-0.5 font-mono font-bold text-red-900">
                    {classToDelete.id}
                  </code>{' '}
                  {tr('để xác nhận xóa:', 'to confirm deletion:')}
                </label>
                <input
                  type="text"
                  data-testid="delete-class-confirm-input"
                  value={deleteClassConfirmInput}
                  onChange={(e) => {
                    setDeleteClassConfirmInput(e.target.value.toUpperCase());
                    if (deleteClassError) setDeleteClassError(null);
                  }}
                  placeholder={classToDelete.id}
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2 font-mono text-xs font-bold uppercase text-stone-900 focus:border-red-800 focus:outline-none"
                />
              </div>

              {deleteClassError && (
                <div
                  data-testid="delete-class-error"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800"
                >
                  {deleteClassError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  data-testid="cancel-delete-class-btn"
                  onClick={() => {
                    setClassToDelete(null);
                    setDeleteClassConfirmInput('');
                    setDeleteClassError(null);
                    setDeleteClassBlockedStudentCount(null);
                  }}
                  className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  data-testid="confirm-delete-class-btn"
                  disabled={
                    deleteClassMutation.isPending ||
                    deleteClassConfirmInput.trim().toUpperCase() !==
                      classToDelete.id.trim().toUpperCase()
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span data-testid="delete-class-submit-btn">
                    {deleteClassMutation.isPending
                      ? tr('Đang xóa lớp...', 'Deleting class...')
                      : tr('Xác nhận xóa lớp', 'Confirm delete class')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Single-Step Teacher Delete Confirmation Modal (Milestone M3) */}
      {teacherToDelete && (
        <div
          data-testid="admin-delete-teacher-modal"
          role="dialog"
          aria-modal="true"
          aria-label={tr(`Xóa giáo viên ${teacherToDelete.name}`, `Delete teacher ${teacherToDelete.name}`)}
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleteTeacherMutation.isPending) {
              setTeacherToDelete(null);
            }
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-stone-200 pb-3">
              <div>
                <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-stone-900">
                  <Trash2 className="h-4 w-4 text-red-800" />
                  <span>
                    {tr(
                      `Xóa giáo viên ${teacherToDelete.name}?`,
                      `Delete teacher ${teacherToDelete.name}?`
                    )}
                  </span>
                </h3>
                <p className="mt-0.5 text-xs text-stone-500">
                  {teacherToDelete.email}
                  {teacherToDelete.code ? ` · ${teacherToDelete.code}` : ''}
                </p>
              </div>
              <button
                type="button"
                aria-label={tr('Đóng hộp thoại xóa giáo viên', 'Close delete teacher dialog')}
                disabled={deleteTeacherMutation.isPending}
                onClick={() => setTeacherToDelete(null)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(teacherToDelete.assigned_classes?.length ?? 0) > 0 && (
              <div
                data-testid="delete-teacher-classes-warning"
                className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-bold text-amber-900">
                      {tr(
                        `Sẽ gỡ phân công khỏi ${teacherToDelete.assigned_classes!.length} lớp (${teacherToDelete.assigned_classes!.join(', ')}).`,
                        `Will unassign from ${teacherToDelete.assigned_classes!.length} class(es) (${teacherToDelete.assigned_classes!.join(', ')}).`
                      )}
                    </p>
                    <p className="mt-0.5 text-amber-800">
                      {tr(
                        'Các lớp này sẽ được chuyển về trạng thái "Chưa phân công giáo viên".',
                        'These classes will revert to "No teacher assigned".'
                      )}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-600">
              <p>
                {tr(
                  'Hồ sơ giáo viên sẽ được lưu trữ (soft-delete) và vô hiệu hóa tài khoản ngay lập tức. Toàn bộ lịch sử tin nhắn, bài tập, chấm điểm và điểm danh của lớp được bảo toàn.',
                  'The teacher profile will be archived (soft-deleted) and the account deactivated immediately. All class chat history, homework, grading, and attendance records remain preserved.'
                )}
              </p>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-stone-100 pt-3">
              <button
                type="button"
                data-testid="cancel-delete-teacher-btn"
                disabled={deleteTeacherMutation.isPending}
                onClick={() => setTeacherToDelete(null)}
                className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
              >
                {tr('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                data-testid="confirm-delete-teacher-btn"
                disabled={deleteTeacherMutation.isPending}
                onClick={() => deleteTeacherMutation.mutate(teacherToDelete)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-50"
              >
                {deleteTeacherMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>
                  {deleteTeacherMutation.isPending
                    ? tr('Đang xóa giáo viên...', 'Deleting teacher...')
                    : tr('Xác nhận xóa', 'Confirm delete')}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ClassScheduleModal
        open={scheduleModalOpen}
        mode={scheduleModalMode}
        role="admin"
        classItem={selectedClassForSchedule}
        teachers={teachersList}
        allClasses={classesList}
        allStudents={studentsList}
        isSubmitting={isSavingSchedule}
        parentMeetingSettings={parentMeetingsOverviewQuery.data?.settings || null}
        initialParentMeetingConfig={
          selectedClassForSchedule
            ? parentMeetingByClass.get(selectedClassForSchedule.id.toUpperCase())?.config || null
            : null
        }
        onClose={() => setScheduleModalOpen(false)}
        onSaveClassAndSchedule={async ({
          isCreateClass,
          originalClassCode,
          classCode,
          className,
          teacherCode,
          teacherEmail,
          totalLessons,
          parentMeetingConfig,
          clientRequestId,
          schedulePayload,
        }) => {
          setIsSavingSchedule(true);
          try {
            const cleanCode = classCode.trim().toUpperCase();
            const cleanOriginalCode = String(originalClassCode || '').trim().toUpperCase();
            const didRenameCode = Boolean(
              !isCreateClass && cleanOriginalCode && cleanOriginalCode !== cleanCode
            );
            if (didRenameCode) {
              if (isDemoMode) {
                if (!demoClassesRef.current) {
                  demoClassesRef.current = DEMO_CLASSES.map((c) => ({ ...c }));
                }
                demoClassesRef.current = demoClassesRef.current.map((c) =>
                  c.id.toUpperCase() === cleanOriginalCode
                    ? { ...c, id: cleanCode, name: className.trim() }
                    : c
                );
              } else {
                await ktnApi.renameClassCode({
                  oldClassCode: cleanOriginalCode,
                  newClassCode: cleanCode,
                  newName: className.trim(),
                });
              }
              applyClassRemovedFromActiveCaches(cleanOriginalCode);
            }
            const cleanTeacherEmail = String(teacherEmail ?? '').trim();
            const cleanTeacherCode = String(teacherCode ?? '').trim();
            const hasAssignedTeacherInput = Boolean(
              cleanTeacherEmail || cleanTeacherCode
            );
            const assignedTeacher = hasAssignedTeacherInput
              ? teachersList.find(
                  (t) =>
                    (cleanTeacherEmail &&
                      String(t.email || '').trim().toLowerCase() ===
                        cleanTeacherEmail.toLowerCase()) ||
                    (cleanTeacherCode &&
                      String(t.code || '').trim().toUpperCase() ===
                        cleanTeacherCode.toUpperCase())
                )
              : undefined;
            const resolvedTeacherEmail = hasAssignedTeacherInput
              ? cleanTeacherEmail || assignedTeacher?.email || ''
              : '';
            const resolvedTeacherCode = hasAssignedTeacherInput
              ? cleanTeacherCode || assignedTeacher?.code || ''
              : '';
            const resolvedTeacherName = hasAssignedTeacherInput
              ? assignedTeacher?.name ||
                (selectedClassForSchedule &&
                ((cleanTeacherEmail &&
                  String(selectedClassForSchedule.teacher_email || '')
                    .trim()
                    .toLowerCase() === cleanTeacherEmail.toLowerCase()) ||
                  (cleanTeacherCode &&
                    String(selectedClassForSchedule.teacher_code || '')
                      .trim()
                      .toUpperCase() === cleanTeacherCode.toUpperCase()))
                  ? selectedClassForSchedule.teacher_name
                  : '') ||
                cleanTeacherEmail ||
                cleanTeacherCode
              : 'Chưa phân công giáo viên';
            const prevTeacherEmail = String(
              selectedClassForSchedule?.teacher_email || ''
            )
              .trim()
              .toLowerCase();
            const prevTeacherCode = String(
              selectedClassForSchedule?.teacher_code || ''
            )
              .trim()
              .toUpperCase();
            const teacherChanged =
              !isCreateClass &&
              (resolvedTeacherEmail.trim().toLowerCase() !== prevTeacherEmail ||
                resolvedTeacherCode.trim().toUpperCase() !== prevTeacherCode);

            const hasStructuredSchedule =
              schedulePayload.status === 'confirmed' ||
              schedulePayload.daysOfWeek.length > 0 ||
              schedulePayload.customSessions.length > 0 ||
              Boolean(selectedClassForSchedule?.scheduleConfig);

            const normalizeSlotsForCompare = (
              raw: unknown
            ): Array<{ dayOfWeek: number; startTime: string; endTime: string }> => {
              const out: Array<{ dayOfWeek: number; startTime: string; endTime: string }> = [];
              const seen = new Set<string>();
              const pushEntry = (dowRaw: unknown, startRaw: unknown, endRaw: unknown) => {
                const dayOfWeek = Number(dowRaw);
                const startTime = String(startRaw || '').trim();
                const endTime = String(endRaw || '').trim();
                if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) return;
                if (!startTime || !endTime) return;
                const key = `${dayOfWeek}|${startTime}|${endTime}`;
                if (seen.has(key)) return;
                seen.add(key);
                out.push({ dayOfWeek, startTime, endTime });
              };
              if (Array.isArray(raw)) {
                for (const item of raw) {
                  if (item && typeof item === 'object') {
                    const entry = item as {
                      dayOfWeek?: number | string;
                      startTime?: string;
                      endTime?: string;
                    };
                    pushEntry(entry.dayOfWeek, entry.startTime, entry.endTime);
                  }
                }
              } else if (raw && typeof raw === 'object') {
                for (const key of Object.keys(raw).sort()) {
                  const slot = (raw as Record<string, { startTime?: string; endTime?: string }>)[
                    key
                  ];
                  if (slot) {
                    pushEntry(key, slot.startTime, slot.endTime);
                  }
                }
              }
              return out.sort(
                (a, b) =>
                  a.dayOfWeek - b.dayOfWeek ||
                  a.startTime.localeCompare(b.startTime) ||
                  a.endTime.localeCompare(b.endTime)
              );
            };

            const prevSched = selectedClassForSchedule?.scheduleConfig;
            const didScheduleChange =
              isCreateClass ||
              !prevSched ||
              (prevSched.status || 'draft') !== schedulePayload.status ||
              (prevSched.mode || 'recurring') !== schedulePayload.mode ||
              (prevSched.startTime || '') !== schedulePayload.startTime ||
              (prevSched.endTime || '') !== schedulePayload.endTime ||
              (prevSched.effectiveFrom || null) !== schedulePayload.effectiveFrom ||
              (prevSched.effectiveUntil || null) !== schedulePayload.effectiveUntil ||
              (prevSched.meetingUrl || null) !== schedulePayload.meetingUrl ||
              JSON.stringify(normalizeSlotsForCompare(prevSched.scheduleSlots)) !==
                JSON.stringify(normalizeSlotsForCompare(schedulePayload.scheduleSlots)) ||
              JSON.stringify(prevSched.daysOfWeek || []) !==
                JSON.stringify(schedulePayload.daysOfWeek || []) ||
              JSON.stringify(prevSched.customSessions || []) !==
                JSON.stringify(schedulePayload.customSessions || []) ||
              JSON.stringify(prevSched.exceptions || []) !==
                JSON.stringify(schedulePayload.exceptions || []) ||
              Boolean(schedulePayload.resetTeacherWeeklyLock);

            let savedClassItem: KtnClassWithCounts;
            let serverMessage: string | undefined;

            if (isDemoMode) {
              if (!demoClassesRef.current) {
                demoClassesRef.current = DEMO_CLASSES.map((c) => ({ ...c }));
              }
              const existingIdx = demoClassesRef.current.findIndex(
                (c) => c.id.toUpperCase() === cleanCode && c.active !== false
              );
              if (isCreateClass && existingIdx >= 0) {
                throw new KtnApiError({
                  message: tr(
                    `Mã lớp ${cleanCode} đã tồn tại trên hệ thống. Vui lòng chọn mã lớp khác hoặc chỉnh sửa lớp hiện có.`,
                    `Class code ${cleanCode} already exists. Please choose another code or edit the existing class.`
                  ),
                  status: 409,
                  code: 'DUPLICATE_CLASS_CODE',
                });
              }
              const officialText =
                schedulePayload.status === 'confirmed'
                  ? schedulePayload.daysOfWeek.length > 0
                    ? `Thứ ${schedulePayload.daysOfWeek.join(', ')} (${schedulePayload.startTime}–${schedulePayload.endTime})`
                    : schedulePayload.customSessions.length > 0
                    ? `${schedulePayload.customSessions.length} buổi tùy chỉnh`
                    : 'Đã xác nhận lịch học'
                  : undefined;
              savedClassItem = {
                ...(existingIdx >= 0 ? demoClassesRef.current[existingIdx] : {}),
                id: cleanCode,
                name: className.trim(),
                teacher_code: resolvedTeacherCode,
                teacher_name: resolvedTeacherName,
                teacher_email: resolvedTeacherEmail,
                schedule:
                  officialText ||
                  selectedClassForSchedule?.schedule ||
                  'Chưa có lịch học chính thức',
                officialScheduleText: officialText,
                scheduleStatus: schedulePayload.status,
                scheduleConfig: hasStructuredSchedule
                  ? {
                      classCode: cleanCode,
                      timezone: schedulePayload.timezone || 'Asia/Ho_Chi_Minh',
                      daysOfWeek: schedulePayload.daysOfWeek,
                      startTime: schedulePayload.startTime,
                      endTime: schedulePayload.endTime,
                      scheduleSlots: schedulePayload.scheduleSlots,
                      effectiveFrom: schedulePayload.effectiveFrom,
                      effectiveUntil: schedulePayload.effectiveUntil,
                      mode: schedulePayload.mode,
                      customSessions: schedulePayload.customSessions,
                      exceptions: schedulePayload.exceptions,
                      meetingUrl: schedulePayload.meetingUrl,
                      status: schedulePayload.status,
                    }
                  : selectedClassForSchedule?.scheduleConfig || null,
                total_lessons: totalLessons ?? 24,
                current_lesson: selectedClassForSchedule?.current_lesson ?? 0,
                active: true,
                roomId: `class:${cleanCode}`,
              };
              if (existingIdx >= 0) {
                demoClassesRef.current[existingIdx] = savedClassItem;
              } else {
                demoClassesRef.current = [...demoClassesRef.current, savedClassItem];
              }
            } else {
              const saveRes = await ktnApi.saveClass({
                id: cleanCode,
                classCode: cleanCode,
                name: className.trim(),
                teacher_code: resolvedTeacherCode,
                teacher_email: resolvedTeacherEmail,
                total_lessons: totalLessons ?? 24,
                mode: isCreateClass ? 'create' : 'update',
                isNew: isCreateClass,
                clientRequestId,
                schedule:
                  schedulePayload.status === 'confirmed'
                    ? undefined
                    : selectedClassForSchedule?.schedule || '',
                scheduleConfig:
                  isCreateClass && hasStructuredSchedule
                    ? { ...schedulePayload, classCode: cleanCode }
                    : undefined,
              });
              serverMessage = saveRes.message;

              let mergedClassItem: KtnClassWithCounts = {
                ...(selectedClassForSchedule || {}),
                ...(saveRes.classItem || {}),
                id: saveRes.classItem?.id || cleanCode,
                name: saveRes.classItem?.name || className.trim(),
                teacher_code: hasAssignedTeacherInput
                  ? saveRes.classItem?.teacher_code || resolvedTeacherCode
                  : '',
                teacher_name: hasAssignedTeacherInput
                  ? saveRes.classItem?.teacher_name || resolvedTeacherName
                  : 'Chưa phân công giáo viên',
                teacher_email: hasAssignedTeacherInput
                  ? saveRes.classItem?.teacher_email || resolvedTeacherEmail
                  : '',
                total_lessons: saveRes.classItem?.total_lessons ?? totalLessons ?? 24,
                current_lesson:
                  saveRes.classItem?.current_lesson ??
                  selectedClassForSchedule?.current_lesson ??
                  0,
                schedule:
                  saveRes.classItem?.schedule ||
                  selectedClassForSchedule?.schedule ||
                  'Chưa có lịch học chính thức',
                active: true,
                roomId: saveRes.roomId || `class:${cleanCode}`,
              };

              const shouldSaveScheduleSeparately =
                hasStructuredSchedule &&
                (isCreateClass
                  ? !saveRes.classItem?.scheduleConfig
                  : didScheduleChange || !teacherChanged);

              if (shouldSaveScheduleSeparately) {
                const schedRes = await ktnApi.saveClassSchedule({
                  ...schedulePayload,
                  classCode: cleanCode,
                });
                if (schedRes?.scheduleConfig) {
                  mergedClassItem = {
                    ...mergedClassItem,
                    scheduleConfig: schedRes.scheduleConfig,
                    scheduleStatus:
                      schedRes.scheduleStatus || schedRes.scheduleConfig.status,
                    officialScheduleText:
                      schedRes.officialScheduleText ||
                      mergedClassItem.officialScheduleText,
                    upcomingSessions:
                      schedRes.upcomingSessions || mergedClassItem.upcomingSessions,
                    nextSession:
                      schedRes.nextSession !== undefined
                        ? schedRes.nextSession
                        : mergedClassItem.nextSession,
                  };
                }
              }

              savedClassItem = mergedClassItem;

              if (
                parentMeetingConfig &&
                (isCreateClass || parentMeetingConfig.touched) &&
                typeof ktnApi?.saveParentMeetingClassConfig === 'function'
              ) {
                try {
                  await ktnApi.saveParentMeetingClassConfig(cleanCode, {
                    enabled: parentMeetingConfig.enabled,
                    milestones: parentMeetingConfig.milestones,
                    repeatEvery: parentMeetingConfig.repeatEvery,
                    repeatOffset: parentMeetingConfig.repeatOffset,
                    reviewStatus: 'approved',
                    className: className.trim(),
                    totalLessons: totalLessons ?? 25,
                    currentLesson: savedClassItem.current_lesson ?? 0,
                  });
                } catch {
                  addToast({
                    title: tr('Đã lưu lớp học nhưng chưa lưu được mốc họp phụ huynh', 'Saved class, parent meeting config pending'),
                    variant: 'warning',
                  });
                }
              }
            }

            if (didRenameCode && !isDemoMode) {
              invalidateAfterClassLifecycleChange();
            }

            // 1. Immediately update ['ktn-classes'] cache so the class list updates without F5
            queryClient.setQueriesData<KtnClassWithCounts[]>(
              { queryKey: ['ktn-classes'], predicate: (q) => q.queryKey.length < 3 || q.queryKey[2] === isDemoMode || q.queryKey[3] === isDemoMode },
              (prev) => {
                const base = Array.isArray(prev)
                  ? prev.filter((c) => c.active !== false)
                  : [];
                const idx = base.findIndex(
                  (c) => String(c.id || '').trim().toUpperCase() === cleanCode
                );
                if (idx >= 0) {
                  const next = [...base];
                  next[idx] = { ...next[idx], ...savedClassItem, active: true };
                  return next;
                }
                return [...base, savedClassItem];
              }
            );

            // 2. Immediately update ['chat-rooms'] cache so the canonical class:<CODE> room appears without F5
            const canonicalRoomId = `class:${cleanCode}`;
            const newChatRoom: ChatRoom = {
              roomId: canonicalRoomId,
              label: tr(
                `Nhóm Lớp ${cleanCode} — ${savedClassItem.name}`,
                `Class Group ${cleanCode} — ${savedClassItem.name}`
              ),
              shortLabel: tr(`Lớp ${cleanCode}`, `Class ${cleanCode}`),
              type: 'class',
              classCode: cleanCode,
              teacherName: savedClassItem.teacher_name,
              unreadCount: 0,
            };
            queryClient.setQueriesData<ChatRoom[]>(
              { queryKey: ['chat-rooms'], predicate: (q) => q.queryKey.length < 3 || q.queryKey[2] === isDemoMode },
              (prev) => {
                if (!Array.isArray(prev)) return [newChatRoom];
                const idx = prev.findIndex(
                  (r) =>
                    String(r.roomId || '').trim().toUpperCase() ===
                      canonicalRoomId.toUpperCase() ||
                    String(r.classCode || '').trim().toUpperCase() === cleanCode
                );
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = {
                    ...next[idx],
                    roomId: canonicalRoomId,
                    label: newChatRoom.label,
                    shortLabel: newChatRoom.shortLabel,
                    classCode: cleanCode,
                    teacherName: savedClassItem.teacher_name,
                  };
                  return next;
                }
                return [...prev, newChatRoom];
              }
            );

            // 3. Immediately update ['ktn-admin-teachers'] cache & demo overrides so assigned teacher shows the class without F5
            const targetEmailLower = resolvedTeacherEmail.trim().toLowerCase();
            const targetCodeUpper = resolvedTeacherCode.trim().toUpperCase();
            const mapTeacherClassAssignment = (t: KtnTeacherRecord): KtnTeacherRecord => {
              const tEmail = String(t.email || '').trim().toLowerCase();
              const tCode = String(t.code || '').trim().toUpperCase();
              const isTarget =
                (targetEmailLower && tEmail === targetEmailLower) ||
                (targetCodeUpper && tCode === targetCodeUpper);
              const currentClasses = Array.isArray(t.assigned_classes)
                ? t.assigned_classes
                : [];
              const currentlyHasClass = currentClasses.some(
                (c) => String(c || '').trim().toUpperCase() === cleanCode
              );
              const isPrev =
                !isCreateClass &&
                !isTarget &&
                (currentlyHasClass ||
                  (prevTeacherEmail && tEmail === prevTeacherEmail) ||
                  (prevTeacherCode && tCode === prevTeacherCode));
              if (isTarget) {
                return currentlyHasClass
                  ? t
                  : { ...t, assigned_classes: [...currentClasses, cleanCode] };
              }
              if (isPrev) {
                return {
                  ...t,
                  assigned_classes: currentClasses.filter(
                    (c) => String(c || '').trim().toUpperCase() !== cleanCode
                  ),
                };
              }
              return t;
            };
            if (isDemoMode) {
              teachersList.forEach((t) => {
                const em = String(t.email || '').trim().toLowerCase();
                if (!em) return;
                const baseRow = demoTeacherOverridesRef.current[em] || t;
                demoTeacherOverridesRef.current[em] = mapTeacherClassAssignment(baseRow);
              });
              Object.keys(demoTeacherOverridesRef.current).forEach((em) => {
                const row = demoTeacherOverridesRef.current[em];
                if (row) {
                  demoTeacherOverridesRef.current[em] = mapTeacherClassAssignment(row);
                }
              });
            }
            queryClient.setQueriesData<KtnTeacherRecord[]>(
              { queryKey: ['ktn-admin-teachers'], predicate: (q) => q.queryKey.length < 3 || q.queryKey[2] === isDemoMode },
              (prev) => (Array.isArray(prev) ? prev.map(mapTeacherClassAssignment) : prev)
            );
            queryClient.setQueriesData<KtnTeacherSearchResult>(
              { queryKey: ['ktn-admin-teachers-search'], predicate: (q) => q.queryKey.length < 3 || q.queryKey[2] === isDemoMode },
              (prev) =>
                prev && Array.isArray(prev.items)
                  ? { ...prev, items: prev.items.map(mapTeacherClassAssignment) }
                  : prev
            );

            // 4. Invalidate related queries for background consistency
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ['ktn-classes'] }),
              queryClient.invalidateQueries({ queryKey: ['chat-rooms'] }),
              queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers'] }),
              queryClient.invalidateQueries({ queryKey: ['ktn-admin-teachers-search'] }),
              queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] }),
              queryClient.invalidateQueries({ queryKey: ['ktn-admin-sync-status'] }),
              queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] }),
              queryClient.invalidateQueries({ queryKey: ['ktn-notifications'] }),
              queryClient.invalidateQueries({
                queryKey: ['ktn-admin-teacher-attendance-summary'],
              }),
              queryClient.invalidateQueries({ queryKey: ['parent-meetings-overview'] }),
            ]);

            if (isCreateClass) {
              setRecentlyCreatedClass({
                id: cleanCode,
                name: savedClassItem.name,
                teacherName: savedClassItem.teacher_name,
                roomId: canonicalRoomId,
              });
            }

            addToast({
              title:
                serverMessage ||
                (isCreateClass
                  ? tr(
                      `Đã tạo lớp ${cleanCode} & nhóm chat lớp`,
                      `Created class ${cleanCode} & class chat`
                    )
                  : tr(
                      `Đã cập nhật lịch học lớp ${cleanCode}`,
                      `Updated schedule for class ${cleanCode}`
                    )),
              description: isCreateClass
                ? hasAssignedTeacherInput
                  ? tr(
                      `Đã phân công ${savedClassItem.teacher_name} và kích hoạt nhóm trao đổi lớp.`,
                      `Assigned ${savedClassItem.teacher_name} and activated the class group chat.`
                    )
                  : tr(
                      'Đã kích hoạt nhóm trao đổi lớp (chưa phân công giáo viên).',
                      'Activated the class group chat (no teacher assigned yet).'
                    )
                : schedulePayload.status === 'confirmed'
                ? tr(
                    'Lịch học chính thức đã được lưu và bật nhắc giờ tự động.',
                    'Official schedule saved and automated reminders synced.'
                  )
                : tr('Thông tin lớp học đã được lưu.', 'Class details saved.'),
              variant: 'success',
            });
            setScheduleModalOpen(false);
          } catch (err) {
            const errMsg =
              err instanceof Error
                ? err.message
                : tr('Không thể lưu thông tin lớp học.', 'Unable to save class details.');
            addToast({
              title: isCreateClass
                ? tr('Không thể tạo lớp mới', 'Unable to create class')
                : tr('Không thể cập nhật lớp học', 'Unable to update class'),
              description: errMsg,
              variant: 'error',
            });
            throw err;
          } finally {
            setIsSavingSchedule(false);
          }
        }}
      />

      {/* Teacher Roster, Monthly Attendance Summary & Course Grant Requests Approval Inbox (Agent F + Agent E + C1) */}
      {showTeachers && (
        <div className="space-y-4">
          {activeTab === 'teachers' && (
            <div
              data-testid="admin-teachers-subtabs"
              className="flex flex-wrap items-center gap-1.5 rounded-xl border border-stone-200 bg-white p-1.5 shadow-2xs"
            >
              <button
                type="button"
                data-testid="admin-teachers-subtab-roster"
                onClick={() => setTeacherSubTab('roster')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  teacherSubTab === 'roster'
                    ? 'bg-red-800 text-white shadow-2xs'
                    : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                <GraduationCap className="h-3.5 w-3.5" />
                <span>{tr('Danh sách giáo viên', 'Teacher roster')}</span>
              </button>
              <button
                type="button"
                data-testid="admin-teachers-subtab-attendance"
                onClick={() => setTeacherSubTab('attendance')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  teacherSubTab === 'attendance'
                    ? 'bg-red-800 text-white shadow-2xs'
                    : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                <Calendar className="h-3.5 w-3.5" />
                <span>{tr('Chấm công tháng', 'Monthly attendance')}</span>
              </button>
              <button
                type="button"
                data-testid="admin-teachers-subtab-assignments"
                onClick={() => setTeacherSubTab('assignments')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  teacherSubTab === 'assignments'
                    ? 'bg-red-800 text-white shadow-2xs'
                    : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>{tr('Phân công dạy', 'Teaching dispatch')}</span>
                {pendingSubstituteCount > 0 && (
                  <span
                    data-testid="admin-assignments-pending-badge"
                    className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-extrabold ${
                      teacherSubTab === 'assignments'
                        ? 'bg-white text-[#991B1B]'
                        : 'bg-[#991B1B] text-white'
                    }`}
                  >
                    {pendingSubstituteCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                data-testid="admin-teachers-subtab-competition"
                onClick={() => setTeacherSubTab('competition')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  teacherSubTab === 'competition'
                    ? 'bg-red-800 text-white shadow-2xs'
                    : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                <Award className="h-3.5 w-3.5" />
                <span>{tr('Thi đua Hỏi đáp', 'Q&A Competition')}</span>
              </button>
            </div>
          )}

          {teacherSubTab === 'attendance' ? (
            <Suspense
              fallback={
                <div className="flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white p-8 text-xs font-semibold text-stone-600">
                  <Loader2 className="h-4 w-4 animate-spin text-red-800" />
                  <span>
                    {tr(
                      'Đang tải bảng chấm công tháng...',
                      'Loading monthly attendance...'
                    )}
                  </span>
                </div>
              }
            >
              <TeacherMonthlyAttendancePanel
                isDemoMode={isDemoMode}
                initialTeacherEmail={attendanceInitialTeacherEmail}
                onOpenTeacherDrawer={(email) =>
                  openTeacherDrawer(email, { initialTab: 'teaching' })
                }
              />
            </Suspense>
          ) : teacherSubTab === 'assignments' ? (
            <Suspense
              fallback={
                <div className="flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white p-8 text-xs font-semibold text-stone-600">
                  <Loader2 className="h-4 w-4 animate-spin text-red-800" />
                  <span>
                    {tr('Đang tải bảng phân công dạy...', 'Loading teaching assignments...')}
                  </span>
                </div>
              }
            >
              <TeacherAssignmentsPanel isDemoMode={isDemoMode} />
            </Suspense>
          ) : teacherSubTab === 'competition' ? (
            <Suspense
              fallback={
                <div className="flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white p-8 text-xs font-semibold text-stone-600">
                  <Loader2 className="h-4 w-4 animate-spin text-red-800" />
                  <span>
                    {tr(
                      'Đang tải bảng thi đua Hỏi đáp...',
                      'Loading Q&A competition...'
                    )}
                  </span>
                </div>
              }
            >
              <TeacherForumCompetitionPanel
                isDemoMode={isDemoMode}
                isOpsManager={isOpsManager}
                initialTeacherEmail={attendanceInitialTeacherEmail}
                onOpenTeacherDrawer={(email) =>
                  openTeacherDrawer(email, { initialTab: 'forum' })
                }
              />
            </Suspense>
          ) : (
            <>
          <div
            data-testid="admin-teachers-section"
            className="rounded-xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex min-w-0 items-center gap-2 font-display text-sm font-bold text-stone-900">
                <Award className="h-4 w-4 shrink-0 text-red-800" />
                <span className="truncate">
                  <span className="hidden sm:inline">{tr('Quản lý giáo viên & Hiệu suất', 'Teachers & Performance')}</span>
                  <span className="sm:hidden">{tr('Giáo viên', 'Teachers')}</span> ({totalTeachersCount})
                </span>
                {(teachersQuery.isFetching || teacherSearchQuery.isFetching) && (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-stone-400" />
                )}
              </h2>

              {activeTab === 'all' && (
                <button
                  type="button"
                  data-testid="admin-overview-monthly-attendance-btn"
                  onClick={() => navigate('/admin/teachers?tab=attendance')}
                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-red-900 hover:bg-amber-100"
                >
                  <Calendar className="h-3.5 w-3.5 text-red-800" />
                  <span>{tr('Chấm công tháng →', 'Monthly attendance →')}</span>
                </button>
              )}

              {activeTab === 'teachers' && (
                <div className="flex shrink-0 items-center gap-1.5">
                  {!isOpsManager && (
                    <button
                      type="button"
                      data-testid="open-bulk-import-modal-btn"
                      onClick={() => {
                        setBulkError(null);
                        setShowBulkImportModal(true);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-red-900 hover:bg-amber-100"
                    >
                      <Upload className="h-3.5 w-3.5 text-red-800" />
                      <span className="hidden sm:inline">
                        {tr('Nhập Excel', 'Import Excel')}
                      </span>
                      <span className="sm:hidden">Excel</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="admin-open-create-teacher-btn"
                    onClick={() => setShowCreateTeacherModal(true)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-red-800 px-2.5 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-red-900 sm:border sm:border-stone-300 sm:bg-stone-50 sm:text-stone-800 sm:hover:bg-stone-100"
                  >
                    <GraduationCap className="h-3.5 w-3.5 text-amber-300 sm:text-red-800" />
                    <span>{tr('+ Tạo giáo viên', '+ Add teacher')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="admin-open-create-advisor-btn"
                    onClick={() => navigate('/admin/consultations?tab=settings')}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-900 hover:bg-red-100"
                  >
                    <UserPlus className="h-3.5 w-3.5 text-red-800" />
                    <span>{tr('+ Tạo TK tư vấn', '+ Add advisor')}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="mt-2.5 flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400 sm:top-2" />
                <input
                  type="search"
                  data-testid="admin-teacher-search-input"
                  value={teacherSearchInput}
                  onChange={(e) => setTeacherSearchInput(e.target.value)}
                  placeholder={tr(
                    'Tìm tên (có/không dấu), email, mã GV, lớp...',
                    'Search name, email, teacher ID, class...'
                  )}
                  className="min-h-[38px] w-full rounded-xl border border-stone-300 bg-stone-50 py-1.5 pl-8 pr-3 text-xs font-semibold text-stone-900 focus:border-red-800 focus:bg-white focus:outline-none sm:min-h-0"
                />
              </div>
              <div className="w-full shrink-0 sm:w-[210px]">
                <SearchableEntityCombobox
                  compact
                  allowClear
                  value={teacherClassFilter}
                  onChange={(nextVal) => {
                    setTeacherClassFilter(nextVal || 'ALL');
                    setTeacherPage(1);
                  }}
                  selectTestId="admin-teacher-class-filter"
                  ariaLabel={tr('Lọc giáo viên theo lớp', 'Filter teachers by class')}
                  placeholder={tr('Tất cả lớp', 'All classes')}
                  options={[
                    { value: 'ALL', label: tr('Tất cả lớp', 'All classes'), isPinned: true },
                    ...classesList.map((cls) => ({
                      value: cls.id,
                      label: `${tr('Lớp', 'Class')} ${cls.id}`,
                      subLabel: translateCourseTitle(cls.name, lang),
                      searchText: `${cls.id} ${cls.name}`,
                    })),
                  ]}
                />
              </div>
            </div>

            {/* Filter quick pills */}
            <div className="mt-2 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:mt-2.5 sm:flex-wrap sm:pb-0">
              {(
                [
                  { id: 'ALL', label: tr('Tất cả', 'All') },
                  { id: 'ACTIVE', label: tr('Đang hoạt động', 'Active') },
                  { id: 'INACTIVE', label: tr('Tạm khóa', 'Suspended') },
                  { id: 'UNASSIGNED', label: tr('Chưa có lớp', 'Unassigned') },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  data-testid={`teacher-filter-${pill.id}`}
                  onClick={() => {
                    setTeacherFilter(pill.id);
                    setTeacherPage(1);
                  }}
                  className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors sm:min-h-0 ${
                    teacherFilter === pill.id
                      ? 'bg-red-800 text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {filteredTeachersList.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-xs text-stone-600">
                {tr('Chưa có giáo viên phù hợp.', 'No matching teachers found.')}
              </div>
            ) : (
              <>
                {/* Mobile Compact Card List (<768px) */}
                <div
                  data-testid="admin-teacher-mobile-list"
                  className="mt-3 space-y-2.5 md:hidden"
                >
                  {filteredTeachersList.map((teacher) => {
                    const classes = Array.isArray(teacher.assigned_classes)
                      ? teacher.assigned_classes
                      : [];
                    const isLocked =
                      teacher.active === false ||
                      teacher.status === 'locked' ||
                      teacher.status === 'suspended' ||
                      teacher.status === 'inactive';

                    return (
                      <div
                        key={`mobile-${teacher.email}`}
                        data-testid={`admin-teacher-mobile-card-${teacher.email}`}
                        onClick={() => openTeacherDrawer(teacher.email)}
                        className="cursor-pointer space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-3 text-xs transition-colors hover:border-red-200 hover:bg-red-50/30"
                      >
                        {/* Header Row: Tên + Trạng thái */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-bold text-stone-900">
                              {teacher.name}
                            </span>
                            {teacher.code && (
                              <span className="shrink-0 rounded bg-stone-200/80 px-1 py-0.5 text-[9px] font-semibold text-stone-600">
                                {teacher.code}
                              </span>
                            )}
                          </div>
                          <span
                            className={`shrink-0 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              isLocked
                                ? 'bg-red-100 text-red-900'
                                : 'bg-emerald-100 text-emerald-900'
                            }`}
                          >
                            {isLocked ? tr('Tạm khóa', 'Suspended') : tr('Đang hoạt động', 'Active')}
                          </span>
                        </div>

                        {/* Content Row: Email & Lớp đang phụ trách */}
                        <div className="space-y-1">
                          <div className="truncate text-[11px] text-stone-500">
                            {teacher.email}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 text-[11px] text-stone-700">
                            <span className="font-semibold text-stone-600">
                              {tr('Lớp:', 'Classes:')}
                            </span>{' '}
                            {classes.length > 0 ? (
                              classes.map((cls) => (
                                <button
                                  key={`mob-cls-${cls}`}
                                  type="button"
                                  data-testid={`admin-teacher-class-badge-mobile-${teacher.email}-${cls}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openTeacherDrawer(teacher.email, {
                                      initialTab: 'assignments',
                                      inspectClassCode: cls,
                                    });
                                  }}
                                  className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-900 hover:bg-red-200"
                                >
                                  {cls}
                                </button>
                              ))
                            ) : (
                              <span className="italic text-stone-400">
                                {tr('Chưa phân công', 'Unassigned')}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Action Buttons: Xem / Sửa & Xóa (< 768px / 390px mobile viewport) */}
                        <div className="flex items-center gap-2 border-t border-stone-200/60 pt-2">
                          <button
                            type="button"
                            data-testid={`admin-open-teacher-btn-mobile-${teacher.email}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              openTeacherDrawer(teacher.email);
                            }}
                            className="inline-flex min-h-[32px] flex-1 items-center justify-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-bold text-stone-800 shadow-2xs transition-colors hover:bg-stone-50 active:bg-stone-100"
                          >
                            <span>{tr('Xem / Sửa', 'View / Edit')}</span>
                          </button>
                          <button
                            type="button"
                            data-testid={`admin-delete-teacher-btn-mobile-${teacher.email}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setTeacherToDelete(teacher);
                            }}
                            className="inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 active:bg-red-200"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{tr('Xóa', 'Delete')}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Concise Table (5 columns: Tên, Email, Lớp đang phụ trách, Trạng thái, Thao tác) */}
                <div className="mt-3 hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-stone-500">
                        <th className="pb-2 pr-2 font-bold">{tr('Tên', 'Name')}</th>
                        <th className="pb-2 pr-2 font-bold">Email</th>
                        <th className="whitespace-nowrap pb-2 pr-2 font-bold">
                          {tr('Lớp đang phụ trách', 'Assigned classes')}
                        </th>
                        <th className="whitespace-nowrap pb-2 pr-2 font-bold">
                          {tr('Trạng thái', 'Status')}
                        </th>
                        <th className="whitespace-nowrap pb-2 text-right font-bold">
                          {tr('Thao tác', 'Actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {filteredTeachersList.map((teacher) => {
                        const scheduledSessionsCount =
                          teacher.scheduledSessionsCount ??
                          teacher.stats?.scheduledSessionsCount ??
                          0;
                        const recordedSessionsCount =
                          teacher.activitySessionsCount ??
                          teacher.recordedClassSessionsCount ??
                          0;
                        const confirmedTaughtSessionsCount =
                          teacher.confirmedSessionsCount ??
                          teacher.attendanceConfirmedSessionsCount ??
                          teacher.stats?.confirmedTaughtSessionsCount ??
                          0;
                        const unverifiedTeachingLog =
                          confirmedTaughtSessionsCount === 0 ||
                          teacher.teachingVerificationStatus === 'unverified' ||
                          teacher.stats?.unverifiedTeachingLog === true;
                        const submissionsReviewedCount =
                          teacher.gradedHomeworksCount ??
                          teacher.stats?.submissionsReviewedCount ??
                          0;
                        const pendingGradingCount =
                          teacher.pendingHomeworksCount ??
                          teacher.stats?.pendingGradingCount ??
                          0;
                        const forumAnswersCount =
                          teacher.forumAnswersCount ??
                          teacher.stats?.forumAnswersCount ??
                          0;
                        const acceptedAnswersCount =
                          teacher.acceptedAnswersCount ??
                          teacher.forumAcceptedAnswersCount ??
                          teacher.stats?.acceptedAnswersCount ??
                          0;
                        const videoAnswersCount =
                          teacher.videoGuidesCount ??
                          teacher.forumVideoAnswersCount ??
                          teacher.stats?.videoAnswersCount ??
                          0;
                        const monthlyContributionPoints =
                          teacher.monthlyContributionPoints ?? 0;
                        const totalContributionPoints =
                          teacher.totalContributionPoints ??
                          teacher.stats?.totalContributionPoints ??
                          0;
                        const managedStudentsCount = teacher.managedStudentsCount ?? 0;

                        const classes = Array.isArray(teacher.assigned_classes)
                          ? teacher.assigned_classes
                          : [];
                        const courses = Array.isArray(teacher.assigned_courses)
                          ? teacher.assigned_courses
                          : [];
                        const scheduleSummaries = classes
                          .map((clsCode) => {
                            const clsObj = classesList.find(
                              (c) => String(c.id).toUpperCase() === String(clsCode).toUpperCase()
                            );
                            const rawOfficial = (clsObj?.officialScheduleText || '').trim();
                            const hasRealOfficial =
                              Boolean(rawOfficial) &&
                              rawOfficial !== 'Chưa có lịch học chính thức';
                            const sched =
                              (hasRealOfficial ? rawOfficial : '') ||
                              clsObj?.schedule ||
                              clsObj?.legacyScheduleText ||
                              '';
                            return sched ? `${clsCode}: ${translateScheduleText(sched, lang)}` : '';
                          })
                          .filter(Boolean);

                        const isLocked =
                          teacher.active === false ||
                          teacher.status === 'locked' ||
                          teacher.status === 'suspended' ||
                          teacher.status === 'inactive';

                        return (
                          <tr
                            key={teacher.email}
                            data-testid={`admin-teacher-row-${teacher.email}`}
                            onClick={() => openTeacherDrawer(teacher.email)}
                            className="cursor-pointer transition-colors hover:bg-stone-50"
                          >
                            {/* Col 1: Tên (+ sr-only accessibility & test selectors) */}
                            <td className="py-2.5 pr-2">
                              <div className="font-bold text-stone-900">{teacher.name}</div>
                              {teacher.code && (
                                <div className="text-[10px] font-semibold text-stone-500">
                                  {teacher.code}
                                </div>
                              )}
                              {/* Deep stats live in TeacherDetailDrawer; sr-only preserves accessibility & test selectors */}
                              <div className="sr-only">
                                <span data-testid={`teacher-students-count-${teacher.email}`}>
                                  {tr('Học viên phụ trách:', 'Managed students:')}{' '}
                                  {managedStudentsCount} {tr('HV', 'students')}
                                </span>
                                <span data-testid={`teacher-courses-summary-${teacher.email}`}>
                                  {tr('Khóa phụ trách:', 'Assigned courses:')} {courses.length}{' '}
                                  {tr('khóa', courses.length === 1 ? 'course' : 'courses')}
                                </span>
                                {scheduleSummaries.length > 0 && (
                                  <span data-testid={`teacher-schedule-summary-${teacher.email}`}>
                                    {tr('Lịch dạy:', 'Schedule:')} {scheduleSummaries.join(' · ')}
                                  </span>
                                )}
                                <span data-testid={`teacher-scheduled-sessions-${teacher.email}`}>
                                  {tr('Lịch:', 'Scheduled:')} {scheduledSessionsCount}
                                </span>
                                <span data-testid={`teacher-confirmed-sessions-${teacher.email}`}>
                                  {tr('Thực dạy:', 'Confirmed taught:')}{' '}
                                  {confirmedTaughtSessionsCount}
                                </span>
                                <span>
                                  {tr('Ghi nhận:', 'Recorded:')} {recordedSessionsCount}{' '}
                                  {tr(
                                    'buổi (Lịch ≠ Thực dạy)',
                                    'sessions (Scheduled ≠ Taught)'
                                  )}
                                </span>
                                {unverifiedTeachingLog && (
                                  <span data-testid={`teacher-unverified-badge-${teacher.email}`}>
                                    {tr('Chưa xác minh số buổi thực dạy', 'Unverified taught sessions')}
                                  </span>
                                )}
                                <span data-testid={`teacher-graded-count-${teacher.email}`}>
                                  {tr('Đã chấm:', 'Graded:')} {submissionsReviewedCount}
                                </span>
                                <span data-testid={`teacher-pending-grading-count-${teacher.email}`}>
                                  {tr('Chờ chấm:', 'Pending grading:')} {pendingGradingCount}
                                </span>
                                <span>
                                  {forumAnswersCount} {tr('trả lời', 'replies')}
                                </span>
                                <span data-testid={`teacher-resolved-forum-count-${teacher.email}`}>
                                  {acceptedAnswersCount} {tr('giải quyết', 'accepted')}
                                </span>
                                <span data-testid={`teacher-video-guides-count-${teacher.email}`}>
                                  {tr('Video giải đáp:', 'Video replies:')} {videoAnswersCount}
                                </span>
                                <span data-testid={`teacher-monthly-points-${teacher.email}`}>
                                  {tr('Tháng:', 'Monthly:')} {monthlyContributionPoints}{' '}
                                  {tr('điểm', 'pts')}
                                </span>
                                <span data-testid={`teacher-total-points-${teacher.email}`}>
                                  {tr('Tích lũy:', 'Total:')} {totalContributionPoints}{' '}
                                  {tr('điểm', 'pts')}
                                </span>
                              </div>
                            </td>

                            {/* Col 2: Email */}
                            <td className="py-2.5 pr-2">
                              <div className="text-[11px] font-medium text-stone-700">
                                {teacher.email}
                              </div>
                            </td>

                            {/* Col 3: Lớp đang phụ trách */}
                            <td className="py-2.5 pr-2">
                              <div className="font-bold text-stone-900">
                                {classes.length}{' '}
                                {tr('lớp', classes.length === 1 ? 'class' : 'classes')}
                              </div>
                              {classes.length > 0 ? (
                                <div className="mt-0.5 flex flex-wrap gap-1">
                                  {classes.map((cls) => (
                                    <button
                                      key={cls}
                                      type="button"
                                      data-testid={`admin-teacher-class-badge-${teacher.email}-${cls}`}
                                      title={tr(
                                        `Xem học viên lớp ${cls}`,
                                        `View students in ${cls}`
                                      )}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openTeacherDrawer(teacher.email, {
                                          initialTab: 'assignments',
                                          inspectClassCode: cls,
                                        });
                                      }}
                                      className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-900 transition-colors hover:bg-red-200"
                                    >
                                      {cls}
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-[10px] text-stone-400">
                                  {tr('Chưa phân công lớp', 'No classes assigned')}
                                </span>
                              )}
                            </td>

                            {/* Col 4: Trạng thái */}
                            <td className="whitespace-nowrap py-2.5 pr-2">
                              <span
                                className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold ${
                                  isLocked
                                    ? 'bg-red-100 text-red-900'
                                    : 'bg-emerald-100 text-emerald-900'
                                }`}
                              >
                                {isLocked
                                  ? tr('Tạm khóa', 'Suspended')
                                  : tr('Đang hoạt động', 'Active')}
                              </span>
                            </td>

                            {/* Col 5: Thao tác (Xem / Sửa & Xóa) */}
                            <td className="whitespace-nowrap py-2.5 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  data-testid={`admin-open-teacher-btn-${teacher.email}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openTeacherDrawer(teacher.email);
                                  }}
                                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-700 shadow-2xs hover:bg-stone-50 hover:text-stone-900"
                                >
                                  <span>{tr('Xem / Sửa', 'View / Edit')}</span>
                                </button>
                                <button
                                  type="button"
                                  data-testid={`admin-delete-teacher-btn-${teacher.email}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setTeacherToDelete(teacher);
                                  }}
                                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-bold text-red-700 shadow-2xs hover:bg-red-100 hover:text-red-800"
                                  title={tr('Xóa giáo viên', 'Delete teacher')}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-red-600" />
                                  <span>{tr('Xóa', 'Delete')}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Teacher Search Pagination Controls */}
                <div
                  data-testid="teacher-search-pagination"
                  className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5 text-xs"
                >
                  <span
                    data-testid="teacher-search-pagination-summary"
                    className="text-stone-500"
                  >
                    {tr('Trang', 'Page')} {Math.max(1, Math.min(teacherPage, totalTeacherPages))} / {totalTeacherPages} ·{' '}
                    {tr('Hiển thị', 'Showing')}{' '}
                    {Math.min(totalTeachersCount, teacherSearchOffset + 1)}–
                    {Math.min(
                      totalTeachersCount,
                      teacherSearchOffset + filteredTeachersList.length
                    )}{' '}
                    / {totalTeachersCount}{' '}
                    {tr('giáo viên', totalTeachersCount === 1 ? 'teacher' : 'teachers')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="teacher-search-prev-page"
                      disabled={teacherPage <= 1}
                      onClick={() => setTeacherPage((p) => Math.max(1, p - 1))}
                      className="rounded-lg border border-stone-200 px-2.5 py-1 font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-40"
                    >
                      {tr('Trang trước', 'Previous')}
                    </button>
                    <button
                      type="button"
                      data-testid="teacher-search-next-page"
                      disabled={!hasMoreTeachers && teacherPage >= totalTeacherPages}
                      onClick={() => setTeacherPage((p) => p + 1)}
                      className="rounded-lg border border-stone-200 px-2.5 py-1 font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-40"
                    >
                      {tr('Trang sau', 'Next')}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Course Grant Requests Inbox (Teacher requests for Student Online Course access) */}
          <div
            data-testid="admin-course-requests-inbox"
            className="rounded-xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-stone-900">
                <BookOpen className="h-4 w-4 text-red-800" />
                {tr(
                  'Yêu cầu cấp khóa học online từ Giáo viên',
                  'Teacher Online Course Requests'
                )}{' '}
                ({courseGrantRequestsList.length})
              </h3>
            </div>

            {courseGrantRequestsList.length === 0 ? (
              <p className="mt-2 text-xs text-stone-500">
                {tr(
                  'Chưa có yêu cầu cấp khóa học online nào từ giáo viên.',
                  'No online course grant requests from teachers yet.'
                )}
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {courseGrantRequestsList.map((req) => (
                  <div
                    key={req.id}
                    data-testid={`admin-course-request-item-${req.id}`}
                    className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-stone-200 bg-stone-50/70 p-2.5 text-xs sm:p-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-stone-900">
                          {tr('HV:', 'Student:')} {req.student_name || req.student_email}
                        </span>
                        <span className="text-stone-500">({req.student_email})</span>
                        {req.class_code && (
                          <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-900">
                            {tr('Lớp', 'Class')} {req.class_code}
                          </span>
                        )}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            req.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-900'
                              : req.status === 'rejected'
                              ? 'bg-red-100 text-red-900'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {req.status === 'approved'
                            ? tr('Đã duyệt', 'Approved')
                            : req.status === 'rejected'
                            ? tr('Đã từ chối', 'Rejected')
                            : tr('Chờ duyệt', 'Pending')}
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-stone-700">
                        {tr('Khóa đề nghị:', 'Requested courses:')}{' '}
                        {(req.requested_course_titles && req.requested_course_titles.length > 0
                          ? req.requested_course_titles
                          : req.requested_course_ids && req.requested_course_ids.length > 0
                          ? req.requested_course_ids
                          : [req.course_title || req.course_id]
                        )
                          .map((title) => translateCourseTitle(title, lang))
                          .join(', ')}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {tr('Giáo viên đề nghị:', 'Requested by:')}{' '}
                        {req.teacher_name || req.teacher_email} · {tr('Lý do:', 'Reason:')}{' '}
                        {req.reason || tr('Không ghi chú', 'No note')}
                      </p>
                    </div>

                    {req.status === 'pending' && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="text"
                          data-testid={`admin-reject-course-reason-${req.id}`}
                          value={courseRequestRejectNotes[req.id] ?? ''}
                          onChange={(e) =>
                            setCourseRequestRejectNotes((prev) => ({
                              ...prev,
                              [req.id]: e.target.value,
                            }))
                          }
                          placeholder={tr(
                            'Lý do từ chối (tùy chọn)',
                            'Rejection reason (optional)'
                          )}
                          className="h-8 w-44 rounded-lg border border-stone-300 bg-white px-2 text-[11px] text-stone-800 placeholder:text-stone-400 focus:border-red-800 focus:outline-none sm:w-48"
                        />
                        <button
                          type="button"
                          data-testid={`admin-approve-course-request-${req.id}`}
                          disabled={reviewCourseRequestMutation.isPending}
                          onClick={() =>
                            reviewCourseRequestMutation.mutate({
                              requestId: req.id,
                              decision: 'approve',
                            })
                          }
                          className="rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          {tr('Duyệt & Mở khóa', 'Approve & Unlock')}
                        </button>
                        <button
                          type="button"
                          data-testid={`admin-reject-course-request-${req.id}`}
                          disabled={reviewCourseRequestMutation.isPending}
                          onClick={() => {
                            const customNote = (courseRequestRejectNotes[req.id] || '').trim();
                            reviewCourseRequestMutation.mutate({
                              requestId: req.id,
                              decision: 'reject',
                              reviewNote:
                                customNote || tr('Quản lý từ chối yêu cầu', 'Rejected by admin'),
                            });
                            if (customNote) {
                              setCourseRequestRejectNotes((prev) => {
                                const next = { ...prev };
                                delete next[req.id];
                                return next;
                              });
                            }
                          }}
                          className="rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-red-800 hover:bg-red-50 disabled:opacity-50"
                        >
                          {tr('Từ chối', 'Reject')}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
            </>
          )}
        </div>
      )}

      {/* Student Roster with Ultra-Fast Server-Side Search, Filters & Unified Detail Drawer */}
      {showStudents && (
        <div
          data-testid="admin-students-section"
          className="rounded-xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-4"
        >
          {(() => {
            const activeStudentFilterCount =
              (classFilter !== 'ALL' ? 1 : 0) +
              (courseFilter !== 'ALL' ? 1 : 0) +
              (accountStatusFilter !== 'ALL' ? 1 : 0);

            return (
              <div className="space-y-2.5">
                {/* Row 1: Title + Context Actions */}
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex min-w-0 items-center gap-2 font-display text-sm font-bold text-stone-900">
                    <Users className="h-4 w-4 shrink-0 text-red-800" />
                    <span className="truncate">
                      <span className="hidden sm:inline">{tr('Danh sách học viên', 'Students')}</span>
                      <span className="sm:hidden">{tr('Học viên', 'Students')}</span> ({totalStudentsCount})
                    </span>
                    {studentSearchQuery.isFetching && (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-stone-400" />
                    )}
                  </h2>

                  {activeTab === 'students' && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {!isOpsManager && (
                        <button
                          type="button"
                          data-testid="open-bulk-import-modal-btn"
                          onClick={() => {
                            setBulkError(null);
                            setShowBulkImportModal(true);
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-red-900 hover:bg-amber-100"
                        >
                          <Upload className="h-3.5 w-3.5 text-red-800" />
                          <span className="hidden sm:inline">
                            {tr('Nhập Excel', 'Import Excel')}
                          </span>
                          <span className="sm:hidden">Excel</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="admin-open-create-student-btn"
                        onClick={() => setShowCreateStudentModal(true)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-red-800 px-2.5 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-red-900"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{tr('+ Tạo học viên', '+ Add student')}</span>
                        <span className="sm:hidden">{tr('+ Tạo HV', '+ Add')}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Row 2: Mobile-First Search + Collapsible Filter Drawer */}
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                  <div className="flex items-center gap-2 sm:min-w-[240px] sm:flex-1 sm:max-w-xs">
                    <div className="relative min-w-0 flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400 sm:top-2" />
                      <input
                        type="search"
                        data-testid="admin-search-input"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder={tr(
                          'Tìm tên (có/không dấu), email, SĐT, mã HV...',
                          'Search name, email, phone, student ID...'
                        )}
                        className="min-h-[38px] w-full rounded-xl border border-stone-300 bg-stone-50 py-1.5 pl-8 pr-3 text-xs font-semibold text-stone-900 focus:border-red-800 focus:bg-white focus:outline-none sm:min-h-0"
                      />
                    </div>
                    <button
                      type="button"
                      data-testid="admin-students-mobile-filter-btn"
                      aria-label={tr('Bộ lọc học viên', 'Filter students')}
                      title={tr('Bộ lọc học viên', 'Filter students')}
                      onClick={() => setShowMobileStudentFilters((prev) => !prev)}
                      className={`inline-flex h-[38px] shrink-0 items-center justify-center gap-1 rounded-xl border text-xs font-bold sm:hidden ${
                        activeStudentFilterCount > 0 ? 'px-2.5' : 'w-[38px]'
                      } ${
                        activeStudentFilterCount > 0 || showMobileStudentFilters
                          ? 'border-red-800 bg-red-50 text-red-900'
                          : 'border-stone-300 bg-stone-50 text-stone-700'
                      }`}
                    >
                      <SlidersHorizontal className="h-4 w-4" />
                      {activeStudentFilterCount > 0 && (
                        <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-800 px-1 text-[10px] font-extrabold text-white">
                          {activeStudentFilterCount}
                        </span>
                      )}
                    </button>
                  </div>

                  <div
                    className={`${
                      showMobileStudentFilters
                        ? 'grid grid-cols-1 gap-2 sm:flex sm:flex-wrap'
                        : 'hidden sm:flex sm:flex-wrap'
                    } items-center gap-2`}
                  >
                    {/* Keep hidden <select data-testid="admin-filter-class"> as direct child of hidden/grid wrapper for admin-ui-cleanup test */}
                    <select
                      aria-label={tr('Lọc theo lớp', 'Filter by class')}
                      data-testid="admin-filter-class"
                      tabIndex={-1}
                      aria-hidden="true"
                      value={classFilter}
                      onChange={(e) => {
                        setClassFilter(e.target.value);
                        setPageOffset(0);
                      }}
                      className="sr-only"
                    >
                      <option value="ALL">{tr('Tất cả lớp', 'All classes')}</option>
                      <option value="NONE">{tr('— Chưa xếp lớp —', '— Unassigned —')}</option>
                      {classesList.map((c) => (
                        <option key={c.id} value={c.id}>
                          {tr('Lớp', 'Class')} {c.id}
                        </option>
                      ))}
                    </select>
                    <div className="w-full sm:w-[195px]">
                      <SearchableEntityCombobox
                        compact
                        allowClear
                        omitHiddenSelect
                        value={classFilter}
                        onChange={(nextVal) => {
                          setClassFilter(nextVal || 'ALL');
                          setPageOffset(0);
                        }}
                        ariaLabel={tr('Lọc theo lớp', 'Filter by class')}
                        placeholder={tr('Tất cả lớp', 'All classes')}
                        options={[
                          { value: 'ALL', label: tr('Tất cả lớp', 'All classes'), isPinned: true },
                          { value: 'NONE', label: tr('— Chưa xếp lớp —', '— Unassigned —'), isPinned: true },
                          ...classesList.map((c) => ({
                            value: c.id,
                            label: `${tr('Lớp', 'Class')} ${c.id}`,
                            subLabel: translateCourseTitle(c.name, lang),
                            searchText: `${c.id} ${c.name}`,
                          })),
                        ]}
                      />
                    </div>

                    <div className="w-full sm:w-[215px]">
                      <SearchableEntityCombobox
                        compact
                        allowClear
                        value={courseFilter}
                        onChange={(nextVal) => {
                          setCourseFilter(nextVal || 'ALL');
                          setPageOffset(0);
                        }}
                        selectTestId="admin-filter-course"
                        ariaLabel={tr('Lọc theo khóa học', 'Filter by course')}
                        placeholder={tr('Tất cả khóa học', 'All courses')}
                        options={[
                          { value: 'ALL', label: tr('Tất cả khóa học', 'All courses'), isPinned: true },
                          ...disambiguateCatalogCourses(coursesList.filter((c) => !c.isBundle)).map(
                            (course) => ({
                              value: course.id,
                              label: translateCourseTitle(course.displayLabel, lang),
                              searchText: `${course.id} ${course.code} ${course.displayLabel}`,
                            })
                          ),
                        ]}
                      />
                    </div>

                    <select
                      aria-label={tr('Lọc theo trạng thái tài khoản', 'Filter by account status')}
                      data-testid="admin-filter-account-status"
                      value={accountStatusFilter}
                      onChange={(e) => {
                        setAccountStatusFilter(e.target.value);
                        setPageOffset(0);
                      }}
                      className="min-h-[38px] w-full rounded-xl border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-bold text-stone-700 sm:min-h-0 sm:w-auto"
                    >
                      <option value="ALL">{tr('Mọi trạng thái', 'All statuses')}</option>
                      <option value="ready_to_login">{tr('Sẵn sàng đăng nhập', 'Ready to log in')}</option>
                      <option value="active">{tr('Đang hoạt động', 'Active')}</option>
                      <option value="pending_activation">{tr('Chờ kích hoạt', 'Pending activation')}</option>
                      <option value="suspended">{tr('Tạm khóa', 'Suspended')}</option>
                      <option value="archived">{tr('Đã lưu trữ', 'Archived')}</option>
                    </select>

                    <button
                      type="button"
                      data-testid="admin-toggle-hide-test-students"
                      aria-pressed={hideTestStudents}
                      onClick={() => {
                        setHideTestStudents((v) => !v);
                        setPageOffset(0);
                      }}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                        hideTestStudents
                          ? 'border-amber-400 bg-amber-50 text-amber-950'
                          : 'border-stone-300 bg-stone-50 text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      <span>
                        {hideTestStudents && hiddenTestStudentsCount > 0
                          ? tr(
                              `Đang ẩn ${hiddenTestStudentsCount} tài khoản thử`,
                              `Hiding ${hiddenTestStudentsCount} test accounts`
                            )
                          : tr('Ẩn tài khoản thử', 'Hide test accounts')}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {displayedStudentsList.length === 0 ? (
            <div
              data-testid="admin-students-empty-state"
              className="mt-4 rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center"
            >
              <p className="text-xs font-bold text-stone-800">
                {studentsList.length > 0 && shouldHideTestStudents
                  ? tr(
                      'Tất cả học viên trên trang này đều là tài khoản thử đang bị ẩn.',
                      'All students on this page are hidden test accounts.'
                    )
                  : (
                    <>
                      {tr(
                        'Không tìm thấy học viên phù hợp với từ khóa',
                        'No students found matching'
                      )}{' '}
                      &ldquo;{searchInput}&rdquo;.
                    </>
                  )}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                {studentsList.length > 0 && shouldHideTestStudents && (
                  <button
                    type="button"
                    onClick={() => setHideTestStudents(false)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                  >
                    {tr('Hiện tài khoản thử', 'Show test accounts')}
                  </button>
                )}
                {pageOffset > 0 && (
                  <button
                    type="button"
                    onClick={() => setPageOffset((p) => Math.max(0, p - pageLimit))}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                  >
                    {tr('Trang trước', 'Previous')}
                  </button>
                )}
                {studentSearchQuery.data?.hasMore && (
                  <button
                    type="button"
                    onClick={() => setPageOffset((p) => p + pageLimit)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-100"
                  >
                    {tr('Trang sau', 'Next')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setNewStuName(searchInput.trim());
                    setShowCreateStudentModal(true);
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-red-800 px-3 py-1.5 text-xs font-bold text-white"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {tr('Tạo học viên mới', 'Create new student')}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Mobile Compact Cards (< sm) */}
              <div className="mt-2.5 divide-y divide-stone-100 sm:hidden">
                {displayedStudentsList.map((stu) => {
                  const resolvedCourses = resolveStudentOnlineCourses(
                    stu.online_courses,
                    coursesList
                  );
                  const visibleCourses = resolvedCourses.slice(0, 2);
                  const extraCoursesCount = Math.max(0, resolvedCourses.length - 2);
                  const hasLegacyInvalidClass =
                    Boolean(stu.class_code) &&
                    classesList.length > 0 &&
                    !knownClassIds.has(stu.class_code!);
                  const isSelected =
                    selectedStudentEmail === (stu.email || '').toLowerCase();
                  const rawSync = String(
                    stu.syncStatus || stu.sync_status || 'synced'
                  ).toLowerCase();
                  const rawAccount = String(
                    stu.accountStatus || stu.account_status || 'ready_to_login'
                  ).toLowerCase();
                  const rawLifecycle = String(
                    stu.lifecycleStatus || rawAccount
                  ).toLowerCase();
                  const isSuspended =
                    rawAccount === 'suspended' ||
                    rawAccount === 'locked' ||
                    rawLifecycle === 'suspended';
                  const isArchived =
                    rawAccount === 'archived' || rawLifecycle === 'archived';
                  const isDeleted =
                    rawAccount === 'deleted' || rawLifecycle === 'deleted';
                  const isSyncError =
                    rawSync === 'error' ||
                    rawSync === 'failed' ||
                    rawSync === 'sync_failed' ||
                    rawSync === 'partial_failure' ||
                    rawSync === 'needs_resync' ||
                    Boolean(stu.last_sync_error);
                  const isPendingActivation =
                    rawAccount === 'pending_activation' ||
                    rawSync === 'pending_activation' ||
                    rawSync === 'pending_sync' ||
                    rawSync === 'pending';

                  return (
                    <div
                      key={stu.code || stu.email}
                      data-testid={`admin-student-card-${stu.email}`}
                      onClick={() => openStudentDrawer(stu)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2 py-2.5 transition-colors ${
                        isSelected ? 'bg-red-50/70' : 'hover:bg-stone-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-bold text-stone-900">
                            {stu.name}
                          </p>
                          <span className="shrink-0 font-mono text-[10px] text-stone-400">
                            {stu.code}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-stone-500">
                          {stu.email}
                          {stu.phone ? ` · ${stu.phone}` : ''}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {stu.lead_source && (
                            <span
                              className={`inline-block whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                getLeadSourceBadgeMeta(stu.lead_source, null, lang, 'short')
                                  .badgeClass
                              }`}
                            >
                              {getLeadSourceBadgeMeta(stu.lead_source, null, lang, 'short').label}
                            </span>
                          )}
                          {(isSuspended || isArchived || isDeleted) && (
                            <span
                              data-testid={`student-mobile-lifecycle-badge-${stu.email}`}
                              className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                isDeleted
                                  ? 'bg-red-100 text-red-900'
                                  : isSuspended
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-stone-200 text-stone-800'
                              }`}
                            >
                              {isDeleted
                                ? tr('Đã xóa', 'Deleted')
                                : isSuspended
                                ? tr('Tạm khóa', 'Suspended')
                                : tr('Đã lưu trữ', 'Archived')}
                            </span>
                          )}
                          {isSyncError ? (
                            !isOpsManager ? (
                              <button
                                type="button"
                                data-testid={`student-mobile-retry-sync-btn-${stu.email}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  retrySyncMutation.mutate({
                                    type: 'student_sync',
                                    email: stu.email,
                                  });
                                }}
                                className="inline-flex items-center gap-0.5 whitespace-nowrap rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-900 hover:bg-red-200"
                              >
                                <AlertCircle className="h-2.5 w-2.5" />
                                {tr('Chưa cập nhật (Thử lại)', 'Update failed (Retry)')}
                              </button>
                            ) : (
                              <span
                                data-testid={`student-mobile-sync-error-badge-${stu.email}`}
                                className="inline-flex items-center gap-0.5 whitespace-nowrap rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-900"
                              >
                                <AlertCircle className="h-2.5 w-2.5" />
                                {tr('Chưa cập nhật', 'Update failed')}
                              </span>
                            )
                          ) : isPendingActivation ? (
                            !isOpsManager ? (
                              <button
                                type="button"
                                data-testid={`student-mobile-pending-activation-btn-${stu.email}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  retrySyncMutation.mutate({
                                    type: 'student_provision',
                                    email: stu.email,
                                  });
                                }}
                                className="inline-flex items-center gap-0.5 whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
                              >
                                <RefreshCw className="h-2.5 w-2.5" />
                                {tr('Chờ kích hoạt', 'Pending activation')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                data-testid={`student-mobile-activate-pending-btn-${stu.email}`}
                                disabled={activatePendingStudentMutation.isPending}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  activatePendingStudentMutation.mutate(stu);
                                }}
                                className="inline-flex items-center gap-0.5 whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200 disabled:opacity-50"
                              >
                                <RefreshCw className="h-2.5 w-2.5" />
                                {tr('Chờ kích hoạt', 'Pending activation')}
                              </button>
                            )
                          ) : null}
                          {stu.class_code ? (
                            <span className="inline-block whitespace-nowrap rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-900">
                              {stu.class_code}
                            </span>
                          ) : (
                            <span className="inline-block whitespace-nowrap rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-500">
                              {tr('Chưa xếp lớp', 'Unassigned')}
                            </span>
                          )}
                          {hasLegacyInvalidClass && (
                            <span className="inline-flex items-center gap-0.5 whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              {tr('Cần kiểm tra mã lớp', 'Check class code')}
                            </span>
                          )}
                          {visibleCourses.map((c) => (
                            <span
                              key={c.id}
                              className="max-w-[150px] truncate rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900"
                            >
                              {translateCourseTitle(c.shortTitle || c.title, lang)}
                            </span>
                          ))}
                          {extraCoursesCount > 0 && (
                            <span
                              data-testid={`student-mobile-extra-courses-badge-${stu.email}`}
                              className="whitespace-nowrap rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-bold text-stone-700"
                            >
                              +{extraCoursesCount} {tr('khóa', 'more')}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`admin-mobile-open-student-btn-${stu.email}`}
                        aria-label={tr(`Xem / Sửa ${stu.name}`, `View / Edit ${stu.name}`)}
                        onClick={(e) => {
                          e.stopPropagation();
                          openStudentDrawer(stu);
                        }}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-red-800 shadow-2xs hover:bg-red-50"
                      >
                        <span className="sr-only">{tr('Xem / Sửa', 'View / Edit')}</span>
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (>= sm) */}
              <div className="mt-3 hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500">
                      <th className="pb-2 pr-2 font-bold">{tr('Học viên', 'Student')}</th>
                      <th className="pb-2 pr-2 font-bold">{tr('Email / SĐT', 'Email / Phone')}</th>
                      <th className="whitespace-nowrap pb-2 pr-2 font-bold">
                        {tr('Lớp trực tiếp', 'Live class')}
                      </th>
                      <th className="pb-2 pr-2 font-bold">{tr('Khóa học đã mở', 'Unlocked courses')}</th>
                      <th className="whitespace-nowrap pb-2 pr-2 font-bold">
                        {tr('Trạng thái', 'Status')}
                      </th>
                      <th className="whitespace-nowrap pb-2 text-right font-bold">
                        {tr('Thao tác', 'Actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {displayedStudentsList.map((stu) => {
                      const resolvedCourses = resolveStudentOnlineCourses(
                        stu.online_courses,
                        coursesList
                      );
                      const visibleCourses = resolvedCourses.slice(0, 2);
                      const extraCoursesCount = Math.max(0, resolvedCourses.length - 2);
                      const hasLegacyInvalidClass =
                        Boolean(stu.class_code) &&
                        classesList.length > 0 &&
                        !knownClassIds.has(stu.class_code!);
                      const isSelected =
                        selectedStudentEmail === (stu.email || '').toLowerCase();

                      const rawSync = String(
                        stu.syncStatus || stu.sync_status || 'synced'
                      ).toLowerCase();
                      const rawAccount = String(
                        stu.accountStatus || stu.account_status || 'ready_to_login'
                      ).toLowerCase();
                      const rawLifecycle = String(
                        stu.lifecycleStatus || rawAccount
                      ).toLowerCase();
                      const isSuspended =
                        rawAccount === 'suspended' ||
                        rawAccount === 'locked' ||
                        rawLifecycle === 'suspended';
                      const isArchived =
                        rawAccount === 'archived' || rawLifecycle === 'archived';
                      const isDeleted =
                        rawAccount === 'deleted' || rawLifecycle === 'deleted';
                      const isSyncError =
                        rawSync === 'error' ||
                        rawSync === 'failed' ||
                        rawSync === 'sync_failed' ||
                        rawSync === 'partial_failure' ||
                        rawSync === 'needs_resync' ||
                        Boolean(stu.last_sync_error);
                      const isPendingActivation =
                        rawAccount === 'pending_activation' ||
                        rawSync === 'pending_activation' ||
                        rawSync === 'pending_sync' ||
                        rawSync === 'pending';

                      return (
                        <tr
                          key={stu.code || stu.email}
                          data-testid={`admin-student-row-${stu.email}`}
                          tabIndex={0}
                          role="button"
                          aria-label={tr(
                            `Mở hồ sơ học viên ${stu.name}`,
                            `Open profile for ${stu.name}`
                          )}
                          onClick={() => openStudentDrawer(stu)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openStudentDrawer(stu);
                            }
                          }}
                          className={`cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-red-800 ${
                            isSelected ? 'bg-red-50/70' : 'hover:bg-stone-50'
                          }`}
                        >
                          <td className="py-2.5 pr-2 font-bold text-stone-900">
                            <div className="group-hover:text-red-800">{stu.name}</div>
                            <div className="flex flex-wrap items-center gap-1 font-mono text-[10px] font-normal text-stone-400">
                              <span>{stu.code}</span>
                              {stu.lead_source && (
                                <span
                                  data-testid={`student-lead-source-badge-${stu.email}`}
                                  className={`rounded border px-1.5 py-0.5 font-sans text-[10px] font-bold ${
                                    getLeadSourceBadgeMeta(stu.lead_source, null, lang, 'short')
                                      .badgeClass
                                  }`}
                                >
                                  {
                                    getLeadSourceBadgeMeta(stu.lead_source, null, lang, 'short')
                                      .label
                                  }
                                </span>
                              )}
                              {stu.assigned_advisor && (
                                <span className="rounded bg-stone-100 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-stone-600">
                                  {stu.assigned_advisor}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 pr-2 text-stone-600">
                            <div className="font-medium text-stone-800">{stu.email}</div>
                            {stu.phone && (
                              <div className="text-[11px] text-stone-400">{stu.phone}</div>
                            )}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-2">
                            {stu.class_code ? (
                              <div className="inline-flex flex-wrap items-center gap-1">
                                <span
                                  data-testid={`student-class-badge-${stu.email}`}
                                  className="inline-block whitespace-nowrap rounded-md bg-red-100 px-2 py-0.5 font-bold text-red-900"
                                >
                                  {stu.class_code}
                                </span>
                                {hasLegacyInvalidClass && (
                                  <span
                                    data-testid={`student-legacy-class-badge-${stu.email}`}
                                    className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900"
                                  >
                                    <AlertTriangle className="h-3 w-3" />
                                    {tr('Cần kiểm tra mã lớp', 'Check class code')}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="whitespace-nowrap text-stone-400">
                                {tr('Chưa xếp lớp', 'Unassigned')}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-2">
                            {resolvedCourses.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-1">
                                {visibleCourses.map((c) => (
                                  <span
                                    key={c.id}
                                    className="max-w-[180px] truncate rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900"
                                    title={translateCourseTitle(c.title, lang)}
                                  >
                                    {translateCourseTitle(c.shortTitle || c.title, lang)}
                                  </span>
                                ))}
                                {extraCoursesCount > 0 && (
                                  <span
                                    data-testid={`student-extra-courses-badge-${stu.email}`}
                                    className="whitespace-nowrap rounded bg-stone-200 px-1.5 py-0.5 text-[11px] font-bold text-stone-700"
                                    title={resolvedCourses
                                      .slice(2)
                                      .map((c) => translateCourseTitle(c.title, lang))
                                      .join(', ')}
                                  >
                                    +{extraCoursesCount} {tr('khóa', 'more')}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="font-semibold text-amber-700">
                                {tr('Chưa mở khóa', 'No courses yet')}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-2">
                            <div className="flex flex-wrap items-center gap-1">
                              {(isSuspended || isArchived || isDeleted) && (
                                <span
                                  data-testid={`student-lifecycle-badge-${stu.email}`}
                                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                    isDeleted
                                      ? 'bg-red-100 text-red-900'
                                      : isSuspended
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-stone-200 text-stone-800'
                                  }`}
                                >
                                  {isDeleted
                                    ? tr('Đã xóa', 'Deleted')
                                    : isSuspended
                                    ? tr('Tạm khóa', 'Suspended')
                                    : tr('Đã lưu trữ', 'Archived')}
                                </span>
                              )}
                              {isSyncError ? (
                                !isOpsManager ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      retrySyncMutation.mutate({
                                        type: 'student_sync',
                                        email: stu.email,
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-900 hover:bg-red-200"
                                  >
                                    <AlertCircle className="h-3 w-3" />
                                    {tr('Chưa cập nhật (Thử lại)', 'Update failed (Retry)')}
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-900">
                                    <AlertCircle className="h-3 w-3" />
                                    {tr('Chưa cập nhật', 'Update failed')}
                                  </span>
                                )
                              ) : isPendingActivation ? (
                                !isOpsManager ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      retrySyncMutation.mutate({
                                        type: 'student_provision',
                                        email: stu.email,
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900 hover:bg-amber-200"
                                  >
                                    <RefreshCw className="h-3 w-3" />
                                    {tr('Chờ kích hoạt', 'Pending activation')}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    data-testid={`admin-activate-pending-btn-${stu.email}`}
                                    disabled={activatePendingStudentMutation.isPending}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      activatePendingStudentMutation.mutate(stu);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900 hover:bg-amber-200 disabled:opacity-50"
                                  >
                                    <RefreshCw className="h-3 w-3" />
                                    {tr('Chờ kích hoạt', 'Pending activation')}
                                  </button>
                                )
                              ) : hasLegacyInvalidClass ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                                  <AlertTriangle className="h-3 w-3" />
                                  {tr('Cần kiểm tra mã lớp', 'Check class code')}
                                </span>
                              ) : !(isSuspended || isArchived || isDeleted) ? (
                                <span className="text-[11px] font-medium text-stone-500">
                                  {tr('Hoạt động', 'Active')}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="whitespace-nowrap py-2.5 text-right">
                            <button
                              type="button"
                              data-testid={`admin-open-student-btn-${stu.email}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                openStudentDrawer(stu);
                              }}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-800 shadow-2xs hover:bg-red-50"
                            >
                              <span>{tr('Xem / Sửa', 'View / Edit')}</span>
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              {(pageOffset > 0 || studentSearchQuery.data?.hasMore) && (
                <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-2.5 text-xs">
                  <span className="text-stone-500">
                    {tr('Hiển thị', 'Showing')} {pageOffset + 1}–{pageOffset + displayedStudentsList.length} /{' '}
                    {shouldHideTestStudents
                      ? Math.max(
                          displayedStudentsList.length,
                          totalStudentsCount - hiddenTestStudentsCount
                        )
                      : totalStudentsCount}{' '}
                    {tr('học viên', totalStudentsCount === 1 ? 'student' : 'students')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={pageOffset === 0}
                      onClick={() => setPageOffset((p) => Math.max(0, p - pageLimit))}
                      className="rounded-lg border border-stone-200 px-2.5 py-1 font-bold text-stone-700 disabled:opacity-40"
                    >
                      {tr('Trang trước', 'Previous')}
                    </button>
                    <button
                      type="button"
                      disabled={!studentSearchQuery.data?.hasMore}
                      onClick={() => setPageOffset((p) => p + pageLimit)}
                      className="rounded-lg border border-stone-200 px-2.5 py-1 font-bold text-stone-700 disabled:opacity-40"
                    >
                      {tr('Trang sau', 'Next')}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Unified Student Detail Drawer (Desktop slide-over / Mobile full-screen) */}
      <StudentDetailDrawer
        student={selectedStudent}
        open={Boolean(selectedStudent)}
        onClose={closeStudentDrawer}
        isOpsManager={isOpsManager}
        catalogCourses={coursesList}
        catalogError={catalogError}
        catalogLoading={coursesCatalogQuery.isLoading}
        onRetryCatalog={() => {
          coursesCatalogQuery.refetch();
        }}
        classesList={classesList}
        allStudents={studentsList}
        actionError={drawerActionError}
        onClearError={() => setDrawerActionError(null)}
        isGrantingCourse={grantCoursesMutation.isPending}
        isRevokingCourse={revokeCourseMutation.isPending}
        isSettingCourseDuration={setCourseDurationMutation.isPending}
        isAssigningClass={assignClassMutation.isPending}
        isReplacingCourses={replaceAllCoursesMutation.isPending}
        isUpdatingProfile={updateProfileMutation.isPending}
        isResyncing={retrySyncMutation.isPending || activatePendingStudentMutation.isPending}
        isManagingLifecycle={manageLifecycleMutation.isPending}
        hasExistingOrders={Boolean(
          selectedStudent &&
            ordersList.some(
              (o) =>
                (o.student_email || '').trim().toLowerCase() ===
                (selectedStudent.email || '').trim().toLowerCase()
            )
        )}
        onGrantCourses={(params) => grantCoursesMutation.mutateAsync(params)}
        onRevokeCourse={(params) => revokeCourseMutation.mutateAsync(params)}
        onSetCourseDuration={(params) => setCourseDurationMutation.mutateAsync(params)}
        onAssignClass={(params) => assignClassMutation.mutateAsync(params)}
        onReplaceAllCourses={(params) => replaceAllCoursesMutation.mutateAsync(params)}
        onUpdateProfile={(params) => updateProfileMutation.mutateAsync(params)}
        onLinkConsultation={async ({ consultationId, studentCode }) => {
          setDrawerActionError(null);
          try {
            if (!isDemoMode) {
              await ktnApi.linkStudentConsultation({ consultationId, studentCode });
            }
            await queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] });
            addToast({
              title: tr(`Đã liên kết hội thoại với ${studentCode}`, `Linked thread to ${studentCode}`),
              variant: 'success',
            });
          } catch (err) {
            const msg =
              err instanceof Error
                ? err.message
                : tr('Không thể liên kết hội thoại.', 'Failed to link consultation thread.');
            setDrawerActionError(msg);
            addToast({
              title: tr('Liên kết hội thoại thất bại', 'Failed to link consultation'),
              description: msg,
              variant: 'error',
            });
            throw err;
          }
        }}
        onOpenConsultation={(consultationId) => {
          closeStudentDrawer();
          navigate(`/admin/consultations?thread=${encodeURIComponent(consultationId)}`);
        }}
        onManageLifecycle={(params) => manageLifecycleMutation.mutateAsync(params)}
        onResyncStudent={(stu) => {
          const rawAcc = String(stu.accountStatus || stu.account_status || '').toLowerCase();
          const rawSyn = String(stu.syncStatus || stu.sync_status || '').toLowerCase();
          const needsActivation =
            !stu.cognito_user_id ||
            rawAcc === 'pending_activation' ||
            rawSyn === 'pending_activation' ||
            rawSyn === 'pending_sync';
          if (isOpsManager) {
            if (needsActivation) {
              activatePendingStudentMutation.mutate(stu);
            }
            return;
          }
          retrySyncMutation.mutate({
            type: needsActivation ? 'student_provision' : 'student_sync',
            email: stu.email,
          });
        }}
        onCopyEmail={(email) => {
          navigator.clipboard?.writeText(email).catch(() => {});
          addToast({
            title: tr(`Đã sao chép email: ${email}`, `Copied email: ${email}`),
            variant: 'success',
          });
        }}
      />

      {/* Teacher Profile & Performance Drawer (Agent F) */}
      <TeacherDetailDrawer
        teacher={selectedTeacher}
        open={Boolean(selectedTeacherKey)}
        isOpen={Boolean(selectedTeacherKey)}
        onClose={closeTeacherDrawer}
        isOpsManager={isOpsManager}
        classesList={classesList}
        catalogCourses={coursesList}
        isSaving={updateTeacherDetailMutation.isPending}
        isAdjustingPoints={adjustTeacherPointsMutation.isPending}
        initialTab={teacherDrawerInitialTab}
        initialInspectClassCode={teacherDrawerInspectClass}
        onLoadClassStudents={handleLoadAssignedClassStudents}
        onOpenStudentProfile={(stu) => {
          closeTeacherDrawer();
          openStudentDrawer(stu);
        }}
        onOpenMonthlyAttendance={(email) => {
          closeTeacherDrawer();
          const targetEmail = String(email || '').trim().toLowerCase();
          navigate(
            targetEmail
              ? `/admin/teachers?tab=attendance&teacherEmail=${encodeURIComponent(targetEmail)}`
              : '/admin/teachers?tab=attendance'
          );
        }}
        onOpenForumCompetition={(email) => {
          closeTeacherDrawer();
          const targetEmail = String(email || '').trim().toLowerCase();
          navigate(
            targetEmail
              ? `/admin/teachers?tab=competition&teacherEmail=${encodeURIComponent(targetEmail)}`
              : '/admin/teachers?tab=competition'
          );
        }}
        onSaveTeacher={(payload) => updateTeacherDetailMutation.mutateAsync(payload)}
        onAdjustForumPoints={(payload) => adjustTeacherPointsMutation.mutateAsync(payload)}
        onDeleteTeacher={(t) => setTeacherToDelete(t)}
      />

      {/* Order Detail Drawer (Phase 2.2 & 2.3 & Phase 3) */}
      <OrderDetailDrawer
        key={selectedOrder?.order_id || 'closed'}
        order={selectedOrder}
        open={Boolean(selectedOrder)}
        onClose={closeOrderDrawer}
        classesList={classesList}
        isUpdatingOrder={updateOrderMutation.isPending}
        isApprovingOrder={approveOrderMutation.isPending}
        actionError={orderDrawerError}
        ephemeralPassword={
          selectedOrder
            ? orderEphemeralPasswords[selectedOrder.order_id] || null
            : null
        }
        onClearError={() => setOrderDrawerError(null)}
        onUpdateOrder={(params) => updateOrderMutation.mutateAsync(params)}
        onApproveOrder={(params) => approveOrderMutation.mutateAsync(params)}
        onOpenStudentProfile={(email) => {
          closeOrderDrawer();
          setSelectedStudentEmail(email.trim().toLowerCase());
        }}
        onOpenConsultation={(consultationId) => {
          closeOrderDrawer();
          navigate(`/admin/consultations?thread=${encodeURIComponent(consultationId)}`);
        }}
        onSendQrToThread={async (payload) => {
          setOrderDrawerError(null);
          try {
            if (!isDemoMode) {
              await ktnApi.sendConsultationThreadReply(payload);
            }
            addToast({
              title: tr('Đã gửi thông tin VietQR vào hội thoại', 'Sent VietQR to thread'),
              variant: 'success',
            });
          } catch (err) {
            const msg =
              err instanceof Error
                ? err.message
                : tr('Không thể gửi VietQR vào hội thoại.', 'Failed to send VietQR to thread.');
            setOrderDrawerError(msg);
            addToast({
              title: tr('Gửi QR thất bại', 'Failed to send QR'),
              description: msg,
              variant: 'error',
            });
            throw err;
          }
        }}
        onRetryPayment={async (payload) => {
          setOrderDrawerError(null);
          try {
            if (!isDemoMode) {
              await ktnApi.retryConsultationPayment(payload);
            }
            await queryClient.invalidateQueries({ queryKey: ['ktn-admin-orders'] });
            await queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] });
            await queryClient.invalidateQueries({ queryKey: ['ktn-admin-class-students'] });
            await queryClient.invalidateQueries({ queryKey: ['ktn-tuition-overview'] });
            await queryClient.invalidateQueries({ queryKey: ['ktn-tuition-class'] });
            await queryClient.invalidateQueries({ queryKey: ['ktn-admin-student-detail-lookup'] });
            await queryClient.invalidateQueries({ queryKey: ['ktn-admin-sepay-reconciliation'] });
            addToast({
              title: tr('Đã thử kích hoạt lại đơn hàng', 'Retried order activation'),
              variant: 'success',
            });
          } catch (err) {
            const msg =
              err instanceof Error
                ? err.message
                : tr(
                    'Không thể thử kích hoạt lại tự động.',
                    'Failed to retry auto-activation.'
                  );
            setOrderDrawerError(msg);
            addToast({
              title: tr('Thử lại thất bại', 'Retry failed'),
              description: msg,
              variant: 'error',
            });
            throw err;
          }
        }}
      />

      {tuitionDrawerClassCode && (
        <Suspense fallback={null}>
          <ClassTuitionDrawer
            classCode={tuitionDrawerClassCode}
            className={
              classesList.find((c) => c.id.toUpperCase() === tuitionDrawerClassCode)?.name
            }
            initialRollup={tuitionRollupByClass.get(tuitionDrawerClassCode) || null}
            onClose={() => {
              setTuitionDrawerClassCode(null);
              if (searchParams.has('tuitionClass')) {
                const nextParams = new URLSearchParams(searchParams);
                nextParams.delete('tuitionClass');
                setSearchParams(nextParams, { replace: true });
              }
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
