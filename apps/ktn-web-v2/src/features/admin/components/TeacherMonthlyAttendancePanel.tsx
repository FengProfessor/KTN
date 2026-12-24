import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  KtnMonthlyAttendanceSummaryResponse,
  KtnTeacherMonthlyAttendanceRow,
  KtnTeacherSessionAuditItem,
} from '@/types/ktn.types';
import { getServerNowMs, ktnApi, resolveMediaUrl } from '@/services/api/ktnApiClient';
import { formatYmdToDdMmYyyy, getHoChiMinhCalendarDateString } from '@/lib/utils';
import { formatVnDateTime } from '@/features/consultations/utils/consultationHelpers';
import {
  downloadTeacherAttendanceXlsx,
  filterMonthlyAttendanceSummary,
  makeTeacherRowKey,
} from '@/features/admin/utils/teacherAttendanceExport';
import { useUiStore } from '@/stores/useUiStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useI18n } from '@/i18n';

export interface TeacherMonthlyAttendancePanelProps {
  isDemoMode: boolean;
  initialTeacherEmail?: string | null;
  onOpenTeacherDrawer?: (teacherEmail: string) => void;
}

function buildDemoMonthlyAttendanceSummary(
  month: string
): KtnMonthlyAttendanceSummaryResponse {
  const safeMonth = /^\d{4}-\d{2}$/.test(month)
    ? month
    : getHoChiMinhCalendarDateString(getServerNowMs()).slice(0, 7);

  const items: KtnTeacherMonthlyAttendanceRow[] = [
    {
      teacherCode: 'GV001',
      teacherEmail: 'minhthu@khongtunhi.com',
      teacherName: 'Cô Minh Thư',
      assignedClasses: ['YCT1-02', 'HSK1-01'],
      scheduledTotalCount: 12,
      scheduledPastCount: 10,
      upcomingScheduledCount: 2,
      completedCountedCount: 9,
      uncompletedExcludedCount: 1,
      postponedExcludedCount: 1,
      extraTaughtCount: 0,
      reconciliationStatus: 'incomplete',
      reconciliationLabel: 'Thiếu 1 buổi',
      lastConfirmedAt: `${safeMonth}-18T14:30:00.000Z`,
    },
    {
      teacherCode: 'GV002',
      teacherEmail: 'quanghuy@khongtunhi.com',
      teacherName: 'Thầy Quang Huy',
      assignedClasses: ['HSK2-03'],
      scheduledTotalCount: 8,
      scheduledPastCount: 7,
      upcomingScheduledCount: 1,
      scheduledTaughtCount: 7,
      completedCountedCount: 8,
      uncompletedExcludedCount: 0,
      postponedExcludedCount: 0,
      extraTaughtCount: 1,
      reconciliationStatus: 'complete',
      reconciliationLabel: 'Đã đủ',
      lastConfirmedAt: `${safeMonth}-19T13:15:00.000Z`,
    },
    {
      teacherCode: 'GV003',
      teacherEmail: 'lananh@khongtunhi.com',
      teacherName: 'Cô Lan Anh',
      assignedClasses: ['YCT2-04'],
      scheduledTotalCount: 8,
      scheduledPastCount: 6,
      upcomingScheduledCount: 2,
      completedCountedCount: 4,
      uncompletedExcludedCount: 2,
      postponedExcludedCount: 0,
      extraTaughtCount: 0,
      reconciliationStatus: 'incomplete',
      reconciliationLabel: 'Thiếu 2 buổi',
      lastConfirmedAt: `${safeMonth}-15T12:45:00.000Z`,
    },
  ];

  const sessionDetails: KtnTeacherSessionAuditItem[] = [
    {
      id: `demo-s1-${safeMonth}`,
      classCode: 'YCT1-02',
      className: 'YCT1 Thiếu nhi · Sáng T7',
      teacherCode: 'GV001',
      teacherEmail: 'minhthu@khongtunhi.com',
      teacherName: 'Cô Minh Thư',
      sessionNum: 8,
      sessionDate: `${safeMonth}-14`,
      startTime: '09:00',
      endTime: '10:30',
      sessionType: 'scheduled',
      sessionStatus: 'taught',
      isCountedForPayroll: true,
      countedValue: 1,
      exclusionReason: '',
      taughtAt: `${safeMonth}-14T03:40:00.000Z`,
      taughtByEmail: 'minhthu@khongtunhi.com',
      updatedBy: 'minhthu@khongtunhi.com',
      notes: 'Đã ôn tập 15 từ vựng chủ đề gia đình.',
    },
    {
      id: `demo-s2-${safeMonth}`,
      classCode: 'HSK1-01',
      className: 'HSK1 Căn bản · Tối T3-T5',
      teacherCode: 'GV001',
      teacherEmail: 'minhthu@khongtunhi.com',
      teacherName: 'Cô Minh Thư',
      sessionNum: 11,
      sessionDate: `${safeMonth}-17`,
      startTime: '19:30',
      endTime: '21:00',
      sessionType: 'scheduled',
      sessionStatus: 'uncompleted_excluded',
      isCountedForPayroll: false,
      countedValue: 0,
      exclusionReason: 'Chưa chấm công',
      taughtAt: null,
      taughtByEmail: '',
      updatedBy: '',
      notes: '',
    },
    {
      id: `demo-s3-${safeMonth}`,
      classCode: 'HSK1-01',
      className: 'HSK1 Căn bản · Tối T3-T5',
      teacherCode: 'GV001',
      teacherEmail: 'minhthu@khongtunhi.com',
      teacherName: 'Cô Minh Thư',
      sessionNum: 10,
      sessionDate: `${safeMonth}-12`,
      startTime: '19:30',
      endTime: '21:00',
      sessionType: 'scheduled',
      sessionStatus: 'postponed_cancelled',
      isCountedForPayroll: false,
      countedValue: 0,
      exclusionReason: 'Nghỉ lễ theo lịch trung tâm',
      taughtAt: null,
      taughtByEmail: '',
      updatedBy: 'admin@khongtunhi.com',
      notes: 'Dời sang tuần kế tiếp',
    },
    {
      id: `demo-s4-${safeMonth}`,
      classCode: 'HSK2-03',
      className: 'HSK2 Giao tiếp · Tối T2-T4',
      teacherCode: 'GV002',
      teacherEmail: 'quanghuy@khongtunhi.com',
      teacherName: 'Thầy Quang Huy',
      sessionNum: 9,
      sessionDate: `${safeMonth}-16`,
      startTime: '20:00',
      endTime: '21:30',
      sessionType: 'scheduled',
      sessionStatus: 'taught',
      isCountedForPayroll: true,
      countedValue: 1,
      exclusionReason: '',
      taughtAt: `${safeMonth}-16T14:40:00.000Z`,
      taughtByEmail: 'quanghuy@khongtunhi.com',
      updatedBy: 'quanghuy@khongtunhi.com',
      notes: 'Luyện đọc đoạn hội thoại bài 9.',
    },
    {
      id: `demo-s5-${safeMonth}`,
      classCode: 'YCT2-04',
      className: 'YCT2 Thiếu nhi · Tối T4-T6',
      teacherCode: 'GV003',
      teacherEmail: 'lananh@khongtunhi.com',
      teacherName: 'Cô Lan Anh',
      sessionNum: 6,
      sessionDate: `${safeMonth}-15`,
      startTime: '18:00',
      endTime: '19:30',
      sessionType: 'scheduled',
      sessionStatus: 'uncompleted_excluded',
      isCountedForPayroll: false,
      countedValue: 0,
      exclusionReason: 'Chưa chấm công',
      taughtAt: null,
      taughtByEmail: '',
      updatedBy: '',
      notes: '',
    },
  ];

  return {
    ok: true,
    month: safeMonth,
    generatedAt: new Date(getServerNowMs()).toISOString(),
    kpi: {
      totalTeachers: items.length,
      totalScheduledPastSessions: items.reduce((s, r) => s + r.scheduledPastCount, 0),
      totalCountedSessions: items.reduce((s, r) => s + r.completedCountedCount, 0),
      totalUncompletedExcluded: items.reduce(
        (s, r) => s + r.uncompletedExcludedCount,
        0
      ),
      totalPostponedExcluded: items.reduce((s, r) => s + r.postponedExcludedCount, 0),
      teachersWithMissingConfirmations: items.filter(
        (r) => r.uncompletedExcludedCount > 0
      ).length,
    },
    items,
    sessionDetails,
  };
}

function shiftMonthYyyyMm(monthStr: string, delta: number): string {
  const m = String(monthStr || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthStr;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthDisplay(monthStr: string, lang: 'vi' | 'en'): string {
  const m = String(monthStr || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthStr;
  return lang === 'vi' ? `Tháng ${m[2]}/${m[1]}` : `${m[2]}/${m[1]}`;
}

function computePrev11ToCurr10Range(monthStr: string): { fromDate: string; toDate: string } {
  const prevMonth = shiftMonthYyyyMm(monthStr, -1);
  return {
    fromDate: `${prevMonth}-11`,
    toDate: `${monthStr}-10`,
  };
}

const DEFAULT_REDUNDANT_REASONS = new Set([
  'chưa chấm công',
  'chưa xác nhận hoàn thành - không tính công',
  'chưa đến giờ học',
  'buổi hoãn / nghỉ - không tính công',
]);

function getVisibleSessionNote(det: KtnTeacherSessionAuditItem): string {
  const text = String(det.exclusionReason || det.notes || '').trim();
  if (!text) return '';
  if (DEFAULT_REDUNDANT_REASONS.has(text.toLowerCase())) {
    const fallbackNote = String(det.notes || '').trim();
    if (fallbackNote && !DEFAULT_REDUNDANT_REASONS.has(fallbackNote.toLowerCase())) {
      return fallbackNote;
    }
    return '';
  }
  return text;
}

export const TeacherMonthlyAttendancePanel: React.FC<
  TeacherMonthlyAttendancePanelProps
> = ({ isDemoMode, initialTeacherEmail, onOpenTeacherDrawer }) => {
  const { lang, tr } = useI18n();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isOpsManager = user?.role === 'admin' && user?.adminTier === 'ops';
  const addToast = useUiStore((s) => s.addToast);

  const handleOpenClassSheet = (classCode: string, sessionNum?: number | null) => {
    const clean = String(classCode || '').trim().toUpperCase();
    if (!clean) return;
    const qs = new URLSearchParams({ class: clean, from: 'attendance' });
    if (typeof sessionNum === 'number' && Number.isInteger(sessionNum) && sessionNum >= 1) {
      qs.set('session', String(sessionNum));
    }
    navigate(`/teacher/classes?${qs.toString()}`);
  };

  const defaultMonth = useMemo(
    () => getHoChiMinhCalendarDateString(getServerNowMs()).slice(0, 7),
    []
  );
  const defaultRange = useMemo(
    () => computePrev11ToCurr10Range(defaultMonth),
    [defaultMonth]
  );

  const [month, setMonth] = useState<string>(defaultMonth);
  const [periodMode, setPeriodMode] = useState<'month' | 'range'>('month');
  const [fromDateInput, setFromDateInput] = useState<string>(defaultRange.fromDate);
  const [toDateInput, setToDateInput] = useState<string>(defaultRange.toDate);
  const [appliedRange, setAppliedRange] = useState<{ fromDate: string; toDate: string }>(
    defaultRange
  );
  const [proofLightboxUrl, setProofLightboxUrl] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>(initialTeacherEmail || '');
  const [reconciliationFilter, setReconciliationFilter] = useState<
    'all' | 'incomplete' | 'complete'
  >('all');
  const [selectedTeacherKey, setSelectedTeacherKey] = useState<string | null>(null);
  const [showUpcomingInDrilldown, setShowUpcomingInDrilldown] = useState<boolean>(false);
  const [showAllTeachers, setShowAllTeachers] = useState<boolean>(false);
  const [showAllDrilldownSessions, setShowAllDrilldownSessions] = useState<boolean>(false);
  const [showAuditLogs, setShowAuditLogs] = useState<boolean>(false);
  const [showCrossMonthAnomalies, setShowCrossMonthAnomalies] = useState<boolean>(false);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState<string>('');
  const appliedInitialEmailRef = useRef<string | null>(null);
  const queryClient = useQueryClient();

  const fixCrossMonthDateMutation = useMutation({
    mutationFn: async (vars: {
      classCode: string;
      sessionNum: number;
      targetDate: string;
    }) => {
      if (isDemoMode) return { ok: true };
      return ktnApi.recordTeacherSessionAction({
        classCode: vars.classCode,
        sessionNum: vars.sessionNum,
        action: 'update_session',
        sessionDate: vars.targetDate,
      });
    },
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-class-sessions'] });
      addToast({
        title: tr(
          `Đã đưa ${vars.classCode} Buổi ${vars.sessionNum} về ngày ${formatYmdToDdMmYyyy(vars.targetDate)}`,
          `Moved ${vars.classCode} S${vars.sessionNum} to ${formatYmdToDdMmYyyy(vars.targetDate)}`
        ),
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Không cập nhật được ngày buổi học', 'Could not update session date'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async (vars: {
      assignmentId: string;
      decision: 'approve' | 'reject';
      rejectionReason?: string;
    }) => {
      if (isDemoMode) return { ok: true };
      return ktnApi.reviewTeachingAssignment(vars);
    },
    onSuccess: (_res, vars) => {
      setRejectingId(null);
      setRejectReasonInput('');
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-teaching-assignments'] });
      addToast({
        title:
          vars.decision === 'approve'
            ? tr('Đã duyệt công buổi đặc biệt', 'Approved session credit')
            : tr('Đã từ chối ghi nhận công buổi', 'Rejected session credit'),
        variant: vars.decision === 'approve' ? 'success' : 'warning',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Không xử lý được yêu cầu duyệt', 'Could not review request'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  useEffect(() => {
    setShowUpcomingInDrilldown(false);
    setShowAllDrilldownSessions(false);
  }, [selectedTeacherKey, month, periodMode, appliedRange]);

  useEffect(() => {
    setShowAllTeachers(false);
  }, [month, periodMode, appliedRange, reconciliationFilter]);

  useEffect(() => {
    if (initialTeacherEmail && initialTeacherEmail.trim()) {
      setSearchInput(initialTeacherEmail.trim());
    }
  }, [initialTeacherEmail]);

  const summaryQuery = useQuery<KtnMonthlyAttendanceSummaryResponse>({
    queryKey: [
      'ktn-admin-teacher-attendance-summary',
      periodMode,
      periodMode === 'month' ? month : appliedRange.fromDate,
      periodMode === 'range' ? appliedRange.toDate : '',
      isDemoMode,
    ],
    queryFn: async () => {
      if (isDemoMode) {
        const demo = buildDemoMonthlyAttendanceSummary(month);
        if (periodMode === 'range') {
          return {
            ...demo,
            fromDate: appliedRange.fromDate,
            toDate: appliedRange.toDate,
          };
        }
        return demo;
      }
      return ktnApi.getAdminTeacherAttendanceSummary(
        periodMode === 'range'
          ? {
              month,
              fromDate: appliedRange.fromDate,
              toDate: appliedRange.toDate,
            }
          : { month }
      );
    },
    staleTime: 30_000,
    retry: false,
  });

  const filteredSummary = useMemo(() => {
    if (!summaryQuery.data) return null;
    return filterMonthlyAttendanceSummary(summaryQuery.data, {
      search: searchInput,
      reconciliationStatus: reconciliationFilter,
    });
  }, [summaryQuery.data, searchInput, reconciliationFilter]);
  const auditLogs = useMemo(() => {
    const raw = summaryQuery.data?.auditLogs || [];
    const q = searchInput.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter((log) =>
      [log.classCode, log.actorName, log.actorEmail, log.teacherEmail, log.detail]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q))
    );
  }, [summaryQuery.data?.auditLogs, searchInput]);

  useEffect(() => {
    const normTarget = (initialTeacherEmail || '').trim().toLowerCase();
    if (!normTarget) {
      appliedInitialEmailRef.current = null;
      return;
    }
    if (!filteredSummary || appliedInitialEmailRef.current === normTarget) {
      return;
    }
    const matched = filteredSummary.items.find(
      (item) => (item.teacherEmail || '').trim().toLowerCase() === normTarget
    );
    if (matched) {
      appliedInitialEmailRef.current = normTarget;
      setSelectedTeacherKey(
        makeTeacherRowKey(matched.teacherEmail, matched.teacherCode)
      );
    }
  }, [initialTeacherEmail, filteredSummary]);

  const handleExportSpreadsheet = () => {
    const fullData = summaryQuery.data;
    if (!fullData) return;
    const filename = downloadTeacherAttendanceXlsx(fullData);
    const hasFilterActive =
      Boolean(searchInput.trim()) || reconciliationFilter !== 'all';
    const totalTeachersCount = Array.isArray(fullData.items)
      ? fullData.items.length
      : 0;
    addToast({
      title: hasFilterActive
        ? tr(
            `Đã tải Excel đủ toàn kỳ (${totalTeachersCount} GV)`,
            `Downloaded full-period Excel (${totalTeachersCount} teachers)`
          )
        : periodMode === 'range' && fullData.fromDate && fullData.toDate
        ? tr(
            `Đã tải Excel ${formatYmdToDdMmYyyy(fullData.fromDate)} → ${formatYmdToDdMmYyyy(fullData.toDate)}`,
            `Downloaded Excel (${fullData.fromDate} - ${fullData.toDate})`
          )
        : tr(
            `Đã tải Excel ${formatMonthDisplay(fullData.month || month, lang)}`,
            `Downloaded Excel (${fullData.month || month})`
          ),
      description: filename,
      variant: 'success',
    });
  };

  const renderSessionTypeBadge = (
    sessionType: KtnTeacherSessionAuditItem['sessionType']
  ) => {
    if (sessionType === 'substitute') {
      return (
        <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
          {tr('Dạy thay', 'Substitute')}
        </span>
      );
    }
    if (sessionType === 'trial') {
      return (
        <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-900">
          {tr('Dạy thử', 'Trial')}
        </span>
      );
    }
    if (sessionType === 'native_teacher') {
      return (
        <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-900">
          {tr('GV bản ngữ', 'Native')}
        </span>
      );
    }
    if (sessionType === 'assistant') {
      return (
        <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-900">
          {tr('Trợ giảng', 'TA')}
        </span>
      );
    }
    if (sessionType === 'makeup') {
      return (
        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
          {tr('Học bù', 'Makeup')}
        </span>
      );
    }
    if (sessionType === 'extra') {
      return (
        <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-900">
          {tr('Ngoài lịch', 'Extra')}
        </span>
      );
    }
    return null;
  };

  const renderSessionStatusPill = (
    status: KtnTeacherSessionAuditItem['sessionStatus']
  ) => {
    if (status === 'taught') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
          <CheckCircle2 className="h-3 w-3 shrink-0" />
          <span>{tr('Đã dạy', 'Taught')}</span>
        </span>
      );
    }
    if (status === 'pending_approval') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
          <Clock className="h-3 w-3 shrink-0" />
          <span>{tr('Chờ duyệt', 'Pending')}</span>
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
          <X className="h-3 w-3 shrink-0" />
          <span>{tr('Từ chối', 'Rejected')}</span>
        </span>
      );
    }
    if (status === 'postponed_cancelled') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-700">
          <span>{tr('Hoãn', 'Postponed')}</span>
        </span>
      );
    }
    if (status === 'upcoming_scheduled') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
          <Clock className="h-3 w-3 shrink-0" />
          <span>{tr('Sắp tới', 'Upcoming')}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
        <AlertTriangle className="h-3 w-3 shrink-0" />
        <span>{tr('Chưa chấm công', 'Unconfirmed')}</span>
      </span>
    );
  };

  const DEFAULT_VISIBLE_ATTENDANCE_ROWS = 10;
  const items = filteredSummary?.items || [];
  const isSearchingTeachers = Boolean(searchInput.trim());
  const hasMoreTeachers = !isSearchingTeachers && items.length > DEFAULT_VISIBLE_ATTENDANCE_ROWS;
  const displayedTeachers = useMemo(() => {
    if (isSearchingTeachers || showAllTeachers || items.length <= DEFAULT_VISIBLE_ATTENDANCE_ROWS) {
      return items;
    }
    const topTen = items.slice(0, DEFAULT_VISIBLE_ATTENDANCE_ROWS);
    if (
      selectedTeacherKey &&
      !topTen.some((r) => makeTeacherRowKey(r.teacherEmail, r.teacherCode) === selectedTeacherKey)
    ) {
      const extra = items.find(
        (r) => makeTeacherRowKey(r.teacherEmail, r.teacherCode) === selectedTeacherKey
      );
      if (extra) return [...topTen, extra];
    }
    return topTen;
  }, [items, isSearchingTeachers, showAllTeachers, selectedTeacherKey]);
  const hiddenTeacherCount = Math.max(0, items.length - displayedTeachers.length);
  const allDetails = filteredSummary?.sessionDetails || [];
  const fullMonthKpi = summaryQuery.data?.kpi || {
    totalTeachers: 0,
    totalScheduledPastSessions: 0,
    totalCountedSessions: 0,
    totalUncompletedExcluded: 0,
    totalPostponedExcluded: 0,
    teachersWithMissingConfirmations: 0,
  };
  const filteredTotals = filteredSummary?.kpi || fullMonthKpi;

  const renderTeacherStatusBadge = (row: KtnTeacherMonthlyAttendanceRow) => {
    if (row.uncompletedExcludedCount > 0) {
      return (
        <span className="inline-block whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
          {tr(
            `Thiếu ${row.uncompletedExcludedCount}`,
            `Missing ${row.uncompletedExcludedCount}`
          )}
        </span>
      );
    }
    if (row.completedCountedCount > 0) {
      return (
        <span className="inline-block whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
          ✓ {tr('Đủ', 'OK')}
        </span>
      );
    }
    return (
      <span
        title={tr('Chưa phát sinh buổi dạy tính công', 'No counted sessions')}
        className="text-xs font-semibold text-stone-400"
      >
        —
      </span>
    );
  };

  const renderClassBreakdownPills = (row: KtnTeacherMonthlyAttendanceRow) => {
    const breakdowns = row.classBreakdown && row.classBreakdown.length > 0
      ? row.classBreakdown
      : row.assignedClasses.map((cls) => ({
          classCode: cls,
          className: cls,
          taughtCount: null as number | null,
          uncompletedCount: 0,
          postponedCount: 0,
        }));
    if (breakdowns.length === 0) {
      return (
        <span className="text-[11px] italic text-stone-400">
          {tr('Chưa gán lớp', 'No classes')}
        </span>
      );
    }
    return (
      <div className="flex flex-wrap gap-1">
        {breakdowns.map((b) => {
          const tCount = typeof b.taughtCount === 'number' ? b.taughtCount : null;
          const badgeTone =
            tCount !== null
              ? b.uncompletedCount > 0
                ? 'border border-amber-200 bg-amber-50 text-amber-900'
                : tCount > 0
                ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border border-stone-200 bg-stone-100 text-stone-600'
              : 'bg-red-50 text-red-900';
          return (
            <span
              key={b.classCode}
              title={b.className}
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${badgeTone}`}
            >
              {tCount !== null ? `${b.classCode} · ${tCount}` : b.classCode}
            </span>
          );
        })}
      </div>
    );
  };

  const renderInlineDrilldown = (
    row: KtnTeacherMonthlyAttendanceRow,
    variant: 'desktop' | 'mobile'
  ) => {
    const targetKey = makeTeacherRowKey(row.teacherEmail, row.teacherCode);
    const teacherSessions = allDetails.filter(
      (det) => makeTeacherRowKey(det.teacherEmail, det.teacherCode) === targetKey
    );
    const pastOrActionable = teacherSessions.filter(
      (d) => d.sessionStatus !== 'upcoming_scheduled'
    );
    const upcomingCount = teacherSessions.length - pastOrActionable.length;
    const rawVisibleSessions =
      showUpcomingInDrilldown || pastOrActionable.length === 0
        ? teacherSessions
        : pastOrActionable;
    const sortedVisibleSessions = [...rawVisibleSessions].sort(
      (a, b) =>
        String(b.sessionDate || '').localeCompare(String(a.sessionDate || '')) ||
        String(b.startTime || '').localeCompare(String(a.startTime || ''))
    );
    const hasMoreDrilldownSessions =
      sortedVisibleSessions.length > DEFAULT_VISIBLE_ATTENDANCE_ROWS;
    const visibleSessions = showAllDrilldownSessions
      ? sortedVisibleSessions
      : sortedVisibleSessions.slice(0, DEFAULT_VISIBLE_ATTENDANCE_ROWS);
    const hiddenDrilldownCount = Math.max(
      0,
      sortedVisibleSessions.length - DEFAULT_VISIBLE_ATTENDANCE_ROWS
    );

    return (
      <div
        data-testid={
          variant === 'desktop'
            ? 'monthly-attendance-drilldown'
            : 'monthly-attendance-drilldown-mobile'
        }
        className="min-w-0 rounded-xl border border-red-200 bg-white p-3 shadow-2xs"
      >
        <div className="flex items-start justify-between gap-2 border-b border-stone-200 pb-2">
          <div className="min-w-0">
            <h3 className="font-display text-xs font-extrabold text-stone-900 sm:text-sm">
              {tr('Chi tiết:', 'Details:')}{' '}
              <span className="text-red-900">{row.teacherName}</span>
              {row.teacherCode ? ` (${row.teacherCode})` : ''}
            </h3>
            <p className="mt-0.5 text-[11px] text-stone-500">
              {tr(
                `Đã dạy: ${row.completedCountedCount} · Chưa chấm: ${row.uncompletedExcludedCount} · Hoãn: ${row.postponedExcludedCount}`,
                `Taught: ${row.completedCountedCount} · Pending: ${row.uncompletedExcludedCount} · Postponed: ${row.postponedExcludedCount}`
              )}
            </p>
          </div>
          <button
            type="button"
            data-testid={
              variant === 'desktop'
                ? 'monthly-attendance-close-drilldown-btn'
                : 'monthly-attendance-close-drilldown-mobile-btn'
            }
            onClick={() => setSelectedTeacherKey(null)}
            aria-label={tr('Đóng chi tiết', 'Close details')}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {teacherSessions.length === 0 ? (
          <p className="py-3 text-center text-xs text-stone-500">
            {tr(
              'Không có buổi dạy nào trong tháng đã chọn.',
              'No sessions found for this teacher in the selected month.'
            )}
          </p>
        ) : (
          <>
            {variant === 'mobile' ? (
              <div className="mt-2.5 space-y-2">
                {visibleSessions.map((det) => {
                  const visibleNote = getVisibleSessionNote(det);
                  const stuAttCount = Number(det.studentAttendanceCount) || 0;
                  const isCoTeacherSession = ['native_teacher', 'assistant'].includes(
                    String(det.sessionType || '')
                  );
                  const isProxyMarked =
                    !isCoTeacherSession &&
                    Boolean(det.updatedBy) &&
                    Boolean(det.teacherEmail) &&
                    det.updatedBy.trim().toLowerCase() !==
                      det.teacherEmail.trim().toLowerCase();
                  return (
                    <div
                      key={det.id}
                      data-testid={`drilldown-session-card-${det.id}`}
                      className="space-y-1 rounded-xl border border-stone-200 bg-stone-50/70 p-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-bold text-stone-900">
                          {formatYmdToDdMmYyyy(det.sessionDate)}
                          {det.startTime ? ` · ${det.startTime}` : ''}
                          {det.endTime ? `–${det.endTime}` : ''}
                        </span>
                        {renderSessionStatusPill(det.sessionStatus)}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-600">
                        <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-900">
                          {det.classCode}
                        </span>
                        {det.sessionNum !== null && det.sessionNum !== undefined && (
                          <span className="font-semibold text-stone-700">
                            {tr(`B${det.sessionNum}`, `S${det.sessionNum}`)}
                          </span>
                        )}
                        {renderSessionTypeBadge(det.sessionType)}
                        {(det.sameDayShiftCount || 0) > 1 && (
                          <span
                            data-testid={`drilldown-sameday-badge-${det.id}`}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              det.sameDayDuplicateProof
                                ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {det.sameDayDuplicateProof
                              ? tr(`${det.sameDayShiftCount} ca/ngày · Kiểm tra ảnh`, `${det.sameDayShiftCount} shifts · Check photo`)
                              : tr(`${det.sameDayShiftCount} ca/ngày`, `${det.sameDayShiftCount} shifts`)}
                          </span>
                        )}
                        {stuAttCount > 0 && (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                            {tr(`${stuAttCount} HS`, `${stuAttCount} stu`)}
                          </span>
                        )}
                        {det.classCode && det.sessionType !== 'trial' && (
                          <button
                            type="button"
                            data-testid={`drilldown-open-sheet-btn-${det.id}`}
                            onClick={() => handleOpenClassSheet(det.classCode, det.sessionNum)}
                            className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-red-900 hover:bg-red-50"
                          >
                            <BookOpen className="h-2.5 w-2.5 shrink-0" />
                            <span>{tr('Sổ lớp', 'Sheet')}</span>
                          </button>
                        )}
                        {det.taughtAt && (
                          <span className="ml-auto text-[10px] text-stone-500">
                            {formatVnDateTime(det.taughtAt, lang)}
                          </span>
                        )}
                      </div>
                      {isProxyMarked && (
                        <p className="text-[10px] font-semibold text-stone-500">
                          {tr(
                            `Quản lý chấm hộ: ${det.updatedBy}`,
                            `Marked by admin: ${det.updatedBy}`
                          )}
                        </p>
                      )}
                      {visibleNote && (
                        <p className="truncate text-[11px] text-stone-600" title={visibleNote}>
                          {visibleNote.replace(/\s+/g, ' ')}
                        </p>
                      )}
                      {(det.proofImageUrl || det.recordingUrl || det.originalTeacherName || det.trialStudentName) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {det.originalTeacherName && (
                            <span className="text-[10.5px] text-sky-800 font-medium">
                              {tr(`Thay: ${det.originalTeacherName}`, `Sub for ${det.originalTeacherName}`)}
                            </span>
                          )}
                          {det.trialStudentName && (
                            <span className="text-[10.5px] text-violet-800 font-medium">
                              {tr(`HS: ${det.trialStudentName}`, `Student: ${det.trialStudentName}`)}
                            </span>
                          )}
                          {det.proofImageUrl && (
                            <button
                              type="button"
                              data-testid={`drilldown-proof-btn-${det.id}`}
                              onClick={() =>
                                setProofLightboxUrl(resolveMediaUrl(det.proofImageUrl || ''))
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[10.5px] font-bold text-stone-800 hover:bg-stone-100"
                            >
                              <ImageIcon className="h-3 w-3 text-[#991B1B]" />
                              <span>{tr('Xem ảnh', 'Photo')}</span>
                            </button>
                          )}
                          {det.recordingUrl && (
                            <a
                              href={det.recordingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid={`drilldown-record-link-${det.id}`}
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[10.5px] font-bold text-[#991B1B] hover:bg-red-100"
                            >
                              <span>{tr('Video', 'Video')}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-2.5 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500">
                      <th className="pb-2 pr-2 font-bold">{tr('Ngày', 'Date')}</th>
                      <th className="pb-2 pr-2 font-bold">{tr('Lớp / Buổi', 'Class / Session')}</th>
                      <th className="pb-2 pr-2 font-bold">{tr('Trạng thái', 'Status')}</th>
                      <th className="whitespace-nowrap pb-2 pr-2 font-bold">
                        {tr('Điểm danh HS', 'Student att.')}
                      </th>
                      <th className="pb-2 pr-2 font-bold">{tr('Minh chứng', 'Proof')}</th>
                      <th className="pb-2 pr-2 font-bold">{tr('Ghi chú', 'Notes')}</th>
                      <th className="pb-2 font-bold">{tr('Chấm lúc', 'Confirmed at')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {visibleSessions.map((det) => {
                      const visibleNote = getVisibleSessionNote(det);
                      const stuAttCount = Number(det.studentAttendanceCount) || 0;
                      const isProxyMarked =
                        Boolean(det.updatedBy) &&
                        Boolean(det.teacherEmail) &&
                        det.updatedBy.trim().toLowerCase() !==
                          det.teacherEmail.trim().toLowerCase();
                      return (
                        <tr key={det.id} data-testid={`drilldown-session-row-${det.id}`}>
                          <td className="whitespace-nowrap py-2 pr-2">
                            <span className="font-semibold text-stone-900">
                              {formatYmdToDdMmYyyy(det.sessionDate)}
                            </span>
                            {(det.startTime || det.endTime) && (
                              <span className="ml-1.5 text-[11px] text-stone-500">
                                {[det.startTime, det.endTime].filter(Boolean).join('–')}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap py-2 pr-2">
                            <div className="flex items-center gap-1.5">
                              <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-900">
                                {det.classCode}
                              </span>
                              {det.sessionNum !== null && det.sessionNum !== undefined && (
                                <span className="font-semibold text-stone-800">
                                  {tr(`B${det.sessionNum}`, `S${det.sessionNum}`)}
                                </span>
                              )}
                              {renderSessionTypeBadge(det.sessionType)}
                              {(det.sameDayShiftCount || 0) > 1 && (
                                <span
                                  data-testid={`drilldown-sameday-badge-${det.id}`}
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    det.sameDayDuplicateProof
                                      ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  {det.sameDayDuplicateProof
                                    ? tr(`${det.sameDayShiftCount} ca/ngày · Kiểm tra ảnh`, `${det.sameDayShiftCount} shifts · Check photo`)
                                    : tr(`${det.sameDayShiftCount} ca/ngày`, `${det.sameDayShiftCount} shifts`)}
                                </span>
                              )}
                              {det.classCode && det.sessionType !== 'trial' && (
                                <button
                                  type="button"
                                  data-testid={`drilldown-open-sheet-btn-${det.id}`}
                                  onClick={() => handleOpenClassSheet(det.classCode, det.sessionNum)}
                                  className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-red-900 hover:bg-red-50"
                                >
                                  <BookOpen className="h-2.5 w-2.5 shrink-0" />
                                  <span>{tr('Sổ lớp', 'Sheet')}</span>
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="whitespace-nowrap py-2 pr-2">
                            {renderSessionStatusPill(det.sessionStatus)}
                          </td>
                          <td className="whitespace-nowrap py-2 pr-2 text-[11px]">
                            {stuAttCount > 0 ? (
                              <span className="font-semibold text-emerald-800">
                                {tr(`Có (${stuAttCount} HS)`, `${stuAttCount} stu`)}
                              </span>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap py-2 pr-2 text-[11px]">
                            {det.proofImageUrl || det.recordingUrl ? (
                              <div className="flex items-center gap-1.5">
                                {det.proofImageUrl && (
                                  <button
                                    type="button"
                                    data-testid={`drilldown-proof-btn-${det.id}`}
                                    onClick={() =>
                                      setProofLightboxUrl(resolveMediaUrl(det.proofImageUrl || ''))
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-bold text-stone-800 hover:bg-stone-100"
                                  >
                                    <ImageIcon className="h-3 w-3 text-[#991B1B]" />
                                    <span>{tr('Xem ảnh', 'Photo')}</span>
                                  </button>
                                )}
                                {det.recordingUrl && (
                                  <a
                                    href={det.recordingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    data-testid={`drilldown-record-link-${det.id}`}
                                    className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-[#991B1B] hover:bg-red-100"
                                  >
                                    <span>{tr('Video', 'Video')}</span>
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                              </div>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                          </td>
                          <td className="max-w-[240px] py-1.5 pr-2 text-[11px] text-stone-600">
                            {(() => {
                              const fullNote = [
                                det.originalTeacherName
                                  ? tr(`Thay: ${det.originalTeacherName}`, `Sub for ${det.originalTeacherName}`)
                                  : '',
                                det.trialStudentName
                                  ? tr(`HS học thử: ${det.trialStudentName}`, `Trial student: ${det.trialStudentName}`)
                                  : '',
                                visibleNote ? visibleNote.replace(/\s+/g, ' ') : '',
                              ]
                                .filter(Boolean)
                                .join(' · ');
                              return fullNote ? (
                                <div className="truncate" title={fullNote}>
                                  {fullNote}
                                </div>
                              ) : (
                                '—'
                              );
                            })()}
                          </td>
                          <td className="whitespace-nowrap py-2 text-[11px] text-stone-500">
                            <div>
                              {det.taughtAt ? formatVnDateTime(det.taughtAt, lang) : '—'}
                            </div>
                            {isProxyMarked && (
                              <div className="text-[10px] text-stone-400">
                                {tr('Quản lý chấm hộ', 'Marked by admin')}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {(hasMoreDrilldownSessions || (upcomingCount > 0 && pastOrActionable.length > 0)) && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2">
                {hasMoreDrilldownSessions ? (
                  <button
                    type="button"
                    data-testid="monthly-attendance-drilldown-show-more-btn"
                    onClick={() => setShowAllDrilldownSessions((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                  >
                    {showAllDrilldownSessions ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" />
                        <span>
                          {tr(
                            `Thu gọn (hiện ${DEFAULT_VISIBLE_ATTENDANCE_ROWS} buổi gần nhất)`,
                            `Show less (${DEFAULT_VISIBLE_ATTENDANCE_ROWS} latest)`
                          )}
                        </span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        <span>
                          {tr(
                            `Xem thêm ${hiddenDrilldownCount} buổi (${sortedVisibleSessions.length} buổi)`,
                            `Show ${hiddenDrilldownCount} more (${sortedVisibleSessions.length} total)`
                          )}
                        </span>
                      </>
                    )}
                  </button>
                ) : (
                  <span />
                )}
                {upcomingCount > 0 && pastOrActionable.length > 0 && (
                  <button
                    type="button"
                    data-testid="monthly-attendance-toggle-upcoming-btn"
                    onClick={() => setShowUpcomingInDrilldown((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-stone-600 hover:bg-stone-100"
                  >
                    {showUpcomingInDrilldown
                      ? tr('Ẩn buổi sắp tới', 'Hide upcoming sessions')
                      : tr(
                          `Hiện thêm ${upcomingCount} buổi sắp tới`,
                          `Show ${upcomingCount} upcoming`
                        )}
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div
      data-testid="teacher-monthly-attendance-panel"
      className="min-w-0 space-y-3 sm:space-y-4"
    >
      {/* Header & Controls Card */}
      <div className="rounded-xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 font-display text-sm font-extrabold text-stone-900 sm:text-base">
              <Calendar className="h-4 w-4 shrink-0 text-red-800" />
              <span>{tr('Chấm công tháng', 'Monthly attendance')}</span>
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              {tr(
                'Chỉ buổi bấm Đã dạy mới tính công.',
                'Only sessions marked Taught are counted.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="monthly-attendance-refresh-btn"
              onClick={() => summaryQuery.refetch()}
              disabled={summaryQuery.isFetching}
              aria-label={tr('Làm mới', 'Refresh')}
              title={tr('Làm mới', 'Refresh')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${summaryQuery.isFetching ? 'animate-spin' : ''}`}
              />
            </button>

            <button
              type="button"
              data-testid="monthly-attendance-export-btn"
              onClick={handleExportSpreadsheet}
              disabled={!filteredSummary || summaryQuery.isLoading || summaryQuery.isError}
              title={
                summaryQuery.isLoading || summaryQuery.isError || !filteredSummary
                  ? tr(
                      'Cần tải xong bảng chấm công trước khi tải xuống',
                      'Wait for attendance data before downloading'
                    )
                  : undefined
              }
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-red-900 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{tr('Xuất Excel', 'Export Excel')}</span>
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="inline-flex rounded-xl border border-stone-200 bg-stone-100 p-0.5">
            <button
              type="button"
              data-testid="attendance-period-mode-month"
              onClick={() => {
                setPeriodMode('month');
                setSelectedTeacherKey(null);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                periodMode === 'month'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {tr('Theo tháng', 'Monthly')}
            </button>
            <button
              type="button"
              data-testid="attendance-period-mode-range"
              onClick={() => {
                setPeriodMode('range');
                setSelectedTeacherKey(null);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                periodMode === 'range'
                  ? 'bg-white text-[#991B1B] shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {tr('Theo khoảng ngày', 'Date range')}
            </button>
          </div>

          {periodMode === 'month' ? (
            <div className="inline-flex w-full items-center justify-between gap-1 rounded-xl border border-stone-300 bg-stone-50 px-1 py-0.5 sm:w-auto">
              <button
                type="button"
                data-testid="monthly-attendance-prev-month-btn"
                onClick={() => {
                  setMonth((prev) => shiftMonthYyyyMm(prev, -1));
                  setSelectedTeacherKey(null);
                }}
                aria-label={tr('Tháng trước', 'Previous month')}
                title={tr('Tháng trước', 'Previous month')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-200/70"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div className="relative flex min-w-[116px] items-center justify-center px-1">
                <span
                  data-testid="monthly-attendance-month-label"
                  className="pointer-events-none select-none text-xs font-extrabold text-stone-900"
                >
                  {formatMonthDisplay(month, lang)}
                </span>
                <label className="sr-only" htmlFor="monthly-attendance-month-input">
                  {tr('Chọn tháng chấm công', 'Select attendance month')}
                </label>
                <input
                  id="monthly-attendance-month-input"
                  type="month"
                  data-testid="monthly-attendance-month-input"
                  value={month}
                  onChange={(e) => {
                    if (e.target.value) {
                      setMonth(e.target.value);
                      setSelectedTeacherKey(null);
                    }
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </div>

              <button
                type="button"
                data-testid="monthly-attendance-next-month-btn"
                onClick={() => {
                  setMonth((prev) => shiftMonthYyyyMm(prev, 1));
                  setSelectedTeacherKey(null);
                }}
                aria-label={tr('Tháng sau', 'Next month')}
                title={tr('Tháng sau', 'Next month')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-200/70"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-stone-300 bg-stone-50 px-2 py-1">
              <label className="flex items-center gap-1 text-[11px] font-semibold text-stone-600">
                <span>{tr('Từ ngày', 'From')}</span>
                <input
                  type="date"
                  data-testid="attendance-from-date-input"
                  value={fromDateInput}
                  onChange={(e) => setFromDateInput(e.target.value)}
                  className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs font-bold text-stone-900"
                />
              </label>
              <span className="text-stone-400">→</span>
              <label className="flex items-center gap-1 text-[11px] font-semibold text-stone-600">
                <span>{tr('Đến ngày', 'To')}</span>
                <input
                  type="date"
                  data-testid="attendance-to-date-input"
                  value={toDateInput}
                  onChange={(e) => setToDateInput(e.target.value)}
                  className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs font-bold text-stone-900"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  const preset = computePrev11ToCurr10Range(month);
                  setFromDateInput(preset.fromDate);
                  setToDateInput(preset.toDate);
                  setAppliedRange(preset);
                  setSelectedTeacherKey(null);
                }}
                title={tr('Kỳ chuẩn ngày 11 tháng trước đến ngày 10 tháng này', 'Preset 11th to 10th')}
                className="rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
              >
                11 → 10
              </button>
              <button
                type="button"
                data-testid="attendance-apply-range-btn"
                onClick={() => {
                  if (!fromDateInput || !toDateInput || fromDateInput > toDateInput) {
                    addToast({
                      title: tr(
                        'Ngày bắt đầu cần nhỏ hơn hoặc bằng ngày kết thúc',
                        'Start date must be on or before end date'
                      ),
                      variant: 'error',
                    });
                    return;
                  }
                  setAppliedRange({ fromDate: fromDateInput, toDate: toDateInput });
                  setSelectedTeacherKey(null);
                }}
                className="rounded-lg bg-[#991B1B] px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-red-900"
              >
                {tr('Áp dụng', 'Apply')}
              </button>
            </div>
          )}

          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              data-testid="monthly-attendance-search-input"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={tr(
                'Tìm tên, mã GV, email hoặc lớp...',
                'Search teacher name, code, email or class...'
              )}
              className="min-h-[36px] w-full rounded-xl border border-stone-300 bg-stone-50 py-1.5 pr-3 pl-8 text-xs font-semibold text-stone-900 focus:border-red-800 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: tr('Tất cả', 'All') },
                {
                  id: 'incomplete',
                  label: tr('Còn thiếu', 'Pending'),
                },
                {
                  id: 'complete',
                  label: tr('Đã đủ', 'Complete'),
                },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                data-testid={`monthly-attendance-filter-${pill.id}`}
                onClick={() => setReconciliationFilter(pill.id)}
                className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  reconciliationFilter === pill.id
                    ? 'bg-red-800 text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Compact 1-Line Full-Month Summary Strip */}
      <div
        data-testid="monthly-attendance-kpi-strip"
        className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs text-stone-600"
      >
        <span>
          <span
            data-testid="monthly-kpi-total-teachers"
            className="font-extrabold text-stone-900"
          >
            {fullMonthKpi.totalTeachers}
          </span>{' '}
          {tr('GV', 'Teachers')}
        </span>

        <span>
          <span
            data-testid="monthly-kpi-counted-sessions"
            className="font-extrabold text-emerald-700"
          >
            {fullMonthKpi.totalCountedSessions}
          </span>{' '}
          {tr('Đã dạy', 'Taught')}
        </span>

        {fullMonthKpi.totalUncompletedExcluded > 0 ? (
          <button
            type="button"
            onClick={() => setReconciliationFilter('incomplete')}
            className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline"
          >
            <span
              data-testid="monthly-kpi-uncompleted-sessions"
              className="font-extrabold"
            >
              {fullMonthKpi.totalUncompletedExcluded}
            </span>
            <span>{tr('Chưa chấm', 'Pending')}</span>
          </button>
        ) : (
          <span>
            <span
              data-testid="monthly-kpi-uncompleted-sessions"
              className="font-extrabold text-stone-500"
            >
              0
            </span>{' '}
            {tr('Chưa chấm', 'Pending')}
          </span>
        )}

        <span>
          <span
            data-testid="monthly-kpi-postponed-sessions"
            className="font-extrabold text-stone-700"
          >
            {fullMonthKpi.totalPostponedExcluded}
          </span>{' '}
          {tr('Hoãn', 'Postponed')}
        </span>
      </div>

      {/* Pending Co-Teaching Approvals Queue */}
      {(() => {
        const rawPending = summaryQuery.data?.pendingApprovals || [];
        const q = searchInput.trim().toLowerCase();
        const visiblePending = q
          ? rawPending.filter((p) =>
              [p.classCode, p.teacherName, p.teacherEmail, p.originalTeacherName, p.notes]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(q))
            )
          : rawPending;
        if (visiblePending.length === 0) return null;
        return (
          <div
            data-testid="monthly-pending-approvals-card"
            className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5 shadow-2xs space-y-2.5"
          >
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-indigo-700 shrink-0" />
              <h3 className="font-display text-xs font-extrabold text-indigo-950">
                {tr(
                  `Buổi bản ngữ & Trợ giảng chờ duyệt (${visiblePending.length})`,
                  `Pending Co-Teaching Approvals (${visiblePending.length})`
                )}
              </h3>
            </div>
            <div className="space-y-2">
              {visiblePending.map((p) => {
                const aId = p.assignmentId || p.id.replace(/^COTEACH-/, '');
                const isRejecting = rejectingId === aId;
                return (
                  <div
                    key={p.id}
                    data-testid={`pending-approval-row-${aId}`}
                    className="rounded-xl border border-indigo-200/80 bg-white p-2.5 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {renderSessionTypeBadge(p.sessionType)}
                          <span className="font-extrabold text-stone-900">
                            {p.teacherName || p.teacherEmail}
                          </span>
                          <span className="rounded bg-red-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-900">
                            {p.classCode}
                          </span>
                          {p.sessionNum && (
                            <span className="font-semibold text-stone-700">
                              · {tr(`Buổi ${p.sessionNum}`, `S${p.sessionNum}`)}
                            </span>
                          )}
                          <span className="text-stone-500">
                            · {formatYmdToDdMmYyyy(p.sessionDate)}
                          </span>
                        </div>
                        {p.notes && (
                          <p className="text-[11px] text-stone-600">{p.notes}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {p.proofImageUrl && (
                          <button
                            type="button"
                            onClick={() => setProofLightboxUrl(resolveMediaUrl(p.proofImageUrl || ''))}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-[11px] font-bold text-stone-700 hover:bg-stone-50"
                          >
                            <ImageIcon className="h-3.5 w-3.5 text-red-800" />
                            <span>{tr('Xem ảnh', 'Photo')}</span>
                          </button>
                        )}
                        {p.recordingUrl && (
                          <a
                            href={p.recordingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-[11px] font-bold text-red-800 hover:bg-red-50"
                          >
                            <span>{tr('Video', 'Video')}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {!isOpsManager ? (
                          <>
                            <button
                              type="button"
                              data-testid={`approve-co-teach-${aId}`}
                              disabled={reviewMutation.isPending}
                              onClick={() =>
                                reviewMutation.mutate({ assignmentId: aId, decision: 'approve' })
                              }
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-700 px-3 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>{tr('Duyệt', 'Approve')}</span>
                            </button>
                            <button
                              type="button"
                              data-testid={`reject-co-teach-${aId}`}
                              disabled={reviewMutation.isPending}
                              onClick={() => {
                                setRejectReasonInput('');
                                setRejectingId(isRejecting ? null : aId);
                              }}
                              className="inline-flex min-h-[34px] items-center rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-800 hover:bg-rose-100"
                            >
                              <span>{tr('Từ chối', 'Reject')}</span>
                            </button>
                          </>
                        ) : (
                          <span className="inline-flex min-h-[30px] items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-bold text-amber-900">
                            {tr('Chờ Quản lý cấp cao duyệt', 'Awaiting Senior Admin')}
                          </span>
                        )}
                      </div>
                    </div>

                    {isRejecting && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-2">
                        <input
                          type="text"
                          value={rejectReasonInput}
                          onChange={(e) => setRejectReasonInput(e.target.value)}
                          placeholder={tr('Lý do từ chối...', 'Rejection reason...')}
                          className="min-h-[34px] min-w-[200px] flex-1 rounded-lg border border-stone-300 px-2.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={reviewMutation.isPending}
                          onClick={() =>
                            reviewMutation.mutate({
                              assignmentId: aId,
                              decision: 'reject',
                              rejectionReason: rejectReasonInput.trim() || 'Chưa đủ minh chứng',
                            })
                          }
                          className="inline-flex min-h-[34px] items-center rounded-lg bg-rose-700 px-3 text-[11px] font-bold text-white hover:bg-rose-800"
                        >
                          {tr('Xác nhận từ chối', 'Confirm reject')}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Collapsible Cross-Month Date Review Strip */}
      {(() => {
        const anomalies = summaryQuery.data?.crossMonthAnomalies || [];
        if (anomalies.length === 0) return null;
        return (
          <div
            data-testid="monthly-cross-month-anomalies-card"
            className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 shadow-2xs"
          >
            <button
              type="button"
              data-testid="monthly-cross-month-anomalies-toggle"
              onClick={() => setShowCrossMonthAnomalies((prev) => !prev)}
              className="flex w-full items-center justify-between gap-2 text-left text-xs font-extrabold text-amber-950"
            >
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                <span>
                  {tr(
                    `Rà soát ${anomalies.length} buổi bấm chấm công trong tháng nhưng đang ghi ngày tháng trước`,
                    `Review ${anomalies.length} sessions confirmed this month with past-month dates`
                  )}
                </span>
              </span>
              {showCrossMonthAnomalies ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-amber-700" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-amber-700" />
              )}
            </button>

            {showCrossMonthAnomalies && (
              <div className="mt-2.5 space-y-2 border-t border-amber-200/70 pt-2.5">
                {anomalies.map((item) => (
                  <div
                    key={item.id}
                    data-testid={`cross-month-anomaly-row-${item.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-white px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-red-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-900">
                          {item.classCode}
                        </span>
                        <span className="font-bold text-stone-900">
                          {tr(`Buổi ${item.sessionNum}`, `S${item.sessionNum}`)}
                        </span>
                        <span className="font-semibold text-stone-700">
                          · {item.teacherName}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-600">
                        {tr(
                          `Đang ghi ngày ${formatYmdToDdMmYyyy(item.sessionDate)} · Bấm lúc ${formatYmdToDdMmYyyy(item.taughtVnDate)}`,
                          `Date: ${formatYmdToDdMmYyyy(item.sessionDate)} · Confirmed: ${formatYmdToDdMmYyyy(item.taughtVnDate)}`
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.proofImageUrl && (
                        <button
                          type="button"
                          onClick={() => setProofLightboxUrl(resolveMediaUrl(item.proofImageUrl || ''))}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-50"
                        >
                          <ImageIcon className="h-3 w-3 text-[#991B1B]" />
                          <span>{tr('Xem ảnh', 'Photo')}</span>
                        </button>
                      )}
                      {item.classCode && (
                        <button
                          type="button"
                          data-testid={`cross-month-open-sheet-btn-${item.id}`}
                          onClick={() => handleOpenClassSheet(item.classCode, item.sessionNum)}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-bold text-red-900 hover:bg-red-50"
                        >
                          <BookOpen className="h-3 w-3 shrink-0" />
                          <span>{tr('Sổ lớp', 'Sheet')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`fix-cross-month-btn-${item.id}`}
                        disabled={fixCrossMonthDateMutation.isPending}
                        onClick={() =>
                          fixCrossMonthDateMutation.mutate({
                            classCode: item.classCode,
                            sessionNum: item.sessionNum,
                            targetDate: item.taughtVnDate,
                          })
                        }
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-amber-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-800 disabled:opacity-60"
                      >
                        <span>
                          {tr(
                            `Đưa về ngày ${formatYmdToDdMmYyyy(item.taughtVnDate)}`,
                            `Move to ${formatYmdToDdMmYyyy(item.taughtVnDate)}`
                          )}
                        </span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Loading / Error / Empty / Data */}
      {summaryQuery.isLoading ? (
        <div
          data-testid="monthly-attendance-loading"
          className="flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white p-8 text-xs font-semibold text-stone-600"
        >
          <Loader2 className="h-4 w-4 animate-spin text-red-800" />
          <span>{tr('Đang tổng hợp bảng chấm công tháng...', 'Loading monthly attendance...')}</span>
        </div>
      ) : summaryQuery.isError ? (
        <div
          role="alert"
          data-testid="monthly-attendance-error"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900"
        >
          <span className="font-semibold">
            {summaryQuery.error instanceof Error
              ? summaryQuery.error.message
              : tr(
                  'Không thể tải bảng tổng hợp chấm công tháng.',
                  'Unable to load monthly attendance summary.'
                )}
          </span>
          <button
            type="button"
            onClick={() => summaryQuery.refetch()}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1 font-bold text-red-900 hover:bg-red-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{tr('Thử lại', 'Retry')}</span>
          </button>
        </div>
      ) : items.length === 0 ? (
        <div
          data-testid="monthly-attendance-empty"
          className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-xs text-stone-600"
        >
          {tr(
            'Không có dữ liệu buổi dạy phù hợp trong tháng đã chọn.',
            'No matching teaching sessions found for the selected month.'
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-stone-200 bg-white p-3 shadow-2xs sm:p-4">
          {/* Mobile Card List (<768px) */}
          <div
            data-testid="monthly-attendance-mobile-list"
            className="space-y-2 md:hidden"
          >
            {displayedTeachers.map((row) => {
              const rowKey = makeTeacherRowKey(row.teacherEmail, row.teacherCode);
              const isSelected = selectedTeacherKey === rowKey;
              return (
                <div
                  key={rowKey}
                  data-testid={`monthly-attendance-mobile-card-${rowKey}`}
                  className={`min-w-0 space-y-2 rounded-xl border p-3 text-xs transition-colors ${
                    isSelected
                      ? 'border-red-300 bg-red-50/40'
                      : 'border-stone-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-bold text-stone-900">
                          {row.teacherName || tr('Chưa phân công', 'Unassigned')}
                        </span>
                        {row.teacherCode && (
                          <span className="shrink-0 rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-stone-600">
                            {row.teacherCode}
                          </span>
                        )}
                      </div>
                      {row.teacherEmail && (
                        <p className="truncate text-[11px] text-stone-500">
                          {row.teacherEmail}
                        </p>
                      )}
                    </div>
                    {renderTeacherStatusBadge(row)}
                  </div>

                  {renderClassBreakdownPills(row)}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="font-semibold text-emerald-800">
                        {tr('Tổng công:', 'Total:')}{' '}
                        <strong className="font-extrabold">{row.completedCountedCount}</strong>
                      </span>
                      {(row.mainTaughtCount || 0) > 0 && (
                        <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10.5px] font-bold text-stone-700">
                          {tr(`Chính: ${row.mainTaughtCount}`, `Main: ${row.mainTaughtCount}`)}
                        </span>
                      )}
                      {(row.nativeTaughtCount || 0) > 0 && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10.5px] font-bold text-indigo-800 border border-indigo-200">
                          {tr(`Bản ngữ: ${row.nativeTaughtCount}`, `Native: ${row.nativeTaughtCount}`)}
                        </span>
                      )}
                      {(row.assistantTaughtCount || 0) > 0 && (
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10.5px] font-bold text-teal-800 border border-teal-200">
                          {tr(`Trợ giảng: ${row.assistantTaughtCount}`, `TA: ${row.assistantTaughtCount}`)}
                        </span>
                      )}
                      {(row.substituteTaughtCount || 0) > 0 && (
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10.5px] font-bold text-sky-800 border border-sky-200">
                          {tr(`Thay: ${row.substituteTaughtCount}`, `Sub: ${row.substituteTaughtCount}`)}
                        </span>
                      )}
                      {(row.trialTaughtCount || 0) > 0 && (
                        <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10.5px] font-bold text-violet-800 border border-violet-200">
                          {tr(`Thử: ${row.trialTaughtCount}`, `Trial: ${row.trialTaughtCount}`)}
                        </span>
                      )}
                      {(row.extraTaughtCount || 0) > 0 && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-bold text-amber-800 border border-amber-200">
                          {tr(`Thêm: ${row.extraTaughtCount}`, `Extra: ${row.extraTaughtCount}`)}
                        </span>
                      )}
                      {row.uncompletedExcludedCount > 0 && (
                        <span className="font-semibold text-amber-800">
                          {tr('Thiếu:', 'Pending:')}{' '}
                          <strong className="font-extrabold">{row.uncompletedExcludedCount}</strong>
                        </span>
                      )}
                      {row.postponedExcludedCount > 0 && (
                        <span className="text-stone-500">
                          {tr('Hoãn:', 'Postponed:')}{' '}
                          <strong className="font-semibold text-stone-700">{row.postponedExcludedCount}</strong>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid={`monthly-attendance-drilldown-btn-mobile-${rowKey}`}
                        onClick={() =>
                          setSelectedTeacherKey((prev) => (prev === rowKey ? null : rowKey))
                        }
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-stone-700 hover:bg-stone-100"
                      >
                        {isSelected ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {isSelected
                            ? tr('Thu gọn', 'Hide')
                            : tr('Chi tiết', 'Details')}
                        </span>
                      </button>

                      {onOpenTeacherDrawer && row.teacherEmail && (
                        <button
                          type="button"
                          onClick={() => onOpenTeacherDrawer(row.teacherEmail)}
                          className="inline-flex min-h-[32px] items-center rounded-lg px-2 py-1 text-xs font-bold text-red-800 hover:bg-red-50"
                        >
                          {tr('Hồ sơ', 'Profile')}
                        </button>
                      )}
                    </div>
                  </div>

                  {isSelected && renderInlineDrilldown(row, 'mobile')}
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>=768px) */}
          <div className="hidden overflow-x-auto md:block">
            <table
              data-testid="monthly-attendance-table"
              className="w-full text-left text-xs"
            >
              <thead>
                <tr className="border-b border-stone-200 text-stone-500">
                  <th className="pb-2 pr-2 font-bold">{tr('Giáo viên', 'Teacher')}</th>
                  <th className="pb-2 pr-2 font-bold">{tr('Lớp (Số buổi)', 'Classes (Sessions)')}</th>
                  <th className="whitespace-nowrap pb-2 pr-2 text-right font-bold text-stone-700">
                    {tr('GV chính', 'Main')}
                  </th>
                  <th className="whitespace-nowrap pb-2 pr-2 text-right font-bold text-indigo-900">
                    {tr('Bản ngữ', 'Native')}
                  </th>
                  <th className="whitespace-nowrap pb-2 pr-2 text-right font-bold text-teal-900">
                    {tr('Trợ giảng', 'TA')}
                  </th>
                  <th className="whitespace-nowrap pb-2 pr-2 text-right font-bold text-emerald-900">
                    {tr('Tổng công', 'Total')}
                  </th>
                  <th className="whitespace-nowrap pb-2 pr-2 text-right font-bold text-amber-900">
                    {tr('Chưa chấm', 'Pending')}
                  </th>
                  <th className="whitespace-nowrap pb-2 pr-2 text-right font-bold">
                    {tr('Hoãn', 'Postponed')}
                  </th>
                  <th className="pb-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {displayedTeachers.map((row) => {
                  const rowKey = makeTeacherRowKey(row.teacherEmail, row.teacherCode);
                  const isSelected = selectedTeacherKey === rowKey;
                  const nativeCnt = row.nativeTaughtCount || 0;
                  const assistantCnt = row.assistantTaughtCount || 0;
                  const mainCnt =
                    typeof row.mainTaughtCount === 'number'
                      ? row.mainTaughtCount
                      : Math.max(0, row.completedCountedCount - nativeCnt - assistantCnt);
                  return (
                    <React.Fragment key={rowKey}>
                      <tr
                        data-testid={`monthly-attendance-row-${rowKey}`}
                        className={`transition-colors ${
                          isSelected ? 'bg-red-50/60' : 'hover:bg-stone-50'
                        }`}
                      >
                        <td className="py-1.5 pr-2">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-stone-900">
                              {row.teacherName || tr('Chưa phân công', 'Unassigned')}
                            </span>
                            {row.teacherCode && (
                              <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-stone-600">
                                {row.teacherCode}
                              </span>
                            )}
                          </div>
                          {row.teacherEmail && (
                            <div className="max-w-[200px] truncate text-[10.5px] text-stone-400" title={row.teacherEmail}>
                              {row.teacherEmail}
                            </div>
                          )}
                        </td>

                        <td className="py-1.5 pr-2">
                          {renderClassBreakdownPills(row)}
                        </td>

                        <td className="py-1.5 pr-2 text-right font-bold text-stone-800">
                          {mainCnt}
                        </td>
                        <td className="py-1.5 pr-2 text-right font-bold text-indigo-800">
                          {nativeCnt > 0 ? nativeCnt : <span className="text-stone-300">0</span>}
                        </td>
                        <td className="py-1.5 pr-2 text-right font-bold text-teal-800">
                          {assistantCnt > 0 ? assistantCnt : <span className="text-stone-300">0</span>}
                        </td>

                        <td
                          data-testid={`monthly-row-counted-${rowKey}`}
                          className="py-1.5 pr-2 text-right font-extrabold text-emerald-800"
                        >
                          <div>{row.completedCountedCount}</div>
                          {((row.substituteTaughtCount || 0) > 0 ||
                            (row.trialTaughtCount || 0) > 0 ||
                            (row.extraTaughtCount || 0) > 0 ||
                            (row.pendingApprovalCount || 0) > 0) && (
                            <div className="mt-1 flex flex-wrap justify-end gap-1 font-bold">
                              {(row.substituteTaughtCount || 0) > 0 && (
                                <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] text-sky-800 border border-sky-200">
                                  {tr(`Thay: ${row.substituteTaughtCount}`, `Sub: ${row.substituteTaughtCount}`)}
                                </span>
                              )}
                              {(row.trialTaughtCount || 0) > 0 && (
                                <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] text-violet-800 border border-violet-200">
                                  {tr(`Thử: ${row.trialTaughtCount}`, `Trial: ${row.trialTaughtCount}`)}
                                </span>
                              )}
                              {(row.extraTaughtCount || 0) > 0 && (
                                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800 border border-amber-200">
                                  {tr(`Thêm: ${row.extraTaughtCount}`, `Extra: ${row.extraTaughtCount}`)}
                                </span>
                              )}
                              {(row.pendingApprovalCount || 0) > 0 && (
                                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-800 border border-indigo-200">
                                  {tr(`Chờ duyệt: ${row.pendingApprovalCount}`, `Pending: ${row.pendingApprovalCount}`)}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td
                          data-testid={`monthly-row-uncompleted-${rowKey}`}
                          className="py-2.5 pr-2 text-right"
                        >
                          {renderTeacherStatusBadge(row)}
                        </td>

                        <td className="py-2.5 pr-2 text-right font-semibold text-stone-600">
                          {row.postponedExcludedCount}
                        </td>

                        <td className="whitespace-nowrap py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              data-testid={`monthly-attendance-drilldown-btn-${rowKey}`}
                              onClick={() =>
                                setSelectedTeacherKey((prev) =>
                                  prev === rowKey ? null : rowKey
                                )
                              }
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                            >
                              {isSelected ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {isSelected
                                  ? tr('Thu gọn', 'Hide')
                                  : tr('Chi tiết', 'Details')}
                              </span>
                            </button>
                            {onOpenTeacherDrawer && row.teacherEmail && (
                              <button
                                type="button"
                                data-testid={`monthly-attendance-profile-btn-${rowKey}`}
                                onClick={() => onOpenTeacherDrawer(row.teacherEmail)}
                                className="inline-flex min-h-[30px] items-center rounded-lg px-2 py-1 text-[11px] font-bold text-red-800 hover:bg-red-50"
                              >
                                {tr('Hồ sơ', 'Profile')}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {isSelected && (
                        <tr className="bg-red-50/30">
                          <td colSpan={9} className="p-2.5">
                            {renderInlineDrilldown(row, 'desktop')}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr
                  data-testid="monthly-attendance-totals-row"
                  className="border-t-2 border-stone-200 bg-stone-50 font-extrabold text-stone-900"
                >
                  <td colSpan={2} className="py-2.5 pr-2">
                    {tr(`Tổng (${items.length} GV)`, `Total (${items.length})`)}
                  </td>
                  <td className="py-2.5 pr-2 text-right text-stone-800">
                    {items.reduce(
                      (s, r) =>
                        s +
                        (typeof r.mainTaughtCount === 'number'
                          ? r.mainTaughtCount
                          : Math.max(0, r.completedCountedCount - (r.nativeTaughtCount || 0) - (r.assistantTaughtCount || 0))),
                      0
                    )}
                  </td>
                  <td className="py-2.5 pr-2 text-right text-indigo-800">
                    {items.reduce((s, r) => s + (r.nativeTaughtCount || 0), 0)}
                  </td>
                  <td className="py-2.5 pr-2 text-right text-teal-800">
                    {items.reduce((s, r) => s + (r.assistantTaughtCount || 0), 0)}
                  </td>
                  <td className="py-2.5 pr-2 text-right text-emerald-900">
                    {filteredTotals.totalCountedSessions}
                  </td>
                  <td className="py-2.5 pr-2 text-right text-amber-900">
                    {filteredTotals.totalUncompletedExcluded}
                  </td>
                  <td className="py-2.5 pr-2 text-right text-stone-700">
                    {filteredTotals.totalPostponedExcluded}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          {hasMoreTeachers && (
            <div className="mt-2.5 border-t border-stone-100 pt-2.5">
              <button
                type="button"
                data-testid="monthly-attendance-show-more-teachers-btn"
                onClick={() => setShowAllTeachers((prev) => !prev)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-bold text-stone-700 transition-colors hover:bg-stone-100"
              >
                {showAllTeachers ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    <span>
                      {tr(
                        `Thu gọn (chỉ hiện ${DEFAULT_VISIBLE_ATTENDANCE_ROWS} giáo viên đầu)`,
                        `Show less (top ${DEFAULT_VISIBLE_ATTENDANCE_ROWS} teachers)`
                      )}
                    </span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    <span>
                      {tr(
                        `Xem thêm ${hiddenTeacherCount} giáo viên (tổng ${items.length} GV)`,
                        `Show ${hiddenTeacherCount} more teachers (${items.length} total)`
                      )}
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {auditLogs.length > 0 && (
        <div
          data-testid="monthly-attendance-audit-strip"
          className="rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 shadow-2xs"
        >
          <button
            type="button"
            data-testid="monthly-attendance-audit-toggle"
            onClick={() => setShowAuditLogs((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 text-left text-xs font-extrabold text-stone-800"
          >
            <span>
              {tr(
                `Lịch sử chỉnh sửa chấm công & mốc web (${auditLogs.length})`,
                `Attendance & anchor audit log (${auditLogs.length})`
              )}
            </span>
            {showAuditLogs ? (
              <ChevronUp className="h-4 w-4 text-stone-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-stone-500" />
            )}
          </button>
          {showAuditLogs && (
            <div className="mt-2.5 max-h-64 divide-y divide-stone-100 overflow-y-auto border-t border-stone-100 pt-2">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  data-testid={`monthly-audit-row-${log.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-[11px]"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {log.classCode ? (
                        <button
                          type="button"
                          onClick={() => handleOpenClassSheet(log.classCode)}
                          className="rounded bg-red-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-900 hover:bg-red-100"
                          title={tr(`Mở Sổ lớp ${log.classCode}`, `Open ${log.classCode} sheet`)}
                        >
                          {log.classCode}
                        </button>
                      ) : null}
                      <span className="font-semibold text-stone-900">{log.detail}</span>
                    </div>
                    <p className="text-stone-500">
                      {tr('Người sửa:', 'By:')} {log.actorName || log.actorEmail}
                      {log.actorRole === 'admin'
                        ? ` (${tr('Quản lý', 'Manager')})`
                        : log.actorRole === 'teacher'
                          ? ` (${tr('Giáo viên', 'Teacher')})`
                          : ''}
                    </p>
                  </div>
                  {log.createdAt && (
                    <span className="shrink-0 text-[10.5px] font-medium text-stone-500">
                      {formatVnDateTime(log.createdAt)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {proofLightboxUrl && (
        <div
          data-testid="attendance-proof-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={tr('Ảnh minh chứng buổi học', 'Session proof photo')}
          onClick={() => setProofLightboxUrl('')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl w-full rounded-2xl bg-white p-3 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setProofLightboxUrl('')}
              aria-label={tr('Đóng ảnh', 'Close')}
              className="absolute right-3 top-3 rounded-full bg-white/90 p-1.5 text-stone-700 shadow hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={proofLightboxUrl}
              alt={tr('Ảnh minh chứng buổi học', 'Session proof photo')}
              className="max-h-[75vh] w-full rounded-xl object-contain bg-stone-100"
            />
          </div>
        </div>
      )}
    </div>
  );
};
